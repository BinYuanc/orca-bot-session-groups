from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import subprocess, json, urllib.request, time, argparse
D=Path(__file__).resolve().parent
p=argparse.ArgumentParser();p.add_argument('--root',type=Path,default=D.parents[1]);a=p.parse_args()
root=a.root.resolve()
server=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(D/'stress-driver.mjs'),str(root),'5','100'],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
origin='http://127.0.0.1:'+server.stdout.readline().strip().split()[1]
def rpc(name,data={}):
 req=urllib.request.Request(origin+'/rpc',data=json.dumps({'name':name,'p':data}).encode(),headers={'Content-Type':'application/json'})
 r=json.load(urllib.request.urlopen(req));assert r['ok'],r;return r.get('data')
def stats():return json.load(urllib.request.urlopen(origin+'/stats'))
try:
 with sync_playwright() as w:
  browser=w.chromium.launch(channel='chrome',headless=True)
  page=browser.new_page(viewport={'width':420,'height':800})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(origin+'/')
  row=page.locator('[data-chat="b0-c0000"].row')
  expect(row.locator('.status-dot.working')).to_have_count(1)
  page.evaluate("()=>{ const e=document.querySelector('[data-chat=b0-c0040]');document.querySelector('#list').scrollTop=e.offsetTop-200;window.original=e;window.originalGroup=e.closest('.g');window.offset=e.getBoundingClientRect().top; }")
  rpc('fixtureNativeChange',{'add':'b0-new','finish':True})
  start=time.monotonic()
  expect(page.locator('.row[data-chat="b0-new"]')).to_have_count(1,timeout=8500)
  expect(row.locator('.status-dot.done')).to_have_count(1,timeout=8500)
  t=time.monotonic()-start
  result=page.evaluate("()=>({sameRow:window.original===document.querySelector('[data-chat=b0-c0040]'),sameGroup:window.originalGroup===document.querySelector('[data-chat=b0-c0040]').closest('.g'),offset:Math.abs(window.offset-document.querySelector('[data-chat=b0-c0040]').getBoundingClientRect().top)})")
  print('new + done seconds',round(t,2),'identity+offset',result,flush=True)
  assert t<8.5 and result['sameRow'] and result['sameGroup'] and result['offset']<=1,result
  time.sleep(0.2)
  prior=stats()['rpcCalls'];page.wait_for_timeout(11000);after=stats()['rpcCalls']
  assert after.get('view',0)-prior.get('view',0)>=2,(prior,after)
  assert after.get('status',0)==prior.get('status',0),(prior,after)
  # External close is reconciled; no mutation of plugin config is required.
  rpc('fixtureNativeChange',{'remove':'b0-new'})
  expect(page.locator('.row[data-chat="b0-new"]')).to_have_count(0,timeout=6500)
  # A visible idle snapshot slows down but a real user can request an immediate fresh status.
  page.wait_for_timeout(2800) # worker's force-read coalescing window
  rpc('fixtureNativeChange',{'working':'b0-c0000'})
  page.get_by_role('button',name='更多选项').click()
  page.get_by_role('menuitem',name='刷新状态').click()
  expect(row.locator('.status-dot.working')).to_have_count(1,timeout=5000)
  rpc('fixtureNativeChange',{'finish':True})
  t0=time.monotonic()
  expect(row.locator('.status-dot.done')).to_have_count(1,timeout=6500)
  print('busy→done without new chat',round(time.monotonic()-t0,2),flush=True)
  # Synthetic document visibility event, using the real Chromium panel and live worker.
  page.evaluate("()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))}")
  page.wait_for_timeout(800); prior=stats()['rpcCalls']
  rpc('fixtureNativeChange',{'add':'hidden-new'})
  page.wait_for_timeout(6200);after=stats()['rpcCalls']
  assert after.get('view',0)==prior.get('view',0) and after.get('status',0)==prior.get('status',0),(prior,after)
  assert page.locator('.row[data-chat="hidden-new"]').count()==0
  t0=time.monotonic()
  page.evaluate("()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'))}")
  expect(page.locator('.row[data-chat="hidden-new"]')).to_have_count(1,timeout=3000)
  print('visible restore seconds',round(time.monotonic()-t0,2),flush=True)
  # A real activity timestamp update in manual order does not restart the original row/group.
  old_at=row.locator('[data-activity-at]').get_attribute('data-activity-at')
  page.evaluate("()=>{window.touched=document.querySelector('[data-chat=b0-c0000]');window.touchedGroup=window.touched.closest('.g')}")
  rpc('fixtureNativeChange',{'touch':'b0-c0000'})
  page.wait_for_function("old=>document.querySelector('[data-chat=b0-c0000] [data-activity-at]').dataset.activityAt!==old",arg=old_at,timeout=6500)
  assert page.evaluate("()=>window.touched===document.querySelector('[data-chat=b0-c0000]')&&window.touchedGroup===window.touched.closest('.g')")
  print('activity timestamp patch preserved live row and group',flush=True)
  # Switching Bot cannot show or apply another Bot's new member.
  page.get_by_role('tab',name='Bot 02').click()
  expect(page.locator('.row[data-chat="b1-c0000"]')).to_have_count(1)
  rpc('fixtureNativeChange',{'bot':1,'add':'b1-new'})
  expect(page.locator('.row[data-chat="b1-new"]')).to_have_count(1,timeout=6500)
  assert page.locator('.row[data-chat="hidden-new"]').count()==0
  page.get_by_role('tab',name='Bot 01').click()
  expect(page.locator('.row[data-chat="hidden-new"]')).to_have_count(1)
  assert page.locator('.row[data-chat="b1-new"]').count()==0
  assert not errors,errors
  print('PASS native addition/removal, busy→done, idle cadence, stable DOM and scroll',flush=True)
  browser.close()
finally:
 server.terminate();server.wait(timeout=5)
