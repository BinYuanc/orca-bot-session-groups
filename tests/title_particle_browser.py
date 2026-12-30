from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json
root=Path(__file__).resolve().parents[1];proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/status-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(n,p={}):
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);pg=b.new_page(viewport={'width':320,'height':680},color_scheme='light')
  pg.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));pg.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}")
  pg.goto((root/'panel/index.html').as_uri());expect(pg.locator('.waiting-row')).to_have_count(3);h=pg.locator('#panel-title');expect(h.locator('canvas')).to_have_count(1);before=pg.locator('.bar').bounding_box();buttons=pg.locator('.bar>button').evaluate_all("xs=>xs.map(x=>[x.offsetLeft,x.offsetWidth])")
  rect=h.bounding_box();pg.mouse.move(rect['x']+20,rect['y']+12);pg.mouse.down();pg.mouse.up();expect(h).to_have_attribute('data-raf','active');pg.mouse.move(rect['x']+2,rect['y']+12);pg.mouse.down();pg.mouse.move(rect['x']+rect['width']-4,rect['y']+12,steps=8);pg.mouse.up();assert pg.evaluate('window.getSelection().toString()')=='';assert h.evaluate('e=>getComputedStyle(e).userSelect')=='none';pg.mouse.move(0,0);expect(h).to_have_attribute('data-raf','idle',timeout=6000)
  pg.get_by_role('button',name='更多选项').click();pg.get_by_role('menuitem',name='关于').click();pg.get_by_role('button',name='编辑文字').click();text='自定义物流助手会话管理平台工作调度组';assert len(text)<=18;pg.get_by_label('关于页文字').fill(text);pg.get_by_role('button',name='保存',exact=True).click();pg.get_by_role('button',name='‹ 返回').click();expect(h).to_have_attribute('aria-label',text);expect(h.locator('canvas')).to_have_count(1);assert int(h.get_attribute('data-particles'))<=180;after=pg.locator('.bar').bounding_box();assert before['width']==after['width'] and before['height']==after['height'];assert buttons==pg.locator('.bar>button').evaluate_all("xs=>xs.map(x=>[x.offsetLeft,x.offsetWidth])")
  pg.emulate_media(reduced_motion='reduce');expect(h.locator('.title-plain')).to_be_visible();assert h.locator('canvas').evaluate("e=>getComputedStyle(e).display")=='none'
  mob=b.new_page(viewport={'width':320,'height':680},has_touch=True,is_mobile=True);mob.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));mob.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}");mob.goto((root/'panel/index.html').as_uri());expect(mob.locator('.waiting-row')).to_have_count(3);expect(mob.locator('#panel-title')).to_have_attribute('aria-label',text);mob.wait_for_timeout(200);expect(mob.locator('#panel-title canvas')).to_have_count(0)
  print('PASS title actual click/burst settle, fixed 320px header with max-length text, <=180 particles, reduced motion and touch static');b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)

