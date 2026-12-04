# src\ui\shop.js 函数索引

> 自动生成于 2026-12-04 | 总行数: 1090 | 函数数: 22 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| firstShotChargeDescription | function | `firstShotChargeDescription(upgrade, level)` |  |
| _scoreRecipeStrength | function | `_scoreRecipeStrength(r)` |  |
| _doubleRecipeAttrs | function | `_doubleRecipeAttrs(r)` |  |
| recipe_countAttributeKinds | function | `recipe_countAttributeKinds(r)` |  |
| _isCoarsePointerInput | function | `_isCoarsePointerInput()` |  |
| _getDialogFocusable | function | `_getDialogFocusable(container)` |  |
| _trapDialogFocus | function | `_trapDialogFocus(event, container, onEscape)` |  |
| _isVisibleFocusTarget | function | `_isVisibleFocusTarget(target)` |  |
| _resolveOverlayCloseFocusTarget | function | `_resolveOverlayCloseFocusTarget(target)` |  |
| _restoreFocusAfterOverlayClose | function | `_restoreFocusAfterOverlayClose(game, target)` |  |
| _grantRelicResourcePack | function | `_grantRelicResourcePack(game)` |  |
| ui_showRelicSelection | method | `ui_showRelicSelection(options = {})` |  |
| renderRelicPreview | function | `renderRelicPreview(relic, cardEl)` |  |
| ui_rerollRelicSelection | method | `ui_rerollRelicSelection()` |  |
| ui_selectRelic | method | `ui_selectRelic(relic, options = {})` |  |
| ui_resumeRelicReturnState | method | `ui_resumeRelicReturnState(returnState = {}, options = {})` |  |
| ui_skipRelic | method | `ui_skipRelic(options = {})` |  |
| ui_closeRelicSelection | method | `ui_closeRelicSelection(options = {})` |  |
| ui_renderShop | method | `ui_renderShop(options = {})` |  |
| renderShopPreview | function | `renderShopPreview(upgrade, state, cardEl)` |  |
| selectPreview | function | `selectPreview()` |  |
| _grantRunesByRarity | method | `_grantRunesByRarity(rarity, count)` |  |

## 其他 @section 标记

| 节点标记 | 说明 |
|----------|------|
| `@section:shop_resource_summary` | 刷新商店资源摘要 |
| `@section:shop_category_navigation` | 渲染分类与预览 |
| `@section:shop_upgrade_cards` | 渲染升级商品卡 |
| `@section:shop_initial_preview` | 保留所查看或购买的商品 |
