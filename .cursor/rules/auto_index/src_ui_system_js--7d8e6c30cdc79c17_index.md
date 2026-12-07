# src/ui_system.js 函数索引

> code-indexer 2.3.0 | 总行数: 4194 | 函数数: 128 | 语言: javascript
> Source SHA256: `557fb451802b56f587efd7c84208494c8736eb9cbd09ae18675e14316f23ae46`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 4 个超过 200 行的函数。

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | _escapeHtml | function | `_escapeHtml(value)` | ⚠️ 巨型函数，见下方内部节点 |
| `（未分组）` | _getRuneLevel | function | `_getRuneLevel(entry)` |  |
| `（未分组）` | _getStatLabel | function | `_getStatLabel(statKey)` |  |
| `（未分组）` | _getNextBossThreatInfo | function | `_getNextBossThreatInfo(game)` |  |
| `（未分组）` | _getFlyEffectNode | method | `_getFlyEffectNode()` |  |
| `（未分组）` | _releaseFlyEffectNode | method | `_releaseFlyEffectNode(node)` |  |
| `（未分组）` | ui_playResourceFlyEffect | method | `ui_playResourceFlyEffect(startX, startY, amount)` |  |
| `（未分组）` | ui_playLootToCardAnimation | method | `ui_playLootToCardAnimation(startX, startY, type, callback)` |  |
| `（未分组）` | angle | arrow | `angle(i / 8)` |  |
| `（未分组）` | cleanupAnimation | arrow | `cleanupAnimation()` |  |
| `（未分组）` | schedule | arrow | `schedule(fn, delay)` |  |
| `（未分组）` | startFrame | arrow | `startFrame(fn)` |  |
| `（未分组）` | ui_updateSlowMotion | method | `ui_updateSlowMotion()` |  |
| `（未分组）` | ui_updateMetaCurrency | method | `ui_updateMetaCurrency()` |  |
| `（未分组）` | ui_updateRuneCountDisplay | method | `ui_updateRuneCountDisplay()` |  |
| `（未分组）` | ui_updateShieldPill | method | `ui_updateShieldPill()` |  |
| `（未分组）` | ui_updateCombatStatusPanel | method | `ui_updateCombatStatusPanel(force = false)` |  |
| `（未分组）` | ui_resetCombatPhaseHud | method | `ui_resetCombatPhaseHud(options = {})` |  |
| `（未分组）` | ui_clearTransientOverlays | method | `ui_clearTransientOverlays(options = {})` |  |
| `（未分组）` | ui_getSelectionRequirement | method | `ui_getSelectionRequirement()` |  |
| `（未分组）` | ui_isSelectionConfirmReady | method | `ui_isSelectionConfirmReady()` |  |
| `（未分组）` | ui_updateSelectionChoiceStrip | method | `ui_updateSelectionChoiceStrip()` |  |
| `（未分组）` | ui_getPureEssenceRuneOptions | method | `ui_getPureEssenceRuneOptions(marbleDef)` |  |
| `（未分组）` | ui_fuseRuneIntoMarble | method | `ui_fuseRuneIntoMarble(selectionIndex, inventoryIndex)` |  |
| `（未分组）` | ui_selectPureEssenceRune | method | `ui_selectPureEssenceRune(selectionIndex, inventoryIndex)` |  |
| `（未分组）` | ui_renderMarbleRuneSlotsPanel | method | `ui_renderMarbleRuneSlotsPanel(host, marbleDef, selectionIndex)` |  |
| `（未分组）` | ui_renderPureEssencePanel | method | `ui_renderPureEssencePanel(marbleDef, selectionIndex)` |  |
| `（未分组）` | ui_isFateMomentPhase | method | `ui_isFateMomentPhase()` |  |
| `（未分组）` | ui_showChaosBulletSlotMachine | method | `ui_showChaosBulletSlotMachine(slotAttrs, finalPicks, ATTR_LABEL, allSame, onComplete)` |  |
| `（未分组）` | teardownSlotMachine | arrow | `teardownSlotMachine()` |  |
| `（未分组）` | cancelSlotMachine | arrow | `cancelSlotMachine()` |  |
| `（未分组）` | restartSlotMachine | arrow | `restartSlotMachine()` |  |
| `（未分组）` | handlePhaseInterruption | arrow | `handlePhaseInterruption()` |  |
| `（未分组）` | schedule | arrow | `schedule(fn, delay)` |  |
| `（未分组）` | frame | arrow | `frame(fn)` |  |
| `（未分组）` | finishWithPlan | arrow | `finishWithPlan(chosenPlan)` |  |
| `（未分组）` | completeChoice | arrow | `completeChoice()` |  |
| `（未分组）` | ui_showNormalWorkshopDispatch | method | `ui_showNormalWorkshopDispatch(terminalKey)` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | renderChip | arrow | `renderChip(iconHtml, label, bg = '#101622', border = '#3c4657', color = '#f0e8d4')` |  |
| `（未分组）` | miniImg | arrow | `miniImg(src, fallback)` |  |
| `（未分组）` | cleanup | arrow | `cleanup()` |  |
| `（未分组）` | choose | arrow | `choose(choiceId)` |  |
| `（未分组）` | ui_renderReplaceAmmoUI | method | `ui_renderReplaceAmmoUI()` | ⚠️ 巨型函数，见下方内部节点 |
| `（未分组）` | _calcSpecialBonus | arrow | `_calcSpecialBonus(recipe)` |  |
| `（未分组）` | _calcTier | arrow | `_calcTier(recipe)` |  |
| `（未分组）` | _calcDominant | arrow | `_calcDominant(recipe)` |  |
| `（未分组）` | renderCard | arrow | `renderCard(recipe, globalIdx)` |  |
| `（未分组）` | attrIcons | arrow | `attrIcons(typeof CONFIG !== 'undefined' && CONFIG.ui && CONFIG.ui.attributeDisplay)` |  |
| `（未分组）` | _iconBorderColor | arrow | `_iconBorderColor(mainAttrInfo.color && mainAttrInfo.color.indexOf('gradient') === -1)` |  |
| `（未分组）` | borderColor | arrow | `borderColor(info.color && info.color.indexOf('gradient') === -1)` |  |
| `（未分组）` | makeRow | arrow | `makeRow(recipes, startIdx, headerText, headerColor)` |  |
| `（未分组）` | ui_toggleReplaceAmmoCard | method | `ui_toggleReplaceAmmoCard(globalIdx)` |  |
| `（未分组）` | ui_selectReplaceAmmoTarget | method | `ui_selectReplaceAmmoTarget(ammoIdx)` |  |
| `（未分组）` | ui_rerollMarbleSelection | method | `ui_rerollMarbleSelection()` |  |
| `（未分组）` | ui_refreshSelectionModeUI | method | `ui_refreshSelectionModeUI()` |  |
| `（未分组）` | hasRerollRelic | arrow | `hasRerollRelic(this.ownedRelics || [])` |  |
| `（未分组）` | _meta_ensureResourceStore | method | `_meta_ensureResourceStore(account = (this.saveData ||= {}))` |  |
| `（未分组）` | meta_getResourceCount | method | `meta_getResourceCount(resourceId, account)` |  |
| `（未分组）` | meta_spendResource | method | `meta_spendResource(resourceId, amount)` |  |
| `（未分组）` | _meta_deductResource | method | `_meta_deductResource(resourceId, amount, account = (this.saveData ||= {}))` |  |
| `（未分组）` | ui_updateUI | method | `ui_updateUI()` |  |
| `（未分组）` | ui_updatePCLayout | method | `ui_updatePCLayout()` |  |
| `（未分组）` | _ui_updateLeftSidebarContent | method | `_ui_updateLeftSidebarContent(phase /* , wasPC */)` |  |
| `（未分组）` | _ui_movePanelTo | method | `_ui_movePanelTo(elId, mountId, toSidebar)` |  |
| `（未分组）` | _ui_migrateDrawerToLeftSidebar | method | `_ui_migrateDrawerToLeftSidebar(toSidebar)` |  |
| `（未分组）` | _ui_migrateHUDToLeftSidebar | method | `_ui_migrateHUDToLeftSidebar(toSidebar)` |  |
| `（未分组）` | _ui_migrateRuneLauncherToSidebar | method | `_ui_migrateRuneLauncherToSidebar(toSidebar)` |  |
| `（未分组）` | ui_confirmSelection | method | `ui_confirmSelection()` |  |
| `（未分组）` | meta_applyUpgrades | method | `meta_applyUpgrades(temporaryLevels = this._runTemporaryGrant === undefined ? this.saveData?.temporaryUpgrades : (this._runTemporaryGrant?.l)` |  |
| `（未分组）` | meta_addCurrency | method | `meta_addCurrency(amount, resourceId = 'rune_fragments')` |  |
| `（未分组）` | meta_startRun | method | `meta_startRun()` |  |
| `（未分组）` | meta_continueRun | method | `meta_continueRun()` |  |
| `（未分组）` | meta_updateContinueButton | method | `meta_updateContinueButton()` |  |
| `（未分组）` | meta_openShop | method | `meta_openShop()` |  |
| `（未分组）` | meta_calculateUpgradeCost | method | `meta_calculateUpgradeCost(upgrade, level)` |  |
| `（未分组）` | meta_buyUpgrade | method | `meta_buyUpgrade(upgradeId)` |  |
| `（未分组）` | ui_onPhaseChange | method | `ui_onPhaseChange(newPhase)` |  |
| `（未分组）` | ui_triggerScreenShake | method | `ui_triggerScreenShake(duration = 200)` |  |
| `（未分组）` | ui_initEventListeners | method | `ui_initEventListeners()` |  |
| `（未分组）` | ui_openTruthBook | method | `ui_openTruthBook(options = {})` |  |
| `（未分组）` | ui_closeTruthBook | method | `ui_closeTruthBook()` |  |
| `（未分组）` | ui_handlePauseTruthBookKey | method | `ui_handlePauseTruthBookKey(event)` |  |
| `（未分组）` | ui_openPause | method | `ui_openPause()` |  |
| `（未分组）` | ui_setPauseSaveStatus | method | `ui_setPauseSaveStatus(message)` |  |
| `（未分组）` | ui_savePausedRun | method | `ui_savePausedRun()` |  |
| `（未分组）` | ui_savePausedRunToMeta | method | `ui_savePausedRunToMeta()` |  |
| `（未分组）` | ui_closePause | method | `ui_closePause()` |  |
| `（未分组）` | ui_abandonRunToMeta | method | `ui_abandonRunToMeta()` |  |
| `（未分组）` | ui_syncPauseSettings | method | `ui_syncPauseSettings()` |  |
| `（未分组）` | ui_renderPauseRelics | method | `ui_renderPauseRelics()` |  |
| `（未分组）` | _moduleEditor_ensureStyles | method | `_moduleEditor_ensureStyles()` |  |
| `（未分组）` | ui_showModuleEditorEntry | method | `ui_showModuleEditorEntry()` |  |
| `（未分组）` | ui_hideModuleEditorEntry | method | `ui_hideModuleEditorEntry()` |  |
| `（未分组）` | ui_showModuleEditor | method | `ui_showModuleEditor(onComplete)` |  |
| `（未分组）` | ui_renderModuleEditorControls | method | `ui_renderModuleEditorControls()` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | _moduleEditor_selectSlot | method | `_moduleEditor_selectSlot(slotIdx)` |  |
| `（未分组）` | _moduleEditor_stageComponent | method | `_moduleEditor_stageComponent(componentUid, moduleId = null)` |  |
| `（未分组）` | _moduleEditor_stageRemoval | method | `_moduleEditor_stageRemoval(slotIdx = this._moduleEditorSelectedSlotIdx)` |  |
| `（未分组）` | _moduleEditor_stageRune | method | `_moduleEditor_stageRune(inventoryIndex)` |  |
| `（未分组）` | _moduleEditor_resolveSelectedRune | method | `_moduleEditor_resolveSelectedRune()` |  |
| `（未分组）` | _moduleEditor_cancel | method | `_moduleEditor_cancel()` |  |
| `（未分组）` | _moduleEditor_handleKeydown | method | `_moduleEditor_handleKeydown(event)` |  |
| `（未分组）` | _moduleEditor_commitChanges | method | `_moduleEditor_commitChanges()` |  |
| `（未分组）` | _moduleEditor_showNotice | method | `_moduleEditor_showNotice(message, options = {})` |  |
| `（未分组）` | _moduleEditor_clearNotice | method | `_moduleEditor_clearNotice()` |  |
| `（未分组）` | _moduleEditor_validateBeforeStart | method | `_moduleEditor_validateBeforeStart()` |  |
| `（未分组）` | _moduleEditor_tryStartCollection | method | `_moduleEditor_tryStartCollection()` |  |
| `（未分组）` | ui_hideModuleEditor | method | `ui_hideModuleEditor(options = {})` |  |
| `（未分组）` | _moduleEditor_handleClick | method | `_moduleEditor_handleClick(logicPos)` |  |
| `（未分组）` | _moduleEditor_getSlotRects | method | `_moduleEditor_getSlotRects()` |  |
| `（未分组）` | _moduleEditor_getModulePlacementStatus | method | `_moduleEditor_getModulePlacementStatus(slotIdx, moduleId)` |  |
| `（未分组）` | _moduleEditor_closePicker | method | `_moduleEditor_closePicker()` |  |
| `（未分组）` | _moduleEditor_setPlacementPreview | method | `_moduleEditor_setPlacementPreview(slotIdx, moduleId = null, options = {})` |  |
| `（未分组）` | _moduleEditor_normalizeComponentInventory | method | `_moduleEditor_normalizeComponentInventory()` |  |
| `（未分组）` | _moduleEditor_takeInventoryComponent | method | `_moduleEditor_takeInventoryComponent(componentUid)` |  |
| `（未分组）` | _moduleEditor_detachComponent | method | `_moduleEditor_detachComponent(slotIdx, layout, cols, rows)` |  |
| `（未分组）` | _moduleEditor_unequipComponent | method | `_moduleEditor_unequipComponent(slotIdx)` |  |
| `（未分组）` | _moduleEditor_openPicker | method | `_moduleEditor_openPicker(slotIdx)` |  |
| `（未分组）` | _moduleEditor_applyModule | method | `_moduleEditor_applyModule(slotIdx, componentKey)` |  |
| `（未分组）` | _moduleEditor_getRunePreviewTargets | method | `_moduleEditor_getRunePreviewTargets(preview)` |  |
| `（未分组）` | _moduleEditor_collectFusionSummary | method | `_moduleEditor_collectFusionSummary(extraFusion = null)` |  |
| `（未分组）` | addFusion | arrow | `addFusion(element, level = 1, runeId = null, count = 1)` |  |
| `（未分组）` | _moduleEditor_getRunewordHintsForRune | method | `_moduleEditor_getRunewordHintsForRune(runeId, limit = 3)` |  |
| `（未分组）` | _moduleEditor_describeRuneTargets | method | `_moduleEditor_describeRuneTargets(targets)` |  |
| `（未分组）` | _moduleEditor_buildFusionSummaryHtml | method | `_moduleEditor_buildFusionSummaryHtml(extraFusion = null)` |  |
| `（未分组）` | _moduleEditor_buildRunePreviewChainHtml | method | `_moduleEditor_buildRunePreviewChainHtml(preview, targets)` |  |
| `（未分组）` | _moduleEditor_updateRunePickerPreview | method | `_moduleEditor_updateRunePickerPreview()` |  |
| `（未分组）` | _moduleEditor_openRunePicker | method | `_moduleEditor_openRunePicker()` |  |

## 巨型函数内部节点 (@section 标记)

### _escapeHtml

| 节点标记 | 说明 |
|----------|------|
| `@section:ui_fly_effects` | 飞行特效池管理 |
| `@section:replace_ammo_init` | 初始化上下文、获取 DOM 元素并设置标题文字 |
| `@section:replace_ammo_tier_calc` | 子弹等级与主属性计算函数（_calcTier / _calcDominant） |
| `@section:replace_ammo_card_render` | 子弹卡片 DOM 渲染：renderCard + makeRow + 将卡片添加到网格 |

### ui_showNormalWorkshopDispatch

> **缺少 @section 标记**：建议补充内部导航节点。

### ui_renderReplaceAmmoUI

| 节点标记 | 说明 |
|----------|------|
| `@section:replace_ammo_init` | 初始化上下文、获取 DOM 元素并设置标题文字 |
| `@section:replace_ammo_tier_calc` | 子弹等级与主属性计算函数（_calcTier / _calcDominant） |
| `@section:replace_ammo_card_render` | 子弹卡片 DOM 渲染：renderCard + makeRow + 将卡片添加到网格 |
| `@section:replace_ammo_confirm_btn` | 确认按钮与跳过按钮状态同步 |

### ui_renderModuleEditorControls

> **缺少 @section 标记**：建议补充内部导航节点。
