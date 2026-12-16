# 《Echo Alchemist（回响炼金师）》行军战场微地形、地标程序化展开与四层考古素材管线规范

> **文档编号**：`04_march_battlefield_terrain_and_scene_craft.md`  
> **专项角色**：`@scene-terrain-expert`（行军战场微地形、地标程序化展开与四层考古素材管线架构师）  
> **对齐依据（只读正典，严禁修改）**：  
> - `docs/design/world-march/00_system_experts_charter_and_ac.md`（§0、§1、§2 AC-1/AC-7/AC-8）  
> - `docs/design/campaign/04_crystal_physics_and_island_canon.md`（§1 晶石物理、§2 五层能源工艺与四层考古地层视觉辨识标准、§3 第 0 年孤岛母图、§4 48 座原厂定额总数守恒）  
> - `docs/design/campaign/05_dynamic_world_sim_and_legend_ecology.md`（§1 双时间尺度与拼图滑移、§2 迷雾考古）  
> - `docs/design/campaign/06_ring_progression_bosses_and_emergent_campaign.md`（§0–§1 五大圈层与 17 位 Boss 机制）  
> **工程声明与接口边界**：  
> 1. 本文档严格遵守工作区与正典隔离边界（零修改 `src/`、`tests/`、`docs/design/campaign/01..07_*.md` 或其他专家文档；零触碰 `d:\aibet`；零姊妹库专名）。  
> 2. **位移交互裁决归属声明**：本文仅定义微地形阻挡、弹珠高弹性碰撞反弹、可破坏地形与防堵死拓扑约束；**任何涉及「推动敌人位移（击退/推挤/拉扯）」的交互判定与工程裁决，100% 服从 `@enemy-mechanics-expert`（`03_enemy_attributes_mechanics_and_knockback_eval.md`）的最终裁决**（如 `03_*` 裁定不做主动推挤，则地形仅作静态阻挡/绕行与弹珠反弹界面，不产生敌方被动位移）。

---

## §0 跨文档共享契约与正典硬约束（AC-8 锁死）

为确保与 `01_*`（世界模拟）、`02_*`（连续行军战斗）、`03_*`（敌人属性与机制怪）100% 字面一致，本文严格锁定以下共享契约：

1. **时代称呼与物理美学铁律**：
   - 旧时代巅峰锁定为**「晶冕纪」**（严禁称“黄金时代”）；后世对核心设施与权限门统称为**「永恒时代」**；当代称为**「晚复种时代」**。
   - **晶冕纪工艺红线**：无线声子谐振供能，**无烟囱、无粗电缆**；**严禁尖角**（全圆角/流线倒角、六角蜂窝网格、360° 环形舱壁、音叉双股无线中继塔）。
   - **晚复种时代工艺红线**：`ring_outer` 外围为**陶晶内胆 + 厚铸铁防爆壳 + 黄铜铆钉 + 原木重力滚轨**；`ring_beta` 隔离城邦为**粗切 Beta 矿砖巨墙 + 冷兵器重甲 + 投石机 + 粗糙 Beta 魔石人**（**零枪械远程**）。
   - **48 座原厂定额总数守恒**：所有大型设施地标必须溯源于 `origin: 'year0_canon'`（48 座）或 `origin: 'player_legacy'`；**先天遗址绝不刷新升级版**。
2. **大地图与行军步距共享契约**：
   - 大地图格坐标：`worldCoord = { gx, gy }`（`0..49, 0..49`）。
   - 五大圈层 ID：`ringId = 'ring_outer' | 'ring_alpha' | 'ring_beta' | 'ring_core' | 'ring_coast'`。
   - 格子模式枚举：`cellMode = 'settlement_town' | 'wild_march' | 'ruin_site' | 'rift_gate' | 'core_sanctum'`。
   - 战场网格与步距：`BATTLE_COLS = 6`（列 `0..5`），`BATTLE_VISIBLE_ROWS = 9`（V1 顶部生成行 `row = 0`，防线底线 `row = 8`）；`1 marchRow = 1 战场纵向行（6 列网格）`，`ROWS_PER_WORLD_CELL = 8`（每向前推进 8 行跨入下一大地图格，恰好对应 1 个 `6×8` 微地形展开区块 **`CellMarchChunk`**）；常规补线前推 `1~2` 行，清屏赶路前推 `4~8` 行；支持顶部（`row = 0`）+ 左右两侧（`col = 0/5, row ∈ [1, 4]`）切入入场。
3. **消费 `01_*` 的 `WorldCellRecord` 精确字段**：
   - `worldCoord`、`ringId`、`cellMode`、`fogState`
   - `terrain.{biomeId, altitude, slope, groundType, waterLevel}`
   - `climate.{temperature, humidityIndex, windX, windY, climatePotential, crystalClimateCharge, hasThunderstorm}`
   - `crystal.{cellType, alphaRole, alphaDensity, betaDensity, ionization, seismicPulse, sporeMist}`
   - `ecology.{factionId, tribeId, enemyPoolIds, threatLevel, bossPresenceIds}`
   - `site.{ruinId, ruinRevealState, ruinStratum, facilityIds, npcIds, settlementId}`
4. **标准战场微地形枚举（`BattleTileType` 锁死，供 `01/02/03` 共用）**：
   `open_ground | ruin_wall | destructible_pillar | npc_camp_shelter | crystal_vein | high_ground | low_basin | water_channel | waystone_beacon`
5. **9 大核心设施 ID 与 17 位 Boss ID 锁死**：
   - 设施：`fac_pinboard`, `fac_fusion_furnace`, `fac_fractionator`, `fac_anvil`, `fac_alchemy_table`, `fac_trial_rig`, `fac_mantle_siphon`, `fac_relay_tower`, `fac_quarantine_pod`。
   - Boss：`boss_watermill_warden`, `boss_outpost_automaton`, `boss_slag_forger`, `boss_ignis`, `boss_glacies`, `boss_devourer`, `boss_viridis`, `boss_tesla`, `boss_chimera`, `boss_micro`, `boss_tribe_chieftain`, `boss_resonance_behemoth`, `boss_hijacked_golem`, `boss_custos`, `boss_ouroboros`, `boss_arche`, `boss_quarantine_leviathan`。

---

## §1 打破“全图皆可站怪”：9 类微地形与特色地标规范（AC-7 核心）

传统竖版弹珠战棋常退化为“整张 `6×9` 网格除了怪就是光秃秃空地”，导致路径规划无意义、弹珠反弹仅依赖屏幕左右墙体。本节通过 9 类 `BattleTileType` 将**空间阻挡、弹道几何重构、环境元素联动、叙事事件保护**注入每一个 `6×8` 行军区块。

### 1.1 `BattleTileType` 占格尺寸、碰撞与交互总矩阵

| `BattleTileType` | 中文标准名 | 占格尺寸（`W×H`） | 阻挡怪物站立/通行 | 弹珠碰撞与高弹性反弹 | 可破坏性（耐久 & 掉落） | 环境/气候联动（对齐 `03_*`） | 特殊叙事/肉鸽交互 |
|---|---|---|---|---|---|---|---|
| `open_ground` | **可通行平地** | `1×1` | 不阻挡（常规站怪/行军通道） | 无碰撞（地面透传） | 不可破坏 | 承载局部地貌贴花（焦土/矿尘/苔藓） | 默认安全通行底格 |
| `ruin_wall` | **遗迹残垣** | `1×1`、`2×1` 或 `1×2` | **完全阻挡**（怪物必须绕行，飞行/幽浮怪除外） | **高弹性刚体反弹**（恢复系数 `e = 1.15`，法线方向明确，提供内场二次折返角） | 不可破坏（重型地层/城砖本体） | 阻挡部分直线远程视线；Alpha 渗漏壁面带微弱静电偏转 | 区分四层考古地层，揭示所处年代与圈层归属 |
| `destructible_pillar` | **可破坏立柱 / 焦炉废柱** | `1×1`（含 `2×1` 横倒梁变体） | **临时阻挡**（摧毁后转为 `open_ground`） | **高弹性碰撞**（`e = 1.05`），每次撞击扣除 1 点结构耐久 | **可破坏**（`HP = 2~4` 次弹珠撞击；碎裂掉落 1–2 枚临时 Beta 碎晶/铜料，并触发半径 1 格碎石震荡伤害） | 若处于 `hasThunderstorm` 或高 `temperature` 格，焦炉废柱碎裂时附带小范围余烬溅射 | 制造“先破柱开路/借柱反弹打后排弱点”的战术抉择 |
| `npc_camp_shelter` | **NPC 临时营地 / 庇护点** | `2×1` 或 `2×2`（大型地标） | **阻挡敌方进入占用**；怪物贴近 `row+1` 时会攻击营地耐久 | **友方物理透传（弹珠不撞毁营地）**；外围沙袋/铁栏可触发温和偏转保护 | **可被敌方摧毁**（独立护盾耐久 `HP = 3~5` 敌方攻击次） | 雨林/暴雪气候下内部火塘提供微弱暖区视觉锚点 | **核心保护事件**：护送/保卫该地标直至其滑出底线（`row = 8`）未毁，立即结算补给（弹匣回充/聚落情报/揭示邻格迷雾） |
| `crystal_vein` | **古老矿脉 / 晶簇** | `1×1` 或 `1×2` | **阻挡站立**（高密晶簇不可站人） | **声子折射超弹性反弹**（`e = 1.25`，弹珠速度 `+15%`，并按晶簇属性附着微弱充能） | **半可破坏**（`HP = 5`，击碎后转为浅矿坑 `open_ground`，掉落精炼碎晶；大型主脉仅可充能不可毁） | 与 `crystal.alphaRole` 联动：`frontier/conduit` 脉在受击时向邻近 1 格释放**声子弧光**；`BETA` 晶簇则呈现哑光惰性高硬度反弹 | 弹珠连击弹射的核心“内场弹床”，实现高爆发折射连段 |
| `high_ground` | **高地 / 阶台** | `1×1`、`2×1` 或 `2×2` | **通行代价 +1 步/缓行**（敌方上坡滞留 1 回合；占据高地的敌方获得 `+15%` 减伤或视野优势） | 弹珠默认平射可飞越低阶斜坡，高阶崖壁边缘（`slope >= 2`）触发斜向切角反弹 | 不可破坏 | 受 `windX/windY` 影响，高地边缘风速放大，加强气流特效 | 压制敌方推进节奏的天然减速带 |
| `low_basin` | **洼地 / 沉降坑** | `1×1` 或 `2×2` | 不阻挡通行，但陷入洼地的敌方**受溅射/水电传导伤害 `+20%`** | 弹珠经过洼地不减速，但坠落型/重击弹珠在洼地触发更广涟漪 | 不可破坏 | 极易汇集 `climate.humidityIndex` 形成积水/毒雾池，或积聚 `sporeMist` 孢雾 | 将敌群诱入洼地进行范围收割的地形陷阱 |
| `water_channel` | **水渠 / 浅滩** | `1×1`（连续带状跨格拼接） | **不阻挡通行，但使站立单位进入「潮湿/涉水」状态** | 弹珠高速掠过水面触发水花减阻微偏转，冰冻后化为高滑冰面（弹速 `+20%`） | 不可破坏（可因状态变化转化为冰面） | **强元素联动（对接 `03_*`）**：① `lightning` 弹珠命中水面触发沿连续 `water_channel` 的链式导电；② `cryo` 弹珠命中将水渠冻结为 2 回合冰面；③ `pyro` 高温蒸发生成遮蔽水雾 | 跨格连续水系构造天然的“元素导火索” |
| `waystone_beacon` | **界碑路标 / 中继残桩** | `1×1` | **阻挡站立**（体积较小，占地标中心） | **谐振触发式反弹**（`e = 1.10`，击中时发出音叉/钟鸣清脆反馈） | 不可破坏（碰撞充能体） | 若与 `fac_relay_tower` 同区块且处于活跃 Alpha 场，会同步闪烁声子脉冲波纹 | **探图肉鸽交互**：弹珠累计撞击激活 2 次，立刻驱散大地图前方 `1~2` 格的 `unknown_fog` 战争迷雾并标记隐蔽资源点 |

### 1.2 特色大型地标与 17 位 Boss 专属战场布景规范

当 `site.facilityIds` 或 `ecology.bossPresenceIds` 非空时，战场微地形除常规 `1×1` 瓦片外，会依法展开**大型复合地标**（`2×2` 或 `2×1`，严格计入 §2.3 防死锁列宽约束）：

1. **原厂大型设施地标（严守 48 座定额守恒与不刷升级版铁律）**：
   - **`fac_mantle_siphon`（地幔吸能井，7 座深锚定）**：展开为 `2×2` 圆角六角蜂窝井台（居中 `col ∈ [2,3]`），井口周围伴生 2 格 `crystal_vein`（`collector` 相），作为不可破坏的强弹性弧面反射核心。
   - **`fac_relay_tower`（音叉双股无线中继塔，12 座）**：展开为 `1×2` 双股音叉竖塔残桩（`waystone_beacon` 强化态），每 3 回合沿水平方向释放微弱声子脉冲，弹珠击中双股叉臂可触发双倍充能折返。
   - **`fac_quarantine_pod`（完整个人实验舱，6 座）**：展开为 `2×2` **360° 环形无尖角白瓷舱体**（`ruin_wall` 特殊态），表面带安全交互锁，清理周边敌群后护送出底线可解锁高价值遗物或古文本。
   - **`fac_pinboard` / `fac_fusion_furnace` / `fac_fractionator` / `fac_anvil` / `fac_alchemy_table` / `fac_trial_rig`**：若处于 `ruin_site` 未挖掘或战场外围残骸态（`damaged` / `destroyed_salvageable`），以 `2×1` 残破工作台地标出现（`destructible_pillar` 保护态或 `ruin_wall` 态），绝不凭空刷新 `player_upgraded` 状态。
2. **17 位 Boss 专属战场布景锚定（精确使用 `boss_*` ID）**：
   - **外围精英（`ring_outer`）**：`boss_watermill_warden` 固定伴生连续 `water_channel` 与碾坊石墙 `ruin_wall`；`boss_outpost_automaton` 伴生 `waystone_beacon`（旧气象标桩）与 `high_ground` 观测台；`boss_slag_forger` 伴生多根可破坏焦炉废柱 `destructible_pillar`。
   - **Alpha 环带（`ring_alpha`）**：`boss_ignis`（矿炉 `destructible_pillar` + 热熔 `low_basin`）、`boss_glacies`（冰封 `water_channel` + `crystal_vein`）、`boss_devourer`（密集 `crystal_vein` 蚀坑）、`boss_viridis`（孢雾 `low_basin` + 寄生晶簇）、`boss_tesla`（双股 `fac_relay_tower` 导电阵）、`boss_chimera`（多相混生残垣 `ruin_wall`）。
   - **Beta 内层圈（`ring_beta`）**：`boss_micro`（适应副城教学沙盘 `ruin_wall` + `fac_trial_rig` 残件）、`boss_tribe_chieftain` & `boss_resonance_behemoth`（硅-碳部落 `high_ground` 鼓台与 `crystal_vein` 浅矿床）、`boss_hijacked_golem` & `boss_custos`（惨白粗切 Beta 矿砖 `ruin_wall` 城垛与铜钟 `waystone_beacon`，**零枪械工事**）。
   - **主城与海边孤礁（`ring_core` / `ring_coast`）**：`boss_ouroboros` & `boss_arche`（360° 环形黑曜/白瓷无尖角 `ruin_wall` + 永恒权限锁柱）、`boss_quarantine_leviathan`（深水 `water_channel` 闸门 + `fac_quarantine_pod` 舱体）。

---

## §2 世界模拟格 → `6×8` `CellMarchChunk` 程序化展开与滚动生命周期（AC-7 & AC-8 核心）

### 2.1 确定性程序化展开管线（Deterministic Chunk Expander）

每当大地图行军指针跨入坐标 `worldCoord = { gx, gy }` 时，系统以确定性种子 `chunkSeed = hash32(worldSeed, gx, gy)` 将 `01_*` 传入的 `WorldCellRecord` 展开为一个 **`6 列 × 8 行`** 的微地形区块 `CellMarchChunk`（恰好对应 `ROWS_PER_WORLD_CELL = 8`）。

```text
WorldCellRecord (01_*) + hash32(worldSeed, gx, gy)
   │
   ├─[Step 1] 边界继承与连续性锚定 (Row 0 承接上一格 Row 7 的水渠/坡度/晶脉出口)
   ├─[Step 2] cellMode 配额与核心地标落位 (facilityIds / npcIds / bossPresenceIds)
   ├─[Step 3] 气候/晶石/地貌特征微地形撒点 (waterLevel / alphaDensity / slope / ruinStratum)
   ├─[Step 4] 侧翼入场口保护校验 (col = 0/5 在计划切入行强制降级为可通行态)
   └─[Step 5] 防死锁拓扑校验与自动修正 (passableColsCount >= 2 + 相邻行连通性 BFS)
   ▼
输出确定性 CellMarchChunk[8][6] 推入 PendingBuffer
```

#### ① 不同 `cellMode` 的地形密度上限与模板规则
*(注：`cellMode === 'settlement_town'` 时，行军推进至该格边缘即优雅收束战斗并切入独立城镇页面，不展开野外战斗区块，仅在上一格的末行 `row = 7` 预置城镇外墙缓冲过渡带。)*

| `cellMode` | 非 `open_ground` 地形总占比上限 | 核心阻挡格（`ruin_wall`/`crystal_vein`/`destructible_pillar`）占比建议 | 核心地标模板与特殊生成规则 |
|---|---|---|---|
| `wild_march` | `<= 35%`（约 `10~17` 格/块） | `15% ~ 25%`（轻度遮蔽与反弹） | 以自然地貌（`high_ground`、`low_basin`、`water_channel`）为主；若 `site.npcIds` 非空，必生成 1 座 `npc_camp_shelter`（`2×1`）；若 `crystal.alphaDensity > 0.4`，生成 `2~4` 簇 `crystal_vein`。 |
| `ruin_site` | `<= 45%`（约 `14~21` 格/块） | `25% ~ 35%`（强几何弹射迷宫感） | 依据 `site.ruinStratum`（1~4 层）铺设对称或残缺建筑轮廓 `ruin_wall` + `destructible_pillar`；若 `site.facilityIds` 非空，在区块中段（`row ∈ [2,5]`）居中展开对应设施地标；附带 1 座 `waystone_beacon` 供战场探图。 |
| `rift_gate` | `<= 40%`（约 `12~19` 格/块） | `20% ~ 32%`（高压裂隙通道） | 两侧（`col = 0/5` 或 `col = 1/4`）呈“夹道/裂谷”排布 `crystal_vein`（`frontier` 或 `conduit` 相），中间留出 `>= 2` 列高压主通道；`climate.hasThunderstorm` 为真时增设 `water_channel` 或导电残桩。 |
| `core_sanctum` | `<= 45%`（约 `16~21` 格/块） | `28% ~ 35%`（森严环形防卫阵） | 严格采用**360° 圆角环形/六角对称**晶冕纪白瓷 `ruin_wall` 与权限柱 `destructible_pillar`（无尖角、无烟囱），中间对称布置 `fac_mantle_siphon` / `fac_quarantine_pod` 或 Boss 祭坛锚点。 |

#### ② 跨格无缝衔接规则（Row 7 → Next Row 0）
为消除“每走 8 行就突然换一张毫无关联的贴图”的割裂感，展开器在生成下一格 `nextChunk` 时，必须读取当前格末行 `prevChunk.tiles[7][0..5]` 的**边界连续向量（Boundary Continuity Vector）**：
- **水渠连续性**：若 `prevChunk.tiles[7][c]` 为 `water_channel` 且 `nextCell.terrain.waterLevel >= 0.25`，则 `nextChunk.tiles[0][c]` 必延续 `water_channel`，并在 `row = 0..3` 内允许 `±1` 列蜿蜒偏折或汇入 `low_basin`。
- **高地/坡度衔接**：若 `prevChunk` 末行存在 `high_ground` 且 `abs(nextCell.terrain.altitude - prevCell.terrain.altitude) <= 1`，则 `nextChunk` 首行以缓坡过渡，避免平地突兀断崖。
- **晶脉延展**：当相邻两格均处于 `ring_alpha` 且 `crystal.alphaDensity >= 0.5` 时，末行的 `crystal_vein` 以 `60%` 概率在下一格首行延续 `1~2` 行形成“跨界晶脉”。

### 2.2 连续卷轴进出场生命周期与大幅赶路保护

战场共维护 `BATTLE_VISIBLE_ROWS = 9` 行可视网格（`row = 0..8`），上方连接双倍深度缓冲队列 `PendingBuffer`（至少预展开前方 `1~2` 个 `CellMarchChunk`，即 `8~16` 行）：

```text
[PendingBuffer (预展开队列)] ──(前推 N 行)──▶ [row = 0 顶部生成行] ──▶ [row = 1..7 活跃交战区] ──▶ [row = 8 防线底线] ──▶ [Despawn / 结算回收]
                                                   ▲                        ▲
                                            (顶部敌群入场)        (左右侧翼 col=0/5, row∈[1,4] 切入)
```

1. **常规补线（前推 `1~2` 行）**：每行整行向下平移 `1~2` 格。位于 `row = 8` 且滑出底线的可销毁/可拾取残骸（如碎柱掉落的碎晶）、未摧毁的 `npc_camp_shelter` 自动触发“安全撤离后方”结算。
2. **清屏赶路（一次性前推 `4~8` 行）**：
   - 当玩家火力清屏触发大幅赶路时，中间跳过的 `4~8` 行地形不直接静默丢弃：
   - **自动拾取与事件保护**：凡在赶路跨越过程中滑出底线的 `npc_camp_shelter`（因场上已清屏无怪威胁）**100% 判定为护送成功并自动结算奖励**；凡可收集残骸（碎晶/遗落补给）自动吸收入玩家临时背包，绝不因赶路惩罚玩家收益；
   - **大地图里程同步**：累计推进满 `8` 行即触发 `worldCoord` 步进 `+1` 格，通知 `01_*` 与 `02_*` 刷新当前格气候与迷雾端倪。

### 2.3 防通道堵死硬不变量（Deadlock-Free Topology Invariant）与校验算法

为彻底杜绝“横向一排全被石墙堵死”、“斜角错位封死导致弹珠/怪物卡死”或“左右侧翼刷怪点被墙体压住”的恶性 Bug，所有生成的 `CellMarchChunk` 必须通过以下 **3 条硬不变量校验**：

1. **单行最小通行通道不变量**：任意横行 `r ∈ [0, 7]` 中，可通行格（`isPassable(tile) === true`，即 `open_ground | high_ground | low_basin | water_channel`）数量必须满足：
   $$\text{passableColsCount}(r) \ge 2$$
   即每行最多允许 4 列不可通行阻挡格（且常规非遗迹行建议阻挡格占 `15%–35%`）。
2. **纵向相邻行连通性不变量（防“错位棋盘斜角死锁”）**：设第 `r` 行的可通行纵列集合为 $P_r$，第 `r+1` 行的可通行纵列集合为 $P_{r+1}$（且跨块衔接时 $r = -1$ 为上一块末行 $P_{\text{prev},7}$），则必须存在至少一个正交直通连接（怪物/地面单位不走斜角穿墙）：
   $$P_r \cap P_{r+1} \neq \emptyset$$
   更进一步，从 `row = 0` 的任意可通行起点出发，通过 4-邻接 BFS 必须能够连通至 `row = 7` 的至少 2 个出口格。
3. **侧翼入场口保护规则**：若 `02_*` 行军调度器在该区块的某些行 `r ∈ flankScheduledRows` 计划从左侧（`col = 0`）或右侧（`col = 5`）切入刷怪（对应可视区 `row ∈ [1, 4]`），展开器在对应边界格强制锁定为 `open_ground` 或 `low_basin` / `water_channel`（严禁生成 `ruin_wall`、`crystal_vein` 或 `destructible_pillar`）。

#### 可直接编码落地的校验与自动修正伪代码（TypeScript 风格）

```typescript
const BATTLE_COLS = 6;
const ROWS_PER_WORLD_CELL = 8;

const PASSABLE_TILES = new Set<BattleTileType>([
  'open_ground', 'high_ground', 'low_basin', 'water_channel'
]);

function isPassable(tile: BattleTileType): boolean {
  return PASSABLE_TILES.has(tile);
}

/**
 * 对展开后的 6x8 CellMarchChunk 执行防死锁校验与确定性自动修正
 * 保证：1) 每行 passableColsCount >= 2；2) 侧翼入场口可通行；
 *      3) 从 row = 0 任意可通行起点出发，经 4-邻接 BFS 均可直达 row = 7 的至少 2 个出口格；
 *      4) 严禁覆写大型保护地标 npc_camp_shelter。
 * @param chunk 当前展开的 8x6 区块
 * @param prevRow7 上一区块末行 (row=7) 的通行掩码，首块传全 true
 * @param flankRows 本区块计划触发左右侧翼切入的行配置（row 为区块局部行索引 0..7，对应进入可视区 row ∈ [1, 4] 的切片行）
 * @param rng 基于 hash32(worldSeed, gx, gy) 的确定性随机数生成器
 */
function enforceDeadlockFreeTopology(
  chunk: BattleTileType[][],
  prevRow7: boolean[],
  flankRows: Array<{ row: number; side: 'left' | 'right' }>,
  rng: () => number
): void {
  const inBounds = (r: number, c: number) =>
    r >= 0 && r < ROWS_PER_WORLD_CELL && c >= 0 && c < BATTLE_COLS;

  const canCarve = (r: number, c: number) =>
    !isPassable(chunk[r][c]) && chunk[r][c] !== 'npc_camp_shelter';

  // 1. 侧翼入场口保护：计划侧翼切入的局部行，边缘列必须可通行（避开 npc_camp_shelter）
  for (const flank of flankRows) {
    if (flank.row < 0 || flank.row >= ROWS_PER_WORLD_CELL) continue;
    const col = flank.side === 'left' ? 0 : BATTLE_COLS - 1;
    if (canCarve(flank.row, col)) {
      chunk[flank.row][col] = 'open_ground';
    }
  }

  // 2. 逐行保底：确保每行可通行格 passableColsCount >= 2（绝不覆写 npc_camp_shelter）
  for (let r = 0; r < ROWS_PER_WORLD_CELL; r++) {
    let passableCount = 0;
    for (let c = 0; c < BATTLE_COLS; c++) {
      if (isPassable(chunk[r][c])) passableCount++;
    }
    while (passableCount < 2) {
      const candidates = [0, 1, 2, 3, 4, 5].filter(c => canCarve(r, c));
      if (candidates.length === 0) break; // 极端保护：全行已被地标占满时不再强拆
      const pick = candidates[Math.floor(rng() * candidates.length)];
      chunk[r][pick] = 'open_ground';
      passableCount++;
    }
  }

  // 2b. 跨区块首行衔接：确保 row = 0 至少有 1 格与 prevRow7 正交连通（避开 npc_camp_shelter）
  const hasEntryOverlap = [0, 1, 2, 3, 4, 5].some(
    c => prevRow7[c] && isPassable(chunk[0][c])
  );
  if (!hasEntryOverlap) {
    const bridgeCandidates = [0, 1, 2, 3, 4, 5].filter(
      c => prevRow7[c] && canCarve(0, c)
    );
    if (bridgeCandidates.length > 0) {
      const pick = bridgeCandidates[Math.floor(rng() * bridgeCandidates.length)];
      chunk[0][pick] = 'open_ground';
    }
  }

  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  // 3. 4-邻接 BFS 辅助：计算从指定起点集出发的可达布尔矩阵
  const bfsReachable = (starts: Array<[number, number]>): boolean[][] => {
    const visited = Array.from({ length: ROWS_PER_WORLD_CELL }, () =>
      Array(BATTLE_COLS).fill(false)
    );
    const queue: Array<[number, number]> = [];
    for (const [sr, sc] of starts) {
      if (inBounds(sr, sc) && isPassable(chunk[sr][sc]) && !visited[sr][sc]) {
        visited[sr][sc] = true;
        queue.push([sr, sc]);
      }
    }
    let head = 0;
    while (head < queue.length) {
      const [r, c] = queue[head++];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc) && isPassable(chunk[nr][nc]) && !visited[nr][nc]) {
          visited[nr][nc] = true;
          queue.push([nr, nc]);
        }
      }
    }
    return visited;
  };

  // 3b. 避开 npc_camp_shelter 的 0-1 BFS 最小开凿路径算法：
  //     isPassable 代价 = 0，canCarve 代价 = 1，npc_camp_shelter 代价 = ∞（绝不入队/覆写）
  const carveShortestPath01BFS = (
    starts: Array<[number, number]>,
    isTarget: (r: number, c: number) => boolean
  ): boolean => {
    const dist = Array.from({ length: ROWS_PER_WORLD_CELL }, () =>
      Array(BATTLE_COLS).fill(Infinity)
    );
    const parent: Array<Array<[number, number] | null>> = Array.from(
      { length: ROWS_PER_WORLD_CELL },
      () => Array(BATTLE_COLS).fill(null)
    );
    const deque: Array<[number, number]> = [];

    for (const [sr, sc] of starts) {
      if (!inBounds(sr, sc) || chunk[sr][sc] === 'npc_camp_shelter') continue;
      const cost = isPassable(chunk[sr][sc]) ? 0 : 1;
      if (cost < dist[sr][sc]) {
        dist[sr][sc] = cost;
        if (cost === 0) deque.unshift([sr, sc]);
        else deque.push([sr, sc]);
      }
    }

    let bestTarget: [number, number] | null = null;
    while (deque.length > 0) {
      const [r, c] = deque.shift()!;
      if (isTarget(r, c)) {
        bestTarget = [r, c];
        break;
      }
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc) || chunk[nr][nc] === 'npc_camp_shelter') continue;
        const w = isPassable(chunk[nr][nc]) ? 0 : 1;
        if (dist[r][c] + w < dist[nr][nc]) {
          dist[nr][nc] = dist[r][c] + w;
          parent[nr][nc] = [r, c];
          if (w === 0) deque.unshift([nr, nc]);
          else deque.push([nr, nc]);
        }
      }
    }

    if (!bestTarget) return false;
    let curr: [number, number] | null = bestTarget;
    while (curr) {
      const [cr, cc] = curr;
      if (canCarve(cr, cc)) chunk[cr][cc] = 'open_ground';
      curr = parent[cr][cc];
    }
    return true;
  };

  // 4. 构建主干连通分量：从单个合法入口起点出发，直达 row = 7 且保证 >= 2 个出口格
  const entryStarts: Array<[number, number]> = [];
  for (let c = 0; c < BATTLE_COLS; c++) {
    if (isPassable(chunk[0][c]) && prevRow7[c]) entryStarts.push([0, c]);
  }
  if (entryStarts.length === 0) {
    for (let c = 0; c < BATTLE_COLS; c++) {
      if (isPassable(chunk[0][c])) entryStarts.push([0, c]);
    }
  }
  if (entryStarts.length === 0) return;

  const mainStart: Array<[number, number]> = [entryStarts[0]];
  let mainVisited = bfsReachable(mainStart);

  // 4a. 若主干分量尚未抵达 row = 7，以 0-1 BFS 打通最小开凿路径（天然绕行 npc_camp_shelter）
  const lastR = ROWS_PER_WORLD_CELL - 1;
  if (![0, 1, 2, 3, 4, 5].some(c => mainVisited[lastR][c])) {
    carveShortestPath01BFS(mainStart, r => r === lastR);
    mainVisited = bfsReachable(mainStart);
  }

  // 4b. 确保主干分量在末行 (row = 7) 至少有 2 个可达出口格（支持绕过 row 6/7 处的 2x2 营地）
  let mainExits = [0, 1, 2, 3, 4, 5].filter(c => mainVisited[lastR][c]);
  while (mainExits.length < 2) {
    const allMainCoords: Array<[number, number]> = [];
    for (let r = 0; r < ROWS_PER_WORLD_CELL; r++) {
      for (let c = 0; c < BATTLE_COLS; c++) {
        if (mainVisited[r][c]) allMainCoords.push([r, c]);
      }
    }
    const ok = carveShortestPath01BFS(
      allMainCoords,
      (r, c) => r === lastR && !mainVisited[r][c]
    );
    if (!ok) break;
    mainVisited = bfsReachable(mainStart);
    mainExits = [0, 1, 2, 3, 4, 5].filter(c => mainVisited[lastR][c]);
  }

  // 5. 确保 row = 0 的每一个可通行起点都连通至主干分量，从而直达 >= 2 个出口格
  for (let c0 = 0; c0 < BATTLE_COLS; c0++) {
    if (!isPassable(chunk[0][c0]) || mainVisited[0][c0]) continue;
    carveShortestPath01BFS([[0, c0]], (r, c) => mainVisited[r][c]);
    mainVisited = bfsReachable(mainStart);
  }
}
```

---

## §3 四层考古美学衔接与可落地模块化素材管线（AC-7 核心）

### 3.1 四层考古地层与五大圈层材质/色板对照表

严格继承 `campaign/04` §2.1 与 §2.3，所有战场瓦片与地标均按**“四层地层工艺 × 五大圈层色板”**统一建模：

| 考古地层 / 圈层归属 | 所属纪元与典型分布 | 几何与结构铁律（美工红线） | 核心材质与表面细节 | 主色板（Hex 参考） |
|---|---|---|---|---|
| **第 4 层：前晶纪传统工业** | 前晶纪（仅见于深层断层/裂谷底部的浅露残骸） | 直线方正结构、高耸红砖烟囱残基、法兰盘、螺栓钢板 | 严重红褐色氧化锈铁、碳化煤灰层、风化耐火红砖（**无晶石共生**） | 锈铁褐 `#6E3B2B`<br>煤灰黑 `#262322`<br>旧红砖 `#8C4235` |
| **第 3 层：晶冕纪巅峰（永恒时代）** | 晶冕纪（主见于 `ring_core`、`ring_coast` 及 `ring_alpha` 深层遗址） | **绝对无尖角**（全圆角/流线倒角）、六角蜂窝承重网格、360° 环形舱壁、双股音叉对称塔（**无烟囱、无粗电缆**） | 压电白瓷、黑曜石基座、暗金自修复晶纹、铅铜屏蔽夹层；若断供则边缘附着惨白 Beta 钙化壳 | 压电白瓷 `#ECEFF4`<br>黑曜石 `#1E2229`<br>暗金晶纹 `#C9A45C`<br>高纯晶青 `#4FD1C5` |
| **第 2 层：裂晶灾变过渡层** | 裂晶灾变 & 早期复种（主见于 `ring_alpha` 与 `ring_beta` 适应副城） | 断裂的环形/蜂窝结构上**强行加焊粗劣铁箍**、仓促封堵钢板、热熔坍塌断面 | 旧白瓷与粗铁器/木架混装、剧烈热冲击玻璃化熔渣、被 `dormant`/`BETA` 脉裹锁 | 焦黑熔渣 `#2D2A32`<br>粗焊铁灰 `#5A6065`<br>钙化惨白 `#D8D6CE` |
| **第 1 层：晚复种时代（当代）** | **1A 外围拾荒**（`ring_outer`） | 重力斜板滚轨、外露齿轮与粗犷防爆护壳 | **陶晶内胆 + 厚重铸铁防爆壳 + 黄铜铆钉 + 原木/麻绳**；轻微铜绿与烟熏炭黑 | 铸铁黑 `#34383C`<br>黄铜金 `#B8863B`<br>原木棕 `#7A5438` |
| **第 1 层：晚复种时代（当代）** | **1B 内环城邦**（`ring_beta`） | 宗教化堡垒城垛、投石机底座、铜钟架（**零枪械工事**） | **惨白粗切 Beta 矿砖巨墙**、锻铁重甲架、灰白石灰砂浆 | 粗切 Beta 砖 `#C9C8C0`<br>冷铁灰 `#4A5056`<br>教团金铜 `#A87C38` |

### 3.2 模块化图块与精灵素材搭建清单（Tilemap & Decal 策略）

为控制美术工期并支持 `50×50` 庞大生态组合，采用**「通用可拼接基底（AutoTile / 9-Slice） + 地层贴花叠加（Decal Overlay） + 独立 2.5D 立体件」**三件套策略：

| 素材类别 | 逻辑尺寸（像素） | 拼接/复用机制 | 具体素材条目清单（V1 首期可落地基准） |
|---|---|---|---|
| **1. 基础地表 Tilemap** | `64×64`（逻辑 1 格） | 16 态 4-bit AutoTile（支持 `open_ground`、`high_ground` 边缘阶梯、`low_basin` 凹陷、`water_channel` 连续水道） | ① 5 大圈层地面基底各 1 套（外围黄土荒原、Alpha 焦化晶砾、Beta 惨白矿砂、主城六角微晶铺装、海岸盐碱礁岩）；<br>② 连续 `water_channel` 水道动画序列（4 帧流动 + 1 套冰冻覆层）。 |
| **2. 地表 Decal 贴花层** | `64×64` / `128×128` | 随机旋转/镜像叠加于基底之上，零新增碰撞体 | ① 四层考古碎片贴花（红砖碎块、生锈法兰、断裂六角瓷片、玻璃化熔渣）；<br>② 生态贴花（晶尘沉积、枯草苔藓、焦痕、血迹/矿渣）。 |
| **3. 阻挡与可破坏立体件** | `64×96`（2.5D 纵向留高 `32px` 表现厚度） | 独立 Sprite + 状态切换（完好 / 裂纹 / 碎裂残骸） | ① `ruin_wall`：4 种地层残垣各 3 变体（单格墩、横向 2×1 墙、纵向 1×2 墙）；<br>② `destructible_pillar`：铸铁焦炉废柱（`ring_outer`）、断折音叉桩（`ring_alpha`）、Beta 矿砖柱（`ring_beta`）、无尖角白瓷柱（`ring_core`）；<br>③ `crystal_vein`：Alpha 活性晶簇（按 6 功能相区分发光色温）与 Beta 惰性白晶簇。 |
| **4. 特色地标与设施件** | `128×128`（`2×2`）或 `128×96`（`2×1`） | 基座 + 顶层挂件分离（支持 `intact_base` / `damaged` 状态切换） | ① `npc_camp_shelter`（行军篝火篷车/砂囊哨所）；<br>② `waystone_beacon`（晚复种铜钟路标 / 晶冕纪音叉残桩）；<br>③ 9 大 `fac_*` 战场微缩地标精灵（含 `fac_mantle_siphon` 2×2 井台、`fac_quarantine_pod` 360° 环形舱）。 |

### 3.3 渲染图层层级栈（Layer Z-Order）与移动端 60 FPS 性能预算

#### 渲染层级栈（由底至顶严格排序）
1. **L0 底层地貌与水渠层**：`open_ground`、`low_basin`、`high_ground`、`water_channel` 静态/微动 Tilemap。
2. **L1 地表考古贴花与晶脉根系层**：四层碎片 Decal、地表裂隙、Alpha 地下隐性声子脉络光晕。
3. **L2 地面阴影层**：所有立体地形、怪物与炮台的统一软阴影批处理（单次 DrawCall）。
4. **L3 2.5D 立体地形与实体物理层（Y-Sort 排序）**：`ruin_wall`、`destructible_pillar`、`npc_camp_shelter`、`crystal_vein`、`waystone_beacon`、怪物群、弹珠本体（按屏幕 `Y` 坐标动态排序实现真实前后遮挡）。
5. **L4 弹珠尾迹与碰撞特效层**：压电雪崩爆闪、声子折射弧光、水花/冰晶碎裂粒子。
6. **L5 气候与环境粒子层**：`sporeMist` 孢雾遮罩、雷暴闪电闪光、风场（`windX/windY`）飘尘粒子。
7. **L6 前景遮挡与轻 HUD 提示层**：营地保护进度条、界碑迷雾驱散波纹、仅 1~2 词的轻量化环境端倪提示（不遮挡核心弹道视野）。

#### 移动端 60 FPS 性能预算硬指标
- **DrawCall 上限**：单帧总 DrawCall 严格控制在 **`<= 45`（峰值不超过 `60`）**。
- **图集打包（Atlas Packing）**：按圈层拆分静态地图图集（`atlas_terrain_ring_<id>.png`，单张 `<= 2048×2048`），全部共享材质球实现 L0/L1 合并批渲染。
- **清屏赶路零 GC 对象池复用**：当清屏触发一次性前推 `4~8` 行高速卷轴时，严禁频繁 `new/destroy` 地形节点。采用**环形行缓冲池（`RingBuffer` 容量 `18` 行 = 可视 `9` 行 + 缓冲 `9` 行）**，滑出 `row = 8` 的旧行对象立即归还池中并就地覆写为上方新生成的 `PendingBuffer` 行数据，确保极端赶路瞬间 **0 垃圾回收卡顿（GC Spike = 0 ms）**，稳守 60 FPS。

---

## §4 V1 移动端单向卷轴 vs V2 PC 端多向环形场景兼容性 + AC 自检表

### 4.1 V1 移动端 vs V2 PC 端环形围攻场景兼容性设计

本套微地形与素材管线在设计之初即面向 V1/V2 双端平滑演进，避免 V2 推翻重画：
1. **数据层无缝升级**：V1 移动端采用 `6×8` 纵向单向卷轴（顶部 + 左右侧翼入场）；V2 PC 端扩展为 **`14×14` 或 `16×16` 多向环形围攻竞技场**时，只需将 `CellMarchChunk` 视为标准的 `6×8` 模块化子区块，围绕中央 **360° 可旋转炮台底座（Turret Plinth）** 按北/南/东/西四向旋转拼接（外围拼接 4 个相邻 `WorldCellRecord` 的边缘块），无需改动 `BattleTileType` 枚举与碰撞矩阵。
2. **美术资产 100% 复用**：所有 `64×64` AutoTile 与 `ruin_wall`/`crystal_vein` 均采用顶视 2.5D 微俯角（约 30°–45° 伪等轴/正交投影）与四向对称阴影，在 V2 环形战场中支持 90°/180°/270° 方向翻转复用，中央炮台底座直接复用晶冕纪第 3 层 360° 环形无尖角白瓷基座规范。

### 4.2 独立验收标准逐条自检表（AC-1 / AC-7 / AC-8）

| 验收编号 | 验收要求核查点 | 本文档落地位置与核查结论 | 状态 |
|---|---|---|---|
| **AC-1** | 唯一可写文件，零改 `src/`/`tests/`/`campaign/01..07_*.md`；零触碰 `d:\aibet`；零姊妹库专名；时代称呼锁定「晶冕纪 / 永恒时代 / 晚复种时代」；严守 `campaign/04..06` 工艺与 48 座守恒铁律。 | 全文仅写入 `docs/design/world-march/04_march_battlefield_terrain_and_scene_craft.md`；已逐词核查零禁用词与零姊妹库术语；严格锁定晶冕纪无尖角无烟囱、晚复种黄铜铸铁与 Beta 城邦零枪械规范。 | **PASS** |
| **AC-7** | 彻底打破“全图皆可站怪”，给出 9 类 `BattleTileType` 占格/碰撞/反弹/破坏/交互规范；给出 `6×8` `CellMarchChunk` 程序化展开、跨格衔接、滚动生命周期与防死锁不变量（`passableColsCount >= 2` + 相邻行连通 + 侧翼保护）；给出四层考古素材清单、渲染层级与移动端 60 FPS 预算。 | §1 完整定义 9 类 `BattleTileType` 与 17 Boss 地标；§2 给出确定性展开管线、`cellMode` 配额、跨格衔接、清屏 4~8 行自动回收生命周期及完整 TypeScript 防死锁修正伪代码；§3 给出四层考古色板、模块化清单、L0–L6 层级栈与 DrawCall `<= 45` / 零 GC 对象池预算；§4 补全 V1/V2 兼容性。 | **PASS** |
| **AC-8** | 100% 字面一致对齐共享契约：`worldCoord`、`ringId`、`cellMode`、`BATTLE_COLS=6`、`BATTLE_VISIBLE_ROWS=9`、`ROWS_PER_WORLD_CELL=8`、`WorldCellRecord` 精确字段、`BattleTileType` 枚举、9 设施 ID、17 Boss ID；位移裁决声明服从 `03_*`。 | §0 及全文 100% 字面精确复用全部共享字段、枚举、设施 ID 与 17 位 Boss ID，并在文首显式声明位移交互服从 `03_*` 裁决。 | **PASS** |
