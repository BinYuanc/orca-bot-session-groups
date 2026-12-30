from pathlib import Path
import subprocess,json
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/browser-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(name,p=None):
    proc.stdin.write(json.dumps({'name':name,'p':p or {}},ensure_ascii=False)+'\n');proc.stdin.flush()
    r=json.loads(proc.stdout.readline());assert r['ok'],r
    return r.get('data')
try:
 with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    page=browser.new_page(viewport={'width':320,'height':660});page.expose_function('bridge',lambda name,p:req(name.split('.')[-1],p))
    page.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)},files:{saveAs:async(o)=>{window.savedJson=o;return {status:'saved'}}}}")
    loc=page.get_by_role
    page.goto((root/'panel/index.html').as_uri());expect(loc('button',name='核对货量',exact=True)).to_be_visible()
    expect(loc('tab',name='alpha')).to_have_attribute('aria-selected','true')
    expect(page.locator('.tab[aria-selected=true] .badge')).to_have_text('3')
    expect(page.locator('.pinned').get_by_role('button',name='主聊天')).to_be_visible()
    assert page.locator('.pinned [draggable=true]').count()==0
    assert page.get_by_role('textbox').count()==0
    assert page.locator('.row').filter(has=loc('button',name='核对货量')).locator('.meta').count()==0
    assert page.locator('.pinned .meta').count()==1
    loc('button',name='新建分组').click();loc('textbox',name='分组名称').fill('工厂验收');loc('button',name='保存',exact=True).click()
    group=page.locator('section').filter(has=loc('button',name='▾ 工厂验收',exact=True));expect(group).to_be_visible()
    color=group.get_attribute('data-color');assert color in ('0','1','2','3','4','5')
    page.locator('.row').filter(has=loc('button',name='工具验收',exact=True)).drag_to(group.locator('.ghead'))
    expect(group.get_by_role('button',name='工具验收',exact=True)).to_be_visible()
    group.get_by_role('button',name='工具验收',exact=True).click();expect(page.get_by_role('status')).to_have_text('已打开原会话');assert req('last')==['bot','chats','open','x2','--bot','alpha','--focus']
    expect(group.locator('.row.selected')).to_have_count(1)
    group.locator('.fold').click();expect(page.get_by_role('button',name='工具验收',exact=True)).to_have_count(0)
    req('restart');page.reload();expect(loc('button',name='▸ 工厂验收')).to_be_visible();assert page.locator('section').filter(has=loc('button',name='▸ 工厂验收',exact=True)).get_attribute('data-color')==color
    loc('tab',name='beta').click();expect(loc('button',name='日历检查',exact=True)).to_be_visible();assert not page.get_by_text('工厂验收').count();assert page.locator('.pinned').count()==0
    loc('tab',name='alpha').click();loc('button',name='▸ 工厂验收').click();expect(group.get_by_role('button',name='工具验收',exact=True)).to_be_visible()
    page.locator('.row').filter(has=loc('button',name='核对货量',exact=True)).hover();loc('button',name='移动 核对货量',exact=True).click();loc('menuitem',name='移动到分组').click();loc('menu',name='移动到分组').get_by_role('menuitem',name='工厂验收',exact=True).click();expect(group.get_by_role('button',name='核对货量',exact=True)).to_be_visible()
    group.locator('.row').filter(has=loc('button',name='核对货量',exact=True)).click(button='right');loc('menuitem',name='隐藏会话',exact=True).click()
    expect(group.get_by_role('button',name='核对货量',exact=True)).to_have_count(0)
    expect(group.locator('.count')).to_have_text('1');expect(page.locator('.tab[aria-selected=true] .badge')).to_have_text('2')
    req('restart');page.reload();expect(loc('button',name='▾ 工厂验收',exact=True)).to_be_visible();expect(page.locator('.tab[aria-selected=true] .badge')).to_have_text('2')
    loc('tab',name='beta').click();expect(loc('button',name='日历检查',exact=True)).to_be_visible();loc('button',name='更多选项').click();expect(loc('menuitem',name='已隐藏会话（0）')).to_be_visible();page.keyboard.press('Escape');loc('tab',name='alpha').click();expect(group.get_by_role('button',name='工具验收',exact=True)).to_be_visible()
    loc('button',name='更多选项').click();loc('menuitem',name='已隐藏会话（1）').click();expect(page.locator('.hidden-row')).to_have_count(1)
    loc('button',name='恢复 核对货量').click();expect(page.locator('.hidden-row')).to_have_count(0);loc('button',name='‹ 返回').click();expect(group.get_by_role('button',name='核对货量',exact=True)).to_be_visible()
    group.locator('.ghead').hover();loc('button',name='管理 工厂验收').click();loc('menuitem',name='重命名').click();loc('textbox',name='分组名称').fill('归档');page.keyboard.press('Enter')
    page.locator('section').filter(has=loc('button',name='▾ 归档',exact=True)).locator('.ghead').click(button='right');loc('menuitem',name='解散分组').click();loc('menuitem',name='确认解散分组（会话保留）').click()
    expect(page.locator('section')).to_have_count(1);expect(loc('button',name='工具验收',exact=True)).to_be_visible();expect(loc('button',name='核对货量',exact=True)).to_be_visible()
    # Hide two ordinary sessions and restore all in a single panel-only operation.
    for title in ('工具验收','核对货量'):
      page.locator('.row').filter(has=loc('button',name=title,exact=True)).click(button='right');loc('menuitem',name='隐藏会话',exact=True).click()
      expect(loc('button',name=title,exact=True)).to_have_count(0)
    expect(page.locator('.tab[aria-selected=true] .badge')).to_have_text('1')
    expect(loc('button',name='主聊天',exact=True)).to_be_visible()
    loc('button',name='更多选项').click();loc('menuitem',name='已隐藏会话（2）').click()
    expect(page.locator('.hidden-row')).to_have_count(2);loc('button',name='恢复全部').click();expect(page.locator('.hidden-row')).to_have_count(0)
    loc('button',name='‹ 返回').click();expect(page.locator('.tab[aria-selected=true] .badge')).to_have_text('3')

    # v015 settings, manual ordering and visuals.
    def settings():
        loc('button',name='更多选项').click();loc('menuitem',name='设置',exact=True).click()
    def save_back():
        loc('button',name='保存设置').click();expect(page.get_by_role('status')).to_have_text('设置已保存');loc('button',name='‹ 返回').click()
    def gsection(n):
        return page.locator('section.g').filter(has=page.get_by_role('button',name='▾ '+n,exact=True))
    def choose_row(n):
        r=page.locator('.row').filter(has=loc('button',name=n,exact=True));r.click(button='right');return r
    def create(n):
        loc('button',name='新建分组').click();loc('textbox',name='分组名称').fill(n);loc('button',name='保存',exact=True).click()
    expect(page.locator('.row .open svg:not(.status-glyph)')).to_have_count(0)
    assert page.locator('.pinned').evaluate('(e)=>getComputedStyle(e).paddingLeft')=='0px'
    assert page.locator('.row').first.evaluate('(e)=>getComputedStyle(e,"::before").content')!='none'
    compact=page.locator('.row').first.bounding_box()['height']
    settings();loc('checkbox',name='显示最近活动时间').uncheck();loc('checkbox',name='显示会话数量').uncheck();page.get_by_label('列表密度').select_option('comfortable');page.get_by_label('组内会话排序').select_option('manual');loc('checkbox',name='记住各 Bot 的展开状态').uncheck();save_back()
    expect(page.locator('.meta')).to_have_count(0);expect(page.locator('.count:visible,.badge:visible')).to_have_count(0)
    assert page.locator('.row').first.bounding_box()['height']>compact
    choose_row('核对货量');loc('menuitem',name='会话图标',exact=True).click();loc('dialog',name='会话图标').get_by_role('button',name='星标',exact=True).click();expect(page.locator('.row').filter(has=loc('button',name='核对货量')).locator('.open svg:not(.status-glyph)')).to_have_count(1)
    req('restart');page.reload();expect(page.locator('.row').filter(has=loc('button',name='核对货量')).locator('.open svg:not(.status-glyph)')).to_have_count(1)
    choose_row('核对货量');loc('menuitem',name='会话图标',exact=True).click();loc('dialog',name='会话图标').get_by_role('button',name='无图标',exact=True).click();expect(page.locator('.row').filter(has=loc('button',name='核对货量')).locator('.open svg:not(.status-glyph)')).to_have_count(0)
    create('G1');create('G2')
    choose_row('工具验收');loc('menuitem',name='移动到分组').click();loc('menu',name='移动到分组').get_by_role('menuitem',name='G1',exact=True).click();expect(gsection('G1').locator('.row')).to_have_count(1)
    choose_row('核对货量');loc('menuitem',name='移动到分组').click();loc('menu',name='移动到分组').get_by_role('menuitem',name='G1',exact=True).click();expect(gsection('G1').locator('.row')).to_have_count(2)
    choose_row('核对货量');loc('menuitem',name='上移会话').click();expect(gsection('G1').locator('.row .name').first).to_have_text('核对货量')
    gsection('G2').locator('.ghead').hover();handle=gsection('G2').locator('.ghead > .sort-grip').bounding_box();dest=gsection('G1').bounding_box();page.mouse.move(handle['x']+8,handle['y']+10);page.mouse.down();page.mouse.move(handle['x']+8,dest['y']+6,steps=12);page.wait_for_timeout(200);page.mouse.up();expect(page.locator('.g .fold .name').first).to_have_text('G2')
    gsection('G1').locator('.ghead').click(button='right');loc('menu').get_by_role('button',name='紫色',exact=True).click();gsection('G1').locator('.ghead').click(button='right');loc('menu').get_by_role('button',name='分组图标',exact=True).click();loc('dialog',name='分组图标').get_by_role('button',name='图表',exact=True).click();expect(gsection('G1')).to_have_attribute('data-color','2')
    req('restart');page.reload();expect(page.locator('.g .fold .name').first).to_have_text('G2');expect(gsection('G1').locator('.row .name').first).to_have_text('核对货量');expect(gsection('G1')).to_have_attribute('data-color','2')
    gsection('G1').locator('.fold').click();expect(loc('button',name='▸ G1')).to_be_visible();loc('tab',name='beta').click();expect(loc('button',name='日历检查',exact=True)).to_be_visible();loc('tab',name='alpha').click();expect(gsection('G1').locator('.row')).to_have_count(2)
    settings();page.get_by_label('组内会话排序').select_option('recent');page.get_by_label('分组排序').select_option('recent');loc('checkbox',name='记住各 Bot 的展开状态').check();loc('checkbox',name='显示最近活动时间').check();loc('checkbox',name='显示会话数量').check();page.get_by_label('列表密度').select_option('compact');save_back()
    expect(page.locator('.g .fold .name').first).to_have_text('G1');expect(gsection('G1').locator('.row .name').first).to_have_text('工具验收')
    assert page.locator('.meta').count()>0;assert page.locator('.count').count()>0
    gsection('G1').locator('.fold').click();expect(loc('button',name='▸ G1')).to_be_visible();req('restart');page.reload();expect(loc('button',name='▸ G1')).to_be_visible();loc('button',name='▸ G1').click()
    settings();page.get_by_label('组内会话排序').select_option('manual');page.get_by_label('分组排序').select_option('manual');save_back();expect(page.locator('.g .fold .name').first).to_have_text('G2');expect(gsection('G1').locator('.row .name').first).to_have_text('核对货量')
    choose_row('工具验收');loc('menuitem',name='会话图标',exact=True).click();loc('dialog',name='会话图标').get_by_role('button',name='文档',exact=True).click();expect(page.locator('.row').filter(has=loc('button',name='工具验收')).locator('.open svg:not(.status-glyph)')).to_have_count(1)
    settings();loc('button',name='导出配置').click();text=loc('textbox',name='导出 JSON').input_value();conf=json.loads(text);loc('button',name='保存 JSON 文件').click();expect(page.get_by_role('status')).to_have_text('JSON 已保存');assert page.evaluate('window.savedJson.data')==text;assert page.evaluate('window.savedJson.mimeType')=='application/json'
    assert conf['format']=='orca-session-groups' and conf['version']==1 and 'NEVER_SHOW' not in text
    assert any(g['name']=='G1' and g['color']=='2' and g['icon']=='chart' for b in conf['bots'] for g in b['state']['groups'])
    assert any(i['chat']=='x2' and i['icon']=='book' for b in conf['bots'] for i in b['state']['icons'])
    loc('button',name='‹ 返回').click();loc('button',name='导入配置').click();loc('textbox',name='导入 JSON').fill('{');loc('button',name='预览导入').click();expect(page.get_by_role('status')).to_contain_text('JSON 格式错误');expect(loc('button',name='确认导入')).to_have_count(0)
    bad=json.loads(text);bad['bots'][0]['bot']='foreign';loc('textbox',name='导入 JSON').fill(json.dumps(bad,ensure_ascii=False));loc('button',name='预览导入').click();expect(page.get_by_role('status')).to_contain_text('未知 Bot');expect(loc('button',name='确认导入')).to_have_count(0)
    conf['bots'][0]['state']['groups'][0]['name']='导入后组';conf['preferences']['showCount']=False
    page.locator('input[type=file]').set_input_files({'name':'backup.json','mimeType':'application/json','buffer':json.dumps(conf,ensure_ascii=False).encode('utf-8')});expect(loc('textbox',name='导入 JSON')).to_have_value(json.dumps(conf,ensure_ascii=False));loc('button',name='预览导入').click();expect(page.locator('.settings-preview')).to_be_visible()
    exported=req('exportConfig');assert not any(g['name']=='导入后组' for b in exported['bots'] for g in b['state']['groups'])
    loc('button',name='确认导入').click();expect(page.locator('.g .fold .name').first).to_have_text('导入后组');expect(page.locator('.count:visible,.badge:visible')).to_have_count(0)
    req('restart');page.reload();expect(page.locator('.g .fold .name').first).to_have_text('导入后组');expect(page.locator('.count:visible,.badge:visible')).to_have_count(0)

    assert not page.get_by_text('NEVER_SHOW').count()
    for width in (280,320,350,430):
        page.set_viewport_size({'width':width,'height':660});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    print('PASS: actual HTML + worker with synthetic CLI/storage: original tasks PLUS full-width Home, no default child icons, custom/cancel icons, settings toggles/density, both sorts and manual persist, group style, fold memory, local JSON file import and saveAs bridge, preview/no-write, confirm/restore; widths 280/320/350/430')
    browser.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)




