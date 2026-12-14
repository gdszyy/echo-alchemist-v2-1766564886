# BGM 离线 DSP 测量报告

测量时间 UTC 2026-12-13T09:41:53.352636+00:00。运行模式 `full`。

## 四场景结果

P1 母带@Stem链是玩家实际听到的 MP3，取原始母带乘各场景 stem gain（依次 0.72 / 0.78 / 0.82 / 0.86），再经 StemBgmPlayer 链，含 160 Hz +1.6 dB、14.8 kHz 低通和 11% 混响。它不是原始 MP3。四首原始 MP3 的全曲 EBU R128 约为 −11.4 / −11.2 / −10.6 / −10.9 LUFS，下文 P0 为对应 16 小节测量。以 P1 比较同一汇合点的新版合成。独立 IR 能验证合成空间设计，不能代替母带自然尾音比对。

| 场景 | P1 母带@Stem链 LUFS-I | 旧版 LUFS-I | 新版 LUFS-I | 新版−P1 LU | 新版全段 dBTP | 场景门槛 |
|---|---:|---:|---:|---:|---:|---|
| sanctuary | -14.87 | -11.87 | -14.42 | 0.45 | -3.22 | PASS |
| combat | -13.58 | -11.52 | -14.04 | -0.46 | -3.05 | PASS |
| boss_calm | -13.10 | -10.81 | -13.12 | -0.02 | -3.93 | PASS |
| boss_rage | -12.37 | -10.69 | -12.64 | -0.27 | -3.09 | PASS |

## 方法与证据边界

- P0 使用指定 ffprobe 核验并由指定 ffmpeg 完整解码原 MP3。P1、P2、P3 为浏览器导出的 48 kHz、双声道 FLOAT WAV。
- P0 从解码起点跳过 2 小节。P1–P3 从 0.08 秒起点跳过 2 小节。各自截取后续 16 小节，稳态统计不含预热及尾音。真峰值和削波额外检查整个采集文件。
- K 加权采用 48 kHz BS.1770 系数，400 ms、100 ms 步进与 -70 LUFS / 相对 -10 LU 门。短时为 3 秒 / 100 ms，LRA 单独以 3 秒 / 1 秒窗口和 -70 / 相对 -20 LU 门计算。
- 五频段为 8192 点 Hann、75% 重叠 Welch 功率积分。真峰值为 4 倍多相重构估计。左右相关为去均值 Pearson，400 ms / 100 ms。有效窗双声道均方须大于 1e-7，连续至少两个危险读数计为 ≥200 ms。
- 完全单声道的 S/M 为负无穷。JSON 为保持可移植性以 -3000 dB 表示该数值下限，不将其视为测量缺失。
- IR 使用独立真实双声道脉冲响应，每倍频程 4 阶带通、Schroeder 反向积分，优先 -5 至 -35 dB 的 T30，不足时采用 -5 至 -25 dB 的 T20。拟合跨度至少 20 dB，端点由相邻采样插值得出。预延迟来自原始 IR 双声道首次超过各自峰值 1e-5 的采样。
- G12 方法版本 `2k6k-prominent-valley-v3`。在 2–6 kHz 用相同通量定位及 1 ms、3 ms 平滑的立体声功率包络，在一个 16 分音符时值内寻找最近显著局部谷底和邻近显著峰。谷底相对峰的幅度显著度至少为峰值 10%，或者谷底自身低于峰值 10% 以覆盖接近静音的起点。谷底到峰的能量至少增加一倍，局部峰达到附近固定窗口最大值的 90%。10% 至 90% 上升段允许不超过总幅度 10% 的短暂回落，不跨前一个通量事件。后续延音长度不参与事件筛选。
- P1、P3 混音起音是相同声学口径的代理，不证明乐器身份。Sanctuary 用 pluck，其余用 perc，G12 单轨为 48 个音符。两份混音及单轨各 ≥20 个有效事件，P3 混音及单轨的 attack 都须为 2–12 ms，混音间 attack 差 ≤5 ms、Punch 差 ≤2 dB。原全频包络代理及严格尾窗筛法仅作对照。
- strings / choir 长音用已知计划时刻 80 ms + n×480 ms 的 24 个 260 ms 观察窗，按双声道宽带 1 ms RMS 包络与窗口峰值计算 10%→90% 起音和 Punch。长音只报告测量结果，不套用打击乐 2–12 ms 门槛，也不将它当作母带同乐器对照。
- 2026-12-13 使用封存 WAV 补测长音及 P1/P2 全文件真峰值和削波，重新计算四场景 IR，并对 G12 应用四场景相同的 P3 混音绝对起音门槛。原 full 采集和 `metrics.json` 未被覆盖，下列补测行来自对封存 WAV 的重新计算。
- MONO 对每个已知声部独立计算 250–4000 Hz 的立体声平均功率与折叠 Mid 功率比，允许损失 ≤3 dB。Sanctuary 不生成 brass；无有效频带能量不判通过。混音与单轨是不同证据，均保留读数。
- 自然尾音筛选采用倍频程带通、20 ms 均方加 100 ms 平滑，寻找 ≥20 dB、R² ≥0.90 且反弹不超过 2 dB 的候选。混合音乐未能证实各候选为孤立自然尾音前，对齐结论保持 INSUFFICIENT。
- G21 使用 1.000–1.100 秒的预警窗口及 2–6 kHz 带通，前提是 stress_sfx 为关键预警单独轨。单轨波形无法证明它不混有其他 SFX。

## 逐场景对照与判定

P1 为正式 Stem 链母带，P2 为改动前合成基线，P3 为新版。门槛只比较 P3 与 P1，P2 供变化参考。P0 的原 MP3 读数另列。

### sanctuary

| 指标 | P1 母带@Stem链 | P2 旧基线 | P3 新版 | 门槛 | 判定 |
|---|---:|---:|---:|---|---|
| G01 输入与分析样本 | 48000 Hz / 1920000 样本/声道 | 48000 Hz / 1920000 样本/声道 | 48000 Hz / 1920000 样本/声道 | 四个位置均为双声道有效数据 | PASS |
| G03 LUFS-I | -14.87 | -11.87 | -14.42 | P3−P1 绝对差 ≤1.5 LU | PASS |
| G03 有效积分块数 | 397.00 | 397.00 | 397.00 | 400 ms 块、100 ms 步进 | 参考 |
| G04 LUFS-S 最小值 | -19.79 | -12.63 | -17.77 | 有效窗口参考读数 | 参考 |
| G04 LUFS-S P10 | -16.69 | -12.42 | -17.11 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S P50 | -15.29 | -11.76 | -15.00 | P3−P1 绝对差 ≤1.5 LU | PASS |
| G04 LUFS-S P90 | -12.99 | -11.41 | -12.65 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S 最大值 | -11.64 | -11.19 | -12.49 | 有效窗口参考读数 | 参考 |
| G04 LUFS-S P90−P10 | 3.70 | 1.01 | 4.46 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S 有效窗口数 | 371 | 371 | 371 | 3 秒窗、100 ms 步进 | 参考 |
| G05 频带 20-80 Hz | 35.870% | 37.880% | 40.506% | Δ 0.528 dB，绝对值 ≤2 dB | PASS |
| G05 频带 80-250 Hz | 34.734% | 34.246% | 31.893% | Δ -0.371 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 250-1000 Hz | 23.017% | 19.761% | 22.289% | Δ -0.139 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 1000-4000 Hz | 6.242% | 7.791% | 5.301% | Δ -0.710 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 4000-16000 Hz | 0.138% | 0.322% | 0.011% | Δ -0.126 pp，绝对值 ≤0.25 pp | PASS |
| G06 全频相关 | 0.515 | 0.828 | 0.580 | P3 在 (0.37, 0.67) | PASS |
| G07 全频 S/M dB | -4.944 | -10.266 | -5.759 | P3 在 (-6.5, -3.5) | PASS |
| G08 低频相关 | 0.773 | 0.995 | 0.952 | P3 在 (0.9, 1) | PASS |
| G08 低频 S/M dB | -8.94 | -26.22 | -16.09 | P3 ≤−15 dB | PASS |
| G09 负相关危险 | 0 段 / 397 有效窗 | 0 段 / 397 有效窗 | 0 段 / 397 有效窗 | P3 无 ≥200 ms 危险段 | PASS |
| 混音 MONO 折叠损失 full Hz dB | 1.21 | 0.39 | 1.03 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 20-80 Hz dB | 0.26 | 0.00 | 0.00 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 80-250 Hz dB | 1.63 | 0.38 | 1.61 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 250-1000 Hz dB | 2.13 | 0.99 | 2.39 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 1000-4000 Hz dB | 2.06 | 1.05 | 1.70 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 4000-16000 Hz dB | 2.19 | 0.47 | 1.68 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 250-4000 Hz dB | 2.11 | 1.01 | 2.25 | 混音参考，单声部以下表判定 | 参考 |
| MONO 单轨 bass 损失 dB | 无独立轨 | 无独立轨 | 0.00 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 cello 损失 dB | 无独立轨 | 无独立轨 | 1.87 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 strings 损失 dB | 无独立轨 | 无独立轨 | 1.82 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 pluck 损失 dB | 无独立轨 | 无独立轨 | 2.34 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 bell 损失 dB | 无独立轨 | 无独立轨 | 0.36 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 choir 损失 dB | 无独立轨 | 无独立轨 | 2.09 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 perc 损失 dB | 无独立轨 | 无独立轨 | 0.00 | P3 单轨 ≤3 dB | PASS |
| G10 IR 125 Hz T60 | 无独立 IR | 无独立 IR | L 1.183 s / R² 0.995; R 1.346 s / R² 0.960 | 双声道 0.95–1.55 s，R² ≥0.90 | PASS |
| G10 IR 500 Hz T60 | 无独立 IR | 无独立 IR | L 1.900 s / R² 0.998; R 1.914 s / R² 0.998 | 双声道 1.70–2.20 s，R² ≥0.90 | PASS |
| G10 IR 1000 Hz T60 | 无独立 IR | 无独立 IR | L 2.130 s / R² 0.997; R 2.167 s / R² 0.999 | 双声道 1.85–2.30 s，R² ≥0.90 | PASS |
| G10 IR 2000 Hz T60 | 无独立 IR | 无独立 IR | L 1.837 s / R² 0.999; R 1.848 s / R² 1.000 | 双声道 1.60–2.10 s，R² ≥0.90 | PASS |
| G10 IR 4000 Hz T60 | 无独立 IR | 无独立 IR | L 1.404 s / R² 0.999; R 1.341 s / R² 1.000 | 双声道 1.10–1.60 s，R² ≥0.90 | PASS |
| G10 IR 8000 Hz T60 | 无独立 IR | 无独立 IR | L 0.902 s / R² 1.000; R 0.889 s / R² 1.000 | 双声道 0.55–1.15 s，R² ≥0.90 | PASS |
| G10 IR 预延迟 ms | 无独立 IR | 无独立 IR | [32.0, 32.0] | 双声道 (28, 36) ms | PASS |
| G11 LRA LU | 4.25 | 0.97 | 4.47 | P3−P1 绝对差 ≤2 | PASS |
| G11 Crest dB | 13.18 | 10.09 | 12.63 | P3−P1 绝对差 ≤1.5 | PASS |
| G11 LRA 有效窗口数 | 38 | 38 | 38 | 3 秒窗、1 秒步进 | 参考 |
| RMS dBFS | -16.26 | -13.18 | -15.94 | 双声道均方根，参考 | 参考 |
| 采样峰值 dBFS | -3.08 | -3.09 | -3.31 | 稳态片段采样峰，参考 | 参考 |
| G13 稳态真峰值 dBTP | -3.07 | -3.08 | -3.31 | 参考，P3 全文件及 P4 判 ≤−1 dBTP | 参考 |
| G13 全文件真峰值 dBTP | -3.07 | -3.08 | -3.22 | P3 ≤−1 dBTP；P4 另列 | PASS |
| G14 稳态削波采样数 | 0 | 0 | 0 | 参考，P3 全文件及 P4 必须为 0 | 参考 |
| G14 全文件削波采样数 | 0 | 0 | 0 | P3 = 0；P4 另列 | PASS |
| G12 同带混音有效 onset 数 | 132 | 166 | 127 | P1、P3 及 P3 pluck 单轨各 ≥20 | PASS |
| G12 混音 attack 中位 ms | 4.00 | 2.00 | 2.00 | P3−P1 绝对差 ≤5，且 P3 为 2–12 ms | PASS |
| G12 混音 Punch 中位 dB | 2.98 | 0.65 | 1.12 | P3−P1 绝对差 ≤2 | PASS |
| G12 pluck 单轨 attack 中位 ms | 无独立轨 | 无独立轨 | 3.00 | P3 单轨 2–12 ms | PASS |
| 自然尾音候选 125 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 500 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 1000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 2000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 4000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 8000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |

每项判定为对应子项结果，G10、G11、G12 等完整门禁的综合结果如下。

| 门禁 | 结果 | 实际读数和条件 |
|---|---|---|
| G01 | PASS | P0–P3 decoded, stereo and non-silent |
| G03 | PASS | Δ +0.453 LU; limit ±1.5 |
| G04 | PASS | p10 -0.42/2, p50 +0.29/1.5, p90 +0.34/2, span +0.76/2 LU |
| G05 | PASS | 20-80 +0.528 dB (±2); 80-250 -0.371 dB (±1.5); 250-1000 -0.139 dB (±1.5); 1000-4000 -0.710 dB (±1.5); 4000-16000 -0.126 pp (±0.25) |
| G06 | PASS | 0.5803495339035678, limits (0.37, 0.67) |
| G07 | PASS | -5.758663427526579 dB, limits (-6.5, -3.5) |
| G08 | PASS | low correlation 0.9519546143715611, S/M -16.087817423939672 dB |
| G09 | PASS | 0 dangerous runs, 397 valid windows |
| MONO | PASS | bass 0.00 dB PASS; cello 1.87 dB PASS; strings 1.82 dB PASS; pluck 2.34 dB PASS; bell 0.36 dB PASS; choir 2.09 dB PASS; perc 0.00 dB PASS |
| G10 | PASS | six octave bands × two channels plus total pre-delay |
| G11 | PASS | Δ LRA +0.22 LU, Δ crest -0.54 dB |
| G12 | PASS | P1 mix / P3 mix / P3 pluck short 2–6 kHz onsets 132/127/23; attack P1/P3 mix 4.0/2.0 ms (Δ -2.0, limit ±5), P3 pluck 3.0 ms (2–12), mix punch Δ -1.85 dB (±2) |
| G13 | PASS | P3 full capture -3.222354856257757 dBTP; P4 checked globally |
| G14 | PASS | P3 full capture 0 clipped channel-samples; P4 checked globally |

- P0 来源 `assets/audio/stems/bgm_sanctuary_dmin_96bpm.mp3`，采样区间 5.0000–45.0000 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。
  原 MP3 片段 1920000 样本/声道。LUFS-I -11.89，LUFS-S min/P10/P50/P90/max -16.69/-13.78/-12.21/-10.07/-8.81，有效 371 窗，LRA 4.23，RMS -13.42 dBFS，采样峰 -1.92 dBFS，真峰 -1.92 dBTP，Crest 11.50 dB。
  频段 20-80 33.335%, 80-250 31.672%, 250-1000 26.920%, 1000-4000 7.911%, 4000-16000 0.162%。全频相关 0.498，S/M -4.74 dB，低频相关 0.782，低频 S/M -9.11 dB。MONO 折叠损失全频/250–4 kHz 1.26/2.12 dB。
  400 ms 有效相关窗 397，危险连续段 []。逐窗读数和各频段折叠损失见 `scratch/bgm_alignment_audio/metrics.json`。
  自然尾音候选 125 Hz 0 个 / INSUFFICIENT s, 500 Hz 0 个 / INSUFFICIENT s, 1000 Hz 0 个 / INSUFFICIENT s, 2000 Hz 0 个 / INSUFFICIENT s, 4000 Hz 0 个 / INSUFFICIENT s, 8000 Hz 0 个 / INSUFFICIENT s，候选身份未隔离核实。

- P1 来源 `scratch/bgm_alignment_audio/sanctuary_P1.wav`，采样区间 5.0800–45.0800 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

- P2 来源 `scratch/bgm_alignment_audio/sanctuary_P2.wav`，采样区间 5.0800–45.0800 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

- P3 来源 `scratch/bgm_alignment_audio/sanctuary_P3.wav`，采样区间 5.0800–45.0800 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

独立声部 MONO 折叠及瞬态

| 声部 | 250–4000 Hz 折叠损失 dB | 频段 RMS dBFS | onset 数 | attack 中位 ms | Punch 中位 dB |
|---|---:|---:|---:|---:|---:|
| bass | 0.00 | -37.72 | 23 | 4.00 | 4.88 |
| cello | 1.87 | -24.83 | 24 | 0.00 | 2.79 |
| strings | 1.82 | -22.24 | 24 | 89.00 | -10.35 |
| pluck | 2.34 | -27.61 | 23 | 3.00 | 11.23 |
| bell | 0.36 | -28.92 | 23 | 6.00 | 19.19 |
| choir | 2.09 | -20.21 | 24 | 78.00 | -9.80 |
| perc | 0.00 | -47.11 | 23 | 2.00 | 29.68 |
| P0 同带上升沿 | — | — | 135 | 4.00 | 2.95 |
| P0 严格尾窗对照 | — | — | 9 | 31.00 | 3.02 |
| P0 旧全频代理 | — | — | 251 | 25.00 | 0.23 |
| P1 同带上升沿 | — | — | 132 | 4.00 | 2.98 |
| P1 严格尾窗对照 | — | — | 8 | 27.50 | 4.35 |
| P1 旧全频代理 | — | — | 248 | 23.50 | 0.20 |
| P2 同带上升沿 | — | — | 166 | 2.00 | 0.65 |
| P2 严格尾窗对照 | — | — | 1 | 7.00 | 2.34 |
| P2 旧全频代理 | — | — | 232 | 8.50 | 0.21 |
| P3 同带上升沿 | — | — | 127 | 2.00 | 1.12 |
| P3 严格尾窗对照 | — | — | 3 | 13.00 | 2.38 |
| P3 旧全频代理 | — | — | 232 | 4.00 | 0.20 |

IR 测量

| 频率 Hz | 限值 s | 左 T60 / R² / 拟合 | 右 T60 / R² / 拟合 |
|---:|---|---|---|
| 125 | (0.95, 1.55) | 1.183 / 0.995 / [-5, -35] PASS | 1.346 / 0.960 / [-5, -35] PASS |
| 500 | (1.7, 2.2) | 1.900 / 0.998 / [-5, -35] PASS | 1.914 / 0.998 / [-5, -35] PASS |
| 1000 | (1.85, 2.3) | 2.130 / 0.997 / [-5, -35] PASS | 2.167 / 0.999 / [-5, -35] PASS |
| 2000 | (1.6, 2.1) | 1.837 / 0.999 / [-5, -35] PASS | 1.848 / 1.000 / [-5, -35] PASS |
| 4000 | (1.1, 1.6) | 1.404 / 0.999 / [-5, -35] PASS | 1.341 / 1.000 / [-5, -35] PASS |
| 8000 | (0.55, 1.15) | 0.902 / 1.000 / [-5, -35] PASS | 0.889 / 1.000 / [-5, -35] PASS |

预延迟 L/R [32.0, 32.0] ms，要求 (28, 36) ms。自然尾音候选不是房间 RT60，其来源身份尚未隔离核实。

### combat

| 指标 | P1 母带@Stem链 | P2 旧基线 | P3 新版 | 门槛 | 判定 |
|---|---:|---:|---:|---|---|
| G01 输入与分析样本 | 48000 Hz / 1562034 样本/声道 | 48000 Hz / 1562034 样本/声道 | 48000 Hz / 1562034 样本/声道 | 四个位置均为双声道有效数据 | PASS |
| G03 LUFS-I | -13.58 | -11.52 | -14.04 | P3−P1 绝对差 ≤1.5 LU | PASS |
| G03 有效积分块数 | 322.00 | 322.00 | 322.00 | 400 ms 块、100 ms 步进 | 参考 |
| G04 LUFS-S 最小值 | -15.95 | -12.15 | -15.11 | 有效窗口参考读数 | 参考 |
| G04 LUFS-S P10 | -15.20 | -12.00 | -14.86 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S P50 | -14.04 | -11.42 | -14.15 | P3−P1 绝对差 ≤1.5 LU | PASS |
| G04 LUFS-S P90 | -12.29 | -11.22 | -13.29 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S 最大值 | -11.90 | -11.10 | -13.10 | 有效窗口参考读数 | 参考 |
| G04 LUFS-S P90−P10 | 2.91 | 0.78 | 1.57 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S 有效窗口数 | 296 | 296 | 296 | 3 秒窗、100 ms 步进 | 参考 |
| G05 频带 20-80 Hz | 22.513% | 37.508% | 30.896% | Δ 1.375 dB，绝对值 ≤2 dB | PASS |
| G05 频带 80-250 Hz | 45.726% | 42.568% | 41.443% | Δ -0.427 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 250-1000 Hz | 24.565% | 14.439% | 21.756% | Δ -0.528 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 1000-4000 Hz | 4.979% | 5.134% | 4.152% | Δ -0.788 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 4000-16000 Hz | 2.217% | 0.351% | 1.754% | Δ -1.018 dB，绝对值 ≤1.8 dB | PASS |
| G06 全频相关 | 0.586 | 0.895 | 0.583 | P3 在 (0.43, 0.73) | PASS |
| G07 全频 S/M dB | -5.830 | -12.544 | -5.787 | P3 在 (-7.2, -4.2) | PASS |
| G08 低频相关 | 0.731 | 0.997 | 0.987 | P3 在 (0.9, 1) | PASS |
| G08 低频 S/M dB | -8.07 | -28.73 | -21.85 | P3 ≤−15 dB | PASS |
| G09 负相关危险 | 0 段 / 322 有效窗 | 0 段 / 322 有效窗 | 0 段 / 322 有效窗 | P3 无 ≥200 ms 危险段 | PASS |
| 混音 MONO 折叠损失 full Hz dB | 1.01 | 0.24 | 1.02 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 20-80 Hz dB | 0.27 | 0.00 | 0.00 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 80-250 Hz dB | 1.09 | 0.19 | 1.29 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 250-1000 Hz dB | 1.31 | 0.77 | 2.06 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 1000-4000 Hz dB | 2.62 | 1.03 | 1.66 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 4000-16000 Hz dB | 1.32 | 0.55 | 1.96 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 250-4000 Hz dB | 1.50 | 0.84 | 1.99 | 混音参考，单声部以下表判定 | 参考 |
| MONO 单轨 bass 损失 dB | 无独立轨 | 无独立轨 | 0.00 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 cello 损失 dB | 无独立轨 | 无独立轨 | 1.77 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 strings 损失 dB | 无独立轨 | 无独立轨 | 1.86 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 pluck 损失 dB | 无独立轨 | 无独立轨 | 2.18 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 bell 损失 dB | 无独立轨 | 无独立轨 | 0.28 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 brass 损失 dB | 无独立轨 | 无独立轨 | 0.86 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 choir 损失 dB | 无独立轨 | 无独立轨 | 2.17 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 perc 损失 dB | 无独立轨 | 无独立轨 | 0.01 | P3 单轨 ≤3 dB | PASS |
| G10 IR 125 Hz T60 | 无独立 IR | 无独立 IR | L 0.873 s / R² 0.990; R 0.917 s / R² 0.979 | 双声道 0.65–1.25 s，R² ≥0.90 | PASS |
| G10 IR 500 Hz T60 | 无独立 IR | 无独立 IR | L 1.594 s / R² 0.996; R 1.600 s / R² 0.998 | 双声道 1.30–1.80 s，R² ≥0.90 | PASS |
| G10 IR 1000 Hz T60 | 无独立 IR | 无独立 IR | L 1.643 s / R² 0.998; R 1.666 s / R² 0.998 | 双声道 1.40–1.90 s，R² ≥0.90 | PASS |
| G10 IR 2000 Hz T60 | 无独立 IR | 无独立 IR | L 1.492 s / R² 0.999; R 1.484 s / R² 0.999 | 双声道 1.20–1.70 s，R² ≥0.90 | PASS |
| G10 IR 4000 Hz T60 | 无独立 IR | 无独立 IR | L 1.099 s / R² 1.000; R 1.113 s / R² 0.999 | 双声道 0.85–1.35 s，R² ≥0.90 | PASS |
| G10 IR 8000 Hz T60 | 无独立 IR | 无独立 IR | L 0.733 s / R² 0.999; R 0.731 s / R² 0.999 | 双声道 0.40–1.00 s，R² ≥0.90 | PASS |
| G10 IR 预延迟 ms | 无独立 IR | 无独立 IR | [24.0, 24.0] | 双声道 (20, 28) ms | PASS |
| G11 LRA LU | 3.05 | 0.78 | 1.65 | P3−P1 绝对差 ≤2 | PASS |
| G11 Crest dB | 11.96 | 9.52 | 12.77 | P3−P1 绝对差 ≤1.5 | PASS |
| G11 LRA 有效窗口数 | 30 | 30 | 30 | 3 秒窗、1 秒步进 | 参考 |
| RMS dBFS | -15.45 | -12.61 | -15.86 | 双声道均方根，参考 | 参考 |
| 采样峰值 dBFS | -3.49 | -3.09 | -3.10 | 稳态片段采样峰，参考 | 参考 |
| G13 稳态真峰值 dBTP | -3.43 | -3.08 | -3.05 | 参考，P3 全文件及 P4 判 ≤−1 dBTP | 参考 |
| G13 全文件真峰值 dBTP | -3.43 | -3.08 | -3.05 | P3 ≤−1 dBTP；P4 另列 | PASS |
| G14 稳态削波采样数 | 0 | 0 | 0 | 参考，P3 全文件及 P4 必须为 0 | 参考 |
| G14 全文件削波采样数 | 0 | 0 | 0 | P3 = 0；P4 另列 | PASS |
| G12 同带混音有效 onset 数 | 115 | 160 | 142 | P1、P3 及 P3 perc 单轨各 ≥20 | PASS |
| G12 混音 attack 中位 ms | 5.00 | 2.00 | 2.00 | P3−P1 绝对差 ≤5，且 P3 为 2–12 ms | PASS |
| G12 混音 Punch 中位 dB | 2.00 | 1.18 | 1.05 | P3−P1 绝对差 ≤2 | PASS |
| G12 perc 单轨 attack 中位 ms | 无独立轨 | 无独立轨 | 3.00 | P3 单轨 2–12 ms | PASS |
| 自然尾音候选 125 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 500 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 1000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 2000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 4000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 8000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |

每项判定为对应子项结果，G10、G11、G12 等完整门禁的综合结果如下。

| 门禁 | 结果 | 实际读数和条件 |
|---|---|---|
| G01 | PASS | P0–P3 decoded, stereo and non-silent |
| G03 | PASS | Δ -0.456 LU; limit ±1.5 |
| G04 | PASS | p10 +0.34/2, p50 -0.11/1.5, p90 -1.00/2, span -1.34/2 LU |
| G05 | PASS | 20-80 +1.375 dB (±2); 80-250 -0.427 dB (±1.5); 250-1000 -0.528 dB (±1.5); 1000-4000 -0.788 dB (±1.5); 4000-16000 -1.018 dB (±1.8) |
| G06 | PASS | 0.5825655499034995, limits (0.43, 0.73) |
| G07 | PASS | -5.78741548075066 dB, limits (-7.2, -4.2) |
| G08 | PASS | low correlation 0.9871085060272903, S/M -21.851027533457206 dB |
| G09 | PASS | 0 dangerous runs, 322 valid windows |
| MONO | PASS | bass 0.00 dB PASS; cello 1.77 dB PASS; strings 1.86 dB PASS; pluck 2.18 dB PASS; bell 0.28 dB PASS; brass 0.86 dB PASS; choir 2.17 dB PASS; perc 0.01 dB PASS |
| G10 | PASS | six octave bands × two channels plus total pre-delay |
| G11 | PASS | Δ LRA -1.39 LU, Δ crest +0.80 dB |
| G12 | PASS | P1 mix / P3 mix / P3 perc short 2–6 kHz onsets 115/142/47; attack P1/P3 mix 5.0/2.0 ms (Δ -3.0, limit ±5), P3 perc 3.0 ms (2–12), mix punch Δ -0.95 dB (±2) |
| G13 | PASS | P3 full capture -3.0544634286728405 dBTP; P4 checked globally |
| G14 | PASS | P3 full capture 0 clipped channel-samples; P4 checked globally |

- P0 来源 `assets/audio/stems/bgm_combat_dmin_118bpm.mp3`，采样区间 4.0678–36.6102 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。
  原 MP3 片段 1562034 样本/声道。LUFS-I -11.31，LUFS-S min/P10/P50/P90/max -13.58/-12.92/-11.90/-9.97/-9.55，有效 296 窗，LRA 3.20，RMS -13.32 dBFS，采样峰 -1.88 dBFS，真峰 -1.79 dBTP，Crest 11.44 dB。
  频段 20-80 21.336%, 80-250 41.210%, 250-1000 28.675%, 1000-4000 6.338%, 4000-16000 2.442%。全频相关 0.577，S/M -5.71 dB，低频相关 0.740，低频 S/M -8.24 dB。MONO 折叠损失全频/250–4 kHz 1.03/1.51 dB。
  400 ms 有效相关窗 322，危险连续段 []。逐窗读数和各频段折叠损失见 `scratch/bgm_alignment_audio/metrics.json`。
  自然尾音候选 125 Hz 0 个 / INSUFFICIENT s, 500 Hz 0 个 / INSUFFICIENT s, 1000 Hz 0 个 / INSUFFICIENT s, 2000 Hz 0 个 / INSUFFICIENT s, 4000 Hz 0 个 / INSUFFICIENT s, 8000 Hz 0 个 / INSUFFICIENT s，候选身份未隔离核实。

- P1 来源 `scratch/bgm_alignment_audio/combat_P1.wav`，采样区间 4.1478–36.6902 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

- P2 来源 `scratch/bgm_alignment_audio/combat_P2.wav`，采样区间 4.1478–36.6902 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

- P3 来源 `scratch/bgm_alignment_audio/combat_P3.wav`，采样区间 4.1478–36.6902 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

独立声部 MONO 折叠及瞬态

| 声部 | 250–4000 Hz 折叠损失 dB | 频段 RMS dBFS | onset 数 | attack 中位 ms | Punch 中位 dB |
|---|---:|---:|---:|---:|---:|
| bass | 0.00 | -39.37 | 23 | 4.00 | 4.33 |
| cello | 1.77 | -23.65 | 24 | 0.00 | 1.28 |
| strings | 1.86 | -22.64 | 24 | 89.00 | -10.29 |
| pluck | 2.18 | -29.08 | 21 | 3.00 | 12.83 |
| bell | 0.28 | -31.94 | 23 | 3.00 | 19.55 |
| brass | 0.86 | -32.38 | 24 | 2.00 | 2.23 |
| choir | 2.17 | -22.39 | 24 | 83.50 | -9.85 |
| perc | 0.01 | -42.98 | 47 | 3.00 | 32.18 |
| P0 同带上升沿 | — | — | 111 | 5.00 | 2.13 |
| P0 严格尾窗对照 | — | — | 34 | 18.50 | 2.50 |
| P0 旧全频代理 | — | — | 205 | 30.00 | -0.26 |
| P1 同带上升沿 | — | — | 115 | 5.00 | 2.00 |
| P1 严格尾窗对照 | — | — | 34 | 19.00 | 2.50 |
| P1 旧全频代理 | — | — | 210 | 31.00 | -0.29 |
| P2 同带上升沿 | — | — | 160 | 2.00 | 1.18 |
| P2 严格尾窗对照 | — | — | 5 | 7.00 | 2.83 |
| P2 旧全频代理 | — | — | 198 | 12.00 | -0.09 |
| P3 同带上升沿 | — | — | 142 | 2.00 | 1.05 |
| P3 严格尾窗对照 | — | — | 22 | 6.00 | 7.39 |
| P3 旧全频代理 | — | — | 195 | 14.00 | 0.48 |

IR 测量

| 频率 Hz | 限值 s | 左 T60 / R² / 拟合 | 右 T60 / R² / 拟合 |
|---:|---|---|---|
| 125 | (0.65, 1.25) | 0.873 / 0.990 / [-5, -35] PASS | 0.917 / 0.979 / [-5, -35] PASS |
| 500 | (1.3, 1.8) | 1.594 / 0.996 / [-5, -35] PASS | 1.600 / 0.998 / [-5, -35] PASS |
| 1000 | (1.4, 1.9) | 1.643 / 0.998 / [-5, -35] PASS | 1.666 / 0.998 / [-5, -35] PASS |
| 2000 | (1.2, 1.7) | 1.492 / 0.999 / [-5, -35] PASS | 1.484 / 0.999 / [-5, -35] PASS |
| 4000 | (0.85, 1.35) | 1.099 / 1.000 / [-5, -35] PASS | 1.113 / 0.999 / [-5, -35] PASS |
| 8000 | (0.4, 1.0) | 0.733 / 0.999 / [-5, -35] PASS | 0.731 / 0.999 / [-5, -35] PASS |

预延迟 L/R [24.0, 24.0] ms，要求 (20, 28) ms。自然尾音候选不是房间 RT60，其来源身份尚未隔离核实。

### boss_calm

| 指标 | P1 母带@Stem链 | P2 旧基线 | P3 新版 | 门槛 | 判定 |
|---|---:|---:|---:|---|---|
| G01 输入与分析样本 | 48000 Hz / 1396364 样本/声道 | 48000 Hz / 1396364 样本/声道 | 48000 Hz / 1396364 样本/声道 | 四个位置均为双声道有效数据 | PASS |
| G03 LUFS-I | -13.10 | -10.81 | -13.12 | P3−P1 绝对差 ≤1.5 LU | PASS |
| G03 有效积分块数 | 287.00 | 287.00 | 287.00 | 400 ms 块、100 ms 步进 | 参考 |
| G04 LUFS-S 最小值 | -14.08 | -11.45 | -14.08 | 有效窗口参考读数 | 参考 |
| G04 LUFS-S P10 | -13.73 | -11.27 | -13.75 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S P50 | -13.14 | -10.72 | -13.22 | P3−P1 绝对差 ≤1.5 LU | PASS |
| G04 LUFS-S P90 | -12.41 | -10.51 | -12.55 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S 最大值 | -12.19 | -10.40 | -12.44 | 有效窗口参考读数 | 参考 |
| G04 LUFS-S P90−P10 | 1.32 | 0.76 | 1.20 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S 有效窗口数 | 261 | 261 | 261 | 3 秒窗、100 ms 步进 | 参考 |
| G05 频带 20-80 Hz | 11.252% | 32.612% | 13.480% | Δ 0.785 dB，绝对值 ≤2 dB | PASS |
| G05 频带 80-250 Hz | 28.798% | 44.672% | 29.601% | Δ 0.119 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 250-1000 Hz | 34.269% | 16.584% | 33.474% | Δ -0.102 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 1000-4000 Hz | 23.496% | 5.681% | 21.792% | Δ -0.327 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 4000-16000 Hz | 2.186% | 0.451% | 1.654% | Δ -1.209 dB，绝对值 ≤1.8 dB | PASS |
| G06 全频相关 | 0.591 | 0.882 | 0.548 | P3 在 (0.37, 0.67) | PASS |
| G07 全频 S/M dB | -5.893 | -12.026 | -5.345 | P3 在 (-6.6, -3.6) | PASS |
| G08 低频相关 | 0.618 | 0.997 | 0.983 | P3 在 (0.9, 1) | PASS |
| G08 低频 S/M dB | -6.21 | -28.48 | -20.75 | P3 ≤−15 dB | PASS |
| G09 负相关危险 | 0 段 / 287 有效窗 | 0 段 / 287 有效窗 | 0 段 / 287 有效窗 | P3 无 ≥200 ms 危险段 | PASS |
| 混音 MONO 折叠损失 full Hz dB | 0.99 | 0.26 | 1.11 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 20-80 Hz dB | 0.75 | 0.00 | 0.00 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 80-250 Hz dB | 1.04 | 0.18 | 0.57 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 250-1000 Hz dB | 0.91 | 0.81 | 1.84 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 1000-4000 Hz dB | 1.14 | 1.02 | 1.67 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 4000-16000 Hz dB | 1.44 | 0.73 | 1.53 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 250-4000 Hz dB | 1.00 | 0.86 | 1.77 | 混音参考，单声部以下表判定 | 参考 |
| MONO 单轨 bass 损失 dB | 无独立轨 | 无独立轨 | -0.00 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 cello 损失 dB | 无独立轨 | 无独立轨 | 1.31 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 strings 损失 dB | 无独立轨 | 无独立轨 | 1.92 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 pluck 损失 dB | 无独立轨 | 无独立轨 | 1.88 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 bell 损失 dB | 无独立轨 | 无独立轨 | 0.25 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 brass 损失 dB | 无独立轨 | 无独立轨 | 0.62 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 choir 损失 dB | 无独立轨 | 无独立轨 | 2.28 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 perc 损失 dB | 无独立轨 | 无独立轨 | 0.02 | P3 单轨 ≤3 dB | PASS |
| G10 IR 125 Hz T60 | 无独立 IR | 无独立 IR | L 1.198 s / R² 0.985; R 1.240 s / R² 0.991 | 双声道 0.90–1.50 s，R² ≥0.90 | PASS |
| G10 IR 500 Hz T60 | 无独立 IR | 无独立 IR | L 1.971 s / R² 0.999; R 2.124 s / R² 0.999 | 双声道 1.75–2.25 s，R² ≥0.90 | PASS |
| G10 IR 1000 Hz T60 | 无独立 IR | 无独立 IR | L 2.062 s / R² 0.998; R 2.041 s / R² 0.998 | 双声道 1.80–2.30 s，R² ≥0.90 | PASS |
| G10 IR 2000 Hz T60 | 无独立 IR | 无独立 IR | L 1.938 s / R² 0.999; R 1.960 s / R² 0.999 | 双声道 1.70–2.20 s，R² ≥0.90 | PASS |
| G10 IR 4000 Hz T60 | 无独立 IR | 无独立 IR | L 1.569 s / R² 1.000; R 1.587 s / R² 1.000 | 双声道 1.30–1.80 s，R² ≥0.90 | PASS |
| G10 IR 8000 Hz T60 | 无独立 IR | 无独立 IR | L 1.090 s / R² 1.000; R 1.101 s / R² 1.000 | 双声道 0.75–1.35 s，R² ≥0.90 | PASS |
| G10 IR 预延迟 ms | 无独立 IR | 无独立 IR | [36.0, 36.0] | 双声道 (32, 40) ms | PASS |
| G11 LRA LU | 1.36 | 0.84 | 1.18 | P3−P1 绝对差 ≤2 | PASS |
| G11 Crest dB | 12.64 | 9.00 | 11.91 | P3−P1 绝对差 ≤1.5 | PASS |
| G11 LRA 有效窗口数 | 27 | 27 | 27 | 3 秒窗、1 秒步进 | 参考 |
| RMS dBFS | -15.91 | -12.08 | -16.00 | 双声道均方根，参考 | 参考 |
| 采样峰值 dBFS | -3.27 | -3.08 | -4.08 | 稳态片段采样峰，参考 | 参考 |
| G13 稳态真峰值 dBTP | -3.27 | -3.07 | -4.08 | 参考，P3 全文件及 P4 判 ≤−1 dBTP | 参考 |
| G13 全文件真峰值 dBTP | -3.27 | -3.07 | -3.93 | P3 ≤−1 dBTP；P4 另列 | PASS |
| G14 稳态削波采样数 | 0 | 0 | 0 | 参考，P3 全文件及 P4 必须为 0 | 参考 |
| G14 全文件削波采样数 | 0 | 0 | 0 | P3 = 0；P4 另列 | PASS |
| G12 同带混音有效 onset 数 | 84 | 136 | 62 | P1、P3 及 P3 perc 单轨各 ≥20 | PASS |
| G12 混音 attack 中位 ms | 3.00 | 2.00 | 2.00 | P3−P1 绝对差 ≤5，且 P3 为 2–12 ms | PASS |
| G12 混音 Punch 中位 dB | 1.46 | 1.08 | 0.61 | P3−P1 绝对差 ≤2 | PASS |
| G12 perc 单轨 attack 中位 ms | 无独立轨 | 无独立轨 | 3.00 | P3 单轨 2–12 ms | PASS |
| 自然尾音候选 125 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 500 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 1000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 2000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 4000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 8000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |

每项判定为对应子项结果，G10、G11、G12 等完整门禁的综合结果如下。

| 门禁 | 结果 | 实际读数和条件 |
|---|---|---|
| G01 | PASS | P0–P3 decoded, stereo and non-silent |
| G03 | PASS | Δ -0.018 LU; limit ±1.5 |
| G04 | PASS | p10 -0.02/2, p50 -0.08/1.5, p90 -0.14/2, span -0.12/2 LU |
| G05 | PASS | 20-80 +0.785 dB (±2); 80-250 +0.119 dB (±1.5); 250-1000 -0.102 dB (±1.5); 1000-4000 -0.327 dB (±1.5); 4000-16000 -1.209 dB (±1.8) |
| G06 | PASS | 0.5480003617372811, limits (0.37, 0.67) |
| G07 | PASS | -5.345223487319282 dB, limits (-6.6, -3.6) |
| G08 | PASS | low correlation 0.9834083757298168, S/M -20.752677253287 dB |
| G09 | PASS | 0 dangerous runs, 287 valid windows |
| MONO | PASS | bass -0.00 dB PASS; cello 1.31 dB PASS; strings 1.92 dB PASS; pluck 1.88 dB PASS; bell 0.25 dB PASS; brass 0.62 dB PASS; choir 2.28 dB PASS; perc 0.02 dB PASS |
| G10 | PASS | six octave bands × two channels plus total pre-delay |
| G11 | PASS | Δ LRA -0.18 LU, Δ crest -0.73 dB |
| G12 | PASS | P1 mix / P3 mix / P3 perc short 2–6 kHz onsets 84/62/47; attack P1/P3 mix 3.0/2.0 ms (Δ -1.0, limit ±5), P3 perc 3.0 ms (2–12), mix punch Δ -0.85 dB (±2) |
| G13 | PASS | P3 full capture -3.9313328637768885 dBTP; P4 checked globally |
| G14 | PASS | P3 full capture 0 clipped channel-samples; P4 checked globally |

- P0 来源 `assets/audio/stems/bgm_boss_calm_dmin_132bpm.mp3`，采样区间 3.6364–32.7273 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。
  原 MP3 片段 1396364 样本/声道。LUFS-I -10.83，LUFS-S min/P10/P50/P90/max -11.67/-11.50/-10.76/-10.21/-10.05，有效 261 窗，LRA 1.31，RMS -13.81 dBFS，采样峰 -2.65 dBFS，真峰 -2.60 dBTP，Crest 11.15 dB。
  频段 20-80 9.772%, 80-250 23.383%, 250-1000 37.389%, 1000-4000 27.205%, 4000-16000 2.252%。全频相关 0.590，S/M -5.88 dB，低频相关 0.622，低频 S/M -6.25 dB。MONO 折叠损失全频/250–4 kHz 0.99/1.00 dB。
  400 ms 有效相关窗 287，危险连续段 []。逐窗读数和各频段折叠损失见 `scratch/bgm_alignment_audio/metrics.json`。
  自然尾音候选 125 Hz 0 个 / INSUFFICIENT s, 500 Hz 0 个 / INSUFFICIENT s, 1000 Hz 0 个 / INSUFFICIENT s, 2000 Hz 0 个 / INSUFFICIENT s, 4000 Hz 0 个 / INSUFFICIENT s, 8000 Hz 0 个 / INSUFFICIENT s，候选身份未隔离核实。

- P1 来源 `scratch/bgm_alignment_audio/boss_calm_P1.wav`，采样区间 3.7164–32.8073 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

- P2 来源 `scratch/bgm_alignment_audio/boss_calm_P2.wav`，采样区间 3.7164–32.8073 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

- P3 来源 `scratch/bgm_alignment_audio/boss_calm_P3.wav`，采样区间 3.7164–32.8073 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

独立声部 MONO 折叠及瞬态

| 声部 | 250–4000 Hz 折叠损失 dB | 频段 RMS dBFS | onset 数 | attack 中位 ms | Punch 中位 dB |
|---|---:|---:|---:|---:|---:|
| bass | -0.00 | -46.42 | 23 | 4.00 | 4.58 |
| cello | 1.31 | -28.15 | 24 | 0.00 | 1.32 |
| strings | 1.92 | -22.84 | 24 | 90.50 | -9.07 |
| pluck | 1.88 | -33.80 | 20 | 3.00 | 11.68 |
| bell | 0.25 | -32.55 | 23 | 7.00 | 19.46 |
| brass | 0.62 | -26.34 | 24 | 2.00 | 1.45 |
| choir | 2.28 | -21.41 | 24 | 78.50 | -8.49 |
| perc | 0.02 | -47.14 | 47 | 3.00 | 30.38 |
| P0 同带上升沿 | — | — | 73 | 3.00 | 1.57 |
| P0 严格尾窗对照 | — | — | 1 | 13.00 | 3.59 |
| P0 旧全频代理 | — | — | 142 | 16.00 | 0.40 |
| P1 同带上升沿 | — | — | 84 | 3.00 | 1.46 |
| P1 严格尾窗对照 | — | — | 1 | 20.00 | 2.98 |
| P1 旧全频代理 | — | — | 143 | 16.00 | 0.34 |
| P2 同带上升沿 | — | — | 136 | 2.00 | 1.08 |
| P2 严格尾窗对照 | — | — | 0 | INSUFFICIENT | INSUFFICIENT |
| P2 旧全频代理 | — | — | 191 | 13.00 | -0.27 |
| P3 同带上升沿 | — | — | 62 | 2.00 | 0.61 |
| P3 严格尾窗对照 | — | — | 0 | INSUFFICIENT | INSUFFICIENT |
| P3 旧全频代理 | — | — | 143 | 7.00 | 0.27 |

IR 测量

| 频率 Hz | 限值 s | 左 T60 / R² / 拟合 | 右 T60 / R² / 拟合 |
|---:|---|---|---|
| 125 | (0.9, 1.5) | 1.198 / 0.985 / [-5, -35] PASS | 1.240 / 0.991 / [-5, -35] PASS |
| 500 | (1.75, 2.25) | 1.971 / 0.999 / [-5, -35] PASS | 2.124 / 0.999 / [-5, -35] PASS |
| 1000 | (1.8, 2.3) | 2.062 / 0.998 / [-5, -35] PASS | 2.041 / 0.998 / [-5, -35] PASS |
| 2000 | (1.7, 2.2) | 1.938 / 0.999 / [-5, -35] PASS | 1.960 / 0.999 / [-5, -35] PASS |
| 4000 | (1.3, 1.8) | 1.569 / 1.000 / [-5, -35] PASS | 1.587 / 1.000 / [-5, -35] PASS |
| 8000 | (0.75, 1.35) | 1.090 / 1.000 / [-5, -35] PASS | 1.101 / 1.000 / [-5, -35] PASS |

预延迟 L/R [36.0, 36.0] ms，要求 (32, 40) ms。自然尾音候选不是房间 RT60，其来源身份尚未隔离核实。

### boss_rage

| 指标 | P1 母带@Stem链 | P2 旧基线 | P3 新版 | 门槛 | 判定 |
|---|---:|---:|---:|---|---|
| G01 输入与分析样本 | 48000 Hz / 1280000 样本/声道 | 48000 Hz / 1280000 样本/声道 | 48000 Hz / 1280000 样本/声道 | 四个位置均为双声道有效数据 | PASS |
| G03 LUFS-I | -12.37 | -10.69 | -12.64 | P3−P1 绝对差 ≤1.5 LU | PASS |
| G03 有效积分块数 | 263.00 | 263.00 | 263.00 | 400 ms 块、100 ms 步进 | 参考 |
| G04 LUFS-S 最小值 | -12.87 | -11.26 | -13.33 | 有效窗口参考读数 | 参考 |
| G04 LUFS-S P10 | -12.64 | -11.03 | -13.11 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S P50 | -12.33 | -10.59 | -12.68 | P3−P1 绝对差 ≤1.5 LU | PASS |
| G04 LUFS-S P90 | -12.06 | -10.46 | -12.27 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S 最大值 | -11.85 | -10.39 | -12.12 | 有效窗口参考读数 | 参考 |
| G04 LUFS-S P90−P10 | 0.58 | 0.57 | 0.84 | P3−P1 绝对差 ≤2 LU | PASS |
| G04 LUFS-S 有效窗口数 | 237 | 237 | 237 | 3 秒窗、100 ms 步进 | 参考 |
| G05 频带 20-80 Hz | 32.666% | 31.303% | 33.629% | Δ 0.126 dB，绝对值 ≤2 dB | PASS |
| G05 频带 80-250 Hz | 40.777% | 44.495% | 43.223% | Δ 0.253 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 250-1000 Hz | 17.568% | 17.845% | 14.795% | Δ -0.746 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 1000-4000 Hz | 6.933% | 5.920% | 6.585% | Δ -0.224 dB，绝对值 ≤1.5 dB | PASS |
| G05 频带 4000-16000 Hz | 2.056% | 0.437% | 1.768% | Δ -0.655 dB，绝对值 ≤1.8 dB | PASS |
| G06 全频相关 | 0.736 | 0.881 | 0.722 | P3 在 (0.5, 0.8) | PASS |
| G07 全频 S/M dB | -8.120 | -11.977 | -7.920 | P3 在 (-8.2, -5.2) | PASS |
| G08 低频相关 | 0.856 | 0.997 | 0.991 | P3 在 (0.9, 1) | PASS |
| G08 低频 S/M dB | -10.89 | -28.57 | -23.37 | P3 ≤−15 dB | PASS |
| G09 负相关危险 | 0 段 / 263 有效窗 | 0 段 / 263 有效窗 | 0 段 / 263 有效窗 | P3 无 ≥200 ms 危险段 | PASS |
| 混音 MONO 折叠损失 full Hz dB | 0.62 | 0.27 | 0.65 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 20-80 Hz dB | 0.19 | 0.00 | 0.00 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 80-250 Hz dB | 0.59 | 0.17 | 0.78 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 250-1000 Hz dB | 1.05 | 0.78 | 1.65 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 1000-4000 Hz dB | 1.96 | 1.00 | 1.28 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 4000-16000 Hz dB | 1.16 | 0.73 | 1.33 | 混音参考，单声部以下表判定 | 参考 |
| 混音 MONO 折叠损失 250-4000 Hz dB | 1.29 | 0.84 | 1.53 | 混音参考，单声部以下表判定 | 参考 |
| MONO 单轨 bass 损失 dB | 无独立轨 | 无独立轨 | -0.00 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 cello 损失 dB | 无独立轨 | 无独立轨 | 1.78 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 strings 损失 dB | 无独立轨 | 无独立轨 | 1.95 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 pluck 损失 dB | 无独立轨 | 无独立轨 | 2.21 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 bell 损失 dB | 无独立轨 | 无独立轨 | 0.29 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 brass 损失 dB | 无独立轨 | 无独立轨 | 0.83 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 choir 损失 dB | 无独立轨 | 无独立轨 | 2.19 | P3 单轨 ≤3 dB | PASS |
| MONO 单轨 perc 损失 dB | 无独立轨 | 无独立轨 | 0.01 | P3 单轨 ≤3 dB | PASS |
| G10 IR 125 Hz T60 | 无独立 IR | 无独立 IR | L 0.910 s / R² 0.994; R 1.105 s / R² 0.972 | 双声道 0.55–1.15 s，R² ≥0.90 | PASS |
| G10 IR 500 Hz T60 | 无独立 IR | 无独立 IR | L 1.517 s / R² 0.996; R 1.447 s / R² 0.996 | 双声道 1.20–1.70 s，R² ≥0.90 | PASS |
| G10 IR 1000 Hz T60 | 无独立 IR | 无独立 IR | L 1.637 s / R² 0.998; R 1.630 s / R² 0.998 | 双声道 1.40–1.90 s，R² ≥0.90 | PASS |
| G10 IR 2000 Hz T60 | 无独立 IR | 无独立 IR | L 1.388 s / R² 0.999; R 1.388 s / R² 0.999 | 双声道 1.10–1.60 s，R² ≥0.90 | PASS |
| G10 IR 4000 Hz T60 | 无独立 IR | 无独立 IR | L 1.003 s / R² 1.000; R 1.012 s / R² 0.999 | 双声道 0.75–1.25 s，R² ≥0.90 | PASS |
| G10 IR 8000 Hz T60 | 无独立 IR | 无独立 IR | L 0.682 s / R² 0.999; R 0.680 s / R² 0.999 | 双声道 0.35–0.95 s，R² ≥0.90 | PASS |
| G10 IR 预延迟 ms | 无独立 IR | 无独立 IR | [22.0, 22.0] | 双声道 (20, 26) ms | PASS |
| G11 LRA LU | 0.54 | 0.52 | 0.81 | P3−P1 绝对差 ≤2 | PASS |
| G11 Crest dB | 11.30 | 8.92 | 10.73 | P3−P1 绝对差 ≤1.5 | PASS |
| G11 LRA 有效窗口数 | 24 | 24 | 24 | 3 秒窗、1 秒步进 | 参考 |
| RMS dBFS | -14.21 | -12.01 | -14.45 | 双声道均方根，参考 | 参考 |
| 采样峰值 dBFS | -2.91 | -3.09 | -3.72 | 稳态片段采样峰，参考 | 参考 |
| G13 稳态真峰值 dBTP | -2.91 | -3.08 | -3.57 | 参考，P3 全文件及 P4 判 ≤−1 dBTP | 参考 |
| G13 全文件真峰值 dBTP | -2.46 | -3.08 | -3.09 | P3 ≤−1 dBTP；P4 另列 | PASS |
| G14 稳态削波采样数 | 0 | 0 | 0 | 参考，P3 全文件及 P4 必须为 0 | 参考 |
| G14 全文件削波采样数 | 0 | 0 | 0 | P3 = 0；P4 另列 | PASS |
| G12 同带混音有效 onset 数 | 108 | 144 | 111 | P1、P3 及 P3 perc 单轨各 ≥20 | PASS |
| G12 混音 attack 中位 ms | 5.00 | 2.00 | 3.00 | P3−P1 绝对差 ≤5，且 P3 为 2–12 ms | PASS |
| G12 混音 Punch 中位 dB | 1.44 | 1.16 | 0.95 | P3−P1 绝对差 ≤2 | PASS |
| G12 perc 单轨 attack 中位 ms | 无独立轨 | 无独立轨 | 3.00 | P3 单轨 2–12 ms | PASS |
| 自然尾音候选 125 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 500 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 1000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 2000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 4000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |
| 自然尾音候选 8000 Hz | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 0 个 / INSUFFICIENT s | 每侧 ≥5 个已核实尾音，Δ INSUFFICIENT s 的绝对值建议 ≤0.35 s | INSUFFICIENT |

每项判定为对应子项结果，G10、G11、G12 等完整门禁的综合结果如下。

| 门禁 | 结果 | 实际读数和条件 |
|---|---|---|
| G01 | PASS | P0–P3 decoded, stereo and non-silent |
| G03 | PASS | Δ -0.267 LU; limit ±1.5 |
| G04 | PASS | p10 -0.47/2, p50 -0.35/1.5, p90 -0.20/2, span +0.26/2 LU |
| G05 | PASS | 20-80 +0.126 dB (±2); 80-250 +0.253 dB (±1.5); 250-1000 -0.746 dB (±1.5); 1000-4000 -0.224 dB (±1.5); 4000-16000 -0.655 dB (±1.8) |
| G06 | PASS | 0.7221506652011311, limits (0.5, 0.8) |
| G07 | PASS | -7.919868322421671 dB, limits (-8.2, -5.2) |
| G08 | PASS | low correlation 0.9908748517740567, S/M -23.373228185713486 dB |
| G09 | PASS | 0 dangerous runs, 263 valid windows |
| MONO | PASS | bass -0.00 dB PASS; cello 1.78 dB PASS; strings 1.95 dB PASS; pluck 2.21 dB PASS; bell 0.29 dB PASS; brass 0.83 dB PASS; choir 2.19 dB PASS; perc 0.01 dB PASS |
| G10 | PASS | six octave bands × two channels plus total pre-delay |
| G11 | PASS | Δ LRA +0.27 LU, Δ crest -0.57 dB |
| G12 | PASS | P1 mix / P3 mix / P3 perc short 2–6 kHz onsets 108/111/47; attack P1/P3 mix 5.0/3.0 ms (Δ -2.0, limit ±5), P3 perc 3.0 ms (2–12), mix punch Δ -0.48 dB (±2) |
| G13 | PASS | P3 full capture -3.0925060558127697 dBTP; P4 checked globally |
| G14 | PASS | P3 full capture 0 clipped channel-samples; P4 checked globally |

- P0 来源 `assets/audio/stems/bgm_boss_rage_dmin_144bpm.mp3`，采样区间 3.3333–30.0000 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。
  原 MP3 片段 1280000 样本/声道。LUFS-I -10.90，LUFS-S min/P10/P50/P90/max -11.33/-11.18/-10.84/-10.58/-10.51，有效 237 窗，LRA 0.51，RMS -12.91 dBFS，采样峰 -2.82 dBFS，真峰 -2.75 dBTP，Crest 10.08 dB。
  频段 20-80 30.855%, 80-250 37.003%, 250-1000 21.116%, 1000-4000 8.776%, 4000-16000 2.250%。全频相关 0.718，S/M -7.79 dB，低频相关 0.859，低频 S/M -10.86 dB。MONO 折叠损失全频/250–4 kHz 0.67/1.30 dB。
  400 ms 有效相关窗 263，危险连续段 []。逐窗读数和各频段折叠损失见 `scratch/bgm_alignment_audio/metrics.json`。
  自然尾音候选 125 Hz 0 个 / INSUFFICIENT s, 500 Hz 0 个 / INSUFFICIENT s, 1000 Hz 0 个 / INSUFFICIENT s, 2000 Hz 0 个 / INSUFFICIENT s, 4000 Hz 0 个 / INSUFFICIENT s, 8000 Hz 0 个 / INSUFFICIENT s，候选身份未隔离核实。

- P1 来源 `scratch/bgm_alignment_audio/boss_rage_P1.wav`，采样区间 3.4133–30.0800 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

- P2 来源 `scratch/bgm_alignment_audio/boss_rage_P2.wav`，采样区间 3.4133–30.0800 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

- P3 来源 `scratch/bgm_alignment_audio/boss_rage_P3.wav`，采样区间 3.4133–30.0800 秒，400 ms 危险连续段 []。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。

独立声部 MONO 折叠及瞬态

| 声部 | 250–4000 Hz 折叠损失 dB | 频段 RMS dBFS | onset 数 | attack 中位 ms | Punch 中位 dB |
|---|---:|---:|---:|---:|---:|
| bass | -0.00 | -43.33 | 23 | 4.00 | 4.15 |
| cello | 1.78 | -27.70 | 24 | 0.00 | 1.20 |
| strings | 1.95 | -25.31 | 24 | 87.00 | -10.09 |
| pluck | 2.21 | -34.40 | 20 | 3.00 | 12.79 |
| bell | 0.29 | -36.03 | 23 | 3.00 | 19.65 |
| brass | 0.83 | -29.08 | 24 | 2.00 | 1.68 |
| choir | 2.19 | -23.87 | 24 | 79.50 | -9.32 |
| perc | 0.01 | -46.17 | 47 | 3.00 | 31.43 |
| P0 同带上升沿 | — | — | 108 | 5.00 | 1.52 |
| P0 严格尾窗对照 | — | — | 19 | 11.00 | 1.39 |
| P0 旧全频代理 | — | — | 163 | 17.00 | 0.20 |
| P1 同带上升沿 | — | — | 108 | 5.00 | 1.44 |
| P1 严格尾窗对照 | — | — | 18 | 11.00 | 1.38 |
| P1 旧全频代理 | — | — | 163 | 17.00 | 0.23 |
| P2 同带上升沿 | — | — | 144 | 2.00 | 1.16 |
| P2 严格尾窗对照 | — | — | 0 | INSUFFICIENT | INSUFFICIENT |
| P2 旧全频代理 | — | — | 198 | 15.00 | -0.34 |
| P3 同带上升沿 | — | — | 111 | 3.00 | 0.95 |
| P3 严格尾窗对照 | — | — | 2 | 13.00 | 1.11 |
| P3 旧全频代理 | — | — | 191 | 10.00 | 0.43 |

IR 测量

| 频率 Hz | 限值 s | 左 T60 / R² / 拟合 | 右 T60 / R² / 拟合 |
|---:|---|---|---|
| 125 | (0.55, 1.15) | 0.910 / 0.994 / [-5, -35] PASS | 1.105 / 0.972 / [-5, -35] PASS |
| 500 | (1.2, 1.7) | 1.517 / 0.996 / [-5, -35] PASS | 1.447 / 0.996 / [-5, -35] PASS |
| 1000 | (1.4, 1.9) | 1.637 / 0.998 / [-5, -35] PASS | 1.630 / 0.998 / [-5, -35] PASS |
| 2000 | (1.1, 1.6) | 1.388 / 0.999 / [-5, -35] PASS | 1.388 / 0.999 / [-5, -35] PASS |
| 4000 | (0.75, 1.25) | 1.003 / 1.000 / [-5, -35] PASS | 1.012 / 0.999 / [-5, -35] PASS |
| 8000 | (0.35, 0.95) | 0.682 / 0.999 / [-5, -35] PASS | 0.680 / 0.999 / [-5, -35] PASS |

预延迟 L/R [22.0, 22.0] ms，要求 (20, 26) ms。自然尾音候选不是房间 RT60，其来源身份尚未隔离核实。

## G12 方法校准与历史对照

- 圣所上次未通过的读数为拨弦单轨 0.00 ms，混音 4.00 / 2.00 ms。声部已有线性起音、衰减和短激励。此前去脉冲检测从 0.12 FS 开始介入，误改正常拨弦瞬态。现从 0.28 FS 开始判别，仍低于 0.35 FS 候选线，保留相邻差分与背景的 8 倍判据。冷验收返工将 P3 混音自身 2–12 ms 检查由圣所扩展到四场景。
- 本次圣所实测为 P1 mix / P3 mix / P3 pluck short 2–6 kHz onsets 132/127/23; attack P1/P3 mix 4.0/2.0 ms (Δ -2.0, limit ±5), P3 pluck 3.0 ms (2–12), mix punch Δ -1.85 dB (±2)。
- 早先使用 2–6 kHz 通量定位、全频包络计算时，P1 / P3 的 attack 中位数依次为 Sanctuary 23.5 / 8 ms、Combat 31 / 16 ms、Boss Calm 16 / 9 ms、Boss Rage 17 / 10 ms。这是当时渲染的历史诊断值，不是本次新方法的测量值。
- 初版 160–220 ms 尾窗筛法曾得到 P1 / P3 有效候选数 8 / 1、34 / 22、1 / 0、18 / 2。该筛法会受到下一个 16 分音符及其延音干扰，因此保留为对照，不作为 G12 门槛。
- 固定合成校准采用 48 kHz、24 次、0.48 秒间隔及 seed 3。25 ms 线性上升后叠加 90 ms 指数衰减的宽带噪声，已知 10%→90% 为 19.8 ms。单纯最近谷底测得中位 2 ms，使用显著局部谷底为 20 ms，匹配 19 / 24 次。
- 另一组固定校准中，3800 Hz 目标音为 12 ms 线性上升，前方 70 ms 有较弱 2400 Hz 音。全局谷底法可用 0 / 24 次，显著局部谷底法为 24 / 24 次，起点中位偏差 +2 ms、attack 中位 9 ms。前音与目标等强时两法均 0 / 24，不能以该方法证明强遮盖下的起音。
- 仅按左侧显著度选择谷底的版本，对 Sanctuary 拨弦单轨的计划起音匹配为 0 / 24，因为起点前为极安静的衰减尾音。增加不高于峰值 10% 的近静音基线分支后，固定的微弱尾音加 6 ms 合成起音为 24 / 24、中位 6 ms，Sanctuary 拨弦为 20 / 24。此分支依据 10% 起音定义，不根据混音对标差值选择。
- 独立受控密集样本采用 144 BPM、连续 24 个 16 分音符、6 ms 上升与 180 ms 指数尾音。新方法匹配 23 / 24，严格 160–220 ms 尾窗方法为 0 / 24，后者不应成为密集音乐的硬门槛。
- 短打击检测器此前未检出 strings / choir 的计划起音，现在另用宽带计划窗测量这两种长音。两种方法的候选不能证明混音中的乐器身份。受控 2 ms 短起音经 3 ms 平滑后约测为 4 ms，短瞬态仍有平滑偏差。
- 固定校准未证明所有乐器或混音都能准确分离。特别是连续声、低频乐器和钟声也可能产生 2–6 kHz 起音，混音读数不代表已识别出具体乐器。

## 全局门禁

| 门禁 | 结果 | 实际读数和条件 |
|---|---|---|
| G02 | PASS | {'sanctuary': {'status': 'PASS', 'detail': 'truncated_count=0; integrity=True'}, 'combat': {'status': 'PASS', 'detail': 'truncated_count=0; integrity=True'}, 'boss_calm': {'status': 'PASS', 'detail': 'truncated_count=0; integrity=True'}, 'boss_rage': {'status': 'PASS', 'detail': 'truncated_count=0; integrity=True'}} |
| G13 | PASS | P4 default/max [-6.301915798979961, -1.2441046550240424] dBTP; P3 shown per scene |
| G14 | PASS | P4 default/max clipped channel-samples [0, 0]; P3 shown per scene |
| G21 | PASS | critical SFX/BGM 11.62 dB; threshold +3 dB |

P4 默认及最大音量的完整读数、MIDI 完整性结果和每场景原始数值保存在 `scratch/bgm_alignment_audio/metrics.json`。其余 G15–G20、G22–G36 属于其他测试，本文不代判。

## 旧测试同步说明

- `validate_v134_juice_audio.mjs` 第 369–381 行，六种稀有弹珠样例的判定从 `ultra` 同步为 `legendary`。现有 `getGachaMarbleRarityTier` 对 laser 等六种高稀有度样例已返回 `legendary`。只同步预期与提示文字，保留高稀有度判断和声音调用断言。
- `validate_v162_audio_tiers_and_polish.mjs` 第 365–373 行，缓存版本断言从 `v163` 同步到 `v174`。当前 `sw.js` 的 `CACHE_VERSION` 与 `index.html` 均使用 `v20261208-v174`。检查至少 13 处版本戳及禁止 v162 残留这两条约束均保留。

## 旧引擎基线与重跑

原始 `src/music_engine.js` 的基线 SHA-256 记录为 `c4ee08de47093557064f83f40bb44ba0c0552d14a34fe750440857df188852e1`。`scratch/bgm_alignment_audio/legacy.json` 与以下十份 P2 是唯一的旧合成基线，不得删除或用新引擎覆盖。当前文件数 10，按 `legacy.json` 校验结果为 **PASS**。

| P2 基线文件 | legacy.json SHA-256 | 当前文件校验 |
|---|---|---|
| `boss_calm_P2.wav` | `69d874c858246b71d0e49eec82e35be1e9d438e4df37072031d0cd530eb8830a` | PASS |
| `boss_calm_phrase_P2.wav` | `b2acf5faf215125665798f1bdb8deb362d32b500dae2a34f03b3aee6b6f4eee1` | PASS |
| `boss_rage_P2.wav` | `dfc7914d58881ae0f4a103ee8c99399f800bfa0fc218369b2cd569465a20b5af` | PASS |
| `boss_rage_phrase_P2.wav` | `f448c4a453ff93bb5b25b41abe4a6df7513781c08fbb21b5564dbe4f8f7bc0b6` | PASS |
| `combat_P2.wav` | `b7bd3be20fdf4e8db4ddd4d8fe447805f9de757712874628e59e011664761f0a` | PASS |
| `combat_phrase_P2.wav` | `5331e6fbd6ad70e08ca215a4a7d616401fcf3715fca15721db80befba49aaeeb` | PASS |
| `ignis_P2.wav` | `9984244d7a251ca0f646c2806667aee49027c11c583c5b49d2db630d97b95b6b` | PASS |
| `sanctuary_P2.wav` | `d79b8d7a92a9ea426301bad677bff0f1f46be4f1718f165a2440188a9627a54e` | PASS |
| `sanctuary_phrase_P2.wav` | `d5dbed1d17a7264e08fe8a9583eea554709f2605db06d191d83c2c476850154b` | PASS |
| `sweep_P2.wav` | `d41e923d6e1ebada93c9dd67dfabba8ad6b4552506638e54116d3a712d4064aa` | PASS |

从仓库根目录完整重跑 Chrome 离线渲染与本报告，命令如下。测试使用自己的临时本地 HTTP 服务并在结束时关闭。

```powershell
node tests/validate_v17x_bgm_offline_dsp.mjs --scenes 'sanctuary,combat,boss_calm,boss_rage' --sample-rate 48000
```

以下两条命令相互独立。`--baseline` 只生成 P0–P2 的 metrics_baseline.json。`--quick` 需要完整的 metrics.json 和未变化的输入，复用 P0–P2、IR、单轨、P4 和压力测量。Chrome 重新渲染四个 P3 并重测混音，另从实际 Demo layered 正常入口重渲 Sanctuary，与固定 P3 对比积分响度及五频段，限值分别为 0.7 LU 和 0.3 dB。结果单独写入 metrics_quick.json，不覆盖完整报告。下方旧记录早于这一新增比对。

```powershell
& 'C:\Users\Administrator\AppData\Local\Python\pythoncore-3.14-64\python.exe' -B tests/bgm_offline_dsp.py --baseline
node tests/validate_v17x_bgm_offline_dsp.mjs --quick
```

现有旧基线已捕获，不要重新执行 `--capture-legacy`。试听页面为 [音乐试听工作台](dark_alchemy_music_layer_demo.html)，本地服务可用时也可访问 `http://localhost:3002/docs/architecture/music_processing/dark_alchemy_music_layer_demo.html`。

## 快速复核记录

### T7 同参现场渲染

2026-12-13 14:03 UTC 执行 `node tests/validate_v17x_bgm_offline_dsp.mjs --quick`，耗时 202.261 秒，退出 0。55 份输入的路径、字节数及修改时间一致，10 份 P2 的 SHA-256 与 legacy.json 一致。原四份 P3 WAV 各自精确复算与封存测量一致。场景 56 / 56、全局 4 / 4 通过，另加的四场景入口参数核对和圣所现场渲染对照也通过。未运行 full，未覆盖 metrics.json。

在同一次快验中，固定 P3 和试听页各自创建引擎。四个场景分别打开真实页面，从 layered 入口取得解析后的参数，逐字段比对场景、连续强度、离散档、BPM、根音、种子、质量档、采样率及起始点。结果如下，四组均为 73.42 Hz、seed 12086、high、48 kHz、起点 0.08 秒。

| 场景 | 固定 P3（连续强度 / 离散档 / BPM） | Demo（连续强度 / 离散档 / BPM） | 入口参数 |
|---|---|---|---|
| sanctuary | 0.30 / 1 / 96 | 0.30 / 1 / 96 | 一致 |
| combat | 0.58 / 3 / 118 | 0.58 / 3 / 118 | 一致 |
| boss_calm | 0.85 / 4 / 132 | 0.85 / 4 / 132 | 一致 |
| boss_rage | 1.00 / 5 / 144 | 1.00 / 5 / 144 | 一致 |

圣所另从真实 Demo 入口现场渲染，OfflineAudioContext 驱动相同音频时间和 BGM 汇合点。从第 243,840 帧开始，每声道比较 1,920,000 帧。固定路径 −14.41920117 LUFS-I，Demo −14.41920081 LUFS-I，差 +0.00000036 LU（限 0.7）。按 20–80、80–250、250–1000、1000–4000、4000–16000 Hz 依次相差 −0.00000170、+0.00000213、+0.00000008、−0.00000016、−0.00000033 dB（每段限 0.3）。两次捕获没有逐样本相等要求。另三场景核对入口参数并渲染固定 P3，未另录 Demo 音频。见[快验结果](../../../scratch/bgm_alignment_audio/metrics_quick.json)及[现场命令日志](../../../scratch/bgm_alignment_audio/turn_log_t7.md)。

### T4 历史快验

2026-12-13 10:41 UTC，从仓库根目录执行 `node tests/validate_v17x_bgm_offline_dsp.mjs --quick`，退出码 0，耗时 50.419 秒。55 份输入的路径、字节数与修改时间一致。10 份 P2 的 SHA-256 与 `legacy.json` 一致。用原 P3 WAV 重算的测量字段与 `metrics.json` 完全一致。新录音和复用数据合计 4 × 14 个场景检查和 4 个全局检查通过。此次没有重新渲染整套离线素材。

| 场景 | 新录音与完整 P3 的最大采样差 FS | 两次录音相关系数 | 积分响度绝对差 LU | 快验混音 / 单轨起音 ms | 快验 Punch 相对 P1 差 dB |
|---|---:|---:|---:|---:|---:|
| sanctuary | 0.015554 | 0.99998659 | 0.000139 | 3 / 3 | −1.87 |
| combat | 0.0000103 | 0.99999999 以上 | 0.0000004 | 2 / 3 | −0.95 |
| boss_calm | 0.013984 | 0.99998370 | 0.0000525 | 2 / 3 | −0.85 |
| boss_rage | 0.012875 | 0.99999593 | 0.0003245 | 3 / 3 | −0.44 |

首次快验把两次独立 Chrome 捕获的浮点值逐位相等作为附加条件，因四组采样存在差异退出 1。复核时对原始 WAV 和原报告使用精确一致性检查，对新捕获另跑原有 DSP 判据，表中保留 T4 的差异数据，`metrics_quick.json` 随每次快验更新。圣所完整混音起音为 2 ms，快验为 3 ms，拨弦单轨仍为完整测量的 3 ms。起音窗数量和混音起音中位数会随捕获略有变化。两轮命令及原始输出见 [T4 验证日志](../../../scratch/bgm_alignment_audio/turn_log_t4.md)。

## 浏览器与压测结论

### P0-A 测试脚手架修复

2026-12-13，T8。原来以 `const bridge` 作为截取终点，导致 `render` 和新增的 `checkDemoScene` 一起被当成单个 JavaScript 表达式，Chrome 在第二个 `async` 处报语法错。现将 `checkDemoScene` 连同注释原样移至 bridge 之后，在 `render` 结束处增加唯一的 `// __RENDER_END__`。浏览器脚本按哨兵截取，在右括号前换行，检查末尾大括号和顶层函数数，并用 Node 解析即将传给 Playwright 的同一表达式。错误包含源文件和行号。

| 复跑范围 | 退出码 | 墙钟耗时 | 结果 |
|---|---:|---:|---|
| [浏览器 --timing-only](../../../scratch/bgm_alignment_audio/browser_20261213T142631Z.json) | 0 | 15.014 秒 | 3/3 PASS。切片为第 39–415 行，18,080 字符，1 个顶层函数，括号配平。763,840 帧，非有限值 0，G15/G19/G22/G23 最大误差 1 帧。 |
| [浏览器 --regression](../../../scratch/bgm_alignment_audio/browser_20261213T142656Z.json) | 0 | 275.619 秒 | 22/22 PASS。内部计时 272.071 秒，三种缺轨起点差均为 0 帧，S1–S4 通过，浏览器错误与资源失败均为 0。 |
| [离线 DSP --quick](../../../scratch/bgm_alignment_audio/metrics_quick.json) | 0 | 96.612 秒 | 场景 56/56、全局 4/4 PASS。四场景入口参数一致，Sanctuary 现场对比差 −0.000138 LU，五频段最大绝对差 0.000835 dB。 |

两份浏览器 JSON 的检查名、顺序和判定均与控制台一致。分层测试 L01–L30 全过，跳过 0。五条既有测试依次通过 7、11、7、8、5 项。详见 [T8 逐条命令和完整检查表](../../../scratch/bgm_alignment_audio/turn_log_t8.md)。`--timing-only` 与 formal 共用 `verify_timing()`，本轮验证该预检路径，未重新录制 30 分钟压测，也未运行完整 DSP。

### T7 短回归与缺轨回退

缺轨时 `activateScene()` 返回 false 之前会先预约旧轨淡出。旧实现让床层提前 2.28 秒淡入，Node 反例的峰值为 2.000000，中点为 1.499737。修正后自动回退的旧轨、合成床、叠加层均从同一小节边界切换。手动切纯合成仍立即执行 1.4 秒交叉淡化。v151 的 2 秒断开检查在首次改动后失败，恢复手动语义后原断言通过。三种缺轨条件各在同一绝对时间轴采样 729 个点，步长 5 ms，另含中点和末端，范围 0.999367–1.000081。

Chrome 使用已解码的真实圣所母带启动，分别移除战斗配置、标记失败 URL、移除解码缓存。记录原生 AudioParam 接受的两条曲线和叠加层自动化时间。在同一 48 kHz 时间轴上用单位信号重放两条曲线，从请求到淡化结束逐帧计算 `(stem / 初始轨增益)² + bed²`。这测的是增益配对，不是两段不同音乐的瞬时采样能量。三组旧轨与床层的淡化时长均为 1.35 秒。

| 回退条件 | 旧轨 / 合成床 / 叠加层起点 s | 起点差（帧） | 检查帧数 | 最小 / 最大功率 | 中点 |
|---|---|---:|---:|---|---:|
| 未配置 | 3.270667 / 3.270667 / 3.270667 | 0 | 101,089 | 0.999363 / 1.000099 | 0.999457 |
| 已失败 | 2.790667 / 2.790667 / 2.790667 | 0 | 112,993 | 0.999363 / 1.000099 | 0.999457 |
| 等待解码 | 2.580000 / 2.580000 / 2.580000 | 0 | 120,417 | 0.999363 / 1.000099 | 0.999457 |

本轮只运行一次 `node tests/validate_v17x_bgm_browser.mjs --regression`。Chrome 159.0.8154.59，ANGLE / RTX 4070 / D3D11。22 / 22 通过，退出 0。测试内部从开始到关闭为 299.245 秒，通过 300 秒检查。含进程启动、证据落盘及退出在内的外层命令耗时 307.227 秒。控制台错误、页面异常、未处理拒绝、404 及其他资源失败均为 0。见[短回归 JSON](../../../scratch/bgm_alignment_audio/browser_20261213T135702Z.json)。

| 实测项目 | 结果 |
|---|---|
| A / B / C | 母带、旧合成、新版实时输出各取 17,280 帧，RMS 依次为 0.094556、0.121485、0.088701。 |
| 切换跟踪 | 请求 2、完成 2，取消、未决、无变化均 0。使用与长测相同的提交、乐格和时钟探针，两次短测落点不作为 G34 耐久结论。 |
| S1 真实叠加 | 混合模式下 MP3 保持播放，合成床重启 0 次。按 part 优先、无 part 取 role 去重，六档为 4 / 6 / 7 / 8 / 9 / 10，依次新增 kick 与 pluck、cello、rim、brass、lead。普通连续窗 RMS 依次为 0.025989、0.036725、0.036640、0.047994、0.055116、0.052891。 |
| S1 同相位 | 战斗 118 BPM，第 504–508 和 536–540 拍相隔 8 小节，乐句相位、和弦序号和窗口长度相同。AudioWorklet 各取 97,627 帧，0→1 档 RMS 0.018045→0.030893，4→6 个演奏部分，实际音符事件 6→14，三路弦乐各自的计划增益均从 0.1323 上升到 0.1654。原方法连续取窗而不对齐小节，可能混入前一档尾音及周期重音，不能从其下降推断单声部增益下降。未复现同相位倒挂，不据此推断所有小节响度严格递增。 |
| S2 | 6 次均为 680 Hz 和 0.65 湿声，期间前进 7 / 6 / 8 / 6 / 7 / 7 格，均恢复 18 kHz。 |
| S3 | RoomClear 第 256–260 拍，Drop 第 264–266 拍，音频时钟已越过两次落点。 |
| S4 | 实际生效为战斗 → 平静 → 狂暴 → 平静 → crucible → venom → abyssRite。`fx.4barRiser` 从第 288 拍（150.625212 秒）到第 304 拍，`fx.dropTrigger` 从第 304 拍（157.897939 秒）到第 306 拍。 |
| 瞬态保护 | 4 / 7 / 12 次分别 −1.5 / −3 / −4.5 dB，响应 0.7 / 0.7 / 0.5 ms。相同 700 Hz 正弦经 playTone 到 SFX 总线，基线及三档峰值为 0.154949 / 0.154949 / 0.155511 / 0.155511 FS，最大偏差 +0.03145 dB，未随 BGM 衰减（容差 ±0.1 dB）。 |
| 释放 | 2 个生命周期，每轮两次 dispose。自有及连接节点、振荡器、缓冲源、声部组、定时器、待加载、待调度、活跃过渡均归零，独立检查无残留连接和运行声源。 |

Node 另验证受控引擎战中换首领及恢复狂暴，BPM 依次为 144 → 146 → 138 → 146。L27 对照固定种子的 181 个音符事件、504 个声源，包含演奏部分、调度时刻、起音偏移和失谐自动化。相同种子逐项相同，异种子保持乐谱但改变演奏扰动。

### 正式运行 2 与封存录音裁决

**运行 2 完成了 30 分钟采集。T6 按当时的复核器得到 41 / 41、退出 0，不能据此追认无参数进程退出 0，也不能当作修订后 G34、G35 的验收结果。** T5 无参数进程在复核阶段中断，最终退出码未知。原始 JSON 中 `captureExitCode=1` 是采集阶段待分类的暂定结果。T6 只读取这次录音，没有重新采集。

| 标准命令 | 采集与裁决 |
|---|---|
| [运行 1 · browser_20261213T113201Z.json](../../../scratch/bgm_alignment_audio/browser_20261213T113201Z.json) | 退出 1，39 / 40 项通过，11,216 窗均有效。唯一失败项为 `scheduler_counters`。最后动作在约 1,800.05 秒，导出 500 条诊断后才在 1,820.48 秒读到 `lateSlots=5`。额外观察约 20 秒，无法逐一证明 5 个迟到格都发生于导出期间。 |
| [运行 2 · browser_20261213T121415Z.json](../../../scratch/bgm_alignment_audio/browser_20261213T121415Z.json) | `STRESS.tick` 改为墙钟和音频时钟均满 30 分钟时，在停播及导出前读取运行中终值。实测墙钟 1,800.4014 秒、音频时长 1,800.0107 秒，请求切换 319 次、全程实际完成数未知、强度升降 22 轮、暂停恢复 50 轮、密集事件 103 组。`scheduler_counters` 通过，`lateSlots=0`、`duplicateSlots=0`。 |

2026-12-13 12:53:40.939 至 13:00:33.669 UTC，T6 复核耗时 411.749 秒（单调时钟）。共 11,031 窗，7,236 窗无候选，3,795 窗有候选。旧分类器记录无效、确认缺陷、未分类均为 0。详见[逐窗结果](../../../scratch/bgm_alignment_audio/browser_20261213T121415Z_verified.json)和[两次采集及复核日志](../../../scratch/bgm_alignment_audio/turn_log_t5.md)。

- **G34 · 切换计数**。封存数据只有 319 次请求和最后 500 条诊断采样。末阶段 199 条采样可见 148 次相邻有效 Profile 变化，不能从这些采样还原全程完成数。新脚本分列请求、取消、无变化、未决和完成，只有目标 Profile 已提交、对应乐格已调度且音频时钟抵达，才计一次完成。正式门槛仍为至少 240 次完成。
- **G35 · 定位**。[首轮冷验收 §5](../../../scratch/bgm_critic_report_r1.md) 统计到原始映射歧义 22 窗，BGM、Master 各 11 窗，均为 128 帧（48 kHz 下约 2.667 ms）。超过一个音频块且未解决的定位问题为 0。本轮抽查 BGM #3172 和 Master #3485，分歧均为 128 帧，不能声称单采样定位。新脚本分别记录无歧义、量子内分歧、无法定位和独立找回。
- **G35 · 归因**。从旧逐窗结果重数，旧标签 `planned_matched` 中 1,214 窗没有邻近事件，2,581 窗有邻近事件。新脚本对连续波形分别标为 `waveform_continuous` 和 `event_nearby_continuous`。时间接近或限幅器重放一致都不是同一事件的无操作对照，缺少该对照时保留 INSUFFICIENT。

本次复核命令如下。再次复现时请为 `--report` 指定新文件名，保留本次证据。

```powershell
node tests/validate_v17x_bgm_browser.mjs --review-report scratch/bgm_alignment_audio/browser_20261213T121415Z.json --report "$env:TEMP/bgm-review-$([guid]::NewGuid()).json"
```

### T4 功能与压测记录

T4 录音为 2026-12-13 10:42 UTC 启动的单次正式测试 `browser_20261213T104220Z`。使用 Python Playwright 1.64.1 和 `tests/gpu_chrome.py` 启动 Chrome 159.0.8154.59，实测 ANGLE / NVIDIA GeForce RTX 4070 / D3D11。打开 [试听工作台](http://localhost:3002/docs/architecture/music_processing/dark_alchemy_music_layer_demo.html) 后，控制台错误、页面异常、未处理 Promise 拒绝、404 及其他 HTTP 失败、资源请求失败均为 0。

| 操作 | 实测结果 |
|---|---|
| A / B / C | 母带、旧版固定渲染、新版实时引擎分别采集 17,280 / 17,280 / 16,896 帧，RMS 为 0.094428 / 0.122324 / 0.085833。A、B 使用不同缓冲，实时通路增益仅在 C 为 1。 |
| S1 强度 0–5 | MP3 接管后旧测合并统计 role、part 标签为 4 / 7 / 8 / 9 / 10 / 11，包含 perc 与 kick 等重复标签，不是独立演奏部分的数量。叠加层 RMS 为 0.028304 / 0.029085 / 0.050821 / 0.043247 / 0.047939 / 0.066990，底床重启 0 次。 |
| S2 暂停 | 6 次低通均到 680 Hz，独立湿声为 0.65，期间分别前进 8 / 7 / 8 / 8 / 6 / 6 个十六分音符格，恢复均回到 18 kHz，未重启声源。 |
| S3 清场与掉落 | RoomClear 落在第 224 拍，尾至 228 拍。Drop 落在 232 拍，尾至 234 拍。离线 G15/G19/G22/G23 最大误差 1 个采样。 |
| S4 首领切换 | Calm → Rage → Calm，随后实际激活 crucible、venom、abyssRite。旧剧本未验证四小节 Riser。 |
| 瞬态保护 | 4 / 7 / 12 次触发对应 −1.5 / −3 / −4.5 dB，响应分别约 0.4 / 0.3 / 0.1 ms。 |

### T4 连续运行与回收

- 墙钟 1,800.0007 秒，音频时钟 1,800.0000 秒。前台 319 次切换请求，完成次数未记录（圣所 80、战斗 80、平静 80、狂暴 79），22 轮强度升降、50 轮暂停恢复、103 组碰撞。迟到格、重复格、隐藏状态采样均为 0。录音包含前后缓冲，合计 1,808.521 秒，不计入剧本时长。
- 长测峰值为 47 个振荡器、349 个节点。独立三档测试 High / Medium / Low 的振荡器峰值为 48 / 35 / 23，节点峰值为 350 / 256 / 176，均在 84 / 64 / 44 与 360 / 260 / 180 的预算之内。
- 独立 100 次生命周期，每次调用两次 dispose。200 份读数中的节点、连接、振荡器、缓冲声源、定时器、待调度事件、待加载与过渡残留均为 0。外部观察器复核无连接或运行中声源残留。共享上下文仍为 running，SFX 峰值 0.032494 FS。

| 长测信号 | 最大相邻差 FS | >0.35 FS 帧数 | 前后 20 ms 能量差 >6 dB 的原始短窗 | 有效相位窗 | 危险相位窗 | 削波帧 |
|---|---:|---:|---:|---:|---:|---:|
| BGM | 0.343970 | 0 | 5,806 | 180,833 | 0 | 0 |
| Master | 0.162805 | 0 | 7,609 | 180,833 | 0 | 0 |

前后两个时间窗的能量差包含正常起音和淡出。G35 另查相邻波形与斜率、1 ms 尖峰和未经安排的瞬时增益跳变，不能把原始能量差直接算为爆音，也不能因没有削波而免检。与长测分开采集的功能段中，BGM 内部总线有 745 帧相邻差超过 0.35 FS，最大 0.660567 FS。功能段 Master 为 0 帧，最大 0.304550 FS。只读核查完整 P3 WAV 另见 Combat 1,399 帧、Boss Rage 146 帧相邻差超过 0.35 FS，均无削波。若按所有中间信号原始越线必须为零的更严口径，这一项未满足。没有调整音色或重写完整录音。

### T4 捕获、复核与复现

T4 首次命令 `node tests/validate_v17x_bgm_browser.mjs` 耗时 2,104.435 秒，退出 1。Chrome 在 Master 第 327 号回溯窗口重复报告时钟帧，时间映射分歧 256 帧，超过一个 128 帧音频块。初次复核无法为这一窗定位，因此初版评估的连续爆音判定为 INSUFFICIENT。没有把这次退出记为成功。

修复测量器后，用原录音重新运行下列命令，耗时 260.398 秒，退出 0。保留首次采集的 38 项判据，重算录音完整性，并检查独立复算、候选分类与连续爆音，按旧判据共 **41 / 41 通过**。T4 当次复核未重新采集，未与后续运行拼接。

```powershell
node tests/validate_v17x_bgm_browser.mjs --review-report scratch/bgm_alignment_audio/browser_20261213T104220Z.json --report "$env:TEMP/bgm-review-$([guid]::NewGuid()).json"
```

- 只对回溯探针使用独立定位。窗口 327 与探针第 129 组的左右 20 ms 能量和差分仅有一个匹配位置，误差 1.39 × 10⁻¹⁷。组首尾分别在第 8,121,776 和 8,122,016 帧。短窗峰值与最大相邻差完全相同。与相邻 `auto-292` 的 5,711 帧重叠 PCM 在六通道上逐字节一致，覆盖事件前后各 50 ms。控制事件仍按原时钟判据检查。缺失探针、多个匹配、信号被改等 8 个反例全部拒绝。
- 926 份分片共 11,082 窗。长测 BGM / Master 各 4,748 / 5,386 窗，功能段各 496 / 452 窗。其中长测 1,320 / 2,014 和功能段 215 / 180 个候选窗口逐个重放真实限幅器并检查波形连续性，合计 3,729 个，最大回放残差为 0。其余 7,353 窗未触发候选。无效、覆盖遗漏、未分类、确认的非计划尖峰或突跳均为 0。另有无打击 440 Hz 持续音对照通过。
- 证据保留在 [原始采集](../../../scratch/bgm_alignment_audio/browser_20261213T104220Z.json)、[首跑评估](../../../scratch/bgm_alignment_audio/browser_20261213T104220Z_assessment.json)、[最终逐窗复核](../../../scratch/bgm_alignment_audio/browser_20261213T104220Z_verified.json) 和 [命令日志](../../../scratch/bgm_alignment_audio/turn_log_t4.md)。上方复现命令另存到系统临时目录 以保留原件。

## 7. 未达成项与风险

- 冷验收 §7.1 对运行 2 的检查发现，长测 BGM 有 1 帧相邻差达到 0.397240 FS（687.206979 秒），功能段有 726 帧达到 0.35 FS，最大 0.685290 FS。两段 Master 的最大值分别为 0.188607 和 0.326148 FS，无越线帧。候选越线不等于已确认的异常爆音。
- 战斗场景 P3 Crest 12.766 dB，较历史区间上限 12.62 dB 高 0.146 dB。同位置 P3 与 P1 差 +0.803 dB，通过正式 G11 的 ±1.5 dB。保留历史口径偏差，未为此调音。
- 原始功能段内部信号及两份 P3 固定渲染存在上文所列的 >0.35 FS 相邻差，不能声称所有中间信号都零越线。

- **INSUFFICIENT（未测或证据不足）**。四场景的 125、500、1000、2000、4000、8000 Hz 自然尾音均无法确认来自孤立衰减。G10 的独立 IR 不替代母带自然尾音。
- 严格尾窗历史对照仍无候选的组别为 boss_calm 的 P2、P3 和 boss_rage 的 P2。此项不替代正式 G12。四场景 strings / choir 已各测 24 个计划音符。
- P1、P2 无独立 IR 和对应分轨，不能按乐器证明与 P3 同源。P1、P2 的全文件峰值和削波已从封存 WAV 补测。
- G34 全程完成数和 G35 逐事件计划归因均为 INSUFFICIENT。本轮没有新采集 30 分钟录音，短测不能补作长期稳定性结论。


## v1 vs v2 音乐织体丰富化对照

### 编配与声部承接实测

Combat 六档依次为 L0–L5。每档同一图上调度 16 小节，三次独立回放，每 20 ms 从连接账本减掉常驻图，列出三次平均动态节点。角色按已创建、有非零干声的演奏身份去重。事件为调度量，允许尾音重叠。

| 档位 | 版本 | 实际角色数 | 事件/小节 | 三遍平均动态节点数 |
|---|---|---|---|---|
| high | v1 | 4/6/7/8/9/10 | 6/14/19/26.125/35.25/42.25 | 59.27/78.98/90.70/107.59/131.08/139.56 |
| high | v2 | 4/7/9/11/13/15 | 6/14/22/32/42/52 | 57.50/78.88/95.57/109.51/127.27/134.80 |
| medium | v1 | 4/6/7/8/9/10 | 6/14/19/26.125/35.25/42.25 | 38.69/51.69/57.94/67.55/82.46/86.09 |
| medium | v2 | 4/7/9/11/13/15 | 6/14/22/32/42/52 | 34.58/48.85/60.35/70.49/84.37/90.42 |
| low | v1 | 4/6/7/8/9/10 | 6/14/19/26.125/35.25/42.25 | 20.24/27.28/31.26/34.61/40.29/39.66 |
| low | v2 | 4/7/9/11/13/15 | 6/14/22/32/42/52 | 14.75/21.34/28.27/32.83/39.40/43.46 |

Med 的 4 场景 × 6 档 × 3 遍共请求 26391 个非核心音符，实际承接 26388。最差单次拒绝率 0.1511%，全量加权拒绝率 0.0114%。核心为旋律、kick 或主题，承接 3657/3657。仅当原槽位用完且预算剩余时，最多加两个简化声部，仍保留六个过渡槽。

16 小节的 A、A′、B、Turn 两两比较，每档六对，取六档全部组合的最大 Jaccard。

| 场景 | 音高最大值 | 节奏最大值 |
|---|---:|---:|
| sanctuary | 0.71 | 0.18 |
| combat | 0.71 | 0.38 |
| boss_calm | 0.80 | 0.21 |
| boss_rage | 0.74 | 0.38 |

两段 Boss 场景分别检验主奏实际发声数、动机相邻半音比、非整拍起音比、共振峰、释放中位和踏板时长比。

| 风味 | 动机半音 | 主奏种数 | 半音比 | 非整拍比 | 共振峰 Hz | 释放 ms | 踏板比 |
|---|---|---:|---:|---:|---:|---:|---:|
| Crucible | 0 7 3 0 7 5 3 0 | 2 | 0% | 0% | 760 | 240 | 37.5% |
| Venom | 0 1 0 4 5 4 1 0 | 1 | 71.43% | 100% | 1650 | 120 | 12.5% |
| Abyss Rite | 0 3 2 0 −1 0 7 0 | 3 | 42.86% | 37.5% | 420 | 560 | 80% |

### 真实 Chrome 离线渲染

运行 `node tests/validate_v17x_bgm_offline_dsp.mjs --quick`，采集时间 2026-12-13T15:59:05.384986+00:00。本轮 60/60，原始数据 `scratch/bgm_alignment_audio/v2_quick_1797177271451/metrics_quick.json`。校验 55 份历史输入后仅复用 P0–P2，新采 P3、单轨、IR、P4 与 SFX。以 P1 母带@Stem链为比较基准，48 kHz 双声道，预热两小节后计 16 小节。

首测 46/60。第一轮仅 v2 合奏电平、侧声道电平和均衡补偿，59/60，Sanctuary 的 Punch 差 −2.33 dB。第二轮将该场景存在感峰移到 2.85 kHz、Q 3.5、+6.2 dB，Combat 高频补偿 +7.1 → +8.2 dB。保留对位、节拍与乐句结构。

| 场景 | P1 → P3 LUFS-I | IR 预延迟 ms | RT60 秒（125/500/1k/2k/4k/8k，左/右） |
|---|---|---|---|
| sanctuary | -14.87 → -14.53 | 32 | 1.18/1.35 · 1.90/1.91 · 2.13/2.17 · 1.84/1.85 · 1.40/1.34 · 0.90/0.89 |
| combat | -13.58 → -13.64 | 24 | 0.87/0.92 · 1.59/1.60 · 1.64/1.67 · 1.49/1.48 · 1.10/1.11 · 0.73/0.73 |
| boss_calm | -13.10 → -13.07 | 36 | 1.20/1.24 · 1.97/2.12 · 2.06/2.04 · 1.94/1.96 · 1.57/1.59 · 1.09/1.10 |
| boss_rage | -12.37 → -12.35 | 22 | 0.91/1.11 · 1.52/1.45 · 1.64/1.63 · 1.39/1.39 · 1.00/1.01 · 0.68/0.68 |

| 场景 | 判据 | 现场读数 | 判定 |
|---|---|---|---|
| sanctuary | G01 | P0–P3 decoded, stereo and non-silent | PASS |
| sanctuary | G03 | Δ +0.344 LU; limit ±1.5 | PASS |
| sanctuary | G04 | p10 -0.87/2, p50 +0.26/1.5, p90 +0.28/2, span +1.15/2 LU | PASS |
| sanctuary | G05 | 20-80 -0.352 dB (±2); 80-250 +0.187 dB (±1.5); 250-1000 -0.125 dB (±1.5); 1000-4000 +1.228 dB (±1.5); 4000-16000 -0.118 pp (±0.25) | PASS |
| sanctuary | G06 | 0.5515052647982968, limits (0.37, 0.67) | PASS |
| sanctuary | G07 | -5.389890062299382 dB, limits (-6.5, -3.5) | PASS |
| sanctuary | G08 | low correlation 0.984648513382389, S/M -21.115383539127066 dB | PASS |
| sanctuary | G09 | 0 dangerous runs, 397 valid windows | PASS |
| sanctuary | MONO | bass 0.00 dB PASS; cello 1.81 dB PASS; strings 1.85 dB PASS; pluck 2.27 dB PASS; bell 0.31 dB PASS; choir 0.92 dB PASS; perc 0.00 dB PASS | PASS |
| sanctuary | G10 | six octave bands × two channels plus total pre-delay | PASS |
| sanctuary | G11 | Δ LRA +0.43 LU, Δ crest -0.03 dB | PASS |
| sanctuary | G12 | P1 mix / P3 mix / P3 pluck short 2–6 kHz onsets 132/103/24; attack P1/P3 mix 4.0/2.0 ms (Δ -2.0, limit ±5; P3 mix 2–12), P3 pluck 3.0 ms (2–12), mix punch Δ -1.81 dB (±2) | PASS |
| sanctuary | G13 | P3 full capture -3.0917323460979045 dBTP; P4 checked globally | PASS |
| sanctuary | G14 | P3 full capture 0 clipped channel-samples; P4 checked globally | PASS |
| combat | G01 | P0–P3 decoded, stereo and non-silent | PASS |
| combat | G03 | Δ -0.055 LU; limit ±1.5 | PASS |
| combat | G04 | p10 +0.57/2, p50 +0.22/1.5, p90 -0.57/2, span -1.14/2 LU | PASS |
| combat | G05 | 20-80 +0.381 dB (±2); 80-250 -0.103 dB (±1.5); 250-1000 -0.127 dB (±1.5); 1000-4000 +0.224 dB (±1.5); 4000-16000 -1.249 dB (±1.8) | PASS |
| combat | G06 | 0.5826906872972717, limits (0.43, 0.73) | PASS |
| combat | G07 | -5.788352305265593 dB, limits (-7.2, -4.2) | PASS |
| combat | G08 | low correlation 0.980904847545456, S/M -20.150294951351423 dB | PASS |
| combat | G09 | 0 dangerous runs, 322 valid windows | PASS |
| combat | MONO | bass 0.00 dB PASS; cello 1.92 dB PASS; strings 1.91 dB PASS; pluck 2.33 dB PASS; bell 0.26 dB PASS; brass 0.88 dB PASS; choir 0.93 dB PASS; perc 0.01 dB PASS | PASS |
| combat | G10 | six octave bands × two channels plus total pre-delay | PASS |
| combat | G11 | Δ LRA -1.14 LU, Δ crest +0.65 dB | PASS |
| combat | G12 | P1 mix / P3 mix / P3 perc short 2–6 kHz onsets 115/122/47; attack P1/P3 mix 5.0/2.0 ms (Δ -3.0, limit ±5; P3 mix 2–12), P3 perc 3.0 ms (2–12), mix punch Δ -1.15 dB (±2) | PASS |
| combat | G13 | P3 full capture -3.019462872755958 dBTP; P4 checked globally | PASS |
| combat | G14 | P3 full capture 0 clipped channel-samples; P4 checked globally | PASS |
| boss_calm | G01 | P0–P3 decoded, stereo and non-silent | PASS |
| boss_calm | G03 | Δ +0.032 LU; limit ±1.5 | PASS |
| boss_calm | G04 | p10 -0.21/2, p50 -0.10/1.5, p90 +0.11/2, span +0.32/2 LU | PASS |
| boss_calm | G05 | 20-80 +0.191 dB (±2); 80-250 -0.010 dB (±1.5); 250-1000 +0.021 dB (±1.5); 1000-4000 -0.100 dB (±1.5); 4000-16000 -0.135 dB (±1.8) | PASS |
| boss_calm | G06 | 0.5457053345250331, limits (0.37, 0.67) | PASS |
| boss_calm | G07 | -5.316108752747587 dB, limits (-6.6, -3.6) | PASS |
| boss_calm | G08 | low correlation 0.9793473300845901, S/M -19.81295962796645 dB | PASS |
| boss_calm | G09 | 0 dangerous runs, 287 valid windows | PASS |
| boss_calm | MONO | bass -0.00 dB PASS; cello 1.40 dB PASS; strings 1.89 dB PASS; pluck 1.90 dB PASS; bell 0.22 dB PASS; brass 0.65 dB PASS; choir 0.94 dB PASS; perc 0.02 dB PASS | PASS |
| boss_calm | G10 | six octave bands × two channels plus total pre-delay | PASS |
| boss_calm | G11 | Δ LRA +0.43 LU, Δ crest +0.37 dB | PASS |
| boss_calm | G12 | P1 mix / P3 mix / P3 perc short 2–6 kHz onsets 84/76/47; attack P1/P3 mix 3.0/2.0 ms (Δ -1.0, limit ±5; P3 mix 2–12), P3 perc 3.0 ms (2–12), mix punch Δ -0.94 dB (±2) | PASS |
| boss_calm | G13 | P3 full capture -3.08778080750222 dBTP; P4 checked globally | PASS |
| boss_calm | G14 | P3 full capture 0 clipped channel-samples; P4 checked globally | PASS |
| boss_rage | G01 | P0–P3 decoded, stereo and non-silent | PASS |
| boss_rage | G03 | Δ +0.018 LU; limit ±1.5 | PASS |
| boss_rage | G04 | p10 -0.18/2, p50 -0.18/1.5, p90 +0.14/2, span +0.32/2 LU | PASS |
| boss_rage | G05 | 20-80 -0.246 dB (±2); 80-250 +0.200 dB (±1.5); 250-1000 -0.035 dB (±1.5); 1000-4000 -0.030 dB (±1.5); 4000-16000 +0.140 dB (±1.8) | PASS |
| boss_rage | G06 | 0.659523226621662, limits (0.5, 0.8) | PASS |
| boss_rage | G07 | -6.8734175663247274 dB, limits (-8.2, -5.2) | PASS |
| boss_rage | G08 | low correlation 0.9868860161035383, S/M -21.79230854801888 dB | PASS |
| boss_rage | G09 | 0 dangerous runs, 263 valid windows | PASS |
| boss_rage | MONO | bass -0.00 dB PASS; cello 1.94 dB PASS; strings 2.00 dB PASS; pluck 2.34 dB PASS; bell 0.28 dB PASS; brass 0.86 dB PASS; choir 0.92 dB PASS; perc 0.01 dB PASS | PASS |
| boss_rage | G10 | six octave bands × two channels plus total pre-delay | PASS |
| boss_rage | G11 | Δ LRA +0.44 LU, Δ crest -0.15 dB | PASS |
| boss_rage | G12 | P1 mix / P3 mix / P3 perc short 2–6 kHz onsets 108/119/47; attack P1/P3 mix 5.0/3.0 ms (Δ -2.0, limit ±5; P3 mix 2–12), P3 perc 3.0 ms (2–12), mix punch Δ +0.06 dB (±2) | PASS |
| boss_rage | G13 | P3 full capture -3.064970843253787 dBTP; P4 checked globally | PASS |
| boss_rage | G14 | P3 full capture 0 clipped channel-samples; P4 checked globally | PASS |
| 全局 | G02 | 四场景完整性与截断检查，sanctuary PASS、combat PASS、boss_calm PASS、boss_rage PASS | PASS |
| 全局 | G13 | P4 default/max [-6.324346822284949, -1.2441082419908065] dBTP; P3 shown per scene | PASS |
| 全局 | G14 | P4 default/max clipped channel-samples [0, 0]; P3 shown per scene | PASS |
| 全局 | G21 | critical SFX/BGM 10.57 dB; threshold +3 dB | PASS |

单独验证四场景 Demo 参数。圣所从 Demo 正常入口实渲，与固定 P3 相差 0.00007 LU，五段最大绝对差 0.00035 dB，PASS。乐谱与演奏随机流独立。相同设置的引擎复演以约 1e−2 FS 幅度级为复现口径。历史 v1 与 v2 是不同编配，不以两份波形的逐样本差值验收。

TX16 追加 Combat L5 六个织体独听，按同一 16 小节测 250–4000 Hz 单声道折叠损失（≤3 dB），独立于 60 项。

- counterA · fold 1.04 dB; 243 valid windows · PASS
- counterB · fold 1.48 dB; 199 valid windows · PASS
- celloBow · fold 1.17 dB; 287 valid windows · PASS
- violaInner · fold 1.02 dB; 229 valid windows · PASS
- ostinato · fold 1.22 dB; 322 valid windows · PASS
- metalSync · fold 0.69 dB; 170 valid windows · PASS

### Chrome 硬件实测和 Node 模拟

Chrome 159.0.8154.59，Windows / RTX 4070 / D3D11。使用 `tests/gpu_chrome.py` 校验 GPU。实时时钟与真实 Web Audio 输出，非 OfflineAudioContext。节点数由音乐控制器统计持有的 Web Audio 节点，不是 GPU 计数。Combat L5 在 Hybrid 自动接管和 Layered 两条路径上调用 v1/v2、独听及静音。每 20 ms 读取音乐图，P95 取样本第 95 百分位，峰值取采样与创建声部时登记的较大值。统计包括常驻图、在播和淡出的 Stem、预调度与尚未释放的声源，不含外加测量表。证据 `tx_browser_20261213T160001380192Z.json`。

| 档位 | 窗长 s / 采样数 | Chrome 节点 P95 / 峰值 / 上限 | 振荡器 / 缓冲源峰值 | Late / Duplicate | Node 模拟满载峰值 |
|---|---|---|---|---|---|
| high | 24.61 / 1230 | 257 / 307 / 360 | 51 / 6 | 0 / 0 | 343 |
| medium | 24.64 / 1230 | 200 / 228 / 260 | 28 / 3 | 0 / 0 | 246 |
| low | 24.68 / 1231 | 147 / 152 / 180 | 18 / 1 | 0 / 0 | 173 |

Node 模拟 343/246/173 为设计模型，Chrome 实测见上表。两者负载不同，短窗不代表满负载上界或 30 分钟耐久结果。

| 档位 | 入口 | BGM RMS | 合成总线 RMS | 实际新起音织体数 |
|---|---|---:|---:|---:|
| high | Hybrid v2 | 0.186132 | 0.149070 | 15 |
| high | Hybrid v1 | 0.200508 | 0.151219 | v1 无织体 ID |
| high | Hybrid solo | 0.181479 | 0.064184 | 1 |
| high | Layered v2 | 0.153737 | 0.109745 | 15 |
| high | Layered v1 | 0.176011 | 0.148616 | v1 无织体 ID |
| high | Layered solo | 0.075038 | 0.037191 | 1 |
| high | Layered muted | 0.160909 | 0.129289 | 13 |
| medium | Hybrid v2 | 0.198768 | 0.178050 | 15 |
| medium | Hybrid v1 | 0.209417 | 0.192564 | v1 无织体 ID |
| medium | Hybrid solo | 0.186538 | 0.069138 | 1 |
| medium | Layered v2 | 0.168809 | 0.132804 | 15 |
| medium | Layered v1 | 0.199012 | 0.187471 | v1 无织体 ID |
| medium | Layered solo | 0.092010 | 0.049957 | 1 |
| medium | Layered muted | 0.178337 | 0.160875 | 13 |
| low | Hybrid v2 | 0.200657 | 0.194528 | 15 |
| low | Hybrid v1 | 0.211906 | 0.198711 | v1 无织体 ID |
| low | Hybrid solo | 0.180926 | 0.073427 | 1 |
| low | Layered v2 | 0.187578 | 0.144403 | 15 |
| low | Layered v1 | 0.209842 | 0.203678 | v1 无织体 ID |
| low | Layered solo | 0.098600 | 0.055553 | 1 |
| low | Layered muted | 0.194926 | 0.182606 | 13 |


### 浏览器回归与试听复核

同一套 GPU Chrome 短测试，未运行 30 分钟耐久。工程入口采用 SoundManager、MusicEngine 和 HybridMusicController，Demo 从实际按钮发起播放，探针对主 BGM 及合成分支各自取样。每档分别验证 v1、v2、Ostinato 独听和 Layered 静音。

- 时钟与切换 `--timing-only` 为 3/3。证据 `browser_20261213T155921Z.json`。
- 首次 `--regression` 21/22，采集 306.360 秒，唯一失败为超过 300 秒。复跑只调整短测试检查点 JSON 的缩进，不减少采样或改变时间门槛。证据 `browser_20261213T160307Z.json`。
- 更新后的 Demo 回归 21/22，采集 342.116 秒，异常 0，HTTP 错误 0，资源失败 0。证据 `browser_20261213T160900Z.json`。
- Chrome Demo 按钮实测证据 `tx_browser_20261213T161406338893Z.json`、`tx_browser_20261213T161406338893Z.png`。v1、v2 主总线 RMS 分别为 0.198155、0.161303，Late / Duplicate 为 0 / 0，异常 0。

| 实时检查 | 结果 |
|---|---|
| operation_trace_selftest | PASS |
| shared_running_context | PASS |
| true_peak_worklet | PASS |
| fallback_absolute_power | PASS |
| source_buttons | PASS |
| short_switch_landings | PASS |
| scenario_S1 | PASS |
| scenario_S2 | PASS |
| scenario_S3 | PASS |
| scenario_S4 | PASS |
| four_scenes_non_silent | PASS |
| hybrid_mp3_takeover | PASS |
| hybrid_live_overlay | PASS |
| levels_do_not_restart_synth | PASS |
| five_role_increases | PASS |
| same_phase_level_0_1_overlay | PASS |
| transient_guard_thresholds | PASS |
| guard_same_input_sfx_peak | PASS |
| lifecycle_independent | PASS |
| browser_errors | PASS |
| required_resources | PASS |
| regression_under_5_minutes | FAIL |

选择 C 的实时场景，点击 v1 或 v2 切换。独听自动切到纯分层并补足最低强度，再点同一按钮回到原编配。播放既有音符的自然尾音不会被截断。下表取独听切换 1.5 秒后的新起音和 BGM 读数，并检查静音时其他声部仍然有起音。

| 独听 | BGM RMS | 仅目标新起音 | 静音时没有目标新起音 |
|---|---:|---|---|
| ostinato | 0.006279 | True | True |
| metalSync | 0.063982 | True | True |
| celloBow | 0.026357 | True | True |
| violaInner | 0.077850 | True | True |
| counterA | 0.083312 | True | True |
| counterB | 0.032561 | True | True |

面板从 subscribeTexture 接收真实起音，通过 getTextureDiagnostics 显示乐句小节和活跃织体。渲染间隔至少 105 ms。Boss 数据来自当前 profile，未启用风味时不填猜测值。

两次短回归都只有 regression_under_5_minutes 未通过，分别超时 6.360 秒和 42.116 秒。后续需定位耗时并在原 300 秒门槛下复跑，30 分钟耐久留给 T9c。

### v2 30 分钟耐久结果（T9c）

**耐久未全通过。** 本次只启动了一次实时连续段。2026-12-13T16:34:21.348Z 至 2026-12-13T17:04:21.724Z（UTC），墙钟 1800.3755 s、音频时钟 1800.0000 s，时长 PASS。调度迟到 12 格、重复 0 格，零迟到门槛不通过。此处只评价 v2 长测，不改变上文 v1 历史、T9b 短回归或离线 DSP 的判定。

Chrome 159.0.8154.59 / RTX 4070 / D3D11，48000 Hz。由 Python 3.14 在内存中加载 tests/validate_v17x_bgm_browser.mjs 的正式流程，参数 --minutes 30 --switches 240 --lifecycles 100，实际 --report 路径见采集回执。两次未加同步点的预检均在 verifyGrid 第 0 小节报 Missing oscillator，退出 1，未启动耐久。第三次在离线预检加原生 suspend(0) 后恢复，G15/G19/G22/G23 最大误差 1 帧。保留原判据，实时页独立启动且未加此同步点。不能将本次记作未加观测的标准命令通过。

每 5 分钟依次执行主场景切换、Boss 切换、强度升降、暂停恢复、密集碰撞、四场景混合切换。沿用 STRESS.tick，在每段内按 High、Med、Low 各约 100 秒轮转，使用生产 BUDGETS 与 TEXTURE_LIMITS，不重建时钟。每 250 ms 监测，7197 次读取、18 个档位区间、版本或选档不符 0 次，覆盖 12/12 个组合，PASS。强度升降 22 轮、暂停恢复 50 轮、密集碰撞 103 组，隐藏采样 0 次。

| 质量 | Sanctuary | Combat | Boss Calm | Boss Rage | 实际起音总数 |
|---|---|---|---|---|---|
| high | 310 | 320 | 1605 | 159 | 6143 |
| medium | 341 | 283 | 1588 | 188 | 6296 |
| low | 352 | 277 | 1596 | 178 | 6188 |

四场景列为该档有效 profile 的定时观测次数，非切换次数。实际起音按耐久页 music-note 成功创建记录计，不与功能页混算。

#### G34 切换完成核验

**PASS**。291 次请求，286 次完成，最低 240。按请求 ID 复核目标回调、同目标实际乐格与音频时钟，须满足落点 ≤ 首个有效乐格 ≤ 确认时刻，且当时在播、控制器与导演均已切到目标、不同于上个已确认场景。逐次复算与浏览器终值一致性为 True，与增量事件流一致性为 True。

| 目标 | 请求 | 完成 | 同场景 | 取消 | 未决 |
|---|---|---|---|---|---|
| sanctuary | 101 | 99 | 1 | 1 | 0 |
| combat | 100 | 98 | 1 | 1 | 0 |
| boss_calm | 46 | 45 | 0 | 0 | 1 |
| boss_rage | 44 | 44 | 0 | 0 | 0 |
| 合计 | 291 | 286 | 2 | 2 | 1 |

| 请求 ID | 目标 | 请求时音频秒 | 未计入原因 |
|---|---|---|---|
| 1 | sanctuary | 1.992 | 达到目标时与此前已确认场景相同，未产生切换 |
| 35 | sanctuary | 77.72 | 回调前排队项被取消，移出时已超过计划落点 0.2744 秒 |
| 36 | combat | 99.7413 | 达到目标时与此前已确认场景相同，未产生切换 |
| 126 | combat | 301.6107 | 回调前排队项被取消，与下一请求 #127 同时，目标被覆盖 |
| 291 | boss_calm | 1799.8853 | 到采集结束仍未验证着陆，计划 1802.3852 s，封存前时钟 1801.9920 s |

#### 调度与浏览器

墙钟和音频时钟同时达到 1800 秒时，先读运行中终值再停播和导出，终值音频时刻 1801.992000 s。累计 lateSlots=12，duplicateSlots=0。723 次操作采样中 688 次读到累计计数非零，并非发生了同样次数的新故障。下表为落盘观测区间，不推断具体阻塞来源。

| 距开始秒数区间 | 累计迟到格 | 累计重复格 |
|---|---|---|
| 76.009–91.259 | 10 | 0 |
| 1760.508–1775.509 | 12 | 0 |

耐久页与配套功能页合计，console.error 0、pageerror 0、unhandledrejection 0、HTTP 404 0、全部 HTTP 错误 0、资源失败 0。PASS。

#### 100 轮释放检查

PASS。每轮新建后启动播放，先通过控制器释放（内部调用引擎），再调控制器并直接重入引擎释放，验证没有抛错。100 轮中异常 0 轮。创建数和振荡器峰值取对应检查点，残留取各组 10 轮内所有释放快照最大值，含独立图观察器。

| 第几轮 | 创建节点 | 振荡器峰值 | 节点 | 连接 | 运行声源 | 定时器 | 待调事件 |
|---|---|---|---|---|---|---|---|
| 10 | 155 | 12 | 0 | 0 | 0 | 0 | 0 |
| 20 | 155 | 12 | 0 | 0 | 0 | 0 | 0 |
| 30 | 155 | 12 | 0 | 0 | 0 | 0 | 0 |
| 40 | 155 | 12 | 0 | 0 | 0 | 0 | 0 |
| 50 | 155 | 12 | 0 | 0 | 0 | 0 | 0 |
| 60 | 155 | 12 | 0 | 0 | 0 | 0 | 0 |
| 70 | 155 | 12 | 0 | 0 | 0 | 0 | 0 |
| 80 | 155 | 12 | 0 | 0 | 0 | 0 | 0 |
| 90 | 155 | 12 | 0 | 0 | 0 | 0 | 0 |
| 100 | 155 | 12 | 0 | 0 | 0 | 0 | 0 |

#### G35 全程监测与逐窗复核

削波同时统计每声道 |x| ≥ 0.999 的样本、同声道连续两个样本的绝对幅值均 ≥ 0.999 的相邻对数（连续 n 点计 n−1 对）及 |x| ≥ 1 的单样本。连续监测覆盖预卷和封存缓冲，比操作段略长。所有数值来自本次 live AudioWorklet。相邻跳变与能量变化是待查触发条件，不等同于确认爆音。

| 总线 | 帧数 / 秒 | 最大绝对幅值 | ≥0.999 左/右 | 相邻对 左/右 | 满幅 左/右 | 最大相邻差 FS | >0.35 FS 帧 | >6 dB 变化 | 危险相关窗 |
|---|---|---|---|---|---|---|---|---|---|
| synth | 86475841 / 1801.580 | 0.712290 | 0/0 | 0/0 | 0/0 | 0.324888 | 0 | 4269 | 0/180139 |
| master | 86475841 / 1801.580 | 0.569790 | 0/0 | 0/0 | 0/0 | 0.200962 | 0 | 6832 | 0/180139 |

两路连续信号均未检测到削波。爆音确认以本次独立逐窗复核为准。缺少每次操作对应的同事件无操作录音，G35 逐事件归因保留 INSUFFICIENT。

#### 本次原始产物

目录 `scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/`。窗口保存为六通道 float32 PCM JSON，输出、限幅器输入和源信号各左右两声道。分片共 693 份，索引见主 JSON 的 operationPcm.chunks。另导出六个 160 ms 输出双声道 WAV 用于抽查，不是整段 WAV。

[启动参数与选档](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/acquisition.json) · [原始记录](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/v2_20261213T163321Z.json) · [增量时间轴](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/timeline.jsonl) · [终值与切换记录](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/landing.json) · [逐请求明细](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/switches.csv) · [调度汇总](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/endurance_summary.json) · [100 轮原始快照](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/lifecycles.json) · [释放汇总](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/lifecycle_summary.json) · [信号统计](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/signal_summary.json) · [WAV 索引](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/wav/index.json) · 采集起止时刻截图（两份内容相同，非独立封存证据） [start.png](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/start.png) · [sealed.png](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/sealed.png) · [分阶段日志](../../../scratch/bgm_alignment_audio/turn_log_t9c.md)

#### G35 独立复核与最终裁决

正式采集阶段码 1，合并判定退出码 1。含预检和复核耗时 2300.008 秒。42 项中 40 项 PASS。其他项按原判定列出。

| 非通过检查 | 判定 |
|---|---|
| scheduler_counters | FAIL |
| continuous_click_classification | INSUFFICIENT |

| 窗口来源 | 总数 | 候选窗 | 无效 | 确认缺陷 | 未分类 | 邻近事件连续 | 无邻近事件连续 | 计划匹配 |
|---|---|---|---|---|---|---|---|---|
| main_master | 530 | 211 | 0 | 0 | 0 | 123 | 88 | 0 |
| master | 3996 | 1730 | 0 | 0 | 0 | 1613 | 117 | 0 |
| synth | 3251 | 821 | 0 | 0 | 0 | 757 | 64 | 0 |
| main_synth | 504 | 180 | 0 | 0 | 0 | 105 | 75 | 0 |
| 仅耐久 | 7247 | 2551 | 0 | 0 | 0 | 2370 | 181 | 0 |
| 含配套功能页 | 8281 | 2942 | 0 | 0 | 0 | 2598 | 344 | 0 |

仅耐久双总线确认缺陷 0 个，逐事件归因 **INSUFFICIENT**。功能页以 main_ 区分。波形连续、邻近音乐起音或未找到邻近事件都不能替代同一事件不发切换或不叠加的无操作对照。独立复算覆盖 8281 窗，含功能页的无效窗 0，位置复算后仍未定位 0。

[独立复核原始 JSON](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/v2_20261213T163321Z_review.json) · [合并裁决](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/v2_20261213T163321Z_assessment.json) · [四路复核汇总](../../../scratch/bgm_alignment_audio/v2_endurance_20261213T163236Z/review_summary.json)

#### T9c-2 五分钟去导出归因对照

**T9c 的 30 分钟结果仍为 FAIL。** 12 个迟到格约占十六分音符总格数的 0.08%，重复格 0。76.0–91.3 秒增加 10 格，1760.5–1775.5 秒增加 2 格。标准录音只留下约 15 秒的计数观测窗，无法定位到某一次主线程停顿。原双总线削波 0、确认爆音 0，最大相邻采样差 0.324888 FS（约 0.32 FS，限 0.35 FS）。缺同事件无操作对照，G35 归因仍为 INSUFFICIENT。

**截图更正。** 按提供的校验值，T9c 的 start.png 与 sealed.png 均为 189547 字节，SHA-256 完全相同（0254b51f…）。两张图不能独立证明封存时刻。运行终值取自停播前的计数和时间轴，不以截图为依据。

对照在 Chrome 159.0.8154.59、48 kHz、textureVersion=2 上运行，2026-12-13T17:38:15.290Z 至 2026-12-13T17:43:15.291Z（UTC），墙钟 300.0006 秒、音频时钟 300.0000 秒。复用原始 STRESS(300000)、SWITCH_PROBE 和完成核验，六个阶段各 50 秒，不加速段内事件。每段按 High → Med → Low 轮转。关闭 PCM JSON 分片导出与逐帧分析，改为 100 ms 监控并每 15 秒写一次增量。原调度仍为 120 ms 前瞻、25 ms 唤醒。

请求 51 次，按目标回调、对应乐格和音频时钟确认完成 48 次。未变化 1，取消 1，未决 1。强度升降 3 轮，暂停恢复 8 轮，碰撞 18 组。完成密度 9.60 次/分钟，原 30 分钟为 9.53 次/分钟。对照进程 exit 0 仅表示短时采集与计数核验完成。按未改动的 G34 门槛，短样本 48 次不足 240 次，判为 FAIL，不替换 T9c 的 286 次完成，也不重判 G35。

| 目标 | 请求 | 完成 |
|---|---|---|
| sanctuary | 18 | 17 |
| combat | 17 | 16 |
| boss_calm | 9 | 8 |
| boss_rage | 7 | 7 |

| 阶段（相对起点，秒） | High | Med | Low |
|---|---|---|---|
| 主场景轮切 | 0.000–16.714 | 16.714–33.415 | 33.415–50.074 |
| Boss 轮切 | 50.074–66.714 | 66.714–83.413 | 83.413–100.013 |
| 强度升降 | 100.013–116.713 | 116.713–133.413 | 133.413–150.013 |
| 暂停恢复 | 150.013–166.712 | 166.712–183.413 | 183.413–200.013 |
| 密集碰撞 | 200.013–216.712 | 216.712–233.413 | 233.413–250.012 |
| 四场景轮切 | 250.012–266.713 | 266.713–283.413 | 283.413–300.001 |

在既有 pump 入口比较相邻 performance.now()，用固定分桶统计 P99（0.1 ms 精度），阈值按取整前的毫秒间隔判断。共 11996 个间隔，最大 65.700 ms，P99 27.3 ms，**超过 130 ms 的间隔 0 次，迟到 0 格，重复 0 格**。其中 0 次长间隔内增加 0 个迟到格，其余间隔增加 0 个。PerformanceObserver 另记长任务 3 条，最长 62 ms，其中超过 130 ms 的 0 条。20 个观测窗内计数均未增量，bumps=[]。

| 窗口（秒） | 新增迟到 / 重复 | 累计迟到 / 重复 | 最大间隔 ms | >130 ms 次数 | 累计请求 / 完成 |
|---|---|---|---|---|---|
| 0.000–15.014 | 0 / 0 | 0 / 0 | 58.500 | 0 | 7 / 5 |
| 15.014–30.012 | 0 / 0 | 0 / 0 | 30.900 | 0 | 14 / 12 |
| 30.012–45.014 | 0 / 0 | 0 / 0 | 32.800 | 0 | 20 / 18 |
| 45.014–60.015 | 0 / 0 | 0 / 0 | 65.700 | 0 | 23 / 21 |
| 60.015–75.015 | 0 / 0 | 0 / 0 | 27.800 | 0 | 24 / 21 |
| 75.015–90.012 | 0 / 0 | 0 / 0 | 50.600 | 0 | 24 / 22 |
| 90.012–105.014 | 0 / 0 | 0 / 0 | 28.500 | 0 | 25 / 23 |
| 105.014–120.012 | 0 / 0 | 0 / 0 | 28.600 | 0 | 25 / 23 |
| 120.012–135.013 | 0 / 0 | 0 / 0 | 28.200 | 0 | 25 / 23 |
| 135.013–150.013 | 0 / 0 | 0 / 0 | 30.400 | 0 | 25 / 23 |
| 150.013–165.012 | 0 / 0 | 0 / 0 | 26.600 | 0 | 25 / 23 |
| 165.012–180.012 | 0 / 0 | 0 / 0 | 26.800 | 0 | 25 / 23 |
| 180.012–195.012 | 0 / 0 | 0 / 0 | 26.700 | 0 | 25 / 23 |
| 195.012–210.013 | 0 / 0 | 0 / 0 | 26.900 | 0 | 25 / 23 |
| 210.013–225.013 | 0 / 0 | 0 / 0 | 26.700 | 0 | 25 / 23 |
| 225.013–240.013 | 0 / 0 | 0 / 0 | 26.800 | 0 | 25 / 23 |
| 240.013–255.013 | 0 / 0 | 0 / 0 | 26.500 | 0 | 28 / 25 |
| 255.013–270.012 | 0 / 0 | 0 / 0 | 26.700 | 0 | 36 / 33 |
| 270.012–285.013 | 0 / 0 | 0 / 0 | 36.700 | 0 | 43 / 40 |
| 285.013–300.001 | 0 / 0 | 0 / 0 | 26.600 | 0 | 51 / 48 |

console.error 0，pageerror 0，unhandledrejection 0，HTTP 404 0，资源失败 0。本轮仅对同一个播放实例做收尾和重复释放，残留检查全为 0，未重跑 100 轮生命周期。

**归因边界。** 关闭 PCM JSON 分片导出和高频监控后，5 分钟内未复现迟到格，也没有超过 130 ms 的 pump 间隔。结果倾向优先排查测量侧卡顿，暂不支持 v2 持续负载过高的解释。 原始两簇迟到没有逐次 pump 间隔，两个测量因素又同时改变，无法计算原 12 格与具体停顿的相关性，亦无法单独归责于 JSON 写盘。5 分钟不能外推为 30 分钟通过。

[采集设置](../../../scratch/bgm_alignment_audio/t9c2_attrib_20261213T173643Z/acquisition.json) · [终值与事件](../../../scratch/bgm_alignment_audio/t9c2_attrib_20261213T173643Z/capture.json) · [15 秒时间轴](../../../scratch/bgm_alignment_audio/t9c2_attrib_20261213T173643Z/timeline.jsonl) · [汇总](../../../scratch/bgm_alignment_audio/t9c2_attrib_20261213T173643Z/summary.json) · [交叉复核](../../../scratch/bgm_alignment_audio/t9c2_attrib_20261213T173643Z/crosscheck.json) · [执行日志](../../../scratch/bgm_alignment_audio/turn_log_t9c2.md)

### T10 调度、释放与 v2 跨次复现复核

本节按返工单编号记录。**T9c 仍为 FAIL，lateSlots=12，G35 逐事件归因仍为 INSUFFICIENT。** 本轮没有重录 30 分钟。短回归不替代历史耐久、同事件无操作对照或其他缺证项目。

#### P0-1 首小节与 P0-2 迟到提交

`verifyGrid` 在 `startRendering()` 之前排完首小节 16 格，后续 9 个小节仍在原暂停点派发。无需再叠加 T9c 临时注入的 `suspend(0)`，原采集记录只作历史说明。最终代码连续两次 `node tests/validate_v17x_bgm_browser.mjs --timing-only` 均退出 0，均为 3/3，耗时 13.929 s、6.975 s，G15/G19/G22/G23 最大误差均为 1 帧。[第一次](../../../scratch/bgm_alignment_audio/browser_20261213T182045Z.json) · [第二次](../../../scratch/bgm_alignment_audio/browser_20261213T182058Z.json)

`BgmTransport.pump` 逐个跨过逾期格，仍记迟到。队列项目先移除再回调，同代提交按拍序同步执行，不补播装饰音、过期打击或尾音。Hybrid 的 profile 回调只同步合成端，不再次激活已经排入 Web Audio 的 Stem。BPM 从原目标拍生效，后续格点按新速度重算。Boss 预警与 Rage 落点也覆盖了跨拍恢复。

| Hybrid profile landing | 迟到 / 重复 | Stem / effective / Director | BPM | 提交次数 | pendingProfile / queueIds | 后续检查 |
|---|---|---|---|---|---|---|
| gap=false | 0 / 0 | sanctuary / sanctuary / sanctuary | 96 | 1 | false / [] | 23 s 无分叉 |
| gap=true | 2 / 0 | sanctuary / sanctuary / sanctuary | 96 | 1 | false / [] | 23 s 无分叉 |

两组均用生产控制器与模拟音频时钟。跨过落点 275 ms 后，第一次 pump 就恢复一致，之后每 25 ms 检查 920 次。修复前沿旧速 118 BPM 算出 3 个过期格，修复后落点按 96 BPM 计算为 2 格，未调整迟到阈值。**迟到格仍会出现，但该场景不再造成持续的 Stem/Director 分叉，恢复调度时能自愈。** 这不能证明历史卡顿的触发原因。

#### P2 重复释放与真实 Chrome 冒烟

深度路由释放后不再操作已断开的节点。Demo 的 stop 先检查控制器状态。Chrome 159.0.8154.59、RTX 4070 下，正常 Pause Veil 开启、解除后 echo 增益依次为 0、0.1499931，随后连续三次 await window.bgmLab.dispose()，均未抛错且上下文为 closed。

`node tests/validate_v17x_bgm_texture_browser.mjs` 退出 0，117.911 s，39/39。三档各在 Combat L5 走 Hybrid 和 Layered，20 ms 读取一次，峰值取采样最大与引擎峰值较大者。三入口版本切换均有声，独听与静音检查通过。Demo v1/v2 总线 RMS 为 0.211335 / 0.166920，六条独听轨 RMS 为 0.016216–0.087918。Demo 迟到和重复均为 0。console.error、pageerror、未处理拒绝、HTTP 404、资源失败均为 0。[实测 JSON](../../../scratch/bgm_alignment_audio/tx_browser_20261213T182221690006Z.json) · [面板截图](../../../scratch/bgm_alignment_audio/tx_browser_20261213T182221690006Z.png)

| 档位 | 时长 s / 采样数 | 节点 P95 / 峰值 / 上限 | 振荡器 / Buffer 峰值 | 迟到 / 重复 |
|---|---|---|---|---|
| High | 24.637 / 1230 | 257 / 308 / 360 | 51 / 6 | 0 / 0 |
| Med | 24.661 / 1230 | 201 / 229 / 260 | 28 / 3 | 0 / 0 |
| Low | 24.664 / 1226 | 148 / 153 / 180 | 18 / 1 | 0 / 0 |

#### P1 同配置跨次重渲染

重新读取历史 v2_quick_1797177271451 和 v2_quick_1797178747844，四场景 P0–P2 共 12 份测量对象相同，四条 IR 样本相同。两批历史记录缺完整源码签名，不以其证明全部运行参数一致。偏差在合成 P3 的 BGM 输出，未加载母带 Stem，旁路 master。按文件起点计，超限样本间隔超过 50 ms 则另分簇。

| 场景 | 历史最大绝对差 FS | 峰值位置 | 含峰超限簇 s | 超限通道样本数 |
|---|---|---|---|---|
| Sanctuary | 0.000032216 | 43.600354 s 右 | 无 | 0 |
| Combat | 0.095588297 | 21.864146 s 左，第 1049479 帧（从零计） | 21.854000–21.891417 | 2059 |
| Boss Calm | 0.019811809 | 19.546917 s 右 | 无 | 0 |
| Boss Rage | 0.044852246 | 14.273604 s 右，第 685133 帧（从零计） | 14.266750–14.306854 | 1933 |

带回声的独立 bell / pluck 轨也能重现偏差。绕开音符生成器，将同一脉冲直接送入 Combat 118 BPM 的生产 delaySend，16 个 Chrome 离线上下文中，左声道观测到的第二次回波峰在 35974 / 36102 帧各出现 12 / 4 次，差一个 128 帧渲染块。将两个抽头简单并联仍使第三次回波漂移。保留原 A、B 串联抽头、声像与反馈量，在抽头前用单出口 A+B 延迟反馈，消除环路的多出口处理顺序差异。修复后 16/16 的前五次峰帧均为 17669、35974、48170、66475、78806。

新增的一个常驻延时节点由 fixedNodes 计费和释放。Node 同时持有峰值为 344 / 247 / 174，三档核心音符均为 3657/3657，非必要音符分别为 26391 / 26388 / 26274（各生成 26391）。七条 Node 回归均退出 0，未跳过。v151 为 8/8，L01–L30 通过，三条缺轨等功率淡化时间差均为 0 帧，织体 17 组通过。[命令、耗时与实测日志](../../../scratch/bgm_alignment_audio/turn_log_t10.md)

新增联合判据与原 60 项分开计数，但任一失败都会使快验退出非零。匹配 Chrome 版本、生产输入哈希、渲染器、场景、种子、BPM、起点等设置，按文件摘要校验两批 48 kHz 双声道浮点 WAV。取预热两小节后的同一 16 小节，不做移位、归一化或跨场景平均。每场景同时要求最大绝对差 ≤0.02 FS、双声道展平相关系数 ≥0.9999、门控积分响度绝对差 ≤0.05 LU。首个匹配配置由第二个 Chrome 实例独立重录四首作对照，后续使用上一次同配置的独立批次。

| 快验 | 退出码 / 秒 | 原 DSP | 独听 / Demo | v2 对照来源 | 联合判定 |
|---|---|---|---|---|---|
| [v2_quick_1797186263257](../../../scratch/bgm_alignment_audio/v2_quick_1797186263257/metrics_quick.json) | 0 / 302.570 | 60/60 | 6/6、PASS | 首轮第二个 Chrome 进程 | PASS |
| [v2_quick_1797186566945](../../../scratch/bgm_alignment_audio/v2_quick_1797186566945/metrics_quick.json) | 0 / 272.424 | 60/60 | 6/6、PASS | 第一轮四条 P3 | PASS |

第二轮对第一轮的联合读数，另外直接解析两批 RIFF 浮点采样复算，四场景超限通道样本均为 0。

| 场景 | 最大绝对差 FS | 相关系数 | 积分响度绝对差 LU | 判定 |
|---|---|---|---|---|
| sanctuary | 2.354755998e-05 | 0.9999999998074 | 4.20377363e-07 | PASS |
| combat | 6.139278412e-05 | 0.9999999999075 | 9.57142763e-07 | PASS |
| boss_calm | 1.158565283e-05 | 0.9999999999410 | 3.87043995e-07 | PASS |
| boss_rage | 3.266334534e-05 | 0.9999999998587 | 3.62644178e-07 | PASS |

复现命令为连续两次 `node tests/validate_v17x_bgm_offline_dsp.mjs --quick`。各自的 `v2_render.json` 记录配置、来源和 WAV 摘要，`metrics_quick.json` 的 `_v2_replay` 保留参照批次、逐场景窗口、峰值帧与三项联合判定。
