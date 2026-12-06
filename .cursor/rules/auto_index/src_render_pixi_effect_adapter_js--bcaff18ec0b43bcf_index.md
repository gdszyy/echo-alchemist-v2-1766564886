# src/render/pixi_effect_adapter.js 函数索引

> code-indexer 2.3.0 | 总行数: 3006 | 函数数: 99 | 语言: javascript
> Source SHA256: `3b343001608ab553895fa31cd4a0b818014184fff260e7341b6ee932a8452858`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 1 个超过 200 行的函数。

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | iceWave_pixiCreate | function | `iceWave_pixiCreate(iceWave)` |  |
| `（未分组）` | iceWave_pixiSync | function | `iceWave_pixiSync(iceWave, pixi)` |  |
| `（未分组）` | iceWave_pixiDestroy | function | `iceWave_pixiDestroy(pixi)` |  |
| `（未分组）` | collectionBeam_pixiCreate | function | `collectionBeam_pixiCreate(beam)` |  |
| `（未分组）` | collectionBeam_pixiSync | function | `collectionBeam_pixiSync(beam, pixi)` |  |
| `（未分组）` | collectionBeam_pixiDestroy | function | `collectionBeam_pixiDestroy(pixi)` |  |
| `（未分组）` | healWave_pixiCreate | function | `healWave_pixiCreate(healWave)` |  |
| `（未分组）` | healWave_pixiSync | function | `healWave_pixiSync(hw, pixi)` |  |
| `（未分组）` | healWave_pixiTraceBloomPetal | function | `healWave_pixiTraceBloomPetal(gfx, hw, angle, petal, bloom, alpha, isLow = false, tintOverride = null)` |  |
| `（未分组）` | tracePath | arrow | `tracePath()` |  |
| `（未分组）` | healWave_pixiDestroy | function | `healWave_pixiDestroy(pixi)` |  |
| `（未分组）` | laserBeam_pixiCreate | function | `laserBeam_pixiCreate()` |  |
| `（未分组）` | laserBeam_pixiSync | function | `laserBeam_pixiSync(lb, pixi)` |  |
| `（未分组）` | laserBeam_pixiDestroy | function | `laserBeam_pixiDestroy(pixi)` |  |
| `（未分组）` | lightningBolt_pixiCreate | function | `lightningBolt_pixiCreate()` |  |
| `（未分组）` | lightningBolt_pixiSync | function | `lightningBolt_pixiSync(bolt, pixi)` |  |
| `（未分组）` | lightningBolt_pixiDestroy | function | `lightningBolt_pixiDestroy(pixi)` |  |
| `（未分组）` | shockwave_pixiCreate | function | `shockwave_pixiCreate(sw)` |  |
| `（未分组）` | shockwave_pixiSync | function | `shockwave_pixiSync(sw, pixi)` |  |
| `（未分组）` | shockwave_pixiSyncImpact | function | `shockwave_pixiSyncImpact(sw, pixi)` |  |
| `（未分组）` | shockwave_pixiSyncAssimilation | function | `shockwave_pixiSyncAssimilation(sw, pixi)` |  |
| `（未分组）` | shockwave_pixiDestroy | function | `shockwave_pixiDestroy(pixi)` |  |
| `（未分组）` | fireWave_pixiCreate | function | `fireWave_pixiCreate(fw)` |  |
| `（未分组）` | fireWave_pixiSync | function | `fireWave_pixiSync(fw, pixi)` |  |
| `（未分组）` | fireWave_pixiDestroy | function | `fireWave_pixiDestroy(pixi)` |  |
| `（未分组）` | deathExplosion_pixiCreate | function | `deathExplosion_pixiCreate(de)` |  |
| `（未分组）` | deathExplosion_pixiSync | function | `deathExplosion_pixiSync(de, pixi)` |  |
| `（未分组）` | toWorld | arrow | `toWorld(lx, ly)` |  |
| `（未分组）` | drawLocalPoly | arrow | `drawLocalPoly(points, color, alpha)` |  |
| `（未分组）` | deathExplosion_pixiSyncVenom | function | `deathExplosion_pixiSyncVenom(de, gfx)` |  |
| `（未分组）` | deathExplosion_pixiDestroy | function | `deathExplosion_pixiDestroy(pixi)` |  |
| `（未分组）` | slashEffect_pixiCreate | function | `slashEffect_pixiCreate(se)` |  |
| `（未分组）` | slashEffect_pixiSync | function | `slashEffect_pixiSync(se, pixi)` |  |
| `（未分组）` | slashEffect_pixiDestroy | function | `slashEffect_pixiDestroy(pixi)` |  |
| `（未分组）` | pierceCutEffect_pixiCreate | function | `pierceCutEffect_pixiCreate(pce)` |  |
| `（未分组）` | pierceCutEffect_pixiSync | function | `pierceCutEffect_pixiSync(pce, pixi)` |  |
| `（未分组）` | rx | arrow | `rx(lx, ly)` |  |
| `（未分组）` | ry | arrow | `ry(lx, ly)` |  |
| `（未分组）` | fillSpindle | arrow | `fillSpindle(maxHalfW, colorHex, alpha, power, bias)` |  |
| `（未分组）` | pierceCutEffect_pixiDestroy | function | `pierceCutEffect_pixiDestroy(pixi)` |  |
| `（未分组）` | swordScar_pixiCreate | function | `swordScar_pixiCreate(ss)` |  |
| `（未分组）` | swordScar_pixiSync | function | `swordScar_pixiSync(ss, pixi)` |  |
| `（未分组）` | swordScar_pixiDestroy | function | `swordScar_pixiDestroy(pixi)` |  |
| `（未分组）` | bladeStormRing_pixiCreate | function | `bladeStormRing_pixiCreate(bsr)` |  |
| `（未分组）` | bladeStormRing_pixiSync | function | `bladeStormRing_pixiSync(bsr, pixi)` |  |
| `（未分组）` | bladeStormRing_pixiDestroy | function | `bladeStormRing_pixiDestroy(pixi)` |  |
| `（未分组）` | bladeStormVortex_pixiCreate | function | `bladeStormVortex_pixiCreate(bsv)` |  |
| `（未分组）` | bladeStormVortex_pixiSync | function | `bladeStormVortex_pixiSync(bsv, pixi)` |  |
| `（未分组）` | bladeStormVortex_pixiDestroy | function | `bladeStormVortex_pixiDestroy(pixi)` |  |
| `（未分组）` | greedyWheelEffect_pixiCreate | function | `greedyWheelEffect_pixiCreate(gwe)` |  |
| `（未分组）` | greedyWheelEffect_pixiSync | function | `greedyWheelEffect_pixiSync(gwe, pixi)` |  |
| `（未分组）` | greedyWheelEffect_pixiDestroy | function | `greedyWheelEffect_pixiDestroy(pixi)` |  |
| `（未分组）` | doomsdayClock_pixiCreate | function | `doomsdayClock_pixiCreate(dc)` |  |
| `（未分组）` | doomsdayClock_pixiSync | function | `doomsdayClock_pixiSync(dc, pixi)` |  |
| `（未分组）` | doomsdayClock_pixiDestroy | function | `doomsdayClock_pixiDestroy(pixi)` |  |
| `（未分组）` | energyOrb_pixiCreate | function | `energyOrb_pixiCreate(orb)` |  |
| `（未分组）` | energyOrb_pixiSync | function | `energyOrb_pixiSync(orb, pixi)` |  |
| `（未分组）` | energyOrb_pixiDestroy | function | `energyOrb_pixiDestroy(pixi)` |  |
| `（未分组）` | floatingText_pixiCreate | function | `floatingText_pixiCreate(ft)` |  |
| `（未分组）` | floatingText_pixiSync | function | `floatingText_pixiSync(ft, pixi)` |  |
| `（未分组）` | floatingText_pixiDestroy | function | `floatingText_pixiDestroy(pixi)` |  |
| `（未分组）` | rewardDropEffect_pixiCreate | function | `rewardDropEffect_pixiCreate(rde)` |  |
| `（未分组）` | rewardDropEffect_pixiSync | function | `rewardDropEffect_pixiSync(rde, pixi)` |  |
| `（未分组）` | _syncRelicDrop | function | `_syncRelicDrop(rde, gfx)` |  |
| `（未分组）` | _syncChaosDrop | function | `_syncChaosDrop(rde, gfx)` |  |
| `（未分组）` | _syncPureDrop | function | `_syncPureDrop(rde, gfx)` |  |
| `（未分组）` | rewardDropEffect_pixiDestroy | function | `rewardDropEffect_pixiDestroy(pixi)` |  |
| `（未分组）` | muzzleFlashV2_pixiCreate | function | `muzzleFlashV2_pixiCreate(mf)` |  |
| `（未分组）` | muzzleFlashV2_pixiSync | function | `muzzleFlashV2_pixiSync(mf, pixi)` |  |
| `（未分组）` | muzzleFlashV2_pixiDestroy | function | `muzzleFlashV2_pixiDestroy(pixi)` |  |
| `（未分组）` | firingBurst_pixiCreate | function | `firingBurst_pixiCreate(fb)` |  |
| `（未分组）` | firingBurst_pixiSync | function | `firingBurst_pixiSync(fb, pixi)` |  |
| `（未分组）` | firingBurst_pixiDestroy | function | `firingBurst_pixiDestroy(pixi)` |  |
| `（未分组）` | burnEffect_pixiCreate | function | `burnEffect_pixiCreate(be)` |  |
| `（未分组）` | burnEffect_pixiSync | function | `burnEffect_pixiSync(be, pixi)` |  |
| `（未分组）` | burnEffect_pixiDestroy | function | `burnEffect_pixiDestroy(pixi)` |  |
| `（未分组）` | electrocuteEffect_pixiCreate | function | `electrocuteEffect_pixiCreate(ee)` |  |
| `（未分组）` | electrocuteEffect_pixiSync | function | `electrocuteEffect_pixiSync(ee, pixi)` |  |
| `（未分组）` | electrocuteEffect_pixiDestroy | function | `electrocuteEffect_pixiDestroy(pixi)` |  |
| `（未分组）` | venomEffect_pixiCreate | function | `venomEffect_pixiCreate(ve)` |  |
| `（未分组）` | venomEffect_pixiSync | function | `venomEffect_pixiSync(ve, pixi)` |  |
| `（未分组）` | venomEffect_pixiDestroy | function | `venomEffect_pixiDestroy(pixi)` |  |
| `（未分组）` | windMarkEffect_pixiCreate | function | `windMarkEffect_pixiCreate(wm)` |  |
| `（未分组）` | windMarkEffect_pixiSync | function | `windMarkEffect_pixiSync(wm, pixi)` |  |
| `（未分组）` | windMarkEffect_pixiDestroy | function | `windMarkEffect_pixiDestroy(pixi)` |  |
| `（未分组）` | bounceArcEffect_pixiCreate | function | `bounceArcEffect_pixiCreate(be)` |  |
| `（未分组）` | bounceArcEffect_pixiSync | function | `bounceArcEffect_pixiSync(be, pixi)` |  |
| `（未分组）` | bounceArcEffect_pixiDestroy | function | `bounceArcEffect_pixiDestroy(pixi)` |  |
| `（未分组）` | scatterBurstEffect_pixiCreate | function | `scatterBurstEffect_pixiCreate(se)` |  |
| `（未分组）` | scatterBurstEffect_pixiSync | function | `scatterBurstEffect_pixiSync(se, pixi)` |  |
| `（未分组）` | scatterBurstEffect_pixiDestroy | function | `scatterBurstEffect_pixiDestroy(pixi)` |  |
| `（未分组）` | _pixiFourPointStar | function | `_pixiFourPointStar(gfx, cx, cy, r, alpha)` |  |
| `（未分组）` | echoRippleEffect_pixiCreate | function | `echoRippleEffect_pixiCreate(ee)` |  |
| `（未分组）` | echoRippleEffect_pixiSync | function | `echoRippleEffect_pixiSync(ee, pixi)` |  |
| `（未分组）` | echoRippleEffect_pixiDestroy | function | `echoRippleEffect_pixiDestroy(pixi)` |  |
| `（未分组）` | affixSkillVFX_pixiCreate | function | `affixSkillVFX_pixiCreate(vfx)` |  |
| `（未分组）` | affixSkillVFX_pixiSync | function | `affixSkillVFX_pixiSync(vfx, pixi)` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | affixSkillVFX_pixiDestroy | function | `affixSkillVFX_pixiDestroy(pixi)` |  |
| `（未分组）` | pixiCleanupAllEffects | function | `pixiCleanupAllEffects(game)` |  |

## 巨型函数内部节点 (@section 标记)

### affixSkillVFX_pixiSync

> **缺少 @section 标记**：建议补充内部导航节点。
