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
  loc=page.get_by_role
  g=page.locator('.g').filter(has_text='数据分析').first
  g.locator('.ghead').click(button='right');expect(loc('button',name='分组颜色',exact=True)).to_be_visible()
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v025-color-menu-350.png'));loc('button',name='分组颜色',exact=True).click();expect(page.locator('.palette-option')).to_have_count(8);page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v025-color-palette-350.png'))
  loc('button',name='紫色',exact=True).click();expect(g).to_have_attribute('data-color','2');assert req('view',{'bot':'A'})['state']['groups'][0]['color']=='2'
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v025-color-applied-350.png'))
  req('restart');page.reload();expect(g).to_have_attribute('data-color','2');g.locator('.ghead').click(button='right');loc('button',name='分组颜色',exact=True).click();expect(loc('button',name='紫色',exact=True)).to_have_attribute('aria-pressed','true')
  page.emulate_media(color_scheme='dark');page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v025-color-dark-350.png'));loc('button',name='无色',exact=True).click();expect(g).to_have_attribute('data-color','none');assert req('view',{'bot':'A'})['state']['groups'][0]['color']=='none'
  page.emulate_media(color_scheme='light');req('restart');page.reload();expect(g).to_have_attribute('data-color','none')
  # Cross Bot untouched and old icon/style path still present.
  loc('tab',name='操作').click();assert page.locator('.g[data-color=none]').count()==0;loc('tab',name='衡').click();expect(g).to_have_attribute('data-color','none')
  g.locator('.ghead').click(button='right');loc('button',name='外观',exact=True).click();expect(page.get_by_label('分组图标')).to_be_visible()
  print('PASS direct group menu color palette, light/dark immediate update, no-color, restart persistence, cross-Bot isolation, existing icon/style preserved')
  b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)

