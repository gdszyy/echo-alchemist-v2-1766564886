# src/ui/gacha_ceremony.js 函数索引

> code-indexer 2.3.0 | 总行数: 2730 | 函数数: 47 | 语言: javascript
> Source SHA256: `c4e2762dd995065e2ac971f2030d105519cd3df1c17445656d5875461e5e239a`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 5 个超过 200 行的函数。

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | getGachaMarbleRarityTier | function | `getGachaMarbleRarityTier(ball)` |  |
| `（未分组）` | isHighRarityGachaBall | function | `isHighRarityGachaBall(ball)` |  |
| `（未分组）` | normalizeAngle | function | `normalizeAngle(ang)` |  |
| `（未分组）` | getGachaChamberConfig | function | `getGachaChamberConfig()` |  |
| `（未分组）` | resolveMinWhiteForRound | function | `resolveMinWhiteForRound(minWhiteByRound, round)` |  |
| `（未分组）` | resolveRelicMarblePools | function | `resolveRelicMarblePools(game)` |  |
| `（未分组）` | computeChamberDistribution | function | `computeChamberDistribution(game)` |  |
| `（未分组）` | addCount | arrow | `addCount(type, n)` |  |
| `（未分组）` | formatChamberDistributionSummary | function | `formatChamberDistributionSummary(plan)` |  |
| `（未分组）` | renderChamberCompositionChipsHtml | function | `renderChamberCompositionChipsHtml(plan)` |  |
| `（未分组）` | pushItem | arrow | `pushItem(type, count, opts = {})` |  |
| `（未分组）` | buildFunnelBag | function | `buildFunnelBag(plan, rng = Math.random)` |  |
| `（未分组）` | rollRelicGatedMarbles | function | `rollRelicGatedMarbles(game, count = 3, rng = Math.random)` |  |
| `（未分组）` | getArcadeGachaCandidateCount | function | `getArcadeGachaCandidateCount(game)` |  |
| `（未分组）` | makePreviewRecipe | function | `makePreviewRecipe(type)` |  |
| `（未分组）` | buildPhysicalChamberBalls | function | `buildPhysicalChamberBalls(game, domeR = 72, existingPlan = null)` |  |
| `（未分组）` | buildStage3PinboardGeometry | function | `buildStage3PinboardGeometry()` |  |
| `（未分组）` | quadBezierPoint | function | `quadBezierPoint(p0, p1, p2, t)` |  |
| `（未分组）` | createArcadeGachaEngine | function | `createArcadeGachaEngine(game, options = {})` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | rackSlotX | arrow | `rackSlotX(idx)` |  |
| `（未分组）` | emitSparks | arrow | `emitSparks(x, y, color, count = 10, spdScale = 1)` |  |
| `（未分组）` | a | arrow | `a(Math.PI * 2 * k)` |  |
| `（未分组）` | sp | arrow | `sp(1.6 + rng() * 3.0)` |  |
| `（未分组）` | emitFloatingTag | arrow | `emitFloatingTag(x, y, text, color)` |  |
| `（未分组）` | triggerRareSpotlight | arrow | `triggerRareSpotlight(ball, stage, bannerText, opts = {})` |  |
| `（未分组）` | bucketCenterPos | arrow | `bucketCenterPos(bucketIdx, radialOffset = 0, angOffset = 0)` |  |
| `（未分组）` | resolveWaterwheelEntry | arrow | `resolveWaterwheelEntry(b, emitEffects)` |  |
| `（未分组）` | finalizeMachineIfComplete | arrow | `finalizeMachineIfComplete(emitEffects)` |  |
| `（未分组）` | stepGachaPhysics | arrow | `stepGachaPhysics(dt, emitEffects = true)` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | simulateArcadeGachaRun | function | `simulateArcadeGachaRun(game = {}, options = {})` |  |
| `（未分组）` | openGachaDrawCeremony | function | `openGachaDrawCeremony(game, fallbackOrCount = 3, { onComplete = null } = {})` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | stopLeak | arrow | `stopLeak(e)` |  |
| `（未分组）` | clearDropFlyers | arrow | `clearDropFlyers()` |  |
| `（未分组）` | updateStageBar | arrow | `updateStageBar()` |  |
| `（未分组）` | applyPillState | arrow | `applyPillState(el, isActive, isDone)` |  |
| `（未分组）` | renderRevealTray | arrow | `renderRevealTray()` |  |
| `（未分组）` | launchChuteToPedestalDrop | arrow | `launchChuteToPedestalDrop(item, winIdx, chuteInfo)` |  |
| `（未分组）` | stepFlyer | arrow | `stepFlyer(now)` |  |
| `（未分组）` | markReady | arrow | `markReady()` |  |
| `（未分组）` | finishInstantPhysics | arrow | `finishInstantPhysics()` |  |
| `（未分组）` | triggerDownwardPanAndExit | arrow | `triggerDownwardPanAndExit()` |  |
| `（未分组）` | computeTargetCameraY | arrow | `computeTargetCameraY(viewH)` |  |
| `（未分组）` | focusY | arrow | `focusY(spotBall && !(spotBall.state === 'won' && spotBall.droppedOutOfChute))` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | drawArcadeMachine | arrow | `drawArcadeMachine(ctx, W, H, ts)` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | offsetX | arrow | `offsetX(W - TRACK_W * scale)` |  |
| `（未分组）` | drawZoneBanner | arrow | `drawZoneBanner(y, label, accent)` |  |
| `（未分组）` | draw | arrow | `draw(ts)` |  |

## 巨型函数内部节点 (@section 标记)

### createArcadeGachaEngine

> **缺少 @section 标记**：建议补充内部导航节点。

### stepGachaPhysics

> **缺少 @section 标记**：建议补充内部导航节点。

### openGachaDrawCeremony

> **缺少 @section 标记**：建议补充内部导航节点。

### focusY

> **缺少 @section 标记**：建议补充内部导航节点。

### drawArcadeMachine

> **缺少 @section 标记**：建议补充内部导航节点。
