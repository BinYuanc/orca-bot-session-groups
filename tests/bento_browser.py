from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json,time
root=Path(__file__).resolve().parents[1];proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/status-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(name,p=None):
 proc.stdin.write(json.dumps({'name':name,'p':p or {}},ensure_ascii=False)+'\n');proc.stdin.flush()
 r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':760},color_scheme='light')
  page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));page.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}")
  loc=page.get_by_role;page.goto((root/'panel/index.html').as_uri());expect(page.locator('.waiting-row')).to_have_count(3)
  assert page.locator('.g[data-color]').first.evaluate("e=>getComputedStyle(e).borderRadius")=='0px'
  assert page.locator('.row').first.evaluate("e=>getComputedStyle(e,'::before').display")=='block'
  assert page.locator('.row[data-chat=done] .status-dot').evaluate("e=>getComputedStyle(e).color")=='rgb(49, 130, 91)'
  assert page.locator('.row[data-chat=done] .status-dot').evaluate("e=>getComputedStyle(e).animationName")=='none'
  assert page.locator('.row[data-chat=run] .status-dot .status-wave i').first.evaluate("e=>getComputedStyle(e).animationName")=='status-bars'
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v024-tree-350.png'))
  loc('button',name='收起本次提醒：衡 · 货量口径复核').click();expect(page.locator('.waiting-row')).to_have_count(2)
  loc('button',name='Bento 总览').click();expect(page.locator('.bento-page')).to_be_visible();expect(page.locator('.bento-card.needs')).to_have_count(2)
  expect(page.locator('.bento-card.needs').filter(has_text='异常修复需确认')).to_be_visible()
  expect(page.locator('.bento-card.working')).to_have_count(1)
  expect(page.locator('.bento-card.focus')).to_have_count(1);expect(page.locator('.bento-card.focus')).to_contain_text('MCP 网关联调')
  assert '异常修复需确认' not in page.locator('.bento-cards').filter(has=page.locator('.bento-card.recent')).inner_text()
  assert '异常修复需确认' not in page.locator('.bento-cards').filter(has=page.locator('.bento-card.focus')).inner_text()
  expect(page.locator('.bento-card.recent').first).to_contain_text('MCP 网关联调')
  expect(page.get_by_text('未覆盖原生 asks',exact=False)).to_be_visible()
  loc('button',name='已收起提醒（1）').click();loc('button',name='恢复提醒：衡 · 货量口径复核').click();expect(page.locator('.bento-card.needs')).to_have_count(3)
  loc('button',name='打开 操作 · 异常修复需确认').click();assert req('lastOpen')==['bot','chats','open','hidden','--bot','操作','--focus']
  page.locator('.bento-card.working').get_by_role('button').click();assert req('lastOpen')==['bot','chats','open','run','--bot','衡','--focus']
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v024-bento-350.png'))
  for width in (320,350,450):
   page.set_viewport_size({'width':width,'height':760});assert page.locator('.bento-cards').first.evaluate("e=>getComputedStyle(e).gridTemplateColumns.split(' ').length")==2
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.set_viewport_size({'width':350,'height':760});page.emulate_media(color_scheme='dark');page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v024-bento-dark-350.png'));page.emulate_media(color_scheme='light')
  loc('button',name='收起本次提醒：衡 · 货量口径复核').click();expect(page.locator('.bento-card.needs')).to_have_count(2)
  loc('button',name='返回会话树').click();expect(page.locator('.waiting-zone .dismiss-x[aria-label^=收起本次提醒]')).to_have_count(2)
  req('newItem',{'bot':'衡','uid':'r3','chat':'review'});time.sleep(2.6);loc('button',name='更多选项').click();loc('menuitem',name='刷新状态').click();expect(page.locator('.waiting-row')).to_have_count(3)
  loc('button',name='Bento 总览').click();expect(page.locator('.bento-card.needs').filter(has_text='货量口径复核')).to_contain_text('3 待办')
  loc('button',name='返回会话树').click();loc('tab',name='操作').click();expect(page.locator('.row[data-chat=collision]')).to_be_visible();loc('tab',name='衡').click();expect(page.locator('.row[data-chat=run]')).to_be_visible()
  # No-color selectable, persistent in config; no native change.
  page.locator('.g').filter(has_text='数据分析').first.locator('.ghead').click(button='right');loc('menu').get_by_role('button',name='无色',exact=True).click();expect(page.locator('.g[data-color=none]')).to_have_count(1)
  assert req('view',{'bot':'A'})['state']['groups'][0]['color']=='none'
  loc('button',name='编号跳转').click();expect(page.get_by_role('dialog',name='编号跳转')).to_be_visible();expect(loc('button',name='跳转编号 1')).to_be_visible();page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v024-jump-350.png'));page.locator('.jump-page h2').click();page.keyboard.press('Escape');expect(page.locator('.jump-page')).to_have_count(0)
  loc('button',name='更多选项').click();loc('menuitem',name='设置',exact=True).click();expect(page.get_by_text('显示方式',exact=True)).to_be_visible();page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v024-settings-350.png'));loc('button',name='‹ 返回').click()
  req('fail',{'on':True});req('restart');page.reload();expect(page.locator('#activity-summary')).to_have_count(0);expect(page.locator('.row .status-dot:not(.unknown)')).to_have_count(0);loc('button',name='Bento 总览').click();expect(page.locator('.bento-card.needs')).to_have_count(0);expect(page.locator('.bento-section h3').first).to_have_text('进行中');expect(page.locator('.bento-section').filter(has_text='等你拍板')).to_have_count(0);expect(page.locator('.bento-note').last).to_contain_text('未覆盖原生 asks')
  print('PASS: flat tree with branches + green static circle-check completion, tree dismissal/Bento shared restore/new UID, real exact clicks, hidden absent focus/recent, actual timestamps, 320/350/450 2 columns, dark, Bot switch, no-color, jump dialog/Escape, settings and failure coverage')
  b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)


