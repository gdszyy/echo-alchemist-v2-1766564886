# src/audio.js 函数索引

> code-indexer 2.3.0 | 总行数: 1498 | 函数数: 60 | 语言: javascript
> Source SHA256: `01381997f85fc4118d6b4c76a2b2118fad2fd06bcdd5dfed9140ede34238caaf`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | clamp | function | `clamp(v, lo, hi)` |  |
| `（未分组）` | nowPerfMs | function | `nowPerfMs()` |  |
| `（未分组）` | SoundManager | class | `SoundManager()` |  |
| `（未分组）` | constructor | method | `constructor()` |  |
| `（未分组）` | _createReverbNode | method | `_createReverbNode(decay = 0.82, duration = 1.9)` |  |
| `（未分组）` | _connectToPegBus | method | `_connectToPegBus(node)` |  |
| `（未分组）` | _connectOutput | method | `_connectOutput(node, output = 'master', pan = 0)` |  |
| `（未分组）` | _canSpawnVoice | method | `_canSpawnVoice(priority = 'normal')` |  |
| `（未分组）` | _trackVoice | method | `_trackVoice(sourceNode)` |  |
| `（未分组）` | release | arrow | `release()` |  |
| `（未分组）` | _checkCooldown | method | `_checkCooldown(key, ms)` |  |
| `（未分组）` | scaleFreq | method | `scaleFreq(step = 0, octaveShift = 0)` |  |
| `（未分组）` | _preloadLocalSamples | method | `_preloadLocalSamples()` |  |
| `（未分组）` | _loadSample | method | `_loadSample(key)` |  |
| `（未分组）` | _rand | method | `_rand(min, max)` |  |
| `（未分组）` | _resolveRange | method | `_resolveRange(value)` |  |
| `（未分组）` | _pickSampleKey | method | `_pickSampleKey(keyOrGroup)` |  |
| `（未分组）` | _playSample | method | `_playSample(key, options = {})` |  |
| `（未分组）` | _playToneLayer | method | `_playToneLayer({ type = 'sine', freq = 220, endFreq = null, volume = 0.1, duration = 0.2, delay = 0, output = 'master', attack = 0.005,)` |  |
| `（未分组）` | _playNoiseLayer | method | `_playNoiseLayer({ volume = 0.08, duration = 0.18, delay = 0, output = 'master', filterType = 'lowpass', freq = 1400, endFreq = null, q =)` |  |
| `（未分组）` | _playBellNote | method | `_playBellNote(freq, { volume = 0.11, duration = 0.42, delay = 0, output = 'peg', pan = 0, shimmer = 0.35, priority = 'normal', } = {})` |  |
| `（未分组）` | createNoiseBuffer | method | `createNoiseBuffer()` |  |
| `（未分组）` | createRollingSound | method | `createRollingSound()` |  |
| `（未分组）` | update | method | `update(speed)` |  |
| `（未分组）` | stop | method | `stop()` |  |
| `（未分组）` | toggleMute | method | `toggleMute()` |  |
| `（未分组）` | resume | method | `resume()` |  |
| `（未分组）` | suspend | method | `suspend()` |  |
| `（未分组）` | setSfxVolume | method | `setSfxVolume(volume)` |  |
| `（未分组）` | setBgmVolume | method | `setBgmVolume(volume)` |  |
| `（未分组）` | playTone | method | `playTone(freq, type = 'sine', vol = 0.22, dur = 0.2)` |  |
| `（未分组）` | playHit | method | `playHit(type = 'normal', speed = 5, pan = 0)` |  |
| `（未分组）` | playShoot | method | `playShoot()` |  |
| `（未分组）` | playEnemyHit | method | `playEnemyHit(hitType = 'normal')` |  |
| `（未分组）` | playLightning | method | `playLightning()` |  |
| `（未分组）` | playExplosion | method | `playExplosion()` |  |
| `（未分组）` | playPowerup | method | `playPowerup(pitch = 1)` |  |
| `（未分组）` | playEffect | method | `playEffect(type)` |  |
| `（未分组）` | playMagic | method | `playMagic()` |  |
| `（未分组）` | playSlash | method | `playSlash()` |  |
| `（未分组）` | playCollect | method | `playCollect()` |  |
| `（未分组）` | playFusionPeg | method | `playFusionPeg(row = 0, col = 0, pan = 0)` |  |
| `（未分组）` | playFusionSlotLand | method | `playFusionSlotLand(mult = 0, pan = 0)` |  |
| `（未分组）` | playFusionOrbShowcase | method | `playFusionOrbShowcase(attrKey = 'damage', stepIdx = 0, amount = 1)` |  |
| `（未分组）` | playFusionCharge | method | `playFusionCharge()` |  |
| `（未分组）` | playFusionBurst | method | `playFusionBurst(totalGain = 1)` |  |
| `（未分组）` | playGachaShakerClink | method | `playGachaShakerClink(intensity = 0.7)` |  |
| `（未分组）` | playGachaGateOpen | method | `playGachaGateOpen()` |  |
| `（未分组）` | playGachaWheelSlot | method | `playGachaWheelSlot(kind = 'open')` |  |
| `（未分组）` | playGachaPinTick | method | `playGachaPinTick(row = 0, col = 0)` |  |
| `（未分组）` | playGachaRareSlowMo | method | `playGachaRareSlowMo(tier = 'rare', stage = 1)` |  |
| `（未分组）` | playGachaGoldenReveal | method | `playGachaGoldenReveal(tier = 'rare')` |  |
| `（未分组）` | playGachaWinChime | method | `playGachaWinChime(winIdx = 0, isMiracle = false, isLanding = false)` |  |
| `（未分组）` | playGachaEmberPity | method | `playGachaEmberPity()` |  |
| `（未分组）` | playRefineOutcome | method | `playRefineOutcome(succeeded = true, newlyDiscovered = false)` |  |
| `（未分组）` | playUiClick | method | `playUiClick(variant = 'tap')` |  |
| `（未分组）` | _setAudioInstance | function | `_setAudioInstance(instance)` |  |
| `（未分组）` | ensureAudioReady | function | `ensureAudioReady()` |  |
| `（未分组）` | get | method | `get(_target, prop)` |  |
| `（未分组）` | set | method | `set(_target, prop, value)` |  |
