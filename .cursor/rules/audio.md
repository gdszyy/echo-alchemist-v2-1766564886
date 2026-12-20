---
description: "音频系统的架构约定、延迟初始化机制、音效方法全览与调用分布"
globs: ["src/audio.js", "src/core.js", "src/music_engine.js", "src/audio/*.js"]
---

## 正式 BGM · 《灰烬圣咏》原生四轨

- 游戏启动时由 `src/core.js` 选择 `multiStems: true`。清单为 [astra_ost/manifest.json](../../assets/audio/astra_ost/manifest.json)。默认模式只预解码圣所四轨，不创建可发声的上下文。首次交互后才起播，其他场景按需加载。旧共享清单只给 SoundManager 加载 Foley，调试 reload 也遵守这一边界。未启用多轨的控制器仍支持原来的 `loadManifest(manifest)`。
- 四条循环源共用一个音频时间戳。32 小节各含四拍，圣所与战斗同为 114 BPM，按上一组的循环位置接续。首领的 ID 不覆盖平静与狂暴的场景选择。跨 BPM 时保留乐句拍位，鼓与低音在独立增益节点上用 96 ms 交叉淡化，旋律沿用长淡化。按新鼓轨首拍触发一次 260 ms 的轻击，通过鼓轨增益，静音或暂停时不触发。混响发送短暂升到 0.23 再归零。常态低通为 18 kHz，危险度最大为 4.2 kHz，暂停面纱仍为 680 Hz。
- 等待解码时保持静音或保留已在播放的组。先尝试其他可用的完整四轨组，仅当原生路径不可用或手动选择 synth 时启动合成时钟。旧请求完成只能填充缓存，不能重新接管。组装任一源失败需回收已创建的节点。
- [离线渲染入口](../../tools/astra_bgm_composer/compose_echo_ost.py)使用 64 位 Python、NumPy、SciPy、SoundFile 和 imageio-ffmpeg。执行 `python -X utf8 tools/astra_bgm_composer/compose_echo_ost.py`。V2 仅离线读取 `scratch/bgm_cc0_sources/pool/{vsco2,vcsl,vocal,robj}` 下的 CC0 WAV，不把原采样打入游戏。按录音组校正八度，按力度选层并轮换 take。短弓以 2 ms RMS 的 10% 起振点和峰值校准，门长为谱面时值的 81%。大提琴来自 Cello Section，独奏小提琴来自 Solo Violin。按主奏、伴奏、铜管、合唱、鼓和低音分别做立体声卷积与循环尾音回卷，圣所主奏起音自动压低伴奏 3.5 dB。合并成四轨后共用一次联动峰值保护。清单记录解码后全开叠加的 EBU R128、True Peak、频段能量占比、左右相关性、首尾差和各轨 RMS。分轨试听用[控制台](../../docs/architecture/music_processing/multi_stem_studio_demo.html)。
- V2.1 在鼓接力与旋律淡化之间为两组总线共同留出余量，进入干湿分流之前生效。前 96 ms 平滑进入，L3 系数 0.78、L5 系数 0.68，淡变进度 62% 后恢复，结束时为 1。稳态不受影响。运行 `python -B -X utf8 tools/astra_bgm_composer/audit_transitions.py` 用 Chrome 离线上下文复测四条跨速路径、L3/L5、每首全部 128 拍，检查干声、包含大教堂卷积的干湿总和、分轨主输出三个位置。四倍过采样覆盖交接后 3.30 秒，包括发送归零后的混响尾声。逐拍读数在 `tmp/codex/REQ-20261220-astra-ost-v21/transitions.json`。
- 声部自验运行 `python -B -X utf8 tools/astra_bgm_composer/audit_parts.py`。短弓测独立干声，大提琴测每次落点起 80 ms 的主伴奏总线（含空间返回，母带前）。圣所采用 3.5 dB 闪避，额外推子校正限制在 ±2.25 dB，主伴奏差按 73 音的中位值验收。成品自验运行 `python -B -X utf8 tools/astra_bgm_composer/audit_mix.py`，可加 `--listen <目录>` 导出 24 位 FLAC。按 four_masters、L3 与场景增益重建。频谱直接对解码文件做 8192 点 Hann 分析，仅在节拍和分段分析时移除 46 ms 预卷。狂暴第 17–20 小节另验逐小节响度和对第 21–24 小节的响度落差。400 ms 滑窗按单个采样帧步进，覆盖整首狂暴，包括第 16 小节向蓄力段的衔接与循环接缝。
- `node tests/validate_v22x_bgm_multi_stem.mjs` 调用独立的 Python 解码校验和项目硬件 GPU Chrome 入口。门禁含实际游戏的首个 BGM 信号、8 秒启动观察、旧资源请求、首领事件、试听台及节点回收。首声时间为本地浏览器观测，不等于线上网络时延。

下文关于单轨、合成器和采样编排的规范适用于未启用原生四轨的兼容入口。

## Phase 8 · v2 采样与 64 小节编排

- 默认 `auto` 在 v2 的真乐器、主旋律、Layered、Modern 组合且工作集就绪时进入 `macro64`。同一演奏中的混音切换不重置拍序。显式 `phrase16` 可复查原谱，`macro64` 可让 Classic 与 Modern 比较同一份总谱。母带、合成器和未就绪的采样库不强开新编排。
- v2 主旋律采样从 Modern 热切到 Classic 时，`phaseMix` 退至 0，`slewGuard` 继续保护当前演奏中的鼓击。播放和尾音结束、整轨接管或进入 Hybrid 时解除保护。直接启动 Classic 不开启该保护，SFX 不参与。
- `getMacroFormState()` 的 `barInForm` 为 1–64，`cycle` 为 0–3。呈示、驱动、高潮、回落、蓄势、爆发分别从 1、17、33、49、57、61 小节开始。用 `seekMacroBar(57, {quantize:'1bar'})` 跳到下一小节，按实际落点更新显示，不重启 Transport。`getMacroDiagnostics()` 区分编排、画质、保护省略与调度拒绝。
- `setDrumMonitorMode('normal'|'solo'|'mute')` 过滤发声并淡出已在播放的互斥声部。工作台可选 F4、F8、F12、F16、F60、F64 调用 `triggerDrumFillPreview(id)`；转场优先，取消用 `cancelDrumPreview()`。工作台转发 `bgm:` 前缀的 formChanged、formSeekRequested、formSeekLanded、drumMonitorChanged、drumFill、drumHit、hatChoke、formBudget。击打缓存上限 128，面板显示沿用 125 ms 刷新周期，隐藏时停止绘制。
- B2 的混音对照校验每个事件的 ID、音高、角色、实际 zone、RR、时值与切镲后的停止时间。MM07 在相同 Drive 窗口（17–26 小节，去前两小节）比较 L0–L5。旧版七组力度用独立的 16 小节参照。B3 的稳态仍从开头渲染 18 小节去前两小节，完整曲式与 64→1 接缝独立测量，不代替稳态。
- `validate_v21x_bgm_punch_form.mjs` 检查编排和物理预算；`validate_v21x_bgm_punch_form_dsp.mjs` 检查实录与负控，成功后串行调用 v2 版 TR03 与 TR08；`validate_v21x_bgm_punch_form_browser.mjs` 检查实播、监听隔离、跳段和释放。只执行 `python -B tests/bgm_punch_form_metrics.py --self-test` 不会启动浏览器，也不代替真机。
- `previewDrumFill(16|64, {repeat:1})` 从前一小节的后两拍进入，播放完整过门和后一小节的前两拍。重复或取消沿用原 Transport，`bgm:formChanged` 的 `effectiveBeat` 标明半小节切入点。共享主题和主奏按同一拍起音。鼓件在裁剪、预算与保护过滤后按奏法编号，独立于解码完成和回收回调。
- **Phase 8 Erratum E2（#183）** 仅 v2 TR03 按落点前 1.5 秒至后 2 秒量接缝。先在全窗连续求差分，前后两帧分析窗完整落在同一侧才计入该侧基线，跨边界步进计入接缝。接缝最大步进减去两侧稳态最大步进中的较大者，oct、backing、low、LU 上限分别为 0.25 octave、2.5 dB、3.0 dB、2.0 LU。保留全窗原始读数、七项安全检查和全部负控。可用 `node tests/validate_v21x_bgm_transition_dsp.mjs --self-test` 独立验证检测器。
- **Phase 8 Erratum E3（#183）** 仅 v2 已全量校验且主旋律 M/M2/M3 均实际采用 `macro64` 时，G05 的 4–16 kHz 正向上限为 Combat / Boss Rage +6.5 dB、Sanctuary +0.60 个百分点。Boss Calm 与其他频段不变。G11 峰均比差值允许 −1.5 至 +2.5 dB，表 6-3 仅峰均比上限增 1 dB。v1、Legacy、`phrase16` 和缺少证据的记录仍按原限值检查。
- Combat / Boss Calm / Boss Rage 在呈示、驱动、高潮与爆发段保留四拍根音和首拍短弓的不同采样。已有持续低音的小节不叠加，回落和蓄势段不新增根音。Combat 呈示段加重根音，圣所转入时由根音衔接短弓，狂暴转入时随混音进度收敛过门军鼓。沿用原声部预算及舞台通道。

## T15c 演奏与混音对照（phrase16 历史参照）

- 仅 Modern 在原谱生成后叠加 Combat 鼓组和 L5 铜管，再交转场桥过滤。演奏偏移由种子与音符身份决定，不移动 Transport。主拍、低音、主题和交接保持网格定位。Combat 十小节 L0–L5 依次计划 105、165、184、233、263、283 音。
- 混音器统一处理场景及强度增益、明亮度；工作台等响补偿只作用于监听增益。按 M 同拍切换，盲听期间对外显示 X/Y，揭晓后恢复配置名称。工作台通过 `bgm:mixProfileRequested`、`bgm:mixProfileChanged`、`bgm:mixDiagnostics`、`bgm:mixCalibration`、`bgm:mixFallback` 通知控制与读数，隐藏时停止绘制和请求仪表数据。
- `node tests/validate_v20x_bgm_modern_mix_browser.mjs` 在真 Chrome 检查 80 次热切、配对 PCM、100 次交叉切换与 100 次播放器回收。加 `--endurance` 执行 MM12 的 30 分钟、至少 240 次操作。短跑不能代签耐久项。

## T15b 主旋律混音

- 整轨与合成床共用末级限幅器。仅在 Modern 引擎启动或实际排程采样后开启 `phaseMix`，离线首音从零时刻启用。仅加载音色库、独立母带、Hybrid 和整轨淡出期间均旁路 Modern 相位及斜率保护，保留原真峰限幅与去爆音处理。
- 采样就绪且没有整轨接管时，`leitmotif + sample` 默认使用 Modern。用 `?bgmMix=classic` 或控制器 `setMixProfile('classic')` 同拍对照，`setMixProfile('modern')` 切回。Legacy、振荡器和整轨接管时仍为 Classic。`getMixProfile()` 返回有效配置，`getMixDiagnostics()` 区分 Worklet 与原生降级。
- `ea-bgm-stage-v1` 替换原 Echo 增益节点，保留回声与暂停控制。低档使用共享舞台声像，不加逐音声像节点。主奏和伴奏的观测端口为 5、6，不可回送到产品总线。
- Modern 在处理器内扩散非主题拨弦和金属打击的高频起音，低频基音保持直达。狂暴段随场景渐入额外的 103 ms 全通反射，不新增音频节点。圣所按 3.4 kHz 附近的短长包络差调节拨弦反差，四路干声和两个分析端口共用同一增益曲线。仅从圣所进入首领时，前两拍新音的起音在 0.9 秒内渐回原电平，短音按剩余门长衔接释放。
- MM01 勘误 E1（#167）仅适用 Boss Calm。以包络后的真实分轨为准，Modern 相对 Classic 的 post 至少改善 0.25 dB，同次 Modern 的 post 相对 pre 至少改善 1 dB（报告字段 `stageImprovementDb`）。两项同时满足，且原绝对区间不变。
- `node tests/validate_v20x_bgm_modern_mix.mjs` 检查处理器、节点账与热切。宿主机串行运行 `node tests/validate_v20x_bgm_modern_mix_dsp.mjs` 与 `node tests/validate_v19x_bgm_transition_dsp.mjs` 检查真实分轨与转场。原生降级读数不能代替真机分轨。

## T14 主旋律音色与空间调校

- [试听台](../../docs/architecture/music_processing/dark_alchemy_music_layer_demo.html)的「主旋律音色与空间调校」仅在贯穿主旋律谱启用。控制器、MusicEngine 和 `window.bgmLab` 都提供 `getLeadTimbre()`、`setLeadTimbre(id)`、`getLeadFx()`、`setLeadFx({reverb,delay})`。过渡诊断同时返回 `leadTimbre` 与 `leadFx`。
- `LEAD_TIMBRE_PRESETS` 共用六档。默认 `relay` 按场景交接。其余为 `harpsichord_bell`、`glass_bell`、`organ_choir`、`warm_cello`、`dark_brass`。音色从下一未排程的主音起变更，只整体移八度，不重置乐句或改变 Boss 独立主题。圣所圆号用首领平静段的发声配方。拨弦与钟按短采样可用时长限门，主音保留 260 ms 两段释放。
- 两个发送各自接受 0–1.5 有限数，允许单项更新，默认混响 0.65、延迟 0.42。40 ms 时间常数平滑调节，双零关闭主音发送，已有尾音自然衰减。暂停帷幕临时收起发送，不覆盖用户值。只为新谱增加两个归入 BgmMix 的共享 GainNode，复用含 16 ms 预延迟的 BGM 大教堂 IR 和 3800 Hz 阻尼的八分／附点八分立体声延迟，不接 SFX。原谱不创建这些节点。
- 换色后按同拍、同乐器、同音高合并。普通伴奏让位于主音。Boss 主题与主音共用单个声源时保留主题共振峰和主音双发送，门长、释放分别取较长者。新谱 `barCut` 在小节落点同步三路延迟，用户切干或暂停会取消尚未生效的发送恢复事件。
- TR04/TR06 核对三档六种音色、四场景、Low 满载换房、同音合并的实际停源与连接、延迟抽头和发送时间线。TR07 在真 Chrome 上核对连播换音色、移动布局，以及同一大提琴音符结束后的干声、推荐空间、纯混响、纯延迟尾音 PCM。

## T13 贯穿主旋律和拍域转场

- 游戏构造器和原版对照保留 `legacy` 谱与原切换方式。生产控制器支持 `?bgmScore=leitmotif&bgmArrangement=layered`。程序入口先完成生产包的 `loadSamples(manifest)`，再调用 `setScoreMode('leitmotif', {transitionMode:'seamless'})`、`setArrangement('layered')`、`setVoiceEngine('sample')` 并启动。单独选 `barCut` 可在小节线直接换场。声音后端、整轨许可、乐谱和过渡策略互不替代，Foley 模式不跟随乐谱。
- [主旋律与丝滑转场试听台](../../docs/architecture/music_processing/dark_alchemy_music_layer_demo.html)默认选 `leitmotif + seamless + layered + sample`。点击开始或任一演练以解锁音频。可用 `bgmScore=legacy`、`bgmTransition=barCut`、`voiceEngine=synth` 分别覆盖，`mode=sample_scene` 保留同谱 B/C 对照。A/B 固定参考与 S1–S4 仍有独立入口，不拿母带模拟变速。
- `window.bgmLab.runLeitmotif('L5')` 返回演练 Promise，L1–L4 为单段，`rapid` 为连切。演练用同一 Transport 的拍域事件，不由画帧定时。手动 `requestMusicalScene({scene, level, bossId})` 返回引擎句柄，按 `finished` 判断结果。`getTransitionState()`、`getTransitionDiagnostics()` 和 `getLeitmotifDiagnostics()` 分别提供过渡状态、引擎快照和工作台进度。`cancelLeitmotif()` 撤销剩余步骤，`stop()` 另停播。可视化只读，隐藏页面暂停绘图。盲听不显示后端与采样详情。
- TR07 运行 `node tests/validate_v19x_bgm_leitmotif_browser.mjs`。真 Chrome 通过独立 AudioWorklet 在 `bgmToneBus` 读双声道 PCM，逐一核验十二方向、五个演练、乐器独听、预设、快速取消、移动宽度与释放。静音反例必须被拒，不能以成功事件替代实际输出。
- `bgm_leitmotif.js` 以 D2 为调性中心。绝对小节决定 A、A′、B、Turn 及当前和弦，换场保留乐句相位。结构音用 `motifCycle / motifIndex / structuralMidi / octaveShift` 对齐。Rage 仅高八度、减时和配器变化，`modulationSemis` 限 0。Boss 主题使用自己的节奏、乐器、共振和释放，遇到同音同源共用声源。严格采样路径拒绝隐式折返及振荡器补音，检查选区不会触发下载。
- `requestMusicalScene({scene, bossId, level})` 返回可取消的句柄。引擎按已排格与 128 ms 安全线选取落点，最后 2–4 拍续留共同音，末两格按目标音色拾音。已有 FX 占用时让出落点，不重复打击。每代只保留一个待提交目标。等待采样、暂停和快速改向都不得重启 Transport。需等待听觉交接结束时等 `handle.finished`，不能把排入队列当作完成。
- 自由引擎的 96/118/132/144 BPM 用半余弦拍域曲线，通过积分与逆映射换算秒。改向先连续制动，不叠加多个制动段。房间至多两间，宽度、均衡、发送和层增益在 4 或 8 拍内接力。实际 MP3 接管保持 playbackRate=1，走原锁速与等功率交叉淡化，不对录音做变速。
- `getTransitionDiagnostics()` 提供当前与目标 BPM、分段、乐句、和声、拾音、交接及混音状态。用 `subscribeTransition` 接收桥事件，`subscribeTexture` 接收谱面与逐音事件；释放时取消订阅。工作台 UI 属于 T13c。
- v1 历史回归入口 `node tests/validate_v19x_bgm_leitmotif_transitions.mjs`。v2 的转场和稳态由 `node tests/validate_v21x_bgm_transition_dsp.mjs` 串行执行。TR01–TR06 同时检查谱面、时间、采样、改向与实际预算，并调用 `validate_v19x_bgm_transition_dsp.mjs` 在本地 Chrome 渲染四路 PCM。逐窗数据和事件位于 `scratch/bgm_sample_audit/tr03_*.json`。旧版多采样回归与新谱转场验证分列，不能用其中一项代签另一项。
- 新谱 Synth 按核心与伴奏分配复音。主题、主旋律和优先级 ≥85 的结构音优先，压力下先简化倍音。Low 的单正弦查表声源计入 BufferSource，所有后端仍按实际节点收费，过渡保留位不借给伴奏。TR06 实时段宜单跑，宿主负载不抵扣迟到格。
- 未起播的整轨撤销时同步取消接管自动化，纯引擎从当前变速曲线连续改向。预警一旦交由过渡桥管理，采样预检失败或请求被替代时撤销同批效果与落点，不改走旧版 Boss 回调。诊断和声跟随小节内的挂留解决。
- TR03 对每帧起点检查 30 ms 静音，高频候选同时检查实际起音与无打击伴奏，不能仅按时间邻近豁免。通过后默认执行 `node tests/validate_v19x_bgm_leitmotif_dsp.mjs`，独立渲染四场景新谱 Sample 各三次及母带、Synth、Hybrid 对照。跳过渲染、缺 PCM 或缺场景都失败。新谱稳态 60 项仅是 TR08 的一部分，不替代旧谱和冻结回归。

## BGM 多采样运行时

- `HybridMusicController.setAudioMode('hybrid'|'synth')` 决定整轨与 Foley 包策略，`setArrangement('auto'|'layered')` 决定是否允许整轨接管，`setVoiceEngine('sample'|'synth')` 只决定谱面声部的发声方式。默认请求 sample，读取 `getVoiceEngine()` 得到请求值，实际命中与回落读 `getMusicDiagnostics()`。
- 生产入口先给 SoundManager 应用生产包，再把同一输入或其归一化结果交给控制器。即使新包缺少有效的 instruments，也要换代、取消旧请求、清空采样缓存和采样均衡。仅装载 Stem 时传 `{samples:false}`，独立控制器可用 `loadManifest(manifest,{samples:true})` 或 `loadSamples(manifest)` 显式绑定采样。加载期间不要阻塞拍序。非活动代的解码不得写回，销毁后不得起音。
- `bgm_sampler.js` 逐级验证入口、版本清单与样本的 SHA-256。首次取圣所前四小节所需的至多 24 个文件，再补圣所、战斗和 Boss。请求和解码并发分别不超过 4、2，解码缓存上限为 72/48/28 MiB。单角色失败只回退该角色。先按 Recipe 折返八度，再按键域和奏法选区。音分只补偿一次，循环点用秒。
- 就绪要求三层清单角色计数一致、ID 和 URL 归属正确、可演奏键域与奏法连续且所需缓冲已驻留。同一 AudioContext 重载同一有效包时，核对包哈希、入口指纹和角色计数后复用已解码缓冲及其占用引用。缺失或无效的采样清单以及换包均须换代清空。
- `instruments.version` 为 1 时仍可读 124 条旧包，为 2 时必须是 144 条（108 条旋律与 36 条打击）。v2 沿用 109 条原始 OGG，替换 11 条拨弦和 4 条 Crash/Gong，另增 10 种打击各两个变体。发布后按 `packHash` 定位，不跨版本扫描目录。
- High 保留 strings、choir、cello 共 57 个立体声音区。Medium 和 Low 全部下混为单声道。Low 保留打击和拨弦的起音带宽，其他声部在 48 kHz 下采用 17 个非零系数的半带滤波器抽取至 24 kHz，不换算循环秒数或变调比。v2 三档常驻 144/141/128 条。Medium 的 Taiko、Crash、Gong 仅常驻第一条。Low 的 12 种新制打击各驻留第一条，并省略 36、39、42、45 四个扩展声乐根音。`full:true` 校验全部音区，不挤出常驻文件。诊断分别报告 `residentCount` 和 `verifiedCount`。缓存按实际帧数 × 声道数 × 4 计费，连同解码和转换中的 PCM 不得超过 72/48/28 MiB。
- `bgm_drum_kit.js` 以奏法和键号选鼓，按稳定击打序号选变体。明确的 v2 单击走自然尾音，门长不决定停止时间。滚奏短击与旧谱闷击单独处理。Closed Hat 用同代旧 Open Hat 自身包络在 7 ms 内切音，不影响下一击。实时票据只在实际 `onended` 后归还。用 `node tests/validate_v21x_bgm_v2_pack.mjs` 检查包身份、三档工作集、自然尾音、切镲及换房上限。
- 采样声部完整执行谱面显式指定的 `releaseSec`。仅在未指定时使用默认尾音和短音上限。主题主奏的包络尾段在三档均为 Crucible 240 ms、Venom 120 ms、Abyss Rite 560 ms。选区时扣前导，实际起点已前移，终检按 `startAt + buffer.duration / playbackRate` 判断自然终点，不能再扣前导。不够长则换同角色的合法持续音，无可用循环才回落合成，记录 `length underrun`，不强制循环短奏。
- 每个采样音符占一个物理源，不叠振荡器。高/中/低三档的 BufferSource 上限为 36/34/28，节点上限为 360/260/180，振荡器上限为 84/64/44。常规组最多占 26/24/18 个源，连同主题、优先级 ≥85 的结构音及 Stem 共用 30/28/22 个物理槽。其余 6 个源专供过渡音，连同建源节点一起预留。Low 紧张时可省单音低通，但保留包络和主题共振峰。无退场混响时另留 2 个节点给新房间，交叠期间按实际持有量计费。旧振荡器预算独立保留。
- 实时默认前瞻 120 ms 建源。余量确实不足时，整组音符可延至起音前两个唤醒周期内建源，重触发的旧伴奏可短淡出，仍须等 onended 才退票。兑现时重新读 Guard，过期超过 2 ms 按格丢弃并记入 lateSlots，不重放旧攻击。预警最后两拍的重复打击和低音按各自细分收尾，不截短主题、预警合唱和正式落点。过渡与常规声部共用 bgm:note，transitionNotes / transitionHits / transitionDrops 分别统计尝试、采样命中、拒绝。选区分界按四舍五入后的键号，实际变速仍用浮点音高。
- 常规声部按 `sampleHeadroom` 同时核算物理源和节点，扣除空闲过渡位与换房余量。高 BPM 下 6 张过渡票暂满时，队首和弦优先等待真实退票，最迟在最后一次可准时起音的调度时尝试建源。尚未起播的 Stem 被替换后仍计入活动量，直到 `onended`。新 Stem 排定起播时同步更新峰值。圣所仅在 `bossWarning` 前奏使用目标 Boss 音色，不改变常规乐床或其他过渡。
- 延迟队列与时钟追赶中的过渡段共用 2 ms 容差。晚 1 ms 仍可起音。超时则每格计一次 `lateSlots`，该格每个预警音各发一次未播放的 `bgm:note`，计入 `drops` 和 `transitionDrops`。过渡段外恢复普通乐谱时，仍给提前起音留 8 ms。4/8 小节完整预警分别有 33/53 个事件，含正式落点，且 `transitionNotes = transitionHits + transitionDrops`。
- 整轨接管时 Sanctuary、Combat、Boss Calm、Boss Rage 的轻补色电平分别为 0.055、0.035、0.045、0.025。仅 hybridSafe 对低音、战鼓、铜管、固定弦乐、固定合唱、拨弦、钟琴、微律动乘以 0.08、0.05、0.12、0.20、0.28、0.45、0.60、0.20。整轨缺失时按同一边界交叉淡回完整乐床。
- 手动退出整轨接管时，淡出起点立即解除声部衰减，重新接管仍在小节边界生效。测量补色需在正且有限的 overlay 增益之后单独采集 PCM，用 Hybrid 与纯 Stem 输出差分检查信号确实混入总线。两声道共用 0–25 ms 因果延迟，相关性和 RMS 比值均只计算对齐后的重叠区间。
- [试听台与五套专项测试入口](../../docs/architecture/music_processing/INDEX.md#bgm-真乐器多采样)。试听台复用生产工厂与混音图，`window.bgmLab` 暴露 `preloadSamples`、`selectSampleSource`、`setVoiceEngine`、`auditionRole`、`stopAudition` 和 `getSampleDiagnostics`。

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
