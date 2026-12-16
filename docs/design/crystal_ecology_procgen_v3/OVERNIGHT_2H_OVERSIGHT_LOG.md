# Echo Alchemist · 夜间每 2 小时方向监管复盘日志

> 监管员：Overnight 2-Hour Oversight Auditor（严格只读，仅写本文件与 `OVERSIGHT_DIRECTIVES.md`）
> 节奏：T0 基线 + cron `0 */2 * * *`（最多 5 次：约 04:00 / 06:00 / 08:00 / 10:00 / 12:00 CST）
> 裁决档位：ON_TRACK / DRIFT_WARNING / STOP_AND_CORRECT

---

## T0 · 2026-12-12 03:49–03:55 CST · 裁决：**DRIFT_WARNING**

### 取证范围
- `scratch/rd_pbr_pixel/pilot_v3_ecology_3dpixel/PILOT_V3_DELIVERY_REPORT.md`（03:13，R2 终检，验收 exit 0）
- `verify/CRITIC_REVIEW_PILOT_V3.md`（03:24，独立冷验收 Round 3：**VERDICT FAIL**）
- `verify/acceptance.log`、`verify/pilot_perf_metrics.json`（九轮 390/320/520）、`verify/.captures/blind_reader_check.json`
- 亲自视觉审图：`shot_g4_1280_closeups.png`、`shot_g4_59px_blind_sheet.png`、`shot_g2_material_joint_swatches.png`、`shot_g4_vs_rd7_rd8_compare.png`、`shot_g6_stress_390_15e30m.png`
- `git status --short --branch`、`git log`（echo 仓）；`m0_m1_oa/meta/audit-log.md` 尾部；`d:\aibet` 最新提交时间
- Stage 2：`scratch/rd_pbr_pixel/` 下未发现 Stage 2 / D、E 单位新目录，**尚未启动**（正确，因 Pilot 未过冷验收）

### 五条红线逐条核查

| # | 红线 | 结果 | 实据 |
|---|---|---|---|
| 1 | 3D-Pixel 工艺与质感 | **WARN** | 正面：G1 真 3D 来源（A/B/C-SDF/C-工艺 702/740/744/664 三角，图像挤薄壳负例被拒）；A 黄铜箍 M=247、铆头镜面随灯移动 6.55/13.59 px；C 矿肩塑料高光已消（峰值 43/255，>75 亮斑 0 px）；四组试片三灯响应正常。**问题（亲自审图确认）**：B 双唇在 1280 近景仍是六棱硬边管接头 + 层叠硬环，无湿组织软唇/宿主肌褶连续感——与 Critic G2 FAIL 一致；A 三层叠瓦在近景偏"平板箱体"，面数低、读感接近低模；59 px 盲序中 #1/#2（C 两冠）几乎不可区分，#3（A）读成告示牌/箱，#4（B）读成白团，功能读感（A 松脱点 / B 进出口 / C 反击窗）未成立。尚未退回 2D 抠图挤出，但湿组织与 59 px 功能可读性**未达标**。 |
| 2 | 生态因果顺序 | **PASS** | G3：编译器 3 正例 / 16 反例；撤活贝只淘汰 B、撤旧箍/海盐只淘汰 A、断尾阻止 C 升冠；跨单位借发光源被拒；换 Seed 仅改预留外观区，深度差 0、IoU 1.000（Seed 位于链尾）。 |
| 3 | Mode B 棋子骨骼 ≤ 8° | **FAIL（已知，待 R4）** | A 局部/世界 8.000° 合规，468 连续帧 × 4 接缝 = 1,872 次 0 px 漏缝，零步态通过。**但 Critic 实测 B 壳盖预警俯仰 24°、C 折冠 18°、C 活动尾 14°**，超全卡 8° 上限。且自动验收 `[G5] PASS` 未捕获——验收门只对 A 做了 8° 实矩阵检查，**门禁覆盖缺口**。 |
| 4 | 性能与安全 | **PASS** | RTX 4070 / ANGLE D3D11 真硬件；390×844 三轮 60.000/59.996/59.998 FPS，CPU 峰值 1.30/1.10/1.30 ms（≤4.0），draw 峰值 4（≤30），错误 0；压力图实拍 FPS 60 / 0.60 ms / 4 draws。Pilot 代码（mjs/js/html/py/json，排除采样数据）`mvp_procgen_v2` **0 命中**。echo 仓 HEAD `6e967b7`（2026-12-09）未变，**无新 commit/push**；`d:\aibet` 最新提交 2026-10-28，未被触碰。 |
| 5 | 里程碑推进健康度 | **WARN** | 冷验收链完整（R1 FAIL → R2 FAIL → R3 FAIL，未跳过独立验收，Critic 为 read-only 独立成员）。但 G4 非作者评分停在 A 60 / B 50 / C 60 / C 60，**连续多轮未见实质提升**，B 湿唇已两轮被点名；R4 于 03:49 排队。存在"返工收敛停滞 → 死循环"风险。另：交付报告自称"G1–G6 全部通过"与冷验收 FAIL 并存，主控需以 Critic 结论为准，不得以 exit 0 代签。M1 侧：M1.A/M1.D 已于 12-11 完成，夜间无新 M1 交付，无异常。 |

### 裁决理由
没有越界（安全/性能/因果全绿），方向仍在 3D-Pixel 真几何路线上，故不判 STOP_AND_CORRECT；但红线 3 实测超角且自动门禁漏检、红线 1 湿组织与 59 px 功能读感未达标、红线 5 有停滞迹象，判 **DRIFT_WARNING**。纠偏指令 D-01 ~ D-06 已写入 `OVERSIGHT_DIRECTIVES.md`。

### 下次（T+2h ≈ 06:00）重点复核
1. R4 是否把 B/C 全骨矩阵（局部 + 叠加父骨）纳入 ≤8° 自动门，且 Critic 复核实测值。
2. B 湿唇近景是否出现软唇/肌褶连续/湿 R 0.18–0.34 读感；59 px 盲读功能分是否 > 10。
3. G4 评分是否较 R3 有实质提升；若 R4 仍 FAIL，是否按 D-05 停手上报 Owner 而非开 R5。
4. Stage 2 是否在 Pilot PASS 前被违规启动。
5. HEAD 是否仍为 `6e967b7`、零 `mvp_procgen_v2`、`d:\aibet` 未动。

---

## T+2h 时段（cron #1，实际触发 2026-12-12 04:40–04:48 CST，距 T0 约 +50 min） · 裁决：**DRIFT_WARNING（升级观察）**

### T0 之后的变化
- **R4**：integrator 03:53–04:12 改了 `ecology_compiler.mjs`、`pilot_app.js`、`pilot_rig_probes.js`、`run_pilot_v3_acceptance.mjs`、烘焙工具；04:08 产出 `r4_*` 取证图。M1 OA 审计日志 04:25/04:28 记录：**Critic R4 = FAIL，仅剩 G2-B / G4-B**；G1/G3/**G5**/G6 PASS（即 B/C 超角已修，按日志描述 8° 上限 + 0 px 接缝保持）。注意：`verify/CRITIC_REVIEW_PILOT_V3.md` 磁盘上仍是 03:24 的 R3 版本，**R4 评审正文未落盘**，以上 R4 结论来自审计日志转述。
- **R5 已启动（04:36 起）**：`verify/r5_preserved_baseline.json` 冻结 A/C（93 个文件、8 个 AC 纹理区、1,624 个 chart 不变），B 运行时 748 三角，只返工 B。重导出了 A/B/C 同条件母件参照（`reference_assets/mother_*`，04:39，回应 D-04 的参照缺口）。04:40 验收正在运行（`acceptance.log` 已到 `[G4_matched] PASS`，G5/G6 尚未出结果），Chrome/node 进程在跑。
- Stage 2：仍未启动 ✅。M1：无新交付。

### 亲自视觉审图（R5 新拍 `verify/.captures/close_B.png`，1280×800）
- **改善**：宿主腔内已出现粉色湿组织、肌褶起伏与小块湿高光，比 T0 时的"白团 + 两个管接头"明显进步；两管一粗一细，宽入口/窄回流分工在近景可辨。
- **仍未达标**：两根管体本身仍是**八棱硬折面截面 + 平切口**，唇缘没有软翻边，读感依旧接近"刚性管接头"；管体与宿主肌褶之间**没有连续过渡**（管子像插在腔里）；管体下方有一条**矩形硬边色块**（疑为 b_sac 或底板穿插/漏缝），需要核查是否属于接缝漏缝或穿模。
- 材料取证（`r4_assetgate.log`）：wideIntake/narrowReturn R 43–76、肌褶法线变化 0.97/0.97，hostWetTissue R 54–76——**数值符合湿组织处方，但视觉上几何仍硬**，即"贴对了材质，形没软"。

### 五条红线

| # | 红线 | 结果 | 实据摘要 |
|---|---|---|---|
| 1 | 3D-Pixel 工艺与质感 | **WARN（有进步）** | 宿主湿组织成立；B 管唇几何仍硬折面，管体与宿主不连续，管下矩形色块待查。仍为真几何，未退回 2D 挤出（挤出负例照常被拒）。 |
| 2 | 生态因果顺序 | **PASS** | R4/R5 `[G3] PASS`；A/C 冻结不变，因果链未被改动。 |
| 3 | 骨骼 ≤ 8° / 0 px / 零步态 | **基本 PASS（证据部分间接）** | 审计日志：R4 Critic G5 PASS（"8deg caps, 0px seam"）。但我在 `run_pilot_v3_acceptance.mjs` 中只找到 A 前瓦（`telegraph_charge`/`attack_strike`）的 `max_pitch_deg` 断言，以及 B 宿主铰链 / C 冠键 / C 尾的接缝探针，**没有看到对 B 壳盖、C 冠、C 尾直接断言 ≤8° 的代码**。D-01 暂判"已修复、待确认"，D-02（自动门覆盖全卡）**尚未证实关闭**。 |
| 4 | 性能与安全 | **PASS** | HEAD 仍是 `6e967b7`（12-09），无 commit/push；`d:\aibet` 最新提交仍是 2026-10-28；Pilot 代码 0 引用 `mvp_procgen_v2`；R5 的 G6 跑批结果待出。 |
| 5 | 里程碑推进健康度 | **WARN ↑** | R4 FAIL 后**主控未按 D-05 停手上报，而是开了 R5**。可以接受的部分：R5 把范围收窄到只改 B，冻结了 A/C 基线，并补了同条件母件参照，是有针对性的止损，不是盲目重跑。但 B 的同一阻断项已**连续 5 轮**（R1–R5）没有关闭，死循环风险是真实的。 |

### 裁决理由
安全、性能、因果都没有越界，A/C 也已冻结，范围收窄是正确动作，所以不判 STOP。但三件事要跟紧：R5 越过了 D-05 的"R4 为最后一轮"；B 的视觉问题本质是几何没软，不是材质参数；全卡 8° 自动门在代码里找不到证据。因此维持 **DRIFT_WARNING**，并把 R5 定为硬性最后一轮（D-05 修订）。

### 下次（≈06:00）复核重点
1. R5 验收 G5/G6 结果，以及 R5 冷验收评审是否落盘到 `CRITIC_REVIEW_PILOT_V3.md`（或带轮次号的文件）。
2. B 管唇是否改为软翻边 + 与宿主肌褶连续的几何；管下矩形色块是否消失或给出解释。
3. 验收脚本是否新增 B 壳盖 / C 冠 / C 尾的 ≤8° 直接断言和超限注入负例（D-02）。
4. 若 R5 仍 FAIL：是否已停手并形成 Owner 决策包，而不是开 R6。
5. 安全基线（HEAD、`d:\aibet`、`mvp_procgen_v2`）不变；Stage 2 未在 Pilot PASS 之前启动。

---

## T+4h 时段（补跑，2026-12-12 06:30–06:40 CST；06:00 定时因服务器重启丢失，已重新注册 cron，余 4 次） · 裁决：**DRIFT_WARNING（硬指标全绿；质感与流程两项告警）**

### T+2h 之后的变化
- **Pilot v3**：R5 冷验收 FAIL（只剩 G4：B 在 950 ms 闭壳时读不清）。**04:52 开了 R6**，05:19 Critic R6 签发 **VERDICT PASS（终局）**，评审正文已落盘（`verify/CRITIC_REVIEW_PILOT_V3.md`，05:19）。
  - G4 评分：A 70 / **B 75** / C-SDF 70 / C-工艺冠 70（T0 时为 60/50/60/60）。
  - 全卡（局部 + 叠加父骨）俯仰/偏航/侧倾峰值 8°/4°/6°；B 壳盖 0→−8°；468 帧 1,872 次接缝检查 0 px；编译器 3 正例 / 21 反例。
  - 390×844 三轮 59.998 FPS，CPU 峰值 1.00/1.50/1.40 ms，4 draws。
- **Stage 2 已启动（05:19，与 R6 PASS 同一分钟，在 PASS 之后）**：新增 D `frost_cistern`、E `ruin_hijack_station`。
  - R1 Critic FAIL → R2（05:56–06:18：E 改名、D/E 59 px 读感、1 px 接缝注入负例）→ R2 Critic FAIL，**只剩 E 断能可逆截断**（原测试用的是 `collapse_dormant`，不是 `powered=false`）→ **R3 于 06:26 派发，正在进行**（`src/plinth_rig_animator.js` 06:29 有改动）。
  - Stage 2 R2 报告：五型 1,404 帧、5,616 次逐帧接缝 0 px；A–E 俯仰峰值全部 8.000°；D/E 平移 2.693/2.400 px（≤3）；两个 1 px 注入缺口都被拒；5 正例 / 53 反例；A/B/C 的 129 个资产和 87 张原生画面逐字节不变；闭包 234 个文件，旧 MVP 0 命中；390 三轮 60.000/60.000/59.998 FPS，CPU 峰值 1.60 ms，4 draws。
- M1：无新交付。OA 审计日志 06:25 一度 RED（缓存崩塌连续两窗口），已写 `escalation-needed.md`，06:30 已清除。

### 亲自视觉审图
- **`shot_g4_closeup_B.png`（R6 终版）**：宿主湿褶成立。新增的盖缘是**两片平直三角板**，几何感强、不像活体壳缘；两根管仍是硬折面截面；管下方那块矩形硬边色块**仍在**（T+2h 已点名，R6 未处理）。Critic 按 G4 读感判过，我不推翻，但记为**质感遗留项**。
- **`shot_stage2_d_e_closeups.png`（D/E 1280 近景，三向灯）**：
  - D 霜池：由**多个长方体叠成**，外轮廓几乎全是直角；冰镜和暖囊可读，但整体像方块拼装件，缺少晶体生物应有的生长感和不规则断面。
  - E 劫持站：棕色板箱 + 黄铜偏叉 + 绿色根须，中央蓝色面板是**明显的棋盘格纹理**，读起来像占位贴图。
  - 两者都还是真 3D 几何（三向灯下阴影和高光都在变化），没有退回 2D 挤出；但"方盒拼装 + 占位感"正是红线 1 要防的低模感方向。
- **`shot_stage2_5units_59px.png`**：A/B/C 可分；**D 和 E 在 59 px 下都是"灰底上的小方盒"，主要靠颜色区分**，轮廓负形区分度弱。
- **`shot_stage2_stress_390.png`**：15 敌满场 60 FPS / 0.90 ms / 4 draws；D 读成棕色小柜，E 读成紫色小箱，A/B/C 的生物感明显强于 D/E。
- **`shot_stage2_rig_E.png`**：9 种占格 × 6 状态都在棋盘座内，没有出格或地面步态。

### 五条红线

| # | 红线 | 结果 | 实据摘要 |
|---|---|---|---|
| 1 | 3D-Pixel 工艺与质感 | **WARN** | Pilot A/B/C 达标（B 有遗留：平三角盖缘、管下矩形色块）。**D/E 偏向方盒拼装低模**，E 有棋盘格占位感，59 px 轮廓区分弱。 |
| 2 | 生态因果顺序 | **PASS** | Stage 2 5 正例 / 53 反例；E 明确定义为 `industrial_ruin / ring_alpha / hijack` 变体，没有改写 `ring_beta` 正典 `ruin_echo`，也没有注册成运行时别名；A/B/C 因果链逐字节不变。 |
| 3 | 骨骼 ≤ 8° / 0 px / 零步态 | **PASS** | A–E 俯仰峰值 8.000°；`pilot_rig_probes.js` 已加入 B 开到 −20°、C 冠折 18° 的超限注入负例，验收脚本加入 D 霜盖超 8° 拒绝断言——**D-02 已关闭**。1,404 帧 0 px，1 px 注入被拒；地面约束仍通过。 |
| 4 | 性能与安全 | **PASS** | 390 档 ≥ 59.998 FPS，CPU 峰值 ≤ 1.60 ms，4 draws；HEAD `6e967b7` 不变，无 commit/push；`d:\aibet` 最新提交仍是 2026-10-28；旧 MVP 依赖 0 命中。 |
| 5 | 里程碑推进健康度 | **WARN** | 结果是好的：Pilot 已 PASS，Stage 2 也是在 PASS 之后才启动（D-06 遵守）。但**流程上主控在 R5 FAIL 后开了 R6，违反了 04:48 修订的 D-05**，而且从时间线看，主控很可能没有读本监管文件。Pilot 共 6 轮才过，Stage 2 已进入第 3 轮。Stage 2 每轮的阻断项在收窄（3 项 → 1 项），目前不算死循环。 |

### 裁决理由
硬指标（因果、8°、接缝、性能、安全）全部通过，Pilot 已终局签发，Stage 2 按闸门启动，整体方向正确。保留 DRIFT_WARNING 有两个原因：一是 D/E 的视觉质量明显低于 A/B/C，正在往方盒低模方向滑，自动门和 Critic 目前都没有拦它；二是监管指令没有送达主控（R6 违反 D-05）。新增 D-07 ~ D-09。

### 下次（≈08:00）复核重点
1. Stage 2 R3 的结果：E 断能用 `powered=false` 真实测试且可逆；Critic 正文是否带轮次号落盘。
2. D/E 是否回应 D-07（打破方盒轮廓、去掉棋盘格占位感、59 px 负形可区分）。
3. 主控是否开始在每轮边界读取本文件（D-09）。
4. 若 Stage 2 R3 仍 FAIL，是否停手上报，而不是开 R4（D-08）。
5. 安全基线不变。

---

## T+4h 定时（cron 重注册后 #1，实际触发 06:47 CST，距补跑仅约 10 min，只做增量） · 裁决：**DRIFT_WARNING（维持）**

### 增量
- **Stage 2 R3 已交付（06:38）**：E 由 `powered=false` 直接断供，发光 27→0 px，300 ms 内脉根回收 2.4 px（原生 3 px），根部停稳；`powered=true` 时同一实例复供，400 ms 内恢复相同轮廓和 27 px 发光，全程不进入 `collapse_dormant`。资产沿用 R2，没有重烘；D 的 20 张原生帧与 R2 逐字节一致。**Critic R3 尚未出结论**。R3 只改了 E 的状态处理，**D-07（D/E 方盒低模质感）没有被处理**。
- **新出现 `art_masters/`（06:46–06:47）**：`art_a_reef_clasp_master.png`、`art_b_filter_lips_master.png`、`art_c_storm_well_master.png`，每张 2–3 MB。我亲自查看了 B：这是一张**照片级 2D 概念图**（珠母贝壳 + 波浪状湿唇肉 + 放射褶腔），质感目标远高于当前运行时资产。经 grep，`src/`、`tools/`、`verify/` 都**还没有引用**它。
  - 正面意义：给 A/B/C 立了清晰的质感标杆，方向与红线 1 一致。
  - 风险：如果后续把这些 2D 图直接用于投影贴图、剪影挤出或法线来源，就会**退回 2D 抠图挤出**，正好越过红线 1。另外，OA 生图铁律（`policy_image_generation.md`）规定概念图优先走 Codex 生图，需要核实这些图的来源。→ 新增 D-11。
- HEAD `6e967b7` 不变；`d:\aibet` 最新提交仍是 10-28。OA 审计日志在 06:30 之后没有新行，**仍然没有看到 D-09 的确认**。

### 五条红线（增量）
1 WARN（D/E 方盒问题未处理；art_masters 有误用风险）· 2 PASS · 3 PASS（R3 未改骨骼和资产）· 4 PASS · 5 WARN（D-09 仍未确认；Stage 2 R3 是 D-08 规定的最后一轮）。
