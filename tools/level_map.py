#!/usr/bin/env python3
"""生成关卡展开图（SVG→PNG）与逐块解析数据。"""
import json, sys, math

D = json.load(open('/tmp/level.json'))
S = {s['id']: s for s in D['screens']}
DIRS = ['-u', '+u', '-v', '+v']

FACES = [
    ('FRONT',  (0, 0, 1),  (1, 0, 0),  (0, 1, 0), (1, 1)),
    ('BACK',   (0, 0, -1), (-1, 0, 0), (0, 1, 0), (3, 1)),
    ('RIGHT',  (1, 0, 0),  (0, 0, -1), (0, 1, 0), (2, 1)),
    ('LEFT',   (-1, 0, 0), (0, 0, 1),  (0, 1, 0), (0, 1)),
    ('TOP',    (0, 1, 0),  (1, 0, 0),  (0, 0, -1), (1, 0)),
    ('BOTTOM', (0, -1, 0), (1, 0, 0),  (0, 0, 1), (1, 2)),
]
CZ = {'FRONT': '前面', 'BACK': '后面', 'RIGHT': '右面', 'LEFT': '左面', 'TOP': '顶面', 'BOTTOM': '底面'}


def dot(a, b):
    return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]


def rev_dir(sid, d):
    a = S[sid]['nb'][d]
    for e in DIRS:
        if S[a]['nb'][e] == sid:
            return e
    return None


def edge_key(a, b):
    return tuple(sorted((a, b)))


EDGES = {}
for sid, s in S.items():
    for d in DIRS:
        nb = s['nb'][d]
        if nb is None:
            continue
        k = edge_key(sid, nb)
        if k in EDGES:
            continue
        EDGES[k] = (s['doors'][d], S[nb]['doors'][rev_dir(sid, d)])


def reachable():
    seen = {D['start']}
    q = [D['start']]
    while q:
        cur = q.pop()
        for d in DIRS:
            nb = S[cur]['nb'][d]
            if nb is None or nb in seen or S[nb]['sealed']:
                continue
            if all(EDGES[edge_key(cur, nb)]):
                seen.add(nb)
                q.append(nb)
    return seen


def gateways():
    """每个封死屏：能从哪些未封死屏的门口吸到"""
    out = {}
    for sid, s in S.items():
        if not s['sealed']:
            continue
        lst = []
        for d in DIRS:
            nb = s['nb'][d]
            if nb is None:
                continue
            if S[nb]['sealed']:
                continue                    # 被封死的邻居站不上去，不算入口
            if all(EDGES[edge_key(sid, nb)]):
                lst.append(nb)
        out[sid] = lst
    return out


REACH = reachable()
GATES = gateways()

# ---------- 每个屏在展开图里的坐标 ----------
T = 124          # 单块屏边长
GAP = 30
FACE_W = 2 * T
OX, OY = 60, 96
INFO = {}

for name, n, right, up, (gx, gy) in FACES:
    fx = OX + gx * (FACE_W + GAP)
    fy = OY + gy * (FACE_W + GAP)
    for s in D['screens']:
        if tuple(s['d']) != n:
            continue
        p = s['p']
        col = 0 if dot(p, right) < 0 else 1
        row = 0 if dot(p, up) > 0 else 1
        INFO[s['id']] = dict(name=name, cn=CZ[name], col=col, row=row,
                             x=fx + col * T, y=fy + row * T, fx=fx, fy=fy,
                             right=right, up=up, n=n, p=p)

W = OX * 2 + 4 * FACE_W + 3 * GAP
H = OY + 3 * FACE_W + 2 * GAP + 210


def side_vec(sid, d):
    """屏的某个方向在展开图里的页面方向 (dx, dy)，dy>0 向下"""
    info = INFO[sid]
    w = {'-u': (-1, 0, 0), '+u': (1, 0, 0), '-v': (0, -1, 0), '+v': (0, 1, 0)}[d]
    u, v = S[sid]['u'], S[sid]['v']
    world = (w[0]*u[0] + w[1]*v[0], w[0]*u[1] + w[1]*v[1], w[0]*u[2] + w[1]*v[2])
    dx = dot(world, info['right'])
    dy = -dot(world, info['up'])
    return dx, dy


def edge_geo(sid, d):
    """返回该边在页面上的两个端点（用于画墙/门洞）"""
    info = INFO[sid]
    x, y = info['x'], info['y']
    dx, dy = side_vec(sid, d)
    if dx > 0:
        return (x + T, y), (x + T, y + T), (dx, dy)
    if dx < 0:
        return (x, y), (x, y + T), (dx, dy)
    if dy > 0:
        return (x, y + T), (x + T, y + T), (dx, dy)
    return (x, y), (x + T, y), (dx, dy)


def esc(t):
    return str(t).replace('&', '&amp;').replace('<', '&lt;')


def build_svg():
    o = []
    o.append(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace">')
    o.append('''<defs>
    <pattern id="hatch" width="8" height="8" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
      <rect width="8" height="8" fill="#241a10"/><line x1="0" y1="0" x2="0" y2="8" stroke="#5a4526" stroke-width="3"/>
    </pattern>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="#7ff3d0"/>
    </marker>
    <marker id="arrowA" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="#e8b55a"/>
    </marker>
    <marker id="arrowD" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="#4a5568"/>
    </marker>
  </defs>''')
    o.append(f'<rect width="{W}" height="{H}" fill="#080d10"/>')
    o.append(f'<text x="{OX}" y="46" fill="#e8f4ff" font-size="26" font-weight="700">CUBE CLEANER · 关卡展开图（24 屏 / 6 面 × 4 块）</text>')
    o.append(f'<text x="{OX}" y="70" fill="#6f8898" font-size="14">出生点 #{D["start"]} ｜ 封死屏 6 块 ｜ 边 {len(EDGES)} 条：双通 {sum(1 for v in EDGES.values() if all(v))} / 单边门 {sum(1 for v in EDGES.values() if any(v) and not all(v))} ｜ 未封死 18 块全部可达</text>')

    # 面底板
    for name, n, right, up, (gx, gy) in FACES:
        fx, fy = INFO[[k for k, v in INFO.items() if v['name'] == name][0]]['fx'], INFO[[k for k, v in INFO.items() if v['name'] == name][0]]['fy']
        o.append(f'<rect x="{fx-8}" y="{fy-8}" width="{2*T+16}" height="{2*T+16}" rx="10" fill="#0e1519" stroke="#1d2b33"/>')
        o.append(f'<text x="{fx-4}" y="{fy-14}" fill="#5f7d8e" font-size="12" font-weight="700">{name} · {CZ[name]}</text>')

    # 每块屏
    for sid, info in INFO.items():
        s = S[sid]
        x, y = info['x'], info['y']
        sealed = s['sealed']
        fill = 'url(#hatch)' if sealed else ('#0f2a22' if sid in REACH else '#2a1414')
        stroke = '#e8b55a' if sealed else ('#2f6b58' if sid in REACH else '#7a2b2b')
        o.append(f'<rect x="{x}" y="{y}" width="{T}" height="{T}" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
        o.append(f'<text x="{x+8}" y="{y+19}" fill="#cfe6f2" font-size="15" font-weight="700">#{sid}</text>')
        if sid == D['start']:
            o.append(f'<circle cx="{x+T-16}" cy="{y+16}" r="7" fill="#ffd98a"/>')
            o.append(f'<text x="{x+T-8}" y="{y+21}" fill="#ffd98a" font-size="10">S</text>')
        # 内容
        cy = y + T - 12
        badges = []
        if s['slimes']:
            badges.append(('●', s['slimes'], '#a06bff'))
        if s['coins']:
            badges.append(('$', s['coins'], '#ffd15c'))
        if s['stains']:
            badges.append(('·', s['stains'], '#4f7f7a'))
        bx = x + 8
        for ch, cnt, col in badges:
            o.append(f'<text x="{bx}" y="{cy}" fill="{col}" font-size="12">{ch}{cnt}</text>')
            bx += 30
        if sealed:
            o.append(f'<text x="{x+T-10}" y="{cy}" fill="#e8b55a" font-size="11" text-anchor="end">封死</text>')

    # 边（同面内部只画一次）
    drawn = set()
    for sid, info in INFO.items():
        for d in DIRS:
            nb = S[sid]['nb'][d]
            if nb is None:
                continue
            own, other = EDGES[edge_key(sid, nb)]
            (x1, y1), (x2, y2), (dx, dy) = edge_geo(sid, d)
            same_face = INFO[nb]['name'] == info['name']
            if same_face:
                k = edge_key(sid, nb)
                if k in drawn:
                    continue
                drawn.add(k)
            status = 'both' if (own and other) else ('one' if (own or other) else 'none')
            col = {'both': '#7ff3d0', 'one': '#e8b55a', 'none': '#37474f'}[status]
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2
            if status == 'both':
                # 开一个洞：两端画墙，中间留空 + 箭头
                seg = []
                if abs(x2 - x1) > 1:      # 水平边
                    seg = [(x1, y1, mx - 16, y1), (mx + 16, y2, x2, y2)]
                else:
                    seg = [(x1, y1, x1, my - 16), (x1, my + 16, x2, y2)]
                for a, b, c, e in seg:
                    o.append(f'<line x1="{a}" y1="{b}" x2="{c}" y2="{e}" stroke="{col}" stroke-width="4"/>')
                o.append(f'<line x1="{mx - dx*13}" y1="{my - dy*13}" x2="{mx + dx*13}" y2="{my + dy*13}" stroke="{col}" stroke-width="3" marker-end="url(#arrow)"/>')
            elif status == 'one':
                o.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{col}" stroke-width="4" stroke-dasharray="7 5"/>')
                o.append(f'<circle cx="{mx}" cy="{my}" r="3.5" fill="{col}"/>')
            else:
                o.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{col}" stroke-width="4"/>')
            # 跨面的边：标一下对面是谁
            if not same_face:
                tx, ty = mx + dx * 22, my + dy * 14
                o.append(f'<text x="{tx}" y="{ty}" fill="#5b7787" font-size="10" text-anchor="middle">↔{nb}</text>')

    # 图例
    ly = H - 150
    o.append(f'<text x="{OX}" y="{ly-10}" fill="#8fb3c9" font-size="13" font-weight="700">图例</text>')
    items = [
        ('#7ff3d0', '实线 + 箭头 = 两边都有门，能走过去'),
        ('#e8b55a', '虚线 + 圆点 = 单边门（这一侧开着，对面是墙）'),
        ('#37474f', '实心灰线 = 这侧就是墙'),
        ('#a06bff', '● 史莱姆数量   $ 金币数量   · 污渍数量'),
    ]
    for i, (c, t) in enumerate(items):
        yy = ly + 18 + i * 22
        o.append(f'<line x1="{OX}" y1="{yy-4}" x2="{OX+34}" y2="{yy-4}" stroke="{c}" stroke-width="5"/>')
        o.append(f'<text x="{OX+44}" y="{yy}" fill="#9fb6c4" font-size="12">{esc(t)}</text>')
    o.append(f'<text x="{OX+560}" y="{ly+18}" fill="#ffd98a" font-size="12">●S = 出生点</text>')
    o.append(f'<text x="{OX+560}" y="{ly+40}" fill="#e8b55a" font-size="12">斜纹 + 琥珀边 = 被封死，要先吸干净</text>')
    o.append(f'<text x="{OX+560}" y="{ly+62}" fill="#5b7787" font-size="12">↔n = 这条边通向另一面上的第 n 块屏</text>')
    o.append('</svg>')
    return '\n'.join(o)


if __name__ == '__main__':
    svg = build_svg()
    open('/tmp/unfold.svg', 'w').write(svg)
    print("svg", W, H)

    # 逐块解析数据
    rows = []
    for sid in sorted(S):
        s = S[sid]
        info = INFO[sid]
        deg = sum(1 for d in DIRS if s['nb'][d] and all(EDGES[edge_key(sid, s['nb'][d])]))
        teas = sum(1 for d in DIRS if s['nb'][d] and not S[s['nb'][d]]['sealed']
                   and (s['doors'][d] != S[s['nb'][d]]['doors'][rev_dir(sid, d)]))
        dtext = []
        for d in DIRS:
            nb = s['nb'][d]
            if nb is None:
                dtext.append(f'{d}:—')
            elif all(EDGES[edge_key(sid, nb)]):
                dtext.append(f'{d}:→{nb}')
            elif s['doors'][d]:
                dtext.append(f'{d}:→{nb}(单)')
            else:
                dtext.append(f'{d}:{nb}(墙)')
        rows.append(dict(id=sid, face=info['cn'], name=info['name'], col=info['col'], row=info['row'],
                         p=s['p'], sealed=s['sealed'], deg=deg, teas=teas, doors=' '.join(dtext),
                         slimes=s['slimes'], coins=s['coins'], stains=s['stains'],
                         reach=sid in REACH, gates=GATES.get(sid)))
    json.dump(rows, open('/tmp/rows.json', 'w'), ensure_ascii=False, indent=1)
    print("rows", len(rows), "reach", len(REACH))
