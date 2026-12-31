from pathlib import Path
import argparse,json
from playwright.sync_api import sync_playwright
parser=argparse.ArgumentParser(description="Synthetic scrollbar layout stability")
parser.add_argument('--root',type=Path,default=Path(__file__).resolve().parents[2])
args=parser.parse_args()
p=args.root.resolve()/'panel/source'
order=json.loads((p/'style-order.json').read_text(encoding='utf8'))
css='\n'.join((p/f).read_text(encoding='utf8') for f in order)
markup='''<div class="shell">
<header class="bar pixel-banner" id="pixel-header" data-scene="day"><div class="pixel-hero"><h1 id="hero-title">Synthetic workspace title</h1><button id="options" class="icon-button">···</button></div><div class="tabs"><button class="tab" aria-selected="true">Bot A</button><button class="tab">Bot B</button></div></header>
<main id="list"></main></div>'''
setup="""const $=id=>document.getElementById(id),list=$('list');
const tag=(t,c='',x='')=>{const e=document.createElement(t);e.className=c;e.textContent=x;return e};const btn=(txt,fn,c='',label='')=>{const e=tag('button',c,txt);e.onclick=fn;return e};const icon=()=>tag('span','','•');
let busy=false,groupMenu=null,menu='',topMenu=false,view={},ticket=1,serial=1,current='bot';
const runtimePorts={closeChoice:()=>{}};
window.listRows=(n)=>{
 document.documentElement.dataset.secondary='false';
 list.innerHTML='<div class="pinned" data-homechat="home"><div class="home-row"><button class="home-open"><span class="home-icon">⌂</span><span class="name">Main session with very long text</span><span class="meta">Now</span></button></div></div><section class="g" data-color="0" data-group="g"><div class="ghead"><button class="fold"><span class="arrow">⌄</span><span class="group-icon">▧</span><span class="name">Synthetic group</span><span class="count">12</span></button><button class="more">···</button></div></section>';
 const g=list.querySelector('.g');addRows(n);
};
window.addRows=n=>{const g=list.querySelector('.g'),frag=document.createDocumentFragment();for(let i=0;i<n;i++){const r=tag('div','row');r.dataset.chat='synthetic'+i;r.innerHTML='<button class="open"><span class="status-dot working">⌁</span><span class="name">Long synthetic session title with lots of words '+i+'</span><span class="meta">2m ago</span></button><button class="more">···</button>';frag.append(r)}g.append(frag)};
window.settingsRows=n=>{document.documentElement.dataset.secondary='true';list.innerHTML='<section class="settings-page"><div class="settings-head"><button class="back">Back</button><h2>Synthetic settings</h2></div></section>';addSettings(n)};
window.addSettings=n=>{const p=list.querySelector('.settings-page'),frag=document.createDocumentFragment();for(let i=0;i<n;i++){const r=tag('div','setting-row');r.innerHTML='<label>Long synthetic setting title '+i+'</label><select><option>Selected option</option></select>';frag.append(r)}p.append(frag)};
window.menuSetup=(kind)=>{const x=openMenuSurface(kind,'Synthetic menu',{type:'click'},$('options'));window.testSurface=x;const box=x.box;box.style.height='160px';box.innerHTML='<button class="context-item"><span class="overflow-label">Long synthetic menu row label</span><span class="overflow-key">Ctrl+J</span></button>';x.place();return box};
window.menuFill=n=>{const frag=document.createDocumentFragment();for(let i=0;i<n;i++){const b=tag('button','context-item','Synthetic action '+i);frag.append(b)}testSurface.box.append(frag);testSurface.place()};
window.choiceSetup=()=>{const c=tag('section','choice-popup');c.style.cssText='height:160px;left:8px;top:8px';c.innerHTML='<div class="choice-head"><strong>Synthetic choice</strong><button class="choice-close">×</button></div><div class="choice-target">Very long synthetic target title that can truncate</div>';document.body.append(c)};
window.choiceFill=n=>{const c=document.querySelector('.choice-popup');const frag=document.createDocumentFragment();for(let i=0;i<n;i++)frag.append(tag('button','choice-option','Synthetic option '+i));const extra=tag('div');extra.style.height='700px';frag.append(extra);c.append(frag)};
window.measure=(scroll,selectors)=>{const node=document.querySelector(scroll),r=node.getBoundingClientRect();const b=getComputedStyle(node);return {overflow:node.scrollHeight>node.clientHeight+1,horizontal:node.scrollWidth>node.clientWidth+1,gutter:Math.round((node.offsetWidth-node.clientWidth-parseFloat(b.borderLeftWidth)-parseFloat(b.borderRightWidth))*100)/100,clientWidth:node.clientWidth,boxes:selectors.map(selector=>{const el=document.querySelector(selector),a=el.getBoundingClientRect();return [selector,...[a.x,a.y,a.width,a.height].map(x=>Math.round(x*100)/100),el.clientWidth,el.scrollWidth]})}};
"""
coordinator=(p/'domains/runtime/overflow-menu-coordinator.js').read_text(encoding='utf8')
def compare(before,after):
 assert not before['overflow'] and after['overflow'],(before,after)
 assert not before['horizontal'] and not after['horizontal'],(before,after)
 delta=max(abs(x-y) for a,b in zip(before['boxes'],after['boxes']) for x,y in zip(a[1:],b[1:]))
 assert delta<=1,(delta,before,after)
 assert before['clientWidth']==after['clientWidth'] and before['gutter']==after['gutter'],(before,after)
 return {'deltaPx':delta,'gutterPx':before['gutter'],'clientWidth':before['clientWidth'],'boxes':len(before['boxes'])}
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='chrome',headless=True,args=['--disable-features=OverlayScrollbar,FluentOverlayScrollbar','--disable-overlay-scrollbar'])
 results=[]
 for width,zoom in [(320,1),(440,1),(320,1.25),(440,1.25)]:
  page=browser.new_page(viewport={'width':width,'height':530})
  page.set_content(markup);page.add_style_tag(content=css)
  page.evaluate("""z=>{document.documentElement.className='light';document.documentElement.style.zoom=z;document.documentElement.dataset.windowActive='true'}""",zoom)
  page.add_script_tag(content=setup+'\n'+coordinator)
  def measure(selector,items):return page.evaluate("p=>measure(...p)",[selector,items])
  page.evaluate('listRows(3)')
  ls=['#list .home-open','#list .ghead .fold','#list .ghead .more','#list .row','#list .row .open','#list .row .name','#list .row .more','#options']
  a=measure('#list',ls);page.evaluate('addRows(60)');b=measure('#list',ls)
  result={'viewport':width,'zoom':zoom,'list63':compare(a,b)}
  page.evaluate('addRows(437)');c=measure('#list',ls)
  result['list500']=compare(a,c)
  page.evaluate('settingsRows(1)');ss=['.settings-head','.settings-head .back','.setting-row','.setting-row label','.setting-row select']
  a=measure('#list',ss);page.evaluate('addSettings(35)');b=measure('#list',ss);result['settings']=compare(a,b)
  page.evaluate('listRows(3)')
  for kind in ('header','group'):
   page.evaluate('menuSetup',kind)
   ms=['.group-context-menu','.context-item','.overflow-label','.overflow-key']
   a=measure('.group-context-menu',ms);page.evaluate('menuFill(20)');b=measure('.group-context-menu',ms);result['menu-'+kind]=compare(a,b)
   page.evaluate('closeGroupMenu(false)')
  page.evaluate('choiceSetup()');cs=['.choice-popup','.choice-head','.choice-head .choice-close','.choice-target']
  a=measure('.choice-popup',cs);page.evaluate('choiceFill(12)');b=measure('.choice-popup',cs);result['choice']=compare(a,b)
  results.append(result);page.close()
 browser.close()
 print(json.dumps(results,indent=2,ensure_ascii=False))
