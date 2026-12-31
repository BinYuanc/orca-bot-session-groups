from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,sys,json,time,urllib.request,base64,argparse,tempfile
D=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description='Synthetic workshop and wait relay UI cycle stress')
parser.add_argument('--root',type=Path,default=D.parents[1])
parser.add_argument('--cycles',type=int,default=2,help='Use 21 for full verification; genuine TTL waits apply')
parser.add_argument('--out',type=Path,default=None)
args=parser.parse_args()
root=args.root.resolve();cycles=args.cycles
if not 1<=cycles<=50:parser.error('cycles 1-50')
temp=Path(tempfile.gettempdir()).resolve()
out=(args.out or (Path(tempfile.mkdtemp(prefix='orca-feature-perf-'))/'feature.json')).resolve()
if not out.is_relative_to(temp):parser.error('evidence must be in system temporary directory')
out.parent.mkdir(parents=True,exist_ok=True)
print('Evidence:',out,flush=True)
p=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(D/'stress-driver.mjs'),str(root),'10','100'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,encoding='utf8',cwd=root)
line=p.stdout.readline().strip();assert line.startswith('READY '),line
origin='http://127.0.0.1:'+line.split()[1]
def rpc(n,a={}):
 req=urllib.request.Request(origin+'/rpc',data=json.dumps({'name':n,'p':a}).encode(),headers={'Content-Type':'application/json'});return json.load(urllib.request.urlopen(req))
def ok(n,a={}):
 r=rpc(n,a);assert r['ok'],r;return r.get('data')
def stats():return json.load(urllib.request.urlopen(origin+'/stats'))
def pack(i):
 f=next(x for x in (root/'design-assets/pets').rglob('pet.json') if json.loads(x.read_text(encoding='utf8')).get('id')=='white-goose')
 a=json.loads(f.read_text(encoding='utf8'));a['id']='stress-goose-'+str(i);a['displayName']='Stress Goose '+str(i)
 a['frames']={name:'data:image/webp;base64,'+base64.b64encode((f.parent/file).read_bytes()).decode() for name,file in a['frames'].items()}
 return json.dumps(a,ensure_ascii=False).encode()
result={"cycles":cycles,"workshop":[],"relay":[],"errors":[]}
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':760},color_scheme='light',reduced_motion='no-preference');page.on('pageerror',lambda e:result['errors'].append(str(e)))
  cdp=page.context.new_cdp_session(page)
  def heap():cdp.send('HeapProfiler.collectGarbage');return cdp.send('Runtime.getHeapUsage')
  page.goto(origin+'/');expect(page.locator('.row[data-chat]')).to_have_count(100)
  role=page.get_by_role
  def open_workshop():
   role('button',name='更多选项').click();role('menuitem',name='设置',exact=True).click();role('button',name='机器人形象',exact=True).click();role('button',name='打开宠物工坊').click();expect(page.locator('.pet-workshop')).to_be_visible()
  def home():
   for _ in range(3):role('button',name='‹ 返回').click()
   expect(page.locator('.row[data-chat]')).to_have_count(100)
  open_workshop();result['heapStart']=heap()
  for i in range(cycles):
   t=time.perf_counter();text=pack(i);cid='custom-stress-goose-'+str(i)
   page.locator('.pet-workshop input[type=file]').set_input_files({'name':'stress.orcapet.json','mimeType':'application/json','buffer':text})
   confirm=role('button',name='确认导入',exact=True);expect(confirm).to_be_enabled(timeout=20000)
   assert not ok('petWorkshopList')['items'],'preview must not persist'
   stage=page.locator('.pet-workshop-stage');expect(stage.locator('img')).to_be_visible();stage.locator('img').evaluate('(e)=>e.decode()')
   role('button',name='预览运行中').click();expect(stage).to_have_attribute('data-preview-mood','busy')
   action=stage.locator('..').locator('[data-action]').first
   if action.count()==0:action=page.locator('.pet-workshop [data-action]').first
   action.click();expect(stage).not_to_have_attribute('data-preview-action','')
   confirm.click();card=page.locator(".pet-workshop-card[data-pet-id='"+cid+"']");expect(card).to_be_visible(timeout=20000)
   role('button',name='设为当前',exact=True).click();expect(card).to_have_attribute('data-current-pet','true',timeout=10000)
   assert ok('settings')['selectedPetId']==cid
   if i in (0,cycles-1):
    home();expect(page.locator('#pixel-robot')).to_have_attribute('data-pet-pack',cid,timeout=10000);open_workshop()
   builtin=page.locator(".pet-workshop-card[data-pet-id='white-goose']");builtin.click();expect(builtin).to_have_attribute('aria-pressed','true')
   role('button',name='设为当前',exact=True).click();expect(builtin).to_have_attribute('data-current-pet','true',timeout=10000)
   card.click();expect(card).to_have_attribute('aria-pressed','true');role('button',name='删除',exact=True).click()
   role('button',name='确认删除 Stress Goose '+str(i)).click();expect(card).to_have_count(0,timeout=10000);assert not ok('petWorkshopList')['items']
   result['workshop'].append({'cycle':i+1,'ms':round((time.perf_counter()-t)*1000),'packBytes':len(text),'heap':heap() if i in (0,cycles//2,cycles-1) else None})
   out.write_text(json.dumps(result,indent=2),encoding='utf8')
  home();result['heapAfterWorkshop']=heap()
  # Real wait episode cycles with production status debounce unchanged.
  relay=page.locator('#waiting-relay');expect(relay).to_be_visible(timeout=10000)
  def force():
   role('button',name='更多选项').click();role('menuitem',name='刷新状态',exact=True).click()
  for i in range(cycles):
   # Each new UID is a distinct verified wait; respect real 2.5s worker TTL.
   page.wait_for_timeout(2600);idx=i%10;ok('fixtureCycle',{'bot':idx,'episode':i+100})
   before=stats();oldEpisode=page.evaluate('waitingRelay.target?.waitEpisode');force();expected='b'+str(idx)+'-c0001'
   page.wait_for_function('(v)=>waitingRelay.target?.id===v.id&&waitingRelay.target?.waitEpisode!==v.old',arg={'id':expected,'old':oldEpisode},timeout=10000)
   pulse=page.locator('#waiting-relay-dot').evaluate('(e)=>e.getAnimations().length');assert pulse==1,('new wait must trigger one finite pulse',i,pulse)
   # Additional repaint of the same snapshot must not create another pulse or API request.
   snap=page.evaluate('()=>({target:waitingRelay.target?.id,episode:waitingRelay.target?.waitEpisode,seen:waitingRelay.seen.size})')
   page.evaluate('renderDecor();renderDecor();renderDecor()')
   assert page.evaluate('waitingRelay.target?.waitEpisode')==snap['episode']
   page.wait_for_timeout(650);assert page.locator('#waiting-relay-dot').evaluate('(e)=>e.getAnimations().length')==0
   a=stats();assert a['rpcCalls'].get('status',0)-before['rpcCalls'].get('status',0)==1
   result['relay'].append({'cycle':i+1,'target':expected,'episode':snap['episode'],'pulse':pulse,'opens':len(a['opens'])})
   out.write_text(json.dumps(result,indent=2),encoding='utf8')
  # Real rapid click burst via DOM click events; each UI guard must serialize.
  button=page.locator('#waiting-relay-open');before=stats();target=page.evaluate('()=>({bot:waitingRelay.target.bot,id:waitingRelay.target.id})')
  button.evaluate('(e)=>{for(let i=0;i<25;i++)e.click()}');page.wait_for_timeout(1200)
  after=stats();new=after['opens'][len(before['opens']):]
  assert len(new)==1 and new[0][3]==target['id'],(target,new)
  result['rapidOpen']={'target':target,'calls':new};result['heapFinal']=heap();result['worker']=stats();assert not result['errors'];out.write_text(json.dumps(result,indent=2),encoding='utf8');print(json.dumps(result,ensure_ascii=False));b.close()
except Exception as e:
 result['fatal']=repr(e);out.write_text(json.dumps(result,indent=2),encoding='utf8');raise
finally:p.terminate();p.wait(timeout=5)
