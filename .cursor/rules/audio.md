---
description: "音频系统的架构约定、延迟初始化机制、音效方法全览与调用分布"
globs: ["src/audio.js", "src/core.js", "src/music_engine.js", "src/audio/*.js"]
---

## 暗黑炼金 SFX 拟音

- 基础 18 槽、扩展 22 槽，生产清单 144 个 URL。自动加载先取基础每槽前两条，再取 12 个高频槽的首条，其余在使用时补载。显式 `applyProductionAudioPack(manifest)` 默认全量。并发上限为请求 4、解码 2，切包取消旧队列并隔离过期结果。
- `SoundManager` 在已就绪的变体中按清单顺序轮播，成功起音才移动游标。缺失、未就绪或纯合成模式保留合成回退。每个 Foley 只起一个采样源，独立走 peg、hall 或 master，不接 BGM 混响。碰钉与受击合并窗分别为 32、40 ms，总上限 20 个普通声部加 8 个优先保留位。释放调用 `dispose()`。
- 等待 `packReady` 可检查首批结果。`getAudioPackStatus().sfx` 返回基础、扩展与已加载槽数、失败和待处理文件数、解码字节数及实时声部计数。试听台用构造参数 `onSfxEvent` 观察就绪、起音、跳过、回退与结束，指定变体试听不消耗正式轮播位置。
- [独立试听台](../../docs/architecture/music_processing/dark_alchemy_sfx_audition.html) 复用生产方法和本地许可台账。运行 `node tests/validate_v17x_sfx_pack.mjs` 检查资产、路由、冷却、回退、回收与硬件 Chrome 实播。

## BGM 织体 v2

- 默认由 `BgmDirector` 从 `BgmPhrasePlanner` 消费 16 小节乐句（A、A′、B、Turn）。`bgm_counterpoint.js` 和 `bgm_groove.js` 只生成音符，沿用 Transport 的八小节切换边界。强拍不偏移，其余起音偏移不超过 8 ms 和 1/64 拍中的较小值。
- `role` 选择基础音色，`textureId` 表示演奏职责，`fixed` 区分持续层和运动层。战斗六档分别为 4/7/9/11/13/15 个角色，每小节平均 6/14/22/32/42/52 个事件。Hybrid 有母带时使用保守和声投影，不把推断和弦当成原曲实录。
- 控制器提供 `setTextureVersion(1|2)`、`setScoreSeed(seed)`、`getTextureDiagnostics()`、`setTextureSolo(ids)`、`setTextureMuted(ids)`、`subscribeTexture(listener)`。监听返回退订函数。乐谱种子默认 12086，原引擎 seed 只影响演奏扰动，不能改变计划。
- `BgmDepthRouter` 共享场景 IR，前中后景标称 Send 为 0.18/0.22/0.26，后景固定与运动发送分离。节点通过 `mix.own()` 登记。低音与底鼓保持单声道。
- `BgmVoiceBudget` 在创建声源前计入常驻图、活动与退场 Stem、旧声部和预约。提交核对实际成本，实时释放到最后一个源的 onended 才退账。High/Medium/Low 含预留的上界分别为 344/247/174 节点、60/39/24 振荡器、10/6/4 缓冲源。过渡最多占六个三节点精简槽。
- 仅在 v2 乐谱进入 Transport 时启用合奏频段、侧声道及电平补偿。切回 v1 恢复原五段 EQ、Q、声宽和输出增益。Stem、SFX 不经过此补偿。Med 在普通音色槽用尽时最多借用两个剩余容量的精简声部，不动过渡预留。
- 从仓库根目录执行 `node tests/validate_v17x_bgm_texture.mjs` 与 `node tests/validate_v17x_bgm_layer_alignment.mjs`。Node 的独立连接与包络探针不能替代 Chrome 分轨响度、低频相位、真实入口及耐久验证。
- `node tests/validate_v17x_bgm_offline_dsp.mjs --quick` 校验 v1 输入，复用 P0–P2，重渲 v2 P3、IR、单轨、压力音频和六个织体独听，按时间戳隔离到 `scratch/bgm_alignment_audio/v2_quick_*/`。原 60 项、独听折叠和 Demo 同参分别判断。实时三档测量用 `node tests/validate_v17x_bgm_texture_browser.mjs`，报告见 `docs/architecture/music_processing/bgm_alignment_offline_dsp_report.md` 的 v2 对照节。

## BGM 分层、切换与回收

- `HybridMusicController` 复用 `SoundManager.ctx`。音乐只用 `BgmTransport` 推进拍序，按 `currentTime` 计算位置，25 ms 唤醒，前瞻 120 ms。以 16 分音符为最小格，换速保持累计拍数。圣所、战斗、首领平静、首领狂暴的默认速度依次为 96、118、132、144 BPM。
- `hybrid + auto` 优先播放完整 MP3。原合成乐床等功率淡出，演奏总线继续叠加受控声部。`setArrangement('layered')` 只切音乐来源，不修改 Foley 配置。纯合成与缺轨回退使用同一套声部、时钟和 Boss 配置。不要将四首场景母带当作可独立静音的乐器分轨。
- 切轨前先读取 `isStemActive()`。缺配置、加载曾失败或解码未完成时，`activateScene()` 会先安排旧轨淡出，再返回 false。旧轨、合成床和叠加层必须共用小节边界的绝对时间。G25 在同一时间轴上检查两路归一化功率，不能单独比较两条曲线的中点。
- `setIntensity(0..1)` 接收连续值，`setIntensityLevel(0..5)` 请求离散档位。常规最多每小节升一级、每两小节降一级。试听可显式传 `{immediate:true}`。`setBossProfile`、`setRage`、`setCampaignActTheme` 由控制器转发。以 `getMusicDiagnostics()` 区分请求和已生效的配置。
- 受控引擎的首领身份、狂暴请求经所属控制器同步。更换身份默认沿用当前段落。已处于首领场景时重复选中该场景不重新预约切换，平静转狂暴先走 16 拍 `fx.4barRiser`，再由 `fx.dropTrigger` 落拍。压测分别记录切换请求与完成，后者须有目标配置提交、对应乐格调度及音频时钟已到的证据。
- `pauseVeil(true)` 只调运动层、680 Hz 低通和独立 0.65 湿声，恢复时继续当前拍。设备挂起用 `SoundManager.suspend()`，终止演奏用 `stop()`。`emitMusicEvent('roomClear')` 在乐段边界收束，`dropTrigger` 在下一小节强拍落地。转场干声和湿声单独回收，不借常驻混响拖长尾音。
- 同一音频块内，危险度和演出可能连续改变低通目标。重新安排指数曲线前，先读当前频率，取消尚未落地的自动化，再显式写入正值起点。用 440 Hz 无打击长音验证重定向途中不静音，不能只验最终频率。
- 碰撞在 `playHit` 与 `playEnemyHit` 合并前通知 Guard。120 ms 内 4/7 次和 180 ms 内 12 次分别令 BGM 衰减 1.5/3/4.5 dB。演出、微闪避和 Guard 取最小增益，不触碰 SFX 和用户音量。胶水压缩为 −18 dB、2.8∶1、12/220 ms，饱和 drive 1.42。音乐和总输出各使用立体声联动 `ea-bgm-true-peak`，工作线程不可用时保留直通并将峰值保护标为未启用。
- 两处限幅前都按 10 ms 时间常数跟踪 Mid 与 Side 的能量。交叉淡化等场合若 Side 能量超过 Mid，暂时收窄声像并保持左右声道之和不变。仅音乐层利用已有前瞻缓冲，在跳变达到 0.28 FS 且达到两侧邻近差分 RMS 的 8 倍时，对两个声道同位置的 16 采样区间做插值。SFX 不经过这段去脉冲处理。
- 质量档 High / Medium / Low 分别限制 360 / 260 / 180 个自有节点和 84 / 64 / 44 个振荡器。替换控制器时 `await music.dispose()`，释放音乐节点、待调度事件、计时器及失效的加载回调，不能关闭共享上下文。回归入口为 `tests/validate_v17x_bgm_*.mjs`，测量位置和复跑条件见 [离线报告](../../docs/architecture/music_processing/bgm_alignment_offline_dsp_report.md)。
- 浏览器 `--regression` 仅作短回归，不替代耐久采集。按 `part ?? role` 统计演奏部分，在同一乐句相位比较叠加层。复核时分别保留原始映射分歧、独立定位结果与波形分类，附近有事件不代表已完成相同事件的无操作对照。

## Tone Parameter Safety

- `SoundManager.playTone(freq, type, vol, dur)` must sanitize numeric inputs before passing them to Web Audio `AudioParam.setValueAtTime()` or ramp APIs.
- Gameplay callers can still pass derived values, but `freq`, `vol`, and `dur` must become finite fallback values inside `playTone` so a malformed recipe cannot crash the audio graph.

## Local sample preview layer

- `SoundManager` may preload local wav samples from `assets/audio-local/sfx/` and prefer them inside existing public methods such as `playShoot`, `playHit`, `playEnemyHit`, `playLightning`, `playExplosion`, `playPowerup`, `playEffect('split'|'shatter')`, `playMagic`, `playSlash`, and `playCollect`.
- Public callers must keep using the `audio` proxy methods. Do not create `Audio`, `AudioContext`, or `fetch` calls in gameplay/UI modules.
- Local sample files are a preview-only asset layer. `Audio_sample/` and `assets/audio-local/` must stay ignored by git, and sample files must not be uploaded to the remote repository unless the user explicitly approves an asset licensing/import task.
- Every sample playback path must keep synthesized Web Audio fallback behavior. If fetch/decode fails or a sample has not loaded yet, the old synthesized sound should still play.
- High-frequency sounds must keep debounce/cooldown protection through `lastPlayTime` or `_playSample(..., { cooldown })`.
- Cinematic SFX should be authored as layered recipes rather than one-shot replacements: combine a body/sub layer, a recognizable core sample, high-frequency detail/noise, a short transient, and a tail/reverb layer where useful.
- Use `sampleGroups` with round-robin and small random pitch/volume ranges for repeated combat sounds. Avoid one fixed wav for high-frequency triggers.
- Keep the public API stable; gameplay code should still call `playShoot`, `playHit`, `playEffect`, etc. Layering belongs inside `SoundManager`.
# 音频系统规范 (Audio System)

## 1. 架构约定

- **核心类**: `SoundManager`（`src/audio.js`）负责管理所有音效的播放、加载和状态，基于 Web Audio API 实现。
- **音频代理**: 模块导出的 `audio` 是一个 `Proxy` 对象，在 `SoundManager` 未初始化时所有方法调用静默失败，保证安全。
- **事件驱动**: 依赖 `EventBus` 进行解耦，避免与其他模块（如 `core.js`）产生循环依赖。
- **信号链路**: 所有音频节点 → `masterGain`（主音量 0.3）→ `DynamicsCompressor`（防爆音）→ 扬声器。

## 2. 延迟初始化机制

- **浏览器策略限制**: 现代浏览器禁止在用户交互前自动播放音频（Autoplay Policy）。
- **初始化链路**: `core.js` 捕获首次用户交互 → `new SoundManager()` → `_setAudioInstance(instance)` → 所有 `import { audio }` 的模块自动生效。
- **最佳实践**:
  - 不要在全局作用域直接实例化 `AudioContext`。
  - 播放声音前无需手动判断初始化状态，代理层已处理静默失败。
  - 需要确保 `AudioContext` 处于 running 状态时，调用 `audio.resume()`。

### 2.1 可选 clip-pack 启动边界

- `music_clip_packs.js` 是 boss/mined-brain 的可选增强，不得成为 `core.js` 的静态启动依赖；文件缺失、下载失败或 loader 抛错时，必须回退 legacy 音乐且继续创建全局 `game`。
- `core.js::loadClipPacks()` 通过受控动态 `import()` 加载并在内部捕获失败；不得把该调用改回顶层静态 import。
- 浏览器启动烟测至少确认主菜单首次交互后 `game` 可用、试炼场可进入；clip-pack 缺失只允许产生 warning，不得产生阻断页面的 module fetch error。

## 3. 原合成方法与调用分布（历史基线）

下表保留原合成层说明与旧调用统计。现行 Foley 槽位及冷却值以[制作台账](../../tools/sfx_pipeline/sfx_source_license_manifest.json)和[生产入口测试](../../tests/validate_v17x_sfx_pack.mjs)为准。

### 3.1 基础与控制

| 方法 | 签名 | 功能 | 备注 |
|------|------|------|------|
| `constructor` | `constructor()` | 初始化 AudioContext、masterGain、Compressor、noiseBuffer | 由 core.js 在首次交互后调用 |
| `createNoiseBuffer` | `createNoiseBuffer()` | 生成 2 秒白噪声缓冲区 | 内部使用，供 playLightning/playExplosion/playEffect('shatter') 复用 |
| `createRollingSound` | `createRollingSound()` | 创建弹球滚动持续音（噪声+低通滤波，速度驱动） | 返回含 `update(speed)` 和 `stop()` 的控制对象；必须在弹球销毁时调用 `.stop()` |
| `toggleMute` | `toggleMute()` | 切换静音状态，返回当前静音布尔值 | 通过 masterGain 控制全局音量 |
| `resume` | `resume()` | 恢复被浏览器暂停的 AudioContext | 在 game_phase.js 的游戏开始事件中调用 |
| `playTone` | `playTone(freq, type='sine', vol=0.3, dur=0.2)` | 通用基础音调 | 被 playCollect 等方法复用，也直接用于 UI 反馈 |

### 3.2 战斗音效

| 方法 | 签名 | 功能 | 防抖 | 调用次数 |
|------|------|------|------|----------|
| `playHit` | `playHit(type='normal', speed=5)` | 弹球打击音，类型：normal/bounce/cryo/pyro | — | 3 |
| `playShoot` | `playShoot()` | 射击音，square 波 600→200Hz | — | 2 |
| `playEnemyHit` | `playEnemyHit(hitType='normal')` | 敌人受击音，类型：normal/cryo/pyro/lightning | ✅ 50ms | 1 |
| `playLightning` | `playLightning()` | 闪电音效，白噪声+square 3000→200Hz | ✅ 80ms | 5 |
| `playExplosion` | `playExplosion()` | 爆炸音效，噪声+低通滤波+sine 低频冲击 | — | 5 |
| `playSlash` | `playSlash()` | 斩击音效，sawtooth+triangle 双振荡器叠加 | ✅ 60ms | 5 |

### 3.3 状态与特效音

| 方法 | 签名 | 功能 | 防抖 | 调用次数 |
|------|------|------|------|----------|
| `playPowerup` | `playPowerup(pitch=1)` | 能量提升音，sine 频率上扬，pitch 控制音调高低 | — | 20 |
| `playEffect` | `playEffect(type)` | 特殊效果音分发器，内含 6 种子类型（见下表） | — | 20 |
| `playMagic` | `playMagic()` | 魔法音效，sine 800→1200→600Hz 波动 | — | 2 |
| `playCollect` | `playCollect()` | 收集音效，等价于 `playTone(700, 'sine', 0.1, 0.4)` | — | 3 |

### 3.4 playEffect 子类型详表

| 子类型 | 触发场景 | 波形 | 频率特征 |
|--------|----------|------|----------|
| `bump` | 弹球碰撞钉子 | sine | 200→80Hz 下滑，0.1s |
| `freeze` | 冰冻效果触发 | sine | 2000→500Hz 下滑，0.3s |
| `burn_tick` | 燃烧 DoT 每跳 | sawtooth | 150Hz 短促，0.1s |
| `split` | 分裂/弹道分叉触发 | triangle | 600→900Hz 上扬，0.15s |
| `regen` | 敌人回血 | sine | 500→700Hz 上扬，0.25s |
| `shatter` | 破碎效果（冰冻击碎等） | 白噪声 | 爆发后快速衰减，0.25s |

## 4. 调用分布（按文件）

| 文件 | 调用次数 | 主要音效 |
|------|----------|----------|
| `src/entities.js` | 24 | playPowerup（插槽触发）、playSlash（近战）、playMagic（魔法弹）、createRollingSound（弹球滚动） |
| `src/combat_system.js` | 21 | playLightning/playExplosion（元素爆发）、playEffect（cryo/pyro/split/shatter）、playEnemyHit |
| `src/entities/enemy.js` | 12 | playEffect（regen/split/freeze/burn_tick，状态效果） |
| `src/game_phase.js` | 10 | playShoot（发射弹球）、playPowerup（回合警示）、playCollect（掉落收集）、resume |
| `src/ui/rune_launcher.js` | 6 | playTone（UI 交互反馈：选符文、确认、错误） |
| `src/spawn_system.js` | 4 | playEffect('split')（敌人分裂生成）、playPowerup（多播触发） |
| `src/game_system.js` | 3 | toggleMute（静音按钮）、resume、playTone（成就解锁） |
| `src/combat/damage_calc.js` | 2 | playLightning（连锁闪电）、playExplosion（元素反应爆炸） |
| `src/entities/projectile.js` | 1 | playSlash（飞行道具命中） |

## 5. 已知问题与修改规范

- **内存泄漏**: `createRollingSound` 返回的控制对象必须在弹球销毁时调用 `.stop()`，否则 BufferSource 节点不会自动释放。
- **并发限制**: 同时播放过多音效可能导致音频失真或被浏览器截断。已通过 `DynamicsCompressor` 和各方法内的 `lastPlayTime` 防抖机制缓解。
- **修改规范**:
  - 添加新音效时，必须在 `SoundManager` 中定义新方法，并通过 `audio` 代理统一调度。
  - 严禁在 UI 或业务逻辑中直接操作 `AudioContext` 或创建 `Audio` 对象。
  - 新增 `playEffect` 子类型时，在 `switch` 中添加新 `case`，并同步更新本文档的子类型详表（§3.4）。
  - 有并发风险的高频音效必须添加 `lastPlayTime` 防抖保护（参考 `playEnemyHit`、`playLightning`、`playSlash`）。

## 发布环境与本地试听

默认远征使用合成音效。浏览器首次操作不拉取本地制作机专有的采样或音乐片段加载器。使用已安装的开发音源时，在地址上加 `?localAudio=1`；缺少可选音源时，合成器仍可工作。
