# src/ui/pinboard_reveal.js 函数索引

> code-indexer 2.3.0 | 总行数: 605 | 函数数: 54 | 语言: javascript
> Source SHA256: `51e9194b775fda4c9676db31a5c98748afaca995d7ac9cc303716ed065fe6e1a`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | finitePoint | arrow | `finitePoint(point)` |  |
| `（未分组）` | resolveBoardPeg | function | `resolveBoardPeg(item, board)` |  |
| `（未分组）` | validateInitialReveal | function | `validateInitialReveal(input, fallbackPegs)` |  |
| `（未分组）` | resolveAffectedPegs | function | `resolveAffectedPegs(affected, pegs)` |  |
| `（未分组）` | pegsReachedByWave | function | `pegsReachedByWave(affected, center, radiusProgress)` |  |
| `（未分组）` | scanTrailCount | arrow | `scanTrailCount(quality)` |  |
| `（未分组）` | empowermentSummary | function | `empowermentSummary(element, count, details = {})` |  |
| `（未分组）` | whiteView | function | `whiteView(peg)` |  |
| `（未分组）` | readSeen | function | `readSeen(doc)` |  |
| `（未分组）` | writeSeen | function | `writeSeen(doc, seen)` |  |
| `（未分组）` | ensureStyles | function | `ensureStyles(doc)` |  |
| `（未分组）` | PinboardRevealController | class | `PinboardRevealController()` |  |
| `（未分组）` | constructor | method | `constructor(game, options = {})` |  |
| `（未分组）` | active | method | `active()` |  |
| `（未分组）` | kind | method | `kind()` |  |
| `（未分组）` | _bindEvents | method | `_bindEvents()` |  |
| `（未分组）` | _prefersReduced | method | `_prefersReduced()` |  |
| `（未分组）` | _quality | method | `_quality()` |  |
| `（未分组）` | _isStatic | method | `_isStatic()` |  |
| `（未分组）` | _canStart | method | `_canStart()` |  |
| `（未分组）` | showInitial | method | `showInitial({ id, pegs, specialPegs, bounceChance, restored = false } = {})` |  |
| `（未分组）` | showEmpowerment | method | `showEmpowerment({ id, center, radius, element, affected, affectedPegs, guaranteedCount, extraProbability, pegs } = {})` |  |
| `（未分组）` | visualPeg | method | `visualPeg(peg)` |  |
| `（未分组）` | continue | method | `continue()` |  |
| `（未分组）` | skip | method | `skip()` |  |
| `（未分组）` | cancel | method | `cancel(reason = 'cancel')` |  |
| `（未分组）` | _rememberInitial | method | `_rememberInitial(id)` |  |
| `（未分组）` | _begin | method | `_begin(kind, id)` |  |
| `（未分组）` | _enterStaticInitial | method | `_enterStaticInitial()` |  |
| `（未分组）` | _showInitialStop | method | `_showInitialStop()` |  |
| `（未分组）` | _revealInitialThrough | method | `_revealInitialThrough(distance)` |  |
| `（未分组）` | _scheduleTick | method | `_scheduleTick()` |  |
| `（未分组）` | _cancelTick | method | `_cancelTick()` |  |
| `（未分组）` | _tick | method | `_tick(stamp)` |  |
| `（未分组）` | _advanceInitial | method | `_advanceInitial(elapsed, now)` |  |
| `（未分组）` | _advanceWave | method | `_advanceWave(now)` |  |
| `（未分组）` | _completeWave | method | `_completeWave()` |  |
| `（未分组）` | _finish | method | `_finish(reason)` |  |
| `（未分组）` | _text | method | `_text()` |  |
| `（未分组）` | _render | method | `_render(focusContinue = false)` |  |
| `（未分组）` | _positionCard | method | `_positionCard()` |  |
| `（未分组）` | _resolvePanelHost | method | `_resolvePanelHost()` |  |
| `（未分组）` | _ensureSection | method | `_ensureSection()` |  |
| `（未分组）` | _reduceMotion | method | `_reduceMotion()` |  |
| `（未分组）` | _observeHost | method | `_observeHost()` |  |
| `（未分组）` | _cleanupDom | method | `_cleanupDom()` |  |
| `（未分组）` | draw | method | `draw(ctx = this.canvas?.getContext?.('2d'))` |  |
| `（未分组）` | _drawScan | method | `_drawScan(ctx)` |  |
| `（未分组）` | _pointAtDistance | method | `_pointAtDistance(distance)` |  |
| `（未分组）` | _drawGlyph | method | `_drawGlyph(ctx, peg)` |  |
| `（未分组）` | _drawWave | method | `_drawWave(ctx)` |  |
| `（未分组）` | _onInfused | method | `_onInfused(payload)` |  |
| `（未分组）` | destroy | method | `destroy()` |  |
| `（未分组）` | attachPinboardReveal | function | `attachPinboardReveal(game, options = {})` |  |
