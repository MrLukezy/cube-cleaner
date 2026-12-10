import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={"width":1400,"height":1000})
        await pg.goto("https://design.lukezystudio.cn/doc/cube-cleaner-cube-cleaner-level.html", wait_until="load")
        await pg.wait_for_timeout(800)
        await pg.screenshot(path="/tmp/doc-top.png")
        # 表格区域
        h = await pg.evaluate("()=>document.body.scrollHeight")
        print("height", h)
        await pg.evaluate("()=>window.scrollTo(0, 2600)")
        await pg.wait_for_timeout(400)
        await pg.screenshot(path="/tmp/doc-table.png")
        await b.close()
asyncio.run(main())
