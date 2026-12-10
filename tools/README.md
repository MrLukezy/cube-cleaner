# tools/ — 关卡展开图 / 设计文档生成

```bash
# 1) 从运行中的游戏里导出这一关的数据（需要本地 http 服务 + playwright）
python3 -m http.server 8933 --bind 127.0.0.1 &
python3 tools/dump_level.py            # → /tmp/level.json

# 2) 生成展开图（SVG → PNG）与逐块解析数据
python3 tools/level_map.py             # → /tmp/unfold.svg  /tmp/rows.json
#    再用 Playwright 把 SVG 截成 PNG（或用浏览器打开 /tmp/unfold.svg 截图）

# 3) 生成设计文档 markdown
python3 tools/level_doc.py             # → /tmp/design/cube-cleaner/cube-cleaner-level.md
```

改关卡后重跑一遍，展开图和文档里的表格就会跟着更新。
