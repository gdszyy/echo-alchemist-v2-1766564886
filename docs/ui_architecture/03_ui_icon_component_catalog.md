# Echo Alchemist（回声炼金师 Ver 14.0+）全站 UI / Icon 全量盘点与前端组件化治理规范

> **文档编号**：`docs/ui_architecture/03_ui_icon_component_catalog.md`  
> **审计范围**：`D:\_project\echo-alchemist-v2-1766564886` 全站界面/浮层、全部 Icon 资产管线、跨场景视觉违规取证、前端 4 层组件化架构（`src/ui/kit/`）与「技能升级界面瘦身」专案改造样板。  
> **协同对齐**：与 `01_playfield_scenes_audit.md`（四段式垂直几何预算、`375×667` / `480×853` 防遮挡基线）、`02_overlay_flows_audit.md`（L0–L9 Z-Index 阶梯、三域挂载收口、380ms 长按/右键、跨浮层真理之书无损还原与暂停租约）及 `04_rune_forging_anvil_spec.md`（击杀符文素材掉落反馈、无 `"L1"` 贴字符文规范、`RuneAnvilForge` 铁砧锻造台）保持 100% 契约同源。  
> **约束声明**：本阶段仅输出全源码取证盘点与工程标准规范，**未修改任何 `src/` 源码**。

---

## 零、执行摘要（Audit Executive Summary）

经对全仓库 `index.html`、`src/pixel/*`、`src/bitmap_icons.js`、`src/entities.js`、`src/config.js`、`src/rune_config.js`、`src/ui/*`、`src/ui_system.js`、`src/combat_system.js`、`src/combat/ammo_vault.js` 与 `src/styles/*` 全量实读和脚本交叉校验，得出 **5 项核心治理结论**：

| 维度 | 实测盘点数据 | 核心病灶（Root Cause） | 治理目标 |
|---|---|---|---|
| **全站界面（Screens）** | 共 **6 大类 / 40 个**独立 UI 界面、浮层、弹窗、抽屉与状态条 | 跨越 `#game-container` / `document.body` / 原生 `<dialog>` Top Layer 三套互不相通的挂载域；存在 **11 处冗余/已废弃界面**（如双技能弹窗、双试射台、双弹药详情窗、外置缩屏条） | 收口为 **29 个**标准界面；除故障诊断外全面废除 `<dialog>.showModal()` Top Layer；所有弹层经 `AlchModalShell` 统一入 L0–L9 Z-Index 阶梯 |
| **Icon 资产管线** | `ICON_ROWS` **65**、属性 **19**、符文 **17**、技能 **27**、遗物 **46**、药剂 **9**、局外货币 **9**、敌人词条 **27**、敌人基底 **9**、首领 **8** | **5 套互不统属的图标管线并行**（`icons.js` / `art_objects.js` / `bitmap_icons.js` / `emoji_icons.js` 事后 DOM 替换 / 业务散写 Emoji）；**8 个 v13 核心技能缺失 `SKILL_GLYPH`**；`MARBLE_RAMP` 与 `ATTRIBUTE_STYLE` 有 **5 处色阶反转**；实测 **12 个未映射 Emoji** 直接以系统彩色 Emoji 穿透像素画风 | 收口至 **L1 `IconRegistry`** 单一事实源，统一导出 DOM `renderGameIcon(id, opts)` 与 Canvas `drawGameIcon(ctx, id, opts)`；彻底退役业务散写 Emoji 与事后正则补丁 |
| **图形硬贴字顽疾** | 至少 **5 处高频图形硬贴字**，最严重为战场掉落 `RuneLoot` 贴 `"L1"`（`entities.js:5707-5709`）及 DOM 符文贴 `"Lv.1"`（`hud.js:339`、`rune_launcher.js:43,51`） | `RuneLoot.draw()` 未接入像素模式且硬绘 `7px sans-serif` `"L1"` 文字；更隐蔽的是 `art_registry.js:190` 与 `icon_html.js:39` 把 `rune_pyro_1/_2` 编号误作等级解析，混淆「符文稀有度变体」与「强化等级」 | **彻底禁止在符文/图标图形上贴 `"L1"` / `"Lv.1"` 文字**：以 **4 档稀有度边框材质 + 稀有度光环 + 底部 1/2/3 颗微光宝石点数** 统一表达（Canvas 与 DOM 100% 同源） |
| **组件化工程债** | `pixel_theme.css:180` 为 10 个现代弹层拉起豁免黑名单；`hud.js:1568-1640`、`run_shop.js:260-484` 大量内联圆角与暗蓝渐变硬编码 | 缺少 L0–L3 标准组件库，导致「老像素九宫格 / Tailwind 紫蓝圆角 / 羊皮褐 `<dialog>` / 现代暗金卡」4 套皮肤同屏打架，禁用态违规 `opacity: 0.4–0.5` 频发 | 定死 **Atomic Design for Game UI（`src/ui/kit/`）**：L0 Tokens → L1 Icon Kit → L2 7 大原子原语 → L3 4 大复合组件，单向依赖 + CI 静态门禁 |
| **技能升级页信息爆炸** | `#mobile-skill-guide-overlay` 单卡平均 **82–91 字**、整页高达 **630–920 字**；且与 `#skill-editor-overlay` 职责重叠分裂 | 标题/分区头先堆 102 字说明；单卡塞入 6 坨头部元素折成 2–3 行 + 整段 `SKILL_DB.desc`（v13 均值 54.6 字）；除 1 技外均不展示升级前后数值变化 | 合并双弹窗为 **`SkillUpgradeSheet`**，采用 `AlchSkillCard`（ICON + 名称 + 3 格宝石等级点 + 单行数值跃升 + 精简消耗按钮），**单卡文字量实测砍掉 81%–85%（远超 ≥65% 红线）** |

---

## 一、全站界面清单（Screen Inventory）

经逐文件盘点，当前游戏共有 **6 大类 / 40 个**界面、阶段容器、常驻 HUD、核心机关浮层、弹窗与系统反馈层。表中目标层级严格对齐 `02_overlay_flows_audit.md §0.2` 的 **L0–L9 Z-Index 阶梯**。

### 1.1 全站 6 类界面总览统计

| 类别 | 界面总数 | 保留并组件化重构 | 合并 / 退役（冗余清理） | 新增规划 |
|---|---:|---:|---:|---:|
| **A. 全屏阶段与主舞台（Core Phases）** | 6 | 6 | 0（但清除其内 5 个废弃子块） | 0 |
| **B. 常驻 HUD、侧栏与外置状态条（Persistent HUD）** | 7 | 4 | **3**（外置 48px/60px 缩屏条、旧商人浮窗） | 0 |
| **C. 局内流转、抉择与商店（Choices & Shops）** | 7 | 6 | **1**（`<dialog>` 弹珠商店并入统一商摊 Tab） | 0 |
| **D. 工坊核心机关与炼金台（Alchemy Contraptions）** | 7 (+1 规划) | 6 | **1**（旧 `dialog.workshop-trial` 并入试车台） | **+1**（`RuneAnvilForge`） |
| **E. 技能、详情解剖与图鉴（Skills, Inspection & Codex）** | 6 | 4 | **2**（`#skill-editor-overlay`、`#emplacement-inspection`） | 0 |
| **F. 系统暂停、引导、横幅与故障诊断（System & Feedback）** | 7 | 6 | **1**（死代码 `#settings-panel`） | 0 |
| **合计** | **40（+1 规划）** | **32** | **8 个整层 + 5 个废弃子块** | **+1** |

### 1.2 全量界面明细账（ID × 挂载域 × 源码文件 × 层级 × 治理结论）

#### A 类：全屏阶段与主舞台（6 项）

| # | 界面名称 | DOM ID / 选择器 | 现行挂载点 | 对应源码文件 | 现行 Z-Index → 目标层级 | 当前状态与治理结论 |
|---|---|---|---|---|---|---|
| A1 | **主界面** | `#phase-meta` | `#game-container` | `index.html:5123`, `src/ui_system.js` | `200` → **L2 (`1010`)** | 保留重构：统一锻铁古铜按钮，废除 `window.confirm()`（`ui_system.js:2639`），修复 `13.1` 硬编码版本号漂移 |
| A2 | **局外工坊商店** | `#phase-shop` | `#game-container` | `index.html:5490`, `src/ui/shop.js` | `300` → **L2 (`1020`)** | 保留重构：固定底部「选中详情+确认槽」，消除顶部 190px 静态预览挤死商品列表的问题 |
| A3 | **研磨台阶段** | `#phase-gathering`（内含 `#workshop-hud`） | `#game-container` | `index.html:5588`, `src/ui/workshop_hud.js`, `src/ui/workshop_regrind_hud.js` | `1–40` → **L0 (`10`)** | 保留重构：收紧 `#workshop-hud` 为 Band 4 `108px`；**删除废弃子块** `#hero-gauge-container`（`index.html:5591`，带英文 `AMMO CHARGE`）与 `.bottom-panel`（`index.html:5621`） |
| A4 | **战斗主界面** | `#phase-combat`（内含 `#combat-marble-dock`） | `#game-container` | `index.html:5633`, `src/ui/hud.js`, `src/pixel/hud_combat.js`, `src/pixel/emplacement.js` | `1–50` → **L0 (`10–42`)** | 保留重构：引入 `playfieldBottomReservePx` 抬升炮台 +54px，改由 `Combat3OrbDock` 接管；**彻底清理死代码子块** `#mobile-combat-dock`（`hud.js:1700` 每帧空跑 DOM 重建）、旧 `#combat-bottom-dock`、`#mobile-chapter-intel`、`#mobile-damage-stats-btn` |
| A5 | **试炼场沙盒** | `#phase-training`（含 `#train-control-panel` / `#train-sidebar` / `#train-quick-actions` / `#train-runeword-banner` / `#train-v2-matrix-layer`） | `#game-container` | `src/systems.js:4223-5760` | `400–450` → **L0 (`20–60`)** | 保留重构：移动端默认收起抽屉不挡战场，废除压炮台的 `#train-quick-actions`，清理英文缩写 `ATK/BNC/PRC` |
| A6 | **单局结算页** | `#phase-gameover` | `#game-container` | `index.html:5784`, `src/ui/game_over.js` | `400` → **L2 (`1030`)** | 保留重构：末轮弹药列表接入 `AlchOrbTile` / 统一子弹卡，替换纯文本 `<ul>` |

#### B 类：常驻 HUD、侧栏与外置状态条（7 项）

| # | 界面名称 | DOM ID / 选择器 | 现行挂载点 | 对应源码文件 | 现行 Z-Index → 目标层级 | 当前状态与治理结论 |
|---|---|---|---|---|---|---|
| B1 | **旧全局顶栏** | `#unified-top-bar` | `#game-container` | `index.html:5052`, `src/ui/hud.js` | `500` → **L1 (`110`)** | 位图模式沿用；像素模式由 `hud_combat.js` 绘制单行顶栏（统一降权至 L1，不再反压 L2 弹层） |
| B2 | **画布 HUD 透明热区层** | `#px-hud-hotspots` | `#game-container` | `src/pixel/hud_hotspots.js`, `src/pixel/hud_combat.js` | `30` → **L0 (`30`)** | 保留重构：删除 `emplacement.js:355-388` 注册并被 `#combat-marble-dock` 掩埋的 4 个幽灵热区（`cycleAmmo / nextBulletDetail / chamber / runes`） |
| B3 | **移动战斗外置研磨条** | `.regrind-toolbar--mobile` & `#regrind-mobile-choices` | `body`（容器外） | `index.html:122,4995`, `src/ui/regrind_entry.js` | `40` → **合并退役** | **【冗余待合并】** 外置 48px 条导致 `375×667` 缩屏为 `348×619` 并触发 DOM 相对放大 +7.8%；入口收口至 Band 1 顶栏，选择窗走 `AlchModalShell`（L3） |
| B4 | **工坊飞行外置控制条** | `#workshop-flight-bar` | `#app-wrapper` | `src/ui/workshop_regrind_hud.js:260` | `—` → **合并退役** | **【冗余待合并】** 外置 60px 条把 `375×667` 压成 `341×607`；倍速/暂停/跳过统一内嵌至研磨台 Band 1 顶栏 |
| B5 | **局内商人常驻浮标** | `#run-shop-status-dock` | `#game-container` | `index.html:5032`, `src/ui/run_shop.js` | `72` → **合并退役** | **【冗余待删】** 像素模式已被 `pixel_theme.css:89` 强行 `display:none`，入口统一收口至 Band 1 顶栏商人位 |
| B6 | **桌面三栏左右侧栏** | `#pc-left-sidebar` / `#pc-right-sidebar` | `#app-wrapper` | `index.html:4944,5946`, `src/ui_system.js:2451` | 流布局 → **L0** | 保留重构：`>1024px` 下承载左栏敌人/统计/试炼控制、右栏常驻炼金台/场景预设 |
| B7 | **敌人状态与伤害分析抽屉** | `#info-drawer` | `#game-container` / 左栏 | `index.html:5790`, `src/ui/enemy_status_details.js`, `src/ui/enemy_healing_details.js`, `src/ui/hud.js` | `600` / `9600 !important` → **L3 (`2100`)** | 保留重构：迁移至 `AlchModalShell(drawer)`，修复开真理之书不暂停战斗的漏租约缺陷 |

#### C 类：局内流转、抉择与商店（7 项）

| # | 界面名称 | DOM ID / 选择器 | 现行挂载点 | 对应源码文件 | 现行 Z-Index → 目标层级 | 当前状态与治理结论 |
|---|---|---|---|---|---|---|
| C1 | **命运时刻选珠/换弹/融符** | `#phase-selection` | `#game-container` | `index.html:5520`, `src/ui_system.js:1041-2562`, `src/pixel/dom_cards.js` | `200` → **L2 (`1040`)** | 保留重构：淘汰 Tailwind 靛紫圆角、修错字「练金→炼金」、接入 `AlchOrbTile` + 380ms 长按解剖 |
| C2 | **混沌弹珠老虎机** | `#chaos-slot-machine-overlay` | `#game-container` | `index.html:5577`, `src/ui_system.js:1316` | `500` → **L3 (`2230`)** | 保留重构：纳入 `AlchModalShell` 暗黑锻铁壳体与统一像素图标 |
| C3 | **古代遗物三选一** | `#phase-relic` | `#game-container` | `index.html:5765`, `src/ui/shop.js:250-450` | `200` / `999 !important` → **L2 (`1050`)** | 保留重构：修复 `pixel_theme.css:778` 畸形 2+1 换行，固定单行 3 等宽 + 底部明确 `48px` 领取主 CTA |
| C4 | **商人偶遇提示弹窗** | `#run-shop-offer-overlay` | `document.body` | `src/ui/run_shop.js:319` | `244` → **L3 (`2200`)** | 保留重构：淘汰 JS 内联紫框圆角，迁移至 `AlchModalShell` |
| C5 | **局内章节工坊商店** | `#run-shop-overlay` | `document.body` | `src/ui/run_shop.js:259` | `245` → **L3 (`2210`)** | 保留重构：升级为暗黑炼金商摊壳体（修复低层级垫底与 `opacity: 0.5` 违规禁用态），整合弹珠盲盒为第二 Tab |
| C6 | **弹珠商店弹窗** | `#marble-shop-dialog` (`<dialog>`) | `document.body` (Top Layer) | `src/ui/marble_shop.js:274`, `src/styles/marble_shop.css` | Top Layer → **合并至 C5 或 L3 (`2220`)** | **【强烈建议合并 / 废除 Top Layer】** `<dialog>.showModal()` 遮死 Toast、真理之书与解剖窗；且 `<details open>` 默认展开概率表挤爆 375px 首屏。改由 `AlchModalShell` 承载并合入商摊 Tab |
| C7 | **钉盘模块编辑器** | `#module-editor-entry-layer` / `#module-editor-layer`（含 `#me-picker-backdrop`、`#me-rune-picker-backdrop`、`#me-editor-alert`） | `#game-container` | `src/ui_system.js:3184-4200`, `src/ui/workshop_editor.js`, `src/ui/pinboard_infusion.js` | `100–350` → **L2 (`1080`)** | 保留重构：统一 `AlchButton` / `AlchRuneTile`（去除选符文弹窗中的 `"Lv.N"` 贴字） |

#### D 类：工坊核心机关与炼金台（7 现存 + 1 规划）

| # | 界面名称 | DOM ID / 选择器 | 现行挂载点 | 对应源码文件 | 现行 Z-Index → 目标层级 | 当前状态与治理结论 |
|---|---|---|---|---|---|---|
| D1 | **工坊三选一调度** | `#normal-workshop-dispatch-overlay` | `document.body` | `src/ui_system.js:1467-1725` | `9998` → **L4 (`3100`)** | 保留重构：消除与 `#boss-entrance-overlay(9998)` 正撞与被 `#crt-overlay(9999)` 割裂，补 G3 指针穿透护盾 |
| D2 | **三段式炼金分馏仪** | `#gacha-draw-overlay` | `document.body` | `src/ui/gacha_ceremony.js:2585` | `10040` → **L4 (`3200`)** | 保留重构：接入 `AlchModalShell` 顶栏/PauseLease、世界坐标固定球光影（对齐 #80 改造）、消除漏网 `⬇` emoji |
| D3 | **炼金倍率熔炉** | `#plinko-fusion-overlay` | `document.body` | `src/ui/plinko_fusion_ui.js:545`, `src/ui/ammo_fusion.js` | `10010` → **L4 (`3300`)** | 保留重构：接入 `AlchModalShell` + `AlchOrbTile` + 380ms 长按解剖，清理 `📱`/`🎫`/`♻️` 漏网 emoji 与图标右下 `+N` 硬贴字 |
| D4 | **弹药库与超凡淬火** | `#ammo-vault-overlay` | `document.body` | `src/combat/ammo_vault.js:616` | `10030` → **L4 (`3400`)** | 保留重构：补 PauseLease 与 380ms 长按解剖，清理 `🎫`/`➜` 漏网 emoji，统一 `AlchChip` 顶栏 |
| D5 | **实弹试车台** | `#bullet-showcase-overlay` | `document.body` | `src/ui/bullet_showcase.js:1239` | `10035` → **L4 (`3500`)** | 保留重构：底卡由 `.vbc-card.is-compact` 升级为与战斗同源的 `AlchOrbTile`（48px 球+2行芯片），补 380ms 长按/右键 |
| D6 | **旧工坊试射台** | `dialog.workshop-trial` (`<dialog>`) | `document.body` (Top Layer) | `src/ui/workshop_trial.js:100`, `src/ui/workshop_trial.css` | Top Layer → **合并退役** | **【冗余待退役】** 与 Ver 14.0 实弹试车台（D5）功能高度重合，且用原生 `<dialog>` + 独立动态加载 CSS，全部入口收口至 D5 `bullet_showcase` |
| D7 | **炼金台（符文/仓库/药剂/词条）** | `#phase-rune-launcher`（含子层 `#rune-picker-overlay`、`#runeword-detail-overlay`） | `#game-container` / PC 右栏（detail 挂 `body`） | `index.html:5206`, `src/ui/rune_launcher.js` | `300` / `400` / `600` → **L2 (`1060–1080`)** | 保留重构：所有符文格与仓库瓦片全面替换 `_ui_buildRuneIconHTML` 为无贴字 **`AlchRuneTile`**；打开真理之书改 `fromOverlay` 无损叠层 |
| D8 | **【新增】符文铁砧锻造台** | `#rune-anvil-forge-overlay`（规划） | `document.body` | 规划：`src/ui/kit/widgets/RuneAnvilForge.js`（详规见 `04_rune_forging_anvil_spec.md`） | 新增 → **L4 (`3350`)** | **【新增组件】** 挂接炼金台与工坊入口，消费 `AlchModalShell` + `AlchRuneTile` + `AlchOrbTile` + `AlchButton`，承载暗黑炼金锻铁精准锤击打造机制 |

#### E 类：技能、详情解剖与图鉴弹窗（6 项）

| # | 界面名称 | DOM ID / 选择器 | 现行挂载点 | 对应源码文件 | 现行 Z-Index → 目标层级 | 当前状态与治理结论 |
|---|---|---|---|---|---|---|
| E1 | **技能树与升级抽屉** | `#mobile-skill-guide-overlay` | `#game-container` | `src/ui/hud.js:1542-1690`, `src/styles/plinko_fusion.css:2021-2058` | `10025` → **重构为 `SkillUpgradeSheet` L4 (`3650`)** | **【重点专案瘦身】** 合并 E2，迁移至 `document.body` + `AlchModalShell` + `AlchSkillCard`，消除内联圆角与文字墙（详见第四章） |
| E2 | **旧技能装配编辑器** | `#skill-editor-overlay` | `#game-container` | `index.html:5683`, `src/ui/rune_launcher.js:3628-3746` | `950` → **合并退役（并入 E1）** | **【冗余待合并】** 上限仍写死 `4`（与 v13 的 3 槽冲突）、无法升级技能、且与 E1 重复维护列表；彻底合并至 `SkillUpgradeSheet` |
| E3 | **统一弹药解剖弹窗** | `#bullet-anatomy-overlay` | `document.body` | `src/ui/bullet_card.js:767-936` | `10080 !important` → **L6 (`5100`)** | 保留重构：组件化为 `BulletAnatomyModal`，战斗期自动持 PauseLease；消除与真理之书同 `10080` 反压 Bug |
| E4 | **旧炮膛检视弹窗** | `#emplacement-inspection` (`<dialog>`) | `document.body` (Top Layer) | `src/ui/emplacement_inspection.js:43-88` | Top Layer → **合并退役（并入 E3）** | **【冗余待退役】** 已被 E3 `BulletAnatomyModal` 完全覆盖，且用 `<dialog>` 破坏叠层；全部回退入口改直调 `BulletAnatomyModal` |
| E5 | **真理之书全站图鉴** | `#phase-truth-book` | `#game-container`（跨浮层时应传送 `body`） | `index.html:5698`, `src/ui_system.js:2802-2938`, `src/systems.js` | `300` / `10080 !important` → **L2 (`1090`) / L7 (`6100`)** | 保留重构：`.is-from-overlay` / `.is-from-pause` 统一挂 `document.body` L7 `6100`（严格压过 L6 `5100` 解剖窗），自动申请 PauseLease 并无损还原焦点 |
| E6 | **子弹复合视觉演示板** | `#bullet-visual-demo-overlay` | `document.body` | `src/ui/bullet_card.js:1080-1208` | `10050` → **L4 (`3600`)** | 保留重构：消费 `AlchModalShell` + `AlchOrbTile`，用于 QA/设计验收 |

#### F 类：系统暂停、引导、横幅与故障诊断（7 项）

| # | 界面名称 | DOM ID / 选择器 | 现行挂载点 | 对应源码文件 | 现行 Z-Index → 目标层级 | 当前状态与治理结论 |
|---|---|---|---|---|---|---|
| F1 | **暂停与设置菜单** | `#phase-pause` | `#game-container` | `index.html:5838`, `src/ui_system.js:2940-3160` | `1000 !important` / 内联 `900` → **L5 (`4100`)** | 保留重构：消除内联 `900` 与 CSS `1000` 冲突；修复 `🎻` 漏网 emoji；配套新增自定义二次确认框（L5 `4200`）替代 `window.confirm` |
| F2 | **旧下拉设置面板** | `#settings-panel` | `#unified-top-bar` | `index.html:5097,6141` | `—` → **删除死代码** | **【死代码待删】** `index.html:6136` 已将 `#settings-btn` 全部改开 `#phase-pause`，该面板永不再展示 |
| F3 | **新手引导遮罩与卡片** | `#tutorial-overlay` / `#tutorial-highlight` / `#tutorial-card` | `document.body` / `#game-container` | `src/tutorial_system.js:311-570` | `9000+` → **L6 (`5500`)** | 保留重构：避免再由 `rune_launcher.js:288` 手动藏显，纳入统一弹窗栈 |
| F4 | **Boss 入场与回合横幅** | `#boss-entrance-overlay` / `#round-start-banner` / `#phase-title-container` | `#game-container` | `index.html:5015,5018,5046` | `9998` / `500` → **L8 (`7100–7200`)** | 保留重构：解除 `#boss-entrance-overlay` 与工坊调度的 `9998` 碰撞 |
| F5 | **全局轻提示 Toast** | `#toast` | `#game-container`（应迁 `body`） | `index.html:5119`, `src/utils/math_utils.js` | `200` → **L8 (`7500`)** | **【P0 修复】** 迁移挂载点至 `document.body` L8 `7500`，终结在熔炉/淬火/分馏仪/商店/解剖窗内 Toast 被活埋的顽疾 |
| F6 | **弹仓故障诊断弹窗** | `#ammo-error-dialog` (`<dialog>`) | `document.body` (Top Layer) | `src/ui/ammo_error_dialog.js:3` | Top Layer（紧急兜底保留） | 仅作崩溃兜底保留，补暗黑锻铁样式以免出现刺眼白框 |
| F7 | **CRT 扫描线后处理覆膜** | `#crt-overlay` | `#game-container` | `index.html:5012,6025` | `9999` → **L9 (`9000`)** | 保留重构：固定位于最高交互层之上（`pointer-events: none`），消除把浮层切成“有/无扫描线”两半的割裂 |

---

## 二、全量 Icon 资产盘点与统一注册表（Icon Registry Audit）

### 2.1 现行 5 套图标管线分裂现状

当前代码库经过位图期（Ver 5）→ 像素重制期（Ver 10）→ 复合视觉期（Ver 13–14）叠加演进，形成了 **5 套互不统属的图标来源**：

```text
[源 1] src/pixel/icons.js           ──► 65 个 7×7 点阵字形 + ATTRIBUTE_STYLE(19) + AFFIX_STYLE(27)
[源 2] src/pixel/art_objects.js     ──► 程序化 16×16/24×24/32×32 像素物件（RELIC_SPEC 66 / drawRune / drawMarble / drawSkillSigil）
       + art_registry.js / _data.js     SKILL_GLYPH(19, 缺 8 个 v13 技能!) + EMOJI_ICON(140)
[源 3] src/bitmap_icons.js          ──► 旧 PNG 路径映射（AMMO 20 / ATTR 21 / RUNE 17 / RELIC 56 / AFFIX 27 / BOSS 9），像素模式由 resolveArtSrc 劫持
[源 4] src/pixel/emoji_icons.js     ──► MutationObserver 事后遍历 DOM 把 140 个 Emoji 换 <img class="px-emoji">（漏网 Emoji 与 Canvas 不生效！）
[源 5] 业务模块私写表                ──► config.js attributeDisplay / rune_config.js STAT_DISPLAY / bullet_card.js BULLET_ATTR_META / hud_combat.js skillIconName()
```

---

### 2.2 类别 1：属性图标全量清点（19 项）与冲突裁决表

通过脚本比对 `ATTRIBUTE_STYLE`（`icons.js:83`）、`MARBLE_RAMP`（`art_objects.js:189`）、`CONFIG.ui.attributeDisplay`（`config.js:346`）、`STAT_DISPLAY`（`rune_config.js:518`）与 `BULLET_ATTR_META`（`bullet_card.js:28`），发现 **5 处色阶反转** 与 **9 处 Emoji 互打**。下表定死全站唯一的 `attr:<key>` 规范注册表：

| # | 规范 ID (`attr:<key>`) | 中文名 / 短标 | `ICON_ROWS` 字形 | `ATTRIBUTE_STYLE` 色阶 | `MARBLE_RAMP` 色阶（现状冲突标红） | 现行 3 套业务 Emoji 冲突（`config` / `rune` / `bullet`） | 规范主色（统一零撞色） | 统一裁决（唯一事实源） |
|---|---|---|---|---|---|---|---|---|
| 1 | `attr:pyro` | 火焰 / 火 | `flame` | `fire` | `fire` | `🔥` / `🔥` / `🔥` | `#fb923c` (`fire[4]`) | 保留 `flame` + `fire` |
| 2 | `attr:cryo` | 冰霜 / 冰 | `snow` | `cyan` | **`ice` ⚠️冲突** | `❄️` / `❄️` / `❄️` | `#67e8f9` (`cyan[4]`) | **统一改 `cyan`**（冰青独立于连射蔚蓝 `ice`） |
| 3 | `attr:lightning` | 闪电 / 雷 | `bolt` | `volt` | `volt` | `⚡` / `⚡` / `⚡` | `#facc15` (`volt[4]`) | 保留 `bolt` + `volt`（全站唯一纯黄） |
| 4 | `attr:venom` | 剧毒 / 毒 | `drop` | `venom` | `venom` | `☠️` / `☠️` / `☠️` | `#4ade80` (`venom[4]`) | 保留 `drop` + `venom` |
| 5 | `attr:wind` | 疾风 / 风 | `tornado` | `mint` | `mint` | `🌪️` / — / `🌪️` | `#5eead4` (`mint[4]`) | 保留 `tornado` + `mint` |
| 6 | `attr:laser` | 激光 / 光 | `beam` | `cyan` | `cyan` | **`☄️` / `🔦` / `🔦` ⚠️** | `#38bdf8` (`cyan[4]`) | 废除 Emoji，统一 `beam` + `cyan` |
| 7 | `attr:pierce` | 穿透 / 穿 | `arrow` | `arcane` | **`blood` ⚠️反转** | **`↗️` / `💠` / `↗️` ⚠️** | `#a855f7` (`arcane[4]`) | **`MARBLE_RAMP.pierce` 修正为 `arcane`**（穿甲紫，绝不与增伤红撞色） |
| 8 | `attr:bounce` | 弹性 / 弹 | `bounce` | `rose` | `rose` | **`⤴️`❌漏网 / `🔄` / `🔄` ⚠️** | `#f472b6` (`rose[4]`) | 统一 `bounce` + `rose`（消灭漏网 `⤴️`） |
| 9 | `attr:scatter` | 散射 / 散 | `trident` | `brass` | `brass` | **`🔱` / `🌟` / `✴️` ⚠️** | `#f59e0b` (`brass[4]`) | 统一 `trident` + `brass` |
| 10 | `attr:damage` | 增幅 / 伤 | `sword` | `blood` | **`arcane` ⚠️反转** | **`⚔️` / `⚔️` / `💎` ⚠️** | `#ef4444` (`blood[4]`) | **`MARBLE_RAMP.damage` 修正为 `blood`**（赤红伤，绝不与穿甲紫撞色） |
| 11 | `attr:explosive` | 爆破 / 爆 | `burst` | `fire` | `fire` | **`🧨` / — / `💥` ⚠️** | `#fca5a5` (`fire[5]`) | 统一 `burst` + `fire` |
| 12 | `attr:resonance` | 共鸣 / 鸣 | `bell` | `brass` | `brass` | `🔔` / — / — | `#fbbf24` (`brass[5]`) | 保留 `bell` + `brass` |
| 13 | `attr:echo` | 回响 / 响 | `rings` | `slate` | **`ice` ⚠️冲突** | **`🔊` / `🔁` / `🔊` ⚠️** | `#cbd5e1` (`slate[7]`) | **`MARBLE_RAMP.echo` 修正为 `slate`**（银灰回响） |
| 14 | `attr:overcharge` | 超载 / 载 | `battery` | `ice` | **`volt` ⚠️撞闪电** | **`⚡`撞雷 / `💥` / `⚡`撞雷 ⚠️** | `#7dd3fc` (`ice[4]`) | **`MARBLE_RAMP.overcharge` 修正为 `ice`**；严禁再用 `⚡` |
| 15 | `attr:flying_sword` | 飞剑 / 剑 | `flysword` | `cyan` | `cyan` | **`🗡🗡`❌双字漏网 / — / `⚔️` ⚠️** | `#bae6fd` (`cyan[5]`) | 统一 `flysword` + `cyan`（消灭双字符 `'🗡🗡'`） |
| 16 | `attr:matryoshka` | 套娃 / 娃 | `nested` | `rose` | `rose` | `🪆` / — / `🪆` | `#d946ef` (`rose[4]`) | 保留 `nested` + `rose` |
| 17 | `attr:white` | 纯净 / 白 | `hollow` | `slate` | `slate` | `⚪` / — / — | `#f8fafc` (`slate[9]`) | 保留 `hollow` + `slate` |
| 18 | `attr:rainbow` | 七彩 / 棱 | `star` | `arcane` | —（特判彩带） | `🌈` / — / `🌈` | 虹彩分段色阶 | 保留 `star` + 虹彩分段渲染 |
| 19 | `attr:multicast` | 连射 / 连 | `speed` | `ice` | —（`AMMO_ICON_MAP` 缺失） | **`🔗` / — / `⏩` ⚠️** | `#60a5fa` (`ice[3]`) | 统一 `speed` + `ice`（蔚蓝连射，补齐 `AMMO_ICON_MAP` 登记） |

> **关键发现**：`src/pixel/art_objects.js:189-193` 的 `MARBLE_RAMP` 把 `pierce` 配成 `blood`、把 `damage` 配成 `arcane`，与 Ver 13.2 全站零撞色色盘（`damage` 赤红、`pierce` 穿甲紫）**恰好完全颠倒**！组件化 L1 落地后，所有弹珠/芯片/星条/符文共享唯一 `ATTRIBUTE_TOKEN[key].ramp`，此类颠倒将被结构性根除。

---

### 2.3 类别 2：符文图标（17 种）与「彻底去 `"L1"` 贴字」品阶表现规范

#### 2.3.1 全量 17 种符文清单（`src/rune_config.js:46-253`）

| # | 规范 ID (`rune:<id>`) | 中文名 | 稀有度 (`rarity`) | 对应元素 | 每级层数 | 现状 Emoji | 现行渲染问题 |
|---|---|---|---|---|---:|---|---|
| 1 | `rune:rune_pyro_1` | 烈焰符文 | `common` | `pyro` | 1 | `🔥` | `RuneLoot` 贴 `"L1"`；DOM 贴 `"Lv.1"` |
| 2 | `rune:rune_pyro_2` | 炎核符文 | `epic` | `pyro` | 2 | `🌋` | **`art_registry.js:190` 误将 `_2` 当作 Lv.2 绘铜边！** |
| 3 | `rune:rune_cryo_1` | 寒冰符文 | `common` | `cryo` | 1 | `❄️` | 同上 |
| 4 | `rune:rune_cryo_2` | 冰晶符文 | `epic` | `cryo` | 2 | `🧊` | 同上（`_2` 误作等级） |
| 5 | `rune:rune_lightning_1` | 雷霆符文 | `rare` | `lightning` | 1 | `⚡` | `drawRune` 无稀有度差异（与普通石碑同材质） |
| 6 | `rune:rune_lightning_2` | 电弧符文 | `legendary` | `lightning` | 4 | `🌩️` | `_2` 误作等级，传说级无鎏金光环与角钉 |
| 7 | `rune:rune_bounce_1` | 弹跃符文 | `common` | `bounce` | 2 | `🔄` | `RuneLoot` 贴 `"L1"` |
| 8 | `rune:rune_bounce_2` | 回响符文 | `rare` | `bounce` | 4 | `↩️` | `_2` 误作等级 |
| 9 | `rune:rune_pierce_1` | 穿刺符文 | `epic` | `pierce` | 1 | `↗️` | 史诗级无紫晶框 |
| 10 | `rune:rune_pierce_2` | 破甲符文 | `legendary` | `pierce` | 3 | `🗡️` | `_2` 误作等级 |
| 11 | `rune:rune_scatter_1` | 散裂符文 | `legendary` | `scatter` | 2 | `🔱` | **最荒谬反转**：传说符文因末尾是 `_1`，`drawRune` 反而画成最寒酸的低级石碑！ |
| 12 | `rune:rune_venom_1` | 毒蚀符文 | `rare` | `venom` | 1 | `☠️` | 无稀有度框差异 |
| 13 | `rune:rune_venom_2` | 剧毒符文 | `epic` | `venom` | 2 | `🧪` | `_2` 误作等级 |
| 14 | `rune:rune_overcharge_1` | 超载符文 | `epic` | `overcharge` | 1 | `💥` | 史诗级末尾 `_1` 仍画成普通石碑 |
| 15 | `rune:rune_echo_1` | 回声符文 | `rare` | `echo` | 1 | `🔁` | 稀有级无蓝钢框差异 |
| 16 | `rune:rune_laser_1` | 光束符文 | `rare` | `laser` | 1 | `☄️` | 无稀有度框差异 |
| 17 | `rune:rune_laser_2` | 聚焦符文 | `legendary` | `laser` | 4 | `🔦` | `_2` 误作等级 |

#### 2.3.2 深度取证：为何战场掉落符文 `RuneLoot` 上会丑陋地写着 `"L1"`？

精读 `src/entities.js:5526-5713` 与 `src/ui/hud.js:330-342`、`src/ui/rune_launcher.js:37-52`，查明 **3 重叠加根因**：

1. **战场掉落物直接硬画 `"L1"` 文字（`src/entities.js:5699-5710`）**：
   ```js
   // src/entities.js:5699-5710（违规实录）
   if (level >= 1) {
       const LV_COLORS = ['', '#94a3b8', '#60a5fa', '#fbbf24'];
       ctx.font = 'bold 7px sans-serif';
       ctx.fillStyle = '#000';
       ctx.fillText(`L${level}`, this.x + 14.5, drawY + 14.5);
       ctx.fillStyle = lvColor;
       ctx.fillText(`L${level}`, this.x + 14, drawY + 14);
   }
   ```
   - `RuneLoot.draw()` **完全没有判断 `isPixelArtMode()`**（对比同文件 `FieldLootItem.draw()` 第 5454 行已调用 `drawFieldRelic`），导致像素战场上突然冒出一个抗锯齿 `#000` 黑圆、未加载完时直接 `ctx.fillText('🔥')` 画系统 Emoji，并在右下角用糊成一团的 `bold 7px sans-serif` 硬贴 `"L1"` / `"L2"` / `"L3"`，经 `pixel_canvas.js` 字体缩放补丁（最小字号夹逼 12px）后，`"L1"` 甚至被放大成几乎盖住半块符文的巨大丑字！
2. **DOM 符文格与仓库双处硬叠 `"Lv.1"` 角标**：
   - `src/ui/hud.js:330-342` (`_buildRuneIconEl`) 连位图都没接，直接写 `frame.textContent = icon`（原始 Emoji）+ `<span class="rune-lv-badge">Lv.1</span>`；
   - `src/ui/rune_launcher.js:37-52` (`_ui_buildRuneIconHTML`) 虽然取了 `getRuneIconSrc(runeDef.id)`，但仍叠加 `<span class="rune-lv-badge">Lv.${lv}</span>` 压在符文石右下角，遮挡石碑刻纹。
3. **资源路径正则把变体后缀错当等级（`src/pixel/art_registry.js:190-193` & `src/pixel/icon_html.js:39`）**：
   - 两个文件都用 `/rune_([a-z_]+)_(\d)\.png$/` 把 `rune_scatter_1`（传说级！）的 `_1` 当成 `level = 1`，把 `rune_bounce_2`（稀有级）的 `_2` 当成 `level = 2`，完全割裂了「符文变体稀有度（4 档）」与「实例强化等级（Lv1/2/3）」两个正交维度！

#### 2.3.3 强制治理标准：零文字「品阶材质 × 微光宝石点数 × 稀有度光环」双维度视觉编码

**绝对禁令**：战场掉落 `RuneLoot`、炼金台 3×3 符文格、符文仓库、选择器、商店货架及 `RuneAnvilForge` 铁砧预览中，**100% 禁止在符文图形上绘制或覆盖任何 `"L1"` / `"L2"` / `"L3"` / `"Lv.1"` 文本**！全部统一使用 `AlchRuneTile`（DOM）与 `drawGameIcon(ctx, 'rune:' + id, { rarity, level })`（Canvas），按以下正交双维度编码一眼直读：

| 维度 | 档位 | 边框材质与形制（24×24 美术像素底版） | 稀有度光环（Canvas / DOM 同源） | 底部微光宝石点数（Tier Pips，居中） |
|---|---|---|---|---|
| **维度 A：稀有度（Rarity）** | `common` 普通 | 粗砺黑曜暗石框（`stone[3..5]` 1px 切角，`INK` 描边） | 无外环（仅元素微光刻槽） | 由维度 B 决定 |
| | `rare` 稀有 | 淬蓝冷钢斜角框（`ice[2..5]` 金属高光棱） | 静态冷蓝薄缘光（`rgba(ice[4], 0.35)`） | 由维度 B 决定 |
| | `epic` 史诗 | 奥术紫晶雕纹框（`arcane[2..6]` + 四角 2×2 紫晶角扣） | 4 颗慢旋紫辉微粒 + 呼吸外晕 | 由维度 B 决定 |
| | `legendary` 传说 | 鎏金古铜浮雕框（`brass[2..6]` + 四角古铜铆钉 + 顶冠纹） | 6 颗金色星尘绕行环 + 暖金双层呼吸光晕 | 由维度 B 决定 |
| **维度 B：强化等级（Level 1/2/3）** | **Lv.1** | 基础单层边框；碑面中央 `14×14`（7×7×2）元素刻槽 | 常规光强 `1.0×` | **1 颗微光宝石点**（底部居中 `x=11..12, y=20..21`，菱形高光核 + `1px INK` 框，色取稀有度亮级） |
| | **Lv.2** | 上下边加嵌 **1px 黄铜/主色亮棱双轨**；左右中腰各增 1 颗微铆钉 | 光环亮度 `1.25×` | **2 颗对称微光宝石点**（底部居中双星 `x=8,15`，间距 4px，带元素微芒） |
| | **Lv.3** | 全框四面 **双层发光镶边 + 四角亮棱**；碑面元素刻纹升为最亮级 `R[top]` 泛白金高光 | 光环亮度 `1.55×` + 慢频升腾星尘 | **3 颗冠冕式微光宝石点**（`x=6, 11.5, 17`，中颗高 1px 呈三连冠冕，泛白金高光核心） |

> **与 `04_rune_forging_anvil_spec.md` 无缝衔接**：铁砧锻造台在「阶段一成符（Lv.1）」与「阶段二超锻跃迁（稀有度 × Lv.1→Lv.2→Lv.3）」时，直接调用同一 `drawGameIcon(ctx, 'rune:' + id, { rarity, level })` 与 `AlchRuneTile`，玩家从**战场掉落结晶 → 铁砧锤击蜕变 → 炼金台 3×3 镶嵌**全程看到同一套零文字宝石点数语言！

---

### 2.4 类别 3：技能图标（27 种 `SKILL_DB`）与药剂法术（9 种 `POTION_SPELL_DB`）

实测 `SKILL_DB` 共 **27** 个技能（`base` 1、`resonance` 6、`runeword` 11、`relic` 3、`shop` 4、`legacy` 2）。严重违规现状：
1. **8 个 v13 核心在役技能在 `src/pixel/art_registry_data.js:11-53` 完全缺失登记**（在 `skillArt()` 中全部回退为毫无区分度的青色五角星 `'star'+'cyan'`！）；
2. **`skill_res_volley`（幻影齐射）使用 `'🏹'` 漏网 Emoji**，未在 `EMOJI_ICON` 登记，在技能抽屉中以系统彩色弓箭刺眼穿透像素 UI；
3. **`src/pixel/hud_combat.js:248-275`** 绕过 `SKILL_GLYPH` 另起炉灶，用 `id.includes('pyro')` 与十六进制 RGB 解析临时拼凑图标，导致战斗技能键与弹窗图标不一致！

#### 全量 27 技能统一注册表（含补齐缺失 8 项）

| # | 规范 ID (`skill:<id>`) | 名称 | 来源 / 槽位 | SP | 现状 Emoji | 现行 `SKILL_GLYPH` | **统一规范 `[glyph, ramp]`** | 治理动作 |
|---|---|---|---|---:|---|---|---|---|
| 1 | `skill:skill_overload_chamber` | 过载填装 | `base` / 槽 1 | 1 | `⚡` | **❌ MISSING** | **`['battery', 'brass']`** | **补齐登记**（区别于闪电技能，以黄铜充能芯表达弹膛过载） |
| 2 | `skill:skill_res_volley` | 幻影齐射 | `resonance` / 槽 2 | 2 | **`🏹` ❌漏网** | **❌ MISSING** | **`['arrow', 'blood']`** | **补齐登记 + 消灭漏网 `🏹`** |
| 3 | `skill:skill_res_pyro` | 焦土引爆 | `resonance` / 槽 2 | 2 | `🔥` | **❌ MISSING** | **`['flame', 'fire']`** | **补齐登记** |
| 4 | `skill:skill_res_cryo` | 绝对零度 | `resonance` / 槽 2 | 2 | `❄️` | **❌ MISSING** | **`['snow', 'cyan']`** | **补齐登记**（色阶对齐 `cyan` 冰青） |
| 5 | `skill:skill_res_lightning` | 超导链雷 | `resonance` / 槽 2 | 2 | `🌩️` | **❌ MISSING** | **`['bolt', 'volt']`** | **补齐登记** |
| 6 | `skill:skill_res_echo` | 回声增幅 | `resonance` / 槽 2 | 2 | `💎` | **❌ MISSING** | **`['rings', 'mint']`** | **补齐登记** |
| 7 | `skill:skill_res_venom` | 瘟疫爆裂 | `resonance` / 槽 2 | 2 | `☠️` | **❌ MISSING** | **`['spores', 'venom']`** | **补齐登记** |
| 8 | `skill:skill_alchemy_aegis` | 炼金屏障 | `shop` / 槽 3 | 2 | `🛡️` | **❌ MISSING** | **`['shield', 'ice']`** | **补齐登记** |
| 9 | `skill:skill_frost_prison` | 冰牢封印 | `runeword` / 槽 3 | 2 | `🧊` | `snow` / `ice` | `['snow', 'cyan']` | 统一寒冰色阶 `cyan` |
| 10 | `skill:skill_thunder_call` | 雷神降临 | `runeword` / 槽 3 | 3 | `🌩️` | `bolt` / `volt` | `['bolt', 'volt']` | 保留并统一由 `IconRegistry` 消费 |
| 11 | `skill:skill_kinetic_burst` | 动能爆发 | `runeword` / 槽 3 | 2 | `🔄` | `burst` / `mint` | `['bounce', 'rose']` | 对齐弹射系色阶 `rose` + `bounce` |
| 12 | `skill:skill_meltdown_nova` | 熔毁新星 | `runeword` / 槽 3 | 2 | `🌋` | `flame` / `fire` | `['burst', 'fire']` | 区分焦土引爆，采用爆裂纹 `burst` |
| 13 | `skill:skill_blade_rain` | 剑刃雨 | `runeword` / 槽 3 | 2 | `⚔️` | `sword` / `slate` | `['flysword', 'cyan']` | 对齐飞剑系视觉 |
| 14 | `skill:skill_prismatic_shot` | 棱光炮 | `runeword` / 槽 3 | 3 | `🌈` | `beam` / `rose` | `['beam', 'arcane']` | 对齐七彩/棱镜系 `arcane` |
| 15 | `skill:skill_frost_nova_burst` | 冰霜新星 | `runeword` / 槽 3 | 2 | `❄️` | `burst` / `ice` | `['burst', 'cyan']` | 保留字形、色阶对齐 `cyan` |
| 16 | `skill:skill_irradiate_field` | 辐照领域 | `runeword` / 槽 3 | 2 | `☢️` | `spores` / `venom` | `['beam', 'venom']` | 区分瘟疫爆裂（激光系词条） |
| 17 | `skill:skill_flame_sword_dance` | 炎光剑舞 | `runeword` / 槽 3 | 2 | `🗡️` | `flysword` / `fire` | `['flysword', 'fire']` | 保留 |
| 18 | `skill:skill_static_field` | 静电力场 | `runeword` / 槽 3 | 2 | `⚡` | `rings` / `cyan` | `['rings', 'volt']` | 对齐雷电系 `volt` |
| 19 | `skill:skill_precision_volley` | 精准齐射 | `runeword` / 槽 3 | 2 | `🎯` | `arrow` / `blood` | `['target', 'blood']` | 区分幻影齐射，采用靶心 `target` |
| 20 | `skill:skill_gravity_well` | 引力坍缩 | `relic` / 槽 3 | 2 | `🕳️` | `nested` / `arcane` | `['nested', 'arcane']` | 保留 |
| 21 | `skill:skill_chrono_freeze` | 时滞冻结 | `relic` / 槽 3 | 3 | `⏳` | `hourglass` / `mint` | `['hourglass', 'mint']` | 保留 |
| 22 | `skill:skill_phoenix_blessing` | 不死鸟祝福 | `relic` / 槽 3 | 2 | `🔥` | `up` / `fire` | `['shield', 'fire']` | 直观表达火盾 |
| 23 | `skill:skill_meteor_strike` | 陨石轰击 | `shop` / 槽 3 | 3 | `☄️` | `down` / `fire` | `['down', 'fire']` | 保留 |
| 24 | `skill:skill_prism_overload` | 棱镜超载 | `shop` / 槽 3 | 2 | `🌟` | `star` / `rose` | `['star', 'arcane']` | 保留 |
| 25 | `skill:skill_fortune_strike` | 财富打击 | `shop` / 槽 3 | 2 | `💰` | `coin` / `brass` | `['coin', 'brass']` | 保留 |
| 26 | `skill:skill_arcane_missiles` | 奥术飞弹 | `legacy` | 1 | `✨` | `star` / `arcane` | `['star', 'arcane']` | 兼容旧档 |
| 27 | `skill:skill_kinetic_charge` | 蓄能填装 | `legacy` | 1 | `🔋` | `battery` / `volt` | `['battery', 'volt']` | 兼容旧档 |

> **药剂法术补充（`POTION_SPELL_DB` 9 项，`config.js:2830+`）**：全部统一归入 `potion:<id>`，复用 `art_objects.js` 的 `oFlask(ramp, glyph)` 32×32 像素药瓶（底瓶统一，瓶内液色+刻纹按主元素变色），不再散写 `❄️/🔥/⚡/🗡️/🌀` 原始 Emoji。

---

### 2.5 类别 4：遗物图标全量盘点（46 项现役 `RELIC_DB` + 26 项退役清理）

经脚本核验，现役 `RELIC_DB` 共 **46 项**（`common` 6 / `rare` 21 / `epic` 7 / `legendary` 8 / `cursed` 4）：
- **像素程序化物件覆盖率**：`src/pixel/art_objects.js:960-1027` (`RELIC_SPEC`) 已完整覆盖 **46/46（100%）**，但在 **20 项旧已移除遗物/消耗品** 上仍有历史残留；
- **旧位图映射表 (`RELIC_ICON_MAP`) 严重滞后且错位**：缺失 **16 个现役遗物** 的 PNG（`pinboard_second_row`、`lightning_stone`、`surge_echo`、`surge_venom`、`relic_gravity_core`、`relic_chrono_shard`、`relic_phoenix_feather`、`relic_sage_apothecary`、`mirror_magazine`、`echo_reverberation`、`element_injector`、`attribute_protocol`、`mortal_burst`、`corridor_arc`、`chaos_pact`、`greedy_wheel`），同时夹带 **20 个已移除遗物** 及 **6 个误放的 `skill_*` 技能图标**！
- **漏网字符**：`pinboard_second_row` 使用 `'▦'`（未在 `EMOJI_ICON` 登记），纯文本列表场景回退为几何字符。

| 分组（现役 46 项） | 遗物 ID 列表（`relic:<id>`） | 像素物件模板（`art_objects.js`） | 旧 `RELIC_ICON_MAP` 缺失项 |
|---|---|---|---|
| **核心与钉盘扩容（6）** | `gigantism_relic`, `stars_shines`, `optical_lens`, `pink_slime`, `energy_shield`(诅咒), `pinboard_second_row` | `orb`, `stars`, `lens`, `slime`, `shield`, `pegtile` | `pinboard_second_row`（且 `'▦'` 未映射） |
| **元素与属性弹珠解锁（12）** | `cryo_stone`, `pyro_stone`, `lightning_stone`, `tactical_kit_pierce`, `tactical_kit_scatter`, `tactical_kit_damage`, `explosive_ammo`, `prism_shard`, `russian_doll`, `surge_bounce`, `surge_echo`, `surge_venom` | `elemstone×3`, `crate×3`, `dynamite`, `prism`, `doll`, `surge×3` | `lightning_stone`, `surge_echo`, `surge_venom` |
| **前期过渡与刷新（4）** | `alchemist_powder_tube`, `guardian_barrier`, `fate_reroll_token`, `relic_reroll_seal` | `tube`, `barrier`, `coin`, `seal` | 无 |
| **主动技与药剂强化（4）** | `relic_gravity_core`, `relic_chrono_shard`, `relic_phoenix_feather`, `relic_sage_apothecary` | `voidcore`, `hourglass`, `feather`, `apothecary` | **全部 4 项均缺失 PNG** |
| **走私者符文包系列（4）** | `smuggler_pouch_common`, `smuggler_chest_rare`, `smuggler_vault_epic`, `smuggler_sanctum_legendary` | `bag`, `chest`, `vault`, `sanctum` | 无 |
| **即时战斗强化与诅咒（16）** | `desperation_blade`(诅咒), `hunter_instinct`, `rune_resonance_core`, `rune_siphon`, `opening_salvo`, `thunder_coil`, `ember_fuse`, `mirror_magazine`, `doomsday_timer`, `echo_reverberation`, `element_injector`, `attribute_protocol`, `mortal_burst`, `corridor_arc`, `chaos_pact`(诅咒), `greedy_wheel`(诅咒) | `blade`, `target`, `core`, `siphon`, `salvo`, `coil`, `fuse`, `mirror`, `clock`, `bell`, `syringe`, `chip`, `burst`, `arc`, `pact`, `wheel` | `mirror_magazine`, `echo_reverberation`, `element_injector`, `attribute_protocol`, `mortal_burst`, `corridor_arc`, `chaos_pact`, `greedy_wheel`（8 项） |

> **治理要求**：全站所有遗物渲染（`#phase-relic`、`#run-shop-overlay`、`#phase-pause` 已持有列表、`#phase-gameover`、真理之书）**一律经 `renderGameIcon('relic:' + id)` 出图**，彻底停用 `RELIC_DB[].icon` 原始 Emoji 与残缺的 `RELIC_ICON_MAP` 分支。

---

### 2.6 类别 5：货币、资源、状态与八大超凡图标

| 规范 ID | 中文名 | 作用域 | 现行问题（Emoji / 混用） | **规范像素图形 (`[glyph/obj, ramp]`)** | 视觉防混淆说明 |
|---|---|---|---|---|---|
| `currency:run_fragment` | **局内碎片**（锻造/升级/商摊） | 单局 | 顶栏画 `shard/fire`，商店写 `💎`/`💰`，技能抽屉无图标纯写 `"18碎片"` | **`shard` + `fire`**（炙热赤金碎晶） | **严格区别于局外碎片！** 全站所有局内碎片统一炙热赤金菱晶 |
| `currency:meta_shard` | **局外符文碎片** | 跨局永久 | 商店与炼金台顶栏混用 `🔮`（与打开炼金台按钮同 Emoji！） | **`runestone` + `arcane`**（紫晶符文石） | 绝不与局内碎片或「符文入口」共用图标 |
| `currency:alchemy_essence` | **炼金精华** | 跨局永久 | `META_SHOP_CONFIG` 用 `✨`（与奥术飞弹/群星闪烁撞车） | **`flask` + `brass`**（鎏金炼金瓶） | 清晰容器意象 |
| `currency:elem_rune_<el>` | **7 种元素符文货币**（火/冰/雷/弹/穿/散/光） | 跨局商店 | `config.js:21-27` 直接用原始 Emoji | 复用 `rune` 缩略石碑（对应元素色阶） | 统一元素色盘 |
| `currency:refine_ticket` | **R3 超凡首炼券** | 单局 | `ammo_vault.js:209,312` 用 **`🎫` ❌漏网 Emoji** | **`seal` + `brass`**（新增 7×7 `ticket` 像素字形） | 消灭系统彩色门票 Emoji |
| `status:sp_full` / `sp_empty` | **SP 技能晶（满/空）** | 战斗 | 画布用 `gem/cyan`；DOM 技能栏用 CSS 方点 | **`gem` + `cyan`** / **`gemEmpty` + `slate`** | 画布与 DOM（含 `SkillUpgradeSheet` 消耗点）100% 统一 |
| `status:barrier` | **防线屏障** | 战斗 | 顶栏 `shield/ice`；部分文案写 `🛡️`/`🔰` | **`shield` + `ice`** | 唯一护盾图标 |
| `status:boss_crown` | **首领倒计时/压阵** | 局内 | 顶栏 `crown/brass|blood`；Toast 拼 `👑` | **`crown` + `brass` / `blood`** | 危机时转血红 |
| `status:combo_mult` | **连击倍率** | 战斗 | `#multiplier-display` 纯文本胶囊 | `drawPlaque('brass')` + `5×7` 像素数字 | 统一黄铜铭牌 |
| `refine:<8_forms>` | **八大超凡形态**（`wind/sword/cluster/solar/permafrost/tesla/plague/prism`） | 弹药系统 | `bullet_card.js:44-50`、`ammo_vault.js` 全用 raw Emoji（`🌪️⚔️☄️🌋🧊🌩️☣️🌈`） | 复用对应元素字形 + **鎏金暗框 `brass` 内嵌徽标**（Ⅰ/Ⅱ/Ⅲ 罗马阶位点） | 严禁原生态 Emoji 与像素字形混排 |

---

### 2.7 类别 6：机关、导航与功能按钮图标

| 规范 ID | 用途 | 现行违规 / 漏网 Emoji | **规范像素字形 (`ICON_ROWS` 扩展后)** |
|---|---|---|---|
| `ui:anvil` | **符文铁砧锻造台**（新增） | 原 `⚒️` 映射为 `gear/brass`，缺铁砧/锤击语义 | **新增 `anvil`（7×7 铁砧）+ `hammer`（7×7 锻锤）** + `brass/fire` |
| `ui:fractionator` | 三段式炼金分馏仪 | `⚗️`（`flask/mint`） | 保留 `flask` + `brass`（或 32×32 机关小图） |
| `ui:plinko_forge` | 炼金倍率熔炉 | `🎰`（`dice/brass`）、`🔥` | `dice` + `fire` / 新增 `furnace`（熔炉） |
| `ui:codex` | `📖 真理之书` 跨浮层入口 | 全部硬写 `'📖'` | `book` + `brass`（全站唯一图鉴入口徽记） |
| `ui:pause` / `ui:speed` / `ui:stats` | 顶栏暂停 / 倍速 / 伤害统计 | `#settings-btn` 写 `⚙️`、统计写 `📊` | `pause/slate`、`speed/brass`、`chart/cyan` |
| `ui:sound` / `ui:mute` / `ui:audio_hybrid` | 暂停菜单音效与音源切换 | `index.html:5902` 写 **`🎻` ❌漏网 Emoji** | `sound/ice`、`mute/slate`；**`🎻` 替换为 `sound/brass`** |
| `ui:magnet` / `ui:salvage` | 熔炉偏折磁铁 / 熔渣回收 | `config.js:201,211`、`plinko_fusion_ui.js:1606` 写 **`🧲`/`♻️` ❌漏网 Emoji** | **新增 `magnet` + `loop/venom`** |
| `ui:scale_dispatch` / `ui:marble_shop` | 工坊调度 / 弹珠盲盒 | `ui_system.js:1529` 写 **`⚖️` ❌**、`run_shop.js:473` 写 **`🎱` ❌** | `gear/brass` + `marbleArt('rainbow')` |
| `ui:tilt_gyro` / `ui:arrow_flow` / `ui:endless` | 陀螺仪提示 / 流程箭头 / 无尽 | `plinko_fusion_ui.js:662` **`📱` ❌**、`ammo_vault.js:432` **`➜` ❌**、`game_over.js:583` **`♾️` ❌** | **新增 `tilt` 像素icon** / 纯单色矢量 `→` / `loop/brass` |
| `ui:lock` / `ui:check` / `ui:info` / `ui:close` | 锁定 / 选中 / 详情 / 关闭 | 散写 `🔒`、`✓`、`详`、`✕` | `key/slate`、`check/venom`、`question/brass`、`close`（7×7 像素叉） |

---

### 2.8 类别 7：敌人词条（27 项）与基底 / 首领肖像（9 + 8 项）

- **敌人词条（27 项）**：`src/pixel/icons.js:110-138` (`AFFIX_STYLE`) 与 `src/bitmap_icons.js:414-442` (`ENEMY_AFFIX_ICON_MAP`) 已实现 **27/27（100%）** 完整对齐（`shield`, `radiantAegis`, `energyArmor`, `phaseShield`, `livingArmor`, `armorSpore`, `lowDamageImmune`, `deflectShell`, `siegeBreaker`, `overloadReactor`, `regen`, `haste`, `devour`, `healer`, `jump`, `clone`, `berserk`, `runeBearer`, `adaptiveRune`, `heavyArmor`, `deflectionWard`, `echoRelay`, `prism`, `hive`, `siege`, `gravityWell`, `carrier`），采用统一 16×16 六角铁牌 `drawAffixBadge(glyph, ramp)`。
  - **残留问题**：`src/config.js:1101-1106`（奥罗波罗斯首领 6 种附体姿态）仍在用单汉字图标（`'盾' '愈' '裂' '疾' '噬' '雷'`）而非 `affix:*` 像素图标；`src/systems.js` `affixDict` 仍依赖 `emoji_icons.js` 事后替换文本前缀 Emoji。
- **敌人基底与首领肖像**：`ENEMY_V2_METADATA`（9 种基底：`bastion`, `carrier`, `deflector`, `echoSpire`, `gravityWell`, `hive`, `maw`, `prism`, `siege`）与 `BOSS_DB`（8 首领：`ignis`, `glacies`, `mikro`, `devourer`, `viridis`, `tesla`, `chimera`, `ouroboros` + `unknown` 封印）均已由 `art_registry.js:145-167` 程序化像素接管，统一收归 `enemy:<archetype>` 与 `boss:<id>` 命名空间。

---

### 2.9 全站违规现状红黑榜汇总（Violation Audit Matrix）

| 违规类型 | 严重度 | 实测违规清单（精确文件与行号） | 强制整改措施 |
|---|---|---|---|
| **V1. 图形上生硬贴字（Text-on-Graphic）** | **P0** | 1. **`RuneLoot` 战场掉落贴 `"L1"`**：`src/entities.js:5699-5710`（`ctx.fillText('L' + level, ...)`）；<br>2. **DOM 符文格/仓库叠 `"Lv.1"`**：`src/ui/hud.js:337-340`、`src/ui/rune_launcher.js:43,51`；<br>3. **熔炉拆珠图标右下硬贴 `+N`**：`src/ui/plinko_fusion_ui.js:3084`；<br>4. **战斗技能钮挤贴 `Lv.1` + `⏳ 1 SP`**：`src/ui/hud.js:1785-1787`；<br>5. **炮座极小 `11×9px` 硬塞 `"详"`**：`src/pixel/emplacement.js:194,306`。 | **全面禁止图形贴字**：符文改用 **4 档稀有度框材质 + 底部 1/2/3 颗微光宝石点数 + 光环**；技能等级改用 **3 格宝石点**；拆珠数量改用外部 `AlchChip`；炮座旧双槽直接退役。 |
| **V2. 12 个未映射 Emoji 直接穿透像素画风** | **P0** | 经脚本全仓实测，以下 **12 个 Emoji 不在 `EMOJI_ICON` 表中**，在像素模式下原样渲染为 OS 彩色 Emoji：<br>• `🏹`（`config.js:2507` 幻影齐射 — 高频战斗技能！）<br>• `🎫`（`ammo_vault.js:209,312,379,454`、`plinko_fusion_ui.js:1381` — 5 处）<br>• `♻️`（`config.js:201`、`plinko_fusion_ui.js:1606,1735` — 3 处）<br>• `📱`（`plinko_fusion_ui.js:662,833,2184` — 3 处）<br>• `🧲`（`config.js:211`）、`🎻`（`index.html:5902`）、`⚖️`（`ui_system.js:1529`）、`🎱`（`run_shop.js:473`）、`⬇`（`gacha_ceremony.js:2860`）、`♾️`（`game_over.js:583`）、`⤴️`（`config.js:353`, `hud.js:764`）、`🗡🗡` 双字（`config.js:352`）及 `▦`（`config.js:2000`）。 | 补全 `ICON_ROWS` 缺失字形（`anvil`, `hammer`, `ticket`, `magnet`, `tilt`, `close`）并废除所有业务代码中的 Emoji 字面量，统一走 L1 `renderGameIcon()` / `drawGameIcon()`。 |
| **V3. Emoji 与像素图标同屏混用** | **P1** | • `entities.js:5696` / `5519`：Canvas 直接 `fillText(icon)` 画系统 Emoji；<br>• `hud.js:1605` / `1784`：技能抽屉用原始 `${sk.icon}` 而战斗画布用 `getIcon()`；<br>• `hud.js:336`：`_buildRuneIconEl` 直接输出 `frame.textContent = icon` Emoji；<br>• `bullet_card.js:680-681`、`ammo_vault.js:215,313`：超凡徽章与顶栏用原始 Emoji 与 `getAttributeIconSrcByKey` PNG 混排。 | 严禁业务模板拼接任何 Emoji；DOM 统一调用 `renderGameIcon()`，Canvas 统一调用 `drawGameIcon()`；MutationObserver `emoji_icons.js` 仅作为迁移过渡期的临时兜底，迁移完毕后下线。 |
| **V4. 同物多色 / 变体误作等级** | **P1** | 1. **`MARBLE_RAMP` vs `ATTRIBUTE_STYLE` 5 处冲突**（`pierce`/`damage` 紫红反转、`cryo`/`echo`/`overcharge` 漂移）；<br>2. **8 个 v13 核心技能缺失 `SKILL_GLYPH`** + `hud_combat.js:262` 自写猜测函数；<br>3. **`art_registry.js:190` / `icon_html.js:39` 把 `rune_*_1/_2` 误解析为等级**（导致传说 `rune_scatter_1` 画成低级石碑）。 | 所有属性色阶、技能图标、符文变体稀有度与强化等级全部收口至 L0 Tokens + L1 `IconRegistry` 唯一定义表。 |
| **V5. 样式逃逸与 WCAG 违规** | **P1** | • `pixel_theme.css:180` 豁免 10 个浮层导致 `border-radius: 7px–14px`、毛玻璃、蓝紫渐变大量回潮；<br>• `hud.js:1568-1640`、`run_shop.js:260-484` 在 JS 字符串硬写大量内联 `style="..."`；<br>• `run_shop.js:436`（`opacity: 0.5`）与 `systems.js:4371,4383`（`opacity: 0.4`）违反禁用态 `opacity >= 0.85` 规范。 | 全面改用 L2 原子原语（`AlchButton` / `AlchModalShell`），禁用态一律暗铁虚线 + 亮灰文字（`opacity: 1`），`border-radius: 0px` 仅球体豁免。 |

---

## 三、游戏 UI 前端组件化分层架构（Atomic Design for Game UI）

为彻底终结“每加一个新功能就新写一套内联 HTML + 独立 CSS 皮肤 + 新建 Emoji 映射表”的熵增，按标准前端组件库工程范式，在 `src/ui/kit/` 下建立严格**单向依赖的 4 层组件化架构**：

```text
  L3 Composite Widgets   (业务级复合部件：Combat3OrbDock / BulletAnatomyModal / SkillUpgradeSheet / RuneAnvilForge)
           │  仅允许组合 L2 + L1 + L0
           ▼
  L2 Atomic Primitives   (无业务逻辑原子原语：AlchButton / AlchChip / AlchTierBadge / AlchModalShell / AlchOrbTile / AlchRuneTile / AlchSkillCard)
           │  仅允许消费 L1 + L0
           ▼
  L1 Icon & Glyph Kit    (唯一资产注册表：IconRegistry + renderGameIcon + drawGameIcon)
           │  仅允许消费 L0 + pixel/raster/art_objects
           ▼
  L0 Design Tokens       (唯一事实源令牌：色盘 / 表面材质 / 间距 / 字阶 / 圆角 / Z-Index / 安全区变量)
```

### 3.1 目标工程目录规划（`src/ui/kit/`）

```text
src/ui/kit/
├── index.js                       # 统一公共出口（业务层只能从此导入，禁止深层跨私路径）
├── tokens/
│   ├── tokens.css                 # L0 CSS Custom Properties（全站唯一 CSS 变量源）
│   └── tokens.js                  # L0 只读 JS/Canvas Token 常量（与 src/pixel/palette.js 同源导出）
├── icons/
│   ├── icon_registry.js           # L1 全站唯一注册表（attr / rune / skill / relic / currency / affix / ui / potion / enemy / boss）
│   ├── dom_icon.js                # L1 DOM 渲染入口：renderGameIcon(id, opts) -> HTML | HTMLElement
│   └── canvas_icon.js             # L1 Canvas 渲染入口：drawGameIcon(ctx, id, opts)（整像素对齐 + 零模糊）
├── primitives/
│   ├── primitives.css             # L2 原子组件统一样式表（0px 硬角、WCAG AAA、禁用态 opacity>=0.85）
│   ├── AlchButton.js              # L2 4 态标准按钮（primary / secondary / danger / disabled）
│   ├── AlchChip.js                # L2 ICON + 数值单行不折芯片
│   ├── AlchTierBadge.js           # L2 无灰边净光 5 星进度条 + 综合阶位标 + 宝石等级点
│   ├── AlchModalShell.js          # L2 统一弹窗外壳（顶栏/滚动主区/底栏 CTA + 挂载/Z-Index/FocusTrap/PauseLease/G3 止泡）
│   ├── AlchOrbTile.js             # L2 固定左上光影实效弹珠槽（内嵌 380ms 长按 / 右键解剖契约）
│   ├── AlchRuneTile.js            # L2 零文字符文瓦片（稀有度材质框 + 底部宝石点数 + 光环，严禁 "L1"/"Lv.1"）
│   └── AlchSkillCard.js           # L2 瘦身版极简技能卡（供 SkillUpgradeSheet 专案）
└── widgets/
    ├── Combat3OrbDock.js          # L3 战斗底部 3 槽实效弹珠直换坞（对接 01 审计 Band 4 定高规范）
    ├── BulletAnatomyModal.js      # L3 统一弹药解剖弹窗（L6 z:5100，接管原 bullet_card 解剖 + emplacement_inspection）
    ├── SkillUpgradeSheet.js       # L3 技能树与升级抽屉（合并原 mobile-skill-guide 与 skill-editor）
    └── RuneAnvilForge.js          # L3 暗黑炼金锻铁精准锤击符文打造台（对接 04 规范）
```

---

### 3.2 L0 Tokens：全站唯一设计令牌规范

所有 CSS 与 Canvas 渲染必须消费 L0 Tokens，**严禁在业务组件中写散装 `#0f172a`、`rgba(168,85,247,0.4)`、`border-radius: 10px`、`z-index: 9998`**。

#### 3.2.1 核心 CSS 变量契约（`src/ui/kit/tokens/tokens.css`）

```css
:root {
  /* === 1. 色盘与暗黑炼金表面材质（对齐 src/pixel/palette.js） === */
  --alch-ink: #07060c;               /* 1px 统一像素描边与最深阴影 */
  --alch-void: #0c0b14;              /* 场景最暗底色 */
  --alch-surface-bg: #0f1218;        /* L0 弹层主底板（黑曜石） */
  --alch-surface-panel: #181d25;     /* L1 锻铁面板面 */
  --alch-surface-raised: #232a34;    /* L2 抬起卡片/悬停面 */
  --alch-surface-inset: #0a0d12;     /* 内凹槽（进度条/空槽/芯片底） */
  --alch-border-line: #313a46;       /* 常规锻铁分界线 */
  --alch-border-hi: #46505d;         /* 亮棱高光线 */

  /* 交互唯一金属：古铜金（Brass） */
  --alch-brass-dark: #7a4e14;
  --alch-brass: #d29c2a;
  --alch-brass-hi: #efc75a;
  --alch-brass-peak: #fde9a6;

  /* 文本对比阶梯（黑曜石底 WCAG 2.1 AAA ≥ 7.0:1） */
  --alch-text-main: #f0f3f5;         /* 对比度 ~16.8:1 */
  --alch-text-sub: #c5cdd6;          /* 对比度 ~11.2:1（较旧 #a9b2bc 提亮确保小字 AAA） */
  --alch-text-muted: #98a4b3;        /* 禁用态文字，严禁 opacity < 0.85，对比度 ~7.1:1 */
  --alch-text-gold: #efc75a;         /* 重要标题/古铜数显 */
  --alch-text-on-brass: #0c0a10;     /* 古铜实底主按钮前景字（对比度 ~11.8:1） */

  /* 语义状态与稀有度边框唯一色阶 */
  --alch-good: #86d14e;
  --alch-warn: #f99b2a;
  --alch-danger: #e8685c;
  --alch-danger-bg: #3b1018;
  --alch-info: #8fcbff;
  --alch-focus: #86ecea;
  --alch-sp: #3ec6cc;

  --alch-rarity-common: #828d9a;     /* slate */
  --alch-rarity-rare: #509fec;       /* ice */
  --alch-rarity-epic: #a768dc;       /* arcane */
  --alch-rarity-legendary: #efc75a;  /* brass */
  --alch-rarity-cursed: #e8685c;     /* blood */

  /* === 2. 间距标尺（4px 整数网格） === */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;

  /* === 3. 像素字阶（适配 Fusion Pixel 12px，整数像素不糊） === */
  --font-pixel: 'Fusion Pixel 12px Proportional SC', monospace;
  --text-xs: 10px;                   /* 仅用于芯片短标/角标，行高 1.2 */
  --text-sm: 11px;                   /* 辅助信息/次级提示，行高 1.35 */
  --text-base: 12px;                 /* 标准像素正文字号（1× 清晰基准），行高 1.4 */
  --text-md: 14px;                   /* 卡片名称/按钮主文 */
  --text-lg: 16px;                   /* 弹窗主标题 */
  --text-xl: 20px;                   /* 阶段标题 */

  /* === 4. 圆角铁律（像素硬直角 0px，仅球体/宝石点豁免） === */
  --radius-ui: 0px;                  /* 面板/按钮/芯片/弹窗/输入 100% 硬直角 */
  --radius-orb: 50%;                 /* 仅弹珠球体、宝石光点允许正圆 */
  --border-pixel: 2px;               /* 标准像素硬边框宽度 */
  --shadow-pixel: 0 2px 0 var(--alch-ink);
  --touch-min: 44px;                 /* 移动端最小可点热区红线 */

  /* === 5. 全站权威 Z-Index 10 级阶梯（100% 对齐 02_overlay_flows_audit.md） === */
  --z-canvas: 1;                     /* L0: 战场/研磨画布与底坞 (1–99) */
  --z-dock: 42;                      /* L0: 战斗底部 3 槽实效弹珠坞 */
  --z-hud: 110;                      /* L1: 全局常驻 HUD (100–199) */
  --z-phase: 1010;                   /* L2: 全屏元/商店/结算/遗物/炼金台 (1000–1999) */
  --z-drawer: 2100;                  /* L3: 信息抽屉/局内商店/弹珠商店 (2000–2999) */
  --z-contraption: 3100;             /* L4: 工坊调度/分馏仪/熔炉/铁砧/弹药库/试车台/技能升级 (3000–3999) */
  --z-anvil-forge: 3350;             /* L4: 符文铁砧锻造台预留位 */
  --z-skill-sheet: 3650;             /* L4: SkillUpgradeSheet */
  --z-pause: 4100;                   /* L5: 暂停菜单与自定义二次确认 (4000–4499) */
  --z-anatomy: 5100;                 /* L6: BulletAnatomyModal 弹药解剖弹窗 (5000–5499) */
  --z-codex-top: 6100;               /* L7: 真理之书跨浮层顶置态 (6000–6499) */
  --z-banner: 7100;                  /* L8: Boss/回合横幅 (7000–7499) */
  --z-toast: 7500;                   /* L8: 全局 Toast（挂 body，永不被遮） */
  --z-crt: 9000;                     /* L9: 非交互屏幕后处理覆膜 */

  /* === 6. 安全区与 4-Band 垂直几何预算（对齐 01_playfield_scenes_audit.md） === */
  --safe-top: env(safe-area-inset-top, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);
  --stage-w: min(100vw, calc(100dvh * 9 / 16), 480px);
  --hud-top-h: 36px;                 /* 战斗顶栏 36px，研磨顶栏 40px */
  --dock-bottom-reserve: 96px;       /* 375×667 定高 96px；480×853 媒体查询覆盖为 108px */
}
```

---

### 3.3 L1 Icon & Glyph Kit：单一导出契约与绝对禁令

L1 层在 `src/ui/kit/icons/` 提供全站唯二的图标渲染入口——**DOM 走 `renderGameIcon`、Canvas 走 `drawGameIcon`**，底层共享同一份只读 `IconRegistry` 与像素画布 LRU 缓存（美术分辨率整像素缩放，严禁平滑插值糊边）：

#### 3.3.1 统一 ID 命名空间协议

| 命名空间前缀 | 覆盖对象 | 示例 ID | 底层画法来源 |
|---|---|---|---|
| `attr:<key>` | 19 属性（含 `empty`） | `attr:pyro`, `attr:multicast` | `drawAttributeBadge` / `getIcon`（`ATTRIBUTE_TOKEN`） |
| `marble:<type>` | 19 属性实效弹珠静态缩略 | `marble:cryo`, `marble:rainbow` | `drawMarble`（修复 `MARBLE_RAMP` 后） |
| `rune:<runeId>` | 17 种符文（**显式接收 `rarity` + `level`**） | `rune:rune_pyro_2` + `{ level: 3 }` | 新版零文字 `drawRune(element, rarity, level)` |
| `skill:<skillId>` | 全部 27 个主动技（补齐 8 项 v13） | `skill:skill_overload_chamber` | `drawSkillSigil(glyph, ramp)` |
| `relic:<relicId>` | 全部 46 个现役遗物 | `relic:relic_sage_apothecary` | `drawRelic(id)` |
| `potion:<potionId>` | 9 种药剂法术 | `potion:potion_frost_seal` | `oFlask(ramp, glyph)` |
| `currency:<id>` | 局内碎片 / 局外符石 / 炼金精华 / 首炼券 / SP 晶 | `currency:run_fragment`, `currency:meta_shard` | `getIcon` / `drawObject` |
| `affix:<affixId>` | 27 种敌人词条 | `affix:phaseShield`, `affix:runeBearer` | `drawAffixBadge` |
| `enemy:<arch>` / `boss:<id>` | 9 敌人基底 / 8 首领 + `boss:unknown` | `enemy:bastion`, `boss:ignis` | `enemyPortrait` / `bossPortrait` |
| `ui:<name>` | 机关、导航、状态操作键（含新增 `anvil`/`hammer`/`ticket`/`magnet`） | `ui:anvil`, `ui:codex`, `ui:pause` | `getIcon`（7×7 + 1px INK） |

#### 3.3.2 标准化 API 签名（DOM & Canvas 双入口）

```js
/**
 * L1 DOM 单一图标导出：始终返回最近邻像素渲染的 <img> 或组合容器，零系统 Emoji 泄漏
 * @param {string} id - 规范命名空间 ID（如 'attr:pyro' / 'rune:rune_pyro_2' / 'skill:skill_res_volley' / 'currency:run_fragment'）
 * @param {object} [opts]
 * @param {number} [opts.size=16]             - 展示尺寸（CSS px，建议 14 / 16 / 20 / 24 / 32 / 40）
 * @param {'glyph'|'badge'|'object'} [opts.variant='badge'] - 裸 7×7 点阵 / 带石槽徽记 / 完整像素物件
 * @param {'common'|'rare'|'epic'|'legendary'|'cursed'} [opts.rarity] - 符文/遗物稀有度（默认从 DB 自动读取）
 * @param {1|2|3} [opts.level]                - 符文强化等级（绘制底部 1/2/3 颗微光宝石点，严禁输出 "L1" 文字！）
 * @param {'normal'|'active'|'dim'|'disabled'} [opts.state='normal'] - 降阶暗化或高亮
 * @param {string} [opts.ariaLabel='']        - 无障碍说明（空串则自动 aria-hidden="true"）
 * @param {string} [opts.className='']        - 附加类名
 * @param {'html'|'node'} [opts.as='html']    - 返回 HTML 字符串或 HTMLElement
 * @returns {string|HTMLElement}
 */
export function renderGameIcon(id, opts = {}) { /* ... */ }

/**
 * L1 Canvas 单一图标导出：自动整像素对齐 Math.round(x/y)，禁用平滑，可选稀有度光环脉冲
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} id                         - 规范命名空间 ID
 * @param {object} opts
 * @param {number} opts.x                     - 绘制 X 坐标
 * @param {number} opts.y                     - 绘制 Y 坐标
 * @param {number} [opts.size=24]             - 目标边长（画布逻辑像素）
 * @param {'center'|'top-left'} [opts.anchor='center']
 * @param {'common'|'rare'|'epic'|'legendary'|'cursed'} [opts.rarity]
 * @param {1|2|3} [opts.level]                - 符文等级（底部 1/2/3 微光宝石点，零文字）
 * @param {number} [opts.time=0]              - 动画秒数（用于稀有度星尘光环呼吸）
 * @param {boolean} [opts.glow=false]         - 是否绘制匹配色阶的稀有度脉冲光环
 * @param {'normal'|'dim'} [opts.state='normal']
 */
export function drawGameIcon(ctx, id, opts = {}) { /* ... */ }
```

#### 3.3.3 L1 工程红线（硬门禁）
1. **零业务 Emoji**：`src/ui/`、`src/combat/`、`src/entities.js` 新增与重构代码中，禁止在模板字符串或 `ctx.fillText` 中直接写入任何彩色 Emoji；
2. **零硬编码属性色**：禁止在业务模块新建 `COLORS = { pyro: '#fb923c', ... }` 或 `ICON_MAP` 副本；
3. **零图形贴字**：严禁在 Canvas 图标或 DOM 图标角标内绘制 `"L1"`、`"Lv.1"`、`"+3"`、`"详"` 覆盖图标主体；
4. **单次解析缓存**：同一 `(id, variant, rarity, level, state)` 键仅生成一次 `HTMLCanvasElement` 与 `dataURL`，避免每帧重编码 PNG。

---

### 3.4 L2 Atomic Primitives：7 大原子原语工程规范

所有原子原语均为纯视图组件（不直接读取 `window.game`，只通过 Props 与事件回调交互），均保证 **0px 像素硬角（球/点豁免）**、**WCAG 2.1 AAA 对比度** 与 **移动端 `≥44px` 触控热区**。

| # | 原语组件 | 核心职责与形态变体 | 关键 Props 契约 | 刚性设计红线 |
|---|---|---|---|---|
| **P1** | **`AlchButton`** | 全站唯四按钮态：<br>• `primary`：古铜金实底 `#d29c2a→#efc75a` + 深墨字 `#0c0a10` + 2px 亮铜棱<br>• `secondary`：锻铁暗底 `#181d25` + `2px` 亮铁边 + `#f0f3f5` 白字<br>• `danger`：血铜暗底 `#3b1018` + `2px #e8685c` 边 + 浅绯白字<br>• `disabled`：暗铁实底 `#181d25` + `2px dashed #46505d` + `#98a4b3` 亮灰字 | `{ label, iconId, variant: 'primary'\|'secondary'\|'danger', size: 'sm'\|'md'\|'lg', costChip?: { iconId, value, insufficient? }, disabled?, disabledHint?, fullWidth?, onClick }` | 1. **严禁 `opacity < 0.85`** 表达禁用态（禁用态固定 `opacity: 1` + 虚线边框 + 清晰原因或暗红消耗数字）；<br>2. `md/lg` 最小高度 `44px` / `48px`，`touch-action: manipulation`；<br>3. 按下态硬位移 `translateY(2px)`，无模糊外发光。 |
| **P2** | **`AlchChip`** | 紧凑单行「像素 ICON + 数值/短标」信息微片（属性层数、货币余额、碎片消耗、状态标记） | `{ iconId, value, label?, tone?: 'default'\|'attr'\|'gold'\|'danger'\|'refine', attrKey?, size?: 'xs'\|'sm'\|'md', title? }` | 1. 强制 **`white-space: nowrap; flex-shrink: 0`**，绝对单行不折行；<br>2. 数字强制 `font-variant-numeric: tabular-nums`；<br>3. 文本对比度在 `--alch-surface-inset` 底上严格 ≥ 10:1。 |
| **P3** | **`AlchTierBadge`** | 全站唯一评级与阶位原语，统一 3 种无灰边净光子形态：<br>• `mode='star-bar'`：无灰边 5 星连续水平进度条（内凹暗影槽 + 饱满属性分段色 + 宝石光泽，复用 Ver 14.0 `renderStarBarSvg`）<br>• `mode='tier-pill'`：中性综合阶位标 `S / A / B / C`（无不明黄星）<br>• `mode='pips'`：净光菱形/圆润宝石阶位点（`filled / max`，如 `●○○` `●●○` `●●●`） | `{ mode: 'star-bar'\|'tier-pill'\|'pips', dim?, tierKey?, score?, current?, max?, tone?: 'brass'\|'cyan'\|'rarity', compact? }` | 1. **严禁灰色刺眼星形描边**（`stroke: none`）；<br>2. `pips` 模式下，已点亮宝石带左上 `1px` 白高光 + `1px INK` 描边，未点亮为内凹暗槽 `gemEmpty`，替代所有 `"Lv.1"` 文本胶囊！ |
| **P4** | **`AlchModalShell`** | 全站统一弹窗与抽屉外壳（`variant: 'modal' \| 'sheet' \| 'fullscreen'`），固定 3 段结构：<br>• **Header (`44px`)**：左图标+短标题 · 右侧货币 `AlchChip` + 可选 `📖` 直达按钮 + `44×44px` `✕` 关闭键<br>• **Body (`flex:1; min-height:0; overflow-y:auto`)**：暗色像素滚动条主区<br>• **Footer (`52–60px` 可选)**：固定底部主/次 `AlchButton` CTA 槽 | `{ id, title, iconId?, layer: 'L2'\|'L3'\|'L4'\|'L5'\|'L6'\|'L7', variant, maxWidth?: '400px'\|'480px'\|'840px', headerChips?: [], codexEntryId?, footerHtml?, pauseLease?: boolean, closeOnBackdrop?: boolean, onClose }` | 1. **统一挂载 `document.body`**（绝不塞进 `#game-container` 或 `<dialog>.showModal()`）；<br>2. 自动安装 **G3 6 事件穿透护盾**（阻断 `pointer/mouse/touch` 冒泡）；<br>3. 自动接入 **PauseLease 租约 + Focus Trap + `Escape` 关闭并无损归还焦点**；<br>4. 点击 `📖` 自动以 `L7 (6100)` 打开真理之书不丢当前状态。 |
| **P5** | **`AlchOrbTile`** | 跨场景统一的「实效弹珠瓦片」（用于战斗 3 槽、试车台、选弹、熔炉、弹药库、铁砧催化剂槽）：<br>• `46–54px` 实时 Canvas `drawCompositeAmmo` 渲染球体<br>• 顶部 1 行极简槽位/选中标；下方至多 2 行 4 枚 `AlchChip` | `{ recipe, size?: 46\|54\|38, slotLabel?, selected?, empty?, animated?, chipsMode?: 'compact-4'\|'star-3', onTap?, onInspect? }` | 1. **固定世界坐标光影铁律**：球体旋转/呼吸动画时，**仅内部元素纹理/核/纹样旋转，左上角主高光点、菲涅耳边缘光与右下暗部投影必须锁定世界坐标系绝对静止**；<br>2. **统一手势契约**：轻点触发 `onTap`；**380ms 长按（顶部 2px 古铜进度条，移动 >10px 取消并拦截后续 click 650ms）或 PC 右键**必唤 `onInspect`（打开 `BulletAnatomyModal`），彻底淘汰 `20×18px` 极小「详」钮。 |
| **P6** | **`AlchRuneTile`** | 跨场景统一的「零文字符文瓦片」（用于炼金台 3×3 网格、仓库、选择器、商摊、铁砧打造台实时预览、战场掉落 `RuneLoot` 渲染）：<br>• 中央 `24×24` 像素符文石碑（按 `element` 刻纹）<br>• 四周 4 档稀有度边框材质 + 光环<br>• **底部居中 1 / 2 / 3 颗微光宝石点数** | `{ runeId, level: 1\|2\|3, rarity?, size?: 48\|56\|64, selected?, activeRuneword?, showTriggerDot?, onTap?, onInspect? }` | 1. **零文字硬约束**：瓦片图形上 **绝对禁止** 出现 `"L1"`、`"L2"`、`"L3"`、`"Lv.1"`、`"NEW"` 遮字贴纸（触发新词条用右上角 6px 脉冲金星光点表达）；<br>2. 严格区分 `runeId`（决定元素+稀有度）与 `level`（决定底部宝石点数与边框升阶），杜绝 `_1/_2` 误解析 Bug；<br>3. DOM 瓦片与 Canvas `RuneLoot` 共享同一 `drawRuneTile()` 绘制内核。 |
| **P7** | **`AlchSkillCard`** | 专案极简技能卡（详见第四章）：<br>• 左 `40×40` 技能印记 + 底部 SP 晶点<br>• 中 2 行：`技能名` + `AlchTierBadge(pips 1..3)` / 单行量化数值跃升 `效果：A → B`<br>• 右 1 枚精简消耗 `AlchButton`（`⬆ 碎片数` / `✦ 满`）<br>• 可选展开态：点击 `i` 或长按手风琴滑出 1 行精简机制 + `📖` | `{ skillId, name, spCost, level: 1\|2\|3, maxLevel: 3, deltaText, upgradeCost?, canUpgrade, isEquipped, slotRole, expanded?, onSelect?, onUpgrade?, onToggleDetail?, onOpenCodex? }` | 1. 默认态固定紧凑高度 **`64px`**（不折行、不换行撑高）；<br>2. 默认态**禁止显示整段 `SKILL_DB.desc`**，单卡有效文字 ≤ 16 字（对比现状砍掉 ≥ 65%）；<br>3. 装备切换直接由点击卡片主体完成（古铜亮框 + 左侧激活光条），右侧仅保留单一升级按钮，绝不双钮挤爆。 |

---

### 3.5 L3 Composite Widgets：4 大复合业务部件组装契约

| # | 复合部件 | 组合的 L2/L1 组件 | 挂载层级与尺寸约束 | 职责边界与跨文档对齐 |
|---|---|---|---|---|
| **W1** | **`Combat3OrbDock`** | `AlchOrbTile × 3` + `AlchChip × (2..4/槽)` | `L0 (z:42)`，宽 `72%`，**锁定定高 `96px`（375px） / `108px`（480px）** | 100% 对齐 `01_playfield_scenes_audit.md` 战斗 Band 4：① 彻底删除上探 `-22px` 的 `.cmd-topbar`（符文入口移顶栏、`+N候` 缩为槽 3 右上角微型数字）；② 与右侧像素技能舱顶底齐平；③ 保证 `cannonRect.bottom <= dockRect.top - 8`。 |
| **W2** | **`BulletAnatomyModal`** | `AlchModalShell(L6)` + `AlchOrbTile(lg)` + `AlchTierBadge(star-bar × 3 + tier-pill)` + `AlchChip` 属性砖网格 + `AlchButton` | `L6 (z:5100)`，`max-width: 400px` | 统一取代原 `bullet_card.js` 解剖弹窗与 `emplacement_inspection.js` `<dialog>`；任意属性砖点击跳转真理之书升至 `L7 (6100)` 不被反压；战斗期自动持有 PauseLease。 |
| **W3** | **`SkillUpgradeSheet`** | `AlchModalShell(L4, sheet)` + `AlchChip`(当前局内碎片) + `AlchSkillCard × N` + 折叠式未解锁里程碑条 | `L4 (z:3650)`，`max-width: 380px`，`max-height: 82dvh` | **合并 `#mobile-skill-guide-overlay` 与 `#skill-editor-overlay`**；全面落地第四章极简瘦身规范（单屏一扫即懂、单卡文字砍 ≥65%、直接看清 `A → B` 数值跃升）。 |
| **W4** | **`RuneAnvilForge`** | `AlchModalShell(L4)` + `AlchChip`(碎片余额 / 元素偏置预览条) + `AlchRuneTile`(铁砧中央实时蜕变符文，零 `"L1"` 贴字) + `AlchOrbTile`(催化剂投入槽) + 锻铁摆锤精准槽 Canvas + 双大 `AlchButton`（`挥锤锻打` / `收锤落袋`） | `L4 (z:3350)`，`375×667` 全安全区零裁剪（对齐 `04_rune_forging_anvil_spec.md`） | 挂接于炼金台与工坊入口；**接口契约**：接收 `{ fragments, catalystMarbles, anvilState }`，阶段一合格出 Lv.1 基础符文解锁 `收锤落袋`，阶段二每锤按 `AlchRuneTile` 实时演进「稀有度框 + 宝石点数（1→2→3）」与元素偏置，失手触发炸裂废渣反馈；严禁出现多余说明废字。 |

---

## 四、重点专案改造样板：技能升级界面瘦身规范（`SkillUpgradeSheet`）

### 4.1 现状深度拆解：为什么当前技能点击升级页「密密麻麻让人头大」？

实读 `src/ui/hud.js:1542-1690`（`ui_openMobileSkillGuide`）、`src/ui/rune_launcher.js:3689-3746`（`ui_renderSkillEditor`）与 `src/config.js:2380-2826`（`SKILL_DB`），锁定 **5 大信息过载根源**：

| 序号 | 过载病灶 | 精确源码位置 | 玩家体感危害（`375×667` 实测） |
|---|---|---|---|
| **1** | **顶栏与分区头先堆 102 字说明书** | `hud.js:1633-1640` | 顶栏写 `"⚡ 炼金技能树与升级"` + 33 字长副标 `"首满充能觉醒单技 · 消耗局内碎片可升至 Lv.3 · 当前碎片 24"`；三个分区头又各自塞进 18–23 字完整规则括号（`"槽 1 · 战术填装（1 SP · 首满充能觉醒）"` 等），**首屏前 35% 高度全在读规则说明书**。 |
| **2** | **单卡头部强塞 6 坨元素，在 375px 下惨烈折行** | `hud.js:1603-1616` | 单卡顶部净宽仅 `~326px`，却并排放了：① Emoji + 技能名、② `Lv.1` 边框胶囊、③ `(2 SP)` 文字、④ `⬆ 升至 Lv.2 (18碎片)` 12 字按钮、⑤ `切换装备` / `✓ 已装备` 按钮！`flex-wrap: wrap` 强制折成 2–3 行，视觉焦点完全撕裂。 |
| **3** | **把 44–64 字整段 `SKILL_DB.desc` 赤裸平铺在每张卡内** | `hud.js:1594-1617`, `config.js:2496-2594` | v13 核心 8 技能描述均值高达 **54.6 字**（如过载填装 64 字、幻影齐射 58 字、超导链雷 58 字、炼金屏障 57 字），且每条都重复带 `"流派奥义（冰霜）：..."`、`"战术王牌（局内商店解锁）：..."` 废话前缀！一旦槽 2 展开全部 6 个奥义 + 槽 1/3，**整页瞬间爆出 630–920 字的纯文本墙**，滚 3–4 屏头晕眼花。 |
| **4** | **升级收益完全黑盒（除 1 技外看不出升级涨了什么）** | `hud.js:1594-1601`, `combat_system.js:2283-2319` | `combat_getSkillLevelMultiplier()` 定义了 `Lv.1=1.0× / Lv.2=1.30× / Lv.3=1.65×`，但只有 `skill_overload_chamber` 写了 6 行硬编码动态文案，**其余 26 个技能全部原封不动打印静态 `sk.desc`**！玩家面对满屏字反而找不到最想知道的一句话：“花 18 碎片升一级，数值到底从多少变多少？” |
| **5** | **双弹窗分裂 + 杂乱内联样式 + 漏网 Emoji** | `hud.js:1568-1636` vs `rune_launcher.js:3689-3746` | `#mobile-skill-guide-overlay` 充斥 `border-radius: 7px/10px`、`#0f172a`、亮青蓝框、漏网 `🏹` 彩色弓箭；同时还并存着一套写死 `cap = 4` 且不能升级的旧 `#skill-editor-overlay`。 |

---

### 4.2 重构方案：极简 `SkillUpgradeSheet` + `AlchSkillCard` 组件结构

#### 4.2.1 核心信息减法 5 条铁律
1. **合并唯一入口**：彻底退役 `#skill-editor-overlay`，战斗技能舱 `?` 键与全部技能入口统一打开 **`SkillUpgradeSheet`**（挂载 `document.body`，L4 `z:3650`，消费 `AlchModalShell`）；
2. **顶栏一刀切瘦身**：标题仅 `⚡ 技能`（配像素 `bolt/brass` 图标）+ 右侧单枚 `AlchChip` 局内碎片余额（`[碎晶ICON] 42`）+ `📖` 真理之书直达 + `✕` 关闭——**零副标长句**！
3. **分区头缩至 4–6 字 + 槽位状态**：
   - `槽1 · 战术`（1 技常驻，取消「槽 1 常驻」卡片冗余标签）
   - `槽2 · 流派奥义`（未解锁时缩为单行 `36px` 紧凑锁定条：`🔒 槽2 · R2/4 · 属性3/6`，不占大虚线卡片；已解锁后可横向切换或仅展示 3–6 张极简卡，点击卡片主体即装备！）
   - `槽3 · 王牌`（同上，未解锁缩为单行 `🔒 槽3 · 词条/遗物/商店解锁`）
4. **单卡极致 4 元素（`AlchSkillCard`，固定高 `64px`）**：
   - **左 (`40×40px`)**：`renderGameIcon('skill:' + id, { size: 32 })` + 底部居中青色 SP 宝石点（1/2/3 颗 `◆`，取代 `(2 SP)` 文本）
   - **中上行**：`技能名`（4 字）+ **`AlchTierBadge(mode='pips', current=lv, max=3)`**（3 格宝石点 `●○○` / `●●○` / `●●●`，彻底砍掉 `Lv.1` 文本胶囊）+ 极简 `i` 详角标
   - **中下行**：**单行量化数值跃升（≤14 字）**，直接给出升级前后直观对比，例如：`伤害：+1 → +2`、`效果：×1.0 → ×1.3`、`冻结伤：+35% → +45%`、`护盾：+2 → +3`（满级直接显示当前终值 + 琥珀 `MAX` 色）
   - **右 (`76px` 定宽不折)**：唯一动作钮 `AlchButton`：
     - 可升级（碎片足）：古铜实底 **`⬆ [碎晶]18`**（或 `36`）
     - 碎片不足：暗铁虚线（`opacity: 1`）**`[碎晶]18`**（数字亮绯红 `#fca5a5` 提示缺口）
     - 已满级：无按钮，显示紧凑暗金徽章 **`✦ 满级`**
   - **装备态表达**：点击卡片左侧/中部主体即切换装备（`槽 2/3`），已装备卡呈 **2px 古铜亮框 + 左侧 3px 古铜光条 + 右上微型勾 `✓`**，彻底省掉右侧独立的 `"切换装备"` 按钮！
5. **长文全部折叠至按需披露（Progressive Disclosure）**：
   - **轻点 `i` 图标 / 长按卡片 `380ms`**：在当前卡片下方平滑展开 `1` 行精简机制说明（手风琴互斥，全页同时至多展开 1 张）+ 右侧 `📖 详情` 直达真理之书（L7 `z:6100`）；默认态整页 **0 段长说明文**！

#### 4.2.2 重构后 `375×667` 极简布局线框（ASCII 标尺）

```text
|<------------------ 352px (Sheet inside 375×667) ------------------>|
+====================================================================+
| [⚡] 技能配置                        [💎 42]   [📖]   [✕]          | 44px 固定顶栏
+--------------------------------------------------------------------+
| 槽1 · 战术                                                         | 22px 极简分区头
| +================================================================+ |
| |▍[ 电池 ]  过载填装   ●○○  [i]                  +------------+  | |
| |▍  ◆       增伤 +1 → +2 · 弹+2                  | ⬆ [💎] 18  |  | | 64px AlchSkillCard
| +================================================================+ |   (古铜框=已装)
|                                                                    |
| 槽2 · 流派奥义  (点卡切换装备)                                      | 22px 极简分区头
| +================================================================+ |
| |▍[ 烈焰 ]  焦土引爆   ●●○  [i]       ✓          +------------+  | |
| |▍  ◆◆      火伤 ×1.3 → ×1.65                    | ⬆ [💎] 36  |  | | 64px (已装备)
| +================================================================+ |
| +----------------------------------------------------------------+ |
| | [ 箭矢 ]  幻影齐射   ●○○  [i]                  +------------+  | |
| |   ◆◆      威力 75% → 98%                       | ⬆ [💎] 18  |  | | 64px (可切装)
| +----------------------------------------------------------------+ |
| +----------------------------------------------------------------+ |
| | [ 雪花 ]  绝对零度   ●●●  [i]                  +------------+  | |
| |   ◆◆      易伤 +58% (满)                       |   ✦ 满级   |  | | 64px (已满级)
| +----------------------------------------------------------------+ |
| | ▸ 点击 [i] 或长按任一卡，下方单行展开完整机制：                   |
| |   ┌──────────────────────────────────────────────────────────┐ |
| |   │ 引爆全场热量并升温+45、剥离2层护盾。            [📖 图鉴] │ | (默认折叠,0占位)
| |   └──────────────────────────────────────────────────────────┘ |
|                                                                    |
| 槽3 · 王牌                                                         | 22px 极简分区头
| + - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -+ |
| | [🔒] 词条 / 遗物 / 商店解锁                                    | | 36px 极简锁定行
| + - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -+ |
+====================================================================+
| 说明：3 格宝石点 ●○○=Lv1 / ●●○=Lv2 / ●●●=Lv3；底部◆=SP 消耗        |
| (零多余底部栏；升级即刻反馈音效 + L8 顶层 Toast，不丢滚动位置)       |
+====================================================================+
```

> **可视效率对比**：重构前 `375×667` 一屏仅勉强塞下 **2.5 张**折行爆字的技能卡；重构后 `AlchSkillCard` 固定 `64px`，一屏清晰呈现 **5–6 张**技能卡，0.5 秒内即可完成“哪个已装、哪个能升、升完涨多少、花多少碎片”的全部决策！

---

### 4.3 文字量瘦身量化审计（实测砍掉 81%–85%，远超 ≥65% 标准）

> **统计口径**：统计单卡内渲染的全部可见字符（含名称、等级标、SP 标、状态标、按钮文案、描述正文；图标以视觉原语替代故文字量为 0）。

| 技能样本（`SKILL_DB` 实测） | **改造前单卡渲染文本（`hud.js:1602-1618` 实录）** | 改造前字数 | **改造后 `AlchSkillCard` 默认态文本** | 改造后字数 | **单卡文字量降幅** |
|---|---|---:|---|---:|---:|
| **过载填装** (`skill_overload_chamber`, 槽 1) | `过载填装 Lv.1 (1 SP) 升至 Lv.2 (18碎片) 槽 1 常驻 当前 Lv.1：炮膛下一发基础伤害 +1、注入 1 层颜色/元素属性、弹射 +2。` | **75 字** | `过载填装` + `伤 +1→+2 · 弹+2` + `18` | **14 字** | **-81.3%** ✅ |
| **幻影齐射** (`skill_res_volley`, 槽 2) | `幻影齐射 Lv.1 (2 SP) 升至 Lv.2 (18碎片) 切换装备 流派奥义（穿刺/散射/物理）：立刻沿正上方无消耗补射 1 发 75% 威力的当前炮膛复制弹，并使全敌易伤 +20%。` | **89 字** | `幻影齐射` + `威力 75%→98%` + `18` | **14 字** | **-84.3%** ✅ |
| **焦土引爆** (`skill_res_pyro`, 槽 2) | `焦土引爆 Lv.1 (2 SP) 升至 Lv.2 (18碎片) ✓ 已装备 流派奥义（火焰）：引爆全场热量，造成（炮膛伤害×2 + 火焰层数×4）火伤、升温 +45 并剥离 2 层护盾。` | **85 字** | `焦土引爆` + `火伤 ×1.0→×1.3` + `18` | **15 字** | **-82.4%** ✅ |
| **绝对零度** (`skill_res_cryo`, 槽 2) | `绝对零度 Lv.1 (2 SP) 升至 Lv.2 (18碎片) 切换装备 流派奥义（冰霜）：冻结全场敌人（大幅降温 + 跳过行动压力），冻结期间受到的伤害提升 35%。` | **78 字** | `绝对零度` + `易伤 +35%→+46%` + `18` | **15 字** | **-80.8%** ✅ |
| **超导链雷** (`skill_res_lightning`, 槽 2) | `超导链雷 Lv.1 (2 SP) 升至 Lv.2 (18碎片) 切换装备 流派奥义（闪电）：降下 5 道超导天雷轰击前排与高血敌人，每道伤害 = 炮膛伤害×1.6 + 闪电层数×3 并感电。` | **89 字** | `超导链雷` + `5雷 ×1.0→×1.3` + `18` | **14 字** | **-84.3%** ✅ |
| **回声增幅** (`skill_res_echo`, 槽 2) | `回声增幅 Lv.1 (2 SP) 升至 Lv.2 (18碎片) 切换装备 流派奥义（弹射/激光）：下一发炮膛弹药弹射 +10、穿透 +2、基础伤害 ×1.4，把弹道拉满全屏回弹。` | **83 字** | `回声增幅` + `弹+10 · 伤 ×1.4→×1.8` + `18` | **19 字** | **-77.1%** ✅ |
| **瘟疫爆裂** (`skill_res_venom`, 槽 2) | `瘟疫爆裂 Lv.1 (2 SP) 升至 Lv.2 (18碎片) 切换装备 流派奥义（剧毒）：全场敌人附着剧毒并使现有毒层 ×1.5，立刻引爆 1 次全额毒伤结算。` | **75 字** | `瘟疫爆裂` + `毒爆 ×1.0→×1.3` + `18` | **15 字** | **-80.0%** ✅ |
| **炼金屏障** (`skill_alchemy_aegis`, 槽 3) | `炼金屏障 Lv.1 (2 SP) 升至 Lv.2 (18碎片) 切换装备 战术王牌（局内商店解锁）：立刻获得 +2 层防线屏障，并将最靠近防线的 3 名敌人击退 1 格且击碎 2 层护盾。` | **88 字** | `炼金屏障` + `盾 +2→+3 · 退3敌` + `18` | **16 字** | **-81.8%** ✅ |
| **词条/遗物/商店王牌（均值，17 技）** | 名称 + 等级 + SP + 升级钮 + 装备钮 + 平均 `32.4` 字描述 | **~63 字** | 名称 + 单行 `效果：A → B` + 消耗数字 | **~14 字** | **-77.8%** ✅ |
| **整页总计（顶栏 + 3 分区 + 6 卡）** | 顶栏 42 字 + 3 分区头 60 字 + 6 张核心卡 490 字 | **~592 字** | 顶栏 6 字 + 3 分区头 16 字 + 6 张卡 90 字 | **~112 字** | **-81.1%** ✅ |

> **结论**：无论按单卡还是按整页计算，文字量均稳定削减 **77.1% – 84.3%**，大幅优于 **≥ 65%** 的瘦身验收硬指标！

---

### 4.4 全量 27 技能「单行数值跃升」规范公式表（`getSkillCompactDelta`）

为彻底消灭“升级收益黑盒”，`SkillUpgradeSheet` 统一通过纯函数 `getSkillCompactDelta(skill, lv, nextLv, round)` 计算单行跃升文案（结合 `CONFIG.skillProgression.levelMultipliers = { 1: 1.0, 2: 1.3, 3: 1.65 }`，已满级时只显示当前终值 + `（满）`）：

| 技能 ID | Lv.1 → Lv.2 单行跃升 | Lv.2 → Lv.3 单行跃升 | Lv.3 满级单行显示 |
|---|---|---|---|
| `skill_overload_chamber` | `增伤 +1 → +2 · 弹+2` | `增伤 +2 → +3 · 弹+2→+3` | `增伤 +3 · 弹+3 · 属+1` |
| `skill_res_volley` | `复制威力 75% → 98%` | `复制威力 98% → 124%` | `复制威力 124% · 易伤+20%` |
| `skill_res_pyro` | `火伤倍率 ×1.0 → ×1.3` | `火伤倍率 ×1.3 → ×1.65` | `火伤倍率 ×1.65 · 破2盾` |
| `skill_res_cryo` | `冻结易伤 +35% → +46%` | `冻结易伤 +46% → +58%` | `全场冻结 · 易伤 +58%` |
| `skill_res_lightning` | `5道链雷 ×1.0 → ×1.3` | `5道链雷 ×1.3 → ×1.65` | `5道链雷 ×1.65 · 感电` |
| `skill_res_echo` | `增伤 ×1.4 → ×1.8 · 弹+10` | `增伤 ×1.8 → ×2.3 · 弹+10` | `增伤 ×2.3 · 弹+10 穿+2` |
| `skill_res_venom` | `毒爆倍率 ×1.0 → ×1.3` | `毒爆倍率 ×1.3 → ×1.65` | `毒层×1.5 · 毒爆 ×1.65` |
| `skill_alchemy_aegis` | `屏障 +2 → +3 · 退3敌` | `屏障 +3 → +4 · 退3敌` | `屏障 +4 · 退3敌破盾` |
| `skill_frost_prison` | `冻结易伤 +30% → +39%` | `冻结易伤 +39% → +50%` | `全场冻3s · 易伤 +50%` |
| `skill_thunder_call` | `天雷倍率 ×1.0 → ×1.3` | `天雷倍率 ×1.3 → ×1.65` | `全场天雷 ×1.65 · 感电` |
| `skill_kinetic_burst` | `弹跳伤 +3 → +4 · 弹+15` | `弹跳伤 +4 → +5 · 弹+15` | `弹跳伤 +5 · 弹+15` |
| `skill_meltdown_nova` | `过热倍率 ×1.0 → ×1.3` | `过热倍率 ×1.3 → ×1.65` | `全场过热 80% · 伤×1.65` |
| `skill_blade_rain` | `5道飞剑 ×1.0 → ×1.3` | `5道飞剑 ×1.3 → ×1.65` | `5道飞剑 ×1.65` |
| `skill_prismatic_shot` | `聚变威力 ×1.0 → ×1.3` | `聚变威力 ×1.3 → ×1.65` | `火冰雷各5 · 聚变 ×1.65` |
| `skill_frost_nova_burst` | `冰新星伤 ×1.0 → ×1.3` | `冰新星伤 ×1.3 → ×1.65` | `全场冰新星 ×1.65` |
| `skill_irradiate_field` | `易伤 +25% → +33%` | `易伤 +33% → +41%` | `全场辐照 · 易伤 +41%` |
| `skill_flame_sword_dance` | `4道炎剑 ×1.0 → ×1.3` | `4道炎剑 ×1.3 → ×1.65` | `4道炎剑 ×1.65 · 升温` |
| `skill_static_field` | `12级链雷 ×1.0 → ×1.3` | `12级链雷 ×1.3 → ×1.65` | `全场感电 · 链雷 ×1.65` |
| `skill_precision_volley` | `必暴附伤 +8 → +10` | `必暴附伤 +10 → +13` | `必暴200% · 附伤 +13` |
| `skill_gravity_well` | `拉退2行 · 伤 ×1.0→×1.3` | `拉退2行 · 伤 ×1.3→×1.65` | `拉退2行 · 伤 ×1.65` |
| `skill_chrono_freeze` | `冻结4s · 返1SP · ×1.3` | `冻结4s · 返1SP · ×1.65` | `全场冻4s · 返1SP` |
| `skill_phoenix_blessing` | `屏障 +3 → +4 · 全场火` | `屏障 +4 → +5 · 全场火` | `屏障 +5 · 全场火 ×1.65` |
| `skill_meteor_strike` | `陨石伤害 ×1.0 → ×1.3` | `陨石伤害 ×1.3 → ×1.65` | `全场陨石 ×1.65 · 过热` |
| `skill_prism_overload` | `三元素 3 → 4 · 连+1` | `三元素 4 → 5 · 连+1` | `火冰雷各5 · 爆破 · 连+1` |
| `skill_fortune_strike` | `伤害 ×1.0 → ×1.3 · 杀+6碎` | `伤害 ×1.3 → ×1.65 · 杀+6碎` | `全场伤×1.65 · 杀+6碎` |
| `skill_arcane_missiles`（兼容） | `3枚飞弹 ×1.0 → ×1.3` | `3枚飞弹 ×1.3 → ×1.65` | `3枚飞弹 ×1.65` |
| `skill_kinetic_charge`（兼容） | `附伤 +6 → +8 · 弹+3 连+1` | `附伤 +8 → +10 · 弹+3 连+1` | `附伤 +10 · 弹+3 连+1` |

---

## 五、分阶段迁移路线与自动化治理门禁（Migration & CI Guardrails）

### 5.1 四阶段渐进落地顺序（零回归拆解）

| 阶段 | 交付内容 | 替换/清理目标 | 依赖关系 |
|---|---|---|---|
| **Phase A：地基收口（L0 + L1）** | 落地 `src/ui/kit/tokens/` 与 `src/ui/kit/icons/`；修复 `MARBLE_RAMP` 5 处色阶反转；补齐 8 个 v13 技能 `SKILL_GLYPH` 与 6 个缺失像素字形；重构 `drawRune(element, rarity, level)`（零 `"L1"` 贴字） | 替换 `entities.js` `RuneLoot.draw()` 的 `"L1"` 硬贴字与 emoji；修复 `art_registry.js:190` / `icon_html.js:39` `_1/_2` 误解析 Bug；迁移 `#toast` 至 `body` L8 `7500` | 无前置依赖，优先执行 |
| **Phase B：原子原语与重点专案（L2 + W2/W3）** | 落地 7 大 L2 原子原语（`AlchButton` ~ `AlchSkillCard`）；上线 **`SkillUpgradeSheet`** 与 **`BulletAnatomyModal`** | 合并退役 `#skill-editor-overlay`、`#emplacement-inspection`、`#settings-panel`、`#mobile-combat-dock`；消除 `bullet_anatomy` 与真理之书同 `10080` 遮挡 | 依赖 Phase A |
| **Phase C：核心战斗与工坊收口（W1 + W4）** | 上线 **`Combat3OrbDock`**（对接 01 审计抬升炮台）与 **`RuneAnvilForge`**（对接 04 铁砧锻造台）；炼金台全换 `AlchRuneTile` | 清理 `emplacement.js` 旧双槽与 4 个幽灵热区；合并外置 48px/60px 缩屏条与 `dialog.workshop-trial`；废除 `#marble-shop-dialog` `<dialog>` Top Layer | 依赖 Phase B + 01/04 规范 |
| **Phase D：全站清尾与门禁固化** | 将 `#phase-meta`、`#phase-shop`、`#phase-relic`、`#run-shop-overlay`、`#phase-gameover`、`#phase-training` 全部接入 `AlchModalShell` / `AlchButton`；下线旧内联样式与冗余 PNG 映射 | 移除 `pixel_theme.css:180` 豁免黑名单；清理 `RELIC_ICON_MAP` 26 个死键；开启自动化 UI 治理门禁脚本 | 依赖 Phase C |

### 5.2 自动化验收门禁清单（建议固化入 `tests/validate_v14_ui_kit.mjs`）

| 门禁编号 | 门禁名称 | 自动化校验规则（静态扫描 + DOM/Canvas 实测） |
|---|---|---|
| **G-KIT-1** | **零图形贴字门禁** | 静态扫描 `src/entities.js`、`src/ui/rune_launcher.js`、`src/ui/hud.js` 与 `src/ui/kit/`：禁止 `L${level}`、`Lv.${` 出现在符文掉落 Canvas 绘制或 `AlchRuneTile` DOM 子节点内；`RuneLoot` 必须走 `drawGameIcon('rune:...')`。 |
| **G-KIT-2** | **全量 Icon 注册完备门禁** | Node 脚本交叉验证：`SKILL_DB`（27/27）、`RELIC_DB`（46/46）、`RUNE_DB`（17/17）、`ATTRIBUTE_STYLE`（19/19）、`AFFIX_STYLE`（27/27）、`POTION_SPELL_DB`（9/9）在 `IconRegistry` 中 100% 命中，零缺失、零色阶反转（`MARBLE_RAMP === ATTRIBUTE_TOKEN.ramp`）。 |
| **G-KIT-3** | **零未映射 Emoji 穿透门禁** | 扫描全站渲染产物与 `src/ui/`、`src/config.js`、`src/combat/ammo_vault.js`：不得出现任何绕过 `renderGameIcon` 的原始 Emoji（`🏹 / 🎫 / ♻️ / 📱 / 🧲 / 🎻 / ⚖️ / 🎱 / ⬇ / ♾️ / ⤴️ / 🗡🗡` 清零）。 |
| **G-KIT-4** | **技能升级页瘦身门禁** | 渲染 `SkillUpgradeSheet`（含全部槽 1/2/3 核心技）：单张 `AlchSkillCard` 默认态纯文本字数必须 `≤ 22` 字（较改造前降幅 `≥ 65%`），单卡高度 `≤ 72px`，且必含 `AlchTierBadge(pips)` 与数值跃升箭头 `→`（或满级态）。 |
| **G-KIT-5** | **层级与无遮挡门禁** | 全站非紧急弹层 0 处 `showModal()` Top Layer；`z-index` 严格遵守 `L0(1–99) < L1(100–199) < L2(1000–1999) < L3(2000–2999) < L4(3000–3999) < L5(4000–4499) < L6(5000–5499) < L7(6000–6499) < L8(7000–7999) < L9(9000)`；`#toast` 挂载于 `document.body`。 |
| **G-KIT-6** | **像素硬角与 WCAG AAA 禁用态门禁** | 除 `.is-orb` / `.alch-pip` 等正圆豁免类外，全站按钮/面板/芯片/弹层 `border-radius === 0px`；所有 `:disabled` / `[aria-disabled="true"]` 控件 `computed opacity >= 0.85` 且文本对比度 `≥ 7.0:1`，交互热区 `≥ 44px`。 |
