from pathlib import Path
import subprocess,json,sys
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/browser-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(name,p=None):
    proc.stdin.write(json.dumps({'name':name,'p':p or {}},ensure_ascii=True)+'\n');proc.stdin.flush()
    r=json.loads(proc.stdout.readline());assert r['ok'],r
    return r.get('data')
try:
 with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    page=browser.new_page(viewport={'width':320,'height':660});page.expose_function('bridge',lambda name,p:req(name.split('.')[-1],p))
    page.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}")
    loc=page.get_by_role
    page.goto((root/'panel/index.html').as_uri());expect(loc('button',name='核对货量',exact=True)).to_be_visible()
    loc('button',name='新建分组',exact=False).click();loc('textbox',name='分组名称').fill('工厂验收');loc('button',name='保存',exact=True).click()
    group=page.locator('section').filter(has=loc('button',name='▾ 工厂验收',exact=True));expect(group).to_be_visible()
    page.locator('.row').filter(has=loc('button',name='工具验收',exact=True)).drag_to(group.locator('.ghead'))
    expect(group.get_by_role('button',name='工具验收',exact=True)).to_be_visible()
    group.get_by_role('button',name='工具验收',exact=True).click();expect(page.get_by_role('status')).to_have_text('已打开原会话');assert req('last')==['bot','chats','open','x2','--bot','alpha','--focus']
    group.locator('.fold').click();expect(page.get_by_role('button',name='工具验收',exact=True)).to_have_count(0)
    req('restart');page.reload();expect(loc('button',name='▸ 工厂验收')).to_be_visible()
    page.locator('#bots').select_option('B');expect(loc('button',name='日历检查',exact=True)).to_be_visible();assert not page.get_by_text('工厂验收').count()
    page.locator('#bots').select_option('A');loc('button',name='▸ 工厂验收').click();expect(group.get_by_role('button',name='工具验收',exact=True)).to_be_visible()
    loc('button',name='移动 核对货量',exact=True).click();page.get_by_label('移动到分组').select_option(label='工厂验收');expect(group.get_by_role('button',name='核对货量',exact=True)).to_be_visible()
    assert not page.get_by_text('NEVER_SHOW').count()
    for width in (280,320,430):
        page.set_viewport_size({'width':width,'height':660});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    (root/'evidence').mkdir(exist_ok=True)
    page.set_viewport_size({'width':320,'height':580});page.screenshot(path=str(root/'evidence/right-panel-fixture.png'))
    loc('button',name='管理 工厂验收').click();loc('button',name='重命名').click();loc('textbox',name='分组名称').fill('归档');loc('button',name='保存').click()
    loc('button',name='管理 归档').click();loc('button',name='移除分组').click();loc('button',name='移除分组').click()
    expect(page.locator('section')).to_have_count(1);expect(loc('button',name='工具验收',exact=True)).to_be_visible();expect(loc('button',name='核对货量',exact=True)).to_be_visible()
    print('PASS: real HTML + real worker core / synthetic CLI + storage; create, drag, open argv, fold/reload, bot isolation, menu move, rename, remove, no text leakage, widths 280/320/430')
    browser.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)
