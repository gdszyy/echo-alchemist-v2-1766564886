# 《Echo Alchemist（回响炼金师）》动态世界演化、地质热对流与传说生态设计规范

> **文档编号**：`05_dynamic_world_sim_and_legend_ecology.md`  
> **专项角色**：`@ecologist`（动态世界演化、地质热对流与传说生态架构师）  
> **对齐依据**：  
> - [03_dynamic_world_ecosystem_charter_and_ac.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/campaign/03_dynamic_world_ecosystem_charter_and_ac.md)（§0、§1、§2 AC-1/AC-5/AC-6/AC-9）  
> - [world_lore_canon.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/world_lore_canon.md)  
> - [world_sim_alpha_role_design.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/world_sim_alpha_role_design.md)  
> - [world_sim_crystal_stability_research.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/world_sim_crystal_stability_research.md)  
> **工程声明**：本文严格遵守本作正典隔离边界与纯数据隔离红线（不接入 DOM、Canvas、EventBus 或 `Game` 主类；**本文为纯设计规范与接入草案，未修改 `src/` 与 `tests/` 下任何文件**）。

---

## §0 全组统一契约与世界观硬边界

### 0.1 纪元命名与隔离边界
1. **时代称呼铁律**：
   - 旧时代巅峰自称锁定为**「晶冕纪（The Crystalline Crown Era）」**（严禁使用不符晶石崇拜体系的俗称）；
   - 后世对旧时代核心设施、永生计划与权限门统称为**「永恒时代」**；
   - 玩家当前所处的文明复苏阶段称为**「晚复种时代」**。
2. **正典隔离边界**：严守本作正典隔离边界，全篇不引入任何外部或独立姊妹晶石世界观专名。
3. **历史守恒与跨世尺度**：世界永不重置（非时间倒流、非平行世界、非宇宙重置）。主角固定于 **24 岁** 觉醒前世生存记忆、先天**失声**、随身携带**「共鸣音叉晶钥（Resonance Tuning-Key）」**；每次死亡触发永生设施延后唤醒的跨世演化尺度为 **`70–150 年`**。
4. **`ALPHA → BETA` 不可逆与串频劫持**：`ALPHA → BETA` 为单向不可逆退化，**Beta 永不复活为 Alpha**。内环隔离城邦守城 Beta 魔石人倒戈的唯一物理机制是：**Alpha 强功率声子场串频劫持无加密粗糙 Beta 谐振继电器**。同时，内环隔离人类因缺乏晶冕纪工业母机，**无任何火器/枪械远程武器**。

### 0.2 空间圈层、设施、NPC 与状态枚举统一词表（AC-9 锁死）

| 类别 | 标准 ID / 键 | 标准中文名 / 语义 | 空间与功能锚定 |
|---|---|---|---|
| **空间圈层** | `ring_outer` | **外围圈** | 晚复种迁徙聚落、晚复种民用「外围碎矿引水碾坊」（非第 0 年原厂水磨站）、先遣/气候岗哨遗址 |
| **空间圈层** | `ring_alpha` | **阿尔法晶石圈** | 活跃 Alpha 扩张环带；含中环 6 座地幔吸能井 `(41,25),(33,39),(17,39),(9,25),(17,11),(33,11)`（与主城总控井 1 座合计全岛原厂共 7 座）、音叉双股无线中继塔群、生态地质观测副站遗址 |
| **空间圈层** | `ring_beta` | **贝塔内层圈** | 中心古老耗尽矿化的 Beta 化石矿床、近郊「适应与学习副城」遗址与第 0 年原厂「浅矿开采水磨站」遗址；非人硅-碳共生异种部落 + 隔离人类 Beta 城邦 + 少量晶石怪 |
| **空间圈层** | `ring_core` | **主城** | 小镇尺度核心主城：居民区、晶石精炼厂、总控汲能塔、防卫最森严的永生核心实验室，**绝对坐标锚定圆心 `(25,25)`** |
| **空间圈层** | `ring_coast` | **海边孤礁支线** | 深水晶轨码头与检疫孤礁 |
| **核心设施** | `fac_pinboard` | **研磨钉板** | 无供电重力斜板极化装置（开局可用 1 座） |
| **核心设施** | `fac_fusion_furnace` | **热压合成熔炉** | 高温高压复晶合成炉 |
| **核心设施** | `fac_fractionator` | **十二曜分馏仪** | 声子-晶格分馏提纯仪 |
| **核心设施** | `fac_anvil` | **冷锻符文铁砧** | 机械谐振冷锻台 |
| **核心设施** | `fac_alchemy_table` | **九位微晶炼金台** | 多相微晶配位炼金台 |
| **核心设施** | `fac_trial_rig` | **校准试车台** | 弹珠击发前校准测试台 |
| **核心设施** | `fac_mantle_siphon` | **地幔吸能井** | 中环 6 座 + 主城总控汲能井 1 座（全岛原厂共 7 座），深层基岩锚桩解耦结构 |
| **核心设施** | `fac_relay_tower` | **音叉双股无线中继塔** | 晶冕纪无线声子中继节点 |
| **核心设施** | `fac_quarantine_pod` | **完整个人实验舱** | 含全套或部分可拆解工坊的独立科研舱 |
| **设施状态** | `intact_base` / `damaged` / `buried` / `player_built` / `player_upgraded` / `destroyed_salvageable` | 设施生命周期六态 | **铁律**：先天遗址绝不刷新升级版；全图设施总数 100% 守恒于 `year0_canon` + `player_legacy` |
| **遗址认知** | `unknown_fog` / `rumored` / `identified` | 迷雾 `?` → 传闻 → 揭晓真名 | 初始仅显 `?` 与物理地貌，经幸存者/薇拉/残片考证后解锁真名 |
| **传说载体** | `living_oral` / `dead_text` / `eradicated` | 活口传唱 / 废墟死文本 / 彻底擦除 | 决定传说能否跨城扩散或通过考古重新激活 |
| **关键传说** | `TUNING_KEY_DOOMBRINGER` | **「音叉即末日使者」** | 路线①百年失真后形成，下世带音叉入城即遭敌视 |
| **关键传说** | `UNNAMED_RIFT_DEMON` | **「裂隙无名恶魔降临」** | 路线②形成，仅记天灾魔像发疯，与音叉零关联 |
| **Alpha 6 相** | `collector` / `conduit` / `reservoir` / `frontier` / `dormant` / `generic` | 汲能根脉 / 输能晶脉 / 储能晶核 / 侵蚀前缘 / 钙化休眠脉 / 散生晶簇 | 严守不新增 `CELL_TYPE`，由 `alphaRole` 字段承载 |
| **核心 NPC** | 回音（Lira）；①卡斯帕（Caspar）→ ②维斯帕（Vesper）→ ③玛尔塔（Marta）→ ④薇拉（Vera）→ ⑤库斯托斯（Custos） | 固定出场序与身份 | 锚点 NPC 无跨世记忆继承；回音依托音叉/设施日志记录玩家态度 |
| **己方召唤物** | `summon_beta_golem` | **协防晶石巨人** | Beta 圈“共同应战”中由主角主导拆改瘫痪魔石人加装外层多层声子法拉第反射罩（标称衰减 $35\,\text{dB}$，工程公差 $35.0\text{–}35.05\,\text{dB}$）+ 内层音叉三段式相位啁啾编码机械互锁匣（城邦工匠长老协力），战后当夜识大体的长老私放主角离城时秘密托付解锁；在 $\ge 1$ 个 2D 战斗棋盘格的常规 Alpha 战中残余场远低于死锁阈值照常全功率作战，仅 $<1$ 战斗棋盘格极端贴脸过载脉冲或全屏棱晶过载脉冲触发 1 回合过载机械死锁盾墙/跳板并自动复位（0% 倒戈） |

---

## §1 双时间尺度动态世界演化模型（AC-5 核心）

《Echo Alchemist》采用**严格分离又相互因果耦合的双时间尺度演化架构**：
1. **微观时间尺度（Micro-Tick）**：局内每一回合推进一次的**后台自主迭代（Off-screen Autonomous Turn Tick）**，覆盖 `50×50` 全岛网格与宏观图节点；
2. **宏观时间尺度（Macro-Era Jump）**：主角死亡后触发的 **70–150 年跨世集中演变（Accelerated Mantle Convection & Sliding-Tile Tectonics）**，包含地质热对流板块滑移、沉降掩埋与挤压拱出、气候长周期漂移、人类再播种与迁徙、以及百年口述传说失真。

```mermaid
flowchart LR
    T0["局内第 t 回合"] --> Micro["微观后台自主迭代\nstepCampaignTurn"]
    Micro -->|"主角存活并行动"| T1["局内第 t+1 回合"]
    Micro -->|"主角死亡\n触发延后唤醒计数"| Macro["宏观跨世集中演变\n70-150 年\nstepCrossEraEvolution"]
    Macro -->|"拼图格滑移 + 传说失真 + 再播种"| NextLife["下一世 24 岁觉醒\n世界历史真实累积"]
```

---

### 1.1 微观时间尺度：每回合后台自主迭代（Off-screen Autonomous Turn Tick）

**核心铁律**：无论主角身处 `ring_outer`、`ring_alpha`、`ring_beta`、`ring_core` 还是 `ring_coast`，全岛所有 `50×50` 单元格（`Cell`）及高层生态实体（聚落、异种部落、挖掘队、商队、破壁缺口、传说节点）在**每一回合均同步执行后台确定性演化**。不存在“玩家离开视线就冻结时间”的假同步。

基于 `src/world_sim/` 现有四层耦合管线（`mantle_layer → human_energy → climate_layer → crystal_layer → bio_layer`），战役层每回合依次执行以下 **7 大后台驱动方程与状态转移规则**：

#### 子系统 1：气候与灾害演化（Climate & Storm Coupling）
对齐 `climate_layer.js` 与 `cell.js` 字段（`temperature`、`climatePotential`、`windX/windY`、`crystalClimateCharge`、`hasThunderstorm`）：
- **温度与热交换**：
  $$T_{t+1}(x,y) = (1 - \alpha_{\text{diff}}) \cdot \text{Advect}(T_t, \vec{W}_t) + \alpha_{\text{diff}} \cdot \bar{T}_{\text{nbr}} + \kappa_{\text{mantle}} \cdot \Delta E_{\text{mantle}} + \beta_{\text{crystal}}$$
  其中 Alpha 格施加正热异常（`alphaClimateThermalBias = +8`）与负气候势能偏移（`alphaClimatePotentialBias = -10`），Beta 格施加降温与稳定势能（`betaClimateThermalBias = -3, betaClimatePotentialBias = +3`）。
- **降水湿度与雷暴充能**：
  - 由局部 `verticalMotion`（地形抬升 + Alpha 热量对流）与风场散度共同驱动局部湿度代理 `humidityIndex ∈ [0, 1]`；
  - 当 `verticalMotion + crystalClimateCharge` 越过 `thunderstormThreshold` 时触发 `hasThunderstorm = true`；
  - **对 Alpha 活跃度的直接放大**：雷暴击中 Alpha 格时瞬间注入 `thunderstormEnergy`，直接拉高 `storedEnergy` 与 `alphaRecentAbsorption`，使本应休眠的边缘 Alpha 重新激活为 `frontier`。

#### 子系统 2：Alpha 6 功能相侵蚀、输能、扩张与不可逆退化
对齐 `world_sim_alpha_role_design.md` 与 `crystal_layer.js`：
- **单向退化铁律**：`ALPHA → BETA` 不可逆。严格遵循 `world_sim_alpha_role_design.md` 的单一基线退化路径：任何低能或能量耗尽（`storedEnergy <= 0`）的 Alpha 格均须先切入 `dormant`（钙化休眠脉，并清空扩张能力），再在连续低活性步数 `alphaDormantTicks >= DORMANT_COLLAPSE_TICKS` 后永久矿化为 `CELL_TYPE.BETA`，清空 `alphaRole` 语义，`storedEnergy = 0`（严禁跳过 `dormant` 直接跳步转 `BETA`）。**Beta 格严禁因周围高能 Alpha、雷暴或地幔源井而复活为 Alpha**。
- **6 功能相状态转移与职责**：
  1. `collector`（汲能根脉）：`absorptionMultiplier = 2.0`、`storageMultiplier = 0.8`。靠近 `mantleSourceStrength > 0`（如中环 6 座与主城 1 座共 7 座吸能井附近或高热裂隙）且周边 Alpha 充足时分化，作为网络能量入口。
  2. `conduit`（输能晶脉）：`transferMultiplier = 2.5`、`decayMultiplier = 0.7`。近期流入与流出均高于阈值且自身不囤积时分化，构成跨区高压声子管线。
  3. `reservoir`（储能晶核）：`storageMultiplier = 3.0`、`stabilityMultiplier = 1.5`。位于网络腹地或交汇处、净流入为正且逼近储能上限时分化，承担战略蓄能池角色。
  4. `frontier`（侵蚀前缘）：`growthMultiplier = 2.0`、`decayMultiplier = 1.4`。位于 Alpha 外缘并邻接空地（`EMPTY`）或生物格（`BIO`），只要 `storedEnergy >= expansionCost / 2.0` 即可向邻格扩张侵蚀；若周边出现人类聚落农田或防御线，则优先消耗能量压迫聚落边界。
  5. `dormant`（钙化休眠脉）：`growthMultiplier = 0.0`、`decayMultiplier = 0.4`。断供支路在 `alphaDormantTicks` 累积期间进入低耗维持态，停止一切扩张；若后续仍未恢复供能，则塌缩为 `BETA`。
  6. `generic`（散生晶簇）：所有倍率 `1.0x` 的基础过渡态。
- **防抖规则**：功能相切换受 `alphaRoleAge >= MIN_ROLE_AGE`（建议 `3` 回合）与优先级顺序（`dormant→BETA > frontier > collector > reservoir > conduit > generic`）约束，避免单回合震荡。

#### 子系统 3：生物圈层演替（普通野兽 & 硅-碳共生异种部落）
对齐 `bio_layer.js`、`bio_settlement.js` 与 `cell.js`（`speciesId`、`prosperity`、`bioAttributes`、`migrant`）：
- **生态位分层**：
  - **普通碳基野兽（`speciesId >= 1`, `crystalDamageReduction < 0.25`）**：栖息于 `ring_outer` 温带低辐射林地与草甸；当气温偏离 `[minTemp, maxTemp]` 或邻接 Alpha 辐射超过耐受度时，繁荣度 `prosperity` 衰减并在跨越 `migrationThreshold` 时化为 `migrant` 顺着负辐射梯度向外围/安全盆地迁徙。
  - **硅-碳共生异种部落（`speciesId = SPECIES_XENOMORPH`, `crystalDamageReduction ∈ [0.65, 0.88]`）**：唯一正典起源为**晶冕纪生态地质观测副站培育的耐晶尘硅基表皮改造实验种（工程共生种）**；裂晶灾变失控泄露后，在 `ring_beta` 化石盆地的 Beta 矿尘与外环亚阈值 Alpha 脉冲持续选择压力下历经数百年～上千年适应性辐射，演化为多支硅-碳共生异种部落，天然盘踞于 `ring_beta` 旧化石矿床与 `ring_alpha` 的**天然低能裂口（`naturalBreach`）**周边；以轻度 Alpha 辐射与 Beta 浅层矿脉为共生猎场，当猎场被强人类基地压制或自身规模触及 `bioMaxSettlementCells` 上限时，向邻近 `ring_beta` 无人矿区/天然裂口外缘分株迁徙（`migrant`）。
- **竞争与小部落保护**：异种相邻触发 `competitionPenalty`，同时受 `bioSmallSettlementSurvivalBonus` 保护，避免生态群落因单回合波动被瞬间抹除。

#### 子系统 4：人类聚落兴衰（粮食、饥荒、协防与撤离迁徙）
人类聚落（`speciesId === 0`）按所属圈层分为两类文化实体：**外围迁徙聚落（`ring_outer`）** 与 **隔离 Beta 城邦（`ring_beta`）**。每回合执行以下预算平衡：
1. **粮食生产与消耗**：
   $$\text{FoodNet}_t = \text{ArableCells} \times \text{Yield}(T_t, \text{Humidity}_t) - \text{Population}_t \times c_{\text{food}} - \text{AlphaBlighPenalty}_t$$
   当水源格或周边农田格被 Alpha `frontier` 侵蚀覆盖时，`ArableCells` 锐减且 `AlphaBlighPenalty` 上升，储备粮耗尽后触发**饥荒状态（`famine = true`）**，人口与聚落繁荣度 `prosperity` 持续下跌。
2. **聚落协防战力（`defenseRating`）与攻防结算**：
   - 外围聚落依托木栅、配普通铁簇的重型机械床弩（受体积立方缩放与无精密晶轴加工能力所限，不具备高能爆破远程）与民兵维持基础防线；隔离 Beta 城邦则依赖城墙、投石机与**粗糙 Beta 守城魔石人**（受铜钟/号角声控）。
   - 每回合若相邻格存在活跃 `frontier` 或破壁涌入的 Alpha 怪物群，双方发生自动损耗战：聚落 `defenseRating` 削减入侵怪物威胁值，同时聚落人口/耐久受损。
3. **濒危撤离迁徙**：
   - 当连续饥荒或战损导致 `prosperity < evacuationThreshold` 且周围存在可达安全带（`terrainStep <= terrainMigrationMaxStep`）时，聚落转为 `evacuating` 状态，部分幸存者携带残留物资与**活体口述传说（`living_oral`）**向 `ring_outer` 安全区块或邻近友好聚落迁徙，原址降级为废墟遗址。

#### 子系统 5：挖掘队动态推进（Excavation Teams）
聚落（或遗文院外派分队）在 `civilizationLevel` 与粮储达标时，会自动组织挖掘队前往已知 `rumored` 或 `unknown_fog` 遗址坐标：
- **目标选址**：优先选择距离聚落 `<= R_excavate`、Alpha 危险度低于阈值、且包含历史地表标记或地磁异常的格点。
- **每回合挖掘进度**：
  $$\text{excavationProgress}_{t+1} = \text{excavationProgress}_t + \text{TeamEfficiency} \times (1 - \text{HazardPenalty}_t)$$
- **出土触发（R4-02 明确三维正交 `status`）**：进度达 `1.0` 时，若目标格下封存着 `buried` 状态核心设施（`fac_*`），暴露至地表并严格按三维正交模型更新状态：**`fac.status = fac.hasPlayerUpgradeHistory ? 'player_upgraded' : (fac.origin === 'player_legacy' ? 'player_built' : 'damaged')`**，同时置 **`fac.needsStructuralRepair = true`**（原生未改造遗址出土受岩层挤压呈现 `'damaged'` 待修态；前世改造/自造设施永久保持 `'player_upgraded'` / `'player_built'`，仅由正交标记 `needsStructuralRepair = true` 表征外壳待修，熔炉另维持 `catalyticCoreDegraded = true`）；若封存着前世死文本（`dead_text`），则立即触发**信息重连判定**（见 §3.3 路线③）。

#### 子系统 6：商队跨城往返（Caravans & Hard Spawn Rule）
- **生成硬规则（不可绕过）**：
  $$\text{CanSpawnCaravan} \iff \text{activeSettlementCount}(\text{connected\_corridor}) \ge 2$$
  即**同圈层或连通安全走廊内必须存在至少 2 个活跃人类聚落/文化节点**，系统才生成跨城商队。若 `activeSettlementCount < 2`（例如仅剩一座孤城，或邻城已被毁灭/迁徙绝迹），商队系统**立刻停摆**，所有在途商队在到达终点或遇袭后不再补充，信息与物资无法跨城传播。
- **路径危险度与往返**：商队沿 Dijkstra 最小代价路径往返于两座活跃聚落之间，路径权重由 `terrainMoveCost` 与邻格 Alpha/怪物威胁度叠加决定。危险度过高时商队可能覆灭（掉落货物并丢失在途未送达的口述更新）。
- **附带传播**：每次成功抵城，商队交换粮矿物资，并将起点聚落持有的高显著度 `living_oral` 传说节点同步写入终点聚落的传说账本。

#### 子系统 7：传说扩散、口述失真与自然衰减模型
每条传说记录 `LegendRecord` 拥有传播载体 `medium`（`living_oral` / `dead_text` / `eradicated`）、保真度 `fidelity ∈ [0, 1]` 与 myth 化偏移 `distortionLevel ∈ [0, 1]`：
- **微观回合传播与本地降级**：当聚落存在 `living_oral` 传说时，每回合通过城内口述稳态维持，并借由商队跨城或难民迁徙向外传染；**只要源发城邦内活口绝迹（`livingWitnessCount === 0`），该城邦独占、尚未写入其他任何活跃聚落 `knownLegendIds` 的 `living_oral` 立即降级为留在废墟碑刻/残卷中的 `dead_text`**（若连同物理载体被销毁则变为 `eradicated`）。全文化圈对其零敌意的充要条件为：源发城邦活口绝迹 **且** 该传说在绝迹前尚未写入其他任何活跃聚落的 `knownLegendIds` **且** 后世尚未由挖掘队掘出该 `dead_text`（`activeSettlementCount < 2` 导致的商队停摆为保证其不外传的充分路径之一）。
- **自然衰减与失真**：未获新目击事件强化的传说，`fidelity` 随回合/年数指数衰减；当 `fidelity` 跌破因果细粒度阈值（`fidelity < 0.35`）而神话化强度 `mythSalience` 仍高时，具体因果细节（“主角帮我们守城、未封洞导致灾难”）脱落，异化为标签化禁忌（如 `TUNING_KEY_DOOMBRINGER`）。

---

### 1.2 宏观时间尺度：死后 70–150 年加速地幔热对流拼图滑移模型（AC-5 核心）

主角死亡后，永生核心实验室检测到登记者死亡条件，进入 **70–150 年** 的文明再播种与延迟唤醒空窗。在此期间，地幔内部因失去人工精密调控而进入**加速热对流周期（Accelerated Mantle Convection）**，在宏观上驱动岛屿地壳板块执行**拼图格滑移板块移动模型（Sliding-Tile Plate Tectonics）**。

#### 1.2.1 空间分块与热对流驱动原理
将 `50×50` 全岛网格划分为两类地质单元：
1. **绝对刚性锚定核心与深层基岩解耦桩（Fixed Anchor Core & Deep Bedrock Piles）**：
   - `ring_core` 主城所在的核心区格（以 `(25,25)` 为圆心、半径 **`R_core = 4`** 的绝对锁定区块，对齐 `04` 母图 `r <= 4`），坐落于晶冕纪超深地基与总控汲能井锚桩之上，**滑移位移恒为零（`Δx = 0, Δy = 0`）**。
   - 同样，海岸外沿深水锚定基岩带（`ring_coast` 码头基座）保持海陆方位不变；而位于中环的 6 座 `fac_mantle_siphon`（加上主城总控井 1 座，全岛原厂共 7 座）均采用**深层地幔基岩锚桩解耦结构（`isDeepAnchored: true`）**——不随浅表拼图板块整块平移，仅在浅表板块滑移经过其上方时发生井口掩埋/暴露及原坐标 `±1` 单元格微倾角偏摆。
2. **可滑移拼图板块（Sliding Macro-Tiles）**：
   - 将环绕核心的 `ring_beta`、`ring_alpha`、`ring_outer` 区域严格切分为边长 **`macroTileSize = 5`** 个单元格的宏观拼图区格块 `PlateTile`（`50×50` 网格精确划分为 `10×10` 拼图格矩阵）。
   - 地幔下方分布着顺时针/逆时针与径向交错的对流涡胞（Convection Cells），其对流矢量 $\vec{V}_{\text{conv}}(P)$ 由跨世前后的地幔能量梯度 $\nabla E_{\text{mantle}}$ 与中环 6 座 + 主城 1 座共 7 座吸能井的热汇扰动共同决定。

#### 1.2.2 上下左右环流流转、局部沉降掩埋、挤压拱出与剪切坍塌破坏分级
在 `stepCrossEraEvolution(world, yearsDelta)`（`yearsDelta ∈ [70, 150]`）执行时，拼图板块按以下三步集中演进：

1. **上下左右拼图格环流流转（Toroidal / Ring-Band Sliding）**：
   - 受地幔热对流推挤，相邻非锚定拼图区格沿上、下、左、右四邻接方向执行**有界置换或环流移位**（类似拼图滑块沿低阻力地幔软流带滑移）。
   - **重要设计**：板块移动是**整块浅表区格携带着地表地貌、晶石分布与非深锚地面设施账本一起平移**（而 `isDeepAnchored: true` 的 7 座 `fac_mantle_siphon` 井桩与浅表板块解耦、留守深层基岩原点），而不是把单元格内容随机打碎。因此，玩家在前世建在某片玄武岩高地旁的 `fac_fusion_furnace`，下一世整块高地可能向东或向南滑移了 `1` 个拼图格（`= 5` 个模拟单元格），但其相对局部微地貌特征依然可辨。
2. **局部沉降掩埋与挤压剪切坍塌分级（Subduction Burial vs. Shear Destruction）**：
   - **常规温和沉降掩埋（→ `buried`，绝不销毁）**：当拼图板块出现温和辐合沉降或上方地幔热柱回落时，地表覆盖浮土、火山灰或 Beta 碎屑岩层。区格内的地表设施（无论是 `year0_canon` 遗迹还是前世 `player_built` / `player_upgraded` 工坊）以及废墟 `dead_text` **绝不销毁**，状态转为 **`buried`**（封存深度 `burialDepth ∈ [1, 3]`），保留原有 `upgradeTier` 等待后世挖掘队或玩家地质勘探掘出；
   - **板块挤压剪切坍塌带破坏（→ `destroyed_salvageable`）**：唯有位于两个板块正碰高应力**挤压剪切带或剧烈断层坍塌带（`shearStress > shearCollapseThreshold`）**上的设施，才会发生结构性压毁并转为 **`destroyed_salvageable`**（不可原地直接开机，但可拆解回收离心轮、压模等高价值散件用于新建工坊；全岛设施总账本依然严格守恒，与 `04`/`06` 口径 100% 一致）。
3. **局部挤压拱出（Uplift & Exhumation → `unknown_fog`）**：
   - 与沉降区成对出现的是**辐散张裂或挤压隆升区（Uplift Zone）**。地幔热柱上涌将深埋地下的旧晶冕纪残骸、前世 `buried` 的玩家升级设施、古老 Beta 矿脉或上上世城邦死文本**重新顶推拱出地表**。
   - 拱出地表的非玩家已知遗址在当代地图上自动标记为 **`unknown_fog`（`?`）**，其上附着新的年代地层标签（如“被推上地表的第 N 世遗址”）。

#### 1.2.3 拓扑相对稳定与多世可定位性证明（AC-5 硬性数学保证）
为确保经过 3、5 甚至 10 世（数百年至上千年）后，世界既有沧海桑田的真实变迁感，又**不会退化成不可辨认的随机噪声地图**，模型强制施加三条拓扑不变量（Invariants）：

1. **圆心、外海与 7 座深层井桩锚定不变量（Multi-Anchor & Deep-Pile Decoupling Invariant）**：
   - 主城绝对坐标 `(25,25)`（`R_core = 4`）零滑移；码头基座零滑移；中环 6 座 + 主城 1 座共 7 座 `fac_mantle_siphon` 因采取**深层地幔基岩锚桩解耦设计（`isDeepAnchored: true`）**，与浅表拼图滑移解耦，永远留驻原基岩坐标（仅允许井口在 `±1` 单元格内微倾角偏摆或随浅表土层掩埋/露出），**六边形罗盘骨架数学上永不散架**。
2. **圈层径向序不变量（Radial Ring-Order Invariant）**：
   - 拼图格滑移**禁止跨圈层越界置换**。所有 `5×5` 拼图格的归属 `ringId` 按其内部 25 个子单元格的**多数归属规则**判定，板块滑移严格约束在各自所属圈层环带（`ring_beta`、`ring_alpha`、`ring_outer`）的切向环流或局部邻格微调中；因 `5×5` 离散方格与圆形环带边界存在几何锯齿，径向序不变量容许 `±macroTileSize / 2 = ±2.5` 格离散边界几何容差：
     $$\forall \text{Tile } P \in \text{Ring}_k,\quad r_{\min}(k) - 2.5 \le \text{dist}(P_{\text{new}}, (25,25)) \le r_{\max}(k) + 2.5$$
   - 严禁异圈层板块越界置换，因此“主城在中心 → 贝塔内层圈环绕主城 → 阿尔法晶石圈阻隔中外 → 外围圈处于外缘 → 孤礁支线在海岸之外”的**宏观空间拓扑秩序 100% 永世守恒**。
3. **单世有界位移不变量（Bounded Single-Era Displacement）**：
   - 统一锁定 **`macroTileSize = 5`**，每次跨世（70–150 年）单个非锚定拼图格的切向/正交总位移严格有界：
     $$\|\Delta P\|_{\infty} \le \Delta_{\max} = 1 \text{ 拼图格（即 } = 5 \text{ 模拟单元格）}$$
   - **玩家多世定位可行性推论**：
     - 玩家可凭借**不动的圆心主城 `(25,25)`（`R_core = 4`）** 与 **基岩解耦永不散架的中环 6 座地幔井方位角** 作为绝对罗盘；
     - 结合**回音（Lira）记录的前世地标相对向量**（保存在共鸣音叉晶钥的设施日志中，标明前世某设施在“东北象限某吸能井内侧/外侧”），玩家即使面对板块滑移与沉降掩埋，也总能在 `≤ 1` 个拼图格（`≤ 5` 模拟单元格）的局部搜索半径内重逢前世自建/升级工坊或关键旧址，实现“凭旧址定位全岛”的长期策略回报。

---

## §2 大地图分叉探索、迷雾考古、音叉导航与聚落后勤（AC-5 & AC-7 联动）

### 2.1 自由分叉选点大地图结构
大地图节点网络映射到 `50×50` 演化世界之上，支持真正的**非线性分叉推进与多周目侦察**：
- **外围多起点与分叉网络**：主角于当前轮次 `ring_outer` 当代新迁徙外围聚落坐标 `spawnCoord` 在 24 岁觉醒。为确保新营地开局严格仅具基础钉板与熄灭冷炉，聚落选址通过滑移后全岛实时坐标排除集合 `occupiedCoords` 自动避开历代除待 P1 迁运的 `Y0-PIN-05`/`Y0-FURN-04` 外的全部非掩埋、非压毁地表旧设施坐标（现役地表便携件 `PL-CAMP-PIN*`/`PL-CAMP-FURN*` 仍保留在 `occupiedCoords` 内、绝不从排除集豁免，与 L694–704 伪代码及 `04` L322、`06` L201 完全一致）；轻便基础炉具（显式跨板块随迁例外涵盖：① 原厂轻便件 `Y0-PIN-05` / `Y0-FURN-04`；② 处于地表且未被替代的现役便携应急件 `PL-CAMP-PIN*` / `PL-CAMP-FURN*`）通过 P1/P2 规则随聚落迁运或由主角序章亲手拼装继任件落位于 `spawnCoord`；重型自造 `fac_fractionator` / `fac_anvil` 等 100% 永久留守原板块坐标待寻回；`Y0-TRIAL-04` 固定位于外围「先遣/气候岗哨」`?` 遗址。营地周边展开多条分叉探索路径（通往晚复种新建的民用「外围碎矿引水碾坊」、先遣气候岗哨遗址、古道残骸或另一座外围聚落；第 0 年原厂「浅矿开采水磨站」遗址则位于 `ring_beta` 近郊）。
- **绕行 Alpha 晶石圈侦察机制**：面对环绕中圈的 `ring_alpha` 活性晶石带，玩家**无需被迫正面硬刚最厚处**。地图允许玩家沿外围-中环交界带**绕行 1–2 圈（多象限侦察）**，对比各象限的晶石厚度、功能相分布与地形坡度，寻找：
  1. 客观存在的**低能天然裂口（`naturalBreach`）**（通常有硅-碳共生异种部落盘踞）；
  2. 被前世断供或人类吸能井抽干后退化为 **`dormant`（钙化休眠脉）** 或 **`BETA`** 的薄弱通道；
  3. 玩家自己选择主动强攻破壁的薄弱象限（为 §3 三大涌现博弈埋下空间触发点）。
- **海边孤礁支线随时切入**：在任何抵达外围海岸线或找到深水晶轨遗迹的节点，玩家均可随时切入 `ring_coast`（深水晶轨码头与检疫孤礁），打捞完整实验舱部件与古文本原件，不受主线单行道锁死。

### 2.2 共鸣音叉晶钥的感应、地脉导航与「持续招怪」副作用闭环

主角随身携带的「共鸣音叉晶钥（Resonance Tuning-Key）」既是身份凭证与永恒时代之门钥匙，也是大地图探索的核心主动/被动传感器：

| 功能模式 | 感知/交互机制 | 世界模拟耦合效果 | 玩家风险/收益权衡 |
|---|---|---|---|
| **被动微弱共鸣** | 仅在进入相邻 1 格内感知强 Alpha 脉冲与高能遗址轮廓 | 声子辐射极低，不触发额外仇恨 | 安全潜行，但无法提前避开高危前缘或远距定位缺口 |
| **主动音叉扫描（地脉感应）** | 向周边半径 `R_scan` 发射声子探测波，直接显影各区块的 **Alpha 活跃度热力**、**主导功能相**（`collector/conduit/frontier/dormant`）与 **怪物威胁等级** | **【硬副作用：持续招怪】** 高功率探测波会在 `tuningKeyNoiseField` 留下持续数回合的声子回波残响，显著抬升当前格及相邻 2 格内 Alpha 衍生怪与游荡晶石怪的**仇恨权重与向心聚拢速率** | 极高情报收益（精准找薄弱带、找核心井、找隐藏废墟），但高频率开启等于为自己挂上“聚怪信标” |
| **主控地脉导航弧线** | 引导主角完成核心战略弧线：**外围先遣建城/扎稳后勤 → 侦察并穿环破壁 → 深入内环联防/取钥 → 归返主城 `(25,25)` 重启总装置** | 每次靠近总控汲能井或中环 6 座吸能井（全岛原厂共 7 座）校准音叉，均会引发一次强声子谐振 | **放大开洞不封的灾难后果**：若玩家在开启持续音叉导航的同时破壁穿过 `ring_alpha` 且未封洞，尾随而来的 Alpha 怪物潮会顺着音叉声子轨迹高速涌入内环城邦！ |

### 2.3 迷雾遗址 `?` 揭示机制（`unknown_fog → rumored → identified`）

无论是第 0 年母图遗留还是跨世拼图滑移拱出地表的遗迹，只要未被本世人类文明系统记录，在大地图上**一律显示为迷雾问号 `?`（`unknown_fog`）**：
1. **初入未知遗址（`unknown_fog`）**：
   - 玩家可直接踏入 `?` 格探索战斗或搜刮表层散落物，但界面与日志**不显示任何建筑真名**（例如仅显示“扭曲的六角蜂窝残垣”“生锈的双股铜塔基座”），系统仅在底层记录其真实的 `year0_canon` 或 `player_legacy` 溯源 ID。
2. **传闻关联（`rumored`）**：
   - 在附近聚落酒馆、商队口述或猎团情报板听说“北方红石坡下露出了会嗡嗡响的旧井”，标记变为带有模糊代号的 `rumored`（“传闻中的异响井”）。
3. **真相揭晓（`identified`）**：
   - 通过以下三条路径之一完成考证，地图图标正式解锁真名、所属纪元地层与设施清单：
     - **幸存者 / 长老对话**：与邻近聚落知情 NPC 交谈比对地貌特征；
     - **锚点 NPC 薇拉（Vera）考证**：将拓片、残损铭牌或测量数据带给遗文院学者薇拉破译；
     - **现场挖掘出土**：伴随挖掘队或玩家亲自清淤，挖出带编号的铭牌、工作日志或前世玩家自己刻下的记号。

### 2.4 外围人类聚落作为后勤基地（AC-5 & AC-7 联动）

`ring_outer` 的晚复种人类聚落不是单纯的剧情过场站，而是主角对抗全岛动态演化的**核心生存后勤基地**：

| 后勤职能 | 机制绑定与模拟交互 | 双向共生闭环 |
|---|---|---|
| **吃饭（粮水补给）** | 消耗聚落粮仓产出为玩家提供干粮、净水与抗晶尘药剂，维持玩家远征耐力与基础状态；聚落若陷入饥荒则补给涨价或断供 | 玩家清理威胁聚落农田的 Alpha `frontier` 菌斑或护送商队，可直接恢复聚落 `ArableCells` 与粮食净产出 |
| **住宿（安全休整与暂存）** | 提供受哨塔与栅栏保护的安全屋，允许玩家安全跳过回合推进恢复状态，并跨回合暂存重型材料与拆解零件 | 聚落繁荣度越高，安全休整效率与哨戒预警半径越大 |
| **维修与工坊依托** | 提供基础铸铁熔炼炉、磨石与存储箱；玩家可把在野外修好或自造的 `fac_*` 设施依托聚落防线部署，避免暴露在荒野被快速腐蚀或掩埋 | 依托聚落建造的 `player_built` / `player_upgraded` 设施可为聚落提供额外生产或防卫加成，并随该区块进入跨世遗产账本 |
| **协同防御（守城战）** | 当 Alpha 前缘或游荡异种/晶石怪逼近聚落时，聚落 `defenseRating` 与民兵在战斗/大地图回合中与主角**并肩作战**，提供火力掩护与战场情报 | 若主角只顾推进而放任外围聚落灭亡，主角将失去补给线、情报网与商队来源，被迫在无后勤的荒野中承受更高生存压力 |

---

## §3 完整生态串联图与三大涌现博弈（Emergent Gameplay）严格推演（AC-6 核心）

### 3.1 完整生态实体清单与交互拓扑图

全岛动态生态由 **11 类核心实体** 构成闭环耦合网络，没有任何孤立的“脚本触发器”：

1. **地幔源井（Mantle Siphon / Source Well）**：持续向上层注入 `mantleSourceStrength` 能量，驱动周边地质热对流与 Alpha 吸能竞争。
2. **Alpha 6 功能相（Alpha Network）**：吸能、输能、蓄能、侵蚀前缘、休眠与散生，释放高功率声子场并孕育 Alpha 晶石怪。
3. **Beta 化石矿床（Beta Deposit）**：不可逆矿化残骸；既提供可安全开采塑形的退极化矿料，也构成隔离人类与异种争夺的矿物资源。
4. **硅-碳共生异种部落（Xenomorph Tribe）**：高耐晶石减免的非人部落，天然盘踞于 `ring_alpha` 天然裂口与 `ring_beta` 化石矿带，敌视入侵者。
5. **隔离人类 Beta 城邦（Isolated Beta City-State）**：盘踞 `ring_beta` 避风带；依赖冷兵器、重甲、投石机与粗糙 Beta 魔石人守城（无火器枪械）。
6. **外围人类迁徙聚落（Outer Human Settlement）**：`ring_outer` 生存据点，提供吃住/维修/协防，受粮食与 Alpha 侵蚀双重约束。
7. **挖掘队（Excavation Team）**：由聚落/遗文院派出，掘出 `buried` 设施与 `dead_text` 碑刻。
8. **商队（Caravan）**：仅在 `activeSettlementCount >= 2` 时生成，连通聚落间的物资与 `living_oral` 传说流动。
9. **守城 Beta 魔石人（City-Guard Beta Golem）**：以**蜂窝分格低密预极化 Beta 晶砖匣**供能（内置发条/重锤微击凸轮依次轻敲微小分格诱发**亚雪崩蠕变微放电**驱动逆压电微步致动器；单格储能密度仅为弹珠 1/10 且格间填塞吸能陶土-铅锡阻尼缓冲衬层，确保战斗重击下 $a_{\text{core}} < a_{\text{crit}}$ 绝不链式殉爆）、依赖铜钟/号角声控的粗糙守卫机械；高功率 Alpha 声子场会**串频劫持**其无加密谐振继电器导致反水。
10. **音叉主角（Tuning-Key Protagonist）**：持音叉探索、破壁或封洞，声子回波吸引怪物，行动被目击者、幸存者或死文本客观记录。
11. **传说节点（Legend Node）**：以 `living_oral`、`dead_text` 或 `eradicated` 形态承载主角因果声望与百年失真记忆。

```mermaid
flowchart TD
    Mantle["地幔源井 Mantle Source"] -->|"注入地幔能量"| Alpha["Alpha 6 功能相网络"]
    Mantle -->|"人类基地抢先抽能"| Outer["外围人类聚落"]
    Alpha -->|"断供不可逆退化"| Beta["Beta 化石矿床"]
    Alpha -->|"强声子场串频劫持"| Golem["守城 Beta 魔石人"]
    Alpha -->|"天然裂口盘踞共生"| Xeno["硅-碳共生异种部落"]
    Alpha -->|"吞噬农田/破壁涌入"| City["隔离人类 Beta 城邦"]
    Alpha -->|"侵蚀农田引发饥荒"| Outer
    Beta -->|"开采塑形供能"| City
    Outer -->|"派出队伍"| Excav["挖掘队"]
    City -->|"派出队伍"| Excav
    Outer <-->|"同圈层 active >= 2 生成"| Caravan["跨城商队"]
    City <-->|"同圈层 active >= 2 生成"| Caravan
    City -->|"铜钟声控部署"| Golem
    Player["音叉主角"] -->|"主动扫描招怪 / 破壁 / 封洞"| Alpha
    Player -->|"吃住/维修/协同守城"| Outer
    Player -->|"接触/协防/或仅捡尸"| City
    City -->|"目击生成"| Legend["传说节点"]
    Outer -->|"传唱/失真"| Legend
    Caravan -->|"跨城传播 living_oral"| Legend
    Excav -->|"掘出 dead_text 重连"| Legend
```

### 3.2 两大模拟硬规则（零例外约束）

#### 硬规则 A：商队生成硬规则（`activeSettlementCount >= 2`）
- **规则定义**：仅当同一圈层或彼此具备安全陆路连通性的聚落簇中，活跃人类聚落（或文化节点）数量 **`activeSettlementCount >= 2`** 时，商队调度器才允许生成并维持跨城商队往返。
- **断链效应**：一旦该网络中活跃聚落因灾变、饥荒迁徙或主角清城而跌破 2 座（即 **`activeSettlementCount < 2`**），商队生成函数立刻返回空集，信息跨城通道物理切断。孤城内部的任何事件，在没有难民逃至第二座活城或外部挖掘队挖出遗物前，**绝对无法外传**。

#### 硬规则 B：天然入口避险选址规则（Natural Breach Avoidance）
- **规则定义**：`ring_alpha` 在地形演化中客观存在少量低能天然裂口（`naturalBreach`），供高机动探索者侦察绕行。但**隔离人类 Beta 城邦的选址效用函数**对任何天然裂口的距离赋予极强负权重：
  $$U_{\text{city\_site}}(x,y) = w_{\text{beta}} \cdot \text{BetaRichness} + w_{\text{water}} \cdot \text{Shelter} - W_{\text{breach}} \cdot \sum_{b \in \text{NaturalBreaches}} \exp\!\left(-\frac{d((x,y), b)}{\lambda}\right)$$
  其中惩罚系数 $W_{\text{breach}} \gg w_{\text{beta}}$（近天然入口处效用为极大负值）。
- **生态推论**：人类 Beta 城邦天生筑建在 Alpha 环带背风、厚实、远离天然裂口的稳固弧段之后，依托厚实 Alpha 墙体本身作为天然屏护；而高耐辐射的**硅-碳共生异种部落**则自然占据危险的天然裂口带。这意味着：**人类城邦在正常演化下不会轻易被天然裂口灌死；唯有当外部行动者（例如主角）强行在其附近 Alpha 环带破壁开洞时，城邦才会在毫无准备的背风面直面 Alpha 洪流！**

---

### 3.3 三大涌现博弈（Emergent Gameplay）严格推演与状态机

以下三大博弈**全程不弹出任何“是否救城 / 是否封洞 / 是否灭口”的 UI 选项框**，100% 由玩家在地图空间、行动顺序与目击范围中的真实物理行为涌现驱动。

```mermaid
stateDiagram-v2
    [*] --> BreachOpened: 玩家破壁穿过 ring_alpha 靠近 Beta 城邦
    BreachOpened --> SealedAndCleared: 离开/入城前主动封洞且清光尾随 Alpha
    SealedAndCleared --> SafePassage: 无洪流涌入，城邦安然无恙

    BreachOpened --> UnsealedLeak: 未封洞或未清尾随Alpha叠加音叉招怪
    UnsealedLeak --> PlayerEntersAndFights: 路线1 主角进城并肩作战
    UnsealedLeak --> PlayerAvoidsCity: 路线2 主角绝不进城也不暴露音叉

    PlayerEntersAndFights --> GolemHijacked1: Alpha强信号串频劫持Beta魔石人
    GolemHijacked1 --> JointVictory: 主角+守军击退失控魔石人与Alpha
    JointVictory --> UnlockSummon: 解锁 summon_beta_golem\n民众排斥而识大体者私放
    UnlockSummon --> WitnessCheck: 活口/商队是否保留至跨世?

    WitnessCheck --> DoombringerMyth: 路线1 有活口或商队传播\n百年失真为 TUNING_KEY_DOOMBRINGER
    WitnessCheck --> LegendErased: 路线3 商队外传前毁城或清城绝活口\nliving_oral 降为 dead_text

    PlayerAvoidsCity --> CityFallsOffscreen: 后台演化解城邦毁灭
    CityFallsOffscreen --> CorpseLootAndRiftMyth: 主角战后捡尸\n残碑记为 UNNAMED_RIFT_DEMON

    LegendErased --> FutureSilence: 活口绝迹且未写入他城 knownLegendIds\n且未掘出 dead_text -> 零敌意
    LegendErased --> ArchaeologyRevival: 后世挖掘队挖出 dead_text\n经遗文院/商队重连激活为 living_oral
```

---

#### 涌现路线 ①：无选项潜伏封洞口陷阱 → 共同应战解锁召唤物 → 百年失真传说反噬

1. **前置空间条件**：
   - 主角携带共鸣音叉晶钥穿过 `ring_alpha`，在靠近某座 `ring_beta` 隔离人类城邦的象限破壁开洞（生成 `BreachHazardRecord`，`sealed = false`）。
2. **隐形陷阱触发（零弹窗提示）**：
   - 玩家未在穿过后回填封堵缺口（`sealed = false`），或虽封口但未清理尾随穿过缺口的 Alpha 怪物（尤其是开启音叉高频探测导致 `tuningKeyNoiseField` 升高、吸引大量 Alpha 尾随）。
   - 玩家随后直接进入城邦交涉或休整。
3. **后台涌现灾难与串频劫持**：
   - 在接下来数回合的后台推进中，`BreachHazardRecord` 持续向城内倾泻 Alpha 能量与怪物；
   - Alpha 怪物群进入城防圈后，其高功率活性声子谐振场压制城邦的铜钟声控信号，**串频劫持无加密的粗糙 Beta 守城魔石人继电器**，导致守城魔石人当场倒戈攻击人类守军（**物理铁律检查**：Beta 晶块全程未复活为 Alpha，纯属声子串频劫持）。
4. **共同应战、主角主导改装与己方召唤物解锁时序**：
   - **战前无屏蔽前提**：战前城邦工匠**完全不懂**声子屏蔽技术，故全城 Beta 魔石人均裸奔并遭串频反水；
   - **共同应战与现场拆改（定量双阈值抗劫持闭环）**：身处城内的主角被卷入守城混战，与城邦守军（冷兵器/重甲/投石机部队）**共同应战**；期间主角凭借前世晶冕纪工程肌肉记忆，**现场亲自主导拆改一具瘫痪魔石人，为其加装「外层多层声子法拉第反射罩（标称衰减 $35\,\text{dB}$，工程公差 $35.0\text{–}35.05\,\text{dB}$，功率衰减系数约 $3162\text{–}3199\times$）+ 内层共鸣音叉晶钥三段式相位啁啾编码机械互锁匣（棘爪过载死锁阈值 $I_{\text{lockout}} = 5.0\,\text{W/m}^2$，远低于无屏蔽劫持阈值 $I_{\text{hijack}} = 10\,\text{W/m}^2$）」**。此处距离单位明确为**「2D 战斗棋盘格」（区别于 `world_sim` 每格 $0.4\text{–}0.5\,\text{km}$ 的大地图模拟格）**：在 $\ge 2$ 战斗格（$I_{\text{alpha,std}} \approx 10^2\text{–}10^3\,\text{W/m}^2$）下，穿罩残余噪声 $I_{\text{in}} \le 0.32\,\text{W/m}^2 \ll I_{\text{lockout}}$；在**相邻 $1$ 战斗格**（常规 Alpha 怪群近战接敌距离，$I_{\text{alpha,1cell}} \approx 4\times 10^3\,\text{W/m}^2$）下，穿罩残余噪声 $I_{\text{in}} \approx 1.26\,\text{W/m}^2 < 5.0\,\text{W/m}^2$；同时音叉通过定向耦合窗注入 $2.0\,\text{W/m}^2 \in [1.0, 5.0)$ 编码信号，故改装魔石人在路线①入侵现场及常规 Alpha 战（含相邻 $1$ 战斗格前排阻挡与反震）中**照常全功率作战，与城邦守军携手击退失控魔石人与 Alpha 怪群**；仅当承受**$<1$ 战斗格零距离贴脸高阶 Alpha Boss 过载脉冲或 `alpha_resonant_prism` 6 撞击全屏过载脉冲**（$I_{\text{extreme}} > 1.6\times 10^4\,\text{W/m}^2 \Rightarrow I_{\text{in}} > 5.0\,\text{W/m}^2$）时，才会触发 **1 回合「过载机械死锁」**（暂停主动协击但锁死为不可倒戈的前排盾墙与弹珠反弹跳板，0% 倒戈，下回合初发条复位簧自动解除死锁恢复作战）。城邦内**识大体的老工匠长老**在旁协力提供黄铜外壳与分格晶砖并见证其抗劫持且照常作战生效。
5. **战后因果暴露、排斥与当夜私放托付（唯一解锁时刻）**：
   - 战后清查现场时，守军发现城外破口方向与主角入城路径重合，且高阶牧师/守卫将 Alpha 突袭归咎于“携带异常晶钥的外来者引来了灾祸”。民众群情激愤要求处决/驱逐主角；
   - **当夜**，城邦中的**「识大体者 / 工匠长老」**感念主角方才并肩死战救城之恩，**暗中私放主角离城**；临别之际，长老将那具双方共同改装完成的原型控制匣秘密托付主角，正式、自然地解锁己方召唤物**「协防晶石巨人（`summon_beta_golem`）」**。
6. **百年失真与下世反噬（70–150 年后）**：
   - 只要该城邦存活（或有幸存者携带 `living_oral` 逃往他城，或通过 `activeSettlementCount >= 2` 的商队外传），在 70–150 年的跨世口述演化中：
     - “识大体者私放”“主角帮我们打退魔石人”“只是忘了封洞”等复杂细节随 `fidelity` 衰减而迅速脱落；
     - 唯一留存的高显著度核心符号被简化、神化并污名化为**「音叉即末日使者（`TUNING_KEY_DOOMBRINGER`）」**——传言只要看到那个手持共鸣音叉的无声之人现身，天灾与魔像疯魔便会紧随其后。
   - **跨世铁律后果**：**下一世**主角 24 岁觉醒后，即便提前学乖、在穿过 Alpha 环带时**把洞口封得严严实实且清光所有怪物**，只要主角带着或显露出「共鸣音叉晶钥」踏入该文化圈城邦的视野，守卫与民众依然会依据百年传说**先入为主地爆发敌视、拒门甚至围剿！**

---

#### 涌现路线 ②：无名灾变捡尸法（开洞不进城 → 放任毁城捡尸 → 零音叉关联）

1. **前置空间条件**：
   - 玩家同样在靠近 Beta 城邦的 Alpha 环带破壁开洞，甚至故意用音叉把大量 Alpha 引向缺口方向。
2. **关键行为约束（全过程零目击接触）**：
   - 玩家**绝不进入该城邦**；
   - 玩家**绝不与该城邦派出城外巡逻队或任何人类目击者发生接触**；
   - 玩家**绝不在任何人类视野半径（`witnessSightRadius`）内显露或激发音叉**。
3. **后台毁城与战后捡尸**：
   - 后台演化按完全相同的物理规则运作：Alpha 顺着缺口灌入城邦 → 城防 Beta 魔石人被强信号串频劫持内乱 → 城邦因无主角协助且无火器远程压制，在数回合内陷落毁灭（`status = 'destroyed'`）。
   - 城邦陷落后 Alpha 前缘因城内无持久地幔源井支撑逐渐耗尽退化（或散去）。玩家随后以“后来者”姿态潜入废墟，安然无恙地**捡尸收割**大量无序退极化的 Beta 矿料、冷锻金属与旧城遗物。
4. **零音叉关联的传说生成**：
   - 废墟残存碑刻与少数逃往外围的盲逃难民对这场灾变一无所知：他们从未见过主角，更不知道音叉的存在。
   - 因此，系统生成的 `LegendRecord` 锁定为 **`UNNAMED_RIFT_DEMON`（「裂隙无名恶魔降临」）**——记录为“某日背风晶壁突现裂隙，绿晶恶魔涌出，守城魔像发疯弑主”，**与主角及音叉保持严格零关联（`linksToTuningKey = false`）**。
   - **跨世后果**：下一世无论该传说如何流传百年，当代人类都只把它当作自然晶灾史诗，对主角携带的音叉**零先入为主敌意**（注：但玩家若不救城，本世自然也无法从该城邦获得 `summon_beta_golem` 的正常友好交付路径，需另寻他城或后续轮次）。

---

#### 涌现路线 ③：传说物理擦除 / 信息断链法（清城/毁城绝活口 → 退化死文本 → 商队断链 → 考古复燃）

1. **触发窗口与唯一形式化判据（零口径冲突）**：
   - 无论路线①已爆发，还是玩家在城邦产生任何不利于自己的目击记录（`living_oral` 刚在城内生成），只要在**信息写入其他任何活跃聚落的 `knownLegendIds` 之前**完成阻断与擦除，即可切断跨城扩散。
2. **物理擦除与载体降级规则**：
   - **本地降级（充分即时）**：一旦源发城邦活口绝迹（`livingWitnessCount === 0`），其仅存于该城的 `living_oral` 线索**立即降级为封存于废墟的 `dead_text`**（若同时摧毁物理档案载体则为 `eradicated`）；
   - **跨城阻断（必要合取条件）**：在源发城邦活口绝迹前，该传说**尚未通过商队或逃亡难民写入其他任何活跃聚落的 `knownLegendIds`**（其中 `activeSettlementCount < 2` 导致的商队停摆为保证其不外传的充分路径之一；抢在在途商队抵城前拦截清城同样等效）。
3. **地质掩埋与后世免敌意充要条件**：
   - 若随后经历跨世 70–150 年的地质热对流拼图滑移，该废墟区块发生温和沉降掩埋（`buried`），则连地表可见的 `dead_text` 也会一同压入地下岩层（不会破坏碑文；唯有极端剪切坍塌或人为焚毁才会转为 `eradicated`）。
   - **后世零敌意充要条件**：下一世新迁入文明对主角零敌意，当且仅当同时满足：① 源发城邦活口已绝迹；② 传说从未写入其他活跃聚落的 `knownLegendIds`；③ 后世挖掘队尚未掘出该旧址 `dead_text`。
4. **【信息重连 / 考古复燃闭环】**：
   - 若后世（哪怕相隔两三个纪元）某座新聚落或遗文院派出的 `ExcavationTeam` 恰好选址于此，并在回合推进中将 `excavationProgress` 推至 `1.0`、掘出并成功送回那份刻有“无声持叉者引来晶魔”的 `dead_text` 碑文：
     - 遗文院（如薇拉所在学派）或聚落长老将其破译公示，该传说**立即重新激活为 `living_oral`**；
     - 若此时连通走廊内 `activeSettlementCount >= 2`，商队会立刻把这份“百年前的考古实锤”重新铺向该文化圈，百年旧怨瞬间复燃！

#### 三路线严谨对比决策表

| 对比维度 | 路线 ① 潜伏陷阱与共同应战 | 路线 ② 无名灾变捡尸法 | 路线 ③ 传说物理擦除与断链 |
|---|---|---|---|
| **核心操作** | 开洞不封 + 进城引发混战 + 并肩击退 | 开洞不封 + **绝不进城/零目击/不亮音叉** + 战后捡尸 | 在传出前清城/毁城致活口绝迹 + 阻断商队 |
| **有弹窗选项吗** | **无**（纯空间行为驱动） | **无**（纯空间回避驱动） | **无**（纯消灭载体驱动） |
| **Beta 魔石人状态** | Alpha 强信号串频劫持反水（不复活） | Alpha 强信号串频劫持内乱毁城（不复活） | 同左或直接被人为摧毁 |
| **己方召唤物解锁** | **本世即时解锁** `summon_beta_golem` | 本世无法从该城解锁 | 视清城前是否已拿到屏蔽匣而定 |
| **传说 ID 与载体** | `TUNING_KEY_DOOMBRINGER` / `living_oral` | `UNNAMED_RIFT_DEMON` / `dead_text` 或无名口述 | `dead_text`（埋藏/封存）或 `eradicated` |
| **商队 `>=2` 影响** | 若同圈层/连通走廊 `>=2` 则迅速写入他城 `knownLegendIds` | 无关（内容与音叉零关联） | 须在传说写入其他活跃聚落 `knownLegendIds` 前绝活口（`active < 2` 为充分阻断路径之一） |
| **下世开局声望** | **即使提前封洞，带音叉入城仍遭敌视** | **零敌意**，被视为普通行者 | **零敌意**（直到挖掘队挖出 `dead_text` 才复燃） |

---

## §4 纯数据 Schema、状态机与 `src/world_sim/` 架构接入草案（AC-5 & AC-6 & AC-9）

> **隔离红线重申**：本节全部数据结构与函数原型均严格遵守 `src/world_sim/` 纯数据隔离原则——**不引用任何 DOM、Canvas、EventBus、`Game` 主类或音效/UI 状态**；所有随机过程必须显式注入确定性 `rng()`（对齐 `src/world_sim/rng.js`），保证同一初始状态与 `seed` 下逐回合与跨世演化 100% 可复现。

### 4.1 核心纯数据 Schema 定义（JSDoc / JSON 风格）

#### 1. `WorldEpochState`（顶层世界状态容器）
```js
/**
 * @typedef {Object} WorldEpochState
 * @property {number} eraIndex                当前文明轮次（第 0 年母图为 0）
 * @property {number} elapsedYears            自第 0 年以来的真实累积总年数
 * @property {number} turnCount               当前轮次内已推进的微观回合数
 * @property {number} width                   网格宽度（标准 50）
 * @property {number} height                  网格高度（标准 50）
 * @property {import('./cell.js').Cell[][]} grid 50x50 底层单元格矩阵（复用 cell.js）
 * @property {TectonicConvectionState} tectonics 地质热对流与拼图滑移状态
 * @property {TileFacilityLedger[]} facilities 全岛设施守恒总账（总数严格可溯源）
 * @property {SiteDiscoveryRecord[]} sites    遗址与迷雾认知态列表（? -> 揭名）
 * @property {SettlementRecord[]} settlements 人类聚落列表（含 ring_outer 与 ring_beta）
 * @property {CaravanRecord[]} caravans       跨城商队列表
 * @property {ExcavationTeamRecord[]} excavations 挖掘队列表
 * @property {BreachHazardRecord[]} breaches  Alpha 环带破壁缺口与自然裂口列表
 * @property {LegendRecord[]} legends         跨世传说生态账本
 * @property {PlayerWorldState} player        主角在世界模拟层中的纯数据投影
 */
```

#### 2. `TectonicConvectionState`（加速热对流与拼图格滑移模型）
```js
/**
 * @typedef {Object} PlateTile
 * @property {string} plateId                 唯一板块ID，如 "plate_beta_ne_01"
 * @property {'ring_core'|'ring_beta'|'ring_alpha'|'ring_outer'|'ring_coast'} ringId
 * @property {number} originMacroX            第0年初始宏观格坐标 X
 * @property {number} originMacroY            第0年初始宏观格坐标 Y
 * @property {number} currentMacroX           当前宏观格坐标 X（单世位移 <= 1）
 * @property {number} currentMacroY           当前宏观格坐标 Y（单世位移 <= 1）
 * @property {number} subsidenceDepth         当前沉降/拱出深度层（>0 掩埋，<=0 出露）
 * @property {boolean} isLockedAnchor         是否刚性锚定（ring_core (25,25) R_core=4 与码头基座为 true）
 *
 * @typedef {Object} TectonicConvectionState
 * @property {number} macroTileSize           单个拼图格包含的 Cell 边长（锁定为 5，切分 10x10 拼图格）
 * @property {PlateTile[]} plates             板块列表
 * @property {number} maxSingleEraShift       单世最大切向/正交滑移步数上限（锁死 <= 1 拼图格 = 5 单元格）
 * @property {{x:number,y:number}} coreAnchor 主城绝对锚点（锁死 {x:25, y:25}，R_core = 4）
 * @property {number} coreAnchorRadius        主城锚定半径（锁死 4）
 */
```

#### 3. `TileFacilityLedger`（全图设施守恒总账）
```js
/**
 * @typedef {Object} TileFacilityLedger
 * @property {string} facilityUid             全局唯一编号，如 "Y0-PIN-05"、"Y0-FURN-04" 或递增便携继任件 "PL-CAMP-PIN-1,-2..." / "PL-CAMP-FURN-1,-2..."
 * @property {'fac_pinboard'|'fac_fusion_furnace'|'fac_fractionator'|'fac_anvil'|'fac_alchemy_table'|'fac_trial_rig'|'fac_mantle_siphon'|'fac_relay_tower'|'fac_quarantine_pod'} facilityId
 * @property {'year0_canon'|'player_legacy'} origin 唯一合法来源（P2-a 原件重组复用 'year0_canon'；P2-b3 地下埋藏时由主角序章亲手用既有地表废料拼装，登记为 'player_legacy' 且绝不从 buried 拆件）
 * @property {'intact_base'|'damaged'|'buried'|'player_built'|'player_upgraded'|'destroyed_salvageable'} status 仅表征结构完好度与账本归属；严格三维正交原则：晶胆退化绝不改写 status，且任何 player_upgraded 跨世永久保持 'player_upgraded'
 * @property {boolean} hasPlayerUpgradeHistory 是否曾被前世玩家亲手改造升级（账本永久印记，支持寻回低成本复原）
 * @property {number} upgradeTier             历史最高改造等级（铁律：origin==='year0_canon' 且 !hasPlayerUpgradeHistory 时恒为 0）
 * @property {number} activeTier              当前世运行时可用阶位（Y0-PIN-05/PL-CAMP-PIN* 随迁震散扩展轨后运行态降回 0；待低成本复原后恢复为 upgradeTier）
 * @property {boolean} isDeepAnchored         是否深层基岩锚桩解耦（仅 7 座 fac_mantle_siphon 为 true，不随浅表拼图格平移）
 * @property {boolean} catalyticCoreDegraded  正交维度：依赖 Alpha 催化晶胆的熔炉是否因跨世断供退化为惰性 Beta（含 intact_base/player_built/player_upgraded 熔炉；绝不改写 status）
 * @property {boolean} [needsStructuralRepair] 正交维度：外壳受损待修标记（挖掘出土的 player_upgraded/player_built 与 P2-a/P2-b2 冷炉壳为 true）
 * @property {boolean} [isSuperseded]         是否已被后续继任便携件替代（双掩埋 P2-b3 时仅标记旧 buried 便携件，绝不移动其坐标）
 * @property {string|null} [supersedesUid]    若为递增继任便携件，记录其替代的已掩埋旧便携件 UID
 * @property {string|null} salvagePartsOrigin 若为击败外围精英或 P2-b3 主角亲手拼装的 player_built，记录地表废料来源（严禁填写 buried 设施 UID）
 * @property {string} plateId                 所在拼图板块 ID（非深锚设施随板块整块滑移）
 * @property {number} cellX                   当前格 X（isDeepAnchored===true 时偏摆恒在原点 ±1 格内；Y0-PIN-05/Y0-FURN-04 随 P1 迁运更新）
 * @property {number} cellY                   当前格 Y（isDeepAnchored===true 时偏摆恒在原点 ±1 格内；Y0-PIN-05/Y0-FURN-04 随 P1 迁运更新）
 * @property {number} burialDepth             掩埋深度（0=地表，1..3=地下待挖掘）
 * @property {number} lastTouchedEra          最近一次被玩家建造/改造/修复的纪元号
 */
```

#### 4. `SiteDiscoveryRecord`（迷雾遗址 `?` 揭示状态）
```js
/**
 * @typedef {Object} SiteDiscoveryRecord
 * @property {string} siteId
 * @property {'ring_outer'|'ring_alpha'|'ring_beta'|'ring_core'|'ring_coast'} ringId
 * @property {number} cellX
 * @property {number} cellY
 * @property {'unknown_fog'|'rumored'|'identified'} discoveryState
 * @property {string} surfaceHintKey          未揭名前的纯地貌描述键（如 "hex_honeycomb_ruin"）
 * @property {string|null} trueNameKey        揭名后真名键（未 identified 时对外视图只读 "?"）
 * @property {string[]} linkedFacilityUids    关联设施 ID 列表
 * @property {string[]} linkedLegendIds       关联埋藏 dead_text 传说 ID 列表
 */
```

#### 5. `SettlementRecord`、`CaravanRecord` 与 `ExcavationTeamRecord`
```js
/**
 * @typedef {Object} SettlementRecord
 * @property {string} settlementId
 * @property {'outer_migratory'|'beta_isolated'} cultureType
 * @property {'ring_outer'|'ring_beta'} ringId
 * @property {number} centerX
 * @property {number} centerY
 * @property {boolean} isActive                是否活跃（影响 >=2 商队硬规则）
 * @property {number} population
 * @property {number} foodStock
 * @property {number} foodNetPerTurn          由农田格、气候与 Alpha 侵蚀实时计算
 * @property {number} defenseRating           冷兵器/防爆弩/Beta魔石人综合战力
 * @property {number} betaGolemCount          可用守城 Beta 魔石人数量（仅 beta_isolated）
 * @property {number} hijackedGolemCount      当前被 Alpha 声子场串频劫持的魔石人数
 * @property {number} breachAvoidanceScore    建城时对天然裂口的避险距离验证分
 * @property {number} livingWitnessCount      城内知情活口数量（降为 0 则 living_oral 退化）
 * @property {number} hostilityToTuningKey    对音叉持有人先入为主敌意值 [0..100]
 * @property {string[]} knownLegendIds        当前持有的传说 ID
 *
 * @typedef {Object} CaravanRecord
 * @property {string} caravanId
 * @property {string} originSettlementId
 * @property {string} targetSettlementId
 * @property {{x:number,y:number}[]} routePath
 * @property {number} progressIndex
 * @property {number} pathHazardRating
 * @property {string[]} carriedLegendIds      随行携带传播的 living_oral 传说
 * @property {'en_route'|'arrived'|'wiped'} state
 *
 * @typedef {Object} ExcavationTeamRecord
 * @property {string} teamId
 * @property {string} sponsorSettlementId
 * @property {string} targetSiteId
 * @property {number} excavationProgress      [0..1]，达 1.0 时掘出 buried 设施与 dead_text
 * @property {boolean} hasReturnedWithIntel   是否已把出土死文本带回聚落/遗文院
 */
```

#### 6. `BreachHazardRecord`、`LegendRecord` 与 `PlayerWorldState`
```js
/**
 * @typedef {Object} BreachHazardRecord
 * @property {string} breachId
 * @property {'natural_breach'|'player_breach'} originType
 * @property {number} cellX
 * @property {number} cellY
 * @property {boolean} sealed                 玩家是否主动回填封洞
 * @property {number} trailingAlphaMonsters   尚未清理的尾随 Alpha 怪物数量
 * @property {number} leakFluxPerTurn         每回合向内环城邦方向渗漏的 Alpha 能量与怪群流量
 * @property {string|null} nearestCityId      受威胁的最近内环城邦 ID
 *
 * @typedef {Object} LegendRecord
 * @property {string} legendId
 * @property {'TUNING_KEY_DOOMBRINGER'|'UNNAMED_RIFT_DEMON'|'CITY_SAVIOR'|'SILENT_ANCESTOR_ARTIFICER'|string} motifCode
 * @property {'hostile_breach'|'benevolent_aid'|'neutral_catastrophe'} causalValence 因果性质：严防正面传说跨世反转为末日使者
 * @property {'living_oral'|'dead_text'|'eradicated'} medium
 * @property {boolean} linksToTuningKey       是否与主角/共鸣音叉晶钥绑定（路线②强制为 false）
 * @property {number} fidelity                因果保真度 [0..1]，低于 0.35 发生神化失真
 * @property {number} distortionLevel         口述失真度 [0..1]
 * @property {string[]} activeSettlementIds   正在口头传唱该传说的活跃聚落
 * @property {string|null} buriedSiteId       退化为 dead_text 时封存的遗址 ID
 * @property {boolean} isExcavated            是否已被后世挖掘队掘出并重连
 *
 * @typedef {Object} PlayerWorldState
 * @property {number} cellX
 * @property {number} cellY
 * @property {{x:number,y:number}} prevCampCoord 上一世结束时的主营地坐标（重型自造 fac_fractionator / fac_anvil 留守此处）
 * @property {boolean} hasTuningKey           固定 true（自第 1 世起携带）
 * @property {boolean} tuningKeyActiveScan    本回合是否开启高功率音叉探测（抬升招怪）
 * @property {boolean} tuningKeyExposedInSight 是否在人类目击者视野内显露音叉
 * @property {boolean} unlockedBetaGolemSummon 是否已解锁 summon_beta_golem
 * @property {number} tuningKeyNoiseEmission  当前格及邻格的声子回波吸引强度
 */
```

**`LegendRecord.causalValence` 确定性生成赋值规则（`assignLegendCausalValence(event)`，关闭 OB-3）**：
```js
/**
 * 在城邦围城/救城/毁城事件结算生成 LegendRecord 时，按物理因果确定性赋值（覆盖未清尾随 Alpha 分支，关闭 R3-04）：
 * @param {{ breachedByPlayer: boolean, breachSealed: boolean, trailingAlphaAtSeal: number, breachWasInvasionPath: boolean, playerWitnessedWithKey: boolean, isBlindAssemblyMiracle: boolean }} event
 * @returns {'hostile_breach'|'benevolent_aid'|'neutral_catastrophe'}
 */
export function assignLegendCausalValence(event) {
    // 1. 路线①：玩家开洞未封，或虽已封洞但未清光尾随 Alpha（trailingAlphaAtSeal > 0），且该缺口成为入侵路径并在城内被目击携带音叉 -> 强制 hostile_breach
    if (event.breachedByPlayer && (!event.breachSealed || event.trailingAlphaAtSeal > 0) &&
        event.breachWasInvasionPath && event.playerWitnessedWithKey) {
        return 'hostile_breach';
    }
    // 2. 路线②或无人目击自然灾变（未进城、未显露音叉）-> neutral_catastrophe（linksToTuningKey 恒为 false）
    if (!event.playerWitnessedWithKey) {
        return 'neutral_catastrophe';
    }
    // 3. 彻底封洞且清光尾随 Alpha 后正面协助守城，或第 3 世盲装校准震撼旁人的正向微传说 -> benevolent_aid（绝不反转为末日使者）
    return 'benevolent_aid';
}
```

---

### 4.2 确定性双主循环伪代码

#### 循环 A：微观回合后台自主迭代 `stepCampaignTurn(world, playerAction, params, rng)`
```js
export function stepCampaignTurn(world, playerAction, params, rng) {
    world.turnCount += 1;

    // 1. 结算主角本回合空间行为（移动/开启音叉探测/破壁/封洞/交涉/协防）
    applyPlayerWorldAction(world, playerAction);

    // 2. 更新底层 50x50 物理-气候-晶石-生物四层（对齐 engine.js 确定性顺序）
    //    注意：此处严格保证即便主角不在某区域，全图仍同步演化
    stepMantleAndSiphons(world, params, rng);
    stepClimateAndThunderstorms(world, params, rng);
    stepCrystalSixRolesAndIrreversibleBeta(world, params, rng); // ALPHA->BETA 单向不可逆
    stepBiosphereAndXenomorphs(world, params, rng);

    // 3. 破壁渗漏、音叉招怪与 Beta 魔石人串频劫持判定
    for (const breach of world.breaches) {
        if (breach.sealed && breach.trailingAlphaMonsters === 0) continue;

        const lureBoost = world.player.tuningKeyNoiseEmission > 0 ? params.tuningKeyLureFactor : 1.0;
        const inflow = computeBreachAlphaInflow(breach, world.grid, lureBoost);
        if (inflow <= 0 || !breach.nearestCityId) continue;

        const city = findSettlement(world, breach.nearestCityId);
        if (!city || !city.isActive) continue;

        // Alpha 强声子场串频劫持无加密 Beta 魔石人（严禁让 Beta 复活）
        const hijacked = computeCrossFreqHijack(inflow, city.betaGolemCount, params);
        city.hijackedGolemCount = Math.min(city.betaGolemCount, city.hijackedGolemCount + hijacked);

        const playerInCity = isPlayerInSettlement(world.player, city);
        if (playerInCity) {
            // 触发路线①：共同应战 -> 若击退则解锁 summon_beta_golem，并记录目击与私放结果
            resolveJointDefenseBeat(world, city, inflow, rng);
        } else {
            // 触发路线②后台毁城逻辑：绝无主角与音叉目击记录
            resolveOffscreenCitySiege(world, city, inflow, rng);
        }
    }

    // 4. 聚落粮水、饥荒、迁徙与清城擦除检查
    stepHumanSettlementsAndEvacuation(world, params, rng);

    // 5. 商队生成硬规则（activeSettlementCount >= 2）与传说扩散
    stepCaravansAndOralTransmission(world, params, rng);

    // 6. 挖掘队推进与 dead_text 考古复燃重连
    stepExcavationTeamsAndReconnection(world, params, rng);

    // 7. 若主角死亡（HP归零或寿终），返回跨世标志位
    return { triggerCrossEra: world.player.isDead };
}
```

#### 循环 B：宏观跨世集中演变 `stepCrossEraEvolution(world, yearsDelta, params, rng)`
```js
export function stepCrossEraEvolution(world, yearsDelta, params, rng) {
    // 硬边界断言：跨世尺度必须在 [70, 150] 年区间
    const years = Math.max(70, Math.min(150, yearsDelta));
    world.eraIndex += 1;
    world.elapsedYears += years;
    world.turnCount = 0;

    // 1. 加速地幔热对流驱动拼图格滑移（严守 R_core=4 双锚定、7座深层井解耦与径向序不变量）
    const convectionField = computeConvectionVectors(world.grid, world.tectonics, years);
    for (const plate of world.tectonics.plates) {
        if (plate.isLockedAnchor) continue; // ring_core (25,25) R_core=4 与码头基座绝对不动
        const shift = boundSingleEraShift(convectionField[plate.plateId], world.tectonics.maxSingleEraShift); // <= 1 拼图格 = 5 cell
        applySlidingPlateWithinRing(world, plate, shift); // 仅搬运 isDeepAnchored===false 设施；深层井留守原点±1摆动
        assertRadialRingOrderInvariant(plate, world.tectonics.coreAnchor);
    }

    // 2. 局部沉降掩埋（buried 不销毁）、挤压剪切坍塌破坏（destroyed_salvageable）与挤压拱出（unknown_fog '?'）
    updatePlateBurialShearAndExhumation(world, convectionField, rng);
    // 催化晶胆跨世退化（方案 A 严格三维正交模型，关闭 R4-02 & OB-4）：
    // status 仅表征物理结构完好度与账本归属；所有熔炉（含 intact_base / player_built / player_upgraded / buried / damaged）
    // 在跨世 70-150 年断供后，只置 catalyticCoreDegraded = true，绝不改写其 status！
    for (const fac of world.facilities) {
        if (fac.facilityId === 'fac_fusion_furnace') {
            fac.catalyticCoreDegraded = true;
        }
    }
    assertTotalFacilityConservation(world.facilities); // 严查设施总数守恒，未改造先天遗址 upgradeTier===0

    // 3. 70-150 年长周期晶石与气候快进（含 Alpha->dormant->BETA、自然裂口重塑、新一代外围生态构装体涌现）
    const macroTicks = Math.floor(years * params.macroTicksPerYear);
    for (let i = 0; i < macroTicks; i++) {
        stepMantleAndSiphons(world, params, rng);
        stepCrystalSixRolesAndIrreversibleBeta(world, params, rng);
    }
    spawnNewEraOuterNicheElites(world, params, rng); // 由当世浅层微渗漏与游离催化胆/流转散件涌现新一代外围3精英

    // 4. 百年口述传说失真、因果分流校验与信息断链清算
    for (const legend of world.legends) {
        if (legend.medium === 'living_oral') {
            legend.fidelity *= Math.exp(-params.oralDecayRate * years);
            legend.distortionLevel = Math.min(1, 1 - legend.fidelity);
            if (legend.fidelity < 0.35 && legend.linksToTuningKey) {
                if (legend.causalValence === 'hostile_breach') {
                    legend.motifCode = 'TUNING_KEY_DOOMBRINGER'; // 仅开洞招灾类因果失真为末日使者禁忌
                } else if (legend.causalValence === 'benevolent_aid') {
                    legend.motifCode = 'SILENT_ANCESTOR_ARTIFICER'; // 正面救城失真为正向神话，绝不反转为敌意
                }
            }
        }
        // 本地降级：源城活口绝迹立即转为 dead_text（仅当尚未写入其他活跃聚落 knownLegendIds 时全文化圈零敌意）
        if (legend.medium === 'living_oral' && countActiveHolders(world, legend) === 0) {
            legend.medium = legend.buriedSiteId ? 'dead_text' : 'eradicated';
        }
    }

    // 5. 永生设施再播种与迁徙营地确定性配发（R3-01 & R3-02 数学可证闭环）：
    //    在步骤 1-2 完成全部非深锚设施滑移、沉降与剪切更新后，基于全岛实时坐标构建排除集合 occupiedCoords，
    //    覆盖第 1..N-1 所有历史轮次除待 P1 迁运的 Y0-PIN-05/Y0-FURN-04 外的全部非掩埋、非压毁地表设施
    //    （涵盖 fac_fractionator/fac_anvil/fac_trial_rig/fac_alchemy_table/额外钉板与熔炉等一切地表可用设施）。
    const occupiedCoords = new Set(
        world.facilities
            .filter(f =>
                f.status !== 'buried' &&
                f.status !== 'destroyed_salvageable' &&
                f.facilityUid !== 'Y0-PIN-05' &&
                f.facilityUid !== 'Y0-FURN-04'
            )
            .map(f => `${f.cellX},${f.cellY}`)
    );

    // 5a. 新迁徙聚落按生存理性选址于水源开阔新垦地，严格避开 occupiedCoords 中的历代旧工坊废墟
    const validOuterCoords = getHabitableOuterCoords(world).filter(c => !occupiedCoords.has(`${c.x},${c.y}`));
    let spawnCoord;
    if (validOuterCoords.length > 0) {
        spawnCoord = selectMigratedOuterSettlementCoord(validOuterCoords, world, rng);
    } else {
        // 极端满图兜底（OB-10，实际 ring_outer 约 640 格不可达）：所有重型设施 100% 原地不动，
        // 迁徙聚落放宽宜居约束，从全外围圈非占用空地集合中选取距水源最近的空地格作为 spawnCoord
        const fallbackOuterCoords = getAllOuterCoords(world).filter(c => !occupiedCoords.has(`${c.x},${c.y}`));
        spawnCoord = pickNearestWaterCoord(fallbackOuterCoords, world, rng);
    }

    // 5b. Y0-TRIAL-04 固定位于外围「先遣/气候岗哨」? 遗址，绝不置入开局营地 spawnCoord
    ensureTrialRigAtOutpostRuin(world, 'Y0-TRIAL-04', spawnCoord);

    // 5c. 显式跨板块随迁例外清单：仅涵盖两类轻便基础炉具——
    //     ① 原厂轻便件 Y0-PIN-05 / Y0-FURN-04；② 处于地表且未被替代（!isSuperseded）的现役便携应急件 PL-CAMP-PIN* / PL-CAMP-FURN*
    //     （重型分馏仪、冷锻铁砧、试车台、炼金台等一切重型设施 100% 永久留守原板块坐标，绝不随迁）
    for (const [uid, fid, prefix] of [
        ['Y0-PIN-05', 'fac_pinboard', 'PL-CAMP-PIN'],
        ['Y0-FURN-04', 'fac_fusion_furnace', 'PL-CAMP-FURN'],
    ]) {
        const canonFac = world.facilities.find(f => f.facilityUid === uid);
        if (canonFac && (canonFac.status === 'intact_base' || canonFac.status === 'player_upgraded')) {
            // P1：地表完好或曾升级的原厂轻便件随聚落迁运至 spawnCoord，严格保留原 status（intact_base 或 player_upgraded）
            canonFac.cellX = spawnCoord.x;
            canonFac.cellY = spawnCoord.y;
            if (fid === 'fac_pinboard') {
                canonFac.activeTier = 0; // 70-150 年迁徙震动令精密音栓与扩展轨散落，运行态降回基础 4x3，保留 status 与升级履历
            } else {
                canonFac.catalyticCoreDegraded = true; // 仅置正交退化标记，绝不覆写 intact_base/player_upgraded
            }
        } else if (canonFac && (canonFac.status === 'damaged' || canonFac.status === 'destroyed_salvageable')) {
            // P2-a：地表受损/压毁原厂件搬至 spawnCoord，由 24 岁主角在序章消耗开局基础耗材完成简易复位（非免费跳变），复用原厂 UID（总数 +0）
            canonFac.cellX = spawnCoord.x;
            canonFac.cellY = spawnCoord.y;
            if (fid === 'fac_pinboard') {
                canonFac.status = canonFac.hasPlayerUpgradeHistory ? 'player_upgraded' : 'intact_base';
                canonFac.activeTier = 0;
                canonFac.needsStructuralRepair = false;
            } else {
                canonFac.status = canonFac.hasPlayerUpgradeHistory ? 'player_upgraded' : 'damaged';
                canonFac.needsStructuralRepair = true;
                canonFac.catalyticCoreDegraded = true; // 待杀精英 #1 装入晶胆并条件式修复外壳
            }
        } else {
            // P2-b（原厂件处于 buried 地下不可接触，绝不拆件）：
            // 地表去重上限：全岛地表非 buried、未被替代（!isSuperseded）的现役便携应急件 PL-CAMP-PIN* / PL-CAMP-FURN* 各最多 1 座；
            // 任何处于地下 buried 的便携件绝对不可接触、绝不搬出地表、绝不修改其坐标或 buried 状态！
            const activeLegacy = world.facilities.find(f =>
                f.facilityUid.startsWith(prefix) && f.status !== 'buried' && !f.isSuperseded
            );
            if (activeLegacy && (activeLegacy.status === 'player_built' || activeLegacy.status === 'player_upgraded')) {
                // P2-b1（地表现役便携件完好）：随聚落迁运至 spawnCoord，保留原 status 绝不覆写
                activeLegacy.cellX = spawnCoord.x;
                activeLegacy.cellY = spawnCoord.y;
                if (fid === 'fac_pinboard') {
                    activeLegacy.activeTier = 0;
                } else {
                    activeLegacy.catalyticCoreDegraded = true;
                }
            } else if (activeLegacy && (activeLegacy.status === 'damaged' || activeLegacy.status === 'destroyed_salvageable')) {
                // P2-b2（地表便携件受损或压毁）：绝不免费复原！搬运其地表残体至 spawnCoord，
                // 由 24 岁主角在序章消耗开局基础耗材完成简易复位（与 P2-a 同等付出修复代价），复用该便携件 UID
                activeLegacy.cellX = spawnCoord.x;
                activeLegacy.cellY = spawnCoord.y;
                if (fid === 'fac_pinboard') {
                    activeLegacy.status = activeLegacy.hasPlayerUpgradeHistory ? 'player_upgraded' : 'player_built';
                    activeLegacy.activeTier = 0;
                    activeLegacy.needsStructuralRepair = false;
                } else {
                    activeLegacy.status = activeLegacy.hasPlayerUpgradeHistory ? 'player_upgraded' : 'damaged';
                    activeLegacy.needsStructuralRepair = true;
                    activeLegacy.catalyticCoreDegraded = true;
                }
            } else {
                // P2-b3（无地表现役便携件 — 含首次进入或原厂件与旧便携件「双掩埋」同时 buried）：
                // 绝不触碰任何地下 buried 件（零位移、零拆件、零凭空出土）！
                // 若存在未替代的已掩埋旧便携件，仅对其账本标记 isSuperseded = true（坐标与 buried 状态寸步不动）
                const prevBuriedLegacy = world.facilities.find(f =>
                    f.facilityUid.startsWith(prefix) && f.status === 'buried' && !f.isSuperseded
                );
                if (prevBuriedLegacy) {
                    prevBuriedLegacy.isSuperseded = true;
                }
                const nextSeq = countFacilitiesWithPrefix(world.facilities, prefix) + 1;
                world.facilities.push(createHandAssembledPortableFacility({
                    facilityUid: `${prefix}-${nextSeq}`,
                    facilityId: fid,
                    origin: 'player_legacy',
                    status: 'player_built',
                    hasPlayerUpgradeHistory: false,
                    activeTier: 0,
                    catalyticCoreDegraded: fid === 'fac_fusion_furnace',
                    needsStructuralRepair: false,
                    isSuperseded: false,
                    supersedesUid: prevBuriedLegacy ? prevBuriedLegacy.facilityUid : null,
                    cellX: spawnCoord.x,
                    cellY: spawnCoord.y,
                    salvagePartsOrigin: 'surface_outer_scrap', // 严禁填写 buried 设施 UID
                }));
            }
        }
    }

    respawnAnchorNpcsAndProtagonistAtAge24(world, spawnCoord, params, rng);
}

/**
 * 击杀外围精英 #1 点亮 spawnCoord 冷炉的条件式状态转移（覆盖 Y0-FURN-04 与 PL-CAMP-FURN*，关闭 R4-02）
 * @param {TileFacilityLedger} furnace
 */
export function igniteSpawnFurnaceAfterElite1(furnace) {
    // 第一步：装入活性催化晶胆，炉火重燃
    furnace.catalyticCoreDegraded = false;
    // 第二步（条件式结构修复）：仅当 status === 'damaged' 时连同修缮外壳转回完好态；
    // 若其原为 'intact_base'、'player_built' 或 'player_upgraded'，status 严格保持原值绝不覆写！
    if (furnace.status === 'damaged') {
        furnace.status = furnace.origin === 'player_legacy' ? 'player_built' : 'intact_base';
    }
    furnace.needsStructuralRepair = false;
}
```

---

### 4.3 `src/world_sim/` 现有模块增量接入蓝图（纯设计草案）

> **注意**：下表仅用于指导后续工程实现阶段的增量模块对接，**当前专项阶段未修改任何源码或测试文件**。

| 现有/建议模块路径 | 对齐方式与增量接入点 | 纯数据隔离检查 |
|---|---|---|
| `src/world_sim/cell.js` | 在 `createCell()` 补齐 `alphaRole`、`alphaRoleAge`、`alphaDormantTicks`、`alphaRecentAbsorption`、`alphaRecentInflow`、`alphaRecentOutflow`（对齐 `world_sim_alpha_role_design.md`） | 仅数值/字符串默认值 |
| `src/world_sim/params.js` | 接入 `ALPHA_ROLE_CONFIG`、商队阈值 `minSettlementsForCaravan: 2`、跨世区间 `[70, 150]`、音叉招怪倍率 `tuningKeyLureFactor` | 纯常量配置对象 |
| `src/world_sim/engine.js` | 在组合子系统数组中挂载拟新增的 `tectonic_layer.js`、`settlement_economy.js` 与 `legend_ecology.js` | 保持“视图只拉取、引擎不推送” |
| `src/world_sim/crystal_layer.js` | 接入 `alphaRole` 六相倍率与 `dormant → BETA` 不可逆转化，增加 `applyCrossFrequencyHijack()` 纯函数供城邦读取 | 无 DOM / EventBus |
| `src/world_sim/bio_settlement.js` | 扩展文化节点统计 `countActiveHumanSettlements(world, ringId)` 作为商队 `>= 2` 硬守卫 | 纯读统计工具 |
| `tests/world_sim/`（拟新增测试蓝图） | 1. 同一 `seed` 下微/宏双循环 100% 确定性复现；<br>2. 跨 10 世拼图滑移后 `(25,25)`（`R_core=4`）与 7 座 `isDeepAnchored=true` 吸能井六边形骨架零散架且径向圈层序（含 `±2.5` 格离散边界容差）100% 保持；<br>3. `facilities` 总数严格等于 `year0_canon + player_legacy`，未经玩家改造的先天遗址（`!hasPlayerUpgradeHistory`）`upgradeTier === 0`，跨世后所有熔炉（含 `intact_base`/`player_built`/`player_upgraded`）仅置 `catalyticCoreDegraded === true` 绝不改写 `status`，且击杀精英 #1 仅将 `damaged` 恢复完好态而不覆写 `player_upgraded`；<br>4. `activeSettlementCount === 1` 时商队数组长度恒为 `0`；<br>5. 路线①②③在确定性输入下分别产生 `TUNING_KEY_DOOMBRINGER`、`UNNAMED_RIFT_DEMON (linksToTuningKey=false)` 与 `dead_text` 断链/复燃结果，**并专项断言「已封洞但 `trailingAlphaAtSeal > 0`（未清尾随 Alpha）致城邦遭袭且主角持音叉被目击 ⇒ `hostile_breach` ⇒ 百年失真为 `TUNING_KEY_DOOMBRINGER`」**；<br>6. 正面传说（`causalValence: 'benevolent_aid'`）跨世演化 150 年且 `fidelity < 0.35` 时，仅演变为 `SILENT_ANCESTOR_ARTIFICER`，绝不反转为 `TUNING_KEY_DOOMBRINGER` 或触发先入为主敌意；<br>7. **【R3-01 / R4-01 开局不变量与双掩埋/压毁封箱断言】**任意第 `N` 世（`N >= 1`）开局瞬间，`spawnCoord` 营地立即可用设施**恰为 1 座 `activeTier === 0` 的 `fac_pinboard` + 1 座 `catalyticCoreDegraded === true` 熄灭的 `fac_fusion_furnace`**，`fac_fractionator` / `fac_anvil` / `fac_trial_rig` / `fac_alchemy_table` 均不可用；显式覆盖四类边界与反例：**① 板块滑移后旧营地新坐标与候选 `spawnCoord` 潜在重合被 `occupiedCoords` 排除集准确过滤**；**② 第 `N-1` 与 `N-2` 世自造的 `fac_trial_rig` / `fac_alchemy_table` / 额外钉板与熔炉均被纳入 `occupiedCoords` 排除**；**③ 双掩埋（`Y0-*` 与 `PL-CAMP-*-1` 同时处于 `buried`）时，`buried` 设施零位移、零凭空出土，旧便携件仅记 `isSuperseded = true` 并由主角亲手拼装继任件 `PL-CAMP-*-2`（`supersedesUid = 'PL-CAMP-*-1'`, `status = 'player_built'`）**；**④ 便携件处于 `destroyed_salvageable`（或 `damaged`）时，绝不免费复原，须经 P2-b2 主角序章耗材复位，开局不变量依然 100% 成立**。 | 纯 Node/Vitest 数据断言，零浏览器依赖 |

---

## §5 Round 1 整改对照表（Opus 独立审计闭环）

| 缺陷/观察编号 | 修改位置 | 关闭说明 |
|---|---|---|
| **D-01** | `§0.2` 表、`§2.1` | 严格对齐 `03_charter` L48，将第 0 年原厂「浅矿开采水磨站」唯一归回 `ring_beta`；`ring_outer` 设施与路线改名为晚复种民用新建「外围碎矿引水碾坊」（非原厂设施），全文无跨圈层矛盾。 |
| **D-02** | `§0.2` 表、`§3.3` 路线①（步骤 4–5） | 统一三文档口径：战前城邦工匠完全不懂声子屏蔽技术；共同应战中由**主角主导拆改**瘫痪魔石人并加装多层声子法拉第反射罩 + 音叉啁啾机械互锁匣（识大体的老工匠长老协力），**当夜私放主角离城之际**由长老秘密托付解锁 `summon_beta_golem`。 |
| **D-04** | `§3.1` 第 9 条 | 废除“惰性晶块直接供能”混用措辞，统一对齐为「蜂窝分格低密预极化 Beta 晶砖匣」（微击凸轮诱发亚雪崩蠕变微放电 + 阻尼缓冲衬层确保 $a_{\text{core}} < a_{\text{crit}}$ 绝不链式殉爆）。 |
| **D-07** | `§4.1` `TileFacilityLedger`、`§4.2` `stepCrossEraEvolution` | 补齐 `hasPlayerUpgradeHistory`、`catalyticCoreDegraded`、`salvagePartsOrigin` 字段及跨世迁移逻辑：阐明 `Y0-PIN-05` 与 `Y0-FURN-04`（催化晶胆 70–150 年断供退化为 Beta 致冷炉熄灭）开局承接、前世自造设施留存寻回、以及外围新一代生态构装体守卫涌现与 #1 原厂修复 / #2#3 `player_built` 账本溯源。 |
| **D-08** | `§1.1` 子系统 7、`§3.3` 状态图 & 路线③ & 对比表、`§4.2` 步骤 4 | 彻底消除三套口径，统一为唯一形式化判据：源发城邦活口绝迹即本地降级 `dead_text`；全文化圈零敌意充要条件为「活口绝迹 ∧ 未写入其他活跃聚落 `knownLegendIds` ∧ 未被后世掘出」（`activeSettlementCount < 2` 仅为阻断外传的充分路径之一）。 |
| **D-09** | `§4.1` `LegendRecord`、`§4.2` 步骤 4、`§4.3` 测试蓝图 | 新增 `causalValence`（`hostile_breach` / `benevolent_aid` / `neutral_catastrophe`）；仅 `hostile_breach` 失真为 `TUNING_KEY_DOOMBRINGER`；`benevolent_aid` 失真为正面神话 `SILENT_ANCESTOR_ARTIFICER` 绝不反转为敌意；测试蓝图补齐 150 年正面传说不反转专项断言。 |
| **D-10** | `§1.2.1`–`§1.2.3`、`§4.1`、`§4.2` 步骤 1 | 主城锚定半径统一为 `R_core = 4`；明确全岛 7 座 `fac_mantle_siphon` 为深层地幔基岩锚桩解耦结构（`isDeepAnchored: true`，不随浅表板块平移，仅原地 `±1` 格微偏摆），保证六边形骨架永不散架；统一锁定 `macroTileSize = 5`、`Δmax = 1` 拼图格（`= 5` 单元格），消除 `6–8` 换算错误。 |
| **D-11** | `§1.1` 子系统 3 | 统一为唯一正典起源：晶冕纪生态地质观测副站工程共生种溢出 + 灾后在 `ring_beta` 矿尘与外环亚阈值 Alpha 脉冲压力下历经数百年～上千年适应性辐射。 |
| **D-13a** | `§1.2.2`、`§4.2` 步骤 2 | 明确常规温和沉降仅转 `buried`（绝不销毁）；唯有板块挤压剪切/剧烈坍塌带才会将设施压毁为 `destroyed_salvageable`（可回收散件，总数守恒）。 |
| **O-2 / O-3 / O-5 / O-7** | `§4.1` & `§4.3`（O-2）、`§1.1` 子系统 4（O-3）、`§0.2` & `§1.1` & `§1.2` & `§2.2`（O-5）、`§1.1` 子系统 2（O-7） | **O-2**：统一限定 `!hasPlayerUpgradeHistory` 的 `year0_canon` 恒为 `upgradeTier === 0`；**O-3**：外围防线改写为配普通铁簇的重型机械床弩；**O-5**：全篇统一写清中环 6 座 + 主城 1 座 = 共 7 座吸能井；**O-7**：删除 `storedEnergy <= 0` 直接跳步转 `BETA` 捷径，严守 `ALPHA → dormant → BETA` 基线路径。 |

---

## §6 Round 2 整改对照表（Round 3 闭环对齐）

| 缺陷/观察编号 | 修改位置 | 关闭说明 |
|---|---|---|
| **D-07** | `§2.1`、`§4.1` `TileFacilityLedger` / `PlayerWorldState`、`§4.2` 步骤 5a–5c、`§4.3` 断言 7 | 废除“固定死坐标承接”，落地确定性迁徙配发规则：**P1**（`Y0-PIN-05` 与 `Y0-FURN-04` 随聚落迁运至 `spawnCoord`，升级钉板因迁徙震散扩展轨而运行态降回 `activeTier = 0` 但保 `hasPlayerUpgradeHistory = true`，冷炉 `catalyticCoreDegraded = true` 熄灭）、**P2**（掩埋/压毁时就近外围废件拼装登记为 `player_legacy` 不增发 48 原厂定额）、前世重型 `fac_fractionator`/`fac_anvil` 100% 留守 `prevCampCoord`（重合时强制 `buried`/`damaged`）、`Y0-TRIAL-04` 固定在外围先遣岗哨 `?` 遗址（非开局营地），并新增断言 7 锁定任意第 N 世开局仅基础钉板 + 熄灭冷炉可用。 |
| **N-03** | `§0.2` 表、`§3.3` 路线①（步骤 4） | 同步定量双阈值闭环：外层多层反射罩提供 $\ge 35\,\text{dB}$ 衰减，常规交战距离 Alpha 场衰减后 $I_{\text{in}} \le 0.32\,\text{W/m}^2 \ll I_{\text{lockout}} = 5.0\,\text{W/m}^2$，召唤物与城邦守军照常全功率作战；仅贴脸（$<1$ 格）高阶 Alpha Boss 过载脉冲或 `alpha_resonant_prism` 6 撞击脉冲（$>1.6\times 10^4\,\text{W/m}^2$）触发 1 回合过载死锁盾墙与跳板并自动复位（0% 倒戈）。 |
| **OB-2** | `§1.2.3` 不变量 2、`§4.3` 断言 2 | 明确 `5×5` 拼图格 `ringId` 按 25 个子单元格多数归属判定，径向序不变量容许 `±macroTileSize / 2 = ±2.5` 格离散边界几何容差，严禁异圈层板块越界置换。 |
| **OB-3** | `§4.1` `assignLegendCausalValence` | 补充确定性因果性质赋值规则：开洞未封为入侵路径且城内目击携带音叉 $\Rightarrow$ `hostile_breach`；无目击自然/路线②灾变 $\Rightarrow$ `neutral_catastrophe`；正规封洞救城或第 3 世盲装微传说 $\Rightarrow$ `benevolent_aid`（绝不反转为末日使者）。 |
| **OB-4** | `§4.1` `TileFacilityLedger`、`§4.2` 步骤 2、`§4.3` 断言 3 | 明确所有熔炉（含 `player_upgraded`）跨世 70–150 年断供均触发 `catalyticCoreDegraded = true`，前世升级版熔炉寻回结构修复后仍须补装 1 枚活性催化晶胆方可点火。 |

---

## §7 Round 3 整改对照表（含正文精确行号）

| 缺陷/观察编号 | 精确修改位置（UTF-8 行号） | 关闭说明 |
|---|---|---|
| **R3-01** | L185（`§2.1`）、L692–716（`§4.2` 步骤 5–5a）、L797（`§4.3` 断言 7） | 彻底删除原 `rng() < 0.5` 非物理强制掩埋/震损守卫；在步骤 1–2 板块滑移与沉降更新后，构建全岛历代除 `Y0-PIN-05`/`Y0-FURN-04` 外的全部非掩埋非压毁地表设施实时坐标排除集 `occupiedCoords`（L696–705），`selectMigratedOuterSettlementCoord` 严格排除 `occupiedCoords`（L708–711），满图兜底改归档至相邻 1 格营外旧址区（L713–716）；L797 断言 7 显式覆盖滑移后重合与前世 `fac_trial_rig`/`fac_alchemy_table` 等两类反例。 |
| **R3-02** | L440–449（`§4.1` `TileFacilityLedger`）、L651–662（`§4.2` 步骤 2）、L721–778（`§4.2` 步骤 5c）、L797（`§4.3` 断言 3 & 7） | 确立三维正交状态模型：任何 `player_upgraded` 设施跨世永久保持 `status === 'player_upgraded'` 不被覆写（L443、L653–661、L730、L743、L746、L770）；P1 显式声明仅限 `Y0-PIN-05`/`Y0-FURN-04` 且仅接纳 `intact_base \| player_upgraded`，杜绝免费修 `damaged`（L729）；P2-a 地表受损件由主角序章耗材重组复用 `year0_canon` UID（L738–748）；P2-b 地下 `buried` 绝不拆件，由主角序章亲手用既有地表废料拼装（`origin: 'player_legacy'`）并按岛内唯一槽 `PL-CAMP-PIN`/`PL-CAMP-FURN` 去重（L749–777）。 |
| **R3-04** | L554–569（`§4.1` `assignLegendCausalValence`）、L797（`§4.3` 断言 5） | `assignLegendCausalValence(event)` 入参新增 `trailingAlphaAtSeal: number`，将 `hostile_breach` 判定修改为 `event.breachedByPlayer && (!event.breachSealed \|\| event.trailingAlphaAtSeal > 0) && event.breachWasInvasionPath && event.playerWitnessedWithKey`（L558–563）；L797 断言 5 新增「已封洞但 `trailingAlphaAtSeal > 0` 致城邦遭袭且主角持音叉被目击 ⇒ `hostile_breach` ⇒ `TUNING_KEY_DOOMBRINGER`」专项断言。 |
| **R3-06** | L443（`§4.1`）、L738–777（`§4.2` 步骤 5c）、L797（`§4.3` 断言 7） | 全文统一使用 `status` 字段（0 处 `state:` 残留）；P2-b 兜底冷炉壳三文档统一锁定为 `status: 'player_built', catalyticCoreDegraded: true`（L759–761、L797）；P2-a 原厂重组冷炉壳为 `status: 'damaged', catalyticCoreDegraded: true`（L746–747）。 |
| **OB-5 / OB-6** | L50（`§0.2`）、L327（`§3.3` 路线①步骤 4） | 同步更新外层屏蔽罩「标称衰减 $35\,\text{dB}$（工程公差 $35.0\text{–}35.05\,\text{dB}$，功率衰减系数约 $3162\text{–}3199\times$）」，并显式注明距离单位为「2D 战斗棋盘格」、补全相邻 $1$ 战斗格（$4\times 10^3\,\text{W/m}^2 \to 1.26\,\text{W/m}^2 < 5.0$）照常全功率作战档位。 |

---

## §8 Round 4 整改对照表（含正文精确行号）

| 缺陷/观察编号 | 精确修改位置（UTF-8 行号） | 关闭说明 |
|---|---|---|
| **R4-01** | L185（`§2.1`）、L440–452（`§4.1` `TileFacilityLedger`）、L721–809（`§4.2` 步骤 5c）、L843（`§4.3` 断言 7） | ① 显式随迁例外清单明确包含原厂轻便两件 `Y0-PIN-05`/`Y0-FURN-04` 与地表未替代现役便携应急件 `PL-CAMP-PIN*`/`PL-CAMP-FURN*`（重型设施 100% 留守原板块，L185、L721–723）；② 去重上限精确为「全岛地表非 `buried`、未被替代（`!isSuperseded`）的现役便携件各最多 1 座」（L753–757）；③ P2-b 严格按 `activeLegacy.status` 分三支：P2-b1 完好随迁（L758–766）、P2-b2 受损/压毁由主角序章耗材复位绝不免费复原（L767–780）、P2-b3 双掩埋时绝不搬动或拆解 `buried` 件，仅对旧件置 `isSuperseded = true` 并由主角亲手以地表废料拼装递增序号继任件记 `supersedesUid`（L781–807）；④ L843 断言 7 显式覆盖「双掩埋」与「便携件 `destroyed_salvageable`」验证。 |
| **R4-02** | L121（`§1.1` 子系统 5）、L443/L448–449（`§4.1`）、L654–661（`§4.2` 步骤 2）、L728–750（`§4.2` P1/P2-a）、L814–827（`igniteSpawnFurnaceAfterElite1`）、L843（`§4.3` 断言 3） | 全面落地**方案 A 严格三维正交模型**：① 彻底删除原步骤 2 把 `intact_base`/`player_built` 熔炉改为 `damaged` 的代码，跨世只置 `catalyticCoreDegraded = true` 不改 `status`（L654–661）；② 由此地表完好 `Y0-FURN-04` 自然命中 P1 保持 `status: 'intact_base', catalyticCoreDegraded: true`（L729–737）；③ P2-a 钉板复位保留 `hasPlayerUpgradeHistory ? 'player_upgraded' : 'intact_base'`（L742–745），冷炉壳保留 `hasPlayerUpgradeHistory ? 'player_upgraded' : 'damaged'` + `needsStructuralRepair = true`（L746–750）；④ 新增 `igniteSpawnFurnaceAfterElite1` 条件式点亮（L818–827），仅 `damaged` 转完好态、`intact_base`/`player_built`/`player_upgraded` 保持原值；⑤ L121 明确 `buried` 出土 `status = hasPlayerUpgradeHistory ? 'player_upgraded' : (origin === 'player_legacy' ? 'player_built' : 'damaged')` + `needsStructuralRepair = true`。 |
| **OB-10** | L711–716（`§4.2` 步骤 5a） | 删除 `relocateSurfaceFacilitiesToAdjacentOldSiteCell`，改为极端满图兜底时所有重型设施 100% 原地不动，聚落放宽宜居约束从 `getAllOuterCoords(world)` 非占用空地选最近水源格。 |

---

## §9 Round 5 整改对照表（含正文精确行号）

| 缺陷编号 | 精确修改位置（UTF-8 行号） | 关闭说明 |
|---|---|---|
| **`R5-01`** | L185（`§2.1`） | 将 `occupiedCoords` 正文表述精确对齐为「避开历代除待 P1 迁运的 `Y0-PIN-05`/`Y0-FURN-04` 外的全部非掩埋、非压毁地表旧设施坐标（现役地表便携件 `PL-CAMP-PIN*`/`PL-CAMP-FURN*` 仍保留在 `occupiedCoords` 内、绝不从排除集豁免）」，与同文 L694–704 伪代码、`04` L322 及 `06` L201 100% 一致，同时不回退 R4-01 显式跨板块随迁例外清单。 |
