# src/ui/bullet_showcase.js 函数索引

> code-indexer 2.3.0 | 总行数: 1198 | 函数数: 46 | 语言: javascript
> Source SHA256: `9b7081a5ec40c89bc77a6fc2bf950fcccb7a4f03d6a5d7092e86f81dc474a2d4`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 2 个超过 200 行的函数。

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | noop | arrow | `noop()` |  |
| `（未分组）` | clonePlain | function | `clonePlain(value, fallback = {})` |  |
| `（未分组）` | getExtraShots | function | `getExtraShots(recipe)` |  |
| `（未分组）` | isLaserRecipe | function | `isLaserRecipe(recipe)` |  |
| `（未分组）` | ShowcaseCombatSandbox | class | `ShowcaseCombatSandbox()` |  |
| `（未分组）` | constructor | method | `constructor(game = null, { width = 375, height = 667 } = {})` |  |
| `（未分组）` | _connectRealCombatEngine | method | `_connectRealCombatEngine()` |  |
| `（未分组）` | turretX | method | `turretX()` |  |
| `（未分组）` | turretY | method | `turretY()` |  |
| `（未分组）` | isIdle | method | `isIdle()` |  |
| `（未分组）` | sys_getCombatBounds | method | `sys_getCombatBounds()` |  |
| `（未分组）` | resize | method | `resize(width, height)` |  |
| `（未分组）` | _calcTargetHpForRecipe | method | `_calcTargetHpForRecipe(recipe)` |  |
| `（未分组）` | _createCrystalTarget | method | `_createCrystalTarget(index, hp)` |  |
| `（未分组）` | resetTargets | method | `resetTargets(recipe = null)` |  |
| `（未分组）` | clearActiveVolley | method | `clearActiveVolley()` |  |
| `（未分组）` | dispose | method | `dispose()` |  |
| `（未分组）` | triggerScreenShake | method | `triggerScreenShake(amp = 4)` |  |
| `（未分组）` | triggerScreenShakeAdvanced | method | `triggerScreenShakeAdvanced(amp = 2, durFrames = 8)` |  |
| `（未分组）` | combat_recordDamage | method | `combat_recordDamage(amount, attrType = 'damage', sourceType = 'main', shotId = null)` |  |
| `（未分组）` | combat_finalizeEnemyKill | method | `combat_finalizeEnemyKill(enemy)` |  |
| `（未分组）` | spawn_pushParticleWithLimit | method | `spawn_pushParticleWithLimit(item)` |  |
| `（未分组）` | spawn_createParticle | method | `spawn_createParticle(x, y, color = '#fde047', mode = 'spark')` |  |
| `（未分组）` | spawn_createShockwave | method | `spawn_createShockwave(x, y, color = '#fbbf24', maxR = 46)` |  |
| `（未分组）` | spawn_createImpactWave | method | `spawn_createImpactWave(x, y, color = '#ef4444', opts = {})` |  |
| `（未分组）` | spawn_createImpactBlast | method | `spawn_createImpactBlast(x, y, color = '#fbbf24', opts = {})` |  |
| `（未分组）` | spawn_createProjectileExplosion | method | `spawn_createProjectileExplosion(x, y, theme = {}, opts = {})` |  |
| `（未分组）` | spawn_createExplosionHitGust | method | `spawn_createExplosionHitGust(target, originX, originY, opts = {})` |  |
| `（未分组）` | spawn_createFloatingText | method | `spawn_createFloatingText(x, y, text, color = '#fef08a', fontSize = 14)` |  |
| `（未分组）` | spawn_spawnBullet | method | `spawn_spawnBullet(x, y, vel, recipe, shotId = null, isLast = false)` |  |
| `（未分组）` | createScatterRecipe | arrow | `createScatterRecipe(base, factor)` |  |
| `（未分组）` | fireRecipe | method | `fireRecipe(recipe, targetIndex = null)` |  |
| `（未分组）` | step | method | `step(timeScale = 1, rawDt = 1 / 60)` |  |
| `（未分组）` | render | method | `render(ctx, ts, activeRecipe)` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | createShowcaseCombatSandbox | function | `createShowcaseCombatSandbox(game, options = {})` |  |
| `（未分组）` | openBulletShowcaseCeremony | function | `openBulletShowcaseCeremony(game, recipes = [], { primaryActionLabel = '⚔️ 进入下一步', onPrimaryAction = null, onDismiss = null, } = {})` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | stopLeak | arrow | `stopLeak(e)` |  |
| `（未分组）` | showSwipeFeedback | arrow | `showSwipeFeedback(dir)` |  |
| `（未分组）` | switchActiveBullet | arrow | `switchActiveBullet(nextIdx, swipeDir = '')` |  |
| `（未分组）` | normalized | arrow | `normalized((nextIdx % len) + len)` |  |
| `（未分组）` | renderHud | arrow | `renderHud()` |  |
| `（未分组）` | isSwipeExemptTarget | arrow | `isSwipeExemptTarget(target)` |  |
| `（未分组）` | handleSwipeStart | arrow | `handleSwipeStart(x, y, target, isPointer)` |  |
| `（未分组）` | handleSwipeEnd | arrow | `handleSwipeEnd(x, y, isPointer)` |  |
| `（未分组）` | closeAll | arrow | `closeAll(runPrimary)` |  |
| `（未分组）` | draw | arrow | `draw(ts)` |  |

## 巨型函数内部节点 (@section 标记)

### render

> **缺少 @section 标记**：建议补充内部导航节点。

### openBulletShowcaseCeremony

> **缺少 @section 标记**：建议补充内部导航节点。
