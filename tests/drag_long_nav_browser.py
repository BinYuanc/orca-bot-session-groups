from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json
root=Path(__file__).resolve().parents[1];proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/long-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(n,p={}):
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 v=req('view',{'bot':'A'});req('saveSettings',{'basePreferences':v['prefs'],'preferences':{**v['prefs'],'chatSort':'manual'}})
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':520},color_scheme='light')
  page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));page.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}")
  page.goto((root/'panel/index.html').as_uri());expect(page.locator('.row')).to_have_count(57);page.wait_for_timeout(350)
  loc=page.get_by_role;tab=loc('tab',name='工作助手');other=loc('tab',name='测试助手');assert tab.evaluate("e=>getComputedStyle(e,'::after').transform")=='matrix(1, 0, 0, 1, 0, 0)'
  other.hover();page.wait_for_timeout(340);assert other.evaluate("e=>getComputedStyle(e,'::after').transform")=='matrix(1, 0, 0, 1, 0, 0)';page.mouse.move(0,0);page.wait_for_timeout(340);assert other.evaluate("e=>getComputedStyle(e,'::after').transform")=='matrix(0, 0, 0, 1, 0, 0)'
  page.emulate_media(reduced_motion='reduce');assert tab.evaluate("e=>getComputedStyle(e,'::after').transitionDuration")=='0s';page.emulate_media(reduced_motion='no-preference')
  row=page.locator('.row[data-chat=c5]');row.scroll_into_view_if_needed();row.hover();r=row.locator('.sort-grip').bounding_box();box=page.locator('#list').bounding_box();start=page.locator('#list').evaluate('e=>e.scrollTop');before=req('view',{'bot':'A'})['state'];full=req('snapshot');page.mouse.move(r['x']+8,r['y']+10);page.mouse.down();page.mouse.move(r['x']+8,box['y']+box['height']-6,steps=8);page.wait_for_timeout(380);after=page.locator('#list').evaluate('e=>e.scrollTop');assert after>start+50,(start,after);assert req('view',{'bot':'A'})['state']==before;assert req('snapshot')==full;page.mouse.move(r['x']+8,box['y']+box['height']-15);page.screenshot(path=str(root/'evidence/v029-long-drag-350.png'));page.keyboard.press('Escape');page.mouse.up();assert req('view',{'bot':'A'})['state']==before
  # ungrouped ordinary chats reorder within fixed bottom block.
  page.set_viewport_size({'width':350,'height':820});first=page.locator('.g[data-group=""]>.row').first;first.scroll_into_view_if_needed();first.hover();r=first.locator('.sort-grip').bounding_box();target=page.locator('.g[data-group=""]>.row').nth(2).bounding_box();id=first.get_attribute('data-chat');rev=req('view',{'bot':'A'})['state']['rev'];page.mouse.move(r['x']+8,r['y']+10);page.mouse.down();page.mouse.move(r['x']+8,target['y']+target['height']/2+5,steps=10);page.wait_for_timeout(120);page.mouse.up();expect(page.locator('.g[data-group=""]>.row').nth(2)).to_have_attribute('data-chat',id);assert req('view',{'bot':'A'})['state']['rev']==rev+1;expect(page.locator('.g').last).to_have_attribute('data-group','')
  # Actual mobile context: touch/coarse pointer suppresses spotlight and lift.
  mob=b.new_page(viewport={'width':350,'height':680},is_mobile=True,has_touch=True,color_scheme='light');mob.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));mob.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}")
  mob.goto((root/'panel/index.html').as_uri());expect(mob.locator('.row')).to_have_count(57);mob.get_by_role('button',name='Bento 总览').click();card=mob.locator('.bento-card.recent').first;expect(card).to_be_visible();card.dispatch_event('pointermove',{'pointerType':'touch','clientX':25,'clientY':25});assert mob.evaluate("matchMedia('(pointer: coarse)').matches");assert card.get_attribute('data-spotlight') is None;assert card.evaluate("e=>getComputedStyle(e,'::after').display")=='none';assert card.evaluate("e=>getComputedStyle(e).transform")=='none'
  print(json.dumps({'longAutoScrollPixels':after-start,'cancelNoWrite':True,'ungroupedReorder':True,'navUnderline':True,'touchSpotlightDisabled':True}))
  b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)


