# src/pinboard_collection.js 函数索引

> code-indexer 2.3.0 | 总行数: 454 | 函数数: 30 | 语言: javascript
> Source SHA256: `73446deb276dab447211d206400fc66df9ce58795e830c942ff36613b91a8abd`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | failure | arrow | `failure(reason)` |  |
| `（未分组）` | safeToEdit | function | `safeToEdit(game)` |  |
| `（未分组）` | snapshotFields | function | `snapshotFields(object, keys)` |  |
| `（未分组）` | restoreFields | function | `restoreFields(object, snapshot)` |  |
| `（未分组）` | commit | function | `commit(game, changes, { rebuild = false, pegChanges = [] } = {})` |  |
| `（未分组）` | createPack | function | `createPack(rarity)` |  |
| `（未分组）` | moduleRarity | function | `moduleRarity(module)` |  |
| `（未分组）` | activeSlots | function | `activeSlots(game, layout)` |  |
| `（未分组）` | isKnownModule | function | `isKnownModule(entry)` |  |
| `（未分组）` | getPinboardCollection | function | `getPinboardCollection(game)` |  |
| `（未分组）` | fusePinboardModules | function | `fusePinboardModules(game, uids)` |  |
| `（未分组）` | openPinboardPack | function | `openPinboardPack(game, packUid)` |  |
| `（未分组）` | grantPinboardPack | function | `grantPinboardPack(game, rarity, { deferSave = false } = {})` |  |
| `（未分组）` | findCollectionModule | function | `findCollectionModule(game, uid)` |  |
| `（未分组）` | getShapePlacement | function | `getShapePlacement(game, layout, slotIdx, moduleId)` |  |
| `（未分组）` | getPinboardShapeOptions | function | `getPinboardShapeOptions(game, uid)` |  |
| `（未分组）` | canUseShape | function | `canUseShape(module, definition)` |  |
| `（未分组）` | changePinboardShape | function | `changePinboardShape(game, uid, moduleId)` |  |
| `（未分组）` | buildModuleForCollection | function | `buildModuleForCollection(game, module)` |  |
| `（未分组）` | readRune | function | `readRune(entry)` |  |
| `（未分组）` | modulePegs | function | `modulePegs(game)` |  |
| `（未分组）` | infusionTargets | function | `infusionTargets(game, center, radius)` |  |
| `（未分组）` | previewPinboardInfusion | function | `previewPinboardInfusion(game, runeIndex, point)` |  |
| `（未分组）` | sameTarget | function | `sameTarget(current, previous, point)` |  |
| `（未分组）` | updateModuleState | function | `updateModuleState(game, layout, target, state)` |  |
| `（未分组）` | snapshotLiveLayout | function | `snapshotLiveLayout(game, layout)` |  |
| `（未分组）` | confirmPinboardInfusion | function | `confirmPinboardInfusion(game, previewToken)` |  |
| `（未分组）` | hasAttribute | function | `hasAttribute(peg)` |  |
| `（未分组）` | countCleanablePinboardPegs | function | `countCleanablePinboardPegs(game)` |  |
| `（未分组）` | cleanPinboard | function | `cleanPinboard(game)` |  |
