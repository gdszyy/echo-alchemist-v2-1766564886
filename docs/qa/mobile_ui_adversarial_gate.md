# Echo Alchemist — 移动端 UI 设计规范与对抗验收底线（Adversarial UI QA Gate）

> **适用范围**：每次新增、重构或微调 UI、弹窗、HUD、弹珠台/钉盘交互及 3D 视效后，**发布生产前必须全项通过本底线**。
> **基准视口**：移动端竖屏 `390×844`（`dpr=2/3`），普通 20 回合标准局（忽略教程局）。

---

## 一、8 道强制对抗验收门禁（Hard Gates）

| 门禁 | 底线标准（必须满足） | 对抗测试方法（故意找茬怎么测） |
|---|---|---|
| **G1 · 沉浸式像素主体零遮挡** | 战斗阶段底部**黄铜像素炮台、斜置供弹轨、弹膛、符文盘、右下 2×2 像素技能区** 100% 可见；严禁使用不透明 DOM 底栏覆盖炮台，严禁在首行敌人上方或战场左右侧悬浮 DOM 信息条/按钮。 | 在 `390×844` 实机进入 R1/R2 战斗，断言 `#mobile-combat-dock` / `#mobile-chapter-intel` / `#mobile-damage-stats-btn` 均不可见，目视核验顶栏以下首行敌人完整无遮挡、底部黄铜炮台完整可见。 |
| **G2 · 抽屉与浮层安全锚定** | 所有底部抽屉（如 `#info-drawer`）展开时**必须贴底**（`bottom === gameContainer.bottom`，高度 `<= 50vh`），严禁悬空居中截断战场与底栏；头部指标（如 `第 X 回合` 与 `秒伤 0`）必须单行横排（`whitespace-nowrap`），禁止竖排折行。 | 点击顶栏 `[data-hotspot="stats"]` 打开 `#info-drawer`，测量 `boundingBox.bottom` 与画布底缘误差 `<= 2px`，核验「第 1 回合」与「秒伤 0」的 `y` 高度一致且无换列。 |
| **G3 · 输入隔离与零幽灵穿透** | 任何弹窗/遮罩（技能图鉴、子弹解剖、倍率熔炉、工坊调度、遗物选择）必须阻断 `pointerdown/pointerup/mousedown/mouseup/touchstart/touchend/click` 向 `window` 冒泡，关闭时至少屏蔽 `80ms` 幽灵点击，防止触发全局 `window.mouseup` 误选底层敌人或顶栏热区。 | 故意在首行敌人或顶栏按钮正上方点击弹窗 `✕` 关闭按钮，等待 `250ms` 后断言底层 `#info-drawer`、炮台发射、顶栏按钮**均未被误触发**。 |
| **G4 · 像素主题 CSS 优先级防线** | `pixel_theme.css` 含高优先级通用按钮规则 `html.art-pixel.px-kit-ready button:not(.px-hotspot):not(.tab-btn):not(.relic-card)` `(0,5,2)`。自定义彩底 CTA（如琥珀主按钮、倾台控制条、切换按钮）必须匹配 `>= (0,5,2)` 优先级并显式声明 `border-image: none !important; background-image: none !important;`。 | 在像素主题完全加载后检查每个弹窗主按钮的计算背景色与对比度，确认无意外发黑/无边框图片错位。 |
| **G5 · 画布与 DOM 精灵完整性** | 严禁对 `OffscreenCanvas` 直接调用 `.toDataURL()`（必须通过 `getAmmoTokenCanvas()` 或离屏 `HTMLCanvasElement` 转换）；所有可见 `<img>` 必须满足 `src` 非空（`data:image/` 或 HTTP 200）且 `complete && naturalWidth > 0`。 | 遍历当前浮层内全部可见 `<img>`，断言 **0 破图**（无空 `src`、无 `naturalWidth === 0`）。 |
| **G6 · 像素字形与数值可读性** | 1) 敌人血量整数不显示小数，活体残血最多保留 **1 位小数**，整数用 `5x7` 粗描边全不透明，小数位用原生 1:1 `3x5` 无粗框小字号 + 半透明（`alpha ≈ 0.50–0.56`），**严禁**对 `3x5` 位图做 `< 1.0` 的最近邻缩放（会抹除笔画）。<br>2) 掉落中的属性弹珠严禁贴汉字，必须以原生元素球体 + 像素纹章区分。 | 制造自然残血（如 `0.4` / `0.6` / `1.9`）截屏核对小数位清晰可见且小于整数字号；进入倍率熔炉核验所有掉落珠零汉字。 |
| **G7 · 3D 倾斜操控与交互安全** | 钉盘与倍率弹珠台的 3D 透视倾斜（`perspective` + `rotateY/X/Z`）必须：<br>1) 同时支持 **真机陀螺仪**（含 iOS 13+ 显式授权按钮）与 **触控/拖拽水平仪 + 键盘 `A/D`/`←→`** 降级操控；<br>2) 倾斜角有柔和上限（如 `±14°~15°`），离开钉盘/熔炉或进入战斗/弹窗时自动归零 `0deg`，不破坏指针命中、不裁切子元素。 | 分别拖动钉盘倾台滑条与倍率熔炉 3D 倾台滑条向左/右极值，断言 CSS `transform` 实时产生 `rotateY` 3D 倾角、光面反光位移、弹珠物理偏转明显，松手后平滑回中，切回战斗画布倾角严格归零。 |
| **G8 · 零报错与全链路闭环** | 全程控制台 `console.error` = **0**，未捕获异常 = **0**，失败网络请求（HTTP `>= 400` 或 `status === 0`）= **0**；完整走通 `首页 → R1 研磨钉盘（含倾台） → R1 战斗（含抽屉/技能图鉴/解剖） → R2 调度 → 倍率熔炉（含选弹/3D倾台/三段演出） → R2 战斗`。 | 每次发布生产后使用移动端 `390×844` 浏览器实机跑通全链路并人工审阅真实截屏。 |

---

## 二、自动化静态 + 逻辑门禁命令

每次提交前必须执行：

```bash
node tests/ui_adversarial_gate.mjs
node tests/diegetic_reload_state.mjs
node tests/meta_upgrade_levels.mjs
```

> 若任一项失败，禁止部署生产，必须先修复对应根因并复跑全绿。
