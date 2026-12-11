import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width":900,"height":620})
        await pg.goto("http://127.0.0.1:8933/?lv=1", wait_until="load")
        await pg.evaluate("()=>{document.getElementById('btn-start').click();}")
        await pg.wait_for_timeout(1000)
        print(await pg.evaluate("""()=>{const c=__cc.cube;
          return {player: __cc.player.screen,
                  dirty: c.screens.filter(s=>s.sealed).map(s=>{const g=c.screenGeometry(s);return {id:s.id, d:g.d, C:g.C};}),
                  cam: {theta:__cc.cam.theta, phi:__cc.cam.phi}};}"""))
        await b.close()
asyncio.run(main())
