import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width":900,"height":620})
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://127.0.0.1:8933/", wait_until="load")
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(900)
        v = await pg.evaluate("()=>__cc.validateLevel()")
        print(json.dumps(v, ensure_ascii=False))
        print("errs", errs)
        await b.close()
asyncio.run(main())
