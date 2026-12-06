# src/audio.js 函数索引

> code-indexer 2.3.0 | 总行数: 1048 | 函数数: 32 | 语言: javascript
> Source SHA256: `f47a2b44454b72f7dcb59c94d0a2385a5c79c005c2ee9b755d8668a4b8736723`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 模块导航 (@section)

> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；索引不固化行号。

| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |
|------|------|----------|--------|----------|
| `hit_normal` | 钉盘碰撞：triangle，速度驱动频率，接入 Reverb | （无函数） | 0 | `@section:hit_normal` |
| `hit_bounce` | 弹壁反弹：triangle，更高频，接入 Reverb | （无函数） | 0 | `@section:hit_bounce` |
| `hit_magic` | 魔法钉子：sine 上扬，直连 masterGain | `playShoot` → `playEffect` | 6 | `@section:hit_magic` |
| `effect_bump` | bump：弹球碰撞钉子，sine 200→80Hz + Reverb | （无函数） | 0 | `@section:effect_bump` |
| `effect_freeze` | freeze：冰冻效果触发，sine 2000→500Hz 下滑 | （无函数） | 0 | `@section:effect_freeze` |
| `effect_burn_tick` | burn_tick：燃烧 DoT 每跳，sawtooth 150Hz 短促 | （无函数） | 0 | `@section:effect_burn_tick` |
| `effect_split` | split：分裂/弹道分叉触发，triangle 600→900Hz 上扬 | （无函数） | 0 | `@section:effect_split` |
| `effect_regen` | regen：敌人回血，sine 500→700Hz 上扬 | （无函数） | 0 | `@section:effect_regen` |
| `effect_shatter` | shatter：破碎效果（冰冻击碎等），白噪声爆发 | （无函数） | 0 | `@section:effect_shatter` |
| `effect_venom_death` | venom_death：剧毒火焰溶解死亡，低频咕噜下滑 + 高通腐蚀噪声嘶嘶 | `playMagic` → `_setAudioInstance` | 4 | `@section:effect_venom_death` |

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | SoundManager | class | `SoundManager()` |  |
| `（未分组）` | constructor | method | `constructor()` |  |
| `（未分组）` | _createReverbNode | method | `_createReverbNode(decay = 0.8, duration = 2.0)` |  |
| `（未分组）` | _connectToPegBus | method | `_connectToPegBus(node)` |  |
| `（未分组）` | _preloadLocalSamples | method | `_preloadLocalSamples()` |  |
| `（未分组）` | _loadSample | method | `_loadSample(key)` |  |
| `（未分组）` | _rand | method | `_rand(min, max)` |  |
| `（未分组）` | _resolveRange | method | `_resolveRange(value)` |  |
| `（未分组）` | _pickSampleKey | method | `_pickSampleKey(keyOrGroup)` |  |
| `（未分组）` | _connectOutput | method | `_connectOutput(node, output = 'master')` |  |
| `（未分组）` | _playSample | method | `_playSample(key, options = {})` |  |
| `（未分组）` | _playToneLayer | method | `_playToneLayer({ type = 'sine', freq = 220, endFreq = null, volume = 0.1, duration = 0.2, delay = 0, output = 'master', attack = 0.004,)` |  |
| `（未分组）` | _playNoiseLayer | method | `_playNoiseLayer({ volume = 0.1, duration = 0.2, delay = 0, output = 'master', filterType = 'lowpass', freq = 1400, endFreq = null, } = {)` |  |
| `（未分组）` | createNoiseBuffer | method | `createNoiseBuffer()` |  |
| `（未分组）` | createRollingSound | method | `createRollingSound()` |  |
| `（未分组）` | toggleMute | method | `toggleMute()` |  |
| `（未分组）` | resume | method | `resume()` |  |
| `（未分组）` | suspend | method | `suspend()` |  |
| `（未分组）` | setSfxVolume | method | `setSfxVolume(volume)` |  |
| `（未分组）` | setBgmVolume | method | `setBgmVolume(volume)` |  |
| `（未分组）` | playTone | method | `playTone(freq, type = 'sine', vol = 0.3, dur = 0.2)` |  |
| `（未分组）` | playHit | method | `playHit(type = 'normal', speed = 5)` |  |
| `hit_magic` | playShoot | method | `playShoot()` |  |
| `hit_magic` | playEnemyHit | method | `playEnemyHit(hitType = 'normal')` |  |
| `hit_magic` | playLightning | method | `playLightning()` |  |
| `hit_magic` | playExplosion | method | `playExplosion()` |  |
| `hit_magic` | playPowerup | method | `playPowerup(pitch = 1)` |  |
| `hit_magic` | playEffect | method | `playEffect(type)` |  |
| `effect_venom_death` | playMagic | method | `playMagic()` |  |
| `effect_venom_death` | playSlash | method | `playSlash()` |  |
| `effect_venom_death` | playCollect | method | `playCollect()` |  |
| `effect_venom_death` | _setAudioInstance | function | `_setAudioInstance(instance)` |  |
