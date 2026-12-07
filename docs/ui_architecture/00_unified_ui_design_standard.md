# Echo Alchemist — 暗黑炼金像素 UI 统一质感、空间安全区与交互宪章（SSOT）

> **文档状态**：单一事实源（Single Source of Truth, SSOT） · 全站 UI 统一重设计最高架构基准  
> **适用仓库**：`D:\_project\echo-alchemist-v2-1766564886`  
> **生效范围**：主画布（Canvas / PixiJS）、原生像素 HUD、所有局内 DOM 底栏与抽屉、全屏炼金机关浮层、元界面与系统弹窗、自动化 UI 门禁测试  
> **配套标准文档套件（零冲突互锁体系）**：
> - `docs/ui_architecture/01_playfield_scenes_audit.md`（研磨台 / 试车台 / 战斗 / 试炼场四场景逐像素几何预算、缺陷取证与线框）
> - `docs/ui_architecture/02_overlay_flows_audit.md`（全 9 类元界面、工坊流转、核心机关弹窗与系统浮层审计、Z-Index 阶梯与 Pause Lease 矩阵）
> - `docs/ui_architecture/03_ui_icon_component_catalog.md`（全站 40+1 界面清单、Icon 注册表盘点、去 `"L1"` 贴字标准、L0–L3 前端原子组件化规范、`SkillUpgradeSheet` 瘦身样板与 `G-KIT-1`~`G-KIT-6`）
> - `docs/ui_architecture/04_rune_forging_anvil_spec.md`（击杀显性符文碎晶掉落反馈 `RuneShardDrop` + 暗黑炼金铁砧精准锤击 Push-Your-Luck 符文打造系统完整机制与数值标准）

---

## 0. 宪章定位与现存架构病灶总诊断

自 Ver 9 至 Ver 14.0 连续迭代后，Echo Alchemist 已沉淀出极具辨识度的「暗黑炼金像素工艺（黑曜石 × 锻铁 × 古铜 × 10 属性复合分层渲染）」，但也累积了严重的**样式层叠分裂、空间坐标系脱节、Z-Index 碰撞与同类组件多轨并存**问题。本宪章为后续全站重设计建立不可违背的硬标准。

### 0.1 源码实测核心病灶清单（均须在本次统一重设计中清零）

| 编号 | 缺陷类别 | 源码实证位置 | 根因与玩家可见症状 |
|---|---|---|---|
| **D-01** | **空间坐标未消费底栏高度（炮台/防线遭遮挡）** | `src/utils/emitter_geometry.js:18`、`src/game_system.js:794`、`index.html:122-130`、`src/styles/plinko_fusion.css:3689-3781`、`src/pixel/emplacement.js:228-315` | `375×667` 下 `defeatLineY = H - 120 = 547px`、`cannonBaseY = H - 80 = 587px`；但 Ver 14.0 `#combat-marble-dock` 实占 `y = 553..665`，负偏移顶唇 `.cmd-topbar { top: -22px }` 上探至 `y = 531`，加之 `body.regrind-mobile` 缩框放大器（`348×619`）把固定 px 底栏折算逻辑顶边推至 `y = 520.5`，正面腰斩防线、活埋炮台底座 80%–100% 并与旧 Canvas「下一发」叠字。 |
| **D-02** | **三层视觉风格互相覆盖打架** | `src/styles/plinko_fusion.css:1-3171` vs `3173-3682` vs `3684-4017`；`src/styles/workshop_flow.css:3-32` | `plinko_fusion.css` 同时存在 Tailwind 现代圆角柔光层、Ver 13.5 暗黑炼金直角层、Ver 14.0 重新引入圆角与柔光的 `#combat-marble-dock`；`workshop_flow.css` 仍使用青蓝科幻色板（`#06162c`/`#67e8f9`）；且 `plinko_fusion.css:3208` 误写 `.ba-sheet`，导致实际类名 `.vbc-anatomy-sheet`（`src/ui/bullet_card.js:861`）完全漏掉像素硬直角覆写。 |
| **D-03** | **语义色盘多源冲突与色阶反转** | `src/config.js:18-28`、`src/pixel/config_palette.js:19-56`、`src/pixel/art_registry.js`、`src/ui/hud.js:2236-2252` | `META_SHOP_CONFIG.resources` 把火焰标成赤红 `#ef4444`（撞伤害）、冰霜标成蔚蓝 `#60a5fa`（撞连射）、弹射标成绿 `#a3e635`（撞剧毒）、穿透标成橙 `#f97316`（撞火焰）；`MARBLE_RAMP` vs `ATTRIBUTE_STYLE` 存在 5 处色阶反转（`pierce`/`damage` 紫红互反）；`hud.js:2239` 回退色把闪电标成紫 `#c084fc`。 |
| **D-04** | **五角星灰边残留、掉落符文 `"L1"` 贴字与 Emoji 穿透** | `src/pixel/emplacement.js:104-111`、`src/entities.js:5699-5710`、`src/ui/rune_launcher.js:43,51`、`src/pixel/art_registry.js:190` | Canvas 端 `drawCanvasStarBar` 仍残留 `g.strokeStyle = '#8091a8'` 灰边；战场 `RuneLoot.draw()` 直接用 `7px sans-serif` 硬贴 `"L1"` 字样，且 `art_registry.js:190` 误把 `rune_*_1/_2` 变体后缀当作等级；击杀掉碎片静默入账无实体飞入；8 个 v13 核心技缺 `SKILL_GLYPH`、12 个未映射 Emoji 穿透像素画风；技能升级窗文字密密麻麻。 |
| **D-05** | **Z-Index 三域分裂、同值反压与 Top Layer 截断** | `src/styles/plinko_fusion.css:658, 3414`、`index.html:2958, 4366`、`src/ui_system.js:2956`、`src/ui/marble_shop.js:274` | `#bullet-anatomy-overlay` 与 `#phase-truth-book.is-from-overlay` 同为 `10080 !important` 且真理之书滞留 `#game-container` 内导致被解剖窗反压；`#toast` 困在 `z-index: 200` 在全部现代浮层内隐身；`#phase-pause`（`900/1000`）被 `#info-drawer`（`9600`）及机关浮层压死；`#crt-overlay`（`9999`）把全站腰斩为两半；`<dialog>.showModal()` Top Layer 截断所有跨浮层跳转与 Toast。 |
| **D-06** | **同类组件多轨并存 + 8 冗余整层待退役** | `bullet_card.js`（`.vbc-card`）、`dom_cards.js`（`.px-ammo-card`）、`hud.js`（`.cmd-slot` & `.combat-star-hud-card`）、`emplacement.js`（`shotGauge`）、`emplacement_inspection.js`、`#skill-editor-overlay`、`dialog.workshop-trial` | 弹药信息被 6 套代码重复绘制；全站 40 个界面中含 8 个冗余整层与 5 个废弃子块（详见 `03` 盘点），缺乏 L0–L3 原子前端组件库治理。 |
| **D-07** | **禁用态低透明度与弱对比度灰字残留** | `src/styles/workshop_flow.css:1027`、`src/ui/run_shop.js`、`src/pixel/palette.js:50`、`src/styles/plinko_fusion.css:449, 494, 892` | `workshop_flow.css:1027` 残留 `opacity: .6`、`run_shop.js` 残留 `opacity: 0.5`、`plinko_fusion.css:892` 残留 `opacity: 0.78`；多处文本使用 `#606b79`（3.46:1）、`#64748b`（3.70:1）、`#94a3b8`（6.86:1），低于 WCAG 2.1 AAA `7.00:1` 红线。 |
| **D-08** | **自动化测试缺乏真实几何防遮挡断言** | `tests/ui_adversarial_gate.mjs:29-45` | G1 仅静态检查旧 `#mobile-combat-dock`，未对真实运行态 DOM 边界盒与 Canvas 炮台/防线/接球轨坐标做不等式断言，导致 Ver 14.0 遮挡问题顺利通过全部 35 项静态门禁。 |

---

## 1. 第一篇：统一暗黑炼金像素美学与质感标准

### 1.1 表面与材质层级令牌（Surface & Material Tokens）

全站所有 Canvas 面板、像素九宫格（`src/pixel/dom_kit.js`）与 DOM 容器必须严格从以下 **5 层炼金材质令牌** 取值。禁止任何文件再私自引入 Tailwind 靛蓝灰（`#0f172a` / `#1e293b` / `#334155`）或 `workshop_flow.css` 的青蓝科幻色（`--ws-*`）。

| 材质层级 | 炼金意象 | CSS Token | 色值（同源 `palette.js`） | 边框与浮雕工艺 | 允许使用场景 |
|---|---|---|---|---|---|
| **L0 · 虚空墨黑** | 墨线描边 / 暗室深底 | `--ea-ink` / `--ea-void` | `#07060c` / `#0c0b14` | 1px–2px 实体外描边；全屏暗室可叠加 `8px×8px` 极淡羊皮纸网格（`rgba(240,232,212,0.025)`） | 所有像素精灵描边、舞台背景、全屏机关暗室背板、实体投影色 |
| **L1 · 黑曜石基座** | 暗岩外壳 / 内凹井 | `--ea-obsidian-0` / `--ea-well` | `#0f1218` / `#0a0d12`（弹井 `#0d1320`） | 外框 `2px solid #544326`（主外壳）或内凹斜角 `inset 2px 2px 0 #07060c, inset -1px -1px 0 #293142` | 弹窗大壳、弹珠内凹槽井、空槽、进度条槽底、星条未填充槽 |
| **L2 · 锻铁板件** | 磨石卡面 / 次级按钮 | `--ea-iron-1` / `--ea-iron-2` / `--ea-iron-line` | `#141923` / `#181d25` / `#1c222e`；边线 `#3c4657` / 悬停 `#4a576c` | **硬像素斜角浮雕**：`border: 2px solid #3c4657; box-shadow: inset 1px 1px 0 #293142, inset -2px -2px 0 #07060c, 2px 2px 0 #07060c`；大面板四角配 `3×3` 黄铜铆钉 | 卡片底板、次级操作按钮、信息区、顶部栏、底部交互坞面板、列表瓷砖 |
| **L3 · 古铜鎏金** | 唯一可点主焦点 / 超凡态 | `--ea-brass-dark` / `--ea-brass-mid` / `--ea-brass-cta` / `--ea-brass-hi` | `#544326` / `#a6823c` / `#d4a644` / `#f4c856`（极亮 `#fde9a6`） | 主 CTA：`bg #d4a644; color #07060c; border: 2px solid #f4c856; box-shadow: inset 2px 2px 0 #f8e3a8, inset -2px -2px 0 #6e4816, 0 3px 0 #07060c`；选中卡：`border: 2px solid #d4a644` + 左侧 `3px` 古铜嵌条 | **主 CTA 按钮（每屏至多 1 个）**、主膛激活框、选中态卡片、超凡精炼徽章与尊金环 |
| **L4 · 琉璃玻璃管** | 炼金釜 / 熔炉舞台 / 蓄能管 | `--ea-glass-bg` / `--ea-glass-rim` / `--ea-glass-sheen` | 底 `#080a10`；外铜箍 `#6e5529`；内高光斜带 `rgba(240,248,255,0.16)`（15° 阶梯硬带，禁用 CSS `blur`） | 外铜箍 `2px solid #6e5529` + 内凹暗影 `inset 2px 2px 0 #040508, inset -2px -2px 0 #242b3a`；管壁用 2px 硬像素竖向反光条表现厚度 | 炼金分馏仪混汞摇球釜、倍率熔炉物理舞台、水平仪水准槽、弹药装填管、SP 能量槽 |
| **L5 · 实体阶梯投影** | 硬边像素纵深 | `--ea-elev-1` / `--ea-elev-2` / `--ea-elev-3` | `0 2px 0 #07060c` / `2px 3px 0 #07060c` / `0 0 0 2px #07060c, 0 6px 0 #07060c` | **绝对硬边（`blur-radius: 0`）**；按下态 `transform: translateY(2px)` 且投影压低为 `0 1px 0 #07060c` | 按钮、卡片、浮动壳体、弹窗骨架 |

#### 唯一权威 CSS 令牌块（未来统一收编至单一 `src/styles/tokens.css`，禁止各 CSS 重复定义）

```css
:root {
    /* L0 虚空与墨黑 */
    --ea-ink: #07060c;
    --ea-void: #0c0b14;

    /* L1 黑曜石与内凹井 */
    --ea-obsidian-0: #0f1218;
    --ea-obsidian-shell: #10131c;
    --ea-well: #0a0d12;
    --ea-well-orb: #0d1320;
    --ea-well-bronze: #291f0d;
    --ea-well-jade: #102a22;
    --ea-well-blood: #2b1416;

    /* L2 锻铁与磨石 */
    --ea-iron-1: #141923;
    --ea-iron-2: #181d25;
    --ea-iron-3: #1c222e;
    --ea-iron-disabled: #161b24;
    --ea-iron-bevel-hi: #293142;
    --ea-line-quiet: #2b3342;
    --ea-line-iron: #3c4657;
    --ea-line-hover: #4a576c;

    /* L3 古铜与鎏金（唯一交互与超凡金属） */
    --ea-brass-shadow: #544326;
    --ea-brass-dim: #6e5529;
    --ea-brass-mid: #a6823c;
    --ea-brass-cta: #d4a644;
    --ea-brass-hi: #f4c856;
    --ea-brass-gleam: #fde9a6;

    /* 功能语义确认色（仅限首炼券/保底满额/正向增益） */
    --ea-jade-cta: #4ec796;
    --ea-jade-rim: #3d8c70;
    --ea-blood-rim: #9e4b4b;

    /* 文本层级（全量实测 ≥ 7.88:1 WCAG 2.1 AAA） */
    --ea-text-main: #f0f3f5;      /* on #0c0b14 = 17.55:1 */
    --ea-text-parchment: #f0e8d4; /* on #181d25 = 13.86:1 */
    --ea-text-sub: #cbd3dc;       /* on #181d25 = 11.19:1 */
    --ea-text-muted: #a9b2bc;     /* on #181d25 =  7.88:1 | on #141923 = 8.20:1 */
    --ea-text-gold: #f3dfaa;      /* on #291f0d = 12.30:1 */
    --ea-text-disabled: #d4dae0;  /* on #161b24 = 12.25:1 */

    /* 实体阶梯投影（零高斯模糊） */
    --ea-shadow-sm: 0 2px 0 #07060c;
    --ea-shadow-md: 2px 3px 0 #07060c;
    --ea-shadow-lg: 0 0 0 2px #07060c, 0 6px 0 #07060c;
}
```

---

### 1.2 全局唯一光照法则（Single World-Space Lighting Law）

全站所有 Canvas 实体（钉子、弹珠、飞行弹体、黄铜炮台、接球漏斗、分馏仪摇球釜、倍率熔炉滚珠）与 DOM 面板共享**唯一固定光源**：

1. **主光源方向**：世界坐标系**左上角 135°**（`vec(-0.707, -0.707)`），受光面偏微暖，背光面偏冷墨黑；
2. **暗部投影方向**：严格落向**右下角 +45°**（`offset (+x, +y)`）；
3. **像素板件受光公式**：
   - 凸起板件（`stonePanel` / `brassButton` / DOM 卡片）：**上棱 + 左棱**高光，`下棱 + 右棱`暗影 + 外圈 `1px/2px` `#07060c`；
   - 内凹井槽（`insetWell` / 弹井 / 进度槽 / 未填五角星槽）：**上棱 + 左棱**墨黑内阴影，`下棱 + 右棱`微弱石材反光（`#293142`）；
   - 按下态（`:active` / `pressed`）：受光反转为内凹，且元素下移 `1–2px`（`var(--px)`），产生机械锻铁按键行程感。
4. **球体旋转光影铁律（不可违背）**：
   - 任何圆珠在钉盘滚落、分馏釜翻滚、倍率台碰撞、战斗底栏呼吸悬浮时，**外部镜面高光、右下暗部月牙与底部接触阴影必须锁死在世界坐标系，绝对禁止随 `rollAngle` 或速度方向旋转！**
   - 标准 4 步球体渲染管线（对齐 `src/pixel/board_render.js:330-387` 与 `src/ui/hud.js:139-190`）：
     1. **Step 1（世界空间）**：在 `(bx + r*0.16, by + r*0.88)` 绘制固定底部椭圆接触投影（`rgba(4,7,16,0.48)`）；
     2. **Step 2（复合主体）**：调用 `drawCompositeAmmo`——圆珠形态强制 `angle = 0` 锁定世界光影方向；仅箭形（`pierce > 0`）与剑形（`flying_sword`）沿飞行速度角旋转主体轮廓；
     3. **Step 3（裁剪内自转）**：仅在 `ctx.arc(0, 0, r-1)` 裁剪域内 `ctx.rotate(rollAngle)` 绘制玻璃内部螺旋/赤道符文纹样，传达真实物理滚动感；
     4. **Step 4（世界空间覆罩）**：退出 `rollAngle` 变换后，固定在右下角绘制暗影月牙（弧度 `0.08π .. 0.72π`，`rgba(5,8,18,0.48)`），固定在左上角 `(-r*0.34, -r*0.36)` 绘制倾斜 `-45°` 镜面晶斑（`rgba(255,255,255,0.82)`）。

---

### 1.3 全局唯一语义色盘（Canonical Semantic Palette — 100% 同源无冲突）

> **铁律**：以下色盘为 Canvas 钉盘、弹珠本体、飞行弹体与拖尾、战斗底栏 chips、四维星条、解剖弹窗、局外商店符文、真理之书的**唯一颜色映射源**。所有渲染器与配置表（`palette.js`、`config_palette.js`、`config.js`、`icons.js`、`composite_ammo_visuals.js`、`bullet_card.js`、`hud.js`）必须从同一张注册表派生成色，严禁各自硬编码。

#### A. 10 大核心属性 + 弹道/特殊形态唯一色盘

| 语义键 | 中文名/短标 | 像素色阶（`RAMPS`） | 标准主色 Hex（Canvas / 星条 / 钉子 / 芯片圆点） | 高对比文字色 Hex（在 `#0d1320` 实测比值） | 唯一 7×7 图标（`ICON_ROWS`） | 复合形态与色权边界 |
|---|---|---|---|---|---|---|
| `damage` | 增幅 / 伤 | `blood` | **`#ef4444`**（赤红） | `#fca5a5`（**9.78:1**） | `sword` | 球体内部纯红发光裂纹与灼核；**赤红专属伤害，火焰不得抢用** |
| `multicast` | 连射 / ×N连 | `ice` | **`#60a5fa`**（蔚蓝） | `#93c5fd`（**10.30:1**） | `speed` | 球外蓄能弧与阶数光环；**蔚蓝专属连射，冰霜用青、闪电用黄** |
| `pyro` | 火焰 / 火 | `fire` | **`#fb923c`**（烈焰橙） | `#fdba74`（**11.01:1**） | `flame` | 熔岩焰核 + 双层跃动焰舌 + 余烬火星 |
| `cryo` | 冰霜 / 冰 | `cyan` | **`#67e8f9`**（寒冰青） | `#a5f3fc`（**14.88:1**） | `snow` | 内部冰裂折光 + 六角雪晶星冠 + 棱镜冰锥 |
| `lightning` | 闪电 / 雷 | `volt` | **`#facc15`**（雷霆黄） | `#fef08a`（**15.95:1**） | `bolt` | 高能电浆核 + 外绕锯齿电弧；**全站唯一明黄色，严禁用于综合星级或普通提示** |
| `venom` | 剧毒 / 毒 | `venom` | **`#4ade80`**（剧毒绿） | `#86efac`（**13.22:1**） | `drop` | 酸液气泡内芯 + 荧光绿双层描边 + 上浮毒滴 |
| `pierce` | 穿透 / 穿 | `arcane` | **`#a855f7`**（穿甲紫） | `#d8b4fe`（**10.50:1**） | `arrow` | **仅 `pierce > 0` 呈锐利矛尖箭头**，无穿透绝不画尖头 |
| `bounce` | 弹性 / 弹 | `rose` | **`#f472b6`**（弹力粉） | `#f9a8d4`（**10.24:1**） | `bounce` | 圆润球体 + 独立弹力粉双弧弹性波纹环（与元素共存时仍清晰可见） |
| `scatter` | 散射 / 散 | `brass` | **`#f59e0b`**（琥珀橙） | `#fcd34d`（**12.88:1**） | `trident` | 多弹堆叠编队（1 层双联 / 2 层品字 / 3 层菱形四联） |
| `laser` | 激光 / 光 | `cyan` | **`#38bdf8`**（光束天蓝） | `#7dd3fc`（**11.14:1**） | `beam` | 纯光学白核圆球 + 透镜光晕（**绝不做箭头**；连射合并为单道持续高频光束） |
| `explosive` | 爆破 / 爆 | `fire` | **`#f97316`**（熔岩赤橙） | `#fca5a5`（**9.78:1**） | `burst` | 脉冲赤金虚线警示环 + 高压熔岩裂核 |
| `overcharge` | 超载 / 载 | `ice` | **`#38bdf8`**（电浆蓝白） | `#bae6fd`（**14.60:1**） | `battery` | 高压蓝白电浆双环 + 八角频闪星芒核 |
| `echo` | 回响 / 响 | `slate` | **`#cbd5e1`**（秘银灰白） | `#e2e8f0`（**15.06:1**） | `rings` | 多层扩散虚影轮廓 + 尾部烟雾火星 |
| `wind` | 疾风 / 风 | `mint` | **`#2dd4bf`**（青翠青） | `#99f6e4`（**14.73:1**） | `tornado` | 青翠双螺旋涡流 + 切风月牙弧刃 |
| `flying_sword` | 飞剑 / 剑 | `cyan` | **`#bae6fd`**（寒芒青银） | `#bae6fd`（**14.60:1**） | `flysword` | 寒芒剑形轮廓 + 青白游离小剑影绕核 |
| `rainbow` | 七彩 / 棱 | `arcane` | 六光谱环（粉/橙/黄/绿/蓝/紫） | `#fde68a`（**15.20:1**） | `star` | 旋转六色虹彩棱镜环 |
| `matryoshka` | 套娃 / 娃 | `rose` | **`#d946ef`**（洋红紫） | `#f0abfc`（**10.55:1**） | `nested` | 同心嵌套纹章 |

#### B. 八大超凡精炼形态唯一色盘（全量在古铜暗井 `#1a1305` 上实测 ≥ 10.48:1 AAA）

| 超凡键 | 中文名/短标 | 源属性 | 专属主色 Hex | 在 `#1a1305` 对比度 | 视觉叠加法则（P0-1 铁律） |
|---|---|---|---|---|---|
| `wind` | 疾风Ⅰ–Ⅲ | `bounce` | `#5eead4` | **12.46:1** | 叠加超凡尊金基底徽环 + 增强螺旋风眼，**绝不覆盖原弹属性特效、绝不锁连射** |
| `sword` | 飞剑Ⅰ–Ⅲ | `pierce` | `#bae6fd` | **13.89:1** | 叠加剑阵外环与绕核飞剑影 |
| `cluster` | 集束星雨Ⅰ–Ⅲ | `scatter` | `#fbbf24` | **11.04:1** | 叠加金色流星彗尾轨道 |
| `solar` | 熔核Ⅰ–Ⅲ | `pyro` | `#fdba74` | **10.93:1** | 叠加日珥熔岩热晕与跃动火环 |
| `permafrost` | 冰棺Ⅰ–Ⅲ | `cryo` | `#67e8f9` | **12.72:1** | 叠加极寒六棱冰冠与冰棱尖簇 |
| `tesla` | 磁暴Ⅰ–Ⅲ | `lightning` | `#fde047` | **13.98:1** | 叠加高压锯齿磁暴环与引雷电极点 |
| `plague` | 瘟疫Ⅰ–Ⅲ | `venom` | `#4ade80` | **10.58:1** | 叠加荧光毒孢囊环 |
| `prism` | 棱镜Ⅰ–Ⅲ | `elements` | `#f0abfc` | **10.48:1** | 叠加虹光折光晶面棱环 |

#### C. 历史色盘清理强制指令（Phase 0 必须执行）
1. `src/config.js:18-28`（`META_SHOP_CONFIG.resources`）的 7 种元素符文色值必须与上表 `标准主色 Hex` 100% 对齐；
2. `src/pixel/palette.js` 中 `RAMPS.volt[4]` 与 `RAMPS.blood[4]` / `RAMPS.arcane[4]` / `RAMPS.rose[4]` 作为 `attributeColor()` 采样点时，需校正映射索引使其与 `COMPOSITE_COLORS` 色相完全一致（消除像素模式钉子与卡片色相漂移）；
3. 彻底删除 `src/ui/hud.js:2236-2252` 的过时硬编码回退色表。

---

### 1.4 控件、排版与质感铁律（Craft & Accessibility Iron Laws）

1. **像素硬直角铁律（Zero Stray Border-Radius）**：
   - 全站所有弹窗外壳、卡片、按钮、页签、徽章、进度条、提示条、滚动条统一强制 `border-radius: 0 !important`；
   - **唯一圆角白名单**：真实物理圆形物件（弹珠圆井 `.vbc-token-frame` / `.cmd-empty-well` / `.gacha-slot-orb` / `.recipe-visual-orb`、球形属性色点 `.cmd-attr-dot` / `.bvd-legend i`、进度点 `.queue-dot`）；
   - 彻底禁止 `backdrop-filter: blur(...)` 与柔和霓虹扩散 `box-shadow: 0 0 18px ...`（会破坏像素锐度并拉低移动端低端机帧率）。
2. **告别廉价细线框与炸眼彩框**：
   - 禁止使用 `1px solid rgba(148,163,184,0.28)` 类现代网页细灰框；所有结构面板必须采用 **2px 硬边 + 内外双层斜角浮雕**；
   - 禁止给 B/A/S 阶位卡片整圈套高饱和蓝/紫/霓虹黄边框；阶位信息仅通过**右上中性嵌金阶位标（`C / B / A / S`）+ 弹珠圆井外环色**表达；整卡高亮只留给**「当前选中 / 主膛 / 主弹」的古铜框 `#d4a644`** 与**「副弹供体」的暗紫灰嵌条 `#8f6bb0`**。
3. **五角星彻底无灰边铁律（Clean Gem Star Bar）**：
   - 全站 SVG 星条（`renderStarBarSvg`）与 Canvas 星条（若保留）**严禁任何灰色或浅色多边形描边（`stroke` 必须为 `none`）**；
   - 未填充槽位：低对比内凹暗影深槽（`rgba(15, 23, 42, 0.72)` + 顶暗底微亮内凹渐变）；
   - 已填充部分：纯属性语义分色（按权重降序从左到右无缝铺展，连续支持半星与 0.1 精度）+ 顶亮底暗宝石光泽渐变 + 极克制深底投影；
   - **点名整改**：立即清理 `src/pixel/emplacement.js:104-111` 的 `g.strokeStyle = '#8091a8'`。
4. **能用实体板件 / ICON 绝不写挡板废字（含彻底清除 `"L1"` 符文贴字）**：
   - 物理机关画布（炼金分馏仪、倍率熔炉、研磨钉盘、战斗炮台）禁止在挡板、隔墙、槽口上贴汉字说明（如已清除的「出货↓」「锁定」）；改用高辨识像素图标（出货漏斗箭头、暗铁挂锁、皇冠+破绽双属性 7×7 图标）；
   - **掉落符文与符文槽位严禁硬贴 `"L1"` / `"Lv.1"` 文字**（全面清剿 `entities.js:5699-5710`、`hud.js:338`、`rune_launcher.js:43,51`，并修正 `art_registry.js:190` 误把 `rune_*_1/_2` 变体后缀当等级的 Bug）：统一用 **4 档品阶金属/宝石边框材质与光环** 表达稀有度（`common` 磨石 / `rare` 秘银青 / `epic` 秘紫 / `legendary` 鎏金），用 **底部内嵌 1 / 2 / 3 颗微光宝石点数** 表达 Lv.1 / Lv.2 / Lv.3（与 `03_ui_icon_component_catalog.md` `AlchRuneTile` 和 `04_rune_forging_anvil_spec.md` 100% 对齐）；
   - 战斗、技能升级与工坊局内面板严禁堆砌长段解释文字，所有长说明统一收敛至 `📖 真理之书`。
5. **字体、清晰度与抗锯齿双轨白名单**：
   - DOM 文本统一 `'Fusion Pixel 12px Proportional SC', 'Microsoft YaHei', monospace`，数值与计时统一 `font-variant-numeric: tabular-nums`；
   - 最小字号硬地板：**任何玩家可读文字（芯片、角标、禁用原因、状态数）不得低于 `10px`**（严格延续 `validate_mobile_ui_contracts.mjs` 10px 地板）；
   - `image-rendering: pixelated` 应用于主画布与像素点阵精灵；仅高清动态复合弹珠渲染元素（`img.vbc-token-img`、`canvas.cmd-marble-canvas`、`canvas.bvd-canvas`）放行 `image-rendering: auto`，避免复合光环锯齿糊成色块。
6. **WCAG 2.1 AAA 对比度 ≥ 7.0:1 与禁用态铁律**：
   - 所有正文、标签、徽章、按钮（主/次/禁用态）文字与实底背景的相对亮度对比度必须 **严格 ≥ 7.00:1**（大号粗体标题 ≥ 4.50:1，建议仍按 ≥ 7.00:1 执行）；
   - **禁止将低对比灰用于任何可读文字**：`#606b79`（3.46:1）、`#64748b`（3.70:1）、`#94a3b8`（6.86:1）全面退出文字层，次弱说明文字最低使用 `--ea-text-muted: #a9b2bc`（在 `#141923` 为 **8.20:1**，在 `#181d25` 为 **7.88:1**）；
   - **禁用态严禁 `opacity < 0.85`**：所有 `:disabled` / `[aria-disabled="true"]` / `.is-disabled` 控件必须保持 **`opacity: 1 !important`**，改用实底 `--ea-iron-disabled: #161b24` + 高对比字 `--ea-text-disabled: #d4dae0`（**12.25:1**）+ `2px dashed #4a576c` 虚线边框 + `cursor: not-allowed` + 显式短状态原因（如 `SP不足` / `空槽` / `敌方行动中`）。
7. **暗色像素滚动条**：全站可滚容器统一 `7px` 窄轨（深黑曜石轨 `#0a0d12` + 锻铁滑块 `#3c4657` + 古铜悬停 `#d4a644`），直角无圆角，消灭系统亮白滚动条。

---

## 2. 第二篇：全局空间划分与安全区宪章（防遮挡铁律）

### 2.1 四段式统一垂直坐标系（4-Band Vertical Coordinate System）

全站所有玩法画布场景（战斗 `combat`、研磨 `gathering`、试车台 `bullet_showcase`、试炼场 `training`）在移动端竖屏与桌面端居中舞台下，**必须严格服从同一套自上而下、互不侵占的 4 段式垂直坐标系**：

```text
375 × 667（iPhone SE 基准竖屏 · 战斗态）         1280 × 720+（桌面居中舞台 480×853 协调方案）
┌──────────────────────────────────┐ Y=0       ┌──────────┬────────────────────────┬──────────┐
│ Band 1: Top Status Bar (36px)    │           │ PC Left  │ Band 1: Top Bar (36px) │ PC Right │
│ R2/20 👑3[穿][火] | 💎12 🛡2 2x ⏸ │           │ Sidebar  ├────────────────────────┤ Sidebar  │
├──────────────────────────────────┤ Y=36      │ (常驻情报 │                        │ (符文/   │
│         [4px 顶部安全间隙]         │ Y=40      │  伤害统计 │ Band 2: Hero Playfield │  词条/   │
│                                  │           │  队列概览)│   (敌人网格 / 钉盘主体)  │  试炼控制)│
│ Band 2: Canvas Hero Playfield    │           │          │   (40..663 = 623px)    │          │
│   (战斗敌人网格 / 钉盘主体 / 靶场)  │           │          │                        │          │
│   战斗净高 453px（容纳 8.63 排敌） │           │          │                        │          │
│                                  │           │          ├────────────────────────┤          │
├══════════════════════════════════┤ Y=493     │          │ Band 3: Anchor Zone    │          │
│ Band 3: Anchor Mechanism Zone    │           │          │ 【绝对禁区 · 零 DOM】    │          │
│ 【绝对禁区 · 严禁任何 DOM 侵入】    │           │          │  defeatLineY = 663     │          │
│   · 战斗：警戒防线(493)+炮管+炮座  │           │          │  cannonY     = 705     │          │
│     (cannonY=533, R=30, bot=563) │           │          │  cannonBot   = 737     │          │
│   · 研磨：漏斗+3槽滚轨(448..559)  │           │          ├ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─┤          │
│   · 试车：伸出炮台与导管(362..487) │           │          │   [>=8px 硬安全隔离带]  │          │
├ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┤ Y=563     │          ├────────────────────────┤          │
│   [CLEARANCE = 8px 硬安全隔离带]  │           │          │ Band 4: Bottom Dock    │          │
├──────────────────────────────────┤ Y=571     │          │ (108px · 左弹珠+右技能) │          │
│ Band 4: Bottom Interactive Dock  │           └──────────┴────────────────────────┴──────────┘
│ [左72%: 3槽放大实效弹珠直换坞]     │             宽屏中列严格 9:16 居中（max-width: 480px）
│ [右28%: SP晶 + 2×2像素技能/符文板]│             左右侧栏仅承接只读/次级面板，严禁覆盖中列舞台
└──────────────────────────────────┘ Y=667
```

#### 四段式空间精确预算总表（与 `01_playfield_scenes_audit.md` 100% 单源对齐）

| 场景 | 基准视口 | Band 1 顶栏（含碎片囊落点） | Band 2 主战场/钉盘 | Band 3 核心锚点绝对禁区（关键坐标） | 硬间隔 | Band 4 底部交互坞（`playfieldBottomReservePx`） |
|---|---|---|---|---|---|---|
| **① 研磨台 `gathering`** | `375×667` | `0..40`（`40px`, `6.0%`） | `40..440`（`400px`, `60.0%`） | `448..559`（`111px`, `16.6%`）<br>`railY=480`，芯片底 `548` | `≥ 8px` | `559..667`（`108px`, `16.2%`；下落态缩 `56px` 倾台轨） |
| **① 研磨台 `gathering`** | `480×853` | `0..40`（`40px`, `4.7%`） | `40..580`（`540px`, `63.3%`） | `588..717`（`129px`, `15.1%`）<br>`railY=626`，芯片底 `704` | `≥ 8px` | `717..853`（`136px`, `15.9%`） |
| **② 试车台 `bullet_showcase`** | `375×667` | `0..42`（`42px`, `6.3%`） | `46..362`（`316px`, `47.4%`；物理顶墙=`46`） | `362..487`（`125px`, `18.7%`）<br>`turretY=419`，`dockY=487` | `≥ 6px` | `487..667`（`180px`, `27.0%`：3 槽 `112px` + 主 CTA `52px`） |
| **② 试车台 `bullet_showcase`** | `480×853` | `0..46`（`46px`, `5.4%`） | `50..480`（`430px`, `50.4%`） | `480..625`（`145px`, `17.0%`）<br>`turretY=551`，`dockY=625` | `≥ 8px` | `625..853`（`228px`, `26.7%`；`.bs-shell === #game-container`） |
| **③ 战斗 `combat`** | `375×667` | `0..36`（`36px`, `5.4%`；并入重磨入口废缩框条） | `40..493`（`453px`, `67.9%`；`8.63` 排敌） | `493..563`（`70px`, `10.5%`）<br>`defeatLineY=493`，`cannonY=533`，底 `563` | **`8px`** | `571..667`（**`96px`**, `14.4%`；左 `72%` 3 槽 + 右 `28%` 技能齐平） |
| **③ 战斗 `combat`** | `480×853` | `0..36`（`36px`, `4.2%`） | `40..663`（`623px`, `73.0%`；`9.25` 排敌） | `663..737`（`74px`, `8.7%`）<br>`defeatLineY=663`，`cannonY=705`，底 `737` | **`8px`** | `745..853`（**`108px`**, `12.7%`） |
| **④ 试炼场 `training`** | `375×667` | `0..40`（`40px`, `6.0%`；常驻 DPS/总伤） | `44..493`（`449px`, `67.3%`） | `493..567`（`74px`, `11.1%`）<br>`defeatLineY=493`，`cannonY=537`，底 `567` | **`8px`** | `575..667`（**`92px`**, `13.8%`；配置/场景改 `55dvh` 互斥抽屉） |
| **④ 试炼场 `training`** | `480×853` | `0..40`（`40px`, `4.7%`） | `44..663`（`619px`, `72.6%`） | `663..753`（`90px`, `10.6%`）<br>`defeatLineY=663`，`cannonY=721`，底 `753` | **`8px`** | `761..853`（**`92px`**, `10.8%`；左右侧栏常驻配置+场景） |

---

### 2.2 `playfieldBottomReservePx` 数学联动铁律（根治遮挡）

> **宪章硬规**：Canvas 逻辑坐标系**严禁硬编码** `height - 80` 或 `height - 120` 来安放炮台、防线或接球轨！必须由统一布局引擎实测 Zone D 实际占用高度 `playfieldBottomReservePx`，并反向驱动 Canvas 机构坐标抬升。

#### 1. 统一实测计算公式
在 `sys_resize()`、阶段切换、底栏显隐以及 `ResizeObserver` 回调中，计算舞台内统一安全指标（逻辑像素空间，自动换算 `logicPerCssY = game.height / stageRect.height`）：

```js
// 伪代码契约（实施阶段落地至 src/utils/playfield_safe_area.js，唯一派生源，清退散落 5 处的 H-70/80/82/100/120）
const CLEARANCE_PX = 8;                // Band 3 与 Band 4 最小不可压缩隔离带
const COMBAT_DOCK_RESERVE_MOBILE = 96; // 375×667 战斗底栏锁死高度（桌面 480×853 = 108px）
const CANNON_BASE_RADIUS_PX = 30;      // 像素炮台底座外包半高（375×667=30px，480×853=32px）
const CANNON_DEFEAT_MARGIN_PX = 10;    // 底座顶边到警戒防线最小安全间距

// 1) 实测当前阶段激活的底部交互坞真实顶部（必须包含其全部可见子元素，且严禁负 top 溢出唇）
const dockReserveCssPx = activeDockEl && isVisible(activeDockEl)
    ? Math.max(0, stageRect.bottom - getVisualTopWithChildren(activeDockEl))
    : defaultReserveForPhase(phase);

const playfieldBottomReservePx = Math.ceil(dockReserveCssPx * logicPerCssY);

// 2) 战斗阶段唯一派生公式（数学保证 cannonRect.bottom <= dockRect.top - 8 恒成立）
const anchorBottomLimitY = game.height - playfieldBottomReservePx - CLEARANCE_PX; // 375×667: 667-96-8 = 563
const cannonBaseY        = anchorBottomLimitY - CANNON_BASE_RADIUS_PX;            // 375×667: 563-30   = 533
const defeatLineY        = cannonBaseY - CANNON_BASE_RADIUS_PX - CANNON_DEFEAT_MARGIN_PX; // 375×667: 493

// 3) 研磨阶段联动推导（保证接球滚槽芯片底 <= dockTop - 8，且与试车台 dockY=487 误差 <=7px 无缝衔接）
const catcherChipLimitY  = game.height - playfieldBottomReservePx - CLEARANCE_PX; // 375×667: 551
const catcherRailY       = Math.min(480, catcherChipLimitY - 68);                 // 375×667: 480

// 4) 试车台阶段联动推导（取代硬编码 stageHeight * 0.70，物理顶墙 === 边框顶 46px）
const showcaseArenaBottomY = Math.round(dockRect.top - stageRect.top) - CLEARANCE_PX;
```

#### 2. 战斗阶段结构同步清洗规则（配合坐标抬升）
1. **废除 `body.regrind-mobile` 外部 48px 缩框条**：将重磨入口并入 Band 1 统一 `36px` 内嵌顶栏，彻底消除 `348×619`（`0.928×`）逻辑/视觉比例失配放大器；
2. **消灭负偏移溢出唇**：`#combat-marble-dock` 的 `.cmd-topbar { top: -22px }` 彻底废除！符文入口 `🔮符文` 并入右侧 `28%` 技能面板顶行或统一顶栏，确保 `dockEl.getBoundingClientRect().top` 即为绝对顶边；
3. **底栏高度锁死 `96px`（手机）/ `108px`（桌面）**：左 `72%` 3 槽放大实效弹珠直换坞（单槽 48px 实时弹珠 + 下方至多 2 行 ≥10px 精简芯片），右 `28%` 像素技能石板，**两区顶边与底边 100% 水平齐平**；
4. **清退炮台侧翼冗余旧控件**：`src/pixel/emplacement.js` 在炮台左右侧绘制的旧 `shotGauge`、「下一发」标签、旧换弹柄与 5 个空跑的 `z:30` 热点全部退场，Band 3 **只保留纯粹的暗黑炼金黄铜炮台本体（八角磨石底座 + 蓄能灯环 + 旋转炮管 + 炮膛实弹预览 + 符文环）与警戒防线**；
5. **右侧像素技能面板与左底栏齐平**：`src/pixel/hud_combat.js:446` 中 `drawSkillPanel` 不再使用 `defeatLineY + 6`，改为直接消费 **`dockTop = Math.round((game.height - playfieldBottomReservePx) * sy)`**；
6. **存档视口兼容（`run_viewport.js`）**：`captureRunViewport` 新增记录 `bottomReserve`；旧存档加载时自动按新公式抬升 `cannonBaseY` 与 `defeatLineY` 显示基线，零崩溃兼容。

---

### 2.3 全站统一 Z-Index 阶梯表（Zero-Collision L0–L9 Ladder，与 `02` / `03` / `04` 100% 同源）

> **堆叠上下文与去 Top-Layer 铁律**：
> 1. 所有 `L3–L8` 跨场景浮层（含 `#phase-truth-book.is-from-overlay / .is-from-pause`、`#bullet-anatomy-overlay`、`#toast`、`#rune-anvil-forge-overlay`）统一挂载到 `document.body` 直属层，杜绝因滞留 `#game-container` 层叠上下文而导致同值/高值被反压；
> 2. **全面废除 `<dialog>.showModal()` 原生 Top Layer**（`#marble-shop-dialog` 改受控 `fixed` 弹层入 L3 `2220`，`#emplacement-inspection` 与 `dialog.workshop-trial` 直接清退），防止原生 Top Layer 吞没 L7 真理之书与 L8 Toast；
> 3. **严禁手写野值 `9998 / 9999 / 10080`**，所有层叠必须引用 CSS Token `--z-*`。

| 层级带 | CSS Token | 权威数值区间 | 归属元素与精确锚定值 | 关键治理约束 |
|---|---|---|---|---|
| **L0 · 战场画布与底栏** | `--z-canvas` / `--z-dock` | `1 – 99` | `#gameCanvas (1)`、`#px-hud-hotspots (30)`、`#combat-marble-dock (42)`、`#workshop-hud (58)`、`#pegboard-tilt-dock (68)`、`#run-shop-status-dock (72)` | 严格位于一切抽屉、页面与浮层之下 |
| **L1 · 全局常驻顶栏 HUD** | `--z-hud` | `100 – 199` | `#slow-motion-overlay (120)`、`.trajectory-boost-pill (130)`、`#unified-top-bar (150)`、`#phase-title-container (190)` | 降回 `150`（终结现状 `500` 反压页面之乱） |
| **L2 · 全屏阶段场景页** | `--z-phase` | `1000 – 1999` | `#phase-meta (1010)`、`#phase-shop (1020)`、`#phase-gameover (1030)`、`#phase-selection (1040)`、`#phase-relic (1050)`、`#phase-rune-launcher (1060)`（子层 `#rune-picker-overlay 1070` / `#runeword-detail-overlay 1080`）、`#phase-truth-book[独立页] (1090)`、`#phase-training (1100)` | 同一时刻仅 1 个阶段激活；消除 `#phase-relic` `200` 与 `999 !important` 冲突 |
| **L3 · 信息抽屉与局内商店** | `--z-drawer` | `2000 – 2999` | `#info-drawer (2100)`、`#run-shop-offer-overlay (2200)`、`#run-shop-overlay (2210)`、`#marble-shop-dialog[改 fixed] (2220)`、`#chaos-slot-machine-overlay (2230)` | 修正 `#run-shop-overlay` 垫底（`245`）与 `#info-drawer` 飙升（`9600`）反压暂停页 |
| **L4 · 核心工坊与机关全屏浮层** | `--z-overlay` | `3000 – 3999` | `#normal-workshop-dispatch-overlay (3100)`、`#gacha-draw-overlay (3200, 飞珠 3210)`、`#plinko-fusion-overlay (3300)`、**`#rune-anvil-forge-overlay (3350)`（铁砧符文锻造台）**、`#ammo-vault-overlay (3400)`、`#bullet-showcase-overlay (3500)`、`#bullet-visual-demo-overlay (3600)`、`#mobile-skill-guide-overlay (3650)` | 全员挂载 `document.body`，全员配 G3 护盾与 Pause Lease |
| **L5 · 系统暂停与二次确认** | `--z-pause` | `4000 – 4499` | `#phase-pause (4100)`、自定义暗黑炼金二次确认弹窗（`4200`，取代原生 `window.confirm()`） | **严格高于所有 L4 机关浮层**，任何场景点暂停/`Esc` 稳定置顶 |
| **L6 · 标准子弹解剖详情弹窗** | `--z-detail` | `5000 – 5499` | `#bullet-anatomy-overlay (5100)` | 挂载 `document.body`，高于全部 L4 机关浮层与 L5 |
| **L7 · 跨浮层真理之书顶置态** | `--z-truthbook-overlay` | `6000 – 6499` | `#phase-truth-book.is-from-overlay (6100)`、`#phase-truth-book.is-from-pause (6100)` | **严格高于 `#bullet-anatomy-overlay (5100)` 与 `#phase-pause (4100)`！** 打开时传送至 `document.body`、申请 `truth_book_overlay` 暂停租约并冻结底层 `rAF` 物理/摆锤时钟，关闭无损还原现场与焦点 |
| **L8 · 全局提示、引导与过场横幅** | `--z-toast` | `7000 – 7999` | `#boss-entrance-overlay (7100)`、`#round-start-banner (7200)`、`#tutorial-highlight/card (7300)`、`progressive_disclosure (7350)`、**`#toast (7500)`**、`#ammo-error-dialog (7900)` | `#toast` 移出 `#game-container` 挂 `document.body`，任何浮层/解剖卡/图鉴内触发均 100% 可见 |
| **L9 · 非交互后处理覆膜** | `--z-postfx` | `9000` | `#crt-overlay (9000)`（`pointer-events: none`） | 全站统一覆膜或随设置开关，不再把浮层割裂成两个世界 |

---

## 3. 第三篇：统一交互语法宪章（全站零学习成本）

全站任何界面中，相同手势必须产生一致心理预期，杜绝「A 界面点卡片是看详情，B 界面点卡片是直接切换」的认知分裂。

### 3.1 五大统一原子交互原语

| 交互原语 | 触发条件 | 全站统一语义 | 状态反馈与防误触硬规 |
|---|---|---|---|
| **① 轻点（Tap / Click）** | 按下至抬起 `< 380ms` 且位移 `≤ 10px` | **执行主动作**：<br>· 战斗候补槽（槽 1/2）：一键直换入主膛；<br>· 战斗主膛（槽 0）：唤起完整 `openBulletAnatomyModal`；<br>· 选弹/熔炉/淬火/弹药库/试车台卡片：选中/设为主副弹/切试射弹；<br>· 解剖卡内属性格：跨浮层直达 `📖 真理之书` 对应词条；<br>· 按钮/技能键：即时触发。 | 按钮按下下沉 `2px` + 古铜/黄铜机械点击音效；换弹成功触发 `260ms` 金边脉冲 `.is-just-swapped`；忙碌态（敌方回合/子弹飞行中）轻点直换不破坏队列并弹出 L9 Toast 短提示。 |
| **② 长按 / PC 右键（Inspect）** | 触摸/左键按住 **`380ms`**（位移 `> 10px` 取消）**或** PC 鼠标右键 `contextmenu` | **全站统一唤起标准完整 `openBulletAnatomyModal`**。<br>适用一切弹珠/子弹载体：战斗 3 槽、选弹卡、弹药库、倍率熔炉、淬火工作台、试车台 3 卡、分馏仪出货台。 | · 按住期间顶部出现 `2.5px` 线性古铜进度条（`380ms linear`）；<br>· 触发瞬间播放 `confirm` 音效、亮金框反馈、并设置 **`650ms` click 抑制窗** 杜绝松手误换/误选；<br>· 卡片右上可选保留 `详` 显式入口（零冲突 `stopPropagation`）照顾首次上手用户；<br>· **严禁再制作任何缩水简版浮窗、悬停 Tooltip 或并行 `#emplacement-inspection` `<dialog>`！** |
| **③ 拖拽与滑动（Drag / Swipe）** | 持续指针位移 `> 10px` | · 战斗画布（Zone B/C）：拖拽瞄准并显示反射预测虚线，松手发射（`touch-action: none`）；<br>· 研磨钉盘 & 倍率熔炉：水平拖曳水准槽控 3D 倾台重力偏转（`touch-action: none`）；<br>· 试车台舞台：水平滑动（阈值 `38px`）切弹试射（`touch-action: pan-y`）；<br>· 炼金台 3×3 盘：拖拽或点选镶嵌符文；<br>· 弹窗主体列表：唯一纵向滚动轴（`touch-action: pan-y; overscroll-behavior: contain`）。 | 禁止在可滚动列表内部嵌套同向滚动容器或横向溢出条（严格遵守 `validate_mobile_ui_contracts.mjs` 单轴滚动契约）。 |
| **④ `📖` 跨浮层无损入图鉴** | 点击任意机关浮层/解剖卡顶栏或底栏的 `📖` 按钮 | 以 `ui_openTruthBook({ fromOverlay: true, entryId })` 在 **L7（`z-index: 6100`）** 无损叠开真理之书并直跳对应词条。 | · 不切 `game.phase`，不销毁底层现场；**强制申请 `truth_book_overlay` Pause Lease 并冻结底层物理/摆锤 `rAF` 时钟**（修复分馏仪/熔炉/战斗抽屉后台空跑缺陷）；<br>· 炼金台 `openEntryFromAlchemyTable` 改为 `fromOverlay` 覆盖模式，不再破坏性关闭炼金台丢失 Tab；<br>· 关闭按钮自动切换为 `返回`，按 `Esc` 或点击 `返回` 100% 恢复底层画面与原触发焦点。 |
| **⑤ G3 全事件防穿透护盾** | 挂载任何 L3–L8 浮层、抽屉、底部交互坞时自动启用 | 彻底隔绝浮层点击/关闭瞬间的事件落入底层 `#gameCanvas` 引起误射、误拉瞄准线或误选敌人。 | 必须阻断全部 6 类底层指针事件冒泡：`pointerdown` / `pointerup` / `mousedown` / `mouseup` / `touchstart` / `touchend`（长按元素追加拦截 `contextmenu`）；关闭过渡期间（`80ms`）保持 `pointer-events: auto` 吸收残余抬起事件后再 `remove()`。 |

### 3.2 触控与无障碍硬基线
- **最小触控热区**：常规交互按钮 `≥ 44×44px`（CSS 物理像素，像素画布热区按 `ceil(44 / cssPerArtPx)` 自动补偿）；弹窗主 CTA 按钮 **`≥ 48px`**（试车台进入战斗等终极确认按钮 `52px`）；
- **禁用态透明化反馈**：所有不可用按钮必须同步设置原生 `disabled` 与 `aria-disabled="true"`，且展示简短可见原因（如 `SP不足` / `需2颗` / `敌方回合`），严禁静默无反应；
- **键盘与焦点闭环**：所有 L4–L7 模态框声明 `role="dialog" aria-modal="true"`，支持 `Esc` 关闭与 `Tab` 焦点循环，并响应 `@media (prefers-reduced-motion: reduce)` 自动降级非关键高频动画。

---

## 4. 第四篇：前端组件化架构与核心复用组件库规范（Atomic Design for Game UI）

### 4.0 四层前端组件化工程分层（`src/ui/kit/` 唯一事实源，与 `03_ui_icon_component_catalog.md` 100% 对齐）

为彻底终结散落的内联 HTML 字符串、Emoji/像素图标混用与 6 套同类弹药卡片并存的工程债，全站 UI 按标准前端组件库工程范式划分为 **4 层单向依赖体系**：

| 架构层级 | 规划目录 | 权威职责与硬边界 | 典型成员 |
|---|---|---|---|
| **L0 · Design Tokens** | `src/styles/tokens.css`<br>`src/ui/kit/tokens.js` | 全站唯一色盘、表面材质、4px 间距、像素字阶、`0px` 硬角、L0–L9 Z-Index、`375×667` 安全区与 `playfieldBottomReservePx`；禁止下层硬编码色值与 z-index | `--ea-*`、`--z-*`、`RAMPS`、唯一 10 属性 + 8 超凡语义色注册表 |
| **L1 · Icon & Glyph Kit** | `src/ui/kit/icon_registry.js` | 全站唯一图标渲染入口 `renderGameIcon(id, opts)`（DOM）与 `drawGameIcon(ctx, id, opts)`（Canvas），统一收编 19 属性 / 17 符文 / 27 技能 / 46 遗物 / 9 药剂 / 9 货币 / 27 词条 / 65 字形；**严禁任何业务模块手写未映射系统 Emoji 或在图标上贴 `"L1"` 字样** | `renderGameIcon()`、`drawGameIcon()`、4 档稀有度边框 + 1/2/3 宝石光点合成器 |
| **L2 · Atomic Primitives** | `src/ui/kit/primitives/` | 无业务状态、高复用、全量过 WCAG 2.1 AAA 与 44/48px 触控门禁的原子控件 | `AlchButton`（主/次/危/禁 4 态）、`AlchChip`（组件 ③）、`AlchTierBadge`（无灰边净光星/阶位/宝石点）、`AlchModalShell`（组件 ④）、`AlchOrbTile`（固定左上光影实效球）、`AlchRuneTile`（无 `"L1"` 字样，4 档边框+宝石光点）、`AlchSkillCard`（`64px` 极简瘦身技能卡） |
| **L3 · Composite Widgets** | `src/ui/kit/widgets/` | 面向核心玩法场景的复合业务组件，内部仅由 L0–L2 拼装而成 | `Combat3OrbDock`（组件 ①）、`BulletAnatomyModal`（组件 ②）、`UnifiedBulletCard`（组件 ②）、`SkillUpgradeSheet`（瘦身技能升级弹窗）、`RuneAnvilForge`（L4 `z:3350` 暗黑炼金铁砧符文锻造台） |

### 4.1 现存冗余组件与废弃页面清退收编矩阵

| 历史实现（待清退/合并） | 源码位置 | 处置决策 | 唯一收编归属 |
|---|---|---|---|
| `.px-ammo-card` | `src/pixel/dom_cards.js`、`pixel_theme.css:344-395` | **废除独立 DOM 构建与样式**，改为薄适配层直接复用 `UnifiedBulletCard` | **组件 ②** `UnifiedBulletCard` |
| `#emplacement-inspection` | `src/ui/emplacement_inspection.js`、`pixel_theme.css:506-536` | **彻底废除**，所有检查入口统一调用 `openBulletAnatomyModal` | **组件 ②** `BulletAnatomyModal` |
| `shotGauge()` + 炮台侧「下一发」 | `src/pixel/emplacement.js:120-324` | **退场清理**（信息与换弹完整由 Zone D 3 槽弹珠坞承担，释放 Zone C 炮台纯机械视域） | **组件 ①** `AlchemicalMarbleSlot` |
| `.combat-star-hud-card` & `#mobile-combat-dock` 旧 DOM | `src/ui/hud.js:1700-1848, 2156` | **合并收编**：位图与像素模式统一走 Zone D 3 槽实效弹珠坞（组件 ①） | **组件 ①** `AlchemicalMarbleSlot` |
| `.workshop-result` / `.workshop-marble` 青蓝卡 | `src/styles/workshop_flow.css:162-339` | **重构换肤**至暗黑炼金锻铁/古铜体系，复用组件 ①/③ 令牌 | **组件 ① + ③** |
| 6 套散装弹窗壳体（`.vbc-anatomy-sheet` / `.msg-sheet` / `.pf-shell` / `.av-shell` / `.gacha-shell` / `.ammo-fusion-sheet`） | `plinko_fusion.css`、`workshop_flow.css` | **统一继承** `.ea-modal-shell` 三段骨架与硬直角斜角样式 | **组件 ④** `AlchemicalModalShell` |

---

### 4.2 组件 ①：放大实效弹珠槽（`AlchemicalMarbleSlot`）

> **设计目标**：战斗底栏（`#combat-marble-dock`）、试车台底槽、研磨接球轨 3 槽**共享同一套视觉语言与复合弹珠渲染核心**，玩家一眼扫过即知「弹珠长什么样 + 核心数值是什么 + 哪个在主膛」。

- **布局规格（3 槽并排，严格适配 `375×667`）**：
  - 容器：暗黑炼金锻铁槽盒（`border: 2px solid #544326; border-radius: 0; background: #0f1218; box-shadow: inset 1px 1px 0 #293142, inset -2px -2px 0 #07060c`），内分 `grid-template-columns: repeat(3, minmax(0, 1fr))`，间距 `3px`，总高封顶 **`≤ 96px`**（含底部安全边距总占 Zone D `≤ 108px`）；
  - **单槽解剖（自上而下）**：
    1. **长按蓄力顶条**（`.cmd-hold-bar`）：`height: 2.5px`，古铜渐变 `#d4a644 → #fde9a6`，长按 `380ms` 线性铺满；
    2. **左上角极简槽标**：直角暗铁微标（`10px` 粗体），槽 0 为古铜态 `主膛`（`#f3dfaa on #291f0d`），槽 1/2 为 `候1 / 候2`（`#cbd3dc on #141923`）；
    3. **中央放大实时弹珠舞台**：`46–52px`（Canvas 内部分辨率 `104×104`），黑曜石内凹圆井 + 呼吸元素光晕 + `drawCompositeAmmo`（散射自动堆叠）+ **固定世界左上角高光与右下阴影**（30fps 轻量循环，遵循 `prefers-reduced-motion`）；
    4. **正下方高对比具体属性芯片区**（`min-height: 26px`，最多 4 枚，复用组件 ③）：首枚必显伤害（`伤8`），连射 > 0 必显 `×N连`（单发严禁显 `×1`），其余按超凡形态 → 高层数属性排序（如 `火3` / `穿2` / `疾风Ⅱ`），超 4 项折为 `+N`；
    5. **空槽态**：内凹暗影空圆井（`#0a0d12` + `1.5px dashed #3c4657`）+ `10px` 高对比 `待装填`（`#a9b2bc on #0f1218 = 8.73:1`），`opacity: 1`。
- **场景同源映射**：
  - **战斗 `combat`**：置于 Zone D 左侧 `73.5%`（右侧 `26.5%` 齐平停靠像素技能板 + 符文入口），轻点候槽直换入膛，长按 `380ms`/右键开解剖卡；
  - **研磨 `gathering`**：Canvas 接球漏斗下方的 3 个物理装填槽在弹珠落定后，采用与战斗槽一致的古铜/锻铁底座轮廓与下方短属性芯片，实现从研磨接球 → 试车台 → 战斗底栏的**无缝物理转场连贯性**；
  - **试车台 `bullet_showcase`**：底部 3 槽可直接使用组件 ①（实效放大珠 + 属性芯片）或组件 ② 紧凑星卡（按 `01_playfield_scenes_audit.md` 空间预算选定一种后全场景固定，不混用），底部齐平承接 `52px` 鎏金主 CTA。

---

### 4.3 组件 ②：标准子弹详情解剖卡（`BulletAnatomyModal` + `UnifiedBulletCard`）

> **设计目标**：全站**唯一**的卡片态（选弹/弹药库/熔炉/淬火/演示板）与完整解剖弹窗态（`openBulletAnatomyModal`），消除 `.px-ammo-card` 与 `#emplacement-inspection` 分裂。

#### A. 卡片态（`UnifiedBulletCard` / `.vbc-card`）
- **外壳材质**：严格像素硬直角（`border-radius: 0`）、锻铁板件 `#141923`、`2px solid #3c4657` + 硬像素斜角浮雕；选中/主膛态切古铜框 `2px solid #d4a644` + 左侧 `3px` 古铜嵌条；副弹供体态切暗紫灰嵌条 `#8f6bb0`；
- **固定 4 段结构**：
  1. **四角顶栏**：左（槽位/状态标 + 熔阶 `熔N` + `留弹`）｜右（中性阶位徽章 `C/B/A/S + 评分` + 独立零冲突 `详` 按钮）；
  2. **核心身份行**：`36px` 圆形实装复合弹珠井 + 单行弹名（不折行）+ 内联核心数（`伤N` + 可选 `×M` + 上下文状态如 `✦淬20%`）；
  3. **超凡/特殊角标行**（按需出现）：八大超凡暗金徽章（`.vbc-refine-chip`，`#1a1305` 底 + 古铜框 + 阶位罗马数字 `Ⅰ/Ⅱ/Ⅲ`）与特殊机制角标；
  4. **三行无灰边净光 5 星进度条**（火力 / 弹道 / 元素）：调用统一 `renderStarBarSvg`，**零灰色描边**，连续比例分色。
- **未觉醒淬火态（`renderMysteryForgedCardHtml`）**：等宽等高虚线古铜框，弹井显示 `？` + `？？？ 形态 · 感应 XX%`，严格不剧透真名。

#### B. 完整解剖弹窗态（`openBulletAnatomyModal`，挂 `document.body`，L6 `z-index: 5100`）
- **继承组件 ④ `AlchemicalModalShell` 骨架**（彻底修复 `.ba-sheet`→`.vbc-anatomy-sheet` 失配，全量硬直角锻铁古铜工艺）；
- **固定内容区**：
  1. **顶栏**：`52px` 放大实装复合弹珠 + 弹名/槽位/熔阶 + 中性综合阶位 + 单发出膛预估 + 右上 `✕`（`44×44`）；
  2. **无灰边净光 5 星解剖箱**：宽幅 `112×20px` 无灰边 5 星条（火力 / 弹道 / 元素）+ 精确小数星值（如 `3.6★`）+ 权重标尺短提示 + 全部超凡/特殊金框徽章；
  3. **2 列实体属性 ICON + 数量网格**（`.vbc-anatomy-icon-grid`）：每格为锻铁瓷砖按钮 `[22px 像素属性图] + [属性名] + [×N]`（全量 AAA ≥ 9.7:1），**点击任意属性格直接通过 L7 无损跳入 `📖 真理之书` 对应条目**；
  4. **固定底栏 CTA 区（按钮高 `≥ 48px`）**：上下文主动作（`⚡ 切换此弹入膛` 或 `✓ 选择此弹上阵`，古铜主 CTA）+ `📖 图鉴`（锻铁次按钮）+ `关闭`（锻铁次按钮）。

---

### 4.4 组件 ③：像素 ICON + 数量精简芯片（`PixelIconChip`）

> **设计目标**：贯彻「能用图标+数字绝不写句子」，全站所有局内参数、分馏配比、淬火材料、词条需求、弹珠下挂属性共用同一原子芯片规范。

| 尺寸变体 | 适用场景 | 高度与内边距 | 图标尺寸 | 文字规格 | 视觉边界 |
|---|---|---|---|---|---|
| **XS · 微芯片** | 战斗 3 槽弹珠正下方、接球轨弹出标 | `15–16px`，`padding: 1px 3px` | `10×10px` 像素图标（或 `5px` 色点） | `10px` 粗体，短名+数字（如 `伤8` / `火3` / `×2连`） | `border-radius: 0; bg #0d1320; border: 1px solid #2b364a`；超凡芯片 `bg #1a1305; border-color #a6823c`；对比度 ≥ 9.78:1 |
| **SM · 状态芯片** | 分馏仪 40 球顶栏配比、熔炉余烬/保底标、淬火资源条 | `20–22px`，`padding: 2px 5px` | `14×14px` 像素弹珠/图标 | `10.5px` 粗体（`[图]×12` / `🔥保底 3/5`） | `border-radius: 0; bg #141923; border: 1.5px solid #3c4657`；保底满额/奇迹切古铜或翠玉实底；对比度 ≥ 12.3:1 |
| **MD · 网格瓷砖** | 解剖卡 2 列属性格、真理之书 2 列目录卡、底部抽屉 3 列配方格 | `≥ 36px`（列表卡 `≥ 78px`） | `22–32px` 像素插画 | `11–12px` 粗体 + 右对齐数量 | 完整 L2 锻铁斜角浮雕瓷砖，可点击聚焦态切古铜框 `#d4a644` |

- **硬约束**：芯片文字禁止出现超过 5 个汉字的解释语句；严禁竖排断字（强制 `white-space: nowrap; writing-mode: horizontal-tb`）；单行超容量时自动折叠尾部为 `+N` 灰铁芯片。

---

### 4.5 组件 ④：锻铁 / 古铜标准弹窗骨架（`AlchemicalModalShell`）

> **设计目标**：所有全屏机关浮层（分馏仪、熔炉、弹药库、淬火、工坊三选一）与居中弹窗（子弹解剖、技能树、暂停设置、符文台、局内商店）必须共用唯一的三段式刚性骨架，确保 `375×667` 零裁剪、零双轴滚动、拇指操作区稳定。

```text
┌──────────────────────────────────────────────┐ 2px solid #544326 + 硬像素阶梯投影
│ [Header · 固定 44–50px]                       │ bg: #141923 | border-bottom: 2px solid #2b3342
│  ◆ 图标+主标题  [可选状态微芯片]    [📖] [✕]   │ 右侧按钮均为 ≥36~44px 锻铁硬直角实底
├──────────────────────────────────────────────┤
│                                              │
│ [Body · 唯一弹性主区]                         │ flex: 1 1 0; min-height: 0;
│  · 物理机关类：Canvas 舞台占 ≥42% 视觉焦点     │ overflow-y: auto; overflow-x: hidden;
│  · 列表/配置类：严格单轴纵滚 touch-action:pan-y│ overscroll-behavior: contain;
│  · 严禁内部嵌套同向滚动条                      │ padding: 8px 10px;
│                                              │
├──────────────────────────────────────────────┤
│ [Footer · 固定底栏，不随内容滚出屏幕]           │ flex: 0 0 auto; border-top: 2px solid #2b3342
│  [可选次操作按钮 ≥48px] [主 CTA 古铜按钮 ≥48px] │ padding: 8px 10px calc(8px + env(safe-area-inset-bottom))
└──────────────────────────────────────────────┘
```

#### 骨架硬规格参数
1. **宽度与高度约束**：
   - 全屏机关型（分馏仪 / 熔炉 / 弹药库 / 淬火 / 演示板）：`width: min(420px, 100vw); height: 100dvh; max-height: 100dvh;`
   - 居中模态型（子弹解剖 / 技能树 / 工坊三选一 / 暂停）：`width: min(376px, calc(100vw - 16px)); max-height: min(86dvh, 620px);`
2. **主次按钮层级**：
   - 每屏 Footer **至多 1 个鎏金古铜主 CTA**（`min-height: 48px`，试车台入战等强推进 CTA 为 `52px`；`bg #d4a644; color #07060c; border: 2px solid #f4c856`，对比度 **8.97:1**）；
   - 次操作按钮统一锻铁实底（`min-height: 48px`；`bg #181d25; color #f0e8d4; border: 2px solid #4a576c`，对比度 **13.86:1**）；
   - 禁用态主 CTA 严格切换为虚线锻铁实底（`#d4dae0 on #161b24 = 12.25:1`，`opacity: 1`）。
3. **顶部 `📖` 入口标配**：任何含机制规则的机关浮层与解剖卡，Header 右侧或 Footer 固定配置 `📖` 按钮（次按钮规格），经 L7（`6100`）无损进入真理之书对应章节。

---

### 4.6 专项交互组件与系统接入预留契约（对齐 `03` & `04`）

#### A. 技能升级弹窗瘦身契约（`SkillUpgradeSheet` + `AlchSkillCard`，详规见 `03_ui_icon_component_catalog.md`）
为彻底解决现行 `#mobile-skill-guide-overlay` 顶栏/分区堆 102 字、单卡平铺 54.6 字描述且升级收益黑盒的问题，技能升级卡强制执行 **定高 `64px` 极简结构（单卡减字 77.1%–84.3%，整页减字 81.1%，远超 ≥65% 红线）**：
- **卡片固定 4 元结构**：`[左：L1 像素印记 + SP 晶点]` + `[中上：技能名 + 3 格古铜等级宝石点 ●●○]` + `[中下：单行量化数值跃升 "效果：A → B"（覆盖全部 27 技能 getSkillCompactDelta）]` + `[右：单一碎片消耗钮 "⬆ 18💎"（可升为古铜主钮 / 不足为虚线实底禁用态 / 满级为 "✦ 满阶"）]`；
- **操作与长文外置**：点卡主体直接切换装备；冗长解锁条件与连携机制说明全部折叠入 `i`/长按手风琴与 `📖 真理之书`（L7 `6100`）。

#### B. 击杀符文素材显性掉落 & 暗黑炼金铁砧符文锻造台契约（`RuneAnvilForge`，详规见 `04_rune_forging_anvil_spec.md`）
1. **Band 1 顶栏碎片囊靶点契约（`getRunFragmentPouchRect()`）**：
   - 像素与位图双模式顶栏均必须显性展示**局内碎片**（`game.runFragments`，彻底修正炼金台错读局外碎片与位图顶栏缺失问题），并暴露碎片囊视口坐标供 `RuneShardDrop` 四阶段动画消费（**实体晶块弹跳掉落 `0.28s` → `180ms` 微光停顿与偏轴 `+N` → `400ms` 三次贝塞尔弧线飞入顶栏囊袋 → 囊袋弹簧缩放闪光 + `350ms` 窗口累加 `+N` 飞字 + 递升晶石碰撞音效**）；权威账本即时入账、表现计数飞抵递增且切阶段强追平，0 丢单；
   - 战场 `RuneLoot` 同步升级为 `AlchRuneTile` 渲染（彻底清剿 `"L1"` 贴字）。
2. **`#rune-anvil-forge-overlay` 接入契约**：
   - **层级与挂点**：挂载 `document.body`，锁定 **L4 `z-index: 3350`**，严格继承 `AlchemicalModalShell` 硬直角锻铁古铜骨架、G3 6 事件防穿透护盾与 `Pause Lease`（点 `📖` 进 L7 `6100` 真理之书时强制冻结摆锤时钟）；
   - **入口与零滚动布局**：双入口接入（工坊三选一第 3 卡替代静态破绽符文 + 炼金台常驻入口），`375×667` 下采用零滚动四区布局（顶栏碎片+元素偏置预览 / 中央黑曜石铁砧与实时蜕变 `AlchRuneTile` 预览 / 下方往复摆锤精准锻打槽 / 底部固定 `64px` 双大按钮 `🔨 挥锤锻打` & `✅ 收锤落袋`）；
   - **核心铁律**：起炉固定燃料 `12` 局内碎片，**空炉/未达阶段一合格分零产出**；`0..3` 颗催化弹珠按权重公式 `W(e)=1+12×count^1.25` 定向偏置元素；阶段一合格（`48%→38%→30%`）即解锁 `收锤落袋`，阶段二每锤按堆箱子收缩曲线（`22%→15%→10%→6.5%`）赌「稀有度 × 等级（Lv1→Lv3）」双重池跃迁与有机小偏移，失手即 `💥 锻毁！` 燃料/催化珠/半成品归零；音效接入 `ANVIL_D_MINOR_SCALE_HZ` 与现有 D 小调 BGM 和声共鸣。

---

## 5. 第五篇：全站统一重设计分阶段实施路线图与自动化空间防遮挡门禁规范

### 5.1 全站统一重设计分阶段实施路线图（Phase 0 → Phase 4）

| 阶段 | 里程碑名称 | 核心交付内容（精确到模块） | 阶段验收标准（退出门禁） |
|---|---|---|---|
| **Phase 0** | **单源令牌、色盘与 L0–L9 Z-Index 地基收编** | 1. 抽出统一设计令牌 `src/styles/tokens.css` & `src/ui/kit/tokens.js`（全部 `--ea-*` 材质色与 `--z-*` L0–L9 变量）；<br>2. 统一 `src/config.js`（`META_SHOP_CONFIG`）、`src/pixel/palette.js`、`src/pixel/art_registry.js`（修 5 处 `MARBLE_RAMP` 反转与符文变体后缀误解析）、`src/pixel/config_palette.js`、`src/render/composite_ammo_visuals.js`、`src/ui/bullet_card.js`、`src/ui/hud.js` 为唯一语义色盘；<br>3. 修复 `.ba-sheet`→`.vbc-anatomy-sheet` 失配、`#phase-truth-book.is-from-overlay` 移入 `document.body` 并升至 L7 `6100`、`#bullet-anatomy-overlay` 入 L6 `5100`、`#phase-pause` 入 L5 `4100`、`#toast` 移出 `#game-container` 升至 L8 `7500`、`#crt-overlay` 统归 L9 `9000`；废除 `#marble-shop-dialog` `<dialog>.showModal()` Top Layer；<br>4. 清理 `src/pixel/emplacement.js:104` 五角星 `#8091a8` 灰边、`entities.js:5699` `"L1"` 贴字与 `workshop_flow.css:1027` / `run_shop.js` 低透明度。 | 既有 `ui_adversarial_gate.mjs` + `validate_mobile_ui_contracts.mjs` 100% PASS；解剖卡点 `📖` 可见真理之书；任意浮层内 Toast 100% 可见；零 Top Layer 截断。 |
| **Phase 1** | **四段坐标系与 `playfieldBottomReservePx` 防遮挡引擎** | 1. 新增 `src/utils/playfield_safe_area.js` 实测并缓存 Band 4 预留高度；<br>2. 废除 `body.regrind-mobile` 外部 48px 缩框条并入 `36px` 顶栏，顶栏显性呈现局内碎片并暴露 `getRunFragmentPouchRect()`；<br>3. `sys_resize()` / `calcCombatLauncherBase()` / `defeatLineY` / `render_getGatheringCatcherLayout()` / `ShowcaseCombatSandbox` / `TrainingGround` 全量消费 `playfieldBottomReservePx`（对齐 `01` 精确常量表）；修复试炼场瞄准事件分发与 `spawnX >= combatGridLeftX`；<br>4. 取消 `#combat-marble-dock` 负偏移 `.cmd-topbar`，底栏锁死 `96px/108px` 并与右侧 `drawSkillPanel` 齐平；清退 `emplacement.js` 侧翼重复 `shotGauge` /「下一发」。 | **新增 G9 自动化几何门禁全绿**：`375×667`、`390×844`、`1280×720` 下 `cannonRect.bottom <= dockRect.top - 8`、`defeatLineY <= dockRect.top - 70`、`catcherChipBottom <= dockTop - 8` 全部零遮挡。 |
| **Phase 2** | **L0–L3 前端原子组件库落地 + 技能升级瘦身 + 铁砧锻造接入** | 1. 建立 `src/ui/kit/`（`icon_registry.js` 补齐 8 个 v13 技能字形/16 遗物/12 未映射 Emoji + L2 原语 + L3 复合组件），统一 `AlchRuneTile` 彻底去 `"L1"`；<br>2. 统一 `Combat3OrbDock`（战斗/试车/研磨同源）、`UnifiedBulletCard` + `openBulletAnatomyModal`（清退 `.px-ammo-card` / `#emplacement-inspection` / `#skill-editor-overlay` / `dialog.workshop-trial` 等 8 冗余整层与 5 废弃子块）、`SkillUpgradeSheet`（单卡减字 ≥77%）、`AlchemicalModalShell`；<br>3. 落地击杀显性 `RuneShardDrop` 贝塞尔飞入反馈 + `#rune-anvil-forge-overlay`（L4 `3350`）铁砧精准锤击打造系统（见 `04`）；<br>4. 清除 `plinko_fusion.css` 三层打架规则与 `workshop_flow.css` 青蓝科幻皮肤。 | 同类子弹卡与详情弹窗代码路径归 1；击杀掉晶飞入囊袋闭环跑通；铁砧锻造两阶段机制与概率分布单测 100% 通过；`G-KIT-1`~`G-KIT-6` 全绿；全站零多余圆角与 `blur()`。 |
| **Phase 3** | **全场景浮层与元界面质感逐页对齐** | 按 `02_overlay_flows_audit.md` 清单依次精修：`#phase-meta`、`#phase-relic`、`#run-shop`、`#normal-workshop-dispatch-overlay`、`#gacha-draw-overlay`、`#plinko-fusion-overlay`、`#ammo-vault-overlay`（含淬火）、`#phase-rune-launcher`、`#phase-truth-book`、`#phase-pause`、`#phase-gameover`、`#info-drawer` 及桌面宽屏双侧栏协调。 | 全站 13 个场景视觉质感 100% 统一为暗黑炼金像素美学，全部长说明收口至真理之书，无折行溢出。 |
| **Phase 4** | **自动化几何防遮挡门禁上线与实机回归** | 1. 落地 `tests/ui_spatial_guard.mjs`（Playwright 无头浏览器实跑 3 视口 × 4 玩法场景 + 核心浮层）；<br>2. 扩展 `tests/ui_adversarial_gate.mjs` 新增 G9/G10 门禁；<br>3. 产出 375×667 / 1280×720 全场景截图对照基线并归档。 | G1–G10 全自动门禁一键通过，CI/本地提交零回归。 |

---

### 5.2 新增自动化空间防遮挡与质感门禁规范（G9 & G10）

为彻底堵住「静态代码检查全绿、实机渲染却遮挡炮台」的验收漏洞，在现有 `tests/ui_adversarial_gate.mjs`（G1–G8）与 `tests/validate_mobile_ui_contracts.mjs` 之上，强制新增 **G9（运行时空间几何防遮挡门禁）** 与 **G10（全局质感与层叠一致性门禁）**。

#### 1. 运行时只读几何探针契约（供自动化测试读取 Canvas 内部机构坐标）
在 `Game` 实例（只读方法，零副作用）暴露 `game.debug_getSpatialBounds()`，将 Canvas 内部世界坐标统一投影为**视口 CSS 像素边界盒（与 `DOMRect` 同坐标系）**：

```js
// 返回结构规范（所有数值均为视口 CSS px，与 el.getBoundingClientRect() 直接可比）
{
    viewport: { width, height },
    stageRect: { left, top, right, bottom, width, height },
    topBarRect: { left, top, right, bottom, width, height },
    playfieldBottomReservePx: Number, // 逻辑预留高度
    combat: {                         // 仅 phase === 'combat' 填充
        defeatLineY: Number,          // 视口 CSS Y
        firstEnemyRowTopY: Number,    // 视口 CSS Y
        cannonRect: { left, top, right, bottom },     // 含底座外圈与铆钉完整包围盒
        barrelTipY: Number,           // 垂直朝上时炮口顶端 Y
        marbleDockRect: { left, top, right, bottom }, // #combat-marble-dock 真实视觉包围盒（含全部子元素）
        skillDockRect:  { left, top, right, bottom }, // 右侧像素技能板视口包围盒
    },
    gathering: {                      // 仅 phase === 'gathering' 填充
        pinboardBottomY: Number,
        catcherRailRect: { left, top, right, bottom },
        tiltDockRect:    { left, top, right, bottom } | null,
        workshopHudRect: { left, top, right, bottom } | null,
    },
    showcase: {                       // 仅 #bullet-showcase-overlay 打开时填充
        turretRect:  { left, top, right, bottom },
        dockRect:    { left, top, right, bottom },
        goBtnRect:   { left, top, right, bottom },
    },
}
```

#### 2. G9 运行时空间防遮挡硬断言表（Playwright 无头真机必跑）

> **强制测试视口矩阵**：
> - `M1`: **`375 × 667`**（iPhone SE 竖屏最苛刻基线，DPR=2）
> - `M2`: **`390 × 844`**（主流全面屏竖屏，DPR=3）
> - `D1`: **`1280 × 720`**（桌面宽屏居中舞台 + 双侧栏，DPR=1）

| 门禁编号 | 断言目标 | 数学硬不等式（`px`，零宽容） | 拦截的历史缺陷 |
|---|---|---|---|
| **G9-1** | 战斗黄铜炮台永不被底栏遮挡 | `cannonRect.bottom <= marbleDockRect.top - 8` **且** `cannonRect.top >= topBarRect.bottom + 8` | 拦截 Ver 14.0 `#combat-marble-dock` 压盖炮座 |
| **G9-2** | 警戒防线永不被底栏或负偏移顶唇侵占 | `defeatLineY <= marbleDockRect.top - 70` **且** `defeatLineY <= skillDockRect.top - 70` | 拦截 `.cmd-topbar { top: -22px }` 与缩框放大器压盖防线及「下一发」 |
| **G9-3** | 战斗底部左右两区零重叠且底齐平 | `marbleDockRect.right <= skillDockRect.left - 2` **且** `Math.abs(marbleDockRect.top - skillDockRect.top) <= 4` **且** `marbleDockRect.bottom <= stageRect.bottom` | 拦截左右两区错位或横向挤压碰撞 |
| **G9-4** | 首行敌人永不被顶栏遮挡 | `firstEnemyRowTopY >= topBarRect.bottom + 6` | 拦截窄高屏顶栏切头 |
| **G9-5** | 研磨接球轨与钉盘永不被倾台条遮挡 | 当 `tiltDockRect` 可见：`catcherRailRect.bottom <= tiltDockRect.top - 8` **且** `pinboardBottomY <= catcherRailRect.top - 4` | 拦截落球接球槽沉入底部倾台条 |
| **G9-6** | 试车台炮台与 3 弹卡/主 CTA 零遮挡 | `turretRect.bottom <= dockRect.top - 8` **且** `goBtnRect.height >= 48` **且** `goBtnRect.bottom <= viewport.height` | 拦截硬编码 `0.70` 在矮屏下炮台沉底或 CTA 裁切 |
| **G9-7** | 全站所有可见交互控件零裁切、零越界、零兄弟重叠 | 对任意可见可交互节点 `a`：`a.left >= -0.5 && a.right <= viewport.width + 0.5 && a.top >= -0.5 && a.bottom <= viewport.height + 0.5`；同层非包含关系兄弟按钮 `rectOverlapArea(a, b) === 0`；无非预期 `documentElement.scrollWidth > viewport.width` | 拦截按钮裁半、文本换行顶飞、右侧溢出 |
| **G9-8** | 触控最小面积门禁 | 常规可点控件 `height >= 44 || (width * height >= 44 * 36)`（微角标 `详` 需在所属大卡热区之上防误触）；所有弹窗主 CTA `height >= 48` | 拦截小屏手指点不准 |

#### 3. G10 统一质感、星条净光与层叠单调性门禁（静态 + 运行时双校验）

| 门禁编号 | 校验维度 | 硬断言条件 |
|---|---|---|
| **G10-1** | **像素硬直角与零模糊** | `html.art-pixel` 下，除圆球/圆点白名单外，所有浮层外壳、卡片、按钮、徽章的 `getComputedStyle(el).borderRadius === '0px'` 且 `backdropFilter === 'none'`。 |
| **G10-2** | **五角星零灰边 & 符文零 `"L1"` 贴字** | 静态扫描 `src/` 不含 `stroke="#7b8ba3"`、`strokeStyle = '#8091a8'` 与 `RuneLoot` 的 `"L1"` 文本绘制；运行时所有 `.vbc-star-bar-svg polygon` 的 `stroke` 计算值为 `none`；对齐 `03` 门禁 `G-KIT-1`~`G-KIT-6`。 |
| **G10-3** | **WCAG 2.1 AAA 与禁用态实底全覆盖** | 将现有 G4 相对亮度对比度扫描扩展覆盖 `#combat-marble-dock`、`.vbc-anatomy-sheet`、`#phase-pause`、`#phase-shop`、`#workshop-hud`、`#rune-anvil-forge-overlay`；任何 `:disabled`/`[aria-disabled="true"]`/`.is-disabled` 控件 `opacity >= 0.85`（标准 `1`），且所有文本对比度 `>= 7.00:1`。 |
| **G10-4** | **Z-Index L0–L9 严格单调与无 Top-Layer 截断** | 运行时采集计算 `zIndex` 并验证：`z(crt=9000) > z(toast=7500) > z(truthBookOverlay=6100) > z(bulletAnatomy=5100) > z(pause=4100) > z(anvilForge=3350 / overlays=3100..3650) > z(drawer=2100) > z(topBar=150) > z(combatDock=42) > z(canvas=1)`；全站零 `<dialog>.showModal()` 调用；并实测「在 `#bullet-anatomy-overlay` 内点击 `📖 图鉴`」后 `document.elementFromPoint(cx, cy)` 命中 `#phase-truth-book` 内部节点。 |
| **G10-5** | **唯一组件、色盘同源与试炼场/铁砧基础健康** | 静态断言 `src/config.js`（`META_SHOP_CONFIG`）、`src/pixel/icons.js`、`src/pixel/art_registry.js`、`src/render/composite_ammo_visuals.js`、`src/ui/bullet_card.js` 对 10 大属性主色 100% 一致；不再存在 `.px-ammo-card` 独立渲染或 `#emplacement-inspection` 引用；试炼场 `spawnX >= combatGridLeftX` 且画布可拖拽瞄准；铁砧锻造台符合 `04` 10 项门禁。 |

#### 4. 自动化门禁脚本落地方案（Phase 4 实施参考）

```js
// tests/ui_spatial_guard.mjs 核心断言结构示例（Playwright + 本地静态服）
const VIEWPORTS = [
    { name: 'mobile-se',  width: 375,  height: 667,  deviceScaleFactor: 2 },
    { name: 'mobile-std', width: 390,  height: 844,  deviceScaleFactor: 3 },
    { name: 'desktop',    width: 1280, height: 720,  deviceScaleFactor: 1 },
];

for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    // 1. 进入战斗场景，读取 Canvas + DOM 统一视口边界盒
    const m = await page.evaluate(() => window.game.debug_getSpatialBounds());
    assert(m.combat.cannonRect.bottom <= m.combat.marbleDockRect.top - 8,
        `[G9-1][${vp.name}] 炮台底边(${m.combat.cannonRect.bottom}) 侵入底栏顶边(${m.combat.marbleDockRect.top})`);
    assert(m.combat.defeatLineY <= m.combat.marbleDockRect.top - 70,
        `[G9-2][${vp.name}] 警戒防线(${m.combat.defeatLineY}) 距底栏不足 70px`);
    assert(m.combat.marbleDockRect.right <= m.combat.skillDockRect.left - 2,
        `[G9-3][${vp.name}] 左侧弹珠坞与右侧技能面板重叠`);

    // 2. 长按槽 0 380ms 唤起标准解剖卡，再点 📖 验证 TruthBook 严格置顶可交互
    await longPressElement(page, '[data-cmd-slot="0"]', 420);
    await page.waitForSelector('#bullet-anatomy-overlay');
    await page.click('[data-anatomy-open-book]');
    const topHitIsTruthBook = await page.evaluate(() => {
        const tb = document.getElementById('phase-truth-book');
        const r = tb.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return tb.contains(hit);
    });
    assert(topHitIsTruthBook, `[G10-4][${vp.name}] 从解剖卡打开真理之书后被下层遮挡`);
}
```

---

## 附录 A：宪章速查红线（评审与 CR 必核 10 条）

1. **禁止未测高度直接放炮台**：一切 Canvas 机构坐标必须消费 `playfieldBottomReservePx`，满足 `cannonRect.bottom <= dockRect.top - 8`。
2. **禁止负 `top` 溢出唇**：底栏所有子控件必须在自身 `getBoundingClientRect()` 边界内老实排布。
3. **禁止球体自转带偏外高光**：`rollAngle` 只作用于 `clip()` 内核心纹样，左上高光与右下投影锁死世界坐标系。
4. **禁止跨文件私造属性色**：10 大属性与 8 大超凡色值仅从唯一语义色盘表派生，明黄 `#facc15` 专归闪电。
5. **禁止像素模式下圆角与毛玻璃**：白名单球体外全员 `border-radius: 0`、零 `backdrop-filter: blur()`。
6. **禁止五角星出现任何灰边，禁止在掉落符文/图标上贴 `"L1"` 字样**：星条采用内凹暗影槽 + 净光纯色填充；符文等级改由 4 档品阶边框 + 底部 1/2/3 颗宝石光点表达。
7. **禁止禁用态降透明或弱对比灰字**：全站禁用按钮 `opacity: 1` + 虚线实底 + 对比度 ≥ 7.0:1；禁 `#606b79`/`#64748b`/`#94a3b8` 做可读字。
8. **禁止再造缩水详情小窗、第 N 套子弹卡或密密麻麻文字墙**：长按 `380ms`/PC 右键统一开 `openBulletAnatomyModal`，卡片统一 L0–L3 原子组件库（技能升级单卡减字 ≥77%）。
9. **禁止野值 Z-Index 与 `<dialog>.showModal()` Top Layer**：所有层严格取自 L0–L9 阶梯，确保 `CRT(9000) > Toast(7500) > TruthBookOverlay(6100) > BulletAnatomy(5100) > Pause(4100) > AnvilForge(3350)/Overlays(3100..3650) > Drawer(2100) > TopBar(150) > Dock(42) > Canvas(1)`。
10. **禁止跳过 G3 与 G9**：任何新浮层必须阻断 6 大指针冒泡事件，任何玩法布局改动必须通过 3 视口 G9 几何防遮挡断言。
