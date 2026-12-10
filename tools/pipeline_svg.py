# -*- coding: utf-8 -*-
import json, subprocess

rows = json.load(open('/tmp/rows.json'))

# ---------- 生成流程图 SVG ----------
STEPS = [
    ("①", "只在没封死的屏上\n长生成树", "BFS 全图，遇到封死屏绕开。\n保证开局 18 块未封死屏\n本来就互相连通 ——\n不扭面也能走遍地图。"),
    ("②", "补连通：被隔开的屏\n沿路补门", "封死屏可能切断两块未封死\n屏，这时按最短路穿过去，\n两侧都开门，\n把它们接回主网。"),
    ("③", "封死屏：四面开门\n+ 一个真入口", "封死屏四条边都开（解封后\n当路口）。还要让至少一个\n邻居的门也开着，\n玩家才有地方站着吸。"),
    ("④", "成对补门 + 单边门", "26% 概率成对补门当岔路；\n再挑 10 条边只开一侧，\n制造\"门对不上、\n要扭一层\"的轻解密。"),
    ("⑤", "自检\nvalidateLevel()", "BFS 验证：18/18 未封死屏\n可达、6 块封死屏都有入口。\n不通过就不该发布。"),
]
W, H = 1500, 460
cards = []
cw, gap, x0, y0 = 268, 24, 40, 92
for i, (num, title, body) in enumerate(STEPS):
    x = x0 + i * (cw + gap)
    lines = body.split("\n")
    cards.append(f'<rect x="{x}" y="{y0}" width="{cw}" height="260" rx="12" fill="#0e1519" stroke="#1f333e"/>')
    cards.append(f'<text x="{x+18}" y="{y0+40}" fill="#7ff3d0" font-size="26" font-weight="700">{num}</text>')
    for j, tl in enumerate(title.split("\n")):
        cards.append(f'<text x="{x+18}" y="{y0+70+j*22}" fill="#e8f4ff" font-size="15" font-weight="700">{tl}</text>')
    ty = y0 + (112 if "\n" in title else 92)
    for j, ln in enumerate(lines):
        ln = ln.replace("**", "")
        cards.append(f'<text x="{x+18}" y="{ty+j*22}" fill="#7f97a6" font-size="12">{ln}</text>')
    if i < len(STEPS) - 1:
        ax = x + cw + 4
        cards.append(f'<path d="M{ax},{y0+125} l14,0" stroke="#2f6b58" stroke-width="3" marker-end="url(#a2)"/>')

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace">
<defs><marker id="a2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
<path d="M0,0 L10,5 L0,10 z" fill="#2f6b58"/></marker></defs>
<rect width="{W}" height="{H}" fill="#080d10"/>
<text x="40" y="52" fill="#e8f4ff" font-size="24" font-weight="700">关卡生成流水线 · 五步保证"一定走得通"</text>
{"".join(cards)}
<text x="40" y="{y0+300}" fill="#e8b55a" font-size="13">铁律：① 生成树的边必须两侧都开门；② 每个封死屏至少要有一个"两边都开"的邻居，否则玩家没法站着吸；③ 吸尘必须面朝一扇真门（不能隔墙吸）。</text>
<text x="40" y="{y0+326}" fill="#5b7787" font-size="12">因为扭面是可逆的（扭过去还能扭回来），只要开局能走通、每个封死屏有入口，就一定有解 —— 不需要额外做"解谜唯一解"的证明。</text>
</svg>'''
open('/tmp/pipeline.svg', 'w').write(svg)
print("pipeline svg ok")
