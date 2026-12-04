# src\pinboard_collection.js 函数索引

> 自动生成于 2026-12-05 | 总行数: 454 | 函数数: 30 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| failure | function | `failure(reason)` |  |
| safeToEdit | function | `safeToEdit(game)` |  |
| snapshotFields | function | `snapshotFields(object, keys)` |  |
| restoreFields | function | `restoreFields(object, snapshot)` |  |
| commit | function | `commit(game, changes, { rebuild = false, pegChanges = [] } = {})` |  |
| createPack | function | `createPack(rarity)` |  |
| moduleRarity | function | `moduleRarity(module)` |  |
| activeSlots | function | `activeSlots(game, layout)` |  |
| isKnownModule | function | `isKnownModule(entry)` |  |
| getPinboardCollection | function | `getPinboardCollection(game)` |  |
| fusePinboardModules | function | `fusePinboardModules(game, uids)` |  |
| openPinboardPack | function | `openPinboardPack(game, packUid)` |  |
| grantPinboardPack | function | `grantPinboardPack(game, rarity, { deferSave = false } = {})` |  |
| findCollectionModule | function | `findCollectionModule(game, uid)` |  |
| getShapePlacement | function | `getShapePlacement(game, layout, slotIdx, moduleId)` |  |
| getPinboardShapeOptions | function | `getPinboardShapeOptions(game, uid)` |  |
| canUseShape | function | `canUseShape(module, definition)` |  |
| changePinboardShape | function | `changePinboardShape(game, uid, moduleId)` |  |
| buildModuleForCollection | function | `buildModuleForCollection(game, module)` |  |
| readRune | function | `readRune(entry)` |  |
| modulePegs | function | `modulePegs(game)` |  |
| infusionTargets | function | `infusionTargets(game, center, radius)` |  |
| previewPinboardInfusion | function | `previewPinboardInfusion(game, runeIndex, point)` |  |
| sameTarget | function | `sameTarget(current, previous, point)` |  |
| updateModuleState | function | `updateModuleState(game, layout, target, state)` |  |
| snapshotLiveLayout | function | `snapshotLiveLayout(game, layout)` |  |
| confirmPinboardInfusion | function | `confirmPinboardInfusion(game, previewToken)` |  |
| hasAttribute | function | `hasAttribute(peg)` |  |
| countCleanablePinboardPegs | function | `countCleanablePinboardPegs(game)` |  |
| cleanPinboard | function | `cleanPinboard(game)` |  |
