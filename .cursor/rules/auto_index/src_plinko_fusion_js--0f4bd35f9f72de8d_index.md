# src/plinko_fusion.js 函数索引

> code-indexer 2.3.0 | 总行数: 1222 | 函数数: 22 | 语言: javascript
> Source SHA256: `5cbf3cd0d79cfad0ea05e76f802f3bfbde0eb14cafcc3095111fd0a304aff40a`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 1 个超过 200 行的函数。

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | createSeededRng | function | `createSeededRng(seed = 1)` |  |
| `（未分组）` | s | arrow | `s(Math.floor(Math.abs(Number(seed) || 1)) * 2654435761)` |  |
| `（未分组）` | getPlinkoRefineLockReason | function | `getPlinkoRefineLockReason(recipe, round = 1)` |  |
| `（未分组）` | readPlinkoTalents | function | `readPlinkoTalents(game)` |  |
| `（未分组）` | read | arrow | `read(cfgKey, upgId, maxLv)` |  |
| `（未分组）` | calcPlinkoTier3Chance | function | `calcPlinkoTier3Chance(talents = {})` |  |
| `（未分组）` | buildPlinkoBoardConfig | function | `buildPlinkoBoardConfig(talents = {}, seed = 0, rng = null)` |  |
| `（未分组）` | dissolveDonorToMarbles | function | `dissolveDonorToMarbles(donorRecipe, talents = {})` |  |
| `（未分组）` | summarizeMarbles | function | `summarizeMarbles(marbles)` |  |
| `（未分组）` | createRefillEmbryo | function | `createRefillEmbryo(game, slotTag = 0)` |  |
| `（未分组）` | stepPlinkoRow | function | `stepPlinkoRow(tilt = 0, board = {}, rng = Math.random)` |  |
| `（未分组）` | finalizePlinkoFusion | function | `finalizePlinkoFusion({ primaryRecipe, donorRecipe, board, marbles = [], drops = [], bias = 0, pRight = 0.5, round = 1, } = {})` |  |
| `（未分组）` | simulatePlinkoFusion | function | `simulatePlinkoFusion({ primaryRecipe, donorRecipe, talents = {}, bias = 0, seed = 0, rng = Math.random, round = 1, } = {})` |  |
| `（未分组）` | archiveUnselectedContextCandidates | function | `archiveUnselectedContextCandidates(game, context, pRef, dRef)` |  |
| `（未分组）` | commitPlinkoFusion | function | `commitPlinkoFusion(game, context, primaryRef, donorRef, simulation)` |  |
| `（未分组）` | getPlinkoFusionContext | function | `getPlinkoFusionContext(game, options = {})` |  |
| `（未分组）` | buildSlantedRail | function | `buildSlantedRail(side, x1, y1, x2, y2)` |  |
| `（未分组）` | createPlinkoPhysicsLayout | function | `createPlinkoPhysicsLayout(W, H, board = {})` |  |
| `（未分组）` | computeBallTiltFactor | function | `computeBallTiltFactor(ball, layout)` |  |
| `（未分组）` | spawnPlinkoPhysicsBall | function | `spawnPlinkoPhysicsBall(marble, layout, rng = Math.random)` |  |
| `（未分组）` | stepPlinkoPhysicsBall | function | `stepPlinkoPhysicsBall(ball, dt, layout, tilt = 0, options = {})` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | simulatePlinkoBallPhysics | function | `simulatePlinkoBallPhysics({ board = { rows: PLINKO_ROWS, bucketCount: PLINKO_BUCKETS, buckets: BASE_BUCKET_MULTIPLIERS, magnetMaxBias: 0 }, layout)` |  |

## 巨型函数内部节点 (@section 标记)

### stepPlinkoPhysicsBall

> **缺少 @section 标记**：建议补充内部导航节点。
