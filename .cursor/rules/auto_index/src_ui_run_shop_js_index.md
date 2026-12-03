# src\ui\run_shop.js 函数索引

> 自动生成于 2026-12-04 | 总行数: 855 | 函数数: 24 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| takeRandom | function | `takeRandom(pool)` |  |
| takeRandomByTag | function | `takeRandomByTag(pool, tag)` |  |
| countAffordable | function | `countAffordable(items, fragments)` |  |
| isStarterBoostVisit | function | `isStarterBoostVisit(game)` |  |
| createStarterBoostItem | function | `createStarterBoostItem()` |  |
| getMarblePackContext | function | `getMarblePackContext(game)` |  |
| createMixedMarblePackItem | function | `createMixedMarblePackItem()` |  |
| generateInventory | function | `generateInventory(game, count)` |  |
| generateInventoryForCurrentVisit | function | `generateInventoryForCurrentVisit(game, count)` |  |
| getRunShopVisitKey | function | `getRunShopVisitKey(game)` |  |
| ensureInventoryForCurrentVisit | function | `ensureInventoryForCurrentVisit(game, count)` |  |
| getDialogFocusable | function | `getDialogFocusable(container)` |  |
| isVisibleFocusTarget | function | `isVisibleFocusTarget(target)` |  |
| resolveOverlayCloseFocusTarget | function | `resolveOverlayCloseFocusTarget(target)` |  |
| restoreFocusAfterOverlayClose | function | `restoreFocusAfterOverlayClose(game, target)` |  |
| trapDialogFocus | function | `trapDialogFocus(event, container, onEscape)` |  |
| ui_showRunShop | method | `ui_showRunShop(onClose, options = {})` |  |
| ui_offerRunShop | method | `ui_offerRunShop(onClose, reason = 'interval')` |  |
| ui_hasAffordableRunShopItem | method | `ui_hasAffordableRunShopItem()` |  |
| ui_hideRunShop | method | `ui_hideRunShop(options = {})` |  |
| ui_renderRunShop | method | `ui_renderRunShop()` |  |
| _ui_buyRunShopResource | method | `_ui_buyRunShopResource(item, index, inventory)` |  |
| ui_buyRunShopItem | method | `ui_buyRunShopItem(itemRef, sessionId = null)` |  |
| ui_updateRunShopScheduleUI | method | `ui_updateRunShopScheduleUI()` |  |
