# src/render_system.js 函数索引

> code-indexer 2.3.0 | 总行数: 1652 | 函数数: 23 | 语言: javascript
> Source SHA256: `383fb8f570e3a0ae2809b2d5588688776a61ee121c721d25fa18cbe7ac857d00`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 2 个超过 200 行的函数。

## 模块导航 (@section)

> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；索引不固化行号。

| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |
|------|------|----------|--------|----------|
| `wind_matrix_init` | 初始化进度参数并生成风属粒子特效 | （无函数） | 0 | `@section:wind_matrix_init` |
| `wind_matrix_tunnel` | 隧道型风阵：渐变光带 + 方向箭头动画 | （无函数） | 0 | `@section:wind_matrix_tunnel` |
| `wind_matrix_bowtie` | 蝴蝶结形风阵：蝴蝶路径波局线动画 | （无函数） | 0 | `@section:wind_matrix_bowtie` |
| `wind_matrix_cyclone` | 旋风型风阵：高速切割刃 + 逆向符文环动画 | `render_floatingTexts` → `render_perfOverlay` | 14 | `@section:wind_matrix_cyclone` |

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | render_clearCanvas | method | `render_clearCanvas()` |  |
| `（未分组）` | render_background | method | `render_background()` |  |
| `（未分组）` | render_combat_walls | method | `render_combat_walls(ctx, wallLeftX, wallRightX, wallTopY)` |  |
| `（未分组）` | render_combat_defeatLine | method | `render_combat_defeatLine(ctx)` |  |
| `（未分组）` | render_windAnchors | method | `render_windAnchors()` |  |
| `（未分组）` | render_refineGroundEffects | method | `render_refineGroundEffects(ctx)` |  |
| `（未分组）` | render_refineOverlayEffects | method | `render_refineOverlayEffects(ctx)` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | render_butterflyPathWave | method | `render_butterflyPathWave(ctx, anchors, center, progress)` |  |
| `（未分组）` | render_singleWindMatrix | method | `render_singleWindMatrix(matrix)` |  |
| `wind_matrix_cyclone` | render_floatingTexts | method | `render_floatingTexts(timeScale)` |  |
| `wind_matrix_cyclone` | render_combat_launcherOrbitals | method | `render_combat_launcherOrbitals()` |  |
| `wind_matrix_cyclone` | render_combat_aimGuideNode | method | `render_combat_aimGuideNode(ctx, x, y, kind = 'wall', size = 18, alpha = 0.9)` |  |
| `wind_matrix_cyclone` | render_combat_launcherSignal | method | `render_combat_launcherSignal(ctx, cx, cy, portX, portY, recipe, visual = {})` |  |
| `wind_matrix_cyclone` | pulse | arrow | `pulse(Math.sin(time / 260) + 1)` |  |
| `wind_matrix_cyclone` | drawDamageReadout | arrow | `drawDamageReadout()` |  |
| `wind_matrix_cyclone` | drawBurstReadout | arrow | `drawBurstReadout()` |  |
| `wind_matrix_cyclone` | drawAttributeMagazine | arrow | `drawAttributeMagazine()` |  |
| `wind_matrix_cyclone` | drawLoadedProjectile | arrow | `drawLoadedProjectile()` |  |
| `wind_matrix_cyclone` | render_queueLauncherBarrelFireEffect | method | `render_queueLauncherBarrelFireEffect(vel, recipe = {})` |  |
| `wind_matrix_cyclone` | render_combat_launcherEmitterBase | method | `render_combat_launcherEmitterBase(ctx, cx, cy, isCharging, chargeProgress, reloadProgress = 0, aimRotation = -Math.PI / 2)` | ⚠️ 巨型函数，暂无内部节点 |
| `wind_matrix_cyclone` | drawTiltVignette | method | `drawTiltVignette(ctx, tilt)` |  |
| `wind_matrix_cyclone` | drawTiltIndicator | method | `drawTiltIndicator(ctx, tilt)` |  |
| `wind_matrix_cyclone` | render_perfOverlay | method | `render_perfOverlay()` |  |

## 巨型函数内部节点 (@section 标记)

### render_refineOverlayEffects

> **缺少 @section 标记**：建议补充内部导航节点。

### render_combat_launcherEmitterBase

> **缺少 @section 标记**：建议补充内部导航节点。
