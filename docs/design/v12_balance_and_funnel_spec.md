# Echo Alchemist V2 — Ver 12.0 数值平衡、概率漏斗与防爆软上限设计规格

> **Status**: `Verified / Active`（Ver 12.0 基线 · 2026-12-07）
> **Owner**: `balance-architect`
> **Single Source of Truth**: [`src/config.js`](../../src/config.js) (`CONFIG.balance.v12Funnel`) · [`src/combat/damage_calc.js`](../../src/combat/damage_calc.js)
> **Verification Suite**: [`tests/sim_v12_balance.mjs`](../../tests/sim_v12_balance.mjs)（250 局 × 20 回合 × 4 路线蒙特卡洛验算全绿）

---

## 1. 设计目标与总纲

Ver 12.0 围绕标准 20 回合局，确立四条核心数值纪律：

1. **开局克制且清晰**：40 球物理摇奖舱以普通白珠为主（R1 占 77.5%），仅混入极少量弹性/增伤珠与 1 颗封印奇迹金珠（2.5%）；开局钉盘仅保留 2–3 颗弹性钉 + 1–2 颗增伤钉，严禁 R1 白送穿透/散射/元素或底部激光/爆破高阶槽。
2. **属性来源平滑过渡**：前期靠稀缺抽珠与偶发 2.5% 奇迹破局，中后期通过「珍贵低概率同化（8%–11%、单球最多同化 1 颗）+ 符文定向灌注」经营钉盘，使钉盘经营产出占比由 R1 的 `3.0%` 平滑爬升至 R15–R20 的 `75%–82%`。
3. **防中后期百倍数值爆炸**：对基础伤害、弹射衰减、多维连乘（`连射 × 散射 × (弹射+穿透)`）、五大元素（火/冰/电/毒/激光）及倍率熔炉二/三阶合成全面引入 $C^1$ 连续平滑递减（Soft-Cap），既保持每次强化的正向爽感，又杜绝 R5–R15 伤害直接百倍崩坏。
4. **敌人血量与慢动作门槛严格对齐**：R1 普敌校准至 5 HP（杜绝 1–3 血纸片怪与早期刮痧），同步设定大额慢动作绝对伤害下限（`>= 12`）、目标血量下限（`maxHp >= 10`）与 `>= 2.2s` 冷却。

---

## 2. Ver 11.1 现行数值膨胀源深度审计

| 编号 | 现行膨胀源 / 失真点 | 源码位置 | 量化后果 | Ver 12.0 修复方案 |
|---|---|---|---|---|
| **A1** | 摇奖 40 球对已解锁池**均匀取模分配** | `src/ui/gacha_ceremony.js:122` (`unlockedList[i % len]`) | R1 白珠仅 32.5%；解锁 3 个属性后白珠跌至 15%，每轮满手元素珠 | 引入 `v12Funnel.gachaChamber` 分类配额与白珠保底曲线 |
| **A2** | 开局钉盘 20% 概率刷属性钉 + 白送 `pierce`；底部奖励槽无回合门控 | `src/pinboard_modules.js:30-35`, `src/game_phase.js:341-401` | R1 开局即有 9–12 颗属性钉（含穿透），R1 即可撞进激光/爆破底槽 | 引入 `starterPinboard`（2–3 弹 / 1–2 伤 / 0 穿散元素）与 `bottomRewardGates`（R4/R5/R6+ 延后解锁） |
| **A3** | 同化无单球次数上限与回合衰减 | `src/entities.js:2406-2438`, `src/config.js:1106-1115` | 配合 2× 遗物增幅单球可连同化 3–5 颗白钉，R4 全盘变色失控 | 概率收敛至 `8%–11%`，`maxPerBallDrop=1`、`maxPerRound=2`、`perRoundDecayFactor=0.60` + 盘面饱和衰减 |
| **A4** | **闪电链保持系数无上限缺陷** + 100 跳上限 | `src/combat/damage_calc.js:333,397` (`0.45 + 0.05 * level`) | 闪电 `level >= 11` 且无词条时 `decayFactor >= 1.0`，单链最多 100 跳造成**指数爆炸** | `calcLightningChainDecay` 对层数取对数软上限，严格封顶基础 `<=0.82` / 含词条共鸣 `<=0.88`，上限 `16` 跳 |
| **A5** | 火焰附加伤呈二次方增长，冰霜易伤无上限 | `src/combat_system.js:4540`, `src/combat/damage_calc.js:488` | 火伤 `pyro * temp / 200` 随 `pyro² × hits` 二次方膨胀；绝对零度叠层易伤无顶 | `calcEffectivePyroBurnDamage` 对层数与温度双软上限；绝对零度采用双曲软上限（膝点 60%、渐近 150%） |
| **A6** | 倍率熔炉叠层 + 弹射无衰减 + 四维连乘无压缩 | `src/plinko_fusion.js:359-363`, `src/combat_system.js:3843` | 高叠层弹单发期望可达 `32,440`（`289.6×` R15 敌血），瞬间蒸发全场 | `calcV12HitDamage` + `calcShotSynergyDampener` + `calcBounceDamageMultiplier` + `calcPlinkoFusionDampenedGain` |
| **A7** | R1 普敌被压至 3 HP（副怪低至 1–2 HP）且慢动作无低血门控 | `src/config.js:585`, `src/combat/damage_calc.js:158` | R1 纸片怪被打 2–3 血即可触发或逼近慢动作，后期 R20 Boss 却高达 12 回合刮痧 | R1–R8 曲线升为 `5/8/12/17/23/29/36/44`、`hpExponent=1.055`、`bigBossMult=8.5`；慢动作设 `>=12` 伤与 `maxHp>=10` 硬门 |

---

## 3. 核心配置契约（`CONFIG.balance.v12Funnel`）

### 3.1 摇奖 40 球物理漏斗（`gachaChamber`）

| 阶段 / 解锁状态 | 总球数 | 白珠 (`white`) | 弹性 (`bounce`) | 增伤 (`damage`) | 稀缺核心 (`pierce/scatter/pyro/cryo/lightning/venom`) | 高阶特殊 (`laser/explosive/echo/...`) | 封印奇迹金珠 (`miracle`) |
|---|---:|---:|---:|---:|---:|---:|---:|
| **R1 初始池** | 40 | **31 (77.5%)** | 5 | 3 | 0 | 0 | **1 (2.5%)** |
| **R6（解锁 4 类）** | 40 | **28 (70.0%)** | 4 | 3 | 每类 1（合计 ≤4） | 每类 ≤1（全舱 ≤1） | **1 (2.5%)** |
| **R10（中后期）** | 40 | **≥22 (≥55%)** | 4 | 3 | R8+ 每类 ≤2（合计 ≤8） | 每类 ≤1（全舱 ≤2） | **1 (2.5%)** |
| **R16（全解锁）** | 40 | **23 (57.5%，保底 ≥20)** | 4 | 2 | 每类 ≤2（合计 ≤8） | 每类 ≤1（全舱 ≤3） | 0（全部已解锁） |

### 3.2 初期钉盘稀缺与底部高阶槽延后解锁（`starterPinboard` & `bottomRewardGates`）

- **初始钉盘（R1）**：
  - 保底 `2` 颗弹性钉 + `1` 颗增伤钉；
  - 绝对上限 `bounce <= 3`、`damage <= 2`、`pierce = 0`、`scatter = 0`、`elemental = 0`；
  - 其余全部为普通白钉（约 90%–93% 白钉）。
- **底部高阶奖励槽与特殊槽回合门槛**：
  - 底部奖励区总解锁：`minZoneRound = 4`（R1–R3 出现率 `0`）；分类型：`explosive: R4`、`overcharge: R5`、`laser: R6`。
  - 特殊槽（`SpecialSlot`）：`multicast: R1`（R1–R2 仅保留最基础连射槽）、`recall: R3`、`split: R4`、`wheel: R5`、`giant: R5`。

### 3.3 稀缺同化机制（`assimilation` & `CONFIG.gameplay.assimilationChance`）

- 基础概率区间 **8%–11%**：`bounce: 0.11`、`damage/cryo/pyro: 0.10`、`lightning/venom: 0.09`、`pierce/scatter/echo/overcharge: 0.08`。
- **硬限制**：单球单次下落上限 `maxPerBallDrop = 1`；单回合自然同化上限 `maxPerRound = 2`（符文定向灌注不计入此上限）。
- **衰减公式**：
  $$p_{\text{eff}} = \min\Big(0.22,\; p_{\text{base}} \cdot M_{\text{relic}} \cdot 0.60^{k_{\text{round}}} \cdot M_{\text{sat}}\Big)$$
  其中 $M_{\text{relic}} = 1.5$（持有对应属性倾向遗物时），当盘面非白钉占比超过 `35%` 时饱和系数 $M_{\text{sat}}$ 平滑衰减至最低 `0.35`。
- 禁止白珠、激光珠、爆破珠、七彩珠、套娃珠同化普通白钉。

### 3.4 防数值爆炸软上限与递减公式（`softCaps` + `src/combat/damage_calc.js`）

所有软上限均采用 $C^1$ 连续函数，在膝点（`knee`）之前 **100% 原值无损**，确保前期手感和基础数值直观清晰：

1. **对数软上限**：
   $$\text{softCapLog}(x, k, s) = \begin{cases} x, & x \le k \\ k + s \cdot \ln\left(1 + \frac{x - k}{s}\right), & x > k \end{cases}$$
2. **双曲渐近软上限**：
   $$\text{softCapHyperbolic}(x, k, C) = \begin{cases} x, & x \le k \\ k + (C - k)\frac{x - k}{(x - k) + (C - k)}, & x > k \end{cases}$$
3. **分维度参数表**：
   - **基础单次伤害** (`calcEffectiveBaseDamage`)：`knee = 12, scale = 16`（12 伤以内无衰减；30 伤 → 24.1；60 伤 → 34.2）。
   - **弹射逐次衰减** (`calcBounceDamageMultiplier`)：前 `2` 次弹射 100%，第 3 次起每次保留 `86%`（衰减 `14%`），保底 `35%`（可被弹射共鸣减免衰减率）。
   - **四维连乘防爆** (`calcShotSynergyDampener`)：严格遵循 `multicast = 额外连射次数`（单发为 `0`，总发数为 `1 + multicast`），先分别对 `multicast(k=2,s=2.5)`、`scatter(k=3,s=4.0)`、`bounce(k=3,s=4.0)`、`pierce(k=2,s=3.0)` 柔化，再对总连乘体积应用 `softCapLog(softVolume, 10.0, 12.0)`，输出 `shotDamageScale ∈ [0.18, 1.0]`。
   - **元素软上限**：
     - 火焰 (`calcEffectivePyroBurnDamage`)：层数 `(6, 8)` + 温度 `(220, 260)` 双软上限；
     - 冰霜 (`combat_runeword_absoluteZero_calcAmp`)：层数 `(6, 8)`，绝对零度冻结易伤双曲软上限 `(0.60, 1.50)`；
     - 闪电 (`calcLightningChainDecay`)：层数 `(5, 6)`，保持率封顶 `0.82`（含词条共鸣 `0.88`），最大跳跃 `16`；
     - 剧毒 (`venom`)：单次施加层数软上限 `(6, 8)`，回合结算沿用 `linearStacks=30, overflowSqrtScale=6`；
     - 激光 (`calcLaserContinuousTickScale`)：层数 `(4, 5)`，最大折射 `14`，持续高频脉冲按 `1 + softCapLog(multicast, 2, 2.5)` 分配单跳缩放系数。
   - **倍率熔炉高阶递减** (`calcPlinkoFusionDampenedGain`)：T1 保留 `100%`、T2 保留 `85%`、T3 保留 `70%`；主弹该属性已有层数超过 `6`（伤害超过 `10`）时，每多 1 层增益效率按 `1 / (1 + 0.08 * excess)` 衰减（保底 `45%`），单次单属性净增益封顶 `8`。

### 3.5 R1–R20 敌人血量与慢动作门槛（`slowMotion`）

- **敌人基准曲线**：`enemyBaseHp = 6`、`enemyHpPerRound = 4`、`hpExponent = 1.055`，前 8 回合上限 `openingEnemyHpCaps = { 1:5, 2:8, 3:12, 4:17, 5:23, 6:29, 7:36, 8:44 }`。
- **Boss 血量公式**：`miniBossMult = 6.5`、`bigBossMult = 8.5`、`templateWeight = 0.25`、`dynamicWeight = 0.75`、`miniBossKillRounds = 2.5`、`bigBossKillRounds = 3.5`、`floorMultiplier = 0.48`。
- **慢动作严格门槛** (`evaluateSlowMotionGate`)：
  - 单次实际伤害必须 `>= Math.max(12, Math.round(roundBaseHp * 0.65))`（220ms 爆发窗 `>= Math.max(12, Math.round(roundBaseHp * 1.45))`）；
  - 被击中目标 `maxHp >= 10`（R1 5 血、R2 8 血普通杂兵严禁触发普通慢动作）；
  - 冷却 `cooldownMs >= 2200`；
  - 首领破绽击破（`isBreakOrSpecial: true`）享受豁免直通。

---

## 4. 20 回合蒙特卡洛验算结果（`node tests/sim_v12_balance.mjs`）

> 每条路线模拟 **250 局 × 20 回合**（共计 **20,000 回合**）。

### 4.1 四路线 R1–R20 核心表现

| 回合 | 普敌 HP | 普通玩家（单发伤 / 击杀发数） | 积极同化（单发伤 / 击杀发数） | 高倍合成（单发伤 / 击杀发数） | 元素专精（单发伤 / 击杀发数） | 最强/普通比 | Boss HP（普通 / 合成击杀回合） |
|---|---:|---:|---:|---:|---:|---:|---:|
| **R1** | 5 | 3.9 / 1.28发 | 4.2 / 1.20发 | 3.9 / 1.29发 | 3.9 / 1.27发 | 1.07× | — |
| **R2** | 8 | 5.6 / 1.44发 | 6.3 / 1.27发 | 6.1 / 1.32发 | 5.9 / 1.35发 | 1.14× | — |
| **R3** | 12 | 7.1 / 1.70发 | 7.7 / 1.56发 | 12.9 / 0.93发 | 7.2 / 1.66发 | 1.82× | — |
| **R5 (B1)** | 23 | 13.9 / 1.66发 | 20.3 / 1.13发 | 37.4 / 0.62发 | 20.5 / 1.12发 | 2.69× | 73（1.7T / 1.6T） |
| **R8** | 44 | 22.4 / 1.96发 | 26.9 / 1.64发 | 55.3 / 0.80发 | 34.5 / 1.28发 | 2.47× | — |
| **R10 (B2)** | 60 | 25.4 / 2.36发 | 53.7 / 1.12发 | 71.3 / 0.84发 | 47.9 / 1.25发 | 2.81× | 191（2.5T / 2.2T） |
| **R12** | 78 | 36.0 / 2.17发 | 57.7 / 1.35发 | 113.6 / 0.69发 | 68.2 / 1.14发 | 3.16× | — |
| **R15 (B3)** | 112 | 48.6 / 2.30发 | 74.0 / 1.51发 | 147.5 / 0.76发 | 86.1 / 1.30发 | 3.03× | 407（2.8T / 2.2T） |
| **R18** | 156 | 63.3 / 2.46发 | 93.1 / 1.67发 | 167.8 / 0.93发 | 106.8 / 1.46发 | 2.65× | — |
| **R20 (B4)** | 191 | 66.3 / 2.88发 | 97.2 / 1.96发 | 184.0 / 1.04发 | 127.2 / 1.50发 | 2.77× | 918（4.6T / 3.3T） |

### 4.2 属性来源从「抽珠」到「同化 + 符文经营钉盘」的平滑演进（积极同化路线）

| 回合 | 摇奖白珠占比 | 累计自然同化钉 | 累计符文灌注钉 | 同化 + 符文经营钉产出占比 |
|---|---:|---:|---:|---:|
| **R1** | 77.5% | 0.4 | 0.0 | **3.0%** |
| **R5** | 77.5% | 2.5 | 2.0 | **44.3%** |
| **R10** | 65.0% | 5.9 | 5.0 | **60.5%** |
| **R15** | 62.5% | 9.9 | 7.0 | **75.0%** |
| **R20** | 62.5% | 13.7 | 10.0 | **82.4%** |

### 4.3 极端叠层压力测试对照

针对极端合成压力弹（`damage:30 / bounce:12 / pierce:8 / scatter:10 / multicast:5 / pyro:14 / cryo:8 / lightning:14 / venom:12`）：
- **旧版无软上限单发期望**：`32,440`（`289.6×` R15 敌血 — 严重百倍崩坏）
- **V12 防爆软上限单发期望**：`1,100.5`（`9.83×` R15 敌血 — 保持顶级爽感且绝不摧毁回合结构）
- **闪电 Lv20 单跳保持系数**：基础 `0.820` / 含词条共鸣 `0.880`（彻底根除 `>=1.0` 指数爆炸）

---

## 5. 跨模块接口对接清单

| 消费方模块 | 读取配置路径 | 可复用计算函数（`src/combat/damage_calc.js`） |
|---|---|---|
| `src/ui/gacha_ceremony.js` | `CONFIG.balance.v12Funnel.gachaChamber` | — |
| `src/entities.js` / `src/game_phase.js` | `v12Funnel.starterPinboard`、`v12Funnel.bottomRewardGates`、`v12Funnel.assimilation`、`CONFIG.gameplay.assimilationChance` | — |
| `src/plinko_fusion.js` | `v12Funnel.softCaps.plinkoFusion` | `calcPlinkoFusionDampenedGain` |
| `src/combat_system.js` / `src/game_system.js` | `v12Funnel.softCaps`、`v12Funnel.slowMotion`、`CONFIG.mechanics.slow_motion` | `calcV12HitDamage`、`calcEffectivePyroBurnDamage`、`calcLaserContinuousTickScale`、`calcElementalSoftLayer`、`evaluateSlowMotionGate`、`calcRoundBaseEnemyHp` |
