# 方案 C · 暗黑炼金混合音频制作与接入指南（Ver 13.7）

> **核心理念**：用 **AI 生成暗黑炼金高质感分轨 BGM（Suno v4 / Google Lyria 3.5）** + **关键炼金拟音 Foley（ElevenLabs Sound Effects）** 负责主体氛围与触觉材质，统一经 `src/audio/stem_bgm_player.js` 与 `src/audio.js` 的**阻尼石室混响胶水链**混音；**任何未装入或解码失败的音轨/拟音，都会零 404、零报错自动无损回退至 Ver 13.5 暗黑炼金哥特室内乐合成引擎**。

---

## 一、全局乐理与声学锁定（生成前必读）

为了确保 AI 分轨与程序化转场（`riser / downlifter / impact`）及 D 调五声钉盘钟琴（`ALCHEMY_SCALE_HZ`）严丝合缝，所有素材严格遵守以下规格：

| 参数 | 统一标准 | 说明 |
|---|---|---|
| **调式与根音** | **D Harmonic Minor / D Phrygian Dominant（D2 = 73.42 Hz）** | 与 `src/audio.js` 炼金音阶及 `src/music_engine.js` 同源锁定，切换不跑调 |
| **四大场景 BPM** | 圣所 `96 BPM` / 战斗 `118 BPM` / Boss 一阶 `132 BPM` / Boss 狂暴 `144 BPM` | 告别电子夜店四踩，凸显暗黑哥特炼金张力 |
| **响度目标** | BGM `-14 LUFS`（Peak ≤ `-1.0 dBTP`） / SFX `-10 LUFS` | 与 Ver 13.5 合成引擎同档响度，混合切换不突兀 |
| **Web 交付格式** | 优先 **`.ogg`（Opus 96 kbps）**，次选 **`.mp3`（128 kbps CBR）** | 4 条 60s 分轨 + 18 组双变体拟音总包体约 **3.2 ~ 4.2 MB** |
| **存放目录** | BGM → `assets/audio/stems/` · SFX → `assets/audio/sfx/` | 已纳入 Git 与 Railway 发布同步目录 |

---

## 二、3 分钟快速接入流程

### 路径 A：网页版 Suno + ElevenLabs 手动挑听（推荐，成品把控度最高）
1. 复制下方第三、四节的 Prompt，在 Suno v4 / v4.5 或 ElevenLabs 网页版生成并挑选最满意的成品；
2. 按表格中的标准文件名保存到 `assets/audio/stems/` 和 `assets/audio/sfx/`（或先全丢进一个下载目录 `D:\downloads\alchemy_audio`）；
3. 运行一键同步与校验脚本：
   ```bash
   # 如果文件已经放到 assets/audio/stems/ 和 assets/audio/sfx/：
   node scripts/sync_audio_manifest.mjs

   # 如果文件散放在外部下载目录，一键自动归类导入并刷新 manifest.json：
   node scripts/sync_audio_manifest.mjs --import "D:\downloads\alchemy_audio"
   ```
4. 刷新浏览器，暂停菜单中的 **🎻 音源模式** 会自动显示 `混合·分轨(4/4)`，点击可随时与 `纯合成` 实时 A/B 试听对比。

### 路径 B：API Key 一键自动生成（Google Lyria 3.5 + ElevenLabs API）
1. 在终端设置对应 API Key（二选一或全配）：
   ```powershell
   $env:GEMINI_API_KEY="你的_Google_Gemini_API_Key"       # 调用 lyria-3.5 生成暗黑炼金分轨
   $env:ELEVENLABS_API_KEY="你的_ElevenLabs_API_Key"      # 调用 Sound Generation API 生成炼金拟音
   ```
2. 先预演检查提示词与目标路径（不消耗额度）：
   ```bash
   node scripts/generate_scheme_c_audio.mjs --dry-run
   ```
3. 执行生成（自动落盘并刷新 `assets/audio/manifest.json`）：
   ```bash
   node scripts/generate_scheme_c_audio.mjs --bgm-only              # 仅用 Lyria 3.5 生成 4 首核心场景分轨
   node scripts/generate_scheme_c_audio.mjs --sfx-only --variants 2 # 仅用 ElevenLabs 生成 18 组 × 2 变体拟音
   node scripts/generate_scheme_c_audio.mjs                         # 全套生成并自动同步清单
   ```

---

## 三、BGM 分轨提示词配方包（Suno v4 / Lyria 3.5 通用）

> **统一要求**：勾选 **Instrumental（纯器乐、无人声歌词）**；Suno 建议开启 Seamless Loop 或裁剪 8/16 小节整数拍。

### 1. 圣所 / 工坊 / 炼金分馏仪（`sanctuary` · 96 BPM · 0 底鼓）
- **目标文件**：`assets/audio/stems/bgm_sanctuary_dmin_96bpm.ogg`（或 `.mp3`）
- **Suno Style / Lyria Prompt**：
  ```text
  Dark gothic alchemy sanctuary background music, 96 BPM, D harmonic minor, strictly instrumental, seamless loopable chamber orchestration. Pipe organ low D2 drone, delicate baroque harpsichord arpeggios, eerie wet-glass harmonica overtones, bowed solo cello, subtle antique brass clockwork ticking, distant muffled cathedral stone-hall reverb. Mysterious, arcane, somber, medieval occult workshop mood. NO electronic kick drum, NO EDM beat, NO modern synth bass, NO vocals.
  ```

### 2. 常规战斗 / 试炼场（`combat` · 118 BPM）
- **目标文件**：`assets/audio/stems/bgm_combat_dmin_118bpm.ogg`（或 `.mp3`）
- **Suno Style / Lyria Prompt**：
  ```text
  Dark gothic alchemy tactical combat music, 118 BPM, D harmonic minor and D Phrygian dominant, strictly instrumental, seamless loopable. Driving bowed cello ostinato, crisp harpsichord counter-melody, deep leather ritual war drums and timpani pulses, muted anvil percussion accents, haunting dark strings and low brass swells, cathedral stone chamber acoustics. Tense, methodical, occult dark fantasy battle. NO EDM four-on-the-floor kick, NO dubstep, NO vocals.
  ```

### 3. Boss 一阶段决战（`boss_calm` · 132 BPM）
- **目标文件**：`assets/audio/stems/bgm_boss_calm_dmin_132bpm.ogg`（或 `.mp3`）
- **Suno Style / Lyria Prompt**：
  ```text
  Epic dark gothic alchemy boss battle phase 1, 132 BPM, D Phrygian dominant, strictly instrumental, seamless loopable. Menacing grand pipe organ chords, aggressive staccato dark strings, relentless pounding war drums and taiko, wordless monastic male choir chants in Latin-like dark vowels, tolling cathedral bronze bell motif, forged iron anvil strikes. Ominous, theatrical, Souls-like dark fantasy alchemy boss theme. NO vocals lyrics, NO pop synth.
  ```

### 4. Boss 狂暴二阶段（`boss_rage` · 144 BPM）
- **目标文件**：`assets/audio/stems/bgm_boss_rage_dmin_144bpm.ogg`（或 `.mp3`）
- **Suno Style / Lyria Prompt**：
  ```text
  Frenzied dark gothic alchemy final boss phase 2 climax, 144 BPM, D harmonic minor, strictly instrumental, seamless loopable. Virtuosic frantic harpsichord and dark string runs, thunderous double-time ritual war drums and metallic anvil slams, soaring pipe organ fortissimo, dramatic wordless cathedral choir crescendo, dissonant tritone brass stabs. Relentless, desperate, gothic occult finale. NO EDM club beat, NO spoken lyrics.
  ```

### 可选：专属 Boss 覆写主题（放入 `assets/audio/stems/` 自动识别）
- `bgm_boss_ignis.ogg`（炽焰熔炉：136 BPM，沉重铁锤锻打 + 铜管烈焰轰鸣）
- `bgm_boss_glacies.ogg`（极寒晶棺：124 BPM，高频玻璃琴 + 冰晶钢片琴 + 凛冽低音提琴）
- `bgm_boss_tesla.ogg`（磁暴线圈：140 BPM，拨弦急板 + 高压电弧节奏纹理 + 哥特管风琴）
- `bgm_boss_ouroboros.ogg`（衔尾蛇终局：144 BPM，全编制大教堂管风琴赋格 + 圣咏 + 丧钟）

---

## 四、18 组暗黑炼金 Foley 拟音提示词（ElevenLabs Sound Effects）

> 每组建议生成 2–3 个变体（后缀 `_01` / `_02` / `_03`），引擎自动 round-robin 轮播并做 ±5% 微调变高，彻底消除高频重复机械感。

| 槽位 ID | 文件前缀（`assets/audio/sfx/`） | 时长 | 混音模式 | Bus | ElevenLabs 英文 Prompt |
|---|---|---:|---|---|---|
| `gacha_shaker_clink` | `gacha_shaker_clink_01.ogg` | `0.3s` | `layer` | `peg` | `Heavy glass alchemy marble clinking crisply inside a hollow antique brass rotary chamber, short dry foley tap, stone workshop room tone` |
| `gacha_gate_open` | `gacha_gate_open_01.ogg` | `0.6s` | `replace` | `peg` | `Heavy brass alchemy sluice gate unlatching with mechanical ratchet click and resonant metallic slide, crisp tactile steampunk gothic foley` |
| `gacha_wheel_open` | `gacha_wheel_open_01.ogg` | `0.35s` | `layer` | `peg` | `Antique brass clockwork ratchet wheel tooth clicking smoothly into place with warm bell resonance, crisp dark alchemy apparatus foley` |
| `gacha_wheel_locked` | `gacha_wheel_locked_01.ogg` | `0.4s` | `replace` | `peg` | `Heavy wrought iron deadbolt slamming shut with dull metallic thud and short muted clank, ominous dark dungeon lock foley` |
| `gacha_rare_slowmo` | `gacha_rare_slowmo_01.ogg` | `1.8s` | `layer` | `hall` | `Cinematic time-dilation sub bass drop blended with shimmering golden alchemy glass resonance and distant cathedral bronze bell swell` |
| `gacha_golden_reveal` | `gacha_golden_reveal_01.ogg` | `2.0s` | `layer` | `hall` | `Majestic gothic alchemy discovery chime, resonant golden cathedral bells and crystal harmonics swelling in a stone hall, dark fantasy loot reveal` |
| `forge_peg_hit` | `forge_peg_hit_01.ogg` | `0.25s` | `layer` | `peg` | `Small mithril silver pin struck cleanly by a dense glass marble, bright delicate metallic ping with short warm tail, dry studio foley` |
| `forge_orb_showcase` | `forge_orb_showcase_01.ogg` | `1.1s` | `layer` | `hall` | `Mystical alchemy crystal orb levitating closer with airy glass refraction whoosh and harmonic chime shimmer, slow-motion magical focus` |
| `forge_evolve_burst` | `forge_evolve_burst_01.ogg` | `1.8s` | `layer` | `hall` | `Arcane crucible fusion burst, deep forge sub impact followed by crystalline harmonic bloom and warm brass resonance in a gothic stone hall` |
| `refine_quench_ok` | `refine_quench_ok_01.ogg` | `1.6s` | `replace` | `hall` | `Red-hot forged metal plunged into dark alchemy oil with crisp sizzling steam hiss, immediately crowned by a triumphant bronze anvil chime` |
| `refine_crack` | `refine_crack_01.ogg` | `0.85s` | `replace` | `peg` | `Obsidian gemstone and thick alchemy flask developing a sharp hairline fracture crack with subtle ceramic tinkling shards, restrained foley` |
| `combat_shoot` | `combat_shoot_01.ogg` | `0.3s` | `layer` | `master` | `Compact antique brass pneumatic alchemy cannon firing a dense marble, punchy mechanical hammer click with tight low-end air thump` |
| `combat_hit_pyro` | `combat_hit_pyro_01.ogg` | `0.55s` | `layer` | `hall` | `Alchemical Greek fire vial igniting on impact with fierce flame whoosh and crackling ember burst, punchy dark fantasy combat SFX` |
| `combat_hit_cryo` | `combat_hit_cryo_01.ogg` | `0.55s` | `layer` | `hall` | `Instant frost crystal flash-freeze and sharp brittle ice shattering on impact, crisp cold high-frequency sparkle, dark fantasy SFX` |
| `combat_hit_lightning` | `combat_hit_lightning_01.ogg` | `0.45s` | `layer` | `hall` | `Tesla brass coil high-voltage electric arc snapping sharply with tight thunder crackle, dark alchemy steampunk lightning hit SFX` |
| `combat_hit_venom` | `combat_hit_venom_01.ogg` | `0.5s` | `layer` | `master` | `Corrosive green alchemy acid splashing and sizzling fiercely with wet bubbling hiss, short punchy dark fantasy poison impact` |
| `combat_explosion` | `combat_explosion_01.ogg` | `1.1s` | `layer` | `hall` | `Alchemical black-powder bomb detonation in a stone chamber, deep chesty sub rumble with shattering glass and muffled stone echo` |
| `ui_brass_click` | `ui_brass_click_01.ogg` | `0.16s` | `replace` | `peg` | `Tactile antique brass dial detent click against carved obsidian slate, crisp subtle luxury mechanical UI click foley` |
