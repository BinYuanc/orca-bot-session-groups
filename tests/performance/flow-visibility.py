"""Isolated real Chromium flow visibility probe, using only synthetic session data.

Loads the actual status/flow/virtual source files and stylesheet manifest.
The surrounding DOM and work status are deterministic fixtures, not an Orca host.
Evidence is confined to a new system temporary directory.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import argparse
import json
import tempfile

parser = argparse.ArgumentParser(description="Jade branch visibility and lifecycle probe")
parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
parser.add_argument("--gif", action="store_true", help="Capture a live synthetic Chromium animation GIF")
args = parser.parse_args()
root = args.root.resolve()
p = root / "panel/source"
d = p / "domains"
output = Path(tempfile.mkdtemp(prefix="orca-jade-flow-")).resolve()
print("Evidence:", output, flush=True)
order = json.loads((p / "style-order.json").read_text(encoding="utf8"))
required = {
    "domains/groups/running-session-flow-lines.css",
    "domains/sessions/virtual-session-window.css",
}
assert required.issubset(order), "Flow and virtualization CSS must be in the build manifest"
css = "\n".join((p / f).read_text(encoding="utf8") for f in order)
setup="""const $=id=>document.getElementById(id),list=$('list'),tag=(t,c='',x='')=>{let n=document.createElement(t);n.className=c;n.textContent=x;return n};
let prefs={flow:null},legacyReads=0,legacyWrites=0;
Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem(k){if(k==='orca-flow-lines')legacyReads++;return 'false'},setItem(){legacyWrites++}}});
let current='bot',view={state:{hidden:[]}},statusSnap=null,pendingBot=null,settingsMode='',hiddenMode=false,jumpMode=false,reminderMode=false,aboutMode=false,bentoMode=false,sortDrag=null,groupMenu=null,drag=null,choice=null;
let forcedHidden=false,probeDepth=0,geometryReads=0,flowRAF=0,flowIntervals=0,flowTimers=0,actualObserved=new Set(),observed=0,unobserved=0,disconnects=0;
Object.defineProperty(document,'hidden',{configurable:true,get:()=>forcedHidden});
const hiddenIds=()=>new Set(),knownHiddenByBot=new Map(),motionMedia=matchMedia('(prefers-reduced-motion: reduce)');
const oldRect=Element.prototype.getBoundingClientRect,oldRAF=window.requestAnimationFrame.bind(window),oldInterval=window.setInterval.bind(window),oldTimeout=window.setTimeout.bind(window),oldIO=window.IntersectionObserver;
Element.prototype.getBoundingClientRect=function(){if(probeDepth)geometryReads++;return oldRect.call(this)};
for(const k of ['offsetTop','offsetLeft','offsetHeight','offsetWidth']){const x=Object.getOwnPropertyDescriptor(HTMLElement.prototype,k);Object.defineProperty(HTMLElement.prototype,k,{...x,get(){if(probeDepth)geometryReads++;return x.get.call(this)}})}
window.requestAnimationFrame=(...a)=>{if(probeDepth)flowRAF++;return oldRAF(...a)};
window.setInterval=(...a)=>{if(probeDepth)flowIntervals++;return oldInterval(...a)};
window.setTimeout=(...a)=>{if(probeDepth)flowTimers++;return oldTimeout(...a)};
window.IntersectionObserver=class extends oldIO{observe(n){observed++;actualObserved.add(n);super.observe(n)} unobserve(n){unobserved++;actualObserved.delete(n);super.unobserve(n)} disconnect(){disconnects++;actualObserved.clear();super.disconnect()}};
function drawRow(wrap,g,c,index,length){
 const row=tag('div','row'+(index===length-1?' last':'')+(c.selected?' selected':''));
 row.dataset.chat=c.id;const open=tag('button','open');open.append(tag('span','name',c.title),tag('span','meta',c.meta||'Now'));
 stampStatus(open,current,c.id);row.append(open,tag('button','more','···'));wrap.append(row);return row;
}"""
scripts=['status/session-status-indicators.js','sessions/virtual-session-window.js','groups/running-session-flow-lines.js']
fixture="""const oldSync=syncFlowLines,oldSelect=selectFlowGlints;
syncFlowLines=function(...a){probeDepth++;try{return oldSync(...a)}finally{probeDepth--}};
selectFlowGlints=function(...a){probeDepth++;try{return oldSelect(...a)}finally{probeDepth--}};
function groupNode(g,i,rows,groups,virtual){
 const sec=tag('section','g');sec.dataset.group=g.id;sec.dataset.color=String(i%6);sec.dataset.closed='false';
 const head=tag('div','ghead'),fold=tag('button','fold');fold.append(tag('span','arrow','⌄'),tag('span','group-icon','▧'),tag('span','name',g.name),tag('span','count',String(rows.length)),tag('span','grp-state-dot working'));head.append(fold);sec.append(head);list.append(sec);
 if(virtual)registerVirtualSessionGroup(sec,head,g,rows,groups);else rows.forEach((r,j)=>drawRow(sec,g,r,j,rows.length,groups));
 return sec;
}
window.setupRows=(count,virtual,mixed=false)=>{
 resetVirtualSessionWindows();list.replaceChildren();list.scrollTop=0;
 const groups=(virtual?[{id:'run',name:'Synthetic group 1'}]:[{id:'a',name:'Synthetic group 1'},{id:'b',name:'Synthetic group 2'},{id:'c',name:'Synthetic group 3'}]);
 const rows=Array.from({length:count},(_,i)=>({id:'chat-'+i,title:'Synthetic session '+(i+1),state:mixed?(i%3===0?'working':i%3===1?'needs':'done'):'working',selected:i===0,source:'fixture',meta:i%2?'Now':'2m ago'}));
 statusSnap={at:Date.now(),bots:[{bot:current,name:'Synthetic bot',chats:rows}]};
 if(virtual)groupNode(groups[0],0,rows,groups,true);
 else groups.forEach((g,i)=>{const start=Math.floor(i*rows.length/groups.length),end=Math.floor((i+1)*rows.length/groups.length);if(end>start)groupNode(g,i,rows.slice(start,end),groups,false)});
 if(virtual)syncVirtualSessionWindows(false);
 const t=performance.now();syncFlowLines();return performance.now()-t;
};
window.info=()=>({mounted:list.querySelectorAll('.row').length,running:flowRunningRows.size,visible:flowVisibleRows.size,glints:flowGlints.size,glintDOM:list.querySelectorAll('.flow-glint').length,svg:list.querySelectorAll('.flow-svg').length,oldRefs:[...flowRunningRows].filter(x=>!x.isConnected).length,activeObserved:actualObserved.size,deadObserved:[...actualObserved].filter(x=>!x.isConnected).length,observed,unobserved,disconnects,geometryReads,flowRAF,flowIntervals,flowTimers,observer:!!flowObserver,expiry:!!flowExpiryTimer,workingStatus:list.querySelectorAll('.status-dot.working').length,glintIDs:[...flowGlints.keys()].map(r=>r.dataset.chat),cssAnims:list.getAnimations({subtree:true}).map(a=>a.animationName).filter(Boolean)});
window.selectLastVisible=()=>{const rows=[...flowVisibleRows].filter(r=>r.isConnected);const r=rows.at(-1);list.querySelector('.selected')?.classList.remove('selected');r.classList.add('selected');syncFlowLines();return r.dataset.chat};
window.mode=on=>{settingsMode=on?'settings':'';document.documentElement.dataset.secondary=String(on)};
window.hideForTest=on=>{forcedHidden=on;document.dispatchEvent(new Event('visibilitychange'))};
window.stopOne=()=>{const row=[...flowGlints.keys()][0]||[...flowRunningRows][0],id=row.dataset.chat;statusSnap={at:Date.now(),bots:[{bot:current,name:'Synthetic bot',chats:statusSnap.bots[0].chats.map(c=>c.id===id?{...c,state:'done'}:c)}]};stampStatus(row.querySelector('.open'),current,id);syncFlowLines();return id};
window.expire=()=>{statusSnap={...statusSnap,at:Date.now()-89820};syncFlowLines()};
window.virtualScroll=()=>{list.scrollTop=14000;syncVirtualSessionWindows();};
window.setFlowPref=(value)=>{prefs={...prefs,flow:value};syncFlowLines()};
window.flowPrefs=()=>({resolved:flowPreference(),legacy:flowPreference(null),reads:legacyReads,writes:legacyWrites});
window.flowColors=()=>[...list.querySelectorAll('.row[data-flow-running=true]')].map(row=>({chat:row.dataset.chat,group:row.parentElement.dataset.group,source:getComputedStyle(row).getPropertyValue('--flow-source').trim(),head:getComputedStyle(row).getPropertyValue('--flow-jade-head').trim(),duration:row.querySelector('.flow-glint')?getComputedStyle(row.querySelector('.flow-glint')).animationDuration:null,hue:getComputedStyle(row).getPropertyValue('--flow-session-hue').trim(),status:getComputedStyle(row.querySelector('.status-dot')).color}));
window.previewFlow=(value)=>{let branch=document.querySelector('.flow-preview-branch');if(!branch){branch=tag('div','flow-preview-branch');branch.style.setProperty('--group-color','var(--folder-0)');branch.append(createFlowRibbon());document.body.append(branch)}applyFlowAppearance(branch,value,'preview-bot','preview-chat');const ribbon=branch.querySelector('.flow-glint');return {duration:getComputedStyle(ribbon).animationDuration,display:getComputedStyle(ribbon).display,color:getComputedStyle(ribbon.querySelector('.flow-ribbon-head')).stroke,source:getComputedStyle(branch).getPropertyValue('--flow-source').trim(),animations:branch.getAnimations({subtree:true}).length}};"""
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='chrome',headless=True)
 page=browser.new_page(viewport={'width':390,'height':760},color_scheme='light',reduced_motion='no-preference')
 page.set_content('<body><div class="shell"><header id="pixel-header" class="bar pixel-banner" data-scene="day"><div class="pixel-hero"><h1>Synthetic sessions</h1></div><div class="tabs"><button class="tab" aria-selected="true">Bot A</button><button class="tab">Bot B</button><button class="tab">Bot C</button></div></header><main id="list"></main></div></body>')
 page.add_style_tag(content=css)
 page.evaluate("document.documentElement.className='light';document.documentElement.dataset.windowActive='true';document.documentElement.dataset.secondary='false';document.documentElement.dataset.bento='false';document.documentElement.dataset.navigating='false'")
 page.add_script_tag(content=setup+'\n'+'\n'.join((d/s).read_text(encoding='utf8') for s in scripts)+'\n'+fixture)
 checks={}
 migration=page.evaluate('flowPrefs()')
 assert migration['resolved']=={'enabled':False,'durationMs':4200,'colorMode':'group','color':'#20814F'} and migration['reads']==1 and migration['writes']==0,migration
 config={'enabled':True,'durationMs':4200,'colorMode':'group','color':'#20814F'}
 page.evaluate('setFlowPref',config)
 checks['legacy-migration']=migration
 def info():return page.evaluate('info()')
 def ready():page.wait_for_function("info().glints>0")
 for n,v in [(3,False),(30,False),(1000,True)]:
  ms=page.evaluate('(x)=>setupRows(...x)',[n,v]);ready();state=info()
  assert 0<state['glints']==min(8,state['visible']) and state['glintDOM']==state['glints'] and state['svg']==0
  assert state['geometryReads']==state['flowRAF']==state['flowIntervals']==state['oldRefs']==state['deadObserved']==0,state
  assert len(state['cssAnims'])==state['glints'] and all(x=='jade-branch-glint' for x in state['cssAnims']),state
  ribbons=page.evaluate("""()=>[...list.querySelectorAll('svg.flow-glint')].map(s=>({paths:s.querySelectorAll('path').length,gradient:!!s.querySelector('linearGradient'),head:getComputedStyle(s.querySelector('.flow-ribbon-head')).stroke,track:s.querySelector('path').getAttribute('d')}))""")
  assert len(ribbons)==state['glints'] and all(x['paths']==4 and x['gradient'] and 'Q' in x['track'] for x in ribbons),ribbons
  assert state['workingStatus']==state['mounted'],state
  if v:assert state['mounted']<100 and state['running']==state['mounted'],state
  selected=page.evaluate('selectLastVisible()')
  assert selected in info()['glintIDs']
  checks[str(n)]={'syncMs':ms,**state}
  if v:
   # Sample real browser frames with 1000 logical working rows, not a JS animation substitute.
   checks['1000-frame-sample']=page.evaluate("""async()=>{const times=[],positions=[];const ribbon=list.querySelector('.flow-glint');const start=performance.now();await new Promise(resolve=>{function tick(t){times.push(t);if(times.length%30===1)positions.push(getComputedStyle(ribbon).getPropertyValue('--jade-flow-position'));if(t-start<2600)requestAnimationFrame(tick);else resolve()}requestAnimationFrame(tick)});const deltas=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);return {samples:deltas.length,p95Ms:deltas[Math.min(deltas.length-1,Math.ceil(deltas.length*.95)-1)],maxMs:deltas.at(-1),positions,animationCount:list.getAnimations({subtree:true}).filter(a=>a.animationName==='jade-branch-glint').length}}""")
   sample=checks['1000-frame-sample']
   assert sample['samples']>30 and len(set(sample['positions']))>1 and sample['animationCount']<=8,sample
   before=set(info()['glintIDs']);page.evaluate('virtualScroll()');page.wait_for_function("info().glints>0 && info().oldRefs===0 && info().deadObserved===0");after=info()
   assert not before.intersection(after['glintIDs']) and after['unobserved']>0 and after['activeObserved']<100,after
   checks['virtual-unmount']={'before':list(before),'after':after['glintIDs'],'unobserved':after['unobserved'],'oldRefs':after['oldRefs'],'observerDeadRefs':after['deadObserved']}
 # Real status update removes only that flow.
 stopped=page.evaluate('stopOne()')
 assert stopped not in info()['glintIDs']
 checks['working-to-done']=stopped
 # Verify all refs, glints and expiry discarded upon exiting the list, even before DOM replacement.
 page.evaluate('mode(true)')
 page.wait_for_function("!info().observer && !info().glints && !info().running && !info().expiry && !info().activeObserved")
 checks['exit-list']=info()
 page.evaluate('mode(false)');ready()
 page.evaluate('hideForTest(true)')
 page.wait_for_function("!info().observer && !info().running && !info().glints && !info().expiry")
 page.evaluate('hideForTest(false)');ready()
 page.emulate_media(reduced_motion='reduce')
 page.wait_for_function("!info().observer && !info().glints && info().running>0")
 assert info()['workingStatus']>0
 page.emulate_media(reduced_motion='no-preference');ready()
 page.evaluate('setFlowPref',{**config,'enabled':False})
 assert info()['workingStatus']>0 and not info()['glints'] and not info()['running'] and not info()['observer']
 page.evaluate('setFlowPref',config);ready()
 page.evaluate('expire()')
 page.wait_for_function("!info().observer && !info().glints && !info().running && !info().expiry")
 checks['lifecycle']='exit/hidden/reduced/off/status-expiry all stopped; status remains'
 # All modes and speed use the actual flow renderer and existing group theme tokens.
 page.evaluate('setFlowPref',config)
 page.evaluate('setupRows(12,false,false)');ready()
 group=page.evaluate('flowColors()')
 assert group[0]['source']==group[1]['source'] and group[0]['source']!=group[4]['source'],group
 # Existing uncolored/ungrouped rows use a neutral, not the saturated arbitrary palette.
 page.evaluate("""()=>{const g=list.querySelector('section.g');g.dataset.color='none';g.dataset.group='';syncFlowLines()}""")
 neutral=page.evaluate('flowColors()')
 assert neutral[0]['source']!=group[0]['source'],neutral
 page.evaluate('setFlowPref',{**config,'colorMode':'session','durationMs':2000})
 session=page.evaluate('flowColors()')
 assert session[0]['hue']!=session[1]['hue'] and session[0]['head']!=session[1]['head'],session
 assert all(x['duration'] in (None,'2s') for x in session)
 assert page.evaluate("flowSessionHue('one','same')!==flowSessionHue('two','same')")
 page.evaluate('window.keepFlowNode=list.querySelector("svg.flow-glint")')
 page.evaluate('setFlowPref',{**config,'colorMode':'custom','color':'#aabbcc','durationMs':8000})
 custom=page.evaluate('flowColors()')
 assert custom[0]['head']==custom[1]['head'] and custom[0]['head']!=session[0]['head'],custom
 assert custom[0]['status']==session[0]['status'],custom
 assert all(x['duration'] in (None,'8s') for x in custom) and page.evaluate('keepFlowNode===list.querySelector("svg.flow-glint")')
 assert page.evaluate('flowPrefs()')['resolved']['color']=='#AABBCC'
 assert page.evaluate('flowPrefs()')['reads']==1 and page.evaluate('flowPrefs()')['writes']==0
 # Extreme custom colors keep their original source/core and gain a visible edge only on matching themes.
 def contrast_receipt(theme,color):
  page.evaluate("x=>document.documentElement.className=x",theme)
  page.evaluate('setFlowPref',{**config,'colorMode':'custom','color':color})
  return page.evaluate("""()=>{const row=list.querySelector('.row[data-flow-running=true]'),ribbon=row.querySelector('.flow-glint'),style=getComputedStyle(row),head=getComputedStyle(ribbon.querySelector('.flow-ribbon-head')),halo=getComputedStyle(ribbon.querySelector('.flow-ribbon-halo'));const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d');const rgb=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3)};const lum=color=>rgb(color).map(x=>{x/=255;return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4}).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);const a=lum(head.stroke),b=lum(style.getPropertyValue('--bg'));return {source:style.getPropertyValue('--flow-source').trim(),head:head.stroke,halo:halo.stroke,haloOpacity:halo.opacity,headContrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)}}""")
 extreme_light=contrast_receipt('light','#FFFFFF')
 extreme_dark=contrast_receipt('dark','#000000')
 for case,color in [(extreme_light,'#FFFFFF'),(extreme_dark,'#000000')]:
  assert case['source']==color and float(case['haloOpacity'])>=0.5 and case['headContrast']>2.5,case
 normal=contrast_receipt('light','#AABBCC')
 assert float(normal['haloOpacity'])==0.14 and page.evaluate('flowColors()')[0]['head']==custom[0]['head'],normal
 checks['extreme-custom-contrast']={'light':extreme_light,'dark':extreme_dark,'normal':normal}
 # Preview remains on the same asset/clock during settings; switch colors and pause conditions in place.
 page.evaluate('mode(true)')
 previews=[page.evaluate('previewFlow',{**config,'colorMode':mode,'color':'#D56636'}) for mode in ('group','session','custom')]
 assert len({x['color'] for x in previews})==3 and all(x['display']=='block' and x['animations']==1 for x in previews),previews
 disabled=page.evaluate('previewFlow',{**config,'enabled':False})
 assert disabled['display']=='none' and disabled['animations']==0,disabled
 page.evaluate('previewFlow',config)
 page.emulate_media(reduced_motion='reduce')
 page.wait_for_function("getComputedStyle(document.querySelector('.flow-preview-branch .flow-glint')).display==='none'")
 page.emulate_media(reduced_motion='no-preference')
 page.wait_for_function("getComputedStyle(document.querySelector('.flow-preview-branch .flow-glint')).display==='block'")
 page.evaluate("document.documentElement.dataset.windowActive='false'")
 assert page.evaluate("getComputedStyle(document.querySelector('.flow-preview-branch .flow-glint')).display")== 'none'
 page.evaluate("document.querySelector('.flow-preview-branch').remove();document.documentElement.dataset.windowActive='true'")
 page.evaluate('mode(false)')
 checks['flow-preferences']={'group':group[:5],'neutral':neutral[0],'session':session[:2],'custom':custom[:2],'preview':previews,'legacyWrites':page.evaluate('flowPrefs()')['writes']}
 page.evaluate('setFlowPref',config)
 # Actual list CSS in mixed-status screenshot, deterministic mid-flow phase (QA capture only).
 page.evaluate('setupRows(9,false,true)');ready()
 for theme,scene in [('light','day'),('dark','night')]:
  page.evaluate("""x=>{document.documentElement.className=x[0];document.getElementById('pixel-header').dataset.scene=x[1];for(const a of list.getAnimations({subtree:true}))if(a.animationName==='jade-branch-glint'){a.currentTime=4200+1400+a.effect.getTiming().delay;a.pause()}}""",[theme,scene])
  page.screenshot(path=str(output/(theme+'-jade-branch.png')))
 checks['screenshots']=[str(output/'light-jade-branch.png'),str(output/'dark-jade-branch.png')]
 if args.gif:
  import io
  import time
  from PIL import Image
  page.evaluate("""()=>{for(const a of list.getAnimations({subtree:true}))if(a.animationName==='jade-branch-glint'){a.currentTime=0;a.play()}}""")
  frames=[]
  start=time.monotonic()
  for i in range(42):
   wait=start+i/12-time.monotonic()
   if wait>0: time.sleep(wait)
   frame=page.screenshot(clip={'x':8,'y':114,'width':365,'height':380})
   frames.append(Image.open(io.BytesIO(frame)).convert('RGB'))
  gif=output/'live-jade-flow.gif'
  frames[0].save(gif,save_all=True,append_images=frames[1:],duration=83,loop=0,optimize=True)
  checks['gif']=str(gif)

 (output/'receipt.json').write_text(json.dumps(checks,indent=2,ensure_ascii=False),encoding='utf8')
 print(json.dumps(checks,ensure_ascii=False))
 browser.close()
