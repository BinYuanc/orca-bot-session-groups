from pathlib import Path
import base64
import hashlib
import json
import struct
import subprocess
import zlib
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "evidence/goose-pet-browser.json"
MANIFEST = next(p for p in (ROOT / "design-assets/pets").rglob("*.json")
                if json.loads(p.read_text(encoding="utf8")).get("id") == "white-goose")
PACK = json.loads(MANIFEST.read_text(encoding="utf8"))
FRAMES = {name: "data:image/webp;base64," + base64.b64encode((MANIFEST.parent / filename).read_bytes()).decode()
          for name, filename in PACK["frames"].items()}
proc = subprocess.Popen(
    ["node", "--disable-warning=ExperimentalWarning", str(ROOT / "tests/status-driver.mjs")],
    stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding="utf8", cwd=ROOT,
)

def req(name, payload=None):
    proc.stdin.write(json.dumps({"name": name, "p": payload or {}}, ensure_ascii=False) + "\n")
    proc.stdin.flush()
    reply = json.loads(proc.stdout.readline())
    assert reply["ok"], reply
    return reply.get("data")

def png():
    def chunk(t, x):
        return struct.pack(">I", len(x)) + t + x + struct.pack(">I", zlib.crc32(t + x) & 0xffffffff)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB",16,16,8,6,0,0,0))
            + chunk(b"IDAT", zlib.compress((b"\x00" + bytes([19,174,199,255])*16)*16)) + chunk(b"IEND", b""))

receipt = {}
errors = []
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(viewport={"width": 350, "height": 760}, color_scheme="light",
                                reduced_motion="no-preference")
        page.set_default_timeout(6000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.expose_function("bridge", lambda name, args: req(name.split(".")[-1], args))
        page.add_init_script("""
          window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}};
          // Headless Chromium can keep all tab visibility states "visible".
          // Explicit test-only visibility signal exercises the same DOM event.
          window.fixtureHidden=false;
          const nativeHidden=Object.getOwnPropertyDescriptor(Document.prototype,'hidden').get;
          Object.defineProperty(document,'hidden',{get(){return window.fixtureHidden||nativeHidden.call(document)}});
        """)
        page.goto((ROOT / "panel/index.html").as_uri())
        expect(page.locator(".waiting-row")).to_have_count(3)
        robot = page.locator("#pixel-robot")
        mount = page.locator("#robot-avatar")
        image = mount.locator(".pet-pack-frame, .user-icon img")
        role = page.get_by_role

        def menu(label):
            role("button", name="更多选项").click()
            role("menuitem", name=label, exact=True).click()

        def avatar_settings():
            menu("设置")
            role("button", name="机器人形象", exact=True).click()

        def home():
            role("button", name="‹ 返回").click()
            role("button", name="‹ 返回").click()

        def select_pet(pet):
            button = page.locator(".pet-pack-choice[data-pack-id='" + pet + "']")
            expect(button).to_be_visible()
            if pet == "white-goose":
                expect(button).to_have_accessible_name("选择形象 " + PACK["displayName"])
            button.click()
            expect(button).to_have_attribute("aria-pressed", "true")
            assert req("settings")["selectedPetId"] == pet

        def frame(name):
            expect(image).to_have_attribute("src", FRAMES[name])
            page.wait_for_function("e=>e.complete&&e.naturalWidth===320&&e.naturalHeight===320",
                                   arg=image.element_handle())

        def lifecycle():
            return page.evaluate("""()=>({timer:petPackState.timer!==null,playing:petPackState.playing,
                action:petPackState.action,visible:petPackState.visible,gaze:petPackState.gazeActive})""")

        avatar_settings()
        default = page.locator(".pet-pack-choice[data-pack-id='classic']")
        expect(default).to_have_attribute("aria-pressed", "true")
        role("button", name="默认形象选择图片").click()
        dialog = role("dialog", name="机器人形象")
        dialog.locator("input[type=file]").set_input_files({"name":"custom.png","mimeType":"image/png","buffer":png()})
        expect(dialog.locator(".user-icon-preview img")).to_be_visible()
        dialog.get_by_role("button", name="应用自定义形象").click()
        expect(role("button", name="默认形象清除")).to_be_enabled()
        custom = req("settings")["avatar"]["default"]
        assert custom.startswith("data:image/png;base64,")
        select_pet("white-goose")
        OUTPUT.parent.mkdir(exist_ok=True)
        page.screenshot(path=str(OUTPUT.parent / "goose-pet-settings.png"))
        assert req("settings")["avatar"]["default"] == custom
        home()
        expect(robot).to_have_attribute("data-pet-pack", "white-goose")
        expect(robot).to_have_attribute("data-mood", "waiting")
        frame(PACK["animations"]["waiting"]["frames"][0])
        assert robot.locator(".robot-indicator").evaluate("e=>getComputedStyle(e).display") == "none"
        expect(page.locator("#waiting-relay")).to_be_visible()
        geometry = image.evaluate("""e=>{const c=document.createElement('canvas');c.width=e.naturalWidth;c.height=e.naturalHeight;
          const x=c.getContext('2d');x.drawImage(e,0,0);const d=x.getImageData(0,0,c.width,c.height).data;
          let transparent=0,opaque=0;for(let i=3;i<d.length;i+=4){if(!d[i])transparent++;if(d[i]===255)opaque++}
          return {width:c.width,height:c.height,transparent,opaque}}""")
        assert geometry["width"] == geometry["height"] == 320 and geometry["transparent"] > 100 and geometry["opaque"] > 100
        receipt["decodedImage"] = geometry
        expect(page.locator("#panel-title canvas")).to_be_visible()
        page.wait_for_timeout(120)
        page.screenshot(path=str(OUTPUT.parent / "goose-pet-header.png"))

        page.reload()
        expect(robot).to_have_attribute("data-pet-pack", "white-goose")
        expect(robot).to_have_attribute("data-mood", "waiting")
        frame(PACK["animations"]["waiting"]["frames"][0])
        assert req("settings")["selectedPetId"] == "white-goose"
        receipt["persistedSelection"] = True

        r = robot.bounding_box()
        cx, cy = r["x"]+r["width"]/2, r["y"]+r["height"]/2
        layer = mount.locator(".pet-pack-gaze-blend")

        # All automatic awake states use the same standing silhouette. Gaze can
        # turn that head without switching to the distinct point/think action art.
        def stable_pose(mood, expected):
            expect(robot).to_have_attribute("data-mood", mood)
            frame(expected)
            silhouette = image.evaluate("""e=>{const c=document.createElement('canvas');c.width=e.naturalWidth;c.height=e.naturalHeight;
              const x=c.getContext('2d');x.drawImage(e,0,0);const a=x.getImageData(0,0,c.width,c.height).data;
              let minX=c.width,maxX=0,minY=c.height,maxY=0;
              for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(a[(y*c.width+x)*4+3]>64){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
              return {width:maxX-minX+1,height:maxY-minY+1,foot:maxY};}""")
            page.mouse.move(cx+64, cy+55, steps=8)
            expect(layer).to_have_attribute("data-direction", "downRight")
            expect(layer).to_have_attribute("data-fading", "false")
            frame(expected)
            expect(layer.locator("img")).to_have_count(1)
            expect(layer.locator("img").first).to_have_attribute("src", FRAMES[PACK["gaze"]["downRight"]])
            pose = mount.evaluate("""e=>{const s=getComputedStyle(e),m=new DOMMatrix(s.transform);
              return {transform:s.transform,origin:s.transformOrigin,dx:m.e,dy:m.f}}""")
            assert pose["transform"] != "none" and abs(pose["dx"]) < .001 and abs(pose["dy"]) < .001, pose
            assert robot.locator(".robot-indicator").evaluate("e=>getComputedStyle(e).display") == "none"
            page.mouse.move(340,500)
            page.wait_for_function("petPackState.timer===null&&!petPackState.gazeActive")
            frame(expected)
            expect(layer.locator("img")).to_have_count(0)
            return {"pose": pose, "silhouette": silhouette, "frame": expected}

        waiting_pose = stable_pose("waiting", PACK["animations"]["waiting"]["frames"][0])
        page.wait_for_function("petPackState.poseMotion===null")
        page.evaluate("""()=>{const image=document.querySelector('#robot-avatar .pet-pack-frame'),layer=document.querySelector('.pet-pack-gaze-blend');
          window.automaticPoseChanges=[];window.automaticPoseObserver=new MutationObserver(entries=>{
            for(const entry of entries)if(entry.attributeName==='src'){
              window.automaticPoseChanges.push({frame:petPackState.frame,gazeChildren:layer.children.length,
                animations:image.getAnimations().map(a=>({duration:a.effect.getTiming().duration,iterations:a.effect.getTiming().iterations}))});
            }});
          window.automaticPoseObserver.observe(image,{attributes:true,attributeFilter:['src']});}""")
        req("clearItems")
        req("restart")
        page.wait_for_function("!refreshing")
        page.evaluate("refreshStatus(true)")
        expect(robot).to_have_attribute("data-mood", "busy")
        page.wait_for_function("petPackState.poseMotion===null")
        automatic = page.evaluate("()=>{window.automaticPoseObserver.disconnect();return window.automaticPoseChanges}")
        assert automatic == [{"frame": PACK["animations"]["busy"]["frames"][0], "gazeChildren": 0,
                               "animations": [{"duration": 180, "iterations": 1}]}], automatic
        busy_pose = stable_pose("busy", PACK["animations"]["busy"]["frames"][0])
        expect(page.locator("#waiting-relay")).to_be_hidden()
        assert abs(waiting_pose["silhouette"]["width"]-busy_pose["silhouette"]["width"]) <= 5
        assert abs(waiting_pose["silhouette"]["foot"]-busy_pose["silhouette"]["foot"]) <= 2
        receipt["anchoredStatusPose"] = {"waiting": waiting_pose, "busy": busy_pose, "headStickerHidden": True}
        receipt["automaticPoseTransition"] = automatic

        # A failed status snapshot is neutral/idle, not a fabricated waiting or
        # working state. The genuine idle standing pose still supports nine-way gaze.
        req("fail", {"on": True})
        req("restart")
        page.wait_for_function("!refreshing")
        page.evaluate("refreshStatus(true)")
        expect(robot).to_have_attribute("data-mood", "idle")
        frame(PACK["animations"]["idle"]["frames"][0])
        def gaze_frame(direction):
            expect(layer).to_have_attribute("data-direction", direction)
            expect(layer.locator(".pet-pack-gaze-image").first).to_have_attribute("src", FRAMES[PACK["gaze"][direction]])
            page.wait_for_function("e=>e.complete&&e.naturalWidth===320&&e.naturalHeight===320", arg=layer.locator(".pet-pack-gaze-image").first.element_handle())
        page.mouse.move(cx+70,cy,steps=4)
        gaze_frame("right")
        first = mount.evaluate("(e)=>getComputedStyle(e).transform")
        page.wait_for_timeout(140)
        expect(layer.locator("img")).to_have_count(1)
        expect(layer).to_have_attribute("data-fading","false")
        assert layer.locator("img").evaluate("e=>getComputedStyle(e).opacity") == "1"
        assert image.evaluate("e=>getComputedStyle(e).visibility") == "hidden"
        assert mount.locator("canvas").count() == 0
        second = mount.evaluate("(e)=>getComputedStyle(e).transform")
        assert first != "none" or second != "none", (first, second)
        # Track real transient frames with a DOM observer; stable directions must not remain blurred.
        page.evaluate("""() => {window.fadeTrace=[];const e=document.querySelector('.pet-pack-gaze-blend');
          window.fadeObserver=new MutationObserver(()=>{window.fadeTrace.push({t:performance.now(),fade:e.dataset.fading,n:e.querySelectorAll('img').length,frame:e.dataset.frame})});
          window.fadeObserver.observe(e,{childList:true,attributes:true,subtree:true});}""")
        page.mouse.move(cx+60,cy+50,steps=8)
        gaze_frame("downRight")
        expect(layer).to_have_attribute("data-fading","false")
        expect(layer.locator("img")).to_have_count(1)
        trace=page.evaluate("()=>{window.fadeObserver.disconnect();return window.fadeTrace}")
        assert max(x["n"] for x in trace)<=2, trace
        assert any(x["fade"]=="true" and x["n"]==2 for x in trace), trace
        assert trace[-1]["fade"]=="false" and trace[-1]["n"]==1, trace
        receipt["sharpGaze"]={"stableOriginal320":True,"canvasCount":0,"maxLayerImages":max(x["n"] for x in trace),"fadeObserved":True,"settledSingleImage":True}
        page.mouse.move(max(1,cx-45),cy,steps=4)
        gaze_frame("left")
        expect(robot).to_have_attribute("data-mood","idle")
        page.screenshot(path=str(OUTPUT.parent / "goose-pet-gaze.png"))
        third = mount.evaluate("(e)=>getComputedStyle(e).transform")
        assert third != second, (second,third)
        page.mouse.move(340,500)
        frame(PACK["animations"]["idle"]["frames"][0])
        page.wait_for_function("getComputedStyle(document.getElementById('robot-avatar')).transform==='none'")
        page.wait_for_function("petPackState.timer===null&&!petPackState.playing&&!petPackState.gazeActive")
        expect(layer).to_have_attribute("data-active", "false")
        expect(layer.locator("img")).to_have_count(0)
        receipt["direction"] = {"right":first, "settled":second, "left":third, "stopped":True}

        req("fail", {"on": False})
        bot_name = next(b["name"] for b in req("bots") if b["id"] == "A")
        req("newItem", {"bot": bot_name, "uid": "goose-wait", "chat": "review"})
        req("restart")
        page.wait_for_function("!refreshing")
        page.evaluate("refreshStatus(true)")
        expect(robot).to_have_attribute("data-mood", "waiting")
        frame(PACK["animations"]["waiting"]["frames"][0])
        expect(page.locator("#waiting-relay")).to_be_visible()
        actions = []
        for name in PACK["clickActions"][:3]:
            robot.click()
            frame(PACK["animations"][name]["frames"][0])
            assert lifecycle()["action"] == name, lifecycle()
            assert lifecycle()["timer"]
            expect(robot).to_have_attribute("data-mood","waiting")
            if name == "wave":
                page.screenshot(path=str(OUTPUT.parent / "goose-pet-wave.png"))
            page.wait_for_function("petPackState.action===''&&petPackState.timer===null",timeout=6000)
            frame(PACK["animations"]["waiting"]["frames"][0])
            actions.append(name)
        assert len(set(actions)) >= 3
        receipt["clickActions"] = actions

        # Navigate during an active action; no stale timer after secondary page.
        robot.click()
        assert lifecycle()["action"]
        menu("设置")
        page.wait_for_function("!petPackState.visible&&petPackState.timer===null&&!petPackState.playing")
        receipt["secondaryStopped"] = lifecycle()
        role("button", name="‹ 返回").click()
        expect(robot).to_have_attribute("data-pet-pack", "white-goose")
        page.wait_for_function("petPackState.visible")
        robot.click()
        assert lifecycle()["action"]
        page.evaluate("window.fixtureHidden=true;document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_function("!petPackState.visible&&petPackState.timer===null&&!petPackState.playing")
        receipt["hiddenSignalStopped"] = lifecycle()
        page.evaluate("window.fixtureHidden=false;document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_function("petPackState.visible")
        # Use a fresh context with reduced motion enabled before navigation.
        # The browser's MediaQuery is asserted independently of application state.
        reduced_page = browser.new_page(viewport={"width":350,"height":760},
                                        reduced_motion="reduce")
        reduced_page.on("pageerror", lambda error: errors.append(str(error)))
        reduced_page.expose_function("bridge",lambda name,args:req(name.split(".")[-1],args))
        reduced_page.add_init_script("window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}}")
        reduced_page.goto((ROOT / "panel/index.html").as_uri())
        assert reduced_page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches"), "Browser context did not honor reduced motion"
        expect(reduced_page.locator("#pixel-robot")).to_have_attribute("data-pet-pack","white-goose")
        reduced_page.wait_for_function("petPackState.reduced&&petPackState.timer===null")
        reduced_image=reduced_page.locator("#robot-avatar img")
        before=reduced_image.get_attribute("src")
        reduced_page.mouse.move(cx+70,cy,steps=4)
        reduced_page.wait_for_timeout(400)
        assert reduced_image.get_attribute("src") == before
        assert reduced_page.locator("#robot-avatar").evaluate("(e)=>getComputedStyle(e).transform") == "none"
        receipt["reducedMotion"]=reduced_page.evaluate("()=>({reduced:petPackState.reduced,timer:petPackState.timer,playing:petPackState.playing})")
        assert receipt["reducedMotion"] == {"reduced":True,"timer":None,"playing":False}
        reduced_page.close()
        page.bring_to_front()
        page.wait_for_function("petPackState.visible&&!petPackState.reduced")

        # Rapid Bot switch while action is running, then return to original mood.
        robot.click()
        tabs = page.get_by_role("tab")
        assert tabs.count() == 2
        tabs.nth(1).click()
        expect(tabs.nth(1)).to_have_attribute("aria-selected","true")
        tabs.nth(0).click()
        expect(tabs.nth(0)).to_have_attribute("aria-selected","true")
        page.wait_for_function("petPackState.scope===current&&petPackState.action===''")
        expect(robot).to_have_attribute("data-mood","waiting")
        frame(PACK["animations"]["waiting"]["frames"][0])
        assert not lifecycle()["timer"]
        receipt["rapidBotSwitch"] = lifecycle()

        avatar_settings()
        select_pet("classic")
        assert req("settings")["avatar"]["default"] == custom
        home()
        expect(robot).not_to_have_attribute("data-pet-pack","white-goose")
        expect(image).to_have_attribute("src",custom)
        page.reload()
        expect(image).to_have_attribute("src",custom)
        assert req("settings")["selectedPetId"] == "classic"
        assert req("settings")["avatar"]["default"] == custom
        receipt["restoredCustom"] = hashlib.sha256(custom.encode()).hexdigest()
        receipt["pageErrors"] = errors
        assert not errors
        OUTPUT.parent.mkdir(exist_ok=True)
        OUTPUT.write_text(json.dumps(receipt, indent=2, ensure_ascii=False),encoding="utf8")
        print(json.dumps(receipt, ensure_ascii=False))
        browser.close()
finally:
    proc.stdin.close()
    proc.wait(timeout=5)
