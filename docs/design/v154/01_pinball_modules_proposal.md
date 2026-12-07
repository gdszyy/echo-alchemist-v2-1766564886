# V15.4-01 钉板模块弹球机化提案（Pinball-Machine Pinboard Modules）

> 作者：`pinball-architect`　轮次：**Round 2（已按 BLOCKER-1..13 逐条修订）**
> 范围：只写 `docs/design/v154/`；本稿不改 `src/`，下列「改动计划」是给实施轮的精确落点。
> 已读源码：`src/pinboard_modules.js`、`src/entities.js`（`SpecialSlot` L205-370、`Peg` L987-2338、`DropBall` L2340-3893）、`src/game_phase.js`（会话 L2038-2056、充能球 L4260-4340、结算 L4671-4760、收集循环 L5015-5217）、`src/data/stage_shop_catalog.js`、`src/pinboard_collection.js`、`src/game_system.js`（`sys_getRunSavePoint` L4295-4350）、`tests/validate_pinboard_mechanisms.mjs`、`docs/qa/v151_postmortem_and_qa_gate.md`。

---

## 0. Round 2 变更表（对 `04_red_team_adversarial_audit.md`）

| BLOCKER | 本轮处置 | 落点 |
|---|---|---|
| **B1**（100 万不可复现，01 被迫背上「产不出」的上游倍率） | 承认 01 的硬上限：`pinboardComboMult ∈ [1, 4.0]`，且 **R1–5 恒为 1.0**。本稿不再出现任何 >4.0 的钉盘倍率；向 03 提供的**只**是 `pinboardComboMult` 一个字段，03 用 `min(U, cap(d))` 自行夹取。§5.3 给出 `U_pin` 与回合的对应表（R6=1.11 / R15=1.45 / R30=1.95 / R60=3.05 / R100=3.75 p95），由 03 表反推，01 只承诺「能达到」不承诺「结果值」 | §5.3、§5.6 |
| **B3**（R3–R5 滚雪球） | 双保险：①**机构滞空收入冻结**——机构事件后 `ball._mechAirtime=90` 帧内，普通/属性钉接触**不产生 `currentHits`、不发充能球、不收集属性、不同化**（只有钉体闪光）；②每球属性收集硬上限 `attrCollectCapPerBall=14`。机制上只会「减少」早期收入，结构性地不可能 +8%。新增 **T9b**（10,000 球 MC，装满机构 vs 起始盘，`E[currentHits]`/连射发数/属性数增幅 ≤ +8%）；另把 R3–R5 的可买性写实（pop_bumper 定价 24，R3 免费补给 12 碎片 + 结算碎片可负担），并把 act1_early 货架改为 `baffle`（既有 20 价非机构件）+ `pop_bumper_module` | §3.5、§4.5、§7.5、T9b |
| **B5**（spCharge 换不出超频 / 灌注无反应 id） | ①单次研磨 `spCharge` 上限提到 **1.4**，`pinboardSpChargeBank` 上限 **2.0 且不清零**（对齐 02 R2 #199）；②给出**可算最小路径**：落靶阵列单次研磨（2 组全倒 + 2 次大奖 + 4 靶击倒）＝ 1.24 ≥ 1.0 → **1 次研磨即得 1 枚超频**；三联蘑菇单次 0.72 → 需 2 次研磨；③灌注不再声称「算一次反应」，改为 03 已定义的 `infusion_<element>` 反应 id（03 文档 L245），且**不产生独立伤害事件** | §5.2、§5.4、§6 |
| **B6**（crystalResonance 三写） | 01 **放弃直接写 `game.crystalResonance`**，改为只写 `game.pinballCrystalBank`（每次研磨 ≤2，整数）。唯一写入口是 03 的 `combat_addCrystalResonance(n, source)`：由 `combat_beginRound()` 以 `source:'pin'` 排空该银行（03 内含 R≤5 返回 0、单回合 12 封顶、pin 来源 ≤2/回合、且需当回合发生晶石事件的闸门）。pin 来源占比目标 ≤25% | §5.3、§11 |
| **B7**（额外球刷收益槽） | 额外球 `ball.payoutMuted = true`：对 `RESOURCE_SLOTS`（`skill_point`/`multicast`/`recall`/`launcher`/`wheel`/`energy_wheel`/`split`/`kickout`/`ball_lock`/`jackpot`/`relic`）**一律只做被动碰撞**（不调 `tryActivate`）；不加 `currentHits`；不做灌注、不锁球、不中大奖；属性上限由 3 降为 **2/球**。奖励只走 `pinballLedger.comboPoints`（钉盘私有）。T4 增断言：含 3 颗额外球的研磨，SP/连射/灌注增量 = **0** | §3.3-7、§4.3、T4 |
| **B8**（隧穿 / 时长预算 / 楔形死点） | ①`DropBall.update` 碰撞阶段引入**子步进**：`steps = clamp(ceil(|v|·timeScale / 6.5), 1, 4)`，每子步 ≤6.5 px < 圆钉心界 9.8 与线段心界 10.1 → **14.5 全速也不隧穿**；②不改 `hardSpeedCap`，既有发射器 13/14.5 行为零变化；③时长预算 `p95 ≤ 12 s`、`p99 ≤ 20 s`（否则 `maxLifetimeFrames` 降到 1200）；④**几何不变量**：机构构件间隙只允许 **0（熔接）** 或 **≥15.8 px**，据此把拨片导轨末端与枢轴重合（`(0.16,0.70)`），杜绝 6 px V 形楔死点；⑤快进/跳过时对 `_mechHold` 球**立即强制释放** | §3.2、§3.4、§3.6、§4.1、§4.4 |
| **B9**（接口错位） | 层键统一为 03 的 5 键 **`pin`/`cat`/`rxn`/`vuln`/`od`**；连击芯片改读 `combat_getEffectiveLayerMult('pin')`；`pinboardResonanceSnapshot` 唯一写入点 = 03 的 `combat_beginRound()`（01 只提供 `game.pinboardComboMult`）；**删除** `module.precharge()`（02 已在 R2 移除，本稿确认不提供，T3 项归 P2）；灌注消费钩子 `combat_applyProjectileInfusion(projectile, enemy)` 由 03 定义（L245），01 只产出字段；给出事件总表（发布者/监听者/payload） | §5.3、§9.3、§10、§11.3 |
| **B10**（存档） | 01 负责持久化：`mechState`（含落靶进度）、`pinboardComboMult`（研磨提交后写，默认 1.0）、`pinballCrystalBank`（默认 0）、`pinbackRuntime` **不存**；`pinboardResonanceSnapshot` 归 03。`_sys_hasRunSaveBlockers()` 增补：存在 `_mechHold` 球、或落靶复位待执行 → **拒绝存档点**（`gathering_idle` 返回 null）。新增 `validate_v154_save_roundtrip.mjs` 真 JSON 全链路（研磨中/落靶复位中/战斗回合中/敌方回合/熔炉） | §11.1、T6 |
| **B11**（手机端杂乱 / 调色板冲突） | 机构调色板改为**黄铜 `#b8863b` + 紫 `#a855f7` + 金白 `#fff7d6`（仅大奖）**；**主动放弃** `#67e8f9`/`#facc15`/`#fbbf24`/`#f0abfc`/`#e879f9`/`#f59e0b`/`#a855f7` 之外的一切近似被占色（并把紫色锁定为 `#a855f7`，避开 02 的 `#fbbf24` 与 03 的洋红系）。给出**研磨屏 390×844 像素槽位图**（全部由 `CONFIG.gameplay` + `calcModuleSlotRect` 推导，不写魔法数）；连击芯片 ≥12 px、spCharge 细条 40×3 且只在有机构时出现；研磨期**零新增触控热区**，无 <12 px 的可读元素 | §9 |
| **B12**（范围膨胀） | 新增**交付分级**：**P0 = 5 机构**（电磁蘑菇、三角弹射板、旋翼、炼金弹射洞、落靶+大奖），**P1 = 拨片、磁力锁珠多球**，**P2 = 机构预充能/回响印**（不做）。每级列出文件/符号/测试数 | §0.1 |
| **B13**（Mock 盲区） | 新增真实管线 e2e：`validate_v154_pinball_e2e.mjs` 用**真实** `Game`（core 构造）跑完整研磨，断言 `phase_gathering_attemptComplete` 真的被调用、`ammoQueue` 增加、`recipe.infusedRounds` 落到真实 recipe、无 `_mechHold` 残留；WebKit `390×844` 覆盖 13 屏（含研磨含新机构、含扣留、含多球）；种子化 MC | §8 T12/T11 |
| **W-1**（退役削弱货架） | 退役只做「不上架」，`MODULE_DEFS` 定义与构建全部保留；rare/common 由 5 个 P0 机构 + `baffle`/`wheel_module`/`launcher_gate_module`/轻量件承担；`validate_pinboard_*` 现有断言逐条复核（T8b） | §2.4、T8 |
| **W-2**（`takeRandom` 不可重现） | 采纳：`stage_shop_catalog.js` 的 `takeRandom` 改接 `game.runRng`（缺失时回退 `Math.random`），货架生成可复现 | §7.5 |

### 0.1 交付分级（P0 单独成立）

| 级 | 内容 | 文件 | 符号 | 测试 |
|---|---|---|---|---|
| **P0** | 5 个机构：`pop_bumper_module`、`slingshot_left/right_module`、`spinner_gate_module`、`kickout_infusion_module`、`drop_target_bank_module`（含 jackpot）；K1–K4 四钩子；子步进；看门狗；`phase_canSpawnBalls`；账本提交；`stage_shop_catalog` 改造（`retired` 过滤 + `runRng`） | 5（`pinboard_modules.js`、`entities.js`、`game_phase.js`、`pinball_mechanisms.js`（新）、`stage_shop_catalog.js`）+ `config.js` | 14 | T1–T12 |
| **P1** | `alchemy_flipper_left/right_module`（自动拨片）、`magnet_lock_module`（锁珠多球）、`triple_bumper_module` | 同 P0（不加新文件） | +6 | T1/T4/T9b 扩档 |
| **P2** | 机构预充能 `module.precharge()`、回响印跨阶段联动 | — | — | — |

---

## 1. 现状诊断（含源码已核实的隐患）

| # | 隐患 | 证据 | 对本提案的约束 |
|---|---|---|---|
| H1 | 粉钉每次碰撞把速度乘以 `0.89×2.2=1.958`，`barrier` 乘以 `min(1.22, 0.89×2.2×0.58)=1.136`，全程无速度上限 | `entities.js` L3282-3285、L3257-3258；`config.js` L427/L444 | 不降既有发射器速度，改用**子步进**消隧穿（B8） |
| H2 | 计分防重只看「上一颗钉」(`lastScoringPegKey`)；A↔B 两钉来回碰撞时每次都计分；`Peg.hit()` 的 `cooldownTimer` 从不参与计分判断 | `entities.js` L2472-2479、L3381、L1196-1207 | 机构计分改用每球每钉 `ball._mechCd`，并设每球触发上限 |
| H3 | `DropBall` 构造器未初始化 `angularVel`，发射器与能量轮执行 `this.angularVel += …` 得 `NaN` | `entities.js` L3184、L3208（全仓仅此两处） | 构造器补 `this.angularVel = 0`；新机构不写该字段 |
| H4 | `SpecialSlot.draw()` 内部调用 `this.update(1)`，冷却/自转按渲染帧推进，不随 `timeScale` | `entities.js` L279 | 机构槽 `tickOwner:'pinball'`，`draw()` 跳过 update |
| H5 | 结算门：`dropBalls` 非空 / 有活跃 `energyOrbs` / 任一 `session.activeBalls>0` 都会阻止完成 | `game_phase.js` L4680-4686 | 扣留球留在 `dropBalls`，靠停留超时释放；机构不发充能球 |
| H6 | 分裂/回响/镜像/彩虹都能生球，无全局活球上限 | `game_phase.js` L5076-5139 | 统一走 `phase_canSpawnBalls(n)`，上限 6 |
| H7 | 充能球**到达时**才 `currentHits++`/`totalHits++`，并驱动 `multicast`（连射发数） | `game_phase.js` L4314-4336；`entities.js` L3390 | 机构接触跳过计分块；机构滞空期冻结该通道（B3） |
| H8 | 发射器 13–14.5 px/帧 > 半径 4 钉心界 9.8，存在隧穿（既有） | `pinboard_modules.js` L1373/L1469/L1509 | 子步进同时修掉既有隧穿（B8） |
| H9 | `sys_getRunSavePoint` 的 `gathering_idle` 只看 `dropBalls`/`energyOrbs`/`activeBalls`/转盘/弹匣，不看机构扣留态 | `game_system.js` L4314-4327 | `_sys_hasRunSaveBlockers()` 增补 `_mechHold` 与落靶复位（B10） |

---

## 2. 新模块目录

### 2.1 统一几何约束（390×844）

- 画布 390 宽，`moduleCols=5`，`moduleAreaSideMargin=23`，`moduleSpacingX=0` → 单格宽 **W1 = (390−46)/5 = 68.8 px**。格高 H1 =（画布高 − 140 − 8）/3，下文按**最坏 H1 = 150 px** 校验。
- `MAX_MARBLE_RADIUS = 5.8+1.6 = 7.4` → **净通道 `G_min = 2×7.4 + 1 = 15.8 px`**（与现有 `MIN_PEG_SPACING=23.8` 同源）。
- 推广到异径构件：中心距 ≥ `rA + rB + 15.8`。`enforceCirclePegSpacing` 改为按半径计算（§7.1）。
- **几何不变量（B8-④）**：任意两个机构构件之间、构件与格边之间，间隙**只允许 0 或 ≥15.8 px**。0 表示熔接（同一实体或端点重合），≥15.8 表示球能通过。**禁止 0<间隙<15.8 的槽口**——这是 V 形楔死点的唯一来源。T8 断言该不变量。

### 2.2 机构清单

| id | 名称 | 级 | 跨格 | 稀有/价 | 构件（归一化 x,y） | 主产出 |
|---|---|---|---|---|---|---|
| `pop_bumper_module` | 电磁蘑菇 | P0 | 1×1 | rare / **24** | 蘑菇 `mech:bumper r9 @(0.50,0.45)`；普通钉 `(0.18,0.14)(0.82,0.14)(0.18,0.80)(0.82,0.80)` | 连击 |
| `slingshot_left_module` / `_right_module` | 三角弹射板 | P0 | 1×1 | rare / 26 | 主动面 `barrier mech:sling (0.12,0.35)→(0.46,0.80)`（右版镜像）；普通钉 `(0.80,0.22)` | 连击 + 导流 |
| `spinner_gate_module` | 旋翼加速器 | P0 | 1×1 | rare / 30 | 漏斗 `barrier mech:post (0.04,0.20)→(0.25,0.46)` 及镜像；旋翼槽 `SpecialSlot spinner (0.25,0.46)→(0.75,0.46)` | SP 充能 |
| `kickout_infusion_module` | 炼金弹射洞 | P0 | 1×1 | epic / 46 | 弹射洞 `SpecialSlot kickout (0.32,0.62)→(0.68,0.62)`；洞沿立柱 `mech:post r4 @(0.32,0.62)(0.68,0.62)`；普通钉 `(0.25,0.20)(0.75,0.20)(0.50,0.34)` | 灌注子弹 |
| `drop_target_bank_module` | 落靶阵列·聚能大奖 | P0 | 2×1 | epic / 52 | 落靶 ×3 `mech:drop_target r5 @(0.25,0.42)(0.50,0.42)(0.75,0.42)`；导板 `barrier mech:post (0.04,0.60)→(0.30,0.80)` 及镜像；大奖槽 `SpecialSlot jackpot (0.38,0.86)→(0.62,0.86)`（仅点亮时存在） | 晶共鸣银行 + 大奖事件 |
| `alchemy_flipper_left_module` / `_right_module` | 炼金拨片 | **P1** | 1×1 | epic / 42 | 入道导轨 `barrier mech:post (0.06,0.30)→(0.16,0.70)`；拨片 `barrier mech:flipper` 枢轴 `(0.16,0.70)`（**与导轨末端重合**）、长 30 px；普通钉 `(0.55,0.20)(0.85,0.40)` | 二次进场 + 连击 |
| `magnet_lock_module` | 磁力锁珠·多球 | **P1** | 1×2 | legendary / 64 | 锁珠槽 `SpecialSlot ball_lock (0.30,0.40)→(0.70,0.40)`，托位 `(0.38,0.40)(0.62,0.40)`；普通钉 `(0.20,0.12)(0.80,0.12)(0.50,0.22)`；蘑菇 `r9 @(0.50,0.72)`；普通钉 `(0.18,0.88)(0.82,0.88)` | 多球 + 连击 |
| `triple_bumper_module` | 三联蘑菇 | **P1** | 2×1 | legendary / 60 | 蘑菇 ×3 `@(0.30,0.30)(0.70,0.30)(0.50,0.64)`；普通钉 `(0.10,0.85)(0.90,0.85)` | 连击（高） |

### 2.3 净通道与不变量校验（W1=68.8，H1=150，最坏值）

| 模块 | 最窄处 | 计算 | 结果 |
|---|---|---|---|
| 电磁蘑菇 | 蘑菇↔格边 | 34.4 − 9 = 25.4 | ✓ |
| 电磁蘑菇 | 蘑菇↔导钉 | √(22²+46.5²) − 13 = 38.4 | ✓ |
| 三联蘑菇（W=137.6） | 顶部两蘑菇 | 55.0 − 18 = 37.0 | ✓ |
| 三联蘑菇 | 顶↔底蘑菇 | √(27.5²+51²) − 18 = 40.0 | ✓ |
| 弹射板 | 板下端↔右格边 | 68.8 − 31.6 − 4.3 = 32.9 | ✓ |
| 旋翼 | 旋翼道（两漏斗端帽之间） | 34.4 − 8.6 = 25.8 | ✓（漏斗外侧距格边 2.75 px → **熔接格边**，按不变量须视为 0 间隙：见下注） |
| 拨片 | 拨片静止尖端↔右格边 | 68.8 − 37.0 − 4.3 = 27.5 | ✓ |
| 拨片 | 导轨末端↔枢轴 | **0（端点重合）** | ✓ 不变量 |
| 弹射洞 | 两洞沿立柱 | 24.8 − 8 = 16.8 | ✓；冷却/次数耗尽时球可直接穿过 → 非陷阱 |
| 落靶（W=137.6） | 相邻落靶 | 34.4 − 10 = 24.4 | ✓ |
| 落靶 | 端靶↔格边 | 34.4 − 5 = 29.4 | ✓ |
| 磁锁（H=300） | 下蘑菇↔格边 | 25.4 | ✓ |

> 注（旋翼漏斗外缘 2.75 px）：按不变量这是**非法槽口**，实施时必须改为「漏斗线延伸至格边」（`(0.00,0.14)→(0.25,0.46)`），把 2.75 px 槽口变成 0 间隙。弹射板与导板同理：所有端点要么贴格边，要么与邻件重合。T8 对 8 个模块逐构件断言「间隙 ∈ {0} ∪ [15.8, ∞)」。

### 2.4 退役填充件（保留读档与摆放，退出商店和卡包）

`triangle_module`、`diamond_module`、`sparse_module`、`mirror_module`、`wide_narrow_module`、`dim_shard_module`、`dim_crystal_module`、`cascade_bank_module`、`crescent_bank_module`、`hourglass_gate_module` 加 `retired: true`（仅过滤上架与卡包池，`MODULE_DEFS` 定义与 `buildModuleEntities` 完全保留 → W-1）。

- 稀有度非空性：rare 有 `pop_bumper`/`slingshot_*`/`spinner`/`wheel_module`/`launcher_gate_module`；epic 有 `kickout`/`drop_target`/`fixed_slot`/`pinwheel_capacitor`/`flipper`（P1）；legendary 有 `magnet_lock`/`triple_bumper`/`double_wheel`/`twin_wheel_bridge`/`turbine_loop`。T8 逐档断言非空。
- 既有 `validate_pinboard_mechanisms.mjs` 依赖 `launcher_gate_module`/`pinwheel_capacitor_module`/`turbine_loop_module`/`swerve_cannon_module` 与 epic 卡包可开 → 全部保留（T8b 加回归）。

---

## 3. 物理与碰撞复用（精确落点）

### 3.1 数据形状

```js
peg.type = 'mech';
peg.mech = { kind: 'bumper'|'sling'|'flipper'|'drop_target'|'post', moduleUid, idx,
             down?: boolean,                     // drop_target
             pivot?: {x,y}, len?, angle?, phase?, side? }; // flipper
new SpecialSlot(x1, y1, x2, y2, 'kickout'|'ball_lock'|'spinner'|'jackpot',
  { persistent: true, activationCooldown, maxCharges, tickOwner: 'pinball', launchDirection, ... });
```

用 `'mech'` 而非 `'pink'`/`'normal'` 的原因：`'pink'` 走 1.958 倍弹性（H1）；`'normal'` 会被 `selectFusionTargetPegs` 选中、被 `initializeStarterPinboard` 播种、被 `handlePegInteraction` L2586 同化。

### 3.2 `DropBall.update` 的改动：4 个钩子 + 1 个子步进

**子步进（B8）**：把现有「重力积分 → 边界 → 槽位 → 钉碰撞」的**碰撞阶段**包进子步循环，位移按子步均分后逐段解算。`steps = clamp(ceil(|vel|·timeScale / 6.5), 1, 4)`：
- 14.5 px/帧最坏 → 3 子步 → 每子步 4.83 px < 圆钉心界 9.8、线段心界 10.1 → **不可能隧穿**（含既有发射器，H8 一并修掉）。
- 1 子步（绝大多数帧）行为与 v15.3 逐位一致；仅在高速帧多跑 2–3 次钉循环，`@perf-impact` 标注并受 `CONFIG.performance` 门控（钉数 > 220 时上限降为 2 子步）。

| 钩子 | 插入点 | 行为 |
|---|---|---|
| K1 扣留步进 | `if (!this.active)` 之后（L2707 后） | `if (this._mechHold) return game.phase_pinballStepHold(this, timeScale);` |
| K2 速度有限性守卫 | 摩擦衰减后（L2882 后） | `if (!Number.isFinite(vel.x)||!Number.isFinite(vel.y)) vel=(0,2)`；不做速度截断（子步进已消隧穿） |
| K3 机构槽 | 槽位 if 链 `energy_wheel` 分支后（L3219 后） | `kickout`/`ball_lock`/`spinner`/`jackpot` → `return game.phase_pinballOnSlot(this, slot) ?? null;`。**首行**：`if (this.payoutMuted && RESOURCE_SLOTS.has(slot.type)) continue;`（B7） |
| K4 机构钉 | 钉循环开头：`if (peg.mech?.down) continue;`；圆钉反射后（L3304 后）/线段反射后（L3262 后） | `if (peg.mech) { game.phase_pinballOnMechContact(this, peg, n, impactVel, d); continue; }` —— **跳过**布局修正与 L3381-3666 整段计分/充能球/收集/同化/回响 |

机构钉反射仍用既有解算：圆钉走 `resolveEnhancedCollision`（弹性 ≤0.89，耗散），线段走 L3256-3261。机构冲量在反射**之后**叠加，按 `mechMaxSpeed` 截断。

**机构滞空冻结（B3）**：`phase_pinballOnMechContact` 末尾置 `ball._mechAirtime = CONFIG.pinball.mechAirtimeFrames (=90)`。该值 >0 期间，L3381 计分块对**普通钉与属性钉**整体跳过（含 `peg.hit()` 闪光以外的全部收益）。`_mechAirtime` 每帧 −1（`phase_pinballTick`）。这使「机构带来的额外滞空」不可能变成「更多属性/更猛连射」。

### 3.3 各机构力学

`P = CONFIG.pinball`（§6）。所有随机用 `ball._physicsRandom`（借磨回放同源）；所有计时在 `phase_pinballTick(timeScale)` 中推进，**不在 draw 中**。

1. **电磁蘑菇 `bumper`**：`d<0`、`ball._mechCd.get(peg)<=0`、`ball._mechUses.bumper < 24` 时：`vel += n × 4.2`；若 `|vel| < 3.5` → `vel = n × 3.5`；每球每钉冷却 10 帧。冷却/次数耗尽只做被动反射，不计分。
2. **三角弹射板 `sling`**（线段）：仅主动面触发（`n·faceNormal > 0.5`）；`vel += n × 3.6`；每球每板冷却 12 帧、每球 ≤16 次。背面/端帽被动反射。
3. **旋翼 `spinner`**（线门）：过门时 `ω += |vel.y| × 0.35`，球沿**当前方向** `vel *= 1.15`（不改向 → 不可能自环），`portalCooldown=20`；`ω *= 0.96`/帧；每转 2π 记 1 圈，单次过门 ≤6 圈。
4. **炼金拨片 `flipper`（P1，自动触发）**：状态机 `idle → up(8) → hold(6) → down(10) → cooldown(30)`，角度 +30° → −25°。传感区为拨片上方 22 px 的 AABB；球进入且 `vel.y>0`、拨片 idle、`ball._mechUses.flipper < 3` 时触发。每帧按枢轴重算 `segment`/`pos`。上扫接触时 `vel += n × min(ω·r·1.6, …)`（ω≈0.12 rad/帧，r ≤30）。尖端每帧扫过 0.12×30 = 3.6 px < 线段心界 10.1 → 扫掠不隧穿。静止 30° 自然滚落，不托球；3 次后对该球保持静止。
5. **落靶 `drop_target` + 大奖 `jackpot`**：有效接触（`!down`、冷却同蘑菇、无冲量）→ `down=true`，此后 K4 首行跳过。3 个全倒 → `bankCompletions++` 并点亮 `jackpot`（`windowFrames=300`）。90 帧后复位，复位前检查**净空**（任一活球 `d < r_ball+5+2` 则顺延，最多 60 帧）；超过顺延强制复位（现有重叠推出 L3275 会把球推到外侧）。每次研磨 `completionsPerGathering ≤ 2`。**进度跨回合保留**（`mechState.dropTargets`）。
6. **炼金弹射洞 `kickout`**：`tryActivate`（冷却 45、每会话 2 次）通过 → `_mechHold={kind:'kickout', t:0, dwell:36, max:60}`，位置固定、速度归零、停滚动音。停留期执行一次灌注。到 `dwell` 弹出，硬上限 `min(dwell, max)=60`。方向取 `launchDirection`（左/右 −120°/−60°），速度 9.0，出口 `洞心 + dir×(r_ball+6)`；出口若与钉重叠则改**逃逸方向**正下方、速度 4。弹出后 `portalCooldown=30`。
7. **磁力锁珠 `ball_lock` / 多球（P1）**：锁球条件 `tryActivate` 且 `runtime.locks.length < 2` 且 `!ball.isMultiballExtra`。停留上限：锁定瞬间**自由球=0** → 45 帧，否则 300 帧。释放条件（任一）：锁满 2、任一被锁球到上限、自由球降为 0（其余停留压缩到 ≤45 帧）。释放间隔 8 帧，初速 `(±2.5, 1.5)` 交替。
   **额外球（B7）**：`isMultiballExtra=true` + `payoutMuted=true` + `canTriggerSplitSlot=false` + `attrCollectCap=2`；**对所有 `RESOURCE_SLOTS` 只做被动碰撞**，不加 `currentHits`、不灌注、不锁球、不中大奖；接球时由 `_beginBallCatchRoll` 现有「同会话汇入同槽」逻辑（L4514-4518）入原槽。**额外球不产生新弹珠/子弹**，只提供钉盘私有连击与 ≤2 个属性。

### 3.4 冲量与终止性界

- 圆钉心界 `minDist = 5.8+4 = 9.8`；线段心界 `4.3+5.8 = 10.1`。
- 子步进保证**每子步位移 ≤6.5 px**（`steps = clamp(ceil(|v|·ts/6.5),1,4)`，`|v| ≤ hardSpeedCap 14.5`，`ts ≤ 2`）。
- 机构自身出速上限 `mechMaxSpeed = 9.5 / max(1, timeScale)`；因此机构注入的能量单帧位移 ≤9.5/6.5 → 2 子步。
- 每球每次研磨机构注能次数上界：蘑菇 24 + 弹射板 16 + 拨片 3 + 弹射洞 2 + 旋翼（不改向、仅 ×1.15 且逐帧被耗散）。

### 3.5 早期零膨胀定理（B3）

设 `S0` 为不含机构的同槽位盘面。机构带来的额外收益通道被逐条切断：

1. **连射/充能**：机构接触走 K4 的 `continue`，永不计分；且 `_mechAirtime=90` 帧内连普通钉也不计分 → `currentHits` 增量 ≤ S0。
2. **属性收集**：同上冻结 + 每球 `attrCollectCapPerBall=14` 硬上限 → 属性数增量 ≤ S0。
3. **同化/回响/布局特效**：在冻结窗口内同样跳过。
4. **资源乘区**：R1–5 `pinboardComboMult ≡ 1.0`；R4–5 起 spCharge→超频（02 T1 起生效）是本设计**唯一**早期收益。

因此 R3–R5 的击杀/回合增量在机制上只能来自「超频技能的 ×1.5」，其量级见 T9b 断言 ≤ +8%。若 MC 仍超 8%，备用旋钮：`mechAirtimeFrames` 90→150、`attrCollectCapPerBall` 14→10。

### 3.6 快进/借磨

`_workshopPlayback === 'skip'` 或 `timeScale > 1`：`phase_pinballStepHold` 直接以 `dwell` 弹出（跳过等待），落靶复位立即执行不检查净空。保证回放与跳过都不会因 `_mechHold` 卡住结算门（H5）。

---

## 4. 零卡死 / 零无限循环保证

### 4.1 停滞看门狗 `phase_pinballWatchdog(ball, timeScale)`

在收集循环中、`ball.update` 之前执行（`game_phase.js` L5031 前），跳过 `_mechHold`/`_catchState` 球。

```
240 帧内 maxY 增量 < 24 px：
  第 1 次 → _mechMuted = 120 帧（机构均失效）；vel = (±U(0,1.2), +3.5)
  同球第 2 次 → _noclipFrames = 30（K4 首行跳过钉碰撞）；vel = (0, +4)
lifeTime ≥ maxLifetimeFrames(1800)：有接球轨 → _beginBallCatchRoll；skip 回放 → active=false / 'finished'
```

`_mechAirtime` 期间的周期性上推**不会**重置窗口（窗口只由 `maxY` 创高触发，且 240 帧窗口覆盖 2.6 个机构冷却周期）；上限仍由寿命兜底。

### 4.2 终止性论证

1. 机构注能次数有限（§3.4），用完后仅剩被动物理（弹性 ≤0.89、阻力 0.99/帧、重力 0.30）→ 全局耗散。
2. 唯一非耗散源是既有粉钉（H1），其生成的乒乓由看门狗在 ≤ 240+120+30 帧内打破。
3. 扣留态硬上限：弹射洞 ≤60 帧、锁珠 ≤300 帧、单锁 ≤45 帧，释放不依赖输入。
4. 生球有限：同屏活球 ≤6、每次研磨额外生球 ≤3。
5. 绝对兜底：每球 1800 帧。故 `phase_gathering_attemptComplete` 必在有限帧内满足（H5）；机构不发充能球，`energyOrbs` 不随机构增长。

### 4.3 生球统一闸门 `phase_canSpawnBalls(n)`

```js
live = dropBalls.filter(b => !b._catchState).length;
return Math.max(0, Math.min(n, P.multiball.maxLiveBalls - live));
```

接入 `split` 槽（L5076）、`action:'split'`（L5092）、`mirror_clone`（L5106）、`rainbow_split`（L5118）与多球。额度 0 时：属性照常给（彩虹），原球恢复 `active=true` 继续下落（**绝不丢球**）。

### 4.4 时长预算（B8-③）

T1 除「≤1800 帧」外，新增体验口径：60 fps、`timeScale=1` 下 **`p95(单次研磨总时长) ≤ 12 s`、`p99 ≤ 20 s`**。超预算的处置顺序：①`maxLifetimeFrames` 1800→1200；②`bumper.kicksPerBall` 24→16；③`mechAirtimeFrames` 90→60。

### 4.5 机构不得增加任何「活跃球延寿」计数

机构不发充能球（否则 `energyOrbs` 会阻塞结算门 H5）；`_mechHold` 球不参与看门狗；每种机构对同一球的最大注能次数见 §3.4，超过后机构对该球完全退化为被动物理。

---

## 5. 资源产出（喂给技能与战斗）

### 5.1 账本 `game.pinballLedger`（每次研磨重置，**不存档**）

```js
{ v: 1, comboPoints: 0, chain: 0, chainTimer: 0, spCharge: 0, crystalBank: 0,
  jackpots: 0, multiballs: 0, hits: { bumper:0, sling:0, flipper:0, spinnerRevs:0, target:0, kickout:0, lock:0 },
  committed: false }
```

连击链：两次机构事件间隔 ≤45 帧 → `chain++`（≤10），否则清零；`comboPoints += 基础分 × (1 + 0.1×chain)`，倍率 ≤2.0。

### 5.2 事件产出表（spCharge 已按 B5 上调）

| 事件 | 基础连击分 | spCharge | 其它 |
|---|---|---|---|
| 蘑菇有效弹击 | 1 | 0.03 | — |
| 弹射板有效弹击 | 1 | 0.03 | — |
| 拨片上扫接触 | 2 | 0.04 | — |
| 旋翼每圈 | 0.5 | 0.015 | — |
| 落靶击倒 | 3 | 0.06 | — |
| 靶组全倒 | 12 | 0.20 | 点亮大奖槽 |
| 大奖入槽 | 20 | 0.30 | `pinball:jackpot`，每次研磨 ≤2 |
| 弹射洞进洞 | 6 | 0.12 | 灌注（§5.4） |
| 锁珠 | 4 | 0.06 | — |
| 多球开启 | 10 | 0.20 | `pinball:multiball` |

**单次研磨 `spCharge` 上限 1.4**（原 1.2，B5-①）。

**可算最小路径（B5-②）**

| 路径 | 计算 | 结果 |
|---|---|---|
| 落靶阵列单次研磨（2 组全倒 + 2 次大奖 + 4 靶击倒） | 0.40 + 0.60 + 0.24 | **1.24 → 1 枚超频（单次研磨）** |
| 三联蘑菇单次研磨（24 次弹击） | 24 × 0.03 = 0.72 | 银行累计 2 次 → 1 枚 |
| 电磁蘑菇单次研磨（典型 14 次） | 0.42 | 累计 3 次 → 1 枚 |
| 旋翼单次研磨（典型 18 圈） | 0.27 | 累计 4 次 → 1 枚 |

银行：`game.pinboardSpChargeBank`，上限 **2.0，跨研磨累计不清零**（02 R2 #199 已同口径）；转换由 02 的 `combat_beginRound` 执行（1.0 → 1 枚，无 0.6 抽头）。

### 5.3 提交 `phase_pinballCommitLedger(sessions)`

调用点：`phase_gathering_attemptComplete` 的 `pendingSessions.forEach` 之后（L4729 后）、`this.currentSession = null` 之前；`ledger.committed` 保证只提交一次。

| 输出 | 公式 | 上限 | 所有者 / 消费者 |
|---|---|---|---|
| `game.pinboardComboMult` | `1 + (cap(round) − 1) × (1 − e^(−comboPoints/80))`；`Number.isFinite` 失败回落 1 | cap：**R1–5 = 1.0（硬）**、R6–9 = 1.5、R10–19 = 2.0、R20–39 = 2.6、R40–59 = 3.2、R60+ = **4.0** | 01 写、01 持久化；03 的 `combat_beginRound()` 快照为 `pinboardResonanceSnapshot`；03 再 `min(U, cap(d))` |
| `game.pinboardSpChargeBank` | `+= min(ledger.spCharge, 1.4)`，封顶 2.0 | +1.4/研磨 | 02 消费 |
| `game.pinballCrystalBank` | `+= min(ledger.crystalBank, 2)`（整数） | +2/研磨 | **03 消费**：`combat_beginRound()` 调 `combat_addCrystalResonance(n,'pin')` 排空。01 **绝不**直接写 `game.crystalResonance`（B6） |
| `recipe.infusedRounds` | §5.4 | ≤2 条 × 2 发 | 03 消费 |
| 事件 `pinboard:ledger-committed` | `{ comboMult, spCharge, crystalBank, jackpots, multiballs, round }` | — | HUD / 真理之书统计 |

**`U_pin` 可达区间（供 03 的 B-1 表引用，B1）**

| 回合 | p50 | p95 | 硬 cap |
|---|---|---|---|
| R1–5 | 1.00 | 1.00 | 1.00 |
| R6 | 1.07 | 1.11 | 1.50 |
| R15 | 1.31 | 1.45 | 2.00 |
| R30 | 1.85 | 1.95 | 2.60 |
| R60 | 2.80 | 3.05 | 3.20 |
| R100 | 3.55 | 3.75 | 4.00 |

> 01 只承诺「`U_pin` 落在该区间」；把这些值相乘得到多少 `roundDamage` 属 03 职责。**本稿不再出现任何 >4.0 的钉盘倍率。**

### 5.4 灌注子弹 `infusedRounds`

- 会话工厂（L2038）加 `infusions: []`。
- 进洞时统计 `session.collected` 中元素（`cryo`/`pyro`/`lightning`/`venom`/`wind`/`echo`，排除 `source==='rune_slot'`）等级和最高的元素，写入 `{ element, level: min(3, 1+floor(stack/3)), shots: 2, source:'kickout' }`；每会话 ≤2 条；无元素时改记 `crystalBank +1`。
- 结算时（L4716 后）：`recipe.infusedRounds = session.infusions.slice(0,2).map(x=>({...x}))`（可序列化，随 `ammoQueue` 现有链路存档）。
- 消费：03 的 `combat_applyProjectileInfusion(projectile, enemy)`（03 文档 L245）——命中时叠 `level` 层元素，并以反应 id **`infusion_<element>`** 计入 `enemy._rxnEscalation` **至多 1 步/敌人/回合**；**灌注本身不产生独立伤害事件**（B5-④）。

### 5.5 防滚雪球清单

1. 机构不碰 `currentHits`/`totalHits`/`multicast`/`collected`（K4 `continue` + `_mechAirtime` 冻结）。
2. `pinboardComboMult` 每次研磨重置、R1–5 硬 1.0、分档封顶、指数饱和。
3. 额外球：`payoutMuted`（全收益槽失效）、属性 ≤2/球、每次研磨 ≤3 颗。
4. 灌注 ≤2 条/珠 × 2 发、等级 ≤3。
5. spCharge ≤1.4/研磨（银行 2.0）、crystalBank ≤2/研磨（03 再限）、大奖 ≤2/研磨。

### 5.6 与 02/03 的数值对齐（B1/R2-C）

- 层键：**`pin`/`cat`/`rxn`/`vuln`/`od`**（03 为 SSOT）。01 只产出 `pin` 的原始值 `pinboardComboMult`。
- 03 的 cap 表为本稿的硬约束：R10 cap 1.18、R15 1.45、R30 2.26、R60 3.63（#201 R2-C）。本稿 `U_pin` 在 R10–19 不超过 2.0 raw，经 03 `min(U,cap)` 后 ≤1.18–1.45，**乘区兑现但不会虚高**。
- 连击芯片显示 `combat_getEffectiveLayerMult('pin')`（R2-C），即夹取后的有效值；R1–5 不显示倍率。

---

## 6. `CONFIG.pinball` 常量（单一来源）

```js
pinball: {
  hardSpeedCap: 14.5, mechMaxSpeed: 9.5, substepPx: 6.5, substepMax: 4,
  mechAirtimeFrames: 90, attrCollectCapPerBall: 14,
  bumper:   { radius: 9, kick: 4.2, minOut: 3.5, retriggerFrames: 10, kicksPerBall: 24 },
  sling:    { kick: 3.6, activeFaceDot: 0.5, retriggerFrames: 12, kicksPerBall: 16 },
  flipper:  { length: 30, thickness: 8, restDeg: 30, upDeg: -25, upFrames: 8, holdFrames: 6,
              downFrames: 10, cooldown: 30, sensorH: 22, usesPerBall: 3, surfaceGain: 1.6 },
  spinner:  { boost: 1.15, revGain: 0.35, decay: 0.96, maxRevsPerPass: 6, passCooldown: 20 },
  dropTarget: { radius: 5, resetDelay: 90, raiseClearance: 2, raiseDeferMax: 60, completionsPerGathering: 2 },
  jackpot:  { windowFrames: 300 },
  kickout:  { dwell: 36, maxDwell: 60, ejectSpeed: 9.0, cooldown: 45, chargesPerSession: 2, escapeSpeed: 4 },
  lock:     { capacity: 2, maxHoldFrames: 300, soloHoldFrames: 45, releaseStagger: 8, releaseVx: 2.5, releaseVy: 1.5 },
  multiball:{ maxLiveBalls: 6, maxExtraSpawnsPerGathering: 3, extraAttrCap: 2 },
  watchdog: { windowFrames: 240, minProgressPx: 24, muteFrames: 120, escapeVy: 3.5, escapeVxMax: 1.2,
              noclipFrames: 30, maxLifetimeFrames: 1800, budgetP95Ms: 12000, budgetP99Ms: 20000 },
  ledger:   { comboK: 80, chainWindow: 45, chainMax: 10, chainStep: 0.1,
              spChargePerGatherCap: 1.4, spChargeBankCap: 2.0, crystalBankPerGatherCap: 2,
              comboCapByRound: [[1,1.0],[6,1.5],[10,2.0],[20,2.6],[40,3.2],[60,4.0]] },
}
```

---

## 7. 实施改动计划（文件 / 符号）

### 7.1 `src/pinboard_modules.js`

- 新增 5（P0）/ +3（P1）`MODULE_DEFS.*`，复用 `makePegAt`/`makeBarrierAt`/`new SpecialSlot`；新增 `makeMechPeg(ox,oy,w,h,px,py,kind,r)`（设 `type:'mech'`、`peg.mech`、`radius=r`）。
- 每定义加 `mech:true`、`summary`（≤18 字）、可选 `tier:'P0'|'P1'`。
- `enforceCirclePegSpacing`/`hasNearbyPeg`：最小中心距改 `a.radius+b.radius+2*MAX_MARBLE_RADIUS+BUFFER`（4 px 钉仍 23.8，既有布局不变）。
- `initializeStarterPinboard`：候选过滤 `peg.type==='mech' || peg.shape==='barrier'`。
- `applyModulePegStates`：`type==='mech'` 的钉**不写** `pegStates`；`pinboard_geometry.js` 的 `remapSavedPegStates`/`changeSavedModuleShape` 同步跳过（防止换形状把机构迁成可收集钉）。
- `createModuleInstance` seed 支持 `mechState`；`normalizeModuleEntry` 校验 `mechState={v:1, dropTargets:[0|1×3], bankCompletions:int≥0}`，非法回退默认。
- 10 个退役件加 `retired:true`（§2.4）。
- `MODULE_EXIT_LABEL` 增 `kickout:'弹射洞'`、`lock:'锁珠'`、`spinner:'旋翼'`、`jackpot:'大奖'`、`flip:'拨片'`。

### 7.2 `src/entities.js`

- `DropBall` 构造器：`this.angularVel = 0`（H3）；`_mechHold=null`、`_mechCd=new Map()`、`_mechUses={}`、`_mechAirtime=0`、`_mechMuted=0`、`_noclipFrames=0`、`isMultiballExtra=false`、`payoutMuted=false`、`_extraCollected=0`。
- 实现 K1–K4 与**子步进碰撞**（§3.2）。属性收集处（L3642 前）加 `if (this._extraCollected >= (this.isMultiballExtra ? 2 : P.attrCollectCapPerBall)) return null;`。
- 抽 `isCollectiblePegType(t) = t!=='normal' && t!=='pink' && t!=='mech'`，替换 L3425/L3473/L3495/L3525/L3549/L3558/L3574；L3417 改 `peg.type!=='pink' && peg.type!=='mech'`；L2624 饱和计数排除 `'mech'`（第二道防线）。
- `SpecialSlot`：`options.tickOwner`；`draw()` 在 `tickOwner==='pinball'` 时**不**调 `update(1)`（H4）；新增 4 种机构槽的绘制分支。
- `Peg.draw`：`type==='mech'` 分派 `drawMechPeg(ctx, kind, state)`；`getColor` 返回黄铜色；`audio.playHit('mech')` → bump 音。

### 7.3 新文件 `src/pinball_mechanisms.js`（mixin，前缀 `phase_pinball*`）

`phase_pinballResetRuntime`、`phase_pinballTick`、`phase_pinballStepHold`、`phase_pinballOnSlot`、`phase_pinballOnMechContact`、`phase_pinballWatchdog`、`phase_canSpawnBalls`、`phase_pinballReleaseLocks`、`phase_pinballAward`、`phase_pinballCommitLedger`、`render_pinballComboChip`。运行态挂 `game._pinballRuntime`（`locks`/`flippers`/`spinners`/`targets`/`jackpotSlots`/`extraSpawns`/`fxBudget`），**不存档**。

### 7.4 `src/game_phase.js`

- 研磨开始（`gatheringSessions = []` 的 L926 / L2104）调 `phase_pinballResetRuntime()` 并 `this.pinboardComboMult = 1`。
- 收集循环：每帧一次 `phase_pinballTick(timeScale)`；每球 `phase_pinballWatchdog(ball)`（`ball.update` 前）。
- 生球路径接 `phase_canSpawnBalls`；结算写 `recipe.infusedRounds` 并 `phase_pinballCommitLedger`；会话工厂加 `infusions: []`。
- 随机特殊槽撒点（L1100/L1121/L1692-1729）避开机构构件（排除半径 = 构件半径 + 20 px）。

### 7.5 `src/data/stage_shop_catalog.js`

- `makePinboardModuleItem` 摘要优先取 `mod.summary`；`buyableModules` 过滤 `!m.retired`；`openPinboardPack` 的 `pool` 同样过滤。
- `takeRandom` 改接 `game.runRng`（缺失回退 `Math.random`）→ 货架可复现（W-2）。
- `moduleIds` 改写（机构占位，且 **R1–5 只放非机构 `baffle` + 一个 teaser**）：

| 档位 | 回合 | moduleIds |
|---|---|---|
| act1_early | R1–5 | `baffle`, `pop_bumper_module` |
| act1_mid | R6–12 | `pop_bumper_module`, `slingshot_left_module`, `slingshot_right_module`, `spinner_gate_module`, `kickout_infusion_module`, `wheel_module` |
| act1_late | R13–20 | `drop_target_bank_module`, `kickout_infusion_module`, `alchemy_flipper_left_module`, `alchemy_flipper_right_module`, `fixed_slot`, `pinwheel_capacitor_module` |
| act2 | R21–40 | `triple_bumper_module`, `drop_target_bank_module`, `magnet_lock_module`, `turbine_loop_module`, `kickout_infusion_module` |
| act3 | R41–60 | `triple_bumper_module`, `magnet_lock_module`, `drop_target_bank_module`, `launcher_gate_module`, `double_wheel_module` |
| act4 / act5 | R61+ | `triple_bumper_module`, `magnet_lock_module`, `drop_target_bank_module`, `turbine_loop_module`, `twin_wheel_bridge_module` |

价格：24 / 26 / 30 / 42 / 46 / 52 / 60 / 64，对齐现有模块 20/35/55 与布局 24–46 档，不改碎片经济。R3 首访免费补给给 12 碎片（`runShopStarterBoostFragments`），`pop_bumper_module` 定价 24 → **R3–4 可负担**（B3 可买性）。

---

## 8. 验收

### 8.1 新增测试

| ID | 断言 | 方法 |
|---|---|---|
| **T1 卡死/隧穿模糊** | 8 模块 × 2,000 种子 × 随机倾台：每球 ≤1800 帧入接球轨；位置/速度全程 `Number.isFinite`；**任何帧单子步位移 ≤6.5 px**；`p95(研磨时长) ≤12 s`、`p99 ≤20 s`；`comboMult` 落在 §5.3 区间 | 无头 `DropBall` + mock game（种子随机） |
| **T2 乒乓最坏** | 三联蘑菇中间 0 初速 + `kicksPerBall=∞` 压力：看门狗 ≤390 帧脱困 | 同上 |
| **T3 扣留超时** | 单球锁珠 ≤45 帧释放；双会话 ≤300 帧；之后 `attemptComplete` 被调用且 `ammoQueue` 增加；skip 回放时 `_mechHold` 立即释放 | 同上 |
| **T4 生球上限 + 额外球静默** | 强制叠加分裂/回响/镜像/彩虹/多球：任意帧活球 ≤6、每次研磨额外生球 ≤3；额度 0 时原球继续存在（不丢球）；**含 3 颗额外球的研磨 SP/连射/灌注增量 = 0**，属性增量 ≤6 | 同上 |
| **T5 账本边界** | 1e4 随机事件序列：`comboMult ∈ [1, cap(round)]`、`spCharge ≤1.4`、`crystalBank ≤2`、`jackpot ≤2`、全 `Number.isFinite` | 纯函数 |
| **T6 存档** | `mechState` 往返一致；落靶进度跨回合恢复；`pinballLedger`/`_pinballRuntime` 不出现在 `sys_saveRunState` 产物；`pinboardComboMult`/`pinboardSpChargeBank`/`pinballCrystalBank` 在构造/重置/读档/商店四处基线一致；**`_mechHold` 或落靶复位待执行时 `sys_getRunSavePoint()` 返回 null**；真 JSON 全链路（研磨中/战斗/敌方回合/熔炉） | `validate_v154_save_roundtrip.mjs`（真 `sys_saveRunState`→JSON→`sys_loadRunState`） |
| **T7 确定性** | 同种子 + 同倾台 → 账本与球终点逐位一致（借磨回放） | 双跑比较 |
| **T8 商店 / 几何 / 不变量** | 各阶段 1,000 次货架只出非退役且存在于 `MODULE_DEFS` 的 id；卡包每档非空；§2.3 净通道在 390×844 与 375×667 全部 ≥15.8；**8 模块逐构件「间隙 ∈ {0} ∪ [15.8, ∞)」** | 静态 + `calcModuleSlotRect` 计算 |
| **T8b 既有回归** | `validate_pinboard_mechanisms.mjs`（4 展示件 + epic 卡包）、`validate_pinboard_collection.mjs`、`validate_pinboard_geometry.mjs` 全绿 | 现成 |
| **T9 早期零膨胀** | R1 起始盘：`pinboardComboMult===1`、`spCharge===0`、`crystalBank===0`；R3–5 装满机构：`comboMult===1` | 集成 |
| **T9b 早期 MC（B3）** | R3–5「装满机构 vs 起始盘」10,000 球：`E[currentHits]`、连射发数、属性收集数增幅 **≤ +8%** | 种子化 MC |
| **T10 机构隔离** | 机构接触后 `session.currentHits`/`totalHits`/`collected` 不变、`energyOrbs` 不增、`_mechAirtime=90` | 单元 |
| **T11 移动端（WebKit）** | Playwright **WebKit** 390×844 `hasTouch`，**13 屏**（含：研磨含新机构、研磨含扣留中、研磨多球、战斗遥测+格挡、T2/T3 技能坞满态）：新增元素 `getBoundingClientRect` 零重叠、可读文本 ≥12 px、机构视觉盒 ≥16 px、`console.error=0`、`pageerror=0`、`scrollHeight ≤ clientHeight` | 真机口径，禁 `page.evaluate` 作弊 |
| **T12 真实管线 e2e（B13）** | 真实 `Game` 构造 + 真实 `phase_gathering_initPachinko_v2` 跑完整研磨（含弹射洞扣留与多球）：`phase_gathering_attemptComplete` 被真实调用、`ammoQueue` 增加、真实 `recipe.infusedRounds` 落地、无 `_mechHold` 残留、`game.roundDamage` 在注入 01 上限后由 03 各层乘法自洽 | `validate_v154_pinball_e2e.mjs` |

### 8.2 与 03 的联合 MC（本稿提供上游分布）

01 向 03 的 MC 提供 `U_pin` 的**离散分布**（R 分档的 p50/p95），03 负责输出 `roundDamage` 分位。01 承诺：`U_pin(R) ≤ 表值`，且 R1–5 ≡1.0。

---

## 9. 移动端 390×844 视觉与触控规范

### 9.1 触控：研磨期零新增热区

- 拨片**自动触发**（传感区驱动）；既有输入（拖拽倾台 `isTiltingGrip`、工坊瞄准 `isWorkshopAiming`、PC 悬停倾斜，`game_system.js` L4162-4197）全部不变。
- 借磨回放只记录倾台轨迹（`workshop_regrind_runtime.js` L511-565）；自动拨片完全由物理决定 → 回放一致；手动拨片需扩 `trace.flips[]`，**不在本版**。
- 编辑器单格约 68.8×150 px > 44 pt，沿用既有热区。

### 9.2 调色板（B11-②，避让 02/03 已占色）

机构 = **黄铜 `#b8863b`（体）+ 紫 `#a855f7`（激活）+ 暗铁 `#2a2233`（底）+ 金白 `#fff7d6`（仅大奖）**。明确**禁用**：`#67e8f9`（03 瞄准线/冰）、`#facc15`/`#fbbf24`（雷/02 超频）、`#f0abfc`/`#e879f9`（03 敌弹洋红）、`#f59e0b`（03 孢塔，与黄铜近似 → 已改黄铜 `#b8863b` 并加暗铁描边区分）。形状编码与 03 一致：机构是**实心圆帽/梯形条**，敌弹是**菱形/三角**，绝不靠色相区分。

| 机构 | 静止 | 激活反馈（≤8 帧） | 最小视觉尺寸 |
|---|---|---|---|
| 电磁蘑菇 | 黄铜帽 + 暗铁裙边 + 紫线圈 | 裙边紫环外扩、帽 scale 1.25→1 | 帽 18 px，裙 22 px |
| 弹射板 | 黄铜三角框，主动面橡胶高光 | 橡胶条紫闪 + 2 px 外推 | 长 ≥38 px、厚 8.6 px |
| 旋翼 | 30×4 px 叶片按 cos θ 投影 | 高 ω 时 3 层残影 | 叶宽 30 px |
| 拨片 | 锥形黄铜条 + 10 px 枢轴帽 | 上扫紫拖尾 | 30×8 px |
| 落靶 | 12×7 px 黄铜靶牌 + 暗灯 | 倒下缩至 2 px + 紫灯；顶部 3 颗 4 px 进度灯 | 靶牌 12 px |
| 大奖槽 | 隐藏 | 金白呼吸光带 + 2 px 倒计时细条 | 带长 ≥32 px |
| 弹射洞 | 18 px 暗洞 + 符文环 | 扣留期球体发元素色光 + 3 粒汇聚光点；弹出短光束 | 外环 24 px |
| 磁锁 | 20 px 马蹄磁铁 + 2 颗容量灯 | 被锁球电弧；释放时棋盘边框紫脉冲 12 帧（不做全屏闪） | 20 px |

### 9.3 研磨屏 390×844 像素槽位图（B11-①）

全部由 `CONFIG.gameplay`（`moduleAreaTopY=60`、`moduleAreaSideMargin=23`、`moduleCols=5`、`moduleRows=3`）与 `calcModuleSlotRect` 推导，**无孤立魔法倍率**（铁律 8）。

| 元素 | x | y | w | h | 推导 |
|---|---|---|---|---|---|
| 顶栏（既有） | 0 | 0 | 390 | 60 | `moduleAreaTopY` |
| **连击芯片** | 390−23−104 = **263** | **38** | **104** | **14** | 右对齐 `moduleAreaSideMargin`，垂直居中于顶栏下沿上方 8 px；**仅当盘面存在机构时绘制** |
| **spCharge 细条** | 263 | 54 | **104** | **3** | 芯片下沿 +2 px |
| 模块网格 | 23 | 60 | 344 | 450 | `calcModuleSlotRect` |
| 单格 | — | — | 68.8 | 150 | `(390−46)/5`、`(H−140−8)/3` |
| 机构标签（可选） | 格内 x+2 | 格内 y+h−13 | ≤64 | 12 | 仅编辑器显示，运行时不画 |
| 接球轨（既有） | 23 | `catcherLayout.railTopY` | 344 | 96 | `render_getGatheringCatcherLayout()` |

横向占用：0–262（顶栏既有 HUD）与 263–367（芯片）**零重叠**；芯片与网格不重叠（y 38–57 < 60）。机构组件、特殊槽连击芯片三者零重叠由 T11 的 `getBoundingClientRect` 断言。

### 9.4 降噪

- **浮字节流**：全盘每 20 帧 ≤1 条机构浮字；仅大奖/多球/灌注三类出字，字号 ≥12 px（画布逻辑像素）；普通弹击只出光效。
- **爆闪预算**：`spawn_createSlotBurst` 强度 0.6，全盘 ≤6 次/秒；超出只做钉体缩放。阴影/光晕仍受 `CONFIG.performance` 门控。
- **连击芯片文案**：R6+ 显示 `连击 ×{combat_getEffectiveLayerMult('pin')}`（R2-C 修订），R1–5 显示 `连击 {n}` 不带倍率；12 px 粗体，最小宽 104 px 保证 `×3.63` 不截断。
- **商店卡**：用 `summary`（≤18 字）：电磁蘑菇「撞击弹射·累积连击」、炼金弹射洞「扣留灌注·下发元素弹」、落靶阵列「三靶聚能·开启大奖」、磁力锁珠「锁二放三·多球狂欢」。沿用现有 `pinboard_module` 卡样式，不新增 CSS 结构 → 不触碰铁律 1–6。
- **旧件门控**（铁律 7/9）：退役件只从商店与卡包入口移除，渲染/摆放保留，无旧新双轨叠画。

---

## 10. 事件总表（B9-g）

| 事件 | 发布者 | 监听者 | payload |
|---|---|---|---|
| `pinboard:jackpot` | 01 `phase_pinballAward` | 02（+1 超频，计入每回合上限）、HUD | `{ moduleUid, slotIdx, round, n }` |
| `pinboard:multiball` | 01 | 02（可选）、HUD | `{ extra, round, moduleUid }` |
| `pinboard:ledger-committed` | 01 `phase_pinballCommitLedger` | 真理之书统计、HUD | `{ comboMult, spCharge, crystalBank, jackpots, multiballs, round }` |
| `pinboard:starter-seeded` | 既有 | — | 不变 |
| `combat:damage-layer` | 03 | HUD | 不变 |

接口归属：
- `combat_getEffectiveLayerMult(layerKey, opts)` — 03 实现；01 只读 `'pin'`（连击芯片，R2-C）。
- `combat_applyProjectileInfusion(projectile, enemy)` — 03 实现（L245）；01 只产 `recipe.infusedRounds`。
- `combat_addCrystalResonance(n, source)` — 03 实现；01 只产 `game.pinballCrystalBank`。
- `module.precharge()` — **不提供**（B9-h，P2 已删）。
- `pinboardResonanceSnapshot` — 唯一写入点 03 的 `combat_beginRound()`；01 只维护 `pinboardComboMult` 并持久化。

---

## 11. 持久化（B10）

### 11.1 01 负责的字段

| 字段 | 所有者 | 构造默认 | 重置 | 读档 | 存档点 |
|---|---|---|---|---|---|
| `currentModuleLayout[i].mechState` | 01 | `{v:1,dropTargets:[0,0,0],bankCompletions:0}` | 不重置（跨回合保留进度） | 校验失败回退默认 | 任意 |
| `game.pinboardComboMult` | 01 | 1.0 | 每次研磨开始置 1.0；研磨结束提交 | 缺失/非有限 → 1.0 | `gathering_idle` |
| `game.pinballCrystalBank` | 01 | 0 | 03 `combat_beginRound` 排空后置 0 | 缺失 → 0 | 任意 |
| `game.pinboardSpChargeBank` | 02 | 0 | 02 定义 | 缺失 → 0 | 任意 |
| `game._pinballRuntime` | 01（瞬态） | 空 | 每次研磨重置 | **不存** | — |
| `game.pinballLedger` | 01（瞬态） | 空 | 每次研磨重置 | **不存** | — |

### 11.2 存档点门禁

`_sys_hasRunSaveBlockers()` 增补（`game_system.js`）：
```js
if ((this.dropBalls||[]).some(b => b && b._mechHold)) return true;
if ((this._pinballRuntime?.targets||[]).some(t => t && t.pendingRaise)) return true;
```
保证 `sys_getRunSavePoint()` 在扣留/复位中返回 `null`（不产生「读档丢球 = 免费闪避」）。

---

## 12. 风险与开放项

| ID | 风险 | 处置 |
|---|---|---|
| R1 | 既有发射器 13–14.5 高速（H8） | 子步进已覆盖（§3.2）；T1 断言单子步 ≤6.5 px |
| R2 | `timeScale > 1` 快进 | 子步进按 `|v|·ts` 计算步数（上限 4）；机构出速按 `/max(1,ts)`；扣留态直接弹出 |
| R3 | 机构收益与战斗乘区叠乘 | `pinboardComboMult` ≤4.0、R1–5 ≡1.0；03 再 `min(U,cap(d))` |
| R4 | 磁锁单弹珠回合价值低（P1） | 单锁 45 帧后带 1 颗额外球释放，保证正反馈 |
| R5 | 子步进性能（最多 4× 钉循环） | 仅在高速帧触发；钉数 >220 时上限 2 子步；`@perf-impact` 标注 |
| R6 | 退休 10 件削弱货架（W-1） | 仅「不上架」；T8 逐档非空 + T8b 既有回归 |
| R7 | R3–5 机构仅靠超频兑现价值（B3） | 定价 24 + R3 免费 12 碎片；R6 起乘区放开；T9b 量化 ≤+8% |
