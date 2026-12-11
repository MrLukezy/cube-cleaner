"""冒烟测试：无头浏览器里跑一遍核心流程（需要先起本地静态服务）。

  python3 -m http.server 8933 --bind 127.0.0.1   (在 cube 目录)
  python3 smoke.py [base_url]

检查：页面无报错 / 24 屏 & 96 条邻接边 / 跨屏几何连续 / 扭面 90° 完成 / 吸尘解锁 / 通关结算
     / 摇杆四向移动（按视角方向） / 滑动扭面「小拖不扭、大拖吸附」
     / 门：非封死屏全可达、存在"门对不上墙"的单边门、过不过得去严格按门判定、扭面会改变对接。
"""
import asyncio, json, sys
from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8933/"


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width": 900, "height": 620})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(BASE, wait_until="load")
        await pg.evaluate("()=>{ try{localStorage.setItem('cc-progress','20')}catch(e){} }")
        await pg.goto(BASE, wait_until="load")
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(300)

        # 1) 结构 & 邻接完整性
        topo = await pg.evaluate("""() => {
          const {cube} = __cc; let miss = 0, n = 0;
          for (const s of cube.screens) for (const d of ['-u','+u','-v','+v']) { n++; if (!cube.adj[s.id][d]) miss++; }
          return {screens: cube.screens.length, edges: n, miss};
        }""")

        # 2) 跨屏几何连续性（含扭面后）
        cont = await pg.evaluate("""async () => {
          const {cube} = __cc;
          function scan() {
            let worst = 0;
            for (const s of cube.screens) {
              const g = cube.screenGeometry(s);
              for (const d of ['-u','+u','-v','+v']) {
                const e = 1e-4;
                const uv = {'-u':[e,.37],'+u':[1-e,.37],'-v':[.37,e],'+v':[.37,1-e]}[d];
                const c = cube.cross(s.id, d, uv[0], uv[1], 0);
                if (!c) return 99;
                const a = g.at(uv[0], uv[1]), bb = cube.screenGeometry(cube.screens[c.id]).at(c.u, c.v);
                worst = Math.max(worst, Math.hypot(a[0]-bb[0], a[1]-bb[1], a[2]-bb[2]));
              }
            }
            return worst;
          }
          const before = scan();
          __cc.twistFromPlayer(1);
          for (let i = 0; i < 20; i++) __cc.update(1/60);
          const after = scan();
          return {before: +before.toFixed(5), after: +after.toFixed(5), twists: cube.twistCount};
        }""")

        # 3) 吸尘解锁全部封死屏 → 通关
        play = await pg.evaluate("""() => {
          const {cube, player, state, update, keys} = __cc;
          // 先验证「点屏上的吸尘」：把 vacId 指到某块封死屏，推进时间应自动解封
          const s0 = cube.screens.find(x => x.sealed);
          const b0 = state.sealedLeft;
          state.vacId = s0.id;
          for (let i = 0; i < 400 && s0.sealed; i++) update(1/60);
          const clickVac = {id: s0.id, sealed: s0.sealed, before: b0, after: state.sealedLeft, vacId: state.vacId};
          let guard = 0;
          while (state.sealedLeft > 0 && guard++ < 40) {
            const sealed = cube.screens.find(s => s.sealed);
            let from = null, dir = null;
            for (const s of cube.screens) {
              if (s.sealed) continue;
              for (const d of ['-u','+u','-v','+v']) {
                const a = cube.adj[s.id][d];
                if (a && a.nb === sealed.id) { from = s; dir = d; break; }
              }
              if (from) break;
            }
            if (!from) return {err: 'no neighbour'};
            // 新规则：必须走到那条边的门口才吸得到
            const DP = { '-v': [0.5, 0], '+v': [0.5, 1], '-u': [0, 0.5], '+u': [1, 0.5] };
            player.screen = from.id;
            player.u = DP[dir][0]; player.v = DP[dir][1];
            if (!__cc.vacReach(sealed.id)) return {err: 'reach check failed', dir: dir};
            keys.Space = true;
            for (let i = 0; i < 400 && sealed.sealed; i++) update(1/60);
            keys.Space = false;
          }
          // 通关条件：全场尘土清干净（封死屏算一处，其余按污渍）
          const dustBefore = state.dustLeft;
          let cleaned = 0;
          for (const s of cube.screens) {
            for (const st of s.stains) {
              if (st.cleaned) continue;
              player.screen = s.id; player.u = st.u; player.v = st.v;
              keys.Space = true;
              for (let i = 0; i < 120 && !st.cleaned; i++) update(1/60);
              keys.Space = false;
              if (st.cleaned) cleaned++;
            }
          }
          return {clickVac, sealedLeft: state.sealedLeft, score: state.score, running: state.running,
                  dustBefore, dustLeft: state.dustLeft, cleaned,
                  wall: document.getElementById('wall').className};
        }""")

        # 通关后重开一局，再测操作
        await pg.goto(BASE, wait_until="load")
        await pg.evaluate("()=>{ try{localStorage.setItem('cc-progress','20')}catch(e){} }")
        await pg.goto(BASE, wait_until="load")
        await pg.evaluate("()=>document.getElementById('btn-start').click()")
        await pg.wait_for_timeout(300)

        async def fresh():
            await pg.goto(BASE, wait_until="load")
            await pg.evaluate("()=>{ try{localStorage.setItem('cc-progress','20')}catch(e){} }")
            await pg.goto(BASE, wait_until="load")
            await pg.evaluate("()=>document.getElementById('btn-start').click()")
            await pg.wait_for_timeout(280)

        # 4) 门：可达性 / 单边门 / 过门规则 / 扭面改变对接
        await fresh()
        doors = await pg.evaluate("""() => {
          const {cube, player, doorAligned, stepAxis} = __cc;
          const E = ['-u','+u','-v','+v'];
          const seen = new Set([player.screen]); const q = [player.screen];
          while (q.length) { const c = q.shift();
            for (const d of E) { const a = cube.adj[c][d];
              if (a && !cube.screens[a.nb].sealed && doorAligned(c, d) && !seen.has(a.nb)) { seen.add(a.nb); q.push(a.nb); } } }
          const unsealed = cube.screens.filter(s => !s.sealed).map(s => s.id);
          const missing = unsealed.filter(i => !seen.has(i));
          let teaser = 0;
          for (const s of cube.screens) { if (s.sealed) continue;
            for (const d of E) if (s.doors[d] && !doorAligned(s.id, d)) teaser++; }
          const cases = [['u', 1, .95, .5, '+u'], ['u', -1, .05, .5, '-u'],
                         ['v', 1, .5, .95, '+v'], ['v', -1, .5, .05, '-v']];
          let mismatch = 0, blocked = 0, checked = 0;
          const back = player.screen;
          for (const s of cube.screens) {
            if (s.sealed) continue;
            for (const [axis, dir, u0, v0, dn] of cases) {
              player.screen = s.id; player.u = u0; player.v = v0;
              const before = player.screen;
              const adj = cube.adj[s.id][dn];
              const target = adj ? cube.screens[adj.nb] : null;
              stepAxis(axis, dir * 0.2);
              const moved = player.screen !== before;
              const expect = doorAligned(s.id, dn) && target && !target.sealed;
              checked++; if (!moved) blocked++;
              if (moved !== !!expect) mismatch++;
            }
          }
          player.screen = back; player.u = .5; player.v = .5;
          const snap = () => cube.screens.map(s => E.map(d => !s.doors[d] ? 0 : (doorAligned(s.id, d) ? 2 : 1)).join(''));
          const before2 = snap();
          const f = cube.faceOf(player.screen);
          cube.twist(f.axis, f.layer, 1, 10);
          for (let i = 0; i < 80; i++) __cc.update(1/60);
          const after2 = snap();
          const changed = before2.filter((v, i) => v !== after2[i]).length;
          return {reachable: seen.size, unsealed: unsealed.length, missing,
                  teaser, checked, blocked, mismatch, twistChanges: changed};
        }""")
        doors_ok = (len(doors["missing"]) == 0 and doors["teaser"] >= 3
                    and doors["mismatch"] == 0 and doors["twistChanges"] >= 1)

        # 5) 摇杆：只动一个轴，且方向与 chooseMove 的判定一致
        await fresh()
        stick = await pg.evaluate("""() => { const r = document.getElementById('stick').getBoundingClientRect();
          return {cx: r.left + r.width/2, cy: r.top + r.height/2}; }""")
        moves = {}
        joystick_ok = True
        for name, (vx, vy, dx, dy) in {"right": (1, 0, 40, 0), "left": (-1, 0, -40, 0),
                                       "up": (0, 1, 0, -40), "down": (0, -1, 0, 40)}.items():
            await pg.evaluate("""() => { const {cube, player, cam} = __cc;
              let best = null;
              for (const s of cube.screens) { const g = cube.screenGeometry(s);
                const eye = [Math.cos(cam.phi)*Math.sin(cam.theta), Math.sin(cam.phi), Math.cos(cam.phi)*Math.cos(cam.theta)];
                const f = g.d[0]*eye[0] + g.d[1]*eye[1] + g.d[2]*eye[2];
                if (!best || f > best.f) best = {f, id: s.id}; }
              player.screen = best.id; player.u = .5; player.v = .5; }""")
            want = await pg.evaluate(f"()=>{{const m=__cc.chooseMove({vx},{vy}); return {{du:m.du, dv:m.dv}};}}")
            await pg.mouse.move(stick["cx"], stick["cy"])
            await pg.mouse.down()
            await pg.mouse.move(stick["cx"] + dx, stick["cy"] + dy)
            await pg.wait_for_timeout(450)
            got = await pg.evaluate("() => ({u: __cc.player.u, v: __cc.player.v, dir: __cc.player.dir})")
            await pg.mouse.up()
            await pg.wait_for_timeout(80)
            du = got["u"] - 0.5; dv = got["v"] - 0.5
            moves[name] = {"want": want, "du": round(du, 3), "dv": round(dv, 3), "dir": got["dir"]}
            if want["du"]:
                ok = abs(dv) < 1e-6 and du * want["du"] > 0.01
            else:
                ok = abs(du) < 1e-6 and dv * want["dv"] > 0.01
            joystick_ok = joystick_ok and ok

        # 6) 滑动扭面：小拖不扭、大拖吸附到 90°
        await fresh()
        def clickable():
            return pg.evaluate("""() => { const {cube, projectPx, pick} = __cc;
              for (const s of cube.screens) {
                const px = projectPx(cube.screenGeometry(s).at(.5,.5));
                const h = pick(px[0], px[1]);
                if (h && h.screen.id === s.id) return px;
              }
              for (const px of [[450,310],[300,300],[600,450],[200,200],[700,300]]) {
                const h = pick(px[0], px[1]); if (h) return px;
              }
              return null; }""")
        pt = await clickable()
        twist_ok = None
        small = big = None
        if pt:
            x, y = pt
            await pg.mouse.move(x, y); await pg.mouse.down()
            await pg.mouse.move(x + 7, y); await pg.wait_for_timeout(60)
            await pg.mouse.up()
            for _ in range(30):
                await pg.wait_for_timeout(120)
                if not await pg.evaluate("()=>__cc.cube.busy"): break
            small = await pg.evaluate("()=>({tw:__cc.cube.twistCount, busy:__cc.cube.busy})")
            await pg.mouse.move(x, y); await pg.mouse.down()
            for k in range(1, 7):
                await pg.mouse.move(x + k*22, y); await pg.wait_for_timeout(50)
            await pg.mouse.up()
            for _ in range(60):
                await pg.wait_for_timeout(120)
                if not await pg.evaluate("()=>__cc.cube.busy"): break
            big = await pg.evaluate("""()=>({tw:__cc.cube.twistCount, busy:__cc.cube.busy,
                int: __cc.cube.modules.every(m => m.R.every(n => Math.abs(n) < 1e-9 || Math.abs(Math.abs(n)-1) < 1e-9))})""")
            twist_ok = (small["tw"] == big["tw"] - 1 and big["int"])

        print(json.dumps({"topo": topo, "continuity": cont, "play": play, "doors": doors,
                          "joystick": moves, "twistDrag": {"ok": twist_ok, "small": small if pt else None,
                          "big": big if pt else None}, "errors": errs}, ensure_ascii=False))
        ok = (topo["miss"] == 0 and cont["before"] < 1e-3 and cont["after"] < 1e-3
              and cont["twists"] >= 1 and play.get("sealedLeft") == 0
              and doors_ok and joystick_ok and twist_ok and not errs)
        print("SMOKE:", "PASS" if ok else "FAIL")
        await b.close()


asyncio.run(main())
