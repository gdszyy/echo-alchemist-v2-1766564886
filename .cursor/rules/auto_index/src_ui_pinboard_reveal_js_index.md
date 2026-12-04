# src\ui\pinboard_reveal.js 函数索引

> 自动生成于 2026-12-05 | 总行数: 605 | 函数数: 48 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| finitePoint | function | `finitePoint(point)` |  |
| validateInitialReveal | function | `validateInitialReveal(input, fallbackPegs)` |  |
| resolveAffectedPegs | function | `resolveAffectedPegs(affected, pegs)` |  |
| pegsReachedByWave | function | `pegsReachedByWave(affected, center, radiusProgress)` |  |
| scanTrailCount | function | `scanTrailCount(quality)` |  |
| whiteView | function | `whiteView(peg)` |  |
| readSeen | function | `readSeen(doc)` |  |
| writeSeen | function | `writeSeen(doc, seen)` |  |
| ensureStyles | function | `ensureStyles(doc)` |  |
| constructor | method | `constructor(game, options = {})` |  |
| _bindEvents | method | `_bindEvents()` |  |
| _prefersReduced | method | `_prefersReduced()` |  |
| _quality | method | `_quality()` |  |
| _isStatic | method | `_isStatic()` |  |
| _canStart | method | `_canStart()` |  |
| showInitial | method | `showInitial({ id, pegs, specialPegs, bounceChance, restored = false } = {})` |  |
| showEmpowerment | method | `showEmpowerment({ id, center, radius, element, affected, affectedPegs, guaranteedCount, extraProbability, pegs } = {})` |  |
| visualPeg | method | `visualPeg(peg)` |  |
| continue | method | `continue()` |  |
| skip | method | `skip()` |  |
| cancel | method | `cancel(reason = 'cancel')` |  |
| _rememberInitial | method | `_rememberInitial(id)` |  |
| _begin | method | `_begin(kind, id)` |  |
| _enterStaticInitial | method | `_enterStaticInitial()` |  |
| _showInitialStop | method | `_showInitialStop()` |  |
| _revealInitialThrough | method | `_revealInitialThrough(distance)` |  |
| _scheduleTick | method | `_scheduleTick()` |  |
| _cancelTick | method | `_cancelTick()` |  |
| _tick | method | `_tick(stamp)` |  |
| _advanceInitial | method | `_advanceInitial(elapsed, now)` |  |
| _advanceWave | method | `_advanceWave(now)` |  |
| _completeWave | method | `_completeWave()` |  |
| _finish | method | `_finish(reason)` |  |
| _text | method | `_text()` |  |
| _render | method | `_render(focusContinue = false)` |  |
| _positionCard | method | `_positionCard()` |  |
| _resolvePanelHost | method | `_resolvePanelHost()` |  |
| _ensureSection | method | `_ensureSection()` |  |
| _reduceMotion | method | `_reduceMotion()` |  |
| _observeHost | method | `_observeHost()` |  |
| _cleanupDom | method | `_cleanupDom()` |  |
| _drawScan | method | `_drawScan(ctx)` |  |
| _pointAtDistance | method | `_pointAtDistance(distance)` |  |
| _drawGlyph | method | `_drawGlyph(ctx, peg)` |  |
| _drawWave | method | `_drawWave(ctx)` |  |
| _onInfused | method | `_onInfused(payload)` |  |
| destroy | method | `destroy()` |  |
| attachPinboardReveal | function | `attachPinboardReveal(game, options = {})` |  |
