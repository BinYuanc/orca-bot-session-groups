from pathlib import Path
import subprocess,json
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(root/'tests/tree-preview.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(name,p=None):
    proc.stdin.write(json.dumps({'name':name,'p':p or {}},ensure_ascii=False)+'\n');proc.stdin.flush()
    r=json.loads(proc.stdout.readline());assert r['ok'],r
    return r.get('data')
try:
 with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    page=browser.new_page(viewport={'width':350,'height':540},color_scheme='light')
    page.expose_function('bridge',lambda name,p:req(name.split('.')[-1],p))
    page.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}")
    page.goto((root/'panel/index.html').as_uri())
    expect(page.get_by_role('button',name='货量指标口径',exact=True)).to_be_visible()
    page.get_by_role('button',name='货量指标口径',exact=True).click()
    expect(page.locator('.row.selected')).to_have_count(1)
    def verify_selection():
        return page.evaluate('''() => {
          const r=document.querySelector('.row.selected'), label=r.querySelector('.name'), canvas=document.createElement('canvas');canvas.width=1;canvas.height=1;const c=canvas.getContext('2d');
          const rgb=x=>{c.clearRect(0,0,1,1);c.fillStyle=x;c.fillRect(0,0,1,1);return [...c.getImageData(0,0,1,1).data].slice(0,3)};
          const lum=v=>v.map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0);
          const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
          const s=getComputedStyle(r),bg=rgb(s.backgroundColor),surface=rgb(getComputedStyle(document.querySelector('.shell')).backgroundColor),fg=rgb(getComputedStyle(label).color);
          const normal=document.querySelector('.row:not(.selected)'),gm=document.querySelector('.ghead .meta'),group=gm.closest('.ghead'),sm=r.querySelector('.meta'),nm=normal.querySelector('.meta');
          return {chroma:Math.max(...bg)-Math.min(...bg),selectionContrast:ratio(bg,surface),textContrast:ratio(bg,fg),normalText:ratio(surface,rgb(getComputedStyle(normal.querySelector('.name')).color)),normalMeta:ratio(surface,rgb(getComputedStyle(nm).color)),selectedMeta:ratio(bg,rgb(getComputedStyle(sm).color)),groupMeta:ratio(rgb(getComputedStyle(group).backgroundColor),rgb(getComputedStyle(gm).color)),border:s.borderTopWidth,bg,surface}
        }''')
    def check(theme):
        m=verify_selection();assert m['chroma']<40 and 1.12<m['selectionContrast']<2.0 and all(m[k]>=4.5 for k in ('textContrast','normalText','normalMeta','selectedMeta','groupMeta')) and m['border']=='0px',m
        assert m["surface"]==([255,255,255] if theme=="light" else [37,44,49]),m
        assert m["bg"]==([192,197,199] if theme=="light" else [63,73,84]),m
        if theme=="light":
            assert page.evaluate("getComputedStyle(document.body).backgroundColor")== "rgb(255, 255, 255)"
            assert page.evaluate("getComputedStyle(document.querySelector('.shell')).backgroundColor")== "rgb(255, 255, 255)"
        print(theme, m)
    page.mouse.move(0,0)
    check('light')
    page.screenshot(path=str(root/'evidence/v019-main-main-light-350.png'))
    page.emulate_media(color_scheme='dark')
    check('dark')
    page.screenshot(path=str(root/'evidence/v019-main-main-dark-350.png'))
    page.set_viewport_size({'width':320,'height':540});page.emulate_media(color_scheme='light')
    page.screenshot(path=str(root/'evidence/v019-main-main-light-320.png'))
    page.set_viewport_size({'width':350,'height':670})
    page.get_by_role('button',name='更多选项').click();page.get_by_role('button',name='设置',exact=True).click()
    expect(page.get_by_role('checkbox',name='显示最近活动时间')).to_be_visible()
    page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v019-main-settings-350.png'))
    page.get_by_role('button',name='导出配置').click();config=json.loads(page.get_by_role('textbox',name='导出 JSON').input_value());config['bots'][0]['state']['groups'][0]['name']='指标口径';config['preferences']['showCount']=False;config=json.dumps(config,ensure_ascii=False,indent=2)
    page.get_by_role('button',name='‹ 返回').click();page.get_by_role('button',name='导入配置').click()
    page.get_by_role('textbox',name='导入 JSON').fill(config);page.get_by_role('button',name='预览导入').click()
    expect(page.locator('.settings-preview')).to_be_visible();page.mouse.move(0,0);page.screenshot(path=str(root/'evidence/v019-main-import-impact-350.png'))
    browser.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)

