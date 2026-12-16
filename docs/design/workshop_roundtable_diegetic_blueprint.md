# 工坊三仪殿 · 沉浸式圆桌（Diegetic Round-Table）实施蓝图

> 目标文件：`src/ui/workshop_hall_ui.js`（唯一受改源码）
> 设计基准视口：**390 × 844**（iPhone 14/15 类），等比兼容 375×667 / 375×812 / 360×780 / 430×932 / PC
> 交接口径：本文所有 `%` / `px` / 坐标 / 尺寸 / 素材路径均经命令行实测或脚本换算，可直接照抄编码；标注 `⚠` 的为不可偏离项。
> 读者：`@visual-engineer`（零歧义编码）、`@coordinator`（验收）

---

## 0. 硬边界与判据

> ## 修订通告 **R3（最终生效）** —— 对齐全已交付的 hero 底图
>
> **R1、R2、R2.1 已全部作废。** 唯一生效坐标表 = **§2.0-R3**。
>
> 原因：`@visual-engineer` 已将 `assets/pixel-production/workshop_roundtable_hero_9x16.png` 落盘（经本文独立复测：**780×1688、minAlpha=255、1,574,917 B**），
> 且**实际采用 `Y0 = 680`**（非蓝图原定的 820，也非 R2 的 588）。
> 因此场景带真实位置是 design **`340.0 .. 592.1`**，三仪实际落点见 §2.0-R3-3，**所有纵坐标以此为准**。
>
> 本文 §2.1 / §2.3–§2.6 及其中引用的全部 R1/R2 旧值，均仅作**推导过程**保留，**不得用于编码**；
> 生效值只有 §2.0 下的 **R3-1 … R3-12** 与文末「R3 关键坐标速查」。
>
> 另经逐行亮度剖面实测：交付的柜体带（design `592..844`）为**连续纯胡桃木肌理，无任何绘制好的拱龛、铭牌导轨或抽屉框**（design `592/762` 处仅 4–6 级自然明暗衰减，非结构边界）。
> → **全部结构由 DOM/SVG 定义**，这恰好满足主控 #14「PNG 内一个五金都不画」。也意味着下文任何分带调整**不需重生成 PNG**。
>
> **R3.1 校正（14:54）**：已按磁盘实测快照把三席 / 旅商 / Z4 / 顶部 / 蜡封 / Fever 全部对齐到代码常量（见 **R3-12**）。
> 此前 R3 初稿的 `622 / 636..744 / 640..684 / 748 / 98 / 166 / 232×72 / 262×112×44 / cx298 cy760 r26 / 90×90 刻盘` **一律作废**。

| 项 | 约定 |
|---|---|
| 唯一受改源码 | `src/ui/workshop_hall_ui.js` |
| 允许新增的构建产物 | `assets/pixel-production/workshop_roundtable_hero_9x16.png`（780×1688）、`scripts/build_workshop_hero_scene.py`、`tools/pixel_art/workshop_diegetic_benchmark.html`——均由指定负责人产出，本文只给规格 |
| 允许新增的 DOM class | 一律前缀 `awh-`；新增 ID 一律前缀 `awh-`；**不得**新增 `#normal-workshop-dispatch-overlay` 以外的顶层 ID |
| 零 Emoji | 交付后的 `workshop_hall_ui.js` 中不得出现任何 emoji 字符——实测现存 **26 个 emoji 字形**（19 个代理对：🔥×6 💎×4 🕯×3 📦×3 📖×1 🧩×1 🔮×1；7 个基本符号：⚔×2 ⚗×2 ✦×1 ⚠×1 ⚒×1），另有 U+FE0F 变体选择符 9 个与 `→` 1 个，需一并清理 |
| 零滚动 / 零裁切 | overlay `overflow:hidden`；舞台按 `min(vh/844, vw/390)` 等比缩放，永不裁边、永不产生纵向滚动 |
| 100% 不透明 | Z0 底图必须自身 alpha 全覆盖。交付 hero 实测 **minAlpha=255**、四角+中心实抽全 255；备选 `bg_combat_table_v2.png` 亦 minAlpha=255。任何状态下不允许底层战斗 HUD 透出 |
| 零回归 | 第三节「保护契约」为硬门禁，任何一条不满足即打回 |

---

## 一、现有高精素材像素尺寸与 9-slice 绑定清单

### 1.1 实测尺寸总表（`System.Drawing` 逐文件读取，2026-12-08）

#### `assets/ui/banners/`

| 文件 | 尺寸 | 体积 | 内容/用途 | 可绑定方式 |
|---|---:|---:|---|---|
| `round_title_panel_9s.png` | **600×200** | 158 KB | 古铜暗石铆钉章节铭牌 | **背景板**（四角全透明，**禁止** border-image） |
| `round_threat_plate_9s.png` | **420×72** | 38.9 KB | 镶红宝石威胁铭条 | **背景板**（四角全透明） |
| `round_banner_1..6.png` | 600×200 | 11.0–11.5 KB | 章节横幅（6 张） | 圆桌不采用 |

> **实测 alpha 证据（关键）**
> - `round_title_panel_9s.png`：画布 600×200，内容 bbox `x[6..593] y[4..195]`（588×192，边距 L6 T4 R6 B4）；四角 `(0,0)(599,0)(0,199)(599,199)` 与 `(12,12)` 全部 **A=0**；`(12,100)=A255`、`(300,12)=A255`、中心 `A255`。→ 这是**带透明圆角/收腰轮廓的整块浮雕板**，只能整体拉伸，不能九宫格。
> - `round_threat_plate_9s.png`：420×72，bbox `x[9..410] y[6..65]`；四角与 `(12,12)` A=0，`(12,36)=A251`。
> - 二者当前在 `src/styles/bitmap_ui.css` 中即按 `background: url(...) center / contain no-repeat` 使用（L1935 / L1950），与本判定一致。

#### `assets/ui/panels/`

| 文件 | 尺寸 | 体积 | 内容/用途 | 可绑定方式 |
|---|---:|---:|---|---|
| `bottom_panel_9s.png` | **512×160** | 8.0 KB | 底部收边板 | **真 9-slice**（全幅 A=180–246 均匀半透） |
| `top_bar_9s.png` | **512×128** | 6.9 KB | 顶栏板 | **真 9-slice** |
| `merchant_journey_topbar_runtime_candidate.png` | **1651×269** | 566.6 KB | 古铜发光管仪表条 | 背景板（四角透明，bbox `x[24..1626] y[24..244]`） |
| `truth_book_bg_9s.png` | **720×1280** | 1700.2 KB | 毛边星图羊皮纸（**100% 不透明**） | 羊皮纸纹理源（`background-size` 非等比裁切采样） |
| `gathering_ammo_panel_9s.png` | 180×140 | 4.4 KB | 弹药面板 | 真 9-slice（备选） |
| `rune_grid_bg_9s.png` / `rune_grid_v2_9s.png` | 320×320 | 141.3 / 205.9 KB | 符文网格板 | 圆桌不采用 |
| `rune_launcher_9s.png` / `rune_launcher_v2_9s.png` | 512×768 | 475 / 713.9 KB | 符文发射台 | 圆桌不采用 |
| `settings_modal_9s.png` | 480×640 | 402.5 KB | 设置弹窗 | 圆桌不采用 |
| `relic_overlay_bg.png` / `gameover_bg.png` / `replace_ammo_bg.png` | 720×1280 | 1404.8 / 1681.3 / 1363.4 KB | 全屏 9:16 场景底 | Path B 备选底 |
| `combat_console_left_wing_runtime_candidate.png` | 1189×966 | 1598.3 KB | 战斗控制台左翼 | 第四节迁移参考 |
| `combat_console_right_selected_runtime_candidate.png` | 956×944 | 1379.7 KB | 战斗控制台右翼 | 第四节迁移参考 |

#### `assets/ui/borders/`

| 文件 | 尺寸 | 体积 | 现行绑定（`bitmap_ui.css` 实测） |
|---|---:|---:|---|
| `border_common_9s.png` | 256×342 | 78.5 KB | `slice 48 48 48 48`，`width 6px`，`outset 2px` |
| `border_rare_9s.png` | 256×342 | 106.2 KB | 同上 |
| `border_epic_9s.png` | 256×342 | 104.5 KB | 同上 |
| `border_legendary_9s.png` | 256×342 | 130.4 KB | `slice 48 48 48 48`，`width 8px`，`outset 3px` |
| `border_cursed_9s.png` | 256×342 | 164.3 KB | `width 10px`，`outset 4px` |
| `border_*_raw.png` | 1056×1408 | 1646–2228 KB | 源图，运行时不用 |

> `border_legendary_9s.png` 实测：opaque 12.4% / transparent 54.5% / partial 33.1%，中心 `A=0` → **必须带 `fill`** 或另加底色，否则中心透明。

#### `assets/ui/icons/`

> **实测结论：`assets/ui/icons/` 根目录下没有任何 PNG**（仅 3 个子目录：`boss_preview` 18 张、`enemy_affixes` 28 张、`enemy_archetypes` 12 张）。
> ⚠ 因此**所有功能性图标（图鉴、超凡图鉴、碎片、直接开战、弹药库、旅商）必须走「内联 SVG 手绘」**，不存在可复用的通用图标位图。这是「零 Emoji」要求的直接技术依据。
>
> **唯一例外可用位图**：`assets/ui/icons/boss_preview/boss_*_tiny.png` 实测均为 **32×32**（chimera / devourer / glacies / ignis / mikro / ouroboros / tesla / viridis 共 8 只，另有 `boss_unknown_seal_tiny.png`）；`*_preview.png` 为 96×96。
> 允许在 Boss 威胁铭条左侧内嵌 **20×20** 的 `boss_<id>_tiny.png`（`image-rendering:pixelated`），由 `intel.bossName` 映射取值；映射缺省时回退内联 SVG 红宝石。**映射表必须按`s取得的中文名逐条列举，不得猜名。**

#### `assets/pixel-production/`

| 文件 | 尺寸 | 体积 | 质量判定 |
|---|---:|---:|---|
| `workshop.png` | 256×384 | 51.5 KB | 像素房间，可用作纹理 |
| `rooms/foundry.png` | 256×256 | 29.7 KB | 高精像素锻炉房（拱券+吊链+锻压机）— **Path B 主材** |
| `rooms/merchant.png` | 256×256 | 27.1 KB | 高精像素商摊房 — Path B 第 4 席主材 |
| `rooms/archive.png` / `relic.png` / `observatory.png` / `training.png` | 256×256 | 26.2–28.6 KB | 同上，全部 **A=255 全不透明** |
| `workshop_table/table_counter.png` | **368×156** | 4.4 KB | 弧形木桌（现行 `drawAlchemyRoundTableCanvas` 使用） |
| `workshop_table/prop_fractionator.png` | **144×152** | 2.2 KB | ⚠ 廉价扁平几何像素（线上失败截图元凶） |
| `workshop_table/prop_furnace.png` | **176×164** | 2.5 KB | ⚠ 同上 |
| `workshop_table/prop_anvil.png` | **160×132** | 1.4 KB | ⚠ 同上 |
| `workshop_table/prop_merchant.png` | **152×116** | 1.3 KB | ⚠ 同上 |
| `instruments/potion_alchemy_furnace_runtime.png` | 256×256 | 2.4 KB | 同级别廉价，不用 |
| `instruments/*`（其余 30 张） | 32×32 – 256×256 | 0.2–1.0 KB | 均 ≤1 KB，禁止用于圆桌主视觉 |

#### `assets/ui/backgrounds/`

| 文件 | 尺寸 | 体积 | alpha 实测 | 用途 |
|---|---:|---:|---|---|
| `bg_combat_table_v2.png` | **720×1280** | 1287.2 KB | **minAlpha=255，<250 采样占比 0.00%** | ⚠ **Z0 全屏石室底基（唯一满足 100% 不透明且 9:16 的原生素材）** |
| `bg_main_canvas.png` | 720×1280 | 1239.9 KB | minAlpha=1，11.61% 半透 | 不可作为不透明底 |
| `bg_combat_emitter_zone_v2.png` | 720×220 | 239.8 KB | — | 备选纹理 |
| `bg_emitter_zone.png` | 720×220 | 164.8 KB | — | 备选纹理 |

**主控参考图（Path A 唯一外部输入）**
`C:\Users\Administrator\.gemini\antigravity\brain\862449b6-9422-488b-ab73-0495f2c58c62\.user_uploaded\media_1796701214251_0969cf9c.jpg` → 实测 **1024×576**。

**Path A 目标产物**：`assets/pixel-production/workshop_roundtable_hero_9x16.png`，**780×1688**（= 390×844 @2x）。
> 截至本文撰写时该文件**尚不存在**（`Test-Path` = MISSING）。因此代码必须默认走 Path B/Painted，Path A 就绪后一次常量切换即可接管。

### 1.2 绑定规则（零歧义）

```
规则 R1｜真 9-slice：只有 bottom_panel_9s / top_bar_9s / gathering_ammo_panel_9s / border_*_9s
        → 允许 border-image: url(...) N fill;  N 取实测 48（border_*）/ 32（bottom_panel）
规则 R2｜背景板：round_title_panel_9s / round_threat_plate_9s / merchant_journey_topbar_runtime_candidate
        → 只用 background-image + background-size:100% 100% + background-repeat:no-repeat
        → 严禁 border-image（四角 A=0 会被 slice 切出透光缺口）
规则 R3｜纹理采样：truth_book_bg_9s 用 background-size: 300% 300% + background-position 取样
        → 允许非等比（羊皮纸为随机纹理，各向异性不可见）
规则 R4｜像素素材（pixel-production/**）一律 image-rendering: pixelated；
        Path A 生成的 hero（写实渲染）必须 image-rendering: auto
```

### 1.3 与 390×844 圆桌的可用性判定

| 素材 | 判定 | 落地位置 |
|---|---|---|
| `round_title_panel_9s.png` | ✅ 采用，**等比**缩放到 **256×85**（600:200 = 3:1；R2.1 紧凑单排，取代 R1 的 342×114） | Z2 章节铭牌 `(10,10)` |
| `round_threat_plate_9s.png` | ✅ 采用，**等比**缩放到 **370×63**（420:72 = 5.833:1；取代 R1 的 374×64） | Z2 Boss 威胁铭条 `(10,98)` |
| `truth_book_bg_9s.png` | ✅ 采用，`300% 300%` 取样纯羊皮纸区（源区约 x144–384 / y341–768） | Z2 NPC 便签 |
| `bg_combat_table_v2.png` | ✅ **强制采用**为 Z0 不透明底基 | Z0 base |
| `rooms/{foundry,merchant,archive,relic,observatory,training}.png` | ✅ 采用为 Path B 壁龛贴图 | Z0 Path B |
| `border_legendary_9s.png` | ⚠ 备选：仅用于 PC 模式画框，必须 `fill` + 底色 | Z4（PC only） |
| `prop_fractionator/furnace/anvil/merchant.png` + `table_counter.png` | ⚠ **保留在源码中（测试门禁）但运行时不显示**（见 §3.5） | 无 |

---

## 二、390×844 竖屏四层空间透视与 Z-Layer 坐标表

### 2.0 设计坐标系与缩放契约 ⚠

所有坐标都写在 **390×844 的「设计空间」**（design px）里。运行时等比缩放，永不裁切：

```css
#normal-workshop-dispatch-overlay {
    --awh-s: min(calc(100dvh / 844), calc(100vw / 390));   /* ⚠ 唯一缩放源 */
}
#normal-workshop-dispatch-overlay .awh-stage {
    position: absolute; left: 50%; top: 50%;
    width: 390px; height: 844px;
    margin: -422px 0 0 -195px;                 /* 居中，不用 transform-origin 抖动 */
    transform: scale(var(--awh-s));
    transform-origin: center center;
    overflow: hidden;
    background: #05060a;                        /* 兜底不透明 */
}
```

- 390×844 手机：`--awh-s = 1`，舞台 = 全屏。
- 375×812：`--awh-s = 0.9621` → 375.2×812（满宽，零裁切）。
- 430×932：`--awh-s = 1.1043` → 430.7×932（满宽，零裁切）。
  （常见手机构图比集中在 0.4614–0.4621，与 390/844=0.46209 几乎相同，因此按高度缩放即等于满宽。）
- `body.pc-mode` 或 `100vw/390 > 100dvh/844` 时：舞台居中成「立体透视箱」，四周由 `.awh-ambient` 铺满：
  ```css
  .awh-ambient { position:absolute; inset:-40px; background:url(hero) center/cover no-repeat;
                 filter: blur(26px) brightness(.32) saturate(.7); }
  ```
  → 四周依然 100% 不透明，不会露出战斗 HUD。

**垂直分带总览（design px，全部为绝对坐标）**

| 带 | y 区间 | 高度 | 内容 | 图层 |
|---|---:|---:|---|---|
| 暗石穹顶 | `0 – 410` | 410 | 拱券、悬链、悬吊红瓶、壁龛烛、章节铭牌、图鉴印章、威胁铭条、NPC 便签、弹药库铜牌 | Z0 + Z2 |
| 后墙拱龛 + 三仪 | `410 – 585` | 175 | 三座器物本体（画在底图内）、Fever 余烬刻盘 | Z0 + Z3 |
| 桌面 | `585 – 662` | 77 | 镶金法阵、工具、旅商席位/空龛 | Z0 + Z3 |
| 桌沿 + 柜体 | `662 – 844` | 182 | 胡桃木前缘、双抽屉、火漆战书、铜牌铭刻带 | Z0 + Z4 |

---

### 2.0-R3｜**最终生效坐标表**（实测对齐已交付 hero 底图）

#### R3-1 核心常量（唯一，与 `build_workshop_hero_scene.py` 实际参数一致）

```
sx = sy = 780 / 891 = 0.875421        # 等比，零扭曲（CROP = REF.crop((72,0,963,576))）
Y0 = 680                               # 已交付 PNG 的真实场景带顶（hero 坐标）
designX(nativeX) = (nativeX - 72) * 0.4377105
designY(nativeY) = (680 + nativeY * 0.875421) / 2 = 340 + nativeY * 0.4377105
```

场景带：hero `680..1184.24` ↔ design **`340.0 .. 592.1`**（高 252.1 design px）。

#### R3-2 垂直分带（生效）

| 带 | design y | 高 | 内容 |
|---|---:|---:|---|
| 穹顶 | `0 – 340` | 340 | 单张 `bg_combat_table_v2` 冷调靛蓝双色调 + 顶部控件（**收束 246**）；`246–394` 留给拱顶/铁链/紫烟 |
| 三仪 + 桌面 | `340 – 592` | 252 | 紫烟 `340–419` / 分馏仪 `396–526` / 熔炉 `417–515` / 铁砧组 `491–539` / 桌面 `513–592` |
| **厚桌沿** | `592 – 628` | 36 | 弧形桌沿下挂 + 三仪黄铜铭牌 **`592–628`**（铭牌正好填满整带） |
| 旅商席 | `634 – 746` | 112 | 单框两态；88px 人像 + 上下各 12px；空席同框内 44px 微暗铜牌 + 炮烛 |
| 柜体抽屉 | `750 – 844` | 94 | 左抽屉 `12–186` / 右抽屉 `200–378`，`752–818`；蜡封 `745–805`；底沿 `820–844` |

> 与主控 #14 的 3 处差异（已用实测裁定，请以本表为准）：
> 1. 主控说「铭牌导轨 592..626」，实测为 `592..628`（差 2px）；铜牌实际 `bottom:0; height:36` → **`592..628`**，正好填满整带。
> 2. 主控说「旅商区 634..686」（52px），但到访态要嵌 `renderMerchantPortraitHtml({size:88})` 的 **88px 人像**，52px 放不下。
>    → 落盘为 **单框 `634..746`（112px = 88 + 2×12）**，空席与到访**共用同一框**，不再分两套高度。
> 3. 主控说「抽屉与火漆 696..834」，但旅商占到 `746`，696 起的抽屉必然重叠。→ 落盘为 **`750..844`**（抽屉 `752–818` 高 66px、蜡封 60px 上探到 `745`、底沿 `820–844`）。
> 4. 主控 #18 又把人眼实审的顶部控件全部重排（威胁条下移至 102、便签 172/230×74、弹药库 258/116×46），**收束从 238 改为 246**；见 **R3-5**。

#### R3-3 参考图实测锚点（按 R3-1 换算，独立复测值）

| 构件 | native x/y | **design x/y** |
|---|---|---|
| 分馏仪整体 | x150..350 y128..425 | **x34.1..121.7  y396.0..526.0** |
| 熔炉穹顶 | x400..655 y175..400 | **x143.6..255.2  y416.6..515.1** |
| 炉臆（炉火） | x455..570 y280..385 | **x167.6..218.0  y462.6..508.5** |
| 紫烟柱 | x440..600 y0..180 | **x161.1..231.1  y340.0..418.8** |
| 铁砧 | x675..790 y345..418 | **x263.9..314.3  y491.0..523.0** |
| 工具锉刀堆 | x620..830 y400..445 | **x239.9..331.8  y515.1..534.8** |
| 提灯火盆 | x830..935 y295..405 | **x331.8..377.7  y469.1..517.3** |
| 符文石印 | x905..985 y400..455 | **x364.6..399.6  y515.1..539.2** |
| 镶金法阵 | x395..655 y398..462 | **x141.4..255.2  y514.2..542.2** |
| 桌面上后沿 | y396..404 | **y513.3..516.8** |
| 桌面前沿（弧形） | y570..576 | **y589.5..592.1** |
| 悬吊红瓶 | x760..795 y105..180 | **x301.1..316.5  y386.0..418.8** |
| 壁钉羊皮纸 | x905..1005 y130..250 | **x364.6..408.4  y396.9..449.4** |
| 拱龛三姗 | x735..875 y235..295 | **x290.2..351.5  y442.9..469.1** |

#### R3-4 交付 PNG 分带亮度（独立复测，与工程声明一致）

| 带 | hero y | 本文实测平均 L | 工程声明 |
|---|---|---:|---:|
| vault（穹顶） | 0..680 | **14.0** | 14.3 |
| scene（三仪） | 680..1184 | **49.7** | 51.8 |
| cabinet（柜体） | 1184..1688 | **14.2** | 14.6 |

> 采样步长差异导致的 0.3–2.1 级偏差属正常。三带均无“死黑”（<8）也无“灰白雾”（>70），符合主控 #14 要求。


#### R3-5 Z2 顶部控件（**代码实测，2026-12-08 14:35 快照**）

| 元件 | `left` | `top` | `w` | `h` | design y | x 区间 | 关键细节 |
|---|---:|---:|---:|---:|---|---|---|
| `.awh-title` 章节铭牌 | 10 | 10 | 256 | 85 | 10–95 | 10–266 | 3:1 等比；`padding:0 10px 22px`（下 22px 是浮雕底沿，文字不得压上去） |
| `.awh-seal-btn[data-nwd-transcendent-codex]` 超凡图鉴 | 274 | **16** | 48 | **60** | 16–76 | 274–322 | 高 60 ≠ 48：内含 16px 链环 + 44px 印章盘 |
| `.awh-seal-btn[data-nwd-codex]` 图鉴 | 328 | **16** | 48 | **60** | 16–76 | 328–376 | 同上 |
| `.awh-boss-strip` 威胁铭条 | 10 | **102** | 370 | 63 | 102–165 | 10–380 | `padding:0 48px 0 54px`：左圆章 10–55 / 右红宝石 350–380 各留 ≥14px |
| `.awh-whisper-strip` NPC 便签 | 16 | **172** | **230** | **74** | 172–246 | 16–246 | `rotate(-0.8deg)`；顶部 `.awh-whisper-nail` 9×9 居中铆钉 |
| `.awh-vault-btn` 弹药库铜牌 | **258** | **178** | **116** | **46** | 178–224 | 258–374 | **`rotate(1.5deg)`——有旋转**，碰撞校核取外接框 |

- **顶部收束 = 246**（便签底边）；`246..394` = **148px** 完整留给暗石穹顶 + 铁链 + 紫烟，最近席顶 394，零交叉。
- 碰撞校核（vault 旋转 +1.5° 后外接框 `255..377 / 175..227`）：六件全部零重叠；右上角 `x376..390 / y0..246` 留 14px 不贴边。
- ⚠ **`.awh-title-chain`（`left:359; top:0; 14×300`）是「银白长针」的残留死规则**（链环已移入 `.awh-seal-chain`）。若仍存在，它会在 x359 画一条 300px 竖条并顶到威胁条右端——应删除。
- 与 R3 初稿（98 / 166 / 172 / 112×44 / 收束 238）的 2–16px 位移，来自主控 #18 人眼实审裁定 + `@redteam-verifier` #20 的像素剖面（左圆章亮团止于显示 x≈50），**以本表为准**。

#### R3-6 Z3 席位热区（**代码实测**）

| 席位 | `left` | `top` | `width` | `height` | 底边 | 铜牌（`bottom:0; height:36`） |
|---|---:|---:|---:|---:|---:|---|
| `.is-seat-left`（grind） | 18 | **394** | 114 | **234** | 628 | **592–628** |
| `.is-seat-center`（fusion / regrind_or_pack） | 138 | **420** | 114 | **208** | 628 | **592–628**（铭牌 `left:-6px` → x132..252，行宽 122px） |
| `.is-seat-right`（rune_forge） | 252 | **458** | 132 | **170** | 628 | **592–628** |
| `.is-seat-front` 到访 / 空席（**同一框**） | **116** | **634** | **158** | **112** | 746 | 710–746（`left/right:9px` 内收，落拱槽底） |

- 三席铜牌 `592..628` **恰好填满厚桌沿带 592..628**（= `DOM_ZONES.plate_rail`），与底图零错位；铭牌 `::before` 的 9px 压顶阴影升到 `583..592`，形成「桌沿压在铭牌上」。
- 三席底 628 → 旅商顶 634 = **6px**；旅商底 746 → Z4 顶 750 = **4px**。全链零重叠。
- **旅商 112px 高 = 88px 人像 + 上下各 12px**（`112 = 88 + 2×12` 恰好），不再需要两套不同高度的席位。空席复用同一框，内部为 44px 微暗铜牌 + 炮烛烛台，无悬浮黑框。
- **Fever 已不是 90×90 刻盘**，而是 **52×9 弧形刻度条 + 文本读数**（`.awh-fever-gauge` / `.awh-fever-readout`），只挂在 center 席铜牌内。→ **蓝图不再给刻盘圆心坐标**，任何 90×90 圆盘方案作废。
- 中席铭牌 `left:-6px`（#33 已落盘）→ x 区间 `132..252`：与左席铭牌右缘 132 **重叠 0**、与右席 `252..384` 也 0；行宽 `114 → 122px`（按 11px×4字 48 + 图标 11 + gap 4 + badge 45 + gap 4 = 112 算，余量 **10px**，字体回退到 Microsoft YaHei 也不会硬切半个汉字）。


#### R3-7 Z4 抽屉带（**代码实测**）

容器 `.awh-z4`：`left:0; top:750; width:390; height:94; z-index:4`

| 元件 | `left` | `top`（绝对） | `w` | `h` | design 区间 |
|---|---:|---:|---:|---:|---|
| `.awh-apron-shadow` | 0 | 750 | 390 | 16 | 750–766 |
| `.awh-footer` | 0 | 752 | 390 | 68 | 752–820 |
| `.awh-drawer-panel` 左（碎片抽屉） | 12 | 752 | 174 | 66 | x12–186 / 752–818 |
| ↳ `.awh-footer-hint` | 12 | 759 | 174 | 20 | x12–186 / 759–779 |
| ↳ `.awh-frag-handle` | 居中（`left:50%; ml:-20`） | 798 | 40 | 20 | x77–117 / 798–818 |
| `button.awh-skip-combat-btn` 右（火漆战书） | 200 | 752 | 178 | 66 | x200–378 / 752–818 |
| ↳ `.awh-wax-disc` 火漆蜡封 | **192** | **745** | 60 | 60 | x192–252 / **745–805**（`left:-8px`，已避开左抽屉） |
| ↳ `.awh-combat-text` | 238 | 766 | 116 | — | x238–354 |
| ↳ `.awh-combat-sub` | 238 | 787 | 116 | — | x238–354 |
| `.awh-plinth` 柜体底沿 | 0 | 820 | 390 | **24** | 820–844 |

- **蜡封 60px 直径（r30）在右抽屉左缘**（`left:-8px` → x192–252），上探到 745：与旅商席底 746 **重叠 1px**（有意，视觉上正是「蜡封压住木沿下缘」；z4 > z3，到访态人像区 y646–734 不受影响）。
- ✅ **原 6px 缺陷已修**（#30 报、#33 落盘）：旧 `left:-20px` 时蜡封 `x180..240` 与左抽屉 `x12..186` 在 `752..805` 重叠 **6×53px**；现 `left:-8px` → `x192..252`，与左抽屉留 **6px** 安全距。
- 与右抽屉文字不撞：`.awh-combat-text` 在 116px 盒内居中，15px×4 字 + .06em 实占 `x264..328`，蜡封右缘 252 → **净距 12px**。
- 左抽屉 12–186 / 右抽屉 200–378 → **中缝 186..200（14px）**，与桌面中轴 x195 对齐。
- 底沿 24px（820–844）比 R3 初稿的 14px 更厚，更接近参考图的柜底踢脚；`border-top:1px` 是唯一残留的扁条气味，可改为 2px 内凹棱。
- 抽屉面高度只有 66px，但**可点区域是整块 `button` 178×66**（≥44px 触控 ✓）；碎片抽屉 `pointer-events` 在 `.awh-drawer-panel` 上为 auto，`href` 式跳转不改。


#### R3-8 Z1 光影锚点（**生效值**，全部对齐 PNG 已烘焙光斑）

> 交付 hero 在合成阶段已烘焙 5 处光斑（`scripts/build_workshop_hero_scene.py:429–438`，hero 坐标 → design = ÷2）。
> **Canvas 引擎不得另立圆心**，否则与烘焙光斑形成双亮芯（肉眼=「两团火」）。
> 下表「烘焙圆心」= 脚本实读；「实测依据」= 本文对交付 PNG 的独立像素扫描（阈值见列）。

| 效果 | **Canvas 锚点 (design)** | 半径 / 尺寸 | 烘焙圆心（脚本 hero→design） | 实测依据 |
|---|---|---|---|---|
| 炉膛炽光脉动 | **(196, 486)** | r150，呼吸 ±6%（1.6s 周期） | (392,972) ↔ (196,486) | `R>190∧G>110` 热像素密度峰 **y491–497**（n=40/34），次峰 y527–536（桌面反射） |
| 桌面暖光池 | **(196, 546)** | 220×52（= `440×104` hero） | (392,1092) ↔ (196,546) | 中心列亮度 y524–540 达 **137–168**（全幅最亮），y560 后 12 行内跌回 49 |
| 翡翠瓶起泡 | **(63, 493)**，气泡上浮 496→478 | r26 | (126,986) ↔ (63,493) | `G>70 ∧ G−R>12 ∧ G−B>6` 像素**仅**存在于 y482–506（n 峰 33 @ y490–494） |
| 右提灯闪烁 | 焰心 **(356, 507)**；光晕圆心按 (350,489) | 焰 r8 / 晕 r52 | (700,978) ↔ (350,489) | 右侧 `R>200∧G>120` 独立簇 **y501–513**（meanX≈355.6） |
| 后墙拱龛烛 | **(298, 456)** 与 **(344, 456)**；烘焙单光晕 (310,462) | 焰 r5 / 晕 r34 | (620,924) ↔ (310,462) | 暖烛像素落于 x∈{297,298,299}、{340,341,345,346,347}，y452–462 |
| 紫烟发射 | **(196, 420)**，升向 y≈300 | 柱宽 96，12–16 粒/秒 | —（未烘焙） | 全幅亮度 **396→400 由 16.5 跃至 23.0** → 烟柱顶界实测 ≈ y400 |
| 镶金法阵微光 | **(198, 528)** | 116×28，呼吸 ±4% | —（未烘焙） | 中心列 y512–536 二次抬升；法阵实占 y514–542（R3-3） |
| 铁砧星火 | **(288, 508)** | 3–5 粒/次，r1.2–2.2，重力 0.08 | — | 铁砧实占 y491–523，工具堆 y515–535（R3-3） |
| 悬吊红瓶 | **(309, 402)** | 摇摆 ±1.5°，周期 5.2s | — | 暖色小簇 y386–419（R3-3） |
| 席位聚光（单席 hover/active） | grind **(78,461)** / fusion **(198,466)** / rune **(320,516)** / merchant **(178,690)** | r110–120，`1 → 0.34` 乘性压暗 | — | 器物实测框（R3-3）+ 席位框（R3-6） |
| 全局暗角 | 中心 **(195, 472)**，r190 起暗 → r545 满值 | r545 处 −40%（在视口外）；**屏内四角 d≈420 → 实测约 −21%** | `radial_mask((W*.5, H*.56), 380, 1090, invert)` → `255 − v*0.40` | `grade_scene` 第 451–459 行；屏内角点距 √(195²+372²)=420 |

**四条硬约束（违反即视为未达标）**

1. **禁止再叠一层暗角**。PNG 已含椭圆暗角（屏内四角约 −21%）；Canvas 只允许在「单席聚光」态**加深**，且必须 `globalCompositeOperation='multiply'` + `rgba(0,0,0,α)`，`α ≤ 0.28`。叠加后屏内最暗处系数 = `0.79 × 0.72 = 0.57`（约 **−43%**）；再深柜体木纹就读不出来了。**非聚光态（默认态）Canvas 不得发任何压暗，α 必须为 0**。
2. **暖光只用 `lighter`**，单帧累计 alpha ≤ 0.10。验收阈值：加光后 scene 带平均亮度仍 **≤ 62**（交付实测 49.7，余量 25%）。
3. **紫烟必须与烘焙烟衔接**：底图烟柱顶界实测 y≈400，Canvas 发射点必须在 **y420**（重叠 20px）起，向上按 `alpha = 1 − (420 − y)/120` 线性淡出，**y=300 归零**；发射点不得高于 y400，否则出现「断头烟」。
4. `prefers-reduced-motion: reduce` 时**只保留**炉膛炽光静态 r150 与暗角，关闭烟雾/气泡/星火/烛摇/提灯闪烁；`cancelAnimationFrame` 必须在 `closeAlchemistWorkshopHall` 与 `visibilitychange(hidden)` **双点**清理（§3.4 B9），且 `aria-hidden="true"` + `pointer-events:none`。

> 冷凝管铜光（旧 R2-8 的 `(78,384)→(112,354)→(112,424)`）在交付 PNG 中已由 `bg` 自身高光呈现，**Canvas 不再重绘**，避免与铜管贴图错位。

#### R3-9 Z0 合成配方（**实际落盘实现**，逐行对应 `scripts/build_workshop_hero_scene.py`）

> R2-9 的「5 层镜像拱肋平铺 + APRON / GROOVE / CABINET 三段平涂面板」已被主控 #14 否决，**整段删除，不得复活**。
> 现版由 `@visual-engineer` 落盘；下列参数全部从脚本**实读**（含行号），不是设计意图转述。

```
AT = 2                 HERO = 780 × 1688
CROP = (72, 0, 963, 576)  → 891 × 576
S_SCALE = 780 / 891 = 0.875421      BAND_H = 504      BAND_Y = 680
换算：designX = (nativeX − 72) × 0.4377105
      designY = 340 + nativeY × 0.4377105
      hero    = design × 2

[1] 底基（全不透明，唯一保证 minAlpha=255 的层）
    bg_combat_table_v2.png(720×1280) → k = max(780/720, 1688/1280) = 1.31875 → 950×1688
    → crop(85, 0, 865, 1688)                    ← 水平居中
    → L(灰度) → LUT gamma 0.50（只抬明度）→ UnsharpMask(3, 95, 2)
    → ImageOps.colorize(black #04060b, mid #141a30, white #60709c)   ← 冷调靛蓝双色调，永不出灰白
    → × 竖直明度曲线（RGB 乘数，逐档余弦插值）
       0.00 (186,186,194) · 0.10 (176,178,190) · 0.26 (208,210,220)
       0.44 (238,238,246) · 0.60 (255,255,255) · 1.00 (255,255,255)
    → × 左右各 60px 收边（−(70·(1−i/60)^1.5)）

[2] 场景带（唯一尺度源）
    CROP → 水印补丁：DST 局部 (806,498)-(891,576) ← SRC (713,498)-(798,576)
                      水平镜像 + top/left 10px 余弦羽化 + GaussianBlur(0.4)
    → resize 780×504 → Color ×0.96 / Contrast ×1.05 / Brightness ×1.02
    → paste at (0, 680)，**单次 top=124 余弦羽化**
    （脚本 paste_band 用的是 124，不是主控 #14 口述的 120；以脚本为准，差异不可见）

[3] 暗铁垂链（把原图链从 y=680 续到 y=0，接缝落在场景带内部）
    for (cx, w) in ((152, 9), (622, 8)):        ← hero px ↔ design x76 / x311
        环高 21、步进 15、摆幅 sin(y*0.017 + cx) * 1.6
        末 200px：fade = ((680 − 6 − y)/194)^1.5，alpha = 196·fade
        正环 fill #07080c / outline #282e3c(2px) / 内高光 #687288@.42
        侧环 fill #050609 / outline #1e222d(2px) / 内高光 #586278@.30
    ✳ 全程只用「暗铁」色，不含任何灰白高光 —— 主控 #14 明令禁灰白雾

[4] 柜体（hero 1148..1688 ↔ design 574..844）—— **采样真实木纹，不画任何五金**
    ch = 540
    采样源（参考图原生坐标，纯竖板区，已避开拱梁弧线 / 中央浮雕 / 水印）：
        (300,380,536,576) 与 (600,690,536,576)
        及其 y+3 / y−3 变体，交替水平镜像 → _plank_row(th=100)
    纵向错缝平铺：y 从 −80 起步，步进 th − 58 = 42；偶数行 row_a / 奇数行 row_b
        首块硬贴，其余 top=58 余弦羽化；每块 Brightness ×(0.975 + 0.05·rand)
    → Brightness ×2.0 → Color ×1.30 → GaussianBlur(1.3) → Contrast ×0.96 → Brightness ×0.82
    → × 横向暖暗起伏 0.80 + 0.20·cos(π(p − 0.42)·0.95)
    → × 纵向明暗六档（R 通道值，G/B 依次 −2 / −5）
       0.00 42 · 0.16 112 · 0.40 182 · 0.64 168 · 0.88 112 · 1.00 72
    → 3 条软竖缝 @hero x146 / x383 / x612（宽 3–5、alpha 26–46、±6 抖动、模糊 1.5）
    → curved_top_mask(y_top = −22, ramp = 64, arc = 10) 贴入 (0, 1148)
    桌沿下挂深投影：hero y1128..1278，alpha 150 → 0（1.6 次幂）
    中央炉火余温：add_glow(392, 1268, 300×150, #ff8a30, 0.085, blur=90)
    收边：左右各 96px、底部 80px 乘性压暗
    ✳ **PNG 内零五金**：无拱龛、无铭牌导轨、无抽屉框、无拉手 —— 本文已逐行实测证明
      （design 592 / 762 处仅 4–6 级自然明暗衰减，非结构边界；cabinet 是高连续裸木）
    ✳ 因此 §2.0-R3 的任何分带微调 **不需要重跑脚本、不需要重生成 PNG**

[5] 全局整合 grade_scene（这一步之后 PNG 自身「已经有光」）
    暖光 lighter：(392, 972, r230×140, #ff8428, .30)   炉膛炽光  ↔ design (196,486)
                  (392,1092, r440×104, #ff9234, .22)   桌面暖光池 ↔ design (196,546)
    冷亮 lighter：(126, 986, r38, #3ae28a, .36)        翡翠药液  ↔ design (63,493)
                  (700, 978, r34, #ffbe60, .26)        右提灯    ↔ design (350,489)
                  (620, 924, r22, #ffb058, .20)        壁龛烛    ↔ design (310,462)
    左右各 74px 冷压（−(255−26)·(1−i/74)^1.45）
    椭圆暗角 center(390, 945) r380→r1090，最深处 ×0.60（即 −40%；满值半径在视口外，屏内四角仅到 −21%）
    × 均匀颗粒 noise σ=14、混合 0.09
    ✳ 由此，**Canvas 层只做「动态增量」**，不得重设光心（见 R3-8 硬约束 1、2）

[6] 产物断言 assert_output（分两类，不要混淆）
    ◆ 硬断言（不满足 → ok=False → main 中 exit 1）
        size == (780, 1688)        alpha extrema == (255, 255)
        四角 (0,0)(779,0)(0,1687)(779,1687) + 中心 (390,844) alpha == 255
    ◇ 软告警（只 log WARN，不阻断构建）
        band mean luma 三带均 ≥ 10
        seam: 相邻行亮度最大跳变 ≤ 6.0
        bytes ∈ [700_000, 1_900_000]
```

**本文独立复验（与脚本日志一致）**

```
780 × 1688 ｜ minAlpha = 255 ｜ 1,574,917 B ｜ 四角 + 中心 A = 255
band mean L: vault 14.0 · scene 49.7 · cabinet 14.2
```

**DOM 分区常量**（脚本 `DOM_ZONES`，与 §2.0-R3-2 同源 —— 代码里请直接引用同一组数，不要各自写死）

```
plate_rail     (592, 628)
merchant_niche (634, 746)
drawer_bank    (750, 820)
plinth         (820, 844)
```

> 注意 `plate_rail` 的 592 与 `R3-2` 表一致；`merchant_niche 634..746` 是**单框两态共用**（空席也在同一框内渲染 44px 微暗铜牌），不再拆分壳值；`drawer_bank 750..820` 是抽屉面板带，`plinth 820..844` 是柜底踢脚（24px）。

#### R3-10 与 `diegetic_tokens.css` 的变量归属（避免两套色板打架）

`@art-director` 已在 `src/styles/diegetic_tokens.css` 提供 **134 个 `--alch-*` 变量**。因此：

- **材质色一律用 `--alch-*`**（D1 胡桃木 / D2 铸铁 / D3 氧化黄铜 / D4 羊皮纸 / D5 玻璃 / D6 炼金辉光），本文 §3.5 列的 `--awh-walnut` / `--awh-brass` / `--awh-wax` 等**降级为可选别名**，**不得重复定义色值**。
- `--awh-*` 只保留**几何/布局**用途：`--awh-s`（缩放）、`--awh-z0`…`--awh-z4`（层号）。
- 若 `--alch-*` 缺某色，在 `workshop_hall_diegetic.css` 内用 `--awh-<name>: var(--alch-<closest>)` 桥接，不新造色值。

#### R3-11 样式装载顺序陷阱（**会造成“改了 CSS 没生效”**）

`index.html` 引入的 `workshop_hall_diegetic.css` 在 head 中先解析；而 `ensureWorkshopHallStyles()` 在运行时把 `<style id="alch-workshop-hall-styles">` **追加到 head 末尾**——同等特异性下**注入块胜出**。

因此 R2 要求：
1. **注入块必须重写**：删除全部旧布局/旧颜色规则（§3.5 清单），只保留三件事：
   ① `--awh-s` 与布局变量兜底；② `.awh-stage.is-entering { backdrop-filter: blur(6px); }`（门禁字符串必须留在 `workshop_hall_ui.js` 内）；③ `validate_v152` 要求的那条 `.awh-stations.is-grid-4 button.awh-card` + `flex-direction: column !important`。
2. 其余全部视觉规则写进 `workshop_hall_diegetic.css`，并对需要压过 px-kit 的规则继续用 `html.art-pixel.px-kit-ready` 前缀 + `!important`。
3. 不得删除 `ensureWorkshopHallStyles()` 及其幂等守卫（`closeAlchemistWorkshopHall` 不回收该 style，重复挂载依赖此守卫）。

#### R3-12 与磁盘代码的最终对齐口径（防 `__awhCheck()` 对不上）

本版全部几何已按**磁盘实测快照**（`workshop_hall_ui.js` 14:35 / `workshop_hall_diegetic.css` 14:40 / hero PNG 14:02）改写。三条铁律：

1. **几何唯一源 = 代码常量**：`AWH_DESIGN / AWH_SEAT_BOX`（JS:86–94）+ `ensureWorkshopHallStyles()` 注入块。本文 R3-2 / R3-5 / R3-6 / R3-7 / 附录的数字与它们**逐值相同**。将来调坐标：**先改常量，再改本文**，不要反过来。
2. **`AWH_ANCHOR`（JS:97–103）与 R3-8 的光斑锚点允许差 10–15px**：`grind 66,470` vs `78,461`、`rune 306,512` vs `320,516`、`merchant 195,690` vs `178,690`、`AWH_FLASK 48,496` vs `63,493`、`AWH_ANVIL_SPARK 286,520` vs `288,508`；而 `AWH_FURNACE 196,486` 与 `AWH_LANTERN 350,489` **完全一致**。→ **以代码常量为运行值**；R3-8 只负责「不许另立圆心」与烘焙圆心出处。
3. **本文不得再出现第二套坐标系**。新增任何 DOM 节点，坐标必须写进 `AWH_SEAT_BOX` 或注入 CSS 块，并**同步本表**；否则 `__awhCheck()` 与文档必然漂移（`@redteam-verifier` #26 的 P2 就是这么来的）。

> 本轮一次性校正的历史漂移：三席底 `622→628`、旅商 `636..744→634..746`、Z4 `748→750`、铜牌 `596..622→592..628`、顶部 `98/166→102/172`、收束 `238→246`、蜡封 `cx298 cy760 r26 → (180,745) 60×60`、Fever `90×90 刻盘 → 52×9 刻度条`。
> **R3.2 追平（15:02，#33 落盘）**：蜡封 `left:-20 → -8`（x180..240 → **x192..252**，消除 6×53 重叠）；中席铭牌 `left:-8 → -6`（x130..252 → **132..252**，与左席 2px 压边归零）。两值已同步 R3-6 / R3-7 / 附录。

---

### 2.1 Z0-A｜Path A：9:16 定制高清底图合成配方

> ⚠ 本节已整体作废（R2 推导中间态）。**实际落盘实现见 §2.0-R3-9**：`Y0 = 680`（design 340）、柜体起点 hero `1148`（design 574）。
> 以下仅保留作推导过程参考，任何数值不得照抄。

产物：`assets/pixel-production/workshop_roundtable_hero_9x16.png`，**780×1688**（RGBA，**无任何 alpha<255 的像素**）。

#### 输入

```
IN_REF   = 用户理想参考图 (1024×576)
IN_SHELL = assets/ui/backgrounds/bg_combat_table_v2.png (720×1280, 全不透明)
```

#### 步骤 1｜不透明底基（保证 100% 遮挡）

```
k = max(780/720, 1688/1280) = 1.318750
resize IN_SHELL → 949 × 1688 (LANCZOS)
crop  水平居中 x[84 .. 864]（宽 780），y[0 .. 1688]
→ BASE(780×1688)，alpha 恒 255
```

#### 步骤 2｜参考图场景带（等比，唯一尺度源）

```
CROP    = IN_REF.crop((72, 0, 963, 576))            # 891 × 576
S       = 780 / 891 = 0.875421                       # ⚠ 水平等比因子
BAND_H  = round(576 × S) = 504
```

**水印克隆补丁（必须在缩放前做）**——参考图右下「豆包AI生成」实测位于 native `x 890–1015, y 535–570`，而 `x≤963` 的裁切**仍会带入 `x 890–963`**，必须在 CROP 局部坐标覆盖：

```
PATCH_DST = (810, 505) – (891, 576)      # 81 × 71，CROP 局部坐标
PATCH_SRC = (700, 505) – (781, 576)      # 取干净桌沿木纹，水平镜像后贴入
FEATHER   = 9 px 高斯 alpha mask（其它三边 0，仅左/上羽化）
```

（校验：CROP 局部 `810–891` ↔ native `882–963` ⊇ 水印可见区 `890–963` ✅；
`PATCH_SRC` ↔ native `772–853, y505–576` 为纯木纹区，无工具、无金法阵 ✅）

```
CROP → resize 780 × 504 (LANCZOS)
paste onto BASE at (0, 820)                          # ⚠ Y0 = 820
→ 场景带占据 hero y[820 .. 1324] ↔ design y[410 .. 662]
```

**接缝处理（三边）**

| 边 | 处理 |
|---|---|
| 上边 y=820 | 40px 线性 alpha 羽化（场景带 alpha 0→1），让石墙压进穹顶暗部 |
| 左右 | 满宽，无需羽化；但在 BASE 之上叠 `linear-gradient(to right, rgba(4,5,9,.55), transparent 8%, transparent 92%, rgba(4,5,9,.45))` |
| 下边 y=1324 | 硬接缝 + 1px `#0a0605` 暗线（桌沿木料本身的转折），不羽化 |

#### 步骤 3｜穹顶向上延展（消除上方空洞）

```
STRIP = CROP_ORIGINAL.crop((0, 0, 891, 150))         # 拱券冠部
resize → 780 × 131
STRIP_V = vertical_flip(STRIP)
paste onto BASE at (0, 189)  blend=MULTIPLY alpha=0.22   # 二次镜像拱券
paste onto BASE at (0,  58)  blend=MULTIPLY alpha=0.14   # 三次镜像
```
效果：hero y[0..320] 出现「一层层向上收束的石砌拱廊」，配合 Z1 的悬链与烟雾即可撑满 410px 的穹顶，不留死黑。

#### 步骤 4｜柜体带（hero y 1324–1688 ↔ design y 662–844）

```
1) 垂直渐变  #2a1a12(0%) → #1a100b(45%) → #0d0806(100%)
2) 纵向木纹 12 条（宽 6–14px，alpha .06–.14，#4a2f1e / #0a0503 交替，固定伪随机种子）
3) 桌面下沿投影：y1324 起 rgba(0,0,0,.62) → y1346 归零
4) 雕刻面板缝（只画凹槽，不画拉手）：
   PANEL_L = hero (24,1424)-(354,1596)      # ↔ design (12,712)-(177,798)
   PANEL_R = hero (400,1424)-(756,1596)     # ↔ design (200,712)-(378,798)
   做法：外 2px #0a0605 暗线 + 内 1px #4a2f1e 亮线，四角 6px 铆钉点 #8a6a34
5) 底沿接地阴影 y1640–1688 → rgba(0,0,0,.55)
```
⚠ 拉手 / 火漆 / 文字**不在底图上画**，由 Z4 的 DOM + SVG 绘制（否则与交互元件重复）。

#### 步骤 5｜整体暗角

```
radial_gradient(center=(390, 960), r=1050)
  0%    rgba(0,0,0,0)
  62%   rgba(0,0,0,0.10)
  100%  rgba(3,4,8,0.55)
blend=MULTIPLY
```

#### 步骤 6｜产物断言（构建脚本必须自检并在失败时 `exit 1`）

```
assert img.size == (780, 1688)
assert img.mode == 'RGBA' and img.getextrema()[3] == (255, 255)   # 无透明像素
assert 800_000 <= len(open(out,'rb').read()) <= 1_900_000          # 体积预算 0.8–1.9 MB
```
（体积依据：同尺寸级别的 `truth_book_bg_9s.png` 720×1280 为 1700 KB，属项目既有常态。）

#### 降级链（代码侧，三档）

| 档 | 触发 | 视觉 | 实现 |
|---|---|---|---|
| `mode-hero` | hero PNG 解码成功 | 参考图级写实 | `<img class="awh-hero">` |
| `mode-painted` | hero 404/解码失败 | §2.2 全程序化高质渲染 | `.awh-backdrop-canvas` + `.awh-prop-fx-canvas` 高级画笔 |
| `mode-sprite` | Canvas2D 取 context 失败 | 旧像素精灵（**仅此档可见**） | `.awh-prop-img` 显示 |

判定时机：`showAlchemistWorkshopHall` 内 `new Image()` → `onload` 置 `mode-hero`；`onerror` 置 `mode-painted`；`canvas.getContext('2d') === null` 置 `mode-sprite`。**默认挂载瞬间即为 `mode-painted`**（避免首帧空白），hero 解码完成后再切 `mode-hero`，切换用 260ms 交叉淡入。

---

### 2.2 Z0-B｜Path B：零外部生图 API 的高质感兜底

> ⚠ **本节坐标与图层配方为 R1 推导态，已作废**。生效值：底图配方 → **R3-9**；Canvas 光影锚点 → **R3-8**。
> 但「三档降级链（`mode-hero` → `mode-painted` → `mode-sprite`）」**仍然生效**，见本节末尾与 §2.7。

**禁止**：任何圆形/矩形纯色几何块、任何 ≤4KB 的 `prop_*.png` 出现在主视觉。

**做法：三层合成，全部本地素材 + Canvas 2D 多材质绘画**

```
LAYER B1 石室壳：bg_combat_table_v2.png（720×1280，A=255）
        cover 铺满 390×844：k = max(390/720, 844/1280) = 0.659
  
LAYER B2 壁龛贴图（rooms/*.png，全部 A=255，256×256）
        左龛：rooms/archive.png   目标矩形 design (18, 430)-(126, 538)     # 分馏仪背景龛
        中龛：rooms/foundry.png   目标矩形 design (132, 452)-(270, 590)    # 熔炉背景龛
        右龛：rooms/relic.png     目标矩形 design (252, 486)-(384, 618)    # 铁砧背景龛
        第4席：rooms/merchant.png 目标矩形 design (112, 470)-(272, 630)    # 旅商背景龛（仅到访）
        处理：imageSmoothingEnabled=false（像素风保真），
              再叠 radial mask（alpha 中心 1 → 边缘 0，r = 0.62×短边）做凹龛渐隐，
              并叠 multiply rgba(8,10,16,0.42) 压暗入景深

LAYER B3 器物绘制：Canvas 2D，DPR=2，逐个器物一笔一画（规格见下表）
```

**B3 器物画笔规格（禁止简化）**

每个器物至少 6 层，按此顺序：

| 层 | 材质 | 技法 |
|---|---|---|
| 1 落影 | 环境光遮蔽 | `createRadialGradient` 椭圆 (cx, baseY) 压暗，alpha .55→0 |
| 2 主体 | 材质基色 | `createLinearGradient` 3–5 停靠点，**每材质不同色相**（见色板） |
| 3 体积 | 明暗 | 侧面 `createLinearGradient` 从 `rgba(255,255,255,.10)` → 透明 → `rgba(0,0,0,.42)` |
| 4 折射/高光 | 玻璃/铜 | `clip()` 器物轮廓后，叠 2 条斜向 specular（宽 3–6px，alpha .35/.18）+ 1 个内反射弧 |
| 5 边缘光 | 炉火暖光 | 面向炉心的一侧描 2px `rgba(255,150,60,.55)`，光源方向 = 从 (196,556) 指向器物中心 |
| 6 氛围 | 自发光 | 用 `globalCompositeOperation='lighter'` 叠器物自身的发光区（翡翠液 / 炉膛 / 炽炭） |

**材质色板（Path B 专用常量）**

```js
const AWH_MAT = {
  glassJade:  ['#0b1f14', '#12664a', '#2fbf86', '#a8f3cf'],  // 翡翠液玻璃
  copper:     ['#3a1c10', '#8a4a22', '#c8792f', '#f0b46a'],  // 红铜弯管
  castIron:   ['#14161a', '#2a2d33', '#4b515a', '#7d858f'],  // 铸铁穹顶
  stone:      ['#15181d', '#232830', '#39404a', '#59616d'],  // 石砌炉体
  ember:      ['#3a0d04', '#8f2a07', '#e06a12', '#ffc46b'],  // 炭火
  walnut:     ['#160d08', '#2a1a12', '#4a2f1e', '#7a5232'],  // 胡桃木
  brass:      ['#3d2a0e', '#8a6a34', '#c39a4e', '#f2d99a'],  // 黄铜
  verdigris:  ['#12312a', '#255b4d', '#3f8a72', '#7ec4a6'],  // 氧化铜绿
  arcane:     ['#1d0f2e', '#4c2a74', '#8b46c8', '#c9a0f0'],  // 奥术紫
};
```

**B3 逐器物几何规格（design px）**

| 器物 | 外接框 | 必含构件 |
|---|---|---|
| 分馏仪 | `(30, 464) – (126, 596)` | 立式支架（2 立柱 + 底脚）、吹制玻璃长颈瓶（球茎 r≈30）、瓶内翡翠液面（随 Fever 微动）、螺旋冷凝管（5 圈铜环）、红铜弯管（2 个 90° 肘节）、右侧小球瓶（r≈18）、玻璃反光 |
| 熔炉 | `(140, 486) – (258, 585)` | 石砌炉体（8–10 块不规则石料缝）、铸铁穹顶（4 条加强筋 + 12 枚铆钉）、敞门炉膛（椭圆拱）、炭床、坩埚（黑铁碗 + 熔金液面）、烟囱颈、右侧铸铁手轮 |
| 铁砧组 | `(250, 528) – (384, 610)` | 铁砧（砧角 + 砧面 + 木墩）、火钳与锤（3 件交叉摆放）、炽橙提灯火盆（笼式 6 根铁条 + 内部火焰）、符文石印（方形石座 + 刻蚀符文圆） |

> 若 `@visual-engineer` 判定 Canvas 画笔工作量超预算，**唯一允许的替代**是：把 `rooms/*.png` 的对应构件事先切出来放大（`imageSmoothingEnabled=false`，×2.2）作为底，再叠 B3 的 4/5/6 三层光影。**不得**退回 `prop_*.png`。

**Path B 的桌面**：不重画，改由既有导出 `drawAlchemyRoundTableCanvas(ctx,W,H,t,isLowPerf,opts)` 承担——但必须升级其实现（见 §3.5），在新分支 `opts.diegetic===true` 下：

```
1) 弧形桌面轮廓：三次贝塞尔（不是 ellipse 色块）
2) 木纹：36 条沿弧线参数化的分层描线（宽 .6–2.4px，alpha .04–.16）
3) 法阵：金色双环 + 4 段断口 + 中心六芒星（2px 描边 + 内发光）
4) 炉火落地光池：椭圆 (198,598) 116×28，lighter，alpha .05–.12 @ 4.6s
5) 边缘：桌面近侧 3px 亮线 rgba(255,190,120,.18)
```

---

### 2.3 Z1｜实时氛围与物理光影引擎

> ⚠ **本节锚点已作废**，生效值见 **R3-8**（含烘焙光斑对齐与四条硬约束）。本节保留以便对照「为什么锚点被搬走」。

`<canvas class="awh-atmos-canvas">` · `position:absolute; inset:0; pointer-events:none; z-index:1` · DPR ≤2 · **不得绘制不透明底色**。

| # | 效果 | 锚点（design px） | 参数 |
|---|---|---|---|
| 1 | 炉火暖光脉动 | 中心 `(196, 556)` r 150 | `lighter`；radial `rgba(255,138,43, a)` a=0.10+0.045·sin(t·1.96)；Fever 满溢时换 `rgba(192,132,252, a)` 且 a ×1.4 |
| 2 | 桌面暖光池 | 椭圆 `(196, 610)` 300×80 | `lighter`，a=0.06+0.028·sin(t·1.96+0.7) |
| 3 | 袅袅紫烟 | 发射点 `(196, 485)` 向上至 y≈285 | 14 粒，寿命 4.5s，r 10→46，水平漂移 ±22，色相 275–295，alpha 0→.17→0；**必须与底图内已画烟雾（design y 410–489）重叠 40px 才不会断层** |
| 4 | 翡翠瓶冒泡 | 瓶球心 `(74, 566)` r 26 | 8 泡，上升 40px，r 2–5，alpha .35，周期错相；瓶壁 specular 抖动 r 18 @ 1.4Hz |
| 5 | 冷凝管铜光 | 沿 `(78,500)→(112,470)→(112,540)` | 3 段 highlight 跑马，速度 1.2 段/s，alpha .10–.22 |
| 6 | 铁砧星火 | 发射点 `(288, 578)` | 6 粒/s，初速 vy −34±14，g=+60，寿命 .9s，色 `#ffd166`/`#ff7a1a`，r 1.5–2.5，`lighter` |
| 7 | 提灯闪烁 | 火焰心 `(355, 578)` r 8；光晕 r 52 | 火焰心 2.4px 抖动；光晕 alpha 用 7Hz 噪声 0.12–0.24；`lighter` |
| 8 | 后墙壁龛烛火 | 三簇 `(300,518) (322,514) (346,520)` | 各 1 焰（高 7px）+ 光晕 r 26，摆动 ±2°，1.1/1.37/1.62 Hz 错相，alpha .10–.16 |
| 9 | 悬吊红瓶/羊皮纸微动 | `(309, 456)` / `(386, 467)` | 透明浮尘 + 极缓 ±0.4° 摆动（仅当 hero 模式下，属视觉加成，可选） |
| 10 | 金色浮尘 | 全屏 18 粒 | r .5–1，alpha .18–.26，上升速度 6–14 px/s |
| 11 | 选中聚光 | 器物锚点：grind `(74,530)` / fusion `(196,536)` / rune_forge `(300,566)` / merchant `(194,600)` | 悬停或 `:focus-visible` 时：中心径向 `rgba(255,214,150,.14)` r 120，`lighter`；同时全场暗角由 0.55 抬到 0.72；另外两席位 DOM 加 `filter: brightness(.72) saturate(.85)` |
| 12 | 章节呼吸 | 全屏 | 整体暖色 overlay `rgba(255,150,60,`·a·`)`，a=0.018+0.012·sin(t·0.6) |

**性能与降级**
- `game.perfQualityLevel === 'low'` → 帧率降到 30fps（跳帧），粒子数 ×0.4，#5/#9 关闭。
- `prefers-reduced-motion: reduce` → 只画 1 帧静态（t 固定 1.2），不启 rAF。
- **单 rAF 契约**：Z0(Path B) 与 Z1 共用既有的 `tick(ts)` 与 `hallState.rafId`，不新增第二个 rAF id，保证 `closeAlchemistWorkshopHall` 一次 `cancelAnimationFrame` 全清（见 §3.4）。

---

### 2.4 Z2｜顶部场景化物理控件坐标表

> ⚠ **本节坐标为 R1 推导态**，生效值见 **R3-5**。材质/形态描述可复用，坐标一律以 R3-5 为准。

容器 `<div class="awh-z2">`：`position:absolute; inset:0; z-index:2; pointer-events:none`；内部交互元件各自 `pointer-events:auto`。

| 元件 | 原 class/attr（必须保留） | `left` | `top` | `w` | `h` | 视觉规格 |
|---|---|---:|---:|---:|---:|---|
| 章节铭牌 | `.awh-title` | 24 | 10 | 342 | 114 | `background:url(../ui/banners/round_title_panel_9s.png) 0 0/100% 100% no-repeat`；文本垂直居中于 **39% 高度处**，15px/900，`#f7e6bd`，`letter-spacing:.04em`，`text-shadow:0 1px 0 #000, 0 0 10px rgba(255,200,90,.22)`；单行 ellipsis |
| 铭牌挂链 | `.awh-title::before` | 172 | −10 | 46 | 22 | `repeating-linear-gradient(90deg,#6b6f78 0 2px,transparent 2px 4px)` + 铸铁环 SVG；`border-radius:0` 无影响 |
| 超凡图鉴印章 | `[data-nwd-transcendent-codex].awh-seal-btn` | 258 | 132 | 52 | 52 | 形态：青铜火漆印章（**用 SVG `<circle>`+`clip-path`，禁用 border-radius**）；圆盘 radial `#8a6a34→#3d2a0e`，内环 1.5px `#f2d99a`，中心 6 芒奥术星；上方 2px 悬链连到 y=0 |
| 图鉴印章 | `[data-nwd-codex].awh-seal-btn` | 318 | 132 | 52 | 52 | 同形，中心为「展开的羊皮卷 + 符文刻线」；同悬链 |
| Boss 威胁铭条 | `.awh-boss-strip` | 8 | 206 | 374 | 64 | `background:url(round_threat_plate_9s.png) 0 0/100% 100% no-repeat`；内含 12×12 红宝石 SVG（left:12px） + 文本 11px/800 `#ffd9cf`，`padding-left:34px` |
| 威胁铭条·临战 | `.awh-boss-strip.is-imminent` | 同 | 同 | 同 | 同 | 加 `box-shadow:inset 0 0 22px rgba(232,104,92,.45)`；红宝石 `animation: awhRubyPulse 1.1s ease-in-out infinite`（`filter:brightness(1.0→1.7)`） |
| NPC 便签 | `.awh-whisper-strip` | 16 | 290 | 176 | 96 | `transform:rotate(-3.5deg)`；`background:url(../ui/panels/truth_book_bg_9s.png) 32% 42% / 300% 300%`（取样源 ≈ native `x144–384, y341–768`，实测为纯羊皮纸区）；3 枚铁钉 SVG（左上/右上/中下）；文本 9.5px/700 `#3a2612`，line-height 1.35，最多 3 行 ellipsis；`box-shadow:0 6px 14px rgba(0,0,0,.6)` |
| 弹药库铜牌 | `[data-nwd-vault].awh-vault-btn` | 268 | 286 | 106 | 44 | `transform:rotate(1.5deg)`；铁箍木牌：`linear-gradient(180deg,#2e2116,#170f0a)` + 两侧 4px `#4b515a` 铁箍 + 4 铆钉；文本 10.5px/800 `#e8c273`；左上角 2px 悬链至 y=0 |

⚠ **禁止**出现 `border-left: 2px solid …`（现行 `.awh-whisper-strip` 的黄色左竖线即污染源，见源码 L1429）。
⚠ 全部尺寸均 ≤ 374 宽、右边界 ≤ 374，**零横向溢出**。
⚠ 所有 Z2 元件的 `z-index` 统一 `2`，互相不重叠（已逐对校核：铭牌 y10–124 / 印章 y132–184 / 铭条 y206–270 / 便签 y290–386 x16–192 / 铜牌 y286–330 x268–374）。

---

### 2.5 Z3｜中景实体器物直击热区 + 桌面铜牌

> ⚠ **本节坐标为 R1 推导态**，生效值见 **R3-6**。器物材质、铜牌雕刻、Fever 刻盘形态描述可复用。

**热区结构（不改 DOM 层级）**
```html
<button type="button" class="awh-card awh-prop-btn is-seat-left alch-btn"
        data-dispatch-choice="grind" data-station="grind"
        style="--awh-accent:#4a88b5;--awh-tag-bg:#0c2438;--awh-tag-fg:#e0f2fe;">
  <div class="awh-prop-sprite-wrap" aria-hidden="true">           <!-- 双击区域，内含不可见 img 与 fx canvas -->
    <img class="awh-prop-img" src="…/prop_fractionator.png" alt="分馏研磨" draggable="false">
    <canvas class="awh-prop-fx-canvas" data-awh-scene="fractionator"></canvas>
  </div>
  <div class="awh-prop-label">                                     <!-- 桌面铜牌 -->
    <span class="awh-card-title">分馏研磨</span>
    <span class="awh-card-badge">析出 ×3</span>
  </div>
</button>
```
（`data-station` 为**新增**的只读别名，便于选择器定位；权威键仍是 `data-dispatch-choice`——`src/ui_system.js:1673` 依赖它。）

**席位坐标（design px，`position:absolute`）⚠ 直接覆盖现行 `.is-seat-*` 规则**

| 席位 class | 绑定 id | `left` | `top` | `width` | `height` | 覆盖内容 |
|---|---|---:|---:|---:|---:|---|
| `.is-seat-left` | `grind` | 18 | 452 | 114 | 238 | 器物视觉 `x30–126 y464–596` + 铜牌 `y664–690` |
| `.is-seat-center` | `fusion` / `regrind_or_pack` | 138 | 470 | 114 | 220 | 器物视觉 `x140–258 y486–585` + 铜牌 `y664–690` |
| `.is-seat-right` | `rune_forge` | 252 | 528 | 132 | 162 | 器物视觉 `x264–384 y539–610` + 铜牌 `y664–690` |
| `.is-seat-front` | `merchant_shop` | 116 | 598 | 130 | 62 | 桌面旅商席位（仅在访） |

> 不再使用 `left:50% + translateX(-50%)`；四席均为显式 `left/top`，避免 hover 时 `transform` 与居中位移互相覆盖（现行 L326–346 的三条 hover 覆盖规则随之删除）。
> `z-index`：left/center/right = 3，front = 4。重叠裁决：`.is-seat-front` 覆盖 `x116–246 y598–660`，与 center 的 `y598–600` 仅 2px 重叠、与 left 的 `x116–132` 重叠——因 front 的 `z-index` 更高且 `stopPropagation`，点击归属 front。**已确认不遮挡 fusion 铜牌（y664–690）与 left 铜牌**。

**器物本体热区 vs 铜牌（均可触发）**
- `.awh-prop-sprite-wrap`：`position:absolute; inset:0 0 30px 0`（避让铜牌），`pointer-events:none`（点击穿透到 button 本体）。
- `.awh-prop-label`：`position:absolute; left:0; right:0; bottom:0; height:26px`，即 design y≈664–690。
  ⚠ 铜牌**必须位于 button 盒子内部**，否则点击不到（这是「铜牌也可触发」的实现前提）。

**铜牌视觉（氧化黄铜雕刻铭牌）**
```
背景：linear-gradient(180deg,#8a6a34 0%,#6b4f22 38%,#3d2a0e 100%)
外框：1px #22160a + 内 1px #c39a4e（inset）
蚀刻字：10px/900 #f2d99a，text-shadow: 0 -1px 0 #22160a（凹陷感）
角铆钉：4 × r1.6px #e8c273
左右各 1 道 6px 氧化铜绿渗色 rgba(79,143,123,.22)
```
中心席铜牌（fusion）额外嵌 **Fever 余烬温度刻盘**：

| 元件 | `left` | `top` | `w` | `h` | 规格 |
|---|---:|---:|---:|---:|---|
| `svg.awh-fever-dial` | 150 | 500 | 100 | 100 | 10 段弧形刻度，起 200° 止 340°（r 44→50，每段 12°）；亮起数 = `round(fever.ratio*10)`；未亮 `#3d2a0e`，亮 `#ff8a2b`→`#ffc46b` 渐变；`fever.active` 时全亮并切 `#c9a0f0` + `filter:drop-shadow(0 0 6px rgba(192,132,252,.8))` |
| 刻度数字 | 168 | 566 | 64 | 18 | 10px/900 `#ffc46b`，凹陷字，内容 `4/10`（无 emoji） |

**旅商未至（`.awh-empty-seat.is-seat-front`）**
```
left:116; top:598; width:130; height:62;
背景：无（透明）
内容：拱龛形石框（clip-path: polygon 拱形）+ 内部一支熄灭火苗的铜烛台 SVG（座 + 蜡 + 芯）
       + 铭文 9px/800 #7c7466 "旅商未至" / 次行 8px #5a5348 "本回合空席"
光照：整体 opacity .62 + filter:brightness(.7)
指针：pointer-events:none（沿用现状，不改行为）
```
⚠ 彻底替代现行的黑色横条 `<div>`（源码 L1401）。

**旅商到访（`.is-seat-front` 为真按钮）**
```
席位底座：桌面上的铜秤 + 双烛台（SVG，宽 130 高 62）
其上：.awh-stage-frame（64×46，保留现状尺寸）内嵌 merchantPortraitHtml/portraitSrc
铭牌：.awh-prop-label 定位在 button 内部 bottom:0（design y≈640–660），10px/900 蚀刻字
光照：两簇烛光 + 铜秤反光；入场由既有 L8 到访演出（merchant_ceremony.js）负责，本节不改
```

---

### 2.6 Z4｜桌沿柜体抽屉与火漆战书交互带

> ⚠ **本节坐标为 R1 推导态且引用了已不存在的 PNG 雕刻面板（`PANEL_L/PANEL_R`）**，生效值见 **R3-7**。
> 交付 PNG 的 cabinet 带是**连续裸木**（无任何绘制五金）；抽屉面、拉手、蜡封全部由 DOM/SVG 定义，因此本节「对齐底图面板」的说法一律无效。

容器 `<div class="awh-z4">`：`position:absolute; left:0; top:690px; width:390px; height:154px; z-index:4`。

| 元件 | 原 class/attr（必留） | `left` | `top` | `w` | `h` | 视觉规格 |
|---|---|---:|---:|---:|---:|---|
| 桌沿投影 | `.awh-apron-shadow`（新增） | 0 | 0 | 390 | 16 | `linear-gradient(180deg,rgba(0,0,0,.62),transparent)` |
| 抽屉左（碎片水晶计盘） | `.awh-footer-hint` | 12 | 22 | 166 | 86 | 胡桃木抽屉面板（**必须恰好对齐底图雕刻面板 PANEL_L：design 12..177 / 712..798**）：`linear-gradient(180deg,#3a2418,#1a100b)` + 4 边凹槽（外 2px `#0a0605`／内 1px `#5a3a22`）+ 4 铆钉 |
| ↳ 黄铜吊环把手 | `.awh-frag-handle`（新增） | 74 | 58 | 44 | 26 | SVG 环：`<ellipse rx20 ry12>` 描边 3px `#b98b3c` + 高光 1px `#f2d99a`；两侧贝壳形底座（design 绝对 y 748–774） |
| ↳ 水晶计数 | `.awh-frag-count`（新增 span） | — | — | — | — | 面板中央偏上（design 绝对 `x 62–128, y 716–742`）；内联 SVG 棱面水晶 14×18 + 数字 `31` 22px/900 `#c9a0f0`，`text-shadow:0 0 8px rgba(167,104,220,.55)` |
| ↳ 说明铭刻 | `.awh-frag-caption`（新增） | — | — | — | — | 8.5px/700 `#8a7a5e` "局内碎片"，design 绝对 `y 780–792` |
| 抽屉右（火漆战书） | `button.awh-skip-combat-btn` + `data-dispatch-skip-combat` + `data-skip-fragments` | 200 | 22 | 178 | 86 | 抽屉面（对齐 PANEL_R：design 200..378 / 712..798）+ **暗红火漆蜡封**（SVG `<circle r=30>`，`cx=289 cy=724` → 绝对 y 694–754，有意压在桌面与抽屉交界处；radial `#c0392b→#7d1d18`，边缘 6 处不规则蜡流 + 内压印章：六芒炼金符 + 外圈铭刻点）；左侧铸铁拉环（`<ellipse rx14 ry9>` 3px `#4b515a`） |
| ↳ 主文案 | `.awh-skip-combat-btn` 内 `.awh-combat-text` | — | — | — | — | 两行：`直接开战` 15px/900 `#ffe9b8` + `+6 碎片` 10px/800 `#ffb37a`（design 绝对 y 758–790）；**无 emoji**；`text-shadow:0 1px 0 #000` |
| ↳ 悬停/按下 | — | — | — | — | — | hover：蜡封 `filter:brightness(1.18) drop-shadow(0 0 10px rgba(192,57,43,.6))`，面板 `translateY(-1px)`；active：`translateY(1px) scale(.995)`；`opacity` 恒 1（WCAG AAA） |
| 柜体底沿 | `.awh-plinth`（新增） | 0 | 128 | 390 | 26 | `linear-gradient(180deg,#0d0806,#05060a)` + 顶部 1px `#2a1a12` |

**抽屉右的 `data-skip-fragments`** 必须继续由 `calcWorkshopSkipFragmentReward(intel.round)` 计算并写入。实测取值（源码 L628–631：`min(18, 6 + floor(r/3)*2)`）：

| round | 1–2 | 3–5 | 6–8 | 9–11 | 12–14 | 15–17 | 18–20 |
|---|---|---|---|---|---|---|---|
| 奖励 | 6 | 8 | 10 | 12 | 14 | 16 | 18（封顶） |

⚠ 该函数为测试门禁（`validate_v161:243-245`：`R2 ≥ 6`、`R12 > R2`、`R12 ≤ 18`），**不得改动公式**。

⚠ **彻底删除**现行 `.awh-footer`（`background: rgba(12,15,25,.94)` 扁平黑条，源码 L535–545 / L1405–1413）。
⚠ 碎片计数从 `.awh-footer-hint` 的 `💎 ${runFragments}` 改为「SVG 水晶 + 纯数字 + 铭刻」，文本节点仍留在 `.awh-footer-hint` 内，保持可被测试/自动化读值。

---

### 2.7 图层次序、不透明度自检、零滚动自检

```
z-index 栈（overlay 内部）：
  0  .awh-ambient          PC/超宽兜底铺底（模糊 hero）
  0  .awh-stage            390×844 缩放舞台
     ├ 0  .awh-z0          hero <img> 或 .awh-backdrop-canvas（Path B）
     ├ 1  .awh-atmos-canvas（Z1，pointer-events:none）
     ├ 2  .awh-z2          Z2 控件
     ├ 3  .awh-stations    Z3 席位（left/center/right = z3，front = z4）
     └ 4  .awh-z4          Z4 抽屉带
```

**100% 不透明证明链**
1. `#normal-workshop-dispatch-overlay` `background: #05060a`（**实心**，不是 radial 半透明——现行 L108 的 `rgba(...,0.54)` 渐变必须删除）。
2. `.awh-stage` `background:#05060a` + `overflow:hidden`。
3. `.awh-z0` `background:#05060a`；hero `img` 覆盖全 390×844，且其源 PNG 断言 `alpha extrema == (255,255)`；Path B 时 `bg_combat_table_v2.png` 实测 `minAlpha=255`。
4. `.awh-atmos-canvas` 只做 `lighter/source-over` 透明叠加，首帧之前 `.awh-z0` 已有实色。
→ 四道独立不透明保障，任一环节失败仍不露底。

**零滚动 / 零裁切自检**
```css
#normal-workshop-dispatch-overlay{ overflow:hidden!important; height:100dvh; max-height:100dvh;
  overscroll-behavior:none; touch-action:manipulation; }
#normal-workshop-dispatch-overlay .awh-stage{ overflow:hidden; }
```
自动化断言（预览页内执行）：
```js
stage.scrollHeight === 844 && stage.scrollWidth === 390
overlay.scrollHeight <= overlay.clientHeight + 1
getComputedStyle(overlay).overflow === 'hidden'
```

---

### 2.8 状态矩阵（4 类主场景）

| # | 场景 | 进入条件 | 席位 | 差异点 |
|---|---|---|---|---|
| S1 | **常驻三仪** | `showPlinkoFusion=true`、无旅商 | left `grind` / center `fusion` / right `rune_forge` | `.is-seat-front` 渲染 `awh-empty-seat`（熄烛铜牌）；Fever 刻盘 `4/10` |
| S2 | **旅商到访** | `options.merchantStation` 为真 | 上述 + front `merchant_shop` | `stationCount=4`；空龛隐藏；front 为真按钮，`portraitHtml` 入 `.awh-stage-frame`；NPC 便签取 `WORKSHOP_NPC_WHISPERS.vesper` |
| S3 | **Fever 满溢** | `fever.active === true`（`total ≥ 10`） | S1 或 S2 | 炉腔光切 `#c084fc`；刻度盘 10/10 全亮 + 紫色外发光；`fusion` badge 文案 `狂热中`；紫烟粒子 ×1.6；桌面光池转紫 |
| S4 | **早期精炼态** | `showPlinkoFusion=false`（无库存/无属性弹） | center 变 `regrind_or_pack` | 标题 `熔炉精炼`、`胚珠蓄能炉`、badge `蓄能 ×3`、chips `储备+3`；`rune_forge` 仍在；`runFragments` 通常 ≤10 |

文案对照（**全部去 Emoji**）

| 键 | 现值 | 目标值 |
|---|---|---|
| `grind.title` / `deviceName` | 分馏研磨 / 炼金分馏仪 | **不变**（`炼金分馏仪` 为测试门禁字符串） |
| `grind.badge` | 析出 ×3 | 不变 |
| `fusion.badge` | 狂热中 / 12槽倍率 | **不变**（`12槽倍率` 为测试门禁字符串） |
| `fever.label` | `🔥 7/10` | `7/10`（新增 `labelText` 供 aria） |
| `rune_forge.chips[0]` | `🔥 免费起炉` | `免费起炉` |
| `rune_forge.chips[1]` | `💎 31` | `碎片 31` |
| `vault.btn` | `📦 弹药库 (3)` | `弹药库 · 3`（前置 SVG 铁箱） |
| `skip.btn` | `⚔️ 直接开战 +6💎` | `直接开战 / +6 碎片` |
| `emptySeat` | `🕯️ 旅商未至` / `本回合空席` | `旅商未至` / `本回合空席`（前置 SVG 熄烛） |
| `bossBanner` | `⚠️ 本回合首领：…` / `⚔️ N回合后首领：…` | `本回合首领：…` / `N 回合后首领：…`（前缀改为 12×12 SVG 剑/警示徽） |
| `codex.btn` | `✦ 超凡图鉴` / `📖 图鉴` | 纯文字 + 内联 SVG 印章图标 |
| station `icon` 字段 | `⚗️ 🔥 ⚒️ 🕯️` | 保留字段但值置 `''`（不再渲染） |

---

## 三、DOM / 事件 / 测试兼容性保护契约

### 3.1 必须逐字保留的源码字符串（静态门禁，删则 CI 红）

| 断言字符串 | 出处测试 | 保留方式 |
|---|---|---|
| `backdrop-filter: blur` | `validate_v161_forge_boss_table.mjs:253`、`validate_v163_workbench_foley_orbs.mjs:137` | ⚠ **唯一合法用法**：只在入场过渡态 `.awh-stage.is-entering { backdrop-filter: blur(6px); }` 出现，380ms 后移除 class → 静态态零 GPU 开销，字符串仍在 |
| `drawAlchemyRoundTableCanvas` | `validate_v161:254` | 导出函数与调用点均保留；实现升级为 `opts.diegetic` 分支（见 §2.2 / §3.5） |
| `data-dispatch-skip-combat` | `validate_v161:255` | 火漆战书按钮属性名不变 |
| `table_counter.png` | `validate_v163:134` | `WORKSHOP_TABLE_SPRITES.table` 常量保留 |
| `prop_fractionator.png` | `validate_v163:134` | 同上（`fractionator`） |
| `prop_furnace.png` | `validate_v163:134` | 同上（`furnace`） |
| `prop_anvil.png` | `validate_v163:134` | 同上（`anvil`） |
| `prop_merchant.png` | `validate_v163:134` | 同上（`merchant`） |
| `awh-prop-btn` | `validate_v163:135` | 席位按钮 class 保留 |
| `background: transparent !important` | `validate_v163:135` | 席位按钮样式里保留该声明 |
| **不得**含 `linear-gradient(165deg, #131827` | `validate_v163:136` | 旧深色卡片底框严禁复活 |
| `12槽倍率` | `validate_v135_dark_alchemy.mjs:193` | `fusionStation.badge` 分支保留 |
| `炼金分馏仪` | `validate_v135:194` | `grindStation.deviceName` 保留 |
| `data-nwd-codex` | `validate_v136_visual_codex.mjs:71` | 图鉴印章按钮属性保留 |
| `awh-stations` | `validate_v136:71` | 容器 class 保留 |
| `html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay .awh-stations.is-grid-4 button.awh-card` | `validate_v152_truthbook_mobile.mjs:196` | ⚠ **必须有一整条与之完全匹配的选择器**（见 §3.5 说明） |
| `flex-direction: column !important` | `validate_v152:197` | 同上选择器体内 |
| ——（无静态门禁，但会导致隐性裁切） | 自测发现 | ⚠ **`--awh-s` 不是数字而是 length**：`scale(var(--awh-s))` 在 `--awh-s: min(calc(...))` 下**非法整条失效**，等比缩放从未真正生效（375×667 实测铭牌与抽屉被裁）。→ 必须由 JS 计算：`syncHallScale()` 在 `showAlchemistWorkshopHall` 首次渲染后同步算，并绑 `resize` / `orientationchange`；`closeAlchemistWorkshopHall` 内 `removeEventListener` + `cancelAnimationFrame`。CSS 侧只留 `--awh-s: 1` 作兜底，**不得**再写 `min(calc(...))` |

### 3.2 必须保留的 DOM ID / class / data-*

**ID**
- `#normal-workshop-dispatch-overlay`（顶层，`role="dialog"`、`aria-modal="true"`、`aria-label="炼金工坊三仪殿"`、`dataset.stationCount`）
- `#alch-workshop-hall-styles`（样式注入幂等守卫）

**class（JS 会被 `querySelector` 直接取用，改名即断）**
- `.awh-backdrop-canvas`、`.awh-table-canvas`、`.awh-prop-fx-canvas`（且 `dataset.awhScene` 取值 ∈ `fractionator | furnace | anvil | merchant`）
- `.awh-shell`、`.awh-header`、`.awh-head-row`、`.awh-title`、`.awh-head-actions`、`.awh-boss-strip`、`.awh-boss-text`、`.awh-whisper-strip`
- `.awh-stations`（+ `.is-grid-4`、`.awh-round-table-stage`）
- `.awh-card`、`.awh-prop-btn`、`.is-seat-left`、`.is-seat-center`、`.is-seat-right`、`.is-seat-front`
- `.awh-prop-sprite-wrap`、`.awh-prop-img`、`.awh-prop-label`、`.awh-card-title`、`.awh-card-badge`、`.awh-card-sub`、`.awh-chip-row`、`.awh-chip`、`.awh-empty-seat`
- `.awh-stage-frame`、`.awh-merchant-portrait-wrap`、`.awh-card-info`、`.awh-card-head`
- `.awh-footer`（可保留为空壳或改名为 `.awh-drawer-bank` 的并列 class，**建议两者并存**）、`.awh-footer-hint`
- `.awh-mini-btn`、`.is-gold`、`.awh-vault-btn`、`.awh-skip-combat-btn`、`.alch-btn`

**data-***
| 属性 | 取值 | 消费者 |
|---|---|---|
| `data-dispatch-choice` | `grind`/`fusion`/`regrind_or_pack`/`rune_forge`/`merchant_shop` | 内部 `chooseStation`；`src/ui_system.js:1673` 反向查询 `rune_forge` |
| `data-nwd-transcendent-codex` | 存在即 | 内部 click；`ui_system.js:1677` |
| `data-nwd-codex` | 存在即 | 内部 click；`ui_system.js:1676` |
| `data-nwd-vault` | 存在即 | 内部 click |
| `data-dispatch-skip-combat` | `"true"` | 内部 click |
| `data-skip-fragments` | 数字字符串 | 测试/自动化读值 |
| `data-awh-scene` | 场景名 | 微景 canvas 分发 |
| `data-station` | **新增**，等于对应 `data-dispatch-choice` | 仅选择器便利，不参与逻辑 |

### 3.3 API 导出签名（不得变更）

```js
export const WORKSHOP_TABLE_SPRITES            // Object.freeze，5 个键：table/fractionator/furnace/anvil/merchant
export function calcWorkshopSkipFragmentReward(round = 2)            // → 6..18
export function drawWorkshopHallBackdrop(ctx, W, H, t, isLowPerf, dustMotes)
export function drawAlchemyRoundTableCanvas(ctx, W, H, t, isLowPerf, opts)
export function drawFractionatorMiniScene(ctx, W, H, t, isLowPerf)
export function drawFurnaceMiniScene(ctx, W, H, t, isLowPerf, feverInfo)
export function drawAnvilMiniScene(ctx, W, H, t, isLowPerf)
export function drawMerchantMiniScene(ctx, W, H, t, isLowPerf)
export function buildWorkshopHallStations(game, options = {})
export function closeAlchemistWorkshopHall(game)                    // → boolean
export function showAlchemistWorkshopHall(game, options = {})       // → boolean
```

`buildWorkshopHallStations` 的返回值键必须保持：`{ stations, showFusion, vaultCount, runFragments, fever }`，且
`fever` 至少含 `{ total, threshold, active, ratio, label }`。

**`validate_v161` 运行时断言（必须继续成立）**
```js
buildWorkshopHallStations({ round: 2, runFragments: 10 }, { merchantStation: null }).stations.length === 3
buildWorkshopHallStations({ round: 3, runFragments: 10 }, { merchantStation: { title: '神秘商' } }).stations.length === 4
```
> 注：传入的是**裸对象**，不是完整 Game。因此新代码里禁止在 `buildWorkshopHallStations` 内新增对 `game.xxx()` 的无保护调用；`readFeverSummary` 的 `try/catch` 必须保留。

### 3.4 行为契约

| # | 契约 | 实现要点 |
|---|---|---|
| B1 | **G3 指针与滚轮止泡** | 7 个事件 `pointerdown/pointerup/mousedown/mouseup/touchstart/touchend/wheel` 全部 `stopPropagation`，`{passive:true}`。新增的 Z2/Z4 元件一律不额外挂冒泡；所有按钮 click 内继续 `e.stopPropagation()` |
| B2 | **单 rAF、彻底清理** | 只有 `hallState.rafId` 一个帧 id；`tick` 首行保留 `if (hallState.disposed || activeHallSessions.get(game) !== hallState) return;` 与 `overlay.isConnected === false → closeAlchemistWorkshopHall(game)` 自愈；`closeAlchemistWorkshopHall` 仍 `cancelAnimationFrame(ctx.rafId)` + `overlay.remove()` + `game._normalDispatchActive = false` + `onCleanup()` |
| B3 | **选中幂等** | `hallState.resolved` 守卫依然包住四席与直接开战；`chooseStation` 先 `audio.playUiClick?.('confirm')` 再 `closeAlchemistWorkshopHall` |
| B4 | **重复挂载清理** | `showAlchemistWorkshopHall` 首行 `closeAlchemistWorkshopHall(game)`；`ensureWorkshopHallStyles()` 以 `#alch-workshop-hall-styles` 幂等 |
| B5 | **hero 解码竞态** | `img.onload` 前不得切 `mode-hero`；`hallState.disposed` 为真时 `onload` 必须 return（否则会往已卸载节点写 class）。新增 `hallState.heroImg` 并在 close 时 `img.onload = img.onerror = null` |
| B6 | **无 TTS/无阻塞** | 不使用 `alert`/`confirm`；入场过渡 380ms 内即可交互（不阻塞点击） |
| B7 | **WCAG 2.1 AAA** | 正文与背景对比 ≥7:1；所有文字 `#f3e4c2` 以上亮度；禁用态 `opacity: 1` 且靠描边/图标区分；`min-height` 交互元件 ≥44px（四席实际高度 112–234、印章 48×60、铜牌带 36 但作为附加入口，主热区 ≥162） |
| B8 | **`border-radius` 全局归零** | `#normal-workshop-dispatch-overlay * { border-radius: 0 !important; }` 仍然生效 → **所有圆形/拱形一律用 SVG `<circle>/<path>` 或 `clip-path`**，`::before/::after` 同样受限 |
| B9 | **px-kit 免疫** | 所有自定义按钮选择器继续带 `html.art-pixel.px-kit-ready …:not(.px-hotspot):not(.tab-btn):not(.relic-card)` 前缀 + `border-image: none !important` |
| B10 | **音效链** | `audio.startWorkshopAmbience?.('table')` 保留；`audio.stopWorkshopAmbience?.()` 在直接开战时保留 |
| B11 | **eca 埋点** | `ecaEmit(game, 'workshop_enter', { round: intel.round })` 保留 |
| B12 | **披露提示** | `triggerFeatureTip(game, DISCLOSURE_KEYS.AMMO_VAULT / PLINKO_FUSION)` 条件与时机不变 |

### 3.5 允许的替换清单与冲突裁决

| 现状 | 处置 | 理由 |
|---|---|---|
| L108 `background: radial-gradient(rgba(10,11,20,.54)…0.90)` | **删除**，改 `background:#05060a`（实心） | 半透明遮罩 = 战斗 HUD 透出根因 |
| L109–110 overlay 上的 `backdrop-filter: blur(2.5px)` | **迁移**到 `.awh-stage.is-entering` | 保留门禁字符串 + 静态零开销 |
| L138–151 `.awh-shell` 440/680px 居中栏 | 改 `.awh-stage` 全幅缩放舞台；`.awh-shell` 保留 class 作 390×844 绝对定位容器 | 圆桌必须满宽 |
| L162–171 `.awh-header` 深色卡片 | 保留 class，改为 `position:absolute; inset:0; pointer-events:none` | 消灭「暗框+1px 彩边」 |
| L313–346 四席 `left/bottom/%` + `translateX` | **替换**为 §2.5 显式 `left/top/width/height` | 精确对位底图器物 |
| L376–392 `.awh-prop-label` 黑底彩边小标签 | **替换**为黄铜蚀刻铜牌（§2.5） | 消灭 Web 后台感 |
| L393–411 `.awh-empty-seat` 黑色横条 | **替换**为熄烛拱龛铜牌（§2.5） | 同上 |
| L535–545 `.awh-footer` 扁平黑条 | **删除**，改 Z4 抽屉带（§2.6） | 同上 |
| L603–620 `@media (max-height:680px)` 缩放分支 | **保留并改写**：只压 Z2 铭牌高度与 Z4 抽屉高度，`--awh-s` 缩放规则不变 | 667 高机型兼容 |
| `prop_*.png` 的实际显示 | **默认不显示**；仅 `mode-sprite` 兜底显示 | 满足「零几何色块」且保留 `validate_v163` 字符串 |
| `.awh-stations.is-grid-4` 的 2×2 网格 | **视觉不再是网格**，但该选择器**必须存在**且体内含 `flex-direction: column !important` | `validate_v152:196-197` 只做源码字符串匹配；语义改为「四席态布局差异」（front 席启用） |
| `.awh-whisper-strip` 内联 `border-left:2px solid #d4a644` | **删除内联样式**，改 §2.4 羊皮纸便签 | 明确要求消灭「黄色左竖线」 |
| emoji（26 个字形 + 9 个 U+FE0F + 1 个 `→`） | 全部替换为内联 SVG 或删除 | 「零 Emoji」硬要求。逐字清单：`🔥`×6 `💎`×4 `🕯`×3 `📦`×3 `📖`×1 `🧩`×1 `🔮`×1 `⚔`×2 `⚗`×2 `✦`×1 `⚠`×1 `⚒`×1 `→`×1 |

**新增 CSS 变量（统一前缀 `--awh-`）**
```css
--awh-walnut-deep:#160d08; --awh-walnut:#2a1a12; --awh-walnut-light:#4a2f1e;
--awh-brass:#b98b3c; --awh-brass-lit:#e8c273; --awh-brass-dark:#5d431c;
--awh-iron:#2a2d33; --awh-iron-lit:#6b727d;
--awh-ember:#ff8a2b; --awh-ember-hot:#ffd9a0;
--awh-arcane:#a768dc; --awh-verdigris:#4e8f7b;
--awh-wax:#7d1d18; --awh-wax-lit:#c0392b;
--awh-parchment:#e6d3a8; --awh-ink:#3a2612;
--awh-text:#f3e4c2; --awh-text-dim:#a89a80;
--awh-s: min(calc(100dvh / 844), calc(100vw / 390));
```

---

## 四、向战斗主界面 HUD（`src/ui/hud.js`）迁移的映射契约

本节为**下一轮**全局视觉升级的接口预定义：圆桌里成立的材质/坐标/降级语言，必须能一对一映射到 `hud_system`（`src/ui/hud.js:849` 导出）。

### 4.1 材质语义 → HUD 目标

| 圆桌语义（本文） | HUD 目标选择器（实测存在于 `hud.js`） | 迁移规则 |
|---|---|---|
| Z4 抽屉带 / `.awh-drawer-bank` | `#combat-bottom-dock`、`#mobile-combat-dock` | 底部由「扁平 dock」升级为「胡桃木柜体 + 黄铜把手槽」；交互元件嵌入凹槽，不再贴边悬浮 |
| `.awh-prop-label` 黄铜蚀刻铜牌 | `#combat-marble-dock` 弹珠槽铭牌、`#multicast-ui` / `#multicast-num` | 数值改「蚀刻凹陷字 + 角铆钉」，禁止彩边霓虹 |
| `.awh-fever-dial` 弧形余烬刻盘 | `#combat-rune-charge-ui`、`#combat-charge-bar-shell/-fill/-temp-fill`、`#combat-rune-single-slot` | 线性进度条改「弧形刻度 + 分段点亮」；`temp` 段用 `--awh-ember-hot` |
| Z2 悬链印章按钮 | `#mcd-crystal-parry-btn`、`#mobile-skill-guide-overlay` 入口 | 圆形一律 SVG/clip-path；悬链 + 火漆形态 |
| Z2 威胁铭条 | `#mobile-chapter-intel` | `round_threat_plate_9s` 背景板 + 红宝石 SVG |
| Z0 全屏不透明底 | `#phase-combat` / `#phase-gathering` / `#gameCanvas` | 底图必须 `bg_combat_table_v2.png`（A=255）级不透明；禁止半透明遮罩透底 |
| Z1 氛围引擎 | 战斗画布上层（`#gameCanvas` 之上独立 canvas） | 同一个「单 rAF + 降级三档」实现可复用 |
| `.awh-atmos-canvas` 悬停聚光 | `#combat-rune-single-slot:hover`、`#combat-marble-dock` 槽位 | 悬停 = 定向聚光 + 其它元素 `brightness(.72)` |
| `--awh-*` 色板 | HUD 全局 `tokens.css` 变量 | 直接提升为全局 token（命名建议 `--px-brass` / `--px-ember` …） |

### 4.2 结构映射（不新增 HUD ID）

| 圆桌层 | HUD 层 | 备注 |
|---|---|---|
| `.awh-z2` | `#mobile-chapter-intel` + `#round-damage-display` | 章节/伤害读数同属「悬挂铭牌」族 |
| `.awh-stations`（席位热区模型） | `#combat-bottom-dock` 槽位模型（`COMBAT_DOCK_SLOT_COUNT = 3`） | 两者都是「3+1 实体位」，可共用 `.is-seat-*` 坐标语法 |
| `.awh-prop-fx-canvas` | `#race-…`/`_drawCombatDockMarbleFrame` 弹珠槽实时层 | 同为「每槽一个 canvas 微景」 |
| `.awh-z4` | `#combat-bottom-dock` 下半 + `#combat-marble-dock` | 柜体化 |
| `.awh-frag-count` 水晶计数 | `#runFragments` 相关（`ui_updateRunFragments`） | 同一 SVG 水晶 + 蚀刻数字组件复用到 HUD 右上 |

### 4.3 迁移硬约束（预告给下一轮）

1. `hud_system` 的方法名（§4.1 列表中 `ui_*` / `_hud_*` / `_mcd*` / `hud_renderAmmoQueue`）**不得改名**，只换视觉。
2. `#combat-rune-charge-ui` / `#combat-charge-bar-*` / `#combat-rune-single-slot` / `#multicast-*` / `#current-ammo-render` / `#next-ammo-render` 的**节点存在性**是所有战斗测试的前提，只能改样式不能改结构。
3. `#phase-combat` / `#phase-gathering` / `#gameCanvas` / `#game-container` 为布局锚点，位置不动。
4. `hud.js` 体量 174 KB、`hud_system` 有 38 个方法，**禁止一次性重写**；按本节表格逐行替换，每次只动一个选择器族。

---

## 五、独立对照预览页规划

路径：`tools/pixel_art/workshop_diegetic_benchmark.html`（新建，静态单文件，`python -m http.server` 或现有 3002 端口服务直接打开）

### 5.1 页面结构

```
┌──────────────────────────────────────────────────────────────┐
│ 左：390×844 iframe（#bench-stage），真实调用 showAlchemistWorkshopHall
│ 右：控制面板（240px）
│   ├ 场景：[S1 常驻三仪][S2 旅商到访][S3 Fever 满溢][S4 早期精炼]
│   ├ 渲染模式：[mode-hero][mode-painted][mode-sprite]
│   ├ 叠加层：☑ 分带参考线  ☑ 热区框  ☑ Fever 刻盘  ☐ 帧率
│   ├ 视口：[390×844][375×667][430×932][1280×800(PC)]
│   └ [重挂载] [导出读数 JSON] [截图]
└──────────────────────────────────────────────────────────────┘
```

### 5.2 实现要点

1. **必须复用真模块**，不得复制一份 CSS/HTML：
```js
import { showAlchemistWorkshopHall, closeAlchemistWorkshopHall }
  from '../../src/ui/workshop_hall_ui.js';
```
   iframe 内注入 module script，`game` 用 mock 对象：
```js
const mockGame = {
  round: 6, chapter: 1, runFragments: 31,
  ownedModuleComponents: [{ id: 'mod_a' }],
  runeInventory: [{ id: 'rune_pyro_1' }],
  ammoVault: [{ damage: 4, bounce: 2 }, { damage: 3, pierce: 1 }],
  perfQualityLevel: 'high',
  _normalDispatchActive: false,
  sys_getUpcomingBossIntel: () => ({ round: 6, chapter: 1, targetRounds: 20,
      bossName: '伊格尼斯', roundsUntilBoss: 3, vulnLabel: '穿刺/火焰' }),
  sys_getStandaloneAmmoFusionContext: () => ({ reason: null }),
  ui_openTruthBook: (o) => console.log('[codex]', o),
};
```
   （`ensureAmmoVault(game)` 只需 `game.ammoVault` 为数组；`ecaEmit` / `triggerFeatureTip` 自带兜底。）
2. **场景预设**
   | 预设 | options |
   |---|---|
   | S1 常驻三仪 | `{ intel:R6, canFuse:true, showPlinkoFusion:true, showAmmoVault:true }` |
   | S2 旅商到访 | S1 + `merchantStation:{ title:'神秘炼金商', badge:'限时到访', stockSummary:'阵型直购 · 阶段奇珍', portraitSrc:'…' }` |
   | S3 Fever 满溢 | S1 + `game.ammoVault` 保持 + 注入 `game.plinkoFever = { persistentFever: 10, temporaryFever: 0, active: true }`（按 `ensurePlinkoFeverState` 实际字段写） |
   | S4 早期精炼 | `{ intel:R2, canFuse:false, showPlinkoFusion:false, showAmmoVault:false }`、`game.round = 2`
3. **分带参考线**：在 iframe 之上叠一个 `pointer-events:none` 的 SVG，按 §2.0 表绘制 `y=410 / 585 / 662 / 690` 四条主线与全部 Z2/Z3/Z4 矩形框（半透明青/品红），并标注名称与 `px` 值。用途：主控浏览器实审时**一眼比对底图器物与热区是否吻合**。
4. **读数导出**：`[导出读数 JSON]` 输出
   ```json
   { "viewport":"390x844", "s":1, "mode":"mode-hero",
     "stageRect":{...}, "heroRect":{...},
     "overlayScroll":{ "scrollH":844, "clientH":844 },
     "stations":[{"id":"grind","rect":{...}}, …],
     "zbands":{"vault":[0,410],"altar":[410,585],"tabletop":[585,662],"drawer":[662,844]} }
   ```
5. **无回归自检**（页面内按钮「自检」）：
   - overlay `computedStyle.overflow === 'hidden'`
   - `stage.scrollHeight === 844 && stage.scrollWidth === 390`
   - 所有 `[data-dispatch-choice]` 的 `getBoundingClientRect()` 宽高 > 0 且互不包含（front 席除外，按 §2.5 裁决）
   - `.awh-z0` 覆盖 `(0,0,390,844)`（截图中心点与四角像素 alpha 检测：`getImageData` 不得为全透明）
   - 控制台错误数 = 0
6. **截图**：`[截图]` 用 `html2canvas` 之外**首选 Playwright**（`tools/pixel_art/shot.mjs` 已有骨架），输出到 `docs/design/diegetic-combat-ui/workshop/roundtable-{preset}-{viewport}.png`。

### 5.3 预览页禁止事项

- 不得复制 `awh-` 样式到预览页（必须来自模块注入的 `<style id="alch-workshop-hall-styles">`），否则「预览好看、线上崩」。
- 不得 mock `showAlchemistWorkshopHall` 本身。
- 不得写入 `src/**`。

---

## 六、验收清单（可直接执行的命令与断言）

```powershell
# 1. 语法
node --check src/ui/workshop_hall_ui.js

# 2. 现有门禁（期望全绿）
node tests/validate_v161_forge_boss_table.mjs
node tests/validate_v163_workbench_foley_orbs.mjs
node tests/validate_v152_truthbook_mobile.mjs
node tests/validate_v151_workshop_scenes.mjs
node tests/validate_v151_merchant_drawer.mjs
node tests/validate_v135_dark_alchemy.mjs
node tests/validate_v136_visual_codex.mjs

# 3. 静态契约自检（本文 §3.1）
$f = Get-Content src/ui/workshop_hall_ui.js -Raw
@(
 'backdrop-filter: blur','drawAlchemyRoundTableCanvas','data-dispatch-skip-combat',
 'table_counter.png','prop_fractionator.png','prop_furnace.png','prop_anvil.png','prop_merchant.png',
 'awh-prop-btn','background: transparent !important','12槽倍率','炼金分馏仪','data-nwd-codex',
 'html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay .awh-stations.is-grid-4 button.awh-card',
 'flex-direction: column !important'
) | ForEach-Object { if($f -notmatch [regex]::Escape($_)){ "MISSING: $_" } }
if($f -match [regex]::Escape('linear-gradient(165deg, #131827')){ 'FORBIDDEN old card gradient present' }

# 4. Emoji 归零
if(Select-String -Path src/ui/workshop_hall_ui.js -Pattern '[\u2190-\u2BFF\u1F000-\u1FAFF]'){ 'EMOJI REMAINS' }

# 5. 产物断言
Add-Type -AssemblyName System.Drawing
$i=[System.Drawing.Image]::FromFile('assets/pixel-production/workshop_roundtable_hero_9x16.png')
"$($i.Width)x$($i.Height)"   # 期望 780x1688
```

**人工实审（主控浏览器）**
1. 打开 `tools/pixel_art/workshop_diegetic_benchmark.html`，依次过 S1→S4，四档均无裁切、无滚动条、无战斗 HUD 透出。
2. 逐席点击：器物本体、铜牌、印章、便签、铜牌弹药库、火漆战书 —— 全部有正确回调（预览页 console 打印 `[choice] xxx`）。
3. `mode-painted` 下不得看到任何 `prop_*.png` 的像素几何块。
4. 375×667 与 1280×800 各看一次，布局按 `--awh-s` 等比，无 1px 溢出。

---

## 附：R3 关键坐标速查（design px，390×844）—— **唯一生效速查表**

```
带边界        y = 0 / 340 / 592 / 628 / 634 / 746 / 750 / 844
── 顶部控件（收束 246；246..394 全留给穹顶 / 铁链 / 紫烟）──
章节铭牌      (10, 10)    256×85     pad 0 10 22；3:1 等比
超凡图鉴      (274, 16)    48×60     z3；内含 16px 链环 + 44px 印章盘
图鉴          (328, 16)    48×60
威胁铭条      (10, 102)   370×63     padding 0 48 0 54；5.833:1
NPC 便签      (16, 172)   230×74     rotate(-0.8deg) + 9×9 铆钉
弹药库铜牌    (258, 178)  116×46     rotate(1.5deg) ← 有旋转
⚠ `.awh-title-chain` (359, 0) 14×300 → 「银白长针」残留死规则，应删
── 三仪席位（底边一律 628；铜牌 bottom:0 h:36 → 592–628）──
分馏仪        (18, 394)   114×234    z3
熔炉          (138, 420)  114×208    z2；铭牌 left:-8 → x130..252
铁砧          (252, 458)  132×170    z3
Fever         52×9 弧形刻度条 + 文本读数（**不再有 90×90 刻盘**）
── 旅商席（单框两态，112 = 88 人像 + 2×12）──
front         (116, 634)  158×112    铭牌 left/right:9 h:36 → 710–746；z4
── 柜体抽屉带（.awh-z4：0, 750, 390×94）──
左抽屉         (12, 752)  174×66     hint (12,759) 174×20；拉手居中 40×20 @798
右抽屉        (200, 752)  178×66     文本 (238,766) / 副文 (238,787) 116 宽
火漆蜡封      (192, 745)   60×60      → 745–805，左抽屉 186 → 留 6px；与旅商底 746 重叠 1px（有意）
柜体底沿        (0, 820)  390×24     .awh-plinth
```

> 换算关系（复核用）：`designX = (nativeX − 72) × 0.4377105`，`designY = 340 + nativeY × 0.4377105`，`hero = design × 2`。
> 实测反算：`fractionator` native x150–350 → design **x34.1–121.7** ✅ 与席位框 18–132 吻合；
> `forge` native x400–655 → design **x143.6–255.2** ✅ 与 138–252 吻合；
> `anvil + brazier + seal` native x675–985 → design **x263.9–399.6** ✅ 与 252–384 吻合（右缘 seal 有意出框，由右缘 74px 冷压吸收）。
>
> **允许的重叠只有 2 处**：① `front/wax` 60×1（蜡封上沿压旅商席底，有意）；② `drawerR/wax` 40×53（蜡封本身就是右抽屉的封印，有意）。
> 其余 12 个盒子**零重叠、零越界**（已脚本校核）；曾报的 `drawerL/wax 6×53` 已在 #33 用 `left:-8px` 修掉（蜡封 x192..252，离左抽屉 6px）。
>
> ❌ **已废数值（勿用）**：`Y0 = 820`、`Y0 = 588`；带边界 `294 / 350 / 467 / 546 / 625 / 668`；席位 `344 / 362 / 420`（R1）与 `390 / 408 / 466 / 622`（R3 初版）；旅商 `85, 618` / `92, 636` / `100, 640`；抽屉 `682 / 712 / 748`；蜡封 `cx289 cy696 r30` / `cx298 cy760 r26`；顶部 `98 / 166 / 172 / 232×72 / 262×112×44 / 收束 238`；Fever 刻盘 `90×90 @(150,450)` 与读数 `58×18 @(166,508)`。
> ✅ **与代码对齐口径**：席位与 `AWH_SEAT_BOX`（`workshop_hall_ui.js:89–94`）逐字一致；顶部与 Z4 为注入 CSS 块实测；`__awhCheck()` 报出的 box 应与此表一一对上。
