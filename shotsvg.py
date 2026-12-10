import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    pair = sys.argv[1:]  # pairs: svg png
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for i in range(0, len(pair), 2):
            svg, png = pair[i], pair[i+1]
            pg = await b.new_page(viewport={"width":1400,"height":800}, device_scale_factor=2)
            await pg.goto(f"file://{svg}", wait_until="load")
            await pg.wait_for_timeout(300)
            el = await pg.query_selector("svg")
            await el.screenshot(path=png)
            await pg.close()
            print("saved", png)
        await b.close()
asyncio.run(main())
