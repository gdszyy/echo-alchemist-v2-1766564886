# 《Echo Alchemist（回响炼金师）》敌人属性体系、中后期机制怪演进与推位移硬核评估（SSOT）

> **文档角色**：敌人属性体系、全圈层机制怪演进蓝图与「推动敌人位移」专项评估唯一事实源（Enemy Attributes, Mechanics & Knockback Evaluation SSOT）  
> **对齐基准**：  
> - `docs/design/world-march/00_system_experts_charter_and_ac.md`（§0、§1、§2 之 AC-1、AC-5、AC-6、AC-8）  
> - `docs/design/campaign/04_crystal_physics_and_island_canon.md`（晶石硬科幻物理正典、Beta 双保险闭环、Alpha 串频劫持、50×50 孤岛母图、48 座原厂定额）  
> - `docs/design/campaign/05_dynamic_world_sim_and_legend_ecology.md`（动态世界模拟与生态演化）  
> - `docs/design/campaign/06_ring_progression_bosses_and_emergent_campaign.md`（五大圈层、17 位 Boss 生态池与内环零枪械铁律）  
> **正典与工作边界声明**：  
> 1. 严守时代称呼铁律：**「晶冕纪」**（旧时代，严禁称“黄金时代”）、**「永恒时代」**（核心设施与权限门）、**「晚复种时代」**（主角苏醒的当代）。  
> 2. 严守正典隔离边界，绝不混入任何外部姊妹晶石世界观专名；严守内环（`ring_beta`）**100% 零枪械远程**铁律。  
> 3. 本文档为纯设计定稿，未修改任何 `src/`、`tests/`、`docs/design/campaign/01..07_*.md` 或其他专家文档。

---

## §0 跨文档共享契约锁定表（AC-8 验收基准）

为确保 `01_*` ~ `04_*` 四份系统专家文档 100% 字面一致，本文严格消费并锁定以下共享契约：

| 契约类别 | 标准字段 / 枚举 / 常量 | 锁定规范 |
|---|---|---|
| **大地图坐标** | `worldCoord = { gx, gy }` | `gx ∈ [0, 49], gy ∈ [0, 49]`，对齐 `50×50` 孤岛母图 |
| **五大空间圈层** | `ringId` | `'ring_outer' \| 'ring_alpha' \| 'ring_beta' \| 'ring_core' \| 'ring_coast'` |
| **格子模式** | `cellMode` | `'settlement_town' \| 'wild_march' \| 'ruin_site' \| 'rift_gate' \| 'core_sanctum'` |
| **战场网格与步距** | `BATTLE_COLS = 6`<br>`BATTLE_VISIBLE_ROWS = 9`<br>`ROWS_PER_WORLD_CELL = 8` | 顶部生成行 `row = 0`，防线底线 `row = 8`；`1 marchRow = 1 战场纵向行（6 列网格）`；常规补线（场上剩余敌群 `< 2~3` 行）前推 `1~2` 行；清屏赶路一次前推 `4~8` 行；支持顶部（`row = 0`）+ 左右两侧（`col = 0/5`, `row ∈ [1,4]`）切入入场 |
| **消费 `01_*` `WorldCellRecord` 字段** | `terrain.*`<br>`climate.*`<br>`crystal.*`<br>`ecology.*` | `terrain.{biomeId, altitude, slope, groundType, waterLevel}`<br>`climate.{temperature, humidityIndex, windX, windY, climatePotential, crystalClimateCharge, hasThunderstorm}`<br>`crystal.{cellType, alphaRole, alphaDensity, betaDensity, ionization, seismicPulse, sporeMist}`<br>`ecology.{factionId, tribeId, enemyPoolIds, threatLevel, bossPresenceIds}` |
| **消费 `04_*` `BattleTileType` 枚举** | `BattleTileType` | `open_ground \| ruin_wall \| destructible_pillar \| npc_camp_shelter \| crystal_vein \| high_ground \| low_basin \| water_channel \| waystone_beacon`；严守每横行 `passableColsCount >= 2` 防堵死不变量 |
| **17 位 Boss ID 全锁死** | `boss_*` | `boss_watermill_warden`, `boss_outpost_automaton`, `boss_slag_forger`, `boss_ignis`, `boss_glacies`, `boss_devourer`, `boss_viridis`, `boss_tesla`, `boss_chimera`, `boss_micro`, `boss_tribe_chieftain`, `boss_resonance_behemoth`, `boss_hijacked_golem`, `boss_custos`, `boss_ouroboros`, `boss_arche`, `boss_quarantine_leviathan` |

---

## §1 敌人属性体系的必要性论证与玩法设计（AC-5 前半）

### 1.1 明确裁定：敌人必须带属性，但严禁硬免疫死局

**裁定结论：敌人应当全面引入晶石物理属性体系（`enemyElement`），但必须执行「软抗性 + 机制破防 + 弱点加速」三原则，绝对禁止“100% 属性免疫”与“未带特定属性即刮痧死局”。**

在传统数值塔防或回合制 RPG 中，敌人带属性常沦为“火打草翻倍、火打水 0 伤害”的强迫换装税。但在《Echo Alchemist》的**空间连续行军 × 弹珠物理碰撞 × 研磨钉板构筑**架构下，敌人属性化具有不可替代的系统价值：
1. **将“世界模拟环境”与“弹珠微观战斗”真正焊接**：大地图格子的温度、雷暴、水渠、Alpha/Beta 密度不再只是背景贴图，而是直接决定当前区块敌人的元素共振态。
2. **激活 `fac_pinboard`（研磨钉板）的战前调频价值**：玩家在进入新区块前通过环境端倪预判敌群属性，主动在钉板调换音栓极化方向（如由 `pyro` 改插 `cryo` 或 `pierce`），使“构筑选择”具有明确的战术指向性。
3. **加速“清屏赶路”心流**：克制属性不是“能不能打死”的门槛，而是**“3 回合磨死（前推 1~2 行）”与“1 回合瞬破机制清屏（一次赶路前推 4~8 行）”**的效率分水岭。

#### 不可逾越的四条设计红线（防体验崩坏铁律）
| 红线编号 | 规则名称 | 硬性数值与机制约束 | 违例后果（禁止出现） |
|---|---|---|---|
| **R-1** | **软抗性地板原则** | 任何敌人的常规属性抗性倍率下限锁死为 **`0.65x`**（仅极少数特殊护盾在未破除前对非克制直伤为 `0.50x`，且必带非元素破盾途径） | 严禁出现 `0x` 免疫、`0.1x` 刮痧或“非火不破”的死局 |
| **R-2** | **弱点与共振激励上限** | 属性克制基础伤害倍率为 **`1.35x` ~ `1.50x`**；触发硬科幻环境/元素反应连锁时额外提供破甲、溅射或机制瘫痪窗口 | 避免单靠属性倍率碾压机制本身，保留弹珠物理碰撞（`bounce/pierce/scatter/laser`）的核心地位 |
| **R-3** | **全构筑保底击杀窗口** | 所有机制怪的特殊减伤/再生/护盾，**必须至少提供 1 条纯物理或通用交互破局路径**（如高频撞击次数破盾、利用 `BattleTileType` 地形反震、等待蓄力后摇暴露核心） | 防止纯物理流（`pierce`/`bounce`/`sword`）在未刷到元素钉时卡死在某格 |
| **R-4** | **同屏信息低熵原则** | 同一敌方单位最多拥有 **1 个主属性标签（`enemyElement`）**，通过外轮廓色温、晶簇材质与头顶 1 枚高对比微图标一眼识别 | 严禁“火+冰+电+毒四抗性词条堆砌”，保持经典肉鸽上手即爽的可读性 |

---

### 1.2 标准敌人属性模型（`enemyElement`）与弹珠克制/共振表

#### 1.2.1 敌人属性枚举定义
```ts
export type EnemyElement =
  | 'none'            // 无属性：纯物理血肉/普通矿渣/基础守军
  | 'pyro'            // 热能过载：地热渗漏体、熔炉畸变体、高热晶簇
  | 'cryo'            // 低温脆晶：冻裂矿骸、极寒凝结体
  | 'lightning'       // 高压电弧：强电离导体、雷暴共生体
  | 'venom'           // 孢雾蚀液：腐蚀菌群、毒化有机晶怪
  | 'alpha_resonant'  // 活性声子：纯 Alpha 高相干声子场单位（collector/conduit/frontier 核心体）
  | 'beta_inert';     // 惰性硅甲：高密度 Beta 矿化护壳、硅-碳共生重甲与城邦魔石人
```

#### 1.2.2 `enemyElement` × 玩家弹珠 10 属性克制与共振交互矩阵
> **玩家弹珠属性来源对齐**：严格对应 `src/config.js` 与 `src/entities/enemy.js` 既有构筑轴——4 大元素通道（`pyro` / `cryo` / `lightning` / `venom`）+ 6 大物理/形态通道（`pierce` 穿透 / `bounce` 弹射 / `laser` 激光 / `scatter` 散射 / `wind` 旋风 / `sword` 飞剑，注：源码中 `sword` 对应 `flying_sword`）。

| `enemyElement` | 弱点克制（`1.40x` 伤 + 破机制） | 抗性减免（`0.65x` 伤，不免疫） | 物理/形态通道特化交互（`pierce / bounce / laser / scatter / wind / sword`） |
|---|---|---|---|
| **`none`**（无属性） | 无（全属性 `1.00x`） | 无 | 标准受击反馈；`scatter`/`sword` 高频清杂效率极高 |
| **`pyro`**（热能过载） | **`cryo`**（骤冷热震碎甲，清除过热蓄能）<br>**`wind`**（强对流抽散积热，抑制自燃） | `pyro`（`0.65x`，但仍可叠加温度触发外部过热上限爆裂） | `pierce` 可直接贯穿高温外壳命中低耐热内核；在 `water_channel` 中热震反应翻倍 |
| **`cryo`**（低温脆晶） | **`pyro`**（高温融解脆化冰壳，破除减伤）<br>**`pierce`**（应力集中沿晶界劈裂脆化壳） | `cryo`（`0.65x`，不免疫减速之外的直伤） | `bounce` 连续撞击可在低温脆晶表面产生“二次碎裂”小范围溅射 |
| **`lightning`**（高压电弧） | **`cryo`**（低温降低电导率，抑制电弧链跳）<br>**`venom`**（触发既有 `electro_corrosion` 闪毒腐蚀，消耗其电荷） | `lightning`（`0.65x`，且可能为部分导体充能——见机制怪设计） | `bounce` / `sword` 多次接地撞击可强行泄放电荷；`laser` 不传导额外电弧，安全输出 |
| **`venom`**（孢雾蚀液） | **`pyro`**（触发既有 `combustion` 爆燃，焚毁孢囊并清除再生）<br>**`laser`**（高能光束瞬间气化毒雾层） | `venom`（`0.65x`） | `wind` 可吹散其周身 `sporeMist` 毒雾光环，剥夺其闪避/回复增益 |
| **`alpha_resonant`**（活性声子） | **`lightning`**（高频电磁干扰其拓扑声子带隙）<br>**`laser`**（高能相干光束打断其声子驻波）<br>**`sword`**（高频斩击切断 `conduit` 输能脉） | `none` 以外单次低伤弹珠略受声子偏转（`0.75x`） | **`bounce`** 弹道在强声子场中会被轻微折射，但每次弹跳都同步削减其声子相位稳定度 |
| **`beta_inert`**（惰性硅甲） | **`pierce`**（高贯穿应力击穿多晶硅酸盐层）<br>**`venom`**（沿晶界微裂纹化学蚀入）<br>**`pyro`**（高温诱发硅-碳晶甲热膨胀龟裂） | `scatter` 低单伤散射（硅甲单次阈值减伤，降至 `0.65x`） | 符合 `campaign/04` 物理铁律：**Beta 永不导电复活**，`lightning` 仅对硅甲内含的继电器/有机内脏有效（`1.00x`），绝不引发 Beta 活化 |

---

### 1.3 四大核心维度论证：属性体系如何重构战斗体验

#### 维度 ①：抗性/弱点与构筑策略分化（激活 `fac_pinboard` 实时调频）
- **现有痛点**：若敌人全员无属性，玩家只需无脑堆叠单一最高 DPS 公式（如无限 `scatter + bounce`），导致 `fac_pinboard` 研磨钉板沦为一次性固定摆盘。
- **属性化收益**：通过将 5 大圈层的敌群与 `enemyElement` 强绑定，玩家必须保持**“1 套主输出轴 + 1 套副属性对策轴”**的弹性配装。例如面对 `ring_beta` 高比例 `beta_inert` 硅甲部队时，纯 `scatter` 刮痧效率下降至 `0.65x`，迫使玩家在战前研磨钉板中混入 `pierce`（穿透音栓）或 `venom`/`pyro` 音栓，或利用 `fac_alchemy_table` 的九宫格符文切换元素权重，直接放大构筑深度。

#### 维度 ②：与 `WorldCellRecord` 场地气候/地形的共振交互
属性不是孤立贴在怪物身上的标签，而是**大地图环境参数在战场上的物理显影**。敌人属性直接消费 `01_*` 的 `WorldCellRecord` 与 `04_*` 的 `BattleTileType`：

| 环境来源字段（`01_*` / `04_*`） | 触发条件 | 对 `enemyElement` 与玩家弹珠的战场共振规则 |
|---|---|---|
| `climate.hasThunderstorm === true` 或 `crystal.ionization >= 0.7` | 雷暴格 / 强电离区 | 1. 场上 `lightning` 敌怪获得电弧护膜，但玩家 **`lightning` 弹珠链跳次数 `+2`**；<br>2. 弹珠命中 `crystal_vein`（晶脉格）或 `water_channel`（水渠格）时，自动向周围 1 格内所有敌怪释放感生电弧（`0.35x` 链伤）。 |
| `BattleTileType === 'water_channel'` 或 `terrain.waterLevel >= 0.4` | 水渠 / 浅滩格 | 1. 站在水渠中的敌怪受 **`cryo`** 命中时，冰冻持续时间 `+1` 回合且触发**「冻裂易伤（+25% 物理/穿透伤害）」**；<br>2. 受 **`lightning`** 命中时，整条连通水渠上的敌怪共享 `50%` 传导伤害；<br>3. `pyro` 攻击水渠产生高温蒸汽幕，短暂致盲远程单位但削弱 `pyro` 燃烧层数。 |
| `climate.temperature <= -10` | 极寒低温区 | 强化 `cryo` 脆化效果：任何敌怪被 `cryo` 叠满层数后触发**「晶界脆断」**，下一发 `pierce`/`sword` 伤害提升 `1.50x`；同时抑制 `pyro` 敌怪过热速度。 |
| `climate.temperature >= 45` 或 `crystal.alphaRole === 'frontier'` 高热前缘 | 炙热矿区 / 侵蚀前缘 | `pyro` 敌怪热能积累加速，但玩家用 **`pyro`** 引燃非 `pyro` 敌怪时，`combustion` 爆燃范围扩大至周围 1 格；`cryo` 弹珠命中高温 `pyro` 敌怪触发**「剧烈热震」**直接打掉 `1` 层护盾。 |
| `crystal.sporeMist >= 0.5` | 高浓度孢雾区 | `venom` 敌怪在孢雾中每回合微弱回血，但玩家使用 **`pyro`** 命中任意带毒目标时，孢雾会瞬间被**「链式引燃」**，对所有处于孢雾格内的敌怪造成一次性高额爆燃伤害并清空 `sporeMist` 3 回合！ |

#### 维度 ③：晶石硬科幻元素反应连锁（与 Beta 压电雪崩释能耦合）
严格承袭 `docs/design/campaign/04_crystal_physics_and_island_canon.md` §1.4 与 `src/combat/damage_calc.js` 既有反应体系：
- **底层物理统一**：玩家弹珠的 `pyro / cryo / lightning / venom` 并非奇幻魔法，而是研磨钉板低速机械冲击锁定的**亚稳态电畴取向织构与晶格残余应变图样**；发射撞击越过临界减速度 $a \ge a_{\text{crit}}$ 后发生**受控压电雪崩释能**，将晶格极化能转化为热脉冲（`pyro`）、吸热相变（`cryo`）、高压脉冲放电（`lightning`）或微晶催化毒雾（`venom`）。
- **四重硬科幻元素反应闭环（对齐源码 `enemy.js` L1167–1171）**：
  1. **`combustion`（热解爆燃：`pyro + venom`）**：高温热脉冲引爆有机孢雾/毒化微晶，对周围 1 格扩散爆燃（源码 `pyroExplosionSpreadRatio: 0.27`），专克 `ring_alpha` 孢雾怪与 `ring_beta` 异种毒囊。
  2. **`electro_corrosion`（电化学蚀穿：`lightning + venom`）**：高压脉冲电解腐蚀液加速晶界剥离（源码 `lightningProcRatio: 0.35`），专克高护甲 `beta_inert` 单位。
  3. **`frost_blight`（深冷晶脆：`cryo + venom`）**：低温锁死细胞与胶原微晶韧性，大幅降低敌方攻击与移动能力，为连续行军争取前推窗口。
  4. **`elemental_fusion`（三元晶格共振：`pyro + cryo + lightning/venom` 三元素共存）**：诱发敌方体表或周边晶簇的局部相变内爆，强制打断蓄力技并触发清屏波次。

#### 维度 ④：戏剧张力与信息可读性（“侦察 → 备战 → 克制清屏赶路”心流）
- **大地图端倪预判**：当主角在大地图移动、战争迷雾边缘亮起邻近格的环境线索（如 `climate.temperature` 骤升至 52℃、远处地平线泛起紫红色电离电弧 `hasThunderstorm`、空气中飘散绿色 `sporeMist` 孢尘）时，老玩家无需看到具体怪物图标就能推演出前方大概率是 `pyro` / `lightning` / `venom` 生态群。
- **城镇/营地主动调频**：玩家立刻在当前聚落或行军间隙打开 `fac_pinboard` 研磨钉板，将音栓切换为对应的 `cryo` / `pyro` / `pierce` 组合，再踏入该格子。
- **爽感闭环**：进场后克制属性触发场地共振连锁，1~2 回合内触发高额脆断/爆燃清屏，立刻激活连续行军引擎的**“清屏大幅赶路（一次性前推 `4~8` 行）”**，把“玩家动脑预判”直接转化为“肉鸽爽快狂飙”的戏剧正反馈！

---

## §2 中后期「机制怪」全圈层演进蓝图（AC-5 后半）

### 2.1 整体演进节奏阶梯：从「基础强度达标」到「全面机制怪」

```text
[ring_outer 外围圈] ──▶ [ring_alpha 阿尔法晶石圈] ──▶ [ring_beta 贝塔内层圈] ──▶ [ring_core 主城]
  基础血甲 + 直观词缀       Active Alpha 6 功能相        硅-碳异种部落(主力) +        晶冕纪自修复安保机械 +
  建立爽感与弹道底座        × 气候雷暴/孢雾机制怪        隔离城邦(零枪械) + 串频     记忆残响双层机制怪
  (0% 复杂规则负担)        (环境共振交互全面展开)       (阵型协同 × 物理硬破甲)      (终局机制交响曲)
```
- **外围圈（`ring_outer`）**：承担“经典肉鸽上手即爽”职责，沿用既有直观词缀（`shield`、`regen`、`healer`、`livingArmor`、`haste`、`deflectShell`、`clone`），仅加入 1 层轻量属性与地形互动教学。
- **中后期四大圈层（`ring_alpha` / `ring_beta` / `ring_core` / `ring_coast`）**：在基础血量/护甲随圈层深度达标的前提下，**全面通过「`enemyElement` × `WorldCellRecord` 气候晶石 × `BattleTileType` 地形 × 独特机制交互」演进为机制怪**。

---

### 2.2 全圈层机制怪谱系详设（含 Boss 机制协同与保底窗口）

#### 圈层 1：`ring_outer` 外围圈（基础血甲底座 + 轻量教学机制怪）
> **Boss 协同**：`boss_watermill_warden`（引水碾坊石卫）、`boss_outpost_automaton`（失控气候观测机）、`boss_slag_forger`（焦炉矿渣巨像）。

| 机制怪名称（ID） | `enemyElement` | 环境触发条件（`WorldCellRecord` / `BattleTileType`） | 专属机制行为 | 破局反制方式 & 保底击杀窗口 |
|---|---|---|---|---|
| **碾坊碎石傀儡** (`outer_mill_golem`) | `beta_inert` | 邻近 `water_channel` 或碾坊遗址时激活水力润滑 | 每 2 回合旋转石臂获得 `2` 层物理格挡，免疫单次低伤刮痧；协同 `boss_watermill_warden` 同步轮转格挡。 | **反制**：`pierce` 贯穿石轴或 `bounce` 侧墙反弹击背直接清空全部格挡。<br>**保底窗口**：第 3 回合水压泄流停转 1 回合，全属性 `1.0x` 直伤可杀。 |
| **风向微晶哨兵** (`outer_vane_sentry`) | `cryo` / `pyro`（随温差切换） | 消费 `climate.temperature`（`<10℃` 为 `cryo`，`≥10℃` 为 `pyro`） | 模仿 `boss_outpost_automaton` 的简化版：仅保留单向温差壳（对同温属性抗性 `0.65x`）。 | **反制**：用相反温度弹珠（`pyro`↔`cryo`）命中即触发热震碎壳，晕眩 1 回合。<br>**保底窗口**：物理属性（`pierce`/`sword`/`bounce`）始终造成 `1.0x` 全额伤害。 |
| **焦渣黏着虫** (`outer_slag_crawler`) | `pyro` | `terrain.groundType` 为矿渣/熔炉残垒时死亡掉落冷却慢的“温热渣块” | 死亡时在当前格留下一枚临时障碍渣块（阻挡后排 1 回合但可被弹珠撞碎掉碎片），协同 `boss_slag_forger` 铺场。**运行期护栏**：若当前行 `passableColsCount <= 2`，或生成阻挡渣块后将切断从 `row = 0` 到 `row = 7` 的 4-邻接纵向连通，则该渣块自动降级为不阻挡通行的低伤害灼热地面贴花（仅保留 `1` 击碎晶体掉落）。 | **反制**：`cryo` 命中直接冻结消除残渣掉落；`wind` 可吹散余烬。<br>**保底窗口**：残渣块仅存在 2 回合且 HP 极低（1 撞即碎），绝不堵死通道（遵循 `passableColsCount >= 2` 与 4-邻接纵向连通不变量）。 |

---

#### 圈层 2：`ring_alpha` 阿尔法晶石圈（活跃 Alpha 6 功能相 × 气候共振机制怪）
> **Boss 协同**：`boss_ignis`、`boss_glacies`、`boss_devourer`、`boss_viridis`、`boss_tesla`、`boss_chimera`。

| 机制怪名称（ID） | `enemyElement` | 环境触发条件（`WorldCellRecord` / `BattleTileType`） | 专属机制行为 | 破局反制方式 & 保底击杀窗口 |
|---|---|---|---|---|
| **输能电弧导体** (`alpha_conduit_walker`) | `lightning` | `crystal.alphaRole === 'conduit'` 或 `climate.hasThunderstorm === true` 或邻近 `crystal_vein` | 自身形成高压声子-电弧节点：被玩家 `lightning` 命中时，抗性 `0.65x` 且会**将多余电荷传导至同列最近友方为其回盾**（与 `boss_tesla` 机制同源）。 | **反制**：① `cryo` 降低其晶格电导率并锁定传导 2 回合；② `venom` 触发 `electro_corrosion` 反向抽干电荷造成高额真实伤害。<br>**保底窗口**：每次传导后自身进入 1 回合“过载接地”，期间受到所有物理撞击伤害 `+30%`。 |
| **储能噬晶囊** (`alpha_reservoir_maw`) | `alpha_resonant` | `crystal.alphaRole === 'reservoir'` 或 `crystal.alphaDensity >= 0.6` | 模拟 `boss_devourer`：每 2 回合吸取周围 1 格 `crystal_vein` 能量或濒死小怪残渣，转化为厚重 `phaseShield` 并蓄力释放声子震波。 | **反制**：① 蓄力期间其胸核亮起，用 `laser` 或 `bounce` 连续撞击 `3` 次即可引爆其体内过饱和晶核（炸伤周围敌群）；② 喂食带 `venom` 状态的小怪可使其内爆。<br>**保底窗口**：吸能后有 1 回合消化硬直，护盾归零。 |
| **孢雾侵蚀行者** (`alpha_frontier_sporer`) | `venom` | `crystal.alphaRole === 'frontier'` 且 `crystal.sporeMist >= 0.4` | 行进后在脚下残留持续 2 回合的 `sporeMist` 微雾格，令处于其中的友军获得 `regen` 再生（协同 `boss_viridis`）。 | **反制**：① `pyro` 命中任意雾格敌怪立即触发全雾域 `combustion` 爆燃并清空孢雾；② `wind` 吹散孢雾。<br>**保底窗口**：离雾后再生效果立刻失效，任何穿透/飞剑直伤可稳定击杀。 |
| **双温裂隙畸变体** (`alpha_bithermal_rift`) | `pyro` / `cryo` 双态切换 | `ring_alpha` 内缘与 `ring_beta` 交界处（`climate.climatePotential` 剧烈波动格） | 左半身吸热（`pyro`）、右半身吸寒（`cryo`），受单侧单一元素连续攻击超过 3 次会叠出温差护盾（呼应 `boss_chimera`）。 | **反制**：交替使用 `pyro` 与 `cryo` 命中，或使用 `venom + laser` 污染其核心胃囊。<br>**保底窗口**：护盾仅持续 1 回合且每次切换形态时有 1 回合无盾空档。 |

---

#### 圈层 3：`ring_beta` 贝塔内层圈（硅-碳异种部落 + 隔离人类城邦 + 适应副城）
> **绝对红线重申**：本圈层**100% 严禁出现火神枪、步枪等任何精密枪械远程武器**！异种仅限非爆裂硅尖标枪/晶甲冲撞/Beta 晶鼓；城邦仅限冷兵器/重甲/投石机/无加密粗糙 Beta 魔石人。  
> **Boss 协同**：`boss_micro`、`boss_tribe_chieftain`、`boss_resonance_behemoth`、`boss_hijacked_golem`、`boss_custos`。

| 机制怪名称（ID） | 所属阵营 | `enemyElement` | 环境触发条件 | 专属机制行为（严格零枪械） | 破局反制方式 & 保底击杀窗口 |
|---|---|---|---|---|---|
| **硅甲掷矛感振兵** (`beta_xeno_spearman`) | 异种部落（主力） | `beta_inert` | 踩在 `low_basin` 或受 `crystal.seismicPulse >= 0.5` 震动加成时探测范围扩大 | **非爆裂远程**：投掷硅质短矛（小口径惰性硅尖，物理上绝对无法触发压电雪崩）对玩家防线或高价值弹珠路径进行点射干扰；高硅甲对 `scatter` 减伤（`0.65x`）。 | **反制**：`pierce` 贯穿硅甲 / `pyro` 热膨龟裂硅质外壳；利用 `ruin_wall` 或 `npc_camp_shelter` 遮挡其标枪弹道。<br>**保底窗口**：投矛后需 1 回合重新拔取背囊标枪，期间暴露胸腹弱点。 |
| **部落共振晶鼓手** (`beta_xeno_drummer`) | 异种部落（主力） | `beta_inert` | `ecology.tribeId` 存在且同屏部落单位 `≥ 2` | 敲击天然 Beta 共振晶鼓（无任何火器/电子元件），每回合为周围 1 格内异种赋予 `shield` 与 `berserk`（协同 `boss_tribe_chieftain` / `boss_resonance_behemoth`）。 | **反制**：① `cryo` 冻结晶鼓表面使其音高失谐，增益失效 2 回合；② `lightning` / `sword` 优先点杀后排鼓手。<br>**保底窗口**：自身血量极薄，无厚重硅甲，任意穿透或反弹弹道越过前排即可秒杀。 |
| **裂变培养畸变体** (`beta_subcity_fission`) | 适应副城残余晶怪 | `alpha_resonant` | 位于 `ring_beta` 适应与学习副城（`cellMode === 'ruin_site'`） | 呼应 `boss_micro`：受单次高伤击中若未致死，分裂出 1 只低血量微型镜像体，每只存活镜像提供 `10%` 减伤（上限 `40%`）。 | **反制**：`lightning` 连锁或 `scatter` 多段清场同时收割本体与镜像。<br>**保底窗口**：镜像体仅持续 3 回合且最多分裂 2 次，不会无限增殖。 |
| **无加密城邦 Beta 魔石人** (`beta_city_rough_golem`) | 隔离人类城邦守军（仅敌对/开洞事件触发） | `beta_inert` | **硬科幻串频交互**：当同场存在 `alpha_resonant` 敌怪或 `crystal.alphaDensity >= 0.5` 时触发 | **零枪械！**以蜂窝分格低密预极化 Beta 晶砖匣驱动，双手为铸铁重锤与投石兜。正常时受城邦铜钟指挥；一旦附近出现强 Alpha 声子场，胸口无加密机械继电器立刻被**串频劫持**——进入狂暴状态，无差别挥锤砸击最近单位（**甚至会误伤同场其他敌怪！**），完美还原 `boss_hijacked_golem` 的小型化生态互动。 | **反制**：① `lightning` 直接短路其胸口粗糙机械继电器，使其瘫痪 1 回合；② 故意保留 1 只 `alpha_resonant` 小怪在场，借刀杀人让失控魔石人反砸敌群！<br>**保底窗口**：`pierce` 可直接击穿其胸口分格晶砖匣（单格碎裂泄能，绝不整体殉爆）。 |

---

#### 圈层 4：`ring_core` 主城（晶冕纪全自动自修复安保 × 记忆残响机制怪）
> **Boss 协同**：`boss_ouroboros`（永恒回声）、`boss_arche`（零号残响）。

| 机制怪名称（ID） | `enemyElement` | 环境触发条件（`WorldCellRecord` / `BattleTileType`） | 专属机制行为 | 破局反制方式 & 保底击杀窗口 |
|---|---|---|---|---|
| **绝热自修复禁卫** (`core_aegis_sentinel`) | `alpha_resonant` | 位于 `ring_core`（`cellMode === 'core_sanctum'`）或邻近 `ruin_wall` / `waystone_beacon` | 装备晶冕纪军规加密声子总线（**免疫串频劫持**），自带 `thermalNull`（绝热矿壳：单次 `pyro`/`cryo` 伤害上限封顶，但无法阻挡高频叠层）与每 2 回合微弱自修复。 | **反制**：① 利用 **`elemental_fusion`（三元晶格共振）** 击穿其军规加密总线；② `pierce` + `sword` 高频破甲。<br>**保底窗口**：每次自修复前有 1 回合能量重定向蓄力，期间 `thermalNull` 临时关闭。 |
| **权限锁柱炮台** (`core_auth_pylon`) | `lightning` | 固定伴生于 `high_ground` 或 `waystone_beacon` 旁 | 模仿 `boss_custos` 与 `boss_ouroboros`：与主城单位形成声子校验连线，未击破/反转锁柱前，主城单位获得 `30%` 减伤；每 3 回合发射一次高频校准光束。 | **反制**：用弹珠连续撞击锁柱 `3` 次（或单次 `laser` / `lightning` 击中）即可**反转锁柱权限**，不仅取消敌方减伤，还会对敌方全屏释放 1 次逆向脉冲。<br>**保底窗口**：锁柱本身不前进、不占防线，且反转后立即自毁或转化为己方跳板。 |
| **记忆残响覆写体** (`core_echo_mimic`) | `alpha_resonant` | `crystal.alphaDensity >= 0.7` | 扫描玩家上一回合射出的首枚弹珠属性，获得对应元素的临时抗性护膜（`0.65x`），呼应 `boss_arche` 的档案覆写能力。 | **反制**：在弹匣中交叉编排不同属性的弹珠（如首枚 `pyro` 骗盾、次枚 `cryo`/`pierce` 打穿），或用无属性/物理斩击击碎。<br>**保底窗口**：每回合仅记录 1 种属性，多属性混编弹匣天然克制。 |

---

#### 圈层 5：`ring_coast` 海边孤礁支线（盐蚀水陆守卫 × 旧检疫安保）
> **Boss 协同**：`boss_quarantine_leviathan`（孤礁检疫巨械·塞壬）。

| 机制怪名称（ID） | `enemyElement` | 环境触发条件（`WorldCellRecord` / `BattleTileType`） | 专属机制行为 | 破局反制方式 & 保底击杀窗口 |
|---|---|---|---|---|
| **盐晶折光蟹** (`coast_salt_crab`) | `beta_inert` | `terrain.waterLevel >= 0.3` 或站在 `water_channel` / `low_basin` | 背壳覆满粗大盐晶棱柱，正前方弹道有 `35%` 概率发生小角度折光偏转，同时保护后方水母。 | **反制**：`laser` 贯穿折光或 `bounce` 从侧壁绕后击打无甲腹部；`pyro` 可直接烧融盐壳。<br>**保底窗口**：折光仅影响正面入射，侧翼或 `pierce` 直线贯穿完全无视折光。 |
| **深水电弧水母** (`coast_arc_jelly`) | `lightning` | `water_channel` 格或 `climate.humidityIndex >= 0.7` | 受海底残存 `conduit` 脉络供能，漂浮于水面时每回合向同列释放一次麻痹电弧，减速玩家炮台装填动画反馈（不锁死操作）。 | **反制**：`cryo` 冻住其所在的 `water_channel` 使其失去水面导电增益；`venom` 触发 `electro_corrosion` 秒杀。<br>**保底窗口**：血量较低，离开水渠格后失去所有减伤与麻痹光环。 |
| **旧检疫隔离自律机** (`coast_quarantine_bot`) | `alpha_resonant` | 位于 `ring_coast` 检疫孤礁遗址 | 晶冕纪码头自律防卫体，每 2 回合在面前升起 1 格临时隔离力场（阻挡非穿透弹珠）。 | **反制**：`laser` / `pierce` 直接穿透力场；`lightning` 过载其隔离发生器。<br>**保底窗口**：力场仅存在 1 回合（隔回合自动冷却关闭）。 |

---

## §3 专项硬核量化评估：「推动敌人位移（击退/推挤/拉扯）」到底值不值得做？（AC-6 唯一 SSOT）

> **评估目标**：针对“是否应该在连续行军网格战斗中引入玩家主动触发的敌人位移机制（击退 Knockback / 推挤 Push / 拉扯 Pull）”进行无偏见、可量化的工程与玩法评估，给出唯一明确裁决，并为 `02_*` 与 `04_*` 提供零歧义接口规范。

### 3.1 六大核心维度硬核量化拆解

评分规则：**收益分（1~10，越高越值得做）** vs **风险与成本分（1~10，越高越危险/昂贵）**。

#### 维度 1：与连续行军自动前推 / 清屏赶路的冲突或协同
- **机制推演**：
  - 本作核心循环（见 `00_*` §1 & `02_*`）是：**常规补线（场上敌群 `< 2~3` 行时自动前推 `1~2` 行）+ 清屏赶路（火力清空场地时一次前推 `4~8` 行）**，玩家的核心目标是“尽快清光当前行敌群以推进大地图坐标 `worldCoord`”。
  - **致命逆向冲突**：若玩家弹珠带有“向上击退（把敌人往 `row = 0` 方向推）”，会把原本即将被集火击杀的前排敌怪推回后排，**人为拉长敌人存活行数，反而阻止触发“清屏赶路”**；若把 `row = 0` 的敌人推至 `row < 0`（屏幕外缓冲区），更会导致“看不见的怪活着却卡住清屏判定”或直接吞怪丢掉落的恶性 Bug。
- **边界反例**：玩家使用高击退构筑时，每次攻击把残血怪推回 `row = 0..1`，导致连续 5 回合场上始终有 `≥ 3` 行残血怪，彻底锁死行军推进，出现**“火力越猛、赶路越慢”**的荒诞体验。
- **定量评分**：收益分 **`2 / 10`** ｜ 风险与成本分 **`9 / 10`**（方向性根本冲突）。

#### 维度 2：与左右两侧切入 / 包抄敌群的交互
- **机制推演**：
  - 连续行军支持从左右两侧（`col = 0` 或 `col = 5`，`row ∈ [1, 4]`）切入包抄。
  - 若允许横向推挤，向左/右推到边缘 `col = 0/5` 的敌人要么撞墙卡死，要么被推出 `col < 0 / > 5` 屏幕外；若使用“向中心聚拢拉扯（Pull to center）”，理论上能把侧翼怪拉到 `col = 2..3` 方便 `pierce`/`laser` 一穿多，有一定战术正收益。
- **边界反例**：侧翼 `col = 0` 与 `col = 5` 同时刷怪且中间已有障碍物（`ruin_wall`）或 2×2 大怪时，强行横向拉扯会直接触发目标格被占用的重叠死锁。
- **定量评分**：收益分 **`5 / 10`** ｜ 风险与成本分 **`7 / 10`**。

#### 维度 3：与弹珠物理碰撞 / 穿透 / 弹射爽感的联动
- **机制推演**：
  - 核查源码 `src/combat/collision.js`（`combat_tryMoveEnemy` L201–222）可见：现行弹珠物理与碰撞检测假设**在单次发射帧内，敌人几何位置是静态锚点**，高速弹珠在 `0.5s` 内可能发生 `10~25` 次连续反弹碰撞。
  - 如果每次碰撞都实时位移敌人哪怕几像素或 1 格：① 弹珠刚弹开，敌人被推走导致后续预设反弹/穿透链全部打空（“弹珠追着怪跑”）；② 极高概率在两怪夹缝中触发 `combat_tryMoveEnemy` 连续 AABB 失败或穿模鬼畜（Jittering）；③ 伤害数字与受击反馈被位置漂移稀释。
- **边界反例**：高速 `bounce + scatter` 弹幕同时命中 3 个相邻敌人，1 帧内产生 12 次互撞推挤请求，物理事务队列瞬间冲突，弹珠丢失反弹法线。
- **定量评分**：收益分 **`3 / 10`** ｜ 风险与成本分 **`9 / 10`**（破坏弹珠物理核心手感）。

#### 维度 4：与防线生死判定的数值风险
- **机制推演**：
  - 网格仅 `BATTLE_VISIBLE_ROWS = 9`（`row = 0..8`），防线压迫感完全依赖敌群每回合向 `row = 8` 的不可逆逼近。
  - 一旦玩家拥有可重复触发的纵向击退手段，**哪怕击退概率仅 20%，在高频多弹幕（`multicast + scatter`）下也能把贴近 `row = 7..8` 的精英怪与 Boss 无限推回中场**，彻底摧毁防线生死线与全盘 HP/DPS 数值曲线，催生无脑“永动无限击退逃课流”。
- **边界反例**：面对高血量机制 Boss（如 `boss_custos` / `boss_tribe_chieftain`），玩家完全无视其机制，仅靠低伤高频击退弹珠将其永久钉死在 `row = 2..4` 磨死。
- **定量评分**：收益分 **`2 / 10`**（仅逃课快感，破坏长期构筑） ｜ 风险与成本分 **`10 / 10`**（数值体系崩盘级风险）。

#### 维度 5：与战场障碍 / 遗迹地形（`04_*` `BattleTileType`）的碰撞复杂度
- **机制推演**：
  - `04_*` 引入了 `ruin_wall`（不可通行阻挡）、`destructible_pillar`（可破坏柱）、`npc_camp_shelter`（NPC 庇护点）、`water_channel` 等差异化地形，并要求**每横行 `passableColsCount >= 2` 防堵死不变量**。
  - 当 1×1 小怪或 2×2 大型怪/Boss 被推向这些地形时，系统必须处理：① 撞 `ruin_wall` 是停住还是额外撞伤？② 撞 `destructible_pillar` 是否直接撞碎？③ 被推入 `npc_camp_shelter` 是否踩踏破坏 NPC？④ 多格体型（2×2）在 `6` 列窄网格中位移后极易把剩余 `passableColsCount` 挤占到 `< 2`，迫使路径系统全盘重算并引发死锁。
- **边界反例**：2×2 Boss 被斜向推挤半格后卡在 `ruin_wall` 与 `destructible_pillar` 之间，既不满足整数格对齐，又堵死全部 6 列通路。
- **定量评分**：收益分 **`4 / 10`**（地形撞击有微弱趣味） ｜ 风险与成本分 **`9 / 10`**（与 `04_*` 不变量剧烈耦合）。

#### 维度 6：研发 / 测试 / 手感调优综合成本
- **机制推演**：
  - 引入玩家侧推位移需要重构：`collision.js` 实时位置事务锁 + `02_*` 行军滚动缓冲区边界保护 + `04_*` 地形碰撞与通道不变量回滚 + `boss_turn_actions.js` 免疫/递减状态机 + 移动端小屏幕（6 列窄屏）动画插值与不穿模调优。
  - 回归测试矩阵将从“静态格点碰撞”膨胀为“动态多体碰撞 × 地形 × 行军步进”的组合爆炸，研发与 QA 调优成本极高。
- **定量评分**：收益分 **`2 / 10`** ｜ 风险与成本分 **`9 / 10`**。

---

### 3.2 加权评分汇总表与毫不含糊的工程裁决

| 评估维度 | 权重 | 收益分 (1~10) | 风险/成本分 (1~10) | 净价值得分（收益 - 风险） | 核心结论 |
|---|---:|---:|---:|---:|---|
| ① 与连续行军自动前推 / 清屏赶路关系 | 20% | 2 | 9 | **-7** | 纵向击退严重拖慢清屏赶路，与行军正反馈逆向冲突 |
| ② 与左右两侧切入 / 包抄敌群交互 | 15% | 5 | 7 | **-2** | 仅中心拉扯有微弱收益，但窄屏边缘极易重叠死锁 |
| ③ 与弹珠物理碰撞 / 穿透 / 弹射联动 | 20% | 3 | 9 | **-6** | 弹珠高频连续碰撞下位移敌人会导致打空、鬼畜与法线丢失 |
| ④ 与防线生死判定的数值风险 | 20% | 2 | 10 | **-8** | 极易催生“永动无限击退逃课流”，彻底击穿防线数值曲线 |
| ⑤ 与 `04_*` 战场障碍/地形碰撞复杂度 | 15% | 4 | 9 | **-5** | 2×2 体型与 `ruin_wall` 碰撞极易破坏 `passableColsCount >= 2` |
| ⑥ 研发 / 测试 / 手感调优综合成本 | 10% | 2 | 9 | **-7** | 状态机耦合度极高，移动端手感调优与单测矩阵爆炸 |
| **加权总评** | **100%** | **2.95** | **8.90** | **-5.95** | **风险与成本呈压倒性碾压，绝对得不偿失** |

#### 最终工程裁决（三选一唯一锁定）：**`不做`**

> **裁决声明**：**本项目正式立项裁决为「`不做`」——全面否决玩家弹珠/技能对敌人施加物理击退、推挤或拉扯位移（Knockback / Push / Pull）机制！**  
> - **唯一作用域边界说明**：`boss_devourer` 等极个别 Boss 在自身回合行动阶段（非弹珠碰撞帧）吞噬邻近小怪的脚本化演出，属于 Boss 自身 AI 消耗单位，**不属于**玩家驱动的敌人位移物理系统，严禁混为一谈。

---

### 3.3 零位移高爽感替代规范（供 `02_*` 与 `04_*` 直接落地执行）

为了在不移动敌人网格坐标的前提下，**用 20% 的开发成本换取 120% 的“保龄球撞击感 + 控场策略感 + 地形互动感”**，规定全系统统一采用以下 **4 项零位移替代机制**：

1. **受击硬直停步（`Stagger / Halt`）替代“击退”**：
   - 原先预设赋予“击退”的词条/重型弹珠/高阶 `pierce` 撞击，统一改为施加 **`1` 层「震荡停步（Stagger）」**（常规每回合下推时，目标敌人**本回合跳过向前移动，原地停步 1 回合**）。
   - **防永动硬锁**：同一敌人连续触发 `Stagger` 后获得 **`2` 回合「惯性稳态」**免疫再次停步，且 Elite/Boss 仅受**行动条/蓄力延迟（`+1` 蓄力回合）**而不跳过常规步进，彻底杜绝防线逃课流。
2. **原地受击微颤与“地形共振冲击波（`Tile Shockwave`）”替代“撞墙伤害”**：
   - 保留极爽的视觉打击感：高动量弹珠命中敌人时，敌方 Sprite 仅做 **纯视觉 `±4px` 弹性回弹微颤（逻辑网格坐标 `col, row` 严格保持不变）**。
   - 若该敌人正好邻接 `ruin_wall` / `destructible_pillar` / `crystal_vein`，高动量撞击自动向该地形释放**「共振冲击波」**：可震碎 `destructible_pillar` 造成全格溅射，或激发 `crystal_vein` 产生全邻格元素扩散！既实现了“借地形杀敌”的策略爽感，又 100% 不触碰任何碰撞重算与通道不变量。
3. **`wind`（旋风）非位移聚伤牵引替代“拉扯聚怪”**：
   - 针对 `wind` 属性弹珠或侧翼包抄（`col = 0/5`）的聚怪需求，不改变敌人真实坐标，而是由旋风在目标格生成持续 2 回合的**「声子气旋场」**：场内敌人的受击判定半径扩大（视觉上向中心轻微倾斜）且**所有穿透/激光/元素伤害通过气旋共享 `30%` 连锁溅射**，直接等价于“聚怪一穿多”的爽感，零坐标冲突！
4. **“晶甲碎裂剥离（`Armor Shatter`）”替代“重击推飞”**：
   - 面对 `beta_inert` 硅甲与高护盾敌人，重型弹珠触发的不是“把怪推走”，而是**整块硅甲在原地炸裂飞溅的粒子演出 + 护盾直接清零 + 额外暴露 1 回合 `1.35x` 易伤**，让玩家获得“一炮轰碎硬壳、立刻清屏赶路”的纯粹肉鸽正反馈。

---

## §4 AC-1 / AC-5 / AC-6 / AC-8 逐条自检表

| 验收项 | 要求摘要 | 本文落实位置与自检结果 | 状态 |
|---|---|---|---|
| **AC-1** | 唯一可写文件 `03_*.md`；不改 `src/`/`tests/`/`campaign/01..07`；不碰 `d:\aibet`；零姊妹库专名；时代称呼锁定 | 仅写入 `03_enemy_attributes_mechanics_and_knockback_eval.md`；全文仅用「晶冕纪 / 永恒时代 / 晚复种时代」；零姊妹库词 | `PASS` |
| **AC-5** | 论证敌人带属性必要性、核心用途与戏剧张力；给出全圈层（严守内环零枪械）中后期机制怪演进蓝图 | §1 给出明确裁定、4 条红线、`enemyElement` 7 枚举 × 10 弹珠矩阵及 4 维论证；§2 覆盖 5 大圈层机制怪与 17 Boss 协同，`ring_beta` 100% 零枪械 | `PASS` |
| **AC-6** | 对“推动敌人位移”完成 6 维量化评估，给出毫不含糊裁决及对应落地/替代规范 | §3 完成全部 6 维机制推演、边界反例、定量评分与加权汇总表，明确裁决 **`不做`**，并给出 4 项零位移替代规范 | `PASS` |
| **AC-8** | 与 `01~04` 共享契约 100% 字面一致，兼容 `campaign/04..06` 物理正典 | §0 锁定 `worldCoord`、`ringId`、`cellMode`、`BATTLE_COLS = 6`、`BATTLE_VISIBLE_ROWS = 9`、`ROWS_PER_WORLD_CELL = 8`、`WorldCellRecord`、`BattleTileType` 及全部 17 个 `boss_*` ID | `PASS` |
