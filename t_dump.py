import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width":900,"height":620})
        await pg.goto("http://127.0.0.1:8933/", wait_until="load")
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(700)
        data = await pg.evaluate("""() => {
          const {cube, player, ents} = __cc;
          const D = ['-u','+u','-v','+v'];
          const screens = cube.screens.map(s => {
            const g = cube.screenGeometry(s);
            const doors = {}, nb = {}, aligned = {};
            for (const d of D) {
              doors[d] = !!s.doors[d];
              const a = cube.adj[s.id][d];
              nb[d] = a ? a.nb : null;
              aligned[d] = !!__cc.doorAligned(s.id, d);
            }
            const mod = s.module;
            return {
              id: s.id,
              module: mod.id,
              p: mod.p,
              d: g.d.map(n => Math.round(n)),
              u: g.u.map(n => Math.round(n)),
              v: g.v.map(n => Math.round(n)),
              sealed: !!s.sealed,
              doors, nb, aligned,
              slimes: ents.filter(e => e.screen === s.id && e.type === 'slime').length,
              coins: (s.coins || []).length,
              stains: (s.stains || []).length,
              zone: s.zone
            };
          });
          return {start: player.screen, total: cube.screens.length,
                  sealedCount: cube.screens.filter(s => s.sealed).length,
                  screens};
        }""")
        open('/tmp/level.json','w').write(json.dumps(data, ensure_ascii=False, indent=1))
        print("screens", data["total"], "start", data["start"], "sealed", data["sealedCount"])
        await b.close()
asyncio.run(main())
