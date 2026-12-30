from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json,sys,time
root=Path(__file__).resolve().parents[1];target=Path(sys.argv[1]);proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/perf-driver.mjs'),str(target)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(n,p={}):
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);pg=b.new_page(viewport={'width':350,'height':680})
  pg.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));pg.add_init_script("""window.mut={list:0,summary:0};window.first=null;window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}};new MutationObserver(()=>{if(!window.obs&&document.querySelector('#list')){window.obs=true;new MutationObserver(x=>{window.mut.list+=x.reduce((s,r)=>s+r.addedNodes.length+r.removedNodes.length,0);if(!window.first&&document.querySelectorAll('.row').length===57)window.first=performance.now()}).observe(document.querySelector('#list'),{childList:true,subtree:true});const summary=document.querySelector('#activity-summary');if(summary)new MutationObserver(x=>window.mut.summary+=x.reduce((s,r)=>s+r.addedNodes.length+r.removedNodes.length,0)).observe(summary,{childList:true,subtree:true})}}).observe(document,{childList:true,subtree:true})""")
  start=time.perf_counter();pg.goto((target/'panel/index.html').as_uri());expect(pg.locator('.row')).to_have_count(57);first=(time.perf_counter()-start)*1000;expect(pg.locator('.row .status-dot.unknown').first).to_be_visible();pg.wait_for_timeout(300);initial=req('calls')
  def switch(name,count):
   t=time.perf_counter();pg.get_by_role('tab',name=name).click();expect(pg.locator('.row')).to_have_count(count);expect(pg.get_by_role('tab',name=name)).not_to_be_disabled();return round((time.perf_counter()-t)*1000)
  cold=switch('测试助手',80);warm=switch('工作助手',57);pg.wait_for_timeout(2600);before=pg.evaluate('({ ...window.mut })');cb=req('calls');t=time.perf_counter();pg.get_by_role('button',name='更多选项').click();pg.get_by_text('刷新状态',exact=True).click();pg.wait_for_timeout(400);after=pg.evaluate('({ ...window.mut })');ca=req('calls');te=time.perf_counter();pg.get_by_role('button',name='更多选项').click();expect(pg.get_by_text('设置',exact=True)).to_be_visible();input_ms=round((time.perf_counter()-te)*1000)
  print(json.dumps({'version':target.name,'firstRowsMs':round(first),'firstRowsInPageMs':round(pg.evaluate('window.first||0')),'coldSwitchMs':cold,'warmSwitchMs':warm,'initialCli':initial,'pollCliDelta':{k:ca.get(k,0)-cb.get(k,0) for k in ca},'unchangedPollDomNodeWrites':{k:after[k]-before[k] for k in before},'menuResponseMs':input_ms},ensure_ascii=False));b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)

