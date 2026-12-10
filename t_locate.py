import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width":1100,"height":720})
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://127.0.0.1:8933/", wait_until="load")
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(2500)
        # 先把相机拖到一个奇怪角度
        await pg.evaluate("()=>{ __cc.cam.gtheta = __cc.cam.theta = 2.4; __cc.cam.gphi = __cc.cam.phi = -0.6; }")
        await pg.wait_for_timeout(600)
        before = await pg.evaluate("()=>({th:+__cc.cam.theta.toFixed(2), ph:+__cc.cam.phi.toFixed(2), want: __cc.cube.screenGeometry(__cc.cube.screens[__cc.player.screen]).d})")
        print("before", json.dumps(before))
        await pg.click("#btn-locate")
        await pg.wait_for_timeout(1400)
        after = await pg.evaluate("""() => { const g = __cc.cube.screenGeometry(__cc.cube.screens[__cc.player.screen]);
          const d = g.d;
          const wantTh = Math.atan2(d[0], d[2]);
          const wantPh = Math.max(-1.42, Math.min(1.42, Math.asin(Math.max(-1, Math.min(1, d[1])))));
          return {th: +__cc.cam.theta.toFixed(2), ph: +__cc.cam.phi.toFixed(2),
                  wantTh: +wantTh.toFixed(2), wantPh: +wantPh.toFixed(2),
                  err: +Math.hypot(__cc.cam.theta - wantTh, __cc.cam.phi - wantPh).toFixed(3)}; }""")
        print("after ", json.dumps(after))
        await pg.screenshot(path="shots/95-locate.png")
        print("errs", errs)
        await b.close()
asyncio.run(main())
