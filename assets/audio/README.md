# Echo Alchemist — 暗黑炼金音频资源目录 (Ver 16.3 CC0 实录拟音包)

## 1. BGM 分轨 (`assets/audio/stems/`)
| 槽位 | 文件 | BPM | 说明 |
|---|---|---:|---|
| `sanctuary` | `bgm_sanctuary_dmin_96bpm.mp3` | 96 | 圣所 / 工坊圆桌 / 炼金分馏仪 |
| `combat` | `bgm_combat_dmin_118bpm.mp3` | 118 | 常规战斗 / 研磨收集 |
| `boss_calm` | `bgm_boss_calm_dmin_132bpm.mp3` | 132 | Boss 战一阶段 |
| `boss_rage` | `bgm_boss_rage_dmin_144bpm.mp3` | 144 | Boss 战狂暴阶段 |

## 2. CC0-1.0 真实录制 Foley 拟音库 (`assets/audio/sfx/`, 22 槽位 × 2 变体 = 44 个 `.ogg`)
全部 SFX 均源自以下 **CC0 1.0 Universal (Public Domain)** 开源真实录音与专业音效库，经 `scripts/curate_cc0_foley_pack.py` 去静音、淡入淡出防爆音与 `-1.5 dBFS` 峰值归一化后编码为 Ogg Vorbis：

| 来源库 | 许可 | 覆盖槽位 |
|---|---|---|
| **Kenney.nl Impact Sounds** (`impact_glass_*`, `impact_metal_*`, `impact_bell_heavy_*`, `impact_mining_*`, `impact_plate_heavy_*`) | CC0 1.0 | `forge_peg_hit`, `gacha_shaker_clink`, `gacha_wheel_locked`, `gacha_rare_slowmo`, `gacha_golden_reveal`, `refine_crack`, `combat_hit_cryo` |
| **Kenney.nl RPG Audio** (`metal_latch`, `metal_click`, `door_open_1`, `door_close_2`, `handle_coins`, `knife_slice`) | CC0 1.0 | `gacha_gate_open`, `gacha_wheel_open`, `forge_slot_land`, `combat_shoot` |
| **Kenney.nl Sci-Fi Sounds** (`thruster_fire_*`, `explosion_crunch_*`, `low_frequency_explosion_*`, `force_field_*`, `slime_*`, `laser_small_*`) | CC0 1.0 | `refine_quench_ok`, `combat_hit_pyro`, `combat_hit_lightning`, `combat_hit_venom`, `combat_explosion`, `forge_fever_start`, `fusion_charge` |
| **Kenney.nl Interface Sounds** (`click_002..004`, `glass_001..006`) | CC0 1.0 | `ui_brass_click`, `forge_slot_land`, `forge_orb_showcase` |
| **OpenGameArt CC0** (`blacksmithhammer.wav`, `100-CC0-wood-metal-SFX.zip`, `magical_1/3.ogg`) | CC0 1.0 | `anvil_strike`, `gacha_gate_open`, `gacha_wheel_locked`, `gacha_rare_slowmo`, `gacha_golden_reveal`, `forge_evolve_burst` |
| **wyzowl/sfx-kit** (`bass-sub-drop-short`, `boom-hit-strong`, `boom-drop-medium`, `appear-burst`, `appear-materialise`) | CC0 1.0 | `gacha_rare_slowmo`, `gacha_golden_reveal`, `forge_orb_showcase`, `forge_evolve_burst`, `forge_fever_start`, `fusion_charge` |

> 更新 `assets/audio/sfx/` 或 `stems/` 后，运行 `node scripts/sync_audio_manifest.mjs` 刷新 `assets/audio/manifest.json`，并用 `node scripts/sync_audio_manifest.mjs --check` 校验。
