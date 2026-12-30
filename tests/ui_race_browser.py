from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import subprocess,json
root=Path(__file__).resolve().parents[1]
proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/long-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(name,p=None):
    proc.stdin.write(json.dumps({'name':name,'p':p or {}},ensure_ascii=False)+'\n');proc.stdin.flush()
    r=json.loads(proc.stdout.readline());assert r['ok'],r
    return r.get('data')
try:
 req('view',{'bot':'B'});req('change',{'bot':'B','rev':0,'op':'hide','chat':'b1'})
 with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':520})
    page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p))
    page.add_init_script("""window.holdAnchor=false;window.orca={plugin:{request:async(n,p={})=>{if(n==='groups.saveAnchor'&&window.holdAnchor)await new Promise(r=>window.releaseHeldAnchor=r);return window.bridge(n,p)}}}""")
    page.goto((root/'panel/index.html').as_uri());expect(page.locator('.row')).to_have_count(57);page.wait_for_timeout(450)
    page.locator('[data-chat=c1]').click(button='right');expect(page.get_by_role('menuitem',name='隐藏会话')).to_be_visible();page.evaluate("window.oldAction=[...document.querySelectorAll('[role=menuitem]')].find(b=>b.getAttribute('aria-label')==='隐藏会话')");page.keyboard.press('Escape')
    # Slow anchor during real user Bot navigation. Try even a manually dispatched old DOM action.
    page.evaluate("()=>{window.holdAnchor=true;const l=document.querySelector('#list');l.scrollTop=420}")
    page.get_by_role('tab',name='测试助手').click()
    page.wait_for_function("()=>typeof window.releaseHeldAnchor==='function'")
    assert page.locator('#list').evaluate('(e)=>e.inert') is True
    assert page.get_by_role('tab',name='工作助手').is_disabled()
    page.evaluate("()=>window.oldAction.click()")
    page.evaluate("()=>{window.holdAnchor=false;window.releaseHeldAnchor()}")
    expect(page.locator('.row')).to_have_count(29);expect(page.get_by_role('tab',name='测试助手')).to_have_attribute('aria-selected','true')
    assert req('view',{'bot':'B'})['state']['hidden']==['b1'];assert req('view',{'bot':'A'})['state']['hidden']==[]
    expect(page.locator('#undo')).to_be_empty()
    print('PASS Chromium R04: while anchor promise held, real list inert and tabs disabled; manually dispatched old A DOM action blocked; original B b1 untouched, A unchanged, no undo.')
    b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)

