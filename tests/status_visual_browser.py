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
  loc=page.get_by_role;style=lambda q:page.locator(q).first.evaluate("e=>{const s=getComputedStyle(e);return {bg:s.backgroundColor,top:s.borderTopColor,left:s.borderLeftColor,animation:s.animationName,color:s.color,title:e.title,after:getComputedStyle(e,'::after').content}}")
  run=style('.row .status-dot.working');done=style('.row .status-dot.done');wait=style('.row .status-dot.needs');idle=style('.row .status-dot.idle');unknown=style('.row .status-dot.unknown')
  assert run['animation']=='none' and run['color']=='rgb(24, 125, 108)' and page.locator('.row .status-dot.working .status-wave i').count()==3 and style('.row .status-dot.working .status-wave i')['animation']=='status-bars'
  assert done['animation']=='none' and done['color']=='rgb(49, 130, 91)' and page.locator('.row .status-dot.done svg').first.evaluate("e=>getComputedStyle(e).stroke")=='rgb(49, 130, 91)' and page.locator('.row .status-dot.done svg circle').count()==1 and page.locator('.row .status-dot.done svg path').count()==1
  assert wait['animation']=='none' and wait['color']=='rgb(179, 97, 25)' and page.locator('.row .status-dot.needs svg').first.evaluate("e=>getComputedStyle(e).stroke")=='rgb(179, 97, 25)' and page.locator('.row .status-dot.needs svg path').count()==2
  assert '空闲' in idle['title'] and '未确认' in unknown['title'] and idle['color']!=done['color'] and page.locator('.row .status-dot.idle svg path').count()==1 and page.locator('.row .status-dot.unknown .status-unknown-core').count()>0
  page.emulate_media(reduced_motion='reduce');assert style('.row .status-dot.working .status-wave i')['animation']=='none';page.emulate_media(reduced_motion='no-preference')
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v027-states-active-350.png'))
  # remove all three confirmed waiting cards; verify no empty sticky area at all
  for title in ['衡 · 货量口径复核','操作 · 异常修复需确认','操作 · 操作待办']:
   loc('button',name='收起本次提醒：'+title,exact=True).click()
  expect(page.locator('.waiting-zone')).to_have_count(0);expect(page.locator('#activity-summary')).to_have_count(0);loc('button',name='更多选项').click();expect(loc('menuitem',name='已收起提醒').locator('.overflow-badge')).to_have_text('3');page.keyboard.press('Escape')
  expect(page.locator('.row[data-chat=review] .status-dot')).to_have_class('status-dot needs')
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v027-no-wait-350.png'))
  assert req('view',{'bot':'B'})['state']['hidden']==['hidden']
  loc('button',name='更多选项').click();loc('menuitem',name='已收起提醒',exact=True).click();expect(page.locator('.restore-reminder-row')).to_have_count(3);page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v027-restore-350.png'));loc('button',name='恢复提醒：衡 · 货量口径复核').click();expect(page.locator('.restore-reminder-row')).to_have_count(2);loc('button',name='‹ 返回').click();expect(page.locator('.waiting-row')).to_have_count(1)
  loc('button',name='Bento 总览').click();expect(page.locator('.bento-card.working .status-dot')).to_have_class('status-dot working');expect(page.locator('.bento-card.needs .status-dot')).to_have_class('status-dot needs');assert style('.bento-card.working .status-dot .status-wave i')['animation']=='status-bars'
  page.emulate_media(color_scheme='dark');expect(page.locator('html')).to_have_attribute('data-pixel-theme','dark');assert style('.bento-card.working .status-dot')['color']=='rgb(109, 221, 197)'
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v027-dark-bento-350.png'))
  print('PASS visual states: teal vertical bars / green circle-check / orange exclamation bubble / gray check and unconfirmed dot; reduce-motion; zero active no waiting block; more recovery works; original state retained; Bento same state')
  b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)

