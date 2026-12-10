import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        ctx = await b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("https://cube.lukezystudio.cn/", wait_until="load")
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(900)
        box = await pg.evaluate("()=>{const r=document.getElementById('btn-locate').getBoundingClientRect(); return [r.x,r.y,r.width,r.height];}")
        print("locate btn", [round(v) for v in box])
        await pg.screenshot(path="shots/96-mobile-locate.png")
        await pg.click("#btn-locate"); await pg.wait_for_timeout(1200)
        print("after locate", await pg.evaluate("()=>[+__cc.cam.theta.toFixed(2), +__cc.cam.phi.toFixed(2)]"), "errs", errs)
        await b.close()
asyncio.run(main())
