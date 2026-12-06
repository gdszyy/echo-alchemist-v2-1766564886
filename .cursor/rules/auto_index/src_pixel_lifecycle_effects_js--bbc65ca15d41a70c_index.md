# src/pixel/lifecycle_effects.js 函数索引

> code-indexer 2.3.0 | 总行数: 825 | 函数数: 44 | 语言: javascript
> Source SHA256: `6bd2c76570b1b9683aa5cb9f1b4feabf8e6a87fa354ee661415f43f816996244`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | qualityName | function | `qualityName()` |  |
| `（未分组）` | qualityDetail | function | `qualityDetail()` |  |
| `（未分组）` | clamp01 | function | `clamp01(v)` |  |
| `（未分组）` | hash | function | `hash(i, seed = 0)` |  |
| `（未分组）` | project | function | `project(m, x, y)` |  |
| `（未分组）` | withPixels | function | `withPixels(ctx, draw)` |  |
| `（未分组）` | px | function | `px(g, x, y, color, alpha = 1)` |  |
| `（未分组）` | block | function | `block(g, x, y, w, h, color, alpha = 1)` |  |
| `（未分组）` | line | function | `line(g, x0, y0, x1, y1, color, alpha = 1, thickness = 1)` |  |
| `（未分组）` | poly | function | `poly(g, points, color, alpha = 1)` |  |
| `（未分组）` | rotatedPoint | function | `rotatedPoint(cx, cy, angle, lx, ly)` |  |
| `（未分组）` | octPoint | function | `octPoint(cx, cy, radius, angle)` |  |
| `（未分组）` | octRingArc | function | `octRingArc(g, cx, cy, radius, start, span, color, alpha)` |  |
| `（未分组）` | sourceSize | function | `sourceSize(source, scale, fallbackW = 24, fallbackH = 22)` |  |
| `（未分组）` | deathDetail | function | `deathDetail()` |  |
| `（未分组）` | makeFxCanvas | function | `makeFxCanvas(w, h)` |  |
| `（未分组）` | makeFallbackDeathBody | function | `makeFallbackDeathBody(e)` |  |
| `（未分组）` | hexRgb | function | `hexRgb(color)` |  |
| `（未分组）` | buildPartitionedDeathArt | function | `buildPartitionedDeathArt(source, count, classify, palette)` |  |
| `（未分组）` | buildVenomDeathArt | function | `buildVenomDeathArt(source)` |  |
| `（未分组）` | ensureDeathArt | function | `ensureDeathArt(e, kind)` |  |
| `（未分组）` | deathProgress | function | `deathProgress(e)` |  |
| `（未分组）` | deathFade | function | `deathFade(e, start)` |  |
| `（未分组）` | deathPalette | function | `deathPalette(e)` |  |
| `（未分组）` | deathTargetSize | function | `deathTargetSize(e, art, s)` |  |
| `（未分组）` | drawDeathPiece | function | `drawDeathPiece(g, canvas, art, x, y, targetW, targetH, alpha)` |  |
| `（未分组）` | drawDeathDebris | function | `drawDeathDebris(g, e, cx, cy, width, height, alpha)` |  |
| `（未分组）` | thermalTint | function | `thermalTint(source, variant)` |  |
| `（未分组）` | drawThermalEdge | function | `drawThermalEdge(g, cx, cy, w, h, source, variant, alpha)` |  |
| `（未分组）` | drawNormalDeath | function | `drawNormalDeath(g, e, cx, cy, scale, inheritedAlpha = 1)` |  |
| `（未分组）` | drawEliteDeath | function | `drawEliteDeath(g, e, cx, cy, scale, inheritedAlpha = 1)` |  |
| `（未分组）` | drawBossDeath | function | `drawBossDeath(g, e, cx, cy, scale, inheritedAlpha = 1)` |  |
| `（未分组）` | drawVenomDeath | function | `drawVenomDeath(g, e, cx, cy, scale, inheritedAlpha = 1)` |  |
| `（未分组）` | drawDeathExplosion | function | `drawDeathExplosion(g, e, m)` |  |
| `（未分组）` | drawFireWave | function | `drawFireWave(g, e, m)` |  |
| `（未分组）` | drawIceWave | function | `drawIceWave(g, e, m)` |  |
| `（未分组）` | drawHealWave | function | `drawHealWave(g, e, m)` |  |
| `（未分组）` | drawLightning | function | `drawLightning(g, e, m)` |  |
| `（未分组）` | drawEchoRipple | function | `drawEchoRipple(g, e, m)` |  |
| `（未分组）` | drawFiveBySeven | function | `drawFiveBySeven(g, text, cx, by, color, alpha)` |  |
| `（未分组）` | drawFusionText | function | `drawFusionText(g, text, cx, by, color, alpha)` |  |
| `（未分组）` | drawFloatingText | function | `drawFloatingText(g, e, m)` |  |
| `（未分组）` | drawEnergyOrb | function | `drawEnergyOrb(g, e, m)` |  |
| `（未分组）` | drawPixelLifecycleEffect | function | `drawPixelLifecycleEffect(kind, effect, ctx)` |  |
