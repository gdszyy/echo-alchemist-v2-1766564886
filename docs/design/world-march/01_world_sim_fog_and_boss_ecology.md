# 《Echo Alchemist（回响炼金师）》底层世界模拟、战争迷雾与 17 Boss 生态架构规范

> **文档编号**：`01_world_sim_fog_and_boss_ecology.md`  
> **专项角色**：`@world-map-expert`（底层世界模拟、战争迷雾与 17 Boss 生态架构师）  
> **对齐依据（SSOT）**：  
> - `docs/design/world-march/00_system_experts_charter_and_ac.md`（§0、§1、§2 AC-1 / AC-2 / AC-3 / AC-8）  
> - `docs/design/campaign/04_crystal_physics_and_island_canon.md`（晶石物理、第 0 年 50×50 孤岛母图、48 座原厂定额）  
> - `docs/design/campaign/05_dynamic_world_sim_and_legend_ecology.md`（双时间尺度、拼图滑移、三大涌现、商队硬规则）  
> - `docs/design/campaign/06_ring_progression_bosses_and_emergent_campaign.md`（17 Boss 名录、渐进解锁、三维正交设施模型、三世过场）  
> - `src/world_sim/cell.js`、`src/world_sim/engine.js`、`src/world_sim/params.js`（既有四层耦合字段只读核对）  
> **工作边界与正典隔离声明**：  
> 1. 本文为唯一可写交付件，严禁修改 `src/`、`tests/`、`docs/design/campaign/01..07_*.md` 或其他专家文档；严禁触碰 `d:\aibet`。  
> 2. 时代称呼严格锁定为**「晶冕纪」**（严禁使用“黄金时代”）、**「永恒时代」**、**「晚复种时代」**；严禁混入任何外部姊妹知识库专名。  
> 3. 严守 `ALPHA → BETA` 单向不可逆、Beta 弹珠双保险极化闭环、Alpha 强声子场串频劫持城邦无加密 Beta 魔石人、内环零枪械远程、48 座原厂定额总数守恒（先天遗址绝不刷升级版）、主角 24 岁失声携「共鸣音叉晶钥」、锚点 NPC 序（①卡斯帕 ②维斯帕 ③玛尔塔 ④薇拉 ⑤库斯托斯）与回音（Lira）。

---

## §0 跨文档共享契约（与 `02_*`~`04_*` 100% 字面锁定）

为确保 AC-8 跨文档验收零歧义，本节锁定全部共享枚举、坐标换算与顶层字段名：

1. **大地图坐标**：`worldCoord = { gx, gy }`（整数 `0..49, 0..49`，严格对齐 `50×50` 孤岛母图，圆心 `(25, 25)`，每格宏观尺度 `0.4–0.5 km`）。
2. **五大空间圈层 ID (`ringId`)**：`'ring_outer' | 'ring_alpha' | 'ring_beta' | 'ring_core' | 'ring_coast'`。
3. **格子入口模式 (`cellMode`)**：`'settlement_town' | 'wild_march' | 'ruin_site' | 'rift_gate' | 'core_sanctum'`。
4. **行军步距换算常量**：
   - `BATTLE_COLS = 6`（战场横向 6 列）
   - `BATTLE_VISIBLE_ROWS = 9`（战场可见纵向 9 行）
   - `1 marchRow = 1 战场纵向行（6 列网格）`
   - `ROWS_PER_WORLD_CELL = 8`（玩家在行军战斗中每向前推进 8 个纵向行，即跨入大地图下一格并触发 1 次 `world_sim` 微时间片推进）
5. **`WorldCellRecord` 顶层字段锁定**：
   - `worldCoord`、`ringId`、`cellMode`
   - `fogState`: `'unexplored' | 'sensed_clue' | 'scouted' | 'visited'`
   - `terrain`: `{ biomeId, altitude, slope, groundType, waterLevel }`
   - `climate`: `{ temperature, humidityIndex, windX, windY, climatePotential, crystalClimateCharge, hasThunderstorm }`
   - `crystal`: `{ cellType, alphaRole, alphaDensity, betaDensity, ionization, seismicPulse, sporeMist }`
   - `ecology`: `{ factionId, tribeId, enemyPoolIds, threatLevel, bossPresenceIds }`
   - `site`: `{ ruinId, ruinRevealState, ruinStratum, facilityIds, npcIds, settlementId }`
6. **17 位 Boss 标准 ID 全集**：
   `boss_watermill_warden`, `boss_outpost_automaton`, `boss_slag_forger`, `boss_ignis`, `boss_glacies`, `boss_micro`, `boss_devourer`, `boss_viridis`, `boss_tesla`, `boss_chimera`, `boss_tribe_chieftain`, `boss_resonance_behemoth`, `boss_hijacked_golem`, `boss_custos`, `boss_ouroboros`, `boss_arche`, `boss_quarantine_leviathan`。
7. **9 大核心设施 ID 与 6 状态机**：
   - 设施 ID：`fac_pinboard`, `fac_fusion_furnace`, `fac_fractionator`, `fac_anvil`, `fac_alchemy_table`, `fac_trial_rig`, `fac_mantle_siphon`, `fac_relay_tower`, `fac_quarantine_pod`。
   - 设施 6 状态：`intact_base | damaged | buried | player_built | player_upgraded | destroyed_salvageable`。
8. **战场微地形枚举（`BattleTileType`，与 `02_*` / `03_*` / `04_*` 100% 字面锁定）**：
   `open_ground | ruin_wall | destructible_pillar | npc_camp_shelter | crystal_vein | high_ground | low_basin | water_channel | waystone_beacon`。

---

## §1 格子内容驱动架构（`WorldCellRecord` 完整 Schema 与状态切换契约）

### 1.1 `WorldCellRecord` 完整 TypeScript / JSDoc Schema

大地图的每一个 `50×50` 网格单元均由一份确定性的 `WorldCellRecord` 承载。它既是底层 `world_sim`（`src/world_sim/cell.js`）四层耦合状态在战役层的投影视图，也是上层城镇系统与连续行军战斗引擎（`02_*`）的唯一事实源输入：

```ts
export type RingId = 'ring_outer' | 'ring_alpha' | 'ring_beta' | 'ring_core' | 'ring_coast';
export type CellMode = 'settlement_town' | 'wild_march' | 'ruin_site' | 'rift_gate' | 'core_sanctum';
export type FogState = 'unexplored' | 'sensed_clue' | 'scouted' | 'visited';
export type AlphaRole = 'collector' | 'conduit' | 'reservoir' | 'frontier' | 'dormant' | 'generic' | null;
export type CellCrystalType = 'EMPTY' | 'ALPHA' | 'BETA' | 'BIO';
export type RuinRevealState = 'unknown_fog' | 'rumored' | 'identified';

export type BattleTileType =
  | 'open_ground'
  | 'ruin_wall'
  | 'destructible_pillar'
  | 'npc_camp_shelter'
  | 'crystal_vein'
  | 'high_ground'
  | 'low_basin'
  | 'water_channel'
  | 'waystone_beacon';

export interface WorldCoord {
  gx: number; // 0..49
  gy: number; // 0..49
}

export interface WorldCellRecord {
  worldCoord: WorldCoord;
  ringId: RingId;
  cellMode: CellMode;
  fogState: FogState;

  terrain: {
    biomeId:
      | 'outer_scrub' | 'outer_riverbank' | 'outer_ash_ridge'
      | 'alpha_crystal_field' | 'alpha_conduit_gorge' | 'alpha_dormant_breach'
      | 'beta_fossil_basin' | 'beta_citadel_plateau' | 'beta_subcity_ruin'
      | 'core_sanctum_plaza' | 'coast_salt_reef' | 'coast_rail_pier';
    altitude: number;      // 0..1，直接映射 cell.terrainElevation
    slope: number;         // 0..1，直接映射 cell.terrainSlope
    groundType: 'loam' | 'basalt' | 'ash_silt' | 'beta_crust' | 'crystal_glass' | 'alloy_slab' | 'shallow_water';
    waterLevel: number;    // 0..1，浅滩/水渠/海岸水位（0=旱地，>0.45=浅滩/水渠）
    basinDepth?: number;   // 0..1，辅助映射 cell.terrainBasinDepth
    moveCost?: number;     // >=1，辅助映射 cell.terrainMoveCost
  };

  climate: {
    temperature: number;          // 摄氏度代理值，直接映射 cell.temperature（典型范围 -40..+85）
    humidityIndex: number;        // 0..1，由 verticalMotion 与风场散度派生
    windX: number;                // 映射 cell.windX
    windY: number;                // 映射 cell.windY
    climatePotential: number;     // 映射 cell.climatePotential
    crystalClimateCharge: number; // 映射 cell.crystalClimateCharge（电离气候异常值）
    hasThunderstorm: boolean;     // 映射 cell.hasThunderstorm
  };

  crystal: {
    cellType: CellCrystalType;    // 映射 cell.crystalState（'EMPTY'|'ALPHA'|'BETA'|'BIO'）
    alphaRole: AlphaRole;         // 仅当 cellType==='ALPHA' 时非空
    alphaDensity: number;         // 0..1，由 storedEnergy / maxCrystalEnergy 与邻域 Alpha 密度归一化
    betaDensity: number;          // 0..1，Beta 矿化残骸与化石矿脉丰度
    ionization: number;           // 0..1，局部电离辐射强度（Alpha 活性 + crystalClimateCharge 耦合）
    seismicPulse: number;         // 0..1，地幔热流/吸能井/晶石声子脉动振幅（0=静默，1=强震）
    sporeMist: number;            // 0..1，Alpha frontier 菌斑与孢雾微粒浓度
  };

  ecology: {
    factionId: 'none' | 'outer_militia' | 'alpha_swarm' | 'xeno_tribe' | 'beta_citadel' | 'core_automaton' | 'coast_quarantine';
    tribeId: string | null;       // 硅-碳共生异种部落分支 ID 或野生兽群 ID
    enemyPoolIds: string[];       // 本格可刷出的常规/精英敌人模板 ID 列表（受内环零枪械硬约束）
    threatLevel: number;          // 0..10，综合战力威胁评分（结合圈层深度、Alpha 活度与音叉噪声场）
    bossPresenceIds: string[];    // 当前真实驻留或迁徙至此格的 Boss ID 列表（17 位锁定 ID）
  };

  site: {
    ruinId: string | null;        // 原厂编号（如 'Y0-SIPHON-03'）或遗址唯一 ID
    ruinRevealState: RuinRevealState; // 'unknown_fog' | 'rumored' | 'identified'
    ruinStratum: 0 | 1 | 2 | 3 | 4;   // 0=无遗址，1..4 对应 campaign/04 四层考古地层
    facilityIds: string[];        // 本格含有的设施实例 UID（关联世界账本 FacInstance）
    npcIds: string[];             // 当前驻留本节点的锚点/功能 NPC ID
    settlementId: string | null;  // 若为人类聚落/城邦，绑定的聚落实体 ID（关联 activeSettlementCount）
  };
}
```

### 1.2 对接现有 `src/world_sim/` 四层耦合字段映射表

本架构严格遵守 `src/world_sim/engine.js` 的**纯数据拉取原则**（`WorldCellRecord` 只从 `SimulationEngine.grid[gy][gx]` 与战役生态层读取并投影，不污染底层 `Cell` 运行时）：

| `WorldCellRecord` 目标字段 | `src/world_sim/cell.js` 既有源字段 | 投影 / 耦合计算规则 |
|---|---|---|
| `worldCoord.{gx, gy}` | `cell.x`, `cell.y` | `gx = cell.x`, `gy = cell.y`（`0..49`） |
| `terrain.altitude` | `cell.terrainElevation` | 直接读取 `0..1`；`!cell.exists` 且 `ring_coast` 外为深海 |
| `terrain.slope` | `cell.terrainSlope` | 直接读取与邻格最大高度差 |
| `terrain.basinDepth` / `moveCost` | `cell.terrainBasinDepth` / `cell.terrainMoveCost` | 直接读取，用于微地形 `low_basin` / `high_ground` 权重 |
| `climate.temperature` | `cell.temperature` | 直接读取；变化趋势由 `cell.temperatureChange` 提供给端倪系统 |
| `climate.humidityIndex` | `cell.verticalMotion`, `windX/Y` | 局地抬升湿润度代理 `clamp(0.35 + verticalMotion*0.4 - slope*0.15, 0, 1)` |
| `climate.windX/Y`, `climatePotential`, `crystalClimateCharge`, `hasThunderstorm` | 同名字段 | 一对一直接映射 `cell.js` 同名字段 |
| `crystal.cellType` | `cell.crystalState` | `CELL_TYPE.EMPTY / ALPHA / BETA / BIO` |
| `crystal.alphaDensity` | `cell.storedEnergy`, `cell.crystalEnergy` | `cellType==='ALPHA' ? clamp(storedEnergy / maxCrystalEnergy, 0.1, 1) : 0` |
| `crystal.ionization` | `cell.crystalClimateCharge`, `cell.isAbsorbing` | `clamp(alphaDensity*0.55 + crystalClimateCharge*0.35 + (hasThunderstorm?0.25:0), 0, 1)` |
| `crystal.seismicPulse` | `cell.mantleSourceStrength`, `cell.mantleEnergy`, `cell.humanEnergyDrain` | 由地幔源井/吸能井脉动与热流梯度归一化至 `0..1` |
| `crystal.sporeMist` | `alphaRole === 'frontier'`, `prosperity` | 当 `alphaRole==='frontier'` 或邻格存在孢子共生物种时按活跃度升至 `0.3..1.0` |
| `ecology.tribeId` / `settlementId` | `cell.bioAttributes.speciesId`, `cell.prosperity` | `speciesId === 0` 映射人类聚落/城邦；`SPECIES_XENOMORPH` 映射硅-碳异种部落 |

### 1.3 `cellMode` 判定与「城镇独立页面 vs 连续行军战斗引擎」状态切换契约

玩家在大地图移动时，系统严格依据目标格的 `cellMode` 执行分流，**彻底消灭“进了聚落还强行在街道上刷 9 行小怪”的割裂感**：

1. **`cellMode === 'settlement_town'`（独立城镇页面入口）**：
   - **常态进入**：玩家踩中活跃人类聚落（外围幸存者聚落 / 内环隔离 Beta 城邦）且 `settlement.isUnderSiege === false` 时，**直接切入独立城镇交互页面**（不开启行军战斗网格）。
   - **城镇核心功能**：① **吃住休整**（恢复 HP/耐力、清除晶尘异常、主动跳过时间片推进恢复）；② **工坊与装配**（使用驻留/随迁设施：`fac_pinboard`、`fac_fusion_furnace` 等）；③ **贸易与悬赏**（交易 Beta 矿胚/补给、查看掘进队目标）；④ **商队与传说打听**（当 `activeSettlementCount >= 2` 时接收跨城商队情报，推进遗迹 `unknown_fog → rumored → identified`）。
   - **唯一战斗例外——「协防围城插曲（Town Siege Episode）」**：若进入城镇时恰好触发 Alpha `frontier` 侵蚀或开洞引发的串频劫持事件（`settlement.isUnderSiege === true` 或 `boss_hijacked_golem` 在城门激活），系统**先在城镇外郭/城门微地形场景执行 1 场定距守城战（`advancesMainRound: false`）**，守城胜利后再解锁正常城镇页面（若路线①击退劫持魔石人，则按正典触发长老当夜私放并交付 `summon_beta_golem`）。
2. **`cellMode ∈ { 'wild_march', 'ruin_site', 'rift_gate', 'core_sanctum' }`（连续行军战斗引擎入口）**：
   - 踩中任意非城镇格（荒野行军格、遗址探索格 `?`、Alpha 裂口/破壁关口、主城圣殿防卫区）时，立即无缝进入（或继续保留在）`02_*` 定义的 **6 列 × 9 可见行连续行军战斗引擎**。
   - **在行军中“撞见前方城镇格”的优雅收束规则（对接 `02_*`）**：当玩家在连续行军中累计推进满 `ROWS_PER_WORLD_CELL = 8` 行，即将跨入的下一格 `nextCoord` 为 `settlement_town` 时，行军引擎**不再把下一格敌人卷入当前场地**，而是在当前格最后一行清空后触发 `ExitCellContract({ exitReason: 'arrived_settlement' })`，平滑收束战斗并自动弹出城镇入口或直接切入城镇页面。

#### 与 `02_*`（`@march-combat-expert`）的双向接口契约

```ts
/** 01 -> 02：进入非城镇格或连续行军跨入新格时下发 */
export interface EnterCellContract {
  worldCoord: WorldCoord;
  ringId: RingId;
  cellMode: Exclude<CellMode, 'settlement_town'>;
  rowsToClear: number;                // 固定为 ROWS_PER_WORLD_CELL = 8（Boss 圣殿/裂口可锁定末端停驻行）
  climateSnapshot: WorldCellRecord['climate'];
  crystalSnapshot: WorldCellRecord['crystal'];
  terrainSnapshot: WorldCellRecord['terrain'];
  microTerrainWeights: Record<BattleTileType, number>; // 供 04_* 展开 6 列微地形
  enemyPoolIds: string[];
  threatLevel: number;
  bossPresenceIds: string[];          // 若非空，在本格行军第 5~8 行之间触发对应 Boss 战
  tuningKeyNoiseBonus: number;        // 音叉主动扫描残留噪声对刷怪密度与侧翼切入率的加成
  adjacentSettlementSupport: boolean; // 相邻格是否有友好聚落提供边缘民兵/补给掩护
}

/** 02 -> 01：清完当前格（8 行）或从城镇/撤退离开时回传 */
export interface ExitCellContract {
  worldCoord: WorldCoord;
  exitReason: 'cell_cleared' | 'arrived_settlement' | 'retreated_to_prev' | 'player_died';
  rowsAdvanced: number;               // 实际推进的行军行数（通常 = 8，清屏赶路可一次跨越多格）
  cellsTraversed: WorldCoord[];       // 若发生清屏大幅赶路，按顺序记录跨越的格子列表
  slainEnemyCounts: Record<string, number>;
  slainBossIds: string[];             // 本格击杀的 Boss ID（立即写入当世已击杀集合，防止同世假刷新）
  breachOpened: boolean;              // 玩家是否在 ring_alpha 本格强行破壁开洞
  breachSealed: boolean;              // 玩家是否在离开前主动回填封洞
  collectedLoot: { betaRaw: number; runeShards: number; blueprintParts: string[]; relics: string[] };
  facilityEvents: Array<{ uid: string; action: 'discovered' | 'excavated' | 'repaired' | 'built' | 'upgraded' }>;
  timeSliceTicks: number;             // 需触发的 world_sim 微时间片次数 = floor(rowsAdvanced / 8)
}
```

---

## §2 彻底废除「第 N 回合固定出 Boss」范式转型方案

### 2.1 废除声明与双模式兼容边界

1. **彻底废除固定回合排期**：在核心战役模式（`campaign_100f` 空间连续行军重构版）中，**彻底废除**旧版“第 6 / 12 / 20 / 26 / 32 / 40 / 48 / 54 / 60 / 64 / 70 / 74 / 80 / 90 / 100 回合槽位固定刷出指定 Boss”的脚本排期表。战斗内部依然保留出弹/行动节拍（Turn），但**遇到什么地形、气候、常规敌群、历史遗迹、NPC 与 Boss，100% 由玩家在大地图上的空间坐标 `worldCoord` 与底层 `world_sim` 实时生态分布决定**。
2. **既有测试基线隔离兼容**：`standard_20f` 20 回合速通模式继续 100% 保留既有 `[5, 10, 15, 20]` 确定性日程与源码工坊逻辑，确保既有单元测试套件零破坏。

### 2.2 `world_sim` 时间片与玩家空间移动/行军步进同步规则

世界绝不在玩家视线之外静止，也不与战斗内单次弹珠发射绑定，而是严格按**空间尺度与行为事件**同步推进 `stepWorldMicroTick`：

| 玩家行为 | 触发 `world_sim` 微时间片次数 | 后台同步演化内容 |
|---|---|---|
| **连续行军推进 `ROWS_PER_WORLD_CELL = 8` 行**（跨入下一大地图格） | **+1 微时间片** | 气候扩散与风场平流、雷暴判定、Alpha 6 相吸能/输能/扩张/退化、生物与异种迁徙、挖掘队进度、商队移动、传说保真度衰减 |
| **清屏大幅赶路一次跨越 $k$ 格** | **+$k$ 微时间片**（逐格步进，不可跳步） | 每跨越 1 格依次执行 1 次后台迭代，确保 Alpha 前缘与 Boss 迁徙不会“瞬移穿模” |
| **在 `settlement_town` 休整过夜 / 工坊大型改造** | **+1 ~ +2 微时间片** | 聚落消耗粮食、防线协防结算、周边挖掘队/商队推进；**安全代价**：休整太久可能导致远处 `ring_alpha` 缺口闭合或某个迁徙 Boss 离开当前猎场 |
| **主角死亡（跨世重生）** | **+1 宏观跨世演进**（`stepCrossEraEvolution(world, 70..150)`） | 70–150 年加速地幔热对流、5×5 拼图格有界滑移（`‖ΔP‖∞ ≤ 1` 拼图格）、设施温和掩埋/拱出、人类再播种与百年传说失真 |

### 2.3 17 位 Boss 的生成、栖息锚定/迁徙、跨世再生与动态追踪机制

1. **开局生成与生态位锚定（Spawn）**：
   - 在每世开局初始化 `50×50` 世界地图（及跨世 `stepCrossEraEvolution` 完成后），`BossEcologyDirector` 扫描全岛格子的 `ringId`、`terrain`、`climate`、`crystal` 与 `site` 数据，为 **17 位 Boss** 匹配当世**生态适应度得分（`HabitatScore`）最高的合法坐标**（同格不堆叠超过 1 位主 Boss，且外围 3 精英优先锚定在距 `spawnCoord` `4..12` 格的可达外围设施/废墟带内，确保起步可寻）。
2. **三类运动与触发模式（告别固定回合）**：
   - **定点守卫型（Stationary Sanctum/Site Guard）**：绑定特定第 0 年母图地标或遗址（如 `boss_custos` 守卫圣殿外阶、`boss_ouroboros` / `boss_arche` 锚定 `(25,25)` 主城核心、`boss_quarantine_leviathan` 锚定 `ring_coast` 检疫孤礁、`boss_watermill_warden` 锚定外围碎矿引水碾坊）。只要玩家踏入该格即触发遭遇。
   - **生态迁徙型（Ecological Migrant）**：如 `boss_ignis`、`boss_glacies`、`boss_viridis`、`boss_tesla`、`boss_devourer`、`boss_chimera`、`boss_resonance_behemoth`。每当 `world_sim` 推进微时间片时，若当前所在格的环境偏离其偏好区间（例如 `boss_viridis` 所在格的 `frontier` 退化为 `dormant`，或 `boss_tesla` 所在 `conduit` 断流），它们会沿邻域最大 `HabitatScore` 梯度缓慢迁徙（每 3~5 个微时间片最多移动 1 格），并在途经格留下新鲜的感官端倪残迹。
   - **事件/音叉诱导型（Event / Resonance Triggered）**：`boss_hijacked_golem` 平时处于城邦城门待机态（不敌对）；**仅当玩家在 `ring_alpha` 强行开洞未封或未清尾随 Alpha、导致活跃 Alpha 闯入该城邦触发串频劫持时**，才在该城邦格激活为失控 Boss。此外，若玩家频繁使用**主动音叉扫描**，迁徙型 Alpha Boss 的寻路权重会向主角所在象限偏移（追猎玩家）。
3. **击杀持久性与跨世生态位再生**：
   - **单局（Run）内唯一性**：17 位 Boss 在同一世内被击杀后，立即记录入 `world.slainBossIdsThisRun`，该生态位在本世剩余时间内**绝不再生**，玩家击杀即永久打通该路线或获得对应设施核心部件。
   - **跨世（70–150 年）生态位再生**：主角死亡跨世后，外围 3 精英（新一代受浅层地幔渗漏耦合的失控构装体）、生态畸变体与城邦/部落首领均在新的 70–150 年周期内于新板块格局中重新孕育就位；同时 `world.slainBossHistory` 记录历史击杀次数，供薇拉/回音台词与三世过场调用。

---

## §3 战争迷雾与环境感官端倪系统（Fog of War & Sensory Clues）

### 3.1 四级战争迷雾状态机与音叉探测权衡

严禁在开局暴露全图！大地图每个格子维护 `fogState`：

| `fogState` | 视觉与信息可见度 | 触发迁移条件 |
|---|---|---|
| **`unexplored`**（未探索） | 仅显示宏观圈层底色与极粗略海岸轮廓，**不显示地形、敌人、设施或遗址** | 世界初始化默认态（除 `spawnCoord` 周边 1 格） |
| **`sensed_clue`**（感官端倪） | 迷雾覆盖，但叠加**6 类环境梯度端倪**（色温微光、音叉共振波纹、孢雾/电离边沿粒子）与模糊异常轮廓；不可见具体怪物名 | **被动共鸣**（主角距该格曼哈顿/切比雪夫距离 `≤ 1`）或 **聚落/商队传闻**指向 |
| **`scouted`**（已侦察） | 揭开地形地貌、`cellMode` 图标、Alpha 功能相分布、威胁等级估算与可能驻留的 Boss 生态剪影；遗址若未考证仍标 `?`（`unknown_fog`） | 激活**主动音叉扫描**（半径 `R_scan = 2..3` 格）或高地/中继塔视野覆盖 |
| **`visited`**（已踏足） | 100% 揭示该格全部结构化信息；若完成考证/挖掘，遗址 `ruinRevealState` 转为 `identified` | 玩家实际进入该格（或完成该格行军） |

**音叉「被动 vs 主动扫描」的硬核肉鸽博弈**：
- **被动微弱共鸣（零副作用）**：仅感知相邻 `1` 格的强端倪脉冲，不增加 `tuningKeyNoiseField`，适合残血潜行或绕行寻找 `ring_alpha` 天然缺口。
- **主动音叉扫描（高收益 × 持续招怪）**：消耗少量耐力/充能，瞬间将半径 `2~3` 格推进至 `scouted`，精准定位 Boss 生态位与 `?` 遗址；但会在当前格及周边 `2` 格留下持续 `4` 个微时间片的 `tuningKeyNoiseField` 声子回波，显著抬升 `EnterCellContract.tuningKeyNoiseBonus`（提高遇敌密度、左右侧翼包抄概率，并吸引附近迁徙 Boss 向玩家靠拢）。

### 3.2 六大可量化环境梯度端倪通道与轻量化肉鸽 HUD 提示

为了让玩家**无需阅读长篇文字、凭肉眼直觉就能推演前方 1~3 格生态并决定追猎或绕避**，设计以下 6 类直接绑定 `WorldCellRecord` 数值的感官通道与 HUD 提示：

| 端倪通道 | 绑定底层字段与梯度阈值 | 大地图边沿视觉 / 音叉 HUD 表现（轻量化） | 玩家可推演的情报与决策价值 |
|---|---|---|---|
| **1. 温度升降** | `climate.temperature`（`<-15℃` 极寒 / `>45℃` 灼热）与邻格温差 `\|ΔT\| ≥ 15℃` | 格边沿泛起**冰蓝霜纹**或**琥珀热浪扭曲**；HUD 温度指针随靠近方向偏转 | 预判 `boss_ignis`（灼热）、`boss_glacies`（极寒）、`boss_outpost_automaton`（冷热交替带）或 `boss_chimera`（邻接冷热剧烈对冲带） |
| **2. 海拔 / 坡度起伏** | `terrain.altitude`（`>0.70` 高原 / `<0.25` 盆地）与 `terrain.slope`（`>0.35` 陡崖） | 等高线阴影加厚、悬崖碎石粒子、移动代价提示图标 | 预判 `high_ground` / `low_basin` 战场地形、寻找隐蔽矿谷（`boss_resonance_behemoth`）或避开高坡耗步路线 |
| **3. 电离增强** | `crystal.ionization ≥ 0.55`、`crystalClimateCharge ≥ 0.5`、`hasThunderstorm` | 迷雾边缘闪烁**青紫电弧火花**，雷暴区伴随低沉雷鸣脉冲与电荷条跳动 | 预判 `conduit` 高压干脉与 `boss_tesla` 活动区，提前准备 `cryo` / `bounce` 接地构筑或绕避 |
| **4. 孢雾浓度** | `crystal.sporeMist ≥ 0.40` | 浓绿半透明菌孢飘絮从迷雾格渗出，格边沿呼吸式脉动 | 预判活跃 `frontier` 侵蚀前缘、`boss_viridis` 菌林或警惕聚落农田遭侵蚀 |
| **5. 地脉震动 / 声子脉动** | `crystal.seismicPulse ≥ 0.50` | 手持音叉图标发出**同心圆共振波纹**（频率随 `seismicPulse` 加快）与轻微镜头微震 | 精准反推中环 `fac_mantle_siphon` 吸能井方位、`boss_devourer` 裂渊或 `boss_watermill_warden` 碾坊震动源 |
| **6. 商队传闻与地层残片** | `site.ruinRevealState`、`site.ruinStratum`（1..4）、`activeSettlementCount ≥ 2` | 聚落酒馆/商队冒泡 1 句短传闻；格边露出一角**黑曜圆角瓷（第3层）**或**铸铁铆钉（第1层）** | 在 `unexplored/sensed_clue` 阶段提前锁定 `fac_*` 遗迹方向，并由回音（Lira）以 1 句轻浮层短句总结前方生态倾向 |

---

## §4 全部 17 位 Boss 环境偏好与生态位矩阵（100% 全覆盖）

> **铁律重申**：所有 `ring_beta` 圈层 Boss（`boss_tribe_chieftain`、`boss_resonance_behemoth`、`boss_hijacked_golem`、`boss_custos`）及所属小怪**100% 严守内环零枪械远程铁律**，仅使用冷兵器、投石/非爆裂硅尖标枪、重锤与声学谐振；`boss_hijacked_golem` 的倒戈机理严格为 Alpha 强声子场对无加密 Beta 继电器的**串频劫持**，Beta 永不复活为 Alpha。

| 序号 | Boss ID | `ringId` & 典型 `cellMode` | 偏好 `terrain` / `climate` / `crystal` 精确数值区间 | 迁徙与触发倾向 | 玩家可辨识的 2~3 条环境端倪（提前 1~3 格预判） |
|---:|---|---|---|---|---|
| 1 | `boss_watermill_warden` | `ring_outer`<br>`ruin_site` / `wild_march` | `groundType: 'loam'|'basalt'`、`waterLevel ∈ [0.35, 0.85]`、`temperature ∈ [5, 28]`、`seismicPulse ∈ [0.35, 0.70]`、`crystal.cellType: 'EMPTY'|'BETA'`、`alphaDensity ≤ 0.15`（浅层微渗漏耦合） | **定点守卫**（锚定晚复种民用「外围碎矿引水碾坊」） | ① 格边沿可见水渠湿润反光与水波纹；② 音叉呈现规律低频机械震颤（`seismicPulse` 周期脉冲）；③ 聚落工匠传闻“河滩碾坊石轮自己转起来了”。 |
| 2 | `boss_outpost_automaton` | `ring_outer`<br>`ruin_site` | `altitude ∈ [0.55, 0.90]`、`slope ∈ [0.25, 0.65]`、`temperature` 昼夜/邻格温差极大（`[-20, 40]` 震荡）、`humidityIndex ∈ [0.40, 0.85]`、`ionization ∈ [0.25, 0.55]` | **定点守卫**（锚定外围先遣/气候岗哨遗址） | ① 相邻格边沿同时出现微弱霜纹与热浪交替闪烁；② 局部风速 `windX/windY` 显著抬升；③ 第 2/3 层锈蚀铜制风向标残片露出地表。 |
| 3 | `boss_slag_forger` | `ring_outer`<br>`ruin_site` / `wild_march` | `groundType: 'ash_silt'|'basalt'`、`altitude ∈ [0.30, 0.65]`、`temperature ∈ [32, 60]`、`humidityIndex ≤ 0.35`、`betaDensity ∈ [0.20, 0.60]`、`seismicPulse ∈ [0.30, 0.65]` | **定点/短距巡逻**（外围修械/矿渣炉残垒，±1 格热源徘徊） | ① 地表色温明显偏暖且飘散灰烬颗粒（`temperature > 32℃`）；② 低湿度干燥热风；③ 地表散布第 1 层焦黑矿渣与废铁箍。 |
| 4 | `boss_ignis` | `ring_alpha` 外缘<br>`wild_march` / `rift_gate` | `temperature ∈ [45, 85]`、`humidityIndex ≤ 0.30`、`crystal.cellType: 'ALPHA'`、`alphaRole: 'collector'|'frontier'`、`alphaDensity ∈ [0.55, 0.95]`、`seismicPulse ∈ [0.45, 0.85]` | **气候/热流迁徙**（随高热 Alpha 前缘与局部地幔热异常缓慢移动） | ① 迷雾边沿呈现强烈琥珀热浪扭曲（`temperature ≥ 45℃`）；② 空气干燥无雨（`humidityIndex ≤ 0.30`）；③ 音叉反馈高频灼热声子蜂鸣。 |
| 5 | `boss_glacies` | `ring_alpha` 外缘<br>`wild_march` | `temperature ∈ [-40, -5]`、`humidityIndex ∈ [0.55, 0.95]`、`altitude ∈ [0.45, 0.85]`、`crystal.cellType: 'ALPHA'|'BETA'`、`alphaRole: 'dormant'|'generic'`、`alphaDensity ∈ [0.25, 0.60]` | **气候迁徙**（追随低温高湿寒潮带与冻裂运输带移动） | ① 格边沿凝结冰蓝霜纹，温度计骤降（`< -5℃`）；② 高湿冷雾伴随冰晶闪烁；③ 附近常见被冻裂的旧运输带残骸。 |
| 6 | `boss_micro` | `ring_beta`<br>`ruin_site` | `groundType: 'alloy_slab'|'beta_crust'`、`temperature ∈ [10, 32]`、`humidityIndex ∈ [0.30, 0.60]`、`betaDensity ∈ [0.30, 0.70]`、`ionization ∈ [0.20, 0.50]`、`ruinStratum: 3` | **定点守卫**（锚定 `ring_beta` 适应与学习副城生物翼培养仓遗址） | ① 地表露出第 3 层无尖角六角蜂窝白瓷残垣；② 音叉捕捉到规律的多重回声分裂波纹；③ 薇拉/副城记录指向“初代生物培养翼”。 |
| 7 | `boss_devourer` | `ring_alpha` 深层<br>`rift_gate` / `wild_march` | `altitude ∈ [0.05, 0.35]`（深盆地/裂渊）、`basinDepth ≥ 0.40`、`temperature ∈ [20, 50]`、`alphaRole: 'reservoir'`、`alphaDensity ∈ [0.75, 1.00]`、`seismicPulse ∈ [0.65, 1.00]` | **缓慢吞噬迁徙**（盘踞高储能 `reservoir` 裂渊，向周边高密度小怪格蠕动） | ① 地形显著下陷（低盆地深度告警）且向心引力感增强；② 音叉产生沉重、低频强吸能脉冲（`seismicPulse ≥ 0.65`）；③ 周边小怪密度异常被抽空。 |
| 8 | `boss_viridis` | `ring_alpha`<br>`wild_march` | `temperature ∈ [18, 38]`、`humidityIndex ∈ [0.65, 1.00]`、`crystal.cellType: 'ALPHA'`、`alphaRole: 'frontier'|'collector'`、`sporeMist ∈ [0.65, 1.00]`、`alphaDensity ∈ [0.50, 0.85]` | **Alpha 前缘伴生迁徙**（严格随 `frontier` 菌斑扩张前缘推进） | ① 迷雾边沿涌出高浓度翠绿孢雾飘絮（`sporeMist ≥ 0.65`）；② 高温高湿闷热微气候；③ 邻格植被/农田出现快速枯萎侵蚀痕。 |
| 9 | `boss_tesla` | `ring_alpha` 主干<br>`wild_march` / `rift_gate` | `altitude ∈ [0.40, 0.85]`、`crystal.cellType: 'ALPHA'`、`alphaRole: 'conduit'`、`ionization ∈ [0.75, 1.00]`、`crystalClimateCharge ≥ 0.65`、`hasThunderstorm: true` | **高压干脉高速巡游**（沿连通的 `conduit` 晶脉网络快速位移，受雷暴吸引） | ① 迷雾格持续闪烁青紫电弧与雷暴轰鸣（`hasThunderstorm: true`）；② 电离仪表爆表（`ionization ≥ 0.75`）；③ 音叉主动扫描时极易直接引来其循脉反扑。 |
| 10 | `boss_chimera` | `ring_alpha` 内缘 ↔ `ring_beta`<br>`rift_gate` | 邻接格存在剧烈冷热对冲（`\|ΔT\| ≥ 45℃`）、`temperature ∈ [-25, 55]` 剧烈波动、`alphaDensity ∈ [0.40, 0.75]`、`betaDensity ∈ [0.35, 0.75]`、`sporeMist ∈ [0.30, 0.65]` | **边界游荡守门**（盘踞内/外环排热废料裂口，阻断直穿路径） | ① 同一视野内左侧冰霜、右侧炙热的双色边沿提示；② Alpha 活性与 Beta 废料混杂的焦黑玻璃化地形；③ 剧毒酸雾与热浪交替渗出。 |
| 11 | `boss_tribe_chieftain` | `ring_beta`<br>`wild_march` / `ruin_site` | `groundType: 'beta_crust'|'basalt'`、`altitude ∈ [0.35, 0.75]`、`temperature ∈ [12, 35]`、`betaDensity ∈ [0.50, 0.90]`、`alphaDensity ∈ [0.05, 0.25]`、`ecology.factionId: 'xeno_tribe'` | **部落领地巡防**（驻守 `ring_beta` 异种部落圣坛，或随部落向天然裂口边缘分株迁徙；**零枪械**） | ① 迷雾中传来规律的低频 Beta 晶鼓敲击声；② 地表散落硅-碳角质碎片与非爆裂硅尖标枪；③ 高 Beta 矿尘但极低 Alpha 辐射。 |
| 12 | `boss_resonance_behemoth` | `ring_beta`<br>`wild_march` | `altitude ∈ [0.15, 0.50]`、`slope ∈ [0.20, 0.55]`（矿谷地形）、`betaDensity ∈ [0.65, 1.00]`、`seismicPulse ∈ [0.55, 0.90]`、`humidityIndex ∈ [0.20, 0.50]` | **矿谷缓慢迁徙**（随高丰度 Beta 矿脉与部落鼓声游走；**零枪械**） | ① 地面传来沉重、间隔均匀的踏地次声震波（`seismicPulse ≥ 0.55`）；② 极高 Beta 矿尘反射出惨白微光；③ 音叉晶钥产生被低频压制的共振杂音。 |
| 13 | `boss_hijacked_golem` | `ring_beta`<br>`settlement_town`（围城插曲） | 位于隔离人类 Beta 城邦城门（避开天然裂口：`betaDensity ∈ [0.45, 0.85]`），**触发硬条件**：`breachOpened && !breachSealed` 导致活跃 Alpha 闯入且 `ionization` 瞬间跃升 `≥ 0.45` | **事件触发型**（常态为城邦友好守卫；遭 Alpha 强声子场串频劫持后立即反水为 Boss；**零枪械**） | ① 城邦外围本应安全的 Beta 弧段突然出现 Alpha 破壁强电离脉冲；② 城邦铜钟声乱鸣、粗重铸铁锤砸地引发 `seismicPulse` 尖峰；③ 回音发出串频劫持警报。 |
| 14 | `boss_custos` | `ring_beta` ↔ `ring_core`<br>`rift_gate` / `core_sanctum` | `groundType: 'alloy_slab'|'beta_crust'`、`altitude ∈ [0.50, 0.75]`、`temperature ∈ [15, 28]`、`seismicPulse ∈ [0.40, 0.75]`、`ionization ∈ [0.35, 0.65]`、`ruinStratum: 3` | **绝对定点守卫**（锚定 `ring_beta` 与 `ring_core` 交界圣殿外阶；**零枪械**，接驳双 `eternity_auth_pylon`） | ① 第 3 层晶冕纪无尖角白瓷阶梯与双锁柱对称轮廓；② 音叉在 2 格内被强制拉入加密频段校验震颤；③ 教团旗帜与冷兵器禁卫哨戒标记。 |
| 15 | `boss_ouroboros` | `ring_core`<br>`core_sanctum` | `worldCoord` 紧邻 `(25,25)`（`r ≤ 3`）、`groundType: 'alloy_slab'`、`temperature ∈ [20, 35]`、`alphaDensity ∈ [0.60, 0.90]`、`ionization ∈ [0.60, 0.90]`、`seismicPulse ∈ [0.70, 0.95]` | **绝对定点守卫**（锚定主城自修复中枢，不随板块滑移） | ① 六角蜂窝自修复金属地面与闭环旋转声子光环；② 音叉呈现全频段六相轮转共鸣；③ 极高能量稳态但无自然雷暴或孢雾。 |
| 16 | `boss_arche` | `ring_core`<br>`core_sanctum` | `worldCoord === (25, 25)`（绝对圆心，永不滑移）、`groundType: 'alloy_slab'`、`temperature ∈ [22, 30]`、`ionization ∈ [0.80, 1.00]`、`seismicPulse ∈ [0.85, 1.00]`、`ruinStratum: 3` | **绝对定点终局守卫**（永生核心实验室最深处） | ① 360° 环形舱体与「共鸣音叉晶钥」产生最高强度双向共鸣；② 周边存在多层永恒时代权限门与自修复守卫残骸；③ 回音（Lira）的记忆日志出现强烈波动。 |
| 17 | `boss_quarantine_leviathan` | `ring_coast`<br>`ruin_site` / `core_sanctum` | `groundType: 'shallow_water'|'alloy_slab'`、`waterLevel ∈ [0.55, 1.00]`、`temperature ∈ [8, 22]`、`humidityIndex ∈ [0.75, 1.00]`、`ionization ∈ [0.45, 0.80]`、`ruinStratum: 3` | **定点守卫**（锚定东侧海边深水晶轨码头与检疫孤礁，抗板块滑移） | ① 海岸浅滩水位骤升与深水晶轨金属反光；② 海盐雾气中夹杂规律的激光折射光斑与水下电离波纹；③ 远观可见完整个人实验舱（`fac_quarantine_pod`）的 360° 环形轮廓。 |

---

## §5 肉鸽循环寻装与「二次解锁纠偏」机制

### 5.1 严格区分「历史永久蓝图记忆」与「单局重新获取装配」

为彻底解决传统重剧情锁卡关造成的重复枯燥，同时死守经典肉鸽“每局从零打拼、大地图寻宝规划构筑”的核心爽感，本系统将设施解锁严格拆分为两层独立状态：

1. **跨世永久蓝图集（`metaUnlockedBlueprints: Set<FacilityId>`）**：
   - 记录玩家在历史任意一世中**曾经成功解锁/拼装过至少一次**的设施种类（如 `fac_fusion_furnace`、`fac_fractionator`、`fac_anvil`、`fac_alchemy_table`、`fac_trial_rig`）。
   - 叙事解释：主角 24 岁觉醒后虽失去具体生活琐碎记忆，但通过共鸣音叉的跨世回响保留了**「晶冕纪工程肌肉记忆」**（直接支撑 `campaign/06` 第 1/2/3 世过场动画演进）。
2. **单局实时装配态（`runEquippedFacilities`）**：
   - **每一世开局瞬间，玩家在 `spawnCoord` 营地可用的设施永远严格受限于正典起点**：仅 1 座基础态 `fac_pinboard`（`activeTier = 0`）+ 1 座缺核熄灭冷炉 `fac_fusion_furnace`（`catalyticCoreDegraded = true`）。
   - **无论第几世，玩家每一局都必须在动态演化的 `50×50` 大地图中重新获取核心部件或收集素材、亲手修复/搭建并装配装置**，绝不“二周目开局直接满神装站街”。

### 5.2 二次解锁纠偏规则（第 1 次完整解锁 vs 第 2 次起自由搭建）

| 设施阶段 | 第 1 次解锁（`facId ∉ metaUnlockedBlueprints`） | 第 2 次及以后循环（`facId ∈ metaUnlockedBlueprints`） | 账本与 48 座定额守恒规则 |
|---|---|---|---|
| **核心工坊三仪殿**（熔炉点亮 / 分馏仪 / 冷锻铁砧） | 必须遵循完整外围探索与剧情指引：击杀外围 3 精英 Boss（`boss_watermill_warden`、`boss_outpost_automaton`、`boss_slag_forger`）获取核心部件后方能解锁组装 | **彻底取消首次剧情硬卡点限制！** 玩家拥有**双轨自由选择权**：<br>① **精英速通轨**：仍可按正常顺序猎杀外围精英 Boss 直接掉核心部件拼装；<br>② **大地图素材自建轨**：若玩家选择绕路或在新地形中未先打某精英，**可直接在大地图收集对应素材（Beta 精片、符文碎片、旧时代散件），按正常工序在营地或安全聚落现场搭建装配**！ | 现场新建严格登记为 `origin: 'player_legacy', status: 'player_built'`；绝不增发 `year0_canon` 48 座原厂定额！ |
| **炼金台与试车台**（`fac_alchemy_table` / `fac_trial_rig`） | 需触发玛尔塔猎团营地事件 / 深入 `ring_beta` 适应副城遗址修复开启 | 取消首次剧情门槛：既可去对应遗址寻回修复，也可在大地图集齐素材后直接现场按序搭建 | 同上；若寻回前世留守在 `prevCampCoord` 的重型自造设施，直接低成本修复并继承其 `hasPlayerUpgradeHistory` |

### 5.3 与 `campaign/06` 跨世遗产账本及三世过场演进的无缝兼容

1. **为何每世重装绝不枯燥重复**：
   - 虽然“每局重新获取/搭建”的肉鸽目标不变，但每次跨世（70–150 年）`stepCrossEraEvolution` 执行 `5×5` 拼图格有界滑移（`‖ΔP‖∞ ≤ 1` 拼图格）、沉降掩埋与挤压拱出后，**每局的地形地貌、Alpha 侵蚀前缘、天然缺口方位、外围 3 精英的新生态坐标、旧设施暴露点与敌群分布均真实不同**。
   - 玩家既能利用圆心 `(25,25)` 与 6 座深锚地幔井罗盘，在 `≤ 5` 格误差半径内“凭记忆寻回前世升级过的重型工坊”（高回报考古策略），也能用二次解锁自建轨快速成形构筑。
2. **三维正交设施模型与 P1/P2 规则完全继承**：
   - 开局选址 `spawnCoord` 严格通过 `occupiedCoords` 排除集避开历代留守重型设施坐标；轻便件 `Y0-PIN-05` / `Y0-FURN-04`（及地表现役便携件 `PL-CAMP-PIN*` / `PL-CAMP-FURN*`）按 P1/P2 规则随迁或序章复位；`player_upgraded` 状态跨世永不覆写。
   - 三世过场动画（`runCycle === 1` 笨拙对照残图 → `runCycle === 2` 肌肉记忆沉默盲装 → `runCycle >= 3` 一气呵成）与 `metaUnlockedBlueprints` 完全同构：第 2 世起玩家在触发装配时直接播放对应 `runCycle` 的娴熟演出并允许跳过。

---

## §6 开发顺序里程碑、UX 映射原则与 AC 自检表

### 6.1 Phase 1 → Phase 2 → Phase 3 严格开发顺序与里程碑

| 阶段 | 核心目标 | 必须冻结的交付物与数据结构 | 验收出口条件 |
|---|---|---|---|
| **Phase 1（优先）**<br>底层世界模拟与迷雾生态 | 完成 `WorldCellRecord` 投影适配、双时间尺度步进、`fogState` 四级状态机、6 通道感官端倪与 17 Boss 生态分布 | 1. `WorldSimCellAdapter`（只读映射 `src/world_sim/cell.js`）<br>2. `BossEcologyDirector`（17 Boss 生成/迁徙/当世击杀锁定）<br>3. `FogAndClueSystem`（4 级迷雾 + 音叉噪声场）<br>4. 跨世遗产账本与二次解锁 `metaUnlockedBlueprints` | 在无战斗 UI 条件下，可纯数据跑通 50×50 岛屿初始化、移动跨格触发微时间片、跨世 70–150 年拼图滑移不散架、17 Boss 100% 落位且端倪数值正确输出 |
| **Phase 2**<br>空间连续行军战斗与城镇切换 | 实现 `EnterCellContract` / `ExitCellContract` 对接、城镇独立页面与连续行军引擎（`ROWS_PER_WORLD_CELL = 8`） | 1. 城镇入口（含围城插曲例外）状态机<br>2. 连续行军引擎（`<2~3` 行前推、清屏赶路、侧翼入场）<br>3. 移动端 V1 纵向前推闭环 | 玩家从 `spawnCoord` 出发，可凭感官端倪绕避或追猎 Boss，踩城镇进休整/工坊页面，踩野外进连续行军战斗，跨格触发 `stepWorldMicroTick` |
| **Phase 3**<br>机制怪、地形拓展与 PC 环形前瞻 | 叠加全圈层敌人属性与机制怪、9 类微地形展开与素材管线、PC 端 V2 多向环形战斗拓展 | 1. 敌人属性与场地气候/地形共振（`03_*`）<br>2. 程序化微地形与四层考古图块（`04_*`）<br>3. V2 PC 端腹背受敌与环形弹射接口 | 底层硬核世界模拟数据无改动，表层肉鸽战斗爽感、机制深度与视觉辨识度全面达标 |

### 6.2 底层硬核模拟 → 表层肉鸽爽感包装 UX 映射原则

1. **信息降维呈现**：底层 `WorldCellRecord` 拥有 30+ 精细物理参数，但表层 HUD 只向玩家暴露**颜色、波纹、温度计、1 个威胁图标与回音的 1 句短评**，做到“3 秒看懂前方危险与收益”。
2. **因果即时反馈**：音叉一敲，迷雾立刻掀开（爽），同时周边红点波纹向自己聚拢（紧张）；清屏越快，行军赶路跨越格数越多（爽），且每跨 1 格都能直观看到天气或周边端倪的细微变化。

### 6.3 AC-1 / AC-2 / AC-3 / AC-8 逐条自检表

| 验收项 | 自检核查要点 | 结论 |
|---|---|---|
| **AC-1** | 仅写入 `docs/design/world-march/01_world_sim_fog_and_boss_ecology.md`；零修改 `src/`、`tests/`、`campaign/01..07_*.md`；零触碰 `d:\aibet`；零姊妹库术语；时代锁定「晶冕纪」「永恒时代」「晚复种时代」 | **PASS** |
| **AC-2** | 明确声明彻底废除 `campaign_100f`“第 N 回合固定出 Boss”（保留 `standard_20f` 兼容）；建立 `WorldCellRecord` 驱动架构、城镇独立页面 vs 连续行军切换契约（`EnterCellContract`/`ExitCellContract`）与 Phase 1→2→3 开发顺序 | **PASS** |
| **AC-3** | 完整定义 `unexplored → sensed_clue → scouted → visited` 四级迷雾与音叉招怪副作用、6 类量化端倪通道；100% 覆盖全部 17 位 `boss_*` 精确环境偏好、迁徙倾向与预判端倪；严守内环零枪械与 Beta 物理；落地“历史首次解锁后，第 2 次循环起取消剧情卡点可按序收集素材直建，但每局仍需重装”机制 | **PASS** |
| **AC-8** | 100% 字面锁定 `worldCoord`、`ringId`、`cellMode`、`BATTLE_COLS=6`、`BATTLE_VISIBLE_ROWS=9`、`ROWS_PER_WORLD_CELL=8`、`WorldCellRecord` 顶层字段、17 Boss ID、9 设施 ID 与 6 状态机、9 微地形枚举，完全兼容 `campaign/04..06` 正典 | **PASS** |
