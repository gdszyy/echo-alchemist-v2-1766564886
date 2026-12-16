# 《Echo Alchemist（回响炼金师）》连续行军推进引擎、侧翼入场与多向环形战斗架构规范

> **文档编号**：`02_continuous_march_and_multidir_combat.md`  
> **专项角色**：`@march-combat-expert`（连续行军推进引擎、侧翼入场与多向环形战斗架构师）  
> **对齐依据**：  
> - [00_system_experts_charter_and_ac.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/world-march/00_system_experts_charter_and_ac.md)（§0–§2 之 AC-1、AC-2、AC-4、AC-8）  
> - [04_crystal_physics_and_island_canon.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/campaign/04_crystal_physics_and_island_canon.md)（Beta 双保险极化闭环、`ALPHA → BETA` 不可逆、串频劫持、内环零枪械、50×50 孤岛母图与 48 座原厂守恒）  
> - [05_dynamic_world_sim_and_legend_ecology.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/campaign/05_dynamic_world_sim_and_legend_ecology.md)（双时间尺度世界模拟、6 功能相、硅-碳共生异种部落与涌现博弈）  
> - [06_ring_progression_bosses_and_emergent_campaign.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/campaign/06_ring_progression_bosses_and_emergent_campaign.md)（五大空间圈层与 17 位 Boss 生态池）  
> **工作边界**：纯设计架构文档，未修改 `src/`、`tests/`、`docs/design/campaign/01..07_*.md` 或其他专家交付文档；严守本作正典隔离边界与时代称呼铁律（**「晶冕纪」**、**「永恒时代」**、**「晚复种时代」**）。

---

## §0 跨文档共享契约与物理-架构边界锁定（AC-8 对齐）

### 0.1 共享常量、枚举与数据契约（与 `01_*`、`03_*`、`04_*` 100% 字面一致）

```ts
// 1. 宏观大地图坐标与空间圈层（50×50 孤岛母图，圆心 (25, 25)）
export interface WorldCoord { gx: number; gy: number; } // 0..49, 0..49
export type RingId = 'ring_outer' | 'ring_alpha' | 'ring_beta' | 'ring_core' | 'ring_coast';
export type CellMode = 'settlement_town' | 'wild_march' | 'ruin_site' | 'rift_gate' | 'core_sanctum';

// 2. 微观行军战场网格与步距换算常量
export const BATTLE_COLS = 6;                    // 列索引 0..5
export const BATTLE_VISIBLE_ROWS = 9;            // V1 移动端单向纵向行军：顶部生成行 row = 0，防线底线 row = 8
export const MARCH_ROW_UNIT = 1;                 // 1 marchRow = 1 战场纵向行（6 列网格）
export const ROWS_PER_WORLD_CELL = 8;            // 每向前推进 8 行跨入下一大地图格 worldCoord

// 3. 连续行军推进阈值常量
export const NORMAL_ADVANCE_TRIGGER_ROWS = 3;    // 场上剩余敌人所占行数 < 3（即 occupiedEnemyRows <= 2）时主动向前补线 1~2 行
export const CLEAR_SURGE_MIN_ROWS = 4;           // 完全清屏触发大幅赶路推进最小步长
export const CLEAR_SURGE_MAX_ROWS = 8;           // 完全清屏触发大幅赶路推进最大步长（可跨越多行甚至直接跨格）

// 4. 消费 04_* 的战场微地形枚举与防堵死不变量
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
// 硬不变量：任意横行 passableColsCount >= 2

// 5. 消费 01_* 的 WorldCellRecord 精确字段接口（100% 字面锁定对齐 01_* §1.1）
export type FogState = 'unexplored' | 'sensed_clue' | 'scouted' | 'visited';
export type AlphaRole = 'collector' | 'conduit' | 'reservoir' | 'frontier' | 'dormant' | 'generic' | null;
export type CellCrystalType = 'EMPTY' | 'ALPHA' | 'BETA' | 'BIO';
export type RuinRevealState = 'unknown_fog' | 'rumored' | 'identified';

export interface WorldCellRecord {
  worldCoord: WorldCoord;
  ringId: RingId;
  cellMode: CellMode;
  fogState: FogState;
  terrain: {
    biomeId: string;
    altitude: number;
    slope: number;
    groundType: 'loam' | 'basalt' | 'ash_silt' | 'beta_crust' | 'crystal_glass' | 'alloy_slab' | 'shallow_water';
    waterLevel: number;
    basinDepth?: number;
    moveCost?: number;
  };
  climate: {
    temperature: number;
    humidityIndex: number;
    windX: number;
    windY: number;
    climatePotential: number;
    crystalClimateCharge: number;
    hasThunderstorm: boolean;
  };
  crystal: {
    cellType: CellCrystalType;
    alphaRole: AlphaRole;
    alphaDensity: number;
    betaDensity: number;
    ionization: number;
    seismicPulse: number;
    sporeMist: number;
  };
  ecology: {
    factionId: 'none' | 'outer_militia' | 'alpha_swarm' | 'xeno_tribe' | 'beta_citadel' | 'core_automaton' | 'coast_quarantine';
    tribeId: string | null;
    enemyPoolIds: string[];
    threatLevel: number;
    bossPresenceIds: string[]; // 锁死 17 位 Boss ID
  };
  site: {
    ruinId: string | null;
    ruinRevealState: RuinRevealState;
    ruinStratum: 0 | 1 | 2 | 3 | 4;
    facilityIds: string[];
    npcIds: string[];
    settlementId: string | null;
  };
}
```

### 0.2 物理正典与职责边界声明
1. **弹珠双保险极化闭环**：战斗每回合遵循 `campaign/04` 锁定的物理闭环——战前**研磨钉板（`fac_pinboard`）**受控低速极化（$a < a_{\text{crit}}$，形成定向电畴织构与残余应变图样）→ **电磁晶轨主炮**超高速发射并触发**受控压电雪崩释能**（$a \ge a_{\text{crit}}$）→ 弹珠电畴弛豫归零退回安全基态并回收入膛。
2. **正典红线**：`ALPHA → BETA` 单向不可逆；Alpha 强声子场可**串频劫持**城邦无加密粗糙 Beta 魔石人，但绝不复活 Beta；内环（`ring_beta`）**零枪械远程**（仅冷兵器、重甲、投石机、硅尖标枪与粗糙 Beta 魔石人）；全岛 `50×50` 母图圆心 `(25, 25)`、48 座原厂定额总数守恒。
3. **推位移裁决与零位移替代规范对齐（服从 `03_*` 终审裁决）**：本连续行军引擎全面执行 `@enemy-mechanics-expert`（`03_enemy_attributes_mechanics_and_knockback_eval.md` §3.2–§3.3）对“推动敌人位移（击退/推挤/拉扯）”的最终工程裁决——**`不做`**（仅保留 `boss_devourer` 等极个别 Boss 在自身回合行动阶段的脚本化吞噬演出，不属于玩家驱动的物理位移系统）。战斗网格严格锁定静态格点占位，并直接落地 `03_*` §3.3 定义的 **4 项零位移高爽感替代规范**：① 受击硬直停步 `Stagger / Halt`（含 2 回合惯性稳态防永动）；② 原地受击 `±4px` 弹性微颤 + 邻接障碍的地形共振冲击波 `Tile Shockwave`；③ `wind` 声子气旋场非位移 `30%` 聚伤溅射；④ `Armor Shatter` 晶甲碎裂剥离。

---

## §1 空间连续行军推进（「赶路」）核心战斗引擎（AC-2、AC-4 核心）

### 1.1 彻底废除「固定回合出怪 / 出 Boss」范式
传统塔防/弹珠肉鸽将“第 $N$ 回合”硬绑定到“第 $N$ 波怪或第 $N$ 关 Boss”，导致战斗与大地图探索割裂。本架构完成以下根本转型：
- **回合（Turn）降级为纯战斗内部节拍**：
  一个标准战斗回合严格由 **5 个内部微阶段** 构成：
  1. `PHASE_PINBOARD_POLARIZE`：战前研磨钉板受控低速极化上弦；
  2. `PHASE_AIM_AND_FIRE`：主炮瞄准与超高速电磁晶轨发射；
  3. `PHASE_BALLISTIC_RESOLVE`：弹珠碰撞、压电雪崩释能、零位移地形共振冲击波（`Tile Shockwave`）/ `wind` 声子气旋场 / `Armor Shatter` 结算与退极化回收；
  4. `PHASE_ENEMY_AND_ENV_ACT`：先结算 `Stagger / Halt` 停步判定（带 `Stagger` 的常规敌人本回合跳过向前步进，同时推进 2 回合惯性稳态免疫计数；Elite/Boss 转为蓄力延迟），再执行其余存活敌人行动与地形/气候周期结算（如雷暴充能、水渠导电、孢雾扩散）；
  5. `PHASE_MARCH_SCROLL_EVAL`：**行军卷轴推进判定**——依据当前场上敌情决定原地交战、常规补线推进（`1~2` 行）或清屏全速赶路（`4~8` 行）。
- **100% 空间坐标驱动遇敌**：战斗中前方 `row = 0` 即将卷入什么地形、气候、生物部落、设施遗迹或 17 位 Boss 中的哪一位，**100% 由玩家沿大地图移动时消费的 `WorldCellRecord` 决定**，与“当前是第几回合”零耦合。

### 1.2 战场网格坐标系与行军卷轴数学定义
在 V1 移动端纵向行军拓扑（`BATTLE_COLS = 6`, `BATTLE_VISIBLE_ROWS = 9`）下：
- `row = 0`：视野最前方（顶部前推生成行，刚从大地图前方切片卷入的地形与敌群）；
- `row = 1..7`：中前场至中后场交战区；
- `row = 8`：我方防线底线（主炮炮台基座位于 `row = 8.6` 处）。

每次向前推进 `advanceRows` 行时，执行**视口相对逆向平移**：
- 场上所有仍在存活的敌方单位、非阻挡/阻挡地形图块（`BattleTileType`）、地面掉落物与预告信标统一执行 `row += advanceRows`；
- 超出 `row >= BATTLE_VISIBLE_ROWS`（`row >= 9`）的已跳过安全地形与拾取物自动结算回收（见 §1.4 沿途自动拾取）；若有敌人因特殊情况越过 `row = 8` 触及防线，在推进前即先触发防线撞击判定（推进本身**不会**凭空把存活敌人强行“推过防线”致死，见 §1.3 防线安全锁）；
- 顶部新空出的 `row = 0 .. advanceRows - 1` 逐行从**前方切片缓冲区（`ForwardSliceBuffer`）**弹出并实例化。

### 1.3 常规补线推进规则（杜绝打空靶与垃圾回合）
当玩家打空了前排或清掉大部分敌人，若等待剩余零星后排慢吞吞走下来，会产生极其枯燥的“垃圾等待回合”。因此建立**主动前推补线法则**：

1. **占用行数判定公式**：
   定义场上存活敌人的纵向占行深度 `occupiedEnemyRows` 与顶部连续空行数 `topClearedRows`：
   ```ts
   // 仅统计当前处于可交战区内、且未处于脱战撤离态的存活敌人
   const activeRows = new Set(aliveEnemies.map(e => Math.floor(e.row)));
   const occupiedEnemyRows = activeRows.size;
   const minEnemyRow = aliveEnemies.length > 0
     ? Math.min(...aliveEnemies.map(e => Math.floor(e.row)))
     : BATTLE_VISIBLE_ROWS;
   const topClearedRows = minEnemyRow; // 从 row=0 起连续无敌人的行数
   ```
2. **触发条件与步长计算**：
   - 当 **`aliveEnemies.length > 0` 且 `occupiedEnemyRows < NORMAL_ADVANCE_TRIGGER_ROWS`（即 `occupiedEnemyRows <= 2`）** 时，触发**常规补线推进**：
     - 若 `topClearedRows >= 2`（前场已空出至少 2 行），主动向前推进 **`advanceRows = 2`**；
     - 若 `topClearedRows === 1`（或底部第 7/8 行尚有贴脸敌人需留出安全缓冲），主动向前推进 **`advanceRows = 1`**。
   - **防推入防线安全锁（Safety Clamp）**：若当前存活敌人中最大行号 `maxEnemyRow >= 7`，则常规推进**禁止**把该敌人直接推过底线 `row = 8`——此时要么锁定 `advanceRows = 0` 先处理贴脸威胁，要么仅在 `maxEnemyRow <= 6` 时执行 `advanceRows = 1~2`，确保“推进卷轴”永远是玩家获利的主动追击，而非自己把怪拉进家里秒杀自己。
   - 效果：玩家永远面对至少 3 行以上的有效交战纵深，屏幕上始终有高密度目标可打，彻底消灭“剩 1 个残血后排怪拖 3 个空回合”的节奏黑洞。

### 1.4 清屏赶路（Clear-Surge March）正反馈机制
当玩家通过优秀的研磨钉板极化与弹珠构筑，在单回合内清空场上全部敌人（`aliveEnemies.length === 0`）时，触发**「全速赶路推进（Clear-Surge March）」**——将肉鸽“高火力秒怪”直接转化为“大地图高速推进”的超级正反馈：

1. **赶路步长计算公式**：
   $$\text{rawSurge} = \text{CLEAR\_SURGE\_MIN\_ROWS} + \left\lfloor \text{overkillBonus} + \text{slopeMod} + \text{terrainResistMod} \right\rfloor$$
   $$\text{advanceRows} = \text{clamp}(\text{rawSurge},\ \text{CLEAR\_SURGE\_MIN\_ROWS},\ \text{CLEAR\_SURGE\_MAX\_ROWS})$$
   其中：
   - `CLEAR_SURGE_MIN_ROWS = 4`，`CLEAR_SURGE_MAX_ROWS = 8`（满额 `8` 行即等价于**单回合直接跨越 1 整格 `worldCoord`**！）；
   - `overkillBonus ∈ [0, 2.5]`：根据本回合溢出伤害比（`excessDamage / totalMaxHp`）与未消耗弹珠余速折算，火力越猛、溢伤越高，赶路越远；
   - `slopeMod ∈ [-1.0, +1.5]`：消费 `WorldCellRecord.terrain.slope`，下坡顺风加速（`+1` 行）、陡峭上坡微减速（`-1` 行）；
   - `terrainResistMod ∈ [-1.0, +0.5]`：消费 `groundType` 与 `crystal.alphaDensity`（如平坦砾石路/公路 `+0.5`，深泥沼/高密棘丛 `-1.0`）。
2. **赶路沿途自动结算（零操作微收益）**：
   - 在快速卷轴跨越的 `4~8` 行内，所有沿途未遇阻的**散落 Beta 微尘、晶石碎片、干粮补给与普通战利品**由炮台前端磁力吸尘网自动吸纳拾取，并伴随连续清脆的叮咚计数音效；
   - 若跨越路径经过 `water_channel` 或 `waystone_beacon` 等有益地形，自动触发“路过汲水散热 / 路标微充能”轻量增益。
3. **视听爽感反馈**：
   - 镜头拉出微幅速度线（Motion Blur Streaks）+ 地面履带/车轮加速滚卷；
   - 顶部大地图行军进度条高速充能暴涨并弹出 `SURGE +6 ROWS!` / `SECTOR CLEARED!` 短促动效；
   - 玩家直观感受到：**“我构筑越强、清屏越快，在大地图上赶路抢占遗址和追截 Boss 的速度就越快！”**

### 1.5 防越界与硬刹车规则（Hard-Brake Rules）
为了防止“清屏赶路一口气冲过 8 行”导致玩家莫名其妙冲进城镇、一头撞死在 Boss 脸上或错失关键遗址探索，必须在推进执行前运行 **逐行前瞻碰撞检测（Lookahead Brake Check）**：

```ts
function computeClampedAdvanceRows(rawAdvanceRows: number, buffer: ForwardSliceBuffer): {
  finalRows: number;
  brakeReason: 'none' | 'settlement_town' | 'boss_encounter' | 'high_risk_gate' | 'key_landmark';
}
```

逐行扫描前方第 `1 .. rawAdvanceRows` 行，一旦命中以下任一条件立即触发**硬刹车截停**：

| 硬刹车触发条件 | 消费字段（`01_*` / `04_*`） | 截停定位规则 | 玩家体验意图 |
|---|---|---|---|
| **前方遇城镇格** | `cellMode === 'settlement_town'` | 精准停在城镇外围哨戒带边界行（距城门 `2` 行处） | 触发优雅城镇收束流程（§3.3），绝不直接冲穿城镇 |
| **前方遇活跃 Boss** | `ecology.bossPresenceIds.length > 0` | 截停于 Boss 所在行进入视野顶部 `row = 0..1` 处 | 让玩家看清 Boss 轮廓、破绽提示并先完成一轮研磨上弦再开战，绝不“撞脸暴毙” |
| **高危裂隙/圣殿入口** | `cellMode === 'rift_gate' \|\| cellMode === 'core_sanctum'` | 截停于入口前 `1` 行安全缓冲带 | 提示高危区域警告（如音叉共鸣告警 / 永恒时代权限门校验） |
| **关键未探索地标** | `cellMode === 'ruin_site'` 或 `site.npcIds.length > 0` 或 `BattleTileType === 'npc_camp_shelter'` | 截停于地标进入中前场 `row = 2` 处 | 确保玩家有机会交互、挖掘或停靠 NPC 营地，不被强制跳过 |

> **关键设计**：硬刹车时若发生步长截断（例如原定赶路 `7` 行，第 `4` 行遇到 Boss 截停），剩余未跑完的动量转化为**「先手整备加成」**（如额外 `+1` 次钉板微调或首回合主炮初速微增），避免玩家感觉“清屏奖励被系统吞了”。

---

## §2 多向入场规则（顶部前推 + 左右两侧切入/包抄）（AC-4 核心）

### 2.1 三向入场拓扑与逻辑
连续行军并非敌人只排成一排从顶部呆板下压。在野外行军时，敌群不仅从**顶部前推边界（`row = 0`, `col ∈ [0, 5]`）**随卷轴正面压入，还会从**左侧边缘（`col = 0`）**与**右侧边缘（`col = 5`）**向内切入包抄，形成极具压迫感与几何弹射乐趣的立体战场。

```text
          col 0   col 1   col 2   col 3   col 4   col 5
        ┌───────┬───────┬───────┬───────┬───────┬───────┐
row 0   │ [Top] │ [Top] │ [Top] │ [Top] │ [Top] │ [Top] │  ◀ 顶部前推生成行
        ├───────┼───────┼───────┼───────┼───────┼───────┤
row 1   │ [L-IN]│       │       │       │       │ [R-IN]│  ┐
row 2   │ [L-IN]│       │       │       │       │ [R-IN]│  │ 侧翼安全切入带
row 3   │ [L-IN]│       │       │       │       │ [R-IN]│  │ row ∈ [1, 4]
row 4   │ [L-IN]│       │       │       │       │ [R-IN]│  ┘
        ├───────┼───────┼───────┼───────┼───────┼───────┤
row 5   │       │       │       │       │       │       │  ┐
row 6   │  禁止 │  禁止 │  禁止 │  禁止 │  禁止 │  禁止 │  │ 侧翼禁刷保护带
row 7   │  侧刷 │  侧刷 │  侧刷 │  侧刷 │  侧刷 │  侧刷 │  │ row ∈ [5, 8]
        ├───────┼───────┼───────┼───────┼───────┼───────┤
row 8   │       │       │ [炮台]│ [炮台]│       │       │  ◀ 防线底线
        └───────┴───────┴───────┴───────┴───────┴───────┘
```

### 2.2 刷怪边界、安全间距与 1 回合预告不变量
为保证“包抄有博弈感但不偷袭恶心人”，强制执行以下 **4 条硬性不变量**：

1. **安全行带锁定不变量**：
   - 左侧（`col = 0`）与右侧（`col = 5`）切入的允许行带严格锁定为 **`row ∈ [1, 4]`**。
   - **严禁在 `row >= 5`（尤其是贴近防线的 `row = 6..8`）直接侧向刷怪**，彻底杜绝敌人从屏幕边缘贴脸出现并在同一回合越过底线秒杀玩家的恶性体验。
2. **1 回合提前预告机制（Telegraph Invariant）**：
   - 任何侧翼入场单位**禁止在无预警情况下凭空现身**。
   - 必须提前 **1 回合**（即第 $T$ 回合结束 `PHASE_MARCH_SCROLL_EVAL` 阶段）在目标边缘格（`col = 0` 或 `col = 5`, `row ∈ [1, 4]`）的外侧边缘槽生成**侧翼预告信标（Flank Telegraph）**：
     - 视觉表现为对应生态的物理征兆（硅-碳异种部落显示**地面沙尘/感振声子波纹箭头**；Alpha 畸变体显示**紫色声子电离裂隙脉冲**；海边孤礁显示**盐水泡沫涌动**）；
     - 玩家可在本回合通过调整弹道斜角（利用侧墙高角度斜向反弹扫射边缘）或留存穿透/散射弹珠提前布防，将“被动挨打”转化为“预判截杀”。
3. **与 `04_*` 非敌占地形的防卡死与挤出规则**：
   - 若预告的侧翼入口格 `(col = 0 | 5, row)` 在卷轴推进后恰好被不可站怪地形（`ruin_wall`、`npc_camp_shelter`、`waystone_beacon`）或既有单位占据：
     - **Step 1（同列上下顺延）**：在安全带 `row ∈ [1, 4]` 内搜索距离原目标行最近的空闲可通行格（`passable` 且无实体）；
     - **Step 2（横向内切挤出）**：若该侧边缘整段被长条遗迹墙遮挡，则由侧向入口向内侧偏移 1 列（`col = 1` 或 `col = 4`）的连通开口格切入（仅限该格与外侧存在连通路径时）；
     - **Step 3（兜底延后）**：若仍无合法空位，则将该侧翼单位推入顶部 `row = 0` 队列或顺延至下一回合重新判定，**绝不强行叠罗汉，且严守任意横行 `passableColsCount >= 2` 的防堵死不变量**。
4. **单回合侧翼密度上限**：
   - 为保持 V1 竖屏信息清晰，单回合左右两侧同时切入的敌人总数上限设为 `MAX_FLANK_SPAWNS_PER_TURN = 2`（通常左 1 或右 1，高威胁区至多左右各 1），确保主战场焦点仍在正前方推进纵深。

### 2.3 五大圈层的侧翼生态偏好矩阵
不同空间圈层的敌人遵循各自生态习性选择侧翼包抄策略（消费 `WorldCellRecord.ringId`、`crystal.alphaRole` 与 `ecology.tribeId`）：

| 空间圈层 | 主导生态 | 侧翼入场倾向 | 典型切入单位与战术意图 |
|---|---|---|---|
| **`ring_outer`** | 废矿爬虫、散生晶簇怪 | **低频（10%–15%）** | 偶发废矿爬虫从两侧岩缝钻入，作为教学引导让玩家熟悉“斜射打侧墙弹射清边” |
| **`ring_alpha`** | Alpha 6 功能相畸变体 | **中高频（30%–45%）** | 当邻格存在 `frontier`（侵蚀前缘）或 `conduit`（输能晶脉）时，沿侧向晶脉横向蔓生切入；若处于 `hasThunderstorm === true`，闪电导弧怪优先从迎风侧（`windX` 方向）切入 |
| **`ring_beta`** | **硅-碳共生异种部落**（主力） | **高频战术包抄（45%–60%）** | 异种部落擅长利用地形与矿尘隐蔽，从左右两侧 `row ∈ [2, 4]` 协同包抄：先由侧翼**掷矛感振兵**（投掷非爆裂硅尖标枪，严守零枪械铁律）切入骚扰，配合正面硅甲重盾卫形成夹击 |
| **`ring_core`** | 晶冕纪自修复安保机械 | **精准夹击（35%）** | 沿预设隐藏巡逻导轨从左右对称位切入，伴生 `self_repair_aegis_wall` 护盾交叉掩护 |
| **`ring_coast`** | 盐蚀水陆守卫、检疫机兵 | **潮汐侧涌（30%）** | 随 `water_channel` 涨潮节拍从靠近海岸一侧的浅滩格涌入 |

---

## §3 宏观大地图 × 微观行军步距换算与城镇切换闭环（AC-2、AC-4 核心）

### 3.1 `MarchState` 核心数据结构
```ts
export interface MarchRouteStep {
  targetCoord: WorldCoord;
  edgeDirection: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';
  estimatedThreat: number;
  knownCellMode: CellMode | 'unknown_fog';
}

export interface MarchState {
  // 宏观坐标锚点
  currentWorldCoord: WorldCoord;      // 当前所处 50×50 大地图格 { gx, gy }
  nextWorldCoord: WorldCoord | null;  // 下一目标格（由玩家航向或路标分叉选定）
  heading: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

  // 微观步距进度
  cellProgressRows: number;           // 当前格内已推进的行数，严格约束 ∈ [0, 7]
  totalMarchRows: number;             // 本次出城/全局累计行军总行数（1 marchRow = 1 战场行）

  // 路线与缓冲区
  routeQueue: MarchRouteStep[];       // 玩家预设或动态分叉的后续大地图路径队列
  forwardSliceBuffer: MarchRowSlice[]; // 预生成的至少 16 行（覆盖当前格余量 + 下一格）微观战场行切片
  activeMode: 'wild_march' | 'town_transition' | 'in_town' | 'boss_arena';
}
```

### 3.2 `ROWS_PER_WORLD_CELL = 8` 跨格结算与无缝生态渐变
每当战斗内执行一次行军推进 `advanceRows`（无论常规补线 `1~2` 行还是清屏赶路 `4~8` 行）：

1. **步距累加与跨格判定**：
   ```ts
   marchState.cellProgressRows += advanceRows;
   marchState.totalMarchRows += advanceRows;

   while (marchState.cellProgressRows >= ROWS_PER_WORLD_CELL) {
     marchState.cellProgressRows -= ROWS_PER_WORLD_CELL;
     onCrossWorldCell(marchState, worldSim);
   }
   ```
2. **跨格原子结算 `onCrossWorldCell`（对接 `01_*` `EnterCellContract` / `ExitCellContract` 与 `04_*` `CellMarchChunk`）**：
   - **回传 `ExitCellContract`**：每次跨格或收束时向 `world_sim` 回传 `ExitCellContract`，精确上报 `rowsAdvanced`、`cellsTraversed`、`slainBossIds`、`breachOpened / breachSealed` 及 **`timeSliceTicks = Math.floor(rowsAdvanced / ROWS_PER_WORLD_CELL)`**（驱动底层 `world_sim` 推进对应数量的微时间片，使全岛气候、Alpha 扩张、挖掘队与商队与玩家真实行军同步演化）；
   - **消费 `EnterCellContract`**：从 `01_*` 接收下一格的 `EnterCellContract`（含 `climateSnapshot`、`crystalSnapshot`、`terrainSnapshot`、`microTerrainWeights`、`tuningKeyNoiseBonus` 与 `adjacentSettlementSupport`）：
     - 将 `tuningKeyNoiseBonus` 直接叠加入本格顶部生成密度与 §2.3 侧翼切入概率；
     - 将 `microTerrainWeights` 交由 `04_*` 展开为 `6×8` 的 `CellMarchChunk` 并注入 `forwardSliceBuffer`；
   - **坐标与迷雾更新**：`currentWorldCoord = nextWorldCoord`，将新踏入格的 `fogState` 更新为 `'visited'`；
   - **无缝渐变注入（Zero Loading Screen）**：系统预先在 `forwardSliceBuffer` 中缓存了当前格末尾 2 行与下一格开头 2 行的**4 行生态过渡带（Biome Transition Band）**，地形材质（`groundType`）、气温/湿度色调与环境粒子按线性插值渐变，敌群池平滑混入，**全程无任何黑屏切换或加载弹窗**。

### 3.3 碰到城镇格（`cellMode === 'settlement_town'`）的优雅收束闭环
无论玩家身处 `ring_outer` 的晚复种迁徙聚落，还是 `ring_beta` 的隔离人类 Beta 城邦，当行军探测到前方进入 `cellMode === 'settlement_town'` 时，执行标准化的**「入城收束 → 独立城镇页面 → 离城续行」**闭环：

```mermaid
stateDiagram-v2
    [*] --> WildMarch: 野外连续行军战斗
    WildMarch --> HardBrakeBoundary: 前瞻检测到 settlement_town\n硬刹车截停于城外 2 行哨戒带
    HardBrakeBoundary --> TownPerimeterClear: 清剿残敌 OR 触发城防协防驱离
    TownPerimeterClear --> SaveMarchSnapshot: 保存弹匣/构筑/背包/WorldCoord 状态
    SaveMarchSnapshot --> IndependentTownPage: 平滑切入【独立城镇页面】\n(吃住休整 / 工坊 / 贸易 / NPC / 选下一航向)
    IndependentTownPage --> WildMarch: 玩家点击【出城继续行军】\n按选定 heading 重建 ForwardSliceBuffer
```

1. **哨戒带收束（杜绝带着一屏怪进城）**：
   - 硬刹车截停于城镇边界前 2 行后，顶部 `row = 0` 不再刷新野外新怪；
   - 若场上仍有残余野外追兵：玩家可手动清剿残敌，或由城防哨塔/民兵（`defenseRating`）发射协防弩箭/投石协同驱离（注：若此时正处于 `settlement.isUnderSiege === true` 或 `ring_beta` 开洞未封导致 `boss_hijacked_golem` 在城门激活，则按 `01_*` §1.3「协防围城插曲（Town Siege Episode）」先执行 1 场定距守城战 `advancesMainRound: false`，胜利后再解锁正常城镇页面）。
2. **状态快照保存与独立城镇页面切换**：
   - 残敌清零后，行军引擎向 `01_*` 回传 `ExitCellContract`（`exitReason: 'arrived_settlement'`），弹出轻量“抵达聚落/城邦”横幅，自动保存当前玩家 HP、弹珠背包、符文主板、遗物、工坊状态及 `MarchState`；
   - 切入**独立城镇页面（Town Hub UI）**：
     - **吃住休整**：补给干粮净水、恢复耐久、清理晶尘负荷；
     - **工坊操作**：使用当前可用设施（`fac_pinboard`、`fac_fusion_furnace`、`fac_fractionator`、`fac_anvil`、`fac_alchemy_table`）进行合成、升炼、镶嵌与试车；
     - **贸易与情报**：矿胚交易、交谈打听传闻（将 `unknown_fog` 遗址转为 `rumored`）、薇拉考证古文本、接取护送或清剿委托；
     - **出城航向选择**：在大地图局部界面选定下一段出城方向（`routeQueue`），点击「出城行军」即无缝恢复 `wild_march` 连续战斗。

---

## §4 移动端 V1 主线 vs PC 端 V2 多向环形/腹背受敌战斗前瞻架构（AC-4 核心）

### 4.1 明确边界：V1 移动端单向主线 vs V2 PC 端多向拓展
- **V1（移动端优先，竖屏单手操作）**：
  - 锁定 **`vertical_march_v1`** 模式：`6×9` 纵向网格持续向前推进，主炮固定于底部防线中央（`row = 8.6`），仅向上方 180° 扇区发射；
  - 左右侧翼切入的敌人严格限定在 `row ∈ [1, 4]`，完全处于主炮向上斜射与左右侧墙一次反弹的天然火力覆盖区内，**单手拇指即可完成全部瞄准、发射与行军，零视角切换负担**。
- **V2（PC 端 / 横屏拓展：腹背受敌与 360° 多向环形围攻）**：
  - 解锁 **`bidirectional_dual_v2`**（窄巷/峡谷前后夹击，上下双防线切换攻防）与 **`radial_360_arena_v2`**（据点死守 / 终局核心实验室 `ring_core` 360° 全向围攻、炮台居于中央圆环，全范围弹射）。

### 4.2 统一底层抽象架构（零返工演进设计）
为了确保 V1 代码在 V2 拓展时不发生推翻重来，物理引擎与网格模型从第一天起即基于统一拓扑抽象构建：

```ts
export type BattlefieldTopologyMode =
  | 'vertical_march_v1'     // V1 移动端：单向纵向行军，底部炮台，顶部+两侧(1..4)入场
  | 'bidirectional_dual_v2' // V2 PC端：前后双线夹击，炮台中置可上下翻转
  | 'radial_360_arena_v2';  // V2 PC端：360°环形围攻（9×9或极坐标环阵），炮台居中全向弹射

export interface TurretOrientation {
  mode: BattlefieldTopologyMode;
  facingSector: 'north_up' | 'south_down' | 'free_360';
  aimAngleRad: number;          // V1 限制在 [-0.92π, -0.08π]；V2 dual 按扇区翻转；V2 360° 为 [-π, π]
  flipCooldownTurns: number;    // bidirectional_dual_v2 切换上下朝向的节拍标记（免费/低耗瞬切）
}

export interface PhysicsBoundarySpec {
  mode: BattlefieldTopologyMode;
  reflectiveWalls: ('top' | 'bottom' | 'left' | 'right' | 'outer_ring')[];
  recoveryZone: 'bottom_rail' | 'center_collector_ring';
  maxBounceBudget: number;      // 单发弹珠最大反弹次数预算，防止 360° 封闭环形内无限死循环弹射
  minRadialEscapeVelocity: number; // 穿心防卡死最小逃逸速度阈值
}
```

#### V2 多向环形核心物理机制
1. **炮台转向状态机（`TurretOrientation`）**：
   - 在 `bidirectional_dual_v2` 中，主炮位于战场中轴线，上下两半场各自推进/压迫；玩家可随时通过按键瞬间切换 `north_up` / `south_down` 朝向，且部分具有“背向折射”词条的弹珠可穿过中轴线打击另一侧；
   - 在 `radial_360_arena_v2` 中，主炮安装于晶冕纪标准 **360° 环形旋转底座**上，支持任意角度发射，利用四周环形能量护壁实现全范围多角弹射（极度契合 `ring_core` 实验室无尖角 360° 环形舱体正典美学）。
2. **封闭边界能量回收回流与防卡死**：
   - V1 弹珠碰到底部 `bottom_rail` 即完成退极化回收；V2 的 `radial_360_arena_v2` 中，弹珠耗尽 `maxBounceBudget` 或动能衰减至阈值后，触发**中心电磁回流牵引（Center Collector Ring）**，沿最短径向吸附回中央炮台完成退极化归槽，绝不卡死在边角。

### 4.3 移动端 V1 vs PC 端 V2 UI 与操控适配对照表

| 维度 | V1 移动端（`vertical_march_v1`） | V2 PC 端（`bidirectional_dual_v2` / `radial_360_arena_v2`） |
|---|---|---|
| **屏幕布局与比例** | `9:16` 竖屏优先；上方 `12%` 行军条与气候徽章，中部 `68%` 6×9 战场，底部 `20%` 炮台与弹匣 | `16:9` 横屏；左侧面板显示研磨钉板实时极化状态，中央宽阔多向战场，右侧显示大地图与生态雷达 |
| **瞄准与发射操控** | **单指按住拖拽瞄准线 + 松手发射**（支持底部半圆拉弓式反向/正向双模式手势） | **鼠标自由 360° 指向瞄准 + 左键发射**；`A/D` 或滚轮微调出膛偏角 |
| **防线切换 / 视角** | 无需切换（单向向前） | `Space` / 右键瞬间翻转炮台上下朝向（`dual` 模式）；`Q/E` 切换辅助技能或音叉脉冲 |
| **多向来敌预警 UI** | 屏幕左右边缘 `row 1..4` 显示闪烁声子波纹/箭头 Telegraph | **环形中心血条 + 四向/八向来敌雷达扇区告警环**（红/紫光弧提示即将切入方向与距离） |
| **共享底层模块** | 100% 复用 `ProjectilePhysicsEngine`、`GridCellModel`、`BattleTileType` 与 `WorldCellRecord` 消费管线 | 仅扩展 `TopologyAdapter` 与 `InputController`，**核心物理与数值零返工** |

---

## §5 底层硬核模拟 × 表层经典肉鸽爽感包装

底层 `world_sim` 拥有严谨的热力学、气候、6 功能相与 50×50 板块演化，但前端呈现给玩家的必须是一款**“30 秒上手、每发弹珠都爽、节奏明快”**的经典肉鸽游戏：

1. **三拍多巴胺闭环（3-Beat Dopamine Loop）**：
   - **第 1 拍（上弦预期）**：战前 2 秒看着 Beta 白胚顺着研磨钉板“叮叮当当”连续撞击音栓极化染色，直观建立“这一发火/电/穿透弹很强”的期待；
   - **第 2 拍（雪崩清屏）**：主炮轰出后，弹珠在 6×9 网格与左右侧墙间高速穿梭、触发压电雪崩清光全屏（包括预判侧翼弹射截杀）；
   - **第 3 拍（赶路狂飙）**：清屏瞬间触发 **Clear-Surge**，视口高速卷轴前冲 `4~8` 行、沿途自动吸取海量微尘战利品，直接把“旧时代遗迹宝箱 / Boss 栖息地 / 温暖城镇”拉到眼前！
2. **零理解门槛的感官端倪与路线分叉浮层**：
   - 玩家无需打开复杂的数据面板看 `temperature` 或 `alphaDensity` 数值；
   - 在顶部紧凑的**行军进度条**上，用直观图标与色彩渐变预览“前方 1~2 格的感官端倪”（如：前方格子泛起冰蓝霜气图标 = 暗示可能遭遇 `boss_glacies` 或寒流；紫电闪烁 = `ring_alpha` 雷暴带）；
   - 每当推进至大地图岔路口时，仅在战场顶部弹出**轻量二选一/三选一路标浮层**（如 `← 绕行钙化休眠裂隙（安全低耗）` vs `→ 直插储能晶核（高危高爆）`），点击即无缝切入下一段行军，**全程不打断肉鸽心流**。

---

## §6 AC-1 / AC-2 / AC-4 / AC-8 逐条自检表

| 验收项 | 本篇对齐举证 | 状态 |
|---|---|---|
| **AC-1（硬边界与隔离）** | 仅写入 `02_continuous_march_and_multidir_combat.md`；零修改 `src/`、`tests/`、`campaign/01..07_*.md` 及 `d:\aibet`；零姊妹库专名；时代称呼严格锁定「晶冕纪」「永恒时代」「晚复种时代」。 | **PASS** |
| **AC-2（空间移动取代固定回合 Boss）** | §1.1 彻底废除“第 $N$ 回合出怪/出 Boss”，明确回合仅作内部 5 阶段出手节拍；100% 由 `WorldCellRecord` 空间推进决定遇敌与 Boss；§1.5 明确 Boss 格硬刹车机制。 | **PASS** |
| **AC-4（连续行军 × 侧翼入场 × 多向战斗前瞻）** | §1.3 定义 `NORMAL_ADVANCE_TRIGGER_ROWS = 3`（`occupiedEnemyRows <= 2` 主动补线 `1~2` 行）；§1.4 定义 `CLEAR_SURGE_MIN_ROWS = 4` ~ `CLEAR_SURGE_MAX_ROWS = 8` 清屏赶路；§2 定义 `col = 0/5` 且 `row ∈ [1, 4]` 侧翼入场、1 回合预告与 `passableColsCount >= 2` 防堵死；§3 定义 `MarchState`、`ROWS_PER_WORLD_CELL = 8` 与 `settlement_town` 优雅收束闭环；§4 给出 V1 移动端 vs V2 PC 端 `BattlefieldTopologyMode`、炮台转向与 UI 适配矩阵。 | **PASS** |
| **AC-8（交叉一致与正典兼容）** | §0.1 与 `01_*`、`03_*`、`04_*` 共享字段（`worldCoord`、`ringId`、`cellMode`、`WorldCellRecord`、`BattleTileType`）、常量（`6×9`、`8`、`3`、`4..8`）100% 字面一致；严守 `ALPHA→BETA` 不可逆、Beta 双保险极化闭环、串频劫持与内环零枪械正典；§0.2 明确推位移裁决归属 `03_*`。 | **PASS** |
