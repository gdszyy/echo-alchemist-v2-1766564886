# Part C — 战斗 HUD / 子弹图鉴卡 / 魂系 Boss 血条 / 预警 / 打击时序 质感诊断

> 分片审计员：`@audit-hud-bulletcard`（只读取证，未修改 `src/` 任何文件）
> 取证源码：`src/ui/hud.js`（3481 行）、`src/ui/bullet_card.js`（1848 行）、`src/ui/truth_book_formatter.js`（307 行）、`src/ui/boss_souls_bar.js`（293 行）、`src/effects/particles.js`（5380 行，定点抽取）、`src/audio.js`（3701 行）
> 取证方式：按行分段读取 + `Select-String` 定位；所有数值/字段/行号均来自真实代码，未臆测。
> 评分口径：1 = 破坏体验；2 = 成立但明显缺件；3 = 可用但有系统性缺陷；4 = 达标，仅余细节；5 = 可直接对标商业品质。

---

## 0. 一句话结论

这套 UI 的**信息架构是合格的，质感是割裂的，打击反馈是结构缺失的**。

- 弹药滑轨（`hud_renderAmmoQueue`）是全项目最成熟的一处界面，有签名缓存、30fps 独立 rAF、`prefers-reduced-motion` 降级、长按/右键/拖拽三态手势区分——工程完成度 4 分；
- 但从**子弹卡（8.5–11px 五级字号同压）→ 真理之书（12px 正文 + 单条目 20+ 个彩色数字）→ Boss 血条（7px 高、10 个 Boss 里 8 个只有 1 条刻度）**这一整条「读懂数值」的链路，每换一层就掉一次清晰度；
- 真正的硬伤在**E（打击时序）**：命中路径上**没有 hitstop、普通直击没有任何屏幕级反馈、暴击的屏幕反馈反而弱于弹射/穿透**，且被粒子预算门控静默吞掉。这是"打得没手感"的结构性原因，不靠加特效解决。

---

## A. 战斗 HUD 弹药滑轨卡片（黄铜机械供弹机构）

### A.1 它到底传达了什么

| 玩法信息 | 实现证据（文件:行） | 传达方式 | 是否可一眼读出 |
|---|---|---|---|
| 主膛当前弹（当前这一发）| `hud.js:2807` `queue[0]` → `.cmd-breech-hit`（**完全透明热区**，`hud.js:253-265` background/border/color 全 transparent）| **不画卡片**，只靠 Canvas 炮台里的弹珠实体（弹珠由 `_drawCombatDockMarbleFrame` `hud.js:471-543` 以 104px 缓冲绘制）| ⚠️ 需要玩家先建立"炮膛里的球 = 当前弹"的认知；无任何文字锚点 |
| 候补 1 / 候补 2 | `hud.js:75` `COMBAT_DOCK_RESERVE_INDICES = [1,2]`，`hud.js:2804/2830` | 左右对称双槽，`grid-template-columns: minmax(0,1fr) minmax(46px,58px) minmax(0,1fr)`（`hud.js:248`）| ✅ 位置即语义 |
| 这颗弹会连射几下 | `computeCannonLcdShotCount`（`src/pixel/emplacement.js`）= `1 + getExtraMulticast()`；LCD `.cmd-lcd-counter` 显示 `01/03/05` + 单位字 `连`（`hud.js:2706-2716`，11px `ui-monospace` #5eead4 底 #051011 描边 #7a5c22，`hud.js:282-296`）| 复古七段液晶 | ⚠️ **语义撞车**：玩家第一反应读成"还剩 3 颗"，实际是"这一颗会连射 3 下" |
| 弹药强度 | 3 个 ≤13px 纯 ICON 指示灯（`hud.js:2666` 过滤掉 multicast 与 +more，`hud.js:2719-2745`，`border: var(--led-color)`）| 颜色 + 图标 | ⚠️ 13px 内塞 10px 位图 icon（`hud.js:325-331`），只有"有/无"，没有"多少" |
| 队列还剩几颗 | `extraCount = queue.length - 3` → `.cmd-slot-extra` 文本 `+N`（`hud.js:2755-2760`），`title="队列中共有 N 颗弹珠"` | 一个 `+N` 角标挂在右槽 | ❌ **只有 N>0 时出现**；N≤0 时玩家无任何"余弹耗尽"的显式读数 |
| 弹药稀有度/阶位 | `slotEl.dataset.marbleTier = resolveMarbleTier(recipe)`（`hud.js:2674`）| 只进 dataset，**无可见样式** | ❌ 稀有度在此界面不可见 |
| 换弹机械动作 | `MECH_SWAP_DURATION_MS`，`@keyframes cmd-mech-slot-kick` 260ms `cubic-bezier(0.22,1,0.36,1)` 位移 −5px/scale 0.95/边框闪 #fef08a（`hud.js:349-357`），齿轮 120° 联动 | 位移 + 边框闪 + LCD flash | ✅ 这是全 HUD 最好的手感细节 |

### A.2 清晰度 / 辨识度

- **优点（真实存在，不是客套）**：`_buildCombatDockQueueSignature`（`hud.js:545-563`）把 damage/multicast/六元素/pierce/bounce/scatter/laser/overcharge/echo/wind/剑/棱镜/套娃/熔阶/精炼等级全部纳入签名，只有弹种真变了才重建 DOM——这不是"看起来高级"，是解决了 60fps 下 HUD 抖字的问题。动画循环单独限流 32ms（`hud.js:2886`）、`prefers-reduced-motion` 直接停帧（`hud.js:2873-2878`），可访问性做得比大多数商业手游认真。
- **手势分层是这套 UI 的隐形资产**：长按 360ms 开详情（`hud.js:76`）、拖拽 ≥8px 立即取消长按（`hud.js:405`，与瞄准阈值同源）、右键同效（`hud.js:421-426`）。轻点换弹不会误触详情。
- **主要缺陷：四套弹药 UI 并存。** 同一份 `ammoQueue` 被四条路径各渲染一次：
  1. `hud_renderAmmoQueue`（`hud.js:2568`）→ `#combat-marble-dock` 机械供弹座；
  2. `ui_renderRecipeHUD`（`hud.js:1343-1483`）→ `#recipe-hud-container`「换弹 / 形状名 / 伤害数字 / 队列条 / 队列已空 / 无后续」；
  3. `ui_renderMobileCombatDock`（`hud.js:2145-2331`）→ `#mobile-combat-dock`，用 3 张 `renderBulletCardHtml` 完整卡（`hud.js:2172-2184`）；
  4. `ui_updateAmmoUI`（`hud.js:2913-2984`）→ `#current-ammo-render` / `#next-ammo-render` / `#current-bullet-stats` 的 `combat-star-hud-card`。

  四套里至少两套会在同一屏出现（1 与 3 都从 combat 阶段挂载）。**这是"信息太多但都不确定"的最大来源**——玩家看到的主膛有卡片版、炮膛版、气泡版三种长相。

### A.3 风格契合度（暗黑炼金 / 16-bit Gothic Pixel）

| 项 | 实际值 | 判定 |
|---|---|---|
| 底盘 | `height: 90px`（>721px 时 100px），`background: transparent`、`border: none`（`hud.js:220-233`） | ✅ 让位给 Canvas 炮台，克制得当 |
| 材质 | 黄铜 `#d4a644` / 铜轨 `#9c7a3c` / 液晶底 `#051011` / 数字 `#5eead4` | ✅ 与 `pixel_palette` 的 brass/teal ramp 同族 |
| 圆角 | LCD `border-radius` 未设（直角）；但 `.cmd-attr-led` 13px 直角；**卡片路径** `border-radius: 8px`（`plinko_fusion.css:28-45`） | ⚠️ 机械件是直角，卡片件是 8px/4px/50% 圆角 → 同一屏两种几何语言 |
| 字体 | 机械件 `ui-monospace, 'Consolas', monospace`（`hud.js:291`）；弹卡 `.vbc-card` 用 `'Microsoft YaHei', system-ui`（`plinko_fusion.css:45`）；弹珠卡内 SVG 星条无字 | ❌ **像素主题里出现了系统雅黑**，且是弹卡主字体 |
| 发光 | Canvas 弹珠有 `pulse = 0.85 + 0.15*sin(...)` 呼吸晕（`hud.js:487-495`），但 DOM 层无 `text-shadow` 以外的光 | ✅ Canvas 与 DOM 分工清楚 |

### A.4 质感评分：**4 / 5**

扣分点：
1. `+N` 是唯一的"余弹总量"读数，且 N≤0 时消失（`hud.js:2755`）；
2. LCD `03 连` 与"剩 3 发"语义撞车；
3. 主膛靠透明热区 + Canvas 实体承载，缺文字锚点，新玩家需要一次学习；
4. 四套弹药 UI 并存，主膛出现三种长相；
5. 稀有度只写进 `dataset.marbleTier`，没有视觉出口。

### A.5 可落地方案

**方案 A-1｜把"3 个槽"换成"一条弹链导轨"（解决余弹可数）**
- 结构：底部 90px 内改一条横向黄铜导轨，弹珠沿导轨自右向左步进，队头停在炮膛口。
- 余弹表达：导轨上画**固定的空槽凹坑**（不是 `+N`），最多 6 个，每个 `14×14px`、间距 `3px`、`background #0b0f16`、`inset 0 1px 0 #2a2016`、`1px solid #2a2016`；被占用的坑换成弹珠缩略图。超过 6 个时在第 6 个坑右下角叠 `+N`（9px `#e8cf8e`）。
- 效果：玩家数坑即知剩几发，不再依赖数字；`+N` 从"唯一读数"降级为"溢出提示"。

**方案 A-2｜连射数从"液晶数字"改为"膛线刻度"（解决语义撞车）**
- 删掉单位字 `连`（`hud.js:2713-2716`），改为弹珠正下方 `1–5` 个 `3×7px` 竖条：已填 `#fde047`、空槽 `#3a2a12`、间距 `1.5px`；>5 时第 5 条换成 `✕n` 角标（9px）。
- 理由：竖条天然读作"次数/格数"，不会读成"剩余"；且 3×7 像素条与 `16-bit` 语言一致，而 7 段液晶在 11px 下更像电子表。
- 同步：`is-multi` 由字号变色（`hud.js:297-300`）改为整块刻度条外发 1px `#d4a644` 光，避免"数字黄=多"与"数字青=少"需要记规则。

**方案 A-3｜用材质而不是位置区分主膛/候补（降低学习成本）**
- 主膛：外框 `1px solid #e8cf8e` + `box-shadow: 0 0 6px rgba(232,207,142,.28)` + 底部 2px 铜台座；候补：`1px solid #6b5632`、无台座、无光。
- 数值：主膛弹珠 `radius = baseR * 1.04`（现已有，`hud.js:531`），候补 `baseR * 0.92`。

**方案 A-4｜低弹量告警（补上"要空了"）**
- 当 `queue.length <= 2`：`.cmd-lcd-counter` 底由 `#051011` → `#2a0d0d`、字色 `#5eead4` → `#fca5a5`、边框 `#7a5c22` → `#8f2b2b`，并加 `120ms` 双跳 `opacity .55→1`（对应 `hud.js:297-304` 现有 `is-multi`/`is-empty` 两态之外新增第三态 `is-starved`）。

---

## B. 子弹图鉴卡 + 真理之书

### B.1 卡片传达了什么（`renderBulletCardHtml`，`bullet_card.js:771-864`）

| 层级 | 元素 | 真实尺寸（`plinko_fusion.css`） | 判定 |
|---|---|---|---|
| 第 1 层 | 左上角色标 `/ 熔阶 / 留弹` | `.vbc-role-tag` **8.5px**，`.vbc-tier` **8.5px** | 太小，且 8.5px 中文已接近笔画粘连 |
| 第 2 层 | 右上综合阶位 `S 3.4` | `.vbc-tier-pill` **8.5px** + `.vbc-tier-score` **8px** | ⚠️ 8px 小数分，实际不可读，只能当装饰 |
| 第 3 层 | 弹珠缩略图 | `.vbc-token-frame` **36px**（compact 34px，lg 48px），`image-rendering: auto`（`plinko_fusion.css:208-212`） | ⚠️ 34–38px 的复合弹珠（多元素琉璃核 + 5 档锻造环 + 世界锁光）在 34px 里必然糊；且 `auto` 插值破坏了像素锐度 |
| 第 4 层 | 弹名 | `.vbc-name` **11px / 800**，`nowrap + ellipsis` | ✅ 单行不换行是对的，但中文形态名（如"集束星雨"）在 138px 卡内会被截 |
| 第 5 层 | `伤8 ×2` | `.vbc-stats-inline` **10px**；`.vbc-stat-dmg` `#e6ebf0`、`.vbc-stat-multi` `#7dd3fc` 900 | ✅ 这是卡内最好读的一行 |
| 第 6 层 | 特殊/超凡角标 | `.vbc-special-tag` **9px** 900，`maxSpecials = compact?2:3`（`bullet_card.js:806`）| ⚠️ 3 个 9px 标签挤在 138px 内 |
| 第 7 层 | 三行星条 | `.vbc-star-row` 标签 **9.5px**；`.vbc-star-bar-svg` **78×14px**（compact **60×11px**），`viewBox 0 0 100 18` 内 5 颗星各占 20 单位 | ⚠️ 78px / 5 = **每星 15.6px**；compact 60px 时每星 12px |

**核心问题：五级字号（8 / 8.5 / 9 / 10 / 11px）+ 一条 14px 高的星条，全部压在同一条亮度带里。** 卡片在 `plinko_fusion.css:121-124` 的 `.vbc-rail` 内被固定为 `flex: 0 0 138px`，138×(约 92–104)px 的面积里要装 7 层信息 → 没有"主次"，只有"都在"。

**星级的连续化是双刃剑。** `scoreToExactStars`（`bullet_card.js:217-228`）把加权分映射成 0.0–5.0 的小数星，`renderStarBarSvg`（`:509-560`）用 clipPath + 分段 `rect` 填充，`fillPercent = exactStars/5*100`。技术上精确，但**视觉上无法分辨 3.0★ 与 3.4★**：78px 的条上 3.0 与 3.4 差 6.2px，且填充色在星与星之间是连续拼接的（`segs` 按比例切分，`bullet_card.js:518-527`），玩家看到的是"一条彩色进度条"而不是"3 颗星亮了 1 半"。

**缩略图表达力不足的根因**：`getAmmoTokenDataUrl(recipe, 34)`（`bullet_card.js:800`）把整套 `drawCompositeAmmo` 缩到 34px，而该引擎在同一处还画了 5 档锻造环 + 元素外环特效（`hud.js:466-469` 注释明确"统一单引擎"）。缩到 34px 后外环只剩 2–3px 宽 → 变成噪点。

### B.2 真理之书（`truth_book_formatter.js`）

| 机制 | 证据 | 效果 | 判定 |
|---|---|---|---|
| 长文切条目 | `splitRuleClauses`（`:132-166`）按 `。；！` 与 `①②③④`、`•`、`【】`、`Ⅰ阶` 切分，输出 `<ol class="tb-rule-list">` + 序号徽标（`:186-193`，18×18 `#2b210d`/`#a6823c`） | 消掉了"一大段密文" | ✅ 方向正确 |
| **短条目被吞并** | `:158-162` `if (clauses.length>0 && stripped.length < 10) 合并到上一条` | "穿透 +1。"（6 字）会被并进上一条，序号与语义错位 | ❌ 规则破坏 |
| **分组标签被剥离** | `stripDebugLeaks` 的 `:67` `.replace(/^\s*【[^】]+】\s*/g,'')` | 条目里"【核心机制】""【限制】"这类分组标题**被整段删掉**，8 条规则退化成无分组的 1..8 长列表 | ❌ 这是信息损失，不是降噪 |
| 数值染色 | `inferNumericTone`（`:92-102`）取数字前后 **14 字符窗口**匹配 `TONE_CONTEXT_RULES`（`:26-38`），命中即换色，未命中回落 `entry` 默认色 | 同一数字在不同句子里颜色不同 | ⚠️ **颜色语义不稳定**：`"火焰 +2 层，"` 里的 `2` 是橙，`"持续 2 回合"` 里的 `2` 落回默认金 |
| 数值高亮密度 | tokenRe（`:110`）含 `% 倍 × 层 阶 回合 发 枚 名 格 道 次 点 颗 锚 行 SP 碎片 护盾` 等 20+ 单位 | 一条 60 字规则常出现 4–8 个高亮 | ❌ 12px 正文（`.tb-rule-text` `:242-249`）里 4 种高饱和色（`#fb923c #67e8f9 #facc15 #4ade80`）并排，小字号下亮度几乎等价 |
| 面板几何 | `.tb-rule-item`：`background rgba(15,22,36,.88)`、`border 1px #263144`、无圆角、无边框 image | 直角 + 深蓝灰 | ✅ 这一步反而比弹卡更像素化 |
| 标签 chip | `systems.js:9130` `alch-chip is-gold text-[10px]`；选中态 `systems.js:9135-9143` 用 `border-amber-400 / bg-amber-950/40 / border-slate-700/60 / bg-slate-800/50` | **Tailwind 原生色板**（#fbbf24 / #451a03 / #1e293b）直接进场 | ❌ 与 `pixel_palette` 两套调色板并存，是最典型的"现代扁平 UI 破功处" |

### B.3 质感评分：**3 / 5**

扣分点：
1. 五级字号 8–11px 全压一条亮度带，卡内无主次；
2. 8px 的 `S 3.4` 小数分不可读；
3. 34–38px 缩略图 + `image-rendering: auto` 把复合弹珠的像素细节磨平；
4. `S/A` 阶位只差边框色 `#6b5632` vs `#323c4e`（`plinko_fusion.css:75-80`），暗背景上几乎不可辨；
5. 真理之书：`【分组】`被删、短条目被吞、颜色语义靠关键词窗口猜、单条目 4–8 个高饱和高亮；
6. 真理之书 chip 混用 Tailwind 色板。

加分点（应保留）：序号徽标体系、`splitRuleClauses` 的切分思路、`tb-num` 的下划线承色（`border-bottom: 1.5px solid currentColor`，`:256`）——这是个便宜且有效的"数字是数字"标记。

### B.4 可落地方案

**方案 B-1｜把 5 级字号收敛成 3 级（重建主次）**
- 主数值 `伤/×N`：**13px / 900**，`#f8fafc`（现 10px）；
- 维度星级：标签 **10px**、星条 **78×14 保留**；
- 属性 chip：**9px 单行，最多 3 个**（现 3 个 9px + `+more`）；
- 阶位印章：`14×14` 方块 + 单字母，**删掉 8px 小数分**，分值改放 `title`；S=`#e8cf8e` 描边 + `#241b0c` 内填，A=`#7d62a8`，B=`#4d7b9e`，C=`#4b5563`。
- 净效果：138px 卡内字号只有 9/10/13 三级，`伤8 ×2` 成为唯一"大数字"。

**方案 B-2｜星条从"连续进度"改为"五段离散发光块"**
- `width 78→66px`，每段 `12×12`、缝 `1.2px`（`66 = 5*12 + 4*1.5`）；未填段 `rgba(15,23,42,.72)` 内凹，已填段用属性纯色 + 顶部 `1px rgba(255,255,255,.34)` 高光；
- 半星改为"第 N 段填 40% 宽 + 其余 60% 半透 0.35"；
- 效果：3.0 与 3.4 的差别读作"第 4 块亮了一点"，而不是"这条 78px 里有 27px 变色"。

**方案 B-3｜缩略图按"关键识别特征"分级渲染，而不是整体缩放**
- 34px 以下（弹卡/供弹座）：只画 **核色 + 1 圈 1px 元素描边 + 1 个形态角标**，砍掉锻造环/世界锁光/外环特效（在 `getAmmoTokenDataUrl` 增 `detailLevel: 'icon'`）；
- 48px 以上（详情/解剖弹窗）：保留完整 `drawCompositeAmmo`；
- `.vbc-token-img` 的 `image-rendering: auto`（`plinko_fusion.css:212`）改 `pixelated`，否则 104px→34px 的双线性缩放会糊掉 1px 环。

**方案 B-4｜真理之书三处修正**
- `stripDebugLeaks` 不再删 `【...】`（`truth_book_formatter.js:67`），改为渲染成 `10px / 900 / #a6823c / letter-spacing .08em` 的分组小标题行（`<li class="tb-group">`，独占一行、无序号）；
- 短条目合并阈值 `10` 降到 **5**（`:158`），保留"穿透 +1。"这类有效条目；
- 数值着色改为 **条目级单色**：`resolveEntryDefaultTone(entry)` 定一个 tone，整条同色；只有显式 `【火】/【冰】` 前缀的子句才切色；并**每条最多 4 个高亮**，超出的第 5 个起降为 `#cbd5e1` 且不加底。

**方案 B-5｜把 Tailwind 色从真理之书里清出去**
- `systems.js:9135-9143` 的 `border-amber-400 / bg-amber-950/40 / bg-slate-800/50` → `#b58d3e` / `#2b2211` / `#171c26`；
- chip 统一 `1px` 直角（`border-radius: 0`），与 `.tb-rule-item` 的直角一致。

---

## C. 魂系 Boss 血条（`boss_souls_bar.js`）

### C.1 结构与实测数值

| 元素 | 数值 / 证据 | 魂系标准对照 | 判定 |
|---|---|---|---|
| 容器 | `top: 25px; left: 50%; width: min(92%, 376px); z-index: 42; pointer-events: none`（`:25-42`）| Souls 血条贴屏幕底部或顶端居中、极宽 | ⚠️ 375 宽下 = **345×约 26px**；`top:25px` 与像素顶栏（`src/pixel/hud_combat.js:194-195` 画 `R2/20`）**可能垂直重叠**，需实机确认 |
| Boss 名 | `.bsb-name` **11px / 900**、`#f5e6c8`、`letter-spacing .04em`、`nowrap + ellipsis`（`:53-64`），无 `title`（`:276` 只 `textContent = bossName`）| Souls 用大号衬线/黑体，名字本身是仪式 | ❌ 11px 偏小；长名被省略号截断且**没有 title 兜底** |
| 副信息 | `.bsb-meta` **9.5px / 800**，内含 `intentLabel` + `123/450`（`:65-86`、`:277-281`）| Souls 不显示数字血，但本作显示 → 属"可接受折中" | ⚠️ `⚔️蓄势·👣3回` 在 9.5px 里塞了 图标+动作名+移动倒计时 **3 个概念** |
| 主血条 | `.bsb-track-wrap` **height 7px**、`border 1.5px #9c7a3c`、`bg #14090c`（`:87-95`）| Souls 约 8–12px | ⚠️ 7px 是下限，且 1.5px 描边吃掉 3px 内高 → 实际填充只有 4px |
| 延迟条（trail）| `linear-gradient(90deg,#b45309,#f59e0b)`，`transition: width .45s cubic-bezier(.22,1,.36,1)`（`:109-115`）| Souls：白色条**先停住约 300–500ms，再快速坠下** | ❌ **没有停留段**。引擎侧 `delayedHp = lerp(delayedHp, displayHp, 0.25)`（`enemy.js:1740`）从第一帧就开始追，DOM 又叠 `.45s` CSS 平滑 → 双重平滑，读起来是"慢慢渗出"而不是"这一刀砍掉了多少" |
| 主条 | `linear-gradient(180deg,#ef4444,#b91c1c 58%,#7f1d1d)`，`transition: width .12s linear`（`:116-123`）| ✅ 红条 + 顶高光是标准做法 | ✅ |
| 狂暴换色 | `.is-enraged` → `#fb923c → #dc2626 → #7f1d1d`（`:124-126`），条件 `boss.berserked || hp/maxHp < bossEnrageHpRatio(0.2)`（`:236-237`）| ✅ 有阶段视觉 | ✅ 但只换主条颜色，界面无任何"进入狂暴"的一次性演出（无闪光、无音效钩子在此文件） |
| 分段刻度 | `getPhaseNotchPcts`：`arche → [20,30,65]`、`custos → [20,50]`、**其余全部 `[20]`**（`:196-200`）；`.bsb-notch` **1px** `rgba(253,230,138,.65)`（`:127-134`）| Souls 无分段，但本作有"阶段/狂暴/破绽"系统，分段是必要信息载体 | ❌ **10 个 Boss 里 8 个只有 1 条刻度**（就是狂暴线），分段功能形同虚设 |
| 副条 | 护盾 `#38bdf8→#c084fc`、破绽 `#ca8a04→#facc15`，**height 3px**、`border 1px rgba(51,65,85,.7)`（`:135-156`）| 无 Souls 对照，是本作自创 | ⚠️ 3px + 1px 描边 → 只剩 1px 可见填充；两条副条并排各占一半宽，语义（哪条是盾、哪条是破绽）**完全无标签** |
| 端饰 | `.bsb-cap-left/right` `5×5` `#efc75a` `rotate(45deg)` + `1px #05060b`（`:96-108`）| ✅ 这是全场最"魂"的一笔 | ✅ 保留 |
| 刷新策略 | `_lastSig` 脏检查，签名含 `bossType|ceil(hp)|ceil(maxHp)|round(trailPct)|round(shieldPct)|round(vulnPct)|intentLabel|enraged`（`:256-260`）| ✅ 工程正确 | ✅ |

### C.2 "是否达魂系标准"

**结构上达标，演出上不达标。**

达标的部分：鲜红主条 + 琥珀延迟条 + 端饰菱形 + 阶段 notch + 狂暴换色 + 护盾/破绽副条，六件套齐全；`pointer-events: none` 不抢操作；签名缓存不会 60fps 重写 DOM。

不达标的三点，按严重程度：
1. **延迟条没有"停留-急坠"**。魂系延迟条的全部信息量在于"这一击之后还剩多少"这个差值被**冻结**了 300–500ms 给玩家看清；现在第 1 帧就开始追，差值永远看不清。
2. **分段太稀**。8/10 个 Boss 只有 20% 一条线 → 玩家无法从血条读出"还有几个阶段/还要打几成"。
3. **血条对"挨打"零反应**。文件内无任何受击态：没有 hit 闪光 class、没有数值弹出、没有条体抖动；`fill` 只做 `.12s` 宽度过渡。魂系的"打在铁上"有一半来自血条那一下白闪。

### C.3 质感评分：**3 / 5**

扣分点：7px 条高 + 3px 副条过薄；trail 无双段；notch 稀；Boss 名 11px ellipsis 无 title；两条副条无语义标签；无受击反馈态；`top:25px` 与顶栏可能重叠。

### C.4 可落地方案

**方案 C-1｜延迟条改"两段式"（最高优先）**
- 替换 `.bsb-trail` 的 `transition`（`boss_souls_bar.js:113`）为 `transition: width 90ms cubic-bezier(.4,0,1,1) 180ms;`（`delay 180ms` = 停留段，`90ms` 急坠）；
- 同时给 `.bsb-fill` 加 `hit` 态：命中后 1 帧 `filter: brightness(1.65)` + `transform: scaleY(1.18)`，然后 80ms 回落（新增 `.is-hit`，由 `hpPct` 变化触发，可直接复用 `_lastSig` 里已有的 `ceil(hp)` 比较）；
- 引擎侧（可选）：把 `enemy.js:1740` 的 `lerp 0.25` 降到 `0.14`，避免引擎+CSS 双重平滑把差值磨掉。

**方案 C-2｜分段从"1 条"扩到"4 段 + 阶段锚"**
- 固定画 25/50/75 三条 **1px `rgba(5,6,11,.85)`** 细槽（只作为"还要打几成"的刻度，不承担阶段语义）；
- 真正的事件线（现有 `getPhaseNotchPcts`）保留但升级：`2px` 宽、`#efc75a`，并在 notch 顶端加一个 `3×3` 菱形尖（复用 `.bsb-cap` 的 `rotate(45deg)` 样式）；
- 效果：玩家看"还有几格"，同时看"下一次质变在哪"。

**方案 C-3｜Boss 名排版升级**
- `font-size: 11px → 13px`、`letter-spacing .06em`、`line-height 1.1`，颜色 `#f5e6c8` 不变；名左侧加 **12×12** 的阶位小方块（`boss_souls_bar.js:265` 已有 `el.dataset.bossType`，可按 10 个 Boss 各给一个 2 色块）；
- 必须给 `nameEl.title = bossName` 兜底（`:276`），否则 `text-overflow: ellipsis` 后会永久丢信息。

**方案 C-4｜副条加"半个字的标签"**
- 3px → **4px**，并在两条副条**左端各压一个 6×6 像素图标**（盾 = `#38bdf8` 方块描边，破绽 = `#facc15` 三角），图标外不加背景、直接叠在 track 左端 `2px` 处；
- 理由：现在两条 3px 蓝紫/黄条在 345px 宽里几乎分不出语义，加图标成本最低。

---

## D. Boss 技能纯视觉预警（缺件最严重的一项）

### D.1 现在到底有什么

| 信号 | 证据 | 具体值 | 是否足够 |
|---|---|---|---|
| **头顶意图面板** | `enemy.js:8838-8945`（`actionPhase === 'telegraphing' && actionIcon`）| `roundRect` 圆角 **12px**（`config.js:1723 telegraphPanelRadius: 12`，代码兜底值 11）、面板高 **48px**、宽 clamp **108–156px**、图标 **24–28px**、标签 **12px `bold sans-serif`**（超宽自动缩到 9px，`:8864-8867`）、`telegraphYOffset: 42`（`config.js:1726`）| ⚠️ 信息量够（图标+名称+4 格严重度），但字号与字体是非像素 `sans-serif`，圆角 11px 与像素语言冲突；面板**悬在 Boss 头顶上方 42px**，会遮住 Boss 上半身 |
| **倒计时环** | 同处 `:8906-8915`，`lineWidth 3.5`，从 `-π/2` 扫 `2π*(1-_progress)` | 与 `telegraphTimer / telegraphDuration` 同步 | ✅ 这是唯一真正的"倒计时"，但只在外圈 18.5px 半径上 |
| **严重度刻度** | `:8934-8940`，4 段 tick，`≥ i` 填 `_edgeColor` | 4 档 | ⚠️ 4 段无文字说明档位含义 |
| **脉冲缩放** | `_pulse = 0.5 + sin((1-_progress)*π*8)*0.5`，`_scale = 1 + _pulse*0.045 + _severity*0.012`（`:8849`、`:8869`）| 最多 ±4.5% | ⚠️ 4.5% 缩放在 375px 屏上 ≈ 2px，几乎看不见 |
| **本体边框闪** | `src/pixel/boss_mechanism_vfx.js:40-47`：`actionPhase==='telegraphing'` 时 `strokeRect(bx-3, by-3, w+6, h+6)`，**lineWidth 1↔2 每 90ms 交替**，色 = `telegraphIntent.color` | 1px 差 | ⚠️ 1px→2px 的对比在暗底上极弱；且**只描本体**，不指示任何空间范围 |
| **本体抖动** | `enemy.js:1597-1601` 预警期震动 + `config.js:1727 telegraphShake: 2.5` | 2.5px | ⚠️ 与"受击抖动"共用通道，玩家分不清是"要动手"还是"被打" |
| **血条内文字** | `boss_souls_bar.js:252-254` `actIcon + actName` + `moveTag` → `⚔️蓄势·👣3回` | 9.5px | ⚠️ 有动作名，但**没有"还剩几回合/几秒"** —— `moveTag` 说的是"移动倒计时"，不是蓄力剩余 |
| **音效预警** | `enemy.js:4278-4279` → `audio.playBossTelegraphCue(bossType, intent.key)`（`audio.js:3313-3400`）：`146.83Hz` sine 0.56s + `2.76×`(=405Hz) 三角泛音 + `triggerMicroDuck(0.64, 320ms)`，并按 `volley/buff/其他` 三类分音色 | 0.56s 青铜钟 | ✅ 音频层做得比视觉层好得多（这是全项目最被低估的一处） |
| **预警时长** | `config.js:1722 telegraphDuration: 48` | **48 帧 ≈ 0.8s @60fps** | ❌ 0.8s 内要完成"看到图标 → 认出机制 → 判断落点 → 做出反应"，对"无字纯视觉"是不可能的 |

### D.2 缺什么（逐条点名）

1. **完全没有空间预警**。全仓检索 `预警/groundMark/warnRing` 后确认：Boss 技能没有地面格、没有落点标记、没有行列高亮、没有 AoE 半径预画。玩家只能靠"图标 + 声音"推断"这次打哪里"。**这是 D 项的根本缺口。**
2. **颜色是唯一编码**。`telCol = telegraphIntent.color`，本体边框、面板描边、倒计时环、严重度 tick 全部同一色相 → 色弱玩家完全失去辨识；`severity` 只改线宽（`1.5 + severity*0.3`）和 tick 数，不改形状。
3. **预警时长不足**，且没有"分拍"结构（Souls/动作游戏的预警通常是 2–3 个可数节拍）。
4. **无"这一招会造成什么"的预告**：面板只有动作名（`intent.label`），没有"伤害量级/是否破盾/是否会击退防线"。
5. **无 legend / 无复看**：48 帧过期后，玩家只能从血条 9.5px 的 `actName` 里看到残留名，图标与严重度全丢。
6. **面板遮挡本体**：`telegraphYOffset: 42` + 面板高 48 → 面板下沿紧贴 Boss 头顶，Boss 头顶的破绽裂纹（`boss_mechanism_vfx.js:65-71`）被压住。

### D.3 质感评分：**2 / 5**

（音效层单独可给 4 分，但这一项考的是"纯视觉预警"，视觉层只有一次脉冲描边 + 一个悬浮卡。）

### D.4 可落地方案

**方案 D-1｜加地面/落点预指示（补上最关键的缺件）**
- 位置：`src/pixel/boss_mechanism_vfx.js` 的 `telegraphing` 分支（现 `:40-47`），在描边之外增加一层"投射层"。
- 形状：以 `intent.key` 分 3 类，**用形状而非颜色区分**：
  - 齐射/弹幕（`/volley|barrage|spit|crossfire|decree/`，音效里已有同一正则 `audio.js:3350`）→ 在 Boss 前方按行画 **3 个 4×4 像素目标格**，横排、间距 6px；
  - 牵引/召唤 → **向心 8 箭头**（每个 3×3 px，`pxLine` 长 5px）；
  - 增益/治疗 → **同心双环**（`r=8, r=14`，1px 点划）。
- 时序：`alpha = 0.10 + 0.16 * (1 - _progress)`，外加 `Math.floor(tick/90)&1` 的 1px 边框闪（与现有本体描边同相，视觉上"锁在一起"）。
- 颜色：仍取 `intent.color`，但因为形状已编码，色弱不丢信息。

**方案 D-2｜预警时长 48 → 90 帧，并给出 3 个可数节拍**
- `config.js:1722 telegraphDuration` 改 **90**（≈1.5s）；
- 把倒计时从"一圈连续环"改成 **3 段弧**（每段 120°，段间留 8° 缺口）：`_progress` 每过 1/3 熄一段，每熄一段配一次 `playSafeToneLayer` 的 60ms 短 tick（`audio.js` 已有 `_playSafeToneLayer` 可复用）；
- 同步在血条 `bsb-meta` 里把 `intentLabel` 换成 `⚔️ 蓄力 2/3`（把 `telegraphTimer` 折算成 0–3 段），让"还剩几拍"在屏幕顶部也能读到。

**方案 D-3｜把头顶面板改成像素直角件并让位给本体**
- `roundRect` 半径 11/12 → **0**，四角各加 `3×3` `#e8cf8e` 铆钉；
- 字体 `bold ${size}px sans-serif`（`:8859`、`:8928`）→ `PIXEL_FONT_FAMILY`；
- `telegraphYOffset: 42 → 54`，面板高 `48 → 40`，图标 `24 → 20`，腾出的 4px 用于把动作名从 12px 提到 **13px**（现在为了塞进 108–156px 会缩到 9px，`:8864-8867`）；
- 面板描边 `1.5+severity*0.3` 改成 `2px` 固定 + 右上角 `severity` 个 `3×3` 实心方块（形状码冗余）。

**方案 D-4｜把"这一招会不会破防线"显式化**
- 在面板底边加一条 `2px` 的**危险条**：`intent.severity === 4` 时渲 `#f87171` 满条 + `8px` 三角警告符；`severity <= 2` 时不画。让"要不要现在就交格挡/技能"有一个不看数字的判断依据。

---

## E. 打击特效与音效的时序耦合（"打得没手感"的根因）

### E.1 命中链路实测（`combat_system.js`，同一帧内顺序）

| 序 | 动作 | 位置 | 参数 |
|---|---|---|---|
| 1 | CRT 色差 | `combat_system.js:6830` `combat_triggerChromaticAberration(actualDmg)` | 按伤害量，`damage_calc.js:1349` |
| 2 | 屏幕震动（**仅弹射/穿透**）| `:6833-6845` | bounce `(3+dmgRatio*9)*0.6` = **1.8–7.2px**；pierce `(1.5+dmgRatio*3.5)*0.6` = **0.9–3px** / 6–14 帧；**门禁 `!killed`** |
| 3 | 伤害数字 | `:6857` `spawn_createFloatingText(hitX, damageY, '-'+dmg, ...)` | 普通 **13px**，暴击 **18px** `#FF3333`，`damageY = hitY - (isCrit?10:0)` |
| 4 | 状态标签 | `:6861` `hitFeedback.text`（`combat_system.js:5931-5932` 暴击 → 「暴击」`#ff4444` 16px）| 叠在数字上方 24/36px |
| 5 | 暴击粒子 | `:6865-6873` `for i<12`，`#FFD700` / `#FF4444` 交替，各 1 个 `'spark'` | 12 个，速度 `2–7`（`particles.js:115-119`：`2 + rand*5`） |
| 6 | 敌人抖动 | `:6872` `enemy.hitTimer = 28` → 最大 **14px**（普通 5px）| |
| 7 | 音效 | `:6874` `audio.playEnemyHit(hitType, {isCrit})` | `audio.js:1220-1296`，`attack 0.002–0.008s`，`cooldown 40–42ms`，暴击仅 `volume ×1.18` + `subPunch 112Hz` + `priority:'high'` |
| 8 | 击杀分支 | `:7105` `triggerScreenShake(Math.min(killShake, 40))` | 只在击杀时 |

**没有的东西（全仓检索 `hitStop/hitstop` 无命中）**：
- **无 hitstop / 帧冻结**。命中的"重量"完全靠粒子数量 + 敌人抖动撑，世界时间不减速；
- **普通直击完全没有屏幕级反馈**（步骤 2 只在 bounce/pierce 分支）；也就是说：**暴击（重）没有震屏，弹射（轻）有 7.2px 震屏** —— 反馈强度与打击权重是反的；
- **音画同帧**，无 8–20ms 视觉优先偏移；WebAudio `attack 0.002s` 比粒子第 1 帧还早，主观上"先听到、后看到"；
- **元素差异只存在于音频**（`audio.js:1228-1233` foleyMap 4 条 + `:1274-1295` 4 个分支音色），视觉上 pyro/cryo/lightning/venom 命中的**命中点**长得一样，只有后续附着特效（`BurnEffect`/`ElectrocuteEffect`/`VenomEffect`/`IceWave`）不同，而这些是"命中之后 1–2 秒"才被看见的。

### E.2 粒子侧实测（`particles.js` + `spawn_system.js`）

| 特效 | 数量 | 寿命 | 尺寸 | 颜色 | 混合模式 | 震屏/闪光 |
|---|---|---|---|---|---|---|
| 普通命中 spark | `5 / 8 / 12`（low/med/high）+ overcharge `+4`（`spawn_system.js:2909`）| `decay 0.05–0.10` → **10–20 帧** | `1–3px` | 传入 `color` | `spark → 'lighter'`（`particles.js:215-217`）| 无 |
| 命中 shard | `0 / 2 / 4`（`spawn_system.js:2935`）| `decay .02–.04` → 25–50 帧 | `2–6px`，`scaleY 1.0–2.5` | `rgba(180,170,160,.8)` | `'lighter'` | 无 |
| 暴击 | **12 个 spark**（`combat_system.js:6867`）| 同 spark → **10–20 帧** | 1–3px | `#FFD700`/`#FF4444` | `lighter` | 敌人抖 14px；**无屏幕闪、无震屏、无 hitstop** |
| 火附着 `BurnEffect` | 火星池 4（`particles.js:2012`）+ 热光环 | 火星 `maxLife 0.8–1.2`，`decay .025` → 32–48 帧 | 火星 `2–4px` | `#fbbf24`/`#f97316`，光环 `#fb923c→#ef4444→#7f1d1d` | `'lighter'` | 无 |
| 雷附着 `ElectrocuteEffect` | 电弧池 5，重绘 120ms（`:2155-2162`）| 600ms | 锯齿 1px | 见渲染 | — | 无 |
| 毒附着 `VenomEffect` | `venom` 模式粒子上限 60/30/**0**（`config.js:1986`）| `decay .012–.02` → 50–83 帧 | 1.5–4px | `rgba(200,255,180)`→`rgba(74,222,128)` | `'screen'` | 无 |
| 死亡 normal | 4 裂纹 + 8 碎片（`particles.js:2725-2742`）| `decay .04` → **25 帧** | 碎片 2–4.5px | `#94a3b8`/`#cbd5e1` | — | 击杀震屏（`:7105`）|
| 死亡 elite | 5 裂纹 + 12 碎片 | `decay .024` → 42 帧 | 3–7px | `#c084fc`/`#e9d5ff` | — | 同上 |
| 死亡 boss | 18 灵魂 + 3 收缩环 + 虚空孔 | `decay .012` → **83 帧** | 环 `r=90/65/40` | `#fca5a5`/`#f87171`/`#fbbf24` | — | 同上 |

### E.3 结构性原因（这是本节要回答的问题）

> **"打得没手感"不是特效不够多，是"命中的那一瞬间"没有任何东西被暂停、被放大、被加重。**

1. **缺 hitstop。** 子弹以 4–8.5px/帧 飞出、敌人抖动 14px、数字弹出，但世界不减速 → 视觉上所有反馈都是"同时发生的流动"，没有"顿"。
2. **震屏权重反了。** 普通直击 0px、暴击 0px、弹射最多 7.2px、穿透 3px。玩家体感是"打弹射/穿透的时候最爽"，与"暴击是最重要的一击"完全相反。
3. **暴击被三处削弱。**
   - `:6871` 注释明确"移除黄色光圈冲击波，改为对敌人施加更大幅度的震动"——**唯一一次"屏幕级"强调被主动删掉了**，留下的是纯敌人局部抖动；
   - 音频只提 `volume ×1.18`（`audio.js:1223`）与 `112Hz subPunch 0.14`，音色不变（仍是 `enemyCore` 样本）；
   - 12 个 spark 寿命仅 10–20 帧，且方向是**全向随机**（`particles.js:111` `angle = rand*2π`），没有沿弹道方向的前冲锥 → 读不出"弹从哪来"。
4. **粒子预算会静默吞掉暴击。** `spawn_createParticle` 在 `counts.spark >= _budget.sparkLimit` 时直接 `return null`（`spawn_system.js:2379`），高画质 `sparkLimit = 100`（`config.js:1984`）、中画质 **50**、省电 **20**。清屏末期 12 个 spark 很可能**全部被丢**，玩家看到"暴击没火花"。同理 `venomLimit = 0`（省电）→ 毒系的全部视觉消失。
5. **音画同帧 + 音频 attack 极短。** `attack 0.002` 比粒子第 1 帧渲染还早一帧，主观顺序是"听见→看见"，而打击感依赖"看见→听见"的 10–20ms 跟随。
6. **元素命中在命中点无差异。** 4 种元素只在音频（`audio.js:1274-1295`）与"之后的附着层"上不同；命中帧的火花颜色由传入 `color` 决定，但 `spawn_createImpactBlast` 的 shard 是固定灰 `rgba(180,170,160,.8)`（`spawn_system.js:2939`）→ 4 种元素的命中碎片**完全一致**。

### E.4 质感评分：**2 / 5**

扣分点：无 hitstop；普通/暴击无屏幕级反馈且与弹射/穿透权重倒挂；暴击强调被移除；粒子预算可吞掉暴击；音画同帧无偏移；元素命中点在视觉上无差异。

### E.5 可落地方案（成本从低到高）

**方案 E-1｜补 3 帧 hitstop（性价比最高）**
- 触发：`actualDmg >= 6` 或 `isCrit`，且距上次 hitstop ≥ 2 帧（防连射把帧率锁死）。
- 时长：**32–48ms**（2–3 帧 @60fps）；实现可复用现有慢动作通道（`isSlowMotion` / `slowMotionTimer`，见 `combat_system.js:7077-7105`、`damage_calc.js:686-702`），把 `timeScale` 先置 0 再在 48ms 内 `0 → 1` 用 `easeOut` 回收。
- 效果：这一条单独就能把"打得没手感"解决一半，且不增加任何绘制成本。

**方案 E-2｜震屏按下"命中权重"单通道重排**
- `normal` 直击：`dmgRatio >= 0.04` → **1.2–2.5px / 6 帧**（现 0px）；
- `isCrit`：**4–6px / 10 帧** + 1 帧全屏白闪 `rgba(255,255,255,0.08)`（现 0px，且无闪）；
- `bounce`：由 `1.8–7.2px` **下调到 1.2–4px**；
- `pierce`：由 `0.9–3px` **下调到 0.8–2px**，但帧数 6–14 → 8–12（保持"细密"质感）；
- 改动集中在 `combat_system.js:6833-6845` 的分支，不新增系统。
- 原则：**屏幕上"重的东西只能有一个"**——暴击必须是全屏最重的那一下。

**方案 E-3｜音画 12ms 偏移 + 暴击独立音层**
- `combat_system.js:6874` 的 `audio.playEnemyHit(...)` 加 `{ ...opts, delay: 0.012 }`（`audio.js:1220` 已支持 `opts`，内部对 `_playSample` 有 `delay` 参数，见 `:1181` 用法）；
- 暴击在 `audio.js:1250-1259` 的 `isCrit` 分支里**再叠一层独立音色**：`triangle 1600Hz → 1100Hz, duration 0.036s, volume 0.05, filterType: 'bandpass', filterFreq: 2600`（金属 screech），而不是只把老音色音量乘 1.18。
- 效果：暴击"听起来是另一种事"，而不是"同一个声音大声一点"。

**方案 E-4｜命中点加"属性形状印记"（把元素差异搬到画面上）**
- 在 `combat_system.js:6874` 附近按 `hitType` 各画 1 个 `8×8` 印记，寿命 **14 帧**、`alpha 1 → 0`、**不受 spikeLimit 限制**（走独立轻量绘制，不占粒子预算）：
  - `pyro` 上宽三角 `#fb923c`；`cryo` 六边形 `#67e8f9`；`lightning` 2px 折线 `#facc15`；`venom` 3 个 3px 圆 `#4ade80`；`normal` 4px 十字 `#e2e8f0`。
- 同时把 `spawn_system.js:2939` 的 shard 固定灰改为按元素取色（`pyro → #fdba74` 等），否则 4 种元素的命中碎片永远一样。

**方案 E-5｜暴击特效走"预算豁免"**
- 在 `spawn_createParticle`（`spawn_system.js:2350-2401`）增加 `opts.bypassBudget`（仅 `isCrit` / 击杀 / Boss 阶段转换三处使用），并给豁免加硬上限（每次事件 ≤14 个，每帧全局豁免 ≤30 个），避免清屏末期"暴击静默"。
- 省电档至少保留 **3 个** spark + 1 次印记，`venomLimit: 0` 改为 **6**（现在是 0，毒系在省电档完全不可见）。

---

## F. 五项汇总

| 项 | 传达的玩法信息 | 清晰度 | 风格契合 | 评分 | 最大扣分点 |
|---|---|---|---|---|---|
| A 弹药滑轨卡片 | 当前/候补弹、连射数、属性灯、余弹 `+N` | 中高（连射/余弹语义撞车）| 中（机械件合格，卡片件雅黑+圆角）| **4/5** | 四套弹药 UI 并存；`+N` 是唯一余弹读数且会消失 |
| B 子弹图鉴卡 + 真理之书 | 三维星级、特殊形态、熔阶、规则条文 | 中低（5 级字号同压、8px 小数分）| 低（Tailwind 色板进场、`auto` 插值、8px 圆角）| **3/5** | 138px 内 7 层信息无主次；`【分组】`被删、短条目被吞 |
| C 魂系 Boss 血条 | HP/延迟差、阶段线、盾/破绽、意图 | 中（trail 无双段、notch 稀）| 中高（菱形端饰是加分项）| **3/5** | 延迟条无停留段；8/10 Boss 只有 1 条刻度；零受击反应 |
| D Boss 纯视觉预警 | 动作类型、严重度、倒计时 | 低（形状未编码、时长 0.8s）| 低（11px 圆角 + `sans-serif`）| **2/5** | **完全没有空间/落点预警**；颜色是唯一编码；48 帧不够读 |
| E 打击时序耦合 | 命中/暴击/元素/死亡的即时反馈 | 低 | — | **2/5** | 无 hitstop；震屏权重倒挂（弹射>暴击）；暴击强调被主动移除 |

**加权结论**：A 是资产（可作全项目的 UI 参考范式），B 是"密度换清晰度"的典型案例，C 有骨架缺演出，**D 与 E 是同一条因果链的两端**——D 缺"看得懂的危险"，E 缺"打得中的确认"，两者叠加就是"这游戏打起来没感觉、躲起来没依据"。

---

## 需主控结合实机截图多模态复核的项

以下判断只靠读码无法定论，需实机截图/录屏交叉确认。**建议每项注明所截帧。**

1. **【A / 高】弹药 UI 是否真的四套同屏。** 需要一张战斗常态截图，同时看到 `#combat-marble-dock`、`#recipe-hud-container`、`#mobile-combat-dock`、`#current-ammo-render` 四个容器的可见性。若 `#recipe-hud-container` 与 `#mobile-combat-dock` 至少两套同时可见 → A 项评分应下调到 3。
2. **【A / 高】`+N` 角标与 LCD `03 连` 在真机 375px 下的实际可读性。** 截一张 `queue.length = 6`、主膛 `multicast = 2` 的战斗帧，确认 11px LCD 与 9px `+N` 是否可辨、`▲` 导轨箭头是否与弹珠缩略图打架。
3. **【A / 中】主膛透明热区（`.cmd-breech-hit`，`hud.js:253-265`）是否会让新玩家找不到"点哪里看详情"。** 需要一张无 hover 的静态帧 + 一张长按 360ms 的中间帧（应出现按住进度条 `.cmd-hold-bar`）。
4. **【B / 高】弹卡在 138px 宽下的实际字形。** 截 `.vbc-rail` 中一张满信息卡（有多元素 + 1 个超凡 + `×3` 连射 + `+2` more），确认：8.5px 角色标/熔阶是否糊、`S 3.4` 的 8px 分值是否能读、三行星条是否被 `gap:2px` 挤到贴边。
5. **【B / 高】34px 缩略图是否已经糊到无法区分弹种。** 同屏并排截 4 张不同元素弹卡（火/冰/雷/纯物理），若缩略图不可区分 → 方案 B-3 从"建议"升级为"必须"。
6. **【B / 中】真理之书单条目实况密度。** 截一条"熔核/冰棺"这类多数字条目的完整详情屏，统计可见高亮数字个数与颜色数，验证"单条 4–8 个高饱和高亮"的读感。
7. **【C / 高】血条 `top:25px` 是否与像素顶栏重叠。** 截一张 Boss 在场 + 顶栏 `R14/20` + 皇冠倒计时的帧。若重叠 → C 项须先修位置再谈质感。
8. **【C / 高】延迟条是否"看得出被砍掉多少"。** 需要同一帧前后对比：命中前 1 帧、命中后 3 帧、命中后 18 帧（约 0.3s）三张。若三帧里琥珀条已经追得差不多 → 证实"无双段"。
9. **【C / 中】7px 主条 + 3px 副条在暗战场上的实际对比度。** 尤其暗色 Boss（`arche` 阶段底色）下红条是否"沉进背景"。
10. **【D / 高】Boss 预警的 48 帧是否够读。** 需要录屏（不是截图）：从 `actionPhase='telegraphing'` 起帧到执行帧，共 48 帧；让 3 个不同熟练度的人看一遍并复述"这是什么招、会打哪"。若复述不出空间信息 → 直接确认 D-1 缺口。
11. **【D / 高】头顶面板是否遮挡 Boss 本体。** 截一张 `telegraphYOffset:42` + 面板 48px 高的预警帧，确认 Boss 头顶的破绽裂纹（`boss_mechanism_vfx.js:65-71`）与面板是否互相压住。
12. **【D / 中】本体描边 1px↔2px / 90ms 的闪烁在实机上是否可见。** 截两张相邻 90ms 的帧对比；若肉眼不可分 → D-2/D-3 的形状码必须补。
13. **【E / 高】普通直击 vs 暴击 vs 弹射的体感排序。** 需要 3 段各 2 秒录屏（普通 / 暴击 / 弹射），由主控盲评"哪一段最重"。若"弹射最重" → 证实 E-2 的权重倒挂。
14. **【E / 高】清屏末期暴击是否真的没火花。** 截一张场上敌人数 ≥8 且元素特效满负荷时的暴击帧，确认 `spark >= 100` 门控是否吞掉了 12 个 spark。
15. **【E / 中】省电档（`sparkLimit:20 / venomLimit:0`）下的战斗可读性。** 若省电档是移动端默认，需确认"毒系完全不可见"是否可接受。
16. **【E / 中】音画是否真的"先声后画"。** 只有录屏能确认：逐帧标注声音对齐时刻与第一粒 spark 出现时刻，若声音早于画面 → 验证 12ms 偏移的必要性。

---

## 附：本片段给出的最高优先级三条

1. **E-1 补 3 帧 hitstop**（32–48ms，仅 `isCrit || actualDmg>=6`）——单条改动，收益最大，零绘制成本。
2. **D-1 加落点/空间预警**（`boss_mechanism_vfx.js` telegraphing 分支，形状编码 + alpha 0.10→0.26）——把"躲起来没依据"补上。
3. **A-1/A-3 统一弹药 UI 并让"还剩几发"可数**（弹链导轨 + 材质区分主次，同时下线 `#current-ammo-render` 与 `#recipe-hud-container` 两条冗余路径）——先做减法，再做质感。
