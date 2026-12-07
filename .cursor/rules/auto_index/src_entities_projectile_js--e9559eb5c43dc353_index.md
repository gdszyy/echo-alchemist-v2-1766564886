# src/entities/projectile.js 函数索引

> code-indexer 2.3.0 | 总行数: 2206 | 函数数: 42 | 语言: javascript
> Source SHA256: `6d129127ae565d8e3ad57f1c54316c99d218b1f4e970070c754cb762ff1defd9`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 2 个超过 200 行的函数。

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | setProjectileAudioProvider | function | `setProjectileAudioProvider(provider)` |  |
| `（未分组）` | Projectile | class | `Projectile()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, vel, config, isCopy = false, shotId = null, isLast = false, combatHost = null)` |  |
| `（未分组）` | _getRefineRank | method | `_getRefineRank(formKey)` |  |
| `（未分组）` | _tryDropRefinedWindAnchor | method | `_tryDropRefinedWindAnchor(game, reason = 'bounce')` |  |
| `（未分组）` | _triggerRefinedSwordOnHit | method | `_triggerRefinedSwordOnHit(enemy, game, random)` |  |
| `（未分组）` | _triggerRefinedSwordWallOnPierce | method | `_triggerRefinedSwordWallOnPierce(enemy, game)` |  |
| `（未分组）` | _triggerRefinedClusterSplit | method | `_triggerRefinedClusterSplit(enemy, game, spawnCallback)` |  |
| `（未分组）` | _applyClusterMagneticHoming | method | `_applyClusterMagneticHoming(activeEnemies, timeScale)` |  |
| `（未分组）` | calculateVisualParams | method | `calculateVisualParams(config, isCopy)` |  |
| `（未分组）` | update | method | `update(width, height, enemies, spawnCallback, timeScale)` |  |
| `（未分组）` | _handleCollision | method | `_handleCollision(e, enemies, spawnCallback, hitResult = circleEnemyContact(e, this.pos, this.radius))` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | _spawnEffect | method | `_spawnEffect()` |  |
| `（未分组）` | _applyMove | method | `_applyMove(vel, width, height, spawnCallback)` |  |
| `（未分组）` | hasBottomWall | arrow | `hasBottomWall(game?.isDemo || this.game?.isDemo)` |  |
| `（未分组）` | combatBounds | arrow | `combatBounds(typeof game !== 'undefined' && game.sys_getCombatBounds)` |  |
| `（未分组）` | _onWallBounce | arrow | `_onWallBounce()` |  |
| `（未分组）` | handleRelicWallHit | arrow | `handleRelicWallHit(side)` |  |
| `（未分组）` | onHit | method | `onHit(enemy, allEnemies)` |  |
| `（未分组）` | performSlashAttack | method | `performSlashAttack(target, enemies)` |  |
| `（未分组）` | _tryTriggerEchoBullet | method | `_tryTriggerEchoBullet()` |  |
| `（未分组）` | baseChance | arrow | `baseChance(CONFIG.balance && CONFIG.balance.echo && CONFIG.balance.echo.baseTriggerChance)` |  |
| `（未分组）` | chancePerLevel | arrow | `chancePerLevel(CONFIG.balance && CONFIG.balance.echo && CONFIG.balance.echo.chancePerLevel)` |  |
| `（未分组）` | _floor | arrow | `_floor(v)` |  |
| `（未分组）` | _detonateOvercharge | method | `_detonateOvercharge()` |  |
| `（未分组）` | releasePixiResources | method | `releasePixiResources()` |  |
| `（未分组）` | destroy | method | `destroy(spawnCallback)` |  |
| `（未分组）` | stickToEnemy | method | `stickToEnemy(enemy)` |  |
| `（未分组）` | handleFlyingSwordFinish | method | `handleFlyingSwordFinish(host, game, isBottomExit = false)` |  |
| `（未分组）` | draw | method | `draw(ctx, entityShiftX = 0, entityShiftY = 0)` |  |
| `（未分组）` | _syncBulletGlow | method | `_syncBulletGlow(entityShiftX, entityShiftY)` |  |
| `（未分组）` | _drawTrail | method | `_drawTrail(ctx, entityShiftX, entityShiftY)` |  |
| `（未分组）` | _drawTrailV2 | method | `_drawTrailV2(entityShiftX = 0, entityShiftY = 0)` |  |
| `（未分组）` | _resolveTrailColor | method | `_resolveTrailColor(cfg)` |  |
| `（未分组）` | _drawTrailCanvas2D | method | `_drawTrailCanvas2D(ctx, perfQuality)` |  |
| `（未分组）` | resolvePerfQuality | method | `resolvePerfQuality()` |  |
| `（未分组）` | resolveAccentColors | method | `resolveAccentColors(config, fallbackColor = '#94a3b8')` |  |
| `（未分组）` | resolveProjectileMaterial | method | `resolveProjectileMaterial(config, mainColor, glowColor)` |  |
| `（未分组）` | traceProjectileShape | method | `traceProjectileShape(ctx, shapeType, radius)` |  |
| `（未分组）` | drawAlchemicalDetails | method | `drawAlchemicalDetails(ctx, shapeType, radius, material, isLowQuality, isHighQuality)` |  |
| `（未分组）` | drawScatterSplitterDetails | method | `drawScatterSplitterDetails(ctx, radius, material, isLowQuality, isHighQuality)` |  |
| `（未分组）` | drawVisuals | method | `drawVisuals(ctx, x, y, radius, config, rotation, intensity, deformation = {x:1, y:1}, integrity = 1.0, crackSeed = [], windBladeAngl)` | ⚠️ 巨型函数，见下方内部节点 |

## 巨型函数内部节点 (@section 标记)

### _handleCollision

> **缺少 @section 标记**：建议补充内部导航节点。

### drawVisuals

| 节点标记 | 说明 |
|----------|------|
| `@section:draw_entry_transform` | 坐标变换入口（translate + rotate），确定绘制坐标系 |
| `@section:draw_flying_sword` | 飞剑完整绘制：剑身/剑格/剑柄/剑首/剑穗（独立 restore+return） |
| `@section:draw_shape_and_color_resolve` | 形状类型与颜色决策（shapeType / mainColor / glowColor） |
| `@section:draw_orb_special` | 光球(orb)特殊渲染：脉冲光晕 + 纯白核心（独立 restore） |
| `@section:draw_shape_fill` | 形状绘制与填色：arrow/star/crystal/matryoshka/circle 分支 + 渐变/发光 |
| `@section:draw_damage_cracks` | 耐久度低于 0.6 时绘制裂纹贝塞尔曲线 |
| `@section:draw_wind_blades` | 风属性环绕风刃特效：弯月形风刃按轨道旋转 |
