# src/effects/particles.js 函数索引

> code-indexer 2.3.0 | 总行数: 5274 | 函数数: 177 | 语言: javascript
> Source SHA256: `4fde4662582a7696b6dac283333aec56e462c70f9b26d68a91a977b56a69bdd8`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 2 个超过 200 行的函数。

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | withAlpha | function | `withAlpha(color, alpha)` |  |
| `（未分组）` | Particle | class | `Particle()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, color, mode = 'normal')` |  |
| `（未分组）` | reset | method | `reset(x, y, color, mode = 'normal')` |  |
| `（未分组）` | _init | method | `_init(x, y, color, mode = 'normal')` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | SlashEffect | class | `SlashEffect()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, angle, length, color)` |  |
| `（未分组）` | update | method | `update()` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | PierceCutEffect | class | `PierceCutEffect()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, angle, length = 92, color = '#fca5a5', quality = 'high', options = {})` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | fillSpindle | arrow | `fillSpindle(maxHalfW, style, alpha, power, bias)` |  |
| `（未分组）` | CollectionBeam | class | `CollectionBeam()` |  |
| `（未分组）` | constructor | method | `constructor(x, bottomY)` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | Shockwave | class | `Shockwave()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, color, options = {})` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | _drawImpact | method | `_drawImpact(ctx, isLow, radius, t)` |  |
| `（未分组）` | _drawAssimilation | method | `_drawAssimilation(ctx, isLow, radius, t)` |  |
| `（未分组）` | ImpactBlastWave | class | `ImpactBlastWave()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, color, options = {})` |  |
| `（未分组）` | AssimilationPulseWave | class | `AssimilationPulseWave()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, color, options = {})` |  |
| `（未分组）` | GreedyWheelEffect | class | `GreedyWheelEffect()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, mode = 'prelude', quality = 'high')` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | DoomsdayClockEffect | class | `DoomsdayClockEffect()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, chainIndex = 0, quality = 'high')` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | phases | method | `phases()` |  |
| `（未分组）` | handAngle | method | `handAngle(ph)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | LaserBeam | class | `LaserBeam()` |  |
| `（未分组）` | constructor | method | `constructor(segments, width, color, isContinuous = false)` |  |
| `（未分组）` | startFadeOut | method | `startFadeOut()` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | FloatingText | class | `FloatingText()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, text, color = '#fbbf24', fontSize = 16, iconImg = null, options = {})` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | accelerateExit | method | `accelerateExit()` |  |
| `（未分组）` | getRenderScale | method | `getRenderScale()` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | EnergyOrb | class | `EnergyOrb()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, targetX, targetY, color, initialVel, onArrive, options = {})` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | LightningBolt | class | `LightningBolt()` |  |
| `（未分组）` | constructor | method | `constructor(x1, y1, x2, y2)` |  |
| `（未分组）` | generateSegments | method | `generateSegments()` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | FireWave | class | `FireWave()` |  |
| `（未分组）` | constructor | method | `constructor(x, y)` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | BurnEffect | class | `BurnEffect()` |  |
| `（未分组）` | constructor | method | `constructor(enemy)` |  |
| `（未分组）` | update | method | `update(pos, temp, timeScale)` |  |
| `（未分组）` | _updateEmbers | method | `_updateEmbers(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | _drawCanvas2D | method | `_drawCanvas2D(ctx)` |  |
| `（未分组）` | destroy | method | `destroy()` |  |
| `（未分组）` | ElectrocuteEffect | class | `ElectrocuteEffect()` |  |
| `（未分组）` | constructor | method | `constructor(enemy, duration = 600)` |  |
| `（未分组）` | refresh | method | `refresh(duration = 600)` |  |
| `（未分组）` | update | method | `update(pos, timeScale)` |  |
| `（未分组）` | _spawnArc | method | `_spawnArc()` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | _drawCanvas2D | method | `_drawCanvas2D(ctx)` |  |
| `（未分组）` | destroy | method | `destroy()` |  |
| `（未分组）` | active | method | `active()` |  |
| `（未分组）` | VenomEffect | class | `VenomEffect()` |  |
| `（未分组）` | constructor | method | `constructor(enemy, stacks = 1)` |  |
| `（未分组）` | addStacks | method | `addStacks(stacks)` |  |
| `（未分组）` | update | method | `update(pos, timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | _drawCanvas2D | method | `_drawCanvas2D(ctx)` |  |
| `（未分组）` | destroy | method | `destroy()` |  |
| `（未分组）` | active | method | `active()` |  |
| `（未分组）` | WindMarkEffect | class | `WindMarkEffect()` |  |
| `（未分组）` | constructor | method | `constructor(enemy, windLevel = 1)` |  |
| `（未分组）` | refresh | method | `refresh(windLevel = 1)` |  |
| `（未分组）` | update | method | `update(pos, timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | _drawCanvas2D | method | `_drawCanvas2D(ctx)` |  |
| `（未分组）` | destroy | method | `destroy()` |  |
| `（未分组）` | active | method | `active()` |  |
| `（未分组）` | IceWave | class | `IceWave()` |  |
| `（未分组）` | constructor | method | `constructor(x, y)` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | DeathExplosion | class | `DeathExplosion()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, tier = 'normal', variant = 'default', sourceSnapshot = null)` |  |
| `（未分组）` | _initVenom | method | `_initVenom(tier)` |  |
| `（未分组）` | _updateVenom | method | `_updateVenom(timeScale)` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | _drawVenom | method | `_drawVenom(ctx)` |  |
| `（未分组）` | HealWave | class | `HealWave()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, range = 120)` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | _traceBloomPetal | method | `_traceBloomPetal(ctx, angle, petal, bloom, alpha, isLow, tintOverride = null)` |  |
| `（未分组）` | tracePath | arrow | `tracePath()` |  |
| `（未分组）` | BladeStormRing | class | `BladeStormRing()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, radius)` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | BladeStormVortex | class | `BladeStormVortex()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, radius = 120)` |  |
| `（未分组）` | setCenter | method | `setCenter(x, y)` |  |
| `（未分组）` | fadeOut | method | `fadeOut()` |  |
| `（未分组）` | update | method | `update(timeScale = 1)` |  |
| `（未分组）` | _drawBlade | method | `_drawBlade(ctx, ang, r, dirSign, lenScale, widScale, alpha)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | SwordScar | class | `SwordScar()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, color = '#34d399')` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | RewardDropEffect | class | `RewardDropEffect()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, rewardType)` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` | ⚠️ 巨型函数，见下方内部节点 |
| `（未分组）` | MuzzleFlashV2 | class | `MuzzleFlashV2()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, angle, elementColor, intensity = 1.0)` |  |
| `（未分组）` | _pixiCreate | method | `_pixiCreate()` |  |
| `（未分组）` | update | method | `update(dtSec)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | dead | method | `dead()` |  |
| `（未分组）` | FiringBurst | class | `FiringBurst()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, angle, elementColor, intensity = 1.0)` |  |
| `（未分组）` | _pixiCreate | method | `_pixiCreate()` |  |
| `（未分组）` | update | method | `update(dtSec)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | dead | method | `dead()` |  |
| `（未分组）` | AffixSkillVFX | class | `AffixSkillVFX()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, skillType, opts = {})` |  |
| `（未分组）` | _setupType | method | `_setupType(pmul)` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | dead | method | `dead()` |  |
| `（未分组）` | BounceArcEffect | class | `BounceArcEffect()` |  |
| `（未分组）` | constructor | method | `constructor(enemy)` |  |
| `（未分组）` | addArc | method | `addArc(hitX, hitY, dirAngle, tier3 = false)` |  |
| `（未分组）` | update | method | `update(pos, timeScale)` |  |
| `（未分组）` | _arcAnim | method | `_arcAnim(arc)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | _arcGeom | method | `_arcGeom(arc, phase = 0, scale = 1)` |  |
| `（未分组）` | _drawCanvas2D | method | `_drawCanvas2D(ctx)` |  |
| `（未分组）` | destroy | method | `destroy()` |  |
| `（未分组）` | active | method | `active()` |  |
| `（未分组）` | ScatterBurstEffect | class | `ScatterBurstEffect()` |  |
| `（未分组）` | constructor | method | `constructor(enemy)` |  |
| `（未分组）` | addBurst | method | `addBurst(hitX, hitY, resonance = false)` |  |
| `（未分组）` | update | method | `update(pos, timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | _drawCanvas2D | method | `_drawCanvas2D(ctx)` |  |
| `（未分组）` | _starAt | method | `_starAt(ctx, cx, cy, r, alpha)` |  |
| `（未分组）` | destroy | method | `destroy()` |  |
| `（未分组）` | active | method | `active()` |  |
| `（未分组）` | EchoRippleEffect | class | `EchoRippleEffect()` |  |
| `（未分组）` | constructor | method | `constructor(enemy)` |  |
| `（未分组）` | addRipple | method | `addRipple(hitX, hitY, tier3 = false)` |  |
| `（未分组）` | update | method | `update(pos, timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | _drawCanvas2D | method | `_drawCanvas2D(ctx)` |  |
| `（未分组）` | destroy | method | `destroy()` |  |
| `（未分组）` | active | method | `active()` |  |

## 巨型函数内部节点 (@section 标记)

### draw

> **缺少 @section 标记**：建议补充内部导航节点。

### draw

| 节点标记 | 说明 |
|----------|------|
| `@section:draw_relic_beam` | 遗物奖励：金色光柱 + 金币粒子 + 双层冲击波 |
| `@section:draw_chaos_essence` | 混沌精华奖励：漩涡爆炸 + 碎片四散 + 冲击波 |
| `@section:draw_pure_essence` | 纯净精华奖励：冰晶光柱 + 六角雪花粒子 + 柔和光环 |
