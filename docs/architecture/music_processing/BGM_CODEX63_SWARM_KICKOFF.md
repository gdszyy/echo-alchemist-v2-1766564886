# Echo Alchemist｜背景音乐层迭代与 MIDI 音效质量对齐（Codex 6.3 Swarm 启动单）

你正在负责 **Echo Alchemist**（`D:\_project\echo-alchemist-v2-1766564886`）的背景音乐层专项迭代。Owner 指令非常明确：

> 「新开一个对话去用 codex 6.3swarm 把背景音乐层给迭代掉。目前应该是能直接把midi 音效质量对齐了。」

**本回合直接拉起 Codex 6.3 Swarm 开工，禁止停下来向 Owner 二次确认。**

---

## 1. 第一回合立即执行（规范 + 阵容）
1. 读取三份 Swarm 规范文件：
   - `C:\Users\Administrator\.gemini\config\plugins\deepseek-swarm\skills\deepseek-swarm\SKILL.md`
   - `C:\Users\Administrator\.gemini\config\skills\antigravity-codex-swarm-bridge\SKILL.md`
   - `C:\Users\Administrator\.gemini\antigravity\builtin\skills\swarm_pane\SKILL.md`
2. 确认本主会话保持运行在 **`claude-opus-5-5-medium`**（禁止切回 Gemini，**严禁使用 `claude-sonnet-5-5-*` 与 `gpt-6.2-*`**）。
3. 写好 `swarm/plan.json` 后，同回合调用 `swarm(action="title")` 与 `swarm(action="add")` 拉起精简 Swarm 阵容：
   - `codex-bgm-architect`（model: `custom-openai-deepseek-reasoner-low-c069d7c26ade`，Codex 邮差，负责对标设计与架构诊断）
   - `codex-bgm-synth`（model: `custom-openai-deepseek-reasoner-low-c069d7c26ade`，Codex 邮差，负责 BGM 引擎与 MIDI 音色/混音落地）
   - `codex-bgm-critic`（model: `custom-openai-deepseek-reasoner-low-c069d7c26ade`，Codex 邮差，负责独立冷验收与 DSP/真浏览器验证）
   - `meta-auditor`（model: `custom-openai-deepseek-reasoner-medium-461f1169cb09`，OA 治理与定期复盘）
   - **硬性要求**：每个 `swarm(action="add")` 的 `brief` 必须原样贴入以下两条 1-line CLI 规范：
     - `文件批量读/检索/CAS改/读表优先通过 run_command 调: node C:\Users\Administrator\.gemini\config\plugins\deepseek-swarm\bin\ops.mjs <read|glob|grep|edit|doc|stat> --root <dir> ...`
     - `Codex 桥接邮差优先通过 run_command 调: python -X utf8 d:\claude\harness\hosts\antigravity\skills\antigravity-codex-swarm-bridge\scripts\codex_swarm_bridge.py <probe|models|spawn|send|read|list|archive|delete> --profile <astra-low|astra-medium|astra-high|astra-xhigh|astra-max|terra-medium|terra-high|sol-high> ...`

---

## 2. Codex 6.3 Bridge 铁律
- 所有 Codex Desktop worker 一律通过修复版 `d:\claude\harness\hosts\antigravity\skills\antigravity-codex-swarm-bridge\scripts\codex_swarm_bridge.py` 启动与通信：
  - 新建本会话专属状态目录：`<你的 Artifact Directory Path>\codex-bridge-bgm`
  - 边栏分组：`--section "🎵 Echo BGM层迭代 (Codex 6.3)"`
  - 统一使用 **`--profile astra-xhigh --model gpt-6.3-astra`**（`codex-bgm-architect` 和 `codex-bgm-critic` 用 `--sandbox read-only`，`codex-bgm-synth` 用 `--sandbox workspace-write`）。
  - 参数名用 `--worker <name>`（不是 `--name`）；**禁用 `--no-wait`**（必须阻塞式 `spawn`/`send`）；多行中文 prompt 一律写 UTF-8 `.md` 文件后用 `--prompt-file` / `--message-file` 传入。
  - 严禁使用任何 `gpt-6.2-*`。

---

## 3. 工程目标与权威基线

### 既有权威文件（先让 `@codex-bgm-architect` 批量读取定位）
- **运行时音频与音乐源码**：
  - `src/music_engine.js`
  - `src/audio/stem_bgm_player.js`
  - `src/audio/audio_pack_manifest.js`
  - `src/audio.js`
  - `src/render/local_audio.js`
- **母带参照与 MIDI 挖掘报告**：
  - `assets/audio/manifest.json`
  - `assets/audio/stems/bgm_sanctuary_dmin_96bpm.mp3`
  - `assets/audio/stems/bgm_combat_dmin_118bpm.mp3`
  - `assets/audio/stems/bgm_boss_calm_dmin_132bpm.mp3`
  - `assets/audio/stems/bgm_boss_rage_dmin_144bpm.mp3`
  - `docs/architecture/music_processing/reports/sanctuary_report.json`
  - `docs/architecture/music_processing/reports/combat_report.json`
  - `docs/architecture/music_processing/reports/boss_calm_report.json`
  - `docs/architecture/music_processing/reports/boss_rage_report.json`
- **既有音乐架构与验证**：
  - `docs/architecture/music_processing/synth_timbre_fullness_analysis.md`
  - `docs/architecture/music_processing/music_runtime_schema_v0.1.md`
  - `docs/architecture/music_processing/music_event_mapping_v0.1.md`
  - `docs/architecture/music_processing/music_boss_biome_profiles_v0.1.md`
  - `docs/architecture/music_processing/music_mix_fx_budget_v0.1.md`
  - `docs/architecture/music_processing/music_transition_templates_v0.1.md`
  - `docs/architecture/music_processing/music_layer_demo_iteration_plan_v0.1.md`
  - `docs/architecture/music_processing/dark_alchemy_music_layer_demo.html`
  - `docs/architecture/music_processing/ignis_midi_through_engine.html`
  - `tests/validate_suno_midi_pipeline.mjs`、`tests/validate_v134_juice_audio.mjs`、`tests/validate_v137_scheme_c_audio.mjs`、`tests/validate_v151_audio_richness.mjs`、`tests/validate_v162_audio_tiers_and_polish.mjs`

### 本次迭代要解决的核心问题
1. **将 MIDI / 合成驱动 BGM 音色与织体对齐母带水准**：
   - 把 `music_runtime_schema_v0.1` / `music_event_mapping_v0.1` / `music_mix_fx_budget_v0.1` / `music_transition_templates_v0.1` 中的核心规范真正落到运行时 BGM 层（单拍序时钟、Intensity 0–5 分层爬升而非换歌、Pause Veil 渐变低通/混响且时钟不断、高密度碰撞瞬态避让 `transientGuard`、Boss Profile 风味切换）；
   - 借助离线 DSP 仿真对照 4 条母带（`sanctuary / combat / boss_calm / boss_rage`）和 MIDI 报告，进一步解决合成器与 MIDI 回放在 **音色拟真度/瞬态质感、中高频临场与空气密度、立体声场宽与相位安全、混响空间与总线胶水、跨场景无缝过渡** 上的差距（含评估并落地更高质量的 MIDI 音色合成/物理建模/多振荡器谐波与波形塑形方案，消除电子塑料感）。
2. **可听验证 + 量化冷验收**：
   - 更新/完善可直开或本地预览的可听 A/B 对比页面（支持对比：母带 MP3 vs 迭代前合成/MIDI vs 新版 BGM 层，支持 S1 Intensity 0→5、S2 Pause Veil、S3 RoomClear/Drop、S4 Boss Swap）；
   - 既有 5 条音频验证测试全部跑绿，并新增/更新专项回归测试覆盖新版 BGM 层与 MIDI 音色对齐；
   - 由 `@codex-bgm-critic`（`gpt-6.3-astra / astra-xhigh`, `read-only`）独立实跑全部测试 + 离线 DSP 对比（K-LUFS、5 频段占比、Stereo 相关与 Side/Mid、RT60、峰值不削波、零节点泄漏）+ 真实 Chrome 浏览器零报错校验，签发 `VERDICT: PASS`（最多 2 轮返工）。

---

## 4. 严禁越界（红线）
- **严禁触碰 `d:\aibet`**。
- **严禁触碰 `scratch/rd_pbr_pixel/pilot_v3_ecology_3dpixel/`（与另一并行主会话解耦）**及 M0/M1 非音频玩法代码。
- **严禁执行 `git commit` 或 `git push`**，严禁删除 `scratch/`。
- **工作区根目录**：`D:\_project\echo-alchemist-v2-1766564886`。
