from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json
root=Path(__file__).resolve().parents[1];proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/status-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(n,p):
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush()
 r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':760},color_scheme='light')
  page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));page.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}")
  page.goto((root/'panel/index.html').as_uri());expect(page.locator('.waiting-row')).to_have_count(3)
  g=page.locator('.g').filter(has_text='数据分析').first;g.locator('.ghead').click(button='right');expect(page.get_by_role('button',name='外观',exact=True)).to_be_visible();page.screenshot(path=str(root/'evidence/v024-color-menu-350.png'))
  page.get_by_role('button',name='外观',exact=True).click();expect(page.get_by_label('分组颜色')).to_be_visible();page.get_by_label('分组颜色').select_option('2');page.screenshot(path=str(root/'evidence/v024-color-control-350.png'))
  page.get_by_role('button',name='保存',exact=True).click();expect(page.locator('.g[data-color="2"]')).to_have_count(1);assert req('view',{'bot':'A'})['state']['groups'][0]['color']=='2';print('PASS current color support group right-click -> 外观 -> 分组颜色 -> 保存, persisted purple')
  b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)

