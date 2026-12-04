# src\ui\workshop_regrind_hud.js 函数索引

> 自动生成于 2026-12-05 | 总行数: 480 | 函数数: 23 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| safe | function | `safe(value)` |  |
| button | function | `button(action, label, { primary = false, value, pressed, disabled = false } = {})` |  |
| formatShot | function | `formatShot(game, ammo, index)` |  |
| shotMetric | function | `shotMetric(game, ammo, index)` |  |
| workshopQueuedMetrics | function | `workshopQueuedMetrics(game, ammo)` |  |
| titleForType | function | `titleForType(type)` |  |
| contactText | function | `contactText(contact)` |  |
| getReadyContent | function | `getReadyContent(game, state)` |  |
| slotChoices | function | `slotChoices(game)` |  |
| getSettlementContent | function | `getSettlementContent(game, state)` |  |
| fusionEntry | function | `fusionEntry(game)` |  |
| getProgressiveSettlement | function | `getProgressiveSettlement(game, state)` |  |
| getReviewContent | function | `getReviewContent(state, bead)` |  |
| positionWorkshopFlightBar | function | `positionWorkshopFlightBar(wrapper)` |  |
| getWorkshopInletLabels | function | `getWorkshopInletLabels(ctx, launchX, width, count)` |  |
| workshop_setFlightLayout | method | `workshop_setFlightLayout(status)` |  |
| workshop_renderRegrindHud | method | `workshop_renderRegrindHud(hud, phaseGathering)` |  |
| workshop_handleRegrindAction | method | `workshop_handleRegrindAction(action, buttonEl)` |  |
| workshop_focusGuide | method | `workshop_focusGuide(value)` |  |
| workshop_noteContact | method | `workshop_noteContact(index, type, guide = null)` |  |
| workshop_recordTrajectory | method | `workshop_recordTrajectory()` |  |
| workshop_drawReviewTrajectory | method | `workshop_drawReviewTrajectory(ctx)` |  |
| workshop_drawGuidedInlets | method | `workshop_drawGuidedInlets(ctx)` |  |
