from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json
root=Path(__file__).resolve().parents[1]
proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/long-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(name,p=None):
    proc.stdin.write(json.dumps({'name':name,'p':p or {}},ensure_ascii=False)+'\n');proc.stdin.flush()
    r=json.loads(proc.stdout.readline());assert r['ok'],r
    return r.get('data')
try:
 with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':520},color_scheme='light')
    page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));page.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}")
    loc=page.get_by_role
    page.goto((root/'panel/index.html').as_uri());expect(page.locator('.row')).to_have_count(57)
    expect(page.locator('.pinned')).to_have_count(1)
    assert page.locator('.pinned').evaluate('(e)=>getComputedStyle(e).position')=='sticky'
    assert page.locator('.ghead[aria-expanded=true] .meta').count()==0
    # A real browser scrolled viewport, not a simulated control.
    def scroll_to(id):
      page.evaluate("(id)=>{const l=document.querySelector('#list'),r=[...l.querySelectorAll('[data-chat]')].find(e=>e.dataset.chat===id);l.scrollTop+=r.getBoundingClientRect().top-l.getBoundingClientRect().top-66}",id)
      page.wait_for_timeout(650)
    def check_pinned():
      m=page.evaluate("()=>{const l=document.querySelector('#list'),h=document.querySelector('.pinned'),g=document.querySelector('.ghead');return {top:l.getBoundingClientRect().top,home:h.getBoundingClientRect().top,group:g.getBoundingClientRect().top,scroll:l.scrollTop}}")
      assert m['scroll']>100 and abs(m['top']-m['home'])<=2 and m['group']<m['top'],m
    page.wait_for_timeout(450);scroll_to('c28');check_pinned();a=req('readAnchor',{'bot':'A'});assert a and a['chat']=='c28',a
    page.screenshot(path=str(root/'evidence/v019-long-scroll-350.png'))
    loc('tab',name='测试助手').click();expect(page.locator('.row')).to_have_count(30)
    page.wait_for_timeout(450);scroll_to('b18');check_pinned();z=req('readAnchor',{'bot':'B'});assert z and z['chat']=='b18',z
    loc('tab',name='工作助手').click();expect(page.locator('.row')).to_have_count(57);page.wait_for_timeout(450)
    actual=page.locator('[data-chat=c28]').bounding_box()['y']-page.locator('#list').bounding_box()['y'];assert abs(actual-a['offset'])<=3,(actual,a)
    req('restart');page.reload();expect(page.locator('.row')).to_have_count(57);page.wait_for_timeout(450)
    actual=page.locator('[data-chat=c28]').bounding_box()['y']-page.locator('#list').bounding_box()['y'];assert abs(actual-a['offset'])<=3,(actual,a)
    loc('tab',name='测试助手').click();page.wait_for_timeout(450);actual=page.locator('[data-chat=b18]').bounding_box()['y']-page.locator('#list').bounding_box()['y'];assert abs(actual-z['offset'])<=3,(actual,z)
    loc('tab',name='工作助手').click();expect(page.locator('.row')).to_have_count(57);page.wait_for_timeout(400)
    page.locator('#list').evaluate('(e)=>e.scrollTop=0')
    loc('button',name='更多选项').click();loc('menuitem',name='整理会话').click();expect(page.locator('.bulk')).to_be_visible()
    assert page.locator('.pinned input').count()==0
    for i in range(1,9):loc('checkbox',name='选择 任务会话 '+str(i).zfill(2),exact=True).check()
    expect(page.locator('.bulk strong')).to_have_text('已选 8 条')
    page.set_viewport_size({'width':350,'height':680});page.locator('#list').evaluate('(e)=>e.scrollTop=0');page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v019-batch-eight-350.png'));page.set_viewport_size({'width':350,'height':520})
    page.get_by_label('批量目标分组').select_option(label='专项任务');loc('button',name='批量移动').click()
    expect(page.locator('.bulk strong')).to_have_text('已选 0 条')
    for i in range(1,9):loc('checkbox',name='选择 任务会话 '+str(i).zfill(2),exact=True).check()
    loc('button',name='批量隐藏').click();expect(page.locator('.row')).to_have_count(49);expect(loc('button',name='撤销隐藏')).to_be_visible()
    loc('button',name='撤销隐藏').click();expect(page.locator('.row')).to_have_count(57)
    loc('button',name='退出整理').click();expect(page.locator('.bulk')).to_have_count(0);assert page.locator('.row input').count()==0
    # Hidden destination is actual group, secondary page only returns/local actions.
    row=page.locator('[data-chat=c1]');row.click(button='right');loc('menuitem',name='隐藏会话').click();expect(page.locator('.row')).to_have_count(56)
    loc('button',name='更多选项').click();loc('menuitem',name='已隐藏会话（1）').click();expect(page.locator('.hidden-bot')).to_have_text('当前 Bot：工作助手');expect(page.locator('.destination')).to_have_text('恢复至 专项任务');expect(loc('button',name='更多选项')).not_to_be_visible();loc('button',name='恢复 任务会话 01').click();expect(page.locator('.hidden-row')).to_have_count(0);loc('button',name='‹ 返回').click()
    # Folded group time only; unfolded group head omits.
    g=page.locator('section.g').filter(has=loc('button',name='▾ 日常工作',exact=True));expect(g.locator('.ghead .meta')).to_have_count(0);g.locator('.fold').click()
    folded=page.locator('section.g').filter(has=loc('button',name='▸ 日常工作',exact=True));expect(folded.locator('.ghead .meta')).to_have_count(1);folded.locator('.fold').click()
    # Settings guard: unchanged exit no prompt, actual edit cannot disappear.
    def settings():
      loc('button',name='更多选项').click();loc('menuitem',name='设置',exact=True).click()
    settings();expect(loc('button',name='新建分组')).not_to_be_visible();loc('button',name='‹ 返回').click();expect(page.locator('.draft-warning')).to_have_count(0)
    settings();loc('checkbox',name='显示会话数量').uncheck();loc('button',name='‹ 返回').click();expect(page.locator('.draft-warning')).to_be_visible();loc('button',name='继续编辑').click();expect(loc('checkbox',name='显示会话数量')).not_to_be_checked();loc('button',name='‹ 返回').click();loc('button',name='放弃并返回').click();expect(page.locator('.tab[aria-selected=true] .badge')).to_have_text('58')
    # R01 export warning and fresh roundtrip. Close a grouped fake row only.
    req('closeForTest',{'chat':'c9'});loc('button',name='更多选项').click();loc('menuitem',name='刷新会话').click();expect(page.locator('.row')).to_have_count(56)
    settings();loc('button',name='导出配置').click();expect(page.get_by_text('导出已跳过',exact=False)).to_be_visible();text=loc('textbox',name='导出 JSON').input_value();cfg=json.loads(text);assert cfg['skippedReferences']>=1;assert all(l['chat']!='c9' for l in cfg['bots'][0]['state']['links'])
    loc('button',name='‹ 返回').click();loc('button',name='导入配置').click();loc('textbox',name='导入 JSON').fill(text);loc('button',name='预览导入').click();expect(loc('button',name='确认导入')).to_be_visible();loc('button',name='确认导入').click();expect(page.locator('.row')).to_have_count(56);settings();loc('button',name='导入配置').click()
    # Change distribution at same counts; preview is read only and concrete.
    first=next(x for x in cfg['bots'] if x['bot']=='A');groups=first['state']['groups'];g1=next(g['id'] for g in groups if g['name']=='日常工作');g2=next(g['id'] for g in groups if g['name']=='专项任务')
    for link in first['state']['links']:
      if link['chat']=='c1':link['group']=g1
      if link['chat']=='c10':link['group']=g2
    cfg['preferences']['showTime']=False
    text=json.dumps(cfg,ensure_ascii=False);loc('textbox',name='导入 JSON').fill(text);before=req('snapshot');loc('button',name='预览导入').click();expect(page.locator('.settings-preview')).to_be_visible();assert '归组 49 → 49' in page.locator('.settings-preview').inner_text()
    page.locator('details.import-details summary').click();expect(page.get_by_text('工作助手 · 会话归组 · 任务会话 01',exact=True)).to_be_visible();expect(page.get_by_text('专项任务 → 日常工作',exact=True)).to_be_visible();expect(page.get_by_text('全局 · 设置 · 显示最近活动时间',exact=True)).to_be_visible();assert req('snapshot')==before
    page.set_viewport_size({'width':350,'height':820});page.locator('#list').evaluate('(e)=>e.scrollTop=0');page.screenshot(path=str(root/'evidence/v019-import-detail-350.png'));page.set_viewport_size({'width':350,'height':520})
    loc('button',name='‹ 返回').click();expect(page.locator('.draft-warning')).to_be_visible();loc('button',name='继续编辑').click();expect(loc('textbox',name='导入 JSON')).to_have_value(text)
    loc('button',name='确认导入').click();expect(page.locator('.row')).to_have_count(56);expect(page.locator('.meta')).to_have_count(0)
    req('saveAnchor',{'bot':'A','chat':'c28','offset':66});req('closeForTest',{'chat':'c28'});page.reload();expect(page.locator('.row')).to_have_count(55);page.wait_for_timeout(450);assert page.locator('#list').evaluate('(e)=>e.scrollTop')==0
    print('PASS: 57 children sticky home actual scroll, two Bot anchor restart, eight atomic batch and undo, hidden destination, secondary pages draft guard, R01 own export, same-count concrete import preview read-only and confirm')
    b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)

