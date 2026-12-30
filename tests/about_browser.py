from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json
root=Path(__file__).resolve().parents[1];proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/status-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(n,p={}):
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':620},color_scheme='light')
  page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));page.add_init_script("""window.canvasCreates=0;window.rafCalls=0;window.rafLive=new Set();const create=document.createElement.bind(document);document.createElement=(name,...args)=>{if(name==='canvas')window.canvasCreates++;return create(name,...args)};const rr=requestAnimationFrame.bind(window),cc=cancelAnimationFrame.bind(window);window.requestAnimationFrame=fn=>{window.rafCalls++;let id=rr(t=>{window.rafLive.delete(id);fn(t)});window.rafLive.add(id);return id};window.cancelAnimationFrame=id=>{window.rafLive.delete(id);cc(id)};window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}""")
  page.goto((root/'panel/index.html').as_uri());expect(page.locator('.waiting-row')).to_have_count(3);assert page.locator('.about-stage canvas').count()==0
  loc=page.get_by_role;loc('button',name='Bento 总览').click();expect(page.locator('.bento-page')).to_be_visible();assert page.locator('.about-stage canvas').count()==0;loc('button',name='返回会话树').click()
  def about():
   loc('button',name='更多选项').click();loc('menuitem',name='关于',exact=True).click();expect(page.locator('.about-page')).to_be_visible()
  about();stage=page.locator('.about-stage');expect(stage).to_have_attribute('aria-label','会话分组');expect(stage).to_have_attribute('data-raf','idle');count=int(stage.get_attribute('data-particles'));assert 100<count<=1000;assert page.locator('.about-stage canvas').count()==1 and page.locator('#panel-title canvas').count()==0
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v029-about-default-350.png'))
  idle=page.evaluate('window.rafCalls');page.wait_for_timeout(350);assert page.evaluate('window.rafCalls')==idle
  box=stage.bounding_box();page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.mouse.down();page.mouse.up();expect(stage).to_have_attribute('data-raf','active');page.mouse.move(box['x']+15,box['y']+18);page.mouse.down();page.mouse.move(box['x']+box['width']-15,box['y']+box['height']-18,steps=12);page.mouse.up();assert page.evaluate('window.getSelection().toString()')=='';assert stage.evaluate('e=>getComputedStyle(e).userSelect')=='none';page.mouse.move(0,0);expect(stage).to_have_attribute('data-raf','idle',timeout=6000)
  page.set_viewport_size({'width':450,'height':620});page.wait_for_timeout(300);assert 0<int(stage.get_attribute('data-particles'))<=1000
  loc('button',name='编辑文字').click();inp=page.get_by_label('关于页文字');inp.fill('a'*19);expect(loc('button',name='保存',exact=True)).to_be_disabled();inp.fill('物流助手🚀');inp.focus();page.keyboard.press('Control+a');assert inp.evaluate('e=>e.selectionEnd>e.selectionStart');loc('button',name='取消',exact=True).click();expect(stage).to_have_attribute('aria-label','会话分组')
  loc('button',name='编辑文字').click();inp.fill('物流助手🚀');loc('button',name='保存',exact=True).click();expect(stage).to_have_attribute('aria-label','物流助手🚀');assert req('settings')['aboutText']=='物流助手🚀'
  page.set_viewport_size({'width':350,'height':620});page.wait_for_timeout(250);page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v029-about-custom-350.png'))
  loc('button',name='‹ 返回').click();expect(page.locator('.about-stage canvas')).to_have_count(0);page.wait_for_timeout(350);raf=page.evaluate('window.rafCalls');page.wait_for_timeout(250);assert page.evaluate('window.rafCalls')==raf and page.evaluate('window.rafLive.size')==0
  req('restart');page.reload();expect(page.locator('.waiting-row')).to_have_count(3);assert page.locator('.about-stage canvas').count()==0;about();expect(stage).to_have_attribute('aria-label','物流助手🚀');loc('button',name='‹ 返回').click()
  page.emulate_media(reduced_motion='reduce');about();expect(stage.locator('canvas')).to_have_count(0);expect(stage.locator('.about-plain')).to_be_visible();loc('button',name='‹ 返回').click()
  print(json.dumps({'particleCount':count,'mainBentoAboutCanvasCreates':0,'idleRafStable':True,'burstRecombined':True,'resize':True,'saveCancelBounds':True,'restartText':True,'afterExitPendingRaf':0,'reduceMotionStatic':True},ensure_ascii=False))
  b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)

