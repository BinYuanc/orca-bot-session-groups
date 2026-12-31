from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,sys,json,collections,time,argparse,tempfile
D=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description='Chrome DevTools CPU profile, one synthetic 24x1000 Bot switch')
parser.add_argument('--root',type=Path,default=D.parents[1])
args=parser.parse_args();root=args.root.resolve()
OUT=Path(tempfile.mkdtemp(prefix='orca-profile-'))
print('Evidence:',OUT,flush=True)
p=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(D/'stress-driver.mjs'),str(root),'24','1000'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,encoding='utf8',cwd=root)
line=p.stdout.readline().strip();assert line.startswith('READY '),line
base='http://127.0.0.1:'+line.split()[1]
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);pg=b.new_page(viewport={'width':350,'height':760});cdp=pg.context.new_cdp_session(pg)
  pg.goto(base+'/');pg.wait_for_function('()=>[...document.querySelectorAll(".g")].reduce((n,g)=>n+(g.dataset.virtual==="true"?Number(g.dataset.logicalRows):g.querySelectorAll(":scope>.row[data-chat]").length),0)===1000&&document.querySelector(".row[data-chat]")',timeout=60000);pg.wait_for_timeout(2500)
  cdp.send('Profiler.enable');cdp.send('Profiler.setSamplingInterval',{'interval':1000});cdp.send('Profiler.start')
  t=time.perf_counter();pg.get_by_role('tab').nth(1).click();expect(pg.get_by_role('tab').nth(1)).to_have_attribute('aria-selected','true',timeout=30000);expect(pg.get_by_role('tab').nth(1)).not_to_be_disabled(timeout=30000);pg.wait_for_function("document.querySelector('.row[data-chat]')?.dataset.chat.startsWith('b1-')");pg.wait_for_timeout(500)
  profile=cdp.send('Profiler.stop')['profile'];dt=round((time.perf_counter()-t)*1000)
  nodes={i['id']:i for i in profile['nodes']};selfMs=collections.Counter();paths=collections.Counter();parents={c:i['id'] for i in profile['nodes'] for c in i.get('children',[])}
  for id,us in zip(profile.get('samples',[]),profile.get('timeDeltas',[])):
   fr=nodes[id]['callFrame'];name=fr['functionName'] or '(anonymous)';selfMs[name]+=us/1000
   names=[];cursor=id
   for _ in range(15):
    if cursor not in nodes:break
    f=nodes[cursor]['callFrame']['functionName'];names.append(f or '(anonymous)');cursor=parents.get(cursor)
   for n in set(names):paths[n]+=us/1000
  out={'wallMs':dt,'selfMs':selfMs.most_common(20),'inclusiveMs':paths.most_common(25)}
  (OUT/'profile.json').write_text(json.dumps(out,indent=2))
  (OUT/'profile.raw.json').write_text(json.dumps(profile))
  print(json.dumps(out));b.close()
finally:p.terminate();p.wait(timeout=5)
