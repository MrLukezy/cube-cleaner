import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width":1100,"height":720})
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://127.0.0.1:8933/", wait_until="load")
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(2400)
        # 找一块右下角的屏（右列 + 下排）
        info = await pg.evaluate("""() => { const {cube, projectPx, pick} = __cc;
          const out = {};
          for (const uv of [[.72,.72],[.28,.72],[.72,.28],[.28,.28]]) {
            for (const s of cube.screens) {
              const g = cube.screenGeometry(s);
              const px = projectPx(g.at(uv[0], uv[1]));
              const h = pick(px[0], px[1]);
              if (h && h.screen.id === s.id) {
                const p = h.p;
                out[uv.join('')] = {px: px.map(n=>Math.round(n)), id: s.id, p: p.map(n=>+n.toFixed(1)), d: g.d};
              }
            }
          }
          return out; }""")
        print(json.dumps({k: {"px": v["px"], "id": v["id"], "p": v["p"]} for k, v in info.items()}, ensure_ascii=False))
        key = list(info.keys())[0]
        px = info[key]["px"]
        async def drag(dx, dy, label):
            await pg.evaluate("()=>location.reload()")
            await pg.wait_for_timeout(1200)
            await pg.evaluate("()=>document.getElementById('btn-start').click()")
            await pg.wait_for_timeout(2200)
            await pg.mouse.move(px[0], px[1]); await pg.mouse.down()
            for k in range(1, 5):
                await pg.mouse.move(px[0] + dx*k/4, px[1] + dy*k/4); await pg.wait_for_timeout(110)
            r = await pg.evaluate("""() => { const d = __cc.drag, pv = __cc.cube.preview;
              return {axis: d && d.axis, layer: d && d.layer, ang: pv ? +pv.angle.toFixed(1) : null,
                      tx: d && d.tx, ty: d && d.ty, rpx: d && d.rpx, moved: d && +d.moved.toFixed(1)}; }""")
            await pg.mouse.up(); await pg.wait_for_timeout(700)
            r["tw"] = await pg.evaluate("()=>__cc.cube.twistCount")
            print(label, json.dumps(r))
        await drag(0, 70, "vertical-down")
        await drag(-70, 0, "horizontal-left")
        print("errs", errs)
        await b.close()
asyncio.run(main())
