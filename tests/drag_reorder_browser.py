from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json
root=Path(__file__).resolve().parents[1];proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/status-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(n,p={}):
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 v=req('view',{'bot':'A'});req('saveSettings',{'basePreferences':v['prefs'],'preferences':{**v['prefs'],'chatSort':'manual','groupSort':'manual'}})
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':820},color_scheme='light')
  page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));page.add_init_script("""window.failDrop=false;window.orca={plugin:{request:(n,p={})=>{if(window.failDrop&&n==='groups.change'&&p.op.includes('Exact'))return Promise.reject(Error('模拟保存失败'));return window.bridge(n,p)}}}""")
  page.goto((root/'panel/index.html').as_uri());expect(page.locator('.waiting-row')).to_have_count(3)
  loc=page.get_by_role;groups=lambda:page.locator('.g[data-group]:not([data-group=""])').evaluate_all("xs=>xs.map(e=>e.dataset.group)")
  rows=lambda g:page.locator('.g[data-group="'+g+'"]>.row[data-chat]').evaluate_all("xs=>xs.map(e=>e.dataset.chat)")
  state=lambda:req('view',{'bot':'A'})['state']
  old=groups();assert len(old)==2;rev=state()['rev'];first=page.locator('.g[data-group="'+old[0]+'"]');second=page.locator('.g[data-group="'+old[1]+'"]')
  first.locator('.ghead').hover();grip=first.locator('.ghead>.sort-grip');expect(grip).to_be_visible();r=grip.bounding_box();t=second.bounding_box()
  page.mouse.move(r['x']+8,r['y']+10);page.mouse.down();start=page.locator('.sort-ghost').bounding_box();raw=first.bounding_box();assert abs(start['x']-raw['x'])<4 and -5<start['y']-raw['y']<2,(start,raw);dy=t['y']+t['height']/2+12-(r['y']+10);page.mouse.move(r['x']+8,t['y']+t['height']/2+12,steps=10);page.wait_for_timeout(200);moved=page.locator('.sort-ghost').bounding_box();assert abs((moved['y']-start['y'])-dy)<3,(start,moved,dy)
  expect(page.locator('.sort-ghost')).to_have_count(1);expect(page.locator('.sort-source')).to_have_count(1);assert page.locator('.sort-peer').first.evaluate("e=>getComputedStyle(e).transform")!='none';assert state()['rev']==rev
  assert loc('tab',name='操作').is_disabled();page.screenshot(path=str(root/'evidence/v029-group-drag-350.png'));page.mouse.up();expect(page.locator('.g[data-group]:not([data-group=""])').first).to_have_attribute('data-group',old[1]);assert state()['rev']==rev+1;assert groups()==old[::-1]
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v029-group-saved-350.png'))
  # chat same-group exact reorder: move initial first to last without intermediate writes.
  gid=old[0];order=rows(gid);assert len(order)==3;rev=state()['rev'];row=page.locator('.row[data-chat="'+order[0]+'"]');row.scroll_into_view_if_needed();row.hover();grip=row.locator('.sort-grip');rr=grip.bounding_box();last=page.locator('.row[data-chat="'+order[-1]+'"]').bounding_box();page.mouse.move(rr['x']+8,rr['y']+10);page.mouse.down();page.mouse.move(rr['x']+8,last['y']+last['height']/2+8,steps=10);page.wait_for_timeout(200)
  expect(page.locator('.sort-ghost')).to_have_count(1);assert state()['rev']==rev;page.screenshot(path=str(root/'evidence/v029-chat-drag-350.png'));page.mouse.up();expect(page.locator('.g[data-group="'+gid+'"]>.row[data-chat]').last).to_have_attribute('data-chat',order[0]);assert state()['rev']==rev+1;assert rows(gid)==order[1:]+order[:1]
  page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v029-chat-saved-350.png'))
  req('restart');page.reload();expect(page.locator('.g[data-group]:not([data-group=""])').first).to_have_attribute('data-group',old[1]);expect(page.locator('.g[data-group="'+gid+'"]>.row[data-chat]').last).to_have_attribute('data-chat',order[0])
  # Escape and drop outside current group preserve exact configuration.
  def drag_begin_chat(cid):
   row=page.locator('.row[data-chat="'+cid+'"]');row.scroll_into_view_if_needed();row.hover();r=row.locator('.sort-grip').bounding_box();page.mouse.move(r['x']+8,r['y']+10);page.mouse.down();return r
  rev=state()['rev'];stable=rows(gid);r=drag_begin_chat(stable[0]);page.mouse.move(r['x']+8,r['y']+60,steps=6);page.keyboard.press('Escape');page.mouse.up();assert state()['rev']==rev;assert rows(gid)==stable
  r=drag_begin_chat(stable[0]);page.mouse.move(5,5,steps=5);page.mouse.up();assert state()['rev']==rev;assert rows(gid)==stable
  # Backend failure after optimistic reorder restores view and leaves storage unchanged.
  page.evaluate('window.failDrop=true');r=drag_begin_chat(stable[0]);last=page.locator('.row[data-chat="'+stable[-1]+'"]').bounding_box();page.mouse.move(r['x']+8,last['y']+last['height']/2+6,steps=8);page.wait_for_timeout(150);page.mouse.up();expect(page.locator('#status')).to_contain_text('已恢复原顺序');assert rows(gid)==stable and state()['rev']==rev;page.evaluate('window.failDrop=false')
  # Existing keyboard/menu fallback and automatic modes.
  page.locator('.row[data-chat="'+stable[-1]+'"]').click(button='right');loc('menuitem',name='上移会话').click();expect(page.locator('.g[data-group="'+gid+'"]>.row[data-chat]').nth(1)).to_have_attribute('data-chat',stable[-1])
  expect(page.locator('.pinned .sort-grip')).to_have_count(0);expect(page.locator('.waiting-zone .sort-grip')).to_have_count(0)
  v=req('view',{'bot':'A'});req('saveSettings',{'basePreferences':v['prefs'],'preferences':{**v['prefs'],'chatSort':'recent','groupSort':'recent'}});req('restart');page.reload();expect(page.locator('.row')).to_have_count(6);expect(page.locator('.sort-grip')).to_have_count(0)
  # Bento hover and spotlight are visual-only, direct clickable item still opens exact original session.
  loc('button',name='Bento 总览').click();card=page.locator('.bento-card.working').first;card.locator('.bento-open').hover();page.wait_for_timeout(330)
  tr=card.evaluate("e=>{const s=getComputedStyle(e);return {t:s.transform,d:s.transitionDuration,sh:s.boxShadow,mx:e.style.getPropertyValue('--mx'),my:e.style.getPropertyValue('--my'),cursor:getComputedStyle(e.querySelector('.bento-open')).cursor}}")
  assert '0, -2' in tr['t'] and '0.28s' in tr['d'] and tr['sh']!='none' and tr['mx'] and tr['my'] and tr['cursor']=='pointer',tr
  expect(card).to_have_attribute('data-spotlight','true');page.screenshot(path=str(root/'evidence/v029-bento-hover-350.png'));card.locator('.bento-open').click();assert req('lastOpen')==['bot','chats','open','run','--bot','衡','--focus'];page.mouse.move(0,0);expect(card).not_to_have_attribute('data-spotlight','true')
  page.emulate_media(reduced_motion='reduce');card.locator('.bento-open').hover();page.wait_for_timeout(150);assert card.evaluate("e=>getComputedStyle(e).transform")=='none';expect(card).not_to_have_attribute('data-spotlight','true')
  print('PASS real pointer group and within-group drag: floating ghost, animated displacement, no writes until drop, single revision, restart, escape/outside/backend failure, menu fallback, auto no grips; Bento HoverLift and Spotlight, exact click, reduced-motion')
  b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)

