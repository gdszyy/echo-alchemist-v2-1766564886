# src/combat/damage_calc.js 函数索引

> code-indexer 2.3.0 | 总行数: 1055 | 函数数: 28 | 语言: javascript
> Source SHA256: `3bcaddbdf31e70fee3f2829f764d5c7ac57693b7656bbd9768bda0a39713153e`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | _readV12Funnel | function | `_readV12Funnel(override = null)` |  |
| `（未分组）` | _readSoftCaps | function | `_readSoftCaps(override = null)` |  |
| `（未分组）` | softCapLog | function | `softCapLog(value, knee = 10, scale = 12)` |  |
| `（未分组）` | softCapHyperbolic | function | `softCapHyperbolic(value, knee = 0.6, maxCap = 1.5)` |  |
| `（未分组）` | calcEffectiveBaseDamage | function | `calcEffectiveBaseDamage(rawDamage, softCapsOverride = null)` |  |
| `（未分组）` | calcBounceDamageMultiplier | function | `calcBounceDamageMultiplier(bouncesUsed = 0, bounceDecayReduction = 0, softCapsOverride = null)` |  |
| `（未分组）` | calcShotSynergyDampener | function | `calcShotSynergyDampener(recipe = {}, softCapsOverride = null)` |  |
| `（未分组）` | calcElementalSoftLayer | function | `calcElementalSoftLayer(attr, rawLayers, softCapsOverride = null)` |  |
| `（未分组）` | calcEffectivePyroBurnDamage | function | `calcEffectivePyroBurnDamage(pyroLayers, enemyTemp, softCapsOverride = null)` |  |
| `（未分组）` | calcLightningChainDecay | function | `calcLightningChainDecay(level = 1, extraBonus = 0, softCapsOverride = null)` |  |
| `（未分组）` | calcLaserContinuousTickScale | function | `calcLaserContinuousTickScale(multicast = 0, softCapsOverride = null)` |  |
| `（未分组）` | calcPlinkoFusionDampenedGain | function | `calcPlinkoFusionDampenedGain(attrKey, existingLayers = 0, rawGain = 0, targetTier = 1, softCapsOverride = null)` |  |
| `（未分组）` | calcV12HitDamage | function | `calcV12HitDamage(rawDamage, recipe = {}, options = {})` |  |
| `（未分组）` | calcRoundBaseEnemyHp | function | `calcRoundBaseEnemyHp(round = 1, balanceOverride = null)` |  |
| `（未分组）` | evaluateSlowMotionGate | function | `evaluateSlowMotionGate({ damage = 0, burstDamage = null, targetMaxHp = null, round = 1, now = (typeof performance !== 'undefined' ? performance)` |  |
| `（未分组）` | estimateRecipeExpectedShotDamage | function | `estimateRecipeExpectedShotDamage(recipe = {}, context = {})` |  |
| `（未分组）` | readRank | arrow | `readRank(key)` |  |
| `（未分组）` | combat_calcV12HitDamage | method | `combat_calcV12HitDamage(rawDamage, recipe, options = {})` |  |
| `（未分组）` | combat_evaluateSlowMotionGate | method | `combat_evaluateSlowMotionGate(params = {})` |  |
| `（未分组）` | combat_calculatePlayerExpectedDamage | method | `combat_calculatePlayerExpectedDamage()` |  |
| `（未分组）` | combat_reportDamage | method | `combat_reportDamage(amount)` |  |
| `（未分组）` | combat_recordDamage | method | `combat_recordDamage(amount, attrType = 'damage', sourceType = 'main', shotId = null)` |  |
| `（未分组）` | combat_lightningVenom_createProcKey | method | `combat_lightningVenom_createProcKey(shotId = null)` |  |
| `（未分组）` | combat_lightningVenom_trigger | method | `combat_lightningVenom_trigger(enemy, shotId = null, chainDepth = 0, procKey = null)` |  |
| `（未分组）` | combat_lightning_triggerChain | method | `combat_lightning_triggerChain(sourceEnemy, dmg, history, level = 1, shotId = null, chainChanceBonus = 0, isExtraChain = false, chainGuaranteeState = n)` |  |
| `（未分组）` | combat_triggerChromaticAberration | method | `combat_triggerChromaticAberration(damage)` |  |
| `（未分组）` | combat_runeword_absoluteZero_calcAmp | method | `combat_runeword_absoluteZero_calcAmp(enemy)` |  |
| `（未分组）` | combat_runeword_elementalFusion_check | method | `combat_runeword_elementalFusion_check(enemy, baseDmg, shotId)` |  |
