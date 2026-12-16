# Part A — 工坊长桌 / 分馏仪演出 / 6 锤锻铁台 / 球体与能量球

> 分片审计员：@audit-workshop-anvil（议题 3 / UI·UX·VFX）。**只读取证，未修改 `src/` 任何文件。**
>
> 取证文件（全量通读）：`src/ui/workshop_hall_ui.js`(1651) · `src/ui/workshop_presentation.js`(269) · `src/render/marble_craft_renderer.js`(1623) · `src/ui/rune_anvil_ui.js`(2688)；为落实「时长/判定/粒子」数值，另按符号定位只读了 `src/combat/rune_forging.js`、`src/pixel/board_render.js`、`src/config.js`、`src/ui/gacha_ceremony.js` 的命中段落。

## 0. 三条贯穿性结论（四个界面项共用，先看这个）

| # | 结论 | 证据 |
|---|---|---|
| P1 | **「像素风」只存在于 PNG 精灵，Canvas 与 DOM 全部是连续渐变**。A/C/D 三处场景都用 `createLinearGradient` / `createRadialGradient` / `filter: drop-shadow` 绘制，没有一处受限调色板、没有一处 dither，所以「16-bit」只在 `prop_*.png`、`table_counter.png` 上成立。 | `workshop_hall_ui.js:699-721`、`rune_anvil_ui.js:730-735`、`marble_craft_renderer.js:1200-1421` |
| P2 | **emoji 是全项目最大的风格破点**。`⚗️🔥⚒️💎📦🕯️⚔️✦📖⚡✨🌟👑💥🔨🔒✅` 直接出现在标题、徽标、浮字、日志里，走的是系统彩色字形，与硬边 16-bit 描边完全不同材质。 | `workshop_hall_ui.js:1169,1187,1220,1229,1410,1422`；`rune_anvil_ui.js:1841,2305,2326,2337,2513,2530` |
| P3 | **CJK 字体没有像素化**：`font-family: var(--font-pixel, "Microsoft YaHei", "PingFang SC", sans-serif)`，`--font-pixel` 一旦缺省就落到系统雅黑并抗锯齿，所有中文都是圆润现代字形压在像素背景上。 | `workshop_hall_ui.js:112`、`rune_anvil_ui.js:174` |

---

## A. 工坊弧形长桌（`workshop_hall_ui.js`）

### A-1 向玩家传达了什么

| 信息 | 真实字段 / 文案 key | 行号 | 是否真的画出来了 |
|---|---|---|---|
| 三/四席设施的**名字** | `station.title`（'分馏研磨'/'熔炉合成'/'符文打造'/'神秘炼金商'） | 1170,1188,1221,1243 → 渲染 1394 | ✅ 11px `awh-card-title` |
| 每席**唯一数值** | `station.badge`：`'析出 ×3'` / `'狂热中'·'12槽倍率'` / `'赠1炉火'` / `'限时到访'` | 1172,1190,1223,1245 → 渲染 1395 | ✅ 但只有 **8.5px** |
| 熔炉 Fever 实时进度 | `readFeverSummary().label = '🔥 {n}/{threshold}'`，`PLINKO_FEVER_THRESHOLD` 默认 10 | 68-93 | ❌ **只在 badge 里退化成「狂热中」/「12槽倍率」两态** |
| 倍率区间 `×0~×4` | `chips:[{text:'×0~×4',tone:'is-jade'}]` | 1197 | ❌ 数据构造了，DOM 从不渲染 |
| 持有弹珠/符文/库存数 | `chips` 里 `⚗️ ×3`、`🧩 ×n`、`🔮 ×n`、`📦 ×n` | 1178-1180,1198,1230 | ❌ 同上，全丢 |
| 碎片余额/跳过奖励 | footer `💎 ${runFragments}`、`⚔️ 直接开战 +${skipReward}💎`；`calcWorkshopSkipFragmentReward = min(18, 6+floor(r/3)*2)` | 628-631, 1407,1410 | ✅ 11px |
| Boss 预告与破绽 | `bossBannerText`（`⚠️ 本回合首领 · 破绽：{vulnLabel}`） | 1364-1367 | ✅ 10.5px |

**关键事实：`station.subtitle`、`station.chips`、`merchantPortraitHtml`、`portraitSrc` 全部是死数据。** `cardsHtml` 只拼 `title` + `badge` 两个 span（`1381-1399`），`.awh-chip-row`/`.awh-chip`/`.awh-card-sub{display:none}`（`489-534`）是没人用的 CSS。也就是说——**玩家在长桌上做「去哪一站」这个一半决策时，唯一可见的数字是一个 8.5px 的徽标。** Fever 差多少、库存几颗、熔炉倍率区间，全要进去才知道。

### A-2 清晰度 / 辨识度

- **命中区**：无拖拽、无 polygon 热区。`grep drag` 只命中 `draggable="false"`（1390）。整张卡是一个 `<button>`，点击即 `chooseStation`（1511-1517），**没有选中态、没有二次确认**（`hallState.resolved` 一旦为 true 即关层，1462-1471）。误触代价 = 直接离开工坊。
- **悬停态不可用于触屏**：唯一的强化反馈是 `:hover { transform: translateY(-3px); filter: drop-shadow(0 0 8px …) }`（303-308, 366-368）。375×667 上没有 hover，等于这套反馈对主目标机型完全不存在。
- **席位几何有重叠**：left `1%+31%`=1–32%、center `50% w40%`=30–70%、right `1%+33%`=67–100%（313-346）。30–32% 与 67–70% 两段水平重叠，且 center 的 `z-index:2` 低于两侧 `z-index:3`，中心道具左右各约 7px 被压住无法点击。
- **焦点可见性**：注入的样式里没有任何 `:focus-visible` / `aria-pressed` 规则，键盘 Tab 到卡上时依赖浏览器默认轮廓（在 `border:none` 的按钮上极弱）。
- **同屏信息条数**：头部 3 行（章节/Boss/旁白）+ 3-4 席 + footer 2 键 = 9 个可读块。`awh-whisper-strip` 是纯内联样式（1429-1431，11px，无 CSS 类），是第四套字号。
- 对比度实测可用：`#fef3c7` on `#161c2c` ≈ **15.3:1**（AAA 无虞），问题不在对比度而在**字号与信息缺口**。

### A-3 风格契合度

| 维度 | 现状 | 判定 |
|---|---|---|
| 配色 | accent 四色 `#4a88b5`/`#3d9978`/`#d4a644`/`#a768dc`；chip 色 `#38bdf8 #4ec796 #c4a3d8`；跳过键 `linear-gradient(180deg,#1b4332,#0d2b1f)`（588） | ⚠️ 是 Tailwind 色阶（sky-400/emerald-300/slate）而不是 G3 受限 ramp |
| 描边/阴影 | `border:2px solid #6e5529` + `box-shadow: inset 1px 1px 0 #2d3547, inset -1px -1px 0 #07060c, 0 2px 0 #07060c`（170）、`8px 8px 0` 硬投影（160） | ✅ 这套「内亮外黑 + 硬投影」是本界面最像 16-bit 的地方 |
| 光晕 | `filter: drop-shadow(0 0 8px var(--awh-accent))`、`backdrop-filter: blur(2.5px)`（109, 367） | ❌ 高斯模糊 + 现代玻璃感，与硬边像素冲突 |
| 圆角 | `border-radius:0 !important`（127） | ✅ |
| 图标 | 全 emoji | ❌（见 P2） |

### A-4 质感评分：**3 / 5**

扣分点（逐条）：
1. −0.7　chips/subtitle 死数据 → 每席只剩 8.5px 一个数值，决策信息严重不足。
2. −0.4　`backdrop-filter: blur(2.5px)` + hover 高斯光晕，是全项目最现代的一处，直接破功。
3. −0.3　席位 z-index/宽度重叠，中心道具被压边。
4. −0.3　只有 hover 才有反馈，触屏无 hover；无选中态、无二次确认。
5. −0.3　emoji 图标材质不统一（P2）。

### A-5 可落地替代方案

**A-① 把 chips 真正渲染成「8-bit 方铭牌」，并降为 12px 硬边**
- 在 `.awh-prop-label` 内新增第二行 `.awh-stat-row`：`display:flex; gap:3px; height:18px;`
- 每站最多 2 个 chip，每个 `padding:0 4px; background:#0b0e18(0.92); border:1px solid #6e5529; box-shadow:0 1px 0 #07060c;` 文字 `font:900 12px/16px` 色 `#fef3c7`。
- 图标换成 **8×8 内联 SVG 方块图元**（不是 emoji）：弹珠=同心双圆 1px；符文=菱形；碎片=四角切方形；Fever=3 段竖条。
- 分馏站放 `弹珠×3` + `符文×n`；熔炉站放 `FEVER 6/10`（真数，不再退化成两态）+ `×0~×4`；铁砧站放 `💎n` + `免费炉火`。
- 代价：`.awh-prop-btn` 总高增加 18px。为不撑破 350px 舞台，把 `max-height:132px`（358）降到 **114px**，并在 `@media (max-height:680px)` 里降到 **96px**（现 108，617-619）。

**A-② 用「两段点击」替代失去的 hover**
- 第一次点击：给按钮加 `.is-armed`：`border:0`、外层 `box-shadow:0 0 0 1px #fde9a6, 0 0 0 3px #07060c`、`transform:translateY(-2px)`，用 `animation: awh-arm 133ms steps(2)` 上浮（**steps，不要 ease**），并在 footer 上方升起一条 28px 高的 `.awh-preview-bar`（复用现有 footer 背景 `rgba(12,15,25,.94)` + `2px solid #394357`），一行 11px 文案讲清这一站本回合的产出（如「析出 3 枚 · 每枚过 3 段物理漏斗，约 50% 出货」）。
- 第二次点击（`is-armed` 状态下）才 `chooseStation`。未选中时点另一席 = 改选，不关层。
- 收益：触屏获得等价于 hover 的信息预览，且消除误触离场。

**A-③ 席位几何与叠序修正（消除重叠）**
- left `left:.5%; width:30%; bottom:26%; z-index:3`
- center `left:50%; width:38%; bottom:37%; z-index:4`（提为最高，中心是主角）
- right `right:.5%; width:31%; bottom:26%; z-index:3`
- front `left:50%; width:32%; bottom:1%; z-index:5`
- 四席水平覆盖变为 0.5–30.5 / 31–69 / 69–99.5 / 34–66 → 无重叠。

---

## B. 分馏仪「3 段演出」

### B-0 先说一个必须纠正的归属错误

**`workshop_presentation.js` 与 `marble_craft_renderer.js` 里没有任何「三段演出」。** `workshop_presentation.js` 全篇只有：捕获球（`CAPTURE_STEPS=42`，4 行）、实时增益文字（56 帧）、接球装置环（`workshop_drawPresentation` 170-259）、结算展开（`workshopSettlementStage` 16-21）。`marble_craft_renderer.js` 全篇是球体绘制，**零计时器、零阶段机**。

真正的三段在 `src/ui/gacha_ceremony.js`（不在本分片清单内）：`CHAMBER_BALL_COUNT=40`（32）、十二曜轮 `ARCADE_WATERWHEEL_SLOTS`（58-63）、8 槽钉盘 `PINBOARD_SLOTS=['win','miss',…]`（75）、黄金密道 `EXPRESS_RAIL_*`（78-84）。下表按「引擎里的真实三段」写，并标注每段在本分片文件里的**呈现层缺口**。

### B-1 三段是什么 / 时长 / 缓动 / 粒子 / 音效钩子

| 段 | 机制（真实数值） | 节奏 | 粒子 / 反馈 | 音效钩子 |
|---|---|---|---|---|
| ① 混汞摇球釜 | 40 颗真实物理球在圆釜内翻滚，逐颗被抽出排入候审轨（天赋可扩到 15/20），**集齐才开闸** | 抽出节奏由物理碰撞驱动；轨道满后 `rackReadyHold >= rackReadyDuration = 0.44s` 才开闸 | 抽出时 `emitSparks`；釜内壁碰撞冲量驱动音量 | `playGachaShakerClink(clamp(impulse/240))`（2746）；开闸前每 `>=0.14s` 一次 `playGachaShakerClink(0.65)`（5123-5125）；抽出 `playGachaPinTick(0, extractedCount%7)`（2772）；开闸 `playGachaGateOpen`（2840） |
| ② 十二曜分馏轮 | 12 扇 = 6 通行 + 6 暗铁滞留；**滞留格仅封锁 1 颗即锁死**，后续球物理反弹滑入相邻通行格 | 轮子按 `wheelOmega` 匀速转，入格瞬间结算 | 入通行格 `playGachaWheelSlot('open')`（2452）；锁死 `'locked'`（2556）；顶滑 `'deflect'`（2576）；球在扇叶内按 `bucketLocalOffset=clamp(±4.5 +(sectorFrac-.5)*24, -14, 18)`、`bucketAngOffset=(sectorFrac-.5)*SECTOR_ANG*0.42` 错位堆放 | 同上 + 稀有一次 `triggerRareSpotlight(ball,2,…)` |
| ③ 黄金密道 + 秘银裁定钉盘 | 5 行对称钉盘，`PINBOARD_SLOTS=['win','miss']×4`（=4 出货口 + 4 落空槽，**约 50%**）；两侧低概率黄金直通密道绕过钉盘 | 重力 `g` 驱动，密道按 `EXPRESS_RAIL_POINTS` 高速直下 | 钉击中 `playGachaPinTick(peg.row,peg.col)`（3285）；密道 `playGachaExpressRail(idx)`（3146-3147）；出货 `playGachaWinChime`（3194/3389）；0 出货 `playGachaEmberPity`（2611） | 同左 |
| 稀有球慢动作（三段通用） | `triggerRareSpotlight`：**全局 timeScale** 由 0.28/0.30/0.26 压到更低（miracle 0.20-0.24），时长 0.62/0.54/0.60s（miracle 0.72-0.78s） | 段 1 0.62s、段 2 0.54s、段 3 0.60s | 冲击波 `maxR` 86 / 86 / 112（miracle 128），金色 `#fde047`；段 3 追加第二层环 | 段 3 `playGachaGoldenReveal(tier)`，其余 `playGachaRareSlowMo(tier, stage)`（2492-2495） |

### B-2 玩家能否看懂「发生了什么」

- **物理是真物理**（不是曲线动画）：40 球、12 扇、8 槽都是可解释的机械结构 —— 这是三段演出最大的优点，玩家能建立因果。
- 但**呈现层几乎没有解释钩子**：三段的分界只有左侧三枚罗马铜徽章（`①②③`）+ 一个不断被覆写的 `subEl.textContent`（`'② 十二曜分馏轮 · 6通6滞'`，5135）。玩家第一次看到「球在扇叶里被挡住」，代码里没有任何一处告诉他「滞留格每格只吃 1 颗」。
- **慢放会同时拖慢一切**：`timeScale 0.26` 意味着整台机器（含 UI 动效、音效节拍）变成 1/4 速，段 2 的 0.54s 会被主观感知为约 2s。稀有感是有的，节奏会被打断。
- **50% 通过率完全没有可视化**：8 槽的 win/miss 只体现在落点和`playGachaWinChime`，没有任何「4/8 出货口」的常驻读数。
- 本分片的呈现层（`workshop_presentation.js`）只承担**钉盘研磨阶段的因果解释**，且只有一行 12px 文字：`'① 获得 伤害+1 · 连射+1'`（145）或 `'① 碰到火焰钉 · 3 连击'`（166），`slice(0,23)` 截断（252）。球进装置时冻结 42 帧（`CAPTURE_STEPS`，~0.70s@60fps）并扫一圈充能弧（183-190），这段时长是合理的、也是全篇最有「机械感」的一处。

### B-3 风格契合度

- 配色：`#fde047` 高光 / `#a6823c` 古铜 / `#090508` 炉底，属于合格的暗黑炼金 ramp；`#152422/#102a27/#102422` 的捕获底与文字条也统一。
- 但在本分片里，捕获装置的圆环、8 段刻度、三爪与底脚（`workshop_hall_ui.js` 不对，是 `workshop_presentation.js:184-213`）全部是**圆弧 + 抗锯齿描边**，没有任何 8-bit 抖动。`ctx.font='bold 12px sans-serif'`（197/249）与全局 `"Microsoft YaHei"` 也不一致（见 P3）。

### B-4 质感评分：**3 / 5**

1. −0.6　三段各自「为什么这样」没有可读的规则钩子（①滞留格只吃 1 颗 ②50% 出货 ③集齐才开闸），全靠玩家自己反推。
2. −0.5　`timeScale` 慢放连 UI 与音效一起拖慢，打断节奏。
3. −0.4　呈现层只有 12px 单行文字 + 23 字截断，多属性同时获得时会被截掉。
4. −0.3　`ctx.font='bold 12px sans-serif'` 与像素主题字体不一致。
5. −0.2　50% 通过率无可视化。

### B-5 可落地替代方案

**B-① 三段进入时各打一次「硬切字幕」（各 120ms，合计 +0.36s，不进关键路径）**
- 在 `y=8` 画一条 `h=16px` 的黑条：`fillRect(0,8,W,16)` 填 `#07060c`(0.88)、上下各 1px `#a6823c`。
- 文案固定 6 字：`① 摇球釜 · 40 球` / `② 分馏轮 · 6通6滞` / `③ 裁钉盘 · 4/8 出货`，`font:900 10px`（DPR2 下等效 20px），色 `#fde9a6`。
- 出现方式：`steps(3)` 打字机，每 40ms 出 2 字，无缓动、无淡入；停留 80ms 后整条瞬隐（不淡出）。

**B-② 把 50% 与「预测落点」显式画出来**
- 8 个槽底各画 3px 高横条：4 个 win 槽 `#fde047`、4 个 miss 槽 `#475569`；并在槽口上方 1 行 9px 读数 `4/8` → 玩家一眼知道这是一枚五五开的球。
- 复用已有的 `CHUTE_PROXIMITY_PRED_MAX_T = 0.24` 预测（gacha:982），把原本的柔光柱改成**一条 1px 虚线箭头**（`setLineDash([2,2])`，`#fde047` 0.55 alpha，长 24px）指向预测槽，每 3 帧重算。这样「要出货了」变成可预判事件，而不是事后 chime。

**B-③ 慢放改成「只慢球，不慢机器」**
- 把 `timeScale` 从 0.26-0.30 提到 **0.55**，`duration` 从 0.60/0.54 缩到 **0.36-0.42s**；同时把冲击波改成 2 层（`maxR` 112 与 76，间隔 60ms）来保留「稀有」的信息量。
- 音效侧在慢放期间把 `playGachaShakerClink` 的触发间隔从 `0.14s` 提到 `0.25s`，避免 1/4 速下节拍变糊。

---

## C. 6 锤符文锻铁台（`rune_anvil_ui.js`）

### C-1 向玩家传达了什么

| 信息 | 真实字段 / 文案 | 行号 | 备注 |
|---|---|---|---|
| 本炉总锤次上限 | `maxStrikes = RUNE_FORGE_MAX_STRIKES = 6`（`rune_forging.js:28`） | 1659-1669 | 文案 `限6锤` / `第 n/6 锤` / `6/6 锤次已尽` |
| 每锤的历史结果 | `forgeSession.strikeRecords[]` → 6 格轨：`T{tier}` + `{level}级` / `冷却` / `💥碎` / `★第n锤 蓄势` / `待锤` | 2154-2181 | 6 格 `grid-template-columns:repeat(6,…)`（429） |
| 落点是否命中 | `evaluateAnvilHit`：`halfGood = width/2 + 0.008`，`halfCore = (width*0.25)/2 + 0.004`（`rune_forging.js:1075-1086`） | 1652-1756 | 三态：perfect / good / miss |
| 当前靶心位置 | `sweetSpot.center`，由 `pickNextSweetSpotCenter` 每锤重抽，且与上一锤**偏移 ≥ 0.14**（`rune_forging.js:750-764`） | 1711 | 每次都会跳位 |
| 靶心宽度与速度 | 塑形 `width .48→.30`、`speed .72→.92`；超锻 `width .22/.15/.10/.065`、`speed 1.05/1.18/1.32/1.48` | 1694-1708 | 显示为 `{resonanceText} · {speed.toFixed(2)}×` |
| 炉温 | `furnaceHeat / maxFurnaceHeat = 2`（`rune_forging.js:785-786`），脱靶 −1，归零碎裂 | 2337 | 按钮副行 `🔥🔥` |
| 升阶概率 | `tierBaseChance [0.20,0.14,0.09,0.05]` × 区倍率 `1.0/1.5/2.2`，完美核心额外 `0.35` 连升两阶 | — | **UI 完全不显示概率** |
| 催化品级 | `evaluateCatalystMarblePower` → `[S][A][B][C]级`；`raf-armed-cat` | 2252-2256, 2128 | 只显示等级，不显示加成后概率 |

### C-2 每锤反馈差异 / 判定与节拍

**反馈矩阵（`doStrike` 2481-2538 + `drawAnvilScene` 1351-1352、1568-1591）**

| outcome | 闪屏 alpha/色 | 火星 | 冲击波 | 浮字 | 锤摆/砧震 |
|---|---|---|---|---|---|
| `cooled`（塑形期脱靶） | 0.35 `#94a3b8` | 8×95 | — | `炉温 -1（余 n）` | **1.0 / 1.0** |
| `transmuted`（命中未升阶） | 0.56 `#67e8f9` | 20×195 | maxR 84 | `同阶重塑…` | **1.0 / 1.0** |
| `upgraded` | 0.72 品阶色 | 24+4·tier | 95+10·tier | `✨ 升阶成功！` | **1.0 / 1.0** |
| `double_upgraded` | 0.86 `#fef08a` | 34×260 | 120 | `🌟 完美连升两阶！` | **1.0 / 1.0** |
| `masterwork` | 0.92 `#fff3c8` | 40×270 | 135 | `👑 神匠绝品` | **1.0 / 1.0** |
| `shattered` | 0.75 `#ef4444` | 24 片灰烬 | — | `💥 爆胚碎裂！` | **1.0 / 1.0** |

**问题 1：`uiState.hammerSwing = 1.0; uiState.anvilShake = 1.0;` 在分支之前无条件赋值（2478-2479）。** 脱靶、冷却、连升两阶、神匠 —— 锤的挥动幅度与铁砧抖动**完全一样**，都是 0.19s / 0.15s 衰减（2649-2650）。差异只剩颜色与文字，余光/静音下不可分辨。

**问题 2：1 帧输入误差 ≈ T4 窗口的 36%。** `doStrike` 用 `computePendulumPosition(pendulumPhase)` 现算（2466），而 `pendulumPhase` 是 `drawFrame` 里推进的（2634-2638）。落锤与屏幕上的针头最多差 1 帧：`speed 1.48 × 0.94 × 16.7ms ≈ 0.023` 归一化 → 轨道 340px 上约 **7.9px**；而 T4 的 `width 0.065` 只有 **22px**（`railW=W-28`，1643）。也就是说掉一帧 = 直接从「完美」掉出「合格」，而超锻脱靶 = 整炉碎裂。

**问题 3：节拍提示只标跑道两端，与靶心无关。** `edgeSign` 只在 `curPos<=0.02 || >=0.98` 时发 `playAnvilPendulumTick`（2640-2643）。靶心 `center` 每锤重抽且与上一锤偏移 ≥0.14，所以：
- 节拍声不能用来记忆靶位（这是好设计，防背板）；
- 但也意味着**进入靶心的那一刻没有任何提示**，玩家必须逐帧盯针。
- 摆锤本身是 `0.88*三角波 + 0.12*余弦平滑`（`rune_forging.js:290-296`），两端折返几乎不减速，观感偏「扫」不偏「摆」。

**问题 4：靶心标签被针头压住。** `'完美·连跃'` 画在 `railY+railH+3`（1732-1734），而针头自带一个向下三角 `railY+railH+1 … +10`（1747-1756），且针头后画（1741 之后）。**针头正好走到靶心时，金色三角盖住「完美·连跃」这行 9px 字** —— 恰好是最需要读它的瞬间。

**问题 5：`塑形进度 X/100` 是假的。** `rune_forging.js:1233-1236`：`if (isRawBlank) { qualityScore = session.qualifyTarget }`。命中第一锤，进度条从 0 直接满格跳到 `100/100`，同时 `phase` 变 `stage2`。于是：
- 按钮文案 `2–3锤塑形成符`（2326/2331）与实际「1 锤成形」不符；
- `STAGE1_STRIKE_CURVE[1]`/`[2]`（`.38/.30`、`.82/.92`）**永远不会被使用**（死数据）；
- 右侧 `✅ 收锤落袋 · 达 100 分解锁`（2339）—— 任何一次命中都已 `canClaim=true`，这个条件不存在。

### C-3 风格契合度

- 场景本身（`drawAnvilScene` 703-1764）是四个界面项里最讲究的：错缝砖墙、拱顶楔石 `#a6823c` 铆钉、9 块炭床 `#b91c1c/#ea580c`、5 层火舌 `#c2410c→#f59e0b→#fef3c7`、淬火槽 `#22d3ee` 液面、地面法阵按 `circleLevel 1→5` 逐层点亮（`#efc75a→#67e8f9→#cf9cf2`）。这套「暗金石室 + 单一暖光源 + 冷色对比」是严格契合暗黑炼金的。
- **破点**：`ctx.font='900 12px "Microsoft YaHei"'`（1448）、`'900 14px'`（1562）、浮字 `'900 13px'`（1629）—— 中文全是抗锯齿雅黑；`💥/👑/🌟/✨/⚒️/🔒/📖/🔥` 全 emoji；`linear-gradient`/`radial-gradient` 遍布（730、890、1152）。
- 权威性细节：`.raf-tier-rail` 用 **9.5px 基准 + 8.5px 上标**（429-450），`.raf-tier-node-lv` 只有 10px。375px 宽、6 格 → 每格约 57px，里塞 2 行 8.5/10px 中文（`T1`/`3级`/`冷却`/`💥碎`）。这是本界面最大的可读性隐患。

### C-4 质感评分：**4 / 5**（全项目最高）

1. −0.4　锤摆/砧震强度与结果解耦（`1.0/1.0` 恒定），失败与神匠的物理反馈同强度。
2. −0.3　1 帧输入误差 ≈ T4 窗口 36%，判定不公平可感知。
3. −0.3　9.5/8.5px 的 6 格轨 + 靶心标签被针头遮挡。
4. −0.25　`塑形进度/100` 与 `2–3锤塑形` 文案和实现不符（含两条死曲线）。
5. −0.2　emoji + 雅黑中文（P2/P3）。
6. −0.15　升阶概率（0.20→0.05 × 区倍率）完全不显示，玩家无法判断「这一锤值不值得赌」。

### C-5 可落地替代方案

**C-① 反馈强度按 outcome 分级（改 6 个常数即可，不动结构）**
```
cooled         hammerSwing .35  anvilShake .95  sparks 6(#64748b)  ring 0
transmuted     hammerSwing .60  anvilShake .45  sparks 14          ring 0
upgraded       hammerSwing .78  anvilShake .60  sparks 24+4t       ring 95+10t
double_upgraded hammerSwing .88 anvilShake .72  sparks 34          ring 120
masterwork     hammerSwing 1.0  anvilShake .85  sparks 40          ring 135
shattered      hammerSwing .30  anvilShake 1.0(向下 3px 单向抖) sparks 24 片灰烬  ring 0
```
「脱靶」给**最大的砧震 + 最小的锤幅**（钝击、没打准），「神匠」给**最大的锤幅 + 中等砧震**。两者即使不看颜色也能区分。

**C-② 判定与显示同帧 + 缩短防连点锁**
- `drawFrame` 里把 `uiState.needlePos = curPos` 写进状态；`doStrike` 读 `uiState.needlePos`，不再自己按 `pendulumPhase` 重算 → 误差从 1 帧降到 0。
- `RUNE_FORGE_LOCK_MS` 240 → **180**：T4 一轮 `1/1.48≈0.68s`，180ms 允许在同一轮内补救第二次点击，手感从「卡」变「跟手」。

**C-③ 三区改为「异相色」而非「同相明度」，并给靶心腾位置**
- good 区：底 `#123a35`、边 `#3aa79a`；core 区：底 `#facc15`、边 `#fffbeb`。
- 删掉轨道下方的 `'完美·连跃'` 文字（1727-1734），改为**在 core 顶部贴一条 3px `#fffbeb` 帽 + 左右各 1 根 2×14px `#facc15` 竖刻**；文字挪到 header 右侧（与 `{resonanceText} · {speed}×` 同基线），仅在 `needle ∈ core` 时把文字底色刷成 `#fde047`、字色 `#07060c`，持续 2 帧。既保留「完美·连跃」这个词，又不再被针头压住。

**C-④ 6 格记录轨升级**
- `grid-template-columns:repeat(6,minmax(0,1fr))` 保留，但：轨高 34→**38px**；`T{tier}` 与 `{level}级` 合并为单行 `T2·3`，`font:900 11px`；`冷却`→`–`、`💥碎`→`✕`（矢量叉，非 emoji）+ 该格底 `#28131a`。让 6 格在任何 DPR 下都能读。

**C-⑤ 把概率亮出来（不改数值，只加读数）**
- 在 `raf-armed-cat` 右侧插入 11px 读数 `成功率 20%`（= `tierBaseChance[tier] × 当前区倍率 + 催化加成`），命中区变化时以 `steps(2)` 更新。玩家才知道「这一锤是赌 44% 还是 11%」。

---

## D. 研磨 / 工坊能量球与打击反馈（`marble_craft_renderer.js`）

### D-1 这个文件到底管什么

`marble_craft_renderer.js` **只画球，不画打击与破裂**。全篇导出：`MARBLE_TIER_SPEC`（28-98，5 档 `bezelRatio .14/.15/.165/.18/.19`）、`MARBLE_VISUAL_PALETTE`（104-125，20 套 `core/lit/mid/deep/rim/accent/emissive`）、`extractOrbElements`（381-444，最多 3 种加权融合，权重 ×0.75~×1.35）、`_drawMultiElementCore`（515-603，涡流扇区 + 0.92 白脉络线）、`_drawInteriorEmblem`（635-837，20 种刻纹）、`_drawSingleElementMicroVfx`（848-1145，19 种元素微特效）、`drawUnifiedOrb`（1157-1566，9 层合成）、`getMetallicMarbleCanvas`（1583-1623，离屏缓存）。

**它向玩家传达的是：品阶（外环厚度/色阶）+ 属性（核色 + 刻纹 + 微特效）+ 层数（`extractOrbElements` 权重扇区比例）。** 这三者在同一颗 5.8px 的球上同时成立 —— 这是设计野心，也是问题所在。

### D-2 清晰度问题（三条硬证据）

**D-2-a　微特效有 `r >= 6` 硬门槛，钉盘上可能静默消失。**
- 钉盘球半径：`CONFIG.physics.marbleRadius = 5.8`（`config.js:438`）+ `marbleSizeBonus`（默认 **0**，`core.js:251`）→ 5.8。
- 实际绘制半径：`pxDrawBall` 里 `rad = Math.max(4.4, Math.round((ball.radius||6) * p.s))`（`board_render.js:270`），`p.s = hypot(m.a,m.b)`（75）。
- 微特效开关：`if (… && r >= 6)`（1554）。
- 于是 **`p.s < 1.03` 时 `rad=5`，19 种元素微特效全部不画**（火焰火星、冰晶尖芒、跳动电弧、毒泡、飞剑绕核、散射三珠……全部消失），只剩核色渐变与刻纹。而 `p.s` 随画布缩放/DPR 变化，玩家无法预期。**同一颗球在钉盘、接球槽（`drawR = max(6.5, socketR*0.68)`，`render_system.js:2102`，恒定有）、图鉴（`reqDia*0.46`，直径≥14 即有）三处观感不一致。**
- 另外 `#152422` 这类捕获底（`workshop_presentation.js:184`）与暗核 `pal.deep`（如 `damage #991111`）在 5.8px 上叠 0.38 alpha 后，暗系元素（`pierce deep #58149c`、`explosion deep #871808`）会糊成一团。

**D-2-b　能量球是一颗 2.2px 的彗星，而且断开了因果。**
- `energyOrbs` 的真实绘制在 `game_phase.js:4501-4544`（不在本文件）：`baseSize` 2.2（`entities.js:3220`），彗尾 `trail ≤ 6` 点，`halo = 2.15×base`、`core = 1.45×base`、白心 `0.72×base` → **最大视觉直径约 9.5px**。
- 关键：`_drawBallAbsorbOrbStream(ctx, orb, targetBall)` 第一行就是 `void targetBall;`（4503）——**函数签名收了目标球却完全不用**，注释明说「无任何连向目标弹珠的导引丝」。结果是：一颗光点沿弧线飞，玩家看不出「它要去给哪颗球充能」。
- `compositeOperation:'lighter'` + 0.34/0.96/1.0 三层同心圆（4528-4541）在暗底上是好看的，但没有方向、没有锁定、没有撞击帧。

**D-2-c　命中/破裂特效不在这个文件里，且与球体材质不同源。**
钉盘命中火星、破球、槽位爆闪在 `pixel/peg_contact.js`、`pixel/board_render.js`（`absorbFlash`/`chargeRatio` 环 148-206）、`effects/particles.js`。`marble_craft_renderer` 只提供 `pal.emissive`。这不是错误，但意味着**「打击反馈」没有共享同一套材质语言**：球是 9 层柔光，命中是硬边方点火星。

### D-3 风格契合度

- 球体是**唯一真正统一了材质语言的地方**：5 档 `ringStops` 从 `#f8fafc→#475569`（铁）到 `#ffffff→#fef08a→#f472b6→#67e8f9→#a855f7`（星辉虹金），`outerInk` 从 `#1e293b` 到 `#581c87`，`bevelHi` 0.72→1.0 —— 品阶越高，金属越亮、描边越贵，这是正确的 16-bit 稀缺表达。
- **但它用的是连续 radial gradient 做「琉璃」**（1389-1411、1435-1441），没有 dither、没有 3~4 阶量化，因此质感更接近「现代 2D 手游高光球」而非 16-bit。20 套 `mid` 色明确要求 `S≥0.65, V≥0.80`（文件头注释 11 行），实际抽查 `#a842ff`(S .74) / `#ff3333`(.80) / `#14e0ff`(.92) 均达标 —— 饱和度是够的，**缺的是量化与硬边**。
- `_drawSingleElementMicroVfx` 用 `r*0.09~r*0.22` 的线宽，在 r=5.8 时是 **0.5~1.2px**，DPR1 下不足 1 像素，会抗锯齿成灰边 —— 这是「小尺寸降级」的技术根因。

### D-4 质感评分：**3 / 5**（细分：球体材质 **4.5** / 能量球 **2.5** / 命中破裂 **3**）

1. −0.7　`r>=6` 阈值导致钉盘（最常看的一屏）可能完全无微特效，属性辨识度随 `p.s` 抖动。
2. −0.6　能量球 `void targetBall`，没有因果连线、没有撞击帧，最大 9.5px。
3. −0.4　命中/破裂与球体材质不同源（柔光球 vs 硬方火星）。
4. −0.3　连续渐变替代受限调色板，缺 dither/量化（P1）。

### D-5 可落地替代方案

**D-① 把尺寸门槛改成「按比例降级」，而不是 6px 一刀切**
- `1554`：`r >= 6` → `r >= 4.5`。
- 同时把所有下限从绝对值改为比例：`Math.max(0.95, r*0.18)` → `Math.max(0.6, r*0.18)`；`Math.max(1.0, r*0.14)` → `Math.max(0.7, r*0.14)`；`_drawFourPointStar` 的 `Math.max(2.6/3.2, …)` → `Math.max(1.6, …)`。全线 ~30 处。
- 若仍想保留「小尺寸不画细特效」，就在 `r < 6` 时补 **1px 元素色描边**（`pal.mid`，alpha 0.7，画在 `innerR + 0.3`），让「属性」在 5.8px 上依然可读。这是 1 行代码的兜底符号。

**D-② 能量球：断掉的因果补上，并给撞击帧**
- `baseSize` 2.2 → **3.0**；`halo` 2.15× → **1.60×**（缩光晕、放大核，减「糊」）；`trail` 6 → **4** 点，尾段 alpha 0.58 → 0.72。
- 在 `_drawBallAbsorbOrbStream` 里真正用上 `targetBall`：从 `orb.pos` 到目标球画 **1 条 1px 直线**，`strokeStyle = orb.color`，`globalAlpha = 0.18 + 0.22*sin(t*9)`，`setLineDash([1,3])`，长度上限 28px（超过就断开，避免长距离拉丝）。这样「去哪」一眼可读，且不违反原注释「不要拉丝」的意图。
- 吸收瞬间（`orb.active` 变 false 前一帧）在目标球上画 1 次 **8 段 2px 白环**：`r*1.5 → r*2.2`，`globalAlpha 0.9 → 0`，持续 **5 帧（83ms）**，色用 `orb.color`。

**D-③ 命中/破裂改用球体同一套 palette**
- 破球（`shattered`/命中溢出）时生成 **3 枚 2×2px 方屑**（不是圆点），色取 `pal.mid` / `pal.deep` / `#ffffff` 各 1，向 3 个方向弹出，生命 **6 帧**，不做重力。
- 命中时在 `pal.mid` 上画 1 个 **4×4px 的加号（+）** 替代现在的圆点爆闪，持续 2 帧。方形图元 + 双色阶 = 与 16-bit 语汇一致，也与球体的硬边描边同源。

---

## 需主控结合实机截图多模态复核的项

只靠读码无法确认，需按「截哪一帧」定点取证：

| # | 待确认判断 | 需要的那一帧 | 为什么要实机 |
|---|---|---|---|
| R1 | `awh-card-badge` **8.5px** 中文（`析出 ×3`/`12槽倍率`）在 375×667 实机是否可读 | 工坊长桌 3 席同屏，截取 `.awh-prop-label` 区域并 **2 倍放大** | 8.5px 在 DPR2/3 上物理 17–25px，是否可读取决于字形与子像素渲染，代码无法判定 |
| R2 | `.raf-tier-rail` **9.5/8.5px** 6 格是否糊成一片 | 开炉后 `T1·2 / 冷却 / 待锤` 混合状态的 6 格特写 | 同上，且 6 格挤在 340px 内 |
| R3 | `.awh-prop-img` 132px 高 与 368×156 桌面精灵的**像素密度是否一致** | 4 席（含旅商）同屏一帧 | 两个 PNG 的实际像素尺寸/缩放比只能实测对比，代码里看不到 |
| R4 | `backdrop-filter: blur(2.5px)` 在低端安卓是否掉帧 | 3 席悬停 + 背景 16 粒 dust 同时运动的 1s 录屏首帧 | 模糊层的合成成本取决于 GPU，代码无法判定 |
| R5 | 针头三角是否真的压住 `'完美·连跃'` | 超锻阶段 `width=0.065`、针头**正好落在靶心**的单帧（暂停录制） | 需要看 9px 文字与金色三角的实际叠压像素 |
| R6 | 低画质（`perfQualityLevel==='low'`）下钉盘球的元素辨识度 | low 档研磨阶段，取一颗 `pierce` 与一颗 `damage` 并排的一帧 | 取决于 `p.s`（DPR×画布缩放）实测值，`rad` 可能刚好 5 或 6 |
| R7 | 1 帧输入误差是否可感知（C-2 问题 2） | T4（width 0.065）连点 3 次的 240fps 慢放 | 「手感」只能看，7.9px 的偏差距离线可量化但需实机确认 |
| R8 | 三段演出的慢放 0.26 是否观感「卡」 | 从①摇球釜到③出货的完整一段录屏（含一次稀有球慢放） | 主观节奏无法从 `timeScale` 数值推断 |
| R9 | 配色对比度实测 | 取色器在实机截图上采 `#fef3c7` on `#161c2c`、`#fde9a6` on `#0e121d` | 代码算得 badge ≈15.3:1、轨道 header ≈13:1，但抗锯齿/子像素后的**有效**对比要看截图 |
| R10 | emoji 在目标机型上的字形（Segoe/Noto/Apple） | 长桌三席 + 锻铁台按钮同屏一帧 | 同一字符在三家系统上造型完全不同，直接决定 P2 的严重程度 |

> 本分片未覆盖（属其他分片）：`gacha_ceremony.js` 的三段过场运镜与 40 球物理观感、`plinko_fusion_ui.js`、`hud.js`、`run_shop.js`、`composite_ammo_visuals.js` 的散射堆叠专项。
