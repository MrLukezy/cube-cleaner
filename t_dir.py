import asyncio, json, math
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width":1100,"height":720})
        await pg.goto("http://127.0.0.1:8933/", wait_until="load")
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(1500)
        r = await pg.evaluate("""() => {
          const {cube, projectPx} = __cc;
          const s = cube.screens[5];
          const f = cube.faceOf(s.id);
          const out = {};
          const meas = (tag) => {
            const g = cube.screenGeometry(s);
            const c = g.C;
            const p1 = projectPx(g.at(0.5, 0.5)), p2 = projectPx(g.at(0.9, 0.5));
            const tileAngle = Math.atan2(p2[1]-p1[1], p2[0]-p1[0]) * 180/Math.PI;
            // 机身局部 +X 的屏幕方向
            const t = cube.moduleTransform(s.module);
            const dx = [t.R[0], t.R[3], t.R[6]];   // R 的第一列
            const b1 = projectPx(t.p.map(n => n*0.5));
            const b2 = projectPx([0,1,2].map(i => t.p[i]*0.5 + dx[i]*0.35));
            const bodyAngle = Math.atan2(b2[1]-b1[1], b2[0]-b1[0]) * 180/Math.PI;
            return {tileAngle: +tileAngle.toFixed(1), bodyAngle: +bodyAngle.toFixed(1)};
          };
          out.before = meas('before');
          cube.dragBegin(f.axis, f.layer); cube.dragTo(40);
          out.after = meas('after');
          cube.preview = null;
          return out; }""")
        print(json.dumps(r))
        await b.close()
asyncio.run(main())
