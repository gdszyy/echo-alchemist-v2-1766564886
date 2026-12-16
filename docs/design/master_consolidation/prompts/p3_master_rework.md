你是 **Group 1 主框架总装架构师**（`codex-master-synth`）。Group 2 独立冷审计（`D:\_project\echo-alchemist-v2-1766564886\docs\design\master_consolidation\verbatim_req\INDEPENDENT_REQ_AUDIT.md`）已逐条核对全部 288 条用户原话，给出 **`OMITTED = 0`**，但因 **7 条 `CONFLICT` 及部分关键条款验收对象/口径偏差** 签发了 **`VERDICT: BLOCKED`**。

请严格按 `INDEPENDENT_REQ_AUDIT.md`（特别是 `BLOCKER_FIX_LIST` 全部 10 行）逐项补齐修正 `00_MASTER_FRAMEWORK_CHARTER.md`、`01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md`、`02_UNIFIED_IMPLEMENTATION_ROADMAP.md`（**严禁修改 `src/`、既有设计卷或 `verbatim_req/`**）：

1. **`REQ-012、013`（浅角可达弹误杀 `hopeless`）**：在 `01` 第三节登记 `src/combat/trajectory_guard.js:124` 与 `src/entities/projectile.js:654` 误杀反例（输入 `(50,220)`、速度 `(4,-0.25)` 折返可达却判 `hopeless`）；在 `02` M1.D 加入该可达反例与真正不可达对照用例（不得只测“能清死弹”）。
2. **`REQ-023、048、120`（`ammo_vault.js` 满库截尾静默丢弹）**：在 `01` 第三节与 `02` M1.C 登记 `src/combat/ammo_vault.js:63/:69/:75` 与 `src/plinko_fusion.js:1424` 满库冲突，补齐“换装/研磨直入合成/取消/重进”全路径下每枚弹的身份去向与满库显式玩家选择验收。
3. **`REQ-036、135`（电网/焦土伤害飘字附带文字）**：在 `01` 第三节与 `02` M3.B 显式分开规定“纯粹伤害数字（`-N`）”与“独立状态提示”（覆盖 `src/combat_system.js:5086/:5203/:7120`），补齐普通命中、二次伤害、地面持续伤害三类验收。
4. **`REQ-041、099、128`（炮台 LCD “连射 N 发”语义错位）**：在 `01` 第三、四节与 `02` M3.B 明确区分“本轮总发数（`1 + 额外次数`）”与“额外连射数（单发 = 0 次额外连射）”，修正 `src/utils/ammo_readability.js:85`、`src/pixel/emplacement.js:44`、`src/ui/hud.js:2793` 的显示口径，并列单发/额外两发/持续激光三组对账验收。
5. **`REQ-146、171`（2 层散射单副弹 vs 左右各一枚冲突）**：在 `01` 第三、四节与 `02` M1.D/M2.D 显式裁定 `computeScatterSplit(2)`（`src/combat/attribute_scaling.js:485`、`src/combat/projectile_recipe.js:78`）当前返回 `1主+1副(40%)` 与 `00:228`“左右各一枚”的冲突，统一口径并要求卡图、炮口与真实发射 1:1 对齐（不得让画面虚构第二枚副弹）。
6. **`REQ-247`（旧版迁移 vs 同岛续局 vs 同岛转世 vs 另开新世界）**：在 `01` 第三节与 `02` M1.B/M4.C 修正 `00:339` 无原话依据的清账推论，给出四种操作的保留矩阵（明确“不迁旧版历史存档”≠ 清掉同一世界局外成长，核对 `src/campaign/campaign_meta_economy.js:26,:45`）。
7. **`REQ-257～260`（Opus 空退与 Hydrogen High 终审口径）**：在 `01` 第一、五节与 `02` M4.C 如实分列原指定、Opus 三次空退、换型授权及最终由 **Hydrogen High** 独立验收（`docs/design/world-march/05_opus_acceptance_report_v2.md:16,:20`），修正 `00:357` 把 Neon High 写成终审签发者的误差。
8. **`REQ-038、076、092、151、153`（双 Fever 修订与 V16.6 R1 红项）**：在 `01` 第三节与 `02` M1.C 分开记录旧赔率保底被 `REQ-092` 双 Fever 值修订、标准局/战役阈值、入舱/实际出货分布，并登记 `tests/validate_v166_terrain_boss_packs_rarity.mjs:68` R1 实得 2 枚稀有珠（断言 >=3）待核清的红项。
9. **`REQ-165、201、241`（三处验收对象错位）**：在 `02` M3.A/M3.C 拆分可与样板并行的下载进度条与最终离线门；M4.A 联动 M1.D 补“围城→击败倒戈魔像→取得控制匣→实战召唤”闭环；M2.C/M3.C 单列 `scratch/ss_devices/demo_workbench.html:488,:501` 相对 manifest、HTTP 服务与真实模型加载（禁用 fallback 冒充）。
10. **`REQ-017、070、071、082、083、106、113、138、151、172、173、238、272、276`（缺证/绑定原会话对象）**：在 `01` 第五节与 `02` M0.A/M4.C 按原会话逐条绑定真实待核对对象或明确标为“历史外部操作缺证（不重演外部操作、不拿桌面/本地/摘要替代）”，特别是 `REQ-272/276` 绑定模型发现、组员与独立审计员启动、`plan.json` 与等待记录。

改完后自检三份文件所有交叉引用、章节号与行数一致，然后报告每项阻塞的修复位置。
