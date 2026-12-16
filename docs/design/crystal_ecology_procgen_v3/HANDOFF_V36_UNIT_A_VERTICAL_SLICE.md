# Echo Alchemist Pilot v3.6｜A 垂直样板换管线与 G2/G4/D-11 门禁修复（立即执行交接）

你承接自已达到 `[Swarm Guard][RED]` 轮换阈值的上一主会话 `909c047e-a13e-4ac9-b1f3-846b44aefcfa`。Owner 已于 **2026-12-12 10:35 CST** 明确拍板批准 **方案 1**（`没问题按照你说的推荐`）：**立即拉起 Swarm 开工，不要停下来向 Owner 二次确认**。

---

## 1. 立即执行步骤（第一回合）
1. 读取以下 Swarm 规范（如尚未加载）：
   - `C:\Users\Administrator\.gemini\config\plugins\deepseek-swarm\skills\deepseek-swarm\SKILL.md`
   - `C:\Users\Administrator\.gemini\config\skills\antigravity-codex-swarm-bridge\SKILL.md`
   - `C:\Users\Administrator\.gemini\antigravity\builtin\skills\swarm_pane\SKILL.md`
2. 读取监管指令文件（`D-09` 硬要求每轮派发前读）：
   - `D:\_project\echo-alchemist-v2-1766564886\docs\design\crystal_ecology_procgen_v3\OVERSIGHT_DIRECTIVES.md`
   - 并在 `D:\_project\echo-alchemist-v2-1766564886\docs\design\master_consolidation\m0_m1_oa\meta\audit-log.md` 写入一行 `oversight D-09/D-11 ack`。
3. 核实 `swarm(action="models")`（记住 **严禁 `claude-sonnet-5-5-*` 与 `gpt-6.2-*`**，本主会话运行在 `claude-opus-5-5-medium`，不要切回 Gemini 以避免消耗其 3% 配额）。
4. 调用 `swarm(action="title")` 与 `swarm(action="add")` 拉起最小精简阵容（写好 `plan.json` 后立即进入执行与 `swarm_wait`）：
   - `codex-pilot-integrator`（model: `custom-openai-deepseek-reasoner-low-c069d7c26ade`，仅作 Codex 邮差）
   - `codex-pilot-critic`（model: `custom-openai-deepseek-reasoner-low-c069d7c26ade`，仅作 Codex 邮差）
   - `meta-auditor`（model: `custom-openai-deepseek-reasoner-medium-461f1169cb09`，OA 治理与定期复盘）
   - **重要**：每个 `swarm(action="add")` 的 `brief` 必须原样贴入以下两条 1-line CLI 规范：
     - `文件批量读/检索/CAS改/读表优先通过 run_command 调: node C:\Users\Administrator\.gemini\config\plugins\deepseek-swarm\bin\ops.mjs <read|glob|grep|edit|doc|stat> --root <dir> ...`
     - `Codex 桥接邮差优先通过 run_command 调: python -X utf8 d:\claude\harness\hosts\antigravity\skills\antigravity-codex-swarm-bridge\scripts\codex_swarm_bridge.py <probe|models|spawn|send|read|list|archive|delete> --profile <astra-low|astra-medium|astra-high|astra-xhigh|astra-max|terra-medium|terra-high|sol-high> ...`

---

## 2. 硬红线（全程绝对禁止违反）
- **严禁触碰 `d:\aibet`**；所有代码与产物修改严格限定在 `D:\_project\echo-alchemist-v2-1766564886\scratch\rd_pbr_pixel\pilot_v3_ecology_3dpixel\`（及必要的 OA 日志 `m0_m1_oa/meta/`）。
- **严禁执行 `git commit` 或 `git push`**，严禁删除 `scratch/`，严禁复用旧 `mvp_procgen_v2/`。
- **严禁使用 `claude-sonnet-5-5-*` 与 `gpt-6.2-*`**。
- **Codex Bridge 规范（已修复版）**：
  - 复用既有持久化 state dir：`C:\Users\Administrator\.gemini\antigravity\brain\909c047e-a13e-4ac9-b1f3-846b44aefcfa\codex-bridge-pilot-v3`
  - 已有线程直接 `send` 续用（注意参数是 `--worker` 而不是 `--name`，**禁止传 `--no-wait`**，固定 `--profile astra-xhigh --model gpt-6.3-astra`）：
    - `codex-pilot-integrator`（`thread_id: 01a2660e-7cc3-7931-b1b1-42294fcd465f`，`workspace-write`）
    - `codex-pilot-critic`（`thread_id: 01a26633-43dc-74b0-a275-8ff7ee520c5a`，`read-only`）
  - 多行中文 prompt 一律写 UTF-8 `.md` 文件后用 `--message-file` 传入。
- **监管 `D-11 (P0)`**：`art_masters/*.png` 只能作视觉标杆与 Critic 对照，**禁止**作任何投影贴图、样片提取、法线/高度来源或运行时输入。

---

## 3. 三步核心交付任务

### Step 1：补齐 G2 / G4 / D-11 门禁漏洞（派 `@codex-pilot-integrator`）
1. **G2 逐面与内部纹素上下限断言**：修改 `verify/pilot_asset_gates.py`（当前 `:355` 只记录中位数），对 R/M/E 合同区间增加逐面心 & 内部纹素上下限断言和越界计数门禁。
2. **修复 C 真实材质违规**：
   - 修复 C 瓷井粗糙度（`R 0.63–0.90`，当前中位数 `0.278`、150/164 面心越限）；
   - 修复 C 活尾脉皮（`R 0.26–0.46`，`M <= 0.02`，当前 `R 0.202` / `M 0.031`），将活尾彻底拆离 `crystal` 材质；
   - 修复 `src/mrt3_pixel_engine.js:510` 对低粗糙度非金属的包裹光/透射混淆。
3. **清零 `art_masters/` 烘焙采样（`D-11`）**：彻底移除 `tools/pilot_craft_surface.py:21` 从 `art_masters/*.png` 提取 11 个 96×96 样片的逻辑，并在 G1 门禁中加入零引用 `art_masters/` 的强制断言。
4. **解耦高模与运行时低模来源（G4 防自证）**：`tools/export_matched_reference.py` 与 `verify/validate_matched_reference.py` 不再让高模与运行时低模共用 `build_parts()` / `author_surface()` 或直接对低模 `subdivide_surface(low_wall, 13)`。

### Step 2：单位 A（`pilot_reef_clasp`）完整垂直样板换管线（派 `@codex-pilot-integrator`）
严格对照 `verify/CRITIC_REVIEW_PILOT_V35_CRAFT.md` §§5–6 与 `art_masters/art_a_reef_clasp_master.png`、RD-7 `modeB_full_roster_sheet.png`：
1. **59px 前置构图**：在建模前明确 59×59 下的主轮廓、暗腔负形、`E=0` 下的受光亮边视觉重心，确保静止 vs 预警（双钩显著内扣、前取食腔张开）无需放大即可读出夹击动作。
2. **独立真 3D 体素/SDF 高模雕刻**（严禁 2D 挤出、严禁同源低模细分）：三片不等宽/不等弧度的倒 V 抱合钙壳（露出深陷筋胶缝）、两侧包覆式铆钉铜绿铜箍（非悬挂横杆）、粗壮内收弯曲节肢扣趾、深凹暗润取食口。
3. **独立低模重拓扑**：严格保持 `<= 750 tris`、11 骨 `<= 8°` / `<= 3px`、逐帧 `0 px` 漏缝（并尽可能消除 A 扣趾被排除的间隙）、零步态。
4. **纯 3D 几何遮罩驱动烘焙（零 `art_masters/` 采样）**：使用部件 ID + 曲率（壳缘崩边与生长脊）+ 腔体/凹缝 AO（筋胶缝、铆钉窝、趾关节）+ 生态沉积遮罩（局部盐壳与积水铜绿，移除单侧坐标硬分区）。
5. **美术可控像素明暗分组与叙事底座**：在 `src/mrt3_pixel_engine.js` 压低大面积钙瓦均亮、保留冷阴面/瓦缘薄亮边/铆钉移动高光、收敛战斗状态全身染色（`:563`）与血条视觉竞争；在 `tools/pilot_plinth_craft.py` 为 A 底座增加卡扣支点与局部盐壳。
6. 全量跑通全部校验脚本（exit `0`），生成 `verify/shot_v36_unitA_vs_rd7_benchmark.png`（A v3.6 vs RD-7 Beta Siege Golem & Symbiont 59px + 3× + 1:1 裁片 + 静止/预警双态对比）。

### Step 3：独立冷验收（总控肉眼初检 + `@codex-pilot-critic` `gpt-6.3-astra / astra-xhigh` 只读沙箱）
1. 总控用 `read_file` 亲自检视 `verify/shot_v36_unitA_vs_rd7_benchmark.png`；
2. 派 `@codex-pilot-critic` 独立复核 G1–G6（重点核实 G2 逐面断言、G4 高低模解耦、D-11 零 `art_masters/` 采样）+ A 垂直样板三项视觉评分（均 `>= 85/100` 对照 RD-7），全文落盘 `verify/CRITIC_REVIEW_PILOT_V36_UNIT_A.md`；
3. 防死循环上限：含初审最多 2 轮；通过后检查 3002 端口本地预览守护进程并向 Owner 汇报（供 Owner 决定是否推广至 B/C）。
