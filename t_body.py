import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width":1100,"height":720})
        pg.on("pageerror", lambda e: print("ERR", e))
        await pg.goto("http://127.0.0.1:8933/", wait_until="load")
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(800)
        info = await pg.evaluate("""() => { const {cube, cam} = __cc;
          const s = cube.screens[5];
          const d = cube.screenGeometry(s).d;
          cam.gtheta = cam.theta = Math.atan2(d[0], d[2]);
          cam.gphi = cam.phi = 0.35;
          return {d, face: cube.faceOf(s.id)}; }""")
        await pg.wait_for_timeout(800)
        await pg.evaluate("(f)=>{ __cc.cube.dragBegin(f.axis, f.layer); __cc.cube.dragTo(40); }", info["face"])
        await pg.wait_for_timeout(400)
        await pg.screenshot(path="/tmp/with-bodies.png")
        await pg.evaluate("()=>{ window.__noBodies = true; }")
        await pg.wait_for_timeout(400)
        await pg.screenshot(path="/tmp/no-bodies.png")
        print("ok")
        await b.close()
asyncio.run(main())
