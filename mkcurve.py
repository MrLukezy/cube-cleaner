# -*- coding: utf-8 -*-
LEVELS = [
    (1,0,2,0,'单块'),(2,0,2,0,'吸尘'),(3,0,3,1,'绕棱'),(4,0,3,2,'霓虹'),
    (5,1,3,4,'立方'),(6,1,4,5,'单边门'),(7,1,4,6,'磁靴'),(8,1,5,7,'贴纸'),
    (9,1,5,8,'六面'),(10,1,6,9,'钥匙'),(11,1,6,10,'预演'),(12,1,7,11,'巡逻'),
    (13,2,7,10,'三阶'),(14,2,8,12,'中层'),(15,2,8,13,'54屏'),(16,2,9,14,'拼图王'),
    (17,2,9,15,'限时'),(18,2,10,16,'断电'),(19,2,11,17,'分岔'),(20,2,12,18,'总检'),
]
CH = [('一维 1×1×1','#7ff3d0'),('二维 2×2×2','#e8b55a'),('三维 3×3×3','#a06bff')]
W,H=1360,660; L,R,T,B=90,60,110,120
L2=L
pw,ph=W-L-R,H-T-B
n=len(LEVELS); maxm=12
o=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-weight="400">']
o.append(f'<rect width="{W}" height="{H}" fill="#080d10"/>')
o.append(f'<text x="{L}" y="46" fill="#e8f4ff" font-size="25" font-weight="700">20 关节奏曲线 · 目标总时长 ≈ 2 小时</text>')
o.append(f'<text x="{L}" y="72" fill="#7f97a6" font-size="13">柱子 = 单关时长（分钟）｜折线 = 扭面预算（一维关为"翻转预算"）｜底色 = 维度：1 块 / 8 块 / 27 块</text>')
spans={}
for lid,ch,m,t,name in LEVELS: spans.setdefault(ch,[]).append(lid)
bw=pw/n
for ch,ids in spans.items():
    x0=L+(min(ids)-1)*bw; x1=L+max(ids)*bw
    o.append(f'<rect x="{x0}" y="{T-10}" width="{x1-x0}" height="{ph+18}" fill="{CH[ch][1]}" opacity="0.05"/>')
    o.append(f'<rect x="{x0+3}" y="{T+ph+46}" width="{x1-x0-6}" height="22" rx="4" fill="{CH[ch][1]}" opacity="0.18"/>')
    o.append(f'<text x="{(x0+x1)/2}" y="{T+ph+62}" fill="{CH[ch][1]}" font-size="13" font-weight="700" text-anchor="middle">{CH[ch][0]} · L{min(ids)}–L{max(ids)}</text>')
for v in range(0,maxm+1,3):
    y=T+ph-ph*v/maxm
    o.append(f'<line x1="{L}" y1="{y}" x2="{W-R}" y2="{y}" stroke="#1f333e"/>')
    o.append(f'<text x="{L-12}" y="{y+4}" fill="#5b7787" font-size="11" text-anchor="end">{v}</text>')
pts=[]
for i,(lid,ch,m,t,name) in enumerate(LEVELS):
    x=L+i*bw+bw*0.18; w=bw*0.64; h=ph*m/maxm
    o.append(f'<rect x="{x:.1f}" y="{T+ph-h:.1f}" width="{w:.1f}" height="{h:.1f}" rx="3" fill="{CH[ch][1]}" opacity="0.5"/>')
    o.append(f'<text x="{x+w/2:.1f}" y="{T+ph-h-8:.1f}" fill="{CH[ch][1]}" font-size="11" text-anchor="middle">{m}</text>')
    o.append(f'<text x="{x+w/2:.1f}" y="{T+ph+18:.1f}" fill="#7f97a6" font-size="11" text-anchor="middle">L{lid}</text>')
    o.append(f'<text x="{x+w/2:.1f}" y="{T+ph+34:.1f}" fill="#5b7787" font-size="9.5" text-anchor="middle">{name}</text>')
    pts.append((x+w/2, T+ph-ph*t/(maxm*1.5)))
o.append('<polyline points="'+' '.join(f'{a:.1f},{b:.1f}' for a,b in pts)+'" fill="none" stroke="#e8b55a" stroke-width="2.5" opacity="0.9"/>')
for a,b in pts: o.append(f'<circle cx="{a:.1f}" cy="{b:.1f}" r="3" fill="#e8b55a"/>')
tot=sum(m for _,_,m,_,_ in LEVELS)
o.append(f'<text x="{L}" y="{H-46}" fill="#e8b55a" font-size="14">合计 {tot} 分钟（≈ {tot/60:.1f} 小时）· 一维 4 关 10 分钟教会"屏幕会搬家"，二维 8 关 40 分钟是主菜，三维 8 关 74 分钟收尾</text>')
o.append(f'<text x="{L}" y="{H-22}" fill="#5b7787" font-size="12">曲线在 L13 进入三阶时有一次小回落（重新学"多一种转法"），之后再一路向上 —— 这是难度设计里最容易被忽略的一点。</text>')
o.append('</svg>')
open('/tmp/curve.svg','w').write('\n'.join(o))
print('ok', tot)
