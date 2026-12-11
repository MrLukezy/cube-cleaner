import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        ctx = await b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("https://cube.lukezystudio.cn/?v=20261211m", wait_until="load")
        await pg.wait_for_timeout(500)
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(1500)
        await pg.screenshot(path="/tmp/m-block2.png")
        # 走到门口吸开隔壁
        r = await pg.evaluate("""()=>{ const {cube,player,state,update,keys}=__cc;
          const DP={'-v':[0.5,0],'+v':[0.5,1],'-u':[0,0.5],'+u':[1,0.5]};
          let pick=null;
          for (const s of cube.screens){ if(s.sealed) continue;
            for (const d of ['-u','+u','-v','+v']){ const a=cube.adj[s.id][d]; if(!a) continue;
              const nb=cube.screens[a.nb]; if(!nb.sealed) continue;
              if(s.doors[d]&&nb.doors[a.type]){pick={s,d,nb};break;} } if(pick)break; }
          if(!pick) return {err:'none'};
          player.screen=pick.s.id; player.u=DP[pick.d][0]; player.v=DP[pick.d][1];
          const reach=__cc.vacReach(pick.nb.id); const before=state.dustLeft;
          keys.Space=true; for(let i=0;i<400&&pick.nb.sealed;i++) update(1/60); keys.Space=false;
          return {reach, before, after: state.dustLeft, opened: !pick.nb.sealed}; }""")
        print(r, "errs", errs[:1])
        await pg.wait_for_timeout(500)
        await pg.screenshot(path="/tmp/m-block3.png")
        await b.close()
asyncio.run(main())
