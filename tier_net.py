# -*- coding: utf-8 -*-
"""三个维度的展开图：1×1×1（每面1块）/ 2×2×2（每面4块）/ 3×3×3（每面9块）。"""
import json, random

FACE_DEF = [
    ('TOP',    (0, 1, 0),  (1, 0, 0),  (0, 0, -1), (1, 0), '顶面'),
    ('LEFT',   (-1, 0, 0), (0, 0, 1),  (0, 1, 0),  (0, 1), '左面'),
    ('FRONT',  (0, 0, 1),  (1, 0, 0),  (0, 1, 0),  (1, 1), '前面'),
    ('RIGHT',  (1, 0, 0),  (0, 0, -1), (0, 1, 0),  (2, 1), '右面'),
    ('BACK',   (0, 0, -1), (-1, 0, 0), (0, 1, 0),  (3, 1), '后面'),
    ('BOTTOM', (0, -1, 0), (1, 0, 0),  (0, 0, 1),  (1, 2), '底面'),
]
BG, CARD, LINE = '#080d10', '#0e1519', '#1f333e'
FG, DIM, MUT = '#e8f4ff', '#7f97a6', '#5b7787'
GREEN, AMBER, GOLD = '#7ff3d0', '#e8b55a', '#ffd98a'


def r3(v):
    return round(v, 3)


class Net:
    def __init__(self, N, T=None):
        self.N = N
        self.T = T or (150 if N == 1 else 96 if N == 2 else 74)
        self.gap = 26
        self.fw = N * self.T
        self.ox, self.oy = 56, 104
        self.W = self.ox * 2 + 4 * self.fw + 3 * self.gap
        self.H = self.oy + 3 * self.fw + 2 * self.gap + 118
        self.faces = {}
        for name, n, right, up, (gx, gy), cn in FACE_DEF:
            self.faces[name] = dict(n=n, right=right, up=up, cn=cn,
                                    fx=self.ox + gx * (self.fw + self.gap),
                                    fy=self.oy + gy * (self.fw + self.gap))
        self.tiles = {}
        self.order = []
        idx = 0
        for name in ('TOP', 'LEFT', 'FRONT', 'RIGHT', 'BACK', 'BOTTOM'):
            f = self.faces[name]
            for r in range(N):
                for c in range(N):
                    idx += 1
                    u_off = (c + 0.5) * (2.0 / N) - 1.0
                    v_off = 1.0 - (r + 0.5) * (2.0 / N)
                    cen = [f['n'][i] * 1.0 + f['right'][i] * u_off + f['up'][i] * v_off for i in range(3)]
                    t = dict(id=idx, face=name, r=r, c=c,
                             x=f['fx'] + c * self.T, y=f['fy'] + r * self.T,
                             right=f['right'], up=f['up'], n=f['n'], cen=cen)
                    self.tiles[idx] = t
                    self.order.append(t)

    def _dir(self, t, side):
        s = {'L': -1, 'R': 1}.get(side)
        if s is not None:
            return [v * s for v in t['right']]
        s = {'D': -1, 'U': 1}[side]
        return [v * s for v in t['up']]

    def _along(self, t, side):
        return t['up'] if side in 'LR' else t['right']

    def key(self, t, side):
        d = self._dir(t, side)
        mid = [t['cen'][i] + d[i] * (1.0 / self.N) for i in range(3)]
        a = self._along(t, side)
        # 方向归一（首非零分量为正）
        aa = list(a)
        for v in aa:
            if abs(v) > 1e-9:
                if v < 0:
                    aa = [-x for x in aa]
                break
        return (r3(mid[0]), r3(mid[1]), r3(mid[2]), r3(aa[0]), r3(aa[1]), r3(aa[2]))

    def edges(self):
        e = {}
        for t in self.order:
            for side in 'LRUD':
                e.setdefault(self.key(t, side), []).append((t['id'], side))
        return e


def svg(net, doors, sealed, start, title, sub, path, note=None):
    T = net.T
    e = net.edges()
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{net.W}" height="{net.H}" viewBox="0 0 {net.W} {net.H}" '
         f'font-family="ui-monospace,SFMono-Regular,Menlo,monospace">']
    o.append(f'''<defs><pattern id="ht" width="7" height="7" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
<rect width="7" height="7" fill="#241a10"/><line x1="0" y1="0" x2="0" y2="7" stroke="#5a4526" stroke-width="2.6"/></pattern>
<marker id="a1" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">
<path d="M0,0 L10,5 L0,10 z" fill="{GREEN}"/></marker></defs>''')
    o.append(f'<rect width="{net.W}" height="{net.H}" fill="{BG}"/>')
    o.append(f'<text x="{net.ox}" y="42" fill="{FG}" font-size="23" font-weight="700">{title}</text>')
    o.append(f'<text x="{net.ox}" y="66" fill="{DIM}" font-size="12.5">{sub}</text>')
    for name, f in net.faces.items():
        o.append(f'<rect x="{f["fx"]-7}" y="{f["fy"]-7}" width="{net.fw+14}" height="{net.fw+14}" rx="8" fill="{CARD}" stroke="{LINE}"/>')
        o.append(f'<text x="{f["fx"]-4}" y="{f["fy"]-13}" fill="{MUT}" font-size="11" font-weight="700">{name} · {f["cn"]}</text>')
    for t in net.order:
        s = t['id'] in sealed
        o.append(f'<rect x="{t["x"]}" y="{t["y"]}" width="{T}" height="{T}" '
                 f'fill="{"url(#ht)" if s else "#0f2a22"}" stroke="{AMBER if s else "#2f6b58"}" stroke-width="2"/>')
        o.append(f'<text x="{t["x"]+6}" y="{t["y"]+16}" fill="#cfe6f2" font-size="{12 if net.N>1 else 15}" font-weight="700">#{t["id"]}</text>')
        if t['id'] == start:
            o.append(f'<circle cx="{t["x"]+T-13}" cy="{t["y"]+13}" r="5.5" fill="{GOLD}"/>')
        if s and net.N > 1:
            o.append(f'<text x="{t["x"]+T-6}" y="{t["y"]+T-7}" fill="{AMBER}" font-size="9.5" text-anchor="end">封死</text>')
    # 画边（一把钥匙一条线）
    for k, pair in e.items():
        ids = [(a, b) for a, b in pair]
        if len(ids) < 2:
            continue
        (t1, s1), (t2, s2) = ids[0], ids[1]
        mine = bool(doors.get((t1, s1)))
        other = bool(doors.get((t2, s2)))
        st = 'both' if (mine and other) else ('one' if (mine or other) else 'none')
        col = {'both': GREEN, 'one': AMBER, 'none': '#37474f'}[st]
        a, b = net.tiles[t1], net.tiles[t2]
        # 边的几何：从 a 的这条边出发
        x1, y1 = a['x'], a['y']
        if s1 == 'L':
            p1, p2 = (x1, y1), (x1, y1+T)
        elif s1 == 'R':
            p1, p2 = (x1+T, y1), (x1+T, y1+T)
        elif s1 == 'U':
            p1, p2 = (x1, y1), (x1+T, y1)
        else:
            p1, p2 = (x1, y1+T), (x1+T, y1+T)
        mx, my = (p1[0]+p2[0])/2, (p1[1]+p2[1])/2
        cross_face = a['face'] != b['face']
        if st == 'both':
            if cross_face:
                # 跨面接缝：边上开个缺口，标上对面是哪张脸
                if abs(p1[0]-p2[0]) < 1:
                    o.append(f'<line x1="{p1[0]}" y1="{p1[1]}" x2="{p1[0]}" y2="{my-11}" stroke="{col}" stroke-width="3.5"/>')
                    o.append(f'<line x1="{p1[0]}" y1="{my+11}" x2="{p1[0]}" y2="{p2[1]}" stroke="{col}" stroke-width="3.5"/>')
                else:
                    o.append(f'<line x1="{p1[0]}" y1="{p1[1]}" x2="{mx-11}" y2="{p1[1]}" stroke="{col}" stroke-width="3.5"/>')
                    o.append(f'<line x1="{mx+11}" y1="{p1[1]}" x2="{p2[0]}" y2="{p2[1]}" stroke="{col}" stroke-width="3.5"/>')
                o.append(f'<text x="{mx}" y="{my+3.5}" fill="{col}" font-size="8.5" text-anchor="middle">{b["face"][:3]}</text>')
                continue
            if abs(p1[0]-p2[0]) < 1:
                o.append(f'<line x1="{p1[0]}" y1="{p1[1]}" x2="{p1[0]}" y2="{my-12}" stroke="{col}" stroke-width="3.5"/>')
                o.append(f'<line x1="{p1[0]}" y1="{my+12}" x2="{p1[0]}" y2="{p2[1]}" stroke="{col}" stroke-width="3.5"/>')
                o.append(f'<line x1="{mx}" y1="{my-7}" x2="{mx}" y2="{my+7}" stroke="{col}" stroke-width="2.2" marker-end="url(#a1)"/>')
            else:
                o.append(f'<line x1="{p1[0]}" y1="{p1[1]}" x2="{mx-12}" y2="{p1[1]}" stroke="{col}" stroke-width="3.5"/>')
                o.append(f'<line x1="{mx+12}" y1="{p1[1]}" x2="{p2[0]}" y2="{p2[1]}" stroke="{col}" stroke-width="3.5"/>')
                o.append(f'<line x1="{mx-7}" y1="{my}" x2="{mx+7}" y2="{my}" stroke="{col}" stroke-width="2.2" marker-end="url(#a1)"/>')
        elif st == 'one':
            o.append(f'<line x1="{p1[0]}" y1="{p1[1]}" x2="{p2[0]}" y2="{p2[1]}" stroke="{col}" stroke-width="3.5" stroke-dasharray="5 4"/>')
            o.append(f'<circle cx="{mx}" cy="{my}" r="2.6" fill="{col}"/>')
        else:
            o.append(f'<line x1="{p1[0]}" y1="{p1[1]}" x2="{p2[0]}" y2="{p2[1]}" stroke="{col}" stroke-width="2.6"/>')
    ly = net.H - 74
    for i, (c, txt) in enumerate([(GREEN, '两边都有门 → 能过'), (AMBER, '单边门 / 封死 → 过不去'), ('#37474f', '实墙')]):
        yy = ly + i*20
        o.append(f'<line x1="{net.ox}" y1="{yy-4}" x2="{net.ox+26}" y2="{yy-4}" stroke="{c}" stroke-width="4"/>')
        o.append(f'<text x="{net.ox+34}" y="{yy}" fill="{DIM}" font-size="11.5">{txt}</text>')
    if note:
        o.append(f'<text x="{net.ox+330}" y="{ly}" fill="{AMBER}" font-size="11.5">{note}</text>')
    o.append('</svg>')
    open(path, 'w').write('\n'.join(o))
    return path


# ---------------- 具体三张图 ----------------
def side_of(t, world_dir):
    """世界方向 → 这块屏所在的 L/R/U/D"""
    rr = sum(world_dir[i] * t['right'][i] for i in range(3))
    uu = sum(world_dir[i] * t['up'][i] for i in range(3))
    if abs(rr) > abs(uu):
        return 'R' if rr > 0 else 'L'
    return 'U' if uu > 0 else 'D'


def build_n2_real():
    """2×2×2：直接用当前线上这一关的真实数据"""
    D = json.load(open('/tmp/level.json'))
    S = {s['id']: s for s in D['screens']}
    net = Net(2)
    # game screen -> my tile
    m = {}
    for sid, s in S.items():
        for t in net.order:
            if t['n'] == tuple(s['d']):
                want_r = 0 if s['p'][0] * 0 + sum(s['p'][i] * t['up'][i] for i in range(3)) > 0 else 1
                want_c = 0 if sum(s['p'][i] * t['right'][i] for i in range(3)) < 0 else 1
                if t['r'] == want_r and t['c'] == want_c:
                    m[sid] = t['id']
    assert len(set(m.values())) == 24, len(set(m.values()))
    # 把内部编号换回游戏里的真实屏 id（#0..#23），两张文档对得上
    inv = {}
    for gid, myid in m.items():
        inv[myid] = gid
    for myid, gid in inv.items():
        net.tiles[myid]['id'] = gid
    net.tiles = {t['id']: t for t in net.tiles.values()}
    start_gid = m[D['start']]
    for gid, myid in m.items():
        if myid == start_gid:
            start_gid = gid
    m = {gid: gid for gid in S}
    doors = {}
    for sid, s in S.items():
        for k, wd in (('-u', [-v for v in s['u']]), ('+u', s['u']),
                      ('-v', [-v for v in s['v']]), ('+v', s['v'])):
            t = net.tiles[m[sid]]
            doors[(t['id'], side_of(t, wd))] = bool(s['doors'][k])
    sealed = {m[i] for i in S if S[i]['sealed']}
    return net, doors, sealed, start_gid, m, S, D


def build_n3(rng=7):
    import random
    random.seed(rng)
    net = Net(3)
    e = net.edges()
    keys = list(e.keys())
    random.shuffle(keys)
    doors = {}
    # 1) 每个面内部先长生成树
    for fname, f in net.faces.items():
        tiles = [t for t in net.order if t['face'] == fname]
        seen = {tiles[0]['id']}
        q = [tiles[0]]
        while q:
            cur = q.pop(0)
            for side in 'LRUD':
                k = net.key(cur, side)
                pair = e[k]
                if len(pair) < 2:
                    continue
                nid, nside = [p for p in pair if p[0] != cur['id']][0]
                if nid in seen or net.tiles[nid]['face'] != fname:
                    continue
                seen.add(nid)
                doors[(cur['id'], side)] = True
                doors[(nid, nside)] = True
                q.append(net.tiles[nid])
    # 2) 随机成对补门（面内 + 接缝）
    for k in keys:
        pair = e[k]
        if len(pair) < 2:
            continue
        (a, sa), (b, sb) = pair
        if doors.get((a, sa)) and doors.get((b, sb)):
            continue
        r = random.random()
        if r < 0.34:
            doors[(a, sa)] = True
            doors[(b, sb)] = True
    # 3) 单边门
    for k in keys:
        pair = e[k]
        if len(pair) < 2:
            continue
        (a, sa), (b, sb) = pair
        if doors.get((a, sa)) or doors.get((b, sb)):
            continue
        if random.random() < 0.3:
            doors[(a, sa)] = True
    # 4) 连通性修补：只走两侧都有门的边
    def reach():
        start = net.order[0]['id']
        seen = {start}
        q = [start]
        while q:
            cur = q.pop()
            for side in 'LRUD':
                k = net.key(net.tiles[cur], side)
                pair = e[k]
                if len(pair) < 2:
                    continue
                mine = doors.get((cur, side))
                nid, nside = [p for p in pair if p[0] != cur][0]
                if not mine or not doors.get((nid, nside)):
                    continue
                if nid not in seen:
                    seen.add(nid)
                    q.append(nid)
        return seen
    for _ in range(200):
        seen = reach()
        if len(seen) == len(net.order):
            break
        missing = [t['id'] for t in net.order if t['id'] not in seen]
        # 从已连通的块里找一条相邻边打开
        done = False
        for mid in missing:
            for side in 'LRUD':
                k = net.key(net.tiles[mid], side)
                pair = e[k]
                if len(pair) < 2:
                    continue
                nid, nside = [p for p in pair if p[0] != mid][0]
                if nid in seen:
                    doors[(mid, side)] = True
                    doors[(nid, nside)] = True
                    done = True
                    break
            if done:
                break
        if not done:
            break
    # 5) 封死屏：每面挑 1 块（共 6）
    sealed = set()
    for fname in ('TOP', 'LEFT', 'FRONT', 'RIGHT', 'BACK', 'BOTTOM'):
        tiles = [t for t in net.order if t['face'] == fname]
        sealed.add(random.choice(tiles)['id'])
    return net, doors, sealed, net.order[0]['id']


if __name__ == '__main__':
    net1, d1, s1, st1 = None, None, None, None
    n1 = Net(1)
    d1 = {}
    e1 = n1.edges()
    for k, pair in e1.items():
        for (tid, side) in pair:
            d1[(tid, side)] = True
    s1 = {4}
    stats = {}
    svg(n1, d1, s1, 1, '一维 · 1×1×1（每面 1 块）',
        '共 1 个立方块 · 6 块屏 · 12 条边。所有边都能走；#4 被封死时只能从隔壁门口吸。',
        '/tmp/net1.svg', note='教学点：跨过立方体的棱就是走到另一块屏')

    n2, d2, s2, st2, m2, S2, D2 = build_n2_real()
    both = sum(1 for (a, sa), v in d2.items() if v)
    svg(n2, d2, s2, st2, '二维 · 2×2×2（每面 4 块）',
        f'共 8 个立方块 · 24 块屏 · 48 条边。线上这一关的真实数据：双开门边 {len([1 for k,p in n2.edges().items() if len(p)==2 and d2.get(p[0]) and d2.get(p[1])])} 条，封死屏 {len(s2)} 块。',
        '/tmp/net2.svg', note='教学点：转一整层 = 4 块屏一起搬家，门也跟着搬')

    n3, d3, s3, st3 = build_n3()
    e3 = n3.edges()
    both3 = len([1 for k, p in e3.items() if len(p) == 2 and d3.get(p[0]) and d3.get(p[1])])
    one3 = len([1 for k, p in e3.items() if len(p) == 2 and bool(d3.get(p[0])) != bool(d3.get(p[1]))])
    svg(n3, d3, s3, st3, '三维 · 3×3×3（每面 9 块）',
        f'共 27 个立方块 · 54 块屏 · 108 条边。提案布局：双开门边 {both3} 条 / 单边门 {one3} 条 / 封死屏 {len(s3)} 块。',
        '/tmp/net3.svg', note='教学点：三阶多了"只转中间一层"的中层 slice')
    print('n1', len(n1.order), len(e1), '| n2', len(n2.order), len(n2.edges()), '| n3', len(n3.order), len(e3), both3, one3)
