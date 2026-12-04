# src\workshop_trial.js 函数索引

> 自动生成于 2026-12-04 | 总行数: 431 | 函数数: 29 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| silent | function | `silent()` |  |
| copy | function | `copy(value)` |  |
| createRandom | function | `createRandom()` |  |
| copyCombatSettings | function | `copyCombatSettings(game)` |  |
| trialAim | function | `trialAim(slot, target)` |  |
| recipeSlots | function | `recipeSlots(queue, game, sourceSlot)` |  |
| isTrialTrigger | function | `isTrialTrigger(slot)` |  |
| queuedRecipe | function | `queuedRecipe(shot)` |  |
| trialRecipeLimit | function | `trialRecipeLimit(shot, game)` |  |
| constructor | method | `constructor(game, { recipes = [], oldRecipes = [], slot = null } = {})` |  |
| reset | method | `reset(demo = false)` |  |
| createTarget | method | `createTarget(x, y, index)` |  |
| selectSide | method | `selectSide(side)` |  |
| selectSlot | method | `selectSlot(slot)` |  |
| aimPoint | method | `aimPoint(slot = this.slot, manualPoint = null)` |  |
| fireFromSlot | method | `fireFromSlot(slot, manualPoint = null)` |  |
| fire | method | `fire(target)` |  |
| startWave | method | `startWave(automatic = false)` |  |
| step | method | `step()` |  |
| stepWave | method | `stepWave()` |  |
| stepShot | method | `stepShot()` |  |
| addEffect | method | `addEffect(effect)` |  |
| connectCombat | method | `connectCombat()` |  |
| combat_recordDamage | method | `combat_recordDamage(amount, attribute)` |  |
| combat_onLaserBeam | method | `combat_onLaserBeam(points, width, color)` |  |
| combat_wind_addAnchor | method | `combat_wind_addAnchor(x, y)` |  |
| spawn_createProjectileExplosion | method | `spawn_createProjectileExplosion(x, y, theme, { radius = 60 } = {})` |  |
| targetStatus | method | `targetStatus(enemy)` |  |
| createWorkshopTrial | function | `createWorkshopTrial(game, options)` |  |
