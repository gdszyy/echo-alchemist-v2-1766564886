# src/render/composite_ammo_visuals.js 函数索引

> code-indexer 2.3.0 | 总行数: 1535 | 函数数: 19 | 语言: javascript
> Source SHA256: `1c496d7d8eae14459c2b29a8c0ebb472b5eed855480d4651943dd9f666a1bfec`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 1 个超过 200 行的函数。

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | _refineRank | function | `_refineRank(recipe, key)` |  |
| `（未分组）` | _isRawMarblePreview | function | `_isRawMarblePreview(r)` |  |
| `（未分组）` | extractCompositeProfile | function | `extractCompositeProfile(recipe = {})` |  |
| `（未分组）` | traceBodyPath | function | `traceBodyPath(ctx, r, shapeMode)` |  |
| `（未分组）` | drawCryoIceCore | function | `drawCryoIceCore(ctx, r, cryoLevel, shapeMode)` |  |
| `（未分组）` | drawExplosiveLavaCore | function | `drawExplosiveLavaCore(ctx, r, level, shapeMode, t)` |  |
| `（未分组）` | drawDamageFissures | function | `drawDamageFissures(ctx, r, level, shapeMode)` |  |
| `（未分组）` | drawCryoSnowflakeAndShards | function | `drawCryoSnowflakeAndShards(ctx, r, cryoLevel, t)` |  |
| `（未分组）` | drawWindVortex | function | `drawWindVortex(ctx, r, windLevel, t, refineRank = 0)` |  |
| `（未分组）` | drawFlyingSwordPhantoms | function | `drawFlyingSwordPhantoms(ctx, r, swordLevel, t, refineRank = 0)` |  |
| `（未分组）` | drawRefinedGoldCrest | function | `drawRefinedGoldCrest(ctx, r, maxRank, t)` |  |
| `（未分组）` | drawRefinedClusterMeteors | function | `drawRefinedClusterMeteors(ctx, r, rank, t)` |  |
| `（未分组）` | drawRefinedSolarCorona | function | `drawRefinedSolarCorona(ctx, r, rank, t)` |  |
| `（未分组）` | drawRefinedPermafrostCrown | function | `drawRefinedPermafrostCrown(ctx, r, rank, t)` |  |
| `（未分组）` | drawRefinedTeslaCoilRing | function | `drawRefinedTeslaCoilRing(ctx, r, rank, t)` |  |
| `（未分组）` | drawRefinedPlagueSporeRing | function | `drawRefinedPlagueSporeRing(ctx, r, rank, t)` |  |
| `（未分组）` | drawRefinedPrismRing | function | `drawRefinedPrismRing(ctx, r, rank, t)` |  |
| `（未分组）` | drawCompositeAmmo | function | `drawCompositeAmmo(ctx, recipe, opts = {})` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | getScatterStackOffsets | function | `getScatterStackOffsets(scatterLevel = 0, radius = 8)` |  |

## 巨型函数内部节点 (@section 标记)

### drawCompositeAmmo

> **缺少 @section 标记**：建议补充内部导航节点。
