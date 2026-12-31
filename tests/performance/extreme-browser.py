from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,sys,json,time,statistics,urllib.request,argparse,tempfile
DIR=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description='Real Chromium + synthetic worker scale stress')
parser.add_argument('--root',type=Path,default=DIR.parents[1])
parser.add_argument('--bots',type=int,default=10)
parser.add_argument('--rows',type=int,default=100)
parser.add_argument('--cpu',type=int,default=1)
parser.add_argument('--full',action='store_true',help='36+ switches at 24 bots; 25 s idle and 5 s hidden observation')
parser.add_argument('--out',type=Path,default=None,help='Evidence JSON; must be in system temporary directory')
args=parser.parse_args()
root=args.root.resolve();N=args.bots;M=args.rows;rate=args.cpu;quick=not args.full
if not (2<=N<=24 and 10<=M<=1000 and 1<=rate<=8):parser.error('bots 2-24, rows 10-1000, cpu 1-8')
temp=Path(tempfile.gettempdir()).resolve()
out=(args.out or (Path(tempfile.mkdtemp(prefix='orca-perf-'))/'extreme.json')).resolve()
if not out.is_relative_to(temp):parser.error('evidence must be in system temporary directory')
out.parent.mkdir(parents=True,exist_ok=True)
print('Evidence:',out,flush=True)
proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(DIR/'stress-driver.mjs'),str(root),str(N),str(M)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,encoding='utf8',cwd=root)
line=proc.stdout.readline().strip();assert line.startswith('READY '),line
origin='http://127.0.0.1:'+line.split()[1]
def rpc(name,p={}):
 r=urllib.request.Request(origin+'/rpc',data=json.dumps({'name':name,'p':p}).encode(),headers={'Content-Type':'application/json'})
 return json.load(urllib.request.urlopen(r))
def stats():return json.load(urllib.request.urlopen(origin+'/stats'))
probe=r"""
window.fixtureHidden=false;const hiddenGet=Object.getOwnPropertyDescriptor(Document.prototype,'hidden').get;Object.defineProperty(document,'hidden',{get(){return window.fixtureHidden||hiddenGet.call(document)}});
window.perf={raf:[],long:[],appRaf:0,canvas:{},domMut:0,rows:0,blank:0,wrong:0,times:[]};const native=requestAnimationFrame;
window.requestAnimationFrame=function(cb){return native.call(window,t=>{window.perf.appRaf++;const st=performance.now();try{return cb(t)}finally{window.perf.times.push(performance.now()-st)}})};
for(const method of ['drawImage','clearRect','fillRect']){const orig=CanvasRenderingContext2D.prototype[method];CanvasRenderingContext2D.prototype[method]=function(...args){const k=(this.canvas.id||this.canvas.className||'offscreen')+':'+method;window.perf.canvas[k]=(window.perf.canvas[k]||0)+1;return orig.apply(this,args)}}
new PerformanceObserver(list=>{for(const e of list.getEntries())window.perf.long.push(e.duration)}).observe({type:'longtask',buffered:true});
new MutationObserver(list=>{window.perf.domMut+=list.reduce((t,e)=>t+e.addedNodes.length+e.removedNodes.length,0)}).observe(document,{childList:true,subtree:true});
window.startProbe=()=>{window.perf={raf:[],long:[],appRaf:0,canvas:{},domMut:0,rows:0,blank:0,wrong:0,times:[]};window.phaseStart=performance.now()};
window.stopProbe=()=>({...window.perf,duration:performance.now()-window.phaseStart});
function sample(t){const p=window.perf;p.raf.push(t);const tab=document.querySelector('[role=tab][aria-selected=true]'),list=document.querySelector('#list'),row=list?.querySelector('.row[data-chat]');if(tab&&row){p.rows++;const bot=tab.dataset.bot;if(bot&&!row.dataset.chat.startsWith('b'+bot.slice(3)+'-'))p.wrong++}else if(tab&&list&&window.watchSwitch)p.blank++;native.call(window,sample)}native.call(window,sample)
"""
def percentile(v,p):
 if not v:return None
 v=sorted(v);return round(v[min(len(v)-1,int((len(v)-1)*p))],2)
def summary(d):
 ts=d['raf'];iv=[b-a for a,b in zip(ts,ts[1:])];return {'seconds':round(d['duration']/1000,3),'frames':len(ts),'frameP95':percentile(iv,.95),'frameMax':round(max(iv),2) if iv else None,'over25':sum(x>25 for x in iv),'over50':sum(x>50 for x in iv),'longTasks':d['long'],'appRAF':d['appRaf'],'appJS95':percentile(d['times'],.95),'mutations':d['domMut'],'canvas':d['canvas'],'blank':d['blank'],'wrongFirstRow':d['wrong']}
def diff(a,b):return {k:b.get(k,0)-a.get(k,0) for k in set(a)|set(b) if b.get(k,0)-a.get(k,0)}
result={'config':{'bots':N,'rowsPerBot':M,'cpuThrottle':rate,'fixtureDelayMs':8,'slowStatusAgentMs':750,'slowItemsMs':100,'sameGroup':M,'synthetic':True},'phases':{},'errors':[]}
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(channel='chrome',headless=True)
  page=browser.new_page(viewport={'width':350,'height':760},color_scheme='light',reduced_motion='no-preference')
  cdp=page.context.new_cdp_session(page)
  if rate>1:cdp.send('Emulation.setCPUThrottlingRate',{'rate':rate})
  page.on('pageerror',lambda e:result['errors'].append(str(e)))
  page.add_init_script(probe)
  page.add_init_script("try{localStorage.setItem('orca-banner-style','pixel')}catch{}")
  logicalJS='()=>[...document.querySelectorAll(".g")].reduce((n,g)=>n+(g.dataset.virtual==="true"?Number(g.dataset.logicalRows):g.querySelectorAll(":scope > .row[data-chat]").length),0)'
  waitLogical='(n)=>('+logicalJS+')()===n&&document.documentElement.dataset.interactionLocked==="false"'
  t=time.perf_counter();page.goto(origin+'/');page.wait_for_function(waitLogical,arg=M,timeout=60000);result['firstInteractiveMs']=round((time.perf_counter()-t)*1000,1);result['firstRows']=page.locator('.row[data-chat]').count();result['firstLogicalRows']=page.evaluate(logicalJS);result['DOM']=page.locator('*').count();result['browser']=browser.version
  page.wait_for_timeout(1200)
  def mem():
   cdp.send('HeapProfiler.collectGarbage');return cdp.send('Runtime.getHeapUsage')
  result['heapInitial']=mem()
  def phase(name,fn):
   a=stats();page.evaluate('startProbe()');st=time.perf_counter()
   details=fn()
   r=page.evaluate('stopProbe()');b=stats();result['phases'][name]={**summary(r),'wallMs':round((time.perf_counter()-st)*1000),'cliDelta':diff(a['calls'],b['calls']),'rpcDelta':diff(a['rpcCalls'],b['rpcCalls']),'activeMax':b['maxActive'],'details':details}
   out.write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf8')
  tabs=page.get_by_role('tab');loc=page.get_by_role
  def switch(i):
   start=time.perf_counter();t=tabs.nth(i);t.click(timeout=30000);expect(t).to_have_attribute('aria-selected','true',timeout=30000);expect(t).not_to_be_disabled(timeout=30000);page.wait_for_function('(i)=>{const r=document.querySelector(".row[data-chat]");return r&&r.dataset.chat.startsWith("b"+i+"-")}',arg=i,timeout=30000);return round((time.perf_counter()-start)*1000)
  def switches():
   page.evaluate('window.watchSwitch=true');arr=[]
   for i in range(1,min(N,24)):arr.append(switch(i))
   for k in range(12 if not quick else 4):arr.append(switch(k%min(N,3)))
   if tabs.nth(0).get_attribute('aria-selected')!='true':arr.append(switch(0))
   page.evaluate('window.watchSwitch=false');return {'count':len(arr),'ms':arr,'p95':percentile(arr,.95),'max':max(arr)}
  rpc('fixtureSlow',{'active':True})
  phase('switches',switches)
  rpc('fixtureSlow',{'active':False})
  def collapses():
   group=page.locator('.g').filter(has_text='Large group').first;toggle=group.locator('.fold').first;times=[]
   for i in range(6 if not quick else 2):
    t=time.perf_counter();toggle.click();page.wait_for_function(waitLogical,arg=0 if i%2==0 else M,timeout=30000);times.append(round((time.perf_counter()-t)*1000))
   return times
  phase('collapse_expand',collapses)
  def overview():
   times=[]
   for _ in range(3):
    t=time.perf_counter();loc('button',name='Bento 总览').click();expect(page.locator('.bento-page')).to_be_visible(timeout=30000);times.append(round((time.perf_counter()-t)*1000));loc('button',name='返回会话树').click();page.wait_for_function(waitLogical,arg=M,timeout=30000)
   return times
  phase('overview',overview)
  def drag():
   g=page.locator('.g').filter(has_text='Large group').first;r=g.locator('.row[data-chat]').first;r.scroll_into_view_if_needed();r.hover();grip=r.locator('.sort-grip');start=grip.bounding_box();nextrow=g.locator('.row[data-chat]').nth(2).bounding_box();before=r.get_attribute('data-chat')
   page.mouse.move(start['x']+5,start['y']+8);page.mouse.down();page.mouse.move(start['x']+5,nextrow['y']+nextrow['height']/2+5,steps=8);expect(page.locator('.sort-ghost')).to_have_count(1);page.mouse.up();page.wait_for_function('()=>!document.querySelector(".sort-ghost")&&document.documentElement.dataset.interactionLocked==="false"',timeout=30000)
   after=g.locator('.row[data-chat]').first.get_attribute('data-chat');return {'firstBefore':before,'firstAfter':after,'actualMoved':before!=after}
  phase('drag',drag)
  def reach_last():
   target='b0-c'+str(M-1).zfill(4);ls=page.locator('#list');ls.hover();page.mouse.wheel(0,100000);row=page.locator('[data-chat='+json.dumps(target)+']');expect(row).to_be_visible(timeout=10000);page.wait_for_function('(id)=>{const e=[...document.querySelectorAll(".row[data-chat]")].find(x=>x.dataset.chat===id);if(!e)return false;const r=e.getBoundingClientRect(),l=document.querySelector("#list").getBoundingClientRect();return r.bottom>=l.top&&r.top<=l.bottom}',arg=target,timeout=10000);reached=row.count();total=page.evaluate(logicalJS);material=page.locator('.row[data-chat]').count();page.mouse.wheel(0,-100000);page.wait_for_timeout(250);return {'lastReached':reached,'logical':total,'materialized':material}
  phase('reach_last',reach_last)
  def pet():
   robot=page.locator('#pixel-robot');r=robot.bounding_box();cx=r['x']+r['width']/2;cy=r['y']+r['height']/2
   for _ in range(6):
    page.mouse.move(cx+60,cy+15,steps=4);page.mouse.move(max(1,cx-20),cy-5,steps=4)
   robot.click();page.wait_for_timeout(300);loc('button',name='更多选项').click();loc('menuitem',name='设置',exact=True).click();page.wait_for_timeout(300)
   info=page.evaluate('()=>({timer:petPackState.timer!==null,playing:petPackState.playing,visible:petPackState.visible})');loc('button',name='‹ 返回').click();return info
  phase('pet_stress',pet)
  # user-requested real idle interval and an explicit hidden signal; Chrome monitor
  # remains active only for instrumentation, appRAF excludes our sampler.
  page.mouse.move(340,700);page.wait_for_timeout(1200)
  phase('idle',lambda:page.wait_for_timeout(25000 if not quick else 3000))
  result['heapAfterIdle']=mem()
  phase('hidden',lambda:(page.evaluate("window.fixtureHidden=true;document.dispatchEvent(new Event('visibilitychange'))"),page.wait_for_timeout(5000 if not quick else 1500)))
  result['heapFinal']=mem();result['worker']=stats();result['finalDOM']=page.locator('*').count()
  out.write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf8');print(json.dumps(result,ensure_ascii=False));browser.close()
except Exception as e:
 result['fatal']=repr(e);out.write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf8');raise
finally:
 proc.terminate();proc.wait(timeout=5)
