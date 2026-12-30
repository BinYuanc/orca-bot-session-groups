from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json
root=Path(__file__).resolve().parents[1]
proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/status-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(name,p=None):
    proc.stdin.write(json.dumps({'name':name,'p':p or {}},ensure_ascii=False)+'\n');proc.stdin.flush()
    r=json.loads(proc.stdout.readline());assert r['ok'],r
    return r.get('data')
try:
 with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':680},color_scheme='light')
    page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));page.add_init_script("""window.holdStatus=false;window.orca={plugin:{request:async(n,p={})=>{if(n==='groups.status'&&window.holdStatus)await new Promise(r=>window.releaseStatus=r);return window.bridge(n,p)}}}""")
    loc=page.get_by_role
    page.goto((root/'panel/index.html').as_uri());expect(page.locator('.waiting-row')).to_have_count(3)
    expect(page.locator('.row[data-chat=review] .status-dot')).to_have_class('status-dot needs')
    expect(page.locator('.row[data-chat=run] .status-dot')).to_have_class('status-dot working')
    expect(page.locator('.row[data-chat=done] .status-dot')).to_have_class('status-dot done')
    expect(page.locator('.row[data-chat=idle] .status-dot')).to_have_class('status-dot idle')
    expect(page.locator('.row[data-chat=unknown] .status-dot')).to_have_class('status-dot unknown')
    expect(page.locator('.row[data-chat=collision] .status-dot')).to_have_class('status-dot unknown')
    expect(page.locator('#activity-summary')).to_have_count(0);assert req('status')['partial']
    expect(page.locator('.waiting-row').filter(has_text='异常修复需确认')).to_contain_text('已隐藏')
    assert 'NEVER_SHOW' not in page.locator('body').inner_text()
    page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v022-status-and-waiting-350.png'))
    assert page.locator('.row[data-chat=run] .status-dot .status-wave i').first.evaluate("e=>getComputedStyle(e).animationName")=='status-bars'
    assert page.locator('.row[data-chat=done] .status-dot').evaluate("e=>getComputedStyle(e).animationName")=='none'
    page.emulate_media(reduced_motion='reduce');assert page.locator('.row[data-chat=run] .status-dot .status-wave i').first.evaluate("e=>getComputedStyle(e).animationName")=='none'
    page.emulate_media(reduced_motion='no-preference')
    loc('button',name='收起本次提醒：衡 · 货量口径复核').click();expect(page.locator('.waiting-row')).to_have_count(2)
    expect(page.locator('.row[data-chat=review] .status-dot')).to_have_class('status-dot needs')
    loc('button',name='更多选项').click();expect(loc('menuitem',name='已收起提醒').locator('.overflow-badge')).to_have_text('1');page.keyboard.press('Escape')
    req('restart');page.reload();expect(page.locator('.waiting-row')).to_have_count(2)
    loc('button',name='更多选项').click();loc('menuitem',name='已收起提醒').click();expect(loc('button',name='恢复提醒：衡 · 货量口径复核')).to_be_visible()
    page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v022-dismissed-350.png'))
    loc('button',name='恢复提醒：衡 · 货量口径复核').click();loc('button',name='‹ 返回').click();expect(page.locator('.waiting-row')).to_have_count(3)
    loc('button',name='操作 · 异常修复需确认',exact=True).click();expect(page.locator('#status')).to_have_text('已打开原会话')
    assert req('lastOpen')==['bot','chats','open','hidden','--bot','操作','--focus']
    assert req('view',{'bot':'B'})['state']['hidden']==['hidden']
    # delay a read-only refresh while switching Bot; stale result must not misbind duplicate IDs.
    page.evaluate('window.holdStatus=true')
    loc('button',name='更多选项').click();loc('menuitem',name='刷新状态').click()
    page.wait_for_function("typeof window.releaseStatus==='function'")
    loc('tab',name='操作').click();expect(page.locator('.row[data-chat=collision]')).to_be_visible()
    page.evaluate('window.holdStatus=false;window.releaseStatus()')
    expect(page.locator('.row[data-chat=collision] .status-dot')).to_have_class('status-dot needs')
    loc('tab',name='衡').click();expect(page.locator('.row[data-chat=collision] .status-dot')).to_have_class('status-dot unknown')
    # jump list keyboard is only active inside focused non-input panel region.
    loc('button',name='编号跳转').click();expect(loc('button',name='跳转编号 1')).to_be_visible();expect(loc('button',name='跳转编号 2')).to_be_disabled()
    expect(page.get_by_text('操作 · 已隐藏')).to_be_visible()
    page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v022-numbered-jump-350.png'))
    old=req('lastOpen');page.get_by_label('选择要编号的会话').focus();page.keyboard.press('3');assert req('lastOpen')==old
    page.locator('.jump-page h2').click();page.keyboard.press('3');expect(page.locator('#status')).to_have_text('已打开原会话');assert req('lastOpen')==['bot','chats','open','run','--bot','衡','--focus']
    loc('button',name='‹ 返回').click()
    page.locator('[data-chat=review]').click(button='right');loc('menuitem',name='设置编号').click();expect(loc('button',name='绑定编号 1')).to_be_visible()
    loc('button',name='绑定编号 1').click();expect(page.locator('.slot-confirm')).to_be_visible();loc('button',name='取消',exact=True).click()
    loc('button',name='绑定编号 1').click();loc('button',name='确认替换').click();expect(loc('button',name='跳转编号 1')).to_contain_text('货量口径复核')
    req('restart');page.reload();expect(page.locator('.waiting-row')).to_have_count(3)
    page.locator('.bar h1').click();page.keyboard.press('Control+j');expect(loc('button',name='跳转编号 1')).to_contain_text('货量口径复核')
    loc('button',name='清除编号 1').click();expect(loc('button',name='跳转编号 1')).to_be_disabled();assert req('view',{'bot':'A'})['chats']
    loc('button',name='‹ 返回').click();req('close',{'bot':'衡','chat':'run'});loc('button',name='编号跳转').click();expect(loc('button',name='跳转编号 3')).to_be_disabled()
    loc('button',name='‹ 返回').click()
    # fresh unavailable state must not falsely report zero or mark completed.
    req('fail',{'on':True});req('restart');page.reload();expect(page.locator('#activity-summary')).to_have_count(0);expect(page.locator('.waiting-row')).to_have_count(0)
    assert req('status')['partial'] and not page.locator('#activity-summary').count()
    assert page.locator('.row .status-dot:not(.unknown)').count()==0
    print('PASS: actual status+waiting UI, unknown/needs priority, duplicate Bot ID scope, hidden wait opening unchanged, delayed global refresh, number assignment/confirm/cancel/restart/clear/expired, panel focus keyboard and input non-capture, failure no false zero')
    b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)


