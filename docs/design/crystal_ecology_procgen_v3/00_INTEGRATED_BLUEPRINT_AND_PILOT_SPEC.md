# 晶石生态总装蓝图与 3D-Pixel Pilot 规格

这份蓝图把三种不同的数据接起来：**世界快照说明现场有什么，生态配方解释为什么长成这样，装配合同决定怎样把它做成可动的棋子。** 三者不是同一种 JSON。建议先做雷脊沉冠，再做同一潮沟的背瓦刮食者与双唇寄居体。前者用断尾、断能检验真几何与发光，后两者用同一库存检验生成器能不能做出两种不同的生活方式。

**本次交付是规格与契约审计。** 下列样板读数、工艺尺寸和帧时都是设计输入或验收目标，不是已有模型、Chrome 实测或 Owner 放行记录。只隔离旧 MVP 的生产路径，保留原件供回看。正式游戏的 2D 物理、数值、存档和地图均不在本 Pilot 内。

## 1　审计结论与输入边界

| 权威输入 | 回读对象 | 总装结论 |
|---|---|---|
| [01 生境与生命周期](01_WORLD_BIOMES_AND_CRYSTAL_BIOLOGY.md) · [01 目录 Schema](biomes_and_crystal_lifecycle.schema.json) | `x-catalog` 是根 Schema 的实例。10 个生境 × 11 项区间，110 对上下界与正文表逐项相同。四栏合计 81 条本地材料或宿主记录；每个生境都具备全部四栏。 | 地理圈层只有五个键，十种是微生境。区间是候选范围，非现场实数；可取库存不是刷新表。 |
| [02 生态位、器官与材料](02_NICHE_STRATEGIES_ORGANS_AND_MATERIALS.md) · [02 单体配方 Schema](organ_and_material_taxonomy.schema.json) | `x-taxonomy.pressure.*.typicalBiome` 覆盖 01 的十键且无重复。10 类胁迫、8 个策略、32 条环境内路线、67 个主器官形态候选，与根条件中的路线/版本相符。6 个功能类，28 个原型，每种 3 个版本，共 84 组位置/能源/动作/博弈。 | 一一对应只成立于“胁迫标签 → 典型生境”。策略和器官多对多，条件中的 `anyOf` 是至少一种主形态，不是把整行候选全部装上。 |
| [03 原生装配与骨架](03_3DPIXEL_PROCGEN_AND_RIGGING_ARCHITECTURE.md) · [03 装配 Schema](assembly_and_rig_contract.schema.json) | `contract_version=3.0.0`，5 层、4 种来源、4 族/9 子型、6 个 PBR 通道、11 个骨节点、6 态。02 的 4×4 表落实到 19 个材料键，精确准许 69 个 `stock × join` 配对，和 `$defs.binding.allOf` 的集合相同。 | 不能把 02 的四种工艺直接改名成 03 的四族。03 也不查本地库存、资产是否存在、关节变换后的遮挡或实际耗时。 |
| [岛屿物理正典](../campaign/04_crystal_physics_and_island_canon.md) · [世界演化](../campaign/05_dynamic_world_sim_and_legend_ecology.md) · [实体图谱 §3](../concept_bible/08_world_entities_upgrades_and_lifecycle_atlas.md) | 生境不能改圈、死 Beta 不复活、普通野兽不因染尘变异种、天然活晶不长工程铆钉、串频异常不等于寄生增生。 | 三卷在这些底线上兼容。容易产生正典冲突的是名字相像时的错误装配，特别是“活体材质＝恶性寄生”“有雷＝得电”“惰性＝休眠”。 |

三份 Schema 均用 Draft 2020-12 元模式检查；分别以 01 的完整目录及单独 `birthExample`、02 的 12 张配方、03 的 1 张装配示例作为有效实例。各自通过不代表串接成功。尤其 03 示例的 `eco_demo / pilot_host / material/basalt` 为演示标识，不是 01 的生境、02 的谱系或可领取的来源。

### 生境、胁迫与器官不能按行号拼接

下表同时给出全量路线与主形态白名单。`flux/dust` 的排列在两卷不同，按键联结。胁迫描述使用主暴露，候选还须通过圈层、斑块、时窗、谱系、能量、材料和反制条件。`barrier` 等策略可跨带出现；同格允许多标签。

| 01 微生境 | 合法圈层 | 02 主胁迫键 | 02 策略 → 主器官候选（点后为版本） |
|---|---|---|---|
| 霜阶冻土带 · `frost_terrace` | ring_outer | `cold` | `barrier` → barrier_shell.V2 或 heat_sac.V1；`ambush` → limb.V2 或 film.V1；`group` → drum.V2 或 resonator.V2 |
| 热泉与地热裂隙带 · `thermal_fissure` | ring_alpha / ring_beta | `heat` | `barrier` → thermal_fin.V2 或 heat_sac.V2；`mutual` → exchange.V2 或 exchange.V3；`ambush` → limb.V1 或 mantle.V1 |
| 背风矮林与温带草甸 · `coppice_meadow` | ring_outer | `temperate` | `mimic` → mantle.V1 或 film.V2；`warn` → thorn.V2 或 signal.V2；`disperse` → spore.V1 或 spore.V2 |
| 强风峡口与风蚀台 · `wind_throat` | ring_outer / ring_alpha | `wind` | `barrier` → anchor.V2 或 wind_vane.V2；`group` → drum.V2 或 resonator.V2；`disperse` → spore.V2 或 spore.V1 |
| 雷暴高压脊肩 · `storm_ridge` | ring_outer / ring_alpha | `storm` | `barrier` → ground_tail.V2 或 storm_rod.V3；`ambush` → limb.V2 或 mantle.V1；`group` → drum.V2 或 resonator.V2 |
| 低压稀薄裂谷 · `vented_rift` | ring_alpha / ring_outer | `thin` | `barrier` → pressure_vent.V2 或 barrier_shell.V3；`mutual` → exchange.V3 或 exchange.V1；`ambush` → resonator.V1 或 limb.V1 |
| 潮线盐蚀孤礁 · `salt_reef` | ring_coast | `salt` | `barrier` → salt_glaze.V2 或 salt_glaze.V3；`ambush` → limb.V2 或 mantle.V1；`mutual` → exchange.V2 或 exchange.V3；`warn` → thorn.V2 或 signal.V1 |
| 活跃 Alpha 高辐射脉带 · `alpha_vein` | ring_alpha | `flux` | `barrier` → refract.V2 或 refract.V3；`warn` → thorn.V3 或 signal.V3；`disperse` → spore.V3 或 vein_root.V2 |
| Beta 化石矿尘盆地 · `beta_dust` | ring_beta | `dust` | `group` → resonator.V2 或 drum.V2；`ambush` → limb.V2 或 resonator.V1；`mimic` → mantle.V1 或 film.V1 |
| 旧纪元工业遗址带 · `industrial_ruin` | ring_core / ring_alpha / ring_beta | `ruins` | `mimic` → mantle.V2 或 film.V1；`hijack` → probe.V2 或 tuner.V2 或 tuner.V3 或 probe.V3；`mutual` → exchange.V1 或 exchange.V2；`ambush` → limb.V2 或 mantle.V2 或 hammer.V2 |

`mimic / warn / hijack / mutual / barrier / ambush / group / disperse` 分别为拟态、警戒、劫持、互利、物理防御、伏击、协同、播撒。`warn` 还须有真实威慑棘；`mutual` 须有活伙伴；`open_relay` 是有源 Alpha 面对无屏蔽开环设备的特例。譬如废墟的 `hammer.V2` 只属于 `ring_beta / city_guard` 的定点截击，是工程功能类比，不是城邦机器靠捕食繁殖。

### 11 项物理观测怎样送入八维 stress

**总装裁决**：先用 01 原量纲在最近 24 个有效步判生境，再归一化供 03 造型使用。02 的 `environment.pressure` 是 `salt / storm / …` **枚举**；03 的 `stress.pressure` 是相对气压**数值**。不得互填。下表的温压折线仅为三张 Pilot 固定输入的 `calibration_id=pilot-coast-ridge-1`，换标定要换 ID，不能回写模拟器。`clip` 饱和于目标值域。

| 01 目录键 | 03 目的字段 | 计算与不得丢失的信息 |
|---|---|---|
| `temperature`（°C） | `temperature` ∈ [−1,1] | 参考 15°C，低侧 (T−15)/45，高侧 (T−15)/50，再截断；保留原温度。 |
| `humidityIndex` | `humidity` | 本档按 0–1 湿度代理直传，不当作实测相对湿度。 |
| `windSpeed`（格/步） | `wind` | 先对风向量逐步求模再平均，本档除以 1.6 并截断。 |
| `stormFrequency` | `thunderstorm` | 本格或有效一阶邻格任一有雷算该步一次，除以 24。暴露不等于接收能量。 |
| `pressureRatio` | `pressure` ∈ [−1,1] | 同刻海岸参考比 p，本档 clip((p−1)/0.05,−1,1)；不可用势能替代。 |
| `saltExposure / geothermalIndex / alphaExposure` | `salt_corrosion / geothermal / alpha_radiation` | 分别直传三个 0–1 代理。盐不是湿度，地热不是体温，Alpha 是项目内活脉暴露，不是电离剂量。 |
| `potentialRank / elevation / betaCover` | 不写入八维；由 `source_ref` 回读 | 保留势能分位、地势和惰性矿覆盖用于生境、沉积、库存判断；尤其 `dust` 看矿床/风送尘，不从 `alpha_radiation` 派生。 |

同窗 Alpha 与 Beta 覆盖之和不得超过 1，只计实际存在的格。短窗、未标定气压、无遗址定位或材料不可达均不是数值零。Pilot 拒绝缺少判别量的实例。世界快照保留地形、宿主、流入、热汇、占用及库存来源；`layer1_environment` 是闭对象，额外事实经 `snapshot_id/source_ref` 回读，不添加第九维。出生后天气可改变湿面或合法动作，不能重抽器官。

### 四栏库存与材料身分

| 01 库存 / 寄附分支 | 02 材料源及其全部材料键 | 03 `zones[].source_category` | 领取条件 |
|---|---|---|---|
| `inorganic / mineral` | `natural_inorganic` · basalt, obsidian, sea_salt, ice, copper_iron_ore, beta_ore, active_vein | `natural_inorganic` | 扣可动矿量；活脉还须另证相干活性与流入。含铁岩不等于冶炼铁。 |
| `salvage / machine` | `manmade_salvage` · forged_iron, brass, ceramic, coil | `artificial` | 核对原设施、部位、`siteRings` 与出露/转运记录，只扣一次，整个设施不能交付作废件。 |
| `remains / remains` | `bio_remains` · bone, chitin, horn, fossil_wood, shell_lime | `biological_remains` | 记录死亡、蜕壳或漂积。死壳能承力，不能代谢。 |
| `hosts / living` | `living_host` · silicon_skin, sea_flesh, fungus | `living_parasite` | 活体须在场且可绑定，离场/蜕壳释放占用。自体覆膜、互利组织也可能进此材质类别，不据类别判生态收益。 |

**81 个可取条目不等于 19 个画材名字。** 从 `biomes/{biome}/resources/{group}/{item}` 定位实物，验部位、组成、圈层、余量，再以具体 `stock` 填 02 的 `environment.localStock`（值是来源说明），将同一实物/面区引用写进 03 的 `material_source_id`。01 目录不持有当场数量或独立个体 ID。一个部件可用多块材料，一个实物可有多个面区；只按实物扣一次。无等价材料保留原键并排除该候选，不用最像的纹理代替。

| 典型断点 | 统一处理 |
|---|---|
| `reef_salt → sea_salt`、漂白钙壳 `reef_shell → shell_lime`、瓷质 `insulator → ceramic` | 具名物质与部位吻合时才直连。`rock_mussel → sea_flesh` 只指在场活贝的软滤缘，不指空贝壳。 |
| `salt_reef` 并未列出 02 潮沟示例的 `basalt / chitin`；`storm_ridge` 并未直接列 `active_vein` | 02 的 `patch` 可提供另有凭证的现场物体，不能从举例自动赠送。Ⓐ采用实际旧箍替代示例石楔；Ⓒ直接读取已有活支脉的连接记录，不将 `iron_quartz` 改名为活脉。 |
| `beach_glass`、`iron_quartz`、`relay_braid`、`kelp_stipe` 等 | 火山玻璃须查岩相才可记 `obsidian`；含铁石英不一定是可用金属矿，断铜线不一定是绕组，干海带不等于矿化木骨。无法证实则无映射。`rail_strap` 同理，不预设合金或紧固工艺。 |
| 同为 `industrial_ruin/salvage` 的 `servo_link / station_braid / mill_pawl` | 分别限 `ring_core / ring_alpha / ring_beta` 原厂来源；功能均可“传动”不代表互通。跨世取走的不重刷，标签重叠不重复领取。 |
| 01 晶核能源只有 `geothermal / storm / solar / mechanical / host`；02 还有自体摄食、宿主交换、预极化砖匣 | 03 的 `energy_source_id` 引用具体收支记录，可记录主源、补给窗、储备和失效条件。自体摄食不是晶石从宿主夺功；城邦砖匣是有限库存，不是第六种自然能源。盐礁目录没把 `host` 列为该带常规晶石功源，不据此否定当地活贝的摄食。 |

## 2　配方编译为可装配件

| 阶段 | 接口裁决 | 串接时必须检查的反例 |
|---|---|---|
| L1 现场 | `ecosystem_id` 取 01 生境键；`ring / patch / localStock`、24 步原值和多个生境标签保存在 `source_ref` 指向的同一快照。03 的 `$defs.id` 不接中文说明或含 `#` 的 JSON Pointer；字符合法的稳定 ID 由查表器解析，不裸拼任意字符串。 | `ecosystem_id=ring_coast`、未称量就从 01 区间随机一份库存、将未知填 0，均拒绝。 |
| L2 策略 | `lineage → lineage_id`，02 的单一 `strategy → survival_strategies=[strategy]`；`interaction.selection / counterplay` 写入 `ecological_niche / strategy_reason`，具体动力进入 `energy_source_id`；体型、决策规则各留稳定 ID。多策略不是当前 02 配方的可逆表示，Pilot 只取一个主策略。 | `local_biota / symbiont_tribe / alpha / city_guard` 是 02 谱系；不是 01 的四条取材分支、七种生命周期工作或 Alpha 六相。缺核心机壳谱系时不伪填 `city_guard`。 |
| L3 着生和驱动 | `organs[原型].version → parts[].prototype_id / version`；同原型可以拆成多个有身份的刚性件。02 的 `position / power / motion / contest` 位于 `x-taxonomy.organs[id].versions[Vn]`，不在实例 `binding` 内。位置落 `mount / connector_profile_id / plug_local`；动作落 `rig.animation` 及对应 clip；其适应、供能、材料和反制合成 03 的 `rationale.function / environment_adaptation / material_energy_origin / tradeoff`。 | 只抄四句到四个字段，没画出承担反力的接头，不算完成。`alpha` 禁 `assembly` 主接缝；`symbiont_tribe` 不用工程铆甲；`city_guard` 仅能用 `turntable.V2 / hammer.V2`。 |
| L4 材质 | 每个 `binding.stock / join / contact` 是主缝；展开成 `zones[]` 内一个或多个带 `part_id` 的真实面区。按来源/形成证据选择 `bond_type / bond_subtype`，登记 `seam_geometry_or_mask_id / material_recipe_id / pbr`。`finish` 供图审，不是单张贴图。 | 根规范要求至少 2 个材质区；不能复制同一面凑数。软管穿死骨时壳用 `biological_remains`，活管另证；不得把死壳改成 `living_parasite`。 |
| L5 最终个体差异 | `variation.seed → individual_seed_u32`。02 的 `target / detailRegion / grainOffsetPx / roughnessBias / wearDots` 保留在已解析配方与该面区的实例参数；03 没有逐项同名栏位。见 §4 的保守交集，不把 2 个磨点写成 0.15 面积。 | 同一 L1–L4 而 seed 改变宿主、版本或材质族即失败。成功生成 schema 实例却丢失 02 三项实值，也不能声称可逆。 |

**谱系不替代生命阶段。** 01 的 `collector / conduit / reservoir / frontier / dormant / generic` 描述活晶局部分工；`scout / buffer / ferry / disperse / establish / guard / cyst` 描述个体/工序。01 的 `disperse` 和 02 的同名策略不是同一字段；`guard` 也不是 Beta 城邦守卫。世界层可迁徙数格乃至跨世更替，03 的底座固定只约束战斗镜头。晶冕纪与后称“永恒时代”不是两朝。01 的 50×50 是第 0 年母图口径，旧渲染宪章提及的 60×60 是另一张展示网格；棋格 `59px` 更不是世界距离，本 Pilot 不改地图。

**成核只认世界状态。** 同落点同窗须全部成立：`net_surplus`（N≥C 且 E₀+N−C≥R）、`seed_template`（可追活 Alpha）、`precursors`（两类可动前驱体都足量）、`growth_medium`（运输连通且附着面连续）、`heat_sink`（独立冷端排热比≥1）。目标是存在的 EMPTY，下一窗能自持才记成活。发芽、脱壳、迁移、动作的 `collapse_dormant` 都不能写入成核或复活。自然 Alpha 失供先休眠，未矿化且恢复有效连接才可恢复；同一块 BETA 无返回边，既不能被雷击唤醒，也不能靠种子重新变活。

### 28 个原型的挂点索引

下表是插座选择建议，不是新骨表。表内省略前缀的英文方位均指 `mount_*`；`spine_core` 保持原名。选择以具体版本的 `position/power/motion/contest` 为准；同一个原型不必、也通常不能让三个版本共用一条刚性动画。父件图解决“装到谁上面”，骨树解决“随谁动”，两张树分别验。

| 02 原型 | 03 着生 / 可动端 | 对应版本的装配检查 |
|---|---|---|
| `thermal_root` 地热根须 | base_rim → chest | 热端有固定接触，冷裙不封死；V3 须有流入。 |
| `storm_rod` 雷暴引雷冠 | crown，双肩导槽 | 冠有侧壁与井底，尾未接通不抬冠。 |
| `thermal_fin` 温差热电鳍 | shoulder_l/r 或 back | 冷热端各占一侧，折扇开合仍露出背沟。 |
| `resonator` 声子共鸣腔 | base_rim 两侧；V3 chest | 双杯拾振保留杯距，折返腔随活胸核。 |
| `salt_glaze` 防盐釉甲 | back；V3 shoulder_l/r | 叠片有上下口，留可见软缘。 |
| `heat_sac` 相变储热囊 | chest → back → 肩颈 | 囊不是灯；V2 对背沟，V3 隔开宿主。 |
| `pressure_vent` 泄压气囊 | 侧肩/胸，静口 base_rim | 可动囊避承重面；不能带底座一起鼓动。 |
| `ground_tail` 防雷接地尾 | back/arm_l/r → base_rim 接触 | 移动尾和固定着地点分件。 |
| `barrier_shell` 隔热霜壳与抗压甲壳 | back；肩缘与 chest | 夹层留风道，拱脚反力回底圈。 |
| `anchor` 抗风锚爪 | base_rim；趾可用低位 arm_l/r | 固定夹口与可动趾分片，不能有迈步曲线。 |
| `turntable` 回转座与转盘 | spine_core / chest，base_rim 定环 | 只动上盘；V2 工程偏心盘不长在活晶上。 |
| `limb` 伸缩节肢 | shoulder_l/r → arm_l/r | 折肘须留前摇负形，根部不脱槽。 |
| `diaphragm` 振膜推力器 | 低位肩/臂配 base_rim 支架 | 膜推力对姿态有反力，不转化为棋盘平移。 |
| `wind_vane` 流线抗风翼 | back / shoulder_l/r | 留翼缝，迎风载回脊根。 |
| `mantle` 拟岩、拟矿与拟废墟背甲 | back / shoulder_l/r | 拟态改变外形遮蔽，不靠透明消隐。 |
| `thorn` 威慑毒刺与晶棘 | chest/肩缘；V3 crown 或根缘 | 实棘与色窗邻接，峰前有真实厚度。 |
| `refract` 声子折射盾 | chest / back / shoulder_l/r | 斜板、分层和环缺口随版本，不补成整球。 |
| `film` 伪装覆膜 | back → 双肩 → parasite_vein | 自附膜不等于他体寄生；翻面能露背则做实体。 |
| `signal` 警戒色荧光腺 | chest/肩缘 | 警戒斑走底色；有源暴露脉窗才许 E。 |
| `hammer` 压电重锤 | shoulder_l/r → arm_l/r | 重锤回力入承重肩，另一侧留弱点。 |
| `dart` 弹道晶刺 | chest/arm_l/r 或肩侧 | 固定朝向窄扇区；动画不生成玩法伤害。 |
| `drum` 声波震荡鼓 | base_rim 两侧；V3 chest | 底圈支座固定、鼓面分段；不动整座代替拍击。 |
| `etch_sac` 腐蚀酸囊 | 低位 chest / arm_l/r | V3 侧吸囊对准旧釉而非宿主肉。 |
| `tuner` 串频耦合天线 | crown / chest 或肩 | 发射侧定向；远场接收端没有物理接缝。 |
| `spore` 孢子播撒与一次性裂囊 | crown → 背风肩 → 末端臂 | 释放改母位/子位须上游事件，不由剥壳帧结算。 |
| `vein_root` 晶脉侵入根 | base_rim / parasite_vein / chest | 可沿旧孔穿过矿心；活根和死矿分别赋材质。 |
| `probe` 神经感振／伺服接入针 | parasite_vein / crown / 低位 chest | 活体感振界面与开环机械接点分别验目标。 |
| `exchange` 共生营养交换管 | parasite_vein / chest / 双臂 | 留独立进出通道，宿主闭合则停流。 |

**几何接合。** 唯一根件 `parent_part_id=null`，其余父引用必须存在、无环；占格/口径/法向一致。同单位下 `M_part = M_parent × M_socket × inverse(M_plug)`。父 socket 的局部位姿由版本化部件/接口库查出，03 只内嵌子件 `plug_local`，不意味着一律用单位矩阵。每个顶点只有一个 joint；主 pass、shadow pass 和遮挡模板用同一组姿态，不能把父件世界矩阵与骨世界矩阵再乘一遍。实例最多 64 件、128 区。缺必选件拒绝或用已认证的同功能同接口件，缺可选装饰可省略，不重摇。

### 4×4 接缝裁决

下表按**可观察结构**选 03 子型，不按词根硬译。缩写 M=`mineral_intergrowth`（`crystal_growth / mineral_embedding`），J=`mechanical_join`（`forged_weld / rivet / phonon_weld`），F=`organic_lashing`（`tendon_gum / fiber_binding`），P=`parasitic_ingrowth`（`root_vein / infiltrating_membrane`）。**缺型**表示 02 设计合法、03 现有枚举却不能无损表达。保留 02 原始记录，不发出冒牌的 3.0.0 材质区；Pilot 改选有证同功能接件，否则退回该配方。不得在闭对象中塞新字段或私增子型。

| 02 取材 | adhesion · 可揭开 | assembly · 可拆承力 | remodeling · 改变原材 | parasitism · 跨界进入 |
|---|---|---|---|---|
| 天然无机 | 真实析晶前沿 → M/crystal_growth | 嵌固石肩 → M/mineral_embedding；若靠筋套止退则另区 F/fiber_binding；裸活动楔无等价子型 | 玻璃熔唇不等于晶体交生；仅有回熔证据时**缺型** | 外来活根进裂缝 → P/root_vein，石仍是支架 |
| 人造遗留 | 活矿嵌住陶板 → M/mineral_embedding；松尘/铜绿只作表面覆层，不冒充承力缝 | 遗留铆头压肩 → J/rivet；无铆纯夹座**缺型** | 实证锻焊 → J/forged_weld；有许可的声子焊 → J/phonon_weld；陶边玻化不因此成为金属焊道 | 有源实体细舌/膜进旧槽可取 P 的相应子型；纯金属插接**缺型**，远场串频根本不建接缝 |
| 生物残骸 | 筋胶贴旧壳 → F/tendon_gum | 穿孔受拉筋绳 → F/fiber_binding 或真实腱胶 F/tendon_gum；硬骨裸榫**缺型** | 温压弯角片/压层**缺型**，绝非锻焊 | 外来活根/活膜借髓腔 → P/root_vein 或 infiltrating_membrane，死骨 E=0 |
| 活体材料 | 自附浅压膜不是“穿入”；若无可证的胶带连接则**缺型** | 外夹抱褶；有实物纤带才是 F/fiber_binding；不能给活肉打铆 | 只准外角层/自分泌覆层重塑，通常**缺型**；热熔活肉非法 | 脉管入组织 → P/root_vein，交换唇或膜入褶 → P/infiltrating_membrane；互利与否另判 |

先应用 02 精确 `stock × join` 白名单，再看上表。例：`sea_salt` **只准附着**，`ice` 只准附着/拼装，`active_vein` 禁拼装；同属无机物的十六宫格不能盖过材料级规则。天然石楔与人造铆钉都叫拼装，却有完全不同的孔肩、法线和粗糙度。没有独立接缝的表面变化依附已认证的母区，不用“假接缝”满足必填项。

## 3　材质与渲染后端的统一口径

**六通道是资产语义，不是六张 GPU 颜色附件。** 每个面区交付无光照的 Albedo、真几何/切线烘焙 Normal、线性 Roughness 与 Metallic、只衰减间接光的 AO，以及有来源的 Emissive。02 用 sRGB 底色作画；03 的常量 `linear_rgb` 和 G-Buffer 用线性值，纹理只解码一次。非均匀缩放用逆转置，镜像修正切线手性；物体/切线法线到世界空间归一后才编码。不从 Beauty 明度推法线、AO 或金属度。湿亮走镜面，不走 E；敌人冷边是光照/状态效果。

| 后端与证据 | 颜色附件（顺序固定） | 总装裁决 |
|---|---|---|
| RD‑8 现有实现，`outAlbedoAO / outNormalMat / outPBR / outEmissive` | RT0＝底色 RGB/AO；RT1＝XYZ 法线/实体 mask；RT2＝R/M/冷边相关参数/色相档；RT3＝发光底色 RGB/强度÷4；另有 D24 | **4 × RGBA8 + D24**，保留为真实参照。输出见 [RD‑8 几何与 FBO](../../../scratch/rd_pbr_pixel/rd8_unified_combat_slice/engine/unified_pbr_pixel_engine.js)，第 1541–1544、2730–2743 行。 |
| 被隔离的旧 MVP | RT0＝色/发光标量；RT1＝八面体法线 RG/R/M；RT2＝窗口深度/AO/owner+1/混合区域与状态位 | **也是 3 RT，但不是新 ABI**，不能复用旧 reader、旧图集或其 8 位颜色深度。见 [旧 MVP 的 G-Buffer 写入](../../../scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/mvp_procgen_v2/src/webgl2_3rt_engine.js)，第 153–155 行。 |
| 03 拟迁移 `webgl2_mrt3_pixel_v1` / `mrt3_albedo_metal_octnormal_rough_ao_emission_flags_v1` | RT0＝线性底色 RGB/M；RT1＝八面体世界法线 RG/R/AO；RT2＝线性发光 RGB÷4/8 位类别与索引；另附可采样 `DEPTH_COMPONENT24` | 迁移需要**成对更换写端和所有读端**。03 的 pipeline/ABI 都是 `const`。4 RT 比较跑不能填这两个值；若 Owner 保留四路作为交付端，必须另定 profile/版本和消费者，不能宣称过了原 03 合同。 |

03 的 `pbr.emissive.intensity` 与 `linear_rgb` 均是 0–1，而 RT2 要表达 0–4。Pilot 统一按归一强度解释：`E_linear = 4 × intensity × linear_rgb × mask × 有源且暴露的事件窗`，写 `E_linear/4`，读回乘 4，不把 4 写进配方强度。零强度 `source_id=null`，正强度有来源和掩膜；单独检查暗端量化（步长约 4/255）、过曝与错误双乘。RD‑8 调试捕获先还原其自身的强度与颜色，再比较六通道，不逐字节比不同布局。

RT2.A 高四位是实体类别，低四位是**类别内**表索引；敌人 1–15，0 保留。按整数像素 nearest 读取，30 颗弹珠不可偷占 30 个敌方槽。需逐项重放 2A 冷边、四档战损、四类异常、L1 护盾/L2 狂暴/L3 孢子、血槽、底座和动态光，检查相邻同类 owner 分界。不能用关闭状态、碰撞复用 ID 或重写 `gl_FragDepth` 换 3 RT。FBO 不完整或状态不可逆映射时停在四路对照，三路不得放行。

## 4　三张制作卡的共同标尺

三张卡均是**可重放的设计夹具**。卡内 `pilot/...` 标识约定未来快照、资产和读数的寻址方式，不声称今天有这些文件。卡中 A/B 同时看见同一条潮沟、同一时窗和同一本库存；只有用途和所占个体不同。C 单独取样。三卡均用 1×1、正面、1 秒内能辨的负形开工；不因如此免检九种占格。

| 项 | A、B 共用 `pilot/coast/24` | C 使用 `pilot/ridge/24` |
|---|---|---|
| 01 原始值（均为设计点） | `salt_reef / ring_coast`，T=17°C，H=.82，W=.64，势能分位=.56，p=1.005，雷暴 3/24，S=.86，G=.18，A=.10，Z=.16，B=.12 | `storm_ridge / ring_outer`，T=25°C，H=.82，W=1.12，势能分位=.78，p=1.010，雷暴 12/24，S=.12，G=.48，A=.30，Z=.62，B=.11 |
| 03 `stress`（顺序为温、湿、风、雷、气压、盐、地热、Alpha） | `[.04, .82, .40, .125, .10, .86, .18, .10]` | `[.20, .82, .70, .50, .20, .12, .48, .30]` |
| 原始事件/库存 | 已存在的迎浪上唇有湿食膜和干燥期，背浪滤床退潮仍存水。登记 `reef_shell / reef_salt / rail_strap / rock_mussel`；试件设定：旧箍保有一副经鉴材为黄铜、铆头和受压孔肩仍配对的搭耳。无此证据不能出 A 这一版。 | 湿岩下是有身份、未切断的既存 Alpha 支路，带本窗上游净流入和湿岩泄路记录。`insulator` 为废线脱落的缺角瓷件。实际接收脉冲另记，只有邻格见闪不算补能。 |

数组仅为阅读顺序，序列化必须用 03 的八个具名键。每张卡的 02 配方、库存说明与三项纹理扰动实值见 §7，可直接取出送 02 Schema。03 的 core 是有真井榫的根件，父件为空、挂 `spine_core`；其余功能件都给父 ID，承力静件可归 `mount_base_rim`。核心本身的四项解释和材质也须写出，不用一个隐藏盒子撑所有单位。

**共用棋盘与动画合同。** X 右、Y 下、Z 上，`screen=(X, Y−0.55Z)`。`root_plinth_well` 固定；其下是 `spine_core` 与静态 `mount_base_rim`。脊下含冠、胸、左右肩、背、寄生脉；左右臂各挂同侧肩。空节点保留，11 节点、每顶点 1 骨。单格 `C=48/59/78` 对应逻辑宽 320/390/520；`k=C/59`，井底 5.5k、台面 13.5k、净空 0.5k。八角四级台座与真前唇对 1–3 行 × 1–3 列分别生成。所有认证姿态纯腰 `max Z ≤13k`、前突 `min Z ≥14k`，同屏真实射线/D24 还要看见“前唇盖腰、前突盖唇”。静姿不合格直接改件，动姿用保守包络钳制。

六态优先级是失活 > 受击 > 攻击 > 预警 > 供能 > 待机。仅前述“待机”和“供能”循环；攻击只读带 ID 的真实事件，受击不能重放伤害，断能恢复权归世界状态。全卡只动器官：角度常用 2° 网格加迟滞，俯仰/侧倾上限 8°、偏航 6°、平移≤3 逻辑 px；整棋共享锚点平移吸附，**不逐点、不逐骨取整**。3–5 档量化 Cook–Torrance、对象稳定 4×4 Bayer 相位、nearest、由同姿态深度/法线取 1 逻辑 px 轮廓。附着跨骨处用实体搭接，接缝漏背景须为 0 px。无脚步、IK、碰撞体位移、UV 裁腰或屏幕贴纸攻击。

**种子取两卷的交集。** 03 通用上限为比例 ±6%、每侧 ±4%、风化增量≤.15、微簇±1；02 的十二例只准非语义内纹。这三张衍生卡均把上述四个几何/覆层上限写为 0，不启用拓扑变化；材质细磨斑沿用 02 原单位单独计。`individual_seed_u32` 最后才读；用 `fnv1a32_xorshift32_v1` 的稳定子流，按 `part_id` 排序，零初态替代值 `0x6d2b79f5`。本 Pilot 的纹理消费约定随 `grammar_version=pilot_surface_1` 保存。按 03 以 UTF‑8 子流名 `mottle` 做 FNV‑1a‑32 再与 seed 异或，每次 xorshift32 后取 u=x/2³²。首个 u 存 `mottle_phase`；再按卡内四个 `part_id` 的 ASCII 升序，每件固定消耗三数，只有目标件的许可内纹区实际绘制。三数依次取 floor(2u) 像素、(floor(5u)−2)/100 的 R 偏差和 floor(3u) 个磨点，按同一面区的已排序合法像素清单做确定性循环偏移，掩膜不足则少画。其余子流关闭，不能把几何扰动挪进材质。旧 02 例方没有这项消费版本，回放用原已解析实值；§7 三张新卡用本规则现算。每卡同姿态 IoU≥.90、禁入区侵占 0 px；本次不改形体，若纯表面扰动改变外边界，仍判失败。

**首件建模尺寸。** 下表为 390 档的首版治具值，单位是逻辑世界像素，其他档按 k 等比缩放。以井心为局部原点，Z 朝上；表中 Z 为装入棋座后的高度。只给会决定读图与换件的尺寸，其余让母模按侧视和包络修形。这些数值不是原卷或已验资产的尺寸。

| 卡 / 主动件 | 面向、体积与可换接口 | 驱动时序建议（以真实事件为零点） |
|---|---|---|
| A / `a_tiles` | 体冠宽 38、进深 23；三组瓦各厚 2.5，重叠 3。背槽横向榫宽 6、深 3、两侧各留 .25；榫心 Z=18，前突瓦缘静姿 Z≥15。扣趾抱在固定旧箍肩下，不穿活动前瓦。 | 预警约 240 ms 扣趾→合背；动作 160 ms 俯压，余 220 ms 开瓦复位。停在中帧能辨压向和软缘。 |
| B / `b_in, b_out` | 半壳宽 33、进深 25；双弯管外径 5、管腔径 2.5，口中心距 8。接口为双孔带偏键，咬合深 3、孔根 Z=17，不能把进出两管反插；开姿口沿 Z≥15。 | 开壳后两唇错半周期，供能循环约 800 ms；清洁预警 260 ms、侧囊单压 120 ms，宿主提前闭壳时从当前姿态退回。 |
| C / `c_crown` | 肩井外径 11、内净宽 6、井深 5；冠根宽 4，防反插平边榫宽 3、深 3，榫心 Z=19。B/C 两件共用同一接口、轴向、静姿和行程，换件后不能为其中一件单独挪肩或相机。 | 接地成立后留约 180 ms 尾先冠后的预警；事件帧冠开始俯收、约 140 ms 到底。断能优先；尾片缺失时取消展冠，不补播释放。 |

每卡只用部件树里点名的四个 `part_id` 排序，左右刚性段是同一件的顶点组，不另消耗 seed。A 的纹理目标为 `a_tiles`，B 为 `b_sac`，C 为 `c_well`。三枚种子的回放检查值（底纹 px / R 偏差 / 磨点）依次为 **100 → 0 / +.01 / 1；102 → 1 / +.01 / 1；107 → 0 / −.02 / 2**。色相、计时与威胁方向不参与此取样。

### 样板 A　扣箍背瓦刮食者

**L1 环境。** 使用 `pilot/coast/24` 的潮沟上唇。海浪会把矿屑盖和生物一并掀翻，退潮后盐水先在瓦口浓缩。旧箍是已出露的码头散件，不是新生物长出的五金。**L2 生态位。** `salt → local_biota / barrier`。摄食上唇藻膜支付壳缘肌腱与补釉成本；背重换来更长的退潮取食窗。动力记录 `pilot/power/grazer_food`。设计成低梯形瓦背、前方一条浅口、下方两枚扣趾。1 秒题为“它靠哪里守住迎浪面，哪里松开后可受击”。

**L3 部件图与演化。** 根 `a_core` 带井榫，其子 `a_tiles / a_toes / a_strap` 分别为叠瓦、趾对、静态旧箍。左右瓦端和趾可作为同一原型的刚性子件分挂；不用新骨。

| 功能与着生点 | 环境适应 | 材料和动力 | 代价 / 能看到的破绽 |
|---|---|---|---|
| `a_core` · `spine_core / mount_chest`，藏在迎浪斜面后的摄食软缘 | 贴低减少翻转力臂，留前下取食口 | 自体组织由食膜代谢维持，体重经趾和箍回传 | 完全闭瓦便吃不到食物；开瓦露出软带 |
| `salt_glaze.V2` · `mount_back` 与两肩，向外覆瓦排盐 | 浪从高瓦流过低瓦，不让盐水灌进软缘 | 漂白钙片当瓦、筋胶承剪；代谢只维持活薄缘，盐不供能 | 背重、复闭慢；最后一片掀起是反制窗 |
| `anchor.V1` · `mount_arm_l/r` 的低位趾，配 `mount_base_rim` 的静箍 | 双趾扣现成承压肩，反力在基座闭合 | 旧黄铜搭耳保留原有铆钉，体重和腱预紧负责夹持 | 抛光圆面无肩时不能扣；松一侧则上身向该侧倾，座不动 |

`salt_glaze` 的 V1 是代谢补釉的单背瓣，V2 才是有导流搭口的多瓦，V3 是有宿主营养才能外翻、可抛的侧盾；不使 A 自行升级。`anchor` 的 V1 为双扣趾，V2 要三处分散岩肩和转向支点，V3 要深槽及宿主或热根余功。**本卡固定 V2+V1**。V1 单背瓣可做同接口离线对照，不能单凭它满足 `salt/barrier` 的主形态白名单。

**L4 接缝与材质。** 主瓦 `reef_shell → shell_lime × adhesion → biological_remains / organic_lashing / tendon_gum`。暖骨白瓦有真厚边和圆微倒角，阴面冷灰紫；干壳 R .60–.86/M 0–.03，湿胶 R .26–.50/M 0–.02；AO 落在瓦下与胶根，翻开后不留下烘死的黑条。外唇的 `reef_salt → sea_salt × adhesion → natural_inorganic / mineral_intergrowth / crystal_growth` 另设低阶结晶面，干盐 R .65–.90/M 0–.02，缩到 59px 仍见的是叠瓦而非白噪点。扣座 `rail_strap → brass × assembly → artificial / mechanical_join / rivet`，只对经鉴材的原有搭耳成立。露头暖黄铜 R .16–.32/M .90–1，铜绿另用粗糙非金属遮罩，AO 仅在铆根/双板搭口。软缘的微褶取实体法线，湿亮不穿过瓦。所有区 E=0。旧箍若仅剩孔而无铆头，不许靠贴图补铆；退出这一版，另选有现场依据的锚型。

**3D-Pixel 制作。** B 用椭圆截台作体腔，差集切出取食口与趾槽，扣箍由环段减去两枚实体孔；趾环和板间留插拔余量。C 雕出有腹面、斜搭、圆边和断面的三组主瓦，将孔沿与大台阶保至低模；A 微体素只给瓦内侧盐屑，D 只许内瓦层纹，不许画瓦口。以 390 档为准，食口试作 3 px、趾间负形 2 px，换灯仍须分开。约 540 三角（核 154、瓦 216、趾箍 130、榫缝 40），不含公共棋座。验收看侧视瓦是否真正悬搭、移灯时黄铜锐光能否越过铆头而不染白骨瓦。

**L5 个体。** `seed=100 / target=salt_glaze`，只变上层瓦中段的干盐旧纹，底纹 0–1 px、磨点 0–2、R ±.02 且不出原区间。瓦数、前唇间隙、铆接与软缘均进保护掩膜；和种子 101 换拍仍须认出同一处翻壳破绽。

| 状态 | 骨骼表演与出口 |
|---|---|
| `idle_breathe` | 胸贴瓦下呼吸≤1 px，背瓦根与固定扣座有相同的整棋吸附。 |
| `channel_energy` | 有进食记录才循环，胸缘沿瓦口微启，肩瓦交替下压 2°；闭口即停，不发光。 |
| `telegraph_charge` | 两低臂扣紧，背瓦合拢 4°，露出浅口朝向；未扣牢取消。 |
| `attack_strike` | 守位排挤的事件只播一次，前瓦俯压约 6°、胸短推 1 px；受力在静箍终止，复位有开口窗。 |
| `hit_recoil_tilt` | 脊向受力侧倾最多 4°，趾仍扣箍，不能把扣座带出井口。 |
| `collapse_dormant` | 断能时依次放松活趾、落瓦；终帧只剩死壳与不动的金属。它是当地生物，不能据该状态名把它矿化成 Beta。 |

### 样板 B　双唇滤床寄居体

**L1 环境。** 与 A 共用 `pilot/coast/24`，取潮沟下唇。退潮仍有水，活贝的滤缘持续积渣。**L2 生态位。** `salt → local_biota / mutual`，目标 `living_partner`。宿主给食屑，寄居者清理滤口，闭壳可中止交换；`pilot/power/filter_exchange` 只记真实交付的食屑。主形是开口的半扇贝、两条有方向的软唇、侧面的一个清洁囊。A 占满露滩并不耗尽滤口食屑；B 增多会先耗尽可用的活滤缘，不消灭上唇食膜。移除全部活贝，**只淘汰 B**；保留活贝却移除 A 的固定箍，**只淘汰 A 这版**。两次撤条件均用相同 seed 和其余世界事实。

**L3 部件图与演化。** `b_host` 为根；`b_in / b_out` 为 `exchange.V2` 的两个工作端；`b_sac` 为 `etch_sac.V3`。宿主、附着者各有身份，交换口共址不合并两者生命周期。

| 功能与着生点 | 环境适应 | 材料和动力 | 代价 / 能看到的破绽 |
|---|---|---|---|
| `b_host` · `spine_core / mount_chest`，下瓣支在 `mount_base_rim` | 退潮湿槽保水，固定半壳承反力 | 在场 `rock_mussel` 有独立开闭记录；摄食驱动闭肌 | 干出、迁离或死亡立即失去有效宿主位 |
| `exchange.V2` · `mount_parasite_vein` 入点和左右低臂上的双唇 | 一腔送食、一腔清渣，不抢同一条窄缝 | 宿主活滤褶与寄居者管唇相接；壳主给食才有维持功 | 宿主闭壳，两股同时停；双唇不能画成不分方向的单个吸盘 |
| `etch_sac.V3` · `mount_shoulder_r` 侧吸囊靠旧壳，不戳活褶 | 短行程清除堵住滤缘的旧釉和污垢 | 食屑维持囊的有限库存；外护面取已脱钙壳及胶带 | 必须等宿主开壳；压空后不能连发 |

`exchange`：V1 单个短管在湿邻体边交换；V2 平行双腔把供给与回流分开；V3 为干风间歇的保湿袖，须能随宿主肩褶伸缩。`etch_sac`：V1 腹前单囊只点触，V2 双囊分次使用，V3 才贴着寄居壳废釉工作。**本卡固定 V2+V3**，不给 V1/V2 普通囊伪造宿主收益。成对通道的 59px 黑隙试作 2 px，闭合时由实体壳唇遮住，不缩放贴图。

**L4 接缝与材质。** `rock_mussel` 的活软缘 → `sea_flesh × parasitism → living_parasite / parasitic_ingrowth / infiltrating_membrane`。剖面必须有进出两管、向内凹的压圈和宿主连续肌褶；“侵入”描述结构，“互利”描述双方净收益。暖褐红唇/冷紫沟底，活唇 R .18–.39/M 0–.02，露出较干皮区才取 R .49–.78/M 0–.02；高光在管顶走，AO 仅在管底与入点。囊盾用另一块 `reef_shell → shell_lime × adhesion → biological_remains / organic_lashing / tendon_gum`：旧瓦 R .60–.86/M 0–.03、胶缘 R .26–.50/M 0–.02。两体均不靠发光传信，全区 E=0。壳床死亡后不能用原 `hosts` 记录继续驱动死壳。

**3D-Pixel 制作。** B 用两套带内腔的弯管实体穿入扇壳压圈，外形相近但管口朝向相反；从宿主壳实体切出活动带，保留真实背壁。C 做湿褶、壳内层和囊口高模，独立 cage 烘切线法线与开/闭两态接触遮蔽。运动唇各用短硬段加套接，不走透明叠片排序；D 只放在静止壳腹的细年轮。约 570 三角（壳体 155、双唇 180、侧囊 110、壳缘 65、接头 60）。黑白剪影要能一眼数出两唇；近景逆光时应看见管内壁，而不是底色上画的黑洞。

**L5 个体。** `seed=102 / target=etch_sac`，只动囊外旧壳中段的纹理，0–1 px、0–2 个磨点、R ±.02。双唇中缝、活体入口、闭合线及囊口不得变化；纯表面取样绝不能使一只宿主变成两只。

| 状态 | 骨骼表演与出口 |
|---|---|
| `idle_breathe` | 胸壳开一线，侧囊垂落；寄居脉只随宿主小幅回弹，端点不脱口。 |
| `channel_energy` | 有食屑交付且开壳才让左右低臂错相抬 1 px，管底接触影依开闭切换。 |
| `telegraph_charge` | 右肩囊贴向有垢的外壳面，双唇退开让出出口；宿主先闭则取消。 |
| `attack_strike` | 在清垢/逼退贴壳者的真实动作事件上，右肩短压侧囊 4°，随即回缩；不对宿主判伤。 |
| `hit_recoil_tilt` | 胸侧倾 4°，活管随刚性分段回缩，固定下瓣遮住管根，不拉开接缝。 |
| `collapse_dormant` | 停供时先停双腔交换，再垂下侧囊。若宿主仍活，可自行闭壳；已死或脱离则不能因播放呼吸而恢复绑定。 |

### 样板 C　雷脊瓷井折冠晶簇

**L1 环境。** `pilot/ridge/24` 的迎风肩可接雷，接收点与泄放面须确实连通。外围湿岩可以承接已有浅支路，不把整格改名为 `alpha_vein`，也不从 S、G 或 Alpha 背景值推算有功。**L2 生态位。** `storm → alpha / barrier`，无脸、无中央意志。`pilot/power/ridge_conduit` 追到上游地幔供能记录，维持功驱动折冠；真正耦合的雷暴只补充储备，多余能由湿尾泄放。以三块形成剪影：低胸核、偏肩绝缘井、可收入井内的折冠；尾片留单独的空隙。看见“尾先落、冠后出”就能判断当前能否反击。

**L3 部件图与演化。** 根 `c_core`；子 `c_well / c_tail`，冠 `c_crown` 插在 `c_well` 内；尾的固定接触面与移动端分件。陶井和冠是同一功能器官的护件与动件，不把瓷片当成采能组织。

| 功能与着生点 | 环境适应 | 材料和动力 | 代价 / 能看到的破绽 |
|---|---|---|---|
| `c_core` · `spine_core / mount_chest`，核内储能 | 以储备渡过两次脉冲的间隙；通向湿面的泄路绕开核 | 既有活支路的 conduit → reservoir，不消耗惰性石英来造能源 | 根断先耗储备，再停有源运动；核不能指挥别的晶簇 |
| `storm_rod.V3` · `mount_crown` 在 `mount_shoulder_l` 瓷井内折起 | 只有湿尾已接通才露出受能面，井内绝缘断片隔离核心 | 活脉付收放成本；缺角 `insulator` 只隔离，不导能；外场有实收才记账 | 退冠时失去反击窗，白崩尖不能画成常亮灯泡 |
| `ground_tail.V3` · `mount_back / mount_arm_r` 带动尾片，`mount_base_rim` 固定接触面 | 可牺牲薄尾卸掉过载，保留主根 | 有源外尾接到已开裂的支脉，湿岩泄放，活脉只给复位做功 | 干岩或断尾均不能竖冠；再生由世界状态许可，不由动画补回 |

`storm_rod` 的 V1 是短冠直泄，V2 是两叉分担且有有效接点，V3 才有绝缘肩井与退冠行程。`ground_tail` 的 V1 是单点压接，V2 是双尾轮换接地（原表由代谢拉紧，换谱系须重证），V3 才有活脉复位的牺牲片。**本卡固定 V3+V3**。同接口 B/C 换冠演示可换几何实现不改版本；制作 V1/V2 对照时要有第二条满足路线的主形态和对应能源，不把三个版本串成同单位升级动画。

**L4 接缝与材质。** `insulator → ceramic × adhesion → artificial / mineral_intergrowth / mineral_embedding`：缺角旧瓷片被新矿肩半包，背面仍有原断边，非整副人工肩甲；瓷面/绝缘沉积 R .63–.90/M 0–.04、骨白偏灰，阴侧冷紫，AO 只压包边。活尾 `active_vein × parasitism → natural_inorganic / parasitic_ingrowth / root_vein`：材料 ID 指向**已有并通能的局部活脉**，不是在宿主库造生物；旧裂浅灰哑面 R .63–.87/M 0–.03，外来脉皮 R .26–.46/M 0–.02，真法线由裂唇与隆脉构成。冠核的有源新晶面另用 M/crystal_growth。轻微 E 只给露出的输入段，建议试点归一强度 .10，短时实收峰 .35，颜色在近黑场也要分档；停供、崩白尖、死断段、陶片、棋座全部 E=0。图审同时看“有源窗亮”和“隔壁陶面不亮”，不能靠整怪泛光区分状态。

**3D-Pixel 制作。** B 从偏置矿肩实体差出斜井和止动肩，折冠用有体积的有向晶棱、折节和不对称断尖，尾片与旧裂做互插而非共面压图。C 做同榫的高工艺冠、釉面断口和有内壁的瓷片，保留边环、斜井底与冠根接头；A 微体素只给受保护区内的微晶断口，同材质/法线/AO/骨相同才合面。D 不可画井深或冠尖。井口试作 4 px、冠侧空隙 2 px；侧转灯时冠面换明暗、瓷断边不跟着通电脉一起亮。约 650 三角（核 165、冠 180、井 126、尾 124、榫根 55）。

**L5 个体。** `seed=107 / target=storm_rod`，扰动限冠井中段的沉积斑，0–1 px、0–2 个磨点、R ±.02；冠尖崩口、尾接点、发光遮罩、井口和冠行程全保护。随机不能多长一根天线掩盖本卡关键负形。

| 状态 | 骨骼表演与出口 |
|---|---|
| `idle_breathe` | 胸核 2° 以内缓动，冠伏井，尾只压湿面；无活输入窗则不亮。 |
| `channel_energy` | 尾确认压接后冠抬 2°，有实收事件的局部脉窗亮；无接收方的邻雷只改变场景。 |
| `telegraph_charge` | 保持尾端接地，再让冠沿左肩井升 2 px、偏 4°；干岩/断尾即时撤警。 |
| `attack_strike` | 上游防御释放事件使冠短促俯冲回井、尾片抖卸，不额外生成伤害；若为过载断尾，用已认证残段而非改 seed。 |
| `hit_recoil_tilt` | 脊向受力侧倾 6°，尾根与井榫保持接触，冠尖不可穿过前唇或血槽。 |
| `collapse_dormant` | 熄输入脉窗，余冠回井、活尾落下，瓷片与矿肩留在原位；沉积为 BETA 后同一身份不能重启。 |

## 5　下一阶段 Pilot 的实施顺序

**生产路径从零装配，比较路径保留证据。** 旧 `mvp_procgen_v2` 不删除、不在原目录续写。它确实有前后面、倒角和三角网格，缺的是可信的器官体积、独立材质分区与接头；旧报告的 51/51、366×410 压测不证明本 Pilot 过线。下一阶段在另行授权的独立原型目录实现，正式游戏不 import Pilot，Pilot 不 import 旧 kit、烘焙脚本、单图切壳网格、灰度派生的 PBR、旧 3‑RT reader 或旧资产缓存。离线审查新产物的依赖闭包与实际请求，出现旧资源即退；RD‑7/8 截图、源码、灯位和独立只读对照页仅作比较，不混入生产包。

| 顺序与责任 | 产物和操作 | 可继续的判据 |
|---|---|---|
| 1 · 后续 Codex 固定比较条件 | 锁定同单位、姿态、镜头、逻辑宽、曝光、三向灯和背景。先用 RD‑7 的 `beta_siege_golem` 与 RD‑8 对齐铁、铃、前唇和血槽；这是既有校准物，不是第四个生态样板。三张新卡各存同物种同器官版本的参照。 | 不拿不同种截图算百分比。旧库没有同款时，先制作经非作者核过的同款离线 C 母件，在参照路径出图；与历史阵容同场复核，不能让候选 B 网格既当考卷又当答案。缺同款参照的卡，保留“未验证”。[RD‑7 敌人清单](../../../scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/totem_enemies_manifest.json) |
| 2 · 后续 Codex 打通生态编译 | 读取 01 现场而非随机取区间，验证 02 配方，解析 `stock → 实物 → 面区`、着生理由、父子插座和可用能，输出 03 目标 profile 与回放信息。事务内冻结世界/规则/kit/材料版本；一张蓝图重试不得重复领取。 | 同一配方与 seed 重放同一结果，换 seed 不改前四层；删除宿主/接收端/旧箍的对照按 §4 退件。对无等价子型、有环、悬空孔位或无来源 E 的配方均报具体部件。 |
| 3 · 后续 Codex 做首件 C（雷脊） | 在同一局部轴、口径与插入深度下离线做 B 的 SDF/CSG 冠和 C 的高工艺实体冠。布尔运算保材料 ID；保留井/榫边环，低模修形后用明确 cage、投射距离与手性烘焙法线/AO。先看不贴图的侧/背剖面，再拍六通道和三向转灯。 | 换冠不换井、不增骨、不穿墙。3–5 个主体块、冠和井之间可辨。单体 350–750 三角按含连接件、不含公共基座计；过不了近景的 B 件换同接口 C 件，不能降低参照分数。 |
| 4 · 后续 Codex 接后端与六态 | 同一网格/姿态分别走 RD‑8 参照和选定候选 ABI；一次性迁移各读写端、owner 表、调试和 post pass。接十一骨、共享吸附、D24 前唇和受击/断能钳制。再装 A、B，检查同潮沟、不同负形及四材质源。 | 只有整套原子切换后的 profile 能报通过；profile、截图和测量相互对应。初版失利保留四路对照，撤回三路结论，不把失败数据藏到低档。 |
| 5 · 后续 Codex 取证，非作者图审，Owner 决定扩产 | 九占格 × 六态、三个逻辑宽、冷装配和热命中分别取证，运行下表负例。留画质分项和全部性能原始样本。记录 B/C 首件、三版本增量、换材、返工与烘焙时间/字节，比较画质和生产成本。 | 画质、语义、动画、满场性能同时达到红线，才扩器官库。失败归回具体层（如井口粘连回几何，随灯不变回法线），修复后复看该卡及共用管线受影响的卡。未做手机实测不能报手机已通过。 |

**运行时装配预算。** 不逐帧解 SDF、不为每个 seed 建纹理。几何缓存键含版本/占格/拓扑与烘入比例；外观键含来源/工艺/覆层，HP 不重建网格。刚性异件用共享顶点页和连续索引段，同形用实例桶；所有者、关节索引和状态按设备限额传输，不假设 RD‑8 用完 0–15 号属性后还有第 17 个。出生或退场在帧边界换完整页。高/中/低逐级削微纹理、远景更新或粒子/灯，用认证 LOD；不删功能器官、真实接缝、血槽、轮廓或压力场人数。将来进正式项目才谈接入 `CONFIG.performance`。

### 硬件 Chrome 的放行红线

| 项 | 正向证据 | 必须被检出的失败样本 |
|---|---|---|
| G1 真 3D 来源 | 每个主轮廓件可回到 SDF 参数或离线母模；侧/背视和拆件能见厚度、接头、底孔与遮挡。B/C 在同插座互换。A 微体素仅同材质、共面法线、同 AO 与同骨时合面；D 贴片不得负责轮廓、运动关节或真实深度。 | 把主件替为单图亮度挤壳，即使闭合有三角也必须退。 |
| G2 材质分区 | 同规格截 Albedo/Normal/Roughness/Metallic/AO/Emissive 和 Final；中性底色依次换三向灯。比较干钙瓦、湿组织、裸铜、瓷井和晶面。补存独立的石、铁、骨/腱参照，四族接缝各有拆件或侧拍。 | 复制 Beauty 作法线、恒定 R/M 覆全怪、Beta 自发光、无源 E、不随灯移动的铆头高光均失败。对 `remodeling` 用有锻焊记录的独立旧金属接头试片；不为凑工艺改写天然晶簇。 |
| G3 因果 | 保存从 01 的实物身份到 02 的器官版本、03 的 `part_id/zone_id`、接头和材料状态。对同快照做撤条件、同种子重放、不同种子静姿对拍，验证活贝离场、断尾、Beta 终态。 | 删库存还出旧件、靠材质类别倒推寄生收益、装配主动重摇、通过动画造新核均失败。 |
| G4 达到或超过 RD‑7 / RD‑8 的 100% 质感 | `59×59` 去名盲序，每个必认样本只看 1 秒，回答主功能、朝向/威胁或破绽；`1280×800` 同机位近景看接缝与转灯。覆盖 Pilot 采用的各版本、四族结合及六态关键帧。非作者给**轮廓/负形、功能识别、材质/接缝、动画/遮挡稳定**各 0/5/10/15/20/25 分，分别记两套参照与候选。每一项新样均不得低于同条件参照，总分≥参照的 100%；参照项为零仍须人工可读。 | 不同单位换拍、单项退步靠总分补、模糊近景靠概念图补、盲测有必认图失败，一律不能报 100%。 |
| G5 骨架与像素 | 九种占格 × 六态至少 54 组，不只看静止截帧。逐组查极限姿态、真实受击→恢复、断能终态；静止/整像素平移/亚像素输入/跨量化角分别采连续帧。同姿态 IoU≥.90、禁区与漏缝均 0 px、逻辑描边宽 1 px。 | 人为抬井榫、插共面片、错开影子骨姿、改变 Bayer 相位、用步态推座均要检出。运动仅比较对齐后持续可见区域；合法遮挡变化不是抖动。 |
| G6 满场性能与可复现 | **硬件 GPU 的 WebGL2**；项目 Chrome 入口读取真实 renderer、Canvas 与合成加速，不接受只写启动参数。320/390/520 各 ≥3 次独立运行，每次 ≥168 个连续 rAF 间隔及对应逐帧 CPU 样本。390×844 CSS、DPR=2、4× CPU 节流，实际逻辑宽必须为 390。15 敌 + 30 弹珠 + 6–8 动态光，含阴影、底座、血槽、状态与 HUD；该档每次平均 FPS≥55（目标 60），整应用 CPU **每帧**≤4.0 ms，全场峰值 draw≤30。 | 软件渲染、390 窗里实际只渲 366 宽、缩人数/无血条、只测均值、空样本、漏 pass、挑最好一次，均不放行。零外网请求、零资源失败、零着色器/GL 错误与未捕获异常。[项目硬件 Chrome 入口](../../../.cursor/rules/testing.md) |

每次回报附 GPU/驱动与 Chrome 版本、CSS/画布/逻辑尺寸、场景/资产版本/seed/光位/相机、原图、持续时间、FPS、CPU 均值/P95/最大值/超限帧数、逐 pass 实际 draw、冷装配与热缓存数据。按目标先给阴影 8、几何 13、其余合成/状态 3 次，留 6 次整合余量；24 次是预算，不是读数。证据包应给可重放的本地入口，不依赖外网。

## 6　Owner 拍板清单

| 需要决定 | 推荐 | 另选的影响 |
|---|---|---|
| ① 是否采用 03 的 B+C 制作路线 | **采用。** B 负责有真体积和可换接头的参数件，C 用在最难的冠井、叠甲、湿褶；A/D 只做许可的局部。用同接口换件和双尺度图审挑件。 | 全 C 仍可保质但增加手工版本成本；纯 B 要独自达到相同近景门槛。两者均不能回退到旧切图挤壳。 |
| ② 4‑RT 是仅作参照，还是首轮交付后端 | **保留 RD‑8 原四路作对照，新 Pilot 按 03 迁移三路。** 对拍全部状态、深度、发光与帧耗；失败不拆旧参照、不宣称三路通过。 | 若先交付四路，最快验证工艺与棋子，但必须另定可识别的四路 profile；三路 ABI、显存/性能收益和对应验收仍未交付。 |
| ③ 首轮做哪几只、以何为扩产条件 | **三只全做，顺序 C 雷脊 → A 背瓦 → B 双唇。** 首只验证活晶、断电和换冠；两只盐礁合起来才证明同地分化。达到 G1–G6 后再扩库。 | 若只批两只，先 A+B 保留同地对照和四来源材质，主动标记尚缺有源冠井/断尾样板；只选 C 加一只则不能验“同地不同策略”，不得据此宣告三卡通过。 |

本次无需预先替 Owner 决定具体 DCC、建模工时或发布。下列数据供后续 Codex 重放设计；只有另行启动的 Pilot 才会产生网格、截图与运行读数。

## 7　复核用配方与可失败的串接检查

以下三个块都是完整 **02 单体配方**，不是 03 装配实例。A/B 的 `environment` 逐字段相同，C 的 `active_vein` 有独立现场证据槽；不能拿 B 的活贝推定 C 有可寄生宿主。材料成分、在场与通能是下一阶段要建立的场景条件，不是对当前游戏世界的实测声明。

**A · 扣箍背瓦刮食者**

~~~json
{
  "id": "pilot_reef_clasp",
  "name": "扣箍背瓦刮食者",
  "environment": {"pressure":"salt","ring":"ring_coast","patch":"pilot/coast/24 同一潮沟与库存，上唇迎浪有时干出，下唇活滤床退潮仍有水。","localStock":{"shell_lime":"01 salt_reef/remains/reef_shell：本次风暴堆积的已死漂白钙壳，各片分别占用。","sea_salt":"01 salt_reef/inorganic/reef_salt：上唇已有析晶，非承力件。","brass":"01 salt_reef/salvage/rail_strap：已出露旧箍，本试件限定未散失的黄铜铆接搭耳，按实物身份取一次。","sea_flesh":"01 salt_reef/hosts/rock_mussel：背浪面在场活贝的滤缘软组织，不取空壳。"}},
  "lineage": "local_biota",
  "strategy": "barrier",
  "organs": {"salt_glaze":{"version":"V2","stock":"shell_lime","join":"adhesion","contact":"背部钙瓦由筋胶搭在迎潮面，海盐只结在最外沿"},"anchor":{"version":"V1","stock":"brass","join":"assembly","contact":"低趾扣在原箍受压肩；搭耳靠遗留铆头闭合，没有新生铆钉。"}},
  "interaction": {"target":"none","selection":"退潮后上唇的食膜尚在、软缘却先失水。放弃追猎，留在原地以重背换取更长的刮食时间。","powerAndMotion":"摄食补釉，趾扣残箍后瓦瓣挡浪；瓦掀开才暴露软缘。","counterplay":"浪头越过后，最下面一列瓦先抬起露软缘，此时才能迫它松爪；闭壳时击背收效低。"},
  "finish": "叠瓦是真钙壳，外唇有牺牲盐层，原箍黄铜铆头靠转灯反光，全区不发光。",
  "detailRegion": "背瓦外侧的旧盐屑，不碰搭口和软缘",
  "variation": {"seed":100,"target":"salt_glaze","grainOffsetPx":0,"roughnessBias":0.01,"wearDots":1}
}
~~~

**B · 双唇滤床寄居体**

~~~json
{
  "id": "pilot_filter_lips",
  "name": "双唇滤床寄居体",
  "environment": {"pressure":"salt","ring":"ring_coast","patch":"pilot/coast/24 同一潮沟与库存，上唇迎浪有时干出，下唇活滤床退潮仍有水。","localStock":{"shell_lime":"01 salt_reef/remains/reef_shell：本次风暴堆积的已死漂白钙壳，各片分别占用。","sea_salt":"01 salt_reef/inorganic/reef_salt：上唇已有析晶，非承力件。","brass":"01 salt_reef/salvage/rail_strap：已出露旧箍，本试件限定未散失的黄铜铆接搭耳，按实物身份取一次。","sea_flesh":"01 salt_reef/hosts/rock_mussel：背浪面在场活贝的滤缘软组织，不取空壳。"}},
  "lineage": "local_biota",
  "strategy": "mutual",
  "organs": {"exchange":{"version":"V2","stock":"sea_flesh","join":"parasitism","contact":"成对软管在活滤缘内交换，属侵入式结构但净收益为互利"},"etch_sac":{"version":"V3","stock":"shell_lime","join":"adhesion","contact":"囊侧贴着待脱的旧钙壳，囊口朝污垢而不穿肉"}},
  "interaction": {"target":"living_partner","selection":"同一浅池的活壳床持续积渣。寄居者替壳主清理滤口，得到食屑与背流栖位，双方均可退出。","powerAndMotion":"壳主摄食，侧缘双腔开合；附着者的小囊只作用于待脱的旧釉与污垢。","counterplay":"壳主闭合就同时切断营养与清洁，单方强占壳床不会持续。玩家见双唇闭合就知道互助已停。"},
  "finish": "交换入口有两条向内的软皱与湿反光；旧钙壳的干壁不脉动，绝不画作发光血管。",
  "detailRegion": "双唇以外的壳纹，禁止把双唇变成单个吸盘",
  "variation": {"seed":102,"target":"etch_sac","grainOffsetPx":1,"roughnessBias":0.01,"wearDots":1}
}
~~~

**C · 雷脊瓷井折冠晶簇**

~~~json
{
  "id": "pilot_storm_well",
  "name": "雷脊瓷井折冠晶簇",
  "environment": {"pressure":"storm","ring":"ring_outer","patch":"pilot/ridge/24 外围雷脊，湿岩泄路与既存活支路都在，不假定邻雷已被吸收。","localStock":{"ceramic":"01 storm_ridge/salvage/insulator：废线缺角瓷件原位出露，半埋晶肩。","active_vein":"现场补证：同一湿岩已有活支脉，记录上游、持续净流入与未切断状态。不是 iron_quartz。"}},
  "lineage": "alpha",
  "strategy": "barrier",
  "organs": {"storm_rod":{"version":"V3","stock":"ceramic","join":"adhesion","contact":"旧绝缘板半埋在天然肩井，绝非新造的对称护肩"},"ground_tail":{"version":"V3","stock":"active_vein","join":"parasitism","contact":"外来活尾沿湿岩已有活脉裂口搭接，露出可牺牲尾片"}},
  "interaction": {"target":"none","selection":"凸脊可接收风暴能量，也最易过载。只有活脉供平时维持且雨水打通泄路的岩脊才长出折冠；干日伏冠。","powerAndMotion":"浅层活脉驱动折冠，雷暴脉冲间歇补能；尾先落、冠后展，过载则牺牲尾片。","counterplay":"干岩、断尾任一条件成立就不能竖冠。玩家在落尾后可判断接下来的展冠方向。"},
  "finish": "陶板是被包住的死物，无对称甲板或铆钉；发白冠梢不亮，只有来能时的内脉略亮。",
  "detailRegion": "冠井外侧沉积纹，避开尾触点与供能线",
  "variation": {"seed":107,"target":"storm_rod","grainOffsetPx":0,"roughnessBias":-0.02,"wearDots":2}
}
~~~

### 12 个上游例方怎样处理现场差额

这些配方均能通过 02 自身验证。表中列出从目录到现场仍需补齐的关键证据；“未列”不等于正典禁止该物质，也不授权从邻带库存挪用。

| 02 例方 | 对应 01 生境 | 总装时额外检查 |
|---|---|---|
| `tide_grazer / tide_ambusher / tide_tenant` | `salt_reef` | 礁壳、岩盐、活贝有可查键；示例现场另有玄武屑与节肢蜕壳，原目录无同名货品。自体膜和另一只活贝的滤缘分身份，三方不能复领同一片壳。 |
| `frost_cistern` | `frost_terrace` | 冰透镜可解到 ice；冻土目录列角鞘、地衣毡而非 chitin，孔内通水与旧蜕壳需现场记录。 |
| `hot_comb` | `thermal_fissure` | 玄武岩不自动得到 obsidian。旧甲片须有对应组织，背风湿壁还要有冷侧；否则温差鳍有材无功。 |
| `meadow_flag` | `coppice_meadow` | 野猪獠牙不是角鞘；必须另证实际 horn 和旧壳。警戒窗不能替代真实棘。 |
| `wind_clasp` | `wind_throat` | 01 登记片麻岩、石英砂、羽轴与根毡，并不自动供给例方 basalt/horn。三处承力裂缝不可用风速值代替。 |
| `storm_shutter` | `storm_ridge` | 缺角瓷可对接；活支路不是含铁石英。活支路、湿泄面和本窗脉冲接收是三件事。 |
| `thin_bellows` | `vented_rift` | 裂谷可在外围或中环；空穴螺壳不是 bone，须查拱骨与旧壳；抽风喉/实测反压不能由“谷底低”推出。 |
| `flux_last_bud` | `alpha_vein` | 活性需查实流，例方的死矿心须另有惰性夹层。要结算子体还须空位及五门，旧矿心不能被覆盖成新 Alpha。 |
| `dust_listeners` | `beta_dust` | `beta_shale` 可作惰性感振片；`silicon_scute` 须核实是已脱落且吻合骨板材料的部位，不能从活异种凭空扣骨。底板连续才可传来向。 |
| `ruin_echo` | `industrial_ruin` | 黄铜残饰与外来馈线不由 `mill_pawl` 的传动标签推出；活前缘须有破壁历史，在役裸钟必须另证。只发送者有源，远场的接收端没有材料缝。 |

67 项主形态候选实际用到 23 种原型；`thermal_root / turntable / diaphragm / dart / etch_sac` 没被列为这些路线的主形态，并非从 28 项目录失踪。它们可在谱系、供能和接头允许时做附属件，不能单凭该附属件通过路线检查。B 的 `etch_sac.V3` 即由主形态 `exchange.V2` 支撑。

本次文档校验以 3 张内嵌配方作正例；下表的 6 个结构负例分别喂给原 Schema，另用 3 个结构仍合法的反例检查验证边界。实例通过只说明能被合同读取，不代替未来接件与图审。

| 反例输入 | 应在哪一层拦下 |
|---|---|
| 删除 A 的 `localStock.brass` 但保留其锚；给盐材填 `assembly`；把 B 的 `interaction.target` 改为 `none` | 02 Schema 拒绝，分别是悬空库存、材料级工艺不准、互利缺活伙伴。 |
| 不改变字段结构，把 A 的黄铜来源说成“只有空孔”，或 B 的来源说成“死亡空壳” | 02 可能仍通过；世界库存与装配语义必须失败，不能生成同版。 |
| 只把 C 的 `stormFrequency` 增高而不接上游；给 `iron_quartz` 贴 `active_vein` 标签 | 读取快照、接收事件及供能账；未知不是 0，已证无外功则不能升冠/亮脉，更不能凭暴露造活核。 |
| 在 03 示例将 `render_profile.pipeline` 填成四路、把本次 L5 比例调到 .07，或给 `mechanical_join` 搭 `root_vein` | 03 Schema 拒绝；设计中通过“因为更好看”重写枚举不算对齐。 |
| 将父件指向自身、丢失 socket、把 390 宽配到 48 px 格、把无轮廓贴片偷偷画成井壁 | 可能通过字段验证，仍须图引用/几何/遮挡验收拒绝。 |

**交付边界。** 本文件完成六个输入的对齐、三张制作卡、重构顺序与 Owner 决策单。制作卡不是可加载资产；本轮不包含改动原件、实施 Pilot、跑 Chrome 压测或宣告美术验收通过。
