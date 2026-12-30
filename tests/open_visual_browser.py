from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json,sys
root=Path(__file__).resolve().parents[1]; target=Path(sys.argv[1]) if len(sys.argv)>1 else root
proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/status-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(n,p={}):
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(channel='chrome',headless=True);page=browser.new_page(viewport={'width':350,'height':760},color_scheme='light')
  page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p))
  page.add_init_script("""window.held=null;window.calls=[];window.frames=[];window.watch=false;window.fail=false;window.orca={plugin:{request:async(n,p={})=>{window.calls.push({n,p});if(['groups.open','groups.openTarget','groups.openSlot'].includes(n)){await new Promise((resolve,reject)=>window.held={n,p,resolve,reject});if(window.fail)throw Error('fixture host open failed')}return window.bridge(n,p)}}};function sample(){if(watch){const q=[...document.querySelectorAll('.bar button,.tab,#list,.shell,.bar,.tabs')].filter(e=>e.getClientRects().length);const rows=[...document.querySelectorAll('#list .row,#list .pinned,#list .waiting-row,#list .slot-row,#list .bento-card')];const all=[...q,...rows];const styles=all.map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);let o=1;for(let p=e;p;p=p.parentElement)o*=Number(getComputedStyle(p).opacity);return {name:e.id||e.className,opacity:o,toolbar:e.matches('.pixel-hero>button:not(.pixel-robot)'),filter:s.filter,wh:[r.x,r.y,r.width,r.height]}});frames.push({styles,n:rows.length,overlays:document.querySelectorAll('#group-menu-overlay,#choice-overlay').length,active:document.querySelector('.tab[aria-selected=true]')?.dataset.bot,locked:document.querySelector('#list').inert})}requestAnimationFrame(sample)}requestAnimationFrame(sample)""")
  page.goto((target/'panel/index.html').as_uri());expect(page.locator('.waiting-row')).to_have_count(3)
  results=[];loc=page.get_by_role
  def opening(name,sel,method,chat,bot,fail=False,keyboard=False):
   page.evaluate('window.frames=[];window.watch=true;window.fail='+str(fail).lower());page.wait_for_timeout(90);pre=page.evaluate('frames.at(-1)');assert pre['n']>0;old_selected=page.locator('#list .row.selected,#list .home-open[aria-pressed=true]').count()
   if keyboard: sel.focus();page.keyboard.press('3')
   else: sel.click()
   page.wait_for_function('window.held!==null');assert page.evaluate('held.n')==method;assert page.locator('#list').evaluate('e=>e.inert')
   before=page.evaluate('calls.filter(c=>["groups.open","groups.openTarget","groups.openSlot"].includes(c.n)).length');page.evaluate("document.querySelector('#bento-toggle').click();document.querySelector('[data-bot=B]').click();document.querySelector('#list button')?.click()")
   page.wait_for_timeout(330);assert page.locator('#list .row.selected,#list .home-open[aria-pressed=true]').count()==old_selected;assert page.evaluate('calls.filter(c=>["groups.open","groups.openTarget","groups.openSlot"].includes(c.n)).length')==before
   current=page.evaluate('window.frames.filter(f=>f.locked)'); assert len(current)>8
   # v037: toolbar intentionally fades when pointer leaves the hero; verify it remains fully visible while hovered even during host lock.
   if page.locator('#pixel-header').count() and page.locator('#pixel-header').is_visible():
    page.locator('#pixel-header').hover(position={'x':10,'y':10});page.wait_for_timeout(300)
    assert page.locator('.pixel-hero>button:not(.pixel-robot)').evaluate_all("es=>es.every(e=>getComputedStyle(e).opacity==='1')"),'hovered toolbar dimmed during host lock'
   if name=='child':page.screenshot(path=str(root/'evidence'/('v031-open-held.png' if target==root else 'v030-open-held.png')))
   errors=[f for f in current if f['n']!=pre['n'] or f['active']!=pre['active'] or f['overlays'] or any((not s['toolbar'] and s['opacity']!=1) or s['filter']!='none' for s in f['styles']) or [s['wh'] for s in f['styles']]!=[s['wh'] for s in pre['styles']]]
   results.append({'path':name,'frames':len(current),'dimFrames':sum(any(not s['toolbar'] and s['opacity']!=1 for s in f['styles']) for f in current),'blankFrames':sum(f['n']==0 for f in current),'overlayFrames':sum(bool(f['overlays']) for f in current),'sizeChanges':sum([s['wh'] for s in f['styles']]!=[s['wh'] for s in pre['styles']] for f in current),'identityChanges':sum(f['active']!=pre['active'] for f in current),'minimumOpacity':min(s['opacity'] for f in current for s in f['styles'] if not s['toolbar']),'invalidFrames':len(errors)})
   page.evaluate('window.watch=false;window.held.resolve();window.held=null');page.wait_for_function('!document.querySelector("#list").inert')
   if fail:expect(page.locator('#status')).to_have_text('fixture host open failed')
   else:
    expect(page.locator('#status')).to_have_text('已打开原会话');assert req('lastOpen')==['bot','chats','open',chat,'--bot',bot,'--focus']
  def selected(expected=None):
   want=[] if expected is None else [expected]
   found=page.locator('#list .row.selected,#list [data-homechat]:has(.home-open[aria-pressed=true])').evaluate_all("es=>es.map(e=>e.dataset.chat||e.dataset.homechat)")
   assert found==want,(found,want)
  opening('child',page.locator('.row[data-chat=run] .open'),'groups.open','run','衡');selected('run')
  opening('home',loc('button',name='主聊天'),'groups.open','home','衡');selected('home');expect(page.locator('.row[data-chat=run] .open')).to_have_attribute('aria-pressed','false')
  opening('waiting-hidden-crossbot',loc('button',name='操作 · 异常修复需确认',exact=True),'groups.openTarget','hidden','操作');selected();assert req('view',{'bot':'B'})['state']['hidden']==['hidden']
  loc('tab',name='操作').click();expect(page.locator('.row[data-chat=collision]')).to_be_visible();selected();expect(page.locator('.row[data-chat=hidden]')).to_have_count(0)
  opening('waiting-visible-crossbot',loc('button',name='衡 · 货量口径复核',exact=True),'groups.openTarget','review','衡');selected()
  loc('tab',name='衡').click();expect(page.locator('.row[data-chat=review]')).to_be_visible();selected('review')
  opening('waiting-duplicate-id',loc('button',name='操作 · 操作待办',exact=True),'groups.openTarget','collision','操作');selected();expect(page.locator('.row[data-chat=collision] .open')).to_have_attribute('aria-pressed','false')
  loc('tab',name='操作').click();expect(page.locator('.row[data-chat=collision]')).to_be_visible();selected('collision');loc('tab',name='衡').click();expect(page.locator('.row[data-chat=run]')).to_be_visible();selected()
  loc('button',name='Bento 总览').click();expect(page.locator('.bento-card.working')).to_be_visible();opening('bento',page.locator('.bento-card.working .bento-open'),'groups.openTarget','run','衡');loc('button',name='返回会话树').click();selected('run')
  loc('button',name='编号跳转').click();expect(loc('button',name='跳转编号 1')).to_be_visible();opening('jump-hidden',loc('button',name='跳转编号 1'),'groups.openSlot','hidden','操作');loc('button',name='‹ 返回').click();selected()
  loc('button',name='编号跳转').click();expect(loc('button',name='跳转编号 3')).to_be_visible();opening('jump',loc('button',name='跳转编号 3'),'groups.openSlot','run','衡');loc('button',name='‹ 返回').click();selected('run')
  loc('button',name='编号跳转').click();expect(loc('button',name='跳转编号 3')).to_be_visible();opening('jump-key',page.locator('.jump-page h2'),'groups.openSlot','run','衡',keyboard=True);loc('button',name='‹ 返回').click();selected('run')
  opening('failure',page.locator('.row[data-chat=done] .open'),'groups.open','done','衡',True);selected('run');assert req('lastOpen')[3]=='run'
  print(json.dumps(results,ensure_ascii=False));browser.close();assert all(r['invalidFrames']==0 for r in results),results
finally:
 proc.stdin.close();proc.wait(timeout=5)