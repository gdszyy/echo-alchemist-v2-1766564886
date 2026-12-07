# Ver 15.1 移动端事故根因复盘与防回归 QA 门禁协议

> 编撰：Ver 15.2 复盘 Swarm（`retro-css-ios` / `retro-legacy-state` / `retro-qa-gate`）  
> 适用范围：`D:\_project\echo-alchemist-v2-1766564886` 后续全部版本迭代（Ver 15.2+）

---

## 一、为什么这轮会集中漏出这么多致命问题？（五大验收盲区）

1. **核心组件单测高度依赖 Mock DOM / Spy Canvas，脱离真实排版引擎**
   - `validate_v151_diegetic_cannon.mjs`、`validate_v151_workshop_scenes.mjs`、`validate_v151_transcendent_codex.mjs` 使用固定桩 `MockElement`（返回固定尺寸 `{width: 375, height: 667}`）与 `Proxy` Canvas，无法感知 CSS Flex 压缩、`border-width` 挤压或真实双球叠画。
2. **CSS 静态审计只做字面选择器相等匹配，无视特异性 `(a,b,c)` 与占位隐藏**
   - 旧门禁未计算 `html.art-pixel.px-kit-ready ...`（`(1,6,2)`）对业务选择器（如 `.is-grid-4` `(1,3,1)`、`.truth-category-btn.active` `(1,2,0)`）的特异性碾压，也未扫描 `.marble-preview-hidden` 仅有 `opacity: 0` 却仍占 `flex: 1` 的隐形占位问题。
3. **缓存戳校验只用无 `/g` 单次正则，放行了过期 CSS**
   - 旧检查只核对了 `index.html` 的第一条 `tokens.css?v=20261208-v151`，漏掉了仍挂着 `?v=20261204-arcade-workshop` 或完全没有 `?v=` 的样式表，导致线上真机混合命中旧缓存与新 CSS。
4. **浏览器验收只看少数几屏、只看 Chromium、缺少几何最小高与零重叠断言**
   - 此前回归脚本未覆盖工坊大厅 2×2、子弹替换 `#phase-selection`、真理之书分类目录/详情全状态、研磨特殊槽分布、换弹瞬间炮膛，且未对每个可见文字节点断言 `clientHeight >= 12` 与 `scrollHeight <= clientHeight + 2`。
5. **新旧双轨替换未做互斥门控与状态全链路验证**
   - 新炮台 `drawBreechWindowAndLcd` 上线后，旧 `drawReloadTransfer` / `drawFeed` / 顶栏 `进商店` 仅靠局部条件半掩，未受唯一开关关闭；`unlockedSlots` / `skill_point` 也在多个子系统之间各自静默剥离或回合锁死。

---

## 二、十大真实 Bug 精确根因链与 Ver 15.2 修复对照

| 类别 | 现象 | 精确根因（文件与机制） | Ver 15.2 修复方案 |
|---|---|---|---|
| **CSS/WebKit** | 真理之书条目卡片文字上下被截成 4.5px | `<button class="flex flex-col">` + `.truncate`（`overflow: hidden` 重置 `min-height` 为 `0`）+ `calc(3 * var(--px))` 九宫格边框在 iOS WebKit 上压扁子文本 | `systems.js` 用内层 `<span class="truth-card-stack">` 承载纵排，移除 `.truncate`；`plinko_fusion.css` 显式设 `display: block; border-image: none; overflow: visible;` |
| **CSS/特异性** | 真理之书激活分类胶囊黑字黑底 | `pixel_theme.css` `(1,6,2)` 与 `pixel_training.css` 抹掉了 `plinko_fusion.css` `(1,2,0)` 的金色背景，但黑字 `color: #07060c !important` 保留下来 | 从 `pixel_training.css` 移除真理之书类，在 `plinko_fusion.css` 补全 `(1,6,1)` 护盾与配对前景色 |
| **CSS/特异性** | 工坊大厅 2×2 四席位移动端竖压成 18px 窄条 | `px-kit-ready button.awh-card` 护盾 `(1,6,2)` 带 `flex-direction: row`，碾压 `.is-grid-4 button.awh-card` `(1,3,1)` 的 `column` | 护盾只管皮肤不管布局，显式以 `(1,6,2)+` 为 `.is-grid-4` 锁定 `flex-direction: column !important` 与画框 `min-height: 78px !important` |
| **Flex 占位** | 子弹替换 `#phase-selection` 第二排卡片腰斩 | `.marble-preview-hidden` 只有 `opacity: 0` 仍占 `flex: 1` 下半屏空白，且 `.marble-grid` 被锁 `max-height: 46%` | `.marble-preview-hidden` 强制 `display: none !important`；`is-replace-ammo` 下释放 `.marble-grid` 撑满全高 |
| **缓存撕裂** | 真机刷新后部分页面仍套旧样式 | `index.html` 多条 CSS 仍为 `v=20261204-arcade-workshop` 或无 `?v=` | 全站 CSS 与 `sw.js` 同步升级至唯一 `?v=20261208-v152` 并纳入静态门禁 |
| **新旧叠画** | 机械炮台换弹双弹珠重叠 + 导轨错位 | `launcher_render.js` 未门控 `drawReloadTransfer`、`emplacement.js` 未门控 `drawFeed`，且双轨落脚点过窄 | 严格门控旧版 `drawReloadTransfer` / `drawFeed` 仅在 `_legacyCanvasEmplacement === true` 时生效；导轨拓宽对齐左右备弹槽 |
| **旧入口残留** | 战斗顶栏仍可点 `进商店` | `hud_combat.js` `drawShopControl` 在特定状态仍绘制可点黄铜按钮 | `const drawShopControl = false;` 彻底拔除顶栏商店入口，统一归口工坊大厅第 4 席位 |
| **状态剥离** | 特殊槽永远只有左下角连射槽，已购槽不刷 | `skill_point` 在 4 处被静默过滤，`slotCount=1`，`filterAllowedSpecialSlots` 锁死已购槽，选点窄且无最小间距 | 默认解锁 `['multicast', 'skill_point']` + `slotCount=2`；严禁拦截已拥有槽；全盘 `18%~86%` 高度 + `50px` 最小间距打散，新购槽下轮必现 |
| **WebAudio** | Chrome 控制台 `NotSupportedError` | `stem_bgm_player.js` 在 `setValueCurveAtTime` 活跃窗内裸调 `setTargetAtTime` | 封装 `safeSetTarget` 先 `cancelAndHoldAtTime`/`cancelScheduledValues` 再设置目标值 |
| **图鉴体验** | 演示弹贴脸发射 + 大段复杂纯文字无配色 | `demoGame` 发射 Y=`240` 速度 `15`，且无步骤轮播；超凡文本在正文和详情卡重复两遍 | 虚拟沙盘扩展为 `360×430`，炮座沉底至 `y=388`、限速 `8.5`；新增 `truth_book_formatter.js` 序号换行+伤害色标；15 项超凡全部配 `1/2/3` 多效果轮播 |

---

## 三、十二条工程防回归铁律（后续发版强制遵守）

### （A）移动端 CSS 与 iOS WebKit 六大铁律
1. **禁止 `<button>` 直接挂 `flex-col`，纵向文本子项禁用 `.truncate`**：内部须包 `<span class="*-stack">` 承载 Flex 列布局，文本子节点 `flex: 0 0 auto; overflow: visible;`。
2. **全局 `px-kit-ready` 覆盖必须同级护盾（`≥(1,6,2)`）或入排除白名单**：任何自定义按钮必须配对 `border-image: none !important;` 或写入全局 `:not(:is(...))`。
3. **禁止跨模块 `:is(...)` 夹带选择器，前景色与背景色成对声明**：`.active` 变更 `background` 时同规则必须同时指定 `color` 与 `border-image: none !important`。
4. **Flex 隐藏态必须 `display: none !important`**，同级配比 `max-height` 须通过容器态或 `:has(.*-hidden)` 自动释放。
5. **窄屏 Grid 纵构图卡片锁定信息区 `flex: 0 0 auto` 与画框 `min-height`**，杜绝宽列挤压与竖条塌陷。
6. **全站所有本地 CSS/JS `?v=` 缓存戳与 `sw.js` `CACHE_VERSION` 全局单调一致**（禁用无 `/g` 单次校验）。

### （B）新旧替换与状态单源六大铁律
7. **旧渲染单向门控**：新 UI/Canvas 接管后，旧绘制函数（`drawReloadTransfer` / `drawFeed` 等）必须受显式开关门控或直接删除。
8. **几何锚点跨层同源**：Canvas 构件落脚点必须复用 `getCombatPlayfieldMetrics()`，禁止手写孤立魔法倍率。
9. **废弃入口全链路拔除**：入口迁移后必须关闭旧绘制、文案与热区，不可依赖隐式布尔遮盖。
10. **核心状态单源与禁静默剥离**：`unlockedSlots`、`slotCount` 等核心字段在构造、重置、读档、商店四处基线一致，禁止下游静默 `filter`。
11. **WebAudio 曲线调度互斥**：含 `setValueCurveAtTime` 的 `AudioParam` 一律走 `safeSetTarget` 先取消旧曲线再调度。
12. **沙盘留白与图文单源**：演示沙盘保证足额飞行跑道与可读初速；详情卡已结构化渲染的内容禁止在导语区整段重复堆砌。

---

## 四、发布前强制移动端 10 屏 `390×844` QA 验收矩阵

每次上线 Railway 前，必须以真机口径（`390×844`，`hasTouch: true`，禁 `page.evaluate` 作弊）逐一核验以下 10 屏并人工/视觉 inspect 截图：
1. **工坊大厅 `#phase-meta`**（含 4 席位 2×2 网格：每张卡上画框+下信息饱满，无 18px 竖条）。
2. **遗物选择 `#phase-relic`**（3 卡与确认按钮均在视口底边内）。
3. **研磨钉盘 `#phase-gathering`**（可见 `multicast` + `skill_point` 等多枚随机打散特殊槽，非左下角堆叠）。
4. **炼金分馏仪 `#gacha-draw-overlay`**（闸门、出货口、按钮零裁切）。
5. **子弹替换 `#phase-selection`**（两排子弹卡完整显示，无第二排腰斩，无巨型空白占位）。
6. **战斗常态 `#phase-combat`**（顶栏无 `进商店`，机械炮台单球居中，Twin-Rail 对齐左右备弹槽，底部技能区零遮挡）。
7. **战斗换弹瞬间 `#phase-combat`（点击备弹槽后）**（单球沿导轨弧线进膛，无双球重叠）。
8. **敌人/伤害抽屉 `#info-drawer`**（贴底不裁切，标签不换行）。
9. **真理之书目录与详情 `#phase-truth-book`**（分类胶囊高对比、卡片文字完整无截断、序号染色规则、炮座远距发射与 `①/②/③` 轮播切换）。
10. **倍率熔炉 `#plinko-fusion-overlay` & 结算 `#phase-gameover`**（Fever 条、倾台控件与结算头底实底固定、零整页溢出）。

**全量硬红线**：全程 `console.error === 0`、`pageerror === 0`、HTTP `>=400 === 0`、`documentElement.scrollHeight <= clientHeight`。
