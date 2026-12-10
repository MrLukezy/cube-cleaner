import asyncio
from playwright.async_api import async_playwright
async def main():
    bad=[]
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        ctx = await b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("https://cube.lukezystudio.cn/?lv=1", wait_until="load")
        await pg.evaluate("()=>{localStorage.setItem('cc-progress','20')}")
        for lv in range(1,21):
            errs.clear()
            await pg.goto(f"https://cube.lukezystudio.cn/?lv={lv}", wait_until="load")
            await pg.evaluate("()=>{document.getElementById('btn-start').click();}")
            await pg.wait_for_timeout(650)
            info = await pg.evaluate("""() => ({N:__cc.cube.N, scr:__cc.cube.screens.length,
                sealed:__cc.cube.screens.filter(s=>s.sealed).length, total:__cc.state.total,
                run:__cc.state.running,
                locked:__cc.cube.screens.filter(s=>s.locked).length})""")
            ok = info["run"] and not errs and info["sealed"]==info["total"]
            if not ok: bad.append((lv,info,errs[:1]))
        await pg.screenshot(path="/tmp/final-mob.png")
        await b.close()
    print("checked 20 levels, BAD =", bad)
asyncio.run(main())
