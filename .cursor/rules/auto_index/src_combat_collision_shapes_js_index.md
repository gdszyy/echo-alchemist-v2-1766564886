# src\combat\collision_shapes.js 函数索引

> 自动生成于 2026-12-04 | 总行数: 170 | 函数数: 10 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| getLaserBeamWidth | function | `getLaserBeamWidth(recipe)` |  |
| arcLoops | function | `arcLoops(radius, start = 0, end = TWO_PI, thickness)` |  |
| makeVectorContour | function | `makeVectorContour(enemy)` |  |
| vectorContour | function | `vectorContour(enemy)` |  |
| bodyOf | function | `bodyOf(enemy, left, top, right, bottom)` |  |
| circleContact | function | `circleContact(body, x, y, radius)` |  |
| circleEnemyContact | function | `circleEnemyContact(enemy, pos, radius)` |  |
| calc_getCirclePolygonCollision | function | `calc_getCirclePolygonCollision(pos, radius, vertices)` |  |
| calc_getCircleArcCollision | function | `calc_getCircleArcCollision(pos, radius, center, arcRadius, startAngle, endAngle, thickness)` |  |
| traceEnemyContact | function | `traceEnemyContact(enemy, start, dir, maxDist, radius = 0, includeStart = false)` |  |
