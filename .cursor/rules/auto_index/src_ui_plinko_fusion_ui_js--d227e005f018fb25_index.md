# src/ui/plinko_fusion_ui.js 函数索引

> code-indexer 2.3.0 | 总行数: 2678 | 函数数: 61 | 语言: javascript
> Source SHA256: `cdeb8866f4600cd085977b4f22ccc4f3ff1d71d41633e3e221a9d88c1588a091`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 2 个超过 200 行的函数。

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | computePlinkoEvolutionPlan | function | `computePlinkoEvolutionPlan(simulation)` |  |
| `（未分组）` | getBucketTheme | function | `getBucketTheme(mult)` |  |
| `（未分组）` | getRecipeSpriteDataUrl | function | `getRecipeSpriteDataUrl(recipe, size = 24)` |  |
| `（未分组）` | getElementalMarbleCanvas | function | `getElementalMarbleCanvas(attrKey, isConcentrated = false)` |  |
| `（未分组）` | getElementalMarbleDataUrl | function | `getElementalMarbleDataUrl(attrKey, isConcentrated = false)` |  |
| `（未分组）` | pulseHaptic | function | `pulseHaptic(pattern)` |  |
| `（未分组）` | playPlinkoTone | function | `playPlinkoTone(freq, duration = 0.06, type = 'triangle', gainVal = 0.055)` |  |
| `（未分组）` | firstValidPair | function | `firstValidPair(context, vault = [], round = 1)` |  |
| `（未分组）` | sameRef | function | `sameRef(a, b)` |  |
| `（未分组）` | closePlinkoFusion | function | `closePlinkoFusion(game)` |  |
| `（未分组）` | openPlinkoFusion | function | `openPlinkoFusion(game, invoker = null, options = {})` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | seed | arrow | `seed(game.round || 1)` |  |
| `（未分组）` | stopOverlayLeak | arrow | `stopOverlayLeak(e)` |  |
| `（未分组）` | syncTargetTilt | arrow | `syncTargetTilt()` |  |
| `（未分组）` | setTrackTiltFromClientX | arrow | `setTrackTiltFromClientX(clientX)` |  |
| `（未分组）` | norm | arrow | `norm((clientX - rect.left) / rect.width)` |  |
| `（未分组）` | endTrackDrag | arrow | `endTrackDrag(e)` |  |
| `（未分组）` | endBoardDrag | arrow | `endBoardDrag(e)` |  |
| `（未分组）` | holdStart | arrow | `holdStart(e)` |  |
| `（未分组）` | holdEnd | arrow | `holdEnd()` |  |
| `（未分组）` | onDeviceOrientation | arrow | `onDeviceOrientation(e)` |  |
| `（未分组）` | updateKeyTilt | arrow | `updateKeyTilt()` |  |
| `（未分组）` | onKeyDown | arrow | `onKeyDown(e)` |  |
| `（未分组）` | onKeyUp | arrow | `onKeyUp(e)` |  |
| `（未分组）` | getRecipeByRef | arrow | `getRecipeByRef(ref)` |  |
| `（未分组）` | getPegPos | arrow | `getPegPos(row, col, W, H)` |  |
| `（未分组）` | rowH | arrow | `rowH(botY - topY)` |  |
| `（未分组）` | getBucketRect | arrow | `getBucketRect(bucketIdx, W, H)` |  |
| `（未分组）` | startX | arrow | `startX(W - totalW)` |  |
| `（未分组）` | syncCanvasSize | arrow | `syncCanvasSize()` |  |
| `（未分组）` | pulseMainSocket | arrow | `pulseMainSocket()` |  |
| `（未分组）` | renderAltarSockets | arrow | `renderAltarSockets()` |  |
| `（未分组）` | renderMiniPills | arrow | `renderMiniPills(m)` |  |
| `（未分组）` | renderTrayBar | arrow | `renderTrayBar()` |  |
| `（未分组）` | renderMagnetRow | arrow | `renderMagnetRow()` |  |
| `（未分组）` | mutCount | arrow | `mutCount(board.mutatedIndices || [])` |  |
| `（未分组）` | renderRefineToggleBtn | arrow | `renderRefineToggleBtn()` |  |
| `（未分组）` | syncViewModeDom | arrow | `syncViewModeDom()` |  |
| `（未分组）` | toggleHide | arrow | `toggleHide(el, shouldHide)` |  |
| `（未分组）` | renderRefineWorkspace | arrow | `renderRefineWorkspace()` |  |
| `（未分组）` | renderTallyAndAction | arrow | `renderTallyAndAction()` |  |
| `（未分组）` | renderAllDom | arrow | `renderAllDom()` |  |
| `（未分组）` | spawnParticles | arrow | `spawnParticles(x, y, color, count = 10, power = 2.6)` |  |
| `（未分组）` | ang | arrow | `ang(Math.PI * 2 * i)` |  |
| `（未分组）` | spd | arrow | `spd(0.5 + Math.random() * 0.9)` |  |
| `（未分组）` | formatMiniStarTag | arrow | `formatMiniStarTag(recipe)` |  |
| `（未分组）` | renderEvolutionComparisonPanel | arrow | `renderEvolutionComparisonPanel({ zeroGain = false } = {})` |  |
| `（未分组）` | completeEvolutionToSettled | arrow | `completeEvolutionToSettled(W, H, { zeroGain = false } = {})` |  |
| `（未分组）` | beginEvolutionCeremony | arrow | `beginEvolutionCeremony(W, H, instant = false)` |  |
| `（未分组）` | getPlinkoLayout | arrow | `getPlinkoLayout(W, H)` |  |
| `（未分组）` | spawnPhysicsBall | arrow | `spawnPhysicsBall(marble, layout)` |  |
| `（未分组）` | stepPhysicsBall | arrow | `stepPhysicsBall(ball, dt, layout, tilt, emitEffects = true)` |  |
| `（未分组）` | onBallLanded | arrow | `onBallLanded(ball, W, H)` |  |
| `（未分组）` | gain | arrow | `gain(ball.marble.weight || 1)` |  |
| `（未分组）` | finishInstant | arrow | `finishInstant()` |  |
| `（未分组）` | gain | arrow | `gain(ball.marble.weight || 1)` |  |
| `（未分组）` | startCeremony | arrow | `startCeremony()` |  |
| `（未分组）` | confirmAndExit | arrow | `confirmAndExit()` |  |
| `（未分组）` | drawFrame | arrow | `drawFrame(ts)` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | drawGuardrail | arrow | `drawGuardrail(rail)` |  |
| `（未分组）` | project3D | arrow | `project3D(wx, wy, wz)` |  |

## 巨型函数内部节点 (@section 标记)

### openPlinkoFusion

> **缺少 @section 标记**：建议补充内部导航节点。

### drawFrame

> **缺少 @section 标记**：建议补充内部导航节点。
