from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json
root=Path(__file__).resolve().parents[1];proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/long-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(n,p={}):
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':520},color_scheme='light')
  page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p))
  page.add_init_script("""window.delays={};window.frames=[];window.watch=false;window.orca={plugin:{request:async(n,p={})=>{if(n==='groups.view'&&window.delays[p.bot])await new Promise((resolve,reject)=>window.held={bot:p.bot,resolve,reject});return window.bridge(n,p)}}};function frame(){if(window.watch){const t=document.querySelector('[role=tab][aria-selected=true]'),a=[...document.querySelectorAll('.row[data-chat]')],l=document.querySelector('#list');window.frames.push({bot:t?.dataset.bot||'',n:a.length,bad:a.some(e=>t?.dataset.bot==='A'?!e.dataset.chat.startsWith('c'):t?.dataset.bot==='B'?!e.dataset.chat.startsWith('b'):true),scroll:l?.scrollTop||0,inert:l?.inert})}requestAnimationFrame(frame)}requestAnimationFrame(frame)""")
  page.goto((root/'panel/index.html').as_uri());expect(page.locator('.row')).to_have_count(57);page.wait_for_timeout(300)
  loc=page.get_by_role
  def scroll(id):
   page.evaluate("(id)=>{const l=document.querySelector('#list'),r=[...l.querySelectorAll('[data-chat]')].find(e=>e.dataset.chat===id);l.scrollTop+=r.getBoundingClientRect().top-l.getBoundingClientRect().top-70}",id);page.wait_for_timeout(450)
  scroll('c28');a=req('readAnchor',{'bot':'A'});assert a and a['chat']=='c28',a
  # Cold switch: hold actual target view response, preserve A rows and identity through every frame.
  page.evaluate("window.watch=true;window.delays.B=true");loc('tab',name='测试助手').click();page.wait_for_function("window.held?.bot==='B'")
  expect(loc('tab',name='工作助手')).to_have_attribute('aria-selected','true');expect(loc('tab',name='测试助手')).to_have_attribute('aria-busy','true');expect(page.locator('.row')).to_have_count(57)
  assert page.locator('#list').evaluate('e=>e.inert');page.wait_for_timeout(250);page.screenshot(path=str(root/'evidence/v028-tab-cold-loading-350.png'))
  page.evaluate("window.delays.B=false;window.held.resolve();window.held=null");expect(page.locator('.row')).to_have_count(30);expect(loc('tab',name='测试助手')).to_have_attribute('aria-selected','true');page.wait_for_timeout(350);scroll('b18');banchor=req('readAnchor',{'bot':'B'});assert banchor and banchor['chat']=='b18'
  # Warm switch: cached target A appears with its own anchor, remains locked until real response.
  page.evaluate("window.delays.A=true");loc('tab',name='工作助手').click();page.wait_for_function("window.held?.bot==='A'");expect(page.locator('.row')).to_have_count(57);expect(loc('tab',name='工作助手')).to_have_attribute('aria-selected','true');assert page.locator('#list').evaluate('e=>e.inert')
  ay=page.locator('[data-chat=c28]').bounding_box()['y']-page.locator('#list').bounding_box()['y'];assert abs(ay-a['offset'])<=3,(ay,a)
  # Dispatch rapid stale click: locked route refuses it, actual target still correct.
  page.evaluate("document.querySelector('[data-bot=B]').click()");expect(loc('tab',name='工作助手')).to_have_attribute('aria-selected','true');page.wait_for_timeout(250)
  page.evaluate("window.delays.A=false;window.held.resolve();window.held=null");expect(loc('tab',name='工作助手')).not_to_be_disabled();ay2=page.locator('[data-chat=c28]').bounding_box()['y']-page.locator('#list').bounding_box()['y'];assert abs(ay2-a['offset'])<=3
  # Failure on cached B: temporarily correct B snapshot, then restore A identity/anchor, actionable only after outcome.
  page.evaluate("window.delays.B=true");loc('tab',name='测试助手').click();page.wait_for_function("window.held?.bot==='B'");expect(page.locator('.row')).to_have_count(30);expect(loc('tab',name='测试助手')).to_have_attribute('aria-selected','true');by=page.locator('[data-chat=b18]').bounding_box()['y']-page.locator('#list').bounding_box()['y'];assert abs(by-banchor['offset'])<=3,(by,banchor)
  page.evaluate("window.delays.B=false;window.held.reject(Error('offline'));window.held=null");expect(loc('tab',name='工作助手')).to_have_attribute('aria-selected','true');expect(page.locator('.row')).to_have_count(57);expect(page.locator('#status')).to_contain_text('保留原会话')
  page.wait_for_timeout(250);frames=page.evaluate("window.watch=false;window.frames");assert len(frames)>=20 and all(f['n']>0 and not f['bad'] for f in frames),[f for f in frames if not f['n'] or f['bad']]
  print(json.dumps({'frames':len(frames),'blank':sum(f['n']==0 for f in frames),'identityMismatch':sum(f['bad'] for f in frames),'coldIdentity':'A until B response','warmAnchors':True,'lockedRapidClick':True,'failureRestore':True},ensure_ascii=False))
  b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)

