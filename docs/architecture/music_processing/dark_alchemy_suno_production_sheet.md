# 暗黑炼金全套音乐 · Suno Studio 创作与拆轨 MIDI 生产总表（Ver 13.7）

> **适用项目**：Echo Alchemist V2（`D:\_project\echo-alchemist-v2-1766564886`）  
> **架构基线**：Ver 13.5 暗黑炼金哥特室内乐合成引擎（`src/music_engine.js`） + Ver 13.7 方案 C 混合分轨播放器（`src/audio/stem_bgm_player.js`） + 本地 Suno/MIDI 自动化后处理流水线（`scripts/process_suno_delivery.mjs`）  
> **上游事实源**：
> - `src/music_engine.js`（8 小节 `DARK_ALCHEMY_PROGRESSION`、`D2 = 73.42 Hz`、10 族炼金音色、8 Boss 配置 `_bossProfiles()`）
> - `src/audio.js`（`ALCHEMY_SCALE_HZ` D 五声钉盘音阶与元素 SFX 频段分布）
> - `src/audio/audio_pack_manifest.js` & `scripts/sync_audio_manifest.mjs`（Web 分轨槽位、`bossThemes` 覆写匹配规则、零 404 清单门禁）
> - `docs/architecture/music_processing/dark_alchemy_scheme_c_guide.md`（方案 C 响度/格式/提示词配方与 Lyria 3.5 API 指南）
> - `docs/architecture/music_processing/music_asset_delivery_spec_v0.1.md`（母版干声/MIDI 命名正则、SHA1 查重 `MUS-VALID-02`、调号不作全局根音 `MUS-KEY-01`）
> - `docs/architecture/music_processing/music_mix_fx_budget_v0.1.md`（四频段避让矩阵与碰撞瞬态保护）
> - `docs/architecture/music_processing/suno_boss_piano_prompts.md` & `boss_midi_deep_mining_INDEX.md`（6 维 MIDI 句法回灌引擎清单与防警铃/去割裂经验）

> **核心美学总纲**：全面告别旧版 148 BPM 电子夜店 Psytrance（四踩 club kick + Q=9 酸贝斯 + 尖啸嘶吼），锁定**「暗黑炼金哥特室内乐 × 钟表管弦（Dark Gothic Alchemy Chamber Orchestration）」**——大教堂管风琴、巴洛克双弦羽管键琴、湿指玻璃琴、暗黑弓弦大提琴、皮革仪式战鼓/定音鼓、黄铜钟表擒纵与锻铁砧、修道院无词圣咏。每首作品**一曲双产**：既产出可直接热插拔入库的 **Scheme C Web 循环分轨**，又通过 Suno Studio 拆轨导出 **SMF-1 MIDI** 回灌实时合成引擎的 16 步句法与乐句库。

---

## 0. 全局乐理基线、声学红线与资产命名速查

### 0.1 8 小节暗黑炼金和声进行（`DARK_ALCHEMY_PROGRESSION`）

与 `src/music_engine.js`（L25–90）和 `src/audio.js` `ALCHEMY_SCALE_HZ`（D4 = 293.66 Hz → F#6 = 1479.98 Hz）同源锁定：
- **全局调式**：**D 和声小调（D Harmonic Minor） / D 弗里几亚属调（D Phrygian Dominant）**
- **基准根音**：**`D2 = 73.42 Hz`**（大教堂管风琴踏板持续低音为低八度 **`D1 = 36.71 Hz`**）
- **标准 8 小节和声循环（4/4 拍，半音偏移相对 D2 = 0）**：

| 小节 | 和弦代号 | 根音偏移 (`rootSemis`) | 和弦构成 (`chord`) | 玻璃琴/钟鸣锚音 (`bell`) | 乐理功能与炼金听感 |
|---:|---|---:|---|---|---|
| Bar 1 | `Dm` | `0` (D2) | `[0, 3, 7, 12]` (D-F-A-D) | `27` (F4) | 庄严定调，黑曜石工坊启幕 |
| Bar 2 | `Dm(add9)` | `0` (D2) | `[0, 2, 3, 7]` (D-E-F-A) | `26` (E4) | 九音悬疑微颤，蒸馏器缓慢升温 |
| Bar 3 | `Eb(bII)` | `1` (Eb2) | `[1, 5, 8, 13]` (Eb-G-Bb-Eb) | `29` (G4) | 拿波里降二度（♭II），标志性暗黑秘术异域色彩 |
| Bar 4 | `A7b9` | `7` (A2) | `[7, 11, 14, 20]` (A-C#-E-Bb) | `23` (C#4) | 导音 C# 尖锐拉扯，半终止悬停 |
| Bar 5 | `Gm` | `5` (G2) | `[5, 8, 12, 17]` (G-Bb-D-G) | `32` (Bb4) | 下属阴暗展开，宿命感加深 |
| Bar 6 | `Bbmaj7` | `8` (Bb2) | `[8, 12, 15, 19]` (Bb-D-F-A) | `31` (A4) | 悲壮哥特大七和弦，穹顶共鸣舒展 |
| Bar 7 | `Eb/C#dim` | `1` (Eb2) | `[1, 5, 8, 11]` (Eb-G-Bb-C#) | `29` (G4) | 减七色彩碰撞，张力临界收束 |
| Bar 8 | `A7b9_cadence` | `7` (A2) | `[7, 11, 14, 17]` (A-C#-E-G) | `24` (D4) | 属七降九解决回 `Dm`，构成无缝循环接缝 |

- **默认根音循环**：`[0, 0, 1, 7, 5, 8, 1, 7]`；**默认主奏动机**：`[24, 27, 25, 23, 29, 31, 27, 23]`（`D4-F4-Eb4-C#4-G4-A4-F4-C#4`）。
- **整小节循环时长换算公式**（4/4 拍）：`Duration(s) = (240 / BPM) × Bars`。为对齐 8 小节和声循环，**所有核心场景分轨必须为 8 的整数倍小节（16 / 24 / 32 bars）**。

---

### 0.2 全场景 + 8 Boss 参数总表（引擎配置 vs 方案 C 覆写口径对齐）

> **重要架构说明（`src/audio/stem_bgm_player.js` L125–139 & `scripts/sync_audio_manifest.mjs` L47–61）**：
> - 核心 4 场景通过 `manifest.stems.{sanctuary, combat, boss_calm, boss_rage}` 自动加载；
> - 专属 Boss 分轨通过 `manifest.bossThemes` 覆写：进入 `boss_rage` 时**优先匹配 `bgm_boss_<id>_rage.*`**，若未提供则回落到 `bgm_boss_<id>.*`，两者均缺失则回落通用 `boss_calm / boss_rage` 分轨或 Ver 13.5 纯合成引擎（零 404）；
> - 遵循 `MUS-KEY-01`（`music_asset_delivery_spec_v0.1.md`）：Boss 专属调号（E / D# / F / C）仅在该 Boss profile 内生效，**绝不当作全局根音**；向通用引擎或乐句库迁移 MIDI 句法时一律转换为相对根音的半音偏移 `deg`。

| 编号 | 槽位 / Boss ID | 中文名 | 调式与根音（`src/music_engine.js`） | 引擎 BPM（Calm / Rage） | 方案 C 生产目标 BPM | 推荐循环小节与时长 | Web 目标文件名（`assets/audio/stems/`） | 本期交付范围 |
|---|---|---|---|---|---|---|---|---|
| **Core-1** | `sanctuary` | 圣所 / 工坊 / 分馏仪 | D 和声小调 (`D2 = 73.42 Hz`) | `96`（0 底鼓） | **`96 BPM`** | `24 bars = 60.00 s`（或 `16 bars = 40.00 s`） | `bgm_sanctuary_dmin_96bpm.ogg` | ✅ 0 号试跑 + 正式卡 01 |
| **Core-2** | `combat` | 常规战斗 / 试炼场 | D 和声小调 / 弗里几亚属 (`D2 = 73.42 Hz`) | `118` | **`118 BPM`** | `32 bars = 65.08 s`（或 `24 bars = 48.81 s`） | `bgm_combat_dmin_118bpm.ogg` | ✅ 正式卡 02 |
| **Core-3** | `boss_calm` | 通用 Boss 一阶段 | D 弗里几亚属 (`D2 = 73.42 Hz`) | `132` | **`132 BPM`** | `32 bars = 58.18 s` | `bgm_boss_calm_dmin_132bpm.ogg` | ✅ 正式卡 03 |
| **Core-4** | `boss_rage` | 通用 Boss 狂暴二阶段 | D 和声小调 (`D2 = 73.42 Hz`) | `144` | **`144 BPM`** | `32 bars = 53.33 s` | `bgm_boss_rage_dmin_144bpm.ogg` | ✅ 正式卡 04 |
| **Boss-1** | `ignis` | 熔炉守卫·伊格尼斯 | E 弗里几亚 ♭2/♭5 (`E2 = 82.41 Hz`) | `128 / 138` | **`136 BPM`**（统一主轨）<br>可选 `_rage`：**`138 BPM`** | `32 bars = 56.47 s` (@136)<br>`32 bars = 55.65 s` (@138) | `bgm_boss_ignis.ogg`<br>（可选 `bgm_boss_ignis_rage.ogg`） | ✅ 正式卡 05 |
| **Boss-2** | `glacies` | 霜晶缝合怪·格拉西斯 | D#/Eb 暗化小调玻璃琴 (`D#2 = 77.78 Hz`) | `122 / 132` | **`124 BPM`**（统一主轨）<br>可选 `_rage`：**`132 BPM`** | `32 bars = 61.94 s` (@124)<br>`32 bars = 58.18 s` (@132) | `bgm_boss_glacies.ogg`<br>（可选 `bgm_boss_glacies_rage.ogg`） | ✅ 正式卡 06 |
| **Boss-3** | `tesla` | 雷霆幻影·特斯拉 | F 自然小调重 ♭6 + ♭5 (`F2 = 87.31 Hz`) | `132 / 142` | **`140 BPM`**（统一主轨）<br>可选 `_rage`：**`142 BPM`** | `32 bars = 54.86 s` (@140)<br>`32 bars = 54.08 s` (@142) | `bgm_boss_tesla.ogg`<br>（可选 `bgm_boss_tesla_rage.ogg`） | ✅ 正式卡 07 |
| **Boss-4** | `ouroboros` | 永恒回声·奥罗波罗斯 | D#/Eb 庄严循环终曲 (`D#2 = 77.78 Hz`) | `118 / 128` | **`128 BPM`**（庄严主轨，对齐引擎）<br>可选 `_rage`：**`144 BPM`**（对齐方案 C 指南赋格终局） | `32 bars = 60.00 s` (@128)<br>`32 bars = 53.33 s` (@144) | `bgm_boss_ouroboros.ogg`<br>（可选 `bgm_boss_ouroboros_rage.ogg`） | ✅ 正式卡 08 |
| *Wave-2* | `mikro` | 裂变母体·米克罗 | F 和声小调大七度 (`F2 = 87.31 Hz`) | `138 / 146` | `142 BPM` | `32 bars = 54.08 s` | `bgm_boss_mikro.ogg` | 二期扩展（见 §2.9） |
| *Wave-2* | `devourer` | 贪婪之渊·噬神者 | C 低沉深渊慢拍 (`C2 = 65.41 Hz`) | `116 / 124` | `118 BPM` | `32 bars = 65.08 s` | `bgm_boss_devourer.ogg` | 二期扩展（见 §2.9） |
| *Wave-2* | `viridis` | 翠绿共生体·维里迪斯 | F 多利亚大六度悬浮 (`F2 = 87.31 Hz`) | `124 / 134` | `128 BPM` | `32 bars = 60.00 s` | `bgm_boss_viridis.ogg` | 二期扩展（见 §2.9） |
| *Wave-2* | `chimera` | 混沌融合体·奇美拉 | E↔D# 半音失稳 (`E2 = 82.41 Hz`) | `142 / 146` | `144 BPM` | `32 bars = 53.33 s` | `bgm_boss_chimera.ogg` | 二期扩展（见 §2.9） |

> **跨文档 BPM 差异显式裁决（避免制作与验收扯皮）**：
> - `ignis`（引擎 128/138 vs 指南 136）、`glacies`（引擎 122/132 vs 指南 124）、`tesla`（引擎 132/142 vs 指南 140）：指南 BPM 恰好落在引擎 calm–rage 区间内，单轨交付直接用指南 BPM（136 / 124 / 140），若后续拆双轨则 `_rage` 锁引擎狂暴 BPM（138 / 132 / 142）。
> - `ouroboros`（引擎 118/128 最慢史诗终局 vs 指南 144 赋格终曲）：主轨 `bgm_boss_ouroboros.ogg` 锁定 **`128 BPM`**（32 小节精确等于 **60.00 秒**，100% 契合引擎 `118/128` 庄严厚重基调，用 16 分管风琴赋格与三音回声制造宏大动势）；若为二阶段做狂暴覆写 `bgm_boss_ouroboros_rage.ogg`，则提速至 **`144 BPM`** 实现与 `boss_rage` 同档的终局爆发。

---

### 0.3 全局听感与声学红线（频段留白 × 胶水链 × 响度）

所有 8 首正式曲目必须满足以下硬性声学约束，以兼容 `src/audio.js` 的碰撞反馈与 `src/audio/stem_bgm_player.js` 的石室混音胶水链：

1. **核心保护频段：`1 kHz – 4 kHz` SFX 留白（`music_mix_fx_budget_v0.1.md` + `src/audio.js` 实测）**
   - 游戏内最高频的交互反馈密集落在 **`1 kHz – 4 kHz`**：
     - 钉盘/钟琴连击（`ALCHEMY_SCALE_HZ`）：基频 `293.66 – 1479.98 Hz` + 泛音亮峰 **`1.5 – 4.4 kHz`**
     - 烈焰命中（`pyro`）：带通噪声 **`1100 – 1700 Hz`**
     - 常规撞击（`normal`）与爆破瞬态（`explosion`）：**`1200 – 2400 Hz`**
     - 寒冰结晶（`cryo`）：高位钟琴 `880 – 1480 Hz` + 高频冰晶亮泽 **`2.5 – 4.4 kHz`**
     - 雷霆电弧（`lightning`）：主扫频 **`1760 – 4800 Hz`**（中心 `2400 Hz` + `3000 – 4400 Hz` 电火花）
   - **BGM 编曲与母带铁律**：羽管键琴、失真弦乐、合唱高音或铜管**禁止在 1.5 kHz – 3.8 kHz 持续铺满宽频墙**；主奏或密集琶音在 `2.2 – 3.5 kHz` 区域需保持动态留白（后期可做 `-1.5 ~ -2.5 dB` 宽 Q `Q=0.8` 温和凹槽，给弹珠击打留足瞬态窗口）。
2. **与 `StemBgmPlayer` 石室胶水链兼容（`src/audio/stem_bgm_player.js` L48–86）**
   - 运行时会对 Web 分轨自动叠加：`28 Hz Sub-HPF` → `160 Hz (+1.6 dB, Q=0.8) 暖胸腔 EQ` → `14.8 kHz LPF`（暂停蒙纱 `setDucked(true)` 时降至 `2.2 kHz` + 增益 `0.58`；威胁轴拉高时微开至 `16.0 kHz`）→ `11% 石室 IR 混响`。
   - **推论**：分轨母带切忌自身轰鸣 150–250 Hz（否则叠完 `+1.6 dB @ 160 Hz` 会浑浊发闷），也切忌湿混响过重（干湿比控制在干声 75%–85%，把穹顶胶水空间留给运行时）。
3. **响度、动态与声道规范**
   - **Scheme C Web 交付循环轨**（`.ogg` Opus 96 kbps / `.mp3` 128 kbps）：积分响度 **`-14 LUFS (±0.5 LU)`**，真峰 **`≤ -1.0 dBTP`**，动态范围 `LRA 6–10 LU`（严禁电子乐式过度压平至 LRA < 4）。单文件体积硬红线 **`≤ 2.6 MB`**（`scripts/sync_audio_manifest.mjs` L23 校验告警阈值）。
   - **母版干声归档分轨**（`48 kHz / 24-bit WAV`，遵循 `music_asset_delivery_spec_v0.1.md` §2）：单条床 stem 积分 **`-18 LUFS`**、真峰 `≤ -1.0 dBTP`、**`< 120 Hz` 严格单声道（Mono）**、不烘焙母线混响/延迟。
4. **三大零容忍红线（一票否决，必须重抽）**
   - ❌ **严禁 EDM / 夜店元素**：四踩电子底鼓（4-on-the-floor club kick）、强侧链抽吸泵感、303 酸贝斯 squelch、trap 滚镲、dubstep wobble、现代电子合成主音；
   - ❌ **严禁人声歌词与吟唱乱入**：任何可辨识歌词、流行女声/男声演唱、rap 或吟诵（仅 `boss_calm / boss_rage / ouroboros` 允许极暗沉的无词修道院拉丁元音合唱 `wordless monastic choir vowels` 铺底）；
   - ❌ **严禁「铁道口警铃」与「死循环抽搐」**：不得出现高频单音死格机械连敲（参见 `boss_midi_deep_mining_INDEX.md` 去警铃修订 §3.11–3.12），且必须存在清晰的 8 小节/16 小节乐句呼吸。

---

### 0.4 三类资产命名规范（100% 匹配程序校验正则）

| 资产类别 | 存放路径 | 命名规范 / 程序正则 | 示例 |
|---|---|---|---|
| **1. Scheme C Web 分轨** | `assets/audio/stems/` | 匹配 `sync_audio_manifest.mjs :: matchStemSlot()`：<br>`bgm_<sanctuary\|combat\|boss_calm\|boss_rage>_dmin_<bpm>bpm.ogg`<br>`bgm_boss_<bossId>[_rage].ogg` | `bgm_sanctuary_dmin_96bpm.ogg`<br>`bgm_boss_ignis.ogg`<br>`bgm_boss_ouroboros_rage.ogg` |
| **2. 母版干声分轨归档** | `raw_archive/stems_wav/`（仓外或 LFS，不直接进 Web 包） | `^(?<profile>[a-zA-Z]+)_(?<role>kick\|sub\|bass\|perc\|cloud\|cue\|stab\|lead\|pad)_(?<intensity>i[0-5](to[0-5])?)_(?<bars>\d+bars)_(?<bpm>\d{2,3})_(?<key>[A-G]s?)\.wav$` | `sanctuary_pad_i0_24bars_96_D.wav`<br>`bossIgnis_bass_i3_32bars_136_E.wav`<br>`bossGlacies_cue_i2_32bars_124_Ds.wav` |
| **3. Suno 拆轨 MIDI 研究样本** | `docs/architecture/music_processing/midi_samples/` 或暂存输入目录 | `^(?<music>[A-Za-z]+)_(?<trackRole>[A-Za-z0-9]+)(_(Duplicate\|Redownload\d?))?\.mid$`<br>（入库登记四元组 `{语义名, 原始名, SHA1, 角色描述}`，`MUS-VALID-02` 同 SHA1 仅保留溯源不加权） | `AlchemySanctuary_HarpsichordArp.mid`<br>`BossIgnis_BassDrive.mid`<br>`BossOuroboros_WoodwindsRage.mid` |

> **注意**：`Key` 中的升号一律用小写 `s`（如 `D#` 写作 `Ds`，避免 `#` 破坏 URL 与脚本解析）。

---

### 0.5 Suno v4 / v4.5 Custom Mode 纯器乐双模式操作技巧

Suno 网页端 Custom Mode 在勾选 `Instrumental = ON` 时通常会隐藏 `Lyrics` 框；当我们需要用 `[Intro] / [Section A] / [Section B] / [Outro]` 元标签精准控制段落架构时，请按以下两种模式选用：

- **模式 1 · `Instrumental = ON`（快速稳态循环模式，首推用于稳态铺底）**：
  - 打开 Custom Mode → 开启 **`Instrumental = ON`** → 仅粘贴 `Title`、`Style of Music`、`Exclude Styles`。
  - 优点：100% 杜绝人声歌词；适合快速生成连续无缝的氛围床与稳定循环体。
- **模式 2 · `Instrumental = OFF` + 纯 `[...]` 结构脚本（精准段落控制模式，用于 0 号试跑与 Boss 段落弧线）**：
  - 打开 Custom Mode → 临时关闭 `Instrumental` 以展开 `Lyrics` 框 → **只粘贴全部由英文方括号 `[...]` 包裹的结构/配器元标签，严禁在方括号外出现任何单词** → 在 `Style of Music` 末尾强制保留 `strictly instrumental, no vocals` 并在 `Exclude Styles` 填满人声禁用词。
  - 优点：可强制 Suno 按 8 小节/16 小节顺序依次编排 Intro → Section A → Section B → Outro（避免前奏乱拖或高潮前置，对齐 `suno_boss_piano_prompts.md` 经实测验证的方法）。
  - 排雷：若某一候选 take 意外唱出括号里的文字，直接废弃该 take 即可（同批 2–4 个 take 中通常 80%+ 为纯器乐）。

---

## 1. 0 号试跑验票单（Pipeline Probe Track）

> **任务定位**：立刻在 Suno 网页端跑通 **「Custom Mode 生成 → 挑听 → Extract Stems → Get MIDI → 下载落盘 → `process_suno_delivery.mjs` 挖掘入库 → 浏览器混合模式 A/B 实听」** 全链路的第 1 首探针曲。  
> **选曲依据**：选用 **`sanctuary`（圣所 96 BPM · D 和声小调 · 0 底鼓）**——节拍清晰、和声干净、乐器层次分明（管风琴低音 + 羽管键琴分解 + 大提琴 + 玻璃琴 + 微弱钟表滴答），对 Suno 拆轨分离度与 `Get MIDI` 音高转译最友好，也最容易在 1 分钟内验证「零夜店底鼓」红线！

### 1.1 Suno Custom Mode 一键粘贴表单（直接复制）

- **推荐模型**：`Suno v4.5`（开启 Custom Mode；若仅用 v4，使用下方的「v4 精简版 Style」）
- **Title**：
  ```text
  EA_Probe00_Sanctuary_Dmin_96bpm
  ```
- **Instrumental 开关**：
  - **推荐首试**：**`Instrumental = ON`**（先用下方 `Style of Music` + `Exclude Styles` 1 分钟跑通全链路、确保零人声风险）；
  - **进阶精控（若需显式驱动四段结构）**：切换 `Instrumental = OFF` 并把下方 `Structure Metatags` 整段贴入 `Lyrics` 框（框内**不得有任何方括号外文字**）。
- **Style of Music（Suno v4.5 精确版，可直接粘贴）**：
  ```text
  Dark gothic alchemy chamber music, medieval occult workshop sanctuary theme, 96 BPM, 4/4 time, D harmonic minor, strictly instrumental, seamless loopable arrangement. Deep cathedral pipe organ low D2 drone, delicate baroque harpsichord eighth-note arpeggios, haunting wet-glass harmonica overtones, warm bowed solo cello bassline, subtle antique brass clockwork ticking, restrained stone-hall acoustics. Somber, arcane, mysterious, aristocratic dark fantasy alchemy. Zero drums, no kick drum, no vocals.
  ```
- **Style of Music（Suno v4 ≤200 字符兼容精简版，备用）**：
  ```text
  Dark gothic alchemy chamber music, 96 BPM, D harmonic minor, pipe organ low drone, baroque harpsichord arpeggios, eerie glass harmonica, solo bowed cello, subtle clockwork ticking, strictly instrumental
  ```
- **Exclude Styles（Negative Prompt，直接粘贴）**：
  ```text
  drums, kick drum, four on the floor, EDM, electronic beat, techno, psytrance, house, dubstep, trap, hi-hat, snare, synth bass, acid bass, electric guitar, pop, vocals, singing, choir lyrics, spoken word, rap, bright major, cheerful, upbeat
  ```
- **Structure Metatags（仅在模式 2「精准段落控制」时贴入 Lyrics 框；全部括号包裹，零歌词）**：
  ```text
  [Intro: 4 bars, 96 BPM, D harmonic minor, deep cathedral pipe organ low D2 pedal drone, faint antique brass clockwork ticking, zero drums]

  [Section A: 8 bars, delicate baroque harpsichord eighth-note arpeggios over Dm to Eb Neapolitan to A7b9 progression, warm bowed solo cello long tones, eerie glass harmonica overtone on downbeats, somber occult workshop]

  [Section B: 8 bars, baroque harpsichord counter-melody weaving through Gm to Bbmaj7 to C# diminished to A7b9 cadence, expressive bowed cello low register, shimmering wet-glass harmonica harmonic swells, muted distant stone-hall ambience, still zero kick drum]

  [Outro: 4 bars, smooth turnaround resolving A7b9 back to Dm tonic, harpsichord and glass harmonica gently tapering into steady pipe organ low D2 drone, seamless loop handoff, fade cleanly with no sudden stop]
  ```

### 1.2 0 号试跑全链路验票清单（12 步闭环）

| 步骤 | 环节 | 具体动作与验票通过标准 |
|---:|---|---|
| **01** | **网页生音** | 在 Suno Custom Mode 粘贴 §1.1 表单，点击 `Create` 连续生成 **2 轮（共 4 个候选 take）**。 |
| **02** | **30 秒快筛** | 试听 4 个候选，按红线直接淘汰：① 混入任何底鼓/军鼓/电子节拍；② 出现人声哼唱或念白；③ 风格跑偏成现代科幻电音或明亮奇幻酒馆；④ 速度明显偏离 96 BPM（快于 105 或慢于 88）。 |
| **03** | **Extract Stems** | 对优胜 take 点击右上角 `...` → **`Get Stems / Extract Stems`**（选择 **All Stems / Multi-Stem**），确认至少拆出 `Bass`（大提琴/管风琴低频）、`Keyboard/Other`（羽管键琴/管风琴）、`Synth/Strings`（玻璃琴/弦乐）、`Drums/Percussion`（应仅含微弱钟表滴答或近乎静音）。 |
| **04** | **Get MIDI** | 在 Suno Studio 拆轨面板点击 **`Get MIDI`**，导出全曲或多轨 `.mid`（SMF Format-1，`div=480`）。 |
| **05** | **下载落盘** | 创建本地暂存目录 `D:\downloads\suno_staging\probe00_sanctuary\`，把以下文件放入其中：<br>① 主混音母版（推荐 `.wav`，命名 `bgm_sanctuary_dmin_96bpm_raw.wav`）；<br>② 各分轨 WAV（保留 Suno 原始名以便溯源）；<br>③ 导出的全部 `.mid` 文件（如 `EA_Probe00_Sanctuary (Bass).mid`、`... (Keyboard).mid`、`... (Other).mid`）。 |
| **06** | **整小节裁切与响度预处理** | （可选但推荐）用 DAW 或 §3.4 的 `ffmpeg` 命令截取 `16 bars (40.000 s)` 或 `24 bars (60.000 s)` 整拍无缝段（起止点在 `Dm` 根音零交叉处），校准至 **`-14 LUFS / ≤ -1.0 dBTP`**，转码为 `bgm_sanctuary_dmin_96bpm.ogg`（Opus 96 kbps，确认体积 ≤ 2.6 MB）放回暂存目录。 |
| **07** | **一键自动入库与挖掘** | 在仓库根目录执行（PowerShell）：<br>`node scripts/process_suno_delivery.mjs --input "D:\downloads\suno_staging\probe00_sanctuary" --scene sanctuary --out-report "docs/architecture/music_processing/reports/probe00_sanctuary_report.json"` |
| **08** | **核验 MIDI 挖掘报告** | 打开 `probe00_sanctuary_report.json`，验收四项硬指标：<br>① 全部 `.mid` 均为 **0 截断**且已生成 SHA1 查重指纹；<br>② 实测中位 BPM 落在 **`93–99 BPM`**；<br>③ Bass/Keyboard 主音级直方图锁定 **D（相对偏移 `0 / 3 / 7 / 1 / 11` 占优，体现 D 和声小调 + ♭II/导音）**；<br>④ Drums 轨 16 分栅格无四踩脉冲（s0/4/8/12 非底鼓打桩）。 |
| **09** | **核验 Web 清单门禁** | 运行 `node scripts/sync_audio_manifest.mjs --check`，确认返回 `OK — assets/audio/manifest.json 合法且零悬空 URL`，且 `manifest.json` 中 `stems.sanctuary.url` 已指向 `assets/audio/stems/bgm_sanctuary_dmin_96bpm.ogg`。 |
| **10** | **引擎回灌对照** | 从报告中核对羽管键琴 `grid[16]` 密度与力度分布（对照 `src/music_engine.js` L1136–1140 圣所八分分解和弦），决定是否将精选分解乐句存入乐句库。 |
| **11** | **浏览器实听验收** | 启动本地服务，以 `?audioMode=hybrid` 打开游戏停留在圣所/工坊界面：确认暂停菜单 **🎻 音源模式** 显示 **`混合·分轨(1/4)`**；点击切换 `纯合成` 实时 A/B 对比，验证响度平齐、无跳调；进入战斗确认自动平滑 crossfade（1.25s）回 Ver 13.5 合成引擎接管且零爆音。 |
| **12** | **1k–4kHz 钉盘实测** | 在炼金分馏仪/倍率熔炉连续触发弹珠撞钉（`forge_peg_hit` / `gacha_shaker_clink` / `ui_brass_click`），确认清脆金属/玻璃声清晰浮于 BGM 之上，不被羽管键琴或玻璃琴掩蔽；验票通过后即可按第 2 章全速批量生产剩余 7 首！ |

---

## 2. 核心 4 场景 + 4 标志 Boss 正式创作卡（共 8 首）

> **统一提示**：以下 8 张正式卡均已针对 **Suno v4 / v4.5 Custom Mode** 精细调优。每张卡的 `Exclude Styles` 均严格封禁 EDM 四踩底鼓、夜店电子节奏与歌词人声；若使用 Suno v4（Style 框字符上限 ~200），直接采用每张卡附带的「v4 精简版 Style」。

---

### Card 01 · `sanctuary`（圣所 / 工坊 / 炼金分馏仪）

| 字段 | 规格取值 |
|---|---|
| **引擎键 / 场景** | `sanctuary`（工坊 / 选卡 / 炼金分馏仪 / 倍率熔炉） |
| **调式与根音** | **D 和声小调（D Harmonic Minor）** · `D2 = 73.42 Hz`（管风琴踏板 `D1 = 36.71 Hz`） |
| **目标速度 / 拍号** | **`96 BPM`** · `4/4` · **严格 0 底鼓** |
| **整小节循环规格** | `24 bars = 60.000 s`（3 × 8 小节进行）或 `16 bars = 40.000 s`（2 × 8 小节） |
| **Web 目标路径** | `assets/audio/stems/bgm_sanctuary_dmin_96bpm.ogg`（`gain: 0.72`，淡入淡出 `1.5 s`） |
| **母版干声归档名** | `sanctuary_pad_i0_24bars_96_D.wav` / `sanctuary_bass_i0_24bars_96_D.wav` / `sanctuary_cue_i1_24bars_96_D.wav` |
| **MIDI 研究样本名** | `AlchemySanctuary_HarpsichordArp.mid` / `AlchemySanctuary_CelloDrone.mid` / `AlchemySanctuary_GlassOvertones.mid` |
| **响度目标** | Web 混合循环 `-14 LUFS`（Peak `≤ -1.0 dBTP`） / 干声床 `-18 LUFS` |

#### Suno v4 / v4.5 Custom Mode Prompt
- **Title**：`EA_01_Sanctuary_AlchemyWorkshop_Dmin_96bpm`
- **Style of Music（v4.5 完整版）**：
  ```text
  Dark gothic alchemy sanctuary background music, 96 BPM, 4/4, D harmonic minor, strictly instrumental, seamless loopable baroque chamber orchestration. Deep cathedral pipe organ low D2 pedal drone, intricate plucked baroque harpsichord eighth-note arpeggios, haunting wet-glass harmonica overtones, warm solo bowed cello counterpoint, subtle antique brass clockwork escapement ticking, restrained stone chamber acoustics. Arcane, meditative, somber, medieval occult workshop atmosphere. Zero kick drum, no percussion beat, no EDM, no modern synth bass, no vocals.
  ```
- **Style of Music（v4 精简版 ≤200 字符）**：
  ```text
  Dark gothic alchemy chamber music, 96 BPM, D harmonic minor, pipe organ D2 drone, baroque harpsichord arpeggios, glass harmonica, bowed solo cello, subtle clockwork ticking, zero drums, instrumental
  ```
- **Exclude Styles（Negative Prompt）**：
  ```text
  kick drum, four on the floor, drums, drum kit, EDM, club beat, techno, psytrance, house, dubstep, trap, snare, hi-hat, synth bass, acid 303, electric guitar, pop, vocals, singing, lyrics, rap, spoken word, bright, happy, upbeat
  ```
- **Instrumental / Structure Metatags**：
  - 稳态首推 `Instrumental = ON`；若需精准 8 小节和声循环，设 `Instrumental = OFF` 并贴入：
  ```text
  [Intro: 4 bars, 96 BPM, D harmonic minor, low cathedral pipe organ D2 pedal drone, faint antique brass clockwork ticking, zero drums]

  [Section A: 8 bars, delicate baroque harpsichord arpeggios over Dm, Dm add9, Eb Neapolitan, A7b9 progression, bowed solo cello sustained low notes, subtle wet-glass harmonica shimmer]

  [Section B: 8 bars, rich baroque chamber weave through Gm, Bbmaj7, Eb over C# diminished, A7b9 cadence, soft distant wordless organ swell, delicate glass harmonica harmonics, zero percussion]

  [Outro: 4 bars, A7b9 smoothly resolving to Dm tonic, harpsichord arpeggio flowing seamlessly back into warm pipe organ D2 drone for clean loop turnaround]
  ```

#### 目标拆轨清单（Extract Stems & Get MIDI 映射）

| Suno Studio 分轨 | 导出 MIDI（句法回灌引擎） | 回灌目标（`src/music_engine.js`） | Scheme C Web 混合策略 |
|---|---|---|---|
| **Keyboard / Other**（羽管键琴+管风琴） | ✅ **必导 MIDI** | 挖掘 8 小节八分/十六分分解织体、强弱拍力度比 → 优化 `DARK_ALCHEMY_PROGRESSION[].arp` 与 `playHarpsichordPluck` 力度包络 | **主力保留（0 dB）**；`2.5–3.5 kHz` 轻凹 `-1.5 dB` 给钉盘留白 |
| **Bass / Strings**（大提琴低音+管风琴踏板） | ✅ **必导 MIDI** | 提取根音滑落与长音持续拍数 → 校准 `DARK_ALCHEMY_PROGRESSION[].cello` 与 `_startDrone` | **主力保留**；`<120 Hz` 单声道化，`160 Hz` 切勿过肥（防叠胶水链） |
| **Synth / FX**（玻璃琴泛音/钟鸣） | ✅ **选导 MIDI** | 提取高频漂浮音级与长尾间距 → 校准 `barSpec.bell` 与 `playGlassHarmonica` | **柔和保留（-3 dB）**；`>4 kHz` 柔滑滚降，防与熔炉钟琴撞频 |
| **Drums / Percussion**（钟表滴答） | ⚪ 仅做验票 | 确认 **0 底鼓**；若出现微弱机械 tick，验证落点是否在 4 分拍（对齐 `playHat` L1166） | **若含任何低频鼓点直接静音切除**；仅保留极微弱高频钟表滴答 |
| **Vocals / Backing Vocals** | ❌ 禁用 | 若被拆出非空人声轨 → 表明跑偏，直接静音或废弃重抽 | **强制静音（Mute）** |

#### 听感验收红线
1. **循环点平滑度**：`24 bars (60.00s)` 或 `16 bars (40.00s)` 整小节首尾零交叉闭合；尾小节 `A7b9` 导音平滑回落头小节 `Dm`，循环接缝无音量跌落、无混响断尾「咔哒」声，实测速度漂移 `≤ ±1.5 BPM`。
2. **频率留白（1k–4kHz SFX 保护）**：在炼金分馏仪与倍率熔炉场景连续触发 `gacha_shaker_clink` / `forge_peg_hit` / `ui_brass_click` 时，羽管键琴拨弦瞬态不得掩蔽秘银钉盘的 `1.2–3.8 kHz` 叮当声；若羽管键琴过亮，在母带加 `2.8 kHz, -2 dB, Q=0.9` 避让。
3. **响度与情绪递进**：全曲保持沉静、神秘、克制的工坊冥想感（`LRA 6–9 LU`、`-14 LUFS`），**绝对禁止出现任何战斗鼓点或推进式高潮爆发**，为切入 `combat` 留出至少 `+4 dB` 主观能量阶梯。

- **入库执行指令**：
  ```powershell
  node scripts/process_suno_delivery.mjs --input "D:\downloads\suno_staging\sanctuary" --scene sanctuary --out-report "docs/architecture/music_processing/reports/sanctuary_report.json"
  ```

---

### Card 02 · `combat`（常规战斗 / 试炼场）

| 字段 | 规格取值 |
|---|---|
| **引擎键 / 场景** | `combat`（常规关卡战斗 / 多波次试炼） |
| **调式与根音** | **D 和声小调 / D 弗里几亚属调** · `D2 = 73.42 Hz` |
| **目标速度 / 拍号** | **`118 BPM`** · `4/4` |
| **整小节循环规格** | `32 bars = 65.085 s`（4 × 8 小节）或 `24 bars = 48.814 s`（3 × 8 小节） |
| **Web 目标路径** | `assets/audio/stems/bgm_combat_dmin_118bpm.ogg`（`gain: 0.78`，淡入淡出 `1.25 s`） |
| **母版干声归档名** | `combat_bass_i2_32bars_118_D.wav` / `combat_perc_i3_32bars_118_D.wav` / `combat_lead_i2_32bars_118_D.wav` |
| **MIDI 研究样本名** | `AlchemyCombat_CelloOstinato.mid` / `AlchemyCombat_RitualDrums.mid` / `AlchemyCombat_HarpsichordCounter.mid` |
| **响度目标** | Web 混合循环 `-14 LUFS`（Peak `≤ -1.0 dBTP`） / 干声床 `-18 LUFS` |

#### Suno v4 / v4.5 Custom Mode Prompt
- **Title**：`EA_02_Combat_AlchemicalTrial_Dmin_118bpm`
- **Style of Music（v4.5 完整版）**：
  ```text
  Dark gothic alchemy tactical combat music, 118 BPM, 4/4, D harmonic minor and D Phrygian dominant, strictly instrumental, seamless loopable dark orchestral groove. Driving bowed cello and contrabass ostinato, crisp staccato baroque harpsichord counter-melody, deep organic leather ritual war drums and orchestral timpani on beats 1 and 3 with syncopated accents, muted forged iron anvil percussion hits, tense low dark strings and restrained French horn swells, dry stone chamber acoustics. Tense, methodical, sinister dark fantasy battle. NO EDM four-on-the-floor kick, NO club beat, NO dubstep, NO synth lead, NO vocals.
  ```
- **Style of Music（v4 精简版 ≤200 字符）**：
  ```text
  Dark gothic alchemy combat orchestra, 118 BPM, D harmonic minor, driving bowed cello ostinato, staccato harpsichord, leather war drums and timpani, muted anvil accents, dark strings, instrumental
  ```
- **Exclude Styles（Negative Prompt）**：
  ```text
  four on the floor, EDM kick, electronic dance, club beat, techno, psytrance, house, dubstep, trap, snare roll EDM, synth bass, acid 303, electric guitar, rock drums, vocals, singing, choir vocals, lyrics, spoken word, heroic brass fanfare, cheerful
  ```
- **Instrumental / Structure Metatags**：
  ```text
  [Intro: 4 bars, 118 BPM, D harmonic minor, taut bowed cello eighth-note ostinato, crisp clockwork percussion ticks, deep leather war drum pulse on beats 1 and 3]

  [Section A: 12 bars, driving dark cello and contrabass groove over Dm, Eb Neapolitan, A7b9, sharp baroque harpsichord counter-melody, orchestral timpani syncopations, restrained iron anvil rim accent on beat 4]

  [Section B: 12 bars, intensified dark string spiccato through Gm, Bbmaj7, C# diminished, A7b9, ominous muted low brass swells underneath, rhythmic leather ritual drums with 8-bar timpani turnaround fill, keeping upper midrange clear]

  [Outro: 4 bars, tight timpani fill on A7b9 resolving cleanly back into Dm cello ostinato, seamless loopable handoff]
  ```

#### 目标拆轨清单（Extract Stems & Get MIDI 映射）

| Suno Studio 分轨 | 导出 MIDI（句法回灌引擎） | 回灌目标（`src/music_engine.js`） | Scheme C Web 混合策略 |
|---|---|---|---|
| **Drums / Percussion**（皮革战鼓+定音鼓+铁砧） | ✅ **必导 MIDI** | 挖掘 1/3 拍战鼓 + 附点切分 + 8 小节末定音鼓过门栅格 → 优化 `_scheduleStep` 战鼓切分（L1104–1128）与 `playAnvilRim` | **主力保留**；检查踢鼓基频 `45–110 Hz` 紧实不拖泥，避免与 `combat_shoot` / `combat_explosion` 撞 sub |
| **Bass / Strings**（弓弦大提琴 Ostinato） | ✅ **必导 MIDI** | 提取八分/切分低音驱动句型与力度动态 → 优化 `_scheduleBass` 与 Clip Library `BASS` 砖 | **主力保留**；`<120 Hz` 单声道，`250–320 Hz` 轻清淤 `-2 dB`（对齐引擎 `bassEQ -4.5dB@280Hz`） |
| **Keyboard / Other**（羽管键琴对位） | ✅ **必导 MIDI** | 提取战斗段羽管键琴对位步进与休止留白 → 优化 L1147–1156 战斗分解密度 | **适度控制（-2 dB）**；确保不遮挡弹珠击发与元素命中 |
| **Brass / Synth**（低音圆号铺垫） | ⚪ 选导 MIDI | 记录长音和声托底位置 → 供 `droneBus` / `padBus` 动态参考 | **铺底保留（-4 dB）**；高通 `140 Hz` + 低通 `3.5 kHz`，严禁抢主旋律 |
| **Vocals** | ❌ 禁用 | 常规战斗禁用圣咏合唱（把圣咏留给 Boss 战拉开情绪阶梯！） | **强制静音（Mute）** |

#### 听感验收红线
1. **循环点平滑度**：`32 bars (65.085 s)` 或 `24 bars (48.814 s)` 无缝循环；第 8/16/24/32 小节末定音鼓过门落回下拍 `Dm` 严丝合缝，无节拍丢步或速度爬升。
2. **频率留白（1k–4kHz SFX 保护）**：常规战斗是弹幕碰撞最密集的场景——铁砧边击（`anvil`）与羽管键琴不得连续轰炸 `1.5–4 kHz`；试听叠加 `combat_shoot` + `combat_hit_pyro` (1.1–1.7kHz) + `combat_hit_cryo` (880–4.4kHz) + `combat_hit_lightning` (1.76–4.8kHz) 时，每次命中与破砖瞬态必须粒粒分明。
3. **响度与情绪递进**：比 `sanctuary` 明显更有推进力与战术紧迫感，但**刻意保留上限**（无宏大合唱、无爆裂全奏铜管、无双倍速狂暴鼓），将真正史诗威压留给 `boss_calm` 与 `boss_rage`。

- **入库执行指令**：
  ```powershell
  node scripts/process_suno_delivery.mjs --input "D:\downloads\suno_staging\combat" --scene combat --out-report "docs/architecture/music_processing/reports/combat_report.json"
  ```

---

### Card 03 · `boss_calm`（通用 Boss 一阶段决战）

| 字段 | 规格取值 |
|---|---|
| **引擎键 / 场景** | `boss_calm`（通用 Boss 一阶段，亦作为未配置专属主题的 4 个二期 Boss 兜底轨） |
| **调式与根音** | **D 弗里几亚属调（D Phrygian Dominant）** · `D2 = 73.42 Hz` |
| **目标速度 / 拍号** | **`132 BPM`** · `4/4` |
| **整小节循环规格** | `32 bars = 58.182 s`（4 × 8 小节，精确贴合 60s 方案 C 预算） |
| **Web 目标路径** | `assets/audio/stems/bgm_boss_calm_dmin_132bpm.ogg`（`gain: 0.82`，淡入淡出 `0.9 s`） |
| **母版干声归档名** | `bossCalm_bass_i3_32bars_132_D.wav` / `bossCalm_perc_i3_32bars_132_D.wav` / `bossCalm_pad_i3_32bars_132_D.wav` |
| **MIDI 研究样本名** | `BossCalm_OrganChords.mid` / `BossCalm_WarDrums.mid` / `BossCalm_CathedralBellLead.mid` |
| **响度目标** | Web 混合循环 `-14 LUFS`（Peak `≤ -1.0 dBTP`） / 干声床 `-18 LUFS` |

#### Suno v4 / v4.5 Custom Mode Prompt
- **Title**：`EA_03_BossCalm_CathedralJudgement_DPhryg_132bpm`
- **Style of Music（v4.5 完整版）**：
  ```text
  Epic dark gothic alchemy boss battle phase 1 music, 132 BPM, 4/4, D Phrygian dominant and D harmonic minor, strictly instrumental, seamless loopable Souls-like dark orchestral score. Menacing grand cathedral pipe organ chords, aggressive staccato low dark strings and cellos, relentless pounding leather war drums and orchestral taiko, deep wordless monastic male choir chanting sustained dark vowels in the background, tolling bronze cathedral bell motif, sharp forged iron anvil strikes. Ominous, monumental, theatrical occult boss theme. NO sung lyrics, NO pop synth, NO EDM four-on-the-floor kick.
  ```
- **Style of Music（v4 精简版 ≤200 字符）**：
  ```text
  Epic dark gothic alchemy boss battle, 132 BPM, D Phrygian dominant, grand pipe organ, staccato dark strings, pounding war drums and taiko, wordless dark male choir, bronze cathedral bell, instrumental
  ```
- **Exclude Styles（Negative Prompt）**：
  ```text
  sung lyrics, solo singer, female pop vocal, rap, spoken word, EDM kick, four on the floor, house, techno, psytrance, dubstep, trap, synthwave, pop synth, electric guitar rock, cheerful, triumphant major
  ```
- **Instrumental / Structure Metatags**：
  ```text
  [Intro: 4 bars, 132 BPM, D Phrygian dominant, tolling bronze cathedral bell on D and Eb, menacing grand pipe organ low chord swell, heavy war drum call]

  [Section A: 12 bars, relentless orchestral war drums and taiko rhythm, aggressive low dark string ostinato in D Phrygian dominant, grand pipe organ stabs, forged iron anvil accents, ominous cathedral tension]

  [Section B: 12 bars, deep wordless monastic male choir sustaining dark vowels in low midrange, sweeping dark cello and viola counter-melody, tolling bronze bell phrase on harmonic turning points, heavy timpani fills]

  [Outro: 4 bars, dramatic pipe organ A7b9 chord and taiko roll leading cleanly back to D Phrygian tonic bell, seamless loop turnaround]
  ```

#### 目标拆轨清单（Extract Stems & Get MIDI 映射）

| Suno Studio 分轨 | 导出 MIDI（句法回灌引擎） | 回灌目标（`src/music_engine.js`） | Scheme C Web 混合策略 |
|---|---|---|---|
| **Drums / Percussion**（战鼓+太鼓+铁砧） | ✅ **必导 MIDI** | 提取 132 BPM Boss 战鼓骨架与重拍/切分变体 → 校准 Boss 战 `_scheduleStep` 鼓组密度 | **主力保留（0 dB）**；确保太鼓低频不过度掩盖 `impact()` 转场冲击 |
| **Keyboard / Organ**（大教堂管风琴） | ✅ **必导 MIDI** | 挖掘大教堂管风琴和弦声部排列（voicing）与换和弦节律 → 优化 `DARK_ALCHEMY_PROGRESSION` Boss 柱式和弦 | **主力保留**；`250 Hz` 轻微收紧保持威严不浑浊 |
| **Strings / Bass**（低音提琴+断奏暗弦） | ✅ **必导 MIDI** | 提取断奏弦乐 16 分/8 分句法 → 喂给 `Clip Library` 的 Boss 律动砖 | **主力保留**；`<120 Hz` 单声道 |
| **Brass / Synth / FX**（大教堂丧钟/主奏） | ✅ **必导 MIDI** | 提取丧钟动机音高与乐句间隔（杜绝警铃高频连敲）→ 校准 `playScreech` 教堂钟鸣主奏（L1205–1215） | **适度保留（-2 dB）**；钟声泛音集中在 `400–1200 Hz` 与 `4.5 kHz+`，避让 `2–3.5 kHz` |
| **Backing Vocals / Choir**（无词修道院男声） | ⚪ 选导 MIDI | 验证和声根/三/五度长音走向 → 对齐 `playOoh` 双共振峰合唱（420Hz / 960Hz） | **后置铺底（-4 dB）**；低通 `2.4 kHz` 模拟远景石穹圣咏，绝不抢 SFX；若含可辨识歌词则直接静音重抽 |

#### 听感验收红线
1. **循环点平滑度**：`32 bars (58.182 s)` 整小节循环；丧钟尾音自然跨接至第 1 小节开拍，无生硬截断；从 `combat (118 BPM)` 经 `0.9 s` 等功率淡入切换至 `boss_calm (132 BPM)` 时，D 根音严格齐频不跑调。
2. **频率留白（1k–4kHz SFX 保护）**：修道院圣咏与大管风琴中高音栓严禁在 `1.5–3.8 kHz` 堆成白噪墙；铁砧与丧钟为稀疏句法点缀（每 1–2 小节 1–2 记），绝不干扰 Boss 破绽触发与元素击穿反馈。
3. **响度与情绪递进**：威压感与史诗体量必须显著压过 `combat`（管风琴 + 丧钟 + 无词圣咏三件套首次集齐），但仍留出二阶段 `boss_rage` 提速加密的爆发空间（不把 16 分疾奏和三全音撕裂全提前用完）。

- **入库执行指令**：
  ```powershell
  node scripts/process_suno_delivery.mjs --input "D:\downloads\suno_staging\boss_calm" --scene boss_calm --out-report "docs/architecture/music_processing/reports/boss_calm_report.json"
  ```

---

### Card 04 · `boss_rage`（通用 Boss 狂暴二阶段）

| 字段 | 规格取值 |
|---|---|
| **引擎键 / 场景** | `boss_rage`（通用 Boss 狂暴阶段 / 告破危机态 `setRage(true)`） |
| **调式与根音** | **D 和声小调（D Harmonic Minor + ♭5 三全音张力）** · `D2 = 73.42 Hz` |
| **目标速度 / 拍号** | **`144 BPM`** · `4/4` |
| **整小节循环规格** | `32 bars = 53.333 s`（4 × 8 小节）或 `40 bars = 66.667 s` |
| **Web 目标路径** | `assets/audio/stems/bgm_boss_rage_dmin_144bpm.ogg`（`gain: 0.86`，淡入淡出 `0.65 s`） |
| **母版干声归档名** | `bossRage_bass_i5_32bars_144_D.wav` / `bossRage_perc_i5_32bars_144_D.wav` / `bossRage_lead_i5_32bars_144_D.wav` |
| **MIDI 研究样本名** | `BossRage_HarpsichordPresto.mid` / `BossRage_DoubleWarDrums.mid` / `BossRage_TritoneBrass.mid` |
| **响度目标** | Web 混合循环 `-14 LUFS`（Peak `≤ -1.0 dBTP`） / 干声床 `-18 LUFS` |

#### Suno v4 / v4.5 Custom Mode Prompt
- **Title**：`EA_04_BossRage_ApotheosisClimax_Dmin_144bpm`
- **Style of Music（v4.5 完整版）**：
  ```text
  Frenzied dark gothic alchemy final boss phase 2 climax, 144 BPM, 4/4, D harmonic minor, strictly instrumental, seamless loopable baroque orchestral fury. Virtuosic frantic harpsichord and dark string 16th-note runs, thunderous double-time ritual war drums, rapid orchestral timpani and heavy iron anvil slams, soaring cathedral pipe organ fortissimo, dramatic wordless monastic choir crescendo, menacing low brass dissonant tritone stabs. Relentless, desperate, overwhelming gothic occult finale. NO EDM club beat, NO four-on-the-floor electronic kick, NO spoken lyrics, NO modern pop synth.
  ```
- **Style of Music（v4 精简版 ≤200 字符）**：
  ```text
  Frenzied dark gothic alchemy boss phase 2, 144 BPM, D harmonic minor, frantic harpsichord and string runs, double-time war drums and anvil slams, fortissimo pipe organ, wordless choir, instrumental
  ```
- **Exclude Styles（Negative Prompt）**：
  ```text
  EDM, club beat, four on the floor electronic kick, techno, psytrance, house, dubstep, drum and bass, trap, synthwave, pop vocals, sung lyrics, rap, spoken word, rock guitar solo, bright major, cheerful
  ```
- **Instrumental / Structure Metatags**：
  ```text
  [Intro: 4 bars, 144 BPM, D harmonic minor, explosive iron anvil slam and pipe organ fortissimo, frantic double-time war drums and timpani surge]

  [Section A: 12 bars, virtuosic frantic baroque harpsichord and dark string 16th-note runs, thunderous ritual war drums with driving cello ostinato, sharp dissonant tritone low brass stabs on offbeats]

  [Section B: 12 bars, full cathedral pipe organ fortissimo with dramatic wordless monastic choir crescendo, relentless interlocking harpsichord and string phrases, alternating heavy anvil slams and rapid timpani fills, brief 2-bar high-tension breath before final surge]

  [Outro: 4 bars, fierce A7b9 diminished cadence with rapid timpani roll snapping seamlessly back into Dm fortissimo downbeat]
  ```

#### 目标拆轨清单（Extract Stems & Get MIDI 映射）

| Suno Studio 分轨 | 导出 MIDI（句法回灌引擎） | 回灌目标（`src/music_engine.js`） | Scheme C Web 混合策略 |
|---|---|---|---|
| **Keyboard / Harpsichord**（疾速巴洛克键琴+管风琴） | ✅ **必导 MIDI** | 提取 16 分疾奏音型、力度跨度与乐句休止点（防止全程满铺变成机关枪）→ 回灌高强度 `intensity > 0.68` 羽管键琴分支（L1148）与 `playBossPiano` | **主力保留**；注意动态压缩切勿压扁拨弦颗粒感 |
| **Drums / Percussion**（双倍速战鼓+铁砧+定音鼓） | ✅ **必导 MIDI** | 挖掘高能段 `s=0/6/8/12` 重音与 4/8 小节加花过门 → 对齐 `drumFill()` 与 `intensity >= 0.78` 仪式鼓型 | **主力保留（0 dB）**；严格保证是有机皮革/金属质感而非电子四踩 |
| **Strings / Bass**（疾驰低弦+贝斯） | ✅ **必导 MIDI** | 提取 16 分推动低音与下沉半音级进 → 供 Clip Library `climax` 砖使用 | **主力保留**；`<120 Hz` 单声道，避让 `impact()` 与 `_alarm()` |
| **Brass / FX**（三全音铜管刺音） | ✅ **必导 MIDI** | 核验 `b5`（Ab/G#）三全音刺音仅落乐句切分重拍，非机械连敲 → 对齐 `_alarm()` 与 Boss 狂暴 stinger | **点缀保留（-2 dB）**；短促有力不长挂 |
| **Backing Vocals / Choir**（无词强圣咏） | ⚪ 选导 MIDI | 验证和声张力高点（导音 C# / 降六度 Bb） | **控频保留（-3 dB）**；低通 `2.8 kHz`，严禁出现歌词 |

#### 听感验收红线
1. **循环点平滑度**：`32 bars (53.333 s)` 整小节循环；从 `boss_calm (132 BPM)` 经 `0.65 s` 快速 crossfade 切入 `boss_rage (144 BPM)` 时，D 调同源且首拍立即以强威压进入（切忌前 4 小节空落落慢渐入！）。
2. **频率留白（1k–4kHz SFX 保护）**：高能狂暴段最易发糊——遵循 `music_mix_fx_budget_v0.1.md §4`（强度越高，混响越浅、瞬态保护越硬），**整体干声清晰度必须高于 `boss_calm`**，禁止把 `1.5–4 kHz` 糊成一团失真高频；在 `2.4 kHz` 留出 `-2 dB` 宽槽保护密集弹幕与雷/火/冰特效。
3. **响度与情绪递进**：虽然 Web 积分响度同为 `-14 LUFS`（防止切换突兀炸耳），但通过**144 BPM 双倍速律动密度、管风琴全音栓 fortissimo、疾速 16 分弦乐跑句与三全音铜管刺音**，主观压迫感必须形成全游最高峰，且留有 2 小节呼吸换气（`vent`）避免听觉疲劳。

- **入库执行指令**：
  ```powershell
  node scripts/process_suno_delivery.mjs --input "D:\downloads\suno_staging\boss_rage" --scene boss_rage --out-report "docs/architecture/music_processing/reports/boss_rage_report.json"
  ```

---

### Card 05 · `boss_ignis`（熔炉守卫·伊格尼斯 — 标志 Boss #1）

| 字段 | 规格取值 |
|---|---|
| **引擎键 / Boss 机制** | `ignis`（护盾 + 温压过热 `furnacePressure` + 熔炉破甲；`pyro / pierce`） |
| **调式与根音** | **E 弗里几亚 ♭2/♭5（E Phrygian + Tritone）** · `E2 = 82.41 Hz`（`rootCycle: [0, 0, 1, 0]`，`padChord: [0, 1, 7, 12]`） |
| **引擎 BPM vs 方案 C BPM** | 引擎 `_bossProfiles().ignis`：`calm 128 BPM / rage 138 BPM`；方案 C 统一主轨锁定 **`136 BPM`**（可选二阶段覆写 `_rage` 锁定 **`138 BPM`**） |
| **整小节循环规格** | `@136 BPM`: `32 bars = 56.471 s`；`@138 BPM`: `32 bars = 55.652 s` |
| **Web 目标路径** | `assets/audio/stems/bgm_boss_ignis.ogg`（可选狂暴轨 `assets/audio/stems/bgm_boss_ignis_rage.ogg`） |
| **母版干声归档名** | `bossIgnis_bass_i3to5_32bars_136_E.wav` / `bossIgnis_perc_i4_32bars_136_E.wav` / `bossIgnis_lead_i4_32bars_136_E.wav` |
| **MIDI 研究样本名** | `BossIgnis_FurnaceDrums.mid` / `BossIgnis_BassDrive.mid` / `BossIgnis_BrassEmberLead.mid` |
| **签名与辨识度** | 蓄压熔炉 + 沉重铁锤锻铁砧 + 炽烈低音铜管咆哮 + 8 小节温压渐强扫掠（`buildSweep`）+ bass 与主奏逐句轮换（对齐 M-01 v4 经验，彻底告别电子 Psytrance！） |

#### Suno v4 / v4.5 Custom Mode Prompt
- **Title**：`EA_05_BossIgnis_FurnaceGuardian_EPhryg_136bpm`
- **Style of Music（v4.5 完整版）**：
  ```text
  Dark gothic alchemy forge boss battle theme, 136 BPM, 4/4, E Phrygian with flat-2 and tritone tension, strictly instrumental, seamless loopable heavy orchestral percussion score. Massive forged iron hammer and anvil strikes, deep cavernous furnace war drums and low toms, scorching growling low brass and trombones, driving bowed cello and contrabass pedal ostinato alternating with fierce baroque harpsichord and reed lead phrases, pressurized molten bellows crescendos every 8 bars. Oppressive, searing, industrial medieval alchemy forge atmosphere. NO EDM four-on-the-floor kick, NO electronic synth bass, NO choir vocals, NO lyrics.
  ```
- **Style of Music（v4 精简版 ≤200 字符）**：
  ```text
  Dark gothic alchemy forge boss, 136 BPM, E Phrygian tritone, heavy iron anvil hammer strikes, deep furnace war drums, roaring low brass, driving bowed cello pedal, baroque harpsichord, instrumental
  ```
- **Exclude Styles（Negative Prompt）**：
  ```text
  EDM, club kick, four on the floor, psytrance, techno, dubstep, trap, acid synth, electric guitar metal, rock drum kit, choir, vocals, singing, lyrics, spoken word, airy ambient, soft, peaceful
  ```
- **Instrumental / Structure Metatags**：
  ```text
  [Intro: 4 bars, 136 BPM, E Phrygian, glowing forge bellows rumble on low E2 pedal, rhythmic distant iron hammer strikes on anvil, building furnace pressure]

  [Section A: 12 bars, heavy cavernous war drums and low tom pulse, driving bowed cello straight-8th E-F-E pedal ostinato, scorching low brass horn blasts, crisp dark harpsichord phrasing taking turns with heavy bass drive]

  [Section B: 12 bars, molten furnace eruption climax, fierce 16th-note cello and contrabass drive, metallic anvil slams locking with thunderous war drums, searing tritone brass and gothic pipe-reed lead motif, pressurized 8-bar swell into massive impact]

  [Outro: 4 bars, scorching F-to-E Phrygian cadence with heavy anvil double-strike resolving directly back to E2 forge pedal, seamless loop handoff]
  ```

#### 目标拆轨清单（Extract Stems & Get MIDI 映射）

| Suno Studio 分轨 | 导出 MIDI（句法回灌引擎） | 回灌目标（`src/music_engine.js`） | Scheme C Web 混合策略 |
|---|---|---|---|
| **Drums / Percussion**（炉腔低鼓+铁锤锻砧） | ✅ **必导 MIDI** | 挖掘炉腔重击与锻铁砧反拍切分栅格 → 校验 `ignis` 段落门控（`intro/breakdown` 撤重击 vs `drop` 满压）与 `playAnvilRim` | **核心名片（0 dB）**；铁砧主共振放在 `600–1200 Hz` 厚重金属腔体，切忌尖刺 `3–4 kHz` |
| **Bass / Strings**（低音大提琴 E 踏板滚动） | ✅ **必导 MIDI** | 提取 `straight8` → `driving16` 能量跃升与 `E↔F(b2)` 邻音句型 → 校准 `ignis` `calm/rage bassFill` | **主力保留**；`<120 Hz` 单声道，保持厚实熔炉底座 |
| **Brass / Synth / Lead**（烈焰低音铜管+簧管主奏） | ✅ **必导 MIDI** | 提取 `root / b2 / 5 / b5`（`[12, 13, 19, 18]` → `[18, 13, 18, 19]`）主奏动机与逐句轮换留白 → 校准 `ignis` `leadNotes` | **动态保留（-1.5 dB）**；中低频咆哮（`180–900 Hz`），给 `combat_hit_pyro` 留出 `1.1–1.7 kHz` 火焰嘶爆窗口 |
| **FX**（风箱蓄压扫掠） | ⚪ 选导 MIDI | 验证每 8 小节 `buildSweep` 蓄压触发点（对齐 L1080 `this._bar % 8 === 0`） | **克制保留（-4 dB）**；避免与引擎实时 `fxBus` `riser()` 打架 |
| **Vocals / Backing Vocals** | ❌ 禁用 | 对齐 `src/music_engine.js` L846 `ignis.allowOoh = false`（炽烈铁匠炉忌柔美合唱） | **强制静音（Mute）** |

#### 听感验收红线
1. **循环点平滑度**：`32 bars (56.471 s @ 136 BPM)` 整小节闭合；结尾 `F(b2) → E` 弗里几亚收束无缝接回开头炉火底噪与 E2 低音，无突发静音断层。
2. **频率留白（1k–4kHz SFX 保护）**：伊格尼斯战中玩家高频触发火属性（`pyro` 1.1–1.7kHz）与穿透（`pierce`）破甲——锻铁砧声音必须偏「重锤闷铛」（中低频体量）而非尖细高音叮当，严禁掩盖 `combat_hit_pyro` 与护盾击破声。
3. **响度与情绪递进**：全曲呈现清晰的「蓄压 → 过热 → 熔炉喷发」动态对比（对应 `ignis` 温压机制），低音铜管与大提琴的厚重火气必须与后续 `glacies` 的冰晶清冷形成极致反差。

- **入库执行指令**：
  ```powershell
  node scripts/process_suno_delivery.mjs --input "D:\downloads\suno_staging\boss_ignis" --scene boss_ignis --out-report "docs/architecture/music_processing/reports/boss_ignis_report.json"
  ```

---

### Card 06 · `boss_glacies`（霜晶缝合怪·格拉西斯 — 标志 Boss #2）

| 字段 | 规格取值 |
|---|---|
| **引擎键 / Boss 机制** | `glacies`（跳跃 + 12% 再生 + 霜缝合敌人；`cryo / pierce`） |
| **调式与根音** | **D# / Eb 小调暗化晶体色（Eb Harmonic Minor + b2 缝合张力）** · `D#2 = 77.78 Hz`（对齐 M-02 §3.16 暗化修正：`b3` 取代明亮 `M3`，保留纯五度重量 + `root→b7→b6` 下行沉降） |
| **引擎 BPM vs 方案 C BPM** | 引擎 `_bossProfiles().glacies`：`calm 122 BPM / rage 132 BPM`；方案 C 统一主轨锁定 **`124 BPM`**（可选二阶段覆写 `_rage` 锁定 **`132 BPM`**） |
| **整小节循环规格** | `@124 BPM`: `32 bars = 61.935 s`；`@132 BPM`: `32 bars = 58.182 s` |
| **Web 目标路径** | `assets/audio/stems/bgm_boss_glacies.ogg`（可选狂暴轨 `assets/audio/stems/bgm_boss_glacies_rage.ogg`） |
| **母版干声归档名** | `bossGlacies_cue_i2_32bars_124_Ds.wav` / `bossGlacies_bass_i3_32bars_124_Ds.wav` / `bossGlacies_pad_i2_32bars_124_Ds.wav` |
| **MIDI 研究样本名** | `BossGlacies_CrystalCelestaPiano.mid` / `BossGlacies_AustereContrabass.mid` / `BossGlacies_FrostChoir.mid` |
| **签名与辨识度** | 高频玻璃琴 + 暗黑冰晶钢片琴/强力暗化钢琴加花（对接 §3.14 `playBossPiano` 与 §3.15 骨架常驻+加花来去）+ 凛冽低音提琴八度坠落 + 冰窟幽邃女声/圣咏极短 b2 缝合切音（**绝对杜绝铁道口警铃连敲！**） |

#### Suno v4 / v4.5 Custom Mode Prompt
- **Title**：`EA_06_BossGlacies_FrostStitcher_EbMin_124bpm`
- **Style of Music（v4.5 完整版）**：
  ```text
  Dark gothic alchemy ice-crypt boss battle theme, 124 BPM, 4/4, D-sharp minor / E-flat harmonic minor, strictly instrumental, seamless loopable frozen chamber orchestral score. Eerie wet-glass harmonica harmonics, brittle dark celesta and aggressive percussive dark piano phrases entering and retreating as dramatic fills, austere deep bowed contrabass and cello octave drops, crisp cold rim clicks and restrained muffled timpani pulse, ghostly distant wordless ethereal choir mist, cold cavernous ice-hall resonance. Chilling, surgical, eerie, brittle dark fantasy boss tension. NO EDM four-on-the-floor kick, NO repetitive alarm-like bell loops, NO happy major chords, NO vocals lyrics.
  ```
- **Style of Music（v4 精简版 ≤200 字符）**：
  ```text
  Dark gothic alchemy frost boss, 124 BPM, Eb harmonic minor, eerie glass harmonica, dark celesta and percussive minor piano fills, austere contrabass, subtle cold timpani, ghostly wordless choir, instrumental
  ```
- **Exclude Styles（Negative Prompt）**：
  ```text
  EDM, club kick, four on the floor, psytrance, techno, dubstep, trap, repetitive bell alarm, cheerful music box, major key, upbeat, warm acoustic guitar, rock drums, pop vocals, sung lyrics, rap, spoken word
  ```
- **Instrumental / Structure Metatags**：
  ```text
  [Intro: 4 bars, 124 BPM, Eb harmonic minor, fragile eerie glass harmonica harmonic mist, sparse high dark celesta minor triad arpeggio, cold empty ice cavern resonance]

  [Section A: 12 bars, austere bowed contrabass deep Eb pedal grounding the groove, restrained dark timpani and brittle frost percussion, phrasing dark piano and celesta fills weaving in and stepping back every 4 bars, descending minor root motion]

  [Section B: 12 bars, chilling phase escalation, bowed contrabass dropping an octave lower with gritty frost dissonance, sharp percussive dark piano syncopated chords with spacious pauses, eerie wordless frozen choir swells with crisp flat-2 surgical tension accents]

  [Outro: 4 bars, percussive piano stepping out into pure austere contrabass and lingering glass harmonica Eb minor shimmer, seamless loop turnaround]
  ```

#### 目标拆轨清单（Extract Stems & Get MIDI 映射）

| Suno Studio 分轨 | 导出 MIDI（句法回灌引擎） | 回灌目标（`src/music_engine.js`） | Scheme C Web 混合策略 |
|---|---|---|---|
| **Keyboard / Synth**（玻璃琴+钢片琴+暗黑钢琴） | ✅ **必导 MIDI（核心）** | 严格按 `suno_boss_piano_prompts.md` 6 维清单提取：**音域/小三度暗化音级/反拍切分栅格/力度动态/四分延音/段落进出占空比（duty 0.45–0.75）** → 回灌 `playGlassBell` / `playBossPiano` 与 `_arrSceneGlacies` | **标志音色（-1.5 dB）**；检查是否只在重拍/乐句出现（加花来去），绝不全程密敲 |
| **Bass / Strings**（凛冽低音提琴） | ✅ **必导 MIDI** | 提取中音区稀疏 pedal → 狂暴跌低八度（`frostMid → frostDrop`）与下行根音进行（`[0, 0, -2, -3]`）→ 同步优化 `src/music_engine.js` `glacies` 配置 | **主力保留（0 dB）**；`<120 Hz` 单声道，撑住冰窟下盘重量 |
| **Drums / Percussion**（克制冰冷定音鼓+脆击） | ✅ **必导 MIDI** | 验证稀疏仪式鼓 + 高音区脆击点缀（对齐 `tomShimmer` / `chimeOff`） | **克制保留（-2 dB）**；保持冷峻空灵空间感，不做成重装战鼓 |
| **Backing Vocals / Choir**（极寒无词圣咏） | ✅ **必导 MIDI** | 提取狂暴段稀疏 `b2` 缝合切音与背景冰雾长音 → 对齐 `glacies.allowOoh = true` 与 `vocalChop / stitchVox` | **薄雾铺底（-4 dB）**；高通 `350 Hz` + 低通 `2.6 kHz`，绝不含歌词 |
| **FX**（冰裂/寒气） | ⚪ 选导 MIDI | 记录冰裂长尾分布，避开连续高频嘶嘶声 | **压低处理（-5 dB）**；避免与 `combat_hit_cryo` 结霜碎裂拟音混淆 |

#### 听感验收红线
1. **循环点平滑度**：`32 bars (61.935 s @ 124 BPM)` 整小节无缝衔接；玻璃琴与冰雾混响尾在循环边界平滑交叠，无音量陡跌。
2. **频率留白（1k–4kHz SFX 保护 — 本首最高危检查项！）**：格拉西斯战中自带玻璃琴/钢片琴高频泛音，同时玩家频繁使用寒冰（`cryo` 880–4.4kHz）与穿透破绽——**必须硬性验证**：
   - ① 玻璃琴/钢片琴严禁连续机械单音敲击（**铁道口警铃零容忍**，必须是三和弦琶音+力度起伏+段落留白）；
   - ② 在 `2.5–4.2 kHz` 频段保持清透稀疏（`dynamic EQ` 或编曲疏密控制），保证 `combat_hit_cryo` 与秘银钉盘声清晰穿透！
3. **响度与情绪递进**：全曲冷峻、诡谲、带手术缝合的压迫暗色（**严禁跑成温暖童话八音盒或明亮大三和弦**），前段疏冷悬疑 → 后段低音提琴下坠+暗黑钢琴强力切分收紧。

- **入库执行指令**：
  ```powershell
  node scripts/process_suno_delivery.mjs --input "D:\downloads\suno_staging\boss_glacies" --scene boss_glacies --out-report "docs/architecture/music_processing/reports/boss_glacies_report.json"
  ```

---

### Card 07 · `boss_tesla`（雷霆幻影·特斯拉 — 标志 Boss #3）

| 字段 | 规格取值 |
|---|---|
| **引擎键 / Boss 机制** | `tesla`（急速 3 动 + 分身 + 高压电场 `teslaField` + 导体接地破绽；`cryo / bounce`） |
| **调式与根音** | **F 自然小调（重 ♭6=Db）+ ♭5 三全音（B）相位失稳** · `F2 = 87.31 Hz`（`padChord: [0, 3, 7, 12]`） |
| **引擎 BPM vs 方案 C BPM** | 引擎 `_bossProfiles().tesla`：`calm 132 BPM / rage 142 BPM`；方案 C 统一主轨锁定 **`140 BPM`**（可选二阶段覆写 `_rage` 锁定 **`142 BPM`**） |
| **整小节循环规格** | `@140 BPM`: `32 bars = 54.857 s`；`@142 BPM`: `32 bars = 54.085 s` |
| **Web 目标路径** | `assets/audio/stems/bgm_boss_tesla.ogg`（可选狂暴轨 `assets/audio/stems/bgm_boss_tesla_rage.ogg`） |
| **母版干声归档名** | `bossTesla_lead_i4_32bars_140_F.wav` / `bossTesla_bass_i4_32bars_140_F.wav` / `bossTesla_perc_i4_32bars_140_F.wav` |
| **MIDI 研究样本名** | `BossTesla_PrestoPluckStrings.mid` / `BossTesla_ArcPulseGrid.mid` / `BossTesla_DualTimpaniRoll.mid` |
| **签名与辨识度** | 维多利亚暗黑炼金高压线圈：疾速拨弦急板（Presto plucked strings & harpsichord）+ 节拍栅格化的高压电弧充放电脉冲（对齐 M-06 `teslaArc`）+ 滚动双定音鼓残影（`tomRoll`）+ 哥特管风琴，**彻底摒弃旧版 Hi-tech psytrance 电子味**！ |

#### Suno v4 / v4.5 Custom Mode Prompt
- **Title**：`EA_07_BossTesla_ArcaneCoil_FMin_140bpm`
- **Style of Music（v4.5 完整版）**：
  ```text
  Dark gothic steampunk alchemy boss battle theme, 140 BPM, 4/4, F natural minor with ominous flat-6 and tritone tension, strictly instrumental, seamless loopable virtuoso chamber orchestra. Presto staccato harpsichord and frantic pizzicato dark string arpeggios, ominous gothic pipe organ chords, rhythmic high-voltage antique brass coil arc pulses locked strictly to the beat grid, rolling dual timpani and agile leather war drums creating rapid afterimage fills, taut mid-register bowed cello ostinato. Electrifying, hyper-agile, Victorian occult laboratory storm. NO EDM club beat, NO psytrance four-on-the-floor, NO dubstep, NO choir vocals, NO lyrics.
  ```
- **Style of Music（v4 精简版 ≤200 字符）**：
  ```text
  Dark gothic alchemy steampunk boss, 140 BPM, F minor tritone, presto harpsichord and plucked string arpeggios, gothic pipe organ, rhythmic electric coil pulses, rolling dual timpani, instrumental
  ```
- **Exclude Styles（Negative Prompt）**：
  ```text
  EDM, four on the floor kick, club beat, psytrance, hi-tech psy, techno, dubstep, brostep, trap, chiptune, synthwave, choir, vocals, singing, lyrics, spoken word, rock guitar, bright pop
  ```
- **Instrumental / Structure Metatags**：
  ```text
  [Intro: 4 bars, 140 BPM, F natural minor, taut rhythmic antique coil discharge pulses on beats, crisp clockwork escapement ticks, rapid plucked string motif emerging]

  [Section A: 12 bars, agile mid-register bowed cello arpeggiated ostinato in F minor emphasizing Db flat-6, presto baroque harpsichord and spiccato violin runs, tight rhythmic brass coil pulse accents, gothic pipe organ dark chords]

  [Section B: 12 bars, overcharged lightning storm escalation, driving 16th-note cello bassline, rapid alternating high-low timpani afterimage rolls, sharp tritone baroque string and organ stabs, controlled crackling brass coil textures on offbeats]

  [Outro: 4 bars, rolling dual timpani crescendo and C-to-F minor organ cadence snapping cleanly back into taut coil pulse downbeat, seamless loop handoff]
  ```

#### 目标拆轨清单（Extract Stems & Get MIDI 映射）

| Suno Studio 分轨 | 导出 MIDI（句法回灌引擎） | 回灌目标（`src/music_engine.js`） | Scheme C Web 混合策略 |
|---|---|---|---|
| **Keyboard / Strings**（疾速羽管键琴+拨弦急板） | ✅ **必导 MIDI（核心）** | 提取 F 小调 `1 / 4 / b6` 中音琶音与狂暴 `b5 / maj7` 相位失稳句型 → 校准 `tesla` `leadNotes`（`[12, 19, 17, 12]` → `[18, 23, 12, 19]`）与连击感 | **主力保留（-1 dB）**；急板音符需干脆短促，避免混响糊成一团 |
| **FX / Synth**（高压线圈节拍充放电脉冲） | ✅ **必导 MIDI** | 核验是否为**有节拍栅格的规律脉冲**（如 `s%4===0` 强 + `s%4===2` 弱 ghost，对齐 M-06 `teslaArc`）而非无序电噪 | **精准控制（-3 dB）**；严格限制在 `500–1600 Hz` 与 `>5 kHz` 边缘，**让开 `2–4.5 kHz` 给 `combat_hit_lightning`** |
| **Drums / Percussion**（滚动双定音鼓残影） | ✅ **必导 MIDI** | 提取高低双定音鼓交替滚动步进 → 对齐 `tesla.rage.sig.tomRoll`（L1042）与 M-06 `teslaRoll` | **主力保留（0 dB）**；突出疾速敏捷感，拒绝沉重四踩拖沓 |
| **Bass**（中低音大提琴驱动） | ✅ **必导 MIDI** | 挖掘常态反拍切分（`offbeat`）→ 狂暴满格 16 分（`driving16`）转换点 → 校准 `tesla.bassPatterns` | **主力保留**；`<120 Hz` 单声道 |
| **Vocals / Backing Vocals** | ❌ 禁用 | 对齐 `src/music_engine.js` L886 `tesla.allowOoh = false`（高压实验室强调机械与疾速，不加圣咏） | **强制静音（Mute）** |

#### 听感验收红线
1. **循环点平滑度**：`32 bars (54.857 s @ 140 BPM)` 整小节严密对齐；140 BPM 高速下任何 `> 10 ms` 的接缝错拍都会极其刺耳，必须用波形零交叉核验第 32 小节末定音鼓滚奏完美落入第 1 小节重拍。
2. **频率留白（1k–4kHz SFX 保护）**：特斯拉战极易发生「BGM 电弧声 vs 玩家闪电弹珠 `combat_hit_lightning` (1.76–4.8kHz)」撞车！BGM 的电弧元素必须作为**低噪、节拍化、偏温润黄铜火花质感**的节奏衬底，**绝对禁止出现持续 2–4 kHz 高频刺耳电流啸叫**。
3. **响度与情绪递进**：全套 4 标志 Boss 中**敏捷度与瞬态锐度最高**的一首，必须听出「三连动残影」的飞驰感与哥特管风琴的维多利亚暗黑风骨，绝不退化成廉价赛博电音。

- **入库执行指令**：
  ```powershell
  node scripts/process_suno_delivery.mjs --input "D:\downloads\suno_staging\boss_tesla" --scene boss_tesla --out-report "docs/architecture/music_processing/reports/boss_tesla_report.json"
  ```

---

### Card 08 · `boss_ouroboros`（永恒回声·奥罗波罗斯 — 标志 Boss #4 · 终局）

| 字段 | 规格取值 |
|---|---|
| **引擎键 / Boss 机制** | `ouroboros`（六附体每回合轮转 + 回声分身 + 动态破绽；`pierce / cryo / lightning` 终局大 Boss） |
| **调式与根音** | **D# / Eb 和声小调 / 哥特赋格（含 `root / 4th / b6` 哀句轮回与纯五度教堂和弦）** · `D#2 = 77.78 Hz`（对齐 `src/music_engine.js` L900 & M-08 §3.11 实测） |
| **引擎 BPM vs 方案 C BPM** | 引擎 `_bossProfiles().ouroboros`：`calm 118 BPM / rage 128 BPM`；<br>• **主轨 `bgm_boss_ouroboros.ogg` 锁定 `128 BPM`**（32 小节精确 = `60.000 s`，100% 对齐引擎庄严厚重终曲，靠 16 分大管风琴赋格承载澎湃动势）；<br>• **可选狂暴终局覆写 `bgm_boss_ouroboros_rage.ogg` 锁定 `144 BPM`**（对齐 `dark_alchemy_scheme_c_guide.md` L91 终局高潮速度） |
| **整小节循环规格** | `@128 BPM`: `32 bars = 60.000 s`（完美 1 分钟整拍循环）；`@144 BPM` (`_rage`): `32 bars = 53.333 s` |
| **Web 目标路径** | `assets/audio/stems/bgm_boss_ouroboros.ogg`（可选二阶段覆写 `assets/audio/stems/bgm_boss_ouroboros_rage.ogg`） |
| **母版干声归档名** | `bossOuroboros_pad_i3to5_32bars_128_Ds.wav` / `bossOuroboros_lead_i4_32bars_128_Ds.wav` / `bossOuroboros_bass_i4_32bars_128_Ds.wav` |
| **MIDI 研究样本名** | `BossOuroboros_OrganFugue.mid` / `BossOuroboros_EchoCycleMotif.mid` / `BossOuroboros_WoodwindsRage.mid` |
| **签名与辨识度** | **全游唯一全编制大教堂管风琴赋格 + 庄严修道院圣咏 + 葬礼巨钟 + 唯一木管悲鸣顶腔（Woodwinds，M-08 独有）+ 三音永恒回声首尾交接**，营造「衔尾蛇自我吞噬」的宿命史诗感！ |

#### Suno v4 / v4.5 Custom Mode Prompt（128 BPM 庄严主轨；若制 144 BPM `_rage` 轨将 BPM 改为 `144 BPM` 并加重 `relentless climax`）
- **Title**：`EA_08_BossOuroboros_EternalFugue_EbMin_128bpm`
- **Style of Music（v4.5 完整版）**：
  ```text
  Monumental dark gothic alchemy final boss theme, 128 BPM, 4/4, D-sharp / E-flat harmonic minor, strictly instrumental, seamless loopable baroque cathedral pipe organ fugue and grand dark orchestra. Towering full pipe organ contrapuntal fugue, deep sustained Eb pedal contrabass, hypnotic three-note spiraling echo motif handing off across sections like a serpent devouring its tail, solemn wordless monastic cathedral choir, tolling funeral bronze cathedral bells, haunting solo dark woodwind oboe and bassoon lament soaring in the climax, majestic slow-weight timpani and ritual war drums. Eternal, tragic, apocalyptic gothic masterpiece. NO EDM kick, NO club beat, NO sung lyrics, NO modern pop synth.
  ```
- **Style of Music（v4 精简版 ≤200 字符）**：
  ```text
  Monumental dark gothic final boss, 128 BPM, Eb harmonic minor, cathedral pipe organ fugue, wordless monastic choir, funeral bronze bells, haunting solo woodwind lament, deep timpani, instrumental
  ```
- **Exclude Styles（Negative Prompt）**：
  ```text
  EDM, club kick, four on the floor, psytrance, techno, dubstep, trap, fast rave, pop vocals, sung lyrics, rap, spoken word, rock electric guitar, cheerful, light comedy, video game chiptune
  ```
- **Instrumental / Structure Metatags**：
  ```text
  [Intro: 4 bars, 128 BPM, Eb harmonic minor, tolling deep funeral bronze cathedral bell, lone grand pipe organ fugue subject entering over massive Eb pedal drone]

  [Section A: 12 bars, contrapuntal cathedral pipe organ fugue weaving in three voices, hypnotic spiraling three-note echo motif over rock-steady bowed contrabass pedal, solemn wordless monastic choir swells, deep majestic timpani and muted war drums]

  [Section B: 12 bars, tragic eternal climax, full pipe organ fortissimo with resonant power-fifth dark strings, haunting solo dark woodwind oboe lament soaring smoothly over the harmonic bed, accelerating echo motif interlocking like an endless ouroboros spiral, thunderous cathedral bell accents]

  [Outro: 4 bars, woodwind sigh resolving back into Eb pedal and organ fugue subject, final funeral bell tail blending seamlessly into bar 1 opening bell for an eternal loop]
  ```

#### 目标拆轨清单（Extract Stems & Get MIDI 映射）

| Suno Studio 分轨 | 导出 MIDI（句法回灌引擎） | 回灌目标（`src/music_engine.js`） | Scheme C Web 混合策略 |
|---|---|---|---|
| **Keyboard / Organ**（大教堂管风琴赋格） | ✅ **必导 MIDI（核心）** | 挖掘复调赋格主题与五度教堂柱式和弦（`fifthStab`）→ 校准 `ouroboros` 主奏与高潮和声厚度 | **绝对核心（0 dB）**；确保低音踏板与中高频音栓分离清晰、复调声部可辨 |
| **Woodwinds / Lead**（木管悲鸣顶腔 — 全游独有！） | ✅ **必导 MIDI（核心）** | 提取高潮木管长音落拍（校验是否锚定 `s0 / s8` 重拍并带叹息滑音解决回和声床，对齐 M-08 §3.10 `playReed` 去割裂修订！） | **情绪高光（-1.5 dB）**；温润双簧管/巴松管色泽（`600–1800 Hz`），严禁尖啸刺耳 |
| **FX / Synth / Strings**（三音永恒回声循环） | ✅ **必导 MIDI** | 验证三音动机是否为**协和哀句（如 `root / 4th / b6`，避免尖锐警铃感）**及乒乓回声交接间距 → 校准 `fxCycle` 与 `playEchoCry` | **空间主力（-2 dB）**；利用乒乓回声制造衔尾轮回感，高通 `280 Hz` 防糊低端 |
| **Bass**（D#/Eb 巨型踏板持续音） | ✅ **必导 MIDI** | 确认近乎死锁根音 `Eb` 的稳态 pedal 骨架（把表现空间全让给赋格与回声轮回）→ 对齐 `ouroboros` `bassFill: 'pedal'` | **稳重底座（0 dB）**；`<120 Hz` 单声道 |
| **Backing Vocals / Choir**（庄严无词教堂圣咏） | ⚪ 选导 MIDI | 验证无词圣咏托底和弦（`allowOoh: true`） | **宏大背景（-3.5 dB）**；低通 `2.5 kHz`，严禁出现清晰歌词 |
| **Drums / Percussion**（葬礼巨钟+史诗定音鼓） | ⚪ 选导 MIDI | 验证克制的庄严节拍骨架（绝非高频乱滚） | **克制压阵（-1.5 dB）**；突出史诗重量而非单纯竞速 |

#### 听感验收红线
1. **循环点平滑度（衔尾蛇终极命题！）**：`32 bars (60.000 s @ 128 BPM)` 必须实现全游最完美的「**首尾相衔**」——第 32 小节末的丧钟/管风琴赋格收束与第 1 小节开拍形成宿命轮回，循环听 5 遍不觉得生硬重复。
2. **频率留白（1k–4kHz SFX 保护）**：管风琴全音栓 + 圣咏 + 木管 + 丧钟同台极易撑爆中高频——必须按层分频（踏板 `<150 Hz`、低弦/圣咏 `200–1200 Hz`、木管主奏 `700–1800 Hz`、钟声空气泛音 `>4.5 kHz`），在 `2.0–3.8 kHz` 为终局高并发弹珠与 `pierce / cryo / lightning` 破绽保留明确凹槽。
3. **响度与情绪递进**：全游最具**悲剧史诗感与宗教宿命感**的巅峰曲目；即使 BPM（128）慢于 `tesla (140)` 与 `boss_rage (144)`，其复调密度、管风琴体量与木管悲鸣带来的情绪压迫必须居全场之冠；木管与回声动机必须严丝合缝融进和声床（杜绝 M-08 早期试听的「孤立割裂感」与「克拉克松警铃感」）。

- **入库执行指令**：
  ```powershell
  node scripts/process_suno_delivery.mjs --input "D:\downloads\suno_staging\boss_ouroboros" --scene boss_ouroboros --out-report "docs/architecture/music_processing/reports/boss_ouroboros_report.json"
  ```

---

### 2.9 附表：二期扩展 4 Boss 引擎基线速查（直接取自 `src/music_engine.js` L861–899）

> 本期先行交付核心 4 场景 + 4 标志 Boss（共 8 首），以下 4 位 Boss 暂由 `boss_calm / boss_rage` 分轨或 Ver 13.5 专属合成配置护航；二期扩写创作卡时严格锁定以下参数：

| Boss ID | 中文名 | 调式与根音 (`rootHz`) | 引擎 BPM (Calm/Rage) | `padChord` / `rootCycle` | 核心声学签名与配器提示（Ver 13.5 暗黑炼金化） |
|---|---|---|---|---|---|
| `mikro` | 裂变母体·米克罗 | F 和声小调大七度 (`87.31 Hz`) | `138 / 146` | `[0,3,7,11]` / `[0,0,0,0]` | 多八度拨弦分身散射 + 下行半音级联颗粒切分（防同音机关枪）+ 闷音古鲁特/拨弦 chug |
| `devourer` | 贪婪之渊·噬神者 | C 低沉深渊 (`65.41 Hz`) | `116 / 124` | `[0,3,7,12]` / `[0,0,0,0]` | 半拍抽鼓（`kickHalf: true`）+ 双八度低音大提琴/管风琴踏板雪崩 + 高音区纯五度玻璃琴虚空颤音 |
| `viridis` | 翠绿共生体·维里迪斯 | F 多利亚大六度 (`87.31 Hz`) | `124 / 134` | `[0,9,12,9]` / `[0,0,0,0]` | 缓慢呼吸风箱管风琴 + 部落有机木鱼/沙漏打击 + 狂暴反向退层出诡异腐坏簧管 |
| `chimera` | 混沌融合体·奇美拉 | E↔D# 半音失稳 (`82.41 Hz`) | `142 / 146` | `[0,3,6,12]` / `[0,0,-1,0]` | E 与导音 D# 双根互搏漂移（`driftCycle`）+ 无重底鼓的滚动高定音鼓 + 不规律铜钟爆裂冲击 |

---

## 3. 合规提效批量生产 SOP（网页 Suno × 官方 API × 本地自动拆 MIDI 与入库）

### 3.1 合规边界声明（铁律）

- **100% 合规路径**：本流水线仅采用 ① **人工在 Suno 官方网页/Studio 正常操作生音与导出**；② **官方公开 API（Google Gemini `lyria-3.5` / `lyria-3-clip-preview`、ElevenLabs Sound Generation API）**；③ **本地离线开源/零依赖脚本**（`scripts/process_suno_delivery.mjs`、`scripts/midi_mine.py`、`scripts/audio_to_midi_local.py`、`scripts/sync_audio_manifest.mjs`、`ffmpeg`）。
- **严禁事项**：严禁编写或使用任何抽取 Suno Cookie/Token、逆向模拟 Suno 私有网页接口、无头绕过验证码（CAPTCHA/Turnstile）或第三方违规抓包脚本。

---

### 3.2 双轨融合批量生产流水线全景

```mermaid
flowchart TD
    Start["0. 查表锁定参数\n(BPM / Key / 8小节进行 / Exclude)"] --> Choice{"选择生成轨道"}

    Choice -->|"轨道 A · 英雄精雕轨\n(巴洛克/管风琴/原生多轨MIDI)"| SunoWeb["A1. Suno v4.5 网页 Custom Mode\n每首并行生成 2-4 takes"]
    SunoWeb --> SunoPick["A2. 60秒红线听感快筛\n(0 EDM / 0 歌词 / 1k-4k 留白)"]
    SunoPick --> SunoExport["A3. Suno Studio 原生导出\nExtract Stems + Get MIDI"]
    SunoExport --> Stage["C1. 标准化本地暂存目录\nraw_staging/{scene}/"]

    Choice -->|"轨道 B · 官方 API 极速打样轨\n(10分钟出整套可玩占位/A-B对照)"| ApiDry["B1. 预演检查\ngenerate_scheme_c_audio.mjs --dry-run"]
    ApiDry --> ApiRun["B2. 官方 API 批量生成\nLyria 3.5 (--bgm-only / --clip)\n+ ElevenLabs (--sfx-only)"]
    ApiRun --> Stage

    Stage --> Prep["C2. 可选母带与循环预处理 (ffmpeg/DAW)\n整小节零交叉裁切 + -14 LUFS + 120Hz以下Mono + Opus 96k"]
    Prep --> CLI["C3. 一键自动后处理与入库 CLI\nscripts/process_suno_delivery.mjs"]

    CLI --> CheckMid{"暂存目录是否含\nSuno 原生 .mid ?"}
    CheckMid -->|"有 (轨道 A)"| Mine["D1. scripts/midi_mine.py\n0截断解析 + SHA1查重 + 16步栅格挖掘"]
    CheckMid -->|"无 (轨道 B / 纯音频)"| LocalMid["D0. scripts/audio_to_midi_local.py\n本地自动拆 bass/harmony/percussion .mid"]
    LocalMid --> Mine

    Mine --> Ingest["E1. 自动归档落盘\nassets/audio/stems/*.ogg\ndocs/.../reports/*_report.json"]
    Ingest --> Manifest["E2. 自动刷新清单\nscripts/sync_audio_manifest.mjs"]
    Manifest --> Gate["F. 自动化门禁 + 游戏实听验收\n--check 0 404 / validate_suno_midi_pipeline / 浏览器 A-B"]
    Gate --> Feedback["G. MIDI 6维句法回灌\n更新 src/music_engine.js 与 Clip Library"]
```

---

### 3.3 推荐三阶段提效排期（把人工时间花在刀刃上）

| 阶段 | 耗时参考 | 执行策略 | 阶段交付成果 |
|---|---|---|---|
| **Phase 0 · 验票闭环** | `15 min` | 仅跑第 1 章 **0 号试跑单（`sanctuary`）**，走通网页生音 → 拆轨/MIDI → `process_suno_delivery.mjs` → 浏览器混合模式实听 | 确认全链路零阻塞，固化本地目录与 `ffmpeg` 预设 |
| **Phase 1 · 极速占位 + 英雄并行** | `45 min` | **第一步**：用官方 API 跑 `node scripts/generate_scheme_c_audio.mjs --bgm-only --clip`（或正式 60s `--bgm-only`）+ `--sfx-only --variants 2`，10 分钟内填满 `4 核心场景 + 18 组 Foley` 让游戏立刻可全流程试听；<br>**第二步**：浏览器同时开 4 个 Suno 标签页，按 Card 01–04 批量生成核心 4 场景英雄版，每首 2 轮（4 takes）集中盲听挑优并统一点 `Extract Stems` + `Get MIDI` | 核心 4 场景英雄分轨 + 全套 Foley 就位，`manifest.json` 达到 `4/4 + 18/18` |
| **Phase 2 · 4 标志 Boss 精雕与句法回灌** | `60–90 min` | 按 Card 05–08 在 Suno 网页端集中产出 `ignis / glacies / tesla / ouroboros`，批量下载到 `raw_staging/boss_<id>/` 后用 PowerShell 循环一键跑完 `process_suno_delivery.mjs`；审阅 4 份 JSON 报告，把优质 16 步栅格与旋律句型回灌引擎 | 8 首全套暗黑炼金分轨入库 + 4 份 Boss MIDI 深挖报告落盘 |

---

### 3.4 本地暂存目录约定与母带预处理模板（PowerShell 5.1）

#### 1. 推荐本地暂存目录树（与仓库分离，避免大体积 WAV 污染 Git）
```text
D:\downloads\suno_staging\
├── sanctuary\
│   ├── bgm_sanctuary_dmin_96bpm.ogg          # 已裁整小节 & -14 LUFS 的 Web 交付轨（或 .mp3/.wav）
│   ├── EA_01_Sanctuary (Bass).mid            # Suno Studio 原生导出 MIDI
│   ├── EA_01_Sanctuary (Keyboard).mid
│   └── EA_01_Sanctuary (Other).mid
├── combat\
├── boss_calm\
├── boss_rage\
├── boss_ignis\
├── boss_glacies\
├── boss_tesla\
└── boss_ouroboros\
```

#### 2. 单轨快速整小节裁切 + `-14 LUFS` 校准 + Opus `.ogg` 转码（PowerShell 可直接复用）
> 提示：请先用 DAW（Reaper / Audacity）或听辨确定整小节起点秒数 `$StartSec`（首拍 `Dm` 零交叉点），再按公式 `$DurSec = (240.0 / $Bpm) * $Bars` 精确裁剪，首尾加 `8 ms` 微淡入淡出消除爆音；同时可选在 `2600 Hz` 做 `-1.5 dB (width_type=q:w=0.9)` 轻柔凹槽为 1k–4kHz 钉盘/元素 SFX 让路。

```powershell
# 示例：将 sanctuary 原始 WAV 裁为 24 bars (60.000s @ 96 BPM)、-14 LUFS、Opus 96kbps .ogg
$InWav    = "D:\downloads\suno_staging\sanctuary\EA_01_Sanctuary_raw.wav"
$OutOgg   = "D:\downloads\suno_staging\sanctuary\bgm_sanctuary_dmin_96bpm.ogg"
$StartSec = 0.000
$Bpm      = 96
$Bars     = 24
$DurSec   = [math]::Round((240.0 / $Bpm) * $Bars, 4)
$FadeOut  = [math]::Round($DurSec - 0.010, 4)

ffmpeg -y -ss $StartSec -t $DurSec -i $InWav `
  -af "highpass=f=28,equalizer=f=2600:t=q:w=0.9:g=-1.5,loudnorm=I=-14:TP=-1.0:LRA=8,afade=t=in:st=0:d=0.008,afade=t=out:st=$FadeOut:d=0.010" `
  -c:a libopus -b:a 96k -vbr on -ar 48000 $OutOgg
```

---

### 3.5 官方 API 与本地一键批处理命令清单

#### 路径 B：Google Lyria 3.5 + ElevenLabs 官方 API 批处理
```powershell
# 1. 配置官方 API Key（仅当前会话生效，切勿写入 Git）
$env:GEMINI_API_KEY     = "你的_Google_Gemini_API_Key"
$env:ELEVENLABS_API_KEY = "你的_ElevenLabs_API_Key"

# 2. 预演核对提示词与输出文件名（0 消耗）
node scripts/generate_scheme_c_audio.mjs --dry-run

# 3. 30 秒极速打样核心 4 场景（lyria-3-clip-preview）
node scripts/generate_scheme_c_audio.mjs --bgm-only --clip

# 4. 生成 60 秒正式核心 4 场景分轨（lyria-3.5）+ 18 组双变体炼金拟音
node scripts/generate_scheme_c_audio.mjs --bgm-only
node scripts/generate_scheme_c_audio.mjs --sfx-only --variants 2
```

#### 统一本地后处理、自动拆 MIDI 与入库（Suno 成品与 Lyria 成品通用）
- **工作原理**：
  1. 扫描 `--input` 目录中全部 `.wav/.mp3/.ogg` 与 `.mid`，计算 **SHA1 查重**（同指纹仅保留溯源，遵守 `MUS-VALID-02`）；
  2. **智能分流**：若目录已包含 Suno Studio 导出的 `.mid`，直接调用 **`scripts/midi_mine.py`** 做 0 截断解析与 16 步栅格挖掘；若目录仅含音频（如 Lyria 3.5 产物或未导 MIDI 的音频），自动调用 **`scripts/audio_to_midi_local.py`**（优先 `basic_pitch/demucs`，未装时零依赖自动降级为内置多频段 STFT 谐波-打击乐分离生成器，拆出 `bass / harmony / percussion` 三轨 SMF-1 `.mid`）再喂给 `scripts/midi_mine.py`；
  3. 自动将符合规格的交付分轨复制到 `assets/audio/stems/`、将挖掘报告写入 `--out-report`（默认归档于 `docs/architecture/music_processing/reports/`），并自动调用 **`scripts/sync_audio_manifest.mjs`** 刷新 `assets/audio/manifest.json`。

- **PowerShell 批量跑完全套 8 首（从 `D:\downloads\suno_staging\` 一次入库）**：
```powershell
$StagingRoot = "D:\downloads\suno_staging"
$ReportRoot  = "docs\architecture\music_processing\reports"
$Scenes = @(
    "sanctuary", "combat", "boss_calm", "boss_rage",
    "boss_ignis", "boss_glacies", "boss_tesla", "boss_ouroboros"
)

foreach ($scene in $Scenes) {
    $dir = Join-Path $StagingRoot $scene
    if (Test-Path $dir) {
        $report = Join-Path $ReportRoot "${scene}_report.json"
        Write-Host ">>> Processing scene: $scene" -ForegroundColor Cyan
        node scripts/process_suno_delivery.mjs --input $dir --scene $scene --out-report $report
        if ($LASTEXITCODE -ne 0) {
            Write-Error "Failed on scene: $scene (exit=$LASTEXITCODE)"
            break
        }
    } else {
        Write-Host "Skip missing staging dir: $dir" -ForegroundColor DarkGray
    }
}

# 统一跑零 404 清单门禁与流水线回归验证
node scripts/sync_audio_manifest.mjs --check
node tests/validate_suno_midi_pipeline.mjs
```

---

### 3.6 MIDI 深挖特征回灌引擎的 6 维评审表

当 `docs/architecture/music_processing/reports/<scene>_report.json` 生成后，按 `suno_boss_piano_prompts.md` 与 `boss_midi_deep_mining_INDEX.md` 的 6 维骨架提炼参数，择优回灌到 `src/music_engine.js` 或 `Clip Library`：

| 维度 | `scripts/midi_mine.py` 实测 JSON 字段 | 回灌判定与引擎落点 |
|---|---|---|
| **1. 音域与声部密度** | `reg`、`note_count`、`density_nps`、`notes_per_bar` | 区分高频主奏（reg 5–6）与低盘底座（reg 1–3），防止中频空洞（割裂）或全员挤中频 |
| **2. 16 分栅格与乐句砖** | `grid.density`、`grid.active_steps`、`grid.ascii`、`grid.unique_bar_ratio`、`clip_bricks` | 核验重拍锚/八分切分/16 分滚奏与小节复读率 → 写入 `_scheduleStep` / `_scheduleSignatures` / Clip Library `GROOVE & BASS` 砖 |
| **3. 相对音阶与调式色** | `deg`、`top_degrees`、`detected_scale`、`pitch_class_histogram` | 严格遵守 `MUS-KEY-01` 只迁相对半音 `deg`；校验核心场景匹配 `harmonic_minor` / `phrygian_dominant`（`0, 2, 3, 5, 7, 8, 11` + `1` 拿波里 ♭II） |
| **4. 力度动态与起音** | `velocity.{min, median, max}`（`vmin/vmed/vmax`）、`duration_stats.{median_beats, median_steps_16th}` | 确认存在真实强弱起伏（避免全 127 机械墙）与连奏/断奏时值差异 → 校准 `vel` 与 `dur` |
| **5. 前后半段能量弧** | `halves.{calm, rage}`、`halves.comparison.{density_ratio, energy_ratio, velocity_delta, arc_type}` | 对齐 Boss `calm → rage` 递进曲线（`arc_type`: `build / steady / inverted_drop / late_entry`）与「骨架常驻 + 加花来去（duty 0.45–0.75）」编排原则 |
| **6. 溯源与去重审计** | `integrity.{ok, truncated, sha1, issues}` | `truncated: false` 且 `ok: true` 通过 0 截断门禁；同 SHA1 重复导出标 `_Duplicate` 不加权（`MUS-VALID-02`） |

---

### 3.7 全套交付终检门禁（Definition of Done）

全部 8 首作品入库并提交 Git 前，逐项勾选确认：

- [ ] **CI 清单零 404 门禁**：`node scripts/sync_audio_manifest.mjs --check` 返回 `OK`；
- [ ] **自动化流水线回归通过**：`node tests/validate_suno_midi_pipeline.mjs` 全部用例 PASS；
- [ ] **包体预算受控**：单条 `.ogg` 分轨 **`≤ 2.6 MB`**，核心 4 场景 + 18 组双变体 Foley 总包体 `3.2 – 4.2 MB`（加 4 标志 Boss 控制在 `≤ 7.5 MB`）；
- [ ] **0 违规素材**：8 首分轨经人耳复听均无 EDM 四踩底鼓、无电子夜店酸贝斯、无歌词人声、无高频警铃感；
- [ ] **游戏内实听 A/B 通过**：
  - 浏览器打开 `?audioMode=hybrid`，暂停菜单 **🎻 音源模式** 正确显示已就绪分轨数，切 `纯合成` 实时 A/B 无明显响度跳变或跑调；
  - 依次走完「圣所（0 底鼓）→ 常规战斗（1.25s 淡入）→ Boss 一阶段（0.9s 淡入）→ Boss 狂暴（0.65s 淡入）→ 回到圣所（1.5s 淡入）」，全程转场 `riser / downlifter / impact` 叠加清晰且无咔哒爆音；
  - 暂停界面触发蒙纱（`setDucked(true)` 低通 `2.2 kHz`）、钉盘连击与元素爆发在 `1k–4kHz` 清脆可辨、毫无浑浊掩蔽。
