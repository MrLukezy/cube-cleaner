import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width":1100,"height":720})
        pg.on("pageerror", lambda e: print("ERR", e))
        await pg.goto("http://127.0.0.1:8933/", wait_until="load")
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(2400)
        await pg.mouse.move(551, 438); await pg.mouse.down()
        for k in range(1, 5):
            await pg.mouse.move(551, 438 + 16*k); await pg.wait_for_timeout(130)
        await pg.screenshot(path="shots/97-slice-down.png")
        print("down", await pg.evaluate("()=>[__cc.drag.axis, __cc.drag.layer, +__cc.cube.preview.angle.toFixed(1)]"))
        await pg.mouse.up(); await pg.wait_for_timeout(900)
        await pg.screenshot(path="shots/98-after.png")
        print("tw", await pg.evaluate("()=>__cc.cube.twistCount"))
        await b.close()
asyncio.run(main())
