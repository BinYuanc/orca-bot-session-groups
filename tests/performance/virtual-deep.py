from pathlib import Path
import argparse,json,subprocess,tempfile,time,urllib.request
from playwright.sync_api import sync_playwright,expect

HERE=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description='Real Chromium deep virtual-session-window and exact reorder regression')
parser.add_argument('--root',type=Path,default=HERE.parents[1])
parser.add_argument('--out',type=Path,default=None,help='Evidence JSON in system temporary directory')
args=parser.parse_args()
ROOT=args.root.resolve()
temp=Path(tempfile.gettempdir()).resolve()
out=(args.out or (Path(tempfile.mkdtemp(prefix='orca-virtual-deep-'))/'virtual-deep.json')).resolve()
if not out.is_relative_to(temp):parser.error('evidence must be in system temporary directory')
out.parent.mkdir(parents=True,exist_ok=True)
print('Evidence:',out,flush=True)
RESULT={'fixture':'synthetic in-memory worker, real Chromium'}
def run(n,m,body):
 proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(HERE/'stress-driver.mjs'),str(ROOT),str(n),str(m)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,encoding='utf8',cwd=ROOT)
 try:
  ready=proc.stdout.readline().strip(); assert ready.startswith('READY '),ready
  origin='http://127.0.0.1:'+ready.split()[1]
  def rpc(name,p={}):
   req=urllib.request.Request(origin+'/rpc',data=json.dumps({'name':name,'p':p}).encode(),headers={'Content-Type':'application/json'})
   r=json.load(urllib.request.urlopen(req)); assert r['ok'],r; return r.get('data')
  with sync_playwright() as pw:
   browser=pw.chromium.launch(channel='chrome',headless=True)
   page=browser.new_page(viewport={'width':350,'height':760},color_scheme='light',reduced_motion='no-preference')
   errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   start=time.perf_counter(); page.goto(origin+'/')
   page.wait_for_function('expected=>document.querySelectorAll(".row[data-chat]").length>0&&document.querySelector(".g .count")?.textContent===String(expected)&&document.documentElement.dataset.interactionLocked==="false"',arg=m,timeout=30000)
   first_interactive=round((time.perf_counter()-start)*1000,1)
   page.wait_for_function('()=>!restoring')
   body(page,rpc,first_interactive)
   assert not errors,errors
   browser.close()
 finally:
  proc.terminate();proc.wait(timeout=10)
def large(p,rpc,ms):
 def e(s,arg=None): return p.evaluate(s,arg)
 def dimensions(): return e("""()=>{let g=document.querySelector('.g[data-virtual=true]'),h=g.querySelector('.ghead');const r=g.getBoundingClientRect(),a=h.getBoundingClientRect();return {height:r.bottom-a.bottom,stride:virtualSessionStride(),count:g.dataset.logicalRows,dom:document.querySelectorAll('*').length,mounted:g.querySelectorAll('.row').length,max:list.scrollHeight-list.clientHeight}}""")
 d=dimensions();assert d['count']=='1000' and d['mounted']<55 and abs(d['height']-1000*d['stride'])<=2,d
 RESULT['initial']={'interactiveMs':ms,**d};print('PASS initial',RESULT['initial'],flush=True)
 def scroll(i):
  e("""i=>{const group=document.querySelector('.g[data-virtual=true]');list.scrollTop+=group.querySelector('.ghead').getBoundingClientRect().bottom-list.getBoundingClientRect().top+virtualSessionStride()*i-120}""",i)
  p.wait_for_function('i=>!!document.querySelector("[data-virtual-index=\\""+i+"\\"]")',arg=i)
 scroll(700)
 a=e('visibleAnchor()');assert a and int(a['chat'].split('c')[-1])>680,a
 row=p.locator('[data-virtual-index="700"] .open');row.click()
 expect(p.locator('[data-chat="b0-c0700"]')).to_have_class('row selected',timeout=5000)
 p.wait_for_function('()=>!busy');e('persistAnchor()')
 a=e('visibleAnchor()');assert a
 p.get_by_role('tab').nth(1).click();p.wait_for_function('()=>!busy&&current==="bot1"')
 p.get_by_role('tab').nth(0).click();p.wait_for_function('()=>!busy&&current==="bot0"')
 p.wait_for_function('()=>!restoring');b=e('visibleAnchor()');assert a['chat']==b['chat'] and abs(a['offset']-b['offset'])<=2,(a,b)
 RESULT['anchor']={'before':a,'after':b};print('PASS deep anchor',RESULT['anchor'],flush=True)
 # Store order is checked against a genuine pointer-drag with auto-scroll across several window boundaries.
 scroll(620)
 p.wait_for_timeout(100)
 actual=e("""()=>{const bounds=list.getBoundingClientRect();const row=[...document.querySelectorAll('.row[data-virtual-index]')].find(r=>{const b=r.getBoundingClientRect();return b.top>bounds.top+110&&b.bottom<bounds.bottom-160});return {index:Number(row.dataset.virtualIndex),chat:row.dataset.chat}}""")
 grip=p.locator(f'[data-chat="{actual["chat"]}"] .sort-grip');p.locator(f'[data-chat="{actual["chat"]}"]').hover()
 bb=grip.bounding_box();listbox=p.locator('#list').bounding_box();x=bb['x']+bb['width']/2;y=bb['y']+bb['height']/2
 old=rpc('view',{'bot':'bot0'})['state'];old_order=old['order']
 p.mouse.move(x,y);p.mouse.down();p.mouse.move(x,listbox['y']+listbox['height']-4,steps=10);p.wait_for_timeout(1700)
 info=e('()=>({index:sortDrag?.index,target:sortDrag?.target,mounted:document.querySelectorAll(".row[data-chat]").length})');assert info['index']==actual['index'] and info['target']>info['index']+18 and info['mounted']<65,info
 p.mouse.up();p.wait_for_function('()=>!busy&&!sortDrag',timeout=15000)
 new=rpc('view',{'bot':'bot0'})['state']['order']
 expected=old_order[:];moved=expected.pop(info['index']);expected.insert(info['target'],moved)
 assert new==expected,(len(new),len(expected),moved,info,new[:10],expected[:10]);RESULT['drag']={**info,'exactIds':len(new),'moved':moved};print('PASS cross-window drag',RESULT['drag'],flush=True)
 # All preceding/succeeding IDs are still navigable; row geometry matches unspaced tree exactly.
 e('()=>{prefs={...prefs,density:"comfortable"};draw();}')
 d=dimensions();assert d['stride']==40 and abs(d['height']-40000)<=2,d;RESULT['comfortable']=d
 scroll(995);p.wait_for_function('()=>!!document.querySelector("[data-virtual-index=\\"999\\"]")')
 assert p.locator('[data-virtual-index="999"]').count()==1
 print('PASS comfortable and end',d,flush=True)
 # When a user scrolls far while keyboard focus is retained, Tab must continue to the real adjacent row.
 scroll(350)
 focus=p.locator('[data-virtual-index="350"] .more');focus.focus()
 assert e('()=>document.activeElement.closest(".row").dataset.virtualIndex')=='350'
 scroll(800);assert p.locator('[data-virtual-index="350"]').count()==1 and p.locator('[data-virtual-index="351"]').count()==0
 p.keyboard.press('Tab');p.wait_for_function('()=>document.activeElement.closest(".row")?.dataset.virtualIndex==="351"')
 RESULT['tabFocus']='350 → 351, not 800'
 # An open menu's source row remains available for restoring focus after far scroll.
 scroll(500)
 rr=p.locator('[data-virtual-index="500"]');rr.hover();rr.locator('.more').click()
 expect(p.get_by_role('menu')).to_be_visible();scroll(900)
 assert p.locator('[data-virtual-index="500"]').count()==1
 p.keyboard.press('Escape');expect(p.get_by_role('menu')).to_have_count(0)
 assert e('()=>document.activeElement.closest(".row").dataset.virtualIndex')=='500'
 RESULT['menuFocus']='deep source restored after scroll'
 print('PASS keyboard + menu focus',RESULT['tabFocus'],RESULT['menuFocus'],flush=True)
 # A deep row can be hidden via its real session menu; worker and logical group count agree.
 scroll(550);r=p.locator('[data-virtual-index="550"]');chat=r.get_attribute('data-chat');r.hover();r.locator('.more').click()
 p.get_by_role('menuitem',name='隐藏会话').click();p.wait_for_function('()=>!busy')
 hidden=rpc('view',{'bot':'bot0'})['state']['hidden'];assert chat in hidden
 assert p.locator('.g[data-virtual=true]').get_attribute('data-logical-rows')=='999'
 RESULT['hide']={'chat':chat,'logicalRows':999};print('PASS deep hide',RESULT['hide'],flush=True)
 # Selection and visibility after non-current logical rows have been removed from DOM.
 e('()=>{list.scrollTop=0;syncVirtualSessionWindows()}');p.wait_for_timeout(80)
 assert p.locator('.g[data-virtual=true] .row.last').count()==0
 RESULT['endAndTop']=True
def small(p,rpc,ms):
 rows=p.locator('.row[data-chat]').count();assert rows==199 and p.locator('[data-virtual=true]').count()==0,(rows,p.locator('[data-virtual=true]').count())
 RESULT['small']={'rows':rows,'interactiveMs':ms,'dom':p.locator('*').count()};print('PASS 199 original rows',RESULT['small'],flush=True)
try:
 run(2,1000,large);run(2,199,small)
 RESULT['passed']=True
except Exception as error:
 RESULT['passed']=False
 RESULT['error']=str(error)
 raise
finally:
 out.write_text(json.dumps(RESULT,indent=2,ensure_ascii=False),encoding='utf-8')
 print(json.dumps(RESULT,indent=2,ensure_ascii=False),flush=True)
