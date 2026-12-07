# Echo Alchemist — 暗黑炼金实体器械沉浸式 UI（Diegetic UI）统一标准与全游精修蓝图

> **文档编号**：`docs/design/standards/02_diegetic_ui_standard.md`  
> **文档状态**：Ver 15.1+ 全游沉浸式 UI 单一事实源（SSOT） · 下一轮编码 Swarm 施工蓝图  
> **审计基线**：`D:\_project\echo-alchemist-v2-1766564886`（基于 Ver 15.0 + Ver 15.1 实仓全量代码逐行取证，本阶段严格只读代码、零改动 `src/` / `tests/` / `index.html`）  
> **协同标准互锁**：
> - 上游基础宪章：`docs/ui_architecture/00_unified_ui_design_standard.md`（色盘、安全区、Z-Index L0–L9）、`01_playfield_scenes_audit.md`、`02_overlay_flows_audit.md`、`03_ui_icon_component_catalog.md`、`04_rune_forging_anvil_spec.md`
> - 同组专项标准：`docs/design/standards/01_ceremony_staging_standard.md`（独立演出三拍时序与音效节奏）、`docs/design/standards/03_info_presentation_standard.md`（三级渐进信息呈现与去文字墙/气泡规范）
> - **本标准独占职责**：界定全游戏 **实体材质与光照语法**、**数据→炼金仪器映射表**、**物理感交互反馈契约**、**100dvh 固定视口壳铁律**，并完成 **全游 16 大界面沉浸化评级与 P0/P1/P2 落地施工单**。

---

## 0. 执行摘要（Executive Summary）

经对全仓库 `index.html`、`src/ui/kit/*`、`src/pixel/*`、`src/ui/*`、`src/combat/ammo_vault.js`、`src/render_system.js` 及 `src/styles/*` 全量实读，当前 Echo Alchemist 的沉浸式 UI 呈现鲜明的**「核心机关已是工业级标杆、外围页面仍滞留网页表单」两极分裂**：

| 沉浸化评级 | 界面数量 | 占比 | 典型代表 | 核心特征 |
|---|---:|---:|---|---|
| **已达标（标杆，局部微修）** | **4** | 25.0% | 工坊三仪殿大厅、炼金分馏仪、炼金倍率熔炉、符文锻铁砧 | 具备完整暗黑炼金工坊场景画布、真实 2D 物理器械/表盘/炉火、固定左上光照、`100dvh` 零竖滚与低配降级；仅需精修少量外围 DOM 进度条/状态条。 |
| **半机械化（局部割裂）** | **8** | 50.0% | 战斗主界面（顶栏/炮台/SP 栏/抽屉）、研磨钉盘与倾斜控台、试车台、主菜单圣所页、炼金台、弹药库与属性精炼台、古代遗物祭坛、真理之书 | 核心区域已器械化或配有像素房底，但被「赛博青蓝 `#workshop-hud`」「Tailwind 圆角伤害抽屉」「裸文本血条/概率条」「赛博文档站风真理之书」「2+1 换行遗物页」严重拉垮整体沉浸感。 |
| **仍为网页框（严重割裂）** | **4** | 25.0% | 神秘炼金商弹珠店（含局内商店）、局外工坊商店、暂停控制台、局末结算台 | 仍由原生 `<dialog>` + `<details open>` + `<select>` + `<input type="range">` + `window.confirm()` + Tailwind `rounded-xl bg-slate-900/60` 报表卡片构成，是全游最刺眼的“出戏点”。 |
| **合计** | **16** | 100% | 全游戏 16 个核心玩家界面 | 目标：经 P0（6 项）→ P1（6 项）→ P2（5 项）三波改造，实现 **16/16 全面达标、零裸网页表单**。 |

---

## 第一篇 · 全游标杆范例源码解构与沉浸式判据

用户点名的 4 大标杆已在 Ver 15.0 / 15.1 落地为可复用的工程样板。全游后续改造**不得另起炉灶**，必须严格继承以下 4 套经实战验证的范式：

### 1.1 标杆一：战斗沉浸式机械炮台弹匣（Canvas × DOM 无缝耦合范式）
- **源码实证**：`src/pixel/emplacement.js`、`src/pixel/launcher_render.js`、`src/pixel/emplacement_reload.js`、`src/ui/hud.js`
- **核心设计解剖**：
  1. **实体空间归属（1 主膛 + 2 候补）**：`drawBreechWindowAndLcd`（`emplacement.js:375-571`）在八角锻铁承台正中开设琉璃炮膛视窗，使用唯一引擎 `drawCompositeAmmo` 放大渲染 `ammoQueue[0]`，并以固定左上弧形玻璃反光罩锁死世界光照；下方由 `drawTwinBrassFeedRails`（`emplacement.js:288-369`）延伸双股黄铜供弹导轨、活塞卡扣与 4 枚严格齿比反转的 `drawBrassGear`（`emplacement.js:106-161`），向下无缝衔接底部 2 槽机械换弹座（`.cmd-mech-dock`）。
  2. **数据仪器化样板**：`drawSevenSegLcd`（`emplacement.js:167-282`）将枯燥的连射计数改造成黄铜嵌框、深暗翡翠黑曜石底、含未亮鬼影段与换弹暖金脉冲的 **7 段复古液晶数字管**（单发翡翠 `#5eead4`、连射琥珀 `#fde047`、5+ 连射炽白金 `#fef9c3`）。
  3. **260ms 真实机械行程**：`readMechSwapAnim`（`emplacement_reload.js:90-140`）将一次点击分解为 5 条物理通道：齿轮顺/逆时针旋动 `120°`（`gearAngleRad`）→ 活塞卡扣外弹 `pawlOpen`（`0..0.34..0.82`）→ 旧弹沿二次贝塞尔曲线退回下轨（`outProgress`）→ 新弹沿导轨弧线滑入炮膛并过冲回弹（`inProgress`）→ 末段 `0.72..1.0` 四角卡扣爆出暖金锁定环光（`lockFlash`）+ LCD 刷新微闪（`lcdFlash`）。

### 1.2 标杆二：炼金工坊三仪殿 + 三大器械工坊场景 + 神秘炼金商第 4 席位
- **源码实证**：`src/ui/workshop_hall_ui.js`、`src/ui/gacha_ceremony.js:2016`、`src/ui/plinko_fusion_ui.js:803`、`src/ui/rune_anvil_ui.js:900-1450`、`src/ui/merchant_ceremony.js`
- **核心设计解剖**：
  1. **用实体微景取代干瘪文字卡**：`workshop_hall_ui.js` 在 `100dvh` 石拱大厅内为 3 座常驻仪器 + 可选第 4 席位神秘商分别嵌入实时 Canvas 微景窗口（蒸馏曲颈瓶/熔金坩埚/符文铁砧/提灯壁龛），4 席到访自动切 `.is-grid-4` 2×2 紧凑网格，375×667 一屏全显零竖滚。
  2. **三大工坊背景层严格低对比烘托前景**：
     - **分馏蒸馏实验室**（`drawFractionatorWorkshopBackdrop`）：拱形暗石砖墙 + 法兰铜管 + **实时响应摇球转速的复古黄铜气压表** + 气泡蒸馏烧瓶 + 暖金壁灯；
     - **熔铸锻造间**（`drawForgeWorkshopBackdrop`）：烟熏暗红拱膛 + 铆钉青铜排烟罩 + **随 3D 倾台摆动的重型铁链吊钩** + Fever 飙升紫金区的温度气压表 + 炽热炭床与金紫焰舌；
     - **符文铁匠工坊**（`drawAnvilScene`）：深邃石砌跳火炉膛 + 摇曳悬挂链灯 + 夹钳/凿刀壁挂 + 蓝青淬火水槽 + **随塑形与 T1→T4 逐层点亮的地面炼金圆阵**。
  3. **性能纪律**：全部使用 `WeakMap` 渐变缓存（多帧复绘 **0 新增渐变分配**），且 `perfQualityLevel === 'low'` 自动关闭粒子/蒸汽/冷雾/光晕，保留主体石拱与器械轮廓（实测绘制 ops 降幅 **31.4%–86.9%**）。

### 1.3 标杆三：研磨动态 N 槽黄铜接球导轨 → 试车台伸缩炮台无缝接力
- **源码实证**：`src/render_system.js:1660-2060`、`src/ui/bullet_showcase.js:830-1125`
- **核心设计解剖**：
  - 研磨底部 `render_drawGatheringCatcherRail` 根据 `marbleQueue.length` 动态排布 3–5 槽单排或 6+ 槽双排错位古铜弹匣导轨，配有厚实斜漏斗颊板、铆钉端帽与入槽 5 档金属卡环；退场时从 1 号槽升起金光能量柱，与试车台 `bullet_showcase.js` 的动态 N 槽承接甲板、双液压伸缩铜臂、琉璃泵能导流管与双咬合锁爪形成电影级「原地长出炮台」的物理连续性。

### 1.4 标杆四：全站 `100dvh` 固定视口壳铁律（App Shell Law）
- **源码实证**：`src/ui/kit/tokens.css:603-683`（`.alch-viewport-shell` / `.alch-shell-header` / `.alch-shell-tabs` / `.alch-scroll-list` / `.alch-shell-footer` 及全站 17 页面锁死规则）
- **核心原则**：任何页面与全屏浮层都是**一台实体仪器或一间密闭工坊暗室**，绝不允许整页像网页一样上下拉动导致顶栏/底栏滑走；顶栏、页签、核心仪表与底部主操作闸永久钉死在 `100dvh` 视口边界内，**仅明确的内部物品/条目/设置列表容器允许单轴竖滚**。

### 1.5 全游沉浸式四项黄金判据（Diegetic Litmus Test）
任何界面、卡片、弹窗在上线前必须通过以下 4 问；只要有任一题回答「否」，即为**不合格**：
1. **载体归属感**：它看起来是「黑曜石/锻铁/黄铜/琉璃/石板」构成的工坊器物，还是漂浮在黑底上的网页 `<div>`？
2. **光照一致性**：它的高光与投影是否严格遵守**左上 135° 受光、右下 +45° 投影、0px 硬像素直角**（仅球体/表盘/宝石点豁免）？
3. **数据仪器化**：它的数值是否由实体仪器（7 段 LCD、液位管、表盘、嵌晶匣、刻度尺、宝石点）承载，而非裸 `span` 文本或扁平 `div` 进度条？
4. **物理反馈感**：点击、切换、投料、购买、报错时，是否有对应的机械行程（按压下沉、卡扣锁定、齿轮旋动、液面晃动、指针跳动、炼金音效）？

---

## 第二篇 · 《暗黑炼金实体器械沉浸式 UI 标准》

### 2.1 五类实体载体材质与全局光照语法

全游戏 Canvas 与 DOM 界面只允许使用以下 **5 类暗黑炼金实体载体**。所有色值严格取自 `src/pixel/palette.js` 与 `src/ui/kit/tokens.css` 单一事实源：

| 载体编号 | 实体载体名称 | 核心色阶（`palette.js` / `tokens.css`） | Canvas 2D 工艺配方 | DOM CSS 工艺配方 | 允许承载的功能角色 |
|---|---|---|---|---|---|
| **M1** | **锻造黄铜机壳**（Forged Brass Casing） | `RAMPS.brass`: `#2c1a0a → #7a4e14 → #d29c2a → #efc75a → #fde9a6`<br>`--ea-brass-*` | 外 1px `INK (#07060c)` 描边 + 左上 `B[5]/B[6]` 亮棱 + 右下 `B[1]` 暗棱 + 角部 2×2/3×3 铆钉（`materials.js::rivet` / `brassBar`） | `border: 2px solid #d4a644; box-shadow: inset 1px 1px 0 #fde9a6, inset -2px -2px 0 #544326, 0 2px 0 #07060c; border-radius: 0 !important;` | **唯一主交互提示与活动焦点**：主 CTA（每屏≤1）、当前选中框、机械导轨、炮台/表壳、拨杆手柄、书扣 |
| **M2** | **黑曜石嵌槽**（Obsidian Recessed Well） | `VOID #0c0b14`、`--ea-well #0a0d12`、`--ea-well-orb #0d1320`、`RAMPS.slate[0..2]` | 内凹反光法则：**上棱+左棱** `INK` 深影，**下棱+右棱** `S[2]/S[3]` 微弱石材反光（`hud_kit.js::insetWell` / `materials.js::socket`） | `background: #0a0d12; border: 2px solid #2b3342; box-shadow: inset 2px 2px 0 #07060c, inset -1px -1px 0 #293142;` | 弹珠凹井、3×3 符文石槽、空槽占位、进度管凹槽、列表滚动腔、仪器表盘底腔 |
| **M3** | **琉璃管 / 烧瓶液面**（Alchemical Glass Tube & Meniscus） | 管底 `#080a10`、铜箍 `#6e5529`/`#a6823c`、液色取语义 `RAMPS`、反光带 `rgba(240,248,255,0.18)` | 上下端黄铜抱箍 + 内暗影 + 液面顶部 `1.5–2px` 亮弯月高光（Meniscus）+ 管壁左侧 `2px` 固定竖向硬像素高光条（禁用 CSS `blur`）；中/高配含 ≤3 颗慢升微气泡 | 嵌于 M2 凹槽内，左右/上下配 `3px` 黄铜端箍（`::before`/`::after`），液柱叠加 `linear-gradient(180deg, rgba(255,255,255,0.28) 0 2px, transparent 2px)` 与右侧 1px 弯月亮沿 | SP 充能管、熔炉 Fever 双通道汞柱、锻铁炉温/塑形管、敌人温度计、音量滑阀液槽、配比滴定管 |
| **M4** | **7 段暗绿 / 琥珀液晶数字管 LCD**（Retro 7-Seg Alchemical LCD） | 外铜框 `#7a4e14`、玻璃底 `#051011`、未亮鬼影 `rgba(94,234,212,0.10)`、常态亮段 `#5eead4`、高倍/警告 `#fde047` / `#fef9c3`、空态 `#475569` | 直接复用 `emplacement.js::drawSevenSegLcd`（7 段真值表 + 未亮鬼影段 + 顶部 1px 玻璃反光 + 刷新瞬闪 `flash`） | 封装统一 `.alch-lcd`（等宽 `tabular-nums` 或内联 SVG 7 段管、`background:#051011`、`border:2px solid #7a4e14`、`box-shadow: inset 1px 1px 0 #020608, inset 0 1px 0 rgba(255,255,255,0.06)`、微扫描暗纹） | 连射总发数（`×1`/`×3`）、试车台弹序（`01/03`）、回合/波次读数、DPS/总伤瞬读屏、碎片/价格机械计数器 |
| **M5** | **雕纹石板与铆钉**（Carved Slate Plate & Rivets） | `RAMPS.slate[1..4]`（`#141923` / `#181d25` / `#232a34` / `#3c4657`）、`--ea-iron-*` | `hud_kit.js::stonePanel` + 切角/石纹/裂纹（`materials.js::shadeStone`, `crack`）+ 四角 `3×3` 黄铜铆钉（大面板） | `background: #141923; border: 2px solid #3c4657; box-shadow: inset 1px 1px 0 #293142, inset -2px -2px 0 #07060c, 2px 2px 0 #07060c;` 大壳四角通过 `::before`/`::after` 或 SVG 角扣呈现黄铜铆钉 | 弹窗主壳、次级操作按钮、信息石板、商摊货架、真理之书页板、暂停面板底板、遗物详览石碑 |

#### 全局唯一光照与几何红线（不可违背）
1. **唯一世界光源**：固定位于世界坐标系**左上角 135°**（`vec(-0.707, -0.707)`）；所有凸件左上棱亮、右下棱暗；所有凹槽左上内暗、右下内微反光；所有外部阶梯投影落向右下方（`blur-radius: 0`）。
2. **圆球与表盘锁光铁律**：弹珠滚动、摇球釜翻滚、分馏轮旋转、指针摆动时，**外镜面高光与暗部月牙永远锁死在世界坐标左上/右下**，严禁随 `rollAngle` 或组件旋转。
3. **像素硬直角与圆角白名单**：全站 UI 控件统一 `border-radius: 0 !important`。仅**物理圆形实体**豁免：弹珠/圆井、圆形气压表/星盘表盘、圆形铆钉、水准气泡、宝石指示点。
4. **反模式绝对黑名单（审查一票否决）**：
   - ❌ 禁止 Tailwind 塑料圆角卡片（`rounded-lg/xl/2xl/full`、`bg-slate-900/60`、`border-slate-700/50`、`backdrop-blur-*`）；
   - ❌ 禁止赛博青蓝/霓虹紫塑料皮肤（`#67e8f9` 边框的 `#workshop-hud`、`rgba(168,85,247,0.4)` 的 `#run-shop-overlay`、`text-cyan-400 drop-shadow` 的 `#phase-truth-book`）；
   - ❌ 禁止裸浏览器系统控件（未封装的 `<dialog>.showModal()` Top Layer、原生 `<select>`、原生 `<input type="range">`、系统 `window.confirm()`、蓝色/紫色下划线文字链接 `underline`）；
   - ❌ 禁止无框扁平 HTML 进度条（必须装入 M2 黑曜石凹槽 + M3 琉璃铜箍管或刻度槽）；
   - ❌ 禁止禁用态 `opacity < 0.85`（全站禁用态保持 `opacity: 1 !important`，使用虚线暗铁框 `#4a576c` + 高对比文字 `#d4dae0` ≥ 12:1 + 明确短原因）。

---

### 2.2 全站数据仪器化映射表（Canonical Data-to-Instrument Mapping）

禁止在玩家主交互界面中直接抛出裸数字或扁平彩条。全游戏 12 类核心数据必须映射到以下实体仪器：

| # | 游戏数据项 | 现状反模式（严禁再犯） | 标准实体炼金仪器 | 材质组合 | 动态与状态编码 | 权威落点（Canvas / DOM） |
|---|---|---|---|---|---|---|
| **I-01** | **单发连射次数**（`1 + extraMulticast`） | 塑料橙圆标 `x3` / 小字 `×3连` | **7 段复古液晶数字管 LCD**（`×1` / `×3` / `03`） | M1 + M4 | 单发翡翠 `#5eead4`；连射琥珀 `#fde047`；5+ 连射白金 `#fef9c3`；空膛 `--` 暗灰；换弹瞬闪 `lcdFlash` | Canvas `emplacement.js::drawSevenSegLcd`；DOM `.cmd-lcd-counter` / `.alch-lcd`（战斗底栏、试车台） |
| **I-02** | **SP 技能点数与充能进度** | 英文 `'SP'` 干字 + 4px 扁平线 `bar()` | **竖/横置琉璃魔晶充能管 + 嵌槽魔晶座** | M1 + M2 + M3 | 底座嵌 `cap` 枚菱形魔晶槽（实心亮青 `#3ec6cc` / 空槽黑曜石）；旁/下配双铜箍琉璃管，液位涨满瞬间管壁亮金脉冲并向魔晶槽注入 1 颗晶点 | `src/pixel/hud_combat.js::drawSkillPanel`（像素画布）；`src/ui/kit/instruments.js::renderGlassGauge` |
| **I-03** | **波次进度 / 首领倒计时** | 顶栏干字 `R2/20 👑3` | **黄铜星盘刻尺 + 首领预警表盘** | M1 + M2 + M5 | 回合以黄铜微刻标 `R02/20` 呈现；首领倒计时为微型黄铜圆盘（剩 3/2/1 回合指针逐格逼近血红刻区，≤1 回合红铜脉冲 + 旁嵌 2 枚 7×7 破绽晶石图标） | `hud_combat.js::drawTopBar`；`workshop_hall_ui.js` 顶栏 `.awh-boss-strip` |
| **I-04** | **局内碎片 / 局外符文碎片与炼金精华** | 紫色毛玻璃 `rounded-full` 胶囊 / 裸数字 | **黄铜嵌晶匣 / 碎晶囊**（带碎晶飞入机械吞纳脉冲） | M1 + M2 + M4 | 左嵌多面晶石实体图标、右嵌内凹 LCD/蚀刻读数；收入碎晶时匣口铜框亮金扩张 `420ms` 并弹 `+N`；局内（炽橙碎晶）与局外（秘紫符晶）外形与底色严格区分 | `hud_combat.js::drawTopBar`（`pulseRunFragmentPouch`）；`#phase-meta` / `#phase-shop` / `#phase-rune-launcher` / `#rune-anvil-forge-overlay` 顶栏 |
| **I-05** | **敌人血量 / 护盾 / 玩家防线屏障** | 试车台裸绿红矩形条；抽屉纯文本 HP | **雕纹铁框血槽 + 实体蚀刻损毁 + 符文铁盾铭牌** | M2 + M5 + M3 | 战场敌人保留 `enemy_vitality.js::livingPlate` 24 档实体蚀刻；Boss/试车靶/抽屉 HP 一律采用「2px 锻铁铆钉槽 + 分段刻线血柱 + 冰蓝护盾外包层」；玩家屏障在顶栏用「嵌蓝晶铁盾铭牌」与防线符文链联动 | `enemy_vitality.js`、`bullet_showcase.js:1175`、`hud_combat.js:244`、`#info-drawer` |
| **I-06** | **Fever 狂热值 / 锻铁塑形炉温** | 扁平 CSS `pf-fever-track` / 1px 灰框矩形条 | **双通道炉温汞柱琉璃管 + 指针气压表** | M1 + M3 | 持久层为炽金液柱、临时衰减层为紫金斜纹气泡液层，外包 10 等分铜箍刻度；满格进入 Fever 时汞柱沸腾 + 两侧黄铜气压表针飙入紫金红区震颤 | `plinko_fusion_ui.js`（`.pf-fever-meter` + `drawForgeThermoGauge`）；`rune_anvil_ui.js`（Stage 1 塑形炉温管） |
| **I-07** | **倾台重力偏转角（研磨 / 熔炉）** | `render_system.js::drawTiltIndicator` 霓虹塑料滑条 | **黄铜框架水准气泡仪（Brass Spirit Level）** | M1 + M3 | 左右锻铁压把 + 中央翡翠/琥珀液体琉璃管 + 随倾角反向滑动的**反光水准气泡** + 中心双铜准星刻线；超出倾角阈值气泡转琥珀/炽橙 | `render_system.js::drawTiltIndicator`（研磨下落态）；`plinko_fusion_ui.js`（`.pf-tilt-dock`） |
| **I-08** | **超凡淬火成功率 & 垫刀保底** | `.rf-prob-bar` 普通网页进度条 | **180° 临界共振黄铜气压弧盘** | M1 + M2 + M3 | 半圆黑曜石表盘刻 0%–100%（红裂区/琥珀区/翡翠区/金满区），垫刀加成以金色扇形增幅带叠加，铜指针微颤指示当前成功率；首炼券时表盘锁入 `100%` 翡翠锁定槽 | `src/combat/ammo_vault.js::renderRefinementWorkspaceHtml` |
| **I-09** | **符文与技能阶位（Lv.1–3）** | `"L1"` / `"Lv.1"` / `Lv.2` 硬贴文字 | **零文字 4 档稀有度金属框 + 1–3 颗微光菱形宝石点** | M1 + M2 | 1 颗居中 / 2 颗对称 / 3 颗中凸冠冕式宝石点；稀有度由黑曜石/冷钢/紫晶/鎏金四角铆钉框表达 | `src/ui/kit/primitives.js`（`renderAlchRuneTile` / `renderLevelPipsHtml`）、`rune_anvil_ui.js`、`rune_launcher.js` |
| **I-10** | **敌人温度（-100°C ~ +100°C）** | `#info-drawer` 塑料 `rounded-full` 居中橙条 | **双向冰火炼金温度计（双向琉璃汞管）** | M1 + M3 | 中央 0°C 铜环分界，左侧 `-100°C` 寒冰青晶刻度（冻结阈值标冰晶钉），右侧 `+100°C` 烈焰橙红刻度（34°C/100°C 双铜箍警戒线） | `#info-drawer`（`index.html:5931`、`src/ui/enemy_status_details.js`） |
| **I-11** | **开关与音量调节（暂停设置）** | 原生 `<input type="range">` + 扁平胶囊「开启/关闭」 | **黄铜机械拨杆开关 + 铜轨滑阀刻度槽** | M1 + M2 + M5 | 开关为二态黄铜闸刀/拨杆（拨向右亮琥珀指示灯、向左暗铁锁定）；音量槽为带 10 格铜刻线的黑曜石滑槽 + 菱形黄铜拉钮（自定义 CSS/Pointer，禁原生蓝滑块） | `#phase-pause`（`index.html:5985-6037`、`src/ui_system.js`） |
| **I-12** | **单局回合历程 & 伤害归因占比** | Tailwind 圆点时间轴 + `rounded-full` 堆叠条 | **黄铜星轨里程刻度盘 & 蚀刻元素比例管** | M1 + M2 + M3 | 每回合为嵌在铜轨上的黑曜石星铆，小/大首领为带铜冠/血印的雕纹徽章，失守/通关节点插火漆封蜡印；伤害占比装入带铜箍的琉璃分段管 + 顶部 7 段 LCD 总伤/秒伤屏 | `src/ui/game_over.js`、`src/ui/hud.js::ui_updateDamageStats` |

---

### 2.3 交互物理感契约（Tactile Physics Contract）

在暗黑炼金器械世界中，**没有任何一次操作可以「静默瞬间跳变」**。每类交互必须具备清晰的物理行程、视觉形变、炼金声效（走 `src/audio.js`）与低配降级兜底：

| 交互动作 | 物理机械意象 | 视觉位移与动画规范 | 时长与缓动 | 协同音效（`src/audio.js`） | 低配 / `reduced-motion` 降级 |
|---|---|---|---|---|---|
| **常规按钮按下**（主 CTA / 次按钮） | 锻铁压键入座 | `:active` 实体下沉 `translateY(2px)`，外底影由 `0 2px 0` 压扁为 `0 1px 0`，左上亮棱反转为内凹暗棱 | `80ms ease-out` | `playUiClick('tap' / 'confirm')` | 保留 `1px` 位移或边框亮金切色，关过渡阴影 |
| **弹匣机械换弹**（战斗候补槽点击） | 齿轮驱动双导轨滑移 + 卡扣咬合 | 齿轮旋 `120°` + 活塞卡扣外张 + 旧弹退回/新弹沿贝塞尔导轨入膛 + 末段暖金锁定环光 + LCD 刷新闪白 | `260ms`（`easeOutCubic` / `easeInOutCubic`） | `playCatchSlotLatch` + 黄铜棘轮轻响 | 直接切换状态 + 保留 `120ms` 金框确认脉冲 |
| **开关拨动 / Tab 切换**（暂停设置 / 炼金台 / 商店） | 黄铜拨杆卡入棘齿 / 滑板锁位 | 拨杆滑块位移 `14px` 伴随 `1.06×` 过冲回落，激活指示灯亮暖金；Tab 激活态底部亮出 `3px` 嵌铜导条 | `140ms cubic-bezier(.2,.9,.3,1.15)` | 轻脆机械咔嗒（`playUiClick('select')`） | 瞬时切位，保留高对比铜框 |
| **投料 / 镶嵌 / 购买**（符文入阵 / 熔炉加珠 / 商店买物） | 器物落入嵌槽锁定 | 物料 `scale(1.12→1.0)` 压入 M2 凹槽 + 四角铜钉闪金 `180ms` + 关联铜导槽/储晶匣数字跳动脉冲 | `180–240ms` | 锻铁落槽 / 碎晶清响 | 跳过缩放过冲，保留槽框金闪 |
| **压榨 / 锻打 / 淬火触发**（铁砧挥锤 / 熔炉开闸 / 淬火执行） | 重锤砸砧 / 释放高压阀门 | 击发瞬帧微震屏（`2–5px`, `120–180ms`）+ 气压表针急摆 + 液面晃动/火花迸射；防误双击锁 `240ms` | `180–360ms` | 铁锤撞砧 / 蒸汽泄压 / 淬火嘶鸣 | 关闭屏幕抖动与浮尘火星，保留表针到位与色环爆闪 |
| **长按检视**（全站 380ms 长按弹珠/器物） | 蓄能卡尺扫满弹开解剖匣 | 槽位微缩 `scale(0.97)` + 顶部 `2.5px` 鎏金蓄能条 `380ms linear` 扫满 → 触发金框闪光 + `650ms` click 抑制窗 | `380ms linear` + `260ms` 触发闪 | `playUiClick('confirm')` | 保留线性金条，跳过 `scale` 缩放 |
| **无效操作 / 禁用点击**（碎片不足 / 敌方回合） | 机械闸门卡死阻滞 | 控件保持 `opacity: 1` 虚线暗铁态；点击时微幅水平阻滞抖动（`±3px`, `140ms`）+ L8 Toast 短原因 | `140ms` 2 周期阻尼 | 低沉闷铁卡顿音 | 无抖动，仅弹 L8 Toast 与亮红欠额数字 |

---

### 2.4 全站 `100dvh` 固定视口壳铁律（App-Shell Hard Rules）

继承并强化 Ver 15.1 已落地的 `src/ui/kit/tokens.css:609-683` 与 `tests/validate_v151_ui_shell_noscroll.mjs`：
1. **外框铁律**：全部 16 个界面及全部 L2–L7 全屏浮层根节点**必须**挂载 `.alch-viewport-shell`（或等效 `height: 100%; max-height: 100dvh; overflow: hidden !important; display: flex; flex-direction: column; overscroll-behavior: none;`）。
2. **三段定死结构**：
   - `Header / Tabs`（`.alch-shell-header` / `.alch-shell-tabs`）：`flex: 0 0 auto`，实底不透字，永不随内容滚动；
   - `Stage / List`（主器械舞台或 `.alch-scroll-list`）：`flex: 1 1 0; min-height: 0;`——器械画布类页面 `overflow: hidden` 零滚动；物品/条目/设置列表类页面**有且仅有唯一一个内部 `.alch-scroll-list`** 允许 `overflow-y: auto; overscroll-behavior: contain;`；
   - `Footer CTA`（`.alch-shell-footer`）：`flex: 0 0 auto`，主操作闸永久锚定视口底部（含 `env(safe-area-inset-bottom)`），**严禁把操作按钮塞进可滚动内容末尾**（点名整改：`#phase-gameover`、`#run-shop-overlay`、`#phase-shop`）。
3. **防穿透与防裁切双锁**：所有非主战场浮层必须具备 G3 六事件止泡、纳入 `hasBlockingOverlayOpen()` 拦截表，并在非 PC 窄屏挂载于 `document.body` 顶层（杜绝 `#game-container` `overflow: hidden` 造成左右黑边裁切）。
4. **桌面宽屏协调（`body.pc-mode`, `>1024px`）**：严禁将 `480px` 窄页直接扔在 `1440×900` 纯黑虚空中；元界面与全屏机关在 PC 端应展示工坊大气底景或扩展为 `760–960px` 居中双栏黄铜台面（左侧主舞台/货架、右侧常驻器物检视/操作闸），同时保持 `height: min(92dvh, 660px); overflow: hidden`。

---

## 第三篇 · 全游戏 16 大界面沉浸化遍历审计与改造矩阵

### 3.1 16 界面沉浸化评级总览表

> 评分口径（每维 1–5 分，总分 25）：**材质**（5 类实体载体符合度）、**光照**（左上 135°/0px 硬角/无塑料blur）、**仪器**（数据仪器化覆盖率）、**物理**（点击/切换物理行程与声画反馈）、**壳体**（`100dvh` 固定壳与零遮挡）。  
> 评级标准：`≥20 分` = **已达标（标杆）**；`12–19 分` = **半机械化**；`≤11 分` = **仍为网页框**。

| # | 界面名称 | 核心源码位置 | 材质 | 光照 | 仪器 | 物理 | 壳体 | 总分 | 沉浸化评级 | 改造优先级 |
|---|---|---|---:|---:|---:|---:|---:|---:|---|---|
| 1 | **主菜单圣所页** (`#phase-meta`) | `index.html:5238-5318`, `pixel_workshop.css`, `ui_system.js:2639` | 3 | 3 | 2 | 2 | 4 | **14** | 🟡 半机械化 | **P0-6** |
| 2 | **工坊三仪殿大厅** | `src/ui/workshop_hall_ui.js` | 5 | 5 | 4 | 4 | 5 | **23** | 🟢 已达标（标杆） | P2-1 |
| 3 | **炼金分馏仪** | `src/ui/gacha_ceremony.js` | 5 | 5 | 4 | 5 | 5 | **24** | 🟢 已达标（标杆） | P2-2 |
| 4 | **研磨钉盘与倾斜控台** | `render_system.js`, `workshop_hud.js`, `workshop_regrind_hud.js`, `workshop_flow.css` | 3 | 3 | 3 | 3 | 3 | **15** | 🟡 半机械化 | **P0-3** |
| 5 | **试车台** | `src/ui/bullet_showcase.js`, `plinko_fusion.css:1530-1660` | 4 | 4 | 3 | 4 | 4 | **19** | 🟡 半机械化 | **P1-1** |
| 6 | **战斗主战场与顶栏/炮台/SP 栏** | `emplacement.js`, `launcher_render.js`, `hud_combat.js`, `hud.js`, `#info-drawer` | 4 | 4 | 4 | 4 | 3 | **19** | 🟡 半机械化（两极分裂） | **P0-1** |
| 7 | **炼金倍率熔炉** | `src/ui/plinko_fusion_ui.js`, `plinko_fusion.css:4212-4413` | 5 | 4 | 4 | 5 | 5 | **23** | 🟢 已达标（标杆） | P1-5 |
| 8 | **符文锻铁砧** | `src/ui/rune_anvil_ui.js` | 5 | 5 | 4 | 5 | 5 | **24** | 🟢 已达标（标杆） | P2-3 |
| 9 | **炼金台（3×3 符文阵/仓库/药剂/词条）** | `index.html:5320-5602`, `src/ui/rune_launcher.js`, `pixel_rooms.css` | 3 | 3 | 3 | 2 | 4 | **15** | 🟡 半机械化 | **P0-4** |
| 10 | **弹药库与属性精炼台** | `src/combat/ammo_vault.js`, `plinko_fusion.css` | 4 | 4 | 2 | 2 | 4 | **16** | 🟡 半机械化 | **P1-2** |
| 11 | **神秘炼金商弹珠店（含局内商店）** | `marble_shop.js`, `marble_shop.css`, `run_shop.js`, `merchant_ceremony.js` | 2 | 2 | 1 | 2 | 2 | **9** | 🔴 仍为网页框 | **P0-2** |
| 12 | **局外工坊商店** (`#phase-shop`) | `index.html:5605-5633`, `src/ui/shop.js:883-1156` | 2 | 2 | 2 | 2 | 3 | **11** | 🔴 仍为网页框 | **P1-3** |
| 13 | **古代遗物祭坛** (`#phase-relic`) | `index.html:5886-5903`, `src/ui/shop.js:240-415`, `pixel_theme.css:959-1016` | 3 | 3 | 2 | 2 | 3 | **13** | 🟡 半机械化 | **P1-4** |
| 14 | **真理之书** (`#phase-truth-book`) | `index.html:5813-5884`, `pixel_theme.css:600-800`, `src/systems.js` | 2 | 2 | 3 | 3 | 5 | **15** | 🟡 半机械化 | **P1-6** |
| 15 | **暂停控制台** (`#phase-pause`) | `index.html:5959-6063`, `src/ui_system.js:2940-3160` | 2 | 2 | 1 | 1 | 4 | **10** | 🔴 仍为网页框 | **P0-6** |
| 16 | **局末结算台** (`#phase-gameover`) | `index.html:5905-5909`, `src/ui/game_over.js` | 1 | 1 | 1 | 1 | 2 | **6** | 🔴 仍为网页框 | **P0-5** |

---

### 3.2 16 大界面逐一深度取证与器械化改造蓝图

#### 界面 1 · 主菜单圣所页（`#phase-meta`） — 🟡 半机械化（14/25 · P0-6）
- **现有沉浸基础**：`pixel_workshop.css:2-6` 铺设了 `workshop.png` 暗黑像素工坊背景；`tokens.css:668` 已锁定 `100dvh overflow: hidden`。
- **严厉挑出的割裂点**：
  1. `index.html:5240-5250` 残留 Tailwind 紫色/琥珀弥散光晕（`blur-[100px]` / `blur-[80px]`）及 `rounded-full backdrop-blur-md` 局外碎片塑料胶囊；
  2. `index.html:5267-5311` 所有按钮带 `rounded-xl` / `rounded-full` 网页悬浮样式；而 `pixel_workshop.css:35-105` 又强行将其覆写为冷暗青色 `#153236` / `#15232b` + 细褐边 `#736747`，与全站黑曜石+锻铁+鎏金（`#d4a644`）色系脱节；
  3. `index.html:5315-5317` 硬编码过时 `版本 13.1` 且在像素模式被 `pixel_workshop.css:105` 粗暴 `display: none` 藏掉；
  4. `src/ui_system.js:2639` 覆盖存档仍直接弹出浏览器原生 `window.confirm()` 白框；桌面 1440×900 两侧裸露 960px 死黑空洞。
- **器械化改造方案**：
  - **顶部储晶匣**：将右上碎片胶囊改造为「黄铜铆钉局外符晶匣」（M1+M2+M4），配紫晶棱镜图标 + 内凹蚀刻数字；
  - **工坊门环主闸**：主标题下方以 M5 雕纹石铭牌承载副标与动态版本号（读自 `CONFIG.version`）；「继续炼金 / 开始炼成」改造成锻造古铜主闸钮（`alch-btn is-primary is-lg` + 四角铜铆钉 + 按下 2px 行程 + 门闩咔嗒音效），有存档时次按钮退为 M5 锻铁板件；
  - **三枚锻铁工坊铭牌**：「工坊商店（带可购红铜灯点）/ 真理之书 / 试炼场」装入统一锻铁铆钉槽，废除 `rounded-full` 圆形浅灰底；
  - **自定义暗黑二次确认锁栓**（L5 `4200`）彻底替代 `window.confirm()`；桌面端全视口铺暗化工坊石壁底景 + 居中 `520px` 古铜框舞台。
- **涉及文件与函数**：`index.html`（`#phase-meta`）、`src/styles/pixel_workshop.css`、`src/ui_system.js`（`meta_startRun` 确认框、`ui_showConfirmModal` 新增）。
- **低配降级**：关闭门环微光呼吸与工坊尘埃粒子，保留静态 `workshop.png` + 硬边古铜框。
- **视觉验收标准**：0 个 `rounded-full/xl`、0 个 `#153236` 暗青漂移钮、0 次 `window.confirm` 调用、375×667 与 1440×900 零整页竖滚且版本铭牌读数准确。

---

#### 界面 2 · 工坊三仪殿大厅（`#normal-workshop-dispatch-overlay`） — 🟢 已达标（标杆，23/25 · P2-1）
- **现有沉浸基础**：`src/ui/workshop_hall_ui.js` 已是标杆——石拱大厅画布 + 摇曳悬链提灯 + 3+1 实时 Canvas 器械微景 + 2×2 4 席自适应 + 零竖滚 + RAF 零泄漏。
- **严厉挑出的微瑕**：
  1. `.awh-boss-strip`（`workshop_hall_ui.js:173-193`）是单行暗紫红文本条，缺少微型黄铜预警表盘/破绽图标实体感；
  2. `.awh-card-badge`（`line 381`）`font-size: 9.5px` 略低于全站 `10px` 字号地板；
  3. `.awh-footer`（`line 441`）仅平铺灰铁条，弹药库按钮缺少当前主膛弹微缩圆井或机械计数窗。
- **器械化精修方案**：将 `.awh-boss-strip` 升级为「左黄铜预警灯 + 中首领名 + 右双 7×7 破绽晶石槽」；`.awh-card-badge` 提至 `10px`；底栏弹药库钮左嵌微型弹匣 3 点状态灯。
- **涉及文件与函数**：`src/ui/workshop_hall_ui.js`（`ensureWorkshopHallStyles`, `showAlchemistWorkshopHall`）。
- **低配降级**：沿用现有 `perfQualityLevel==='low'` 跳过暖金尘埃与提灯光晕（已验证）。
- **视觉验收标准**：全字号 ≥ 10px、4 席 375×667 零裁切零竖滚、微景卸载后 `rAF` 句柄为 0。

---

#### 界面 3 · 炼金分馏仪（`#gacha-draw-overlay`） — 🟢 已达标（标杆，24/25 · P2-2）
- **现有沉浸基础**：`gacha_ceremony.js::drawFractionatorWorkshopBackdrop` + 三段纯物理黄铜/琉璃机械（摇球釜/十二曜分馏轮/秘银裁定盘 + 黄金密道 + 出货口距离感应发光），全站机械质感天花板。
- **严厉挑出的微瑕**：
  1. DOM `.gacha-phase-bar`（`gacha_ceremony.js:3587-3591`）的 3 个 `.gacha-phase-pill` 仍偏普通网页步骤胶囊，且与紧接其下的 `.gacha-subtitle` 存在双行信息重复；
  2. 慢动作特写横幅（`gacha_ceremony.js:5075`）残留英文 `· SLOW-MO`；
  3. 析出托盘空态（`lines 3598-3601`）仅显示一段文字，未绘制 3–5 格内凹黑曜石空弹槽；底栏主钮在摇球阶段仍为纯文本倒计时，缺阀位锁定图标。
- **器械化精修方案**：把 `.gacha-phase-bar` 改造成 3 盏「黄铜指示琉璃灯管 + 7 段微计数器」（取消冗余 `.gacha-subtitle` 省出 20px 给物理舞台）；清零 `SLOW-MO` 改纯中文 `· 炼金缓时`；析出托盘空态显示黑曜石凹井待接槽。
- **涉及文件与函数**：`src/ui/gacha_ceremony.js`（`openGachaDrawCeremony`, `updateStageBar`, `drawArcadeMachine`）、`src/styles/plinko_fusion.css`。
- **低配降级**：已具备 `perfQualityLevel==='low'` 降幅 86.9%，同步关闭灯管闪烁动画。
- **视觉验收标准**：顶部省出 ≥18px 舞台空间、零英文残留、出货物理 200 局 0 卡珠零回归。

---

#### 界面 4 · 研磨钉盘与倾斜控台（`#phase-gathering`） — 🟡 半机械化（15/25 · P0-3）
- **现有沉浸基础**：`render_system.js::render_drawGatheringCatcherRail`（Lines 1795-2100）的动态 N 槽黄铜接球导轨与斜漏斗已是标杆级机械；`world_render.js::buildGatheringBg` 已配冷灰暗石钉盘底板。
- **严厉挑出的割裂点**：
  1. **赛博青蓝 `#workshop-hud` 严重跳戏与遮挡**（`src/styles/workshop_flow.css:3-32`, `src/ui/workshop_hud.js:883-911`）：采用 `--ws-cyan: #67e8f9`、`rgba(17, 38, 55, 0.98)` 科幻蓝渐变、亮青 `workshop-kicker` 与 `max-height: min(52dvh, 350px)`，既破坏暗黑炼金统一美学，又在 `ready` 态直接压住底部黄铜接球导轨；内含 `<details class="workshop-explainer">成品怎么来</details>`（`workshop_hud.js:838-842`）纯网页折叠说明书；
  2. **塑料感倾台仪且下落态不可见**（`src/render_system.js:1531-1617`）：`drawTiltIndicator` 使用 `roundRect`、`rgba(15,23,42,0.7)`、`shadowBlur=12` 青→红霓虹球，且在 `phase_gathering_update` 中未挂载为实体可控水平仪，玩家下落时缺乏明确倾台把手；
  3. **旧 DOM 英文能量条幽灵冲突**（`index.html:5706-5729`, `workshop_flow.css:72-80`）：`#hero-gauge-container` 含英文 `AMMO CHARGE / SHOTS` 与 `rounded-full backdrop-blur-md` 塑料胶囊，且选择器权重压过 `pixel_theme.css:92` 导致复活叠压接球轨；
  4. **外部 60px 飞行条挤缩舞台**（`workshop_flow.css:726-749`, `workshop_regrind_hud.js:241-280`）：移动端把 375×667 压小为 341×607。
- **器械化改造方案**：
  - **统一锻铁黄铜操作坞（Band 4 锁死 `108px`）**：彻底清洗 `workshop_flow.css` 的 `--ws-*` 青蓝体系，接入 `tokens.css` 的 M5 锻铁板 + M1 古铜主 CTA；首行放 3–N 枚嵌入式实效原料弹珠圆井（直接复用统一弹珠渲染，删三层重复标题与 `<details>` 文本墙）；次行放 `48px` 古铜「投下 N 枚」闸钮 + 锻铁「编辑/商店」小扳手键；
  - **实体黄铜水准气泡倾台控台（`launched` 态收折至 `56px`）**：下落时 `#workshop-hud` 收折为实体「左/右锻铁倾台压把 + 中央琉璃黄铜水准气泡仪（`I-07`）」，重构 `drawTiltIndicator` 为暗黑黄铜刻度管 + 反光气泡，手指拖拽即见气泡反向滑移与钉盘微倾；
  - **彻底退场 `#hero-gauge-container` 与外置 `#workshop-flight-bar`**：倍速/暂停/跳过统一内嵌至研磨台 Band 1 `40px` 暗石顶栏。
- **涉及文件与函数**：`src/styles/workshop_flow.css`、`src/ui/workshop_hud.js`（`workshop_renderHud`）、`src/ui/workshop_regrind_hud.js`、`src/render_system.js`（`drawTiltIndicator`）、`src/pixel/hud_combat.js`、`index.html`（清理 `#hero-gauge-container` 冲突）。
- **低配降级**：水准管关闭液面波纹与阴影晕染，保留硬边铜框 + 实心气泡滑块。
- **视觉验收标准**：`#workshop-hud` 0 处青蓝 `#67e8f9`/`#06162c` 色值；`ready` 态 `hudRect.top >= catcherBottom + 8px` 永不遮挡黄铜接球导轨；`launched` 态倾台水准气泡随拖拽/倾角线性位移。

---

#### 界面 5 · 试车台（`#bullet-showcase-overlay`） — 🟡 半机械化（19/25 · P1-1）
- **现有沉浸基础**：`bullet_showcase.js:852-1125` 底部动态 N 槽黄铜承接甲板 + 双液压伸缩铜臂 + 琉璃泵能导流管 + 咬合锁爪 + 机械伸出炮台已是标杆核心。
- **严厉挑出的割裂点**：
  1. 3 枚晶石试射靶下方血条（`bullet_showcase.js:1175-1180`）是无框裸矩形 `fillRect`（亮绿 `#22c55e` / 黄 / 红），与精致晶石靶形成廉价对比；
  2. 试射舞台背景（`lines 807-827`）空洞黑底上仅画 5 条细淡金线和 1 个虚线圆，缺少暗黑炼金试射靶室建筑纵深（砖墙、靶座柱、弹道标尺）；
  3. 顶栏 `.bs-top-banner`（`line 1329`）仍是悬浮半透明网页文字条（`← 滑动切弹 · 1/3 →`）；
  4. 底部 `.bs-cards-row` 卡片（`line 1335`）用 `.vbc-card.is-compact` 扁平星卡且选中态 `translateY(-4px)` 上顶黄铜甲板，缺少机械插槽咬合感与 7 段 LCD 连射直读。
- **器械化改造方案**：
  - **靶室暗室背景层（WeakMap 缓存）**：新增 `drawShowcaseRangeBackdrop(ctx, W, H, isLowPerf)`——暗黑石砌试射靶壁 + 两侧黄铜弹道标尺刻度 + 3 枚靶标后方微弱暗金同心标靶环；
  - **雕纹铁框靶血槽**：给 3 枚晶石靶血条包裹 `1.5px` 黑曜石+锻铁框与 4 等分刻槽（`I-05`）；
  - **顶栏铭牌化**：`.bs-top-banner` 改为 M5 锻铁顶梁 + 中央 M4 7 段 LCD 弹序翻牌窗（`01/03`）+ 右侧锻铁「工坊详情」键；
  - **底卡与甲板卡口物理咬合**：取消 `translateY(-4px)` 上顶，将 3 槽升级为与战斗底栏同源的嵌入式黑曜石弹珠槽（48px 实效弹珠 + 底部微 LCD 连射数 + 纯 ICON 芯片），选中槽顶缘亮出与上方甲板辉光缝对齐的古铜卡扣舌；补齐 380ms 长按/PC 右键呼出解剖窗。
- **涉及文件与函数**：`src/ui/bullet_showcase.js`（`render`, `openBulletShowcaseCeremony`, `renderHud`）、`src/styles/plinko_fusion.css`（`.bs-*`）。
- **低配降级**：关闭靶室微光渐变与导流管额外光晕，保留静态石壁标尺、实心伸缩炮台与真实物理弹道。
- **视觉验收标准**：`turret` 与 `dockY` 零跳变；选中卡顶边不侵入甲板；3 靶血条带锻铁框；物理顶墙 === 可见金框（`y=46px`）零子弹穿入顶栏。

---

#### 界面 6 · 战斗主战场与顶栏 / 炮台 / SP 栏（`#phase-combat` + `#info-drawer`） — 🟡 半机械化（19/25 · P0-1）
- **现有沉浸基础**：Ver 15.1 炮台机械弹匣（`emplacement.js` 琉璃炮膛 + 7 段 LCD + 双黄铜导轨 + 4 齿轮齿比啮合 + 260ms 换弹动画）、`enemy_vitality.js` 24 档实体蚀刻血态、`world_render.js` 石柱与符文防线。
- **严厉挑出的割裂点**：
  1. **顶栏信息扁平堆砌**（`src/pixel/hud_combat.js:172-369`）：回合、首领倒计时、碎片、屏障直接散排在 24px 灰石条上，无独立仪器嵌槽区分；连击倍率 `#multiplier-display`（`index.html:5787`）仍是悬浮圆角 Tailwind 胶囊 `rounded border-amber-400/70 bg-slate-950/85`；
  2. **SP 技能面板机械感不足**（`src/pixel/hud_combat.js:416-490`）：直接用纯英文 `'SP'` 干字 + 4px 扁平进度条 `bar(...)`，缺琉璃充能液柱管与技能键按下/就绪机械光环；
  3. **底部旧 DOM 死代码与过渡态残留**（`src/ui/hud.js:1774-2194`）：`ui_renderMobileCombatDock`（`lines 1822-1865`）塞满 `border-radius:9px/999px`、`#0f172a` 与 `Lv.${lv}` 硬贴字；`src/styles/plinko_fusion.css` 现已落地 Ver 15.1 `.cmd-mech-dock` 完整 2 槽黄铜 LCD 底栏样式（锁高 `92px/104px`、`.cmd-lcd-counter` 翡翠/琥珀 7 段 LCD on `#061110` 对比度 ≥7.7:1、`.cmd-mech-gear` 260ms 旋转、`.cmd-attr-leds` 纯 ICON 指示灯），`hud_renderAmmoQueue` 需彻底完成收口并拔除旧 `ui_renderMobileCombatDock` 死亡路径；
  4. **敌人信息与伤害分析抽屉 `#info-drawer` 彻底出戏**（`index.html:5911-5956`, `src/ui/hud.js:642-924`, `pixel_theme.css:803-840`）：`backdrop-blur-md bg-slate-900/95`、塑料 `rounded-full` 温度条（`index.html:5931`）、`rounded-xl` 伤害卡片（`hud.js:792, 836`）、`rounded-full` 堆叠条（`hud.js:804`）、`border-radius: 6px` 导航钮（`pixel_theme.css:821`），完全破坏战场沉浸！
- **器械化改造方案**：
  - **顶栏三段仪器槽**（`hud_combat.js::drawTopBar`）：左段「黄铜回合铭牌 + 首领星盘预警圆盘（附 2 破绽晶石）」；右段「嵌橙晶碎晶匣（带飞入吞纳闪光）+ 嵌蓝晶铁盾铭牌 + 黄铜倍速拨钮 + 怀表暂停钮」；将 `#multiplier-display` 改造为内嵌顶栏下方右角的小型黄铜 7 段 LCD 挂牌；
  - **右侧 SP 琉璃充能舱**（`hud_combat.js::drawSkillPanel`）：顶部去英文 `'SP'` 改「嵌槽蓝晶格（实/空菱晶）+ 双铜箍琉璃水平充能管（液面亮白弯月 + 满充金脉冲）」；4 枚技能键升级为带四角铜钉的锻铁按钮，就绪态亮古铜内棱 + 底部实体蓝晶消耗点，点击播放下压行程；
  - **底栏双候补机械座完全体**（`hud.js::hud_renderAmmoQueue` + `plinko_fusion.css`）：收口 `.cmd-mech-dock` 并清理死亡路径 `ui_renderMobileCombatDock` / `#combat-bottom-dock`；严格维持 `cannonRect.bottom <= dockRect.top - 8`；
  - **`#info-drawer` 暗黑炼金观测仪重构**：改为 M5 锻铁抽屉壳（顶缘双铜铆钉导轨、0px 硬直角、去 `backdrop-blur`、非 PC 端 Portal 挂 `document.body` 彻底消除左右截断）；敌人状态 Tab 内嵌 **双向冰火炼金温度计（`I-10`）** 与 **雕纹铁框血/盾槽（`I-05`）**；伤害统计 Tab 顶栏改 **7 段 LCD 秒伤/总伤读数屏** + **琉璃分段蚀刻比例管（`I-12`）**。
- **涉及文件与函数**：`src/pixel/hud_combat.js`（`drawTopBar`, `drawSkillPanel`）、`src/ui/hud.js`（`hud_renderAmmoQueue`, `ui_updateDamageStats`, 清理 `ui_renderMobileCombatDock`）、`src/styles/plinko_fusion.css`、`src/styles/pixel_theme.css`、`index.html`（`#info-drawer`, `#multiplier-display`）。
- **低配降级**：顶栏与 SP 管跳过脉冲外晕，保留静态铜箍、7 段 LCD 与硬边液位；抽屉关闭过渡动效。
- **视觉验收标准**：6 视口几何探针 `cannonRect.bottom <= dockRect.top - 8` 100% 绿；`#info-drawer` 内 0 个 `rounded-full/xl` 与 0 处左右黑边裁切；`hasBlockingOverlayOpen()` 打开任意浮层时 0 误触。

---

#### 界面 7 · 炼金倍率熔炉（`#plinko-fusion-overlay`） — 🟢 已达标（标杆，23/25 · P1-5）
- **现有沉浸基础**：`plinko_fusion_ui.js::drawForgeWorkshopBackdrop` 熔铸锻造间背景 + 随倾台摆动铁链 + 双温度气压表 + 炭床 Fever 烈焰 + 厚实铸铁斜挡板 + 3D 进化慢动作。
- **严厉挑出的微瑕**：
  1. `.pf-fever-meter`（`plinko_fusion.css:4231-4380`）默认态带有 `border-radius: 6px / 4px` 与扁平 CSS 进度条观感，未做出「左右双铜箍 + 顶部玻璃反光条 + 液面弯月」的琉璃炉温汞柱质感；
  2. `.pf-tilt-dock`（`plinko_fusion_ui.js:1240-1250`）中陀螺仪按钮直接写系统 Emoji `📱体感`，滑轨仍是普通横条而非与研磨台同源的「黄铜水准气泡管（`I-07`）」；
  3. 顶部 `.pf-altar-row` 双炉膛卡片之间缺少物理导流铜管箭头衔接。
- **器械化精修方案**：给 `.pf-fever-meter` 加上左右 M1 黄铜端箍、顶部 `2px` 玻璃反光带、彻底清除 `border-radius: 6px/4px`（全模式统一 0px 硬角）；把 `.pf-tilt-dock` 接入共享 `BrassSpiritLevel` 水准气泡组件，用 `renderGameIcon` 替换 `📱`；双炉膛之间绘制黄铜压合箭头桥。
- **涉及文件与函数**：`src/ui/plinko_fusion_ui.js`（`openPlinkoFusionModal`, `renderFeverMeter`）、`src/styles/plinko_fusion.css`（`.pf-fever-*`, `.pf-tilt-*`）。
- **低配降级**：沿用现有 `FORGE_BACKDROP_CACHE` 与 `perfQualityLevel==='low'` 85% 降幅，并停用 `pfFeverPulse` CSS 动画。
- **视觉验收标准**：全模式 0 处塑料圆角、0 个系统 `📱` Emoji、Fever 满额时汞柱与画布双气压表同步联动。

---

#### 界面 8 · 符文锻铁砧（`#rune-anvil-forge-overlay`） — 🟢 已达标（标杆，24/25 · P2-3）
- **现有沉浸基础**：`rune_anvil_ui.js::drawAnvilScene` 完整铁匠工坊场景 + 零 `"L1"` 贴字宝石点 + 100dvh 零竖滚 + 免费工坊炉火机制。
- **严厉挑出的微瑕**：
  1. Stage 1 画布顶部塑形进度条（`rune_anvil_ui.js:1405-1412`）是 `1px solid #475569` 扁平灰框矩形，缺少黄铜端箍与炉温刻度；
  2. DOM `.raf-bias-track`（`lines 395-404`）是 `7px` 普通网页条，未做成「琉璃元素滴定管」；
  3. `.raf-tier-rail`（`lines 419-450`）是 4 格平面文本标签，未做成「黄铜棘轮阶梯刻尺」；
  4. `rune_anvil_ui.js:171` 硬写 `font-family: "Microsoft YaHei"` 漏引 `var(--font-pixel)`。
- **器械化精修方案**：将画布塑形条升级为「黄铜铆钉炉温汞柱管（含 4 格锤击刻度与炽白热尖）」；`.raf-bias-track` 加端铜箍与高光带；`.raf-tier-rail` 加嵌槽铜铆节点连线；补齐 `var(--font-pixel)`。
- **涉及文件与函数**：`src/ui/rune_anvil_ui.js`（`ensureAnvilStyles`, `drawAnvilScene`）。
- **低配降级**：沿用 `perfQualityLevel==='low'` 31.4% 降幅，塑形管保留静态铜框填充。
- **视觉验收标准**：画布与 DOM 无 1px 网页灰进度条，字体与全站像素体一致。

---

#### 界面 9 · 炼金台（3×3 符文阵 / 仓库 / 药剂 / 词条，`#phase-rune-launcher`） — 🟡 半机械化（15/25 · P0-4）
- **现有沉浸基础**：`pixel_rooms.css:4,14-25` 配有 `foundry.png` 底板与药剂法阵运转/坍塌状态图；`rune_launcher.js:39-67` 符文格已彻底去 `"Lv.1"` 改宝石点；`tokens.css:669` 锁死外框 `100dvh`。
- **严厉挑出的割裂点**：
  1. **3×3 符文阵退化为普通方格表**（`index.html:5357`）：`grid-cols-3 gap-3` 九个格子孤立漂浮，毫无「黑曜石刻槽石盘 + 格间黄铜共鸣导能铜槽（激活词条时亮起元素流光连线）」的炼金阵实体感；
  2. **塑料 Tailwind 导航与容器**（`index.html:5330-5412`）：顶栏碎片是 `rounded-full bg-purple-900/40` 胶囊；4 个 Tab 是 `rounded-lg bg-purple-700/60` 网页按钮；仓库与汇总区是 `bg-slate-900/40 border-slate-700/30 rounded-xl`；
  3. **「合成炉 / 重铸炉」名实不符**（`index.html:5439-5468`）：号称双炉，实际只是两张圆角暗框里放一个灰色全宽 HTML `<button disabled>`，没有 3 格实体投料坩埚槽、没有压杆触发、也没有成品预览口；
  4. **网页 Action Sheet 选择器**（`index.html:5577-5600`）：`#rune-picker-overlay` 是 `bg-black/70 backdrop-blur-sm` + `rounded-t-2xl bg-slate-900` 典型移动端网页底弹窗，预览浮框 `#runeword-preview-tooltip` 带 `rounded-xl shadow-[0_0_30px]`；
  5. **蓝色下划线超链接**（`index.html:5558`）：词条图鉴顶部的「查看主解释」是 `text-cyan-300 underline` 网页链接，且破坏性关闭炼金台而非走 L7 `fromOverlay` 叠开真理之书。
- **器械化改造方案**：
  - **实体 3×3 黑曜石炼金盘**：为 `#rune-grid-container` 包裹厚实八角/切角黑曜石石盘底座（M5+M2 四角铜铆钉 + 暗刻法阵背纹），格子间隙内嵌 SVG/CSS 黄铜共鸣导能槽——当相邻符文触发词条时，对应格间铜槽点亮元素流光并播放共鸣和弦！
  - **实体三槽熔炼 / 重铸双坩埚**：改造 `#rune-management-panel`——顶部展示 **3 个物理黑曜石投料槽 + 向下的黄铜汇流漏斗 + 成品出口槽**，点选仓库符文时实体落入 3 槽锁扣；下方用切换铜拨杆切「⚗️ 三合一升阶 / 🔮 三换一重铸」并配唯一锻造古铜主压杆（消除两个重复灰按钮框）；
  - **暗黑石匣滑屉选择器**：将 `#rune-picker-overlay` 改造为 0px 硬直角、M5 锻铁+黄铜顶梁的实体符文匣（去 `backdrop-blur-sm` 与 `rounded-t-2xl`），内含固定顶栏 + 内部滚动符文瓦片格；
  - **顶栏/Tab 统一 L2 原语**：碎片胶囊改 M1+M4 嵌晶匣；Tab 改黄铜导槽页签；「查看主解释」改 `alch-btn is-secondary is-sm`（`📖` 图标，走 L7 `fromOverlay: true` 无损叠开真理之书）。
- **涉及文件与函数**：`index.html`（`#phase-rune-launcher`）、`src/ui/rune_launcher.js`（`ui_updateRuneGrid`, `_ui_updateRuneInventoryDisplay`, `ui_openRunePicker`, `ui_switchRuneTab`）、`src/styles/pixel_theme.css`、`src/systems.js`（`openEntryFromAlchemyTable`）。
- **低配降级**：格间导能槽由流动动画降级为静态亮金/元素实线，关闭药剂法阵旋转动画。
- **视觉验收标准**：0 个 `rounded-t-2xl/xl/full` 与 `backdrop-blur`；3×3 激活词条时格间导能槽可视化点亮；管理页具 3 槽实体投料可视化；点图鉴关闭后原 Tab 与滚动位 100% 保留。

---

#### 界面 10 · 弹药库与属性精炼台（`#ammo-vault-overlay`） — 🟡 半机械化（16/25 · P1-2）
- **现有沉浸基础**：黑曜石与古铜高对比色板、`100dvh` 固定壳、按需披露「？？？ 形态」神秘淬火卡。
- **严厉挑出的割裂点**：
  1. **淬火成功率仍是扁平 HTML 进度条**（`src/combat/ammo_vault.js:406-408, 467-469`）：`.rf-prob-bar` / `.rf-prob-fill` 只是普通彩条，毫无炼金超凡淬火的临界高压紧张感；
  2. **纯网页 Key-Value 属性表**（`ammo_vault.js:470-474`）：`.rf-kv-list` 用三行表格文字平铺「消耗 / 成功 / 微裂」，顶栏（`lines 309-318`）散放 `🎫` / `💔-1` / `⚒️+15%` / `💎+3` 系统 Emoji 胶囊；
  3. **零物理换弹与淬火演出反馈**：弹药库中点击交换出战槽 ↔ 备弹库瞬间无动画直刷 DOM；点击淬火按钮仅同步改值弹 Toast，缺少淬火钳夹持、表针飙升与成功金印/微裂火星反馈；
  4. **长按统一手势缺失**：选弹卡仍依赖 20×18px 微型 `详` 钮，未统一接入 380ms 长按/PC 右键解剖。
- **器械化改造方案**：
  - **弹药库「双轨黄铜弹匣抽屉」**：顶部「出战 3 槽」包裹 M1 黄铜炮膛弹匣框（带槽号铜牌 `#1/#2/#3`），下方「备弹库」改内凹黑曜石备弹格，点击互换时两槽触发 `180ms` 黄铜卡扣滑锁脉冲 + 机械落槽音效；
  - **超凡淬火「180° 临界共振黄铜气压弧盘（`I-08`）」**：用轻量内联 SVG 气压弧盘（`src/ui/kit/instruments.js::renderPressureArcGauge`）替换 `.rf-prob-bar`，标明裂变红区 / 临界琥珀区 / 稳定翡翠区，垫刀加成显示为叠加金弧，指针随鼠标/切换目标弹性摆动；
  - **左右对比槽加装「淬火钳夹具与导流铜桥」**：用实体黄铜箭头桥替代纯字符 `➜`（`line 478`），点击淬火后执行 `280ms` 夹具紧压 + 成功亮金环 / 微裂红闪震动；全卡片接入 380ms 长按/PC 右键解剖，替换散写 Emoji 为 `renderGameIcon`。
- **涉及文件与函数**：`src/combat/ammo_vault.js`（`renderRefinementWorkspaceHtml`, `bindRefinementWorkspaceEvents`, `openAmmoVaultModal`）、`src/styles/plinko_fusion.css`（`.av-*`, `.rf-*`）、`src/ui/kit/instruments.js`。
- **低配降级**：气压表针直接定位至目标角，关闭微震与闪烁粒子，保留高对比弧盘分区。
- **视觉验收标准**：0 条扁平 `.rf-prob-bar`、0 个漏网 `🎫`/`➜` Emoji；375×667 双 Tab 零整页竖滚；长按任一弹药卡稳定呼出 L6 解剖窗。

---

#### 界面 11 · 神秘炼金商弹珠店（含局内商店：`#marble-shop-dialog` & `#run-shop-overlay`） — 🔴 仍为网页框（9/25 · P0-2）
- **现有沉浸基础**：Ver 15.1 `src/ui/merchant_ceremony.js` 已交付高质感神秘炼金商（正典定名：**维斯帕 / Vesper**）半身立绘（兜帽琥珀瞳 + 黄铜提灯 + 弹珠瓶带）与 1.4s 到访演出，并接入工坊第 4 席位。
- **严厉挑出的割裂点（全站最剧烈的「入口与本体反差」）**：
  1. **`#marble-shop-dialog` 纯裸 HTML 表单**（`src/ui/marble_shop.js:54-276`, `src/styles/marble_shop.css`）：使用原生 `<dialog>.showModal()` Top Layer（活埋全站 Toast 与真理之书！）、默认展开的 `<details open>` 概率长表（`<dl>/<dt>/<dd>` 直接塞爆 375px 首屏）、原生 `<select>` 下拉框（`marble_shop_pinboards.js`）、1px 羊皮褐纯文字列表 `<ol>`；店里完全看不见刚做好的神秘炼金商立绘！
  2. **`#run-shop-overlay` & `#run-shop-offer-overlay` 纯 Tailwind 塑料紫框**（`src/ui/run_shop.js:258-484`）：JS 内联硬写 `border-radius: 12px/8px/6px`、`border: 1px solid rgba(168,85,247,0.4)`、`background: rgba(15,23,42,0.96)`、违规禁用态 `opacity: 0.5`（`line 436`）、原生亮绿「离开商店」钮（`line 481`）、`z-index: 245` 被所有页面压死、`max-height: 92vh; overflow: auto` 整框竖滚；
  3. **三套皮肤两套入口心智分裂**：玩家进一次神秘炼金商却面对两个风格迥异的独立弹窗。
- **器械化改造方案**：
  - **双店收口为统一「🕯️ 神秘炼金商摊」（L3 `2210` `fixed` 壳，彻底废除 `<dialog>.showModal()` Top Layer）**：
    - **顶段 · 提灯商摊柜台橱窗**（高 `74px` 固定不滚）：左嵌 `merchant_ceremony.js::renderMerchantPortraitHtml` 暖金提灯立绘（带一句动态暗语短签，如「今日携得赤晶与秘钉」）、右置「嵌橙晶局内碎晶匣（`I-04`）」+ `📖` 图鉴键 + `✕` 关闭键；
    - **页签导轨**（固定单行黄铜滑签）：`[ 商摊珍品 ]` · `[ 弹珠盲匣 ]` · `[ 钉盘器物 ]` 三页合一；
    - **内容腔（唯一 `.alch-scroll-list`）**：
      - 商摊珍品：锻铁黑曜石陈列格（按稀有度金属边 + 标价铜牌；买不起保持 `opacity: 1`、价格字 `#fca5a5` + 虚线暗铁锁钮）；
      - 弹珠盲匣：3 格**实体黑曜石火漆封缄托盘**（抽取时逐格揭封爆光，复用单引擎 `drawCompositeAmmo` 5 档金属珠渲染；概率表默认折叠为单行铜锁条并可点 `📖`）；
      - 钉盘器物：用暗黑锻铁卡片组替代原生 HTML `<select>`；
    - **底段固定操作闸**（`52px`）：左「🎲 刷新货架（嵌铜价牌）」、右「提灯暂别 / 返回工坊」次钮（PC 端 `820px` 居中双列货架）。
- **涉及文件与函数**：`src/ui/run_shop.js`（`ui_showRunShop`, `ui_renderRunShop`, `ui_offerRunShop`）、`src/ui/marble_shop.js`（`ui_openMarbleShop`, `renderMarbles`, `renderReveal`, `renderOdds`）、`src/ui/marble_shop_pinboards.js`、`src/styles/marble_shop.css`、`src/ui/merchant_ceremony.js`。
- **低配降级**：静态神秘商立绘 + 揭封直接闪现无粒子，保留全部锻铁货架与 0px 硬角。
- **视觉验收标准**：0 个 `<dialog>.showModal()`、0 个原生 `<select>`、0 处 `opacity < 0.85`、0 处紫框圆角；商店内触发 `showToast` 100% 置顶可见；375×667 零整页竖滚。

---

#### 界面 12 · 局外工坊商店（`#phase-shop`） — 🔴 仍为网页框（11/25 · P1-3）
- **现有沉浸基础**：`pixel_rooms.css:3` 配有 `merchant.png` 房间背景；`tokens.css:665` 已锁外框 `100dvh`。
- **严厉挑出的割裂点**：
  1. **纯 Web 电商卡片列表**（`index.html:5605-5633`, `src/ui/shop.js:883-1156`）：分类栏是 `rounded-full bg-amber-500 / bg-slate-800` 塑料胶囊（`shop.js:986`）；资源卡是 `rounded-lg bg-slate-900/70`（`909`）；商品卡是 `rounded-xl bg-slate-900/60` + `opacity-80` 满级灰化（`1033`）+ `rounded-lg` 购买按钮（`1099`）；
  2. **HTML/JS 网格打架 + 预览块挤死列表**：`index.html:5621` 写 `grid-cols-4` 而 `shop.js:900` 强改 `repeat(2, 1fr)`；顶部静态 `#shop-upgrade-preview` 吃掉 190px 高度，375×667 下 `#shop-items-container` 仅露出 1.5 行，购买确认还分散在每张滚动卡片里；
  3. **缺少升级成长物理感**：购买升级无锻打/嵌晶递增动画，等级仅写文字 `当前 2/5 级`。
- **器械化改造方案**：
  - **炼金账簿 & 器物陈列柜固定壳**：
    - 顶栏（`44px`）：左锻铁返回键 + 中「炼金工坊账簿」+ 右单行「双嵌晶匣（符文碎片 + 炼金精华）」；
    - 分类导轨（`38px`）：单行无换行黄铜铜签（取代 `rounded-full` 胶囊），带已满进度小刻标（`3/8`）；
    - 中央陈列架（唯一 `.alch-scroll-list`，占 ≥55% 视口高）：2 列锻铁器物铭牌（左像素器物图标槽 + 右器物名 + **实体黄铜阶梯刻格/宝石点**替代纯文字等级 + 底部标价铜签；满级改「鎏金封蜡印 · 满阶」，禁止 `opacity-80`）；
    - **底部固定强化台（`108px` 钉死，取代顶部 190px 预览）**：展示选中项 `Lv.N → Lv.N+1` 单行量化差值 + 右上 `📖` 查原理 + 全宽 `48px` 鎏金「⚒️ 确认锻造强化」主压杆（购买成功触发铜框锻光脉冲 + 铸铁音效）；PC 端扩展为 `920px` 左架右台双栏。
- **涉及文件与函数**：`index.html`（`#phase-shop`）、`src/ui/shop.js`（`ui_renderShop`, `meta_buyUpgrade`）、`src/styles/pixel_theme.css`、`src/styles/pixel_rooms.css`。
- **低配降级**：关闭锻造火星，保留阶梯刻格亮金跳进与底台即时刷新。
- **视觉验收标准**：0 个 `rounded-full/xl/lg`、0 处 `opacity < 0.85`；375×667 商品滚动区净高 ≥ 300px；底部主 CTA 永不随列表滚走。

---

#### 界面 13 · 古代遗物祭坛（`#phase-relic`） — 🟡 半机械化（13/25 · P1-4）
- **现有沉浸基础**：`pixel_rooms.css:2` 配有 `relic.png` 祭坛房底；`pixel_theme.css:269-291` 用 5 档稀有度像素框（普通/稀有/史诗/传说/诅咒）。
- **严厉挑出的割裂点**：
  1. **移动端畸形 2+1 换行**（`pixel_theme.css:978-989`）：在 `@media (max-width: 480px)` 强改 `grid-template-columns: repeat(2, 1fr)`，把三件并列圣物折成上 2 下 1，毁掉祭坛对称仪式感；
  2. **漂浮方块无石台底座**：三张 `.relic-card` 悬在背景上无实体祭台托座，选中态仅套一根生硬 `outline`；
  3. **网页下划线链接与塑料紫圆角钮**：放弃按钮 `#relic-skip-to-shop-btn` 在 `index.html:5899` 是 `text-purple-400 underline` 网页链接、窄屏又在 `pixel_theme.css:1009-1015` 变成 `border-radius: 8px; rgba(88,28,135,0.55)` 紫色圆角钮；重掷按钮 `#relic-reroll-btn`（`shop.js:384`）是 `text-cyan-300 underline`；
  4. **隐式二次点击确认陷阱**（`shop.js:327-335`）：粗指针设备点一次只弹 Toast，无底部实体确认闸。
- **器械化改造方案**：
  - **对称三联石台祭坛**：无论 375px 还是桌面端，强制 `grid-template-columns: repeat(3, minmax(0, 1fr))` 严格单行三圣台；每张遗物卡底部绘制 M5 切角黑曜石供台底座（`::after` 梯形石座 + 稀有度微光缝），打开默认选中中央第 2 座圣台并亮起古铜圣框与顶部倒三角指针；
  - **常驻雕纹详览石碑**：中下 `#relic-preview-panel` 改 M5 雕纹石碑（顶部稀有度金属徽带 + 核心硬数值效果 + 流派协同晶标 + 右上 `📖` 入口）；
  - **底部固定祭坛双闸（`52px`）**：左次钮为锻铁「碎晶献祭 `+N💎`」（有重掷印时并排「🎲 重掷」锻铁键），右主 CTA 为 `48px` 鎏金「✦ 请领「遗物名」」（单击即领，彻底废除下划线链接与二次盲点）。
- **涉及文件与函数**：`index.html`（`#phase-relic`）、`src/ui/shop.js`（`ui_showRelicSelection`, `renderRelicPreview`）、`src/styles/pixel_theme.css`（`lines 959-1016`）。
- **低配降级**：关闭圣台光柱呼吸，保留三联对称石座 + 亮金选中框。
- **视觉验收标准**：375×667 三张遗物卡 `top` 坐标 100% 齐平（无 2+1 折行）；0 个 `underline` 链接与 `rounded` 紫按钮；底部显式主 CTA 高度 ≥ 48px。

---

#### 界面 14 · 真理之书（`#phase-truth-book`） — 🟡 半机械化（15/25 · P1-6）
- **现有沉浸基础**：Ver 15.1 已实现 `100dvh` 固定视口壳 + 单行横向分类条 + `<900px` 目录/详情二级切换 + 实时沙盘演示 Canvas（`#truth-demo-canvas`）+ `archive.png` 书室底板。
- **严厉挑出的割裂点**：
  1. **赛博朋克文档站皮肤严重出戏**（`index.html:5816-5878`）：标题为霓虹青发光字 `text-cyan-400 drop-shadow-[0_0_10px_rgba(34,211,238,0.5)]`；关闭键为 `rounded-full bg-slate-800` 圆叉；详览区为 `rounded-2xl bg-slate-950 border-slate-800 shadow-2xl`；图标框为 `rounded-full`；演示角标为 `bg-cyan-950/80 backdrop-blur-md border-l-2 border-cyan-400` 科幻终端框；
  2. **裸 HTML 搜索框**：`#truth-search` 是普通浏览器 `<input type="search">`；
  3. **缺少炼金典籍实体锚点**：名为「失声炼金师手札 / 真理之书」，实为深蓝黑网页百科，缺黄铜书扣、书脊分界线、炼金观测镜框（包裹实时演示 Canvas）。
- **器械化改造方案**：
  - **典籍装帧外框与书脊**：将 `.truth-book-shell` 整体换装为暗黑皮面/黑曜石典籍双页壳——标题改鎏金蚀刻字 `#f3dfaa` + 黄铜书扣徽饰（彻底移除青色 `drop-shadow`）；PC 端左右栏之间绘制 `6px` 纵贯书脊装帧阴影与 3 枚黄铜书环；关闭键改 `alch-btn is-secondary` 0px 方铜扣；
  - **羊皮暗索引签与铜框检视镜**：`#truth-category-tabs` 分类键改为装订书签样式（选中态亮古铜折耳）；`#truth-search` 嵌入 M2 黑曜石凹槽 + 左侧黄铜放大镜图标；
  - **炼金观测镜沙盘**：将 `.truth-demo-stage` 包裹在「黄铜四角铆钉观测镜框」内，把科幻青色 `演示模拟` 浮标改造为顶部嵌入式「黄铜 7 段帧计读数窗 `推演帧 0042`（M4）」+ 右上锻铁复位棘轮钮 `⟳`。
- **涉及文件与函数**：`index.html`（`#phase-truth-book`）、`src/styles/pixel_theme.css`（`lines 600-800`）、`src/styles/plinko_fusion.css`、`src/systems.js`（TruthBook 渲染）。
- **低配降级**：保持 `truth-demo-canvas` 低帧节流，去掉外框高光渐变，保留清晰书脊与观测框。
- **视觉验收标准**：0 处青色霓虹 `text-cyan-400` / `bg-cyan-950` / `backdrop-blur-md` / `rounded-2xl/full`；移动端二级切换与 L7 `6100` 跨浮层顶置零回归。

---

#### 界面 15 · 暂停控制台（`#phase-pause`） — 🔴 仍为网页框（10/25 · P0-6）
- **现有沉浸基础**：Ver 15.1 已通过 `.alch-viewport-shell` 将页头与底部「继续游戏」钉死，仅 `#pause-scroll-region` 内部滚动。
- **严厉挑出的割裂点**：
  1. **原生系统 `<input type="range">` 塑料音量滑块**（`index.html:6013, 6019`）：在浏览器中渲染出刺眼的系统蓝/灰圆滑块，与暗黑炼金格格不入；
  2. **原生浏览器 `window.confirm()` 弹窗**（`index.html:6051`）：放弃本局按钮竟直接内联 `onclick="if(confirm('确定放弃本局并返回主界面？')) ..."`！
  3. **纯网页设置表单感**（`index.html:5963-6054`）：右上角 `rounded-full` 网页圆叉；所有开关行只是单调文字行配扁平 `.ps-badge`「开启/关闭」；渲染品质是 4 个平铺网页小方格；背景为单调透明黑幕，毫无「时间停摆的炼金控制台」仪式感。
- **器械化改造方案**：
  - **停摆炼金怀表顶梁**（`.pause-dialog-header`）：标题左侧嵌入一枚精致的黄铜静止齿轮/炼金怀表徽饰（暂停瞬间指针定格），右侧配 0px 硬角锻铁关闭扣；顶部导航 3 键改 3 列锻铁铭牌快捷槽（图鉴 / 特效画廊 / 封存回圣所）；
  - **黄铜机械拨杆开关（`I-11`）**：将 5 项开关（音效 / 伤害数字 / CRT / 像素画风 / 音源模式）的 `.ps-badge` 升级为物理**二态黄铜拨杆轨道**（开启：铜杆拨右 + 亮琥珀指示灯；关闭：铜杆拨左 + 暗铁槽），点击播放 `140ms` 滑移过冲与清脆机械拨动音效；
  - **黄铜滑阀音量槽（`I-11`）**：彻底覆写 `.pause-volume-slider`（`appearance: none` + M2 黑曜石 10 格刻度槽 + 琥珀填充液柱 + 菱形黄铜拉钮 `16×22px` 硬像素倒角，零浏览器默认蓝条）；
  - **四档棘轮品质旋钮组**：渲染品质「低/中/高/自动」做成一个连续的 4 槽黄铜棘轮档位条；
  - **遗物陈列匣 & 血铜安全锁栓**：当前遗物区用 M2 黑曜石嵌格陈列遗物图标（点击弹气泡看效果）；「放弃本局」改血铜危险锁钮，点击唤起 **L5 `4200` 暗黑炼金二次确认弹窗**（彻底铲除 `confirm()`）。
- **涉及文件与函数**：`index.html`（`#phase-pause`）、`src/ui_system.js`（`ui_openPause`, `ui_syncPauseSettings`, 新增 `ui_showConfirmModal`）、`src/styles/pixel_theme.css`、`src/ui/kit/instruments.js`。
- **低配降级**：取消拨杆弹性过冲与怀表齿轮微颤，瞬时切换拨杆位置。
- **视觉验收标准**：0 个浏览器默认蓝色 range 滑块、0 次原生 `confirm()` 调用、0 个 `rounded-full` 关闭圆叉；全控件 ≥44px 触控热区且 WCAG AAA ≥7.0:1。

---

#### 界面 16 · 局末结算台（`#phase-gameover`） — 🔴 仍为网页框（6/25 · 全站最低分 · P0-5）
- **现有沉浸基础**：`pixel_rooms.css:5` 已指定 `observatory.png` 观测台底图；`index.html:5905` 外层挂了 `.alch-viewport-shell`。
- **严厉挑出的割裂点（全站最严重的网页后台战报）**：
  1. **100% Tailwind 后台报表样式**（`src/ui/game_over.js:233-615`）：满屏 `bg-slate-900/60 border-slate-800 rounded-xl` 卡片、`w-1 h-4 bg-indigo-500/purple-500/cyan-500 rounded-full` 网页标题彩竖条、残留英文 `Standard Run Cleared` / `Chapter 1 Cleared`（`lines 241, 254`）、裸系统 Emoji `🏆/💀/👹/🔄/🏠`；
  2. **实质破坏 `100dvh` 底部操作闸铁律**（`index.html:5906`, `game_over.js:207-214, 586-614`）：所有头图、统计、收获、**连同底部 3–4 个大操作按钮**全塞在同一个可竖滚的 `#gameover-content` 里！玩家每次死亡必须往下滑一整屏才能点到「再来一局」；
  3. **末轮弹药退化为纯文本 `<ul><li>`**（`game_over.js:549-561`）：连统一子弹卡或实效弹珠都没复用，直接打出一行行干字；
  4. **碎片结算 4 格枯燥财务表**（`game_over.js:511-533`）：4 张重复说明的大白话格子占用整屏高度，缺少从「局内橙晶 → 30% 提炼 → 局外紫晶」的炼金转化感；
  5. **圆点时间轴塑料感**（`lines 279-387`）：`bg-indigo-500` / `bg-slate-600` 圆点 + `ring-offset-slate-900`，与观测台主题毫无关系。
- **器械化改造方案**：
  - **真·三段固定视口观测碑壳（`100dvh` 零整页竖滚）**：
    - **固定顶碑（`.alch-shell-header`, `84px`）**：暗黑火漆印徽章（通关鎏金日轮 / 失守碎裂铁印）+ 纯中文蚀刻主标题 + 单行战况铭文（清除英文副标）；
    - **唯一内部滚动区（`.alch-scroll-list`）**：
      1. **黄铜星轨里程刻度盘（`I-12`）**：横贯黄铜刻轨，每回合为内凹黑曜石星铆，小/大首领为雕纹铜冠/血印节点（用像素 Boss 徽章替代 `👹`），终点插火漆封蜡印；
      2. **双 7 段 LCD 战绩仪表盘**：左「总伤害」+ 右「击杀数」装入 M5 锻铁+M4 7 段复古液晶屏（`tabular-nums`）；
      3. **末轮弹匣封存架**：废除纯文本 `<ul>`，用 3 列实体黑曜石弹槽渲染末轮配备弹药（复用 `drawCompositeAmmo` 实效弹珠 + 7 段微连射数 + 主属性图标，长按可查解剖）；
      4. **炼金结晶转化仪（浓缩原 4 格财务表为 1 台实体转化器）**：左侧「局内剩余橙晶匣」→ 中央黄铜分馏转化箭头（`×30%`）→ 右侧「入账局外紫晶匣 `+N`（总计 M）」+ 旁附获得遗物/符文（无 `"Lv.N"` 贴字，用宝石点瓦片）微缩陈列格；
    - **固定底部操作闸（`.alch-shell-footer`, `106px`）**：上方主 CTA（`48px` 鎏金「🔄 再次炼成」/ 通关态「♾️ 踏入无尽」），下方并排双锻铁次钮（「⚒️ 工坊商店」+「🏛️ 返回圣所」），**永不随滚动条消失**！
- **涉及文件与函数**：`index.html`（`#phase-gameover` 结构拆出固定头/中滚/固定底）、`src/ui/game_over.js`（`_gameover_render`, `_gameover_renderHeader`, `_gameover_renderRoundTimeline`, `_gameover_renderStats`, `_gameover_renderLoadout`, `_gameover_renderHarvest`, `_gameover_renderButtons`）、`src/styles/pixel_theme.css`。
- **低配降级**：关闭星轨流光与结晶入账数字滚动，静态呈现全量黄铜仪表与封存弹匣。
- **视觉验收标准**：首屏无需滚动即 100% 可见底部「再次炼成 / 工坊商店 / 返回圣所」操作闸；0 个 `rounded-xl/full`、`bg-indigo-*`、纯文本 `<ul>` 弹药与英文副标；末轮弹药真实显示复合弹珠图像。

---

### 3.3 附带审计：3 处高频共享辅助浮层顺手清零清单
为确保全站无死角，以下 3 个常与 16 界面交互的辅助浮层须一并纳管：
1. **命运时刻 `#phase-selection`**（`index.html:5635-5700`, `ui_system.js`）：清理 `#skip-grind-btn` / `#skip-chaos-btn` 的 `rounded-lg bg-slate-800/80` 与 `#chaos-slot-machine-overlay` 的 `backdrop-blur(8px)`，接入 M5 锻铁壳 + 实体 3 轮黄铜混沌转鼓；修正错字 `练金 → 炼金`。
2. **技能配置抽屉 `#mobile-skill-guide-overlay`**（`src/ui/hud.js:1575-1764`）：Ver 15.0 已接入 `AlchSkillCard` 达标度高，补齐外框四角黄铜铆钉与技能切换时的黄铜槽锁定脉冲即可升至满星。
3. **弹药解剖弹窗 `#bullet-anatomy-overlay` & 气泡 `#vbc-anatomy-bubble`**（`src/ui/bullet_card.js`, `src/styles/plinko_fusion.css`）：Ver 15.1 已落地去文本化 3 维度双行纯 ICON 芯片（`.vbc-dim-group` / `.vbc-icon-chip`）+ 顶层防裁切暗黑炼金气泡 `#vbc-anatomy-bubble`（`#121723` 实底 + `#d4a644` 亮金边，WCAG AAA ≥7.0:1，含 `Esc` 分级关闭与图鉴跳转，实测 96/96 门禁全绿）；后续仅需微修在弹窗顶部补一枚小型 7 段 LCD 总连射/基础伤读数牌，与战斗炮膛 100% 同源呼应。

---

## 第四篇 · 共享炼金仪器组件库与 P0 / P1 / P2 施工单

### 4.1 共享实体仪器组件库规划（一次封装，16 界面复用）

在现有 `src/ui/kit/`（L0 `tokens.css/js` → L1 `icon_registry.js` → L2 `primitives.js`）之上，新增 **L2.5 实体炼金仪器原语模块**，避免各界面重复手搓样式：

| 规划文件 | 导出原语 / 类名 | 职责与核心消费者 |
|---|---|---|
| `src/ui/kit/instruments.js` | `renderAlchLcd(value, opts)` | DOM 7 段复古液晶数字管（与 `emplacement.js::drawSevenSegLcd` 共享配色与鬼影语法）；消费于战斗底栏、试车台、伤害抽屉、真理之书帧计、局末结算台 |
| `src/ui/kit/instruments.js` | `renderAlchGlassTube(opts)` | M3 双铜箍琉璃液柱管（支持单通道/双通道持久+临时/双向冰火温度计、可选刻度与弯月反光）；消费于熔炉 Fever、锻铁塑形、敌人温度计、SP 充能、伤害比例管 |
| `src/ui/kit/instruments.js` | `renderPressureArcGauge(opts)` | 180° 临界共振黄铜气压弧盘（轻量内联 SVG，支持安全/临界/过载分区与垫刀金弧）；消费于超凡淬火台、首领倒计时预警盘 |
| `src/ui/kit/instruments.js` | `renderBrassSpiritLevel(opts)` | 黄铜水准气泡倾台仪（左右压把 + 琉璃液管 + 动态气泡）；消费于研磨台下落控台、熔炉 3D 倾台栏 |
| `src/ui/kit/instruments.js` | `renderBrassToggleSwitch(opts)` & `renderBrassSlider(opts)` | 黄铜二态拨杆开关 & 10 格黑曜石黄铜滑阀（替代原生 `<input type="range">` 与文字胶囊）；消费于暂停控制台 |
| `src/ui/kit/instruments.js` | `renderCrystalCoffer(opts)` | 嵌晶碎晶匣（区分局内炽橙碎晶 / 局外秘紫符晶 / 炼金精华，带入账脉冲钩子）；消费于主菜单、局外商店、炼金台、神秘商摊、结算台 |
| `src/styles/diegetic_instruments.css` | `.alch-lcd`, `.alch-tube`, `.alch-arc-gauge`, `.alch-level`, `.alch-toggle`, `.alch-slider`, `.alch-coffer`, `.alch-riveted-panel` | 全站唯一实体仪器样式基座，100% 强制 `border-radius: 0 !important`（除圆形表盘/气泡外）、左上 135° 光照、WCAG 2.1 AAA ≥7.0:1、`prefers-reduced-motion` 自动降级 |

---

### 4.2 Top 6 高优先级 P0 改造施工单（下一轮编码 Swarm 直接领单）

> **并行划分原则**：以下 6 张 P0 施工单按独占文件切分，可在新增公共基础库 `instruments.js` / `diegetic_instruments.css` 后多路并行推进，零文件冲突。

| 工单号 | 目标界面与核心交付 | 现状痛点摘要 | 精确涉及文件与函数 | 完成定义（DoD）与验收测试 |
|---|---|---|---|---|
| **P0-1** | **战斗全域器械闭环**（顶栏仪器槽 + SP 琉璃充能管 + 机械底栏收口 + `#info-drawer` 炼金观测仪） | 顶栏平铺文字、SP 栏用英文+4px细线、`#info-drawer` 是 Tailwind `rounded-xl/full` + `backdrop-blur` 网页面板 | `src/pixel/hud_combat.js` (`drawTopBar`, `drawSkillPanel`), `src/ui/hud.js` (`hud_renderAmmoQueue`, `ui_updateDamageStats`, 清理 `ui_renderMobileCombatDock`), `index.html` (`#info-drawer`, `#multiplier-display`), `src/styles/pixel_theme.css` | 顶栏呈 3 段仪器槽、SP 改琉璃液管+魔晶格、`#info-drawer` 0 处 `rounded-full/xl` 与双向冰火温度计+LCD 秒伤屏；6 视口几何防遮挡 + `hasBlockingOverlayOpen` 100% 绿 |
| **P0-2** | **神秘炼金商摊双店合一重构**（废除 `<dialog>` 表单与 Tailwind 紫框） | 到访立绘惊艳但进店秒变裸 HTML `<details><dl><select>` 与 `opacity: 0.5` 紫色圆角框 | `src/ui/run_shop.js` (`ui_showRunShop`, `ui_renderRunShop`, `ui_offerRunShop`), `src/ui/marble_shop.js` (`ui_openMarbleShop`, `renderMarbles`, `renderOdds`), `src/ui/marble_shop_pinboards.js`, `src/styles/marble_shop.css` | 合并为 L3 `2210` `100dvh` 固定壳「神秘炼金商摊」：顶部嵌 `merchant_ceremony` 立绘与碎晶匣、3 铜签（珍品/弹珠盲匣/钉盘）、0 个 `showModal()`/`<select>`/`opacity<0.85`、Toast 100% 可见 |
| **P0-3** | **研磨台去赛博青蓝化 + 黄铜水准气泡倾台仪** | `#workshop-hud` 用青蓝渐变遮挡底部黄铜接球导轨、`drawTiltIndicator` 为霓虹塑料条、旧 `AMMO CHARGE` 复活 | `src/styles/workshop_flow.css`, `src/ui/workshop_hud.js` (`workshop_renderHud`), `src/ui/workshop_regrind_hud.js`, `src/render_system.js` (`drawTiltIndicator`), `index.html` | 清洗全部 `--ws-*` 青蓝与 `<details>` 说明书；Band 4 锁死 `108px`（`ready`）/ `56px` 实体黄铜水准气泡仪（`launched`）；废除外部 60px 条与旧英文能量条；接球轨零遮挡 |
| **P0-4** | **炼金台 3×3 实体石盘 + 三槽熔铸/重铸双坩埚 + 石匣选择器** | 3×3 为孤立网格、合成/重铸炉只是灰色禁用按钮、`#rune-picker-overlay` 是 `rounded-t-2xl` 网页底弹框 | `index.html` (`#phase-rune-launcher`), `src/ui/rune_launcher.js` (`ui_updateRuneGrid`, `_ui_updateRuneInventoryDisplay`, `ui_openRunePicker`), `src/systems.js` (`openEntryFromAlchemyTable`), `src/styles/pixel_theme.css` | 3×3 装入黑曜石石盘+激活词条格间铜导能流光；管理页建 3 槽实体投料坩埚+拨杆切熔炼/重铸；选择器去毛玻璃圆角改暗黑石匣；图鉴改 L7 无损叠开 |
| **P0-5** | **局末结算台史诗观测碑重构**（真固定底闸 + 星轨盘 + 封存弹匣架） | 全站最低分（6/25）：Tailwind 报表、纯文本 `<ul>` 弹药、4 格财务表、操作按钮混在滚动区底部 | `index.html` (`#phase-gameover`), `src/ui/game_over.js` (`_gameover_render*` 全部方法), `src/styles/pixel_theme.css` | 严格三段 `100dvh` 固定壳（底闸 3 钮首屏免滚可见）；黄铜星轨里程盘 + 7 段 LCD 战绩屏 + 3 槽实弹封存架（复用 `drawCompositeAmmo`）+ 结晶转化仪；0 英文残留与 0 处 `rounded-xl` |
| **P0-6** | **暂停机械控制台 & 主菜单圣所去网页化**（含废除原生 `confirm` 与 `<input type="range">`） | 暂停页用系统蓝色滑块+`confirm()` 白弹窗；主菜单残留紫晕、暗青漂移钮与过时 `版本 13.1` | `index.html` (`#phase-pause`, `#phase-meta`), `src/ui_system.js` (`ui_openPause`, `ui_syncPauseSettings`, `meta_startRun`, 新增 `ui_showConfirmModal`), `src/styles/pixel_workshop.css`, `src/styles/pixel_theme.css` | 暂停页全换黄铜拨杆+黑曜石滑阀+4 档棘轮品质槽+L5 `4200` 暗黑确认锁栓；主菜单去光晕/暗青漂移、右上改嵌晶匣、底部显真实版本号铭牌 |

---

### 4.3 P1 / P2 后续波次精修路线图

| 优先级 | 工单号 | 目标界面 | 核心器械化升级内容 | 主要涉及文件 |
|---|---|---|---|---|
| **P1** | **P1-1** | 试车台 | 新增 `drawShowcaseRangeBackdrop` 暗室靶壁与标尺、晶石靶雕纹铁框血槽、顶栏 7 段 LCD 弹序翻牌、底卡嵌入式卡槽 + 380ms 长按 | `src/ui/bullet_showcase.js`, `src/styles/plinko_fusion.css` |
| **P1** | **P1-2** | 弹药库与属性精炼台 | 弹药库双轨铜匣换装滑锁动画；超凡淬火升级 **180° 临界共振气压弧盘（`I-08`）** + 淬火钳夹具导流桥 + 380ms 长按 | `src/combat/ammo_vault.js`, `src/ui/kit/instruments.js`, `src/styles/plinko_fusion.css` |
| **P1** | **P1-3** | 局外工坊商店 | 炼金账簿陈列柜重构：铜签分类 + 阶梯宝石点等级 + **底部固定 `108px` 强化确认台**（撤除顶部 190px 预览挤占），PC 双栏 | `index.html`, `src/ui/shop.js`, `src/styles/pixel_theme.css` |
| **P1** | **P1-4** | 古代遗物祭坛 | 锁死 375px 单行三等宽对称黑曜石圣台底座 + 雕纹详览石碑 + 底部固定「碎晶献祭 / ✦ 请领此遗物」双闸（灭紫下划线链接） | `index.html`, `src/ui/shop.js`, `src/styles/pixel_theme.css` |
| **P1** | **P1-5** | 炼金倍率熔炉 | `.pf-fever-meter` 换装双铜箍玻璃反光汞柱（去默认 6px/4px 圆角）；`.pf-tilt-dock` 接入 `BrassSpiritLevel` 并灭系统 `📱` Emoji | `src/ui/plinko_fusion_ui.js`, `src/styles/plinko_fusion.css` |
| **P1** | **P1-6** | 真理之书 | 褪去赛博青文档站皮肤（去 `text-cyan-400`、`rounded-2xl/full`、`backdrop-blur`），换装皮面鎏金典籍、书脊铜环与黄铜观测镜沙盘框 | `index.html`, `src/styles/pixel_theme.css`, `src/systems.js` |
| **P2** | **P2-1** | 工坊三仪殿大厅 | 顶栏首领条升级微型预警灯+破绽晶石槽；徽标字号升 ≥10px；底栏弹药库钮增 3 槽微状态灯 | `src/ui/workshop_hall_ui.js` |
| **P2** | **P2-2** | 炼金分馏仪 | 顶部 3 阶段胶囊升级为 3 盏黄铜琉璃指示灯管（省出 ≥18px 舞台高）；清零 `SLOW-MO` 改纯中文；空托盘显内凹弹井 | `src/ui/gacha_ceremony.js`, `src/styles/plinko_fusion.css` |
| **P2** | **P2-3** | 符文锻铁砧 | Stage 1 画布塑形条改炉温铜箍汞柱；DOM 配比条改琉璃滴定管；超锻阶轨改黄铜棘轮刻尺；补 `--font-pixel` | `src/ui/rune_anvil_ui.js` |
| **P2** | **P2-4** | 命运时刻 & 混沌老虎机 | 淘汰 `#phase-selection` 圆角按钮与 `#chaos-slot-machine-overlay` 毛玻璃，接入 3 轮实体黄铜混沌转鼓；修正错字 `练金→炼金` | `index.html`, `src/ui_system.js`, `src/styles/pixel_theme.css` |
| **P2** | **P2-5** | 技能升级抽屉 & 解剖窗微修 | 补齐外框四角黄铜铆钉、切槽锁扣脉冲；解剖窗顶栏增小型 7 段 LCD 总连射/基础伤读数牌呼应战斗炮膛 | `src/ui/hud.js`, `src/ui/bullet_card.js`, `src/styles/plinko_fusion.css` |

---

### 4.4 全游沉浸式 UI 自动化门禁与视觉验收标准（`G-DIEG-1` ~ `G-DIEG-8`）

下一轮每项施工单合入前，必须通过现有测试套件并新增以下 8 条自动化门禁断言（建议落地至 `tests/validate_diegetic_ui_standard.mjs`）：

| 门禁编号 | 门禁名称 | 自动化校验口径（硬断言） |
|---|---|---|
| **G-DIEG-1** | **零裸网页控件门禁** | 静态+DOM 扫描全站 16 界面：0 个业务 `<dialog>.showModal()`（仅保留故障兜底 `#ammo-error-dialog`）、0 个未样式化 `<select>`、0 个原生 `window.confirm(` / `confirm(`、0 个浏览器默认外观 `<input type="range">` |
| **G-DIEG-2** | **零塑料圆角与毛玻璃门禁** | 非白名单元素（白名单：弹珠/圆井、圆形表盘、铆钉、水准气泡、宝石点）计算样式 `borderRadius === '0px'`，`backdropFilter === 'none'`；全站禁止出现赛博青 `--ws-cyan` 面板与 Tailwind `bg-indigo-*` / `rounded-t-2xl` |
| **G-DIEG-3** | **WCAG 2.1 AAA 与禁用态实底门禁** | 全部按钮/标签/仪器读数对比度 **≥ 7.00:1**；全部 `:disabled` / `[aria-disabled="true"]` 控件 `opacity >= 0.85`（标准为 `1`）且带虚线暗铁边框与显式原因 |
| **G-DIEG-4** | **数据仪器化覆盖门禁** | 战斗炮膛/候补槽含 7 段 LCD 且公式恒等于 `1 + extraMulticast`（单发锁定=1、空槽=`--`）；熔炉 Fever/锻铁塑形/敌人温度/SP 充能均走 M3 琉璃管或仪器原语；符文/技能 0 处 `"L1"` / `"Lv.1"` 硬贴字 |
| **G-DIEG-5** | **`100dvh` 固定视口壳与底闸常驻门禁** | 16 界面在 `375×667`、`390×844`、`430×932`、`1280×720`、`1440×900` 下根节点 `scrollHeight <= clientHeight + 1`（零整页竖滚）；`#phase-gameover` / `#phase-shop` / `#phase-relic` / `#phase-pause` / 神秘商摊的底部主 CTA 初始即在视口内 `rect.bottom <= window.innerHeight` |
| **G-DIEG-6** | **关键几何零遮挡与防穿透门禁** | 战斗态 `cannonRect.bottom <= dockRect.top - 8`；研磨态 `hudRect.top >= catcherBottom + 8`；遗物三选一 3 卡在 `375px` 下同排 `top` 差 `≤ 1px`；任意 L2–L7 浮层打开时 `hasBlockingOverlayOpen() === true` 且底层画布 0 穿透 |
| **G-DIEG-7** | **物理交互行程与无障碍降级门禁** | 换弹/开关/投料/锻打均存在明确动画状态字段与可观测收口；开启 `prefers-reduced-motion: reduce` 后高频震屏/闪烁/齿轮自转自动降级且功能 100% 正常 |
| **G-DIEG-8** | **低配画质性能预算门禁** | `perfQualityLevel === 'low'` 下各带工坊背景画布（分馏/熔炉/铁砧/三仪殿/试车靶室）绘制 ops 降幅 **≥ 30%**、粒子数 = 0、多帧复绘 **0 新增渐变分配**，且浮层关闭后 0 残留 `requestAnimationFrame` |
