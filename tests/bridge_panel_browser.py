from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json,copy,time
root=Path(__file__).resolve().parents[1]
proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/status-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
config={'enabled':False,'auto':False,'connected':False,'bots':[{'id':'A','name':'衡'},{'id':'B','name':'操作'}]}
proposals=[]; calls=[]; info_count=0; applied_prefs=None
def proposal(id='p1',digest='digest-1'):
 return {'id':id,'digest':digest,'createdAt':int(time.time()*1000),'revision':1,'status':'pending','preview':[{'kind':'rename','label':'分组重命名','before':'旧分组','after':'新分组'},{'kind':'avatar','label':'机器人形象','before':'data:image/png;base64,DONTLEAK','after':'C:\\secret.png'}]}
def info(): return {**config,'proposals':copy.deepcopy(proposals),'pendingCount':sum(p['status']=='pending' for p in proposals)}
def req(n,p={}):
 global info_count,applied_prefs
 n=n.split('.')[-1]
 if n=='bridgeInfo': info_count+=1;return info()
 if n=='bridgeConfigure':
  assert set(p)=={'enabled','auto'},p;calls.append((n,dict(p)));config.update(p);config['connected']=p['enabled']
  if not p['enabled']:
   config['auto']=False
   for q in proposals:
    if q['status']=='pending':q['status']='cancelled'
  return info()
 if n in ('bridgeApprove','bridgeReject','bridgeUndo'):
  calls.append((n,dict(p)));q=next(q for q in proposals if q['id']==p['id'])
  if p['digest']!=q['digest'] or not config['enabled']: q['status']='conflict'
  elif n=='bridgeApprove' and q['status']=='pending':
   applied_prefs=req('settings')
   req('saveSettings',{'preferences':{**applied_prefs,'aboutText':'桥接生效'},'basePreferences':applied_prefs})
   q.update(status='applied',receipt={'revision':2},canUndo=True)
  elif n=='bridgeReject' and q['status']=='pending':q['status']='rejected'
  elif n=='bridgeUndo' and q.get('canUndo'):
   req('saveSettings',{'preferences':applied_prefs,'basePreferences':req('settings')})
   q.update(status='undone',canUndo=False)
  return info()
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True)
  page=b.new_page(viewport={'width':320,'height':760},color_scheme='light');page.set_default_timeout(9000)
  page.expose_function('bridge',req)
  page.add_init_script("""window.holdApproval=false;window.releaseApproval=null;window.orca={plugin:{request:async(n,p={})=>{if(n==='groups.bridgeApprove'&&window.holdApproval){await new Promise(r=>window.releaseApproval=r);window.holdApproval=false}return window.bridge(n,p)}}};""")
  page.goto((root/'panel/index.html').as_uri());loc=page.get_by_role
  expect(page.locator('.pinned')).to_be_visible()
  def settings():
   page.locator('#pixel-header').hover(position={'x':10,'y':10});loc('button',name='更多选项').click();loc('menuitem',name='设置',exact=True).click();loc('button',name='主聊天操控',exact=True).click();expect(loc('heading',name='主聊天操控')).to_be_visible()
  settings()
  enable=page.get_by_label('启用连接',exact=True);auto=page.get_by_label('自主执行',exact=True)
  expect(enable).not_to_be_checked();expect(auto).to_be_disabled();expect(page.get_by_text('所有已接入的本机 Bot',exact=False)).to_be_visible()
  page.screenshot(path=str(root/'evidence/v037-bridge-default-320.png'))
  enable.click();expect(enable).to_be_checked();expect(auto).not_to_be_checked();assert config['enabled'] and not config['auto']
  auto.click();expect(page.get_by_role('button',name='确认开启自主执行')).to_be_visible();assert not config['auto'];page.get_by_role('button',name='暂不开启').click();expect(auto).not_to_be_checked()
  auto.click();page.get_by_role('button',name='确认开启自主执行').click();expect(auto).to_be_checked();assert config['auto']
  auto.click();expect(auto).not_to_be_checked();assert not config['auto']
  proposals.append(proposal());page.evaluate('refreshBridgeInfo()');expect(page.get_by_role('button',name='查看变更')).to_be_visible();assert proposals[0]['status']=='pending'
  page.get_by_role('button',name='查看变更').click();expect(page.get_by_text('旧分组',exact=True)).to_be_visible();expect(page.get_by_text('新分组',exact=True)).to_be_visible();assert 'DONTLEAK' not in page.locator('body').inner_text() and 'secret.png' not in page.locator('body').inner_text()
  page.screenshot(path=str(root/'evidence/v037-bridge-proposal-320.png'))
  page.get_by_role('button',name='确认应用').click();expect(page.get_by_text('已应用',exact=True)).to_be_visible();assert calls[-1][1]=={'id':'p1','digest':'digest-1'}
  loc('button',name='‹ 返回').click();loc('button',name='‹ 返回').click();expect(page.locator('.title-plain')).to_have_text('桥接生效');settings()
  page.get_by_role('button',name='撤销本次应用').click();expect(page.get_by_text('已撤销',exact=True)).to_be_visible()
  loc('button',name='‹ 返回').click();loc('button',name='‹ 返回').click();expect(page.locator('.title-plain')).to_have_text(applied_prefs['aboutText']);settings()
  # An independently applied receipt while the main tree is visible refreshes the real worker view/prefs.
  auto.click();loc('button',name='确认开启自主执行').click();expect(auto).to_be_checked()
  loc('button',name='‹ 返回').click();loc('button',name='‹ 返回').click();base=req('settings');req('saveSettings',{'preferences':{**base,'aboutText':'自动变更'},'basePreferences':base})
  proposals.append({**proposal('auto','digest-auto'),'status':'applied','receipt':{'revision':3},'canUndo':False});page.evaluate('refreshBridgeInfo()');expect(page.locator('.title-plain')).to_have_text('自动变更')
  req('saveSettings',{'preferences':base,'basePreferences':req('settings')});proposals[-1]['status']='undone';page.evaluate('refreshBridgeInfo()');expect(page.locator('.title-plain')).to_have_text(base['aboutText']);settings();auto.click();expect(auto).not_to_be_checked()
  proposals.append(proposal('p2','digest-2'));page.evaluate('refreshBridgeInfo()');loc('button',name='查看变更').click();loc('button',name='拒绝提案').click();expect(page.get_by_text('已拒绝',exact=True)).to_be_visible()
  proposals.append(proposal('p3','digest-3'));page.evaluate('refreshBridgeInfo()');loc('button',name='查看变更').click();proposals[-1]['digest']='different';page.evaluate('refreshBridgeInfo()');expect(loc('button',name='确认应用')).to_have_count(0)
  loc('button',name='查看变更').click();page.evaluate('window.holdApproval=true');loc('button',name='确认应用').click();page.wait_for_function('typeof window.releaseApproval==="function"');enable.click();expect(enable).not_to_be_checked();expect(auto).to_be_disabled();assert not config['enabled'];page.evaluate('window.releaseApproval()');page.wait_for_timeout(300)
  loc('button',name='‹ 返回').click();loc('button',name='‹ 返回').click();page.mouse.move(5,500);expect(page.locator('#options')).to_have_css('opacity','0');page.locator('#pixel-header').hover(position={'x':10,'y':10});expect(page.locator('#options')).to_have_css('opacity','1');loc('button',name='更多选项').click();page.mouse.move(5,500);expect(page.locator('#options')).to_have_css('opacity','1');page.keyboard.press('Escape')
  page.mouse.move(5,500);page.locator('#options').focus();expect(page.locator('#options')).to_have_css('opacity','1');page.locator('#options').blur()
  def set_scene(scene):
   page.locator('#pixel-header').hover(position={'x':10,'y':10});loc('button',name='更多选项').click();loc('menuitem',name='设置',exact=True).click();page.get_by_label('天空场景').select_option(scene);loc('button',name='保存设置').click();loc('button',name='‹ 返回').click()
  for w,theme in [(320,'light'),(440,'dark')]:
   set_scene('day' if theme=='light' else 'night');page.set_viewport_size({'width':w,'height':760});page.emulate_media(color_scheme=theme);expect(page.locator('.pinned')).to_be_visible();assert page.evaluate('document.documentElement.scrollWidth===innerWidth');page.mouse.move(5,600);page.wait_for_timeout(350);page.screenshot(path=str(root/f'evidence/v037-home-{theme}-{w}.png'))
  page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))");old=info_count;page.wait_for_timeout(3300);assert info_count==old;page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'))");page.wait_for_timeout(300);assert info_count>old
  page.reload();settings();expect(enable).not_to_be_checked();expect(auto).to_be_disabled();page.screenshot(path=str(root/'evidence/v037-bridge-dark-440.png'));print('PASS: bridge disabled, consent, pending previews, approve/reject/undo, real worker view reload (manual/automatic), stale digest, revoke while approval held, hidden polling, reopen, toolbar hover/focus/menu/touch, 320/440 visual')
  touch=b.new_page(viewport={'width':320,'height':760},has_touch=True,is_mobile=True);touch.expose_function('bridge',req);touch.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}");touch.goto((root/'panel/index.html').as_uri());expect(touch.locator('.pinned')).to_be_visible();expect(touch.locator('#options')).to_have_css('opacity','1');touch.get_by_role('button',name='更多选项').tap();expect(touch.get_by_role('menuitem',name='设置',exact=True)).to_be_visible();touch.close();b.close()
finally:proc.stdin.close();proc.wait(timeout=5)
