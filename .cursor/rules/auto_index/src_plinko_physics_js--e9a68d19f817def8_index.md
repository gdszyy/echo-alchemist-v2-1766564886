# src/plinko_physics.js 函数索引

> code-indexer 2.3.0 | 总行数: 598 | 函数数: 15 | 语言: javascript
> Source SHA256: `d65dac4f0ab6799f4a6246d3e07934361d722b9fb457ef1dfc062b4051774b4b`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | calcVelocityDependentElasticity | function | `calcVelocityDependentElasticity(impactSpeed, eMax = 0.92, eMin = 0.72, vChar = 4.0)` |  |
| `（未分组）` | resolveEnhancedCollision | function | `resolveEnhancedCollision(ball, peg, params, random = Math.random)` |  |
| `（未分组）` | calcMagnusForce | function | `calcMagnusForce(spin, vel, magnusStrength)` |  |
| `（未分组）` | decaySpin | function | `decaySpin(spin, decayRate = 0.015)` |  |
| `（未分组）` | binomialPMF | function | `binomialPMF(n, k, p)` |  |
| `（未分组）` | logBinomialCoeff | function | `logBinomialCoeff(n, k)` |  |
| `（未分组）` | calcDropDistribution | function | `calcDropDistribution(rows, cols, layout = 'default', tiltBias = 0)` |  |
| `（未分组）` | getEffectiveRows | function | `getEffectiveRows(rows, layout)` |  |
| `（未分组）` | interpolateDistribution | function | `interpolateDistribution(src, dstLen)` |  |
| `（未分组）` | applyLayoutCorrection | function | `applyLayoutCorrection(probs, layout, rows)` |  |
| `（未分组）` | generateHeatmapData | function | `generateHeatmapData(distribution, canvasWidth, boardBottomY, canvasHeight, layout = 'default')` |  |
| `（未分组）` | adjustDistributionForEntry | function | `adjustDistributionForEntry(entryX, canvasWidth, baseDistrib)` |  |
| `（未分组）` | getLayoutParams | function | `getLayoutParams(layout)` |  |
| `（未分组）` | getAllLayoutHints | function | `getAllLayoutHints()` |  |
| `（未分组）` | calcOptimalEntryX | function | `calcOptimalEntryX(layout, canvasWidth, cols)` |  |
