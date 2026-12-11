/* game.js — 玩法：24 屏魔方上的清洁小机器人 */
(function () {
  'use strict';

  const canvas = document.getElementById('gl');
  const R = new GLX.Renderer(canvas);

  /* ---------------- 关卡 ---------------- */
  // 兜底：万一 js/levels.js 没加载到（旧缓存里的 index.html 不带它），也不要整个游戏挂掉
  if (!window.LEVELS) {
    window.LEVELS = [{ lv: 1, n: 2, name: '立方', sub: '2×2×2', sealed: 3, slimes: 3, coins: 6, stains: 3, budget: 4, target: 150, gears: [] }];
  }
  if (!window.GEAR_INFO) window.GEAR_INFO = {};
  if (!window.levelById) window.levelById = (lv) => window.LEVELS[0];

  const QS = new URLSearchParams(location.search);
  if (QS.get('bodies') === '0') window.__noBodies = true;   // 调试：关掉机身，只看屏幕
  const PROG0 = (function () { try { return Math.max(1, +localStorage.getItem('cc-progress') || 1); } catch (e) { return 1; } })();
  const LV_NO = Math.max(1, Math.min(PROG0, Math.min(LEVELS.length, parseInt(QS.get('lv') || String(PROG0), 10) || 1)));
  const LV = levelById(LV_NO);
  const N = LV.n;

  const cube = new Cube(N);
  const GRID = Art.GRID;
  const CELL = 1 / GRID;
  const PR = 0.042;            // 机器人碰撞半径（屏幕坐标）
  const SPEED = 0.62;          // 屏/秒
  const SEAL_TIME = 1.8;       // 吸开一块脏屏（整块地）所需秒数
  const TILE_VAC = 1.6;        // 吸干净"一整块屏"的地面所需秒数
  const SLOW_FACTOR = 0.5;

  Art.init(cube.screens.length);
  R.setAtlas(Art.atlas, Art.atlas.width, Art.atlas.height);

  /* ---------------- 世界数据 ---------------- */
  const zones = {};
  {
    const byFace = { '1,0,0': 2, '-1,0,0': 4, '0,1,0': 0, '0,-1,0': 5, '0,0,1': 1, '0,0,-1': 3 };
    for (const s of cube.screens) {
      const g = cube.screenGeometry(s);
      const k = g.d.map(n => Math.round(n)).join(',');
      s.zone = byFace[k] != null ? byFace[k] : 0;
    }
  }

  function seeded(seed) {
    let s = seed * 7919 + 104729;
    return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }

  const EDGES = ['-u', '+u', '-v', '+v'];

  function buildGrid(screen) {
    const g = new Uint8Array(GRID * GRID);
    const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < GRID && y < GRID) g[y * GRID + x] = v; };
    for (let i = 0; i < GRID; i++) { set(i, 0, 1); set(i, GRID - 1, 1); set(0, i, 1); set(GRID - 1, i, 1); }
    // 只有"开着"的那条边才在 2 格中点开门洞；其余边是实墙
    const open = screen.sealed ? {} : (screen.doors || {});
    if (open['-v']) { set(4, 0, 0); set(5, 0, 0); }
    if (open['+v']) { set(4, GRID - 1, 0); set(5, GRID - 1, 0); }
    if (open['-u']) { set(0, 4, 0); set(0, 5, 0); }
    if (open['+u']) { set(GRID - 1, 4, 0); set(GRID - 1, 5, 0); }

    const r = seeded(screen.id + 3);
    const blocks = 2 + Math.floor(r() * 3);
    for (let i = 0; i < blocks; i++) {
      const horizontal = r() > 0.5;
      const len = 2 + Math.floor(r() * 2);
      const x0 = 2 + Math.floor(r() * 5), y0 = 2 + Math.floor(r() * 5);
      for (let k = 0; k < len; k++) {
        const x = horizontal ? x0 + k : x0;
        const y = horizontal ? y0 : y0 + k;
        // 中间十字与门洞通道留空
        if (y === 4 || y === 5 || x === 4 || x === 5) continue;
        set(x, y, 1);
      }
    }
    return g;
  }

  // 出生屏：前面（+Z）左下角那块 —— 任何 N 都有
  const START_ID = (() => {
    let best = null, bestKey = Infinity;
    for (const s of cube.screens) {
      const g = cube.screenGeometry(s);
      if (g.d[2] < 0.5) continue;
      const key = g.C[0] * 10 - g.C[1];      // x 最小、y 最小
      if (key < bestKey) { bestKey = key; best = s; }
    }
    return best.id;
  })();

  // 封死屏：按关卡 id 做种子，从非出生屏里挑 LV.sealed 块（同一关永远同一张图）
  /* 上锁屏（要万能钥匙开）：按关卡 id 做种子挑，同一关永远同一张图 */
  const LOCKED_IDS = (() => {
    const n = LV.locked || 0;
    if (!n) return [];
    const r = seeded(LV.lv * 613 + 41);
    const pool = cube.screens.filter(s => s.id !== 0).map(s => s.id);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    return pool.slice(0, Math.min(n, pool.length));
  })();
  const SEALED_IDS = [];   // 旧概念：现在"脏屏"就是封死，按尘土算

  /* 门位：每条边开 / 不开。先长一棵生成树保证初始布局走得通，再随机加一批岔路 */
  // 关卡合法性自检：联通性 / 每个封死屏都有吸尘入口 / 解封后全图连通
  function validateLevel() {
    const D4 = ['-u', '+u', '-v', '+v'];
    const pass = (s, d) => doorAligned(s, d);
    const walk = (allow) => {
      const seen = new Set([player.screen]); const q = [player.screen];
      while (q.length) {
        const cur = q.shift();
        for (const d of D4) {
          const a = cube.adj[cur] && cube.adj[cur][d];
          if (!a || seen.has(a.nb) || !allow(a.nb)) continue;
          if (!pass(cur, d)) continue;
          seen.add(a.nb); q.push(a.nb);
        }
      }
      return seen;
    };
    const unsealed = walk(id => !cube.screens[id].sealed);
    const missing = cube.screens.filter(s => !s.sealed && !unsealed.has(s.id)).map(s => s.id);
    const gates = [];
    for (const s of cube.screens) {
      if (!s.sealed) continue;
      let ok = false;
      for (const d of D4) {
        const a = cube.adj[s.id] && cube.adj[s.id][d];
        if (!a || !unsealed.has(a.nb)) continue;
        for (const e of D4) {
          const b = cube.adj[a.nb] && cube.adj[a.nb][e];
          if (b && b.nb === s.id && pass(a.nb, e)) { ok = true; break; }
        }
        if (ok) break;
      }
      gates.push([s.id, ok]);
    }
    return {
      unsealed: unsealed.size,
      unsealedTotal: cube.screens.filter(s => !s.sealed).length,
      missing,
      gates,
      badGates: gates.filter(g => !g[1]).map(g => g[0])
    };
  }

  function buildDoors(startId) {
    const doors = cube.screens.map(() => ({ '-u': false, '+u': false, '-v': false, '+v': false }));
    const rnd = seeded(LV.lv * 131 + startId * 13 + 7);
    const isOpen = (id, d) => !!doors[id][d];
    const deg = (id, seen) => {
      let n = 0;
      for (const d of EDGES) {
        const a = cube.adj[id] && cube.adj[id][d];
        if (a && !seen.has(a.nb)) n++;
      }
      return n;
    };

    /* 1) 随机化 DFS 生成树：一条一条"走廊"，不是到处互通。
          只有 屏数-1 条边有门，走到头就得原路退回来 —— 这是难度的地基。
          挑下一个邻居时优先走"死路"（未访问邻居少的），走廊就会更长。 */
    const seen = new Set([startId]);
    const stack = [startId];
    while (stack.length) {
      const cur = stack[stack.length - 1];
      const cands = [];
      for (const d of EDGES) {
        const a = cube.adj[cur] && cube.adj[cur][d];
        if (a && !seen.has(a.nb)) cands.push([d, a]);
      }
      if (!cands.length) { stack.pop(); continue; }
      cands.sort((x, y) => deg(x[1].nb, seen) - deg(y[1].nb, seen) || (rnd() - 0.5));
      const [d, a] = cands[0];
      doors[cur][d] = true;
      doors[a.nb][a.type] = true;
      seen.add(a.nb);
      stack.push(a.nb);
    }

    /* 2) 每条还没开门的边，收集起来备用 */
    const free = [];
    for (const s of cube.screens) {
      for (const d of EDGES) {
        const a = cube.adj[s.id] && cube.adj[s.id][d];
        if (!a || s.id > a.nb) continue;
        if (isOpen(s.id, d) || isOpen(a.nb, a.type)) continue;
        free.push([s.id, d, a.nb, a.type]);
      }
    }
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = free[i]; free[i] = free[j]; free[j] = t;
    }

    /* 3) 捷径：成对开几扇，让路好走一点（难度低的关给得多，越往后越少） */
    const shortcuts = Math.min(LV.shortcuts || 0, free.length);
    for (let i = 0; i < shortcuts; i++) {
      const [s1, d1, s2, d2] = free.pop();
      doors[s1][d1] = true; doors[s2][d2] = true;
    }

    /* 4) 单边门：只开一侧，另一侧是墙 —— 走不过去，得扭一层换个对接。
          越往后越多，这是主要的难度来源之一 */
    const teasers = Math.min(LV.teasers || 0, free.length);
    for (let i = 0; i < teasers; i++) {
      const [s1, d1] = free.pop();
      doors[s1][d1] = true;
    }
    return doors;
  }

  for (const s of cube.screens) {
    s.locked = LOCKED_IDS.indexOf(s.id) >= 0;
  }
  const doors = buildDoors(START_ID);

  /* 谁一开始是脏的？
     1) 按"两边都有门"的边算门距 —— 出生点 0，走一步 +1
     2) 脏屏只从"离出生点足够远"的屏里挑（LV.delay = 最少隔几道门），
        这样前中期都得先走一段、扭几层才碰得到第一块脏屏
     3) 从这片远处里挑最近的几块，取够 LV.dust 块 —— 脏屏就像从远处漫过来的一圈 */
  const DUST_DIST = (() => {
    const dist = new Map([[START_ID, 0]]);
    const q = [START_ID];
    while (q.length) {
      const cur = q.shift();
      for (const d of EDGES) {
        const a = cube.adj[cur] && cube.adj[cur][d];
        if (!a || dist.has(a.nb)) continue;
        if (!doors[cur][d]) continue;
        if (!doors[a.nb][a.type]) continue;
        dist.set(a.nb, dist.get(cur) + 1);
        q.push(a.nb);
      }
    }
    return dist;
  })();

  const DIRTY = (() => {
    const dist = (id) => DUST_DIST.has(id) ? DUST_DIST.get(id) : 99;
    const want = Math.max(1, Math.min(cube.screens.length - 1, LV.dust || 1));
    const delay = LV.delay || 0;
    /* 前几关（delay=0）优先挑"开局镜头看得到的面"上的脏屏，
       否则 L1 那块唯一的脏屏常常躲在背面，玩家一进来看不到要清什么 */
    const eye = [Math.cos(0.52) * Math.sin(0.62), Math.sin(0.52), Math.cos(0.52) * Math.cos(0.62)];
    const visible = new Map();
    for (const s of cube.screens) {
      const g = cube.screenGeometry(s);
      visible.set(s.id, g.d[0] * eye[0] + g.d[1] * eye[1] + g.d[2] * eye[2] > 0.15);
    }
    const preferVisible = (LV.delay || 0) === 0;
    const near = cube.screens.map(s => s.id)
      .filter(id => id !== START_ID)
      .sort((a, b) => (preferVisible && visible.get(a) !== visible.get(b)
                        ? (visible.get(a) ? -1 : 1)
                        : dist(a) - dist(b)) || a - b);   // 近的在前
    const far = near.filter(id => dist(id) >= delay);    // "隔够多道门"的那一片
    const pick = [];
    for (const id of far) { if (pick.length >= want) break; pick.push(id); }
    // 够远的屏不够数量时，退回次近的，保证脏屏数量达标
    for (const id of near) { if (pick.length >= want) break; if (!pick.includes(id)) pick.push(id); }
    return new Set(pick);
  })();

  const CLEAN = new Set(cube.screens.map(s => s.id).filter(id => !DIRTY.has(id)));

  for (const s of cube.screens) {
    s.doors = doors[s.id];
    s.progress = 0;
    s.stains = [];
    s.coins = [];
    // 有尘土的屏 = 走不进去的地块，必须先站在隔壁门口吸干净
    s.sealed = !CLEAN.has(s.id) || s.locked;
    s.dust = s.sealed ? 1 : 0;
    s.work = s.sealed ? 0 : 1;
    s.grid = buildGrid(s);
  }

  const player = {
    screen: START_ID,
    u: 0.5, v: 0.5, dir: 2, moving: false, vac: false,
    hp: 4, invuln: 0
  };

  let ents = [];
  {
    const r = seeded(99);
    let placed = 0, tries = 0;
    while (placed < LV.slimes && tries < 400) {
      tries++;
      const s = cube.screens[Math.floor(r() * cube.screens.length)];
      if (s.id === player.screen) continue;
      const x = 2 + Math.floor(r() * 6), y = 2 + Math.floor(r() * 6);
      if (s.grid[y * GRID + x]) continue;
      ents.push({ type: 'slime', screen: s.id, u: (x + 0.5) / GRID, v: (y + 0.5) / GRID, seed: r() * 9, hp: 1, hurt: 0, dx: r() - 0.5, dy: r() - 0.5 });
      placed++;
    }
    let coins = 0;
    tries = 0;
    while (coins < LV.coins && tries < 500) {
      tries++;
      const s = cube.screens[Math.floor(r() * cube.screens.length)];
      const x = 2 + Math.floor(r() * 6), y = 2 + Math.floor(r() * 6);
      if (s.grid[y * GRID + x]) continue;
      s.coins.push({ u: (x + 0.5) / GRID, v: (y + 0.5) / GRID, got: false, val: 25 });
      coins++;
    }
  }

  Art.bakeAll(cube.screens);

  const state = {
    running: false,
    started: false,
    score: 0,
    time: 0,
    sealedLeft: cube.screens.filter(s => s.sealed).length,
    vacId: null,
    spot: 0,
    slowUntil: 0,
    coinsLeft: 0,
    gearCross: 0,
    timeLeft: LV.timed || 0,
    coinsTotal: 0,
    hint: null,
    total: 0,
    t: 0,
    shake: 0
  };
  state.total = cube.screens.filter(s => s.sealed).length;
  // 通关条件改成"全场尘土清干净"：封死屏整块算一处，普通屏按污渍数量算
  state.dustTotal = cube.screens.length;
  state.dustLeft = state.sealedLeft;
  state.coinsLeft = cube.screens.reduce((a, s) => a + s.coins.length, 0);
  state.coinsTotal = state.coinsLeft;

  /* ---------------- 关卡进度 ---------------- */
  const PROG_KEY = 'cc-progress';
  let progress = (function () { try { return Math.max(1, +localStorage.getItem(PROG_KEY) || 1); } catch (e) { return 1; } })();
  function saveProgress(n) { progress = Math.max(progress, n); try { localStorage.setItem(PROG_KEY, progress); } catch (e) {} }

  const gearState = {};
  for (const k of (LV.gears || [])) gearState[k] = { uses: (k === 'boots' || k === 'ghost') ? (k === 'ghost' ? 3 : 2) : (k === 'slow' || k === 'repair' || k === 'key' ? 1 : Infinity) };

  /* ---------------- 音效（极简合成） ---------------- */
  let actx = null;
  function beep(freq, dur, type, vol) {
    if (!actx) return;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'square';
    o.frequency.value = freq;
    g.gain.value = 0;
    o.connect(g); g.connect(actx.destination);
    const t0 = actx.currentTime;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol == null ? 0.05 : vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  /* ---------------- 相机 ---------------- */
  const cam = { theta: 0.62, phi: 0.52, dist: 5.35, gtheta: 0.62, gphi: 0.52, auto: 0.02 };
  const FOV = 42 * Math.PI / 180;

  function viewAspect() { return Math.max(0.3, canvas.clientWidth / Math.max(1, canvas.clientHeight)); }
  function fitDist() {
    const aspect = viewAspect();
    // 立方体投影半宽约 1.95，竖屏时按宽度取景
    const need = 1.86 / (Math.tan(FOV / 2) * Math.min(aspect, 1.45));
    return Math.max(5.0, Math.min(15, need));
  }
  function camTarget() { return [0, viewAspect() < 1 ? -0.42 : -0.08, 0]; }
  function cameraEye() {
    const d = fitDist();
    const cp = Math.cos(cam.phi);
    return [d * cp * Math.sin(cam.theta), d * Math.sin(cam.phi), d * cp * Math.cos(cam.theta)];
  }
  function rayFrom(px, py) {
    const eye = cameraEye();
    const tg = camTarget();
    const f = norm([tg[0] - eye[0], tg[1] - eye[1], tg[2] - eye[2]]);
    const right = norm(cross(f, [0, 1, 0]));
    const up = cross(right, f);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const fov = FOV;
    const tx = (px / w * 2 - 1) * Math.tan(fov / 2) * (w / h);
    const ty = (1 - py / h * 2) * Math.tan(fov / 2);
    const dir = norm([
      f[0] + right[0] * tx + up[0] * ty,
      f[1] + right[1] * tx + up[1] * ty,
      f[2] + right[2] * tx + up[2] * ty
    ]);
    return { o: eye, d: dir };
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

  function pick(px, py) {
    const ray = rayFrom(px, py);
    let best = null;
    for (const s of cube.screens) {
      const g = cube.screenGeometry(s);
      const denom = dot(ray.d, g.d);
      if (denom > -0.0001) continue;
      // 与"屏幕所在的平面"(面平面)求交，而不是角块中心的平面 —— 否则拿到的 uv 是投影阴影，会偏
      const plane = [g.C[0] + g.d[0] * 0.5, g.C[1] + g.d[1] * 0.5, g.C[2] + g.d[2] * 0.5];
      const t = dot(sub(plane, ray.o), g.d) / denom;
      if (t <= 0.1) continue;
      const p = [ray.o[0] + ray.d[0] * t, ray.o[1] + ray.d[1] * t, ray.o[2] + ray.d[2] * t];
      const rel = sub(p, g.C);
      const u = dot(rel, g.u) + 0.5, v = dot(rel, g.v) + 0.5;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      if (!best || t < best.t) best = { t, screen: s, u, v, p, g };
    }
    return best;
  }

  /* ---------------- 输入 ---------------- */
  const keys = {};
  const touch = { vac: 0 };
  const stickVec = { x: 0, y: 0 };     // 视角空间：x 右、y 上

  window.addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.code === 'KeyQ') twistFromPlayer(-1);
    if (e.code === 'KeyE') twistFromPlayer(1);
  }, { passive: false });
  window.addEventListener('keyup', e => { keys[e.code] = false; });

  /* 右下角按钮精简后，装备用数字键 1-7 触发（手机端后续再补入口） */
  const GEAR_KEYS = ['long', 'boots', 'marker', 'ghost', 'key', 'slow', 'repair'];
  window.addEventListener('keydown', e => {
    const i = '1234567'.indexOf(e.key);
    if (i < 0 || !state.running) return;
    const k = GEAR_KEYS[i];
    if (!k || !gearState[k]) return;
    if (k === 'long') { sayHint('长吸管是被动的，不用按'); return; }
    useGear(k);
  });

  document.querySelectorAll('[data-twist]').forEach(b => {
    b.addEventListener('click', () => twistFromPlayer(parseInt(b.dataset.twist, 10)));
  });

  function twistFromPlayer(dir) {
    if (!state.running || cube.busy) return;
    const f = cube.faceOf(player.screen);
    if (cube.twist(f.axis, f.layer, dir, 280)) {
      beep(180, .12, 'sawtooth', .04);
      setTimeout(() => beep(320, .1, 'sine', .03), 90);
    }
  }

  /* 虚拟摇杆：拖拽出方向，松手归零 */
  // 手机上按住这颗大按钮就吸脚下这块屏的尘土
  (function () {
    const bv = document.getElementById('btn-vac');
    if (!bv) return;
    const on = (e) => { e.preventDefault(); touch.vac = 1; bv.classList.add('on'); state.vacId = null; };
    const off = (e) => { if (e) e.preventDefault(); touch.vac = 0; bv.classList.remove('on'); };
    bv.addEventListener('pointerdown', on);
    bv.addEventListener('pointerup', off);
    bv.addEventListener('pointercancel', off);
    bv.addEventListener('pointerleave', off);
  })();

  const stickEl = document.getElementById('stick');
  const knobEl = stickEl.querySelector('.stick-knob');
  const STICK_R = 46;
  let stickId = null, stickCx = 0, stickCy = 0;

  function stickUpdate(e) {
    const dx = e.clientX - stickCx, dy = e.clientY - stickCy;
    const len = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, STICK_R / len);
    knobEl.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
    let nx = dx / STICK_R, ny = -dy / STICK_R;
    const m = Math.hypot(nx, ny);
    if (m > 1) { nx /= m; ny /= m; }
    stickVec.x = nx; stickVec.y = ny;
    stickEl.classList.toggle('active', m > 0.22);
  }
  function stickReset() {
    stickId = null;
    stickVec.x = 0; stickVec.y = 0;
    knobEl.style.transform = 'translate(-50%,-50%)';
    stickEl.classList.remove('active');
  }
  stickEl.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { stickEl.setPointerCapture(e.pointerId); } catch (_) {}
    stickId = e.pointerId;
    const r = stickEl.getBoundingClientRect();
    stickCx = r.left + r.width / 2;
    stickCy = r.top + r.height / 2;
    stickUpdate(e);
  });
  stickEl.addEventListener('pointermove', e => { if (e.pointerId === stickId) stickUpdate(e); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev =>
    stickEl.addEventListener(ev, e => { if (e.pointerId === stickId) stickReset(); }));

  /* 摇杆 / 键盘 → 视角平面上的方向向量 */
  function inputVec() {
    let x = stickVec.x, y = stickVec.y;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;
    if (keys.KeyD || keys.ArrowRight) x += 1;
    if (keys.KeyW || keys.ArrowUp) y += 1;
    if (keys.KeyS || keys.ArrowDown) y -= 1;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return { x, y, mag: Math.min(1, m) };
  }

  /* 相机基向量：右、上 */
  function camBasis() {
    const eye = cameraEye(), tg = camTarget();
    const f = norm(sub(tg, eye));
    const r = norm(cross(f, [0, 1, 0]));
    return { f, r, u: cross(r, f) };
  }

  /* 把视角方向量化到当前屏幕的 4 个方向里（按玩家看到的朝向） */
  let lastAxisKey = null;
  function chooseMove(vx, vy) {
    const g = cube.screenGeometry(cube.screens[player.screen]);
    const b = camBasis();
    const cands = [
      { key: 'u+', du: 1, dv: 0, dir: 1, w: g.u },
      { key: 'u-', du: -1, dv: 0, dir: 3, w: [-g.u[0], -g.u[1], -g.u[2]] },
      { key: 'v+', du: 0, dv: 1, dir: 2, w: g.v },
      { key: 'v-', du: 0, dv: -1, dir: 0, w: [-g.v[0], -g.v[1], -g.v[2]] }
    ];
    let best = null, last = null;
    for (const c of cands) {
      c.score = dot(c.w, b.r) * vx + dot(c.w, b.u) * vy;   // 该方向在屏幕上的朝向 · 输入
      if (!best || c.score > best.score) best = c;
      if (c.key === lastAxisKey) last = c;
    }
    if (last && best.score - last.score < 0.22) best = last;   // 卡在对角线时不抖
    lastAxisKey = best.key;
    return best;
  }

  /* 拖动：在魔方上滑动 = 带着那一面转（松手自动吸附 90°）；空白处拖动 = 转视角 */
  let drag = null;
  let orbitHoldUntil = 0;

  /* 3D 点 → 画布像素 */
  function projectPx(p) {
    const eye = cameraEye(), tg = camTarget();
    const f = norm(sub(tg, eye));
    const r = norm(cross(f, [0, 1, 0]));
    const u = cross(r, f);
    const rel = sub(p, eye);
    const z = Math.max(0.05, dot(rel, f));
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const t = Math.tan(FOV / 2);
    return [
      (dot(rel, r) / (z * t * (w / h)) * 0.5 + 0.5) * w,
      (0.5 - dot(rel, u) / (z * t) * 0.5) * h
    ];
  }

  function startOrbit(e) {
    drag = { mode: 'orbit', x: e.clientX, y: e.clientY, theta: cam.gtheta, phi: cam.gphi };
    orbitHoldUntil = performance.now() + 3500;
  }

  /* 屏幕所在平面的交点：射出去的像素 → 面平面上的世界坐标 */
  function planePoint(px, py, d, C) {
    const ray = rayFrom(px, py);
    const denom = dot(ray.d, d);
    if (Math.abs(denom) < 1e-6) return null;
    const t = dot(sub(C, ray.o), d) / denom;
    if (t <= 0) return null;
    return [ray.o[0] + ray.d[0] * t, ray.o[1] + ray.d[1] * t, ray.o[2] + ray.d[2] * t];
  }

  // 旋转手感三选一：A 圆盘跟手（默认）/ B 直滑（拖多远转多少）/ C 整块转（当视角用）
  // slice = 按滑动方向转"那一层"（默认）；face = 让按住的那一面自转；view = 整块转视角
  const ROT_MODES = ['slice', 'face', 'view'];
  let rotMode = (function () {
    try {
      let v = localStorage.getItem('cc-rot') || 'slice';
      if (v === 'A' || v === 'B') v = 'face';      // 兼容旧值
      if (v === 'C') v = 'view';
      return ROT_MODES.indexOf(v) >= 0 ? v : 'slice';
    } catch (e) { return 'slice'; }
  })();

  /* ---- 层转：按"滑动方向"决定转哪一层 ---- */
  function beginSliceDrag(hit, px, py) {
    const g = cube.screenGeometry(hit.screen);
    drag = {
      mode: 'twist', slice: true,
      hit, d: g.d, u: g.u, v: g.v, modId: hit.screen.id, hitId: hit.screen.id,
      P: hit.p,                       // 抓点（世界坐标）
      x0: px, y0: py, lx: px, ly: py,
      axis: null, layer: 0, angle: 0, moved: 0
    };
    return true;
  }

  // 方向定了再选层：横着拖 → 绕竖轴转"上面/下面"那层；竖着拖 → 绕横轴转"左/右"那层
  function decideSlice(dx, dy) {
    if (!drag || !drag.slice) return false;
    const horiz = Math.abs(dx) >= Math.abs(dy);
    const axisVec = horiz ? drag.v : drag.u;          // 旋转轴（世界轴）
    const ai = Math.abs(axisVec[0]) > 0.5 ? 0 : (Math.abs(axisVec[1]) > 0.5 ? 1 : 2);
    // 层要按"抓到的这块屏属于哪一层"来定，而不是按抓点的正负 ——
    // 3×3×3 中间那条带属于中层（layer 0），按抓点符号会错成外层。
    const layer = (drag.modId != null)
      ? cube.screens[drag.modId].module.p[ai]
      : (Math.sign(drag.P[ai]) || 1);
    if (!cube.dragBegin(ai, layer)) return false;
    const n = [0, 0, 0]; n[ai] = layer;               // 这一层的朝外法线
    const dotn = drag.P[0] * n[0] + drag.P[1] * n[1] + drag.P[2] * n[2];
    const r = [drag.P[0] - n[0] * dotn, drag.P[1] - n[1] * dotn, drag.P[2] - n[2] * dotn];
    const vel = cross(n, r);                          // 正角度时抓点的运动方向
    const p0 = projectPx(drag.P);
    const p1 = projectPx([drag.P[0] + vel[0] * 0.3, drag.P[1] + vel[1] * 0.3, drag.P[2] + vel[2] * 0.3]);
    let tx = p1[0] - p0[0], ty = p1[1] - p0[1];
    const tl = Math.hypot(tx, ty) || 1;
    drag.tx = tx / tl; drag.ty = ty / tl;             // 屏幕上的切向
    const pa = projectPx([n[0] * dotn, n[1] * dotn, n[2] * dotn]);
    drag.rpx = Math.max(26, Math.hypot(p0[0] - pa[0], p0[1] - pa[1])) * 0.78;  // 抓点像素半径（带手感增益）
    drag.axis = ai; drag.layer = layer;
    return true;
  }

  function sliceMove(px, py) {
    const dx = px - drag.lx, dy = py - drag.ly;
    drag.moved += Math.hypot(dx, dy);
    drag.lx = px; drag.ly = py;
    if (drag.axis === null) {          // 注意 axis=0 也是合法值，别用 !drag.axis
      if (drag.moved < 8) return;
      if (!decideSlice(px - drag.x0, py - drag.y0)) { drag.axis = undefined; drag.moved = 0; return; }
      // 定层之前那一段位移也算进去，手指一动层就动
      const sx = px - drag.x0, sy = py - drag.y0;
      drag.angle = (sx * drag.tx + sy * drag.ty) / drag.rpx * (180 / Math.PI);
      cube.dragTo(drag.angle);
      return;
    }
    if (!dx && !dy) return;
    const along = dx * drag.tx + dy * drag.ty;
    drag.angle = Math.max(-96, Math.min(96, drag.angle + along / drag.rpx * (180 / Math.PI)));
    cube.dragTo(drag.angle);
  }

  function beginTwistDrag(e, hit, px, py) {
    const f = cube.faceOf(hit.screen.id);
    if (!cube.dragBegin(f.axis, f.layer)) return false;
    const g = cube.screenGeometry(hit.screen);
    const d = g.d;
    const pc = projectPx([d[0], d[1], d[2]]);
    const dirPx = (ax, ay, az) => {
      const q = projectPx([d[0] + ax * 0.3, d[1] + ay * 0.3, d[2] + az * 0.3]);
      let vx = q[0] - pc[0], vy = q[1] - pc[1];
      const l = Math.hypot(vx, vy) || 1;
      return [vx / l, vy / l];
    };
    const u2 = dirPx(g.u[0], g.u[1], g.u[2]);
    const v2 = dirPx(g.v[0], g.v[1], g.v[2]);
    const corner = projectPx(g.corners[2]);
    const facePx = Math.hypot(corner[0] - pc[0], corner[1] - pc[1]);
    drag = {
      mode: 'twist', hit, face: f, d,
      C: [d[0], d[1], d[2]],   // 面平面（过面中心、法线 d）
      G: hit.p,                 // 抓住的那个点
      prev: null,               // 上一帧指针在面平面上的方向（圆盘增量）
      t0: performance.now(),
      x0: px, y0: py,           // 按下点（线性兜底用）
      ux: u2[0], uy: u2[1], vx: v2[0], vy: v2[1],
      R: Math.max(facePx * 0.32, 26),
      lin: null,                // 径向拖动的线性兜底
      angle: 0, moved: 0, lx: px, ly: py
    };
    return true;
  }

  const locateBtn = document.getElementById('btn-locate');
  if (locateBtn) locateBtn.addEventListener('click', () => { if (state.running) locatePlayer(); });

  const rotBtn = document.getElementById('rot-mode');
  const ROT_LABEL = { slice: '旋转：层转', face: '旋转：整面', view: '旋转：视角' };
  function syncRotBtn() { if (rotBtn) rotBtn.textContent = ROT_LABEL[rotMode] || ROT_LABEL.slice; }
  if (rotBtn) {
    syncRotBtn();
    rotBtn.addEventListener('click', () => {
      rotMode = ROT_MODES[(ROT_MODES.indexOf(rotMode) + 1) % ROT_MODES.length];
      try { localStorage.setItem('cc-rot', rotMode); } catch (e) {}
      syncRotBtn();
      beep(320, .06, 'sine', .03);
    });
  }

  canvas.addEventListener('pointerleave', () => { hoverLayer = null; hoverKey = ''; });

  canvas.addEventListener('pointerdown', e => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    const hit = pick(px, py);
    if (e.button === 2 || !hit || rotMode === 'view') { startOrbit(e); return; }
    const ok = rotMode === 'slice' ? beginSliceDrag(hit, px, py) : beginTwistDrag(e, hit, px, py);
    if (!ok) startOrbit(e);
  });


  function twistMove(px, py) {
      const dx = px - (drag.lx ?? px), dy = py - (drag.ly ?? py);
      if (rotMode === 'face') {
        // 直滑：按下那一刻认准方向，之后手指沿它走多远、面就转多少；反着拖会转回来
        if (!drag.armed) {
          const rx = px - drag.x0, ry = py - drag.y0;
          const rl = Math.hypot(rx, ry);
          drag.moved += Math.hypot(dx, dy);
          drag.lx = px; drag.ly = py;
          if (rl < 5) return;
          drag.armed = { ax: rx / rl, ay: ry / rl };
          return;
        }
        drag.moved += Math.hypot(dx, dy);
        drag.lx = px; drag.ly = py;
        const along = dx * drag.armed.ax + dy * drag.armed.ay;
        drag.angle = Math.max(-96, Math.min(96, drag.angle + along / drag.R * (180 / Math.PI)));
        cube.dragTo(drag.angle);
        return;
      }
      drag.moved += Math.hypot(dx, dy);
      drag.lx = px; drag.ly = py;

      // ① 主模型：手指像转盘子一样绕轴心划 —— 划多少度，面就转多少度（1.6 倍手感）
      const P = planePoint(px, py, drag.d, drag.C);
      if (P) {
        const d = drag.d;
        const pv = [P[0] - d[0], P[1] - d[1], P[2] - d[2]];
        if (Math.hypot(pv[0], pv[1], pv[2]) < 0.10) {
          drag.prev = null;                       // 贴着转轴：这一小段跳过，等绕出来再接上
        } else {
          if (drag.prev) {
            const a = Math.atan2(dot(cross(drag.prev, pv), d), dot(drag.prev, pv)) * 180 / Math.PI;
            drag.angle = Math.max(-96, Math.min(96, drag.angle + a * 2.0));
            cube.dragTo(drag.angle);
          }
          drag.prev = pv;
        }
      }

      // ② 兜底：如果手指其实是在"径向"推（绕心角度几乎不变），切到线性模式，保证有响应
      if (!drag.lin && drag.moved > 18 && performance.now() - drag.t0 > 140 && Math.abs(drag.angle) < 10) {
        const rx = px - drag.x0, ry = py - drag.y0;
        const rl = Math.hypot(rx, ry) || 1;
        const sg = Math.sign(rx * drag.ux + ry * drag.uy + rx * drag.vx + ry * drag.vy) || 1;
        drag.lin = { ax: rx / rl, ay: ry / rl, sg };
      }
      if (drag.lin) {
        const along = (dx * drag.lin.ax + dy * drag.lin.ay) * drag.lin.sg;
        drag.angle = Math.max(-96, Math.min(96, drag.angle + along / drag.R * (180 / Math.PI)));
        cube.dragTo(drag.angle);
      }
  }

  canvas.addEventListener('pointermove', e => {
    const rect0 = canvas.getBoundingClientRect();
    if (!drag) { updateHover(e.clientX - rect0.left, e.clientY - rect0.top); return; }
    const rect = rect0;
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    if (drag.mode === 'orbit') {
      cam.gtheta = drag.theta - (e.clientX - drag.x) * 0.008;
      cam.gphi = Math.max(-1.0, Math.min(1.15, drag.phi + (e.clientY - drag.y) * 0.006));
      orbitHoldUntil = performance.now() + 3500;
      return;
    }

    if (drag.mode === 'twist') { (drag.slice ? sliceMove : twistMove)(px, py); return; }
  });

  function endDrag() {
    if (drag && drag.mode === 'twist' && drag.moved < 8 && drag.hitId != null
        && cube.screens[drag.hitId] && cube.screens[drag.hitId].sealed) {
      const id = drag.hitId;
      cube.dragEnd();
      drag = null;
      startVacuum(id);          // 没拖动 = 想点这块脏屏上的「吸尘」
      return;
    }
    if (drag && drag.mode === 'twist') {
      const res = cube.dragEnd();
      if (res) {
        beep(180, .12, 'sawtooth', .04);
        setTimeout(() => beep(340, .1, 'sine', .03), 100);
      } else if (drag.moved > 6) {
        beep(140, .06, 'sine', .02);
      }
    }
    drag = null;
  }
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => canvas.addEventListener(ev, endDrag));

  canvas.addEventListener('contextmenu', e => e.preventDefault());

  /* ---------------- 玩法 ---------------- */
  function cellSolid(screenId, u, v) {
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    const s = cube.screens[screenId];
    const x = Math.min(GRID - 1, Math.max(0, Math.floor(u / CELL)));
    const y = Math.min(GRID - 1, Math.max(0, Math.floor(v / CELL)));
    return !!s.grid[y * GRID + x];
  }

  function boxHits(screenId, u, v) {
    const u0 = u - PR, u1 = u + PR, v0 = v - PR, v1 = v + PR;
    const xs = [u0, (u0 + u1) / 2, u1], ys = [v0, (v0 + v1) / 2, v1];
    for (const x of xs) for (const y of ys) if (cellSolid(screenId, x, y)) return true;
    return false;
  }

  function insideWall(screenId, u, v) { return cellSolid(screenId, u, v); }

  function resolveStuck() {
    if (!insideWall(player.screen, player.u, player.v)) return;
    for (let r = 0.06; r < 0.6; r += 0.06) {
      for (let a = 0; a < 16; a++) {
        const u = player.u + Math.cos(a / 16 * Math.PI * 2) * r;
        const v = player.v + Math.sin(a / 16 * Math.PI * 2) * r;
        if (u > PR && u < 1 - PR && v > PR && v < 1 - PR && !boxHits(player.screen, u, v)) {
          player.u = u; player.v = v; return;
        }
      }
    }
  }

  function movePlayer(dt) {
    const v = inputVec();
    player.moving = v.mag > 0.28;
    if (!player.moving) return;
    // 输入方向落在"玩家看到的画面"上，再量化到屏幕的 4 个方向 —— 一次只走一个轴
    const m = chooseMove(v.x, v.y);
    player.dir = m.dir;                 // 屏幕坐标：0=上 1=右 2=下 3=左
    const step = SPEED * dt;
    if (m.du) stepAxis('u', m.du * step);
    if (m.dv) stepAxis('v', m.dv * step);
  }

  /* 门是否对齐：自己这条边有门 + 对面那块屏在对应那条边也有门 */
  function doorAligned(screenId, dir) {
    const s = cube.screens[screenId];
    const a = cube.adj[screenId] && cube.adj[screenId][dir];
    if (!a || !s.doors || !s.doors[dir]) return false;
    const nb = cube.screens[a.nb];
    return !!(nb.doors && nb.doors[a.type]);
  }

  let bumpAt = 0;
  function bump(kind) {
    const now = performance.now();
    if (now - bumpAt < 380) return;
    bumpAt = now;
    beep(kind === 'sealed' ? 120 : 92, .12, 'square', .028);
    sayHint(kind === 'sealed' ? '这块屏脏死了 · 站在门口吸开它' : '这条边没门 · 转一层把出口对上', 'warn');
  }

  function stepAxis(axis, delta) {
    if (!delta) return;
    const s = cube.screens[player.screen];
    let u = player.u, v = player.v;
    if (axis === 'u') u += delta; else v += delta;

    // 越界 → 相邻屏幕
    if (u < 0 || u > 1) {
      const dir = u < 0 ? '-u' : '+u';
      const over = u < 0 ? -u : u - 1;
      if (!doorAligned(player.screen, dir)) { bump('door'); return; }
      const c = cube.cross(player.screen, dir, Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)), over);
      if (c) {
        const target = cube.screens[c.id];
        if (target.sealed) { bump('sealed'); return; }
        if (!boxHits(c.id, c.u, c.v) && !boxHits(c.id, c.u, c.v)) {
          player.screen = c.id;
          player.u = c.u; player.v = c.v;
          beep(520, .04, 'sine', .012);
          return;
        }
      }
      return;
    }
    if (v < 0 || v > 1) {
      const dir = v < 0 ? '-v' : '+v';
      const over = v < 0 ? -v : v - 1;
      if (!doorAligned(player.screen, dir)) { bump('door'); return; }
      const c = cube.cross(player.screen, dir, Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)), over);
      if (c) {
        const target = cube.screens[c.id];
        if (target.sealed) { bump('sealed'); return; }
        if (!boxHits(c.id, c.u, c.v)) {
          player.screen = c.id;
          player.u = c.u; player.v = c.v;
          beep(520, .04, 'sine', .012);
          return;
        }
      }
      return;
    }
    if (boxHits(player.screen, u, v)) return;
    player.u = u; player.v = v;
  }

  /* 吸尘 */
  // 门口位置（这块屏的四条边中点）
  const DOOR_POS = { '-v': [0.5, 0], '+v': [0.5, 1], '-u': [0, 0.5], '+u': [1, 0.5] };

  // 小人得站在这块封死屏相邻的那块屏上，而且人要走到那条边的门口，才够得着
  function vacReach(targetId) {
    if (cube.screens[targetId] && cube.screens[targetId].locked) return false;
    if (!state.running) return false;
    const me = cube.screens[player.screen];
    for (const dir of ['-u', '+u', '-v', '+v']) {
      const a = cube.adj[me.id][dir];
      if (!a || a.nb !== targetId) continue;
      if (!doorAligned(me.id, dir)) continue;      // 隔墙吸不合理：必须真的对着一扇门
      if (gearState.long && gearState.long.uses !== 0) return true;   // 长吸管：不用走到门口
      const p = DOOR_POS[dir];
      if (Math.hypot(player.u - p[0], player.v - p[1]) < 0.34) return true;
    }
    return false;
  }

  function unseal(s) {
    s.sealed = false;
    s.progress = 0;
    s.dust = 0; s.work = 1;
    s.grid = buildGrid(s);          // 解封后这屏的门才算数
    Art.bakeAll([s]);
    state.sealedLeft--;
    state.dustLeft = Math.max(0, state.dustLeft - 1);
    state.score += 500;
    state.shake = 0.6;
    beep(240, .18, 'square', .05);
    setTimeout(() => beep(360, .16, 'square', .05), 110);
    setTimeout(() => beep(520, .22, 'square', .05), 220);
    checkClear();
  }

  // 直接点封死屏上的「吸尘」→ 开始吸这块
  function startVacuum(id) {
    const s = cube.screens[id];
    if (!s || !state.running) return;
    if (!s.sealed) {                       // 普通脏屏：只有站在上面才能点它
      if (s.id !== player.screen) { sayHint('站到这块屏上再吸', 'warn'); return; }
      if (s.dust <= 0) return;
      state.vacId = id;
      beep(160, .08, 'square', .04);
      return;
    }
    if (s.locked) {
      sayHint('这块屏上锁了 —— 带「万能钥匙」到门口开', 'warn');
      beep(110, .09, 'sine', .03);
      return;
    }
    if (!vacReach(id)) {
      sayHint('走到这块屏旁边的门口才吸得到', 'warn');
      beep(110, .09, 'sine', .03);
      return;
    }
    state.vacId = id;
    beep(160, .08, 'square', .04);
  }

  function updateClickVacuum(dt) {
    if (state.vacId == null) return;
    const s = cube.screens[state.vacId];
    if (!s) { state.vacId = null; return; }
    if (!s.sealed) {                       // 普通脏屏：点着按钮就在吸（要站在上面）
      if (s.id !== player.screen || s.dust <= 0) { state.vacId = null; return; }
      cleanTile(s, dt);
      if (s.dust <= 0) state.vacId = null;
      return;
    }
    s.progress = Math.min(1, s.progress + dt / SEAL_TIME);
    if (Math.random() < dt * 10) beep(120 + Math.random() * 70, .05, 'sawtooth', .016);
    if (s.progress >= 1) { state.vacId = null; unseal(s); }
  }

  function doVacuum(dt) {
    const holding = !!(keys.Space || touch.vac);
    player.vac = holding || state.vacId != null;   // 点屏吸尘时机器人的吸嘴也在转
    if (!holding) return;                          // 下面都是"按住吸"的行为

    // 1) 吸相邻的封死屏
    let target = null;
    for (const dir of ['-u', '+u', '-v', '+v']) {
      const a = cube.adj[player.screen][dir];
      if (!a) continue;
      const nb = cube.screens[a.nb];
      if (nb.sealed && vacReach(nb.id)) {
        if (!target || nb.progress < target.progress) target = nb;
      }
    }
    if (target) {
      target.progress += dt / SEAL_TIME;
      if (target.progress >= 1) unseal(target);
      else if (Math.random() < dt * 8) beep(120 + Math.random() * 60, .05, 'sawtooth', .015);
    }

    // 2) 吸脚下这一整块屏的尘土
    cleanTile(cube.screens[player.screen], dt);

    // 3) 吸史莱姆
    for (const e of ents) {
      if (e.screen !== player.screen) continue;
      if (Math.hypot(e.u - player.u, e.v - player.v) < 0.18) {
        e.hurt += dt;
        if (e.hurt > 1.1) { e.dead = true; state.score += 120; beep(300, .12, 'triangle', .04); }
      }
    }
    ents = ents.filter(e => !e.dead);
  }

  /* 史莱姆 */
  function updateEnts(dt0) {
    const dt = (state.slowUntil && state.t < state.slowUntil) ? dt0 * SLOW_FACTOR : dt0;
    for (const e of ents) {
      const s = cube.screens[e.screen];
      let tx = e.dx, ty = e.dy;
      if (e.screen === player.screen) {
        const dx = player.u - e.u, dy = player.v - e.v;
        const d = Math.hypot(dx, dy);
        if (d < 0.55 && d > 0.001) { tx = dx / d; ty = dy / d; }
        if (d < 0.075 && player.invuln <= 0) {
          player.hp--; player.invuln = 1.2; state.shake = 0.8;
          beep(120, .25, 'sawtooth', .06);
          if (player.hp <= 0) gameOver();
        }
      }
      const sp = 0.16 * dt;
      let nu = e.u + tx * sp, nv = e.v + ty * sp;
      if (insideWall(e.screen, nu, e.v) || nu < 0.06 || nu > 0.94) { e.dx = -e.dx; nu = e.u; }
      if (insideWall(e.screen, nu, nv) || nv < 0.06 || nv > 0.94) { e.dy = -e.dy; nv = e.v; }
      e.u = nu; e.v = nv;
      if (Math.random() < dt * 0.4) { e.dx = Math.random() - 0.5; e.dy = Math.random() - 0.5; }
    }
  }

  function pickups() {
    const s = cube.screens[player.screen];
    for (const c of s.coins) {
      if (c.got) continue;
      if (Math.hypot(c.u - player.u, c.v - player.v) < 0.09) {
        c.got = true; state.score += c.val; state.coinsLeft--; beep(880, .07, 'square', .03);
      }
    }
  }

  /* ---------------- 结束 ---------------- */
  function rating() {
    const t = state.time, tw = cube.twistCount;
    if (state.gearCross > 0) return 'C';          // 靠磁靴/钥匙硬开过去的
    if (tw <= LV.budget && t <= LV.target) return 'S';
    if (tw <= LV.budget * 1.5) return 'A';
    return 'B';
  }

  function tickTimed(dt) {
    if (!LV.timed || !state.running) return;
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) { state.timeLeft = 0; gameOver('时间到了 —— 这一关限时 ' + fmtTime(LV.timed)); }
  }

  /* 吸脚下这一整块屏：进度 0→1 后这块地就干净了 */
  function cleanTile(sc, dt) {
    if (!sc || sc.sealed || sc.dust <= 0) return;
    sc.work = Math.min(1, sc.work + dt / TILE_VAC);
    if (Math.random() < dt * 9) beep(120 + Math.random() * 70, .05, 'sawtooth', .013);
    if (sc.work >= 1) {
      sc.dust = 0; sc.work = 1;
      state.dustLeft = Math.max(0, state.dustLeft - 1);
      state.score += 150;
      beep(760, .1, 'sine', .035);
      checkClear();
    }
  }

  function checkClear() {
    if (state.running && state.dustLeft <= 0) win();
  }

  function win() {
    state.running = false;
    const bonus = Math.max(0, 3000 - Math.floor(state.time) * 12);
    state.score += bonus;
    saveProgress(LV.lv + 1);
    showWall('win', bonus);
  }
  function gameOver(reason) {
    state.overReason = reason || '';
    state.running = false;
    showWall('over', 0);
  }

  function showWall(kind, bonus) {
    const wall = document.getElementById('wall');
    const card = wall.querySelector('.wall-card');
    wall.className = 'show' + (kind === 'win' ? ' win' : '');
    card.innerHTML =
      '<div class="wall-kicker">' + (kind === 'win' ? 'CUBE RESTORED' : 'CORE DAMAGED') + '</div>' +
      '<h1>' + (kind === 'win' ? 'CLEAR!' : 'GAME OVER') + '</h1>' +
      '<h2 style="font-size:13px">' + (kind === 'win' ? '全场尘土清干净了' : '小机器人需要维修') + '</h2>' +
      '<div class="stat-grid">' +
        '<div class="stat"><b>' + state.score + '</b><span>SCORE</span></div>' +
        '<div class="stat"><b>' + cube.twistCount + '</b><span>TWIST</span></div>' +
        '<div class="stat"><b>' + fmtTime(state.time) + '</b><span>TIME</span></div>' +
      '</div>' +
      (kind === 'win'
        ? '<div class="blurb">评级 <b style="color:#ffd98a;font-size:20px">' + rating() + '</b>' +
          ' · 扭面 ' + cube.twistCount + '/' + (LV.budget != null ? LV.budget : '—') +
          ' · 时间目标 ' + fmtTime(LV.target) + ' · 奖励 +' + bonus + '</div>'
        : '<div class="blurb">' + (state.overReason || '被史莱姆撞了四次。') + '</div>') +
      (kind === 'win' && LV.lv < LEVELS.length
        ? '<button id="btn-next">下一关 →</button><button id="btn-again" class="ghost-b">重玩</button>'
        : '<button id="btn-again">' + (kind === 'win' ? '全部通关 · 再来一次' : '重试本关') + '</button>');
    const nx = card.querySelector('#btn-next');
    if (nx) nx.onclick = () => { location.search = '?lv=' + (LV.lv + 1); };
    card.querySelector('#btn-again').onclick = () => location.reload();
  }

  function fmtTime(t) {
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  /* 玩家所在面转到背面时，把相机慢慢挪回去（正对着他） */
  // 定位：把玩家脚下那块屏转到正对镜头
  function locatePlayer() {
    const g = cube.screenGeometry(cube.screens[player.screen]);
    const d = g.d;
    cam.gtheta = Math.atan2(d[0], d[2]);
    cam.gphi = Math.max(-1.42, Math.min(1.42, Math.asin(Math.max(-1, Math.min(1, d[1])))));
    orbitHoldUntil = 0;
    state.spot = performance.now() + 900;      // 短暂高亮玩家那块屏
    beep(520, .07, 'sine', .03);
  }

  function autoFollow(dt) {
    if (!state.running || drag) return;
    if (performance.now() < orbitHoldUntil) return;
    const g = cube.screenGeometry(cube.screens[player.screen]);
    const eye = cameraEye();
    const toEye = norm(eye);
    if (dot(g.d, toEye) > 0.22) return;                 // 还看得见，不动
    const targetTheta = Math.atan2(g.d[0], g.d[2]);
    // 保持一个顺眼的 3/4 视角，不要掉到贴地平视
    const raw = Math.asin(Math.max(-1, Math.min(1, g.d[1])));
    const targetPhi = Math.max(0.28, Math.min(0.95, raw));
    let dTheta = targetTheta - cam.gtheta;
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    const k = Math.min(1, dt * 2.4);
    cam.gtheta += dTheta * k;
    cam.gphi += (targetPhi - cam.gphi) * k;
  }

  /* ---------------- 渲染 ---------------- */
  const LIGHT = [-0.35, 0.85, 0.55];
  let hoverScreen = null;

  const q = x => Math.round(x * 80);
  function sigOf(s, twisting, hover, spot) {
    let sig = (s.mark || '-') + (s.sealed ? 'S' + Math.round(s.progress * 24) + (vacReach(s.id) ? 'R' : 'r') : 'd' + Math.round((s.sealed ? 0 : (s.work || 0)) * 24)) + (twisting ? 'T' : hover ? 'H' : '.') + (spot ? 'P' : '');
    if (player.screen === s.id) {
      sig += 'p' + q(player.u) + ',' + q(player.v) + ',' + player.dir + ',' + (player.moving ? 1 : 0) + ',' + (player.vac ? 1 : 0) + ',' + Math.floor(state.t / 70) % 8;
      for (const d of ['-u', '+u', '-v', '+v']) sig += doorAligned(s.id, d) ? 'D' : (s.doors[d] ? 'd' : '.');
    }
    for (const e of ents) {
      if (e.screen === s.id) sig += 'e' + q(e.u) + ',' + q(e.v) + Math.round(e.hurt * 12);
    }
    for (const st of s.stains) sig += st.cleaned ? 'c' : Math.round(st.work * 12);
    let anim = false;
    for (const c of s.coins) { sig += c.got ? 'g' : 'o'; if (!c.got) anim = true; }
    if (ents.some(e => e.screen === s.id)) anim = true;
    if (s.sealed) anim = true;
    if (anim) sig += '~' + Math.floor(state.t / 110) % 12;
    return sig;
  }

  let hoverLayer = null, hoverAt = 0, hoverKey = '';
  function updateHover(px, py) {
    const now = performance.now();
    if (now - hoverAt < 55) return;
    hoverAt = now;
    const h = pick(px, py);
    let l = null;
    if (h && !cube.busy) { const f = cube.faceOf(h.screen.id); l = f.axis + ':' + f.layer; }
    if (l !== hoverKey) { hoverKey = l || ''; hoverLayer = l ? { axis: +l.split(':')[0], layer: +l.split(':')[1] } : null; }
  }

  function layerName(axis, layer) {
    const n = [0, 0, 0];
    n[axis] = layer;
    const b = camBasis();
    const dr = n[0] * b.r[0] + n[1] * b.r[1] + n[2] * b.r[2];
    const du = n[0] * b.u[0] + n[1] * b.u[1] + n[2] * b.u[2];
    const df = -(n[0] * b.f[0] + n[1] * b.f[1] + n[2] * b.f[2]);
    const a = [Math.abs(dr), Math.abs(du), Math.abs(df)];
    if (a[2] >= a[0] && a[2] >= a[1]) return df > 0 ? '正对镜头的那一面' : '背对镜头的那一面';
    if (a[0] >= a[1]) return dr > 0 ? '右边那一面' : '左边那一面';
    return du > 0 ? '上面那一面' : '下面那一面';
  }

  function litSet() {
    if (!LV.dark) return null;
    const lit = new Set([player.screen]);
    for (const d of ['-u', '+u', '-v', '+v']) {
      const a = cube.adj[player.screen] && cube.adj[player.screen][d];
      if (a) lit.add(a.nb);
    }
    return lit;
  }

  function renderScreens() {
    const lit = litSet();
    // 只有挨着玩家的脏屏才画「吸尘」按钮，否则 44 块屏全是按钮太吵
    const nearSet = new Set([player.screen]);
    for (const d of ['-u', '+u', '-v', '+v']) {
      const a = cube.adj[player.screen] && cube.adj[player.screen][d];
      if (a) nearSet.add(a.nb);
    }
    const me = cube.screens[player.screen];
    const doorState = {};
    for (const d of ['-u', '+u', '-v', '+v']) {
      doorState[d] = !me.doors[d] ? 0 : (doorAligned(player.screen, d) ? 2 : 1);
    }
    const twSet = cube.preview ? cube.preview.set : (cube.anim ? cube.anim.set : null);
    // 玩家是不是正站在某个门口、对着一块能吸的脏屏 —— 这种"就位"状态要给明显的提示
    let vacAim = null;
    if (state.running && !cube.busy) {
      for (const d of ['-u', '+u', '-v', '+v']) {
        const a = cube.adj[player.screen] && cube.adj[player.screen][d];
        if (!a) continue;
        const nb = cube.screens[a.nb];
        if (nb.sealed && !nb.locked && vacReach(nb.id)) { vacAim = { dir: d, id: nb.id }; break; }
      }
    }
    if (vacAim && (!state.vacAim || state.vacAim.id !== vacAim.id) && state.vacId == null) {
      sayHint('就位了 —— 点这块屏上的「吸尘」', 'warn');
    }
    state.vacAim = vacAim;
    const bv = document.getElementById('btn-vac');
    if (bv) bv.classList.toggle('ready', !!vacAim && state.vacId == null);
    const st = { t: state.t, ents, player, sig: '', doors: null, reach: false, twisting: false,
                 vacAim: null, vacTarget: vacAim ? vacAim.id : null };
    for (const s of cube.screens) {
      st.doors = s.id === player.screen ? doorState : null;
      st.reach = s.sealed ? vacReach(s.id) : false;
      st.twisting = !!(twSet && twSet.has(s.module.id));
      st.spot = s.id === player.screen && state.spot > performance.now();
      st.hover = !!(rotMode !== 'slice' && hoverLayer && s.module.p[hoverLayer.axis] === hoverLayer.layer && !cube.busy);
      st.dark = lit ? !lit.has(s.id) : false;
      st.vacing = state.vacId === s.id;
      st.near = nearSet.has(s.id);
      st.vacAim = s.id === player.screen ? vacAim : null;
      st.sig = (st.dark ? 'K' : '') + sigOf(s, st.twisting, st.hover, st.spot);
      if (Art.draw(s, st)) Art.upload(R, s.id);
    }
  }

  function render() {
    R.resize();
    const eye = cameraEye();
    const proj = GLX.M4.perspective(FOV, canvas.clientWidth / canvas.clientHeight, 0.1, 80);
    const view = GLX.M4.lookAt(eye, camTarget(), [0, 1, 0]);
    R.begin(proj, view);

    /* 实心内核：整颗魔方垫一个略小于屏幕面的实心方块。
       方块之间本来有 3% 的缝，斜着看会顺着缝隙看到内部（一大片暗色板子 = 玩家说的"黑块"）。
       有了内核，缝隙里永远是塑料灰，斜角也不会出现黑洞。 */
    R.box(GLX.M4.ident(), [0, 0, 0], 1.92, [0.30, 0.34, 0.40], 0.10);

    // 机身（角块是实体塑料块，扭面时露出来的侧面不能是纯黑，否则像"黑屏/破洞"）
    if (window.__noBodies !== true) for (const m of cube.modules) {
      const t = cube.moduleTransform(m);
      const sc = cube.scale, bs = 2 * cube.half * 0.96;
      R.box(t.R, [t.p[0] * sc, t.p[1] * sc, t.p[2] * sc], bs, [0.34, 0.38, 0.45], 0.18);
    }

    // 屏幕
    for (const s of cube.screens) {
      const g = cube.screenGeometry(s);
      const lift = 0.012 * cube.half, k = 0.955;
      const cor = g.corners.map(c => {
        // 只对切向分量做内缩，法向保持在机身外
        const tx = (c[0] - g.C[0]) - g.d[0] * cube.half;
        const ty = (c[1] - g.C[1]) - g.d[1] * cube.half;
        const tz = (c[2] - g.C[2]) - g.d[2] * cube.half;
        return [
          g.C[0] + g.d[0] * (cube.half + lift) + tx * k,
          g.C[1] + g.d[1] * (cube.half + lift) + ty * k,
          g.C[2] + g.d[2] * (cube.half + lift) + tz * k
        ];
      });
      R.quad(cor, Art.uv(s.id), g.d, 1);
    }
  }

  /* ---------------- 主循环 ---------------- */
  function update(dt) {
    state.t += dt * 1000;

    if (state.running) {
      state.time += dt;
      tickTimed(dt);
      if (!state.running) return;
      player.invuln = Math.max(0, player.invuln - dt);
      if (!cube.busy) movePlayer(dt);
      doVacuum(dt);
      updateClickVacuum(dt);
      updateEnts(dt);
      pickups();
      if (cube.busy) resolveStuck();
    }
    if (cube.update(dt * 1000) === 'done') resolveStuck();
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);

    // 相机缓动 + 玩家跑到背面时自动把那一面转回来
    autoFollow(dt);
    cam.theta += (cam.gtheta - cam.theta) * Math.min(1, dt * 9);
    cam.phi += (cam.gphi - cam.phi) * Math.min(1, dt * 9);
    state.shake = Math.max(0, state.shake - dt * 2.4);

    render();
    renderScreens();
    updateHUD();
    requestAnimationFrame(frame);
  }

  /* ---------------- HUD ---------------- */
  const el = {
    score: document.getElementById('hud-score'),
    twist: document.getElementById('hud-twist'),
    clean: document.getElementById('hud-clean'),
    heart: document.getElementById('hud-heart'),
    time: document.getElementById('hud-time'),
    obj: document.getElementById('objective')
  };
  let lastHud = '';
  let lastDust = null;
  function updateHUD() {
    const hintNow = state.hint && performance.now() < state.hint.until ? state.hint.text : '';
    const key = state.score + '|' + cube.twistCount + '|' + state.sealedLeft + '|' + player.hp + '|' + Math.floor(state.time) + '|' + state.vacId + '|' + (cube.preview ? cube.preview.axis + ':' + cube.preview.layer : '-') + '|' + hintNow;
    if (key === lastHud) return;
    lastHud = key;
    el.score.textContent = state.score;
    el.twist.textContent = cube.twistCount;
    el.clean.textContent = (state.dustTotal - state.dustLeft) + '/' + state.dustTotal;
    el.clean.nextElementSibling.textContent = 'DUST';
    el.heart.textContent = '♥'.repeat(Math.max(0, player.hp)) + '·'.repeat(Math.max(0, 4 - player.hp));
    el.time.textContent = LV.timed ? fmtTime(Math.max(0, Math.ceil(state.timeLeft))) : fmtTime(state.time);
    if (state.dustLeft !== lastDust) {
      const first = lastDust === null;
      lastDust = state.dustLeft;
      if (!first && state.dustLeft > 0) showToast('还剩 ' + state.dustLeft + ' 块脏屏');
    }
    if (cube.preview) el.obj.lastElementChild.textContent = '正在转：' + layerName(cube.preview.axis, cube.preview.layer) +
      ' ' + (cube.preview.angle > 1 ? '⟳' : cube.preview.angle < -1 ? '⟲' : '') + '（松手吸附）';
    else if (state.vacId != null) el.obj.lastElementChild.textContent = '吸尘中…… 这块马上就干净了';
    else if (state.dustLeft > 0) el.obj.lastElementChild.textContent = '脏屏走不进去 —— 站到它门口吸开，还剩 ' + state.dustLeft + ' 块';
    else el.obj.lastElementChild.textContent = '全部干净了';
  }

  // 调试钩子（截图/自检用）
  window.__cc = { cube, player, state, get ents() { return ents; }, cellSolid, pick, validateLevel, cam, R, Art, keys, update, twistFromPlayer, render, renderScreens, updateHUD, projectPx, chooseMove, inputVec, stepAxis, doorAligned, vacReach, startVacuum, unseal, beginSliceDrag, decideSlice, sayHint, get drag() { return drag; } };

  /* ---------------- 启动 ---------------- */
  renderScreens();
  requestAnimationFrame(frame);

  /* 开局把镜头转向"脏屏最多的那一面"，免得玩家一进来看到的全是干净屏 */
  function faceDirty() {
    let sum = [0, 0, 0];
    for (const s of cube.screens) {
      if (!s.sealed) continue;
      const g = cube.screenGeometry(s);
      sum[0] += g.d[0]; sum[1] += g.d[1]; sum[2] += g.d[2];
    }
    const len = Math.hypot(sum[0], sum[1], sum[2]);
    if (len < 1e-3) return;
    const n = [sum[0] / len, sum[1] / len, sum[2] / len];
    // cameraEye() = d*(cosφ sinθ, sinφ, cosφ cosθ) → 直接反解出看向 n 的 θ/φ
    const yaw = Math.atan2(n[0], n[2]);
    const pitch = Math.asin(Math.max(-1, Math.min(1, n[1])));
    cam.theta = cam.gtheta = yaw;
    cam.phi = cam.gphi = Math.max(-1.25, Math.min(1.25, pitch * 0.75 + 0.35));
  }

  /* 开局把镜头调到一个"能看到脏屏"的角度：脏屏在底面就把视角压到下方 */
  function aimAtDirty() {
    let top = 0, bottom = 0;
    for (const s of cube.screens) {
      if (!s.sealed) continue;
      const d = cube.screenGeometry(s).d;
      if (d[1] > 0.5) top++;
      if (d[1] < -0.5) bottom++;
    }
    if (bottom > 0 && top === 0) { cam.phi = cam.gphi = -0.55; }
    else if (top > 0 && bottom === 0) { cam.phi = cam.gphi = 0.62; }
  }

  function startGame() {
    const wall = document.getElementById('wall');
    if (!wall.classList.contains('show') || state.started) return;
    aimAtDirty();

    wall.classList.remove('show');
    wall.classList.add('hide');
    state.running = true;
    state.started = true;
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { actx = null; }
    beep(420, .12, 'square', .04);
    showToast('把 ' + state.dustLeft + ' 块脏屏吸开才能走进去', 'warn');
  }
  const TIER_TEXT = {
    1: '一块立方体，6 个面就是 6 块屏幕。跨过一条棱，你就走到另一块屏了。脏的地块走不进去，站在门口对着吸开它。',
    2: '8 个立方块拼成 2×2×2，24 块屏幕。转一层 = 4 块屏一起搬家，门也跟着搬。',
    3: '26 个立方块拼成 3×3×3，54 块屏幕。外三层 + 中间一层都能转 —— 转中层时外层纹丝不动。'
  };

  /* 难度：按 尺寸 / 开局干净比例 / 捷径 / 单边门 / 特殊规则 算一个 1-5 星 */
  function diffOf(L) {
    // 20 关正好五段，每 4 关加一星；实际难度也按这条曲线配（尺寸 / 要清的块数 / 捷径 / 单边门）
    return Math.max(1, Math.min(5, 1 + Math.floor((L.lv - 1) / 4)));
  }
  const STARS = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

  function paintTitle() {
    const blurb = document.querySelector('.wall-card .blurb');
    if (blurb && TIER_TEXT[N]) blurb.textContent = TIER_TEXT[N] + ' 每条边不一定有门，出口要和隔壁的入口对上才吸得进去 / 走得过去。';
    const k = document.getElementById('lv-kicker');
    if (k) k.textContent = 'LV.' + LV.lv + ' · ' + LV.name + ' · ' + LV.sub +
      ' · 难度 ' + STARS(diffOf(LV)) + ' · 要清 ' + state.dustLeft + ' 块 / 共 ' + cube.screens.length + ' 块';
    const grid = document.getElementById('lv-grid');
    if (grid) {
      grid.innerHTML = '';
      for (const L of LEVELS) {
        const b = document.createElement('button');
        b.innerHTML = '<b>' + L.lv + '</b> ' + L.name +
          '<i style="display:block;font-style:normal;font-size:9px;opacity:.62;letter-spacing:1px">' +
          STARS(diffOf(L)) + '</i>';
        if (L.lv > progress) b.className = 'locked';
        else if (L.lv < progress) b.className = 'done';
        if (L.lv === LV.lv) b.className = (b.className + ' now').trim();
        b.onclick = () => { if (L.lv <= progress) location.search = '?lv=' + L.lv; };
        grid.appendChild(b);
      }
    }
    const btn = document.getElementById('btn-start');
    if (btn) btn.textContent = '开始第 ' + LV.lv + ' 关';
  }
  let toastTimer = 0;
  function showToast(text, kind) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.className = 'show' + (kind === 'warn' ? ' warn' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = ''; }, 1600);
  }

  function sayHint(text, kind) {
    state.hint = { text, until: performance.now() + 1800 };
    showToast(text, kind);
  }

  const DIR_NAMES = ['-v', '+u', '+v', '-u'];
  const MARK_COLORS = ['#ff6b8a', '#7ff3d0', '#e8b55a', '#a06bff'];
  let markIdx = 0;

  function useGear(k) {
    const st = gearState[k];
    if (!st || st.uses <= 0 || !state.running) return;
    if (k === 'boots') {
      const dir = DIR_NAMES[player.dir];
      const a = cube.adj[player.screen] && cube.adj[player.screen][dir];
      if (!a) { sayHint('这个方向没有相邻的屏'); return; }
      player.screen = a.nb; player.u = 0.5; player.v = 0.5;
      st.uses--; state.gearCross++; beep(720, .09, 'square', .05); sayHint('磁力靴：跨过去了');
    } else if (k === 'marker') {
      const s0 = cube.screens[player.screen];
      s0.mark = s0.mark === MARK_COLORS[markIdx % 4] ? null : MARK_COLORS[markIdx % 4];
      if (!s0.mark) markIdx++;
      beep(520, .06, 'sine', .04); sayHint('贴纸：标了这块屏');
    } else if (k === 'slow') {
      state.slowUntil = state.t + 10; st.uses--; beep(300, .12, 'sine', .05); sayHint('时间减速 10 秒');
    } else if (k === 'key') {
      const dirs = ['-u', '+u', '-v', '+v'];
      let target = null;
      for (const d of dirs) {
        const a = cube.adj[player.screen] && cube.adj[player.screen][d];
        if (!a) continue;
        const s1 = cube.screens[a.nb];
        if (s1 && s1.locked) { target = s1; break; }
      }
      if (!target) { sayHint('旁边没有上锁的屏'); return; }
      target.locked = false;
      unseal(target);
      st.uses--; state.gearCross++;
      sayHint('万能钥匙：开了一扇锁');
    } else if (k === 'ghost') {
      if (N < 2) { sayHint('这一档没有层可以转'); return; }
      const f = cube.faceOf(player.screen);
      const inLayer = (c) => c.screens.filter(s => s.module.p[f.axis] === f.layer);
      const pass = (c) => {
        let n = 0;
        for (const s of inLayer(c)) for (const d of ['-u', '+u', '-v', '+v']) {
          const a = c.adj[s.id] && c.adj[s.id][d];
          if (!a) continue;
          if (s.doors[d] && c.screens[a.nb].doors[a.type]) n++;
        }
        return n;
      };
      const b = pass(cube);
      const p1 = pass(cube.simulateTwist(f.axis, f.layer, +1));
      const p2 = pass(cube.simulateTwist(f.axis, f.layer, -1));
      st.uses--;
      sayHint('预演：本层通路 ' + b + ' 条 ｜ +90° → ' + p1 + ' ｜ -90° → ' + p2);
    } else if (k === 'repair') {
      player.hp = Math.min(5, player.hp + 2); st.uses--; beep(660, .12, 'sine', .05); sayHint('维修包：回 2 点血');
    }
    renderGearBar();
  }

  function renderGearBar() {
    const bar = document.getElementById('gear-bar');
    if (!bar) return;
    bar.innerHTML = '';
    if (gearState.long) {
      const tag = document.createElement('button');
      tag.innerHTML = '⟶<span class="n">常驻</span>';
      tag.title = GEAR_INFO.long.name + ' · ' + GEAR_INFO.long.tip;
      tag.disabled = true;
      bar.appendChild(tag);
    }
    for (const k of (LV.gears || [])) {
      const info = GEAR_INFO[k]; const st = gearState[k];
      if (!info || !st || k === 'long') continue;   // 长吸管是被动
      const b = document.createElement('button');
      b.innerHTML = info.icon + (st.uses !== Infinity ? '<span class="n">' + st.uses + '</span>' : '');
      b.title = info.name + ' · ' + info.tip;
      b.disabled = st.uses <= 0;
      b.onclick = () => useGear(k);
      bar.appendChild(b);
    }
  }
  renderGearBar();

  paintTitle();

  document.getElementById('btn-start').addEventListener('click', startGame);
  document.getElementById('wall').addEventListener('pointerdown', e => {
    if (e.target.tagName !== 'BUTTON') startGame();
  });
})();
