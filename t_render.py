import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/unfold.png'
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={"width":1400,"height":1000}, device_scale_factor=2)
        await pg.goto("file:///tmp/unfold.svg", wait_until="load")
        await pg.wait_for_timeout(400)
        el = await pg.query_selector("svg")
        await el.screenshot(path=out)
        print("saved", out)
        await b.close()
asyncio.run(main())
