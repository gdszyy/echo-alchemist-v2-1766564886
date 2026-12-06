# src/plinko_fusion.js 函数索引

> code-indexer 2.3.0 | 总行数: 594 | 函数数: 13 | 语言: javascript
> Source SHA256: `d97247911e004f6df6e91e2b91b27d8378cbcacdf78189eaafff4f7f4d296e3a`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | createSeededRng | function | `createSeededRng(seed = 1)` |  |
| `（未分组）` | s | arrow | `s(Math.floor(Math.abs(Number(seed) || 1)) * 2654435761)` |  |
| `（未分组）` | readPlinkoTalents | function | `readPlinkoTalents(game)` |  |
| `（未分组）` | read | arrow | `read(cfgKey, upgId, maxLv)` |  |
| `（未分组）` | buildPlinkoBoardConfig | function | `buildPlinkoBoardConfig(talents = {}, seed = 0, rng = null)` |  |
| `（未分组）` | dissolveDonorToMarbles | function | `dissolveDonorToMarbles(donorRecipe, talents = {})` |  |
| `（未分组）` | summarizeMarbles | function | `summarizeMarbles(marbles)` |  |
| `（未分组）` | createRefillEmbryo | function | `createRefillEmbryo(game, slotTag = 0)` |  |
| `（未分组）` | stepPlinkoRow | function | `stepPlinkoRow(tilt = 0, board = {}, rng = Math.random)` |  |
| `（未分组）` | finalizePlinkoFusion | function | `finalizePlinkoFusion({ primaryRecipe, donorRecipe, board, marbles = [], drops = [], bias = 0, pRight = 0.5, round = 1, } = {})` |  |
| `（未分组）` | simulatePlinkoFusion | function | `simulatePlinkoFusion({ primaryRecipe, donorRecipe, talents = {}, bias = 0, seed = 0, rng = Math.random, round = 1, } = {})` |  |
| `（未分组）` | commitPlinkoFusion | function | `commitPlinkoFusion(game, context, primaryRef, donorRef, simulation)` |  |
| `（未分组）` | getPlinkoFusionContext | function | `getPlinkoFusionContext(game, options = {})` |  |
