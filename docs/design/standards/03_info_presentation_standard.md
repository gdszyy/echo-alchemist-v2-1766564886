# Echo Alchemist — 暗黑炼金三级渐进信息呈现统一标准与全游精修蓝图（SSOT）

> **文档编号**：`docs/design/standards/03_info_presentation_standard.md`  
> **状态**：单一事实源（Single Source of Truth, SSOT）· 全游交互信息呈现最高标准  
> **审计基线**：`D:\_project\echo-alchemist-v2-1766564886`（Ver 15.1 实仓源码全量只读遍历，含 Ver 15.1 已落地标杆：`bullet_card.js` 气泡重构、`hud.js` 机械炮台 2 槽 LCD、`systems.js` `hasBlockingOverlayOpen` 与真理之书移动端二级切换、`workshop_hall_ui.js` 三仪殿、`rune_anvil_ui.js` 锻铁台与 `primitives.js` 64px 技能卡）  
> **配套体系（零冲突互锁）**：
> - `docs/ui_architecture/00_unified_ui_design_standard.md`（暗黑炼金表面令牌、语义色盘、L0–L9 Z-Index 阶梯与 `playfieldBottomReservePx`）
> - `docs/ui_architecture/03_ui_icon_component_catalog.md`（全站 40 界面收口、L1 `IconRegistry`、去 `"L1"` 宝石点与原子组件库）
> - `docs/design/standards/01_ceremony_staging_standard.md`（独立演出三拍时序标准）
> - `docs/design/standards/02_diegetic_ui_standard.md`（暗黑炼金实体器械沉浸式 UI 标准）
> - `docs/design/campaign/01_overall_story_arc_and_npcs.md`（L2 真理之书世界观「前世手札」短批注挂载口径）

---

## 零、执行摘要与 18 类界面体检总榜

### 0.1 核心审计结论

经对仓库 `index.html`、`src/ui/*.js`、`src/ui/kit/*.js`、`src/systems.js`、`src/ui_system.js`、`src/combat/ammo_vault.js`、`src/combat/ammo_refinement.js`、`src/pixel/hud_combat.js`、`src/pixel/dom_cards.js`、`src/relic_choices.js`、`src/tutorial_system.js`、`src/render_system.js`、`src/game_phase.js`、`src/combat_system.js`、`src/entities.js`、`src/entities/enemy.js`、`src/config.js`、`src/rune_config.js` 与 `src/styles/*.css` 进行全量源码遍历，全游 **18 类核心信息呈现面**呈现显著的**「五标杆领跑、中下游文字墙与英文残留严重割裂」**格局：

- **全游 18 类界面平均体检分**：**64.6 / 100**
  - **⭐ 标杆 / 准标杆（≥85 分，3 类）**：子弹详情弹窗（96）、真理之书（89）、技能升级卡（88）、战斗炮台与候补弹芯片（86）——共 **4 类**已达到或接近三级渐进标准；
  - **🟡 半达标（60–84 分，6 类）**：符文锻铁台提示区（80）、子弹对比卡片（70）、战斗顶栏（68）、首领情报横幅（64）、伤害统计图表（62）、炼金台 3×3 符文格与词条卡（60）；
  - **🟠 待精修（50–59 分，3 类）**：敌人状态与词缀抽屉（58）、暂停菜单设置与遗物栏（56）、研磨阶段配方 HUD 与飘字（52）；
  - **🔴 重灾区（<50 分，5 类）**：新手教程卡与渐进披露（48）、符文背包与药剂页（46）、局末结算统计（44）、局内/局外商店商品卡（42）、古代遗物三选一卡片（38）。
- **全游检出核心病灶量化汇总**：
  1. **硬铺文字墙（卡片/抽屉主面 ≥2 行或 ≥35 字）**：检出 **12 类界面 / 78+ 处**，重灾区为古代遗物三选一（单卡 35–65 字 + 下方预览区**双重复读**）、局内/局外商店（55 字技能墙 + 顶栏重复预览）、药剂调配页（4 段连续说明叠放）、敌人抽屉（每条词缀整段硬铺 + 42 字毒伤句）与暂停菜单遗物列表；
  2. **残留英文 / 代码词直出**：检出 **15 类界面 / 120+ 处**，含最刺眼的实装泄漏：`ui_system.js:848-870` 位图战斗顶栏纯英文 `'Combat'/'Clear'/'Elite'/'Enemies'/'Next'/'no ammo'`、`rune_launcher.js:1307,1458` 暴露代码键 `'pyro+2'` / `'合成 → pyro Lv.2'`、`tutorial_system.js:373` `'Step 1 / 5'`、`render_system.js:855,864,988` `'SHREDDER'/'BURST'/'DMG'`、`entities/enemy.js:8722` `'☠ BOSS'/'☠ MINI-BOSS'`、`index.html:5610,5613` `'AMMO CHARGE'/'SHOTS'`、`plinko_fusion_ui.js` 14 处 `'FEVER'/'Fever'`、`systems.js` 真理之书 20 处 `'Boss'/'SP'/'Lv.1-3'/'px'`、`rune_anvil_ui.js` `'T0~T4'`、全站 28+ 处 `'Lv.N'` 文本；
  3. **图字冗余与图标冲突**：战斗伤害统计（色点+Emoji+中文名+% 四重堆叠导致 375px 折行、`⚡` 同时代表闪电与超载）、符文背包（图标+中文名重复）、研磨配方卡（`🔥 热3` + 紫字 `反应:`）；
  4. **排版与无障碍越界**：检出 **125 处 `<10px` 字体**（含 `game_over.js` `text-[8px]`/`text-[9px]`、`index.html:5235,5613,5767`、`systems.js:7865`、`rune_anvil_ui.js:2003`、`run_shop.js:441`）、多处 `text-slate-500/600/700`（对比度低至 **1.60:1–3.70:1**，远低于 WCAG 2.1 AAA `7.00:1`）及禁用态违规 `opacity: 0.4–0.6`（`run_shop.js:436`、`workshop_flow.css:1045`、`systems.js:5642`）；
  5. **容器与防穿透残余缺口**：`hasBlockingOverlayOpen()`（`systems.js:2249`）虽已在敌人点击路径落地，但尚未覆盖 `#alch-info-bubble` / `#tutorial-card` / `#v12-disclosure-tip-host` 与战场瞄准/钉盘投放等全部输入入口；仍有 **4 处 `<dialog>.showModal()`**（含 `marble_shop.js:330`、`emplacement_inspection.js:87`、`workshop_trial.js:423`）与 **4 处原生 `window.confirm()`** 破坏层叠与沉浸感。

### 0.2 18 类信息呈现面体检评分总表

> **评分标尺（100 分制）**：① **L0 瞬读洁净度**（30 分，无文字墙、0.5 秒扫清）；② **零图字冗余与纯中文化**（25 分，无英文/代码词/Lv 贴字/图标重复）；③ **L1 气泡与 L2 图鉴分级**（20 分，轻触解释 + 真理之书无损直达）；④ **布局卫生与 375×667 适配**（15 分，零整页竖滚、零裁切折断）；⑤ **防穿透与 WCAG AAA 无障碍**（10 分，G3/拦截守卫、≥10px、≥7.0:1、`opacity: 1` 禁用态）。

| # | 信息呈现面 | 核心源码定位 | L0(30) | 纯中/冗余(25) | 气泡/图鉴(20) | 布局375(15) | 安全/AAA(10) | **总分** | 评级与优先级 |
|---|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | **战斗顶栏** | `index.html:5066`, `pixel/hud_combat.js:172`, `ui_system.js:810` | 24 | 13 | 11 | 12 | 8 | **68** | 🟡 **P0**（清纯英文面板） |
| 2 | **战斗炮台与候补弹芯片** | `ui/hud.js:2172`, `pixel/emplacement.js`, `ui/emplacement_inspection.js` | 28 | 21 | 16 | 14 | 7 | **86** | ⭐ **P2**（退役旧检视/清 `DMG`） |
| 3 | **敌人状态与词缀抽屉** | `index.html:5933`, `systems.js:2896`, `enemy_status_details.js` | 12 | 14 | 8 | 14 | 10 | **58** | 🟠 **P0**（词缀气泡化+去 `HP/BOSS`） |
| 4 | **伤害统计图表** | `ui/hud.js:870-1152`, `index.html:5966` | 18 | 14 | 9 | 13 | 8 | **62** | 🟡 **P1**（去图字冗余+气泡化） |
| 5 | **首领情报横幅** | `index.html:5029`, `ui_system.js:82`, `entities/enemy.js:8722` | 21 | 12 | 10 | 13 | 8 | **64** | 🟡 **P1**（清 `BOSS/Round/HP`） |
| 6 | **子弹详情弹窗** | `ui/bullet_card.js:896-1565`, `plinko_fusion.css` | 30 | 24 | 20 | 14 | 8 | **96** | ⭐ **标杆**（抽离通用气泡组件） |
| 7 | **子弹对比卡片（四场景）** | `bullet_card.js`, `dom_cards.js`, `plinko_fusion_ui.js`, `ammo_vault.js` | 23 | 16 | 13 | 12 | 6 | **70** | 🟡 **P1**（统一单卡+清 `FEVER`） |
| 8 | **研磨配方 HUD 与飘字** | `index.html:5605`, `workshop_regrind_hud.js`, `hud.js:1384`, `render_system.js:855` | 15 | 11 | 7 | 12 | 7 | **52** | 🟠 **P1**（清死块与英文飘字） |
| 9 | **古代遗物三选一卡片** | `index.html:5788`, `ui/shop.js:183`, `relic_choices.js:159` | 6 | 15 | 5 | 7 | 5 | **38** | 🔴 **P0**（重灾区：去双份文字墙） |
| 10 | **局内 / 局外商店商品卡** | `ui/run_shop.js:250`, `ui/marble_shop.js:54`, `ui/shop.js:883` | 9 | 14 | 5 | 8 | 6 | **42** | 🔴 **P0**（三店重构+废 `showModal`） |
| 11 | **炼金台 3×3 符文格与词条卡** | `index.html:5223`, `ui/rune_launcher.js:39,1250,1458,2981` | 17 | 13 | 12 | 12 | 6 | **60** | 🟡 **P0**（清代码键 `pyro`+词条气泡） |
| 12 | **符文背包与药剂页** | `ui/rune_launcher.js:1100,2285-2620` | 11 | 14 | 6 | 10 | 5 | **46** | 🔴 **P0**（药剂去 4 段墙+修 2.18:1） |
| 13 | **符文锻铁台提示区** | `ui/rune_anvil_ui.js:1590-2190` | 24 | 18 | 14 | 15 | 9 | **80** | 🟡 **P1**（去 `T0-T4`+阶位气泡） |
| 14 | **技能升级卡** | `kit/primitives.js:136`, `ui/hud.js:1803`, `rune_launcher.js:3723` | 28 | 21 | 17 | 14 | 8 | **88** | ⭐ **P2**（退役 `#skill-editor-overlay`） |
| 15 | **暂停菜单设置与遗物栏** | `index.html:5814`, `ui_system.js:3172-3386` | 15 | 16 | 6 | 12 | 7 | **56** | 🟠 **P1**（遗物格气泡化+废 `confirm`） |
| 16 | **局末结算统计** | `index.html:5807`, `ui/game_over.js:280-690` | 12 | 11 | 5 | 9 | 7 | **44** | 🔴 **P1**（分页壳+去 8px/9px+子弹卡） |
| 17 | **新手教程与渐进披露卡** | `tutorial_system.js:48`, `progressive_disclosure.js:23` | 12 | 13 | 6 | 11 | 6 | **48** | 🔴 **P1**（清 `Step`+去 39 字墙+更新文案） |
| 18 | **真理之书各分类条目** | `index.html:5715`, `systems.js:569-2260,7682-8165` | 27 | 18 | 20 | 15 | 9 | **89** | ⭐ **P2**（清 20 处英文+条目结构化） |

> **附带覆盖的 2 个相邻场景（供统筹排期，不计入 18 类均分）**：
> - **附 A · 工坊三仪殿（`src/ui/workshop_hall_ui.js`）**：**85/100**（已达 `100dvh` 零竖滚 + 2×2 四席网格 + AAA ≥8.33:1；仅余 `L61` `🔥 FEVER 满溢`、`L1113` `Fever`、`R?/20` 需纯中文化，并给 3 座炼金仪补轻触 `ⓘ` 气泡）；
> - **附 B · 试炼场沙盒（`src/systems.js:5640-7450`）**：**55/100**（残留 `补满 SP`、`Lv.`、`V2`、`opacity: 0.4` 禁用态，列为 P2 清理）。

---

## 一、全游 18 类信息呈现面深度取证清单

### 1.1 战斗与弹药组（表面 #1 – #7）

#### #1 战斗顶栏（68/100 · P0）
- **源码位置**：`index.html:5066-5134`（`#unified-top-bar`）、`src/pixel/hud_combat.js:172-369`（`drawTopBar`）、`src/ui_system.js:810-916`（`ui_updateCombatStatusPanel`）
- **已达标亮点**：Ver 15.1 已清除外部 `.regrind-toolbar` 缩框条并在单行顶栏补齐局内碎片与回合进度。
- **实测缺陷**：
  1. **严重纯英文泄漏（P0）**：`src/ui_system.js:848-870` 在位图/常规态顶栏直接输出 `'Combat'`、`'Clear'`、`'Elite'`、`'no ammo'`、`` `Enemies ${n} / Next ${ammoLabel}` ``、`` `Clear / Next ${ammoLabel}` ``、`/ S3`、`/ x2`；`index.html:5080` 硬写 `<span class="combat-status-label">Boss</span>`；`index.html:5109` 与 `hud_combat.js:195` 使用 `R 1/20` / `R2/20`；
  2. **缺乏 L1 原地气泡**：像素顶栏 `hud_combat.js:223` 点皇冠只弹短暂 Toast（2 秒即逝），点屏障（`L251`）与碎片（`L327`）标记 `info: true` 但无点击气泡反馈，玩家无法在战中轻触了解破绽机制；
  3. **冗余遗留代码**：`index.html:5114-5132` 死代码 `#settings-panel`（含 `CRT 特效`）与 `index.html:5046-5057` `#run-shop-status-dock` 仍留在 DOM 中占结构。

#### #2 战斗炮台与候补弹芯片（86/100 · P2）
- **源码位置**：`src/ui/hud.js:66-2422`（`#combat-marble-dock.cmd-mech-dock`）、`src/pixel/emplacement.js`、`src/pixel/launcher_render.js`、`src/render_system.js:936-1001`、`src/ui/emplacement_inspection.js:1-88`
- **已达标亮点**：Ver 15.1 已落地 1 颗主膛实体入炮 + 2 颗候补弹位于黄铜机械导轨 + 7 段复古液晶连射数字 LCD（`.cmd-lcd-counter`）+ 纯 ICON 指示灯 + 长按 360ms 唤起子弹详情。
- **残余缺陷**：
  1. **英文残留**：位图炮台 `src/render_system.js:988` 硬绘 `'DMG'`；旧 `ui_renderRecipeHUD`（`hud.js:1269`）残留 `damage.title = 'damage'`；`hud.js:2812,2878,2888` 与 `hud_combat.js:421,436,471` 残留 `'SP'` / `'+N SP'` / `'SP不足'`；
  2. **废弃弹窗未删**：`src/ui/emplacement_inspection.js` 仍用 `<dialog>.showModal()` 且内含 41 字长段说明（`L63`），与 `openBulletAnatomyModal` 双轨冲突；
  3. **旧底栏空跑**：`index.html:5655-5656` 残留 `#mobile-combat-dock` / `#combat-bottom-dock`。

#### #3 敌人状态与词缀抽屉（58/100 · P0）
- **源码位置**：`index.html:5933-5970`（`#info-drawer`）、`src/systems.js:2249-2312, 2896-2970`、`src/ui/enemy_status_details.js:1-52`、`src/ui/enemy_healing_details.js:1-44`
- **已达标亮点**：Ver 15.1 已落地 `hasBlockingOverlayOpen()` 双重防穿透守卫与 `data-body-portal="true"` 解除左右黑边截断。
- **实测缺陷**：
  1. **文字墙直接硬铺（P0）**：
     - `systems.js:2924-2945` 状态区铺设 3–4 条完整句子（甚至敌人 0°C 未挂任何冰冻时仍常驻低对比紫字 `"⚡ 导电体质 | 基础连锁闪电传导概率 15%。"`，`text-purple-300/50` 对比度 <4.5:1！）；
     - `systems.js:2950-2965` 词缀区为每条词缀直接铺出 30–69 字整段 `info.desc`（`text-slate-400` = 6.86:1 不达 AAA）；
     - `enemy_status_details.js:49-51` 在血量正下方插入 42 字中毒说明长句；`enemy_healing_details.js:41` 硬插教学句 `"下发可先瞄准此治疗者，阻止后续治愈。"`；
  2. **英文残留**：`systems.js:2681` 硬写 `HP: ${hp}/${maxHp}`；`systems.js:2914` 硬写 `'💀 BOSS'`；
  3. **缺少 L1/L2 跳转**：抽屉内词缀与异常状态无法点击弹出 `AlchInfoBubble`，也没有 `📖 图鉴` 直达真理之书敌人词缀条目；且「敌人状态」与「特殊词条」拆成两个 Tab 导致玩家需多切一次。

#### #4 伤害统计图表（62/100 · P1）
- **源码位置**：`src/ui/hud.js:870-1152`（`ui_updateDamageStats`）
- **实测缺陷**：
  1. **四重图字冗余 + 375px 折行**：`hud.js:1051` 总览芯片同时渲染 `[色点] + [Emoji] + [中文全名] + [百分比]`（如 `● 🔥 火焰 42%`），6 枚芯片在 375px 抽屉内折成 2–3 行；
  2. **原始 Emoji 穿透与图标冲突**：`hud.js:975-998` 硬编码 23 枚原始 Emoji（含未映射 `⤴️`），且 `overcharge` 用 `⚡` 撞 `lightning`，颜色 `#f59e0b` 撞 `scatter`；
  3. **英文混排与触屏盲区**：`L917` 写 `R${roundNumber} 实时`（历史回合却写 `第 N 回合`）；`L1039/1132` 伤害明细仅靠桌面 `title` 悬停，移动端无法点击柱条查看「主子弹 vs 散射来源」拆解气泡；`L1104` 用 `text-slate-400` 低于 AAA。

#### #5 首领情报横幅（64/100 · P1）
- **源码位置**：`index.html:5029-5044`、`src/ui_system.js:82-114`、`src/entities/enemy.js:8712-8723`、`src/game_phase.js:2674`、`src/pixel/hud_combat.js:198-226`
- **实测缺陷**：
  1. **英文高频露出**：`index.html:5040` 默认文案 `Round 5 · 剪影预告`；`ui_system.js:103-104` 写 `将在 Round ${nextRound} 出现`；`entities/enemy.js:8722` 首领入场大字演出直接绘 **`☠ BOSS`** / **`☠ MINI-BOSS`**；`game_phase.js:2674` 飘字 **`强敌来袭！HP x...`**；
  2. **信息触达缺气泡**：顶栏皇冠+双破绽图标点击仅弹 2 秒 Toast，建议升级为轻触顶栏首领芯片弹出 L1 `AlchInfoBubble`（展示首领剪影/真名、破绽图标、倒计时与 `📖 首领图鉴` 跳转）。

#### #6 子弹详情弹窗（96/100 · ⭐ Ver 15.1 标杆）
- **源码位置**：`src/ui/bullet_card.js:896-1565`、`src/styles/plinko_fusion.css`
- **标杆范式验证**：
  - 彻底清除维度下方 3 行规则文字墙；
  - 3 个 `.vbc-dim-group` 严格双行：第 1 行 `[维度名 + 连续净光五角星条 + ⓘ]`，第 2 行 `[纯 ICON + 数量]`（零中文属性名，单发绝不标 `×1`）；
  - 点击任意标题/属性芯片/超凡徽章原地弹出 `#vbc-anatomy-bubble`（实底 `#121723` + 金边 `#d4a644` + 375×667 四象限智能避边 + 点空白/再点/滚列表/`Esc` 自关 + `📖 图鉴` 跳转）；
  - 外壳 `max-height: min(90dvh, 580px); overflow: hidden`，零整页竖滚。
- **仅余微瑕（4 分）**：① 气泡实现目前内聚在 `openBulletAnatomyModal` 闭包中，需抽离为全站复用的 `src/ui/kit/info_bubble.js`（`AlchInfoBubble`）；② 打开期间需同步申请 `PauseLease`（防止战斗中看详情时后台动画/计时未暂停）；③ `fallbackIcon` 改接 L1 `IconRegistry` 彻底消除 Emoji 回退。

#### #7 子弹对比卡片 — 试车台 / 替换 / 熔炉 / 弹药库（70/100 · P1）
- **源码位置**：`src/ui/bullet_card.js:771-891`、`src/pixel/dom_cards.js:74-192`、`src/ui/bullet_showcase.js:1427-1450`、`src/ui/plinko_fusion_ui.js:1518-1635`、`src/combat/ammo_vault.js:320-880`、`src/ui_system.js:1772-2010`
- **实测缺陷**：
  1. **多轨实现与深度校准断链**：替换页同时维护 `dom_cards.js`（像素态）与 `ui_system.js:1790-1960`（位图态仍硬铺 4 行带中文属性名的彩色圆角条）；且 `dom_cards.js:76`、`bullet_showcase.js:1430`、`ammo_vault.js:710,746` 调用星级计算时**均未传入 `round: game?.round`**，导致 100 关高层中卡片星级停留在第 1 关阈值！
  2. **熔炉英文密集残留**：`plinko_fusion_ui.js` 共检出 **14 处 `FEVER`/`Fever`** 直出（`L1538/1552/1582/1627/2041/2172/2217/2616/3282`）；
  3. **弹药库 & 淬火细节缺口**：`ammo_vault.js:767` 空态 39 字长句；`L171/174/396` 存在 **`font-size: 9px`**；`ammo_vault.js:638` 未申请 `PauseLease` 且缺 `Escape` 关闭；淬火页 `rf-empty-sub` 32 字长句且缺风险参数气泡。

---

### 1.2 工坊、遗物、商店、符文与技能组（表面 #8 – #14）

#### #8 研磨阶段配方 HUD 与飘字（52/100 · P1）
- **源码位置**：`index.html:5605-5648`、`src/ui/workshop_hud.js`、`src/ui/workshop_regrind_hud.js:68-330`、`src/ui/hud.js:1384-1460`、`src/entities.js:2539-3646`、`src/render_system.js:855-864`
- **实测缺陷**：
  1. **历史英文与超小字残骸**：`index.html:5610,5613` 废弃 `#hero-gauge-container` 仍硬写 **`AMMO CHARGE`**、**`SHOTS`**（`text-[9px]`）与 `x1`；`src/render_system.js:855,864` 钉盘触发特效大字硬绘 **`SHREDDER`** 与 **`BURST`**；`src/entities.js:2566,3646` 飘字硬绘 **`Lv2 剑意!`** 与 **`通道蓄力! +Lv`**；
  2. **结算区文本冗余**：`workshop_regrind_hud.js:139` 39 字多珠提示墙、`L153` 28 字长句、`L173-179` 逐枚结算堆叠 4 行纯文字（应改紧凑 `AlchOrbTile` + 增量芯片）；`L129-131` 仅显示文字而非弹珠实装图；
  3. **旧配方卡图字冗余 + 错色**：`hud.js:1384-1450` `ui_renderRecipeCard` 同时渲染 Emoji + 中文单字（`🔥 热3`）、`L1440` 用紫字错标 `⚡ 反应: N`、`L1445` 用 `text-[9px] text-slate-500`。

#### #9 古代遗物三选一卡片（38/100 · 🔴 全游第一 P0 重灾区）
- **源码位置**：`index.html:5788-5805`（`#phase-relic`）、`src/ui/shop.js:183-414`、`src/relic_choices.js:159-200`、`src/config.js` `RELIC_DB`
- **实测缺陷**：
  1. **全游最严重「双份文字墙」**：
     - `shop.js:321` 在每张遗物卡主面直接硬铺完整 `relicImpactText()`（实测 **35–65 字 / 3–5 行**，如 `echo_reverberation` 高达 62 字：`下一次研磨：单颗最强合格属性达到 6，只给该项 +2；按当前火焰示例 5→5、6→8、10→12，并列元素优先，不追补旧弹。`）；前 3 次选择还再叠加 `★ 新手推荐` + `tags` + `💡 recommendTip`（再加 25 字！单卡最高达 **95 字 / 7 行**！）；
     - 同时 `shop.js:262-275` 下方 `#relic-preview-panel` **再次重复输出 `relic.desc` + `relicImpactText()` + `recommendTip`**！两处合计在 375×667 屏上塞入 **350–450 字**，直接撑爆视口并导致 `pixel_theme.css` 畸形 2+1 换行；
  2. **英文残留与交互歧义**：`relic_choices.js:178` 含 `SP`；触屏端采用「点第一次预览 + Toast 提醒再点一次确认」的隐性双击机制，却没有明确的底部主 CTA 确认钮。

#### #10 局内 / 局外商店商品卡（42/100 · 🔴 P0 重灾区）
- **源码位置**：`src/ui/run_shop.js:250-620`、`src/ui/marble_shop.js:54-329`、`src/ui/marble_shop_pinboards.js`、`src/ui/shop.js:883-1130`、`index.html:5507-5535`
- **实测缺陷（三店通病）**：
  1. **局内商店（`run_shop.js`）**：
     - `L453` 每张商品卡直接铺 25–62 字完整 `it.desc`（技能商品 `L97` 更是 `55 字技能描述 +（释放需消耗 N SP）`）；
     - `L436` 禁用态违规 `opacity: 0.5`；`L441` `font-size: 9px`；`L453` `#94a3b8` 低对比；`L463-464` 按钮文案长达 31 字；`L467` 整个弹窗 `max-height: 92vh; overflow: auto` 且全套内联 Tailwind 紫框圆角（`z: 245` 垫底）；
     - `L338-347` `#run-shop-offer-overlay` 禁用按钮字色 `#64748b`（3.70:1）；
  2. **弹珠与钉盘商店（`marble_shop.js`）**：
     - `L229,330` 使用原生 `<dialog>.showModal()` 占据浏览器 Top Layer，**直接盖死 L7 真理之书与 L8 Toast**；
     - `L55` `<details class="marble-shop-odds" open>` 首屏默认展开 4 档概率长表，在 375×667 把核心抽珠按钮挤出首屏；`L107` 39 字待领包说明墙；
  3. **局外工坊商店（`shop.js:883-1130`）**：
     - **与遗物页相同的双重铺文病灶**：顶部 `#shop-upgrade-preview`（`L950-976`）展示完整 `desc`，列表每张 `.shop-upgrade-card`（`L1074-1079`）又用 `min-h-[3em]` 重复铺一遍完整 `desc`；
     - `L1060,1099` 使用 `text-slate-500`（**3.08:1** 严重不达标）、`L1033` `opacity-80`、`L986` Tailwind 圆角胶囊 `rounded-full`。

#### #11 炼金台 3×3 符文格与词条卡（60/100 · P0）
- **源码位置**：`index.html:5223-5495`、`src/ui/rune_launcher.js:39-1495, 2410-2465, 2981-3239`、`src/rune_config.js:280-520`
- **已达标亮点**：`_ui_buildRuneIconHTML`（`L39-67`）已升级为 `renderRuneGemPipsHtml(lv, rarity)`（1–3 颗微光宝石点 + 4 档稀有度框），消除 3×3 格内 `"Lv.1"` 贴字。
- **实测缺陷**：
  1. **原始代码键直出玩家界面（P0）**：
     - `rune_launcher.js:1307` 已激活词条卡 `statsText` 直接拼原始英文键 **`Object.entries(rw.stats).map(([k, v]) => \`${k}+${v}\`)`**（如 `pyro+2, damage+1`）！
     - `rune_launcher.js:1458` 合成按钮直接写 **`⚗️ 合成 → ${selectedRunes[0].id.replace('rune_', '').replace(/_\d+$/, '')} Lv.${lv}`**（玩家看到的是 **`⚗️ 合成 → pyro Lv.2`**！）
  2. **词条卡长文 + 英文残留**：
     - `L1311-1315` 已激活词条卡同时硬铺 `Lv.${level}` + `rw.effect_desc`（最高 60 字 / 3–4 行，含 `AOE`）+ `dynamicDesc`（含 `px`/`s`）+ `statsText`；
     - `L708,722,785,1311,1547,1581,2429,2460,3158,3173` 共 **12+ 处**仍在卡片标题/页签/角标写 `Lv.N`（未与 1–3 宝石点统一）；
     - `L1339` `text-slate-400/70`（~4.2:1）、`index.html:5235` `text-[9px]`、`L2457` 钉盘融合卡每条重复 26 字固定废话。

#### #12 符文背包与药剂页（46/100 · 🔴 P0 重灾区）
- **源码位置**：`src/ui/rune_launcher.js:1100-1245, 2285-2625`、`src/potion_spell_content.js`
- **实测缺陷**：
  1. **药剂页四段文字墙堆叠（P0）**：`#potion-current-card`（`L2290-2322`）+ `#potion-preview-card`（`L2503-2615`）在 375px 内连续叠加 3–4 行解释文案（含 `"投入 3 枚符文调制零 SP 消耗的战备法术"`、`"已形成未知稳定节点；继续投料会尝试接入新的隐藏节点"`、`"已入炉 N 枚符文，成本已支付"`、`"封装会覆盖旧药剂；剩余装药不返还"`），而炼金笔记（`L2344`）又铺全量 `potion.desc`；
  2. **极端对比度惨案**：`L2598` 禁用确认钮用 `bg-slate-800/60 text-slate-600`（实测对比度 **2.18:1**，几乎看不见！）；`L1117,1133,2509,2530,2550,2571,2592` 多处用 `text-slate-500`（3.70:1）；
  3. **图字冗余与原生确认框**：背包符文卡（`L1160,1224`）图标已显元素，右侧又写 `🔥 火焰 +2`；`L2203,2649` 仍用浏览器原生 `window.confirm()` 打断暗黑炼金沉浸感。

#### #13 符文锻铁台提示区（80/100 · P1）
- **源码位置**：`src/ui/rune_anvil_ui.js:1590-2190`、`src/combat/rune_forging.js`
- **已达标亮点**：`100dvh overflow: hidden` 零竖滚、1–3 颗微光宝石点零 `"L1"` 贴字、WCAG AAA ≥8.33:1、全套 G3 防穿透。
- **残余缺陷**：
  1. **英文阶位代号**：`L2033-2037` 阶位轨硬写 **`T0 合格 / T1 22% / T2 15% / T3 10% / T4 6.5%`**，`L2171` 写 `T4 封顶淬火`；
  2. **超小字与提示条过长**：`L2003` 燃料芯片副标 `font-size: 9px`；`L2080` 无催化珠空态提示 28 字长句在 375px 下触发横向滚动；
  3. **缺 L1 轻触气泡**：玩家点击阶位轨（`T0~T4`）或元素偏置条时无原地气泡说明「当前超锻爆胚风险、产出稀有度分布与起温机制」。

#### #14 技能升级卡（88/100 · ⭐ 准标杆 / P2）
- **源码位置**：`src/ui/kit/primitives.js:136-270`（`renderAlchSkillCard`）、`src/ui/hud.js:1803-1992`（`#mobile-skill-guide-overlay`）、`src/ui/rune_launcher.js:3723-3842`（旧 `#skill-editor-overlay`）、`src/combat_system.js:2390,2405,2735-2863`
- **标杆亮点**：64px 紧凑卡、-78%~85% 文字瘦身、3 格宝石点、单行量化跃升（如 `火伤倍率 ×1.0→×1.3`）、单消耗按钮与 `📖 图鉴` 直达。
- **残余缺陷**：
  1. **旧双轨弹窗未彻底退役**：`rune_launcher.js:3723-3842` `#skill-editor-overlay` 仍保留并铺设整段 `sk.desc` + `Lv.${lv}` + `${cost} SP` + 过时上限 `4`；
  2. **零散英文/Lv 残留**：`primitives.js:171` 量化文案含 `返1SP`；`hud.js:1823` 槽位解锁提示含 `R4`；`combat_system.js:2390,2405,2735-2863` 技能升级 Toast 与战斗飘字共 9 处硬写 `Lv.${lv}`；
  3. **折叠交互升级**：`primitives.js:236` 当前用 `<details class="alch-skill-details">` 展开会推高整张卡片引发列表抖动，升级为点击卡片 `ⓘ` 弹出 `AlchInfoBubble` 可令卡片高度恒定 64px。

---

### 1.3 系统、引导与图鉴组（表面 #15 – #18）

#### #15 暂停菜单设置与遗物栏（56/100 · P1）
- **源码位置**：`index.html:5814-5918`（`#phase-pause`）、`src/ui_system.js:3172-3386`
- **实测缺陷**：
  1. **遗物栏长文竖滚墙**：`ui_system.js:3377-3383` `ui_renderPauseRelics()` 把每件已持遗物的完整 `def.desc` 硬铺在圆角灰卡片内（`color: #94a3b8` 低对比），持有 6–10 件遗物时暂停菜单沦为超长列表；
  2. **英文与废话复读**：`index.html:5854` 写 **`CRT 特效`**；`L5820-5821` 标题 `游戏暂停` 下面复读灰字 `游戏已暂停`（`text-slate-500` 3.70:1）；`L5860` 写 `像素画风（切换后重新载入）` 冗长；
  3. **原生弹窗破坏沉浸**：`index.html:5906` `放弃本局` 仍调用浏览器原生 `confirm('确定放弃本局并返回主界面？')`。

#### #16 局末结算统计（44/100 · 🔴 P1 重灾区）
- **源码位置**：`index.html:5807-5811`（`#phase-gameover`）、`src/ui/game_over.js:280-690`
- **实测缺陷**：
  1. **长网页竖滚 + 4 格碎片复读墙**：单页纵向堆叠「标题 + 时间轴 + 统计 + 遗物 + 4 格碎片记账 + 元素材料 + 符文列表 + 末轮弹药文本 + 33 字说明 + 4 个巨型 `py-4` 按钮」，在 375×667 需滚 3–4 屏！`L514/518/522/527` 反复复读 `（仅本局）`/`（跨局保留）`；
  2. **全游最小字号与最低对比度**：`L323/324/336/372/376/497/530` 密集出现 **`text-[8px]`** 与 **`text-[9px]`**；`L324/336/356/413/502/608` 使用 `text-slate-500/600/700`（最低 **1.60:1**）；
  3. **英文与原始列表**：`L310` `'Boss'`、`L319/335` `'Round N'`、`L324/336` `'R1'`、`L493/497` `'Lv.N'`（且 `L494` 图标截断 `Math.min(2, level)`）；`L549-555` 末轮弹药为纯文本 `<ul>`，非紧凑可视化子弹卡。

#### #17 新手教程卡与渐进披露卡（48/100 · 🔴 P1 重灾区）
- **源码位置**：`src/tutorial_system.js:48-415`、`src/ui/progressive_disclosure.js:23-497`、`src/ui/formation_hint.js:1-100`
- **实测缺陷**：
  1. **英文 + 过期攻略文案**：`tutorial_system.js:373` 硬写 **`Step 1 / 5`**；`L119` 战斗步骤仍写旧版 **`「炮膛中是本发，斜轨上是下一发」`**，与 Ver 15.1「1 主膛 + 下方双槽黄铜机械供弹轨 + 7 段 LCD」严重脱节！
  2. **样式割裂 + 缺防穿透**：`tutorial_system.js:354-366` 内联 `border-radius: 16px`、`Noto Serif TC`、`z-index: 9002`、`rgba(148,163,184,0.7)`（4.1:1），且 `#tutorial-card` 未挂 G3 六事件止泡护盾；
  3. **渐进披露文字墙与野值层级**：`progressive_disclosure.js:24-71` 6 张提示卡正文全为 **36–39 字 3 行长段**，且使用 `z-index: 10050`、`border-radius: 12px`、Tailwind 柔光与 6 枚原始 Emoji。

#### #18 真理之书各分类条目（89/100 · ⭐ Ver 15.1 标杆 / P2）
- **源码位置**：`index.html:5715-5786`、`src/systems.js:569-2260, 7682-8165`、`src/ui_system.js:2946-3154`
- **标杆亮点**：`100dvh` 零整页竖滚、单行横向分类条自动居中对齐、移动端「目录态 ↔ 详情态」二级切换（带 `← 目录` 与上下条翻页）、L7 `6100` 跨浮层无损返回与 Pause Lease、超凡分类 `renderTranscendentDetailCard` 实时单引擎画布预览 + Ⅰ/Ⅱ/Ⅲ 阶表。
- **残余缺陷（11 分）**：
  1. **数据层残留 20 处英文/代码词**：`systems.js:574` (`SP`)、`1131/1142/1270/1277/1282/1375/1377/1381/1386/1401` (`Boss` ×10)、`1768/1770/1959/1963/2088` (`SP` ×5)、`2071/2075/2077` (`Lv.1/2/3` ×3)、`2251` (`px` ×1)；
  2. **超小字与低对比**：`systems.js:7865` 目录卡角标 `text-[9px]`；`index.html:5767` 推演帧计数器 `text-[9px] text-cyan-700`（**3.92:1**）；`systems.js:7808` 空态 `text-slate-500`；
  3. **非超凡分类仍为大段纯文本**：敌人词缀/属性百科/核心机制部分条目正文长达 **150–244 字**（如 `systems.js:394,2071`）无结构化小标题/公式块，需推广 `renderTranscendentDetailCard` 的四段式结构模板。

---

### 1.4 全游专项病灶汇总清单（英文残留 / 文字墙 / `Lv` 贴字 / `<10px`）

#### A. 全游英文与代码词残留总账（实仓检出 Top 违规点）

| 类别 | 违规词 | 检出位置（文件:行号） | 归属表面 | 规范中文替换 |
|---|---|---|---|---|
| **界面状态词** | `Combat`/`Clear`/`Elite`/`Enemies`/`Next`/`no ammo` | `src/ui_system.js:848-870` | #1 战斗顶栏 | `交战`/`清场`/`精英`/`敌军 N`/`待发`/`空膛` |
| **代码键泄漏** | `pyro+2`（原键直出）、`合成 → pyro Lv.2` | `src/ui/rune_launcher.js:1307,1458` | #11 炼金台 | `火焰 +2`、`合成 → 炎核符文 ◆◆` |
| **废弃英文块** | `AMMO CHARGE` / `SHOTS` / `x1` | `index.html:5610,5613,5617` | #8 研磨 HUD | 彻底删除废弃 DOM `#hero-gauge-container` |
| **画布英文大字** | `SHREDDER` / `BURST` / `DMG` | `src/render_system.js:855,864,988` | #2 炮台 / #8 研磨 | `绞杀` / `爆裂` / `伤害`（或纯 ICON） |
| **首领英文标** | `Boss` / `💀 BOSS` / `☠ MINI-BOSS` | `index.html:5080`, `systems.js:2914`, `systems.js:1131-1401`(×10), `enemy.js:8722`, `ammo_refinement.js`(×4), `game_over.js:310` | #1/#3/#5/#16/#18 | `首领` / `精英首领` / `终极首领` |
| **回合英文标** | `Round 5` / `Round ?` / `R1/20` | `index.html:5040,5109,5175`, `ui_system.js:103-104`, `hud.js:917`, `hud_combat.js:195`, `game_over.js:319,324,335,336` | #1/#4/#5/#16 | `第 5 回合` / `1/20 回合`（顶栏窄态 `1/20`+沙漏图标） |
| **狂热英文标** | `FEVER` / `Fever`（16 处） | `plinko_fusion_ui.js:1538-3282`(×14), `workshop_hall_ui.js:61,1113`(×2) | #7 熔炉 / 附 A | `狂热` / `🔥 狂热沸腾` |
| **技能点英文** | `SP`（32+ 处） | `hud_combat.js:421,436,471`, `hud.js:1856,2812-2888`, `config.js`(×8), `systems.js`(×11), `relic_choices.js:178`, `run_shop.js:97`, `rune_launcher.js:2292,3829`, `primitives.js:171` | #2/#9/#10/#12/#14/#18 | 统一称 **`灵能`**（L0 优先纯青晶图标 `💎` / 晶格点数，文案写 `灵能`） |
| **等级英文贴字** | `Lv.1`~`Lv.3` / `Lv1` / `+Lv`（34+ 处） | `combat_system.js:2390-2863`(×9), `rune_launcher.js:83,708,722,785,1311,1458,1547,1581,2254,2429,2460,3158,3173,3365,3370,3828`, `entities.js:2566,3646`, `game_over.js:493,497`, `ui_system.js:3606,3617,4376`, `systems.js:2071-2077,6850` | #8/#11/#12/#14/#16/#18 | 图标/卡面改 **1–3 颗微光宝石点**（`◆`/`◆◆`/`◆◆◆`）；正文/飘字改 **`一阶/二阶/三阶`** 或 **`Ⅰ/Ⅱ/Ⅲ`** |
| **数值/技术缩写** | `HP:` / `HP x` / `AOE` / `CRT` / `Step` / `T0~T4` / `px` / `s` | `systems.js:2681`, `game_phase.js:2674`, `rune_config.js:366`, `rune_launcher.js:1304,3323`, `index.html:5127,5854`, `tutorial_system.js:373`, `rune_anvil_ui.js:2033-2037,2171`, `systems.js:2251` | #3/#5/#11/#13/#15/#17/#18 | `生命` / `范围` / `复古扫描线` / `步骤` / `初胚·Ⅰ~Ⅳ阶` / `格/像素` / `秒` |

#### B. 全游重度文字墙总账（卡片/主面硬铺 ≥2 行或 ≥35 字）

1. **古代遗物三选一（#9）**：`relic_choices.js:159-199`（26 个遗物全为 35–65 字）+ `shop.js:270-274,321` 双份重复铺屏 → **最高单屏 450 字**；
2. **局内/局外商店（#10）**：`run_shop.js:76,97,453`（单卡 35–62 字）+ `shop.js:975,1075` 双重重复 `upgrade.desc` + `marble_shop.js:55,107` 展开概率长表；
3. **符文药剂与词条（#11/#12）**：`rune_launcher.js:1312`（60 字词条墙）+ `L2291-2319` & `L2507-2613`（药剂页 4 段连续说明墙）；
4. **敌人信息抽屉（#3）**：`systems.js:2924-2960`（词缀 40–69 字整段铺陈）+ `enemy_status_details.js:49-51`（42 字毒伤长句）+ `enemy_healing_details.js:41`；
5. **暂停菜单遗物栏（#15）**：`ui_system.js:3381`（每件遗物铺完整 35–56 字 `def.desc`，N 件线性叠高）；
6. **渐进披露与教程卡（#17）**：`progressive_disclosure.js:29,37,45,53,61,69`（全部 6 张为 36–39 字长段）；
7. **局末结算（#16）**：`game_over.js:514-530,552,587`（4 格重复括号解释 + 纯文本弹药 `<ul>` + 33 字底注）；
8. **弹药库与研磨结算（#7/#8）**：`ammo_vault.js:358,767`（39 字空态壁）+ `workshop_regrind_hud.js:139,153,195`。

---

## 二、《暗黑炼金三级渐进信息呈现统一标准》

> **核心设计哲学**：**「桌面看符号，轻触看人话，深读进图鉴」**。  
> 战斗与构筑决策发生在 **0.5 秒的瞬间扫视**中；解释说明属于「按需唤起的百科」，绝不能像网页说明书一样把 3 行灰字焊死在卡片脸上。

```text
┌────────────────────────────────────────────────────────────────────────────┐
│  L0 瞬读层（默认常驻 · 0.5 秒扫清 · 零文字墙 · 零图字冗余）                  │
│  白名单：实体视觉(弹珠/立绘) · [纯 ICON + 数值] · 净光星条 · 1-3 宝石点 ·   │
│          7 段 LCD 数字 · 单行 ≤12 字核心差值（如 伤+1→+2 · 弹+2）            │
│      │                                                                     │
│      ├── 轻触任意维度 / ICON 芯片 / 词缀 / 遗物 / 符文 / 术语 / ⓘ           │
│      ▼                                                                     │
│  L1 轻触气泡层（全站唯一 AlchInfoBubble · z: 5600 · 原地弹出 · 智能避边）    │
│  内容：图标 + 中文全名 + 当前精确值 + 1–2 句人话机制（≤48 字）+ [📖 图鉴]    │
│  关闭：点空白 / 再点同锚 / 滚动列表 / Esc 优先关气泡                         │
│      │                                                                     │
│      ├── 点击气泡底栏 [📖 图鉴] 或浮层顶栏 [📖]                              │
│      ▼                                                                     │
│  L2 真理之书深读层（#phase-truth-book.is-from-overlay · L7 z: 6100）        │
│  内容：完整公式 · Ⅰ/Ⅱ/Ⅲ 阶表 · 实时演示画布 · 搭配建议 · 世界观前世批注      │
│  返回：持 PauseLease 冻结底层物理 rAF，点 [← 返回] / Esc 100% 无损还原现场   │
└────────────────────────────────────────────────────────────────────────────┘
```

### 2.1 L0 瞬读层硬标准（默认常驻，0.5 秒扫清）

#### 允许出现在卡片/HUD 主面的 6 种 L0 原语白名单
| L0 原语 | 视觉载体 | 规范示例 | 字数/高度硬上限 |
|---|---|---|---|
| **1. 纯 ICON + 数值芯片** | `renderGameIcon(id)` + `tabular-nums` 数字 | `[🔥图] 3`、`[⏩图] ×3`、`[💎图] 18` | **0 个中文属性名**（无障碍 `aria-label` 保留全称） |
| **2. 连续净光星条** | `renderStarBarSvg(dim)`（无灰边、属性分色） | `火力 ★★★☆` / `弹道 ★★` / `元素 ★★★★` | 仅 2 字维度名 + 5 星 SVG，**严禁下方附公式行** |
| **3. 微光宝石点数** | `renderRuneGemPipsHtml(lv, rarity)` / `renderLevelPipsHtml` | `◆` / `◆◆` / `◆◆◆`（居中冠冕） | **严禁任何 `"L1"` / `"Lv.1"` 文本角标** |
| **4. 7 段复古 LCD 数字** | `.cmd-lcd-counter`（琥珀金连射 / 翡翠青单发） | `03`（连射）/ `01`（单发） | 纯 2 位数字 + 单字单位 |
| **5. 实体液位 / 晶格** | 灵能晶格 `renderSpPipsHtml`、药瓶液位、炉温表盘 | `[◇◇◈]` 2/3 灵能、炉温 3 焰 | 图形直读，不写「当前剩余 X 点」 |
| **6. 单行核心差值** | `.alch-delta-line`（`white-space: nowrap; text-overflow: ellipsis`） | `火伤 ×1.0→×1.3`、`首发伤 +25% · 普弹+2连` | **硬上限：1 行 ≤ 12 个汉字**（最多允许 `·` 拼 2 个短项） |

#### L0 绝对黑名单（自动化门禁红线）
1. **禁止 ≥2 行解释段落**：任何卡片主面（遗物卡、商品卡、技能卡、符文卡、词条卡、敌人抽屉、暂停遗物、弹药详情）严禁直接铺设超过 1 行的机制说明长文；
2. **禁止图字冗余**：凡已绘制高辨识像素图标（属性/货币/符文/首领破绽）的芯片，**禁止在图标旁重复写中文属性名**（例如 `[🔥图] 3` 合规，`[🔥图] 火3` 或 `● 🔥 火焰 42%` 违规；仅标题栏允许 `图标 + 实体专名` 如 `[遗物图] 开幕齐射管`）；
3. **禁止空信息占位**：属性为 0 的维度仅显示极简暗槽 `—`，敌人 0°C 不显示「基础 15% 导电」废条，单发子弹（`extraMulticast === 0`）绝不显示 `×1` 或 `连射`；
4. **禁止 `<10px` 字体**：全站 DOM 可读文字地板严格 **`≥ 10px`**（正文建议 `11–13px`，标题 `13–15px`）。

---

### 2.2 L1 轻触气泡层硬标准 — 全站唯一 `AlchInfoBubble` 规范

以 Ver 15.1 `src/ui/bullet_card.js` 的 `#vbc-anatomy-bubble` 为蓝本，抽离并升级为全站唯一复用的 L2 原语模块 **`src/ui/kit/info_bubble.js`**，全游戏 18 类界面统一消费，**严禁各模块私自手写 `<div class="my-tooltip">` 或依赖桌面端 `title="..."` 悬停提示！**

#### 1. 权威层级与挂载契约
- **唯一 DOM 单例**：`#alch-info-bubble`（挂载于 `document.body` 顶层，彻底免疫任何父容器 `overflow: hidden` 裁切）；
- **权威 Z-Index**：**L6.5 层 `--z-info-bubble: 5600`**（严格高于 L0–L6 全部主战场、抽屉 `2100`、工坊机关 `3100–3650`、暂停菜单 `4100` 与子弹解剖窗 `5100`；严格低于 **L7 真理之书 `6100`** 与 **L8 Toast `7500`**！）；
- **单实例互斥**：全站同一时刻至多存在 **1 个**打开的 `AlchInfoBubble`；点击新触发器自动平滑切换内容与锚点位置。

#### 2. 统一视觉与 WCAG 2.1 AAA 令牌
```css
#alch-info-bubble {
    position: fixed;
    z-index: var(--z-info-bubble, 5600);
    width: min(292px, calc(100vw - 16px));
    max-width: calc(100vw - 16px);
    background: #121723;                 /* 实底深黑曜石，零透明透字 */
    border: 2px solid #d4a644;           /* 古铜鎏金硬边框 */
    border-radius: 0 !important;         /* 暗黑炼金像素硬直角 */
    box-shadow: inset 1px 1px 0 #293142, 0 0 0 2px #07060c, 3px 4px 0 #07060c;
    color: #f0f3f5;                      /* 相对亮度对比度 15.65:1 (AAA) */
    padding: 9px 10px;
    box-sizing: border-box;
    pointer-events: auto;
}
/* 辅文与副注色：#cbd3dc on #121723 = 11.42:1 (AAA)；禁止 #94a3b8 / #64748b */
/* 指向小三角：依 data-placement="top|bottom" 挂于 --alch-bubble-arrow-x，8px 菱角硬切 */
```

#### 3. 智能避边防裁切几何算法（375×667 零越界铁律）
1. 读取锚点 `aRect = anchorEl.getBoundingClientRect()` 与气泡实测宽高 `(bw, bh)`；
2. **水平夹紧**：`left = clamp(anchorCenterX - bw / 2, 8, vw - bw - 8)`；三角指针偏移 `arrowX = clamp(anchorCenterX - left, 16, bw - 16)`；
3. **垂直自动翻转**：默认间距 `gap = 9px`；计算 `spaceAbove = aRect.top - 10` 与 `spaceBelow = (vh - 10) - aRect.bottom`；当 `spaceAbove >= bh + gap` 且（`spaceBelow < bh + gap` 或 `aRect.top > vh * 0.56`）时向上弹出（`placement = 'top'`），否则向下弹出，最终 `top = clamp(top, 8, vh - bh - 8)`；
4. **安全区联动**：当气泡来自底部栏（Band 4）或抽屉内部时自动优先向上弹出，确保在 `375×667` 绝不贴出上下或左右边界。

#### 4. 统一 Payload Schema 与工程 API（供下一轮编码 Swarm 直接落地）
```js
// src/ui/kit/info_bubble.js — 全站唯一 L1 轻触说明气泡组件
/**
 * @typedef {Object} AlchBubblePayload
 * @property {string} anchorId      - 唯一锚点键（同锚点再次点击自动关闭），如 'attr:pyro' / 'affix:shield' / 'relic:opening_salvo'
 * @property {string} title         - 中文主标题（≤10 字，如 '火焰' / '正面护盾' / '开幕齐射管'）
 * @property {string} [badge]       - 右侧精炼数值/阶位短标（如 '3 层' / '稀有' / 'Ⅱ阶' / '4.2★/5★'）
 * @property {string} [iconId]      - L1 IconRegistry ID（如 'attr:pyro' / 'relic:opening_salvo'），优先于 iconSrc
 * @property {string} [iconSrc]     - 可选图像地址（兼容动态弹珠/词缀贴图）
 * @property {string} [titleColor]  - 标题语义色（必须满足 on #121723 ≥ 7.0:1 AAA）
 * @property {string} desc          - 核心机制人话说明（1–2 句，严格 ≤48 汉字，禁止英文/代码词）
 * @property {string[]} [notes]     - 可选结构化短行（≤3 行，如当前构筑上下文：'本轮第 1 槽已含火焰' / '冷却 1 回合'）
 * @property {string} [codexId]     - L2 真理之书直达条目 ID（缺省不渲染跳转钮）
 * @property {string} [codexCategory] - 可选分类直达（如 'transcendent'）
 * @property {string} [codexLabel]  - 跳转按钮文案（默认 '📖 图鉴'）
 * @property {Object} [primaryAction] - 可选便捷副动作（如暂停/遗物预览中 `{ label, onClick }`）
 */
export function openAlchInfoBubble(anchorEl, payload, options = {}) { /* ... */ }
export function closeAlchInfoBubble() { /* ... */ }
export function isAlchInfoBubbleOpen() { /* ... */ }
export function bindAlchBubbleTriggers(rootEl, resolvePayload) { /* 事件委托绑定 [data-alch-bubble] */ }
```

#### 5. 完整关闭与防穿透契约
- **6 种干净关闭触发**：① 再次点击同一锚点（toggle）；② 点击气泡外任意空白（含捕获阶段判断，不触发底层画布操作）；③ 点击气泡右上 `✕`；④ 锚点所属滚动容器发生 `scroll`；⑤ 按 `Esc`（**优先级高于弹窗关闭**：首按只关气泡，再按才关底层弹窗）；⑥ 任意阶段切换（`phase_switchPhase`）或 `ui_clearTransientOverlays()` 自动调用 `closeAlchInfoBubble()`；
- **G3 护盾**：气泡自身阻断全部 6 类指针事件冒泡（`pointerdown/up`、`mousedown/up`、`touchstart/touchend`），且在 `hasBlockingOverlayOpen()` 注册 `#alch-info-bubble` 防止点击气泡外关闭瞬间误点穿透到战场敌人。

---

### 2.3 L2 真理之书深读层硬标准（L7 `6100` 无损往返）

1. **全站统一入口契约**：
   - 所有浮层顶栏 `📖` 与所有 `AlchInfoBubble` 底栏 `📖 图鉴` 必须统一调用：
     `game.ui_openTruthBook({ fromOverlay: true, entryId, categoryId, returnLabel })`；
   - 严格挂载 `document.body` 顶层 **L7（`z-index: 6100`）**，压过全部 L0–L6 界面与 L6.5 `AlchInfoBubble`（打开真理之书前自动 `closeAlchInfoBubble()`）；
   - 必须自动申请 `truth_book_overlay` **Pause Lease** 并冻结底层所有物理/摆锤/微景 `rAF` 时钟（`dt = 0`）；关闭后 100% 无损恢复底层页面状态、滚动位置与原焦点。
2. **真理之书 L2 条目统一四段式内容标准**（向 Ver 15.1 `renderTranscendentDetailCard` 看齐，淘汰 200 字整段纯文本）：
   - **段 ① · 一句定性摘要**（≤30 字，纯中文、讲清「它是什么 + 什么时候生效」）；
   - **段 ② · 实时视觉/战斗沙盘演示**（复用 `#truth-demo-canvas` 或 `#truth-orb-preview-canvas` 单引擎绘制，支持阶位切换）；
   - **段 ③ · 结构化数值/阶位/公式卡**（`Ⅰ / Ⅱ / Ⅲ 阶表` 或 `触发条件 / 倍率公式 / 破绽表`，用清晰的键值微块替代纯文字段落）；
   - **段 ④ · 构筑协同 & 前世手札批注**（2 个协同提示芯片 + 1 句 ≤28 字的暗黑炼金/失声首席科学家「前世批注」，与剧情文档 `01_overall_story_arc_and_npcs.md` 轻量化叙事载体无缝合一）。

---

### 2.4 输入防穿透、布局卫生与全站纯中文术语铁律

#### 铁律 A：统一输入防穿透守卫 `hasBlockingOverlayOpen(game)`
Ver 15.1 已在 `src/systems.js:2249` 建立 `hasBlockingOverlayOpen(game)`，并在 `showEnemyInfo` / `openDrawer` 与 `src/game_system.js`（`input_handleInputStart` / `input_handleInputMove` / `input_checkEnemyHover`）完成战斗态防穿透拦截。**全站推广铁律**：
1. **扩展白名单覆盖全量浮层**：在 `BLOCKING_DYNAMIC_OVERLAY_IDS` 补齐：`alch-info-bubble`、`tutorial-card`、`v12-disclosure-tip-host`、`alch-confirm-dialog`，并支持统一属性选择器 `[data-blocking-overlay="true"]:not([hidden])`；
2. **补齐非战斗画布输入总闸**：除战斗态外，将 `!hasBlockingOverlayOpen(this) && e.target === this.canvas` 同源推广至研磨钉盘落点点击与模块编辑器点槽（允许 `phase === 'gathering'` 时放行，但遇任意 L3–L7 浮层/气泡/确认框必截断）；
3. **清零 `<dialog>.showModal()` 与 `window.confirm()`**：
   - 将 `#marble-shop-dialog` 迁出 `<dialog>` 改为 L3 `2220` 受控 `fixed` 弹层（合入局内神秘商摊）；
   - 彻底退役 `#emplacement-inspection`（全量改调 `openBulletAnatomyModal`）与 `dialog.workshop-trial`（全量改调 `openBulletShowcaseCeremony`）；
   - 新增 L5 `4200` `openAlchConfirmDialog({ title, desc, confirmLabel, danger })` 替代全站 4 处原生 `window.confirm()`（`index.html:5906`、`rune_launcher.js:2203,2649`、`ui_system.js:2589`）。

#### 铁律 B：零整页竖滚与 375×667 单行不折断铁律
1. **全站外框锁死 `100dvh`**：所有全屏页与弹层外壳强制 `height: 100dvh; max-height: 100dvh; overflow: hidden;`（严禁 `92vh`/`100vh` 造成移动浏览器地址栏跳动），头栏与主操作底栏 `flex: 0 0 auto` 钉死，**仅明确标记的列表区** `flex: 1 1 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain`；
2. **单行导航与芯片防折断**：顶栏、Tab 条、状态徽标强制 `white-space: nowrap`，容器超宽时用横向隐形滚轨或降级为纯图标+数字，严禁「秒伤 0」或「按钮二字」竖排折断；
3. **对比度与字号双底线**：全站零 `<10px` 字体（扫除全部 `text-[8px]`/`text-[9px]`/`font-size: 9px`）；正文与辅文最低 `--ea-text-muted: #a9b2bc`（≥7.88:1 AAA）；禁用态严格 **`opacity: 1 !important`** + 实底 `#161b24` + 虚线 `#4a576c` + `#d4dae0`（12.25:1）+ 短原因标。

#### 铁律 C：《回声炼金师》全站纯中文术语对照表（Canonical Glossary）

> **强制执行范围**：除开发者控制台日志（`console.*`）与内部属性键名外，**一切玩家可见 DOM 文本、Canvas `fillText`、按钮标签、气泡、Toast、飘字与真理之书条目**必须严格遵守下表：

| 严禁直出的英文/代码词 | 权威纯中文规范词 | L0 极简符号/形态 | 备注 |
|---|---|---|---|
| `SP` | **灵能** | 青色灵能晶格 `[◈◈◇]` | 文案如 `消耗 2 灵能` / `灵能不足` / `灵能已满` |
| `Boss` / `BOSS` / `MINI-BOSS` | **首领** / **大首领** / **精英首领** | 像素皇冠图标 `[👑]` | 彻底清除 `💀 BOSS` / `☠ MINI-BOSS` |
| `Lv.1` / `Lv.2` / `Lv.3` / `L1`~`L3` | **一阶 / 二阶 / 三阶**（或 `Ⅰ / Ⅱ / Ⅲ`） | **底部 1–3 颗微光宝石点** | 图形与符文/技能卡面严禁写任何等级字样 |
| `Round N` / `R2/20` | **第 N 回合** / **2/20 回合** | 顶栏窄态 `[⏳图标] 2/20` | 消除中英夹杂的 `R2 实时` 与 `Round 5` |
| `FEVER` / `Fever` | **狂热** / **熔炉狂热** | `[🔥图标] 狂热` / `沸腾` | 熔炉 HUD 与工坊微景全量替换 |
| `HP` / `HP:` | **生命** | 红心图标 `[❤] 120/200` | 敌人抽屉与首领来袭飘字全量替换 |
| `DPS` | **秒伤** | `秒伤 1,240` | 伤害统计已转中文，试炼场/注释同步收敛 |
| `DoT` / `tick` | **持续伤害** / **回合结算** | `每回合 -18` | 严禁在毒/火气泡中写 `DoT` 或 `跳 tick` |
| `AOE` / `AoE` | **范围** / **范围伤害** | 扩散环图标 | 符文词条与技能说明全量替换 |
| `DMG` / `ATK` / `BNC` / `PRC` | **伤害** / **弹射** / **穿透** | 对应 19 属性像素图标 | 位图炮台与试炼场全量替换 |
| `SHREDDER` / `BURST` | **绞杀** / **爆裂** | 像素飘字 | `render_system.js:855,864` |
| `AMMO CHARGE` / `SHOTS` | *(废弃直接删除)* / **连发数** | 7 段 LCD 数字 | 删除 `index.html:5608-5618` 废弃块 |
| `Combat` / `Clear` / `Elite` / `Enemies` / `Next` / `no ammo` | **交战** / **清场** / **精英** / **敌军** / **待发** / **空膛** | 状态灯 + 纯数字 | `ui_system.js:848-870` 立即清洗 |
| `New Grind` / `Regrind` | **新轮研磨** / **借磨** | 分馏仪图标 | 全站交互入口统一中文 |
| `CRT 特效` | **复古扫描线** | 开关状态芯片 | `index.html:5127,5854` |
| `T0` / `T1` / `T2` / `T3` / `T4` | **初胚 / 超锻Ⅰ / Ⅱ / Ⅲ / 神匠** | `初胚` / `Ⅰ 22%` / `Ⅱ 15%` / `Ⅲ 10%` / `Ⅳ 6.5%` | `rune_anvil_ui.js:2033-2037` |
| `Step 1 / 5` | **步骤 1 / 5** | 进度格点 | `tutorial_system.js:373` |
| `px` / `s`（对玩家文案） | **格**（或 **距离**）/ **秒** | `范围 2 格 · 每 0.5 秒` | 玩家不理解 `120px`，统一换算为战场格数或删去像素单位 |

> **唯一允许保留的国际通用符号白名单**：数学与物理符号（`×3`、`+25%`、`°C`、`∞`）、罗马阶位符（`Ⅰ`、`Ⅱ`、`Ⅲ`、`Ⅳ`）、中性综合评级印记（`C / B / A / S`，属炼金评级印章而非英文词）以及键位提示（`Esc`、`Space`，仅在 PC 键盘提示出现）。

---

## 三、全游 18 类界面文字墙清理与气泡化改造对照矩阵

> 下表为下一轮编码 Swarm 的**权威逐面施工对照表**，每一类均给出「现状实测 → 改造后 L0 → L1 气泡 → L2 图鉴 → 精确改动点」。

| # | 界面与优先级 | 现状字数 / 行数与核心病灶 | 改造后 L0 结构（默认常驻） | L1 `AlchInfoBubble` 内容（轻触弹出） | L2 真理之书映射 | 精确改动文件与函数 |
|---|---|---|---|---|---|---|
| **1** | **战斗顶栏** (`P0`) | 位图态 `#combat-status-panel` 输出 6 个英文词 + 2 行状态注；像素顶栏点皇冠仅弹短 Toast、点碎片/屏障无说明 | 单行 36px：`[⏳]2/20` · `[👑]3[穿图][火图]` \| `[📊]` `[💎]18` `[🛡]2` `2×` `[⏸]`；全部数值单行不折 | 点皇冠→首领剪影/名+破绽全称+剩余回合；点屏障→防线抵挡规则；点碎片→本局碎片用途 | `boss` 对应首领条目 / `truth_core_rune_anvil` | `src/ui_system.js::ui_updateCombatStatusPanel`, `index.html:5066-5134`, `src/pixel/hud_combat.js::drawTopBar` |
| **2** | **战斗炮台与候补弹芯片** (`P2`) | 机械弹匣已近标杆；残留位图炮台 `DMG`、废弃 `emplacement_inspection.js` `<dialog>` 与 `SP` 字样 | 保持 Ver 15.1 标杆：主膛实弹+7 段 LCD + 下方 2 槽黄铜导轨+纯 ICON 灯；右侧灵能晶格去 `SP` 字改纯晶标 | 长按 360ms/点主膛 LCD 仍开 `openBulletAnatomyModal`；点灵能晶格弹出「灵能充能与上限」L1 气泡 | `truth_core_skill_charge` / `truth_core_ammo_replace` | `src/render_system.js::render_combat_launcherSignal`, `src/pixel/hud_combat.js::drawSkillPanel`, `src/ui/hud.js:1269,2812`, 退役 `src/ui/emplacement_inspection.js` |
| **3** | **敌人状态与词缀抽屉** (`P0`) | 词缀硬铺 3–5 行长文（40–69 字/条）+ 42 字毒伤长句 + 0°C 常驻导电废条 + `HP:` / `💀 BOSS` | 合并「状态+词缀」为首屏精炼卡：顶行 `[魔像/首领名] [❤ 120/200]`；温度仪表条（仅标 `+85°C · 高温`）；状态芯片行 `[❄️冻]` `[☠️3层/-18]`；词缀纯图标胶囊行 `[🛡护盾]` `[⚡分裂]`（零长段！） | 点击任意状态芯片（温度/中毒/受疗）→ 弹出精确每回合结算公式与治疗来源；点击任意词缀胶囊→ 弹出词缀机制人话 + `📖 图鉴` | `enemy_affix` 对应词缀 ID / `boss` 对应首领 ID | `src/systems.js::UIManager.showEnemyInfo`, `updateInspectedHealth`, `src/ui/enemy_status_details.js`, `src/ui/enemy_healing_details.js`, `index.html:5933-5970` |
| **4** | **伤害统计图表** (`P1`) | 总览芯片四重冗余（色点+Emoji+中文+%）375px 折 3 行；`R2 实时` 混排；`⚡` 撞图标；缺触屏明细 | 顶行 `◀ 第 2 回合·实时 [秒伤 840] ▶`；堆叠占比条 + 紧凑芯片 `[像素ICON] 42%`（**去中文全名与圆点**，6 枚单行排齐）；每发柱条仅 `[ICON] 数值 (占比%)` | 点击总览图标芯片或单发分段柱条 → 弹出属性全称、精确伤害、主弹/散射拆分占比 + `📖 属性图鉴` | `attribute` / `transcendent` 对应条目 | `src/ui/hud.js::ui_updateDamageStats`（接入 `renderGameIcon` 淘汰 23 枚硬编码 Emoji） |
| **5** | **首领情报横幅** (`P1`) | `Round 5 · 剪影预告`、`☠ BOSS`/`MINI-BOSS`、`强敌来袭！HP x2`；无图鉴入口 | 回合横幅统一：`第 5 回合` + `[剪影] 熔炉守卫 · 破绽 [穿图][冰图]`；首领登场大字改 `☠ 精英首领` / `☠ 终极首领`；强敌飘字改 `强敌来袭 · 生命 ×1.5` | 顶栏首领芯片点击触发 L1 气泡（首领弱点+阶段提示+`📖 首领档案`） | `boss` 对应 `boss_<id>` | `index.html:5032-5043`, `src/ui_system.js::_getNextBossThreatInfo`, `src/entities/enemy.js:8722`, `src/game_phase.js:2674` |
| **6** | **子弹详情弹窗** (`标杆`) | Ver 15.1 已去文本化（仅 3 维双行 + 气泡），需将气泡抽离为全站通用组件并补 `PauseLease` | 保持 Ver 15.1 标杆不动：`[维度名+星条+ⓘ]` + `[纯 ICON+数量]` + `[超凡徽章]` | 复用 `AlchInfoBubble`（替换内联 `#vbc-anatomy-bubble` 逻辑，保持 DOM 兼容类名） | 对应属性 / `truth_transcendent_<key>` | `src/ui/bullet_card.js::openBulletAnatomyModal`, 新建 `src/ui/kit/info_bubble.js` |
| **7** | **子弹对比卡片（四场景）** (`P1`) | 4 处场景星级未传 `round` 致 100 关失真；`dom_cards.js` 与 `bullet_card.js` 双轨；熔炉 14 处 `FEVER`；弹药库 39 字空态 + `9px` | 全站统一消费 `renderBulletCardHtml(recipe, { round: game.round, ... })`（34px 真形态球 + 3 维星条 + `伤N ×M` + 右上 `详`）；熔炉全面改 `🔥 狂热`；弹药库空态缩至 1 行 `库存空 · 换下弹药自动入库` | 长按 380ms / 点 `详` → `openBulletAnatomyModal`；点熔炉狂热槽/淬火微裂芯片 → `AlchInfoBubble` 展示持久/临时进度或垫刀保底公式 | `truth_core_plinko_fusion` / `transcendent` | `src/pixel/dom_cards.js`, `src/ui/bullet_showcase.js:1430`, `src/combat/ammo_vault.js:324,710,746,767`, `src/ui/plinko_fusion_ui.js:1524-1635`, `src/ui_system.js:1790-1960` |
| **8** | **研磨配方 HUD 与飘字** (`P1`) | `AMMO CHARGE`/`SHOTS`/`SHREDDER`/`BURST`/`Lv2 剑意!`；结算卡 39 字长句；旧配方卡图字冗余+9px | 删除 `#hero-gauge-container`；研磨底栏 108px 仅放 3 枚实装弹珠微卡（弹珠图 + 纯 ICON 累加计数）；飘字纯中文化（`绞杀`/`爆裂`/`二阶剑意!`）；结算卡复接 `renderBulletCardHtml` | 结算态轻触任一成品珠或「碰钉记录」徽章 → 弹出属性收获气泡或明细抽屉 | `truth_core_workshop_dispatch` / `truth_core_pinboard_edit` | `index.html:5608-5618`, `src/ui/workshop_regrind_hud.js`, `src/ui/hud.js::ui_renderRecipeCard`, `src/render_system.js:855,864`, `src/entities.js:2566,3646` |
| **9** | **古代遗物三选一卡片** (`P0`) | **全游最差**：单卡 35–95 字（3–7 行）+ 下方 `#relic-preview-panel` 二次复读，合计 400+ 字撑爆 375px | **零竖滚 3 等宽纵卡**（固定单行 3 列）：每卡仅含 `[稀有度框 48px 遗物图]` + `[遗物名]` + `[单行 ≤12 字核心收益，如 首发伤+25% · 普弹+2连]` + `[★荐]`（可选）+ 右上 `ⓘ`；**移除重复文本墙的预览大盒**，改为选中后底部固定 1 行「当前选中收益摘要 + 48px 主 CTA `领取遗物`」+ 次钮 `换 +12💎` | 点击任意遗物卡右上 `ⓘ`（或长按卡片）→ 弹出 `AlchInfoBubble`：完整规则 + 当前构筑实时适配测算（原 `relicImpactText` 精炼版，去 `SP`）+ `📖 图鉴` | `truth_core_relic`（新增遗物百科索引） | `src/ui/shop.js::ui_showRelicSelection`, `src/relic_choices.js`（新增 `relicCompactHeadline()` 映射表）, `index.html:5788-5805`, `src/styles/pixel_theme.css` |
| **10** | **局内 / 局外商店商品卡** (`P0`) | 三店分裂：`run_shop` 铺 55 字技能墙 + `opacity:0.5` + `9px`；`marble_shop` 用 `<dialog>` + `<details open>` 概率长表；`phase-shop` 顶栏与卡片双份铺文 + `3.08:1` 灰字 | ① **局内神秘商摊**（L3 `2210` `100dvh` 壳，双 Tab「珍宝货架 / 抽珠与钉盘」，彻底废 `<dialog>`）：商品卡仅 `[ICON + 商品名 + 单行 ≤12 字效果 + 价格💎]` + `ⓘ`；概率表默认折叠改顶栏 `概率ⓘ` 气泡；<br>② **局外工坊商店**（`#phase-shop` `100dvh` 壳）：**砍掉顶部 190px 重复预览区**！每张升级卡呈 68px 紧凑横条：`[ICON + 名称 + 等级点/条 + 单行量化效果 + 购买钮(💎N)]` + `ⓘ` | 点商品卡 `ⓘ` → 弹出完整机制说明、当前局内/局外已有数量、不可购差额说明 + `📖 图鉴`；点抽珠 `概率ⓘ` → 弹出 4 档掉率紧凑表 | 对应技能 / 符文 / 钉板 / `truth_core_shop` | `src/ui/run_shop.js::ui_renderRunShop`, `ui_offerRunShop`, `src/ui/marble_shop.js`（去 `<dialog>` 与 `open`）, `src/ui/shop.js::ui_renderShop`, `index.html:5507-5535` |
| **11** | **炼金台 3×3 符文格与词条卡** (`P0`) | 词条卡硬铺 60 字描述 + `Lv.N` + **代码键 `pyro+2`**；合成钮暴露 **`pyro Lv.2`**；`px/s/AOE` 残留；`9px` 标 | ① 3×3 格保持 1–3 宝石点；<br>② **已激活词条卡瘦身**：仅显示 `[词条名 + 1–3 颗宝石点]` + `[单行量化数值，如 穿透35% · 剑光伤140%]` + `[已激活]`（**砍掉 60 字 `effect_desc` 与原始 `statsText`**）；<br>③ 共鸣芯片纯 `[ICON] 3层`；词条图鉴级签改 `◆ / ◆◆ / ◆◆◆`；合并钮修复为纯中文符文名+宝石点 | 点击任意 3×3 符文或激活词条卡 → 弹出 `AlchInfoBubble`：完整机制说明、Ⅰ/Ⅱ/Ⅲ 阶数值对比、触发范围（换算为格数）+ `📖 真理之书`（L7 `6100` 无损叠开） | `truth_core_alchemy_table` / 对应词条条目 | `src/ui/rune_launcher.js::_ui_updateActivatedRunewordsDisplay`, `_ui_updateRuneStatsDisplay`, `_ui_updateRuneActionButtons`, `ui_renderRuneCodex`, `src/rune_config.js:366`, `index.html:5235` |
| **12** | **符文背包与药剂页** (`P0`) | 药剂页 4 段说明叠成文字墙（含 `SP`）+ 笔记全铺 `desc`；禁用钮 **2.18:1**；背包图字冗余；`window.confirm()` | ① **符文背包卡**：`[AlchRuneTile(带稀有度框+宝石点)]` + `[符文名]` + `[纯ICON +N]`（去重复元素字，提示改为 1 行高对比 `#cbd3dc`）；<br>② **药剂工坊精简**：当前药剂仅 `[动态液位瓶 + 药剂名 + 装药 2/3 + ⓘ]`；炉槽区仅 `[3 符文槽 + 状态徽章(稳定/未稳/坍塌) + 形态选择钮]`（**砍掉 4 段长提示**）；中断/覆盖改用 L5 `openAlchConfirmDialog` | 点当前药剂 `ⓘ` / 炉态 `ⓘ` / 炼金笔记任一条 → 弹出 `AlchInfoBubble`：完整药剂效果、贤者药匣加成、零灵能消耗与中断返还规则 + `📖 药剂图鉴` | `truth_core_alchemy_table` / `truth_core_potion` | `src/ui/rune_launcher.js::_ui_renderLauncherInventory`, `_ui_renderManagementInventory`, `_ui_renderPotionCurrent`, `_ui_updatePotionAlchemyPreview`, `_ui_renderAlchemyNotes` |
| **13** | **符文锻铁台提示区** (`P1`) | `T0~T4` 英文阶标；燃料副标 `9px`；空催化条 28 字长句溢滚；阶位轨无说明气泡 | 阶位轨纯中文化：`[初胚]` `[Ⅰ 22%]` `[Ⅱ 15%]` `[Ⅲ 10%]` `[Ⅳ 6.5%]`；燃料副标升至 `10px`；空催化条缩至单行 `无催化 · 等权起炉 [ⓘ]`；按钮副标 ≤10 字 | 点阶位轨任一节点 → 弹出该阶位稀有度掉率与「砸偏爆胚」风险警示气泡；点偏置条 → 弹出 10 元素精确权重分布气泡 | `truth_core_rune_anvil` | `src/ui/rune_anvil_ui.js::renderDom`（`L1999-2189`） |
| **14** | **技能升级卡** (`P2`) | `primitives.js` 64px 卡已为标杆；但旧 `#skill-editor-overlay` 未退役、飘字含 `Lv.`、1 处 `SP`、`<details>` 展开抖动 | 彻底删除 `#skill-editor-overlay`（全部路由到 `SkillUpgradeSheet`）；64px 卡 `<details>` 改为卡片右上 `ⓘ` 按钮保持定高 64px；`返1SP`→`返1灵能`、`R4`→`第4回合`；飘字 `Lv.N`→`一/二/三阶` | 点技能卡 `ⓘ` → 弹出 `AlchInfoBubble`：完整技能机制、当前阶位与满阶预览 + `📖 技能图鉴` | `skill` 对应技能条目 | `src/ui/kit/primitives.js::renderAlchSkillCard`, `getSkillCompactDelta`, `src/ui/hud.js::ui_openMobileSkillGuide`, 删除 `rune_launcher.js:3723-3842`, `src/combat_system.js:2390-2863` |
| **15** | **暂停菜单设置与遗物栏** (`P1`) | 遗物栏每件铺 3 行 `def.desc` 成超长墙；`CRT 特效`；标题副标复读；原生 `confirm()`；死代码 `#settings-panel` | 删副标复读与 `#settings-panel`；`CRT 特效`→`复古扫描线`；`像素画风` 副注移至 `ⓘ`；**遗物栏改为 4 列紧凑像素图标格**（`[遗物图 + ×层数]`，单屏一眼扫尽 12 件！）；`放弃本局` 接入 `openAlchConfirmDialog` | 点击暂停菜单遗物格内任一遗物图标 → 弹出 `AlchInfoBubble`：遗物名、稀有度、完整效果与当前层数 | `truth_core_relic` | `index.html:5114-5132,5814-5918`, `src/ui_system.js::ui_renderPauseRelics`, `ui_syncPauseSettings` |
| **16** | **局末结算统计** (`P1`) | 3–4 屏长网页竖滚；`text-[8px]/[9px]` 与 1.60:1 灰字；4 格重复括号解释；`Boss/Round/R/Lv`；文本 `<ul>` 弹药 | **`100dvh` 零外滚三段壳**：固定顶栏（胜利/失守 + 回合/总伤/击杀 3 枚大数卡）+ 中部 **2 页签单区内滚**（「收获与弹匣」：合并为 2 格碎片转换条 `余 45💎 → 带出 +14🔮` + 统一紧凑弹药卡 + 紧凑遗物/符文图标格；「回合历程」：时间轴去 `8px/9px` 与 `R/Round/Boss`）+ 底部固定 2×2 紧凑动作坞 | 点碎片带出条 `ⓘ` → 弹出 30% 折算明细与结算后余额；点遗物/符文图标或子弹卡 → 弹 `AlchInfoBubble` / `openBulletAnatomyModal` | `truth_core_run_settlement` | `index.html:5807-5811`, `src/ui/game_over.js`（`_gameover_renderTimeline`, `_gameover_renderStats`, `_gameover_renderHarvest`, `_gameover_renderLoadout`, `_gameover_renderButtons`） |
| **17** | **新手教程与渐进披露卡** (`P1`) | `Step 1 / 5`；战斗文案过期（仍写斜轨）；`Noto Serif`/16px 圆角/无 G3；渐进披露 6 张 39 字长段 + `z:10050` | 统一为暗黑炼金像素 L8 紧凑横条（`z: 7300–7350`，硬直角、G3 六事件止泡）：标题 + **1 句 ≤18 字动作指令**（如 `步骤 4/5 · 拖曳瞄准松手发射，点下方双槽换弹`）；渐进披露卡片正文压至 ≤20 字 + `详情 ⓘ` | 点击披露卡 `详情 ⓘ` → 弹出 `AlchInfoBubble` 展示原 38 字机制细则 + `📖 图鉴` 直达 | 对应功能图鉴条目（弹药库/熔炉/钉板/超凡） | `src/tutorial_system.js::TUTORIAL_STEPS`, `_tutorial_createDOM`, `src/ui/progressive_disclosure.js::FEATURE_TIPS`, `ensureDisclosureStyles`, `pumpTipQueue` |
| **18** | **真理之书各分类条目** (`P2`) | 架构已是标杆；但数据残留 20 处英文（`Boss/SP/Lv/px`）、2 处 `9px`、推演帧 3.92:1、部分老条目 200 字整段纯文 | 保持 Ver 15.1 零竖滚外壳与二级切换；将 `truth-visual-badge` 与 `#truth-sim-time` 升至 `10px` + `#a9b2bc`（≥7.88:1）；全量清除 20 处英文/代码词 | L2 本身即深读层，无需再套 L1 气泡；但条目标签支持同分类筛选与关联条目一键跳转 | L2 权威事实源（补齐遗物/药剂/结算 3 条锚点 ID） | `src/systems.js`（`L574,1131-1401,1768-2251,7808,7865`）, `index.html:5767` |

---

## 四、可落地施工单（P0 / P1 / P2 — 下一轮编码 Swarm 一键派单）

> **派单原则**：按文件独占隔离拆为 **3 档优先级 / 6 个可并行施工包**，下一轮 Swarm 可直接将 **WP-1（基建）→ WP-2~WP-6（并行）** 派给编码 Worker，零文件冲突、自带验收门禁。

### 4.1 基础设施包（所有气泡改造的唯一前置）

#### 【WP-0 · P0 基建】全站通用 `AlchInfoBubble` + `AlchConfirmDialog` + `hasBlockingOverlayOpen` 全量加固
- **独占文件**：
  - 新建 `src/ui/kit/info_bubble.js`（导出 `openAlchInfoBubble` / `closeAlchInfoBubble` / `isAlchInfoBubbleOpen` / `bindAlchBubbleTriggers`）
  - 新建 `src/ui/kit/confirm_dialog.js`（导出 `openAlchConfirmDialog`，L5 `z-index: 4200`，取代全站 4 处 `window.confirm`）
  - 更新 `src/ui/kit/tokens.css` & `src/ui/kit/tokens.js`（登记 `--z-info-bubble: 5600`、`--z-confirm: 4200` 及 `#alch-info-bubble` 统一样式）
  - 更新 `src/systems.js::hasBlockingOverlayOpen`（补齐 `alch-info-bubble`、`tutorial-card`、`v12-disclosure-tip-host`、`alch-confirm-dialog` 与 `[data-blocking-overlay="true"]`，并支持按阶段校验 `ignorePhaseCheck` 供研磨钉盘/模块编辑器复用）
  - 更新 `src/game_system.js`（将研磨钉盘落点与模块编辑器输入入口同步接入 `hasBlockingOverlayOpen(this, { ignorePhaseCheck: true })`）
- **核心验收**：375×667 四角锚点弹出气泡 0 像素越界；气泡开启时按 `Esc` 仅关气泡不关底层弹窗；气泡开启时底层画布点击 100% 被拦截；所有按钮/文本对比度 ≥7.0:1。

---

### 4.2 P0 高优先级改造施工单（Top 6 立即交付，直接拉升全游均分 +20 分）

| 施工单 | 归属表面 | 独占改动文件 | 精确改造动作（照单施工） | 预期收益 |
|---|---|---|---|---|
| **P0-1** | **#9 古代遗物三选一去双份文字墙** | `src/relic_choices.js`, `src/ui/shop.js`（遗物段）, `index.html:5788-5805`, `src/styles/pixel_theme.css` | ① 在 `relic_choices.js` 新增 `relicCompactHeadline(relic)`（覆盖全 46 遗物，严格 ≤12 汉字单行）并清除 `L178` `SP`；② `ui_showRelicSelection` 改为固定单行 3 等宽卡（图标+名+单行收益+右上 `ⓘ`），删除下方重复的 `#relic-preview-panel` 文本墙，改底部固定「选中态单行摘要 + 48px `领取遗物` 主 CTA + `换 +N💎`」；③ 点 `ⓘ` 弹出 `AlchInfoBubble`（含完整 `relicImpactText` + 构筑适配） | 单屏文字 **450 字 → ≤65 字（-85%）**；375×667 零竖滚、彻底终结 2+1 换行 |
| **P0-2** | **#10 局内/局外/弹珠三店重构** | `src/ui/run_shop.js`, `src/ui/marble_shop.js`, `src/ui/shop.js`（局外店段）, `index.html:5507-5535` | ① `run_shop.js` 迁入 `100dvh` 暗黑炼金壳（L3 `2210`）、消灭 `opacity: 0.5` / `9px` / `#94a3b8` / 内联紫框，商品卡只留 `[ICON+名+单行≤12字效果+价格💎+ⓘ]`（详情进 `AlchInfoBubble`，清 `SP`）；② `marble_shop.js` 废除 `<dialog>.showModal()` 并合入神秘商摊第二 Tab，概率 `<details open>` 改为默认收起/顶栏 `概率ⓘ` 气泡；③ `shop.js` `#phase-shop` 删顶部 190px 重复预览盒，列表卡改 68px 紧凑横条+`ⓘ` 气泡，清 `text-slate-500` | 3 店统一暗黑炼金壳；消灭 Top Layer 遮挡；单卡文字 **-75%** |
| **P0-3** | **#3 敌人信息抽屉气泡化与纯中文化** | `src/systems.js`（`UIManager`）, `src/ui/enemy_status_details.js`, `src/ui/enemy_healing_details.js`, `index.html:5933-5970` | ① 清 `HP:`→`❤ 120/200`、清 `'💀 BOSS'`→`首领`；② 合并「状态+词缀」首屏卡：温度条仅单行短标、状态改纯图标+数芯片（0°C 隐藏导电废条）、词缀改纯 `[图标+词缀名]` 紧凑胶囊组（彻底移除每条 50 字 `info.desc` 硬铺与 42 字中毒/治疗提示句）；③ 轻触任意状态/词缀芯片弹出 `AlchInfoBubble`（完整毒/火/受疗数值与词缀说明 + `📖 图鉴`） | 抽屉高度内 **0.5 秒扫清敌情**，文字量 **-78%**，全 AAA 对比度 |
| **P0-4** | **#11 & #12 炼金台词条、背包与药剂页瘦身** | `src/ui/rune_launcher.js`, `src/rune_config.js:366`, `index.html:5235` | ① 立即修复 `L1307` 代码键直出（`pyro+2`→中文属性芯片）与 `L1458` 合成钮（`合成 → pyro Lv.2`→中文符文名+宝石点）；② 已激活词条卡删 60 字 `effect_desc` 改单行量化数值+点击弹 `AlchInfoBubble`；词条图鉴级签 `Lv.N` 改宝石点；③ 药剂页砍掉 4 段叠加说明墙，改动态瓶+装药数+状态徽章+`ⓘ` 气泡，修复 `L2598` **2.18:1** 禁用按钮并替换 2 处 `window.confirm()` 为 `openAlchConfirmDialog`；④ 背包去图字冗余与 `text-slate-500` | 消灭线上最刺眼代码键泄漏与 2.18:1 对比度事故；药剂页文字 **-80%** |
| **P0-5** | **#1 战斗顶栏纯中文化与入口收口** | `src/ui_system.js:810-916`, `src/pixel/hud_combat.js:172-369`, `index.html:5066-5134` | ① 立即清剿 `ui_system.js:848-870` 6 处纯英文（`Combat/Clear/Elite/Enemies/Next/no ammo`）与 `index.html:5080` `Boss`；② 顶栏 `R 1/20` 统一为 `[⏳]1/20`（或 `1/20 回合`）；③ 像素顶栏点击皇冠/屏障/碎片改弹 `AlchInfoBubble`（支持 `📖` 直达）；④ 删除死代码 `#settings-panel` 与冗余 `#run-shop-status-dock` | 战斗首屏 **0 英文残留**，顶栏信息可轻触秒查 |
| **P0-6** | **#6 子弹详情气泡底座抽离与 PauseLease 补齐** | `src/ui/bullet_card.js` | ① `openBulletAnatomyModal` 底层气泡渲染切换为调用 `AlchInfoBubble`（保留 `#vbc-anatomy-bubble` 兼容 ID/选择器确保 `validate_v151_anatomy_bubble.mjs` 100% 绿）；② 战斗态打开弹药详情自动持 `PauseLease`；③ `BULLET_ATTR_EXPLAINERS` 图标统一走 `renderGameIcon` | 标杆沉淀为全站唯一 L1 气泡引擎，避免后续重复造轮子 |

---

### 4.3 P1 全面推广施工单（7 项，全游一致性收口）

1. **P1-1（#4 伤害统计图表）**：`src/ui/hud.js::ui_updateDamageStats` 改用 `renderGameIcon` 淘汰 23 枚原始 Emoji 与 `⚡` 碰撞；总览芯片去圆点与中文全名改 `[ICON] 42%` 单行不折；`R2 实时`→`第 2 回合·实时`；柱条点击弹出 `AlchInfoBubble` 展示主弹/散射拆分与 `📖 图鉴`。
2. **P1-2（#5 首领情报横幅）**：清理 `index.html:5040`、`ui_system.js:103-104`、`entities/enemy.js:8722`、`game_phase.js:2674` 中全部 `Round`/`BOSS`/`MINI-BOSS`/`HP`，统一纯中文破绽图标横幅。
3. **P1-3（#7 子弹对比卡片四场景合一）**：淘汰 `src/pixel/dom_cards.js` 与 `ui_system.js:1790-1960` 位图回退卡片，全站替换/试车台/弹药库/熔炉 100% 单源调用 `renderBulletCardHtml` 且强制透传 `{ round: game.round }`（恢复 100 关动态星级校准！）；清理 `plinko_fusion_ui.js` 14 处 + `workshop_hall_ui.js` 2 处 `FEVER/Fever`→`狂热`；`ammo_vault.js` 补 `PauseLease`/`Esc`、清 `9px`、39 字空态缩为 1 行。
4. **P1-4（#8 研磨阶段配方 HUD 与飘字）**：删除 `index.html:5608-5618` 废弃 `#hero-gauge-container`（`AMMO CHARGE`/`SHOTS`）；清理 `render_system.js:855,864`（`SHREDDER`/`BURST`）与 `entities.js:2566,3646`（`Lv2 剑意!`/`+Lv`）；`workshop_regrind_hud.js` 结算卡切换为紧凑 `renderBulletCardHtml` 并压减 39 字长句；清理 `hud.js::ui_renderRecipeCard` 9px 与错色 `反应:`。
5. **P1-5（#13 符文锻铁台提示区）**：`src/ui/rune_anvil_ui.js` 将 `T0~T4` 改为 `初胚 / Ⅰ 22% / Ⅱ 15% / Ⅲ 10% / Ⅳ 6.5%`，燃料副标升至 `10px`，空催化提示缩至 12 字 + `ⓘ`，为阶位轨与元素偏置条挂载 `AlchInfoBubble`。
6. **P1-6（#15 暂停菜单设置与遗物栏）**：`index.html:5814-5918` 改 `CRT 特效`→`复古扫描线`、删副标复读、接入 `openAlchConfirmDialog`；`ui_system.js::ui_renderPauseRelics` 改为 4 列紧凑像素遗物图标格（去多行 `def.desc`），点击任一遗物弹 `AlchInfoBubble`。
7. **P1-7（#16 局末结算 + #17 新手教程与渐进披露）**：
   - `src/ui/game_over.js` 重构为 `100dvh` 固定头底 + 2 页签单区内滚壳，清零全部 `text-[8px]/[9px]`、`text-slate-600/700`、`Boss/Round/R/Lv`，末轮弹药改 `renderBulletCardHtml`，碎片 4 格精简为 2 格转换条 + `ⓘ` 气泡；
   - `src/tutorial_system.js` 改 `Step 1 / 5`→`步骤 1 / 5`、更新第 4 步战斗文案匹配 Ver 15.1 双槽机械导轨+LCD、改像素硬直角 + G3 止泡；`src/ui/progressive_disclosure.js` 纳入 L8 `7350`、硬直角像素风、正文压至 ≤20 字 + `详情 ⓘ` 气泡。

### 4.4 P2 深度收口与死代码退役（5 项）

1. **P2-1（#14 技能升级卡收口）**：彻底删除旧 `#skill-editor-overlay`（`index.html:5700` + `rune_launcher.js:3723-3842`）；`renderAlchSkillCard` `<details>` 改为 `ⓘ` 唤起 `AlchInfoBubble`；清理 `combat_system.js:2390-2863` 9 处 `Lv.N` 与 `primitives.js:171` `SP`。
2. **P2-2（#2 炮台收口）**：彻底退役 `src/ui/emplacement_inspection.js` 与 `src/ui/workshop_trial.js` 两处 `<dialog>`，清理 `render_system.js:988` `DMG`、像素技能栏 `SP` 文字标签与死 DOM `#mobile-combat-dock`。
3. **P2-3（#18 真理之书纯中文化与条目结构化）**：清洗 `src/systems.js` 真理之书内全部 **20 处英文/代码词**（`Boss/SP/Lv.1-3/px`）；修 `L7865` 与 `index.html:5767` 两处 `9px`/3.92:1；将核心机制/敌人词缀/属性百科老条目升级为四段式结构模板（含剧情「前世批注」槽位），并补齐遗物/药剂/结算锚点供 L1 气泡直达。
4. **P2-4（附 B · 试炼场沙盒卫生清理）**：清理 `src/systems.js:5642-6850` 中 `补满 SP`、`Lv.`、`V2`、`opacity: 0.4` 禁用态。
5. **P2-5（全站自动化信息体验门禁 `tests/validate_info_presentation_gate.mjs`）**：落地 7 条硬自动化门禁，纳入每次发版必跑回归。

---

## 五、自动化验收门禁规范（`G-UX-1` ~ `G-UX-7`）

下一轮编码 Swarm 交付时，必须新建并跑通 **`tests/validate_info_presentation_gate.mjs`**（全部 `exit 0`）：

| 门禁编号 | 门禁名称 | 自动化断言口径（零误放） |
|---|---|---|
| **G-UX-1** | **零卡面文字墙** | 遍历渲染后的 18 类界面卡片主面（遗物/商店/敌人抽屉/技能/词条/药剂/暂停遗物/弹药详情）：任意单张卡片默认可见正文元素 **≤ 1 行且 ≤ 16 汉字**（或经 `AlchInfoBubble` 折叠），`vbc-star-rule` 与双份重复预览数 `=== 0` |
| **G-UX-2** | **全站纯中文零英文残留** | 静态 + 运行态扫描全部玩家可见 DOM 文本、Canvas `fillText` 与真理之书条目：黑名单英文/代码词（`Boss`/`SP`/`DoT`/`tick`/`DPS`/`HP:`/`Round `/`New Grind`/`FEVER`/`Step `/`SHREDDER`/`BURST`/`DMG`/`AMMO CHARGE`/`SHOTS`/`CRT`/`AOE`/`Lv.`/`L1`~`L3`/`T0`~`T4`/未翻译属性键 `pyro+`）命中数 **`=== 0`** |
| **G-UX-3** | **`AlchInfoBubble` 避边与闭环** | 在 `375×667` 模拟上左、上右、下左、下右 4 个极端锚点触发 `openAlchInfoBubble`：实测 `left >= 8 && right <= 367 && top >= 8 && bottom <= 659`；验证单实例互斥、再点自关、点空白自关、滚列表自关、`Esc` 优先关气泡且不误关底层弹窗、`📖 图鉴` 正常跃迁至 L7 `6100` 并无损返回 |
| **G-UX-4** | **零 `<10px` 字号与 WCAG AAA** | 全站扫描 CSS 与内联样式：`font-size < 10px` 与 `text-[6-9px]` 命中 **`=== 0`**；全站文本实底对比度 ≥ `7.00:1`（清除 `text-slate-500/600/700`）；所有 `:disabled` / `[aria-disabled="true"]` 满足 `opacity >= 0.85`（推荐 `1`） |
| **G-UX-5** | **全浮层防穿透总闸** | 依次打开全部 L2–L6.5 浮层（含 `#alch-info-bubble` / `#tutorial-card` / `#v12-disclosure-tip-host` / 商店 / 遗物 / 锻铁台 / 暂停）：断言 `hasBlockingOverlayOpen(game) === true`，模拟点击画布敌人坐标断言 `showEnemyInfo` 与战场瞄准触发次数 **`=== 0`** |
| **G-UX-6** | **零整页竖滚与去 Top Layer** | 全部全屏阶段与弹层外壳在 `375×667` 满足 `scrollHeight <= innerHeight + 2`（仅内部 `[data-scroll-region]` 可滚）；除崩溃兜底 `ammo_error_dialog.js` 外，全仓库 `.showModal(` 与 `window.confirm(` 命中 **`=== 0`** |
| **G-UX-7** | **100 关深度星级同源校验** | 替换页、试车台、弹药库、倍率熔炉、弹药详情 5 处传入同一配方且 `game.round = 35`：断言 5 处渲染出的 `data-scoring-depth` 与综合评级 `C/B/A/S` 100% 一致 |
