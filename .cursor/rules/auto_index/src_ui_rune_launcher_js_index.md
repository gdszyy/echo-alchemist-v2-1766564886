# src\ui\rune_launcher.js 函数索引

> 自动生成于 2026-12-04 | 总行数: 3560 | 函数数: 79 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 1 个超过 200 行的函数，建议优先通过 `@section` 标记进行内部导航。

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| _ui_buildRuneIconHTML | function | `_ui_buildRuneIconHTML(runeDef, runeLevel, extraClass = '')` |  |
| _ui_escapeHtml | function | `_ui_escapeHtml(value)` |  |
| _ui_getRunewordPreviewLevels | function | `_ui_getRunewordPreviewLevels(activeLevel)` |  |
| _ui_getRunewordBaseDescription | function | `_ui_getRunewordBaseDescription(rw)` |  |
| _ui_getStatInfo | function | `_ui_getStatInfo(key)` |  |
| _ui_getDialogFocusable | method | `_ui_getDialogFocusable(container)` |  |
| _ui_trapDialogFocus | method | `_ui_trapDialogFocus(container, event)` |  |
| _ui_focusFirstDialogControl | method | `_ui_focusFirstDialogControl(container)` |  |
| _ui_releaseRuneLauncherPauseLease | method | `_ui_releaseRuneLauncherPauseLease()` |  |
| _ui_restoreRuneLauncherFocus | method | `_ui_restoreRuneLauncherFocus(returnFocus, panel, options = {})` |  |
| _ui_applyRuneLauncherSemantics | method | `_ui_applyRuneLauncherSemantics(panel, isPCMode)` |  |
| ui_openRuneLauncher | method | `ui_openRuneLauncher()` |  |
| _ui_updateLauncherShardCount | method | `_ui_updateLauncherShardCount()` |  |
| ui_closeRuneLauncher | method | `ui_closeRuneLauncher(options = {})` |  |
| ui_closeRunePicker | method | `ui_closeRunePicker(options = {})` |  |
| _ui_commitRuneLoadoutChange | method | `_ui_commitRuneLoadoutChange(commit, { requireSave = false } = {})` |  |
| ui_initRuneGrid | method | `ui_initRuneGrid()` |  |
| ui_openRunePicker | method | `ui_openRunePicker(cellIndex)` | ⚠️ 巨型函数，见 @section 导航 |
| ui_updateRuneGrid | method | `ui_updateRuneGrid({ announceUnlocks = true } = {})` |  |
| _ui_updateRuneInventoryDisplay | method | `_ui_updateRuneInventoryDisplay()` |  |
| _ui_renderLauncherInventory | method | `_ui_renderLauncherInventory()` |  |
| _ui_renderManagementInventory | method | `_ui_renderManagementInventory()` |  |
| _ui_updateActivatedRunewordsDisplay | method | `_ui_updateActivatedRunewordsDisplay(activatedRunewords)` |  |
| _ui_updateRuneStatsDisplay | method | `_ui_updateRuneStatsDisplay(baseStats = {})` |  |
| _ui_updateResonanceDisplay | method | `_ui_updateResonanceDisplay()` |  |
| _ui_updateRuneActionButtons | method | `_ui_updateRuneActionButtons()` |  |
| ui_doRuneMerge | method | `ui_doRuneMerge()` |  |
| ui_doRuneReforge | method | `ui_doRuneReforge()` |  |
| _ui_playMergeShardFlyEffect | method | `_ui_playMergeShardFlyEffect(startX, startY, amount)` |  |
| _ui_showRuneActionResult | method | `_ui_showRuneActionResult(message, type)` |  |
| _ui_isPotionAlchemyUnlocked | method | `_ui_isPotionAlchemyUnlocked()` |  |
| _ui_getPotionRuneEntry | method | `_ui_getPotionRuneEntry(idx)` |  |
| _ui_getSelectedPotionRunes | method | `_ui_getSelectedPotionRunes()` |  |
| _ui_estimatePotionRuneValue | method | `_ui_estimatePotionRuneValue(runeInfo)` |  |
| _ui_hydratePotionRuneRecord | method | `_ui_hydratePotionRuneRecord(runeInfo)` |  |
| _ui_clonePotionNode | method | `_ui_clonePotionNode(node)` |  |
| _ui_countPotionSpellNodes | method | `_ui_countPotionSpellNodes(node)` |  |
| _ui_resetPotionNodeForm | method | `_ui_resetPotionNodeForm(draft = null)` |  |
| _ui_buildPotionResultFromSpellTree | method | `_ui_buildPotionResultFromSpellTree(spellTree, extras = {})` |  |
| _ui_buildPotionTreeCandidate | method | `_ui_buildPotionTreeCandidate(node)` |  |
| _ui_commitPotionAlchemyNode | method | `_ui_commitPotionAlchemyNode(result)` |  |
| _ui_resolvePotionRecipe | method | `_ui_resolvePotionRecipe(selectedRunes)` |  |
| _ui_getPotionAlchemyDraft | method | `_ui_getPotionAlchemyDraft()` |  |
| _ui_resetPotionAlchemyDraft | method | `_ui_resetPotionAlchemyDraft()` |  |
| _ui_getPotionDraftRunes | method | `_ui_getPotionDraftRunes()` |  |
| _ui_getPotionAlchemyLedgerRunes | method | `_ui_getPotionAlchemyLedgerRunes()` |  |
| _ui_renderPotionDraftRunes | method | `_ui_renderPotionDraftRunes()` |  |
| _ui_renderPotionFormControls | method | `_ui_renderPotionFormControls(result = null)` |  |
| _ui_commitPotionAlchemyChange | method | `_ui_commitPotionAlchemyChange(change)` |  |
| ui_selectPotionForm | method | `ui_selectPotionForm(formId, slotType = null)` |  |
| _ui_getPotionInterruptMessage | method | `_ui_getPotionInterruptMessage(context = 'manual')` |  |
| _ui_abortPotionAlchemyDraft | method | `_ui_abortPotionAlchemyDraft(context = 'manual')` |  |
| ui_handlePotionAlchemyInterrupt | method | `ui_handlePotionAlchemyInterrupt(context = 'manual', options = {})` |  |
| _ui_calcPotionDraftRefund | method | `_ui_calcPotionDraftRefund(runes, result = null)` |  |
| _ui_consumePotionRune | method | `_ui_consumePotionRune(idx)` |  |
| ui_updatePotionAlchemyPanel | method | `ui_updatePotionAlchemyPanel()` |  |
| _ui_renderPotionCurrent | method | `_ui_renderPotionCurrent()` |  |
| _ui_renderAlchemyNotes | method | `_ui_renderAlchemyNotes()` |  |
| _ui_renderPotionAlchemyInventory | method | `_ui_renderPotionAlchemyInventory()` |  |
| ui_continuePotionAlchemy | method | `ui_continuePotionAlchemy()` |  |
| _ui_updatePinboardFusionDisplay | method | `_ui_updatePinboardFusionDisplay()` |  |
| _ui_updatePotionAlchemyPreview | method | `_ui_updatePotionAlchemyPreview()` |  |
| ui_clearPotionSelection | method | `ui_clearPotionSelection()` |  |
| ui_confirmPotionAlchemy | method | `ui_confirmPotionAlchemy()` |  |
| _ui_showPotionActionResult | method | `_ui_showPotionActionResult(message, type)` |  |
| ui_switchRuneTab | method | `ui_switchRuneTab(tab)` |  |
| ui_showRunewordDetail | method | `ui_showRunewordDetail(runewordId, level)` |  |
| ui_renderRuneCodex | method | `ui_renderRuneCodex()` |  |
| _ui_renderCodexFilterBar | method | `_ui_renderCodexFilterBar()` |  |
| ui_switchRunewordCodexLevel | method | `ui_switchRunewordCodexLevel(runewordId, level)` |  |
| _ui_calcRunewordDynamicDesc | method | `_ui_calcRunewordDynamicDesc(rw, level)` |  |
| _ui_checkRunewordBubble | method | `_ui_checkRunewordBubble()` |  |
| _ui_showRunewordBubble | method | `_ui_showRunewordBubble(formableRunewords)` |  |
| _ui_hideRunewordBubble | method | `_ui_hideRunewordBubble()` |  |
| ui_autoArrangeRunes | method | `ui_autoArrangeRunes()` |  |
| ui_openSkillEditor | method | `ui_openSkillEditor(opts = {})` |  |
| ui_closeSkillEditor | method | `ui_closeSkillEditor()` |  |
| ui_toggleEquipSkill | method | `ui_toggleEquipSkill(skillId)` |  |
| ui_renderSkillEditor | method | `ui_renderSkillEditor()` |  |

## 巨型函数内部节点 (@section 标记)

### ui_openRunePicker

> 定位：`grep -n '@section:节点名'` 跳转到对应节点

| 节点标记 | 说明 |
|----------|------|
| `@section:rune_picker_place_audio` | 符文从选择器放入格子的确认音效（600Hz） |
| `@section:rune_hover_audio` | 符文词条悬停预览音效（880Hz 极轻，仅提示） |


## 其他 @section 标记

| 节点标记 | 说明 |
|----------|------|
| `@section:rune_grid_remove_audio` | 符文格移除音效（400Hz，轻柔确认） |
| `@section:rune_merge_audio` | 符文合成成功音效（880Hz 较响，强调成功感） |
| `@section:rune_reforge_audio` | 符文重铸完成音效（660Hz triangle，柔和质感） |
