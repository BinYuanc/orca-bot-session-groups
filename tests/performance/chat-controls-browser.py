from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,sys,json,urllib.request,time,argparse,tempfile,zipfile
D=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description='Real browser + synthetic worker: session and group controls')
parser.add_argument('--root',type=Path,default=D.parents[1])
parser.add_argument('--legacy-root',type=Path,default=None,help='Extracted 96b0947 checkout; otherwise temporarily archive from --root')
parser.add_argument('--out',type=Path,default=None,help='JSON evidence inside system temporary directory')
args=parser.parse_args();root=args.root.resolve();temp=Path(tempfile.gettempdir()).resolve()
OUT=(args.out or (Path(tempfile.mkdtemp(prefix='orca-chat-controls-'))/'ui.json')).resolve()
if not OUT.is_relative_to(temp):parser.error('evidence must be in system temporary directory')
OUT.parent.mkdir(parents=True,exist_ok=True);EVIDENCE=OUT.parent
legacy=args.legacy_root.resolve() if args.legacy_root else EVIDENCE/'legacy-96b0947'
if args.legacy_root is None:
 legacy.mkdir(exist_ok=True);archive=EVIDENCE/'legacy-96b0947.zip'
 subprocess.run(['git','-C',str(root),'archive','-o',str(archive),'96b0947'],check=True)
 with zipfile.ZipFile(archive) as z:z.extractall(legacy)
print('Evidence:',OUT,flush=True)
p=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(D/'chat-controls-driver.mjs'),str(root),'2','20',str(legacy)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,encoding='utf8',cwd=root)
line=p.stdout.readline().strip();assert line.startswith('READY '),line;origin='http://127.0.0.1:'+line.split()[1]
def req(n,p={}):
 a=urllib.request.Request(origin+'/rpc',data=json.dumps({'name':n,'p':p}).encode(),headers={'Content-Type':'application/json'});return json.load(urllib.request.urlopen(a))
def ok(n,p={}):
 x=req(n,p);assert x['ok'],x;return x.get('data')
def view():return ok('view',{'bot':'bot0'})
receipt={'errors':[],'tested':[]};native=ok('fixtureNative')
def record(name,value=True):receipt['tested'].append(name);receipt[name]=value;OUT.write_text(json.dumps(receipt,indent=2,ensure_ascii=False),encoding='utf8')
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':760},color_scheme='light');page.on('pageerror',lambda e:receipt['errors'].append(str(e)));page.goto(origin+'/');expect(page.locator('.row[data-chat]')).to_have_count(20)
  role=page.get_by_role
  def row(cid):return page.locator('.row[data-chat="'+cid+'"]')
  def chat_menu(cid):row(cid).click(button='right');expect(role('menu')).to_be_visible()
  def group(name):return page.locator('.g').filter(has=page.locator('.ghead .name',has_text=name)).first
  def group_menu(name):group(name).locator('.ghead').click(button='right');expect(role('menu')).to_be_visible()
  def rename(cid,name):
   chat_menu(cid);role('menuitem',name='重命名',exact=False).click();diag=role('dialog',name='重命名会话显示名');expect(diag).to_contain_text('仅改变插件中的显示名，不修改 Orca 原会话标题。')
   diag.get_by_role('textbox',name='会话显示名').fill(name);diag.get_by_role('button',name='保存显示名').click();expect(row(cid)).to_contain_text(name)
  rename('b0-c0000','Working Alias');rename('b0-c0001','Waiting Alias')
  v=view();assert [x['title'] for x in v['chats'] if x['id'] in ['b0-c0000','b0-c0001']]==['Session 0001 / Bot 01','Session 0002 / Bot 01'];assert ok('fixtureNative')==native
  relay=page.get_by_role('button',name='打开待你接力：Bot 01 · Waiting Alias');expect(relay).to_be_visible()
  expect(page.locator('.waiting-row').filter(has_text='Waiting Alias')).to_be_visible()
  record('treeWaitingRelayAlias',v['state'])
  page.screenshot(path=str(EVIDENCE/'candidate-alias-tree.png'))
  # Waiting alias must open exact original target, not the display name.
  relay.click();page.wait_for_timeout(250)
  stat=json.load(urllib.request.urlopen(origin+'/stats'));assert stat['opens'][-1][3]=='b0-c0001';record('aliasNativeTarget',stat['opens'][-1])

  chat_menu('b0-c0001');role('menuitem',name='会话颜色',exact=True).click();diag=role('dialog',name='会话颜色')
  diag.get_by_role('textbox',name='自定义颜色 HEX').fill('#a123bc');diag.get_by_role('button',name='应用自定义颜色').click()
  expect(diag).to_have_count(0);styles=row('b0-c0001').evaluate("e=>({style:e.getAttribute('style'),dataset:{...e.dataset},color:getComputedStyle(e).color})")
  record('chatColor',styles)
  chat_menu('b0-c0001');role('menuitem',name='组内置顶',exact=True).click();expect(group('Large group').locator('.row[data-chat]').first).to_have_attribute('data-chat','b0-c0001')
  order=group('Large group').locator('.row[data-chat]').evaluate_all('xs=>xs.map(x=>x.dataset.chat)')
  assert order[0]=='b0-c0001';record('pinnedOrdering',order)
  # An unpinned first row cannot cross the pinned boundary via manual reorder.
  chat_menu('b0-c0000');menu=role('menu');up=menu.get_by_role('menuitem',name='上移会话')
  boundary={'upCount':up.count(),'upDisabled':up.is_disabled() if up.count() else None};page.keyboard.press('Escape')
  rev=view()['state']['rev'];gid=group('Large group').get_attribute('data-group')
  bad=req('change',{'bot':'bot0','rev':rev,'op':'reorderChat','group':gid,'chat':'b0-c0000','direction':'up'})
  assert not bad['ok'],bad;assert view()['state']['rev']==rev
  assert group('Large group').locator('.row[data-chat]').evaluate_all('xs=>xs.map(x=>x.dataset.chat)')==order
  record('manualPinBoundary',{'ui':boundary,'worker':bad})
  role('button',name='Bento 总览').click();expect(page.locator('.bento-page')).to_be_visible();expect(page.locator('.bento-page').get_by_text('Working Alias',exact=True).first).to_be_visible();expect(page.locator('.bento-page').get_by_text('Waiting Alias',exact=True).first).to_be_visible()
  page.screenshot(path=str(EVIDENCE/'candidate-alias-bento.png'));record('bentoAlias')
  role('button',name='返回会话树').click();expect(row('b0-c0001')).to_be_visible()
  page.keyboard.press('Control+j');expect(page.get_by_text('Waiting Alias',exact=True).first).to_be_visible()
  print('SLOTS ARIA',page.locator('body').aria_snapshot(),flush=True)
  slotSnapshot=page.locator('body').aria_snapshot()
  assert 'Waiting Alias' in slotSnapshot and 'Working Alias' in slotSnapshot,slotSnapshot
  record('slotsAlias',slotSnapshot)
  page.keyboard.press('Escape')
  if not row('b0-c0001').count():
   role('button',name='‹ 返回').click()
  expect(row('b0-c0001')).to_be_visible()
  chat_menu('b0-c0001');role('menuitem',name='隐藏会话',exact=True).click();expect(row('b0-c0001')).to_have_count(0)
  role('button',name='更多选项').click();role('menuitem',name='已隐藏会话',exact=False).click()
  expect(page.get_by_text('Waiting Alias',exact=True).first).to_be_visible()
  page.screenshot(path=str(EVIDENCE/'candidate-alias-hidden.png'));record('hiddenAlias',page.locator('body').aria_snapshot())
  # Restore through the real hidden-page row, scoped to the aliased session.
  restore=page.get_by_role('button',name='恢复 Waiting Alias',exact=False)
  if restore.count()==0:
   target=page.get_by_text('Waiting Alias',exact=True).first
   restore=target.locator('..').get_by_role('button',name='恢复',exact=False)
  if restore.count()==0:
   restore=page.get_by_role('button',name='恢复',exact=True).first
  restore.click();role('button',name='‹ 返回').click();expect(row('b0-c0001')).to_contain_text('Waiting Alias')
  record('restoreAlias')

  group_menu('Second group');role('menuitem',name='重命名',exact=False).click()
  inp=page.locator('input:focus');inp.fill('Archive group');inp.press('Enter');expect(group('Archive group')).to_be_visible()
  group_menu('Archive group');role('menuitemcheckbox',name='置顶分组').click();expect(page.locator('.g[data-group]:not([data-group=""])').first).to_contain_text('Archive group')
  group_menu('Archive group');role('button',name='蓝色',exact=True).click()
  gstate=next(x for x in view()['state']['groups'] if x['name']=='Archive group');assert gstate.get('pinned') is True;record('groupRenamePinColor',gstate)
  gid2=gstate['id'];group_menu('Archive group');role('menuitem',name='解散分组',exact=False).click();role('menuitem',name='确认解散分组',exact=False).click()
  expect(group('Archive group')).to_have_count(0);assert len(view()['chats'])==21
  assert ok('fixtureNative')==native;record('groupDissolveKeepNative',{'remaining':len(view()['chats'])})

  # Settings outside the visible content: choose true page margin discovered via hit-test.
  def settings():
   role('button',name='更多选项').click();role('menuitem',name='设置',exact=True).click();expect(role('heading',name='设置')).to_be_visible()
  def outside():
   points=page.evaluate("""()=>[[1,200],[349,200],[1,700],[349,700],[175,1]].map(([x,y])=>{const e=document.elementFromPoint(x,y);return {x,y,tag:e?.tagName,cls:e?.className,settings:!!e?.closest('.settings-page')}})""")
   record('outsideHitTest',points)
   q=next((x for x in points if not x['settings']),None)
   assert q is not None,points
   page.mouse.click(q['x'],q['y'])
  settings();outside();expect(role('heading',name='设置')).to_have_count(0);record('cleanOutsideClosed')
  settings();original=ok('settings');role('combobox',name='主题').select_option(label='深色' if original['theme']!='dark' else '浅色')
  outside();expect(role('button',name='放弃并返回')).to_be_visible();assert ok('settings')==original
  role('button',name='继续编辑').click();expect(role('heading',name='设置')).to_be_visible();outside();role('button',name='放弃并返回').click();expect(role('heading',name='设置')).to_have_count(0)
  assert ok('settings')==original;record('dirtyOutsideGuard')
  settings();role('button',name='运行流光').click();expect(role('heading',name='运行流光')).to_be_visible()
  role('combobox',name='配色方式').select_option(label='统一颜色');picker=role('textbox',name='统一流光颜色');picker.fill('#123456');expect(role('heading',name='运行流光')).to_be_visible()
  assert ok('settings')==original;record('insideColorNotClosed');outside();expect(role('button',name='放弃并返回')).to_be_visible();role('button',name='放弃并返回').click()
  # Some designs return one level before outside closes the entire settings page.
  if role('heading',name='设置').count():outside()
  expect(role('heading',name='设置')).to_have_count(0);assert ok('settings')==original;record('reopenColorGuard')

  export=ok('exportConfig');receipt['exported']=export
  preview=ok('previewImport',{'text':json.dumps(export,ensure_ascii=False)});ok('applyImport',{'token':preview['token']})
  roundtrip=ok('exportConfig');before=export;after=roundtrip
  revs=[(x['state']['rev'],y['state']['rev']) for x,y in zip(before['bots'],after['bots'])];assert all(a+1==b for a,b in revs),revs
  def without_rev(conf):
   return {**conf,'bots':[{**bot,'state':{k:v for k,v in bot['state'].items() if k!='rev'}} for bot in conf['bots']]}
  assert without_rev(before)==without_rev(after),(before,after);assert ok('fixtureNative')==native;record('currentImportRoundtrip',{'revisions':revs,'metadataIdentical':True})
  ok('fixtureRestart');page.reload();expect(row('b0-c0001')).to_contain_text('Waiting Alias')
  record('restartAlias')
  old=ok('fixtureLegacyBackup');pre=ok('previewImport',{'text':json.dumps(old,ensure_ascii=False)});ok('applyImport',{'token':pre['token']})
  assert ok('fixtureNative')==native;page.reload();expect(page.locator('.row[data-chat]')).to_have_count(20);record('legacyImport',view()['state'])
  assert not receipt['errors'];OUT.write_text(json.dumps(receipt,indent=2,ensure_ascii=False),encoding='utf8');print(json.dumps(receipt['tested'],ensure_ascii=False));b.close()
except Exception as e:
 receipt['fatal']=repr(e);OUT.write_text(json.dumps(receipt,indent=2,ensure_ascii=False),encoding='utf8');raise
finally:p.terminate();p.wait(timeout=5)
