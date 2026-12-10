import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={"width":1300,"height":940})
        await pg.goto("https://design.lukezystudio.cn/doc/cube-cleaner-cube-cleaner-level.html", wait_until="load")
        await pg.wait_for_timeout(700)
        await pg.screenshot(path="/tmp/d1.png")
        await pg.evaluate("()=>{const h=[...document.querySelectorAll('h2')].find(x=>x.textContent.includes('五、')); h.scrollIntoView();}")
        await pg.wait_for_timeout(400)
        await pg.screenshot(path="/tmp/d2.png")
        await b.close()
asyncio.run(main())
