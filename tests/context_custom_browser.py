from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json
root=Path(__file__).resolve().parents[1];proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/status-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(n,p={}):
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush()
 r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':760},color_scheme='light')
  page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));page.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}")
  page.goto((root/'panel/index.html').as_uri());expect(page.locator('.waiting-row')).to_have_count(3)
  loc=page.get_by_role;g=page.locator('.g').filter(has_text='数据分析').first
  rect=lambda:page.locator('.g').evaluate_all("xs=>xs.map(e=>[e.getBoundingClientRect().top,e.getBoundingClientRect().height])")
  prior=rect();scroll=page.locator('#list').evaluate('e=>e.scrollTop');g.locator('.ghead').click(button='right');m=loc('menu',name='管理 数据分析')
  expect(m).to_be_visible();assert rect()==prior;assert page.locator('#list').evaluate('e=>e.scrollTop')==scroll
  assert m.locator('select').count()==0;assert m.locator('[role=menuitem]:visible').count()==2
  box=m.bounding_box();assert box['x']>=0 and box['y']>=0 and box['x']+box['width']<=350 and box['y']+box['height']<=760
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v028-group-context-350.png'))
  page.keyboard.press('ArrowDown');expect(m.get_by_role('menuitemcheckbox',name='置顶分组')).to_be_focused();page.keyboard.press('Escape');expect(m).to_have_count(0);expect(g.get_by_role('button',name='管理 数据分析')).to_be_focused()
  g.locator('.ghead').hover();g.get_by_role('button',name='管理 数据分析').click();expect(m).to_be_visible();before=req('view',{'bot':'A'})['state'];page.mouse.click(1,1);expect(m).to_have_count(0);assert req('view',{'bot':'A'})['state']==before
  g.locator('.ghead').click(button='right');m.get_by_role('button',name='自定义颜色').click();d=loc('dialog',name='分组颜色');expect(d).to_be_visible();expect(d.locator('.choice-option')).to_have_count(0)
  custom=d.get_by_label('自定义颜色 HEX');custom.fill('#1234567');expect(d.get_by_role('button',name='应用自定义颜色')).to_be_disabled();custom.fill('#12AB');expect(d.get_by_role('button',name='应用自定义颜色')).to_be_disabled();assert req('view',{'bot':'A'})['state']==before
  custom.fill('#A86CDE');expect(d.get_by_role('button',name='应用自定义颜色')).to_be_enabled();assert d.get_by_label('自定义取色').input_value().lower()=='#a86cde';assert req('view',{'bot':'A'})['state']==before
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v028-custom-color-350.png'));page.keyboard.press('Escape');expect(d).to_have_count(0);assert req('view',{'bot':'A'})['state']==before
  g.locator('.ghead').click(button='right');m.get_by_role('button',name='自定义颜色').click();d.get_by_label('自定义取色').fill('#a86cde');expect(custom).to_have_value('#A86CDE');d.get_by_role('button',name='应用自定义颜色').click();expect(g).to_have_attribute('data-color','#A86CDE');assert req('view',{'bot':'A'})['state']['groups'][0]['color']=='#A86CDE'
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v028-custom-applied-350.png'))
  req('restart');page.reload();expect(g).to_have_attribute('data-color','#A86CDE');g.locator('.ghead').click(button='right');m.get_by_role('button',name='自定义颜色').click();expect(custom).to_have_value('#A86CDE')
  page.emulate_media(color_scheme='dark');page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v028-custom-dark-350.png'));page.keyboard.press('Escape');loc('tab',name='操作').click();expect(loc('tab',name='操作')).to_have_attribute('aria-selected','true');expect(loc('tab',name='操作')).not_to_be_disabled();assert page.locator('.g[data-custom=true]').count()==0;loc('tab',name='衡').click();expect(g).to_have_attribute('data-color','#A86CDE')
  page.emulate_media(color_scheme='light');page.set_viewport_size({'width':320,'height':400});g.locator('.ghead').scroll_into_view_if_needed();g.locator('.ghead').click(button='right');box=m.bounding_box();assert box['x']>=0 and box['y']>=0 and box['x']+box['width']<=320 and box['y']+box['height']<=400;page.keyboard.press('Escape')
  conf=req('exportConfig');assert conf['bots'][0]['state']['groups'][0]['color']=='#A86CDE'
  page.set_viewport_size({'width':350,'height':760});page.locator('#list').evaluate('e=>e.scrollTop=0');g.locator('.ghead').click(button='right');m.get_by_role('button',name='灰色',exact=True).click();expect(g).to_have_attribute('data-color','gray');assert g.evaluate("e=>getComputedStyle(e).borderTopStyle")=='none';assert g.locator('.group-icon').evaluate("e=>getComputedStyle(e).backgroundColor")=='rgba(0, 0, 0, 0)';assert req('view',{'bot':'A'})['state']['groups'][0]['color']=='gray'
  req('restart');page.reload();expect(g).to_have_attribute('data-color','gray');page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v028-gray-applied-350.png'))
  print('PASS anchored vertical context menu no tree reflow, right-click/ellipsis, key focus/escape/outside, 320 bottom clamp, custom HEX/native color input immediate confirmed save, invalid/preview cancel no writes, dark, restart, crossBot and export')
  b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)



