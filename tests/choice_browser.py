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
  g.locator('.ghead').click(button='right');expect(loc('button',name='外观',exact=True)).to_have_count(0)
  loc('menu').get_by_role('button',name='自定义颜色').click();d=loc('dialog',name='分组颜色');expect(d).to_be_visible();expect(d.locator('select')).to_have_count(0);expect(d.locator('.choice-option')).to_have_count(0)
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v026-color-popup-350.png'))
  expect(d.get_by_label('自定义颜色 HEX')).to_be_focused()
  before=req('view',{'bot':'A'})['state'];page.keyboard.press('Escape');expect(d).to_have_count(0);assert req('view',{'bot':'A'})['state']==before
  expect(g.get_by_role('button',name='管理 数据分析')).to_be_focused()
  g.locator('.ghead').click(button='right');loc('menu').get_by_role('button',name='紫色',exact=True).click();expect(g).to_have_attribute('data-color','2');expect(d).to_have_count(0)
  assert req('view',{'bot':'A'})['state']['groups'][0]['color']=='2'
  g.locator('.ghead').click(button='right');loc('menu').get_by_role('button',name='分组图标',exact=True).click();d=loc('dialog',name='分组图标');expect(d.locator('.choice-glyph svg')).to_have_count(9);expect(d.locator('select')).to_have_count(0)
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v026-group-icon-popup-350.png'));d.get_by_role('button',name='星标',exact=True).click();expect(d).to_have_count(0);assert req('view',{'bot':'A'})['state']['groups'][0]['icon']=='star'
  page.locator('.row[data-chat=review]').click(button='right');loc('menuitem',name='会话图标',exact=True).click();d=loc('dialog',name='会话图标');expect(d.get_by_role('button',name='无图标')).to_have_attribute('aria-pressed','true');expect(d.locator('select')).to_have_count(0)
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v026-chat-icon-popup-350.png'));d.get_by_role('button',name='图表',exact=True).click();expect(page.locator('.row[data-chat=review] .open svg:not(.status-glyph)')).to_have_count(1)
  req('restart');page.reload();expect(g).to_have_attribute('data-color','2');expect(page.locator('.row[data-chat=review] .open svg:not(.status-glyph)')).to_have_count(1)
  page.locator('.row[data-chat=review]').click(button='right');loc('menuitem',name='会话图标',exact=True).click();loc('dialog',name='会话图标').get_by_role('button',name='无图标').click();expect(page.locator('.row[data-chat=review] .open svg:not(.status-glyph)')).to_have_count(0)
  loc('button',name='更多选项').click();loc('menuitem',name='设置',exact=True).click();loc('button',name='分组外观',exact=True).click();expect(loc('button',name='分组颜色 数据分析')).to_be_visible();page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v026-settings-appearance-350.png'))
  loc('button',name='分组颜色 数据分析').click();d=loc('dialog',name='分组颜色');page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v026-settings-color-popup-350.png'));before=req('view',{'bot':'A'})['state'];page.mouse.click(1,1);expect(d).to_have_count(0);assert req('view',{'bot':'A'})['state']==before
  loc('button',name='分组颜色 数据分析').click();page.emulate_media(color_scheme='dark');page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v026-color-popup-dark-350.png'));d.get_by_role('button',name='无色').click();assert req('view',{'bot':'A'})['state']['groups'][0]['color']=='none'
  page.emulate_media(color_scheme='light');loc('button',name='‹ 返回').click();loc('button',name='‹ 返回').click();expect(g).to_have_attribute('data-color','none')
  loc('tab',name='操作').click();expect(loc('tab',name='操作')).to_have_attribute('aria-selected','true');expect(loc('tab',name='操作')).not_to_be_disabled();assert page.locator('.g[data-color=none]').count()==0;loc('tab',name='衡').click();expect(g).to_have_attribute('data-color','none')
  assert page.locator('select[aria-label="分组颜色"],select[aria-label="分组图标"],select[aria-label="会话图标"]').count()==0
  print('PASS unified three entrypoints: popup color/icon immediate saves, light/dark, ESC/outside no write, focus, no old select, no icon removal, restart, Bot isolation, settings reuse')
  b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)


