"""Real Chromium boundary, spring return and clipped-home regression."""
import argparse
import json
import math
from pathlib import Path
import subprocess
import tempfile

from playwright.sync_api import expect, sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--evidence", type=Path)
    args = parser.parse_args()
    root = args.root.resolve()
    evidence = args.evidence or Path(tempfile.mkdtemp(prefix="orca-pet-gaze-boundary-"))
    evidence.mkdir(parents=True, exist_ok=True)
    proc = subprocess.Popen(
        ["node", "--disable-warning=ExperimentalWarning", str(root / "tests/status-driver.mjs")],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding="utf8", cwd=root,
    )

    def req(name, payload=None):
        proc.stdin.write(json.dumps({"name": name, "p": payload or {}}, ensure_ascii=False) + "\n")
        proc.stdin.flush()
        reply = json.loads(proc.stdout.readline())
        assert reply["ok"], reply
        return reply.get("data")

    def geometry(page):
        return page.evaluate("""()=>{const rect=e=>{const x=e.getBoundingClientRect();
          return {x:x.left,y:x.top,right:x.right,bottom:x.bottom,w:x.width,h:x.height}};
          const p=document.querySelector('#list>.pinned');
          return {header:rect(document.getElementById('pixel-header')),tabs:rect(document.getElementById('bots')),
          list:rect(document.getElementById('list')),pinned:p?rect(p):null,
          border:p?getComputedStyle(p).borderBottomWidth:null}}""")

    def active(page):
        page.wait_for_function("petPackState.gazeActive")

    def stopped(page):
        page.wait_for_function("""!petPackState.gazeActive&&petPackState.timer===null&&
            getComputedStyle(document.getElementById('robot-avatar')).transform==='none'""")

    try:
        prefs = req("settings")
        req("saveSettings", {"preferences": {**prefs, "selectedPetId": "white-goose"}, "basePreferences": prefs})
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome", headless=True)
            page = browser.new_page(viewport={"width": 440, "height": 760})
            page.set_default_timeout(6000)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.expose_function("bridge", lambda n, p: req(n.split(".")[-1], p))
            page.add_init_script("""window.nativeRAF=requestAnimationFrame.bind(window);window.rafCalls=0;
                window.requestAnimationFrame=f=>{window.rafCalls++;return window.nativeRAF(f)};
                window.orca={plugin:{request:(n,p={})=>window.bridge(n,p)}};""")
            page.goto((root / "panel/index.html").as_uri())
            expect(page.locator("#pixel-robot")).to_have_attribute("data-pet-pack", "white-goose")
            page.wait_for_function("petPackState.visible&&!refreshing")
            g = geometry(page)
            x = math.floor(g["header"]["right"] - 35)
            head_y = math.floor(g["header"]["y"] + 12)
            tab_y = math.floor((g["tabs"]["y"] + g["tabs"]["bottom"]) / 2)
            line = g["pinned"]["bottom"]
            border = g["border"]
            assert border == "1px", g

            page.mouse.move(x, head_y)
            active(page)
            page.mouse.move(x, tab_y)
            active(page)
            page.mouse.move(x, math.floor(line - 1))
            active(page)
            page.wait_for_timeout(240)
            assert page.locator("#robot-avatar").evaluate("e=>getComputedStyle(e).transform") != "none"
            page.mouse.move(x, math.floor(line + 1))
            trace = page.evaluate("""()=>new Promise(resolve=>{const start=performance.now(),values=[];
              function next(t){const e=document.querySelector('#robot-avatar');
                values.push({t:t-start,active:petPackState.gazeActive,tr:getComputedStyle(e).transform});
                if(!petPackState.gazeActive||t-start>1600)resolve(values);else window.nativeRAF(next)}
              window.nativeRAF(next)})""")
            assert trace[0]["active"] and trace[0]["tr"] != "none", trace[:2]
            stopped(page)
            distinct = len({frame["tr"] for frame in trace})
            assert len(trace) > 3 and distinct > 3, trace
            page.evaluate("window.rafCalls=0")
            for i in range(20):
                page.mouse.move(100 + i * 5, math.floor(line + 1 + i * 5))
            page.wait_for_timeout(150)
            stopped(page)
            raf = page.evaluate("window.rafCalls")
            assert raf == 0, raf

            page.mouse.move(x, tab_y)
            active(page)
            page.mouse.move(-10, head_y)
            stopped(page)
            page.mouse.move(x, head_y)
            active(page)
            page.locator("#pixel-header").hover(position={"x": 10, "y": 10})
            page.locator("#bento-toggle").click()
            stopped(page)
            page.mouse.move(x, head_y)
            page.wait_for_timeout(100)
            stopped(page)
            page.locator("#bento-toggle").click()
            page.mouse.move(x, head_y)
            active(page)
            page.locator("#pixel-header").hover(position={"x": 10, "y": 10})
            page.locator("#options").click()
            page.get_by_role("menuitem", name="设置", exact=True).click()
            stopped(page)
            page.mouse.move(x, head_y)
            page.wait_for_timeout(100)
            stopped(page)
            page.locator(".settings-head .back").click()

            # Resize the real viewport until the list has some height, but the
            # home wrapper extends beyond its clipping rectangle.
            g = geometry(page)
            clipped = None
            for extra in [20, 25, 30, 35, 40, 45, 50, 55]:
                page.set_viewport_size({"width": 440, "height": math.ceil(g["list"]["y"] + extra)})
                page.wait_for_timeout(80)
                candidate = geometry(page)
                if 5 < candidate["list"]["h"] < candidate["pinned"]["h"] - 3:
                    clipped = candidate
                    break
            assert clipped is not None, candidate
            assert clipped["pinned"]["bottom"] > clipped["list"]["bottom"], clipped
            py = math.floor(clipped["list"]["y"] + 3)
            assert clipped["header"]["bottom"] <= py < clipped["list"]["bottom"], clipped
            page.mouse.move(x, py)
            page.wait_for_timeout(120)
            stopped(page)
            page.mouse.move(x, head_y)
            active(page)
            page.set_viewport_size({"width": 440, "height": 760})
            page.wait_for_timeout(100)
            g = geometry(page)
            # Test-only removal represents a Bot without a visible home row.
            page.evaluate("document.querySelector('#list > .pinned').remove()")
            page.wait_for_timeout(80)
            page.mouse.move(x, math.floor(g["header"]["bottom"] + 2))
            stopped(page)
            page.mouse.move(x, head_y)
            active(page)
            assert not errors, errors
            result = {
                "line": line, "border": border,
                "headerAccepted": True, "tabsAccepted": True, "homeLastPixelAccepted": True,
                "belowLineReturnFrames": len(trace), "returnMs": round(trace[-1]["t"], 1),
                "distinctTransforms": distinct, "belowZoneAppRAF": raf, "outsideXStopped": True,
                "bentoSettingsStopped": True, "clippedHomeFallback": True, "clippedGeometry": clipped,
                "missingHomeFallback": True, "pageErrors": errors,
            }
            (evidence / "pet-gaze-boundary.json").write_text(
                json.dumps({"result": result, "returnTrace": trace}, indent=2, ensure_ascii=False),
                encoding="utf8",
            )
            print(json.dumps({**result, "evidence": str(evidence)}, ensure_ascii=False))
            browser.close()
    finally:
        proc.stdin.close()
        proc.wait(timeout=5)


if __name__ == "__main__":
    main()
