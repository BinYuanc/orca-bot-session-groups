"""Real generated panel + worker, independent switches and only-visible icon animation."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json,urllib.request
ROOT=Path(__file__).resolve().parents[2]
DRIVER=Path(__file__).with_name('chat-controls-driver.mjs')
p=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(DRIVER),str(ROOT),'1','20',str(ROOT)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,encoding='utf8',cwd=ROOT)
try:
 line=p.stdout.readline().strip();assert line.startswith('READY '),line;url='http://127.0.0.1:'+line.split()[1]
 def rpc(name,params={}):
  req=urllib.request.Request(url+'/rpc',data=json.dumps({'name':name,'p':params}).encode(),headers={'Content-Type':'application/json'});result=json.load(urllib.request.urlopen(req));assert result['ok'],result;return result.get('data')
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':760},color_scheme='light',reduced_motion='no-preference');errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url+'/');role=page.get_by_role
  working=page.locator('.row[data-chat="b0-c0000"] .status-dot.working');expect(working).to_be_visible();working.scroll_into_view_if_needed()
  def animated(loc):return loc.evaluate("e=>getComputedStyle(e.querySelector('.status-wave i')).animationName==='status-bars'")
  def wait_anim(loc,on):
   loc.scroll_into_view_if_needed();expect(loc.locator('.status-wave')).to_have_attribute('data-motion-visible','true');assert animated(loc)==on,(on,loc.evaluate('e=>e.outerHTML'))
  def settings():
   role('button',name='更多选项').click();role('menuitem',name='设置',exact=True).click();role('button',name='运行流光').click();expect(role('heading',name='运行流光')).to_be_visible()
  def back():role('button',name='‹ 返回').click();role('button',name='‹ 返回').click();expect(working).to_be_visible()
  wait_anim(working,True);assert rpc('settings')['runningIconMotion'] is True
  receipt=[]
  for icons,flow in [(False,True),(True,False),(False,False),(True,True)]:
   settings();i=role('checkbox',name='开启运行图标动效');f=role('checkbox',name='开启运行流光');i.set_checked(icons);f.set_checked(flow)
   preview=page.locator('.flow-settings-example .status-dot.working');wait_anim(preview,icons)
   assert page.locator('.flow-preview-branch .flow-glint').evaluate("e=>getComputedStyle(e).display!=='none'")==flow
   assert rpc('settings')['runningIconMotion'] is not None
   role('button',name='保存设置').click();expect(role('button',name='保存设置')).to_be_enabled();page.wait_for_function("!busy")
   saved=rpc('settings');assert saved['runningIconMotion']==icons and saved['flow']['enabled']==flow,saved
   back();wait_anim(working,icons)
   page.wait_for_function("""on=>!!document.querySelector('.row[data-chat="b0-c0000"] .flow-glint')===on""",arg=flow)
   receipt.append({'icons':icons,'flow':flow,'persisted':True,'preview':True,'realRow':True})
  rpc('fixtureRestart');page.reload();expect(working).to_be_visible();wait_anim(working,True);assert rpc('settings')['flow']['enabled']
  page.emulate_media(reduced_motion='reduce');assert not animated(working);page.emulate_media(reduced_motion='no-preference');wait_anim(working,True)
  # Hundreds of logical working glyphs in a scroll container: only intersecting glyphs animate.
  page.evaluate("""()=>{list.replaceChildren();list.scrollTop=0;for(let j=0;j<500;j++){const r=tag('div','row');r.style.minHeight='31px';const d=tag('span','status-dot working');d.append(statusGlyph('working'));r.append(d);list.append(r)}}""")
  page.wait_for_function("list.querySelectorAll('.status-wave[data-motion-visible=true]').length>0")
  state=page.evaluate("""()=>({mounted:list.querySelectorAll('.status-wave').length,visible:list.querySelectorAll('.status-wave[data-motion-visible=true]').length,animated:[...list.querySelectorAll('.status-wave')].filter(w=>getComputedStyle(w.firstElementChild).animationName==='status-bars').length,offscreen:[...list.querySelectorAll('.status-wave[data-motion-visible=false]')].some(w=>getComputedStyle(w.firstElementChild).animationName==='status-bars')})""")
  assert state['mounted']==500 and 0<state['visible']<40 and state['animated']==state['visible'] and not state['offscreen'],state
  page.evaluate("list.scrollTop=list.scrollHeight");page.wait_for_function("list.querySelector('.row:last-child .status-wave').dataset.motionVisible==='true'")
  assert page.locator('.row').first.locator('.status-wave').get_attribute('data-motion-visible')=='false'
  page.evaluate('list.replaceChildren()');page.wait_for_function('observedRunningIcons.size===0 && runningIconObserver===null')
  assert not errors,errors
  print(json.dumps({'switches':receipt,'stress':state,'restart':True,'reducedMotion':True,'cleanup':True,'errors':errors},ensure_ascii=False));b.close()
finally:p.terminate();p.wait(timeout=5)
