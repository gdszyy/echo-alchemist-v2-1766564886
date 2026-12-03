# src\pixel\lifecycle_effects.js 函数索引

> 自动生成于 2026-12-03 | 总行数: 825 | 函数数: 44 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| qualityName | function | `qualityName()` |  |
| qualityDetail | function | `qualityDetail()` |  |
| clamp01 | function | `clamp01(v)` |  |
| hash | function | `hash(i, seed = 0)` |  |
| project | function | `project(m, x, y)` |  |
| withPixels | function | `withPixels(ctx, draw)` |  |
| px | function | `px(g, x, y, color, alpha = 1)` |  |
| block | function | `block(g, x, y, w, h, color, alpha = 1)` |  |
| line | function | `line(g, x0, y0, x1, y1, color, alpha = 1, thickness = 1)` |  |
| poly | function | `poly(g, points, color, alpha = 1)` |  |
| rotatedPoint | function | `rotatedPoint(cx, cy, angle, lx, ly)` |  |
| octPoint | function | `octPoint(cx, cy, radius, angle)` |  |
| octRingArc | function | `octRingArc(g, cx, cy, radius, start, span, color, alpha)` |  |
| sourceSize | function | `sourceSize(source, scale, fallbackW = 24, fallbackH = 22)` |  |
| deathDetail | function | `deathDetail()` |  |
| makeFxCanvas | function | `makeFxCanvas(w, h)` |  |
| makeFallbackDeathBody | function | `makeFallbackDeathBody(e)` |  |
| hexRgb | function | `hexRgb(color)` |  |
| buildPartitionedDeathArt | function | `buildPartitionedDeathArt(source, count, classify, palette)` |  |
| buildVenomDeathArt | function | `buildVenomDeathArt(source)` |  |
| ensureDeathArt | function | `ensureDeathArt(e, kind)` |  |
| deathProgress | function | `deathProgress(e)` |  |
| deathFade | function | `deathFade(e, start)` |  |
| deathPalette | function | `deathPalette(e)` |  |
| deathTargetSize | function | `deathTargetSize(e, art, s)` |  |
| drawDeathPiece | function | `drawDeathPiece(g, canvas, art, x, y, targetW, targetH, alpha)` |  |
| drawDeathDebris | function | `drawDeathDebris(g, e, cx, cy, width, height, alpha)` |  |
| thermalTint | function | `thermalTint(source, variant)` |  |
| drawThermalEdge | function | `drawThermalEdge(g, cx, cy, w, h, source, variant, alpha)` |  |
| drawNormalDeath | function | `drawNormalDeath(g, e, cx, cy, scale, inheritedAlpha = 1)` |  |
| drawEliteDeath | function | `drawEliteDeath(g, e, cx, cy, scale, inheritedAlpha = 1)` |  |
| drawBossDeath | function | `drawBossDeath(g, e, cx, cy, scale, inheritedAlpha = 1)` |  |
| drawVenomDeath | function | `drawVenomDeath(g, e, cx, cy, scale, inheritedAlpha = 1)` |  |
| drawDeathExplosion | function | `drawDeathExplosion(g, e, m)` |  |
| drawFireWave | function | `drawFireWave(g, e, m)` |  |
| drawIceWave | function | `drawIceWave(g, e, m)` |  |
| drawHealWave | function | `drawHealWave(g, e, m)` |  |
| drawLightning | function | `drawLightning(g, e, m)` |  |
| drawEchoRipple | function | `drawEchoRipple(g, e, m)` |  |
| drawFiveBySeven | function | `drawFiveBySeven(g, text, cx, by, color, alpha)` |  |
| drawFusionText | function | `drawFusionText(g, text, cx, by, color, alpha)` |  |
| drawFloatingText | function | `drawFloatingText(g, e, m)` |  |
| drawEnergyOrb | function | `drawEnergyOrb(g, e, m)` |  |
| drawPixelLifecycleEffect | function | `drawPixelLifecycleEffect(kind, effect, ctx)` |  |
