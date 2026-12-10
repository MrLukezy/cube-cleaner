/* cube.js — 2×2「屏幕魔方」的几何与状态
   8 个角块，每块 3 块屏幕朝外 → 共 24 块屏幕。
   扭一面 = 绕面法线把该面的 4 个角块整体转 90°。
   屏幕内容跟着角块走，所以扭动会真正改变屏幕在立方体上的位置。 */
(function (global) {
  'use strict';

  const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

  // 每个朝向在世界里的「屏幕右/下」轴：u × v = -d（观看者视角的自然朝向）
  const BASIS = {
    '1,0,0':  { u: [0, 0, -1], v: [0, -1, 0] },
    '-1,0,0': { u: [0, 0, 1],  v: [0, -1, 0] },
    '0,1,0':  { u: [1, 0, 0],  v: [0, 0, 1] },
    '0,-1,0': { u: [1, 0, 0],  v: [0, 0, -1] },
    '0,0,1':  { u: [1, 0, 0],  v: [0, -1, 0] },
    '0,0,-1': { u: [-1, 0, 0], v: [0, -1, 0] }
  };

  const key3 = v => v.map(n => (Math.round(n * 1000) / 1000).toFixed(3)).join(',');

  function mulM3(a, b) {
    const o = new Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
    return o;
  }
  function mulV3(m, v) {
    return [
      m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
      m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
      m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
    ];
  }
  function rotAxis(axis, deg) {
    const r = deg * Math.PI / 180, c = Math.round(Math.cos(r)), s = Math.round(Math.sin(r));
    if (axis === 0) return [1, 0, 0, 0, c, -s, 0, s, c];
    if (axis === 1) return [c, 0, s, 0, 1, 0, -s, 0, c];
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  }
  // 连续角度版本（拖动预览 / 吸附动画用）。上面那个 rotAxis 会把 cos/sin 取整，
  // 只适合精确 90° 的落位，拿它做动画会"卡成 0°/90° 两帧"。
  function rotAxisF(axis, deg) {
    const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    if (axis === 0) return [1, 0, 0, 0, c, -s, 0, s, c];
    if (axis === 1) return [c, 0, s, 0, 1, 0, -s, 0, c];
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  }
  const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  // 边参数化（逆时针）：返回 (u,v)
  function edgePoint(type, s) {
    switch (type) {
      case '-v': return [s, 0];
      case '+u': return [1, s];
      case '+v': return [1 - s, 1];
      default:   return [0, 1 - s];   // '-u'
    }
  }
  function edgeParam(type, u, v) {
    switch (type) {
      case '-v': return u;
      case '+u': return v;
      case '+v': return 1 - u;
      default:   return 1 - v;        // '-u'
    }
  }
  const OPPOSITE = { '-v': '+v', '+v': '-v', '-u': '+u', '+u': '-u' };

  class Cube {
    constructor() {
      this.modules = [];
      this.screens = [];
      let sid = 0;
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
        const mod = { p: [x, y, z], R: IDENT.slice(), id: this.modules.length };
        mod.screens = {};
        for (const d of DIRS) {
          // 只有朝外的三个方向有屏幕
          if (d[0] * x + d[1] * y + d[2] * z !== 1) continue;
          const k = d.join(',');
          const s = {
            id: sid++,
            module: mod,
            localDir: d,
            localU: BASIS[k].u,
            localV: BASIS[k].v
          };
          mod.screens[k] = s;
          this.screens.push(s);
        }
        this.modules.push(mod);
      }
      this.anim = null;
      this.preview = null;
      this.twistCount = 0;
      this.rebuildAdjacency();
    }

    // 当前（含"拖动预览"或动画）的角块变换
    moduleTransform(mod) {
      const a = this.anim;
      const pv = this.preview;
      let ang = null, src = null;
      if (a && a.set.has(mod.id)) { ang = a.current; src = a; }
      else if (pv && pv.set.has(mod.id)) { ang = pv.angle; src = pv; }
      if (ang === null || Math.abs(ang) < 1e-6) return { R: mod.R, p: mod.p };
      const M = rotAxisF(src.axis, ang * src.layer);   // ang：从外面看，逆时针为正（连续角度）
      return { R: mulM3(M, mod.R), p: mulV3(M, mod.p) };
    }

    /* 屏幕的世界几何：中心、法线、u/v 轴、四角 */
    screenGeometry(s) {
      const t = this.moduleTransform(s.module);
      const C = [t.p[0] * 0.5, t.p[1] * 0.5, t.p[2] * 0.5];
      const d = mulV3(t.R, s.localDir);
      const u = mulV3(t.R, s.localU);
      const v = mulV3(t.R, s.localV);
      const P = (a, b) => [
        C[0] + d[0] * 0.5 + u[0] * (a - 0.5) + v[0] * (b - 0.5),
        C[1] + d[1] * 0.5 + u[1] * (a - 0.5) + v[1] * (b - 0.5),
        C[2] + d[2] * 0.5 + u[2] * (a - 0.5) + v[2] * (b - 0.5)
      ];
      return {
        C, d, u, v,
        corners: [P(0, 0), P(1, 0), P(1, 1), P(0, 1)],  // 画布 左上/右上/右下/左下
        at: P
      };
    }

    pointOnScreen(s, a, b) {
      return this.screenGeometry(s).at(a, b);
    }

    /* ---------- 邻接：按 3D 边线段配对 ---------- */
    rebuildAdjacency() {
      const edges = [];
      for (const s of this.screens) {
        const g = this.screenGeometry(s);
        for (const type of ['-v', '+u', '+v', '-u']) {
          const p0u = edgePoint(type, 0), p1u = edgePoint(type, 1);
          const p0 = g.at(p0u[0], p0u[1]);
          const p1 = g.at(p1u[0], p1u[1]);
          const k = [key3(p0), key3(p1)].sort().join('|');
          edges.push({ screen: s, type, p0, p1, k });
        }
      }
      const buckets = new Map();
      for (const e of edges) {
        if (!buckets.has(e.k)) buckets.set(e.k, []);
        buckets.get(e.k).push(e);
      }
      this.adj = {};
      for (const s of this.screens) this.adj[s.id] = {};
      for (const e of edges) {
        const list = buckets.get(e.k);
        const other = list.find(o => o !== e);
        if (!other) continue;
        const same = key3(e.p0) === key3(other.p0);
        this.adj[e.screen.id][e.type] = { nb: other.screen.id, type: other.type, flip: !same };
      }
      this.adjVersion = (this.adjVersion || 0) + 1;
    }

    /* 从 screen 沿 dir 出去：给当前 (u,v)，返回 {id,u,v} */
    cross(screenId, dir, u, v, overshoot) {
      const a = this.adj[screenId][dir];
      if (!a) return null;
      const s = edgeParam(dir, u, v);
      const s2 = a.flip ? 1 - s : s;
      let nu, nv;
      switch (a.type) {
        case '-v': nu = s2; nv = overshoot; break;
        case '+u': nu = 1 - overshoot; nv = s2; break;
        case '+v': nu = 1 - s2; nv = 1 - overshoot; break;
        default:   nu = overshoot; nv = 1 - s2; break;
      }
      return { id: a.nb, u: nu, v: nv };
    }

    _layerModules(axis, layer) {
      const set = new Set();
      for (const m of this.modules) if (m.p[axis] === layer) set.add(m.id);
      return set;
    }

    /* 一次性扭 90°（Q/E、按钮）。dir=+1：从外面看逆时针 */
    twist(axis, layer, dir, duration = 280) {
      if (this.busy) return false;
      const set = this._layerModules(axis, layer);
      if (set.size !== 4) return false;
      this.anim = { axis, layer, set, from: 0, to: dir * 90, t: 0, duration, commit: true, current: 0 };
      return true;
    }

    /* 拖动预览：手指带着这一面走，松手自动吸附 */
    dragBegin(axis, layer) {
      if (this.busy) return false;
      const set = this._layerModules(axis, layer);
      if (set.size !== 4) return false;
      this.preview = { axis, layer, set, angle: 0 };
      return true;
    }
    dragTo(deg) {
      if (this.preview) this.preview.angle = Math.max(-96, Math.min(96, deg));
    }
    /* 松手：过了阈值吸附到 ±90°，否则弹回 0。返回 +1 / -1 / 0 */
    dragEnd() {
      const p = this.preview;
      if (!p) return 0;
      this.preview = null;
      const a = p.angle;
      const snap = Math.abs(a) >= 30;
      const to = snap ? Math.sign(a) * 90 : 0;
      this.anim = {
        axis: p.axis, layer: p.layer, set: p.set,
        from: a, to, t: 0,
        duration: Math.max(90, Math.abs(to - a) * 3.2),
        commit: snap, current: a
      };
      return snap ? Math.sign(to) : 0;
    }

    update(dt) {
      if (!this.anim) return;
      const a = this.anim;
      a.t += dt;   // dt 是毫秒
      const k = Math.min(1, a.t / a.duration);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;   // easeInOutQuad
      a.current = a.from + (a.to - a.from) * e;
      if (k < 1) return 'anim';
      if (a.commit) {
        const M = rotAxis(a.axis, a.to * a.layer);
        for (const m of this.modules) {
          if (!a.set.has(m.id)) continue;
          m.R = mulM3(M, m.R).map(n => Math.round(n));
          m.p = mulV3(M, m.p).map(n => Math.round(n));
        }
        this.twistCount++;
      }
      this.anim = null;
      if (a.commit) { this.rebuildAdjacency(); return 'done'; }
      return 'cancel';
    }

    get busy() { return !!(this.anim || this.preview); }

    /* 屏幕所在的面（世界法线方向） */
    faceOf(screenId) {
      const g = this.screenGeometry(this.screens[screenId]);
      const d = g.d;
      const axis = Math.abs(d[0]) > 0.5 ? 0 : (Math.abs(d[1]) > 0.5 ? 1 : 2);
      return { axis, layer: Math.sign(d[axis]) || 1 };
    }

    /* 从屏幕中心指向该面中心的向量（用于判断拖动方向） */
    faceCenterOf(screenId) {
      const f = this.faceOf(screenId);
      const c = [0, 0, 0];
      c[f.axis] = f.layer * 1.0;
      return c;
    }

    screensOnFace(axis, layer) {
      return this.screens.filter(s => {
        const d = this.screenGeometry(s).d;
        return Math.abs(d[axis]) > 0.5 && Math.sign(d[axis]) === layer;
      });
    }
  }

  global.Cube = Cube;
  global.CubeMath = { mulM3, mulV3, rotAxis, key3, edgePoint, edgeParam, OPPOSITE };
})(window);
