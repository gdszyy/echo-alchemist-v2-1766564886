# 暗黑哥特炼金 · Diegetic UI 美术基调与材质规范圣经（Art Bible v1.0）

> **文档定位**：本文件是 `docs/ui_architecture/00_unified_ui_design_standard.md`（下称 **00 宪章**）与
> `docs/design/standards/02_diegetic_ui_standard.md`（下称 **02 沉浸式标准**）在「**美术基调 / 物理材质 / 光比**」这一层的子规范。
> 00 定「空间与 Z 阶梯 + 表面令牌」，02 定「五类实体载体 M1–M5 + 数据仪器化」，本文补上 00/02 尚未数值化的三件事：
> 1. **画面光比预算 65 : 22 : 8 : 5**（冷石室 / 炉火 / 炼金辉光 / 镜面勾边）；
> 2. **六套物理材质的色阶 · 边缘高光 · 环境遮蔽（AO）配方**（新增 D1 胡桃木、D4 羊皮纸、D6 炼金辉光）；
> 3. **1 号标杆（炼金圆桌）→ 2 号场景（战斗 HUD）的一次性复用契约**。
>
> **落地物**：`src/styles/diegetic_tokens.css`（**134** 个 `--alch-*` 变量 + **14** 个 `.alch-*` 材质基类与助手 + **5** 个动效挂钩类 + **6** 组关键帧；已通过结构校验脚本：921 行、86 组花括号平衡、272 组括号平衡、0 处空声明、0 处未闭合注释、0 处选择器悬空逗号）。
>
> **取证口径**：本文所有行号均为**在本仓库当前工作树上用 `Select-String` / `Get-Content` 实读所得**；所有 PNG 尺寸均为 `System.Drawing.Image` 实测；所有对比度均为 WCAG 2.1 相对亮度公式实算（脚本与数值见 §2.5）。凡引用外部转述（如用户截图观感、主控生图接口 503）必然标注来源，不与实读数据混写。

---

## 0. 一页判词（给主控与后续编码者）

| # | 判词 | 依据 |
|---|---|---|
| J1 | 现状圆桌**没有"背景"**，只有一层 54%–90% 的黑膜加 2.5px 高斯模糊。用户说的"65% 死黑遮罩"物理上就是它。 | `workshop_hall_ui.js:101-122`、`:636-672` |
| J2 | 桌面**不是被裁切，是被装进了 350px 的盒子**：`.awh-stations` 固定 `height:min(350px,56dvh)`，桌子画在该 canvas 底部，盒外（上下各约 40% 屏幕）无任何实体像素。 | `:222-241`、`:677-741` |
| J3 | 三件器物不是"像素风不好"，是**分辨率预算只有 1.3–4.5 KB**：五张精灵合计 11.9 KB（12 163 B），全部由 `render_workshop_table_sprites.py` 用 4–6 阶色带 + 4×4 Bayer 抖动几何拼出，没有 AO、没有接触阴影、没有法线暗示。 | 实测字节数 + `render_workshop_table_sprites.py:109-243` |
| J4 | "彩色扭蛋机"有代码级直接成因：分馏仪药液被硬编码为 `#0ea5e9` / `#67e8f9`（天蓝+青），与需求指定的翡翠绿 `#28c948` / `#7ef58a` **色相相反**；玻璃球内还塞了红蓝橙绿紫 5 颗 2.3px 彩珠。 | `:789-794`、`render_workshop_table_sprites.py:228-236` |
| J5 | 全界面是**Web 后台表单语言**：11 处结构块以 `rgba(…)` 半透明黑为底（C-01…C-11）、6 类结构块带 1–1.5px 彩边（chips 内再分 4 种色相）、**24 行 / 24 处 Unicode Emoji**；HUD 侧另有 999px / 9px / 6px / 4px 四种 Web 圆角（`index.html:1202`、`hud.js:2209/2214/2254/2942/3456`）。 | §1.3 C-1 / C-2 |
| J6 | 病灶已蔓延到战斗主界面：顶栏 `rgba(10,15,30,0.82)` + `backdrop-filter: blur(8px)`，`.round-pill` 圆角 999px，顶栏图标全是 Emoji。 | `index.html:1151-1171`、`:1198-1209`、`:5123-5133` |
| J7 | 仓库里躺着能直接救场的 AAA 素材，且**现状代码一个都没用**：`round_title_panel_9s.png` 600×200 / 158.0 KB，`round_threat_plate_9s.png` 420×72 / 38.9 KB，`merchant_journey_topbar_runtime_candidate.png` 1651×269 / 566.6 KB，`truth_book_bg_9s.png` 720×1280 / 1700.2 KB，`bg_combat_table_v2.png` 720×1280 / 1287.2 KB。 | 实测（附录 A） |
| J8 | 石室底图并非不存在——`workshop.png` 256×384 被用在**标题页**，唯独圆桌浮层不用它。这就是"素材沉睡"的直接证据。 | `pixel_workshop.css:2-6` |
| J9 | 换图不是充分条件：即便上了 780×1688 高清底图，只要浮层底仍是 `rgba` 黑膜、器物仍贴 350px 盒子、铭牌仍是 1px 彩边 + Emoji，观感依旧"网页弹窗"。**材质语言必须同时换**（本文第二、三部分）。 | §1.2 / §2 |
| J10 | 本次美术基调**不依赖任何外部生图接口**：`diegetic_tokens.css` 的 6 套材质全部由 CSS 渐变 + `clip-path` + 硬阶梯阴影构成。主控通报 `image-generator` HTTP 503 只影响「底图资产」的 Path A，不影响本规范的 Path B 与全部 UI 材质。 | 看板 #4；`diegetic_tokens.css` 全文 |

---

# 第一部分 · 三大病根的代码级精准定位

> 三个病根相互独立、可分别验收：**A 是"底"（遮挡关系）**、**B 是"物"（几何与分辨率预算）**、**C 是"面"（材质与排版语言）**。
> 只修 A → 变成"高清底图上的网页表单"；只修 B → 变成"精致器物浮在黑膜上"；只修 C → 变成"实体铭牌贴在死黑遮罩里"。三者必须同批判死。

## 1.1 病根 A：全屏半透明黑膜 + `backdrop-filter`，导致底层战斗 HUD 穿帮

### A-1 罪证表

| 编号 | 位置 | 实读代码 | 直接后果 |
|---|---|---|---|
| A-1 | `src/ui/workshop_hall_ui.js:101-122` | `position: fixed; inset: 0; width: 100vw; height: 100dvh;` + `background: radial-gradient(circle at 50% 48%, rgba(10,11,20,0.54) 0%, rgba(5,7,13,0.80) 72%, rgba(4,5,10,0.90) 100%)` | 浮层覆盖全屏，但**最中心仍有 46% 的透光率**；屏幕中心恰好是战斗最热闹处 → 连击、SP、炮台直接透上来 |
| A-2 | 同上 `:109-110` | `backdrop-filter: blur(2.5px); -webkit-backdrop-filter: blur(2.5px);` | 把底层战场糊成"半透明灰雾"，正是"像盖在战斗上的弹窗"的成因；同时违反 **00 宪章 §1.4 铁律 1**（`unified_ui_design_standard.md:176` 明令禁止 `backdrop-filter`） |
| A-3 | `:129-137` | `.awh-backdrop-canvas { position:absolute; inset:0; z-index:0 }`，但绘制函数 `drawWorkshopHallBackdrop`（`:636-672`）**只画了 2 盏 7×9px 小提灯和 16 粒 1.5–2px 浮尘** | 「背景层」在语义上存在、在画面上几乎为空 → 全屏没有任何石室/石壁/穹顶实体像素 |
| A-4 | `:1442-1450` | `dustMotes = Array.from({length:16}, …)`，最亮 `alpha 0.22–0.47`、`size 1.5/2px` | 全屏最大的"实体"是 16 个 2px 亮点 |
| A-5 | `:142-151` | `.awh-shell { width:100%; max-width:440px; height:100dvh; background: transparent }` | 手机端外壳**自身透明**：可视区 100% 由 A-1 黑膜承担 |
| A-6 | `:222-232` | `.awh-stations { width:min(376px,96vw); height:min(350px,56dvh); max-height:min(360px,58dvh); margin:auto }` | 390×844 下内容带只有 **350px（41.5% 屏高）**；上下合计约 490px（58%）是**纯黑膜无像素** |
| A-7 | `src/styles/pixel_workshop.css:2-6` | 石室底图仅用于标题页：`html.art-pixel #phase-meta { background:#102837 url("../../assets/pixel-production/workshop.png") center / cover }` | 证明"石室背景"资产存在且已被验证可用，唯独圆桌浮层不接 |

### A-2 量化的"65% 死黑"

390×844 视口下的实算（均由上述 CSS 直接推出，非目测）：

| 分区 | 高度 / 占屏 | 该区内的实体像素 |
|---|---|---|
| 全屏黑膜 | 844px（**100%** 覆盖） | 无（膜本身 alpha 0.54 中心 → 0.90 边缘） |
| 内容带 `.awh-stations` | 350px（41.5%） | 仅桌台精灵带（`tableY≈184.5` → 桌沿 339.5，约 155px 高）含不透明像素；其余为透明 canvas |
| 结构块 `.awh-header` + `.awh-footer` | ≈ 130px（15.4%） | `rgba(12,15,25,0.94)` 黑底 + 文字（`:168`、`:542`） |
| 纯膜无像素区（`margin:auto` 上下空隙） | ≈ 360px（42.7%） | 0（仅 2 盏提灯、16 粒 1.5–2px 浮尘） |

→ 严格像素口径：**42.7% 纯膜** + 41.5% 内容带内约 82% 的透明 canvas 面积（≈34%） = **≈77% 的画面不含任何场景实体像素**；即使按最保守口径（把桌台整块算作实体）也仍有 **≥ 62%** 是"无实体的黑"。与用户口述"65% 以上为死黑半透明遮罩"一致（用户口径偏保守）。

### A-3 层级关系（为什么下层 HUD 会露出来）

| 层 | z 值 | 权威出处 |
|---|---|---|
| 战斗 HUD / 顶栏 | `150` | `src/ui/kit/tokens.css:133`、`src/ui/kit/tokens.js:23-24` |
| 工坊圆桌浮层 | `3100`（`Z_INDEX.OVERLAY_DISPATCH`） | `src/ui/kit/tokens.js:39`、`workshop_hall_ui.js:107` |

层级本身正确（浮层压住 HUD）；**穿帮不是 z 值问题，是 alpha 问题**。因此修复方向唯一：**把浮层底变成 alpha = 1 的实体石室**，而不是继续加 z 或加深黑色。

### A-4 修复判据（可自动断言）

1. `#normal-workshop-dispatch-overlay` 计算样式 `background-image` 中不得出现 `rgba(*,*,*,<1)`；允许的底座写法：`.alch-stone-shell`（不透明石室，见 `diegetic_tokens.css` 组件 00）。
2. 全浮层子树内 `backdrop-filter` 命中数 = 0。
3. 背景 canvas 必须承载**至少 1 张 ≥ 720px 宽的高清底图**（见 §3.4 Path A/B），不得再以"2 盏提灯 + 16 粒尘"充当背景。
4. z 值不变（`3100`），不改动 `tokens.js`。

---

## 1.2 病根 B：桌台浮空截断 + 器物降级为几何色块

### B-1 罪证表

| 编号 | 位置 | 实读代码 | 直接后果 |
|---|---|---|---|
| B-1 | `workshop_hall_ui.js:222-232` | `.awh-stations { height:min(350px,56dvh) }` | 舞台是盒子，不是画布 |
| B-2 | `:677-741` | `drawAlchemyRoundTableCanvas`：`tableW = W*0.98`；`tableH = round(tableW*156/368)`；`tableY = H - tableH - max(8, H*0.03)` | 桌子被压在 350px 画布的**最底部**：H=350 时 `tableH≈155`、`tableY≈184.5`，桌沿下缘 y≈339.5 —— **距画布底仅 10px** |
| B-3 | `:687-692` | 唯一的"落地感"是一个 `rgba(4,5,10,0.52)` 椭圆：`ctx.ellipse(W*0.5, tableY+tableH*0.88, tableW*0.48, tableH*0.22)` | 桌下**没有桌腿、没有柜体、没有地面接触缝**，只有一团半透明阴影 → 视觉判断即"浮在半空并被切断" |
| B-4 | `:313-346` | 席位用百分比定位在同一个 350px 盒内：`.is-seat-left { left:1%; bottom:24%; width:31% }`、`.is-seat-center { bottom:35%; width:40% }`、`.is-seat-right { bottom:24%; width:33% }` | 器物底边落在 y≈266（盒底往上 84px）而桌沿在 339.5 → 器物"站在桌面板中间偏后"，且**桌台本身没有纵深，器物无法产生前后遮挡关系** |
| B-5 | `:39-45` | `WORKSHOP_TABLE_SPRITES` 指向 `assets/pixel-production/workshop_table/*.png` | 全套器物走这 5 张程序化精灵 |
| B-6 | `:355-368` | `.awh-prop-img { max-height:132px; filter: drop-shadow(0 6px 4px rgba(0,0,0,0.72)) }` | 唯一的立体感是一层 4px 模糊投影（且是 CSS 高斯模糊，违反 00 铁律） |
| B-7 | `scripts/render_workshop_table_sprites.py:109-173` | `render_table_counter`：`W,H = 184,78` 起绘，`wood` 仅 6 阶、`apron` 4 阶、`brass` 4 阶，`dither_pick(..., BAYER4)` 抖动着色，`add_outline()` 1px 描边，`to_image_2x()` 最近邻放大 2× | 输出 368×156 的"弧形桌"，工艺上限就是**6 阶色带 + 抖动**，无 AO/无法线/无接触缝 |
| B-8 | 同上 `:176-243` | `render_prop_fractionator`：72×76 起绘，`glass` 4 阶蓝系，顶部 13×12 玻璃球内塞 `marbles` 5 颗（`#ef4444/#3b82f6/#f59e0b/#10b981/#a855f7`） | 144×152 的"分馏仪"= 玻璃球 + 5 颗 2.3px 彩珠 + 12 槽铜轮 → 用户看到的就是**彩色扭蛋机** |
| B-9 | `workshop_hall_ui.js:746-871` | `drawFractionatorMiniScene` 与精灵**并行存在**且色系不同：药液 `#0ea5e9`（`:789`）+ 液面 `#67e8f9`（`:792`）+ 3 颗弹珠 `['#38bdf8','#fb923c','#c084fc']`（`:854`） | 同一个分馏仪出现两套美术、且都与"翡翠绿 `#28c948/#7ef58a`"相反 |
| B-10 | 实测字节数 | `table_counter.png` 4551 B / `prop_fractionator.png` 2268 B / `prop_furnace.png` 2596 B / `prop_merchant.png` 1355 B / `prop_anvil.png` 1393 B（合计 **12 163 B**） | 单件 1.3–4.5 KB 的 PNG 在 390 宽屏上被拉伸到 120–368px，等效每像素成本 ≈ 10–30 B/千像素，**不可能承载玻璃折射、金属高光、接触阴影** |

### B-2 分辨率预算对照（本文给出的新预算）

| 资产 | 现状 | 目标 | 倍数 |
|---|---|---|---|
| 石室/工坊底图 | 无（仅黑膜） | 780×1688 @2x（`workshop_roundtable_hero_9x16.png`，Path A）或 720×1280 现有 `bg_combat_table_v2.png` 延展（Path B） | ∞ / 4.4× 面积 |
| 桌面 | `table_counter.png` 368×156 / 4.4 KB | 台面作为底图的一部分（不单独出精灵），或 ≥ 780×300 / PNG-8 40–80 KB | ≥ 4× 像素 |
| 单件器物 | 144–176px 宽 / 1.3–2.6 KB | ≥ 320px 宽 / 24–60 KB（3 层：主体 + 材质高光 + 动态光效分离） | ≥ 2× 线性、≥ 20× 字节 |
| 动态光效 | 单 canvas 内 3 个径向渐变 | 独立叠加层（炉火/紫烟/气泡/星火/烛火 5 个粒子系） | — |

> **结论（工程口径）**：B 病根**不能靠改 CSS 修**。必须换素材（底图 + 器物）并**把动态光效从精灵里剥离**成独立层。CSS 层能做的是：给器物加**接触阴影槽**（`.alch-drawer-recess` 的 `--alch-ao-contact`）与**实体底座**，保证在换图完成前也不再"悬浮"。

### B-3 修复判据

1. 桌面 canvas 必须**铺满 100dvh 的 Z0 层**，不得再出现 `height:min(350px,56dvh)` 的舞台盒（若保留 `.awh-stations` 名称，其高度契约改为 `height:100%`）。
2. 桌台必须有**可见的桌沿厚度 + 桌下柜体/抽屉面**（≥ 60px 高），且桌沿与柜体之间有一条 `--alch-walnut-ao` 接触缝。
3. 每件器物底部必须有**不透明度 = 1 的接触阴影带**（不是 `filter: blur`），并与桌面板缝对齐。
4. 单件器物 PNG ≥ 320px 宽；`file` 体积 < 24 KB 的器物图一律视为"未换图"（可 grep 断言）。

---

## 1.3 病根 C：Web 后台表单语言（扁平黑框 + 1px 彩边 + Emoji）

### C-1 结构块罪证（`src/ui/workshop_hall_ui.js`，全部为随 JS 注入的 `#alch-workshop-hall-styles`）

| 编号 | 行号 | 现状 | 违反条款 |
|---|---|---|---|
| C-01 | `:162-171` | `.awh-header { background: rgba(12,15,25,0.94); border: 2px solid #6e5529; box-shadow: inset 1px 1px 0 #2d3547, … }` | 半透明黑框 + 1px 内高光（00 §1.4.2 禁止细线框） |
| C-02 | `:195-215` | `.awh-boss-strip { background:#17121b; border:1px solid #6e454b }`、`.is-imminent { background:#2b1217; border-color:#e8685c }` | 1px 彩边矩形 = 用户点名的"扁平红框 Boss 预警条" |
| C-03 | `:243-264` | `.awh-mini-btn { background:#182032; border:1.5px solid #5b6b84; box-shadow: inset 1px 1px 0 rgba(255,255,255,.08) }` | 1.5px 蓝灰细边 |
| C-04 | `:376-392` | `.awh-prop-label { background: rgba(11,14,24,0.90); border: 1.5px solid var(--awh-accent) }` | 半透明黑底 + 1.5px 彩边（accent 逐席注入 `#4a88b5` 蓝 / `#3d9978` 绿 / `#d4a644` 金 / `#a768dc` 紫，见 `:1174/1192/1225/1247`） |
| C-05 | `:502-534` | `.awh-chip { background:#101522; border:1px solid #3c485e }`；`.is-gold #c49a45`、`.is-jade #4ec796`、`.is-cyan #38bdf8`、`.is-arcane #a768dc` | **1px 霓虹青/蓝 Web 胶囊标签**的原始出处（`#38bdf8` 天蓝、`#4ec796` 玉绿） |
| C-06 | `:535-545` | `.awh-footer { background: rgba(12,15,25,0.94); border: 2px solid #394357 }` | 扁平黑条 footer |
| C-07 | `:580-602` | `.awh-skip-combat-btn { background: linear-gradient(180deg,#1b4332,#0d2b1f); border:2px solid #4ec796 }` | 绿框绿渐变按钮 = 用户点名的"绿框按钮" |
| C-08 | `:393-411` | `.awh-empty-seat { background: rgba(14,11,10,0.84); border:1px solid #4c3b24; color:#94a3b8 }` | 半透明黑条 + `#94a3b8`（6.86:1，00 宪章 §1.4.6 已判违规） |
| C-09 | `:1429` | 内联：`style="font-size:11px;color:#f3dfaa;padding:2px 6px;background:rgba(20,25,35,0.85);border-left:2px solid #d4a644;…"` | **黄色左竖线 + 半透明黑框**（用户点名）——且是内联样式，最难被后续规范覆盖 |
| C-10 | `:412-425` | `.awh-stage-frame { background:#080a12; border:1.5px solid var(--awh-accent); box-shadow: inset 0 0 0 1px #05060b }` | 器物微景一律塞进 64×46 黑框（"仪器缩略图"而不是仪器本身） |
| C-11 | `:123-128` | 浮层内 `* { border-radius: 0 !important }` | 本条**与规范一致**（00 铁律），但会把任何用 `border-radius` 画的圆章/蜡封清零 —— 本文因此规定形状一律走 `clip-path`（`diegetic_tokens.css` 契约 5） |

### C-2 Emoji 清单（`workshop_hall_ui.js`，实测 **24 行 / 24 处**，命令：`Select-String -Pattern '[\u2600-\u27BF\uD83C-\uD83E\uD800-\uDFFF]'`）

| 行号 | 出现形态 |
|---|---|
| `:82`、`:90` | `🔥 狂热满溢` / `🔥 0/10`（Fever 标签） |
| `:1169`、`:1178` | `⚗️`（分馏站图标 / chip `⚗️ ×3 弹珠`） |
| `:1179`、`:1180` | `🧩 ×N` / `🔮 ×N` |
| `:1187`、`:1203` | `🔥`（熔炉合成 / 熔炉精炼站图标） |
| `:1198`、`:1213` | `📦 ×N`（弹药库 / 储备） |
| `:1220`、`:1229`、`:1230` | `⚒️`、`🔥 免费起炉`、`💎 N` |
| `:1242`、`:1255`、`:1256` | `🕯️`（旅商图标 / 奇珍摊位）、`💎 N`（旅商 chips） |
| `:1365`、`:1366` | `⚠️ 本回合首领…` / `⚔️ N回合后首领…` |
| `:1401` | `🕯️ 旅商未至` |
| `:1407`、`:1409`、`:1410` | `💎 N`、`📦 弹药库 (N)`、`⚔️ 直接开战 +N💎` |
| `:1422`、`:1423` | `✦ 超凡图鉴`、`📖 图鉴` |

> **替换路径已存在**：`src/ui/kit/icon_registry.js:374` 的 `renderGameIcon(id, opts)` 支持 `attr:` / `skill:` / `rune:` / `currency:` / `ui:` 命名空间，`primitives.js:39-73` 的 `renderAlchButton({iconId})` 已在用。**无需新造图标系统**，只需把上述 23 处字符串换成 `renderGameIcon('currency:run_fragment')` / `renderAlchButton({ iconId:'ui:codex' })` 等（对照表见附录 C）。

### C-3 同一病灶在战斗主界面的镜像（第三部分要一并对齐）

| 位置 | 现状 |
|---|---|
| `index.html:1151-1171` | `#unified-top-bar { background: rgba(10,15,30,0.82); backdrop-filter: blur(8px); border-bottom: 1px solid rgba(71,85,105,0.4) }` |
| `index.html:1198-1209` | `.round-pill { background: rgba(15,23,42,0.7); border: 1px solid #475569; border-radius: 999px }` |
| `index.html:1210-1216` | `.shield-pill { background: rgba(14,116,144,0.22); border: 1px solid rgba(103,232,249,0.55) }`（霓虹青） |
| `index.html:5124-5133` | `🔰` 护盾、`💎` 碎片、`⏩` 加速、`⚙️` 设置、`🔊/🔢/🖥` 设置项图标 |
| `index.html:5704-5706` | 连击：`<span id="multiplier-val" class="… rounded border border-amber-400/70 bg-slate-950/85 …">` |
| `src/ui/hud.js:282-304` | `.cmd-lcd-counter { background:#051011; border: 1px solid #7a5c22 }`（1px 铜边） |
| `src/ui/hud.js:2209-2214` | `.mcd-awakening-bar { background:#0f172a; border:1.5px solid #fbbf24; border-radius:9px }`、`.mcd-sp-bar { border-radius:999px }` |
| `src/ui/hud.js:2939-2942` | `.combat-star-hud-card` 内部 `background:#1e293b; border:1px solid #94a3b8; border-radius:4px` |
| `src/ui/hud.js:3456` | `card.style.cssText = 'background:rgba(15,23,42,0.85);border:1px solid rgba(168,85,247,0.4);border-radius:6px;…'` |

---

# 第二部分 · 暗黑哥特炼金沉浸式 UI 美术基调规范

## 2.0 基调一句话与五条不可协商公理

> **一句话基调**：玩家不是"打开一个界面"，而是**俯身凑近一张被炉火照亮的陈年胡桃木工作台**；所有信息都是被**锤打、蚀刻、浇铸、火漆封印**在器物上的，没有一块塑料、没有一层膜、没有一个悬浮矩形。

| 公理 | 内容 | 反例（现状） |
|---|---|---|
| **P1 明暗至上（Chiaroscuro）** | 画面只允许一个主光源（中央熔炉）+ 数个次光源（壁龛蜡烛/桌面火盆/药液辉光）。亮部与暗部的**黑白面积比 ≥ 1 : 2**，且暗部必须是**有材质纹理的暗**，不是 `rgba(0,0,0,.8)` 的平涂暗。 | `rgba(5,7,13,0.80)` 平涂黑膜 |
| **P2 零悬浮** | 任何可交互物必须有**物理归属**：钉在墙上、搁在桌上、嵌在柜里、挂在链上、压着蜡。没有任何元素可以"漂浮在画面中央"。 | `.awh-chip`、`.awh-footer`、`.awh-boss-strip` 全部悬空 |
| **P3 实体接触** | 物体与承载面之间必须有**接触阴影（AO）+ 边缘勾光（rim）**；阴影方向锁死 **右下 +45°**（00 宪章 §1.2），高光方向锁死 **左上 135°**。 | 器物只有 `drop-shadow(0 6px 4px)` 一团模糊灰 |
| **P4 材质差异化** | 六种材质必须**闭着眼摸得出来**：木=暖褐+直纹+哑光；铁=冷灰+锤坑+硬高光；铜=黄褐+铜绿+细亮棱；纸=米黄+纤维+墨；玻璃=冷青+折射+边缘白线；辉光=高饱和自发光+无阴影。**同一画面内不得让两种材质用同一套渐变**。 | 所有块都是 `#1x1x2x` 平涂 + 1px 边 |
| **P5 光源唯一（世界锁光）** | 器物本体可转动，**高光与暗部不随本体旋转**（00 §1.2 铁律 4）。所有 DOM 材质的 `inset` 高光方向、外投影方向必须一致，不允许某个组件"反着打光"。 | 现状 `inset 1px 1px 0` 与 `0 6px 4px` 混用且方向不一 |

## 2.1 核心色板与 65 : 22 : 8 : 5 冷暖光比

### 2.1.1 光比预算（面积口径，合计 100）

| 权重 | 光种 | 色域 | 画面归属 | 实现层 | Token |
|---|---|---|---|---|---|
| **65** | 冷靛灰环境光 | `#06070e` → `#1e2336` → `#2b3348`（棱） | 全屏石室、穹顶肋架、拱龛、远景纵深 | Z0 底图 + `.alch-stone-shell` | `--alch-stone-0..4`、`--alch-stone-rim` |
| **22** | 炉火暖橙主光 | `#c2410c` / `#ff5c10` / `#ff8c24` / `#fff0a8` | 中央熔炉 + 台面暖反射 + 右砧棱边勾光 | Z1 Canvas 光效 + 台面 `--alch-walnut-glaze` | `--alch-ember*`、`--alch-glow-ember` |
| **8** | 炼金辉光（翡翠绿 + 秘紫） | `#28c948` / `#7ef58a` / `#6e2c91` / `#9c48c9` | 左瓶药液与气泡、炉顶紫烟、法阵金光 | Z1 Canvas 粒子 + `.alch-elixir-phial` | `--alch-elixir*`、`--alch-smoke*`、`--alch-rune` |
| **5** | 镜面勾边高光 | `#d9f2ff` / `#7e8a9e` / `#eed58c` | 玻璃边缘 1px、铁棱 1–2px、铜牌亮棱 | CSS `inset` 硬阶梯 | `--alch-glass-rim`、`--alch-iron-hi`、`--alch-brass-gleam` |

**预算纪律**：任一屏内「暖橙 + 辉光」的发光像素面积超过 30% 即视为过曝（会失去 Chiaroscuro）；翡翠绿与秘紫**永不同框相邻**（中间必须隔一段暖橙或冷石）。

### 2.1.2 主色板（21 个角色色 / 34 个色值，可直接抄进代码）

| 角色 | 名称 | Hex | Token | 允许出现的位置 |
|---|---|---|---|---|
| 石室最暗 | Vault Ink | `#06070e` | `--alch-stone-0` | 拱顶、四角、画面边缘 |
| 石室基色 | Masonry | `#0b0d17` | `--alch-stone-1` | 大面积墙面 |
| 石室受光 | Lit Stone | `#141a2b` | `--alch-stone-2` | 靠光源的石面 |
| 石室近光 | Near Stone | `#1e2336` | `--alch-stone-3` | 烛光/炉光 200px 内 |
| 石材棱 | Stone Rim | `#2b3348` → `#46536e` | `--alch-stone-4` / `-rim` | 拱肋、檐口、石块上棱 |
| 胡桃木主体 | Walnut | `#241711` / `#341f16` | `--alch-walnut-2/3` | 台面、柜体 |
| 胡桃木受火 | Warm Walnut | `#4e3122` / `#69442e` | `--alch-walnut-4/5` | 桌沿斜切面、炉前 120px |
| 铸铁主体 | Cast Iron | `#12151e` / `#1b2029` | `--alch-iron-1/2` | 铁砧、炉门、铰链、铁链 |
| 铸铁亮棱 | Iron Edge | `#3d4657` / `#55617a` | `--alch-iron-4/5` | 铁件上棱、砧面 |
| 氧化黄铜 | Brass | `#6e4f22` / `#9a7433` / `#c8a04a` | `--alch-brass-base/mid/lit` | 铭牌、导管、卡扣、砝码 |
| 黄铜高亮 | Brass Gleam | `#eed58c` | `--alch-brass-gleam` | 铜棱 1–2px、铆钉顶 |
| 铜绿 | Verdigris | `#3f6b58` | `--alch-brass-verdigris` | 旧铜件（非交互件） |
| 羊皮纸 | Parchment | `#e8d9b5` / `#dcc79c` | `--alch-parch-1/2` | 墙上草图、NPC 便签、图鉴页 |
| 纸墨 | Iron Gall Ink | `#2a1c10` | `--alch-ink-brown` | 羊皮纸上的**唯一正文色** |
| 火漆 | Sealing Wax | `#7a1f1c` / `#b33a2e` | `--alch-wax-red(-hi)` | 战书 CTA、封缄、盖章 |
| 玻璃腔 | Glass Cavity | `#0f2430` / `#1d4454` | `--alch-glass-1/2` | 烧瓶壁、冷凝管 |
| 红铜 | Copper | `#a55a33` / `#e08a52` | `--alch-copper(-hi)` | 弯折导管、铜箍 |
| 翡翠药液 | Elixir | `#28c948` / `#7ef58a` | `--alch-elixir(-hi)` | 左侧分馏瓶**唯一**液体色 |
| 炉火 | Ember | `#ff5c10` / `#ff8c24` / `#fff0a8` | `--alch-ember*` | 炉膛、炭床、烛焰核心 |
| 紫烟 | Arcane Smoke | `#6e2c91` / `#9c48c9` | `--alch-smoke*` | 炉顶升腾烟（半透明 ≤ 0.34） |
| 法阵金 | Rune Gold | `#eed58c` | `--alch-rune` | 桌面中央法阵、符文环 |

> **红线**：上表之外**不得新增"主色"**。现状的 `#38bdf8`（天蓝芯片边）、`#4ec796`（玉绿按钮）、`#0ea5e9`（天蓝药液）、`#a768dc`（紫芯片边）、`#c49a45`（随手金）全部退出（→ §2.6 R3）。

### 2.1.3 色阶扩展豁免规则（给评审一把尺，避免"色相泛化"误杀）

> 起因：执行阶段实测 `src/styles/workshop_hall_diegetic.css` 共 **96 个不同 hex**，其中只有 **24 个**能逐字命中上表——如果按"表外一律违规"机械评审，会把大量合法的木/铜明暗过渡判死。因此把"主色"与"色阶"分开定义。

**定义**：**主色**=色相（Hue）坐标，只有上表 24 个；**色阶**=同一色相内的明度/饱和度过渡，可自由扩展。

| 判定 | 规则（全部满足才算合规色阶） |
|---|---|
| S1 色相近邻 | 与某个主色的 **ΔH ≤ 25°**（HSL 色相角；木/铜/金的暖色族实测跨度 18.9°–44.7°，紫族 266.7°–282.4° 均在此容差内） |
| S2 不新增霓虹 | **S ≤ 75% 且 L ≤ 85%** 的色值方可作为**面积色**；S=100 的近白亮紫/亮青只允许作为 **≤1px 线或 ≤2px 文字高光** |
| S3 不夺主光 | 单块面板内色阶数 ≤ 4 阶（含高光/暗棱），超过即为"渐变糊墙" |
| S4 语义不复用 | 不得用某主色的**色相**去表达另一语义（例：翡翠绿只表达药液/正向，绝不用于"警告"；紫只表达 Fever/术法，绝不用于"局内碎片"） |

**照此尺子的实测判定（`workshop_hall_diegetic.css`，2026-12-08 实测）**：

| 组 | 实测 hex | H 角 | 判定 |
|---|---|---|---|
| 胡桃木族 | `#070403` `#0c0703` `#160f07` `#241711` `#4e3122` `#87593a` … | 18.9°–24.2° | ✅ 合法色阶（对应 `--alch-walnut-0..6`） |
| 黄铜族 | `#1c1309` `#4b3019` `#6b4f22` `#9a7433` `#b98b3c` `#e8c273` `#fff4d2` … | 35.5°–44.7° | ✅ 合法色阶 |
| 紫/术法族 | `#221236` `#6b3f97` `#7d5aa8` `#a768dc` `#c9a0f0` `#efdcff` `#f0ccff` | 266.7°–282.4° | ✅ 色相合法（与 `--alch-arcane #b06ad8` H=278.2° 相差 ≤ 11.5°）；⚠ 但**用于"局内碎片读数"属 S4 语义复用违规**（详见 §2.7-A1） |
| 玉/翡翠族 | `#12301f` `#0b2015` `#2f7a52` `#c8f7d4` | 146°–148° | ✅ 合法色阶（`#12301f` 与 `--alch-text-jade-bg` 逐字相同） |
| 冷玻璃族 | `#3f6b6a` `#10202a` `#0a141a` `#d8eef0` | 178.6°–203.1° | ✅ 色相合法（贴近 `--alch-glass-3 #3c7488` H≈197°）；⚠ 但**用作可交互 chip 的边框色属 S2/S4 风险**（详见 §2.7-A3） |
| 危险红 | `#e2564a` | 4.7° | ✅ 与 `--alch-danger #e8685c`（H≈4.8°）同相，应改为引用令牌而非常量 |

> **结论**：这 96 个 hex 中**没有出现"新增主色"**（无青蓝 `#38bdf8` 系、无赛博紫 `#a855f7` 系、无荧光绿 `#4ade80` 系抢用）。72 个"表外"色值的绝大多数属于 S1 合法色阶；真正的违规是**用法**（语义复用、软光晕、1px 边框），不是**色值本身**。评审请按 S1–S4 判用法，不要按"是否在表内"判色值。

## 2.2 六大物理材质体系（D1–D6）

> 编号承接 02 标准的 M1–M5：**D2 锤纹铸铁 = M5 的锤纹扩展**、**D3 氧化黄铜 = M1 的氧化扩展**、**D5 吹制玻璃 = M3**；**D1 胡桃木 / D4 羊皮纸 / D6 炼金辉光为本文新增**，建议 02 下一版收编为 M6 / M7 / M8。

### D1 · 陈年胡桃木（Aged Walnut）

| 项 | 配方 |
|---|---|
| 基底四阶 | `#160e0b`（背光）→ `#241711`（主体）→ `#341f16`（受光）→ `#4e3122`（近炉）；桌沿斜切面再加 `#69442e` / `#87593a` 两阶只在 ≥ 8px 宽的倒角带出现 |
| 纹理 | 竖向木板缝 `repeating-linear-gradient(90deg, rgba(0,0,0,.42) 0 1px, rgba(255,255,255,.03) 1px 2px, transparent 2px 9px)`（板宽 9px 对齐像素栅格）+ 顺纹 `repeating-linear-gradient(1.6deg, …)` 5px 周期 |
| 边缘高光 | **只允许桌沿上棱 2px**：`inset 0 2px 0 rgba(255,244,210,.16)`；受炉火段替换为 `--alch-walnut-glaze` 暖罩（`rgba(255,140,36,.16)`），不得把整块木头提亮 |
| 环境遮蔽（AO） | 板缝 `inset 0 6px 0 -4px rgba(4,5,10,.70)`（2px 硬带）+ 器物底部接触带 `--alch-ao-contact`（`0 3px 0 rgba(4,5,10,.72), 0 9px 0 -2px rgba(4,5,10,.42)`）+ 桌沿与柜体接缝 `#050302` 1px |
| 禁止 | ❌ 木纹用 `blur` 或低透明度大图 ❌ 高光画成白色斜带（那是塑料） ❌ 木头整面加圆角或描金边 |
| Token | `--alch-walnut-0..6`、`--alch-tex-plank`、`--alch-tex-grain`、`--alch-grad-walnut` |
| 组件 | `.alch-drawer-recess`（抽屉/柜面）、台面用 `.alch-stone-shell` 之外的 `--alch-grad-walnut` |

### D2 · 锤纹铸铁（Hammered Cast Iron）

| 项 | 配方 |
|---|---|
| 基底四阶 | `#0a0c12` → `#12151e` → `#1b2029` → `#2a3140`；亮棱 `#3d4657`，锤顶反光 `#55617a`，最高点 `#7e8a9e` **仅 1px** |
| 锤纹 | 双层 `repeating-radial-gradient`（中心 `12px 10px` 与 `28px 24px`，周期 7px），明暗各 1px —— 形成"凹坑—凸点"成对，**不可只做亮点**（只做亮点会变磨砂不锈钢） |
| 边缘高光 | 上棱 + 左棱 2px `#3d4657`，下棱 + 右棱 2px `#050609`；受火侧棱边可换 1px `rgba(255,140,36,.55)` 暖勾（右砧专用） |
| 环境遮蔽 | 铆钉孔 `#050609` 2×2；接缝 `inset 2px 2px 0 rgba(4,5,10,.92)`；大件四角 `3×3` 铆钉（`radial-gradient` 叠角，见 `.alch-plaque-brass` 写法） |
| 禁止 | ❌ 平滑渐变（会变塑料） ❌ 镜面白高光 ❌ 用圆角 |
| Token | `--alch-iron-0..5`、`--alch-iron-hi`、`--alch-tex-hammer`、`--alch-grad-iron-plate` |

### D3 · 氧化黄铜（Oxidised Brass）

| 项 | 配方 |
|---|---|
| 基底四阶 | `#3a2611` → `#6e4f22` → `#9a7433` → `#c8a04a`；亮点 `#eed58c`；蚀刻槽底 `#1c1206` / `#2a1c0c` |
| 氧化 | 铜绿只出现在**非交互件**（旧管、废弃铰链）：`#3f6b58` 1–2px 斑点带，交互件（铭牌/按钮/拉手）禁止铜绿，否则玩家读不出"可点" |
| 边缘高光 | 上棱 2px `#c8a04a` + 1px `#eed58c`；下棱 2px `#3a2611`；**亮棱永远不闭合**（至少留一角断开，暗示金属厚度） |
| 环境遮蔽 | 蚀刻凹槽 `inset 0 2px 0 rgba(4,5,10,.92), inset 0 -1px 0 rgba(238,213,140,.26)`；铆钉四周 1px `#120b04` |
| 禁止 | ❌ 中调铜（`#6e5529`/`#8a6a2e`）上放浅金文字 —— **实测仅 5.81:1 / 4.43:1，未达 AAA**（见 §2.5） |
| Token | `--alch-brass-*`（shadow/base/mid/lit/gleam/etch/verdigris/ao）、`--alch-grad-brass-plate`、`--alch-grad-brass-etch` |
| 组件 | `.alch-plaque-brass`、`.alch-inlaid-brass-tag`、`.alch-chain-seal` |

### D4 · 陈旧羊皮纸（Aged Parchment）

| 项 | 配方 |
|---|---|
| 基底 | `#efe0bd` → `#e8d9b5` → `#dcc79c` → `#c9ac7c`；毛边 `#a98a5c`；烤边 `#6b4a28` |
| 纹理 | 纤维 `repeating-linear-gradient(115deg, rgba(84,56,24,.06) 0 1px, transparent 1px 4px)` + 三处低透明水渍径向斑（`rgba(120,80,40,.10–.16)`）+ 折痕 1px 暗线 |
| 边缘 | **毛边用 `clip-path` 多边形抖动**（±1–3px），不用 `border-radius`；上下缘焦痕靠 `inset 0 -3px 0 rgba(107,74,40,.22)` |
| 排版 | 正文一律 `--alch-ink-brown: #2a1c10`（在 `#dcc79c` 上 **9.98:1**）；不得用纯黑 `#000`（像打印稿）也不得用浅金（像贴纸） |
| 环境遮蔽 | 纸张投影用 `filter: drop-shadow`（blur=0 两层）跟随毛边轮廓；压钉/蜡封在 `::before` 用 7px 菱形铁钉 |
| 禁止 | ❌ 圆角 ❌ 纯白底（会抢走"陈旧"） ❌ 纸上再叠半透明黑（等于二次遮罩） |
| Token | `--alch-parch-0..3`、`--alch-ink-brown`、`--alch-tex-parch-*`、`--alch-grad-parchment` |
| 组件 | `.alch-parchment-note`（NPC 台词卡 / 图鉴摘要 / 战斗星卡） |

### D5 · 吹制炼金玻璃（Blown Alchemical Glass）

| 项 | 配方 |
|---|---|
| 玻璃体 | `#0f2430`（腔体）→ `#1d4454`（折射面）→ `#3c7488`（厚度面）；边缘 1px `#d9f2ff`（冷白线，玻璃的"存在证据"） |
| 高光 | 左侧固定 2px 竖条 `linear-gradient(180deg, rgba(240,248,255,.55) 0 40%, rgba(240,248,255,.14) 40% 100%)`，**世界锁光不随液体涨落**（`.alch-elixir-phial::after`） |
| 液面 | 顶部 3px 弯月 `--alch-elixir-hi`，其下 `#4ade63` → `#28c948`；液面上方留 2px 空气层（`rgba(217,242,255,.06)`） |
| 铜箍 | 上下各 2–3px `--alch-grad-copper`；冷凝管弯折处加 1px `#e08a52` 暖反光（炉火侧） |
| 环境遮蔽 | 玻璃与桌面接触处 `inset 0 -2px 0 rgba(4,5,10,.65)` + 瓶底 3px 椭圆接触影 |
| 禁止 | ❌ `backdrop-filter` 做磨砂玻璃 ❌ 大面积白色高光（会变塑料瓶） ❌ 药液用蓝/青色（现状 `#0ea5e9`，见 B-9） |
| Token | `--alch-glass-0..3`、`--alch-glass-rim`、`--alch-copper*`、`--alch-grad-glass`、`--alch-grad-elixir` |

### D6 · 炼金辉光（Alchemical Luminescence）

| 项 | 配方 |
|---|---|
| 三色权 | 炉火 `#ff5c10/#ff8c24/#fff0a8`；翡翠 `#28c948/#7ef58a`；秘紫 `#6e2c91/#9c48c9`。**法阵金光 `#eed58c` 为第四色但只做线**（1–2px 环） |
| 发光写法 | 只能"两层"：**核心实心色**（100%）+ **外晕径向渐变**（中心 0.95 → 边缘 0，半径 ≤ 2.2× 核心）。禁止 `filter: blur()`、禁止 `box-shadow: 0 0 Npx` 大范围光晕（00 §1.4.1 禁令） |
| 明暗 | 发光体**不接收阴影**（自身即光源），但必须**投射暖光到相邻材质**：木面暖罩 `rgba(255,140,36,.16)`、铁棱暖勾 1px、玻璃边缘冷白线 |
| 面积 | 单屏辉光像素 ≤ 8%（预算）；紫烟 alpha ≤ 0.34，且必须"上淡下浓" |
| 禁止 | ❌ 霓虹描边（`#38bdf8` 边框） ❌ 发光体带黑色投影 ❌ 用发光充当按钮边框（发光只表达能量，不表达可点） |
| Token | `--alch-ember*`、`--alch-elixir*`、`--alch-smoke*`、`--alch-rune`、`--alch-glow-ember/smoke/elixir/rune`、`--alch-anim-flicker/ember/candle/smoke/rune` |

## 2.3 Diegetic 世界内物理交互物组件语言对照表

> 用法：左列是"现状 Web 控件"，中列是"它在世界里的实体"，右列是可落地的 class 与素材。**没有中列就不许出现在画面上。**

| # | 现状 Web 控件（位置） | 世界内物理物 | 素材 / 实现 | 尺寸与热区（390×844） | 复用基类 | 交互物理感 |
|---|---|---|---|---|---|---|
| **W-01** | `.awh-header` 黑框标题（`workshop_hall_ui.js:162-171`、`:1420`） | 悬链吊挂的**锤纹古铜+暗石铆钉章节铭牌** | `assets/ui/banners/round_title_panel_9s.png`（600×200，9-slice） | 高 56–64px，宽 ≤ 360px | 图片本体 + `.alch-plaque-brass`（文字层） | 悬链 ±0.6° 摆动（`alch-candle-pulse` 降幅） |
| **W-02** | `.awh-boss-strip` 扁平红框（`:195-215`、`:1426-1428`） | **黑曜石威胁铭条 + 双端红宝石铆钉** | `assets/ui/banners/round_threat_plate_9s.png`（420×72）+ 告警关键帧 `alch-plaque-alarm` | 高 32–36px，通栏 | `.alch-plaque-threat`（`.is-imminent`） | ≤1 回合时红宝石 1.6s 阶跃呼吸 |
| **W-03** | NPC 台词"黄左竖线黑框"（`:1429` 内联） | **钉在右侧石壁的做旧羊皮纸草图/便签** | `.alch-parchment-note` + 铁钉 `::before` | 宽 ≤ 250px，高 60–90px，倾斜 −1.1° | `.alch-parchment-note.is-tilted` | 进入时 1 次 120ms 纸面回弹 |
| **W-04** | `.awh-mini-btn`「✦ 超凡图鉴 / 📖 图鉴」（`:243-270`、`:1422-1423`） | **悬链青铜火漆印章**（压印符号代替文字） | `.alch-chain-seal` + `renderGameIcon('ui:codex')` | 44×44（`--alch-touch-min`） | `.alch-chain-seal` | 按下下沉 1px + 铜镜高光闪 120ms |
| **W-05** | 三张 1px 彩边 Web 卡片（`.awh-prop-label`、`:376-392`） | **嵌入桌沿的氧化黄铜雕刻铭牌** | `.alch-inlaid-brass-tag`（可直接内联在器物底座） | 高 20–24px，宽 ≤ 110px | `.alch-inlaid-brass-tag` | 悬停铭牌亮棱 +2 阶，器物上抬 3px |
| **W-06** | `.awh-chip`「🔥 7.5/10」Fever 标签（`:502-534`） | **熔炉炉门左侧的温度刻盘 + 汞柱** | `.alch-elixir-phial`（液柱）+ 铜刻线（`repeating-linear-gradient` 1px 每 10%） | 高 10px，长 90–120px | `.alch-elixir-phial` + `.alch-inlaid-brass-tag` | 满溢瞬间液柱亮金脉冲 + 紫金区震颤 |
| **W-07** | `.awh-empty-seat`「🕯 旅商未至」黑条（`:393-411`、`:1401`） | **桌台前缘拱龛里一支微暗烛台 + 空铜牌** | `.alch-drawer-recess` 内的空烛龛 + `.alch-inlaid-brass-tag.is-dim` | 高 44px，宽 ≤ 200px | `.alch-drawer-recess` | 烛火 1.9s 脉动（`alch-candle-pulse`），到访时烛台点亮转暖 |
| **W-08** | `.awh-footer` 扁平黑条 + `💎 0`（`:535-545`、`:1405-1413`） | **桌下柜体的胡桃木抽屉 + 黄铜拉手 + 碎片计盘** | `.alch-drawer-recess` + 7 段 LCD 读数（02 §M4） | 高 44–52px，通栏贴底（`--mobile-bottom-dock-h: 96px` 内） | `.alch-drawer-recess` | 收入碎片时抽屉口亮金扩张 420ms |
| **W-09** | `.awh-skip-combat-btn` 绿框按钮（`:580-602`、`:1410`） | **暗红火漆蜡封战书 + 铸铁拉环底托** | `.alch-wax-seal-btn`（`clip-path` 不规则蜡边） | 96×48 | `.alch-wax-seal-btn` | 按下 2px 下沉 + 蜡面压痕加深；禁用转灰蜡（`grayscale(.72)`） |
| **W-10** | `.awh-stage-frame` 64×46 微景黑框（`:412-430`） | 取消。器物**本体即入口**（直接点玻璃瓶/炉门/砧面） | 器物 sprite + CSS 热区（`data-dispatch-choice` 保留） | 命中区 ≥ 44×44 | — | 悬停/按下时器物本体位移 + 定向聚光（降低周围 12% 亮度） |
| **W-11** | 战斗顶栏 `rgba(10,15,30,.82)+blur(8px)`（`index.html:1151-1171`） | **古铜铆钉铸铁仪表条**（带琥珀发光管） | `assets/ui/panels/merchant_journey_topbar_runtime_candidate.png`（1651×269，9-slice 横切） | 高 76px（现状值，保持安全区契约） | 图片底 + `.alch-plaque-brass.is-compact` 读数 | 指针/灯管随数值微动 |
| **W-12** | `.round-pill` 999px 圆胶囊（`index.html:1198-1209`） | **嵌铜刻尺**（R02/20 蚀刻） | `.alch-inlaid-brass-tag` + `tabular-nums` | 高 20px | `.alch-inlaid-brass-tag` | 回合推进时数字滚动 140ms |
| **W-13** | `#shield-pill` 🔰 / `#topbar-fragments-pill` 💎（`index.html:5123-5128`） | **嵌蓝晶铁盾铭牌 / 黄铜碎晶匣** | `.alch-inlaid-brass-tag` + `renderGameIcon('currency:run_fragment')` | 高 22px | `.alch-inlaid-brass-tag` | 收碎片：匣口亮金扩张 + `+N` 弹字 |
| **W-14** | `#multiplier-val` 圆角琥珀框（`index.html:5706`） | **铜齿轮倍率仪**（指针 + 刻盘） | Canvas 齿轮 + `.alch-plaque-brass.is-compact` | 44×32 | `.alch-plaque-brass.is-compact` | 倍率变化时齿轮转 120° |
| **W-15** | `#run-shop-status-dock`（`index.html:5066-5077`） | **铸铁仪表条 + 旅程液位管** | `.alch-elixir-phial` + `.alch-plaque-threat`（到访前） | 高 40px | 同上 | 到访前液位缓慢上涨 |

> **对照表纪律**：一个 Web 控件只能映射到**一个**世界物；不得"半实体半网页"（例如保留黑框、只把边线换成金色）。W-10 是本表最激进的一条：**取消仪表缩略框**，改为实体本体热区——这正是用户"零 Web 卡片"的直接要求。

## 2.4 字体排版与暗刻 / 鎏金浮雕层级

### 2.4.1 字族与字阶

| 层级 | 用途 | 字族 | 字号 | 处理 |
|---|---|---|---|---|
| T0 章节铭题 | 「第 2 章 · R4/20 炼金圆桌」 | `--alch-font-display`（Cinzel / Noto Serif SC / 宋体） | 13–15px，字距 0.06em | **暗刻**（蚀刻槽内浅金字）：`text-shadow: 0 1px 0 #2b1a06, 0 -1px 0 #ffe9a8` |
| T1 器物名 / 主 CTA | 「熔炉合成」「直接开战」 | `--alch-font-display` | 12–13px，字距 0.08em | 鎏金浮雕（`--alch-emboss-shadow`） |
| T2 正文 / 台词 | NPC 便签、机制短句 | `--alch-font-ui`（Fusion Pixel 12px SC / 微软雅黑） | 12px / 行高 1.55 | 羊皮纸上 `--alch-ink-brown` + `--alch-ink-impact-shadow`（模拟墨渗） |
| T3 数值 / 读数 | 碎片、Fever、回合、DPS | `--alch-font-num`（等宽） | 11–13px | `font-variant-numeric: tabular-nums`，落 LCD/LED 底 |
| T4 说明 / 禁用原因 | 「血珀不足」「敌方行动中」 | `--alch-font-ui` | **≥ 10px 硬地板**（00 §1.4.5） | 禁用态保持 `opacity: 1`，用虚线暗铁框 + 高对比字 |

**字重纪律**：只允许 600 / 700 / 900 三档；不得用 300/400（细字在 2× 缩放下会糊）。

### 2.4.2 暗刻（Engraved）与鎏金浮雕（Embossed）配方

```css
/* 暗刻：字符像被凿进金属，靠"上暗下亮"的双向 1px 光 */
.alch-engraved-text { color: #fbe7b8; text-shadow: 0 1px 0 #2b1a06, 0 -1px 0 #ffe9a8; }

/* 鎏金浮雕：字符像被压铸凸起，靠"下暗上亮"反转 */
.alch-embossed-text { color: #eed58c; text-shadow: 0 1px 0 #2b1a06, 0 -1px 0 #ffe9a8; }

/* 墨渗：羊皮纸上的墨字，只做向下 1px 的浅色纸纤维反光 */
.alch-parchment-note { text-shadow: 0 1px 0 rgba(255,244,214,.42); }
```

> 判别口诀：**看到亮金字压在深槽里 = 暗刻**；**看到亮金字浮在亮铜上 = 浮雕**。二者不可混用于同一块铭牌。

## 2.5 WCAG 2.1 可读性保底方案（绝不靠塑料黑框）

### 2.5.1 三条"不用黑框也能读"的正解

| 方案 | 做法 | 为什么能保对比度 | 落地类 |
|---|---|---|---|
| **S1 不透明材质底** | 文字必须落在**实体材质**上（羊皮纸/蚀刻铜槽/深胡桃木/铸铁面），材质本身给出 ≥ 7:1 的对比 | 对比度来自材质色彩，而不是压暗画面 | `.alch-parchment-note`、`.alch-plaque-brass`（内嵌蚀刻槽）、`.alch-inlaid-brass-tag` |
| **S2 局部光池（Diegetic 打光）** | 在文字所在材质上叠一层**世界内光源**（炉火暖光/烛光/药液辉光），提高局部亮度 | 亮度提升 → 相对亮度差拉大；视觉上像"光正好照在那块牌子上" | `.alch-light-pool`（`::before` 径向光，`pointer-events:none`） |
| **S3 材质同源描边（Chisel Halo）** | 用与材质同源的 1px 明暗双向光，把字从同色底上"凿"出来 | 边缘对比度 ≥ 3:1 即可辨认字形，主体对比度再由 S1 保证 | `--alch-engrave-shadow` / `--alch-emboss-shadow` |

### 2.5.2 实算对比度表（本规范的合法配色）

| 前景 | 背景 | 实测比值 | 用途 |
|---|---|---|---|
| `#fbe7b8` | `#1c1206`（蚀刻槽） | **15.13 : 1** | 铜牌暗刻字 |
| `#2b1a06` | `#eed58c`（亮铜面） | **11.60 : 1** | 嵌入铜牌深墨字 |
| `#2a1c10` | `#dcc79c`（羊皮纸） | **9.98 : 1** | 便签正文 |
| `#2a1c10` | `#e8d9b5`（羊皮纸亮面） | **11.81 : 1** | 便签标题 |
| `#f0e8d4` | `#4e3122`（受火胡桃木） | **9.63 : 1** | 木面白字 |
| `#f0e8d4` | `#3d4657`（铸铁亮棱） | **7.77 : 1** | 铁面白字（最低合法档） |
| `#e6edf7` | `#1e2336`（近光石面） | **13.21 : 1** | 石面白字 |
| `#f5d98b` | `#2a3140`（铁板） | **9.42 : 1** | 铁面金字 |
| `#fff3e6` | `#7a1f1c`（火漆） | **9.42 : 1** | 战书文字 |
| `#fecaca` | `#3a1418`（威胁铭条） | **11.22 : 1** | Boss 预警字 |
| `#c8f7d4` | `#12301f`（玉色告警） | **12.06 : 1** | 正向增益字 |
| `#7ef58a` | `#0c1a12`（药液深底） | **13.07 : 1** | 药液读数 |

### 2.5.3 实算不合格的反例（必须在评审中拦下）

| 前景 | 背景 | 实测比值 | 结论 |
|---|---|---|---|
| `#fde9a6` | `#6e5529`（中调铜） | **5.81 : 1** | ❌ 未达 AAA。现有 `.awh-mini-btn.is-gold { background:#261a08; color:#fef3c7 }` 侥幸合格，但一旦改成"金字压铜面"立刻违规 |
| `#fff3c8` | `#7a4e14`（暗铜） | **6.46 : 1** | ❌ 同上 |
| `#fff0c7` | `#8a6a2e`（中调铜） | **4.43 : 1** | ❌ 连 AA(4.5) 都不到 |
| `#f2e3bf` | `#5b4a2c`（褐铜） | **6.71 : 1** | ❌ 差 0.29 |

> **由此得出一条硬规则**：浅金/米白文字**只允许**落在 ≤ `#4a3512` 的深蚀刻底（≥ 9.52:1），或落在 ≥ `#eed58c` 的亮铜面并用深墨字（11.60:1）。**"中调铜上放浅金字"是全面禁止的组合。**

### 2.5.4 计算口径（可复现）

```python
def lum(h):                      # WCAG 2.1 相对亮度
    h = h.lstrip('#'); r,g,b = [int(h[i:i+2],16)/255 for i in (0,2,4)]
    f = lambda c: c/12.92 if c <= 0.03928 else ((c+0.055)/1.055)**2.4
    return 0.2126*f(r) + 0.7152*f(g) + 0.0722*f(b)
def ratio(bg, fg):
    a, b = sorted((lum(bg), lum(fg)), reverse=True)
    return (a + 0.05) / (b + 0.05)
```

## 2.6 硬禁令红线（四条，逐条可 grep 断言）

### R1 · 零 Unicode Emoji
- **禁止**：`🔥⚗️🔥🧩🔮📦⚒️💎🕯️⚠️⚔️🖱📖✦🔰⏩⚙️🔊🔢🖥⚡❄️🌪✴️☄️🌋🧊🌩☣️🌈💥🔦🔔☠️🔊✨` 等一切 Emoji / 装饰字符进入**任何玩家可见文本节点**。
- **替换**：`renderGameIcon(id,{size})`（`src/ui/kit/icon_registry.js:374`，命名空间 `attr:` / `skill:` / `rune:` / `currency:` / `ui:`）+ 内联 SVG 炼金器形（链、砧、瓶、天平、蜡封）。
- **存量违规**：`workshop_hall_ui.js` 24 行 / 24 处（§1.3 C-2 表）、`index.html:5124-5133`（🔰💎⏩⚙️🔊🔢🖥）、`src/ui/hud.js:1114-1134`（22 条属性名 Emoji 表）、`primitives.js:190/206/232`（`📖` / `✦` / `✓`）。
- **断言**：`Select-String -Pattern '[\u2600-\u27BF\uD83C-\uD83E\uD800-\uDFFF]' <被改文件>` 结果必须为 0（`src/data/narrative_fragments.js` 等**纯数据叙事文案**若含 Emoji，需由 UI 层剥离后再渲染）。

### R2 · 零半透明塑料黑框
- **禁止**：任何结构块以 `rgba(*,*,*,<0.99)` 作为**唯一**背景；禁止 `backdrop-filter`；禁止把 `rgba` 黑膜叠在另一层 `rgba` 黑膜上（"双层遮罩"）。
- **允许**：材质渐变内部含低 alpha 的**光效层**（如 `--alch-walnut-glaze` 16% 暖罩）——因为它们叠在**不透明基底**之上；以及"紫烟/光晕/投影"等**非承载文字**的装饰层。
- **判定方法**：把节点的 `background-color` 与所有 `background-image` 自下而上合成，若最终 alpha < 1 且其上有文字，即违规。
- **存量违规**：`workshop_hall_ui.js:108/168/384/403/542/1429`、`index.html:1158/1199/1214`、`hud.js:3456`。

### R3 · 零 1px 霓虹青/蓝 Web 胶囊标签
- **禁止**：`border: 1px|1.5px solid` 配合 `#38bdf8` / `#3ec6cc` / `#4ec796` / `#509fec` / `#a768dc` / `#c49a45` 等"赛博色"；禁止 `border-radius: 999px|9px|6px|4px`（物理圆形例外：弹珠、表盘、铆钉、宝石点、蜡封圆章——且后者用 `clip-path` 实现）。
- **替换**：2px 硬棱 + 内外双层浮雕（`--alch-elev-plate` / `--alch-elev-recess`），色相只取 §2.1.2 表中 24 色。
- **存量违规**：`workshop_hall_ui.js:202`（boss 条 1px）、`:213`（`#e8685c` 红框）、`:251`（1.5px `#5b6b84`）、`:385`（1.5px accent）、`:404`（1px `#4c3b24`）、`:483`（badge 1px）、`:508`（chip 1px `#3c485e`）、`:517`（`#c49a45`）、`:527`（`#38bdf8` 天蓝）、`:532`（`#a768dc` 紫）、`:543`（footer 2px）、`:563`（`#c49a45`）、`:589`（`#4ec796` 玉绿）；`index.html:1200`（1px `#475569`）、`:1215`（`rgba(103,232,249,.55)` 霓虹青）、`:5706`（`border-amber-400/70`）；`hud.js:289`（1px `#7a5c22`）、`:322`（1px LED 框）、`:2209`（1.5px `#fbbf24` + radius 9px）、`:2214`（radius 999px）、`:2254`（radius 4px）、`:2942`（1px `#94a3b8` + radius 4px）、`:3456`（radius 6px）。

### R4 · 零底层战斗穿帮
- **禁止**：以任何形式（`rgba` 遮罩、`backdrop-filter`、`opacity < 1` 的整屏容器）让**他人场景**的 HUD/战场像素透过当前场景可见。
- **工坊圆桌（1 号标杆）**：浮层底必须 **alpha = 1 的不透明石室**；断言：`getComputedStyle(overlay).backgroundColor` 不透明 + 子树 `backdrop-filter` 计数 = 0 + 全屏截图在 390×844 下**不存在**连击数字/SP 槽/LOW FPS 的残留像素。
- **战斗 HUD（2 号场景）**：**不适用本条**——战场透视是玩法要求。HUD 的替代约束是"**控件本体不得依赖半透明底保对比**"（每个读数/标签必须坐在不透明材质块上，见 §3.2）。
- **存量违规**：A-1/A-2（圆桌）、`index.html:1158-1161`（顶栏透视，需改为仪表条实体底，但在 HUD 语义下属允许的"半透" → 强制升级为不透明 2px 铜箍铸铁条）。

## 2.7 落地审计记录 v1（2026-12-08 执行阶段实测，非立项初稿推断）

> 审计对象：`src/styles/workshop_hall_diegetic.css`（696 行，@visual-engineer 落地）、`src/ui/workshop_hall_ui.js`（已改）、`index.html:5011-5012`（引入点）。
> 审计方法：`Select-String` 逐条取行号 + HSL 色相换算 + `drop-shadow/box-shadow` 软光晕正则。**本节只记录"令牌是否被正确使用"，不重复安全/测试/性能审计（由 @redteam-verifier 负责）。**

### 2.7.0 先记合规项（避免下一位误以为全线失守）

| 项 | 实测 | 结论 |
|---|---|---|
| 令牌接入 | `index.html:5011` 引 `diegetic_tokens.css?v=20261208-v165`、`:5012` 引 `workshop_hall_diegetic.css` | ✅ 顺序正确（令牌先于业务样式） |
| 令牌消费 | 业务 CSS 直接引用 **24 个** `--alch-*`（`--alch-walnut-0/2/4/6`、`--alch-brass-etch/gleam/lit/mid`、`--alch-iron-2/5`、`--alch-ember/-core`、`--alch-elixir/-hi`、`--alch-parch-1`、`--alch-ink-brown`、`--alch-arcane`、`--alch-wax-red/-hi`、`--alch-font-display/-num`、`--alch-text-on-*`） | ✅ 真接入了，不是照着抄色值 |
| 别名层 | `:29-51` 定义 22 个 `--awh-*` 全部写成 `var(--alch-*, <兜底>)` | ✅ 与 §2.1.3 及 `#9` R2-10 的"材质色只取 `--alch-*`"一致，且**兜底值逐字等于令牌值**，无第二套色源 |
| 图形策略 | 火漆圆盘 `cx289 cy696 r30`、吊环、印章均为内联 SVG `<circle>`/`<path>` | ✅ 正确规避 overlay 的 `* { border-radius: 0 !important }` |
| 复用基类 | `.alch-parchment-note` / `.alch-wax-seal-btn` 的 `clip-path` 毛边、蜡边思路被沿用（业务 CSS 内自绘同款轮廓） | ✅ 语言一致 |

### 2.7.1 待修清单（按严重度，均附实测行号）

| 编号 | 严重度 | 位置 | 实测证据 | 违反条款 | 建议改法 |
|---|---|---|---|---|---|
| **A1** | **P1 语义 + P1 光效** | `workshop_hall_diegetic.css:485-492`（`.awh-frag-count`，软光在 `:491`）、`:494-497`（`.awh-frag-crystal`，软光在 `:496`）；宿主 DOM 见 `workshop_hall_ui.js:2682-2684`（`<span class="awh-frag-count">${runFragments}</span>` 紧邻 `<span class="awh-frag-caption">局内碎片</span>`）、`:2460`/`:2487`（`iconClass:'is-arcane'`） | `color:#c9a0f0; text-shadow: 0 1px 0 #000, 0 0 9px rgba(167,104,220,.55)`；图标 `color:#a768dc; filter: drop-shadow(0 0 5px rgba(167,104,220,.65))`。**语义铁证：该读数的 caption 原文就写着「局内碎片」** | **S4 语义复用**（§2.1.3：紫=秘紫符晶/术法，**局内碎片应为炽金/黄铜**，见 02 §I-04"局内炽橙碎晶 / 局外秘紫符晶"）+ **D6 禁令**（`0 0 9px` 属软光晕，00 §1.4.1 明令禁止 `box-shadow: 0 0 18px` 类扩散） | 数值色改 `--alch-brass-gleam #eed58c` 或 `--alch-ember-core #fff0a8`；去掉 `0 0 9px` 与 `drop-shadow(0 0 5px)`，改硬阶梯 `text-shadow: 0 1px 0 #1c1206, 0 -1px 0 #ffe9a8`（暗刻）+ 1px 铜棱 |
| **A2** | **P1 光效一致性** | 同文件 `:481`、`:496`、`:515`、`:529`、`:548`、`:632-633`、`:641`、`:645` | 共 **8 处** `drop-shadow(0 0 5/6/9/10/11/13px …)` 软光 | **D6 禁令**"发光只能两层：核心实心 + 外晕径向渐变；禁止 `filter: blur()` 与 `box-shadow: 0 0 Npx` 大范围光晕" | 悬停态改为"提亮 + 1px 亮棱"（`filter: brightness(1.08)` + 边缘 `inset 0 1px 0`），或用 `.alch-light-pool` 的径向光池做外晕；发光只留给炉火/药液/法阵三个真实光源 |
| **A3** | **P2 材质降级** | 同文件 `:592-601`（`.awh-chip` 基类 + `:603/608/614/620` 四变体） | `border: 1px solid #6b4f22` + 两段 `linear-gradient`；四变体各自硬编码 `#9a7433` / `#2f7a52` / `#3f6b6a` / `#6b3f97` | **R3**（1px 细边，应为 2px 硬棱 + 内外双层浮雕）+ **S2/S4 风险**（`#3f6b6a` H=178.6° 冷青族被用作**可交互 tag 边框**，正是用户痛批的"青蓝 Web 胶囊"色相） | 直接套 `.alch-inlaid-brass-tag`（亮铜面 + 深墨字 11.60:1）；语义变体只改"铜面明度"或改挂 `.is-dim`，**不再新增边框色**；若必须区分类型，用**图标形状**而非色相 |
| **A4** | P2 | `:587-589`（`.awh-ico.is-crimson { color:#e2564a }`） | 常量 `#e2564a`（H=4.7°）与危险色令牌 alch-danger（#e8685c，H≈4.8°）同相 | 色值合法（§2.1.3 S1），但**应引用令牌**而非硬编码，否则日后调色漏改 | 改 `var(--alch-danger, #e8685c)` |
| **A5** | P3 建议 | `:594` `border: 1px solid` | 全表仅此 1px 结构边 | R3 边缘条款 | 与 A3 一并处理即可 |

> **总裁定（美术口径）**：底图、坐标、令牌接入、图形策略、零 Emoji 均达标；**A1 是唯一会影响"材质语义正确性"的问题**（局内碎片被画成了秘紫符晶，玩家会误判货币类型），A2 是"看起来仍在用霓虹"的直接成因，A3 是"还有 Web 胶囊"的最后残留。三项都属**局部改 CSS 即可，不需重跑底图或改 DOM**。

### 2.7.2 给 @redteam-verifier 的评审口径（防止误杀）

1. **不要**用"色值是否在 24 色表内"判违规 → 用 §2.1.3 的 S1–S4 判**用法**。实测 96 个 hex 中 72 个是合法色阶，若按表内机械判会 100% FAIL 且结论失真。
2. **要**用"是否存在 `0 0 Npx` 软光晕、`1px` 结构边、紫色用于局内碎片"判 P1 → 这是本次真正的问题面（A1/A2/A3）。
3. `--awh-*` 是 `--alch-*` 的别名（`:29-51`），**不算第二套色源**；判"变量重复定义色值"时请先看右侧是否为 `var(--alch-…)`。



# 第三部分 · 1 号标杆（炼金圆桌）→ 2 号场景（战斗主界面 HUD）统一复用规范

> 目的：**一次定义、两处复用**。圆桌是"最沉浸的一屏"，战斗 HUD 是"最常看的一屏"。若两屏不是同一套材质语言，玩家会立刻感到"进了另一个游戏"。
> 结论先行：**两屏共用同一份 `diegetic_tokens.css`、同一套六材质、同一份光比预算**；差异只在"承载密度"与"是否需要战场透视"。

## 3.1 复用矩阵（圆桌元素 → 战斗 HUD 元素）

| 复用维度 | 1 号标杆：炼金圆桌 | 2 号场景：战斗主界面 HUD | 共享资产 | 允许的差异 |
|---|---|---|---|---|
| **Z0 背景** | 不透明石室 + 胡桃木台（Z0 底图 + Z1 光效） | 战场画布（玩法要求可见） | `--alch-grad-stone-room`（仅圆桌） | HUD **无** Z0 底图；改由"控件自身不透明"承担 |
| **顶部信息带** | 悬链章节铭牌 `round_title_panel_9s.png`（600×200） | 铸铁仪表条 `merchant_journey_topbar_runtime_candidate.png`（1651×269） | `.alch-plaque-brass.is-compact` | 圆桌=竖挂铭牌；HUD=横贯仪表条（同一铜铁色阶与铆钉节奏） |
| **威胁/预警** | Boss 铭条 `round_threat_plate_9s.png`（420×72） | `.alch-plaque-threat`（同 class，宽度自适应 360px） | `.alch-plaque-threat` | 圆桌 `.is-imminent` 常驻 1.6s 阶跃；HUD 仅 ≤1 回合时启用 |
| **角色台词 / 机制说明** | 石壁羊皮纸便签 | `combat-star-hud-card`、继承加成卡 | `.alch-parchment-note` | HUD 中纸张必须**压**在深胡桃木底托上（`filter: drop-shadow` 0 blur） |
| **主 CTA** | 火漆战书 `.alch-wax-seal-btn` | 无（战斗无 CTA） | `.alch-wax-seal-btn` | HUD 用同款火漆做"暂停/结束回合"（若需要） |
| **次级入口** | 悬链印章 `.alch-chain-seal`（图鉴） | 设置/加速：同款小铜章（36×36） | `.alch-chain-seal` | 尺寸按 `--alch-touch-min` 收敛 |
| **数值读数** | Fever 液柱 + 碎片 LCD | 连射 LCD（`.cmd-lcd-counter`）、DPS、回合刻尺 | `.alch-elixir-phial` + 02 §M4 LCD | HUD 读数密度高 → LCD 用 11px 等宽，圆桌用 13px |
| **容量/槽位** | 三仪器物本体（无框） | 3 槽弹匣 `.cmd-mech-dock`（黑曜石凹槽） | `--alch-elev-recess` | 圆桌=实体器物；HUD=凹槽 + 器物剪影 |
| **层深** | 局部 `--alch-depth-*` | 局部 `--alch-depth-*` | 同一组变量 | 全局 Z 仍由 `tokens.css:125-166` 决定，未被本规范改动 |

## 3.2 不透明契约（两屏的差异点，必须写清）

| 场景 | 底层可见性 | 契约 | 断言 |
|---|---|---|---|
| 圆桌浮层 | **不可见**（R4） | 全屏底 `alpha = 1`；任何结构块底 `alpha = 1` | 截图比对：战斗连击/SP/LOW FPS 像素残留 = 0 |
| 战斗 HUD | **必须可见**（玩法） | 单个控件内的**文字承载面**必须 `alpha = 1`（铭牌/铁板/羊皮纸/铜片）；只有"光晕/阴影/粒子"允许 alpha < 1 | `document.querySelectorAll('#unified-top-bar *')` 中，含文本且 `backgroundColor` alpha < 1 的节点数 = 0 |

> 换句话说：**圆桌的不透明是"整屏"，HUD 的不透明是"逐控件"**。这条区分是本次两屏统一的关键，也是"战斗 HUD 不能照抄圆桌全屏石室"的原因。

## 3.3 数据 → 仪器映射（沿用 02 §2.2，补落点）

| 数据 | HUD 落点（现状 id/class） | 仪器 | 复用类 |
|---|---|---|---|
| 连射次数 | `.cmd-lcd-counter`（`hud.js:282-304`） | 7 段 LCD（02 §M4） | 保留 LCD，把 1px 边 → 2px 铜箍 `box-shadow: 0 0 0 2px var(--alch-brass-shadow)` |
| SP 充能 | `#sp-panel`（`index.html:5114`）、`.mcd-sp-bar`（`hud.js:2214`） | 琉璃魔晶充能管 | `.alch-elixir-phial` |
| 回合进度 | `#round-num` / `.round-pill`（`index.html:5129`） | 嵌铜刻尺 | `.alch-inlaid-brass-tag` |
| 局内碎片 | `#topbar-fragments-pill`（`index.html:5126-5128`） | 黄铜碎晶匣 + LCD | `.alch-inlaid-brass-tag` + LCD |
| 护盾/屏障 | `#shield-pill`（`index.html:5123-5125`） | 嵌蓝晶铁盾铭牌 | `.alch-plaque-threat`（冷色变体） |
| 连击倍率 | `#multiplier-val`（`index.html:5706`） | 铜齿轮倍率仪 | `.alch-plaque-brass.is-compact` |
| 威胁态势 | `#combat-status-panel`（`index.html:5091-5113`） | 蚀刻石板 + 威胁铭条 | `.alch-plaque-threat` |
| 商人旅程 | `#run-shop-status-dock`（`index.html:5066-5077`） | 铸铁仪表条 + 液位管 | `.alch-elixir-phial` + `.alch-drawer-recess` |
| 技能觉醒条 | `.mcd-awakening-bar`（`hud.js:2209-2213`） | 铁箍液柱（非圆角条） | `.alch-elixir-phial` |
| 星卡/子弹卡 | `.combat-star-hud-card`（`hud.js:2939-2942`） | 羊皮纸卡 | `.alch-parchment-note` |

## 3.4 资产策略：Path A / Path B 与"不阻塞"

| 路径 | 内容 | 依赖 | 状态 |
|---|---|---|---|
| **Path A** | `assets/pixel-production/workshop_roundtable_hero_9x16.png`（780×1688 @2x）由确定性 PIL 合成：以用户参考图（1024×576，实测左侧药液 x≈10–33%、中央炉 x≈37–63%、右侧砧/火盆 x≈66–93%，右下水印位于 x 89–99% / y 93–99% 暗影区，裁切区间 `x=7%..94%` 可自然去水印）+ `bg_combat_table_v2.png`（720×1280）顶部哥特石拱延展 + 胡桃木柜体向下延展 | `@visual-engineer` 的 `scripts/build_workshop_hero_scene.py` | 主控拍板（看板 #4）；**外部生图接口 503 不影响本路径** |
| **Path B** | 零外部依赖兜底：`rooms/{foundry,merchant}.png`（256×256）+ `workshop.png`（256×384）+ `bg_combat_table_v2.png`（720×1280）层的拼合 + Canvas 多材质绘制（木/铁/铜/纸/玻璃/光） | 仅仓库内既存素材 + `diegetic_tokens.css` | 立即可用 |
| **UI 材质层** | 铭牌/威胁条/羊皮纸/印章/抽屉/火漆全部 CSS 实现 | `diegetic_tokens.css` | **已完成（本文件）** |

> 三条结论：① 生图 503 **不阻塞** UI 材质规范；② 即便 Path A 失败，Path B 也能产出"有底图 + 有材质"的可审版本；③ 换图后必须**同时**替换 DOM 材质（J9），否则依旧是"高清底图上的网页表单"。

## 3.5 阶段与不变量

**建议迁移顺序（零回归优先）**

| 阶段 | 内容 | 风险 |
|---|---|---|
| P0 | 引入 `diegetic_tokens.css`（追加 `<link>`，不改既有 CSS）；圆桌浮层底改 `.alch-stone-shell`（alpha=1），删 `backdrop-filter` | 低：只增不删 |
| P1 | 圆桌 DOM 换材质：header→铭牌图、boss→`.alch-plaque-threat`、whisper→`.alch-parchment-note`、footer→`.alch-drawer-recess`、CTA→`.alch-wax-seal-btn`、图鉴→`.alch-chain-seal`；23 处 Emoji 换 `renderGameIcon` | 中：DOM 结构变动，需保 ID/class |
| P2 | 器物换图（≥320px 宽）+ 动态光效剥离成独立 canvas 层 + 台面/柜体延展（Path A 或 B） | 中高：素材依赖 |
| P3 | 战斗 HUD 顶栏 → 铸铁仪表条；pills → 嵌铜铭牌；`hud.js` 内联 `rgba/radius` 清理 | 中：涉及运行态布局，需逐屏回归 |

**必须保留的不变量（破坏即回归）**

| 类别 | 清单 |
|---|---|
| 浮层根 | `#normal-workshop-dispatch-overlay`、`role="dialog"`、`aria-modal="true"`、`data-station-count` |
| 站点交互 | `[data-dispatch-choice]`（值 ∈ `grind / fusion / regrind_or_pack / rune_forge / merchant_shop`）、`[data-dispatch-skip-combat]`、`data-skip-fragments`、`[data-nwd-vault]`、`[data-nwd-codex]`、`[data-nwd-transcendent-codex]` |
| 工坊站点 DOM | `.awh-stations`、`.awh-card`、`.awh-prop-btn`、`.is-seat-left/center/right/front`、`.awh-prop-img`、`[data-awh-scene]`、`.awh-table-canvas`、`.awh-backdrop-canvas` |
| HUD | `#unified-top-bar`、`.top-bar-left/center/right`、`#top-phase-label`、`#combat-status-panel`、`#sp-panel`、`#shield-pill`、`#topbar-fragments-pill`、`#round-num`、`#speed-btn`、`#settings-btn`、`#multiplier-val`、`#combat-marble-dock`、`.cmd-*` 全族 |
| 导出 API | `showAlchemistWorkshopHall(game, options)`、`closeAlchemistWorkshopHall(game)`、`buildWorkshopHallStations(game, options)`、`calcWorkshopSkipFragmentReward(round)`、`WORKSHOP_TABLE_SPRITES`、`drawAlchemyRoundTableCanvas(...)` |
| 生命周期 | `activeHallSessions`（WeakMap）、`cancelAnimationFrame`、`overlay.isConnected === false` 自动卸载（`workshop_hall_ui.js:1598-1604`） |

## 3.6 验收门（G-DIEG-9 ~ G-DIEG-12，可直接跑）

| 门 | 断言 | 命令/方法 |
|---|---|---|
| **G-DIEG-9 零 Emoji** | 被改文件中 Emoji 命中数 = 0 | `Select-String -Path src/ui/workshop_hall_ui.js,index.html -Pattern '[\u2600-\u27BF\uD83C-\uD83E\uD800-\uDFFF]'` |
| **G-DIEG-10 零塑料黑框** | 浮层/顶栏子树内 `backdrop-filter` = 0；结构块 `rgba` 底 = 0（装饰层除外，白名单需注释说明） | `Select-String -Pattern 'backdrop-filter'`；浏览器 `getComputedStyle` 遍历 |
| **G-DIEG-11 零霓虹 1px 胶囊** | `border-radius:\s*(999|9|6|4)px` 与 `#38bdf8\|#3ec6cc\|#4ec796` 作边框的命中数 = 0 | 正则扫描 + 人工白名单（物理圆） |
| **G-DIEG-12 零穿帮 + 对比度** | 390×844 截图：圆桌层不存在战斗 HUD 残留像素；所有文本对比度 ≥ 7.0:1（大号粗体 ≥ 4.5:1） | 截图逐像素比对 + §2.5.4 脚本批跑 |

---

# 附录 A · 证据索引（行号 → 结论）

## A.1 实读文件与体量

| 文件 | 行数 | 字节 | 本次用途 |
|---|---|---|---|
| `src/ui/workshop_hall_ui.js` | 1651 | 65 078 | 病根 A/B/C 主证据 |
| `src/ui/hud.js` | 3481 | 174 739 | HUD 内联样式与 Emoji 表 |
| `src/ui/kit/tokens.css` | 683 | 18 833 | 既有 `--alch-*` / `--ea-*` 与 Z 阶梯（本文件不重定义） |
| `src/ui/kit/tokens.js` | 165 | 6 922 | `Z_INDEX` / `SURFACES` / `SAFE_AREA` |
| `src/ui/kit/primitives.js` | 286 | 13 934 | `renderAlchButton` 等原子件（Emoji 替换落点） |
| `src/ui/kit/icon_registry.js` | 454 | — | `renderGameIcon`（`ui:`/`currency:`/`rune:` 等） |
| `src/styles/pixel_workshop.css` | 182 | 7 149 | 石室底图仅用于标题页（J8） |
| `src/styles/pixel_palette.css` | 303 | 24 958 | 像素模式把 Tailwind 青/蓝重映射为 `#3ec6cc`/`#509fec`（R3 色源） |
| `scripts/render_workshop_table_sprites.py` | 474 | 19 370 | 器物精灵几何拼块工艺 |
| `index.html` | 6222 | 269 455 | 样式加载顺序、HUD DOM |

## A.2 关键行号速查

| 结论 | 行号 |
|---|---|
| 浮层半透明黑膜 + blur | `workshop_hall_ui.js:101-122`（`:108` 渐变、`:109-110` blur） |
| 浮层内强制直角 | `:123-128` |
| 背景 canvas 存在但几乎为空 | `:129-137`、`:636-672` |
| 外壳透明 + 440px 宽 | `:138-151` |
| 顶部结构黑框 | `:162-194` |
| Boss 威胁条 1px 红框 | `:195-215` |
| 350px 舞台盒 | `:222-241` |
| 缩略黑框（应取消） | `:412-430` |
| 席位百分比定位 | `:313-346` |
| 器物 label 半透明 + 1.5px | `:376-392` |
| 空席黑条 | `:393-411` |
| chips 1px 彩边 | `:502-534` |
| footer 黑条 | `:535-545` |
| 绿框开战按钮 | `:580-602` |
| 桌台绘制与浮空 | `:677-741`（`:687-692` 阴影椭圆） |
| 分馏仪蓝色药液 | `:746-871`（`:789`、`:792`、`:854`） |
| 站点数据 + Emoji | `:1147-1268` |
| 横幅文本 Emoji | `:1363-1366` |
| 卡片 HTML | `:1381-1399` |
| 空席 / footer HTML | `:1400-1413` |
| 浮层 innerHTML（NPC 内联黄竖线） | `:1415-1440`（`:1429`） |
| 动画循环与清理 | `:1534-1648`（`:1598-1604` 卸载） |
| HUD 顶栏（半透明 + blur） | `index.html:1151-1171` |
| 圆胶囊 | `index.html:1198-1216` |
| 顶栏 DOM（Emoji 图标） | `index.html:5086-5133` |
| 连击胶囊 | `index.html:5704-5706` |
| 商人旅程 dock | `index.html:5066-5077` |
| 样式加载顺序（插入点） | `index.html:4999-5016` |
| HUD 内联样式注入 | `hud.js:214-360`（`:282-304` LCD） |
| HUD 圆角条 | `hud.js:2209-2214`、`:2254`、`:2942`、`:3456` |
| HUD 属性 Emoji 表 | `hud.js:1114-1134` |
| 既有设计令牌 | `tokens.css:11-176`、`tokens.js:12-110` |
| 全站 Z 阶梯 | `tokens.css:125-166`、`tokens.js:12-65` |

## A.3 素材实测（`System.Drawing.Image`）

| 资产 | 尺寸 | 体积 | 现状是否被圆桌使用 |
|---|---|---|---|
| `assets/ui/banners/round_title_panel_9s.png` | 600×200 | 158.0 KB | ❌ 否 |
| `assets/ui/banners/round_threat_plate_9s.png` | 420×72 | 38.9 KB | ❌ 否 |
| `assets/ui/panels/merchant_journey_topbar_runtime_candidate.png` | 1651×269 | 566.6 KB | ❌ 否 |
| `assets/ui/panels/truth_book_bg_9s.png` | 720×1280 | 1 700.2 KB | ❌ 否 |
| `assets/ui/backgrounds/bg_combat_table_v2.png` | 720×1280 | 1 287.2 KB | ❌ 否 |
| `assets/pixel-production/workshop.png` | 256×384 | 51.5 KB | ❌ 否（仅标题页，`pixel_workshop.css:4`） |
| `assets/pixel-production/rooms/foundry.png` | 256×256 | 29.7 KB | ❌ 否 |
| `assets/pixel-production/rooms/merchant.png` | 256×256 | 27.1 KB | ❌ 否 |
| `assets/pixel-production/workshop_table/table_counter.png` | 368×156 | 4 551 B | ✅ 是（唯一桌面） |
| `assets/pixel-production/workshop_table/prop_fractionator.png` | 144×152 | 2 268 B | ✅ 是 |
| `assets/pixel-production/workshop_table/prop_furnace.png` | 176×164 | 2 596 B | ✅ 是 |
| `assets/pixel-production/workshop_table/prop_anvil.png` | 160×132 | 1 393 B | ✅ 是 |
| `assets/pixel-production/workshop_table/prop_merchant.png` | 152×116 | 1 355 B | ✅ 是 |

---

# 附录 B · `diegetic_tokens.css` 速查（134 变量 / 14 基类 / 5 动效挂钩 / 6 关键帧）

## B.1 组件清单

| 类 | 用途 | 关键实现 |
|---|---|---|
| `.alch-stone-shell` | 不透明石室基底 | `--alch-grad-stone-room` + 石缝 + 暗角 `::after` |
| `.alch-plaque-brass` | 锤纹古铜铆钉铭牌 | 4 角铆钉用 `radial-gradient` 叠角 + `::before` 蚀刻深槽（文字 15.13:1） |
| `.alch-plaque-threat` | 黑曜石威胁铭条 + 红宝石铆钉 | `::before/::after` 旋转 45° 宝石；`.is-imminent` 阶跃告警 |
| `.alch-parchment-note` | 毛边羊皮纸便签 | `clip-path` 抖动毛边 + 三处水渍 + 铁钉 |
| `.alch-inlaid-brass-tag` | 嵌入式黄铜铭牌 | 亮铜面 + 深墨字（11.60:1）；`.is-dim` 转蚀刻态 |
| `.alch-wax-seal-btn` | 火漆蜡封 CTA | `clip-path` 不规则蜡边（规避 `border-radius:0 !important`）+ 压印内环 |
| `.alch-drawer-recess` | 胡桃木抽屉凹腔 | 板缝/顺纹 + 内凹 AO + `::before` 黄铜拉手 |
| `.alch-chain-seal` | 悬链青铜印章 | `clip-path: circle()` + `::before` 铁链 + `::after` 压印内环 |
| `.alch-light-pool` | 世界内局部光池（替代黑遮罩） | `::before` 径向光；`.is-cold` / `.is-elixir` 变体 |
| `.alch-engraved-text` / `.alch-embossed-text` / `.alch-num-readout` | 排版助手 | 暗刻/浮雕双向 1px 光；等宽 `tabular-nums` |
| `.alch-elixir-phial` | 玻璃药液计量短管 | 铜箍 + 左侧 2px 锁光高光 + 弯月液面 |
| `.alch-mat-img` | 双轨重采样助手 | `image-rendering: var(--alch-img-render)`（像素 `pixelated` / 位图 `auto`） |

## B.2 关键帧

| 名称 | 用途 | 时长/曲线 |
|---|---|---|
| `alch-flicker` | 火光摇曳（炉火/提灯外晕） | 2.8s `steps(1)`（像素阶跃，不做平滑） |
| `alch-ember-breath` | 余烬呼吸 | 3.6s ease-in-out |
| `alch-candle-pulse` | 烛火脉动（含 `transform-origin:50% 100%`） | 1.9s ease-in-out |
| `alch-smoke-drift` | 紫烟升腾漂移 | 4.4s linear |
| `alch-rune-breathe` | 法阵/符文辉光 | 3.2s ease-in-out |
| `alch-plaque-alarm` | 威胁条告警（仅改 box-shadow） | 1.6s `steps(1)` |

## B.3 用法示例（P1 阶段可直接套）

```html
<!-- 章节铭牌：底图 9-slice + 文字层 -->
<div class="alch-plaque-brass">
  <span>第 2 章 · R4/20 炼金圆桌</span>
</div>

<!-- Boss 威胁条 -->
<div class="alch-plaque-threat is-imminent">
  <span>3 回合后首领：伊格尼斯 · 破绽：穿刺/火焰</span>
</div>

<!-- NPC 台词（替代黄左竖线黑框） -->
<div class="alch-parchment-note is-tilted">旅商未至。炉火仍温，先炼你的胆量。</div>

<!-- 碎片计盘（替代底部扁平黑条） -->
<div class="alch-drawer-recess">
  <span class="alch-inlaid-brass-tag">局内碎片</span>
  <span class="alch-num-readout">128</span>
</div>

<!-- 开战（替代绿框按钮） -->
<button type="button" class="alch-wax-seal-btn" data-dispatch-skip-combat="true" data-skip-fragments="6">
  <span>直接开战 +6</span>
</button>
```

---

# 附录 C · Emoji → 图标 / 实体物替换对照（圆桌 24 行 / 24 处）

| 原 Emoji（行号） | 语义 | 替换 |
|---|---|---|
| `🔥`（`:82`、`:90`、`:1187`、`:1203`、`:1229`） | Fever / 熔炉图标 / 起炉 | `renderGameIcon('attr:pyro',{size:12})` + 炉温刻盘 `.alch-elixir-phial` |
| `⚗️`（`:1169`、`:1178`） | 分馏 | `renderGameIcon('ui:flask')`（若无则内联 SVG 曲颈瓶） |
| `🧩`（`:1179`） | 模块组件 | `renderGameIcon('ui:module')` |
| `🔮`（`:1180`） | 符文 | `renderGameIcon('ui:rune')` |
| `📦`（`:1198`、`:1213`、`:1409`） | 弹药库/储备 | `renderGameIcon('ui:vault')` |
| `⚒️`（`:1220`） | 铁砧 | 实体铁砧 sprite 本体（W-10） |
| `💎`（`:1230`、`:1256`、`:1407`、`:1410`） | 局内碎片 | `renderGameIcon('currency:run_fragment')` |
| `🕯️`（`:1242`、`:1255`、`:1401`） | 旅商/空席 | 拱龛烛台 sprite + `.alch-inlaid-brass-tag.is-dim` |
| `⚠️`（`:1365`） | 首领预警 | `.alch-plaque-threat.is-imminent`（红宝石铆钉即"警告"语义） |
| `⚔️`（`:1366`、`:1410`） | 开战 / 剑 | `.alch-wax-seal-btn` + `renderGameIcon('attr:flying_sword')` |
| `✦`（`:1422`） | 超凡 | `renderGameIcon('ui:transcendent')` |
| `📖`（`:1423`） | 图鉴 | `.alch-chain-seal` + `renderGameIcon('ui:codex')` |
| `🔰`（`index.html:5124`） | 护盾 | `renderGameIcon('ui:shield')` |
| `⏩`（`:5130`） | 加速 | 铜拨杆 + `renderGameIcon('ui:speed')` |
| `⚙️`（`:5133`） | 设置 | `.alch-chain-seal` + `renderGameIcon('ui:gear')` |

> 若 `icon_registry.js` 缺某个 id，**先补 SVG 再改调用**，绝不允许"临时用 Emoji 顶一下"（那会在 P1 之后回归）。

---

## 结语：给下一棒的三句话

1. **底**：圆桌浮层必须变成一间**不透明的石室**（`alpha=1`，删 `backdrop-filter`），否则任何材质升级都白做。
2. **物**：器物必须从 1.3–4.5 KB 的几何拼块换成 ≥ 320px 宽的高清实体（Path A 或 B），并把光效剥成独立层；CSS 侧先用 `.alch-drawer-recess` / `.alch-ao-contact` 给它们一个"站得住"的底座。
3. **面**：所有界面语言统一到本文六材质 + 65:22:8:5 光比 + 21 角色色板 + 四条红线；圆桌是标杆，战斗 HUD 用**同一份令牌**逐控件复刻（整屏不透明 → 逐控件不透明）。
