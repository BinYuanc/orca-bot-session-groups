"""Actual Chromium menu/setting interaction and iframe boundary probe.

Only synthetic host and panel controls; the real coordinator and draft guard run in the child document.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import argparse,json
parser=argparse.ArgumentParser(description='Outside click and guarded settings acceptance')
parser.add_argument('--root',type=Path,default=Path(__file__).resolve().parents[2])
args=parser.parse_args()
p=args.root.resolve()/'panel/source/domains'
setup="""const $=id=>document.getElementById(id),list=$('list');
const tag=(t,c='',x='')=>{const e=document.createElement(t);e.className=c;e.textContent=x;return e};
const btn=(txt,run,cls='',label='')=>{const e=tag('button',cls,txt);e.type='button';e.onclick=run;e.title=label;return e};
const icon=()=>tag('span','','•'),menuSep=()=>tag('hr');
let settingsMode='',prefs={theme:'light',flow:{enabled:true}},settingsDraft={...prefs},settingsBase={...prefs},dataText='',importPreview=null,confirmDraft=null,current='a',view={},serial=1,busy=false,choice=null,groupMenu=null,menu='',topMenu=false;
const runtimePorts={closeChoice:()=>{choice=null;document.querySelector('.choice-overlay')?.remove()}};
function flowPreference(x){return x||{enabled:true}}function equalFlowPreferences(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function flowDraftDirty(){return !equalFlowPreferences(flowPreference(settingsDraft.flow),flowPreference(settingsBase.flow))}
let actions=0,menuActions=0;
$('next').addEventListener('click',()=>actions++);
$('trigger').addEventListener('click',e=>openOverflowMenu('header','Synthetic options',e,$('trigger'),[{label:'Run menu action',glyph:'x',run:()=>menuActions++}]));
function draw(){list.replaceChildren();if(!settingsMode)return;const page=tag('section','settings-page');page.style.cssText='height:120px;background:#eee;padding:12px';const input=tag('input');input.type='color';input.id='color-choice';page.append(tag('strong','','Synthetic settings'),input,btn('Inside button',()=>actions++));discardPrompt(page);list.append(page)}
window.openSetting=(mode,dirty=false)=>{settingsMode=mode;settingsBase={...prefs};settingsDraft={...prefs};dataText='';if(dirty){if(mode==='import')dataText='synthetic import';else if(mode==='flow')settingsDraft.flow={enabled:false};else settingsDraft.theme='dark'};confirmDraft=null;draw()};
window.popup=()=>{choice={};const o=tag('div','choice-overlay');o.style.cssText='position:fixed;left:30px;top:180px;width:160px;height:100px;background:#bcd;z-index:99';const close=tag('button','','Close chooser');close.onclick=()=>runtimePorts.closeChoice();o.append(close);document.body.append(o)};
window.snapshot=()=>({settingsMode,dirty:isSettingsDirty(),draft:settingsDraft.theme,flow:settingsDraft.flow?.enabled,confirm:!!confirmDraft,menu:!!groupMenu,choice:!!choice,actions,menuActions,focus:document.activeElement?.id});
"""
scripts='\n'.join((p/f).read_text(encoding='utf8') for f in ['settings/draft-and-discard-guard.js','runtime/overflow-menu-coordinator.js','runtime/overflow-menu-selection.js'])
css=(p/'runtime/context-menu-items.css').read_text(encoding='utf8')
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',headless=True)
 page=b.new_page(viewport={'width':660,'height':600})
 page.set_content('<body><button id=host style="position:absolute;left:480px;top:10px" onclick="window.hostClicks=(window.hostClicks||0)+1">Host outside</button><div id=hostblank style="position:absolute;left:480px;top:90px;width:160px;height:150px">Host blank</div><iframe style="position:absolute;left:0;top:0;width:470px;height:570px"></iframe></body>')
 frame=page.frames[1];frame.set_content('<body><button id="trigger">Options</button><button id="next" style="position:absolute;left:320px;top:10px">Next action</button><main id="list" style="margin-top:30px;height:370px"></main><div id="blank" style="position:absolute;left:290px;top:470px;width:130px;height:70px">Blank outside</div></body>')
 frame.add_style_tag(content=css);frame.add_script_tag(content=setup+'\n'+scripts)
 snap=lambda:frame.evaluate('snapshot()')
 # Non-modal overflow dismisses on underlying click and action really executes once.
 frame.locator('#trigger').click();expect(frame.locator('.overflow-menu')).to_be_visible()
 frame.locator('#next').click();assert not snap()['menu'] and snap()['actions']==1,snap()
 frame.locator('#trigger').click();frame.locator('#trigger').click();assert not snap()['menu']
 frame.locator('#trigger').click();frame.locator('button.context-item').press('Escape');assert not snap()['menu'] and snap()['focus']=='trigger',snap()
 frame.locator('#trigger').click();frame.locator('button.context-item').click();assert snap()['menuActions']==1 and not snap()['menu']
 frame.locator('#trigger').click();frame.locator('#next').focus();frame.locator('#next').press('Enter');assert snap()['actions']==2 and not snap()['menu']
 # A genuine focus transfer to the parent frame has no child pointer/click.
 frame.locator('#trigger').click();assert snap()['menu']
 page.locator('#host').click()
 assert not snap()['menu'] and page.evaluate("window.hostClicks===1 && document.activeElement.id==='host'"),snap()
 # Non-focusable host canvas also transfers focus to the parent; never restore focus into the panel.
 frame.locator('#trigger').click();assert snap()['menu']
 page.locator('#hostblank').click()
 assert not snap()['menu'] and page.evaluate("document.activeElement.tagName!=='IFRAME'"),snap()
 # An internal focus change is not a window blur; temporary menus stay open.
 frame.locator('#trigger').click();assert snap()['menu']
 frame.locator('#trigger').focus();frame.locator('button.context-item').focus();assert snap()['menu'],snap()
 # OS-level window blur is the same dismissal signal; returning can open again.
 frame.evaluate("window.dispatchEvent(new Event('blur'))");assert not snap()['menu']
 frame.locator('#trigger').click();assert snap()['menu']
 frame.locator('button.context-item').press('Escape');assert not snap()['menu'] and snap()['focus']=='trigger'
 # Settings inside click and native picker events do not close.
 frame.evaluate("openSetting('main')")
 frame.get_by_role('button',name='Inside button').click();assert snap()['settingsMode']=='main' and snap()['actions']==3
 frame.locator('#color-choice').dispatch_event('click');frame.evaluate("window.dispatchEvent(new Event('blur'))");assert snap()['settingsMode']=='main'
 # The host button outside an iframe has no child click; settings remain open.
 page.locator('#host').click();assert snap()['settingsMode']=='main',snap()
 # In-panel outside action performs that action before a clean settings dismissal.
 frame.locator('#next').click();frame.wait_for_function("snapshot().settingsMode===''");assert snap()['actions']==4
 frame.evaluate("openSetting('main',true)")
 frame.locator('#next').click();assert snap()['confirm'] and snap()['actions']==4 and snap()['draft']=='dark'
 frame.get_by_role('button',name='继续编辑').click();assert snap()['settingsMode']=='main' and snap()['draft']=='dark' and not snap()['confirm']
 frame.locator('#blank').click();assert snap()['confirm']
 frame.get_by_role('button',name='放弃并返回').click();assert snap()['settingsMode']=='' and snap()['draft']=='light'
 for mode in ['flow','import']:
  frame.evaluate("(m)=>openSetting(m,true)",mode);frame.locator('#blank').click();assert snap()['confirm'],(mode,snap());frame.get_by_role('button',name='放弃并返回').click();assert not snap()['settingsMode']
 # Picker/other floating overlay belongs to settings. Closing it never closes the settings page.
 frame.evaluate("openSetting('main');popup()");frame.get_by_role('button',name='Close chooser').click();assert snap()['settingsMode']=='main' and not snap()['choice']
 frame.locator('#blank').click();frame.wait_for_function("snapshot().settingsMode===''")
 print(json.dumps({'passed':True,'checks':['outside real button click exactly once','same trigger toggle','Esc focus restored','menu item invokes','keyboard outside button invokes','inside settings/picker retained','parent host button dismisses menu and keeps focus','host blank dismisses menu','internal focus keeps menu open','window blur closes and reopens','parent iframe click retains settings draft','clean outside button invokes then dismisses','dirty action gated','continue retains draft','discard resets','flow/import dirty gated','chooser closes not settings','blank closes'], 'boundary':'iframe focus transfer dismisses only ephemeral menus; settings drafts remain protected'},ensure_ascii=False))
 b.close()
