import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width":1100,"height":720})
        pg.on("pageerror", lambda e: print("ERR", e))
        await pg.goto("http://127.0.0.1:8933/", wait_until="load")
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(2200)
        await pg.evaluate("""() => { window.__log = [];
          const c = __cc.cube, dt = c.dragTo.bind(c);
          c.dragTo = (v) => { window.__log.push(['dragTo', v]); return dt(v); };
          const db = c.dragBegin.bind(c);
          c.dragBegin = (a, l) => { const r = db(a, l); window.__log.push(['dragBegin', a, l, r]); return r; };
        }""")
        await pg.mouse.move(551, 438); await pg.mouse.down()
        for k in range(1, 5):
            await pg.mouse.move(551, 438 + 17.5*k); await pg.wait_for_timeout(130)
        print(json.dumps(await pg.evaluate("()=>({log: window.__log, drag: {axis: __cc.drag.axis, angle: __cc.drag.angle, tx: __cc.drag.tx, ty: __cc.drag.ty}, pv: __cc.cube.preview && __cc.cube.preview.angle})"), ensure_ascii=False))
        await pg.mouse.up()
        await b.close()
asyncio.run(main())
