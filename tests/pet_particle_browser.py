from pathlib import Path
import sys,json,subprocess,struct,zlib,hashlib
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1];output=root/'evidence/pet-particle-browser.json';output.parent.mkdir(exist_ok=True);driver=root/'tests/status-driver.mjs';proc=subprocess.Popen(['node','--disable-warning=ExperimentalWarning',str(driver)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,encoding='utf-8',cwd=root)
def req(n,p={}):
 proc.stdin.write(json.dumps({'name':n,'p':p},ensure_ascii=False)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['ok'],r;return r.get('data')
def chunk(t,x):return struct.pack('>I',len(x))+t+x+struct.pack('>I',zlib.crc32(t+x)&0xffffffff)
def png(rgb):return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',16,16,8,6,0,0,0))+chunk(b'IDAT',zlib.compress((b'\x00'+bytes(rgb)*16)*16))+chunk(b'IEND',b'')
receipt={};errors=[]
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',headless=True);page=b.new_page(viewport={'width':350,'height':760},color_scheme='light',reduced_motion='no-preference');page.set_default_timeout(5500);page.on('pageerror',lambda e:errors.append(str(e)));page.expose_function('bridge',lambda n,p:req(n.split('.')[-1],p));page.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}");page.goto((root/'panel/index.html').as_uri());expect(page.locator('.waiting-row')).to_have_count(3);loc=page.get_by_role;hero=page.locator('#pixel-header');bot=page.locator('#pixel-robot')
  receipt['initialTree']=[page.locator('.waiting-row').count(),page.locator('.row[data-chat]').count(),page.locator('.ghead').count(),bot.get_attribute('data-mood')]
  def menu(label):loc('button',name='更多选项').click();loc('menuitem',name=label,exact=True).click()
  menu('设置');sel=page.get_by_label('天空场景');modes=[]
  for k in ['sunrise','day','dusk','night']:
   sel.select_option(k);expect(page.locator('.scene-preview')).to_have_attribute('data-scene',k);modes.append(k)
  loc('button',name='保存设置').click();assert req('settings')['scene']=='night';receipt['sky']=modes
  loc('button',name='机器人形象',exact=True).click();receipt['slots']=page.locator('.avatar-setting-text strong').all_text_contents();loc('button',name='默认形象选择图片').click();d=loc('dialog',name='机器人形象');d.locator('input[type=file]').set_input_files({'name':'default.png','mimeType':'image/png','buffer':png([19,174,199,255])});expect(d.locator('.user-icon-preview img')).to_be_visible();d.get_by_role('button',name='应用自定义形象').click();expect(loc('button',name='默认形象清除')).to_be_enabled();data=req('settings')['avatar']['default'];assert data.startswith('data:image/png;base64,');loc('button',name='‹ 返回').click();loc('button',name='‹ 返回').click();expect(hero).to_have_attribute('data-scene','night');expect(bot.locator('.robot-avatar img')).to_have_attribute('src',data);receipt['customFallback']=bot.get_attribute('data-custom');receipt['encodedImageDigest']=hashlib.sha256(data.encode()).hexdigest();
  menu('关于');stage=page.locator('.about-stage');expect(stage.locator('canvas')).to_be_visible();nb=stage.get_attribute('data-particles');raw=stage.evaluate("e=>e.querySelector('canvas').toDataURL()");stage.click();page.wait_for_timeout(80);scattered=stage.evaluate("e=>e.querySelector('canvas').toDataURL()");assert raw!=scattered;page.mouse.move(0,0);expect(stage).to_have_attribute('data-raf','idle',timeout=6000);receipt['particleBurst']=[nb,stage.evaluate("e=>e.querySelector('canvas').toDataURL()") == raw];loc('button',name='编辑文字').click();page.get_by_label('关于页文字').fill('小猫工作台');loc('button',name='保存',exact=True).click();expect(stage).to_have_attribute('aria-label','小猫工作台');loc('button',name='‹ 返回').click();expect(page.locator('#panel-title')).to_have_attribute('aria-label','小猫工作台');receipt['customTitle']=req('settings')['aboutText'];
  page.reload();expect(bot.locator('.robot-avatar img')).to_have_attribute('src',data);expect(hero).to_have_attribute('data-scene','night');receipt['afterReload']=[req('settings')['aboutText'],bot.get_attribute('data-custom')];menu('设置');loc('button',name='机器人形象',exact=True).click();loc('button',name='恢复原形象').click();expect(loc('button',name='恢复原形象')).to_be_disabled();assert all(not a for a in req('settings')['avatar'].values());receipt['reset']=True;receipt['pageErrors']=errors;assert not errors;print(json.dumps(receipt,ensure_ascii=False));output.write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding='utf8');b.close()
finally:
 proc.stdin.close();proc.wait(timeout=5)
