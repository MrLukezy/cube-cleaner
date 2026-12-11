/* art.js — 每块屏幕的像素画面（160×160）：静态层烘焙一次，动态层按需重画 */
(function (global) {
  'use strict';

  const TILE = 160;
  let COLS = 4;          // 24 屏用 4×6；54 屏会自动扩到 8×7
  let ROWS = 6;
  const GRID = 10;

  const ZONE = [
    { name: '机房', floor: '#08161c', floor2: '#0b1d26', wall: '#2f6f83', wallTop: '#8ff9e6', accent: '#5ef1d6', deco: '#2a7f8f' },
    { name: '菌园', floor: '#0a1a10', floor2: '#0d2114', wall: '#337043', wallTop: '#b6ff8a', accent: '#8ee86a', deco: '#3a7a45' },
    { name: '熔渣', floor: '#1d100a', floor2: '#26150c', wall: '#7a4523', wallTop: '#ffc48f', accent: '#ff9a4d', deco: '#8a4d24' },
    { name: '冰库', floor: '#081120', floor2: '#0b1728', wall: '#356089', wallTop: '#c6e9ff', accent: '#7cc6ff', deco: '#3d6f9c' },
    { name: '货仓', floor: '#181107', floor2: '#211709', wall: '#6d5322', wallTop: '#ffe0a0', accent: '#e8b55a', deco: '#7a5c22' },
    { name: '核心', floor: '#120a1e', floor2: '#180e2a', wall: '#5a3a8e', wallTop: '#e2b6ff', accent: '#c07dff', deco: '#5f3a95' }
  ];

  const atlas = document.createElement('canvas');
  atlas.width = TILE * COLS;
  atlas.height = TILE * ROWS;
  let actx = atlas.getContext('2d');
  actx.imageSmoothingEnabled = false;

  let tiles = [];

  const tileIndex = id => ({ col: id % COLS, row: Math.floor(id / COLS) });

  function rng(seed) {
    let s = seed * 9301 + 49297;
    return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ================= 静态层：地板 / 墙 / 门洞 / 边框 ================= */
  function bake(screen) {
    const t = tiles[screen.id];
    const ctx = t.bg.getContext('2d');
    const z = ZONE[screen.zone % ZONE.length];
    const cs = TILE / GRID;
    ctx.clearRect(0, 0, TILE, TILE);

    // 地板
    ctx.fillStyle = z.floor;
    ctx.fillRect(0, 0, TILE, TILE);
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if ((x + y) % 2 === 0) { ctx.fillStyle = z.floor2; ctx.fillRect(x * cs, y * cs, cs, cs); }
      }
    }
    // 地板网格线
    ctx.strokeStyle = 'rgba(255,255,255,.035)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= GRID; i++) {
      ctx.beginPath(); ctx.moveTo(i * cs + .5, 0); ctx.lineTo(i * cs + .5, TILE); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * cs + .5); ctx.lineTo(TILE, i * cs + .5); ctx.stroke();
    }
    // 地板装饰（管线 / 铆钉条）
    const r = rng(screen.id * 5 + 11);
    ctx.globalAlpha = .55;
    for (let i = 0; i < 3; i++) {
      const x = Math.floor(r() * GRID), y = Math.floor(r() * GRID);
      if (screen.grid[y * GRID + x]) continue;
      if (r() > .5) {
        ctx.fillStyle = z.deco;
        ctx.fillRect(x * cs + 3, y * cs + cs / 2 - 1, cs - 6, 2);
      } else {
        ctx.fillStyle = z.deco;
        for (let k = 0; k < 3; k++) ctx.fillRect(x * cs + 4 + k * 5, y * cs + 4, 3, 3);
      }
    }
    ctx.globalAlpha = 1;

    // 墙（先投影，再本体）
    const solid = screen.grid;
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      if (solid[y * GRID + x]) ctx.fillRect(x * cs + 2.5, y * cs + 3, cs, cs);
    }
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (!solid[y * GRID + x]) continue;
        const px = x * cs, py = y * cs;
        const g = ctx.createLinearGradient(px, py, px, py + cs);
        g.addColorStop(0, z.wall);
        g.addColorStop(1, z.wall);
        ctx.fillStyle = z.wall;
        ctx.fillRect(px, py, cs, cs);
        // 内部斜向高光
        ctx.fillStyle = 'rgba(255,255,255,.05)';
        ctx.beginPath();
        ctx.moveTo(px, py); ctx.lineTo(px + cs, py); ctx.lineTo(px + cs * .35, py + cs); ctx.lineTo(px, py + cs);
        ctx.closePath(); ctx.fill();
        const up = y > 0 ? solid[(y - 1) * GRID + x] : 0;
        const left = x > 0 ? solid[y * GRID + x - 1] : 0;
        const down = y < GRID - 1 ? solid[(y + 1) * GRID + x] : 0;
        if (!up) { ctx.fillStyle = z.wallTop; ctx.fillRect(px, py, cs, 3); }
        if (!left) { ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(px, py, 1.5, cs); }
        if (!down) { ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(px, py + cs - 2.5, cs, 2.5); }
        ctx.strokeStyle = 'rgba(0,0,0,.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + .5, py + .5, cs - 1, cs - 1);
      }
    }

    // 门位：开着的门有光带，关着的是铆钉板（提示"这里本来是门位"）
    const doors = screen.sealed ? {} : (screen.doors || {});
    const mid = TILE / 2;
    const chevron = (x, y, dx, dy) => {           // 朝外的箭头，一眼看出这是门
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = .85;
      ctx.lineWidth = 2.5;
      const L = 6;
      ctx.beginPath();
      ctx.moveTo(x - dy * L - dx * L, y - dx * L - dy * L);
      ctx.lineTo(x + dx * L, y + dy * L);
      ctx.lineTo(x + dy * L - dx * L, y + dx * L - dy * L);
      ctx.stroke();
      ctx.globalAlpha = 1;
    };
    const glow = (side) => {
      // 门就是“墙上的一个洞”：洞里不画任何线，免得看起来像一堵薄墙
      // 脏屏（走不进去）不画箭头 —— 有箭头却不能走会让人误解
      if (!screen.sealed) {
      if (side === '-v') chevron(mid, 14, 0, -1);
      if (side === '+v') chevron(mid, TILE - 14, 0, 1);
      if (side === '-u') chevron(14, mid, -1, 0);
      if (side === '+u') chevron(TILE - 14, mid, 1, 0);
      }
      ctx.globalAlpha = .17;
      let g;
      if (side === '-v') { g = ctx.createLinearGradient(0, 0, 0, cs * 2.2); g.addColorStop(0, z.accent); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(mid - cs, 0, cs * 2, cs * 2.2); }
      if (side === '+v') { g = ctx.createLinearGradient(0, TILE, 0, TILE - cs * 2.2); g.addColorStop(0, z.accent); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(mid - cs, TILE - cs * 2.2, cs * 2, cs * 2.2); }
      if (side === '-u') { g = ctx.createLinearGradient(0, 0, cs * 2.2, 0); g.addColorStop(0, z.accent); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, mid - cs, cs * 2.2, cs * 2); }
      if (side === '+u') { g = ctx.createLinearGradient(TILE, 0, TILE - cs * 2.2, 0); g.addColorStop(0, z.accent); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(TILE - cs * 2.2, mid - cs, cs * 2.2, cs * 2); }
    };
    const plate = (side) => {
      const t = cs * 0.66, w = cs * 2;
      let x = mid - cs, y = 0, ww = w, hh = t;
      if (side === '+v') y = TILE - t;
      if (side === '-u') { x = 0; y = mid - cs; ww = t; hh = w; }
      if (side === '+u') { x = TILE - t; y = mid - cs; ww = t; hh = w; }
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(8,13,19,.88)';
      ctx.fillRect(x, y, ww, hh);
      ctx.strokeStyle = 'rgba(150,220,240,.14)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + .5, y + .5, ww - 1, hh - 1);
      ctx.fillStyle = 'rgba(150,200,224,.22)';
      for (let i = 0; i < 2; i++) {
        const px = (side === '-v' || side === '+v') ? x + (i + 1) * ww / 3 : x + ww / 2;
        const py = (side === '-v' || side === '+v') ? y + hh / 2 : y + (i + 1) * hh / 3;
        ctx.beginPath(); ctx.arc(px, py, 1.5, 0, 7); ctx.fill();
      }
    };
    // 开着 = 在墙上开个洞（给个箭头）；关着 = 什么都不画，就是一堵普通墙
    for (const side of ['-v', '+u', '+v', '-u']) {
      if (doors[side]) glow(side);
      else if (screen.thinDoors) plate(side);   // 预留：以后需要“薄墙”时打开
    }
    ctx.globalAlpha = 1;

    // 边框 + 金色角饰
    ctx.strokeStyle = '#05080c';
    ctx.lineWidth = 7;
    ctx.strokeRect(3.5, 3.5, TILE - 7, TILE - 7);
    ctx.strokeStyle = 'rgba(150,220,240,.09)';
    ctx.lineWidth = 1;
    ctx.strokeRect(7.5, 7.5, TILE - 15, TILE - 15);
    drawGoldCorners(ctx);
  }

  function drawGoldCorners(ctx) {
    ctx.strokeStyle = 'rgba(232,181,90,.6)';
    ctx.lineWidth = 2;
    const m = 10, L = 13;
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [TILE - m, m, -1, 1], [m, TILE - m, 1, -1], [TILE - m, TILE - m, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(x + sx * L, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * L);
      ctx.stroke();
    }
  }

  /* ================= 动态层 ================= */
  function drawDynamic(screen, st) {
    const t = tiles[screen.id];
    const ctx = t.ctx;
    const z = ZONE[screen.zone % ZONE.length];
    const wave = st.t * 0.001;

    ctx.clearRect(0, 0, TILE, TILE);
    ctx.drawImage(t.bg, 0, 0);

    // 贴纸：屏幕左上角一块色标
    if (screen.mark) {
      ctx.save();
      ctx.fillStyle = screen.mark;
      ctx.beginPath();
      ctx.moveTo(8, 8); ctx.lineTo(46, 8); ctx.lineTo(8, 46); ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath(); ctx.rect(7, 7, TILE - 14, TILE - 14); ctx.clip();

    // 脚下这块屏的门状态：绿=对面也有门(通)，橙=有门但对面是死墙，灰=没门
    if (st.doors) {
      const pulse = 0.55 + 0.45 * Math.sin(wave * 4);
      for (const side of ['-v', '+u', '+v', '-u']) {
        const st2 = st.doors[side];
        const x = side === '-u' ? 30 : side === '+u' ? TILE - 30 : TILE / 2;
        const y = side === '-v' ? 30 : side === '+v' ? TILE - 30 : TILE / 2;
        ctx.beginPath(); ctx.arc(x, y, 5.4, 0, 7);
        ctx.fillStyle = 'rgba(4,10,14,.55)';
        ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, 4.8, 0, 7);
        ctx.lineWidth = st2 === 2 ? 2.6 : 2.0;
        ctx.strokeStyle = st2 === 2 ? `rgba(90,255,200,${0.6 + 0.4 * pulse})`
          : st2 === 1 ? 'rgba(255,178,72,.9)' : 'rgba(110,140,160,.35)';
        ctx.stroke();
      }
    }

    // 污渍：不规则脏斑 —— 要一眼看出"这里得清"
    for (let si = 0; si < screen.stains.length; si++) {
      const s = screen.stains[si];
      const cx = s.u * TILE, cy = s.v * TILE;
      if (s.cleaned) {                       // 清干净了：只留一抹淡淡的亮痕
        ctx.fillStyle = 'rgba(120,255,230,.10)';
        ctx.beginPath(); ctx.arc(cx, cy, 13, 0, 7); ctx.fill();
        continue;
      }
      // 固定形状（同一块屏每次重画都长一样），不要太规则
      let sd = (screen.id * 977 + si * 613) % 10007;
      const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      const lobes = [];
      for (let k = 0; k < 5; k++) {
        const a = rnd() * 6.283, d = rnd() * 9;
        lobes.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d, 8 + rnd() * 7]);
      }
      // 外圈一层稍亮的脏边，压在屏幕底色上也看得见
      for (const [x, y, r] of lobes) {
        ctx.fillStyle = 'rgba(86,66,40,.55)';
        ctx.beginPath(); ctx.arc(x, y, r + 2.5, 0, 7); ctx.fill();
      }
      for (const [x, y, r] of lobes) {
        ctx.fillStyle = 'rgba(40,31,22,.94)';
        ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      }
      // 碎屑
      for (let k = 0; k < 7; k++) {
        const a2 = rnd() * 6.283, d2 = 4 + rnd() * 15;
        ctx.fillStyle = 'rgba(22,17,12,.9)';
        ctx.beginPath(); ctx.arc(cx + Math.cos(a2) * d2, cy + Math.sin(a2) * d2, 1.2 + rnd() * 1.6, 0, 7); ctx.fill();
      }
      // 没清的时候外面套一圈跳动的虚线，明确"待清洁"
      const pu = 0.45 + 0.35 * Math.sin(wave * 3.2 + si);
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,196,92,' + pu.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(cx, cy, 23, 0, 7); ctx.stroke();
      ctx.restore();
      if (s.work > 0) {
        ctx.strokeStyle = 'rgba(94,241,214,.85)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, 18, -1.57, -1.57 + 6.283 * Math.min(1, s.work / .55)); ctx.stroke();
      }
    }

    // 尘土：整块屏都是脏的。清洁度 = screen.work（0→1），越清越透
    if (screen.sealed || screen.dust > 0) {
      const onTile = !!(st.player && st.player.screen === screen.id);
      drawGrime(ctx, screen, wave, st.reach || onTile, onTile || st.near, st.vacing, st.vacTarget === screen.id);
      if (screen.sealed) {
        ctx.fillStyle = 'rgba(3,8,10,.34)';
        ctx.fillRect(0, 0, TILE, TILE);
      }
    }

    // 金币
    for (const c of screen.coins) {
      if (c.got) continue;
      const cx = c.u * TILE, cy = c.v * TILE + Math.sin(wave * 2.4 + c.u * 11) * 1.6;
      ctx.fillStyle = 'rgba(255,215,106,.20)';
      ctx.beginPath(); ctx.arc(cx, cy, 9, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffd76a';
      ctx.beginPath(); ctx.ellipse(cx, cy, 5, 6.5, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#8f6210';
      ctx.fillRect(cx - 1, cy - 3.5, 2, 7);
    }

    // 实体
    for (const e of st.ents) {
      if (e.screen !== screen.id) continue;
      if (e.type === 'slime') drawSlime(ctx, e.u * TILE, e.v * TILE, wave, e);
    }
    if (st.player && st.player.screen === screen.id) {
      drawBot(ctx, st.player.u * TILE, st.player.v * TILE, st.player, wave);
    }

    /* 站在门口、对着一块能吸的脏屏：把这条门框刷成呼吸光 + 写清"按住吸尘"
       —— 玩家常常不知道"我已经就位了"，这是最关键的一步提示 */
    if (st.vacAim) {
      const d = st.vacAim.dir, th = 34;
      const g = ctx.createLinearGradient(
        d === '-u' ? 0 : d === '+u' ? TILE : 0, d === '-v' ? 0 : d === '+v' ? TILE : 0,
        d === '-u' ? th : d === '+u' ? TILE - th : 0, d === '-v' ? th : d === '+v' ? TILE - th : 0);
      const a = 0.45 + 0.35 * Math.sin(wave * 5);
      g.addColorStop(0, 'rgba(255,206,110,' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,206,110,0)');
      ctx.save();
      ctx.fillStyle = g;
      if (d === '-v') ctx.fillRect(0, 0, TILE, th);
      else if (d === '+v') ctx.fillRect(0, TILE - th, TILE, th);
      else if (d === '-u') ctx.fillRect(0, 0, th, TILE);
      else ctx.fillRect(TILE - th, 0, th, TILE);
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,214,130,' + (0.6 + 0.35 * Math.sin(wave * 5)).toFixed(3) + ')';
      if (d === '-v') { ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(TILE, 4); ctx.stroke(); }
      else if (d === '+v') { ctx.beginPath(); ctx.moveTo(0, TILE - 4); ctx.lineTo(TILE, TILE - 4); ctx.stroke(); }
      else if (d === '-u') { ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(4, TILE); ctx.stroke(); }
      else { ctx.beginPath(); ctx.moveTo(TILE - 4, 0); ctx.lineTo(TILE - 4, TILE); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.restore();
    }


    // 定位后短暂高亮玩家脚下这块屏
    if (st.spot) {
      ctx.strokeStyle = 'rgba(255,214,120,.9)';
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, TILE - 20, TILE - 20);
    }

    // 悬停：先淡淡描一圈，告诉你"按下会转这一面"
    if (st.hover && !st.twisting) {
      ctx.strokeStyle = 'rgba(94,241,214,.5)';
      ctx.lineWidth = 3;
      ctx.strokeRect(9, 9, TILE - 18, TILE - 18);
    }

    // 正在被扭的那一层：描一圈青色，让玩家一眼看出"转的是这一面"
    if (st.twisting) {
      ctx.fillStyle = 'rgba(94,241,214,.14)';
      ctx.fillRect(0, 0, TILE, TILE);
      ctx.strokeStyle = 'rgba(94,241,214,.95)';
      ctx.lineWidth = 5;
      ctx.strokeRect(9, 9, TILE - 18, TILE - 18);
    }

    ctx.restore();

    // 玩家所在屏：加亮边框
    if (st.player && st.player.screen === screen.id) {
      ctx.strokeStyle = 'rgba(94,241,214,.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect(8.5, 8.5, TILE - 17, TILE - 17);
      ctx.fillStyle = z.accent;
      ctx.globalAlpha = .8;
      ctx.fillRect(TILE / 2 - 8, TILE - 13, 16, 2);
      ctx.globalAlpha = 1;
    }
  }

  function drawGrime(ctx, screen, wave, reach, onTile, vacing, hot) {
    const r = rng(screen.id + 7);
    // 尘土越厚越不透明；清的过程中整块地逐渐露出来
    const left = screen.sealed ? 1 : Math.max(0, 1 - (screen.work || 0));
    const base = screen.sealed ? 0.92 : 0.55 + 0.25 * left;
    ctx.fillStyle = 'rgba(10,16,10,' + base.toFixed(3) + ')';
    ctx.fillRect(0, 0, TILE, TILE);
    // 危险斜条纹
    ctx.save();
    ctx.globalAlpha = screen.sealed ? .12 : .07;
    ctx.strokeStyle = '#ffd257';
    ctx.lineWidth = 7;
    for (let i = -TILE; i < TILE * 2; i += 26) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + TILE, TILE); ctx.stroke();
    }
    ctx.restore();
    const blobs = screen.sealed ? 30 : 16;
    ctx.save();
    ctx.globalAlpha = screen.sealed ? 1 : (0.5 + 0.4 * left);
    for (let i = 0; i < blobs; i++) {
      const x = r() * TILE, y = r() * TILE, rad = 8 + r() * 22;
      const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
      g.addColorStop(0, 'rgba(104,140,54,.5)');
      g.addColorStop(1, 'rgba(24,38,16,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(126,168,62,.45)';
    for (let i = 0; i < 8; i++) {
      const x = 12 + r() * (TILE - 24), h = 10 + r() * 44;
      ctx.fillRect(x, 0, 3, h);
      ctx.beginPath(); ctx.arc(x + 1.5, h, 3, 0, 7); ctx.fill();
    }
    // 脏屏统一套一圈琥珀虚线框：一眼看出"这块进不去、要吸"
    if (!screen.sealed) { /* 这里 sealed 已在上面判断过，走到这说明是脏屏 */ }
    ctx.save();
    if (hot) {                                   // 玩家正对着这块：加一圈实心呼吸光
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(255,214,120,' + (0.3 + 0.25 * Math.sin(wave * 5)).toFixed(3) + ')';
      ctx.strokeRect(3, 3, TILE - 6, TILE - 6);
    }
    ctx.setLineDash([9, 7]);
    ctx.lineWidth = hot ? 6 : 3;
    ctx.strokeStyle = 'rgba(255,196,92,' + (0.6 + 0.3 * Math.sin(wave * 2.6 + screen.id)).toFixed(3) + ')';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, TILE - 12, TILE - 12);
    ctx.restore();

    // 直接长在这块屏上的「吸尘」按钮：人走到门口才亮，点它就开吸
    const pulse = 0.6 + 0.35 * Math.sin(wave * 3 + screen.id);
    const pr = screen.sealed ? (screen.progress || 0) : (screen.work || 0);
    const on = !!reach;
    if (!on) {                                  // 够不着：中间给个「尘」标记
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 26px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(255,196,92,.85)';
      ctx.fillText('尘', TILE / 2, TILE / 2 - 4);
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(255,224,170,.7)';
      ctx.fillText('走到门口', TILE / 2, TILE / 2 + 18);
      ctx.restore();
      return;
    }

    if (!on) return;                        // 只有够得着/挨着的脏屏才画按钮
    ctx.save();
    ctx.translate(TILE / 2, TILE - (screen.sealed ? 52 : 30));
    const bw = screen.sealed ? 104 : 88, bh = screen.sealed ? 46 : 32, bx = -bw / 2, by = -bh / 2;
    // 不铺黑底（扭起来会像一块黑板漏出来）：只留淡淡的青色内芯 + 描边
    const g2 = ctx.createLinearGradient(bx, by, bx, by + bh);
    g2.addColorStop(0, 'rgba(94,241,214,.16)');
    g2.addColorStop(1, 'rgba(94,241,214,.05)');
    ctx.fillStyle = g2;
    rr(ctx, bx, by, bw, bh, 12); ctx.fill();
    if (pr > 0) {                                   // 进度从底部涨上来
      ctx.save(); rr(ctx, bx, by, bw, bh, 12); ctx.clip();
      ctx.fillStyle = 'rgba(94,241,214,.42)';
      ctx.fillRect(bx, by + bh * (1 - pr), bw, bh * pr);
      ctx.restore();
    }
    ctx.strokeStyle = on ? (screen.locked ? 'rgba(255,217,138,' + pulse + ')' : 'rgba(255,196,92,' + pulse + ')') : 'rgba(120,140,160,.55)';
    ctx.lineWidth = 2.5;
    rr(ctx, bx, by, bw, bh, 12); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = screen.locked ? '上锁' : '吸尘';
    ctx.font = 'bold ' + (screen.sealed ? 21 : 17) + 'px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(2,10,12,.85)';
    ctx.fillText(label, 1.5, 3.5);               // 投影，保证在任何底色上都看得清
    ctx.fillStyle = on ? (screen.locked ? '#ffd98a' : '#eaffff') : 'rgba(196,212,226,.66)';
    ctx.fillText(label, 0, 2);
    if (pr > 0) {
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.fillStyle = '#9dffe9';
      ctx.fillText(Math.round(pr * 100) + '%', 0, by - 8);
    }
    if (!on) {                                      // 够不着：告诉玩家该站哪
      ctx.font = 'bold 9px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(200,214,228,.7)';
      ctx.fillText(screen.locked ? '带钥匙来开' : '走到门口', 0, by + bh + 11);
    }
    ctx.textBaseline = 'alphabetic';
    ctx.restore();
  }

  const DIRV = { 0: [0, -1], 1: [1, 0], 2: [0, 1], 3: [-1, 0] };

  function drawBot(ctx, x, y, p, wave) {
    const bob = p.moving ? Math.sin(wave * 16) * 1.5 : Math.sin(wave * 2.4) * 0.9;
    const [dx, dy] = DIRV[p.dir] || [0, 1];
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.beginPath(); ctx.ellipse(0, 10.5, 10, 3.4, 0, 0, 7); ctx.fill();

    if (p.vac) {
      ctx.strokeStyle = 'rgba(94,241,214,.4)';
      ctx.lineWidth = 2;
      const a = Math.atan2(dy, dx);
      for (let i = 0; i < 3; i++) {
        const r0 = 10 + i * 6 + (wave * 26 + i * 7) % 7;
        ctx.beginPath();
        ctx.arc(dx * 6, dy * 6, r0, a - 0.75, a + 0.75);
        ctx.stroke();
      }
    }
    // 机身
    ctx.fillStyle = '#eef7ff';
    rr(ctx, -9.5, -9.5, 19, 18, 6); ctx.fill();
    ctx.fillStyle = '#123c4d';
    rr(ctx, -7.5, -7.5, 15, 8, 3); ctx.fill();
    // 眼
    ctx.fillStyle = '#7efbe4';
    ctx.beginPath(); ctx.arc(-3.1 + dx * 1.6, -3.5 + dy * 1.4, 2.1, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(3.1 + dx * 1.6, -3.5 + dy * 1.4, 2.1, 0, 7); ctx.fill();
    // 轮子
    ctx.fillStyle = '#43606e';
    ctx.fillRect(-7.5, 8, 5, 4);
    ctx.fillRect(2.5, 8, 5, 4);
    // 天线
    ctx.strokeStyle = '#9adcff'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, -12.5); ctx.stroke();
    ctx.fillStyle = p.vac ? '#5ef1d6' : '#ff8a8a';
    ctx.beginPath(); ctx.arc(0, -13.5, 2.2, 0, 7); ctx.fill();
    ctx.restore();
  }

  function drawSlime(ctx, x, y, wave, e) {
    const w = 1 + Math.sin(wave * 3 + e.seed) * 0.12;
    ctx.save();
    ctx.translate(x, y + Math.sin(wave * 3 + e.seed) * 1.3);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.beginPath(); ctx.ellipse(0, 7.5, 8, 2.8, 0, 0, 7); ctx.fill();
    const g = ctx.createRadialGradient(-2, -3, 1, 0, 0, 11);
    g.addColorStop(0, '#c6ff8c');
    g.addColorStop(1, '#3f9a3a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, 8.5 * w, 7.5 / w, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#0b1a0e';
    ctx.beginPath(); ctx.arc(-2.8, -1.6, 1.7, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(2.8, -1.6, 1.7, 0, 7); ctx.fill();
    if (e.hurt > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,' + Math.min(.9, e.hurt) + ')';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }

  /* ================= 对外 ================= */
  const Art = {
    TILE, GRID, ZONE, atlas,
    get cols() { return COLS; },
    get rows() { return ROWS; },
    init(count) {
      // 按屏数重排图集（1×1×1 → 6 屏，2×2×2 → 24 屏，3×3×3 → 54 屏）
      COLS = count <= 24 ? 4 : 8;
      ROWS = Math.ceil(count / COLS);
      atlas.width = TILE * COLS;
      atlas.height = TILE * ROWS;
      actx = atlas.getContext('2d');
      actx.imageSmoothingEnabled = false;

      tiles = [];
      for (let i = 0; i < count; i++) {
        const c = document.createElement('canvas'); c.width = TILE; c.height = TILE;
        const bg = document.createElement('canvas'); bg.width = TILE; bg.height = TILE;
        const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
        const bctx = bg.getContext('2d'); bctx.imageSmoothingEnabled = false;
        tiles.push({ canvas: c, ctx, bg, bctx, sig: '' });
      }
    },
    bakeAll(screens) { for (const s of screens) bake(s); },
    tileRect(id) { const { col, row } = tileIndex(id); return { x: col * TILE, y: row * TILE }; },
    /* 返回 true 表示这块屏这一帧重画了 */
    draw(screen, st) {
      const sig = screen.id + '|' + st.sig;
      const t = tiles[screen.id];
      if (t.sig === sig) return false;
      t.sig = sig;
      drawDynamic(screen, st);
      if (st.dark) {                       // 断电关：视野外的屏全黑，只留轮廓
        const c = t.ctx;
        c.fillStyle = 'rgba(2,6,9,.93)';
        c.fillRect(0, 0, TILE, TILE);
        c.strokeStyle = 'rgba(90,120,140,.22)';
        c.lineWidth = 2;
        c.strokeRect(3, 3, TILE - 6, TILE - 6);
      }
      const r = this.tileRect(screen.id);
      actx.drawImage(t.canvas, r.x, r.y);
      return true;
    },
    upload(gl, screenId) {
      const r = this.tileRect(screenId);
      gl.updateAtlasRegion(r.x, r.y, TILE, TILE, tiles[screenId].canvas);
    },
    uv(screenId) {
      const { col, row } = tileIndex(screenId);
      const u0 = col / COLS, u1 = (col + 1) / COLS;
      const vt = row / ROWS, vb = (row + 1) / ROWS;
      return [[u0, vt], [u1, vt], [u1, vb], [u0, vb]];
    }
  };

  global.Art = Art;
})(window);
