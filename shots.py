"""生成 README 用的展示截图。需要先起本地静态服务：
   python3 -m http.server 8933 --bind 127.0.0.1   (在 cube 目录)
   python3 shots.py [base_url]
"""
import asyncio, sys
from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8933/"

OPEN = "()=>document.getElementById('btn-start').click()"


async def desktop(p):
    b = await p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = await b.new_page(viewport={"width": 1280, "height": 800})
    pg.on("pageerror", lambda e: print("ERR", e))
    await pg.goto(BASE, wait_until="load")
    await pg.wait_for_timeout(700)
    await pg.screenshot(path="shots/01-title.png")

    await pg.evaluate(OPEN)
    await pg.wait_for_timeout(500)
    await pg.evaluate("""() => {
      const {cube, player, state} = __cc;
      // 摆一个"玩到一半"的局面：选正对相机的封死屏，玩家站到它旁边吸尘
      let best = null;
      for (const s of cube.screens) {
        if (!s.sealed) continue;
        const d = cube.screenGeometry(s).d;
        const sc = d[0] + d[2] + d[1] * 0.6;
        if (!best || sc > best.sc) best = {s, d, sc};
      }
      const cam = __cc.cam;
      cam.theta = cam.gtheta = Math.atan2(best.d[0], best.d[2]) + 0.42;
      cam.phi = cam.gphi = 0.42;
      let from = null;
      for (const s of cube.screens) {
        if (s.sealed) continue;
        for (const k of ['-u', '+u', '-v', '+v']) {
          const a = cube.adj[s.id][k];
          if (a && a.nb === best.s.id) { from = s; break; }
        }
        if (from) break;
      }
      player.screen = from.id; player.u = 0.55; player.v = 0.6; player.dir = 1;
      state.score = 1240; state.time = 96;
      for (const s of cube.screens) {
        if (s.stains[0] && s.id % 2 === 0) s.stains[0].cleaned = true;
        for (const c of s.coins) if (s.id % 3 === 0) c.got = true;
      }
      __cc.keys.Space = true;
      for (let i = 0; i < 80; i++) __cc.update(1 / 60);
    }""")
    await pg.wait_for_timeout(400)
    await pg.screenshot(path="shots/02-vacuum.png")

    await pg.evaluate("""() => {
      __cc.keys.Space = false;
      window.requestAnimationFrame = () => 0;   // 冻结主循环，停在扭转中途
      __cc.twistFromPlayer(1);
      for (let i = 0; i < 8; i++) __cc.update(1 / 60);   // 约 133ms，停在"扭到一半"
      __cc.render();
    }""")
    await pg.wait_for_timeout(350)
    await pg.screenshot(path="shots/03-twist.png")
    await b.close()


async def mobile(p):
    b = await p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = await b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    await pg.goto(BASE, wait_until="load")
    await pg.wait_for_timeout(600)
    await pg.screenshot(path="shots/04-mobile-title.png")
    await pg.evaluate(OPEN)
    await pg.wait_for_timeout(500)
    await pg.evaluate("""() => { __cc.keys.Space = true; for (let i = 0; i < 40; i++) __cc.update(1 / 60); __cc.keys.Space = false; }""")
    await pg.wait_for_timeout(300)
    await pg.screenshot(path="shots/05-mobile-play.png")
    await b.close()


async def main():
    async with async_playwright() as p:
        await desktop(p)
        await mobile(p)


asyncio.run(main())
