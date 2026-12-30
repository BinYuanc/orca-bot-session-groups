from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json
root=Path(__file__).resolve().parents[1];proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/status-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(n,p={}):
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':760},color_scheme='light');page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));page.add_init_script('window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}');loc=page.get_by_role
  page.goto((root/'panel/index.html').as_uri());expect(page.locator('.waiting-row')).to_have_count(3);page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v034-clean-tree-350.png'))
  def bento():loc('button',name='Bento 总览').click();expect(page.locator('.bento-card.working')).to_have_count(1)
  def order(x):
   expect(page.locator('.bento-section h3')).to_have_text(x);assert page.locator('.bento-section').count()==len(x);assert page.locator('#activity-summary').count()==0
  w='进行中';f='重点 · 已编号';r='最近活跃';n='等你拍板';bento();order([n,w,f,r]);page.screenshot(path=str(root/'evidence/v034-bento-wait-focus.png'))
  for title in ['衡 · 货量口径复核','操作 · 异常修复需确认','操作 · 操作待办']:loc('button',name='收起本次提醒：'+title,exact=True).click()
  order([w,f,r]);expect(page.locator('.bento-card.needs')).to_have_count(0);expect(page.locator('.bento-section').filter(has_text=n)).to_have_count(0);page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v034-bento-no-wait.png'));loc('button',name='已收起提醒（3）').click();loc('button',name='恢复提醒：衡 · 货量口径复核').click();order([n,w,f,r]);expect(page.locator('.bento-card.focus')).to_have_count(1)
  # Visible numbered slot is cleared through actual UI; B hidden slot remains and is not shown in focus.
  loc('button',name='编号跳转').click();expect(loc('button',name='清除编号 3')).to_be_visible();loc('button',name='清除编号 3').click();expect(loc('button',name='跳转编号 3')).to_be_disabled();loc('button',name='‹ 返回').click();page.wait_for_timeout(100);req('restart');page.reload();expect(page.locator('.waiting-row')).to_have_count(1);bento();order([n,w,r,f]);expect(page.locator('.bento-card.focus')).to_have_count(0);assert req('listSlots')['slots'][0]['slot']==1;page.screenshot(path=str(root/'evidence/v034-bento-wait-no-focus.png'))
  loc('button',name='收起本次提醒：衡 · 货量口径复核').click();order([w,r,f]);expect(page.locator('.bento-section').filter(has_text=n)).to_have_count(0);page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v034-bento-neither.png'));page.locator('.bento-card.working .bento-open').click();assert req('lastOpen')==['bot','chats','open','run','--bot','衡','--focus']
  req('fail',{'on':True});req('restart');page.reload();expect(page.locator('.waiting-row')).to_have_count(0);loc('button',name='Bento 总览').click();order([w,r,f]);expect(page.locator('.bento-note').last).to_contain_text('未覆盖原生 asks');expect(page.locator('.bento-section .bento-count').first).to_have_text('—');assert req('status')['partial'];assert page.locator('.bento-section .bento-count').last.inner_text()=='0';assert req('view',{'bot':'B'})['state']['hidden']==['hidden'];print('PASS Bento four combinations; dismiss/restore reorders; hidden slot not focus; no empty wait section, real click, incomplete counts not zero; no status row');b.close()
finally:proc.stdin.close();proc.wait(timeout=5)