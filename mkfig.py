# -*- coding: utf-8 -*-
"""生成 20 关设计图：节奏曲线 / 三种形态 / 装备卡。"""
import math

BG = '#080d10'; CARD = '#0e1519'; LINE = '#1f333e'
FG = '#e8f4ff'; DIM = '#7f97a6'; MUT = '#5b7787'
GREEN = '#7ff3d0'; AMBER = '#e8b55a'; PURPLE = '#a06bff'; RED = '#ff6b8a'
CH = [('一维', '#7ff3d0'), ('二维', '#e8b55a'), ('三维', '#a06bff'), ('进阶', '#ff6b8a')]

LEVELS = [
    # (id, chapter, minutes, twists_budget, name)
    (1, 0, 2, 0, '屏幕带'), (2, 0, 2, 2, '翻面'), (3, 0, 3, 3, '追兵'), (4, 0, 3, 4, '长吸'),
    (5, 1, 3, 4, '平板'), (6, 1, 4, 5, '双面'), (7, 1, 4, 6, '磁靴'), (8, 1, 5, 7, '贴纸'), (9, 1, 5, 8, '钥匙'),
    (10, 2, 5, 6, '立方'), (11, 2, 6, 7, '预演'), (12, 2, 6, 8, '充气桥'), (13, 2, 7, 9, '上锁'), (14, 2, 7, 10, '会扭的怪'),
    (15, 3, 8, 12, '折线'), (16, 3, 9, 13, '拼图王'), (17, 3, 10, 14, '限时'), (18, 3, 10, 15, '断电'), (19, 3, 11, 16, '分岔'), (20, 3, 12, 18, '总检'),
]


def fig_curve():
    W, H = 1360, 660
    L, R, T, B = 90, 60, 110, 120
    pw, ph = W - L - R, H - T - B
    n = len(LEVELS)
    maxm = 12
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace">']
    o.append(f'<rect width="{W}" height="{H}" fill="{BG}"/>')
    o.append(f'<text x="{L}" y="46" fill="{FG}" font-size="25" font-weight="700">20 关节奏曲线 · 目标总时长 ≈ 2 小时</text>')
    o.append(f'<text x="{L}" y="72" fill="{DIM}" font-size="13">柱子 = 预估单关时长（分钟）｜折线 = 允许扭面次数预算｜底色 = 章节（一维 / 二维 / 三维 / 进阶）</text>')
    # 章节背景
    spans = {}
    for lid, ch, m, t, name in LEVELS:
        spans.setdefault(ch, []).append(lid)
    bw = pw / n
    for ch, ids in spans.items():
        x0 = L + (min(ids) - 1) * bw
        x1 = L + max(ids) * bw
        o.append(f'<rect x="{x0}" y="{T-10}" width="{x1-x0}" height="{ph+18}" fill="{CH[ch][1]}" opacity="0.05"/>')
        o.append(f'<rect x="{x0+3}" y="{T+ph+46}" width="{x1-x0-6}" height="22" rx="4" fill="{CH[ch][1]}" opacity="0.18"/>')
        o.append(f'<text x="{(x0+x1)/2}" y="{T+ph+62}" fill="{CH[ch][1]}" font-size="13" font-weight="700" text-anchor="middle">{CH[ch][0]} · L{min(ids)}–L{max(ids)}</text>')
    # 网格
    for v in range(0, maxm + 1, 3):
        y = T + ph - ph * v / maxm
        o.append(f'<line x1="{L}" y1="{y}" x2="{W-R}" y2="{y}" stroke="{LINE}"/>')
        o.append(f'<text x="{L-12}" y="{y+4}" fill="{MUT}" font-size="11" text-anchor="end">{v}</text>')
    # 柱 + 折线
    pts = []
    for i, (lid, ch, m, t, name) in enumerate(LEVELS):
        x = L + i * bw + bw * 0.18
        w = bw * 0.64
        h = ph * m / maxm
        o.append(f'<rect x="{x:.1f}" y="{T+ph-h:.1f}" width="{w:.1f}" height="{h:.1f}" rx="3" fill="{CH[ch][1]}" opacity="0.55"/>')
        o.append(f'<text x="{x+w/2:.1f}" y="{T+ph-h-8:.1f}" fill="{CH[ch][1]}" font-size="11" text-anchor="middle">{m}</text>')
        o.append(f'<text x="{x+w/2:.1f}" y="{T+ph+18:.1f}" fill="{DIM}" font-size="11" text-anchor="middle">L{lid}</text>')
        o.append(f'<text x="{x+w/2:.1f}" y="{T+ph+34:.1f}" fill="{MUT}" font-size="10" text-anchor="middle">{name}</text>')
        pts.append((x + w / 2, T + ph - ph * t / (maxm * 1.5)))
    o.append('<polyline points="' + ' '.join(f'{a:.1f},{b:.1f}' for a, b in pts) + f'" fill="none" stroke="{AMBER}" stroke-width="2.5" opacity="0.9"/>')
    for (a, b) in pts:
        o.append(f'<circle cx="{a:.1f}" cy="{b:.1f}" r="3" fill="{AMBER}"/>')
    # 汇总
    tot = sum(m for _, _, m, _, _ in LEVELS)
    o.append(f'<text x="{L}" y="{H-46}" fill="{AMBER}" font-size="14">合计 {tot} 分钟（≈ {tot/60:.1f} 小时）· 新手第一关 2 分钟就能过，最后一关 12 分钟</text>')
    o.append(f'<text x="{L}" y="{H-22}" fill="{MUT}" font-size="12">前三章每 4–5 关换一次形态与机制；第四章开始叠机制、上时间压力。曲线只在 L15 之后变陡，避免中途劝退。</text>')
    o.append('</svg>')
    return '\n'.join(o)


def fig_shapes():
    W, H = 1360, 540
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace">']
    o.append(f'<rect width="{W}" height="{H}" fill="{BG}"/>')
    o.append(f'<text x="48" y="46" fill="{FG}" font-size="25" font-weight="700">三种形态：一维带 → 二维板 → 三维方块</text>')
    o.append(f'<text x="48" y="72" fill="{DIM}" font-size="13">每一章只增加一种新的空间操作。前两章不需要理解"立方体怎么转"，只教"屏幕会搬家"这一件事。</text>')
    cards = [
        ('一维', GREEN, '屏幕带 1×N', ['N 块屏首尾相接成一个环', '操作：沿带走 + 翻面（绕长轴 180°）', '扭面预算：0–4 次', '教学点：屏幕会跟着结构一起动']),
        ('二维', AMBER, '平板 2×2×1 / 双面', ['一块 2×2 的板，可以整板转 90°', '后期翻到背面 = 另外 4 块屏', '扭面预算：4–8 次', '教学点：同一块屏换个朝向，门就通了']),
        ('三维', PURPLE, '立方体 2×2×2', ['8 个角块 × 3 屏 = 24 块屏', '操作：沿任意一根轴转一整层 90°', '扭面预算：6–18 次', '教学点：层转动会同时改变很多条边']),
    ]
    cw, gap, x0, y0 = 396, 32, 48, 104
    for i, (tag, col, title, lines) in enumerate(cards):
        x = x0 + i * (cw + gap)
        o.append(f'<rect x="{x}" y="{y0}" width="{cw}" height="300" rx="14" fill="{CARD}" stroke="{LINE}"/>')
        o.append(f'<rect x="{x+22}" y="{y0+22}" width="64" height="24" rx="12" fill="{col}" opacity="0.16"/>')
        o.append(f'<text x="{x+54}" y="{y0+39}" fill="{col}" font-size="13" font-weight="700" text-anchor="middle">{tag}</text>')
        o.append(f'<text x="{x+22}" y="{y0+78}" fill="{FG}" font-size="19" font-weight="700">{title}</text>')
        for j, ln in enumerate(lines):
            o.append(f'<text x="{x+22}" y="{y0+112+j*26}" fill="{DIM}" font-size="12.5">· {ln}</text>')
        # 小图
        cx, cy = x + cw / 2, y0 + 250
        if i == 0:
            for k in range(6):
                ang = math.pi * 2 * k / 6
                px, py = cx + 80 * math.cos(ang), cy + 26 * math.sin(ang)
                o.append(f'<rect x="{px-16}" y="{py-13}" width="32" height="26" rx="3" fill="{col}" opacity="0.55"/>')
        elif i == 1:
            for a in range(2):
                for b in range(2):
                    o.append(f'<rect x="{cx-64+a*64}" y="{cy-42+b*42}" width="60" height="38" rx="3" fill="{col}" opacity="0.5"/>')
        else:
            for a in range(2):
                for b in range(2):
                    for c in range(2):
                        px = cx + (a - 0.5) * 44 + (c - 0.5) * 20
                        py = cy + (b - 0.5) * -34 + (c - 0.5) * 14
                        o.append(f'<rect x="{px-19}" y="{py-18}" width="38" height="34" rx="3" fill="{col}" opacity="{0.35+0.25*c}"/>')
    o.append(f'<text x="48" y="{H-40}" fill="{AMBER}" font-size="13">硬规则：载体最多三维（方块）。不引入四维/超立方体 —— 玩家能靠肉眼建立的心理模型只到"一整层转 90°"。</text>')
    o.append('</svg>')
    return '\n'.join(o)


def fig_gear():
    W, H = 1360, 800
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace">']
    o.append(f'<rect width="{W}" height="{H}" fill="{BG}"/>')
    o.append(f'<text x="48" y="46" fill="{FG}" font-size="25" font-weight="700">装备与机制：一共 3 个槽位，捡到不一定装得下</text>')
    o.append(f'<text x="48" y="72" fill="{DIM}" font-size="13">装备分三类：交通（改写地形）· 信息（放大空间想象）· 生存（对付怪与时间）。槽位有限 = 每关要取舍。</text>')
    items = [
        ('吸尘器', GREEN, '交通', 'L1', '吸取封死屏的污垢；吸满解封', '基础，永远占 1 格'),
        ('长吸管', GREEN, '交通', 'L4', '吸尘距离 +1，可隔一屏吸', '省一次跑位'),
        ('磁力靴', GREEN, '交通', 'L7', '跨越 1 条无门边，每关 2 次', '不改变门的规则，只是"跳过去"'),
        ('充气桥', GREEN, '交通', 'L12', '在任一无门边临时开一扇门，维持 8 秒', '时间窗口内必须穿过'),
        ('幽灵预演', PURPLE, '信息', 'L11', '按住显示"扭完这一层后，门会怎么对接"', '核心外挂：把空间想象外包给设备'),
        ('标记贴纸', PURPLE, '信息', 'L8', '给屏贴 4 色标记，跨屏可见', '给记忆装上外挂'),
        ('手电', PURPLE, '信息', 'L18', '照亮相邻 2 屏，断电关必备', '照亮范围外看不见门'),
        ('万能钥匙', AMBER, '生存', 'L13', '开一把锁（一次性）', '钥匙屏专用'),
        ('时间减速', AMBER, '生存', 'L17', '史莱姆减速 50%，持续 10 秒', '限时关的救命件'),
        ('维修包', AMBER, '生存', 'L9', '回 2 点血，清除一次撞击硬直', '唯一回血手段'),
    ]
    cw, ch, gap = 400, 132, 24
    x0, y0 = 48, 104
    for i, (name, col, kind, lv, eff, note) in enumerate(items):
        col_i, row_i = i % 3, i // 3
        x = x0 + col_i * (cw + gap)
        y = y0 + row_i * (ch + gap)
        o.append(f'<rect x="{x}" y="{y}" width="{cw}" height="{ch}" rx="12" fill="{CARD}" stroke="{LINE}"/>')
        o.append(f'<rect x="{x}" y="{y}" width="5" height="{ch}" rx="2" fill="{col}"/>')
        o.append(f'<text x="{x+22}" y="{y+32}" fill="{FG}" font-size="17" font-weight="700">{name}</text>')
        o.append(f'<text x="{x+22}" y="{y+56}" fill="{col}" font-size="11.5">{kind} · 获得于 {lv}</text>')
        o.append(f'<text x="{x+22}" y="{y+82}" fill="{DIM}" font-size="12">{eff}</text>')
        o.append(f'<text x="{x+22}" y="{y+108}" fill="{MUT}" font-size="11.5">↳ {note}</text>')
    o.append(f'<text x="48" y="{H-34}" fill="{AMBER}" font-size="13">槽位 = 3。玩家要在"能过"和"看得懂"之间选：带预演就没带磁靴，带磁靴就没带手电。</text>')
    o.append('</svg>')
    return '\n'.join(o)


if __name__ == '__main__':
    for name, fn in (('curve', fig_curve), ('shapes', fig_shapes), ('gear', fig_gear)):
        open(f'/tmp/{name}.svg', 'w').write(fn())
        print('wrote', name)
