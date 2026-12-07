# src/music_engine.js 函数索引

> code-indexer 2.3.0 | 总行数: 1395 | 函数数: 62 | 语言: javascript
> Source SHA256: `0f7f7cfe7ed33c30b5f75322236c1dfb6d77089a23777f482b63c3d30b14087f`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | MusicEngine | class | `MusicEngine()` |  |
| `（未分组）` | constructor | method | `constructor(soundManager)` |  |
| `（未分组）` | _noteFreq | method | `_noteFreq(semis)` |  |
| `（未分组）` | _absNoteFreq | method | `_absNoteFreq(semis)` |  |
| `（未分组）` | _currentBarSpec | method | `_currentBarSpec()` |  |
| `（未分组）` | _isSanctuary | method | `_isSanctuary()` |  |
| `（未分组）` | setSceneMode | method | `setSceneMode(mode)` |  |
| `（未分组）` | _makeSoftClipCurve | method | `_makeSoftClipCurve(k = 1.6)` |  |
| `（未分组）` | _syncDelay | method | `_syncDelay()` |  |
| `（未分组）` | playKick | method | `playKick(t, gain = 0.85)` |  |
| `（未分组）` | playHarpsichordPluck | method | `playHarpsichordPluck(t, freq, gain = 0.28, dur = 0.38)` |  |
| `（未分组）` | playGlassHarmonica | method | `playGlassHarmonica(t, freq, dur = 1.45, gain = 0.18)` |  |
| `（未分组）` | playBass | method | `playBass(t, freq, dur = 0.26)` |  |
| `（未分组）` | duck | method | `duck(t)` |  |
| `（未分组）` | playHat | method | `playHat(t, open = false, gain = 0.45)` |  |
| `（未分组）` | playShaker | method | `playShaker(t)` |  |
| `（未分组）` | playAnvilRim | method | `playAnvilRim(t, gain = 0.22)` |  |
| `（未分组）` | playOoh | method | `playOoh(t, freq, dur = 0.65, dest = null)` |  |
| `（未分组）` | playScreech | method | `playScreech(t, carrierFreq, dur = 0.48)` |  |
| `（未分组）` | _startDrone | method | `_startDrone()` |  |
| `（未分组）` | _retuneDrone | method | `_retuneDrone(t)` |  |
| `（未分组）` | _stopDrone | method | `_stopDrone()` |  |
| `（未分组）` | riser | method | `riser(dur = 1.2)` |  |
| `（未分组）` | downlifter | method | `downlifter(dur = 1.0)` |  |
| `（未分组）` | impact | method | `impact()` |  |
| `（未分组）` | playTom | method | `playTom(t, freq = 146.83, gain = 0.58)` |  |
| `（未分组）` | drumFill | method | `drumFill()` |  |
| `（未分组）` | finalCue | method | `finalCue()` |  |
| `（未分组）` | _bossProfiles | method | `_bossProfiles()` |  |
| `（未分组）` | applyBossProfile | method | `applyBossProfile(bossId, opts = {})` |  |
| `（未分组）` | clearBossProfile | method | `clearBossProfile()` |  |
| `（未分组）` | setSection | method | `setSection(sec, snap = false)` |  |
| `（未分组）` | setRage | method | `setRage(on)` |  |
| `（未分组）` | _scheduleBass | method | `_scheduleBass(s, t, barSpec)` |  |
| `（未分组）` | _scheduleSignatures | method | `_scheduleSignatures(s, t, phrase)` |  |
| `（未分组）` | _vocalChop | method | `_vocalChop(t, freq, n = 6, span = 0.3)` |  |
| `（未分组）` | _glassBell | method | `_glassBell(t, freq)` |  |
| `（未分组）` | _onBarStart | method | `_onBarStart(t)` |  |
| `（未分组）` | _bassStepActive | method | `_bassStepActive(s)` |  |
| `（未分组）` | _scheduleStep | method | `_scheduleStep(s, t)` |  |
| `（未分组）` | _scheduler | method | `_scheduler()` |  |
| `（未分组）` | start | method | `start()` |  |
| `（未分组）` | stop | method | `stop()` |  |
| `（未分组）` | setIntensity | method | `setIntensity(v)` |  |
| `（未分组）` | _applyIntensity | method | `_applyIntensity()` |  |
| `（未分组）` | setThreat | method | `setThreat(p)` |  |
| `（未分组）` | setThreatToBoss | method | `setThreatToBoss(on)` |  |
| `（未分组）` | _startApproach | method | `_startApproach()` |  |
| `（未分组）` | _stopApproach | method | `_stopApproach()` |  |
| `（未分组）` | _rideApproach | method | `_rideApproach()` |  |
| `（未分组）` | _applyThreatToDrone | method | `_applyThreatToDrone()` |  |
| `（未分组）` | _zoneOf | method | `_zoneOf(p)` |  |
| `（未分组）` | _updateThreatZone | method | `_updateThreatZone()` |  |
| `（未分组）` | onThreatZone | method | `onThreatZone(zone, dir)` |  |
| `（未分组）` | _alarm | method | `_alarm()` |  |
| `（未分组）` | _heartbeat | method | `_heartbeat(t, gain)` |  |
| `（未分组）` | setVolume | method | `setVolume(v)` |  |
| `（未分组）` | getVolume | method | `getVolume()` |  |
| `（未分组）` | setBpm | method | `setBpm(b)` |  |
| `（未分组）` | glideBpm | method | `glideBpm(b)` |  |
| `（未分组）` | setRootFreq | method | `setRootFreq(f)` |  |
| `（未分组）` | isPlaying | method | `isPlaying()` |  |
