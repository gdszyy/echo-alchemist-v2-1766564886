---
id: "PI-016"
version: "v1.0"
last_updated: "2026-12-07"
author: "Ver 11.1 Baseline Consolidation"
related_modules: ["plinko_fusion", "ui/plinko_fusion_ui", "ui/gacha_ceremony", "ui/bullet_showcase", "combat/ammo_vault", "combat/trajectory_guard", "render/composite_ammo_visuals", "pixel/dom_cards", "styles/pixel_theme", "sw.js"]
status: "active"
---

# PI-016: Ver 10–11 纯 2D 物理机台、复合渲染与移动端 UI 防坑指南

## 流程概述

汇总 Ver 10.0 至 Ver 11.1 在移动端 `375×667` 适配、纯 2D 刚体物理倍率熔炉与摇奖机、10 属性复合渲染、像素主题 CSS 优先级与 Service Worker 缓存刷新中沉淀的 7 个高频防坑点，避免后续迭代复发。

## 核心防坑指南

### 坑 1: 切勿对 `OffscreenCanvas` 直接调用 `.toDataURL()`
- **现象**：在 DOM 弹窗（如倍率熔炉、子弹替换卡）里拿 `ammoSprite()` 直接 `.toDataURL()` 抛出 `TypeError: sprite.toDataURL is not a function`，导致整页图片破图。
- **根因**：`ammoSprite()` 底层可能返回 `OffscreenCanvas`（没有 `.toDataURL()`）。
- **正确做法**：统一通过 `getAmmoTokenCanvas(recipe, size)`（`src/pixel/ammo_token.js`）返回标准 `HTMLCanvasElement` 后再调用 `.toDataURL()`。

### 坑 2: `pixel_theme.css` 的 `(0,5,2)` 通用按钮高优先级护盾
- **现象**：新增自定义彩底 CTA 按钮或「钉盘商店」高亮按钮，在像素模式下莫名变成暗灰/像素九宫格边框错位。
- **根因**：`src/styles/pixel_theme.css:180` 存在 `html.art-pixel.px-kit-ready button:not(.px-hotspot):not(.tab-btn):not(.relic-card)`（权重 `(0,5,2)`）。
- **正确做法**：所有自定义样式按钮必须使用权重 `>= (0,5,2)` 的选择器，并显式声明 `border-image: none !important; background-image: none !important;`。

### 坑 3: `drawCompositeAmmo(ctx, recipe, opts)` 是 3 参签名
- **现象**：按传统 `draw(ctx, recipe, x, y, r, opts)` 传 6 个参数调用 `drawCompositeAmmo`，会导致坐标/半径全部落入默认值 `0` 而画面空白。
- **正确做法**：严格传 3 参对象：`drawCompositeAmmo(ctx, recipe, { x, y, radius, angle, time, animated })`。

### 坑 4: 覆盖页顶部大块空白（`.ui-overlay` 72px + `regrind-toolbar` `visibility: hidden`）
- **现象**：遗物、替换、商店、暂停等覆盖页顶部出现 48px–120px 黑色空带，在 `375×667` 上直接把下方卡片挤截断。
- **根因**：`index.html` 中 `.ui-overlay` 保留了历史非像素顶栏的 `padding-top: max(72px, ...)`，且 `body:has(...) .regrind-toolbar` 仅用 `visibility: hidden` 仍占据 `48px` 高度。
- **正确做法**：像素模式下非战斗覆盖页 `padding-top` 收紧为 `max(8px, env(safe-area-inset-top))`，打开全屏覆盖页时对 `.regrind-toolbar` 使用 `display: none !important` 并清零 `--regrind-toolbar-height: 0px`。

### 坑 5: `#info-drawer` 窄屏层级过低与「秒伤 0」竖排折行
- **现象**：战斗中打开伤害抽屉，被底部操作区压住/露字，且 `375px` 宽下 `秒伤 0` 竖排成三行（`秒\n伤\n0`）。
- **正确做法**：`#info-drawer:not(.translate-y-full)` 采用 `position: fixed; bottom: 0; z-index: 9600 !important`，4 个标签页 `11px` 单行等分，伤害导航箭头按钮覆写像素默认 `44px` 高度为 `30×30`，`.damage-dps-pill` 强制 `white-space: nowrap; writing-mode: horizontal-tb`。

### 坑 6: 倍率机与摇奖机严禁退化为预设脚本动画
- **现象**：用定时器 + 固定插值播动画会让玩家一眼察觉「结果与物理无关」。
- **正确做法**：`plinko_fusion_ui.js`（`stepPhysicsBall`）与 `gacha_ceremony.js`（`stepGachaPhysics`）必须由真实 2D 刚体碰撞决定结果，且「瞬间结算 / 跳过」必须同步步进同一物理引擎；摇奖机物理出舱的 3 枚结果须在 `onComplete(physicallyDrawn)` 中实时写回工坊手牌。

### 坑 7: Service Worker HTTP 盘缓存导致线上玩家停留在旧版 UI
- **现象**：Railway 已发布新版，用户刷新仍看到旧版章节浮空条或两位小数血量。
- **正确做法**：每次发版同步 bump `index.html` `?v=` 与 `sw.js` `CACHE_VERSION`（由 `tests/ui_adversarial_gate.mjs` G8 自动校验），且 `sw.js` 的 `networkFirst` 必须传 `fetch(request, { cache: 'no-store' })`。

## 版本变更日志

| 版本 | 日期 | 变更内容 | 作者 |
| :--- | :--- | :--- | :--- |
| v1.0 | 2026-12-07 | 沉淀 Ver 10.0–11.1 物理机台、复合渲染、移动端 UI 与 SW 缓存 7 大防坑点 | Ver 11.1 Baseline Consolidation |
