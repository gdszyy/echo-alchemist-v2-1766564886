# Echo Alchemist — 暗黑炼金独立演出统一标准与全游 18 节点覆盖度审计蓝图（SSOT）

> **文档路径**：`docs/design/standards/01_ceremony_staging_standard.md`  
> **文档状态**：单一事实源（SSOT）· 全游戏独立演出（Standalone Ceremony Staging）设计/工程宪章与下一轮编码 Swarm 施工蓝图  
> **审计基线**：`D:\_project\echo-alchemist-v2-1766564886`（Ver 15.0 已合入 + Ver 15.1 已落盘模块，含 `merchant_ceremony.js` / `emplacement_reload.js` / `rune_anvil_ui.js` / `workshop_hall_ui.js`）  
> **协同标准套件**：
> - `docs/ui_architecture/00_unified_ui_design_standard.md`（暗黑炼金材质、四段安全区 `playfieldBottomReservePx`、L0–L9 Z-Index、Pause Lease、G3 防穿透）
> - `docs/design/standards/02_diegetic_ui_standard.md`（暗黑炼金实体器械沉浸式 UI 标准）
> - `docs/design/standards/03_info_presentation_standard.md`（三级渐进信息呈现与气泡标准）
> - `docs/design/campaign/01_overall_story_arc_and_npcs.md` & `02_100f_level_design_and_campaign.md`（五幕 100 关战役与轻量化碎片叙事落点）

---

## 0. 审计总览：18 节点覆盖现状与系统级共性债

通过对 `src/game_phase.js`、`src/game_system.js`、`src/combat_system.js`、`src/spawn_system.js`、`src/render_system.js`、`src/ui_system.js`、`src/ui/*.js`、`src/combat/*.js`、`src/pixel/*.js`、`src/entities/enemy.js`、`src/audio.js`、`src/music_engine.js`、`src/audio/stem_bgm_player.js` 及 `index.html` 的全量源码遍历，共盘点全游 **18 个核心演出节点**：

| 现状评级 | 数量 | 占比 | 包含节点编号与名称 |
|---|---:|---:|---|
| **标杆（Benchmark）** | **7** | **38.9%** | `#08` 弹珠分馏出货/高稀有慢动作、`#09` 研磨连胜蓄能与接球滚槽、`#10` 钉板退场切试车台、`#11` 熔炉合成 3D 进化与 Fever、`#13` 符文锻铁塑形/超锻/爆胚（含碎晶飞囊）、`#14` 神秘炼金商造访、`#16` 机械炮台换弹 |
| **偏弱（Weak）** | **4** | **22.2%** | `#04` 首领破绽击破、`#05` 首领半血狂暴切阶段、`#06` 首领斩杀与掉落、`#12` 属性精炼首次觉醒 |
| **缺失（Missing）** | **3** | **16.7%** | `#01` 新局觉醒开场、`#07` 遗物祭坛现身与择物、`#18` 通关/死亡结算 |
| **有阻断风险（Blocking Risk）** | **4** | **22.2%** | `#02` 回合切换/波次入场、`#03` 首领预警与登场、`#15` 主动技能解锁/升级/释放、`#17` 局内商店购入 |
| **合计** | **18** | **100%** | **达标率 38.9%（7/18）；待精修/补齐/清阻断 61.1%（11/18）** |

### 四大全游系统级共性债（源码实证，必须在下轮编码优先建地基）

1. **缺乏统一演出总控调度器（无 `CeremonyDirector`）**：现行 18 处演出分散在 14 个文件里各自创建 `setTimeout` / `requestAnimationFrame` / DOM 节点，缺乏统一的优先级仲裁、互斥队列、生命周期 `Epoch` 绑定、以及 `phase_switchPhase` / `sys_resetGame` 时的全量一键回收（`dismissAllCeremonies()`）。
2. **BGM 闪避能力闲置且 Synth 回退轨未接通**：`HybridMusicController.setDucked(ducked)`（`src/audio/stem_bgm_player.js:655` → `StemBgmPlayer.setDucked` L396–401，支持低通 `13.6kHz → 2.2kHz` 与增益 `1.0 → 0.58`）全仓 **0 处调用**；且 `HybridMusicController.setDucked()` 仅控制 `this.stems`，未同步压低 `this.synth`（`MusicEngine`）增益，在纯合成回退模式下闪避完全失效。
3. **L8 越界野值、死代码与 Pause Lease 漏配**：
   - `index.html:4166–4192` 的 `#boss-entrance-overlay` 与 `.boss-entrance-active` 在全仓 `src/` **零处激活**，且 `src/ui_system.js:985` 误删 `'active'` 类名；
   - `src/ui/progressive_disclosure.js:288` 与 `src/ui/gacha_ceremony.js:3767` 仍硬编码 `z-index: 10050`（越过 L8 甚至覆盖 `L9 CRT 9000`）；
   - `openGachaDrawCeremony`、`openBulletShowcaseModal`、`openAmmoVaultModal` 未申请 `PauseLease`；`src/ui/marble_shop.js:274` 仍调用原生 `<dialog>.showModal()` Top Layer 遮死 L8 Toast 与图鉴。
4. **低配 `perfQualityLevel === 'low'` 覆盖断层**：仅 `gacha_ceremony.js`、`plinko_fusion_ui.js`、`rune_anvil_ui.js`、`spawn_system.js` 实现了低配渲染降级；`merchant_ceremony.js`、研磨能量吸收火花、回合横幅与多数战斗演出未统一接入低配降级矩阵。

---

## 第一篇：标杆范例基因解剖（暗黑炼金独立演出 DNA）

以下 5 组用户点名标杆（及 Ver 15.1 刚落盘的机械炮台换弹微演出）已经验证了最贴合《Echo Alchemist》气质的「暗黑炼金物理机械仪式感」：

| 标杆范例 | 源码锚点 | 核心亮点拆解 | 提炼为全游标准基因 |
|---|---|---|---|
| **① 神秘炼金商到访** | `src/ui/merchant_ceremony.js` (`drawMerchantPortrait` L71, `playMerchantArrivalCeremony` L537–645) | `1400ms`（减弱动效 `450ms`）L8 轻覆层（`z: 7250`）；暖金提灯光束 `1.25s` 扫过石门 → 程序化暗黑炼金半身立绘卡片 `340ms` 弹入 + 提灯双音轻响 → `220ms` 淡出收尾；全套 G3 7 事件止泡 + 轻触任意处 / `Esc`/`Space`/`Enter` 即时跳过 + `WeakMap` 会话清理 + SVG 降级。 | **标准大演出模板**：L8 独立覆层 + 定时自动续流 + 任意轻点/按键零残留跳过 + `prefers-reduced-motion` 自动压缩。 |
| **② 炼金分馏仪出货与黄金密道** | `src/ui/gacha_ceremony.js` (`updateChuteProximityGlow` L1175, `EXPRESS_RAIL_POINTS` L83/3056, `triggerRareSpotlight` L2431–2497) | 166px 非线性距离感应出货口发光（幂次 `1.6`、一阶平滑 `35ms` 升 / `42ms` 降）；右侧黄金直通密道 5 扣夹递升音阶（`playGachaExpressRail`）；稀有/超稀有/奇迹珠三段慢动作聚光灯（`0.20×–0.30×`, `540–780ms`）+ 双环冲击波 + `playGachaRareSlowMo`/`playGachaGoldenReveal` + 一键跳过。 | **空间先兆与高稀有时间膨胀公式**：先兆发光提前预报结果（Anticipation），峰值短时慢动作放大稀有爆点，随时可跳过。 |
| **③ 熔炉 Fever 脉冲与 3D 进化** | `src/ui/plinko_fusion_ui.js` (`syncBoardFeverState` L1610, `advanceFeverCursorStep` L1638, `computePlinkoEvolutionPlan` L121, `evolving` L3615) | Fever 触发 `1.75s` 紫金双冲击波 + 触觉振动 + `playPlinkoFeverStart` + 往返加成游标逐槽递升音阶（`playPlinkoFeverTick`/`Bonus`）+ 气压表针高频震颤；3D 慢动作逐颗特写（`0.24×` 慢镜、零收益直跳零废话、`PauseLease` + 低配降级）。 | **零废话爽感原则**：收益为 0 零演出；狂热态用多通道（画布环波 + 实体仪表 + 递升音阶 + 触觉）协同拉满高潮。 |
| **④ 符文锻铁台与碎晶飞囊** | `src/ui/rune_anvil_ui.js` (`drawAnvilScene` L655, `doStrike` L2252–2337)、`src/spawn_system.js` (`RuneShardDrop` L449–645) | `pointerdown` 零延迟落锤 + `240ms` 防双击自杀锁；D 小调 10 阶音阶递升（`D4→Bb4 导音张力→D5 神匠解决`）；超锻 T1–T4 逐层点亮地面炼金圆阵，爆胚红闪 + 24 块冷灰飞散 + `playAnvilShatter`；击杀碎晶四阶段（`0.28s` 弹跳 → `180ms` 悬停 → `400ms` 贝塞尔弧线飞囊 → 囊袋脉冲累加飞字），低配降级实测降幅 `31.4%`。 | **风险-回报情绪与权威账本铁律**：D 小调和声制造紧张与释放；账本即时入账、表现层弧线飞入且切阶段强追平（`flushPendingShardDrops`），永不丢单。 |
| **⑤ 研磨接球滚槽与钉板退场切试车台** | `src/game_phase.js` (`phase_spawnBallChargeOrb` L4168, `_stepBallCatchRoll` L4454, `_gatheringExitTransition` L4658/4720)、`src/render_system.js` (L1795)、`src/ui/bullet_showcase.js` (L1574) | 撞钉能量球弧线吸附入珠 + 突破环；落底 `105ms` 漏斗入轨 → `295–340ms` 物理滚槽（固定世界光照 + 裁剪内 `rollAngle` 自转）→ 落槽黄铜锁音 + 属性芯片弹出；全珠入槽后停留 `340ms` → 钉板 `420ms` 上折收起而黄铜底轨不动 → 试车台 `180ms` 淡入 + 炮台 `350ms` `easeOutBack` 从 1 号弹珠原地伸出。 | **空间连续性无缝转场范式**：锚点物件跨场景不动，背景机制物理收折，下一场景装置从同一空间坐标长出，彻底消灭生硬切屏。 |
| **⑥（Ver 15.1 新晋）机械炮台换弹** | `src/pixel/emplacement_reload.js` (`MECH_SWAP_DURATION_MS=260`, L60–140)、`src/combat_system.js::combat_swapAmmoSlot` (L7191–7283) | 精准 `260ms` 微演出：`pawlOpen`（0–88ms 卡扣打开）→ `outProgress/inProgress` + `120°` 齿轮啮合 → `lockFlash` + `lcdFlash`（187–260ms 暖金锁扣与 LCD 刷新）；立体声左右声像卡扣音（`±0.32`）；暂停/发射/切阶段自动归零零残留。 | **标准微演出模板**：≤300ms、清晰机械三拍、零阻塞、状态机自清零。 |

---

## 第二篇：《暗黑炼金独立演出统一标准》（设计 × 工程 SSOT 宪章）

### 2.1 三拍时序语法（3-Beat Staging Grammar）

全游戏所有独立演出（除纯瞬时微反馈外）**必须严格遵循「先兆预警 → 峰值高潮 → 洁净收束」三拍黄金语法**，拒绝「无铺垫突兀弹窗」或「高潮后僵死卡屏」：

```text
时间轴 (ms)
0           120~240ms                        370~840ms                 550~1160ms (大演出上限 1600ms)
├─────────────┼────────────────────────────────┼───────────────────────────────────┤
│ Beat 1      │ Beat 2                         │ Beat 3                            │
│ 先兆预警     │ 峰值高潮                        │ 洁净收束                           │
│ Antecedent  │ Climax Beat                    │ Clean Recovery                    │
├─────────────┼────────────────────────────────┼───────────────────────────────────┤
│·视: 聚光/暗角│·视: 主体定格/立绘/印章/光束/冲击波│·视: 顺滑淡出/滑轨复位/飞入目标靶点  │
│  /微震/充能弧│  /Hit-Stop(0.18~0.26x)/强震屏   │  /锚点承接下一画面                 │
│·听: 低频吸气 │·听: D小调主和弦/金属撞击/破甲碎裂│·听: 混响尾音自然衰减 + BGM闪避释放│
│  /金属起扣音 │  + BGM闪避(-4.5~-6dB, LPF 2.2k)│  (Release 220~400ms)              │
│·控: 吸收误触 │·控: T3大演出开放轻点/Esc跳过    │·控: 0定时器/0 rAF/0 DOM/0租约残留 │
└─────────────┴────────────────────────────────┴───────────────────────────────────┘
```

#### 三拍核心硬数字参数表

| 节拍 | 标准时长区间 | 视觉动作规范 | 听觉与震屏规范 | 状态与清理规范 |
|---|---:|---|---|---|
| **Beat 1 · 先兆预警（Antecedent Cue）** | **120–240 ms**（T1 微演出可压缩至 60–90 ms） | 压暗背景（L8 暗室径向蒙版 `0→0.72~0.88`）、先兆光环/扫光起点、能量向核心汇聚或机构卡扣开启（`ease-out`）。**禁止直接硬切 `opacity: 1` 闪现。** | 起手预告音（低频吸气/提灯轻鸣/金属开锁/Riser），此时启动 BGM 闪避 Attack（`60–120ms`）。震屏为 0 或极轻预示微震（`≤2px`）。 | 权威状态在 Beat 1 前或 Beat 2 峰值前**先行落账**（确保任何时刻跳过都不丢资源/不丢事件）。 |
| **Beat 2 · 峰值高潮（Climax Beat）** | **250–600 ms**（T3 大演出展示停顿可延至 700–1000 ms，但全段必须可跳过） | 核心视觉主语到达中心焦点（立绘、Boss 印章、超凡形态徽环、破绽碎裂、神匠落锤、冲击波扩散）；可选叠加 Hit-Stop / 慢动作（`timeScale = 0.18–0.26`，时长 `180–400ms`）与定向震屏（`4–12px`，严禁 >14px 致晕）。 | **D 小调 / D 五声音阶主峰音**（如 `D4-F4-A4-D5` 或 `Bb4→D5` 解决）+ Foley 实体碰撞；BGM 保持闪避（`-4.5dB ~ -6.0dB`, LPF `2.2kHz`）。 | T3 大演出进入 Beat 2 后 **立即响应轻点任意处与键盘跳过**（前 `120ms` 可设防误触保护窗，避免触发当帧的残余点击秒跳自己）。 |
| **Beat 3 · 洁净收束（Clean Recovery）** | **180–320 ms**（T1 微演出 60–100 ms） | 覆层平滑淡出（`ease-in`）或将主体元素平滑交接至下一个常驻控件（飞入顶栏碎片囊、弹珠落槽、炮台伸出、卡片落入大厅）；恢复 `timeScale = 1.0`。 | 混响自然收尾，同步调用 `audio.releaseBgmDuck(token)`（Release `220–400ms` 恢复 BGM 完整高频空气层）。 | 强制执行 5 项归零：`clearTimeout`、`cancelAnimationFrame`、移除全部监听、`overlay.remove()`、释放 `PauseLease` 与焦点归还；若有 80ms 防穿透尾窗，期间保持 `pointer-events: auto` 后彻底移除。 |

---

### 2.2 非阻塞与可跳过铁律（分级定额体系）

| 演出等级 | 总时长硬定额 | 操作锁与打断策略 | 跳过策略（铁律） | 典型适用节点（对应 18 节点） |
|---|---:|---|---|---|
| **T1 · 微演出（Micro）** | **≤ 300 ms**（推荐 180–280ms） | **不可打断，但绝不锁死玩家操作**：允许后续输入排队或平滑覆写旧动画（last-write-wins），绝不申请 `PauseLease`。 | 无需跳过钮；若触发切阶段/暂停/新动作立即归零收口。 | `#16` 机械炮台换弹（260ms）、`#17` 商店单项购入（260ms）、`#15` 技能升级微爆（280ms）、`#09` 单次能量吸附与突破、`#13` 碎晶到达囊袋脉冲。 |
| **T2 · 中演出（Mid）** | **300–900 ms**（推荐 450–850ms） | **自动续流、非模态或短时软保护**：不要求玩家点击确认，时间到自动进入下一状态；允许被更高优先级事件（如死亡/Boss 登场/暂停）安全抢占。 | 建议支持轻点加速或自动快进（如研磨 2× 加速自动将 `holdMs/exitMs` 缩至 `140/180ms`）；涉及战斗开火保护的横幅（如 `#02` 回合横幅）**必须支持轻点立刻提前结束并放行开火**。 | `#02` 回合切换横幅（压至 750ms）、`#04` 首领破绽击破（520ms）、`#05` 首领狂暴切阶段（780ms）、`#06` 首领斩杀终结（850ms）、`#07` 遗物祭坛现身/择物（550ms/420ms）、`#09` 接球滚槽（445ms）、`#10` 钉板退场切试车台（760ms）、`#15` 技能觉醒/释放起手（560ms）。 |
| **T3 · 大演出（Grand）** | **900–1600 ms**（硬上限 1600ms；交互型分段演出如分馏仪/熔炉 3D 进化单段可超，但全程随时一键跳过） | **独占视觉焦点但不死锁**：战斗期若需冻结敌人行动必须通过统一 `PauseLease` 托管，切阶段/重置时由 `Epoch` 令牌 100% 强制终止。 | **强制支持双通道即时跳过**：① 轻触覆层任意位置（含 `120ms` 防误触保护窗）；② 键盘 `Escape` / `Space` / `Enter`；底部显式展示低扰提示 `轻触任意处跳过`。跳过即刻结算终态，**零状态泄漏**。 | `#01` 新局觉醒开场（1250ms）、`#03` 首领预警与登场（1450ms）、`#08` 分馏仪高稀有聚光灯/开奖、`#11` 熔炉 Fever 爆发与 3D 进化、`#12` 属性精炼首次超凡觉醒（1350ms）、`#13` 铁砧 T4 神匠绝品封炉、`#14` 神秘炼金商造访（1400ms）、`#18` 通关/死亡终局定格（1300ms）。 |

#### 无障碍与减弱动效降级铁律（`prefers-reduced-motion: reduce`）
- T1 微演出：直接跳过位移动画，仅保留 120ms 静帧高亮提示与核心音效；
- T2 中演出：总时长压缩至 `≤ 320ms`，禁用震屏与缩放冲击波，改用静帧淡入淡出；
- T3 大演出：总时长压缩至 `≤ 450ms`（对齐 `merchant_ceremony.js:25` `REDUCED_MOTION_DURATION_MS = 450`），仍保留轻点跳过与关键信息展示。

---

### 2.3 视听与层级契约（Z-Index / G3 / Pause Lease / Audio / Low-Perf）

#### A. 严格 L8 层级阶梯与画布安全区契约（对齐 `src/ui/kit/tokens.js`）

所有独立演出必须落入以下两条唯一合法渲染通道，**严禁手写野值 `9998 / 9999 / 10050 / 10080`**，**严禁调用 `<dialog>.showModal()`**：

1. **通道 1：DOM 独立演出覆层（强制挂载 `document.body`，严格归属 L8 `z: 7100–7400`）**

| CSS Token / `Z_INDEX` 键名 | 权威数值 | 独占归属演出 | 层级防线说明 |
|---|---:|---|---|
| `Z_INDEX.BOSS_BANNER` (`--z-boss-banner`) | **`7100`** | `#boss-entrance-overlay`（`#03` 首领登场威压与立绘名牌） | 高于 `TRUTH_BOOK_OVERLAY (6100)`，永不被浮层遮挡 |
| `Z_INDEX.CEREMONY_COMBAT_FX`（新增） | **`7150`** | `#combat-ceremony-overlay`（`#04` 破绽击破印章、`#05` 首领狂暴切镜、`#06` 首领讨伐金印、`#15` 技能觉醒横幅） | 与首领横幅错开 50 档，互斥调度不重叠 |
| `Z_INDEX.ROUND_BANNER` (`--z-round-banner`) | **`7200`** | `#round-start-banner`（`#02` 回合/波次切场横幅） | 移出 `#game-container` 挂 `document.body` |
| `Z_INDEX.CEREMONY_STAGE`（新增） | **`7250`** | `#merchant-arrival-overlay`（`#14`）、`#run-awakening-overlay`（`#01`）、`#refinement-awakening-overlay`（`#12`）、`#run-finale-overlay`（`#18`） | 对齐 `merchant_ceremony.js:414` 已实装的 `7250` |
| `Z_INDEX.TUTORIAL` (`--z-tutorial`) | **`7300`** | `#tutorial-highlight` / `#tutorial-card` | 新手引导层 |
| `Z_INDEX.DISCLOSURE`（新增，修正现行 `10050`） | **`7350`** | `progressive_disclosure.js` 首次功能解锁卡片 | 终结 `progressive_disclosure.js:288` `10050` 越界野值 |
| *(参照上界)* `Z_INDEX.TOAST` / `CRT` | `7500` / `9000` | 全局 `#toast` / `#crt-overlay` | 演出绝不超过 `7400`，保证 Toast 与 CRT 覆膜恒在上方 |

2. **通道 2：Canvas 画布内独立渲染层（`#gameCanvas` 或 L4 机关内部画布）**
   - 所有战斗画布内演出（`#04` 破绽碎裂、`#05` 狂暴波、`#06` 斩杀内爆、`#13` 碎晶飞囊、`#15` 技能释放点火、`#16` 机械炮台换弹）**必须消费 `playfieldBottomReservePx` 与 `game.cannonBaseY`**，绝对禁止再硬编码 `this.height - 88` / `this.height - 92` 导致特效埋在 `#combat-marble-dock` 后方！
   - L4 机关内部飞珠（如 `gacha_ceremony.js:3767` 的出货飞珠）严格归属 `Z_INDEX.OVERLAY_GACHA_FLYER (3210)`，禁止再写 `10050`。

#### B. Pause Lease 与 G3 指针防穿透契约

| 演出类型 | G3 6 事件防穿透护盾 | `hasBlockingOverlayOpen()` 联动 | `PauseLease` 规则 |
|---|---|---|---|
| **透传型画布/轻量演出**（T1 微演出、非阻断飘字/碎晶飞囊） | 不拦截画布瞄准（`pointer-events: none`） | 不计入阻塞态 | **禁止**申请 `PauseLease` |
| **可跳过型 L8 过场演出**（`#01/#02/#03/#12/#14/#18`） | **必须挂载 G3 全事件止泡**（`pointerdown/pointerup/mousedown/mouseup/touchstart/touchend/click` + 键盘 `Esc/Space/Enter`）；关闭瞬间保持 **`80ms` 尾事件吸收窗**，彻底杜绝跳过点击穿透到底层敌人或画布误开火！ | **必须纳入 `hasBlockingOverlayOpen()` 白名单**（防止演出期间点击穿透误触敌人信息抽屉） | 仅在战斗进行态需暂停物理/敌方计时时由 `CeremonyDirector` 自动 `sys_acquirePauseLease('ceremony:<id>')`，在 `finish()` / `dismiss()` 中 **100% `finally` 释放**；工坊/切换间隙无需重复占锁。 |
| **L4 交互机关浮层**（`#08` 分馏、`#10` 试车、`#11` 熔炉、`#12` 弹药库/淬火、`#13` 锻铁） | 全员强制 G3 6 事件止泡 + `80ms` 关闭吸收窗 | 全员已纳入 `hasBlockingOverlayOpen()` | **全员必须补齐 `PauseLease`**（当前 `#08` 分馏仪、`#10` 试车台、`#12` 弹药库缺失，须在 P1 统一补齐），且打开 L7 真理之书时强制冻结底层 `rAF` 物理时钟（`dt = 0`）。 |

#### C. 暗黑炼金听觉与 BGM 闪避契约（`src/audio.js` & `src/audio/stem_bgm_player.js`）

1. **唯一双音阶体系（与哥特室内乐 BGM 100% 和声对齐）**：
   - **D 小调史诗/仪式音阶**（`ANVIL_D_MINOR_SCALE_HZ`：`D4 293.66, E4 329.63, F4 349.23, G4 392.00, A4 440.00, Bb4 466.16, C5 523.25, D5 587.33, F5 698.46, A5 880.00`）：专用于新局觉醒、回合切场、首领登场/破绽/狂暴/斩杀、符文铁砧、超凡觉醒、神秘炼金商、通关/失守结算；
   - **D 大调五声机械/收集音阶**（`ALCHEMY_SCALE_HZ`：`D4 → F#6`）：专用于钉盘碰撞、接球滚槽、熔炉落槽/游标/3D 进化、分馏密道、碎晶拾取、商店购入。
   - **严禁**：再在业务文件里直接拼凑裸 `audio.playTone(115, 'sine', ...)` 或偏调高频蜂鸣；所有演出音频必须走 `audio.js` 具名方法，受 `MAX_ACTIVE_VOICES = 28` 软上限保护，SFX 走独立 `fxBus` + `pegReverbNode`（严禁污染 `bgmToneBus`）。
2. **统一双轨 BGM 闪避协议（BGM Ducking Contract）**：
   - 在 `HybridMusicController`（`src/audio/stem_bgm_player.js`）与 `MusicEngine`（`src/music_engine.js`）落地引用计数式闪避：`acquireCeremonyDuck(token, { depth = 0.52, lpfHz = 2200, attackSec = 0.08 })` / `releaseCeremonyDuck(token, { releaseSec = 0.30 })`；
   - **必须同时驱动 `this.stems.duckGain` 与 `this.synth.masterGain`（或新增 `synth.ceremonyDuckGain`）**，保证 AI Stems 与 Synth 回退双模式体验一致；
   - **安全熔断**：任何 duck 租约带自动上限看门狗（`maxHoldMs = 2400ms`），并在 `dismissAllCeremonies()` / `sys_resetGame()` 时强制清空计数恢复 `1.0`，杜绝 BGM 永久变闷。
3. **待补齐的 9 个标准演出音效接口（写入 `src/audio.js`）**：
   - `playRunAwakening()`（D2 低频管风琴铺底 + `D4→F4→A4→D5` 玻璃琴琶音）
   - `playRoundBanner(isBossRound)`（古铜钟单敲 `D4`；Boss 回合叠加降二度紧张低鸣 `D3 + Eb3`）
   - `playBossEntrance(bossId, isBigBoss)`（深渊铜号沉降 + 落地重锤低频冲击 + 金属链响）
   - `playBossBreak()`（水晶护甲炸裂高频噪音脉冲 + `A4→D5→F5` 破防亮和弦）
   - `playBossEnrage()`（`D3→Ab3` 增四度三全音暗黑嘶鸣 + 铁砧重敲）
   - `playBossDefeat(isBigBoss)`（低频内爆收束 + `D4→F4→A4→D5→A5` 凯旋圣咏钟鸣）
   - `playRelicAltar(stage)`（`'open'` 石台轻移泛音 / `'claim'` 宝石共鸣和弦）
   - `playMerchantArrival()`（黄铜提灯双音 `D5→A5` 金属泛音 + 轻微羊皮纸/瓶罐轻碰 Foley）
   - `playRunFinale(outcome)`（`'victory'` D 大调皮卡第第三度解决和弦 `D4-F#4-A4-D5` / `'defeat'` D 小调下行挽歌 `F4→E4→D4→A3`）
   - `playShopPurchase(kind)`（硬币/碎晶落盘清脆双音 + `ALCHEMY_SCALE_HZ` 亮铃）

#### D. 低配 `perfQualityLevel === 'low'` 统一降级矩阵（砍粒子、保主体节奏）

| 视觉/动效通道 | `high`（高配全开） | `medium`（中配收敛） | `low`（低配保帧硬规） | 是否允许省略 |
|---|---|---|---|---|
| **三拍节奏与关键帧时长** | 100% 完整三拍 | 100% 完整三拍 | **100% 完整保留三拍与核心停顿** | **绝对不可省略** |
| **主体元素（立绘/印章/弹珠/炮台/文字）** | 全精度绘制 + 动画 | 全精度绘制 + 动画 | **100% 完整保留（字号/对比度 ≥7.0:1 不变）** | **绝对不可省略** |
| **核心音效 & BGM 闪避** | 全量 SFX + 闪避 | 全量 SFX + 闪避 | **100% 完整保留** | **绝对不可省略** |
| **Canvas `shadowBlur` / CSS `filter: drop-shadow` / `blur`** | `sb(val)` 全开（禁 DOM `blur()`） | `sb(val * 0.6)` | **强制 `0` / `none`**（全量经 `sb()` 门控） | **低配必砍** |
| **粒子/火星/冷雾/浮尘** | 100% 数量 | 55% 数量 | **砍 75%–100%**（环境浮尘=0，爆发火花上限 ≤4 颗） | **低配必砍** |
| **冲击波与扫光层** | 双环/三环冲击波 + 连续扫光渐变 | 单环冲击波 + 扫光 | **单实线像素环（无模糊）**，DOM 扫光改为静帧边框亮闪 | **低配降级** |
| **震屏与 3D 镜头微晃** | 完整幅值（4–12px） | 幅值 ×0.65 | 震屏减半（`≤4px`）且取消高频逐帧抖动/3D 镜头跟拍 | **低配收敛** |
| **Hit-Stop / 慢动作** | `timeScale 0.20–0.26` | `timeScale 0.22–0.28` | **保留时间缩放（零 GPU 开销，爽感核心！）** | **绝对保留** |

---

### 2.4 统一轻量演出总线工程契约（`src/ui/ceremony_director.js`）

为彻底终结 14 个文件各自管理 `setTimeout` 与状态残留的问题，下一轮编码 Swarm 的 **地基工单（P0-0）** 应新建零外部依赖的轻量总线 `src/ui/ceremony_director.js`：

```js
/**
 * 推荐统一接口契约：src/ui/ceremony_director.js
 * - 统一管理全部 L8 DOM 与跨阶段独立演出的生命周期、互斥队列、跳过、PauseLease、G3 护盾与 BGM 闪避
 */
export const CEREMONY_TIER = Object.freeze({ MICRO: 'micro', MID: 'mid', GRAND: 'grand' });
export const CEREMONY_PRIORITY = Object.freeze({
    AMBIENT: 10,     // 商店购入/技能升级
    ROUND: 30,       // 回合横幅/遗物现身
    MERCHANT: 40,    // 神秘炼金商造访/超凡首觉醒/新局觉醒
    COMBAT_PEAK: 60, // 破绽击破/首领狂暴/技能觉醒
    BOSS: 80,        // 首领登场/首领斩杀
    FINALE: 100,     // 通关/失守终局定格（最高优先级，立即清场）
});

// 标准调用契约：
// ceremonyDirector.play(game, {
//     id: 'boss_enrage',
//     tier: CEREMONY_TIER.MID,          // 自动约束上限: micro<=300, mid<=900, grand<=1600
//     priority: CEREMONY_PRIORITY.COMBAT_PEAK,
//     zIndex: Z_INDEX.CEREMONY_COMBAT_FX, // 强制断言 7100 <= zIndex <= 7400
//     durationMs: 780,                  // 内部按 prefers-reduced-motion 自动压缩
//     skippable: true,                  // grand 强制 true；skipGuardMs 默认 120ms
//     acquirePauseLease: false,         // 若 true 则自动申请并在 finally 100% 释放
//     duckBgm: { depth: 0.54, lpfHz: 2200, attackSec: 0.08, releaseSec: 0.30 },
//     mount: (hostEl, ctx) => {},       // 写入 L8 DOM（ctx 暴露 isLowPerf / reducedMotion / skip）
//     onCommit: () => {},               // 跳过或完成前必执行一次的幂等终态收口
//     onCleanup: (info) => {},          // 释放内部 rAF/timer
// });
//
// 阶段切换/重置统一回收（在 phase_switchPhase & sys_resetGame & ui_clearTransientOverlays 调用）：
// ceremonyDirector.dismissAll(game, 'phase_change');
```

---

## 第三篇：全游戏 18 个核心演出节点覆盖度审计矩阵

### 3.1 全游 18 节点体检总表

| # | 演出节点 | 现状评级 | 核心源码文件与入口函数 | 现行时长 & 可跳过 | 目标定额 | 层级/G3/Pause | 听觉 & 闪避 | 低配降级 | 核心问题 / 精修焦点 |
|---|---|---|---|---|---|---|---|---|---|
| **01** | **新局觉醒开场** | **缺失** | `src/game_system.js::sys_initGameStart` (L863) | 0ms / 无 | **T3 1250ms** | 无 → **L8 7250** + G3 | 无 → `playRunAwakening` + 闪避 | 无 → 补齐 | 静默生成敌排直接硬切遗物，无新局仪式与「第 N 世觉醒」1 句微叙事 |
| **02** | **回合切换 / 波次入场** | **有阻断风险** | `src/game_system.js::sys_showRoundStartBanner` (L3276), `index.html` (L4195) | **2200ms 阻塞 / 不可跳过** | **T2 750ms** | L8 7200（困在容器内）+ 禁点 | **0 音效** | 已有 `roundStartBannerGlow` | **超时长阻塞不可跳过**；0 音效；残留 `blur(4px)` / `border-radius:8px` / `0.58rem` 小字 |
| **03** | **首领预警与登场** | **有阻断风险** | `src/game_phase.js:1883`, `src/entities/enemy.js:905/8637`, `src/spawn_system.js:4576`, `index.html:4166`, `src/ui_system.js:982` | 1500ms Canvas / 不可跳过；**DOM 死代码** | **T3 1450ms** | `#boss-entrance-overlay` (7100) **零调用** | 仅 `music.impact` | 仅 `sb()` | **`#boss-entrance-overlay` 全仓死代码** + 清除类名拼错；无立绘/破绽谱卡片；不可跳过 |
| **04** | **首领破绽击破** | **偏弱** | `src/combat_system.js::combat_updateBossVulnerabilityProgress` (L5778), `src/game_system.js:2810` | ~300ms 慢镜（常被冷却吞） | **T2 520ms** | Canvas + 缺 L8 7150 | 仅 `playTone(115)` | 依赖全局慢镜 | 被 `2200ms` 普通暴击慢动作冷却误吞；弱单音；缺部位碎裂片与破甲印章横幅 |
| **05** | **首领半血狂暴切阶段** | **偏弱** | `src/combat_system.js::combat_triggerBossEnrage` (L8524), `src/config.js:916` | ~250ms 瞬发 / 无 | **T2 780ms** | Canvas + Toast | 仅 BGM 升 144BPM，**0 SFX** | 15 火星无降级 | 阈值 `0.2` 易被一发秒过；零慢动作/零震屏/零咆哮音/零血红暗角切镜 |
| **06** | **首领斩杀与掉落** | **偏弱** | `src/combat_system.js::_triggerDeathFX` (L8747), `src/game_system.js::sys_dispatchEnemyDeathLoot` (L2593) | ~500ms 内爆 / 无 | **T2 850ms** | Canvas + 缺 L8 7150 | 通用 `playExplosion` | Boss 豁免上限 | 缺斩杀 320ms 终结慢镜（Kill Cam）与「首领讨伐」金印；掉落弹珠包仅弹 Toast |
| **07** | **遗物祭坛现身与择物** | **缺失** | `src/ui/shop.js::ui_showRelicSelection` / `ui_selectRelic` (L183–585) | 0ms 硬切 / 无 | **T2 550ms/420ms** | L2 1050 + PauseLease | **0 音效** | 无 | 开坛硬切无错峰翻牌；择物零光束/印章反馈、0 音效；遗留移动端隐式二次点击 |
| **08** | **弹珠分馏出货 / 高稀有慢动作** | **标杆** | `src/ui/gacha_ceremony.js` (L83, L1175, L2431, L3056, L3907) | 动态分段 + 一键跳过 | **标杆保持** | L4 3200 + G3；**缺 PauseLease**；飞珠 `10050` | 完整专属音效；缺闪避 | 已有 `resolveGachaPerfQuality` | 标杆；仅需补 `PauseLease` + 飞珠改 `3210` + 高稀有慢镜接 BGM 闪避 |
| **09** | **研磨连胜蓄能与接球滚槽** | **标杆** | `src/game_phase.js` (L4168, L4415–4570), `src/render_system.js:1795` | 105+295~340ms 自动续流 | **标杆保持** | Canvas 安全区 | `playCatchRailRoll`/`Latch` | 部分粒子缺 `low` 裁切 | 标杆；补齐 `phase_spawnBallChargeOrb` 低配火花减半与连射突破 `sb()` 守卫 |
| **10** | **钉板退场切试车台** | **标杆** | `src/game_phase.js:4658/4720`, `src/render_system.js:1992`, `src/ui/bullet_showcase.js:1574` | 340+420+180+350ms（快进减半） | **标杆保持** | Canvas → L4 3500；**缺 PauseLease** | 仅切弹 `playTone` | 沙盒继承 `perfQualityLevel` | 标杆；补 `PauseLease` + 钉板上折黄铜卷帘轻响 + 炮台伸出液压锁音 |
| **11** | **熔炉合成 3D 进化与 Fever** | **标杆** | `src/ui/plinko_fusion_ui.js` (L121, L1610–1670, L2820, L3615) | Fever 1.75s；3D ~2.5–5.2s 可按钮跳过 | **标杆保持** | L4 3300 + G3 + PauseLease | 完整 Fever/进化音效；缺闪避 | 已有 `resolveForgePerfQuality` | 标杆；补画布轻点跳过 3D 进化 + 提示文案 + 进真理之书冻结 `dt` + Fever 闪避 |
| **12** | **属性精炼首次觉醒** | **偏弱** | `src/combat/ammo_refinement.js:1471`, `src/combat/ammo_vault.js:605–690` | 0ms 静态刷新 | **T3 1350ms**（首觉）/ **T2 520ms**（升阶） | L4 3400 **缺 PauseLease**；缺 L8 7250 | 已有 `playRefineOutcome` | 无 | **8 大超凡首觉醒无专属揭晓仪式**（仅 Toast）；淬火失败缺微裂震动；弹药库缺 PauseLease |
| **13** | **符文锻铁塑形 / 超锻 / 爆胚** | **标杆** | `src/ui/rune_anvil_ui.js` (L655, L2205–2337), `src/spawn_system.js` (L449–645) | 即时锤击 + 240ms 防误锁；碎晶 860ms | **标杆保持** | L4 3350 + G3 + PauseLease + 冻结摆锤 | 完整 D 小调 10 阶 + 爆胚音；缺闪避 | 实测降幅 31.4% | 标杆；T3/T4 落锤与神匠封炉接入 BGM 短时闪避放大爆发感 |
| **14** | **神秘炼金商造访** | **标杆** | `src/ui/merchant_ceremony.js` (L71, L514–645) | 1400ms（减弱 450ms）任意跳过 | **标杆保持** | L8 7250 + G3 7 事件 | 裸 `playTone` 双音；缺闪避 | **未消费 `perfQualityLevel`** | 标杆；升级音效为 `audio.playMerchantArrival()` + BGM 闪避 + 补低配关扫光位移动画 |
| **15** | **主动技能解锁 / 升级 / 释放** | **有阻断风险** | `src/combat_system.js` (L1853, L1925, L2028, L2382, L8397) | 释放 200ms 闪屏；解锁/升级仅 Toast | **T2 560ms**（觉醒）/ **T1 280ms**（升级/起手） | **越界埋入底栏背后**（`H-88`/`H-92`） | 通用 `playPowerup(4/5)` | 已有 `quality` 粒子裁剪 | **炮口点火坐标越界被底栏遮挡**；2/3 槽解锁与升级缺仪式；释放无 120ms 起手聚能 |
| **16** | **机械炮台换弹** | **标杆** | `src/combat_system.js:7191`, `src/pixel/emplacement_reload.js:60–140`, `src/ui/hud.js` | **260ms** 非阻塞自动归零 | **标杆保持** | Canvas + L0 Dock 42 | 立体声 `playCatchSlotLatch` | 补 `low` 减辉光 | Ver 15.1 新晋微演出标杆；仅补低配简辉光与长按 360ms 微先兆反馈 |
| **17** | **局内商店购入** | **有阻断风险** | `src/ui/run_shop.js:550–649`, `src/ui/marble_shop.js:137–286` | `run_shop` 0ms 消失；`marble_shop` 350ms/珠 | **T1 260ms**（购入）/ **T2 650ms**（开包） | **`dialog.showModal()` 阻断 L8** | **双商店均 0 音效** | 无 | **原生 Top Layer 活埋 Toast/图鉴**；购入零音效零飞入动画，商品凭空 `splice` |
| **18** | **通关 / 死亡结算** | **缺失** | `src/game_phase.js:2783–2807/3425`, `src/ui/game_over.js:44–272` | **50ms 硬切**静态页 | **T3 1300ms** 终局定格 + 进页滚动入账 | L2 1030；缺 L8 7250 终局定格 | **0 终局音效 / BGM 未切** | 无 | 50ms 粗暴硬切；无防线崩毁/通关金印演出、无战利品数字滚动、残留英文与 Emoji |

---

### 3.2 逐节点深度审计卡与精修施工设计（#01–#18）

#### 节点 #01 · 新局觉醒开场【现状：缺失 · 优先级 P1】
- **源码实证**：`src/game_system.js::sys_initGameStart` (L863–906) 与 `src/ui_system.js` (L2686–2688) 在点击「开始炼金」后直接执行 `spawn_spawnEnemyRowAt` 并立即跳入 `sys_startRoundStartResolver()` → `#phase-relic`，全程零开场定调演出。
- **三拍精修方案（T3 大演出，总长 `1250ms`，可任意轻点跳过）**：
  - **Beat 1 先兆（`0–200ms`）**：L8 `7250` `#run-awakening-overlay` 黑曜石星盘暗幕淡入，中央炼金圆环自外向内收缩，触发 `audio.playRunAwakening()` 低频管风琴铺底 + BGM 闪避（`-4.5dB`）。
  - **Beat 2 高潮（`200–980ms`）**：中央裂开暖金「晶石密钥」像素纹章脉冲，浮现单行章节标题（如 `第 1 幕 · 余烬边镇`）与 1 句轻量化「第 N 世觉醒」碎片记忆闪回（预留对接 `01_overall_story_arc_and_npcs.md`，≤18 字，绝不堆文字墙）。
  - **Beat 3 收束（`980–1250ms`）**：暗幕向四周卷开淡出，无缝露出 `#phase-relic` 初始遗物祭坛，释放 BGM 闪避。
- **涉及文件与函数**：`src/ui/ceremony_director.js`、`src/game_system.js::sys_initGameStart`、`src/audio.js::playRunAwakening`。
- **低配 & 验收**：`low` 档关闭背景星尘，仅保留密钥静态像素纹章 + 字幕淡入；跳过即刻进入初始遗物选择且不重复生成初始敌排。

#### 节点 #02 · 回合切换 / 波次入场【现状：有阻断风险 · 优先级 P0】
- **源码实证**：`src/game_system.js::sys_showRoundStartBanner` (L3276–3450) 与 `index.html` (L4195–4346)：① 默认 `durationMs = 2200ms` 且 `this._roundStartBannerActive = true` 硬阻塞战斗开始；② `#round-start-banner` 设置 `pointer-events: none !important` 导致玩家完全无法跳过 2.2s 等待；③ 全程 0 音效；④ 使用 `filter: blur(4px)`、`border-radius: 8px`、`.round-start-threat-kicker` `0.58rem`（<10px 地板）；⑤ DOM 困在 `#game-container` 内。
- **三拍精修方案（T2 中演出，总长压至 `750ms`，Boss 回合 `900ms`，支持轻点即刻跳过放行开火）**：
  - **Beat 1 先兆（`0–140ms`）**：移挂 `document.body` L8 `7200`，硬直角锻铁古铜横带自中轴水平展开（`scaleX: 0.2→1`，彻底删除 `filter: blur()` 与圆角），敲响 `audio.playRoundBanner(isBossRound)`。
  - **Beat 2 高潮（`140–550ms`）**：展示 `第 X 回合` + 紧凑 Boss 倒计时纯 ICON 徽标（字号全部 ≥10.5px）；`120ms` 防误触窗后任意轻触直接跳过并进入 `finishBanner()`（不再死等 2.2s）。
  - **Beat 3 收束（`550–750ms`）**：横带快速淡出收束，同步清除 `_roundStartBannerActive` 并激活战斗炮台，保留 80ms 事件吸收窗防穿透误射。
- **涉及文件与函数**：`src/game_system.js::sys_showRoundStartBanner`、`index.html` `#round-start-banner` 样式、`src/audio.js::playRoundBanner`。
- **低配 & 验收**：`low` 档禁用金光扫边保留硬边展带；断言 `durationMs <= 900`、点击立即清零 `_roundStartBannerActive`、零 `blur()`、零 `<10px` 字体。

#### 节点 #03 · 首领预警与登场【现状：有阻断风险 · 优先级 P0】
- **源码实证**：`src/game_phase.js:1883–1904` 激活 `pendingBoss.entranceTimer = 90`（1.5s）并发射 `boss:spawned`，`src/entities/enemy.js:905–932/8637–8695` 绘制坠落与红圈裂纹，`src/spawn_system.js:4576–4680` 触发 `spawn_triggerBossEntranceShockwave` 并将周围普通怪转化为随从。但 **`index.html:4166–4192` 的 `#boss-entrance-overlay` 与 `.boss-entrance-active` 在全仓完全未接线调用**，且 `src/ui_system.js:985` 错写 `classList.remove('active')`！玩家面对 Boss 仅看到一条普通 Toast 和无名牌坠落。
- **三拍精修方案（T3 大演出，总长 `1450ms`，接入 `CeremonyDirector` 支持随时轻点/按键跳过并同步瞬移落地）**：
  - **Beat 1 先兆警报（`0–240ms`）**：激活 `#boss-entrance-overlay`（L8 `7100`）：暗红炼金警戒暗角展开 + 顶部/底部黑曜石警戒齿条滑入 + `audio.playBossEntrance(bossId, isBigBoss)` + BGM 闪避（`-5.5dB`）+ 战场顶缘红光警示脉动。
  - **Beat 2 威压登场（`240–1130ms`）**：Boss 实体按 `easeOutQuart` 重锤坠落触发 `spawn_triggerBossEntranceShockwave` 与 `10px` 震屏；同步在 L8 居中偏上展示「首领威压铭牌卡」（Boss 像素立绘 + 中文尊号 + **2 枚超大破绽属性 7×7 ICON** + 1 句 ≤14 字旧时代台词预留位，零长文！）。
  - **Beat 3 洁净收束（`1130–1450ms`）**：铭牌收拢化作顶栏 Boss 情报徽条脉冲，暗角淡出并释放 BGM 闪避切换至完整 `boss_calm`（132 BPM）；若玩家中途轻点跳过，直接把 `boss.entranceTimer = 0`、`boss.pos.y = boss.dropTargetY` 并立即补触发一次性 `spawn_triggerBossEntranceShockwave`（零跳过逃课风险！）。
- **涉及文件与函数**：`src/ui/ceremony_director.js`、`src/game_phase.js::phase_startCombatPhase`、`src/ui_system.js:982`（修正清理）、`src/entities/enemy.js:905`、`src/audio.js::playBossEntrance`、`index.html:4166`。
- **低配 & 验收**：`low` 档关闭裂纹 `shadowBlur` 与副冲击波环，保留主体坠落 + 铭牌 + 破绽 ICON；验收必须断言 `#boss-entrance-overlay` 真实挂载与卸载、跳过仍保证 `_entranceShockwaveFired === true`。

#### 节点 #04 · 首领破绽击破【现状：偏弱 · 优先级 P0】
- **源码实证**：`src/combat_system.js::combat_updateBossVulnerabilityProgress` (L5778–5826) 击破破绽时清盾、施加 2 回合禁疗、并调用 `combat_triggerBigDamageSlowMo(..., 'break', ...)`。缺陷：① `src/game_system.js:2825` 的 `2200ms` 冷却未给 `isBossBreak` 传 `bypassCooldown: true`，实战高频连射时破绽击破经常被前 0.5 秒的普通暴击冷却吃掉；② `combat_triggerBigDamageSlowMo` 仅播放 `audio.playTone(115, 'sine', 0.16, 0.18)` 闷响，毫无碎甲爆裂爽感；③ 除飘字外无专属视觉爆发。
- **三拍精修方案（T2 中演出，总长 `520ms`，非阻塞自动续流）**：
  - **Beat 1 破甲骤停（`0–140ms`）**：强制 `bypassCooldown: true` 触发 `timeScale = 0.18` 子弹时间 + Boss 受击白闪 3 帧 + 曝光部位中心亮起金白裂纹十字芒；触发 `audio.playBossBreak()` 与短时 BGM 闪避（`-4.5dB`）。
  - **Beat 2 碎甲爆发（`140–360ms`）**：从 Boss 破绽部位向四周崩射 8–12 块金属护甲像素碎片 + 金色双环冲击波 + `8px` 震屏；L8 `7150` 顶部偏中弹出无阻断「⚔ 破绽击破 · 破甲/禁疗 2 回合」硬边金铜微横幅（`pointer-events: none`）。
  - **Beat 3 恢复连攻（`360–520ms`）**：`timeScale` 平滑回弹至 `1.0`，横幅向两侧拉薄淡出，Boss 进入高亮暴露易伤态，释放 BGM 闪避。
- **涉及文件与函数**：`src/combat_system.js::combat_updateBossVulnerabilityProgress`、`src/game_system.js::combat_triggerBigDamageSlowMo`、`src/audio.js::playBossBreak`。
- **低配 & 验收**：`low` 档碎片上限降至 3 块、去 `shadowBlur`，但 **100% 保留 `0.18×` 慢镜与碎甲音**；单测断言在普通暴击慢镜后 200ms 内触发破绽击破仍 100% 放行。

#### 节点 #05 · 首领半血狂暴切阶段【现状：偏弱 · 优先级 P0】
- **源码实证**：`src/combat_system.js::combat_checkBossPhaseChange` / `combat_triggerBossEnrage` (L8508–8615) 与 `src/config.js:916` (`bossEnrageHpRatio: 0.2`)：触发时仅画 1 圈红波、15 颗红火花、飘字 `'❗狂暴'` 与 `showToast`；**零顿帧、零震屏、零专属狂暴音效、零二阶段形态切换视觉张力**。此外 `0.2` 血线在 Ver 15.1 高爆发构建下极易一发打穿跳过狂暴演出（建议与关卡数值协同：常规 20 关可保持或微调至 `0.35`，100 关 Boss 统一按 `0.50` 半血二阶段锁血保护 1 帧保证必见演出）。
- **三拍精修方案（T2 中演出，总长 `780ms`，非模态自动续流）**：
  - **Beat 1 濒危蓄势（`0–180ms`）**：触发 `0.24×` 短慢镜 + 血红暗角呼吸拉入（L8 `7150`，`pointer-events: none`）+ Boss 轮廓暗红热核高频闪烁 + `audio.playBossEnrage()` 三全音起手嘶鸣 + BGM 闪避并切入 `boss_rage`（144 BPM）。
  - **Beat 2 狂暴爆发（`180–560ms`）**：向全场扩散血红/暗金双冲击波 + `9px` 震屏 + L8 居中偏上横切窄条「☠️ 狂暴二阶段 · [首领专属狂暴词条短标]」（例：`护盾翻倍·烈焰溅射` / `全屏吞噬`）；Boss 表面持久挂载狂暴暗红炼金燃环。
  - **Beat 3 紧迫收束（`560–780ms`）**：血红横条急速淡出、恢复 `timeScale = 1.0`、释放 BGM 闪避以满音量 144 BPM 狂暴乐章承接 Boss 立即行动。
- **涉及文件与函数**：`src/combat_system.js::combat_triggerBossEnrage`、`src/audio.js::playBossEnrage`、`src/ui/ceremony_director.js`。
- **低配 & 验收**：`low` 档粒子由 15 降为 4、单环波，保留慢镜/暗角/横条/音效；断言同一 Boss 只触发一次且不阻塞玩家后续回合。

#### 节点 #06 · 首领斩杀与掉落【现状：偏弱 · 优先级 P1】
- **源码实证**：`src/combat_system.js::_triggerDeathFX` (L8747–8769) 触发 `DeathExplosion('boss')`、`triggerScreenShake(12)`、`audio.playExplosion()`；`src/game_system.js::sys_dispatchEnemyDeathLoot` (L2593–2623) 生成 `RuneLoot`、入队弹珠包（仅弹 Toast）、发射 `BOSS_DEFEATED`（`music.downlifter(0.8)`）；`spawn_system.js:231` 弹射 6 块 `RuneShardDrop` 飞囊。**短板**：缺少「致命一击定格慢动作（Kill Cam）」与「首领讨伐」高潮印章，导致打死 20 回合大 Boss 与打死精英怪的瞬间听觉/时序落差不够震撼。
- **三拍精修方案（T2 中演出，总长 `850ms`，非阻塞自动续流）**：
  - **Beat 1 致命定格（`0–240ms`）**：斩杀瞬间强制 `timeScale = 0.16` 终结慢镜（豁免冷却）+ 战场暗化压底 + Boss 本体白炽裂解膨胀 + `audio.playBossDefeat(isBigBoss)` 低频吸能 + BGM 闪避（`-6dB`）。
  - **Beat 2 内爆与金印（`240–620ms`）**：`DeathExplosion('boss')` 完整坍塌爆裂 + `12px` 震屏 + 6 块 `RuneShardDrop` 与符文/弹珠包实体化光弧四散飞出；L8 `7150` 弹出无阻断古铜金印横幅「✦ 首领讨伐 · [首领名]」+ 战利品纯 ICON 徽章（`🔮×N · ⚪×3包`）。
  - **Beat 3 凯旋收束（`620–850ms`）**：`timeScale` 恢复 `1.0`，金印淡出，6 块碎晶汇入顶栏囊袋完成连续累加音阶，BGM 顺滑回落至 `combat` / `sanctuary`。
- **涉及文件与函数**：`src/combat_system.js::_triggerDeathFX`、`src/game_system.js::sys_dispatchEnemyDeathLoot`、`src/audio.js::playBossDefeat`。
- **低配 & 验收**：`low` 档关闭雾气粒子、震屏 `≤4px`，保留 `0.16×` 终结慢镜、内爆轮廓、金印与凯旋钟鸣。

#### 节点 #07 · 遗物祭坛现身与择物【现状：缺失 · 优先级 P1】
- **源码实证**：`src/ui/shop.js::ui_showRelicSelection` (L183–414) 与 `ui_selectRelic` (L439–585)：打开仅硬切 `overlay.style.display = 'flex'`；选中领取仅 `showToast('获得遗物: ...')` 并立刻关闭；全程 **0 音效、0 动效**；且移动端保留隐式二次点击提示，破坏仪式流畅度。
- **三拍精修方案（开坛 T2 `550ms` + 择物 T2 `420ms`）**：
  - **开坛三拍（`550ms`）**：Beat 1（`0–140ms`）黑曜石石台底幕渐显 + `audio.playRelicAltar('open')` → Beat 2（`140–410ms`）3 枚遗物石碑按 `0ms / 75ms / 150ms` 错峰上浮翻亮（按稀有度闪过白铁/秘银/秘紫/鎏金/血红边辉）→ Beat 3（`410–550ms`）默认预选中位卡片点亮古铜框，立即可交互（零锁定等待）。
  - **择物三拍（`420ms`）**：点击底部显式主 CTA「✦ 领取」后，Beat 1（`0–100ms`）未选中 2 卡暗退下沉，选中遗物卡金框高亮升起 → Beat 2（`100–280ms`）播放 `audio.playRelicAltar('claim')` + 古铜光环迸发 + 遗物图标微缩向顶栏遗物囊方向飞出 → Beat 3（`280–420ms`）祭坛淡出释放 `PauseLease` 并接续下一流程（且若玩家在 280ms 内连点立即直接结算不卡死）。
- **涉及文件与函数**：`src/ui/shop.js::ui_showRelicSelection` / `ui_selectRelic`、`src/audio.js::playRelicAltar`、`src/styles/pixel_theme.css`。
- **低配 & 验收**：`low` 档取消卡牌 3D 翻转仅做快速错峰淡入；断言 `relicSession.settled` 幂等防双领，且 `PauseLease` 100% 释放。

#### 节点 #08 · 弹珠分馏出货 / 高稀有慢动作【现状：标杆 · 优先级 P1 治理】
- **源码实证**：`src/ui/gacha_ceremony.js` 已是全游物理机关演出的顶级标杆（166px 距离感应幂次发光、黄金密道 5 扣夹音阶、`triggerRareSpotlight` 0.20×–0.30× 慢镜聚光灯、`skipBtn` 跳过、`resolveGachaPerfQuality` 低配降级）。
- **仅余 3 项架构合规精修（保持标杆零回退）**：
  1. **补齐 `PauseLease`**：`openGachaDrawCeremony` 入口申请 `game.sys_acquirePauseLease('gacha_ceremony')`，关闭释放；检测到 L7 真理之书打开时冻结物理 `dt = 0`；
  2. **清理野值 `z-index: 10050`**：将 L3767 飞珠层改为 `Z_INDEX.OVERLAY_GACHA_FLYER (3210)`；
  3. **接入 BGM 闪避**：`triggerRareSpotlight` 激活期间（`540–780ms`）申请轻度闪避（`-4.5dB`），聚光灯结束自动释放，让 `playGachaGoldenReveal` 更通透。

#### 节点 #09 · 研磨连胜蓄能与接球滚槽【现状：标杆 · 优先级 P2 精修】
- **源码实证**：`src/game_phase.js::phase_spawnBallChargeOrb` (L4168–4286)、`_beginBallCatchRoll` / `_stepBallCatchRoll` (L4415–4570)、`src/render_system.js::render_drawGatheringCatcherRail` (L1795–2180) 已实现能量球弯弧直吸弹珠、连射突破冲击波、`105ms` 漏斗 + `295–340ms` 动态 N 槽物理滚槽、世界光影锁定与黄铜锁音。
- **2 项微精修**：
  1. 在 `phase_spawnBallChargeOrb` 回调（L4237、L4257）接入 `this.perfQualityLevel === 'low'`：低配下吸收火花由 3 减为 1，连射突破火花由 12 减为 4，并确保突破环使用 `sb()`；
  2. 连续 3 次及以上连射突破（`tier >= 3`）时叠加 `2px` 轻震屏与 D 五声高八度亮音，强化高连胜滚雪球手感。

#### 节点 #10 · 钉板退场切试车台【现状：标杆 · 优先级 P1 治理】
- **源码实证**：`src/game_phase.js` (`_gatheringExitTransition` `holdMs:340/140, exitMs:420/180`, L4658–4771) 与 `src/ui/bullet_showcase.js` (`fromExit` `180ms` 淡入 + `triggerTurretExtend` `~350ms` 炮台自 1 号弹珠伸出, L1574–1591) 构成了全游最惊艳的无缝空间转场。
- **2 项精修**：
  1. `openBulletShowcaseModal` 补齐 `PauseLease`（`'bullet_showcase'`）与退出清理；
  2. 在 `boardExitProgress` 跨过 `0.01`（钉板开始向上收折瞬间）播放低沉黄铜机械卷帘上拉音，炮台 `turretExtendProgress` 抵达 `0.95` 时播放轻脆炮膛锁定卡扣音，实现视听 100% 咬合。

#### 节点 #11 · 熔炉合成 3D 进化与 Fever【现状：标杆 · 优先级 P1 精修】
- **源码实证**：`src/ui/plinko_fusion_ui.js` 的 Fever `1.75s` 紫金双爆脉冲、往返游标逐槽递升音阶、气压表针高频震颤、以及 3D 透视慢动作逐颗特写（`0.24×`、零收益直跳、已持 `PauseLease` 与 `resolveForgePerfQuality`）均为标杆级实现。
- **3 项体验精修**：
  1. **补齐画布任意轻点跳过 3D 进化**：当 4–6 种属性参与进化时 `showcaseTotalDuration` 可达 `~4.5–5.2s`，目前仅能点底部 `els.action` 跳过；在 `evolving` 态给舞台画布绑定 `pointerdown`（120ms 防误触窗）直跳 `completeEvolutionToSettled()`，并在舞台底角显示 `轻触跳过进化`；
  2. **L7 真理之书冻结时钟**：在 `drawFrame` (L2827) 检测 `game._overlayTruthBookOpen` 时令 `dt = 0`，防止查阅图鉴时后台物理继续下落；
  3. **Fever 爆发与 3D 融核峰值接入 BGM 闪避**（`-4.5dB`, `600ms`）。

#### 节点 #12 · 属性精炼首次觉醒【现状：偏弱 · 优先级 P0】
- **源码实证**：`src/combat/ammo_refinement.js::applyRefinementToBullet` (L1471–1515) 已精确返回 `newlyDiscovered` 与 `succeeded`，`src/combat/ammo_vault.js` (L605–632) 已接入 `audio.playRefineOutcome(res.succeeded, !!res.newlyDiscovered)`，但视觉表现仅有顶部 Toast + 列表原地重绘！玩家解锁游戏最顶级的 **8 大超凡精炼形态（疾风/飞剑/集束星雨/熔核/冰棺/磁暴/瘟疫/棱镜）** 时毫无史诗感！且 `openAmmoVaultModal` (L638) 缺失 `PauseLease`。
- **三拍精修方案（首次觉醒 T3 `1350ms` 可跳过；常规升阶/微裂 T2 `480ms`）**：
  - **首次觉醒（`res.succeeded && res.newlyDiscovered`，L8 `7250` `#refinement-awakening-overlay`）**：
    - **Beat 1 炉核坍缩（`0–220ms`）**：黑曜石暗室拉入，旧普通弹珠居中高速蓄能并向内坍缩，BGM 闪避（`-5.5dB`）。
    - **Beat 2 超凡降临（`220–1050ms`）**：超凡专属主色（按 `00_unified_ui_design_standard.md §1.3B` 8 大色盘）棱镜爆裂 + `drawCompositeAmmo` 放大 `2.2×` 展示新生超凡实效球体 + 尊金标题「✦ 超凡形态首次觉醒 · [形态名 Ⅰ]」+ 1 行核心机制短标 + 底部 `轻触任意处跳过`；触发 `playRefineOutcome(true, true)` 强化和弦。
    - **Beat 3 铭刻收束（`1050–1350ms`）**：光环收敛回弹药库卡片位并点亮 `📖 已收录真理之书` 徽闪，释放 BGM 闪避。
  - **常规升阶（`480ms`）**：卡片原地金环扩散 + 罗马数字 `Ⅰ→Ⅱ→Ⅲ` 浮雕跳变。
  - **淬火微裂失败（`420ms`）**：卡片暗红震颤 `±4px` + 裂纹闪线 + `+15% 保底` 翠金护盾胶囊亮起，缓和挫败感。
  - **补齐架构**：`openAmmoVaultModal` 入口申请 `PauseLease('ammo_vault')` 并在关闭时释放。
- **涉及文件与函数**：`src/combat/ammo_vault.js` (L605–666)、`src/ui/ceremony_director.js`、`src/audio.js::playRefineOutcome`。
- **低配 & 验收**：`low` 档去掉外围星尘粒子保留超凡实效弹珠大特写与主色硬边光框；断言 `newlyDiscovered === false` 不重复弹全屏首觉演出。

#### 节点 #13 · 符文锻铁塑形 / 超锻 / 爆胚（含碎晶飞囊）【现状：标杆 · 优先级 P2 精修】
- **源码实证**：`src/ui/rune_anvil_ui.js`（Ver 15.1 已完成完整石砌铁匠工坊、地面圆阵 T1–T4 逐层点亮、`pointerdown` 零延迟 + 240ms 防双击锁、D 小调 10 阶音阶、24 块冷灰爆胚、低配实测 -31.4% ops、`PauseLease` + G3 + 真理之书冻结摆锤）与 `src/spawn_system.js::RuneShardDrop` 四阶段碎晶飞囊均已是全游最高水准标杆。
- **2 项微精修**：
  1. 在 `overforged (tier >= 3)` 与 `masterwork (T4)` 落锤瞬间申请短时 BGM 闪避（`-5dB`, `500ms`），并在 `shattered` 爆胚时令 BGM 瞬间低通下沉 `320ms` 强化冷灰寂静反差；
  2. `masterwork` 420ms 自动封炉的 `setTimeout` (L2329) 改由会话级句柄追踪并在 `closeRuneAnvilForge` 时 `clearTimeout`，杜绝极快手动关闭的孤儿定时。

#### 节点 #14 · 神秘炼金商造访【现状：标杆 · 优先级 P1 精修】
- **源码实证**：`src/ui/merchant_ceremony.js`（Ver 15.1 已落盘）严格挂载 L8 `7250`、`1400ms` / `450ms`（减弱动效）、暖金提灯光束扫门 + 程序化兜帽琥珀瞳立绘 + G3 7 事件止泡 + 任意轻点/键盘跳过 + `WeakMap` 清理，是 L8 大演出的最佳样板。
- **3 项微精修**：
  1. 将 L498 `playLanternChimeSfx()` 的裸 `setTimeout + playTone(587.33/880)` 升级为 `audio.playMerchantArrival()`（D 小调提灯泛音 + 瓶罐轻碰）并接入 `CeremonyDirector` 统一 BGM 闪避（`-4dB`）；
  2. 读取 `game?.perfQualityLevel === 'low'`：低配给 `.mac-beam` 添加 `.is-low-perf` 关闭位移动画，仅保留静态暖金顶光与立绘卡片淡入；
  3. 确认在 `src/ui_system.js::ui_clearTransientOverlays` 与阶段切换钩子统一调用 `dismissMerchantArrivalCeremony(this)`，并在 `ui_showNormalWorkshopDispatch` 进入三仪殿前确保 `120ms` 跳过保护窗防误点进第 4 席位。

#### 节点 #15 · 主动技能解锁 / 升级 / 释放【现状：有阻断风险 · 优先级 P0】
- **源码实证**：
  - **严重空间 Bug**：`src/combat_system.js:1858`（`combat_playOverloadChamberVFX`: `const cy = Math.max(90, this.height - 92)`）与 `L1932`（`combat_playSkillCastVFX`: `Math.max(90, this.height - 88)`）未消费 `this.cannonBaseY` / `playfieldBottomReservePx`！在 `375×667` 下 `cannonBaseY = 533`，底栏占 `571..667`，而 `height - 88 = 579` 直接把技能释放点火特效埋在了 `#combat-marble-dock` 后方！
  - **仪式断层**：`firstSkillChargeUnlocked` (L8397) 首次满条觉醒尚有基础金环+闪屏，但 **2/3 号技能槽解锁、遗物/商店解锁新技、以及 `combat_upgradeSkill` (L2382) Lv1→Lv3 升级** 仅靠普通 Toast + 通用 `playPowerup`；技能释放（`combat_activateSkill` L2028）零先兆起手，点击后直接硬出结果。
- **三拍精修方案**：
  - **坐标根治（P0 必修）**：`combat_playOverloadChamberVFX` 与 `combat_playSkillCastVFX` 默认锚点强制改为 `y = Number.isFinite(this.cannonBaseY) ? this.cannonBaseY : Math.max(90, this.height - (this.playfieldBottomReservePx || 104) - 38)`，彻底浮出底栏之上！
  - **技能释放三拍（T1 `280ms` 非阻塞）**：Beat 1（`0–90ms`）炮台蓄能环向炮口聚束 + 技能键按下回弹 + 流派起手短音 → Beat 2（`90–210ms`）技能主色点火波从真实炮口爆发 + 对应流派核心表现（雷霆闪幕/重力反推波/过载金镀）→ Beat 3（`210–280ms`）收束恢复。
  - **技能首次觉醒 / 新槽解锁（T2 `560ms` 非阻塞）**：L8 `7150` 顶部偏下弹出紧凑「⚡ 主动技觉醒 · [像素印记] [技能名]」古铜徽带（`pointer-events: none`），同时技能槽底栏对应按钮播放 `420ms` 鎏金描边充能脉冲 + D 小调上升三和弦。
  - **技能升级 Lv1→Lv3（T1 `280ms`）**：在 `SkillUpgradeSheet` 卡片原地播放宝石点 `●` 点亮冲击微环 + 数值差值金闪，不再仅靠静默刷新。
- **涉及文件与函数**：`src/combat_system.js::combat_playOverloadChamberVFX` / `combat_playSkillCastVFX` / `combat_activateSkill` / `combat_upgradeSkill` / `combat_skillCharge_tryAward`、`src/ui/hud.js`。
- **低配 & 验收**：G9/G11 断言技能点火 Y 坐标严格 `<= cannonBaseY + 6 <= marbleDockRect.top - 8`；`low` 档保留炮口单环点火与流派主光。

#### 节点 #16 · 机械炮台换弹【现状：标杆 · 优先级 P2 精修】
- **源码实证**：Ver 15.1 已在 `src/combat_system.js::combat_swapAmmoSlot` (L7191–7283) 与 `src/pixel/emplacement_reload.js::beginMechSwapAnim` / `readMechSwapAnim` (L60–140) 落地 `260ms` 黄铜机械供弹导轨换弹微演出（`pawlOpen` 0–88ms → `out/inProgress` + `120°` 齿轮啮合 → `lockFlash` + `lcdFlash` 187–260ms + 左右立体声卡扣音），并自带完整中断自清零。
- **2 项微精修**：
  1. 在画布绘制 `lockFlash` / `lcdFlash` 处接入 `game.perfQualityLevel === 'low'`（低配取消 `shadowBlur` 改用 1px 硬亮金描边）；
  2. 为 `360ms` 长按进详情补充微弱机械刻度声与 `260ms` 处的轻震/边框提亮先兆，让轻点换弹与长按检视的手感界限更清晰。

#### 节点 #17 · 局内商店购入【现状：有阻断风险 · 优先级 P0】
- **源码实证**：
  - **Top Layer 阻断 Bug**：`src/ui/marble_shop.js:274` 仍使用 `dialog.showModal()` 原生 Top Layer，直接遮死 L8 `#toast`（`7500`）与 L7 真理之书（`6100`）；
  - **双商店零反馈**：`src/ui/run_shop.js::_ui_buyRunShopResource` / `ui_buyRunShopItem` (L550–649) 购入任何符文/钉板模块/主动技能/槽位时 **0 音效、0 视觉演出**，商品卡直接 `inventory.splice(idx, 1)` 瞬间蒸发；`src/ui/marble_shop.js::revealNext` (L137–150) 虽有 350ms 逐颗翻珠与跳过钮，但同样 **0 音效、0 稀有度光效**。
- **三拍精修方案**：
  - **架构清阻断（P0 必修）**：将 `#marble-shop-dialog` 从原生 `<dialog>.showModal()` 改为受控 `div[role="dialog"][aria-modal="true"]` 挂载至 `document.body` L3 `Z_INDEX.MARBLE_SHOP (2220)`，配齐 G3 6 事件护盾 + `PauseLease`；统一 `#run-shop-overlay` 至 L3 `2210`。
  - **单项购入微演出（T1 `260ms`，不阻塞连续购买）**：
    - **Beat 1（`0–60ms`）**：商品卡古铜金框瞬闪 + 顶栏碎片数跳减动画 + `audio.playShopPurchase(item.kind)` 清脆碎晶落盘音；
    - **Beat 2（`60–190ms`）**：商品卡原地盖上像素暗金「✓ 已收入」印戳（而非瞬间 `splice` 消失导致列表跳动误点下一项！）并迸射 4–6 颗碎金火花；
    - **Beat 3（`190–260ms`）**：印戳淡暗转入已售出稳定态（或平滑收拢），保留布局稳定零误触。
  - **弹珠盲盒开包（T2 `650ms` 总长，支持一键跳过）**：3 颗弹珠按 `180ms` 错峰翻出并按稀有度配 `ALCHEMY_SCALE_HZ` 递增音高，稀有及以上叠加金色硬边光框脉冲。
- **涉及文件与函数**：`src/ui/marble_shop.js` (L137–286)、`src/ui/run_shop.js` (L550–650)、`src/audio.js::playShopPurchase`。
- **低配 & 验收**：断言全仓零 `.showModal()` 调用；商店内触发 `showToast` 经 `elementFromPoint` 确认 100% 可见；连续点击购买不出现列表跳位误购。

#### 节点 #18 · 通关 / 死亡结算【现状：缺失 · 优先级 P0】
- **源码实证**：`src/game_phase.js:2783–2807` & `L3425–3429` 在标准 20 关通关、试炼 5 关通关或敌人破防越线后，调用 `src/ui/game_over.js::_gameover_triggerPhase` (L44–117)，仅延迟 **`50ms`** 直接 `phase_switchPhase('gameover')` 硬切至静态 `#phase-gameover`！全程 **0 终局定格演出、0 胜负音效、BGM 仍停留在原战斗曲未切换**，且页面残留 `"Standard Run Cleared"` / `"Chapter 1 Cleared"` 英文与 Tailwind 样式。
- **三拍精修方案（战场终局定格 T3 `1300ms` 可跳过 → 结算台滚动入账 `600ms`）**：
  - **支线 A · 胜利通关（`standardVictory` / `tutorialVictory`，L8 `7250` `#run-finale-overlay`）**：
    - **Beat 1 凯旋骤停（`0–240ms`）**：战场慢镜 `0.2×` + 暖金圣光自炮台向全场漫开 + `audio.playRunFinale('victory')` + BGM 闪避并转入 `sanctuary` 柔和尾声；
    - **Beat 2 炼金大成印章（`240–1020ms`）**：黑曜石鎏金卷轴展开，像素金印「✦ 炼金大成 · 试炼凯旋」砸落带微震 + 1 行「第 N 世观测日志 · 突破记录」；支持 `120ms` 后任意轻点直入结算台；
    - **Beat 3 丝滑进账（`1020–1300ms`）**：淡出进入 `#phase-gameover`，结算台核心战果（总伤/击杀/带回碎片）在 `550ms` 内按 `easeOutCubic` 滚动跳数并伴随轻快晶石计数滴答音（点任意处即刻定格全额）。
  - **支线 B · 防线失守死亡（`breachedBy`，L8 `7250` `#run-finale-overlay`）**：
    - **Beat 1 破防定格（`0–240ms`）**：越线敌人红框聚焦 + 防线碎裂红闪 + `8px` 震屏 + `audio.playRunFinale('defeat')` D 小调下行挽歌 + BGM 低通淡出；
    - **Beat 2 失守残响（`240–1020ms`）**：暗红黑曜石幕布合拢，浮现「☠️ 防线失守 · 第 X 回合」与破防者像素缩影 + 1 行「第 N 世残响归档中…」；随时轻点跳过；
    - **Beat 3 归档入账（`1020–1300ms`）**：平滑切入 `#phase-gameover` 展示局末结算与元碎片带回（同时清理 `Standard Run Cleared` 等残留英文）。
- **涉及文件与函数**：`src/ui/game_over.js::_gameover_triggerPhase` / `_gameover_render`、`src/ui/ceremony_director.js`、`src/audio.js::playRunFinale`、`src/core.js`（新增 `run:finale` BGM 响应）。
- **低配 & 验收**：`low` 档关闭胜利金屑与防线碎片，保留定格暗幕、主印章与终曲音效；断言跳过终局演出仍 100% 完成元碎片结算且 `sys_clearRunState()` 只执行一次（防重复刷币）。

---

## 第四篇：P0 / P1 / P2 全游精修推广施工单（下一轮编码 Swarm 直用）

### 4.1 P0 施工单（阻断清零 + 演出地基 + 核心高潮补齐 · Top 6 最高优）

| 工单号 | 对应节点 / 模块 | 核心交付目标（直接照图施工） | 建议独占文件切片（零冲突） | 量化验收口径 |
|---|---|---|---|---|
| **P0-0** *(地基)* | **统一演出总线 + 双轨 BGM 闪避 + 演出音效组** | 1. 新建 `src/ui/ceremony_director.js`（三拍状态机、T1/T2/T3 定额、优先级仲裁、L8 `7100–7400` 强断言、自动 G3 护盾 + 80ms 吸收窗 + 120ms 防误触跳过 + `PauseLease` + `Epoch` 回收）；<br>2. `src/audio/stem_bgm_player.js` + `src/music_engine.js` 落地引用计数式双轨 `acquireCeremonyDuck`/`releaseCeremonyDuck`（Stems + Synth 同步闪避 + 2400ms 看门狗熔断）；<br>3. `src/audio.js` 补齐 10 个 D 小调/五声演出音效接口；修正 `progressive_disclosure.js:288` `z-index: 10050 → 7350`。 | `src/ui/ceremony_director.js`（新建）、`src/audio.js`、`src/audio/stem_bgm_player.js`、`src/music_engine.js`、`src/ui/progressive_disclosure.js` | `duckCount` 任意中断归零；Stems/Synth 双模式闪避生效；L8 外野值归零。 |
| **P0-1** | **`#02` 回合切换横幅 & `#03` 首领预警登场** | 1. 重构 `sys_showRoundStartBanner`：总长 `2200ms → 750ms`（Boss 回合 `900ms`），接 `CeremonyDirector` 挂载 `document.body` L8 `7200`，支持轻点即刻跳过放行开火，去 `blur(4px)`/`border-radius`/`<10px` 字体，接 `playRoundBanner`；<br>2. 救活死代码 `#boss-entrance-overlay`（L8 `7100`）：补齐 Boss 像素立绘 + 尊号 + 2 枚破绽属性大 ICON 威压铭牌卡 + `playBossEntrance` + BGM 闪避；支持轻点跳过并强制保底执行 `spawn_triggerBossEntranceShockwave`；修复 `ui_system.js:985` 清理类名。 | `src/game_system.js`、`src/game_phase.js`（Boss 入场段）、`src/ui_system.js`（L982）、`src/entities/enemy.js`（L905）、`index.html`（L4166–4346） | 回合横幅 `≤900ms` 且轻点跳过零阻断；Boss 登场 `#boss-entrance-overlay` 真实激活并含破绽 ICON；跳过不逃冲击波。 |
| **P0-2** | **`#04` 首领破绽击破 & `#05` 首领半血狂暴切阶段** | 1. `combat_updateBossVulnerabilityProgress` 传 `bypassCooldown: true` 彻底防冷却吞没，补破绽碎甲 8–12 碎片 + `playBossBreak` + L8 `7150` 无阻断破甲微横幅；<br>2. `combat_triggerBossEnrage` 升级完整 `780ms` 三拍切镜（`0.24×` 短慢镜 + 血红暗角 + `9px` 震屏 + `playBossEnrage` 三全音 + 专属狂暴词条窄横幅 + BGM 切 144 BPM）。 | `src/combat_system.js`（L5778–5826, L8508–8615） | 普通暴击后 200ms 击破破绽 100% 触发慢镜；狂暴具备慢镜/震屏/SFX/L8 窄条且单 Boss 仅触发 1 次。 |
| **P0-3** | **`#15` 主动技能越界坐标根治 + 觉醒/升级/释放三拍** | 1. 修复 `combat_playOverloadChamberVFX` (`L1858`) 与 `combat_playSkillCastVFX` (`L1932`) 硬编码 `height - 92/88`，统一改用 `this.cannonBaseY`（保证严格在底栏上方 `≥8px`）；<br>2. 补齐技能释放 90ms 炮口聚束先兆 + 新槽/首次觉醒 `560ms` L8 `7150` 徽带 + `combat_upgradeSkill` 宝石点原地微爆反馈。 | `src/combat_system.js`（L1853–2045, L2382–2418, L8397–8420）、`src/ui/hud.js`（技能槽觉醒脉冲） | 375×667 下技能点火 `y <= cannonBaseY + 6 <= marbleDockRect.top - 8`；觉醒/升级均有视听反馈。 |
| **P0-4** | **`#17` 局内商店去 Top Layer 阻断 + 购入/开包三拍** | 1. 彻底废除 `src/ui/marble_shop.js:274` `<dialog>.showModal()`，改 `document.body` 受控 `fixed` 弹层 L3 `2220` + G3 护盾 + `PauseLease`；<br>2. `run_shop.js` 购入改 `260ms` 金框印戳 + 碎金火花 + `playShopPurchase`（取消瞬间 `splice` 防列表跳位误购）；`marble_shop.js` 盲盒开包补递增音阶与稀有爆闪。 | `src/ui/marble_shop.js`、`src/ui/run_shop.js`、`src/styles/marble_shop.css` | 全仓 `0` 处 `.showModal()`；商店内 Toast `elementFromPoint` 100% 命中；购入有音有印不跳位。 |
| **P0-5** | **`#12` 属性精炼首次超凡觉醒 & `#18` 通关/死亡终局演出** | 1. `ammo_vault.js` 为 `newlyDiscovered === true` 接入 `1350ms` L8 `7250` 超凡首次觉醒大演出（旧珠坍缩 → 8 大超凡主色爆裂 + `2.2×` 实效球特写 + 可跳过），为失败微裂补红颤与 `+15% 保底` 护盾闪；同时补齐 `openAmmoVaultModal` 的 `PauseLease`；<br>2. `game_over.js` 将 `50ms` 硬切升级为 `1300ms` 胜/败双线终局定格大演出（可跳过，幂等结算零双发）+ 进页 550ms 战果滚数 + 清理残留英文。 | `src/combat/ammo_vault.js`、`src/ui/game_over.js`、`src/core.js`（`run:finale` 音频监听） | 8 大超凡首次觉醒弹出 L8 揭晓且二次不重弹；胜负终局跳过不重算元碎片；零英文残留。 |

---

### 4.2 P1 施工单（爽点升维 + 标杆合规补齐 · 6 项）

| 工单号 | 对应节点 | 具体改造内容 | 涉及文件与函数 |
|---|---|---|---|
| **P1-1** | `#06` 首领斩杀与掉落 | 补 `0.16×` `240ms` 斩杀终结慢镜（豁免冷却）+ L8 `7150`「✦ 首领讨伐」金印与战利品纯 ICON 徽标 + `playBossDefeat` + BGM 闪避。 | `src/combat_system.js::_triggerDeathFX`、`src/game_system.js::sys_dispatchEnemyDeathLoot` |
| **P1-2** | `#07` 遗物祭坛现身与择物 | 补 3 卡 `0/75/150ms` 错峰翻亮开坛演出 + 固定主 CTA 单击领取 + `420ms` 选中升起/光环飞入顶栏囊袋 + `playRelicAltar('open'/'claim')`。 | `src/ui/shop.js::ui_showRelicSelection` / `ui_selectRelic`、`src/styles/pixel_theme.css` |
| **P1-3** | `#01` 新局觉醒开场 | 落地 `1250ms` L8 `7250`「晶石密钥 + 章节/第 N 世微闪回」开局觉醒大演出（可随时跳过），无缝衔接首轮遗物祭坛。 | `src/game_system.js::sys_initGameStart`、`src/ui/ceremony_director.js` |
| **P1-4** | `#08` 分馏仪合规升级 | `openGachaDrawCeremony` 补 `PauseLease`（进 L7 图鉴冻结 `dt=0`）；飞珠 `z-index: 10050 → 3210`；`triggerRareSpotlight` 接入 BGM 闪避。 | `src/ui/gacha_ceremony.js` (L2431, L3555, L3767) |
| **P1-5** | `#10` 试车台 & `#11` 熔炉精修 | `openBulletShowcaseModal` 补 `PauseLease` + 钉板上折/炮台伸出机械音；`plinko_fusion_ui.js` 补 3D 进化画布任意轻点跳过 + L7 图鉴冻结 `dt=0` + Fever/进化 BGM 闪避。 | `src/ui/bullet_showcase.js`、`src/game_phase.js` (L4720)、`src/ui/plinko_fusion_ui.js` (L2827, L3615) |
| **P1-6** | `#14` 神秘炼金商接入总线 | `merchant_ceremony.js` 替换裸 `playTone` 为 `audio.playMerchantArrival()` + BGM 闪避 + `perfQualityLevel==='low'` 关扫光位移 + 120ms 防误触跳过窗 + `ui_clearTransientOverlays` 全链路兜底清理。 | `src/ui/merchant_ceremony.js`、`src/ui_system.js` |

---

### 4.3 P2 施工单（标杆再打磨与细节一致性收口 · 6 项）

| 工单号 | 对应节点 | 具体打磨内容 | 涉及文件 |
|---|---|---|---|
| **P2-1** | `#09` 研磨连胜蓄能与接球 | `phase_spawnBallChargeOrb` 接入 `perfQualityLevel === 'low'` 火花减半与 `sb()` 守卫；3+ 连射突破补 2px 轻震屏与高八度音。 | `src/game_phase.js` (L4168–4275) |
| **P2-2** | `#13` 符文锻铁台 | T3/T4 落锤与 T4 神匠封炉接短时 BGM 闪避；爆胚冷灰时刻加 320ms 低通下沉；L2329 自动落袋 `setTimeout` 纳入会话清理句柄。 | `src/ui/rune_anvil_ui.js` (L2280–2335) |
| **P2-3** | `#16` 机械炮台换弹 | 画布 `lockFlash`/`lcdFlash` 补 `low` 档零 `shadowBlur` 硬亮边；长按 360ms 进度条加微机械刻度先兆。 | `src/pixel/emplacement.js`、`src/ui/hud.js` |
| **P2-4** | 词条激活 / 药剂炼成微演出 | 将符文词条首次点亮与药剂炼成收编为 T1 `280ms` 标准微演出（复用 `CeremonyDirector` 轻量通道，统一 D 小调和弦）。 | `src/ui/rune_launcher.js`、`src/combat_system.js` |
| **P2-5** | 100 关五幕轻量叙事挂点 | 为 `#01`（开局 1 句闪回）、`#03`（10 位 Boss 战前 1 句台词）、`#14`（维斯帕到访 1 句暗语）、`#18`（第 N 世观测日志）预留统一只读配置槽 `ceremonyLoreLine`（硬限 ≤18 字，无台词时不占位）。 | `src/ui/ceremony_director.js` + 战役配置表 |
| **P2-6** | 全游 `prefers-reduced-motion` 覆盖 | 对全部 18 节点的 CSS 关键帧与 Canvas 震屏做统一的减弱动效自检与压缩收敛。 | `src/ui/ceremony_director.js`、`src/styles/plinko_fusion.css`、`index.html` |

---

### 4.4 自动化独立演出门禁规范（新增 `G11-1` ~ `G11-6` · `tests/validate_v152_ceremony_standard.mjs`）

下一轮编码 Swarm 落地 P0/P1 时，必须同步新增自动化门禁脚本 `tests/validate_v152_ceremony_standard.mjs` 并确保 exit 0：

| 门禁编号 | 校验维度 | 自动化硬断言条件 |
|---|---|---|
| **G11-1** | **零死代码与零 Top Layer 阻断** | 静态扫描断言 `#boss-entrance-overlay` 在 `src/` 存在有效激活调用且清除类名一致；全仓 `0` 处 `.showModal()` 调用；`src/ui/progressive_disclosure.js` 与 `src/ui/gacha_ceremony.js` 零 `10050` 野值。 |
| **G11-2** | **分级时长定额与强制可跳过** | 运行时校验 `CeremonyDirector` 拒绝超过定额（Micro `>300ms`、Mid `>900ms`、Grand `>1600ms`）的违规注册；对所有 T3 大演出与 `#02` 回合横幅模拟轻点与 `Escape` 键跳过，断言在 `≤100ms` 内移除 DOM、执行幂等 `onCommit` 且无孤儿定时器/残余状态。 |
| **G11-3** | **L8 单调层级与安全区防遮挡** | 校验所有 L8 演出节点挂载于 `document.body` 且计算 `zIndex` 严格落于 `[7100, 7400]`（高于 `6100` 真理之书，低于 `7500` Toast）；375×667 战斗态下断言技能点火锚点 `y <= cannonBaseY + 6 <= marbleDockRect.top - 8`。 |
| **G11-4** | **G3 防穿透与 Pause Lease 闭环** | 在任意 L8 可跳过演出打开期间调用 `hasBlockingOverlayOpen(game)` 必须返回 `true`（敌人抽屉 0 误触）；演出完成、跳过或切阶段 `dismissAllCeremonies()` 后，断言 `game._pauseLeases.size === 0` 且无残留监听。 |
| **G11-5** | **BGM 双轨闪避计数归零** | 模拟连续叠加触发 2 个大演出并在中途强行 `dismissAll()` / `sys_resetGame()`，断言 `HybridMusicController` 闪避引用计数归 `0`，Stems 与 Synth 增益均平滑回归 `1.0`，LPF 回归 `≥13600Hz`。 |
| **G11-6** | **低配 `perfQualityLevel === 'low'` 降级有效** | 在无头 Canvas mock 下分别以 `'high'` 与 `'low'` 渲染代表演出（锻铁台、分馏感应、熔炉 Fever、神秘商、破绽/狂暴），断言 `'low'` 档零 `shadowBlur > 0`、零报错、主标题/核心主体绘制完整且总绘制指令或粒子数降幅 **≥ 25%**。 |
