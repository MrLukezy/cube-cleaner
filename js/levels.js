/* levels.js — 20 关配置（三档维度：1×1×1 / 2×2×2 / 3×3×3）
   n        : 每边的方块数（1 / 2 / 3）
   sealed   : 整块封死（不能走进去）的屏数量，得在门口吸开
   slimes   : 史莱姆数量
   coins    : 金币数量（只是加分）
   budget   : 扭面预算（S 评级要求 ≤ 这个数）
   target   : S 评级的时间上限（秒）
   gears    : 本关可用装备
*/
(function (global) {
  'use strict';

  const L = [
    // ---- 第一章 · 一维 1×1×1（1 块 · 6 屏 · 12 边，没有层转）----
    { lv: 1,  n: 1, name: '单块',   sub: '1×1×1', slimes: 0, coins: 5, dust: 1, delay: 0, shortcuts: 3, teasers: 0, budget: 0,  target: 70,  gears: [] },
    { lv: 2,  n: 1, name: '吸尘',   sub: '1×1×1', slimes: 0, coins: 4, dust: 1, delay: 0, shortcuts: 2, teasers: 1, budget: 0,  target: 80,  gears: [] },
    { lv: 3,  n: 1, name: '绕棱',   sub: '1×1×1', slimes: 1, coins: 4, dust: 2, delay: 0, shortcuts: 2, teasers: 1, budget: 0,  target: 95,  gears: [] },
    { lv: 4,  n: 1, name: '霓虹',   sub: '1×1×1', slimes: 2, coins: 6, dust: 3, delay: 1, shortcuts: 1, teasers: 2, budget: 0,  target: 110, gears: ['long'] },

    // ---- 第二章 · 二维 2×2×2（8 块 · 24 屏 · 48 边 · 6 种层转）----
    { lv: 5,  n: 2, name: '立方',   sub: '2×2×2', slimes: 3, coins: 6, dust: 4, delay: 1, shortcuts: 4, teasers: 2, budget: 4,  target: 150, gears: [] },
    { lv: 6,  n: 2, name: '单边门', sub: '2×2×2', slimes: 4, coins: 6, dust: 5, delay: 1, shortcuts: 4, teasers: 3, budget: 5,  target: 180, gears: ['long'] },
    { lv: 7,  n: 2, name: '磁靴',   sub: '2×2×2', slimes: 4, coins: 7, dust: 6, delay: 2, shortcuts: 3, teasers: 3, budget: 6,  target: 200, gears: ['long', 'boots'] },
    { lv: 8,  n: 2, name: '贴纸',   sub: '2×2×2', slimes: 5, coins: 8, dust: 8, delay: 2, shortcuts: 3, teasers: 4, budget: 7,  target: 230, gears: ['boots', 'marker'] },
    { lv: 9,  n: 2, name: '六面',   sub: '2×2×2', slimes: 5, coins: 8, dust: 9, delay: 2, shortcuts: 2, teasers: 4, budget: 8,  target: 260, gears: ['marker', 'repair'] },
    { lv: 10, n: 2, name: '钥匙',   sub: '2×2×2', slimes: 6, coins: 9, dust: 10, delay: 3, shortcuts: 2, teasers: 5, budget: 9,  target: 280, locked: 1, gears: ['key', 'repair'] },
    { lv: 11, n: 2, name: '预演',   sub: '2×2×2', slimes: 6, coins: 9, dust: 12, delay: 3, shortcuts: 1, teasers: 6, budget: 10, target: 300, gears: ['marker', 'ghost'] },
    { lv: 12, n: 2, name: '巡逻',   sub: '2×2×2', slimes: 8, coins: 9, dust: 13, delay: 4, shortcuts: 1, teasers: 6, budget: 11, target: 320, gears: ['boots', 'slow'] },

    // ---- 第三章 · 三维 3×3×3（27 块 · 54 屏 · 108 边 · 9 种层转，含中层）----
    { lv: 13, n: 3, name: '三阶',   sub: '3×3×3', slimes: 6, coins: 10, dust: 14, delay: 4, shortcuts: 4, teasers: 4, budget: 10, target: 330, gears: ['long', 'repair'] },
    { lv: 14, n: 3, name: '中层',   sub: '3×3×3', slimes: 6, coins: 10, dust: 16, delay: 5, shortcuts: 3, teasers: 5, budget: 12, target: 360, gears: ['marker', 'boots'] },
    { lv: 15, n: 3, name: '54屏',   sub: '3×3×3', slimes: 7, coins: 12, dust: 18, delay: 5, shortcuts: 3, teasers: 6, budget: 13, target: 400, locked: 1, gears: ['marker', 'ghost'] },
    { lv: 16, n: 3, name: '拼图王', sub: '3×3×3', slimes: 8, coins: 12, dust: 20, delay: 6, shortcuts: 2, teasers: 6, budget: 14, target: 420, gears: ['boots', 'slow'] },
    { lv: 17, n: 3, name: '限时',   sub: '3×3×3', slimes: 7, coins: 10, dust: 22, delay: 6, shortcuts: 2, teasers: 7, budget: 15, target: 430, timed: 120, gears: ['slow', 'repair'] },
    { lv: 18, n: 3, name: '断电',   sub: '3×3×3', slimes: 6, coins: 10, dust: 26, delay: 7, shortcuts: 1, teasers: 8, budget: 16, target: 450, dark: true, gears: ['marker', 'repair'] },
    { lv: 19, n: 3, name: '分岔',   sub: '3×3×3', slimes: 8, coins: 14, dust: 30, delay: 8, shortcuts: 1, teasers: 8, budget: 17, target: 480, gears: ['boots', 'ghost'] },
    { lv: 20, n: 3, name: '总检',   sub: '3×3×3', slimes: 9, coins: 14, dust: 34, delay: 9, shortcuts: 0, teasers: 9, budget: 18, target: 520, gears: ['marker', 'boots', 'repair'] }
  ];

  const GEAR_INFO = {
    long:   { icon: '⟶', name: '长吸管',  tip: '吸尘不用站到门口' },
    boots:  { icon: '⇢', name: '磁力靴',  tip: '跨过一条没门的边（每关 2 次）' },
    marker: { icon: '◆', name: '标记贴纸', tip: '给脚下的屏上色' },
    ghost:  { icon: '◌', name: '幽灵预演', tip: '看扭这一层之后门会怎么对接' },
    key:    { icon: '⚿', name: '万能钥匙',  tip: '开掉一扇上锁的屏（每关 1 次）' },
    slow:   { icon: '⏱', name: '时间减速', tip: '史莱姆减速 10 秒（每关 1 次）' },
    repair: { icon: '✚', name: '维修包',  tip: '回 2 点血（每关 1 次）' }
  };

  global.LEVELS = L;
  global.GEAR_INFO = GEAR_INFO;
  global.levelById = function (lv) {
    return L.find(x => x.lv === lv) || L[0];
  };
})(window);
