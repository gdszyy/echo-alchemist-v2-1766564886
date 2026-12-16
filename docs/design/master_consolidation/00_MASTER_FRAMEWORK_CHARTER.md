# 00　回声炼金师总框架宪章

**本卷是总框架与跨模块契约所有权卷。** `master_consolidation/00_MASTER_FRAMEWORK_CHARTER.md` 裁定谁产生世界、战斗、资产和账户事实，以及它们怎样跨阶段传递。`concept_bible/00_expert_methodology_and_ac_charter.md` 是**方法论与验收判据卷**，持有 **AC-01～AC-18 与 §2 R-15 物理数值 SSOT**。两卷互不废止。概念项目 **M2A–M6** 的交付验收仍走后者，工程 M0–M4 不重编号也不代签概念里程碑。[方法卷 §2–§3](../concept_bible/00_expert_methodology_and_ac_charter.md#L414) · [概念里程碑](../concept_bible/00_expert_methodology_and_ac_charter.md#L634)

**2026-12-11，Group 1 总装设计交付，非实现或发布签字。** 目标体验是玩家推着同一辆车穿过会变化的岛屿，利用当地产物炼弹、迎战，再从所做的选择看到生态与下一世的变化。地标决定是否遇见阿刻，工坊决定能造什么，弹药配方决定实际打出什么。任一项都不能由镜头、弹窗或回合数代写。[冲突与缺口](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md) · [工程路线图](02_UNIFIED_IMPLEMENTATION_ROADMAP.md)

**权威按问题划分。** 用户原话和后续拍板定目标。世界正典与战役 04–06 定设定，行军锁定案及桌游 §0、§6/7/9/10 定世界驱动规则；战役 01/02 只继承人物、事件和剧情因果，不继承固定排期。概念卷定物理量与验收方法，1A–5A 是已决定的修订。工作树源码说明今天实际会发生什么，不推翻目标；RD/SS 的 PASS 只证明对应样机。桌游纸面数值和旧发行记录不证明当前实机或线上状态。[项目裁决](oa/project.md#L13) · [世界正典](../../world_lore_canon.md) · [行军锁定案](../world-march/06_locked_decisions_and_phase1_roadmap.md) · [桌游基线](../../../scratch/tabletop_playthrough_polish_20261210.md#L14)

## 一　正典与 World-Sim 底盘

- **一座岛、两种时间。** 战役使用 60×60 格、每格约 1 km × 1 km、18 行/格，中心 (30,30)。地幔、气候、晶石、生物先更新，行军再读所在格。少于三行推进 1–2 行，清场赶路可推进 4–6 行，多次清场才过格，六列侧翼可出敌。回合只是战斗节拍；百层是挑战量，不是头目召唤表。真死让同一世界跨越 70–150 年，板块、遗址、居民和口述记忆各有后果。暂停只续同一轨迹，不能重抽。第 0 年原厂母图与晚复种模拟时钟的零点不同。[行军合同](../world-march/06_locked_decisions_and_phase1_roadmap.md#L22) · [运行常量](../../../src/world_sim/campaign/constants.js#L4)
- **地层不是人口世代。** L4 前晶纪遗存、L3 晶冕纪旧文明、L2 灾变与早期复种沉积、L1 晚复种时代。永恒时代是后人对核心设施/权限门的称谓。主角失声，24 岁觉醒，接续生存记忆而非完整首席人格。五锚初遇次序为卡斯帕、维斯帕、玛尔塔、薇拉、库斯托斯；他们不是五个永远记得你的商人。Lira（回音）是辅助人格与代译，不占锚点。亲历、误读、口述与考古实证各自保存来源。[世界轨](tracks/01_world_canon_story_sim_alignment.md#L16)
- **物理先于画面。** 基岩先有高程、坡度和盆地，Alpha 才沿断裂深根、渗出、包覆。活网没有中央意识；失供先休眠，再不可逆矿化为 Beta。六种功能相为 collector、conduit、reservoir、frontier、generic、dormant，休眠仍是 Alpha，不计活网。Beta 安静、无自发光、无扩张。外来 Alpha 在邻接开口沉积不是原矿复活。矿胚可安全加工，钉板受控极化、碰撞释能、退极化回收；游戏发射与极化是不同能量账，数值只引用 R-15。[晶石物理](../campaign/04_crystal_physics_and_island_canon.md) · [原话锁定的底盘](../../../scratch/tabletop_playthrough_polish_20261210.md#L18)
- **四主体环与一个支线。** 外围是供给和获取三件装置部件的起点；Alpha 圈是汲能井/输能脉与探测风险；Beta 内层含隔离城邦、适应副城与独立硅碳部落；核心是小镇尺度的旧科研中枢，绝对地质锚定。海边检疫孤礁另入图，不是必经第五幕。17 个 Boss 生态位含 15 主线和 2 插曲（海岸、围城），不以 R 编排。事件记录地标、实体、见证人和世代。阿刻只认合法核心相遇及真实击杀；A 断环、B 封门限流、C 重写协议，C 需五锚证据及回音觉醒，主角终局仍失声。[空间首领对照](../campaign/06_ring_progression_bosses_and_emergent_campaign.md#L321)
- **原厂守恒按 UID 集合验，不按数头验。** 钉板 5、熔炉 4、分馏仪 3、铁砧 3、炼金台 4、试车台 4、地幔井 7、中继塔 12、完整个人实验舱 6，共 48。六种设施状态与出厂/使用/损坏/改造四种外观正交。挖掘、迁移、修复、升级保留原件身份，玩家续造另记 player_legacy，天然遗址不给升级件。每世初始为可用基础钉板与缺催化胆的冷炉壳；外圈三精英依次给晶胆、分选轮、压模。已知图纸可本地建造，拾荒维修成本应低于从零建造。重型工坊留在原地，不随车传送。[设施与跨世](tracks/01_world_canon_story_sim_alignment.md#L40)
- **生活与敌人须有来源。** 4+1 指晶化岩体、活体畸变、封闭核心的旧纪机壳、被外来 Alpha 串频的城邦机械构装，另加独立演化的硅碳共生种。Beta 部落不等于畸变人，内环零热兵器，受击不推离逻辑格，元素软抗 ≥0.65×。住户要交代水、粮、燃料、工具、废物流与劳损；184 人边镇、1,450 人城邦是生计样本而非生成常数。干旱应真的减少粮仓、断路应改变货源，无见证者不能产生署名传说。[社会生态](../concept_bible/05_society_ecology_daily_life_and_characters.md) · [生态与传说](../campaign/05_dynamic_world_sim_and_legend_ecology.md)
- **四圈五摊共用交易接口，不共用一个人。** 外围维斯帕采用 p05 中年女性行会领队锚，背架与帆布秤台可辨；Alpha 边界小队用低矿车、挡板、测振罐；Beta 城邦钟匠用三钟架和卡尺，部落使节用低石槽、骨冠和晶鼓；核心为权限控制的嵌地配给机偶。除维斯帕外人名作原型工作名。负重、接地、开合与收摊各有四态，去姓名去色仍可辨。沿海渡口可另做，不凑五摊。城镇本地供应与商队跨城交换分开；无安全通路不能因存活城数 ≥2 就送货。[多行商比稿](tracks/02_visual_3d_pixel_pipeline_ui_alignment.md#L84)

## 二　同一辆车的四个阶段

| 阶段 | 玩家看到并能做什么 | 必须从上一阶段留下什么 |
|---|---|---|
| 行军 | 高俯角正交，路线穿过同岛连续地表，停在有通行条件的格上 | 会话、坐标、朝向、车 ID、天气、地标、车上库存 |
| 停靠／工坊 st01 | 镜头靠向车尾；三仪占屏 60%–75%，见投料/鼓风/落锤，车外远景来自停车格 | 停车地点、风向与季节不变；席位来自实体设施；重件另驮或固定。P-7 只露输入、窄窗、闭盖、曲柄、出料，不把钉盘当外壳 |
| 研磨 gathering | 同一 BP-01 箱体推进至垂直正交腔内操作，钉、球、槽遵循二维物理 | 实际胚珠、落槽、同化、结果入库；画面不生成另一枚弹，不另算命中 |
| 战斗／收车 | 车头展开，炮口、六列、两壁、防线与三段瞄准取真实几何；清场回到原车继续行军 | 刚炼出的配方能发射，受击/掉落/地形/首领仅结算一次，收车不重置世界 |

**RD-1 是唯一 WebGL2 世界渲染内核格式基准，RD-8 是行军/战斗能力来源。** 使用 3×RGBA8 MRT 加独立 DEPTH_COMPONENT24。RT0 存 Albedo RGB 与发光遮罩，RT1 存八面体法线 XY、粗糙度、金属度，RT2 存投影深度、归一化高度、AO、材质 ID。真实遮挡读硬件深度，不把 RT2.r 当输入精灵的公制深度。RD-8 的第四彩色附件不是该内核；显式转换材质/遮罩布局与发光颜色，不可删一张纹理了事。Path B 为铰接网格，Path C 为同光照/同深度的法线深度精灵或壳。旧 SS 的“路线 C”不是这个 Path C。[RD-1 实际附件](../../../scratch/rd_pbr_pixel/rd1_engine_lab/pbr_pixel_engine.js#L1305) · [RD-8 实际附件](../../../scratch/rd_pbr_pixel/rd8_unified_combat_slice/engine/unified_pbr_pixel_engine.js#L2743)

世界层宽 320/390/520，默认 390、最近邻、相机与阴影贴 texel；高清 DOM/SVG/HUD 不降到世界分辨率。3A 管单轨暗黑工匠版画成品外观，不把旧 art-bitmap 开关当 WebGL 后端；正式入口当前仍取 Canvas 2D。材质的光能必须有来源。Beta 岩脉随坡向沿母岩裂隙半埋，遮挡、接触阴影与裂纹连续；四种状态的矿物自发光及自产灯均为零。受益方出现护盾反馈，岩石本身不是灯。章 01 的同帧验证不过，不得用单体效果图顶替。[视觉轨完整接口](tracks/02_visual_3d_pixel_pipeline_ui_alignment.md#L122)

## 三　从炼弹、战斗到下一世

| 循环 | 锁定行为与边界 |
|---|---|
| 标准局与战役 | 保留 standard_20f 既有玩法作为隔离回归；普通局调优不拿教程替验。campaign_100f 使用同岛世界、地标与跨世账户，不从标准关卡表、结算按钮或 RD 演示 HP 推导事实。主角守屏障防线，不引入 RD-8 的玩家 100 HP。 |
| 抽取与整备 | 遗物解锁弹珠池，低概率未解锁珠须有真实机会；分馏机按批次出珠再过水车、钉盘，直通密道也是物理路径。三工位为分馏研磨、热压融合、符文打造。行商到访才有第四选项，可退出续选；不可逆工位操作须明确承诺点。直接开战的收益留本局。无备用弹不诱导误融主力。 |
| 物理与弹匣 | 三发在装、库存优先拆副弹，未选新弹与换下旧弹有去处；入库、投料、确认、刷新逐 ID 对账，满库展示将被处置的具体弹并允许选择/取消，不默认截尾。融合只拆合规普通属性；特殊形态不得作为可拆料。标准盘与研磨盘不是同一配置。12 槽中段六零，外翼常态上限 ×3（Fever 附加另计）；倾斜有界，跳过演出步进同一物理。 |
| 50 层与精炼 | 九普通属性依次跨 10/20/35/50，层成本 1/2/3/5，总计 150 注入点；峰值保阶与可消费游离层分开。浓缩专精先扣溢层，得专属词条；取消符文属性共鸣，不删除所有含“共鸣”的机制。超凡只从分馏与弹珠包出，不用概率淬火或首炼券承诺。入口是弹药库内的精炼专精。 |
| 飞行与状态 | 巡回子剑能空场回鞘再索敌。散射每层给副弹 20% 满伤，两层当前实发一枚 40% 副弹，目标左右各发一枚 20% 副弹且不多画。5 层凑一枚，16 层为主弹＋3 满副弹＋1 枚 20%，不设旧 16 枚截断。毒每 5 层按斐波那契计本金，50 层为 715，衰减伤害数值而非减层。激光/超载/回响各 0 或 1；激光折射读反弹，连射为持续照射。无望弹清除，可达长弹道加速，低绝对伤不误触大伤慢镜。图鉴、试射和实战读同一配方。 |
| 工位成长 | 分馏、钉板、炉、砧的机械部件各有上限、物料/符文条件与设施状态。成型安全收锤与显式超锻分开；战役每世首次 Fever 6、第二次 8、其后 10，标准基准 10。零槽不需连续，持久/临时各 +1；未遇赔率变异不是加值条件。冷渣回捞原属性而不印碎片。已获得专精、技能、遗物、概率偏置必须逐消费端可测。 |
| 局内与局外 | 局内实体碎片、财物、未注入晶萃真死清零。高能核、晶源、Boss 出随身晶萃（上限 40）；活野节点/受损塔/完好塔按 70/85/100% 刻录，指定外塔首刻上限 12。认知门来自真死后觉醒或同世实证，载体门来自实际调谐。只有双门开才可见且可消费局外成长。账本收入来自成功刻录，不是开菜单的奖励。REQ-247 仅免旧版本迁移；同岛暂停续局保当局，真死按规则保已刻录成长。另开独立世界不覆盖原岛，未授权清除账户或跨岛发放。 |
| Alpha 网络 | 每会话锁 A_ref，活跃格 A_now 不含休眠，AlphaNetworkFactor = clamp(A_now/A_ref, 0, 1.45)。A1 为实体档案，A2 在 ≥20% 全效、0–20% 之间半效、零信号失谐；15 项 B 均按实时因子作用于实际消费者，0 时不得有额外珠、伤害、SP 或概率偏置。超频须付生态压力代价。25 个条目含 1 个不可购买协议位；不把注册条目数报成有效天赋数。 |

代码位置与反例见[玩法轨](tracks/03_gameplay_economy_runtime_alignment.md#L28)。PWA、音频、无障碍、图鉴、页面布局和历史制作需求同样是交付内容，见下表逐号落点；没有被核心循环的篇幅排除。

## 四　跨模块接口与命名红线

| 唯一写方 → 读方 | 数据与提交时机 | 失败时应观察到什么 |
|---|---|---|
| World-Sim → 行军／渲染／剧情 | 模拟步结束发布同一 seed、eraIndex、microTick、gx/gy、ringId、terrain/climate/crystal/ecology/site、fogState。中观按六权重和为 1、实际 °C、八邻接、独立 waterMask 补连续表面/生活痕迹；不自造河网。 | 重复绘帧/开地图不改引擎、相位、防抖计数、天气、价格；换种子/跨世重算有据。 |
| 行军 → 战斗 → 世界 | EnterCellContract 带合法生态实体、设施与环境；ExitCellContract 带击杀/断脉/通行结果。建议收据键用会话、世代、事件 ID，载明实体与地标。 | 同一退出重放不重掉晶萃；错误地标的同名 Boss 不结局，已失供的节点不能收第二次收益。 |
| 世界／遗迹 → 知识／ECA／商人 | 每条觉醒、目击、口述、调谐绑定来源世代、地标与见证者。交易绑定 merchantId、settlementId、ringId、货源、端点、安全路径与关闭原因。 | 未实证不剧透、未调谐不放行；城毁、密道封锁或迁徙即时改路；没有维斯帕仍可本地换货，不能伪造其证词。 |
| 实体设施／账户 → 工坊／商店 | 工位先查 UID、状态、位置、档位；命令带输入库存、载体和交易 ID；账户、随身扣款、恢复点共同认同一提交结果。 | 刻录中断只会全成或全不成；跨窗口或读同一检查点不能二次兑付。设施修复与跨世沿用 UID 而非再刷一件。 |
| 二维物理／配方 → 3D 世界与高清 HUD | 同一炮口、接触面、弹道段、HP/屏障、slot/弹 ID、状态相位、命中点；视口变换与输入共用；表现只读，DOM 不推进战斗。 | 横竖屏、切 B/C、降档、打开详情、动画快进不改变命中/落槽/库存。每一帧的血量数字可追到一名敌人。 |
| 保存层 → 全部消费者 | 保存当代世界、会话 RNG、模拟引擎 RNG、行军 RNG 各自状态/游标、账本收据及世代。真死先结算一次，再推进年份、设施、记忆与落位。 | 连续玩与暂停续玩未来 N 步一致；同一真死不再推进一世，已决定的结局与世界后果可回读。 |

| 名称 | 唯一含义 | 禁止混用 |
|---|---|---|
| 符文 T0–T4 / E0–E4（Era） / D1–D3（Doctrine） | 符文锻阶 / 纯本地、拾荒混装、城邦工坊、硅碳共生、晶冕原厂 / 画面三条铁律 | 不改工程测试 T1/T3、AC 编号、地层 L1–L4、工艺档 L/M/H 或五档实珠 G1–G5 |
| 晶石态／功能相／物种 | 持久物质 / 世界投影 / 宿主谱系 | dormant 不是 Beta；通用晶簇不是第六种敌人；在用的机械不可证明 Beta 有生命 |
| 艺术后端／画风／2A | 三附件世界 / 3A 成品风格 / 敌中景 L*30–50＋1–2 px 冷边 | 不把敌体整圈点亮；L*65–95 留珠与命中。P-7 不禁腔内玩法视图，但禁止从车外看见裸钉盘 |
| 提案／在用入口／放行 | 研究资产 / 当前工作树调用 / 有对象、有证据的验收 | 不以沙盒 FPS、静态检查、设计终审或单张图代签生产；Group 2 不由 Group 1 代审 |

## 五　REQ-001..REQ-288 归属索引总表

每行左栏可回到冻结原话；同一条里的并列条件仍以原文为准。中栏对应[路线图](02_UNIFIED_IMPLEMENTATION_ROADMAP.md)的责任包，右栏说明如何交付、如何反证或哪一部分已被后来的用户要求替代。**默认状态为已收编、未签业务验收**，不是 288 项实现通过。标“局部替代”的行仅废止点名的旧口径。原型、历史委派、上线询问按其实际对象收编，不重新派工、联网、取账户或部署。248 条直接原话、40 条历史委派分列，后者并非 40 份已交成品。[冻结原话台账](verbatim_req/REQ_LEDGER_VERBATIM.md) · [四轨仓内证据清单](tracks/04_repo_hygiene_code_vs_docs_inventory.md)。首次[独立冷审](verbatim_req/INDEPENDENT_REQ_AUDIT.md#L20)已完成（OMITTED=0，CONFLICT=7，BLOCKED）。以下是 Group 1 返修口径，非独立复签。

### 用户直接要求 1–50

| 原话 | 冻结摘要 | 责任包 | 收编口径与验收对象 |
|---|---|---|---|
| [REQ-001](verbatim_req/REQ_LEDGER_VERBATIM.md#req-001-工程门禁-human_direct) | 用DeepSeek Swarm全面诊断线上版本不好玩的原因 | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 中文诊断须分结构、机制、体验，附版本与实玩证据；纸面走查不冒充当时线上诊断。 |
| [REQ-002](verbatim_req/REQ_LEDGER_VERBATIM.md#req-002-工程门禁-human_direct) | 诊断报告需输出中文版本 | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 向玩家或主理人交付可读的中文结论和原报告位置。 |
| [REQ-003](verbatim_req/REQ_LEDGER_VERBATIM.md#req-003-工程门禁-human_direct) | 按架构→页面流程与数值→用户体验打磨三步重做整体设计 | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 先定本卷的所有权，再交页面任务/数值表，最后按 M3 实机打磨。 |
| [REQ-004](verbatim_req/REQ_LEDGER_VERBATIM.md#req-004-工程门禁-human_direct) | 完成迭代后发布生产环境 | [M4.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4c) | 保留发布义务；只拿到部署记录和线上冒烟才可标发布，本轮不发布。 |
| [REQ-005](verbatim_req/REQ_LEDGER_VERBATIM.md#req-005-玩法数值-human_direct) | 忽略教程局，专注普通局迭代 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 普通 20F 单独走查，不以教程开局、赠送资源或战役门禁顶替。 |
| [REQ-006](verbatim_req/REQ_LEDGER_VERBATIM.md#req-006-ui-human_direct) | 优先专注移动端体验 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 小屏优先，先验 375×667 和 390×844，再扩桌面横屏。 |
| [REQ-007](verbatim_req/REQ_LEDGER_VERBATIM.md#req-007-玩法数值-human_direct) | 回合强化需与现有系统及子弹合成结合，不能简单粗暴脱节 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 清场整备的决策必须在下一轮弹药、工位或战斗中产生可见差异。 |
| [REQ-008](verbatim_req/REQ_LEDGER_VERBATIM.md#req-008-玩法数值-human_direct) | 倍率式弹珠机合成：副子弹属性打散为对应属性弹珠 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 列投入清单，普通副弹两层反弹分两颗；REQ-150 的不可拆特殊形态例外。 |
| [REQ-009](verbatim_req/REQ_LEDGER_VERBATIM.md#req-009-玩法数值-human_direct) | 标准倍率式弹珠机掉落属性弹珠与倍率窗口及天赋设计 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 专用倍率盘按真实落槽测分布，勿复制研磨盘；常态 ×0/1/2/3 与天赋分开统计。 |
| [REQ-010](verbatim_req/REQ_LEDGER_VERBATIM.md#req-010-玩法数值-human_direct) | 重做技能系统 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 以首充、首次施放、符文配方与其他模块联动验证，页面不能独立于机制。 |
| [REQ-011](verbatim_req/REQ_LEDGER_VERBATIM.md#req-011-ui-human_direct) | 重构子弹UI与合成页面交互设计 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 选主、选副、取消、合成、替换都能操作，卡片分别说明当前值和产物。 |
| [REQ-012](verbatim_req/REQ_LEDGER_VERBATIM.md#req-012-玩法数值-human_direct) | 无法再撞到敌人的子弹直接计算消除 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 可达反例 (50,220)、(4,-0.25) 无底墙折返入敌框，不能销弹；只有确定无解才可清除。 [弹道反例](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#trajectory-ruling) |
| [REQ-013](verbatim_req/REQ_LEDGER_VERBATIM.md#req-013-玩法数值-human_direct) | 可命中但重复弹很久的子弹直接加速 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 同一浅角可达样本进入长弹道加速，命中与常速同序，命中后恢复常速；向下离敌的真死弹才清除。 [弹道反例](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#trajectory-ruling) |
| [REQ-014](verbatim_req/REQ_LEDGER_VERBATIM.md#req-014-ui-human_direct) | 恢复/确认大额伤害慢动作特效触发 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 以绝对大伤和破绽触发慢镜，保留低伤反例，见 REQ-044。 |
| [REQ-015](verbatim_req/REQ_LEDGER_VERBATIM.md#req-015-玩法数值-human_direct) | 倍率弹珠台先选主副子弹并做合成演出，属性弹珠用样式区分不写中文 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 投料前确认主副身份；属性珠按形态而非汉字辨识，演出须对得上实际投入。 |
| [REQ-016](verbatim_req/REQ_LEDGER_VERBATIM.md#req-016-ui-human_direct) | 保留沉浸式UI基调并确保炮台可见 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 截取展开、选弹、开炮三帧，底部炮座与滑轨可见可点。 |
| [REQ-017](verbatim_req/REQ_LEDGER_VERBATIM.md#req-017-ui-human_direct) | 修复红框两处元素位置异常 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 仅验原会话 turn_index=15 的附件中的两个红框，同视口标定实际控件与修后位置。原附件未证，不用 HP 小数用例代替。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-017) |
| [REQ-018](verbatim_req/REQ_LEDGER_VERBATIM.md#req-018-ui-human_direct) | 血量不显示小数，最多保留一位半透明小字号小数 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 整数不带小数；非整数最多一位、半透明小一号，验证高低血量都不截。 |
| [REQ-019](verbatim_req/REQ_LEDGER_VERBATIM.md#req-019-工程门禁-human_direct) | 建立UI对抗验收标准与设计规范，每次设计完跑底线验收 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 每次设计迭代复跑移动 G1–G8 并保存越界、误触等可失败的读数。 |
| [REQ-020](verbatim_req/REQ_LEDGER_VERBATIM.md#req-020-玩法数值-human_direct) | 钉板与弹珠台引入重力感应左右倾斜操控感及3D效果 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 机台测试陀螺仪、滑条、键盘和真实落点；3D 倾台只是二维物理的表现。 |
| [REQ-021](verbatim_req/REQ_LEDGER_VERBATIM.md#req-021-玩法数值-human_direct) | 修复体感左右倾斜对弹珠影响微乎其微或未生效问题 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 同种输入比较中性与左右倾台的位移或着槽分布，角度文字变化不算生效。 |
| [REQ-022](verbatim_req/REQ_LEDGER_VERBATIM.md#req-022-ui-human_direct) | 重构盯盘侧UI，去掉历史轨迹与正态分布提示 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 研磨不向玩家显示历史轨迹/正态热图；测试用调试台与玩家 HUD 隔离。 |
| [REQ-023](verbatim_req/REQ_LEDGER_VERBATIM.md#req-023-玩法数值-human_direct) | 弹珠需有库存与子弹管理，换下后可在合成阶段投入倍率弹珠台 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 容量 18 满时先选去向或取消，旧尾弹不得被静默截断；换下弹须按 ID 在后续熔炉可选。 [满库裁决](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#vault-ruling) |
| [REQ-024](verbatim_req/REQ_LEDGER_VERBATIM.md#req-024-ui-human_direct) | 修复弹珠台在375x667竖屏上下截断并做自适应规划 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 最矮竖屏也看全出口和主按钮，超长列表仅容器内滚动。 |
| [REQ-025](verbatim_req/REQ_LEDGER_VERBATIM.md#req-025-玩法数值-human_direct) | 合成应优先从库存选子弹，底部倍率多孔位随机且可概率升级 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 优先从库存选副弹，每次实际生成倍率组合并检验随机/天赋边界，见 REQ-050。 |
| [REQ-026](verbatim_req/REQ_LEDGER_VERBATIM.md#req-026-玩法数值-human_direct) | 三选一选弹珠需通过遗物解锁池与极小概率未解锁抽取+完整抽奖演出 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 遗物改变出货池；未解锁奇迹珠低概率、有真实出舱记录及庆祝，不按画面假抽。 |
| [REQ-027](verbatim_req/REQ_LEDGER_VERBATIM.md#req-027-ui-human_direct) | 盯盘选3颗投入后，练成子弹需带左下角介绍与实战预演张力演出 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 选三颗、投完、左下介绍、实际试射到装填，用本次成品，不切换示例弹。 |
| [REQ-028](verbatim_req/REQ_LEDGER_VERBATIM.md#req-028-3d像素视觉-human_direct) | 弹珠与子弹形态需按属性视觉叠加：红伤/紫穿透/粉反弹/黄闪电/堆叠散射/毒描边/回响虚影/激光渐变 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 同配方核红裂纹、紫穿透、粉反弹、黄电、冰火、堆叠散射、毒边、回响与激光；形态优先级见正文。 |
| [REQ-029](verbatim_req/REQ_LEDGER_VERBATIM.md#req-029-玩法数值-human_direct) | 演出必须是基于概率学的纯物理过程而非假动画 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 正放、跳过使用同次物理事件；批量种子统计出口而非验证预制动画。 |
| [REQ-030](verbatim_req/REQ_LEDGER_VERBATIM.md#req-030-ui-human_direct) | 打磨新增演出质量，去掉研磨阶段'瞄准xx'按钮 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 去“瞄准xx”；分别看出舱、出槽、蜕变，不能为去按钮跳过反馈。 |
| [REQ-031](verbatim_req/REQ_LEDGER_VERBATIM.md#req-031-玩法数值-human_direct) | 修复连射槽总刷新在左下角及钉盘商店永远灰色Bug | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 多局检查连射槽不只在左下；钉盘可买。旧独立商店按钮局部 SUPERSEDED_BY_USER → REQ-108、115。 |
| [REQ-032](verbatim_req/REQ_LEDGER_VERBATIM.md#req-032-玩法数值-human_direct) | 收窄倾斜可用幅度，避免对弹珠影响过大 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 中性、极左、极右比较，既有可见操纵差异又不能持续淌边取大奖。 |
| [REQ-033](verbatim_req/REQ_LEDGER_VERBATIM.md#req-033-3d像素视觉-human_direct) | 回响弹珠在钉盘上需有明显样式区分 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 只看钉盘运动即可辨回响，不能仅在卡面画残影。 |
| [REQ-034](verbatim_req/REQ_LEDGER_VERBATIM.md#req-034-ui-human_direct) | 重设计子弹替换卡片并修复UI顶部留白问题 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 实际换弹卡在小屏完整呈现，验页顶残留工具栏占位。 |
| [REQ-035](verbatim_req/REQ_LEDGER_VERBATIM.md#req-035-ui-human_direct) | 合成子弹需有属性球合入、形态升级及新旧属性对比板演出 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 拍下原弹、属性球入弹、变形及前后数值对照，数值来自同一交易。 |
| [REQ-036](verbatim_req/REQ_LEDGER_VERBATIM.md#req-036-ui-human_direct) | 伤害飘字去掉'XX伤害-1'文本，改用对应颜色标识 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 普通直击、二次伤害与地面持续伤害（含电网、焦土）的数值只显示对应颜色的 `-N`；状态不与数字拼成一条。 [伤害与提示](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#damage-ruling) |
| [REQ-037](verbatim_req/REQ_LEDGER_VERBATIM.md#req-037-工程门禁-human_direct) | 沉淀梳理并重新索引作为新基线，归档旧文档并更新说明与设计文档 | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 活跃入口、合同、验证器与归档引用一起核对；不移动正在写的材料。 |
| [REQ-038](verbatim_req/REQ_LEDGER_VERBATIM.md#req-038-玩法数值-human_direct) | 调整抽奖概率为大量普通弹珠、少量弹性与极少特殊弹珠，恢复碰钉同化概率 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 分开统计普通/弹性/特殊与稀有度的入舱组成、真实出货分布，另验碰钉同化概率及成品。V16.6 的 R1 入舱稀有数断言尚有反例。 [入舱与出货](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#rarity-ruling) |
| [REQ-039](verbatim_req/REQ_LEDGER_VERBATIM.md#req-039-玩法数值-human_direct) | 子弹试射演出必须复用战斗真实发射机制与样式 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 试射与实战复用配方、发射、反弹与弹体；同输入比对出生点和命中目标。 |
| [REQ-040](verbatim_req/REQ_LEDGER_VERBATIM.md#req-040-玩法数值-human_direct) | 倍率弹珠台倾斜仅在部分下落时间生效或加两侧挡板防淌边刷大奖 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 对最大手倾做防淌边反例，限定生效时窗或用挡板，拿倍率分布验证。 |
| [REQ-041](verbatim_req/REQ_LEDGER_VERBATIM.md#req-041-玩法数值-human_direct) | 连射属性定义修正为连射次数减1 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 基础一发计额外连射 0；普通弹总发数=1+额外次数。额外两次实发三次；持续激光只出一道，不把 tick 当发数。 [显示合同](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#lcd-presentation) |
| [REQ-042](verbatim_req/REQ_LEDGER_VERBATIM.md#req-042-玩法数值-human_direct) | 压低初期钉盘属性并开Swarm平衡数值防爆炸 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 普通局低初始属性下跑高阶曲线，对比正常/极端全融策略，保留设计与数值审阅。 |
| [REQ-043](verbatim_req/REQ_LEDGER_VERBATIM.md#req-043-玩法数值-human_direct) | 激光弹珠连射改为持续照射高频伤害 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 激光连射复用照射命中节拍，不按普通三次独立发弹计时。 |
| [REQ-044](verbatim_req/REQ_LEDGER_VERBATIM.md#req-044-ui-human_direct) | 伤害慢动作特效设置下限，低血量扣1-2血不触发 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 1–2 点残血的普通命中不触发大伤慢镜，达到双门槛才触发。 |
| [REQ-045](verbatim_req/REQ_LEDGER_VERBATIM.md#req-045-玩法数值-human_direct) | 建立属性来源概率漏斗与渐进式功能披露教学，晚点解锁激光爆炸等机制 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 列抽珠→碰钉同化→符文入钉→融合损耗概率；首次材料到手才教学，激光/爆炸晚揭示。 |
| [REQ-046](verbatim_req/REQ_LEDGER_VERBATIM.md#req-046-ui-human_direct) | 修复抽弹珠按钮等处不符合WCAG 2.1 AAA对比度标准的问题 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 验抽珠及其他按钮实际渲染文字和各态对比度，按字号用 AAA 7:1 或 4.5:1。 |
| [REQ-047](verbatim_req/REQ_LEDGER_VERBATIM.md#req-047-ui-human_direct) | 重构子弹卡片：按伤害连射/弹道/多属性/特殊形态分维度星级评分与色块分布，让人一眼看懂 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 火力/弹道/元素三维评分，特殊形态另标；两颗混合弹不读长文也能比较强弱。 |
| [REQ-048](verbatim_req/REQ_LEDGER_VERBATIM.md#req-048-玩法数值-human_direct) | 合成接口进入后未合成的两个新子弹需保留进库存，不能消失 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 研磨直入合成，两个未选新弹必须有按 ID 可回读的去向；满库先由玩家选择，不得靠挤走旧弹来“保新”。 [满库裁决](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#vault-ruling) |
| [REQ-049](verbatim_req/REQ_LEDGER_VERBATIM.md#req-049-ui-human_direct) | 研磨预览页改为底部3卡片水平切换+大号明显'进入下一步'按钮 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 底部三卡可横滑或点击切换，选中弹与试射对应，下一步始终可达。 |
| [REQ-050](verbatim_req/REQ_LEDGER_VERBATIM.md#req-050-玩法数值-human_direct) | 合成弹珠台中间5-6格设为0，边缘改为1-2及天赋加持才高概率出的3（取消4） | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 中段 5–6 零取六；外翼基础 1/2、天赋增大 3 概率，常态不出 4；独立核 Fever 加槽。 |

### 用户直接要求 51–100

| 原话 | 冻结摘要 | 责任包 | 收编口径与验收对象 |
|---|---|---|---|
| [REQ-051](verbatim_req/REQ_LEDGER_VERBATIM.md#req-051-玩法数值-human_direct) | 设计属性回收/精炼机制解决属性爆炸（含风/剑精炼、1点不可拆分、白板保底1点伤害） | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 保留白板 1 点、1 点不拆；用精炼生成超凡的部分 SUPERSEDED_BY_USER → REQ-170、171。 |
| [REQ-052](verbatim_req/REQ_LEDGER_VERBATIM.md#req-052-玩法数值-human_direct) | 弹珠抽奖改为多层漏斗物理筛选（摇10个→12格水车6通6封→50%钉盘） | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 十珠出齐→十二格六通六封→约半数钉盘筛选；用多种子核漏斗各段损失/直通。 |
| [REQ-053](verbatim_req/REQ_LEDGER_VERBATIM.md#req-053-ui-human_direct) | 优化图鉴伤害统计、符文图鉴呈现与技能特效 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 图鉴对照实战伤害归因、符文组合和技能特效，每项可从条目进入演示。 |
| [REQ-054](verbatim_req/REQ_LEDGER_VERBATIM.md#req-054-玩法数值-human_direct) | 技能系统改为初始无全技能、首轮充能满给1个削弱版额外充能技能，并规划升级解锁与默认炼金合成体系 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 不一次给全技能，首充先给弱额外充能；默认符文炼金合技，后续资源与技能升级逐步解锁。 |
| [REQ-055](verbatim_req/REQ_LEDGER_VERBATIM.md#req-055-ui-human_direct) | 优化弹珠合成动画：无结果不播动画、属性球逐个播报环绕合入、新弹珠上移对比属性板 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 无有效结果不播升级；逐颗环绕、合入、主弹上移，再比较实际改变量。 |
| [REQ-056](verbatim_req/REQ_LEDGER_VERBATIM.md#req-056-玩法数值-human_direct) | 用DS Swarm头脑风暴属性精炼方案 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 接收精炼方案比较；概率超凡路线局部 SUPERSEDED_BY_USER → REQ-170、171。 |
| [REQ-057](verbatim_req/REQ_LEDGER_VERBATIM.md#req-057-玩法数值-human_direct) | 疾风与飞剑精炼从3弹射10%成功率起步至12弹射100%；吸附减速后怪放回格子；棱镜/散射/元素设计超凡形态 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 3→12 弹射/10%→100% 出超凡局部 SUPERSEDED_BY_USER → REQ-170；保留疾风、飞剑、棱镜与元素形态验证，吸附不改逻辑格。 |
| [REQ-058](verbatim_req/REQ_LEDGER_VERBATIM.md#req-058-3d像素视觉-human_direct) | 修复子弹样式与元素属性不符（如紫色穿透子弹实为纯反弹且不是球形） | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 单反弹为球、穿透为尖形；以实际配方反查颜色与轮廓，拒绝把纯反弹画成紫箭。 |
| [REQ-059](verbatim_req/REQ_LEDGER_VERBATIM.md#req-059-玩法数值-human_direct) | 调整试射出货位置至实际出口，去掉试射靶子显示'+1'回血误导 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 试射必须从真实炮口出货，靶受击只反馈伤害，不出现“+1”假治疗。 |
| [REQ-060](verbatim_req/REQ_LEDGER_VERBATIM.md#req-060-ui-human_direct) | 研磨结束选子弹支持点击查看详情且不与选择冲突；定义1-5星阈值，灰色描边，穿透/散射评分高于反弹，心形改水平进度条，战斗底部面板可点开详情 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 查看与选中分离；四维详情、1–5 星与权重可解释，穿透/散射重于反弹，生命用水平条。 |
| [REQ-061](verbatim_req/REQ_LEDGER_VERBATIM.md#req-061-玩法数值-human_direct) | 超凡形态按需解锁，未达条件不展示区域只显示'？？？'+概率 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 无条件不展示，达条件显示未知与适当的出货概率；精炼处不承诺已被取代的超凡产出。 |
| [REQ-062](verbatim_req/REQ_LEDGER_VERBATIM.md#req-062-ui-human_direct) | 缩小并统一子弹卡片格式与信息布局，去掉廉价刺眼换色边框做好注意力管理 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 统一卡片槽位、宽高与焦点，弱化边框而不减属性辨识。 |
| [REQ-063](verbatim_req/REQ_LEDGER_VERBATIM.md#req-063-ui-human_direct) | 子弹合成元素逐个3D镜头感慢动作微晃展示；抽弹珠高稀有度慢动作放金光 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 合入逐颗有镜头停顿；高稀有在发生的筛选段慢镜，保持物理结果不变。 |
| [REQ-064](verbatim_req/REQ_LEDGER_VERBATIM.md#req-064-ui-human_direct) | 重新评估并设计整体音效系统 | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | 用同一段工坊/战斗事件的声音前后对照，验证覆盖、层次与重复疲劳。 |
| [REQ-065](verbatim_req/REQ_LEDGER_VERBATIM.md#req-065-ui-human_direct) | 背景音乐编曲音色与UI质感统一为像素暗黑炼金风格，调研暗黑炼金音效方案 | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | BGM 与机械/环节音以暗黑炼金材质统一，画面依最新 3A；分开验听感和可辨性。 |
| [REQ-066](verbatim_req/REQ_LEDGER_VERBATIM.md#req-066-世界观-human_direct) | 将'游艺厅筛选机'等命名改为符合游戏叙事的名称 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | UI、图鉴及引导用分馏仪等世界内名称，不让游艺厅术语成为物件名。 |
| [REQ-067](verbatim_req/REQ_LEDGER_VERBATIM.md#req-067-玩法数值-human_direct) | 第一波抽奖按六合彩摇球逻辑只出十个且出齐再放行 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 40 为历史球舱容量而非本轮抽出数；十个真实出舱后才进下一段。 |
| [REQ-068](verbatim_req/REQ_LEDGER_VERBATIM.md#req-068-ui-human_direct) | 图鉴用ICON插画+数量替代文字说明，具体说明收入图鉴 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 表层为物件插图＋ICON 数量，解释可从同一图鉴条目展开。 |
| [REQ-069](verbatim_req/REQ_LEDGER_VERBATIM.md#req-069-工程门禁-human_direct) | 选定音效方案C | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | 以方案 C 为音频基线，验证真实播放与切换，不以文件名或 MIDI 存在代替试听。 |
| [REQ-070](verbatim_req/REQ_LEDGER_VERBATIM.md#req-070-工程门禁-human_direct) | 用Swarm跑通Suno生音频拆MIDI并程序化模拟API提效音乐创作 | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | 绑定当轮已登录 Suno 网页生成→音频/分轨→MIDI 下载，以及后续程序化提效的实际回执；制作规范不证明跑通，历史操作缺证。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-070) |
| [REQ-071](verbatim_req/REQ_LEDGER_VERBATIM.md#req-071-ui-human_direct) | 用桌面端分辨率验收查看全部UI | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 只验已登录 Suno Create 页桌面分辨率的完整控件截图；游戏桌面截图不替代，缺当轮页面证据。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-071) |
| [REQ-072](verbatim_req/REQ_LEDGER_VERBATIM.md#req-072-3d像素视觉-human_direct) | 固定弹珠掉落旋转光影，去掉纯线条感提升质感 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 旋转中外部灯位保持一致，用同球连续帧确认高光不是随贴图旋转。 |
| [REQ-073](verbatim_req/REQ_LEDGER_VERBATIM.md#req-073-ui-human_direct) | 挡板与出货等处去掉冗余文字改用Icon | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 遮挡和出货用物件与图标表达，操作目的仍可理解。 |
| [REQ-074](verbatim_req/REQ_LEDGER_VERBATIM.md#req-074-ui-human_direct) | 战斗界面弹珠面板去五角星灰边，直接放大弹珠特效展示3颗可切换，长按看标准详情 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 战斗三珠切换本体不画灰边五星；长按回到标准详情，详情评分仍保留。 |
| [REQ-075](verbatim_req/REQ_LEDGER_VERBATIM.md#req-075-ui-human_direct) | 战斗界面展示3个弹珠可切换、长按看标准面板详情并显示属性标签 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 三发能直接切换，松开长按详情不误开火；属性标签对准当前弹。 |
| [REQ-076](verbatim_req/REQ_LEDGER_VERBATIM.md#req-076-玩法数值-human_direct) | 融合炉支持选多颗弹珠融合并加保底防连续未变异 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 多副弹与确认后扣料保留；“连续未遇赔率变异”保底局部 SUPERSEDED_BY_USER → REQ-092 双 Fever。非零未变异不加值，零槽不要求连续。 [旧保底的替代范围](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#fever-ruling) |
| [REQ-077](verbatim_req/REQ_LEDGER_VERBATIM.md#req-077-玩法数值-human_direct) | 转盘环节增加小概率物理通道直达钉盘或出货口 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 用种子命中真实直通物理口，跟踪直到钉盘或出货，不用跳步动画造中奖。 |
| [REQ-078](verbatim_req/REQ_LEDGER_VERBATIM.md#req-078-3d像素视觉-human_direct) | 钉子同化颜色与新弹珠特效色重映射（如红色伤害弹珠不再同化为紫色） | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 伤害钉同化后仍红色，逐属性核对钉/珠/成品一套映射。 |
| [REQ-079](verbatim_req/REQ_LEDGER_VERBATIM.md#req-079-玩法数值-human_direct) | 找回遗物中解锁弹珠的机制 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 同种子对照有/无对应遗物的池与低概率未解锁出口。 |
| [REQ-080](verbatim_req/REQ_LEDGER_VERBATIM.md#req-080-ui-human_direct) | 连胜能量条改由底部装置承接或散溢能量被球吸收发光积攒 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 连胜能量由实体装置或球承接，每次收集与实际计数对应。 |
| [REQ-081](verbatim_req/REQ_LEDGER_VERBATIM.md#req-081-ui-human_direct) | 弹珠掉落后需有装置接住并滚入1/2/3号位显属性，钉板切换试车台丝滑衔接且炮台从弹珠模块延伸 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 接住落珠→滚入 1/2/3 位→显属性→收板伸炮台；不得凭空替换实体。 |
| [REQ-082](verbatim_req/REQ_LEDGER_VERBATIM.md#req-082-工程门禁-human_direct) | 核查Suno create人机验证阻塞问题 | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | 绑定当轮 Suno Create 页面与所称人机验证控件，现缺页面证据；不能据此判定有验证、无验证或下载受阻。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-082) |
| [REQ-083](verbatim_req/REQ_LEDGER_VERBATIM.md#req-083-工程门禁-human_direct) | 追问为何未下载MIDI格式音频 | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | 按当轮曲目将真正下载的 MIDI、对应音轨/音频和可读文件匹配；Get MIDI 说明、改后缀或另一首歌不算下载凭证。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-083) |
| [REQ-084](verbatim_req/REQ_LEDGER_VERBATIM.md#req-084-ui-human_direct) | 开Swarm先梳理每个UI页面场景的信息、目的、交互与统一质感标准再重构，防炮台被遮挡 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 逐页列玩家目的、场景、信息与可操作件，再改材质；进入战斗验证炮台不被面板盖住。 |
| [REQ-085](verbatim_req/REQ_LEDGER_VERBATIM.md#req-085-ui-human_direct) | 完整梳理UI与Icon资产，去'L1'文字标签与密密麻麻升级文本，用前端组件化思维统一规范 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 建 UI/Icon 与实际组件使用表；符文掉落去裸 L1，技能升级说明分层展开。 |
| [REQ-086](verbatim_req/REQ_LEDGER_VERBATIM.md#req-086-玩法数值-human_direct) | 符文改为碎片+元素弹珠偏向打造，采用精准timing锤击/堆叠收窄区间风险博弈升阶机制（失败全没） | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 碎片+元素偏向、缩窗抢锤保留；成型可安全收锤，只有主动超锻才承担全毁风险。 |
| [REQ-087](verbatim_req/REQ_LEDGER_VERBATIM.md#req-087-ui-human_direct) | 单独修复图鉴并补全抽弹珠等处音效 | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | 图鉴可读与抽珠可听分别验；同条其余弹种、稀有度、空位、风剑见 088/089/170。 |
| [REQ-088](verbatim_req/REQ_LEDGER_VERBATIM.md#req-088-玩法数值-human_direct) | 每种弹珠（含传奇）携带1-5层自身对应属性，恢复风弹飞剑核心特色机制 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 同类胚珠带对应层数，传奇也查；特殊形态 0/1 遵 170，风弹及巡回子剑不能丢。 |
| [REQ-089](verbatim_req/REQ_LEDGER_VERBATIM.md#req-089-3d像素视觉-human_direct) | 弹珠采用抽卡时的金属质感并分普通/稀有/史诗/传说/超凡五档，修复研磨阶段3空位美术与掉落动画 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 五档金属实珠与三个接珠槽需对照实际出珠数量，超出三颗时也交代去向。 |
| [REQ-090](verbatim_req/REQ_LEDGER_VERBATIM.md#req-090-玩法数值-human_direct) | 按100关维度调整子弹评分与精炼数值防膨胀 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 标准/百层各采初中末专精与星级分布，不能把 20F 的阈值直接乘五。 |
| [REQ-091](verbatim_req/REQ_LEDGER_VERBATIM.md#req-091-ui-human_direct) | 分馏仪出货口随弹珠接近逐渐发光 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 出口指示随实际珠距渐亮，空口不预报中奖。 |
| [REQ-092](verbatim_req/REQ_LEDGER_VERBATIM.md#req-092-玩法数值-human_direct) | 炼金熔炉保底改为持久+临时Fever值累积至10触发全槽>=1倍+来回+1加成槽 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 每次零槽持久/临时各 +1，持久跨炉、临时每步减 0.5，累计触发后全槽至少 ×1 且游标来回 +1；标准 10，战役目标 6/8/10。 [双 Fever](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#fever-ruling) |
| [REQ-093](verbatim_req/REQ_LEDGER_VERBATIM.md#req-093-ui-human_direct) | 优化合成模拟音效的织体丰富度与饱满度以接近MP3听感 | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | 合成与 MP3 音响度匹配盲听，比较织体、包络、衔接与饱满度。 |
| [REQ-094](verbatim_req/REQ_LEDGER_VERBATIM.md#req-094-3d像素视觉-human_direct) | 统一弹珠金属发光质感与高饱和多元素融合质感；扩充Swarm完善超凡子弹图鉴 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 抽奖展示与战斗复合弹统一材质/属性编码；超凡多效果在图鉴可逐项演示。 |
| [REQ-095](verbatim_req/REQ_LEDGER_VERBATIM.md#req-095-ui-human_direct) | 重构真理之书与全局UI体验：页面禁止整页竖直滚动，仅内部物品列表可滚 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 全页不竖滚，只有物品列表内部滚动，最后一项和返回都可达。 |
| [REQ-096](verbatim_req/REQ_LEDGER_VERBATIM.md#req-096-ui-human_direct) | 三选一改为分馏研磨/熔炉合成/符文打造三大炼金工坊场景（删送符文），增加背景装饰 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 三席由分馏研磨、熔炉合成、符文打造承担，不保留免费送符文替代位。 |
| [REQ-097](verbatim_req/REQ_LEDGER_VERBATIM.md#req-097-ui-human_direct) | 删顶部栏弹珠商店/借磨，商店改独立立绘到访演出并作为每回合第4选项 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 顶栏去商店与借磨，保留独立到访；“每回合”局部 SUPERSEDED_BY_USER → REQ-124、212。 |
| [REQ-098](verbatim_req/REQ_LEDGER_VERBATIM.md#req-098-ui-human_direct) | 修复敌人信息弹窗被上层面板误触及抽屉被左右黑边截断Bug | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 遮罩内点按、关闭、左右黑边和旋屏均不透点敌人、不裁抽屉。 |
| [REQ-099](verbatim_req/REQ_LEDGER_VERBATIM.md#req-099-ui-human_direct) | 炮台底部3弹珠做机械结构点击切换动画+液晶连射数+长按详情 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 一弹在膛两弹在轨；切换动画与长按详情保留。LCD 标额外连射 0/2，与普通实发总数 1/3 分列；持续激光标一道持续照射。 [显示合同](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#lcd-presentation) |
| [REQ-100](verbatim_req/REQ_LEDGER_VERBATIM.md#req-100-ui-human_direct) | 子弹详情精简为标题+星级+ICON数量标签，点击标签再弹文本气泡 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 标题/星级/ICON 数量先展示，点标签再读说明；不靠颜色猜语义。 |

### 用户直接要求 101–150

| 原话 | 冻结摘要 | 责任包 | 收编口径与验收对象 |
|---|---|---|---|
| [REQ-101](verbatim_req/REQ_LEDGER_VERBATIM.md#req-101-工程门禁-human_direct) | 开3个Swarm围绕独立演出/沉浸式UI/交互信息遍历定标全游；另开Swarm筹备科学家永生/克隆体/Alpha-Beta晶石百关剧情与关卡 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 演出、场景化 UI、信息呈现逐页对照三套规范；百关剧情由 M4.A 独立接收。 |
| [REQ-102](verbatim_req/REQ_LEDGER_VERBATIM.md#req-102-ui-human_direct) | 图鉴文字说明格式化：数值标伤害颜色、规则换行加序号、禁大段复杂文字 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 规则分行编号、数值随属性着色；测试长中文和换行避免截字。 |
| [REQ-103](verbatim_req/REQ_LEDGER_VERBATIM.md#req-103-ui-human_direct) | 图鉴演示画面加长射击距离与超凡子弹多效果轮播演示 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 图鉴演示留足路径和观察时间，带多个特殊效果的弹逐项轮播。 |
| [REQ-104](verbatim_req/REQ_LEDGER_VERBATIM.md#req-104-ui-human_direct) | 修复图鉴属性文字上下被截断致命Bug | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 复现半行截字并在实机看完整字形；修复版发布记录另走 M4.C。 |
| [REQ-105](verbatim_req/REQ_LEDGER_VERBATIM.md#req-105-剧情-human_direct) | 同步开工百关剧情与关卡（人物/场景/立绘/地形/新敌新Boss/渐进解锁/ECA陪玩NPC） | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 从剧情人物、立绘、地形、敌/Boss、递进解锁到 ECA 反应串一次真实路线。 |
| [REQ-106](verbatim_req/REQ_LEDGER_VERBATIM.md#req-106-ui-human_direct) | 用移动端视图逐页验收UI呈现并修复截断Bug | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 对原会话 turn_index=56的原附件、受影响页面逐一配移动视口和操作前后帧；缺页名/原图时不以全站静态门代验。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-106) |
| [REQ-107](verbatim_req/REQ_LEDGER_VERBATIM.md#req-107-ui-human_direct) | 商人系统点进去纯粹卖东西，移除切换弹珠/钉盘功能 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 到访后只售物，不在商页换装或管理钉盘；购买后可退出回整备。 |
| [REQ-108](verbatim_req/REQ_LEDGER_VERBATIM.md#req-108-玩法数值-human_direct) | 钉盘改在商店按关卡列表购买并移除抽卡，商店做独立场景UI | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 钉盘按当前进度与弹珠等同列出售，不再抽取；买到后能从正常入口装备。 |
| [REQ-109](verbatim_req/REQ_LEDGER_VERBATIM.md#req-109-世界观-human_direct) | 用世界观解释商人为何出现在行进路径，并拓展被晶石附身的远程活体生物与可复用战斗新机制以支撑100关 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 商队以实际通路出现；晶化活体可有来源明确的远程/预警行为，不突破内环限制。 |
| [REQ-110](verbatim_req/REQ_LEDGER_VERBATIM.md#req-110-玩法数值-human_direct) | 修复连射槽总在左下角刷新Bug，技能/连射槽默认存在，商店/遗物仅解锁回溯等强力特殊槽 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 连射/技能槽为默认，强槽靠购买/遗物；已解锁槽应在不同位置出现。 |
| [REQ-111](verbatim_req/REQ_LEDGER_VERBATIM.md#req-111-玩法数值-human_direct) | 重构技能机制（与他模块联动）及钉板模块（引入弹珠机特殊机关） | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 技能与充能/符文配方联动，钉盘机关有实际触发和收益，不能仅出现图标。 |
| [REQ-112](verbatim_req/REQ_LEDGER_VERBATIM.md#req-112-工程门禁-human_direct) | 按修Bug→UI重构→模块头脑风暴与多轮对抗验收→UI整合→全维度验收上线流程交付，剧情线独立推进 | [M4.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4c) | 分别留缺陷修正、UI 阶段、两机制独立对抗、最终视觉/功能/数值证据；不以此条重发旧版。 |
| [REQ-113](verbatim_req/REQ_LEDGER_VERBATIM.md#req-113-ui-human_direct) | 反馈再次出现UI Bug | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | turn_index=58 的原话只有“又是uibug”；追回当轮附件、页面状态和触发动作后同版复现，否则保留缺证。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-113) |
| [REQ-114](verbatim_req/REQ_LEDGER_VERBATIM.md#req-114-工程门禁-human_direct) | 修复换弹机械装置异常，并开Swarm复盘本轮多Bug根因与防复发机制 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 复现机械换弹全过程，复盘为什么之前放过，至少一条测试能在旧行为上失败。 |
| [REQ-115](verbatim_req/REQ_LEDGER_VERBATIM.md#req-115-玩法数值-human_direct) | 钉盘在商店与弹珠法术同列购买，保留符文手动同化钉盘并配合理引导 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 钉盘与其他道具同店购买；符文仍可手动拖到钉盘同化，有现场引导。 |
| [REQ-116](verbatim_req/REQ_LEDGER_VERBATIM.md#req-116-ui-human_direct) | 修复符文炼金台图鉴筛选tab过多遮挡下方列表问题 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 符文台筛选不挤没列表；最矮视口选择与返回都可达。 |
| [REQ-117](verbatim_req/REQ_LEDGER_VERBATIM.md#req-117-玩法数值-human_direct) | 符文锻造升阶概率递减（原胚20%、好区x1.5、中心连升两级perfect、不成功则同档随机、加弹珠调属性偏好S级100%） | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 测四阶递减、初档 20%、好区 ×1.5、中心双升、同档替换与 S 级偏向/成功条件；区分成型、升级和脱靶。 |
| [REQ-118](verbatim_req/REQ_LEDGER_VERBATIM.md#req-118-ui-human_direct) | 炮击增加制退后坐力动画，去掉遮挡炮台机械结构的单独UI板 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 炮体发射有后坐与复位，HUD 不在同一位置再画不透明炮板。 |
| [REQ-119](verbatim_req/REQ_LEDGER_VERBATIM.md#req-119-3d像素视觉-human_direct) | 穿透子弹改为非球形提升辨识度 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 穿透是独特尖形，实飞、静态装填与混合反弹三处可辨。 |
| [REQ-120](verbatim_req/REQ_LEDGER_VERBATIM.md#req-120-ui-human_direct) | 修复研磨后点继续导致原主子弹失踪Bug，重构炼金炉主副子弹替换交互 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 研磨直接继续、选主/副、取消、满库选择与重进均逐 ID 核原主弹、未选候选与产物；未确认不产生任何永久消耗。 [满库裁决](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#vault-ruling) |
| [REQ-121](verbatim_req/REQ_LEDGER_VERBATIM.md#req-121-ui-human_direct) | 修复超凡子弹说明与演示模拟不匹配、区域过小被遮挡及播放慢问题 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 逐枚核说明与实际模拟，放大有效展示区，调整间距/节奏，不能被页签遮住。 |
| [REQ-122](verbatim_req/REQ_LEDGER_VERBATIM.md#req-122-玩法数值-human_direct) | 移除放弃遗物选项；商店新增3方向分稀有度研磨材料包（纯净占比50%）；属性星级按指数上升；恢复飞剑自动攻击；超凡精炼门槛提至各属性三星且无保底 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 不弃遗物、三方向分稀有包、指数评分（10 穿透约 2.5 星）和子剑自动攻击保留；50%纯净、概率精炼超凡局部 SUPERSEDED_BY_USER → REQ-153、170。 |
| [REQ-123](verbatim_req/REQ_LEDGER_VERBATIM.md#req-123-ui-human_direct) | 战斗界面卡片式子弹切换右对齐并将滑轨做到卡片内 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 采用卡片式布局时右对齐且滑轨在卡内；不再叠一个挡炮的独立板。 |
| [REQ-124](verbatim_req/REQ_LEDGER_VERBATIM.md#req-124-玩法数值-human_direct) | 不要每回合都出现商人 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 有路、有货且到访才可逛摊，不按每回合报到。 |
| [REQ-125](verbatim_req/REQ_LEDGER_VERBATIM.md#req-125-工程门禁-human_direct) | Swarm模型切换为Hydrogen | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 历史机制线 Hydrogen 派发要求留原话；后续该线改 DeepSeek（142），同轮 126–128 产品约束不撤。 |
| [REQ-126](verbatim_req/REQ_LEDGER_VERBATIM.md#req-126-玩法数值-human_direct) | 取消闪电钉子，闪电仍靠冰火融合并提高多层闪电强度；去掉符文铭刻扫光改为直接拖拽显示范围 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 无直接闪电钉，冰火融合产闪电且验证叠层收益；拖符文显示范围，松手铭刻，无扫光阻塞。 |
| [REQ-127](verbatim_req/REQ_LEDGER_VERBATIM.md#req-127-玩法数值-human_direct) | 修复Boss出现后前方残余无碰撞敌人素材Bug | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | Boss 进场查之前敌人的可见 ID 与碰撞 ID，不留只画不碰的残影。 |
| [REQ-128](verbatim_req/REQ_LEDGER_VERBATIM.md#req-128-ui-human_direct) | 能量球多悬浮再汇聚并优化连射充能特效防误导 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 能量先悬浮再汇聚，区分粒子数、额外次数和本轮发射/照射；额外 +2 时不把黄球数写上 LCD。 [显示合同](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#lcd-presentation) |
| [REQ-129](verbatim_req/REQ_LEDGER_VERBATIM.md#req-129-ui-human_direct) | 测试UI极端情况，固定熔炼弹珠容器高度防按钮被顶出屏幕 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 满投入列表固定容器内部滚动，熔炼确认与取消按钮在 375×667 可达。 |
| [REQ-130](verbatim_req/REQ_LEDGER_VERBATIM.md#req-130-玩法数值-human_direct) | 针对14回合融合导致33伤害25连射属性溢出问题先脑暴治理方案 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 重放第14回合全融策略，比较33伤害/25连射与新成本收益，不能仅用封顶解释前期平衡。 |
| [REQ-131](verbatim_req/REQ_LEDGER_VERBATIM.md#req-131-玩法数值-human_direct) | 击败Boss免费赠送按回合定稀有度的稀有弹珠包三选一 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | Boss 奖励免费三选一分档包，只发一次；战役以等效挑战深度定档，不复活固定回合表。 |
| [REQ-132](verbatim_req/REQ_LEDGER_VERBATIM.md#req-132-3d像素视觉-human_direct) | Boss机制不用文字说明，改用视觉特效过程与敌人素材表现 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | Boss 前兆、动作、受击、护盾变化表达规则，无需读文字教程。 |
| [REQ-133](verbatim_req/REQ_LEDGER_VERBATIM.md#req-133-玩法数值-human_direct) | 熔炼不限制投入但按主位星级降低转换效率；Fever增加启动缓冲延迟与底部对齐0倍槽的能量条 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 不以硬限副弹数控通胀，主位星级影响转换；Fever 起效有缓冲，下方能量表对准零槽。 |
| [REQ-134](verbatim_req/REQ_LEDGER_VERBATIM.md#req-134-玩法数值-human_direct) | 符文锤炼限制最多6下并用底部6格对应显示打击次数与最终等级 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 最多六锤，逐次格位与真实锤数一致；收锤显示实际符文档。 |
| [REQ-135](verbatim_req/REQ_LEDGER_VERBATIM.md#req-135-ui-human_direct) | 优化投入UI；Boss出现配黑魂风格Boss血条；取消伤害飘字穿透等文本改受击特效；修Boss受击冒烟；评估音效优化 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 投入 UI、Boss 专属血条/受击与音色分别验，受击不用无理由冒烟；真实扣血包括电网及焦土，只出有色 `-N`，状态提示独立，不能以同一伤害事件重复飘字。 [伤害与提示](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#damage-ruling) |
| [REQ-136](verbatim_req/REQ_LEDGER_VERBATIM.md#req-136-ui-human_direct) | 三选一改为战斗蒙版+圆形炼金桌4物件沉浸式选择（非商人进场不可回退，商人可退出续选，可直接开战得碎片） | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 真实战场渐变蒙层加环形工位；开工后不任意回退，商人可返回，跳过给本局收益。 |
| [REQ-137](verbatim_req/REQ_LEDGER_VERBATIM.md#req-137-玩法数值-human_direct) | Boss每回合行动但非每回合移动，丰富Boss行为增强压迫感 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 每个 Boss 每回合有可读决策，但只有移动动作改变格位；静止回合也给实际威胁和反馈。 |
| [REQ-138](verbatim_req/REQ_LEDGER_VERBATIM.md#req-138-工程门禁-human_direct) | 按顺序落地T1-T3及剩余未完成内容 | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 追回原会话 turn_index=72所指 T1→T2→T3 原清单、顺序、余项及逐项回执；不以当前工程测试等级或符文档替代。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-138) |
| [REQ-139](verbatim_req/REQ_LEDGER_VERBATIM.md#req-139-ui-human_direct) | 圆桌去背景，桌面物件按实际逻辑外形单独绘制 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 各装置独立可点且外形符合用途；小桌摆件构图被 148 的环形空间修正，不能用一张不可交互底图。 |
| [REQ-140](verbatim_req/REQ_LEDGER_VERBATIM.md#req-140-ui-human_direct) | 调研真实音源素材替代难听的MIDI合成音效 | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | 试听真实声源与合成过渡，记录来源/授权与变体；听感不是换文件格式。 |
| [REQ-141](verbatim_req/REQ_LEDGER_VERBATIM.md#req-141-ui-human_direct) | 研磨阶段能量球取消拉丝，改为独立计算飞向目标弹珠 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 去掉珠间拉丝；每个能量球从自身位置独立趋向实际目标。 |
| [REQ-142](verbatim_req/REQ_LEDGER_VERBATIM.md#req-142-工程门禁-human_direct) | Swarm模型切换为DeepSeek | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 保留该次机制/打磨线的 DeepSeek 变更，不借历史派单重配本次 Group 2。 |
| [REQ-143](verbatim_req/REQ_LEDGER_VERBATIM.md#req-143-玩法数值-human_direct) | 开Swarm设计蒸馏台/研磨钉板/熔炼炉/符文打造四大炼金设施可强化升级系统（降档→上限→需特定资源/符文解锁机制升级） | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 四设施逐功能列初始档、上限、递增材料/指定符文，Fever、密道、锤中区和特殊槽可分别追到解锁件。 |
| [REQ-144](verbatim_req/REQ_LEDGER_VERBATIM.md#req-144-玩法数值-human_direct) | 开Swarm对每个游戏机制玩法做对抗诊断（设计逻辑、数值合理性、渐进解锁节奏、动态导演机制） | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 逐机制交初见条件、收益曲线、空窗/过载样例和导演调节前后读数，不能只有定性评价。 |
| [REQ-145](verbatim_req/REQ_LEDGER_VERBATIM.md#req-145-ui-human_direct) | 开Swarm对页面/交互/特效做对抗诊断（机制传达明确度、辨识度、世界观风格与质感） | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 逐项追踪动作→反馈→玩家可读信息；同屏材质、焦点和误触单独验。 |
| [REQ-146](verbatim_req/REQ_LEDGER_VERBATIM.md#req-146-3d像素视觉-human_direct) | 散射子弹堆叠样式需按子子弹20%伤害比例缩小两侧子子弹以提升区分度 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 当前两层实发 1 主＋1 副 40%。目标保留左右对称及每层 20% 总预算：1 主＋左/右真实副弹各 20%。发射未改前只画真实一副；卡图、炮口、出生实体 1:1。 [两层散射](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#scatter-ruling) |
| [REQ-147](verbatim_req/REQ_LEDGER_VERBATIM.md#req-147-ui-human_direct) | 因圆桌UI质感差，单开Swarm先用一个场景（3选1或战斗UI）定标沉浸式场景化美术基调 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 先以一张普通局环形工位或战斗真屏打样，经主理人认可后再推广。 |
| [REQ-148](verbatim_req/REQ_LEDGER_VERBATIM.md#req-148-ui-human_direct) | 指出圆桌透视弧度画反且三装置应为环形场景而非桌面摆件 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 透视弧度与车尾空间一致，三仪作为环形工位而非小桌面上玩具。 |
| [REQ-149](verbatim_req/REQ_LEDGER_VERBATIM.md#req-149-剧情-human_direct) | 单开对话讨论主角来历、装置剧情解锁顺序与100关剧情模式（当前无法选择100关模式） | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 由正常入口选中 100F，首世有身份、装备和分段解锁因果；不可用调试开局顶替。 |
| [REQ-150](verbatim_req/REQ_LEDGER_VERBATIM.md#req-150-玩法数值-human_direct) | 全量排查钉板编辑与商店流程阻塞Bug；禁止超载/激光符文直接同化钉子，特殊属性（飞剑/风/超载/爆炸）合成不可拆出并做平衡 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 走完整购买/钉盘编辑；禁超载、激光直接同化，飞剑/风/超载/爆炸不可拆成普通料。 |

### 用户直接要求 151–200

| 原话 | 冻结摘要 | 责任包 | 收编口径与验收对象 |
|---|---|---|---|
| [REQ-151](verbatim_req/REQ_LEDGER_VERBATIM.md#req-151-ui-human_direct) | 排查突然出现的橙色箱子Bug | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 当轮橙箱原图/触发原因缺证，另验 Boss、敌人材质、护盾及专属动作；包的入舱/出货与钉盘音画见 REQ-153，不能替橙箱销项。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-151) |
| [REQ-152](verbatim_req/REQ_LEDGER_VERBATIM.md#req-152-3d像素视觉-human_direct) | 加强Boss与敌人质感及护盾/词条视觉联想，Boss静态图可配专属动作特效 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 用专属动作和材料变化解释护盾、词条、Boss 释放；静态图配特效也须有预警。 |
| [REQ-153](verbatim_req/REQ_LEDGER_VERBATIM.md#req-153-玩法数值-human_direct) | Boss与商店弹珠包纯净比例降至30%；分馏研磨卡片按弹珠包定制素材；钉盘同步配回响音效与缩圈绽放特效；核查史诗弹珠缺失 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | Boss/商店包纯净约 30%、按包换卡、同化回响和缩圈分验；R1 冷审史诗门过、稀有实得 2<3 仍红。入舱数≠实际出货，不把 3 枚写成用户要求。 [入舱与出货](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#rarity-ruling) |
| [REQ-154](verbatim_req/REQ_LEDGER_VERBATIM.md#req-154-3d像素视觉-human_direct) | Boss与精英基座按1-4词条组合拆分并预制对应专属美术素材效果，禁止叠加无意义固定装饰 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 用 1、2、3、4 词条组合验证基座部件、材质和读数，禁止同一固定饰物通贴。 |
| [REQ-155](verbatim_req/REQ_LEDGER_VERBATIM.md#req-155-玩法数值-human_direct) | 核查弹珠素材包是否真正应用到分馏流程 | [M1.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1c) | 从买包到投入再到出货概率与卡面逐笔核对，不能只查素材存在。 |
| [REQ-156](verbatim_req/REQ_LEDGER_VERBATIM.md#req-156-3d像素视觉-human_direct) | 重做丑陋的穿透子弹外观 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 重做穿透外形并比对纯反弹、穿透和双属性；符文配置/全局材质见 157。 |
| [REQ-157](verbatim_req/REQ_LEDGER_VERBATIM.md#req-157-ui-human_direct) | 为符文配置设计自然流程引导入口并重构其极难用的交互；核查全局UI质感材质统一落地情况 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 从自然获取符文到配置再返回，少一步都不能算可用；同场景对比材质规范。 |
| [REQ-158](verbatim_req/REQ_LEDGER_VERBATIM.md#req-158-工程门禁-human_direct) | 提醒Railway已绑定Git可直接推送触发自动部署 | [M4.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4c) | 区分 Git 推送触发条件与部署完成凭证，本轮不触发 Railway。 |
| [REQ-159](verbatim_req/REQ_LEDGER_VERBATIM.md#req-159-ui-human_direct) | 反馈进去后炮台看不见的Bug | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 真实首次进入战斗即看得到炮座，查遮罩、层序与窄屏安全区。 |
| [REQ-160](verbatim_req/REQ_LEDGER_VERBATIM.md#req-160-ui-human_direct) | 追问各页面功能组件设计意图迭代调整进展 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 逐页面组件给用途、消费者及实际截图；设计稿没有进入页面不报完成。 |
| [REQ-161](verbatim_req/REQ_LEDGER_VERBATIM.md#req-161-工程门禁-human_direct) | 用Swarm分别排查处理已完成未上线及做到一半未收尾的功能 | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 分列只在本地、已有提交、已部署和只做一半的功能，有实际部署证据才销账。 |
| [REQ-162](verbatim_req/REQ_LEDGER_VERBATIM.md#req-162-ui-human_direct) | 修复首页文字与链条Icon偏移及页面窄宽留白问题 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 不同宽度复核首页文字、链条两端锚点及内容利用率；不靠窄屏截图拉伸。 |
| [REQ-163](verbatim_req/REQ_LEDGER_VERBATIM.md#req-163-工程门禁-human_direct) | 将游戏改造为支持资源预下载、热更新（带进度条）与缓存复用的PWA | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | PWA 首次预下载、增量更新进度、复访复用、失败恢复和离线重启分别取网络证据。 |
| [REQ-164](verbatim_req/REQ_LEDGER_VERBATIM.md#req-164-ui-human_direct) | 三装置改直接点击进场+3~4字3D悬浮名+描边高亮转场；去冗余按钮；背景撤掉改由下至上渐黑战斗蒙层+远处窗户商人；重做左下角碎片与开战按钮 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 按原话检查三装置点击、3–4 字悬名、高亮转场、窗外商人、渐变战场、碎片读数与开战按钮的可操作差异。 |
| [REQ-165](verbatim_req/REQ_LEDGER_VERBATIM.md#req-165-工程门禁-human_direct) | 先按意见开Swarm打磨好普通非剧情模式单页出图确认后推广全站，并行推进PWA热更新 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 普通局样板图须主理人确认才扩页；PWA 热更新下载的真实进度样例同时做，不等 M3.B；最终离线与全资源验收另走 M3.C。 [并行样例与最终离线门](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) |
| [REQ-166](verbatim_req/REQ_LEDGER_VERBATIM.md#req-166-3d像素视觉-human_direct) | 生成素材必须体现科技时代标志物、不同科技水平风格及纯本地科技打造的装置形态 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 在外环本地自造、混装与原厂遗存三张图上指出时代标志、材料来源与工艺差别。 |
| [REQ-167](verbatim_req/REQ_LEDGER_VERBATIM.md#req-167-ui-human_direct) | 修复蒙版背面战斗场景丢失、分流研磨与符文锻造角度放反、文字多余阴影及神秘行商立绘问题 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 背后仍见战斗人物，分馏和锻造方向不反，无冗余字影，商人身份符合停靠对象。 |
| [REQ-168](verbatim_req/REQ_LEDGER_VERBATIM.md#req-168-工程门禁-human_direct) | 先完成科技/文化/历史精细化世界观设定与概念手册/概念图，再回过头重置全套UI、场景、物件与弹珠素材 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 科技/文化/历史→可辩护原理→概念手册与实图→样板认可→批产，其间不跳过概念验收。 |
| [REQ-169](verbatim_req/REQ_LEDGER_VERBATIM.md#req-169-玩法数值-human_direct) | 调整属性层数与子弹大小线性增长逻辑，确保100层专精仍有显著视觉与数值区分 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 100 层设想局部 SUPERSEDED_BY_USER → REQ-171 的 50 层；高阶仍需从形态/效果辨识，不能无限线性放大。 |
| [REQ-170](verbatim_req/REQ_LEDGER_VERBATIM.md#req-170-玩法数值-human_direct) | 飞剑子剑改回巡回子剑；补全各属性特效；激光/超载/回响改为最多1层特殊属性（激光按反弹折射）；精炼改为浓缩转化，超凡仅由分馏与子弹包产出 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 巡回/回鞘、各属性 VFX、按 bounce 折射、特殊 1 层、浓缩专精及超凡唯一两来源同时验。 |
| [REQ-171](verbatim_req/REQ_LEDGER_VERBATIM.md#req-171-玩法数值-human_direct) | 精炼专精将多余层数转为精炼等级解锁词条；全属性上限50分阶递增成本解锁加强效果（取消符文共鸣转入分阶）；毒按斐波那契折算伤害按值衰减；散射每层+20%子子弹无16上限 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 保留 50 层、四档成本、溢层专精、专属强化不重复共鸣、毒本金衰减与无旧 16 枚上限。两层副弹预算合计 40%，目标左右实弹各 20%；未改生产前不得多画一枚。 [两层散射](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#scatter-ruling) |
| [REQ-172](verbatim_req/REQ_LEDGER_VERBATIM.md#req-172-ui-human_direct) | 询问精炼入口位置及概念图集是否发布可供审阅 | [M3.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3b) | 精炼入口在弹药库，另核当轮已发布且用户可打开审阅的图集 URL/版本；本地图集不证明发布，历史发布回执缺证。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-172) |
| [REQ-173](verbatim_req/REQ_LEDGER_VERBATIM.md#req-173-ui-human_direct) | 修复发布HTML无图及MD未格式化问题 | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | 验用户实际打开的同一版 HTML、图像请求及解码、正文渲染，修前后版本可对应；不能用本地 Markdown 或另一版图集代替。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-173) |
| [REQ-174](verbatim_req/REQ_LEDGER_VERBATIM.md#req-174-世界观-human_direct) | 原理先于概念：从物理/化学/材料/能量学论证中世纪工艺混装时代造物如何跑起来（哪怕60分），并经对抗验收后再画结构原理概念图 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 先做能源、受力、材料、公差与维修账再经反例审结构图；详数单引 R-15。 |
| [REQ-175](verbatim_req/REQ_LEDGER_VERBATIM.md#req-175-世界观-human_direct) | 社会生态细化到人物装扮因果、居民每日吃穿用住与生产力、晶石对生活器具/生产工具的替代与事故 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 从一天的衣食住工、器械替代、晶石事故与维护推服装；对账外环、内城、部落及季节。 |
| [REQ-176](verbatim_req/REQ_LEDGER_VERBATIM.md#req-176-3d像素视觉-human_direct) | 基于世界观设定统一画风基调，以三一店/器具/场景验证打击感/动效/特效/辨识度后再铺开生图 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 同风格在三仪商铺与战斗的动效、打击感、辨识度同时成立才可铺开素材。 |
| [REQ-177](verbatim_req/REQ_LEDGER_VERBATIM.md#req-177-工程门禁-human_direct) | 干活前先做垂直领域专家方法论与文档格式调研，融入验收清单后建DS Swarm按里程碑推进 | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 领域方法和交付格式先于派工；按概念卷 AC 拿证，不以开 Swarm 当完成。 |
| [REQ-178](verbatim_req/REQ_LEDGER_VERBATIM.md#req-178-世界观-human_direct) | 赶路无法携带大型设备（除非放城堡）；分馏仪结构需符合游戏分馏流程与原料原理，去掉无逻辑摇把与齿轮 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 车载、驻地与另驮重量分账，曲柄/轮系有实际动作；分馏路径对应真实游戏层次但不裸露。 |
| [REQ-179](verbatim_req/REQ_LEDGER_VERBATIM.md#req-179-世界观-human_direct) | 黑箱反祛媚铁律：内部钉盘/弹珠机机理必须隐藏，不可直白暴露结构破坏神秘感 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 正常机台外观遵 P-7；把玩法视图做成透明游乐机壳即退回。 |
| [REQ-180](verbatim_req/REQ_LEDGER_VERBATIM.md#req-180-3d像素视觉-human_direct) | 按反祛媚逻辑打造升级版及全谱系（发射器/商人/敌人/符文/部落/城镇/都市/非人生物/晶冕期建筑）四态（出厂/使用痕迹/损坏/改造）概念设计 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 车炮、商队、符文、各族群/城镇和晶冕建筑按出厂/使用/损坏/改造交同一身份对照。 |
| [REQ-181](verbatim_req/REQ_LEDGER_VERBATIM.md#req-181-3d像素视觉-human_direct) | 指出分馏研磨装置概念图有误 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 将错误分馏图与 BP-01 尺寸、出口、动力和封闭机匣逐项比对，不能只改标题。 |
| [REQ-182](verbatim_req/REQ_LEDGER_VERBATIM.md#req-182-工程门禁-human_direct) | 单开对话按标准与清单对前期要求（含核心文化科技特征）做全面独立验收并评估整套UI是否可开工 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 非作者按前期全部正典/科技/实机条款审 UI 准入，概念通过与可全量开工两票分开。 |
| [REQ-183](verbatim_req/REQ_LEDGER_VERBATIM.md#req-183-工程门禁-human_direct) | 先修复验收发现的问题，待裁决项单独出图文文档或HTML | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 已拍项进入变更与复验，未拍项在 01 给 A/B；原裁决图文作证，不代定新结论。 |
| [REQ-184](verbatim_req/REQ_LEDGER_VERBATIM.md#req-184-剧情-human_direct) | 拍板1A-5A，质疑行商为何置定某个人 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 1A–5A 全保留；维斯帕是锚点不是通用店主；五摊支承与交易见 M4.A。 |
| [REQ-185](verbatim_req/REQ_LEDGER_VERBATIM.md#req-185-3d像素视觉-human_direct) | 敌人与弹珠结合游戏实际呈现做一版；单开对话探索用体素或3D像素全栈重构游戏场景/地形/元素/风格化可行性与方法论 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 提交相同实战回放的敌弹混屏 A/B，SS 与 RD 技术可行性不自动升级为发布。 |
| [REQ-186](verbatim_req/REQ_LEDGER_VERBATIM.md#req-186-玩法数值-human_direct) | 厘清战斗中黄铜矿障碍物机制与联动，样式需与场地融为一体（长在上面） | [M2.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2b) | 摸清破坏、反弹、加盾、掉落/SP；Beta 与坡面一体，母岩半埋、零自产光。 |
| [REQ-187](verbatim_req/REQ_LEDGER_VERBATIM.md#req-187-玩法数值-human_direct) | 单开对话以桌游模拟玩家逻辑走查全游戏流程打磨玩法 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 桌游按画像和回合资源作纸面基线，必须用今日行军与消费者重跑关键反例。 |
| [REQ-188](verbatim_req/REQ_LEDGER_VERBATIM.md#req-188-工程门禁-human_direct) | 用Codex Swarm整合收口整体框架、插口补缺拉齐基础，并独立一组Swarm核查每个对话用户原话需求零遗漏 | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 00–02 由本组负责；逐条冷审由另一组独立做，不以本索引代替审计意见。 |
| [REQ-189](verbatim_req/REQ_LEDGER_VERBATIM.md#req-189-剧情-human_direct) | 沿用原有重生背景（三五十年周期、NPC固定顺序），游戏机制需循序渐进解锁（初期1-2个，打Boss或到特定地点逐步解锁） | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 三五十年局部 SUPERSEDED_BY_USER → REQ-211 和锁定 70–150 年；保留锚点顺序和从一件可用工位起步。 |
| [REQ-190](verbatim_req/REQ_LEDGER_VERBATIM.md#req-190-世界观-human_direct) | 解释主角为何随个人实验舱在不同地点复活及旧型克隆重建人类社会实验背景 | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 个人实验舱、学习副城与非固定重生地均来自母图和漂移，冷炉无胆不可用。 |
| [REQ-191](verbatim_req/REQ_LEDGER_VERBATIM.md#req-191-世界观-human_direct) | 以科幻严谨度推导晶石能源体系及社会/建筑/装置风格演变史 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 按能源→工艺→建筑/器械链解释各时代，物理数值遵 R-15，不另造常数。 |
| [REQ-192](verbatim_req/REQ_LEDGER_VERBATIM.md#req-192-世界观-human_direct) | 地质区块移动+特殊音叉引导主角绕行外圈/Alpha圈/Beta圈回主城重启复活装置 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 音叉探测有招怪成本，漂移和四环路径可绕回核心；不按幕次传送。 |
| [REQ-193](verbatim_req/REQ_LEDGER_VERBATIM.md#req-193-玩法数值-human_direct) | Beta圈存在隔离人类文明与Alpha变异异种生物敌人，需评估远程攻击与晶体发射破盾逻辑 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 内城城邦与独立异种分开；晶化生物远攻/破盾按栖地与预警实测，内环不引入热兵器。 |
| [REQ-194](verbatim_req/REQ_LEDGER_VERBATIM.md#req-194-世界观-human_direct) | 质疑车削成球形是否构成触发晶石爆炸的物理冲击 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 以安全白胚的低速加工、受控极化和撞击后退极化解释，不能写成开采即引爆。 |
| [REQ-195](verbatim_req/REQ_LEDGER_VERBATIM.md#req-195-剧情-human_direct) | 章节按外围圈→Alpha晶石圈→Beta内层圈→主城（含孤岛海边支线）划分，外围Boss掉落装置升级材料伴随逐轮递进过场动画 | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 外围三精英交可辨部件；一世摸索/二世混装/三世熟练可见；海岸为支线。 |
| [REQ-196](verbatim_req/REQ_LEDGER_VERBATIM.md#req-196-世界观-human_direct) | 解释主角补给依托人类基地协防，主角音叉吸引晶石怪物追踪 | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 补给来自可达居民基地，音叉可带来追踪与协防；无存活供方不刷食物。 |
| [REQ-197](verbatim_req/REQ_LEDGER_VERBATIM.md#req-197-玩法数值-human_direct) | 地图分叉路线显示区域怪物强度/活跃度，城镇遗址初呈问号需NPC/幸存者揭晓且大格局跨世可定位 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 分叉有风险线索，未证遗迹为问号；证词可揭晓，跨世能循大地标重定位。 |
| [REQ-198](verbatim_req/REQ_LEDGER_VERBATIM.md#req-198-世界观-human_direct) | 板块迁移建立岩浆/地质热对流格子流转模型 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 从地幔热流、微板块挤压到迁移后的地形留逐格记录，深锚不随表土移动。 |
| [REQ-199](verbatim_req/REQ_LEDGER_VERBATIM.md#req-199-玩法数值-human_direct) | 已解锁设施支持素材建造或途中低成本修复散落残骸/实验室；全岛原厂设施总数守恒，先天遗址绝不刷新升级版 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 48 UID 集合跨世不变，廉价修残/耗材重建/玩家升级分账；天然不刷已升级件。 |
| [REQ-200](verbatim_req/REQ_LEDGER_VERBATIM.md#req-200-世界观-human_direct) | 引入传说口耳相传与文本留存系统；Beta内层用中世纪冷兵器/投石机绑定晶石（禁热兵器防物理撞击引爆故无敌方远程） | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 保留口传与文本、内环零热兵器；机械投石/床弩与生物动作不等同枪械或一套玩家承伤系统。 |

### 用户直接要求 201–248

| 原话 | 冻结摘要 | 责任包 | 收编口径与验收对象 |
|---|---|---|---|
| [REQ-201](verbatim_req/REQ_LEDGER_VERBATIM.md#req-201-剧情-human_direct) | 进Beta城前需先堵洞或清剿Alpha敌否则引敌入城导致Beta魔像失控、主角被视作末日使者遭排斥甚至敌对，与部落头目及守城魔像交战至防卫森严的主城实验室 | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 先区分封洞/清剿、尾随、目击与传说；协防路线须击败倒戈魔像，取得控制匣和图纸，并从正式入口在实战召唤己方晶石巨人。 [召唤实战](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) |
| [REQ-202](verbatim_req/REQ_LEDGER_VERBATIM.md#req-202-玩法数值-human_direct) | 世界模拟即便主角不在场也按回合/死后地质集中演变，玩家可利用机制让城镇毁灭或失传传说以规避敌意，探索天然入口与商人来源，Hydrogen Swarm+Opus异构验收 | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 无主角也演化；传说可失传或仅留文本，天然入口与可行商路都有原因；独立设计审计另留原始轮次。 |
| [REQ-203](verbatim_req/REQ_LEDGER_VERBATIM.md#req-203-玩法数值-human_direct) | 废弃纯回合逻辑，改为连续地图移动（清敌少于2-3行即推进1-2行赶路，支持左右两侧出敌及多向环形战斗） | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 清场/低密度两种行军与左右入场都测；城镇格转经营，六列瞄准不被多向入场破坏。 |
| [REQ-204](verbatim_req/REQ_LEDGER_VERBATIM.md#req-204-工程门禁-human_direct) | 开发顺序必须先做底层世界模拟再做战斗循环 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 先证 WorldCellRecord 与收据可重放，再把战斗投影接回同一世界。 |
| [REQ-205](verbatim_req/REQ_LEDGER_VERBATIM.md#req-205-玩法数值-human_direct) | 规划敌人属性机制怪化、建筑遗迹/NPC差异化地形搭建、位移必要性评估、战争迷雾环境线索寻Boss生态偏好及肉鸽跨世建造 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 环境线索、Boss 偏好、遗迹/NPC 地形、机制敌与跨世建造均用同一格证据；不引入受击推位移。 |
| [REQ-206](verbatim_req/REQ_LEDGER_VERBATIM.md#req-206-工程门禁-human_direct) | 询问核心独立机制是否有可视化模拟Demo | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 以 tools/world_march_lab/index.html 作演示入口；能自然触发的另在正式入口重走。 |
| [REQ-207](verbatim_req/REQ_LEDGER_VERBATIM.md#req-207-玩法数值-human_direct) | 涌现机制不可依赖控制台作弊；晶石需调参保证开局稳态不秒变全Beta；多点出生人类聚落与适量自适应生物群落 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 不靠控制台生成结果；连续种子验晶石稳态、多点人类、适量且有差异的适应群落。 |
| [REQ-208](verbatim_req/REQ_LEDGER_VERBATIM.md#req-208-世界观-human_direct) | 按清屏3-4回移动1格（1km x 1km）校验岛屿尺度与地形变化合理性 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 每格 1 km×1 km、18 行；三四次清场过格是步速校准，不锁所有战斗次数；校核真实陆地面积。 |
| [REQ-209](verbatim_req/REQ_LEDGER_VERBATIM.md#req-209-世界观-human_direct) | 纠正人类聚落全在Alpha内圈的模拟Bug，Alpha外围宜居带必须活跃人类部落 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 外围宜居带须有多个活人类聚落；检验位置与存活，不只数全岛聚落总数。 |
| [REQ-210](verbatim_req/REQ_LEDGER_VERBATIM.md#req-210-世界观-human_direct) | 引入微板块挤压产生的沟谷/山峰/盆地地貌高低与风向/气温对流气候系统，影响生物迁徙（可评估扩展至70x70） | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 挤压→坡谷→风温→迁徙做可解释回放；70×70 备选局部 SUPERSEDED_BY_USER → REQ-212 的 60×60。 |
| [REQ-211](verbatim_req/REQ_LEDGER_VERBATIM.md#req-211-世界观-human_direct) | 70-150年跨度需支持气候变化驱动部落兴衰迁徙，并设计简化长周期计算方案 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 70–150 年分段演化而非逐年逐帧，验村镇迁徙、伤亡和存续，不能每世重置。 |
| [REQ-212](verbatim_req/REQ_LEDGER_VERBATIM.md#req-212-世界观-human_direct) | 世界模拟网格扩至60x60留出外海缓冲；取消跨Alpha圈常驻直线行商，行商为游商小队或危险Beta地道且受部落敌对与Alpha伤害约束 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 60×60 外海缓冲；没有已知安全通路时禁止跨 Alpha 直线常驻贸易。 |
| [REQ-213](verbatim_req/REQ_LEDGER_VERBATIM.md#req-213-玩法数值-human_direct) | Beta晶石开采按开采百分比折算文明程度，格子需体现Alpha/Beta混杂比例 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 逐格按已采比例记文明收益、混矿比例及外来 Alpha 来源；不能每回合把一格算全采。 |
| [REQ-214](verbatim_req/REQ_LEDGER_VERBATIM.md#req-214-玩法数值-human_direct) | 限制跨世后生态过盛，探讨仅允许一定文明程度以上部落将Beta晶石转化为文明程度 | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 对照有/无开采能力族群，多世检查文明门槛、资源枯竭和生态过盛，报告参数与结果。 |
| [REQ-215](verbatim_req/REQ_LEDGER_VERBATIM.md#req-215-工程门禁-human_direct) | 对模拟结果做合理性/逻辑性质检，并将模拟还原为可追溯、可解释的故事事件 | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 每个故事事件可回溯到种子、世代、坐标、触发者与前后状态；不允许用旁白补造事实。 |
| [REQ-216](verbatim_req/REQ_LEDGER_VERBATIM.md#req-216-工程门禁-human_direct) | 核查传奇与常识认知传承机制落地，评估世界模拟底座与游戏各模块联动接入缺口 | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 分开验证传奇、普通常识、亲历、文本的留存条件；失传后验考古恢复与各消费者。 |
| [REQ-217](verbatim_req/REQ_LEDGER_VERBATIM.md#req-217-3d像素视觉-human_direct) | 采用danielwh2/sprite-stacking（4视图伪3D切片）方案替代纯体素 | [M2.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2a) | 四视图 sprite-stacking 研究与产物保留；不并立旧 260px CPU 渲染器为正式后端。 |
| [REQ-218](verbatim_req/REQ_LEDGER_VERBATIM.md#req-218-工程门禁-human_direct) | 梳理跑通方案的关键节点（场景/装置/敌人/弹珠/子弹）及基于765a52c8的场景细化单独立项开Swarm | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 五类节点逐项认领已有 SS 成果；场景细化对应行军/工坊/研磨/战斗而非再造岛。 |
| [REQ-219](verbatim_req/REQ_LEDGER_VERBATIM.md#req-219-3d像素视觉-human_direct) | 解决精度/分辨率差、地形无自然风貌、敌人不还原概念图问题；提升工坊三装置高精度模型；调研大分辨率性能与光照及传统贴图融合 | [M2.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2a) | 320/390/520 比传统贴图、PBR、灯位与帧预算，另以 st01 占屏及自然地形/敌形验精度。 |
| [REQ-220](verbatim_req/REQ_LEDGER_VERBATIM.md#req-220-工程门禁-human_direct) | 开新对话用Swarm多尝试并做实机效果验收，建立细节经得起推导、体验与引导完备的高质感标准 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 同入口对比多种方案，交实机效果、引导、性能与细节来源，不能以精修概念图替代体验。 |
| [REQ-221](verbatim_req/REQ_LEDGER_VERBATIM.md#req-221-3d像素视觉-human_direct) | 指出战斗场景概念图本身与实际游戏玩法脱节 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | st02 构图服从主仓六列、炮口、两壁和防线；RPG 走廊仅作材质参考。 |
| [REQ-222](verbatim_req/REQ_LEDGER_VERBATIM.md#req-222-3d像素视觉-human_direct) | RD-2远景需接入world_sim全岛程序化地形渲染随世界变迁；单开调研Delroy715 Nano Banana 3工作流 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | st01 远景读当前岛/格/朝向，另接 RD-5 的输入规格，不能把五张背景图当动态世界。 |
| [REQ-223](verbatim_req/REQ_LEDGER_VERBATIM.md#req-223-3d像素视觉-human_direct) | 告别简陋几何拼凑，先按弹珠台比例与确定视角用生图产出全细节敌人形态，再用3D像素贴合边缘轮廓+Nano Banana法线/深度/贴图补足硬表面细节 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 先按实际弹珠格与相机出全细节母版，再做轮廓壳、同锚法线/深度，同场灯扫。 |
| [REQ-224](verbatim_req/REQ_LEDGER_VERBATIM.md#req-224-3d像素视觉-human_direct) | 反对儿童画简陋感，应先不限制质感和细节生图出游戏版敌人再据此建模 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 先定游戏版实图的身份与细节门槛，再简化几何；小格可辨不等于用几块积木替代。 |
| [REQ-225](verbatim_req/REQ_LEDGER_VERBATIM.md#req-225-3d像素视觉-human_direct) | 加上可做物理反弹的图形基座；解决小方块敌人加描边后辨识度差问题；明确血量沉浸UI与词条特性叠加方式 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 基座真实提供反弹面，白模查碰撞；分别验证敌形冷边、血量归属与词条遮挡。 |
| [REQ-226](verbatim_req/REQ_LEDGER_VERBATIM.md#req-226-3d像素视觉-human_direct) | 取消基座四个黄点改用纯底座，先生图验证UI清晰与质感兼顾 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 去除无意义四黄点，灰阶实图验证纯基座和必要读数，不能只提交提示词。 |
| [REQ-227](verbatim_req/REQ_LEDGER_VERBATIM.md#req-227-3d像素视觉-human_direct) | 确认血条推荐方案、基座按敌人做不同质感及三层正交词条叠加规范 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 依据种属用不同基材，血条采用约定方案，三层正交词条与动态受损分开。 |
| [REQ-228](verbatim_req/REQ_LEDGER_VERBATIM.md#req-228-3d像素视觉-human_direct) | 否定当前血条与基座质感 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 重对比血槽/基座材质及高光，接受早期方案不豁免后续实图打回。 |
| [REQ-229](verbatim_req/REQ_LEDGER_VERBATIM.md#req-229-3d像素视觉-human_direct) | 基座需按1x1/2x2等各种尺度分别建模，严禁简单放大1x1充当2x2 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 1×1、2×2 等足迹专模；对照槽口、接触面与纹理尺度，不接受等比拉伸。 |
| [REQ-230](verbatim_req/REQ_LEDGER_VERBATIM.md#req-230-3d像素视觉-human_direct) | 单开对话制作敌人呼吸效果、分档血量受损状态与异常状态特效 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 分种呼吸、四档血量和独立异常效果可同屏关闭/开启比较。 |
| [REQ-231](verbatim_req/REQ_LEDGER_VERBATIM.md#req-231-3d像素视觉-human_direct) | 定位廉价感根因；敌人模型可略大于基座且基座间保留间距；推导游戏视角下敌人嵌在基座内的形态并生图 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 模型可越出基座但保留台间隙，从台内破石露出；用游戏机位查缝、承重和焦点。 |
| [REQ-232](verbatim_req/REQ_LEDGER_VERBATIM.md#req-232-3d像素视觉-human_direct) | 否定方正底座廉价感，1x2与2x1底座必须单独建模 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 1×2 和 2×1 各有承力与反弹几何，不能旋转/拉宽一块无区别方台交付。 |
| [REQ-233](verbatim_req/REQ_LEDGER_VERBATIM.md#req-233-3d像素视觉-human_direct) | 指出B方案石台边界破出位置不合理 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 破出口位于台内实体断面，不从完整外缘凭空伸出。 |
| [REQ-234](verbatim_req/REQ_LEDGER_VERBATIM.md#req-234-3d像素视觉-human_direct) | 选定B方案：肯定材质一致与大头骨辨识度，否定拼接割裂、边缘多余泛光及小图糊成一坨，要求底座加凹凸法线贴图 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 接纳方案 B 的同材接缝、大头骨与法线；拒绝泛光边、拼贴及缩略后无焦点。 |
| [REQ-235](verbatim_req/REQ_LEDGER_VERBATIM.md#req-235-3d像素视觉-human_direct) | 修正2D硬切导致的手部缺失，嵌入平面应为3D模型切面且手应抬起 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 用硬件深度切实际模型，前墙遮腰但抬手能越墙，禁整张精灵二维硬裁。 |
| [REQ-236](verbatim_req/REQ_LEDGER_VERBATIM.md#req-236-3d像素视觉-human_direct) | 修正1/3号怪全侧身与2号怪糊成一坨黑问题 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 指定 1/3 号调整姿态、2 号提升轮廓分离；去字小图可单独辨认。 |
| [REQ-237](verbatim_req/REQ_LEDGER_VERBATIM.md#req-237-ui-human_direct) | 调整血条质感，允许白色数字超出血条框 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 红槽质感与白色数字分别验；数字允许越槽不允许归到邻敌。 |
| [REQ-238](verbatim_req/REQ_LEDGER_VERBATIM.md#req-238-工程门禁-human_direct) | 签发B方案批量量产沉淀并同步至表现层对话36e64aad | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | B 方案批量与 13 体产物可分验；确切接收方 36e64aad-567c-4654-9508-36f633b36f43 的收件记录缺证，文件存在不是已送达。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-238) |
| [REQ-239](verbatim_req/REQ_LEDGER_VERBATIM.md#req-239-工程门禁-human_direct) | 单开两路Codex Swarm分别攻关3D像素+程序化贴图生物晶石敌人管线与Boss/精英释放技能专属动作 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 生物×晶石的程序化外观与精英/Boss 专属动作分别作证，再同屏验证。 |
| [REQ-240](verbatim_req/REQ_LEDGER_VERBATIM.md#req-240-工程门禁-human_direct) | 因Opus额度紧张将验收模型切换为Hydrogen | [M0.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0a) | 记录这次验收改用 Hydrogen 的作用域；核实际验收者/报告，不追溯改写既有轮次。 |
| [REQ-241](verbatim_req/REQ_LEDGER_VERBATIM.md#req-241-工程门禁-human_direct) | 反馈manifest加载失败导致无法查看预览效果 | [M3.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3c) | 验 SS-1 工坊 HTTP 页的 decals/workbench/launcher 三份相对 manifest 和真实 rig/贴图，fallback 不算；不验正式游戏 PWA 清单。 [SS-1 预览](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) |
| [REQ-242](verbatim_req/REQ_LEDGER_VERBATIM.md#req-242-3d像素视觉-human_direct) | 提高画面中核心黑箱装置的尺寸与分辨率精度 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | 以三仪占屏 60%–75%、390 默认/520 特写测实际细节，增精度不能出预算。 |
| [REQ-243](verbatim_req/REQ_LEDGER_VERBATIM.md#req-243-世界观-human_direct) | 将1kmx1km低分辨率地块升维为连续地形+气温+边界接壤+中间层（小道/生活痕迹/天气收成/植被生态）并保证边缘接续 | [M2.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2b) | 每格由地质结构、权重、温度、八邻接、路痕/农田生成连续子区；用跨块拼缝与旱季收成反证。 |
| [REQ-244](verbatim_req/REQ_LEDGER_VERBATIM.md#req-244-工程门禁-human_direct) | 开多组Swarm调研地质与材质程序化生成算法，以生图确定细节门槛checklist后循环跑通 | [M2.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2b) | 先把参考图拆成几何/材质检查点，再对照算法、实际地貌与耗时迭代，不以研究篇数验收。 |
| [REQ-245](verbatim_req/REQ_LEDGER_VERBATIM.md#req-245-玩法数值-human_direct) | 先明确不可调整的底层硬规矩（如所有逻辑必须基于世界模拟） | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 模拟唯一写世界；图层/调试面板/控制台不能反写地形、历史、生态或账户。 |
| [REQ-246](verbatim_req/REQ_LEDGER_VERBATIM.md#req-246-玩法数值-human_direct) | 局外成长需在主角意识到循环后解锁，绑定Alpha晶石数量百分比波动且有可解释货币与Alpha/Beta岩层形态设定 | [M1.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1b) | 24 岁两路认知×真实载体，检查刻录、A1/A2/B、断网/超频后果；物质演变另验 M1.A。 |
| [REQ-247](verbatim_req/REQ_LEDGER_VERBATIM.md#req-247-玩法数值-human_direct) | 不考虑旧存档继承 | [M1.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1b) | 不迁旧版历史档。同岛续局完整续接，同岛真死保留已刻录成长；另开新世界须区分世界实例和同版账户，不据原话清账或推定跨岛共享。 [四种操作的保留矩阵](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#save-matrix) |
| [REQ-248](verbatim_req/REQ_LEDGER_VERBATIM.md#req-248-3d像素视觉-human_direct) | RD-9A质量不足，分4路Codex Swarm分别调研无人深空生态、高差异生物科属、尼尔晶石机械、世界观晶石敌人并先定标生图再程序化 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 四路分工以实图标定与可拆解性为前置，再上程序化；逐项保留未交与沙盒证据。 |

### 历史委派 249–288

| 原话 | 冻结摘要 | 责任包 | 收编口径与验收对象 |
|---|---|---|---|
| [REQ-249](verbatim_req/REQ_LEDGER_VERBATIM.md#req-249-ui-delegated_prompt) | 沉浸式场景化UI美术基调定标Swarm：剖析三大病根并定标Diegetic UI | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 从背景塑料框、像素/材质不一致、场景物件与表单脱节三因做普通局比稿。 |
| [REQ-250](verbatim_req/REQ_LEDGER_VERBATIM.md#req-250-剧情-delegated_prompt) | 百关剧情与世界观设计：讨论主角身份、四设施剧情解锁、环形工坊与五幕百关 | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 五幕/10 Boss 的线性排期局部由 195、203、锁定战06替代；保留角色来历、实体递进、环形空间与三结局。 |
| [REQ-251](verbatim_req/REQ_LEDGER_VERBATIM.md#req-251-世界观-delegated_prompt) | 动态生态×地质热对流×传说传播×圈层重构专项Swarm（physicist/ecologist/campaign-designer） | [M4.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4a) | 接收战03–07 对地质、物理、生计和叙事的设计证据；运行效果回到 M1.A 验。 |
| [REQ-252](verbatim_req/REQ_LEDGER_VERBATIM.md#req-252-工程门禁-delegated_prompt) | 动态生态专项Opus独立异构验收Round 1 | [M4.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4c) | 历史生态首审单独对作者、反例和缺陷记录；不倒填后续的 PASS。 |
| [REQ-253](verbatim_req/REQ_LEDGER_VERBATIM.md#req-253-工程门禁-delegated_prompt) | 动态生态专项Opus独立异构验收Round 2 | [M4.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4c) | 历史生态 R2 逐项回对上一轮失败与修订版，明确验的是设计。 |
| [REQ-254](verbatim_req/REQ_LEDGER_VERBATIM.md#req-254-工程门禁-delegated_prompt) | 动态生态专项Opus独立异构验收Round 3 | [M4.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4c) | 历史生态 R3 核新审读者与复验对象，不与 R2 合报一张签字。 |
| [REQ-255](verbatim_req/REQ_LEDGER_VERBATIM.md#req-255-工程门禁-delegated_prompt) | 动态生态专项Opus独立异构验收Round 4 | [M4.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4c) | 历史生态 R4 与战07 后续轮次对账，不把最终通过当作每轮都通过。 |
| [REQ-256](verbatim_req/REQ_LEDGER_VERBATIM.md#req-256-玩法数值-delegated_prompt) | 空间行军×生态寻Boss×机制怪×地形场景4人系统专家Swarm | [M1.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1a) | 接收空间行军四域与依赖顺序；逐域核地标、寻敌、属性和场景实际消费者。 |
| [REQ-257](verbatim_req/REQ_LEDGER_VERBATIM.md#req-257-工程门禁-delegated_prompt) | 空间行军与系统专家专项Opus独立异构验收（首轮已归档） | [M4.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4c) | 原指定 Opus 5.5 High；首个 50422a5f… 创建后空退，无有效报告，不是 Hydrogen 的设计审计 R1。 [签发记录](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#march-attempts) |
| [REQ-258](verbatim_req/REQ_LEDGER_VERBATIM.md#req-258-工程门禁-delegated_prompt) | 空间行军与系统专家专项Opus独立异构验收（重开已归档） | [M4.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4c) | 第二个 Opus 会话 862ca46d… 重开后空退；没有签发报告，不是 Hydrogen 的 R2。 [签发记录](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#march-attempts) |
| [REQ-259](verbatim_req/REQ_LEDGER_VERBATIM.md#req-259-工程门禁-delegated_prompt) | 空间行军与系统专家专项Opus独立异构验收（重试） | [M4.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4c) | 第三个 Opus 会话 12141e4f… 重试后空退，三次 Opus 均无有效产出。保留尝试与正式审计轮次的区别。 [签发记录](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#march-attempts) |
| [REQ-260](verbatim_req/REQ_LEDGER_VERBATIM.md#req-260-工程门禁-delegated_prompt) | 空间行军与系统专家专项Gemini 4 Neon独立异构验收 | [M4.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4c) | 原委派提出 Neon High；后获准方案 A，Neon 是主控，独立审计用 Hydrogen High。R1 FAIL 6/8、R2 FAIL 7/8、R3 @verifier3 PASS 8/8，仅为行军设计终审。 [签发记录](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#march-attempts) |
| [REQ-261](verbatim_req/REQ_LEDGER_VERBATIM.md#req-261-工程门禁-delegated_prompt) | 概念圣经全量独立冷审验收与整套UI开工准入审计 | [M3.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m3a) | 五轨冷审对照科技文化、工程/日常、图版与实机、整套 UI 准入等原话；保留 NO-GO 与后续实证。 |
| [REQ-262](verbatim_req/REQ_LEDGER_VERBATIM.md#req-262-3d像素视觉-delegated_prompt) | 体素/3D像素化全栈风格化可行性与敌人/弹珠实机呈现方法论调研 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 可行性报告用于选同屏候选，现场对照敌与实弹足迹、材料和预算，不称已交全套。 |
| [REQ-263](verbatim_req/REQ_LEDGER_VERBATIM.md#req-263-3d像素视觉-delegated_prompt) | SS-0：跑通Sprite-Stacking离线产线与纯JS StackRenderer内核并冻结技术契约 | [M2.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2a) | SS-0 的离线四视图与 StackRenderer 契约作为历史原型，复用锚点/回归样本。 |
| [REQ-264](verbatim_req/REQ_LEDGER_VERBATIM.md#req-264-3d像素视觉-delegated_prompt) | SS-1：制作便携三仪、地面炮台与st01推车尾板伪3D铰链实体（可动但不祛媚） | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | SS-1 的 BP-01/02M/03M、另驮 BP-04、车尾铰链需接地可动，外部不泄露黑箱。 |
| [REQ-265](verbatim_req/REQ_LEDGER_VERBATIM.md#req-265-3d像素视觉-delegated_prompt) | SS-2：4大谱系12种敌人原型Sprite-Stacking资产与2A冷边/Z-70读数 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | SS-2 的四族12原型以 38–48 CSS px、26–32 art px 对照冷边及 Z-70 四角读数。 |
| [REQ-266](verbatim_req/REQ_LEDGER_VERBATIM.md#req-266-3d像素视觉-delegated_prompt) | SS-3：弹珠球体堆叠展示态、高速战斗子弹与3重空心爆点VFX零视差对齐 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 工坊 28–40 px、飞弹 12–24 px、部分副弹 7.6–12 px，三重空心爆点不盖碰撞点。 |
| [REQ-267](verbatim_req/REQ_LEDGER_VERBATIM.md#req-267-3d像素视觉-delegated_prompt) | SS-S1：行军微地形6x8子区块与四层考古地层Sprite-Stacking烘焙模块 | [M2.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2b) | 6×8 子块、9 类战场地形与四地层五圈色板仅消费逻辑地形，滚屏不断缝。 |
| [REQ-268](verbatim_req/REQ_LEDGER_VERBATIM.md#req-268-工程门禁-delegated_prompt) | SS-PoC：合并Wave 0/1产物在390x844沙盒跑通Vertical Slice并做G-01..G-06裁决 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | SS-PoC 的 390×844 可交互样机与 G-01..06 判卷只作旧路线对照，不作为四阶段通过。 |
| [REQ-269](verbatim_req/REQ_LEDGER_VERBATIM.md#req-269-3d像素视觉-delegated_prompt) | RD-1：WebGL2延迟G-Buffer PBR 3D-Pixel渲染内核与大分辨率性能光照实验室 | [M2.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2a) | RD-1 对照真实 3 RT、性能和世界贴图功能，迁移后重新在正式入口取证。 |
| [REQ-270](verbatim_req/REQ_LEDGER_VERBATIM.md#req-270-3d像素视觉-delegated_prompt) | RD-2：高精度工坊st01三装置PBR实机光影（60-75%占屏）与3步新手引导 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | RD-2 保留三仪 60%–75%、PBR 与三步初见引导，操作而非图片进入下一步。 |
| [REQ-271](verbatim_req/REQ_LEDGER_VERBATIM.md#req-271-3d像素视觉-delegated_prompt) | RD-3（已归档）：自然风貌地形与概念高还原敌人A/B比稿及战斗引导 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | RD-3 已归档任务保留 A/B 原图与地形/引导比较，不额外算一套引擎。 |
| [REQ-272](verbatim_req/REQ_LEDGER_VERBATIM.md#req-272-3d像素视觉-delegated_prompt) | RD-3（正式启动）：自然风貌地形与概念高还原敌人A/B比稿及战斗引导 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 正式 RD-3 的效果与历史启动分验。原会话须核模型发现、title/add 启动全员与 @meta-auditor、写 plan.json、立即 swarm_wait；复盘不是完整启动/等待回执。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-272) |
| [REQ-273](verbatim_req/REQ_LEDGER_VERBATIM.md#req-273-3d像素视觉-delegated_prompt) | RD-2B：工坊接入world_sim全岛程序化实景地貌与老木推车材质精修 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | RD-2B 取真实地貌采样与老木车材质，不在工坊初始化第二个模拟器。 |
| [REQ-274](verbatim_req/REQ_LEDGER_VERBATIM.md#req-274-玩法数值-delegated_prompt) | RD-4：以src/真实规则打造6列弹球反弹×晶石机关×炼金炮台3D-Pixel战斗切片 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | RD-4 能拖拽瞄准、三段反弹、六列下压与晶石机关；入主线须换回生产伤害和回合源。 |
| [REQ-275](verbatim_req/REQ_LEDGER_VERBATIM.md#req-275-3d像素视觉-delegated_prompt) | RD-5：Nano Banana 3引擎级能力（法线深度/分层SVG/拆层）融入管线调研与原型 | [M2.A](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2a) | RD-5 核法线/深度、分层 SVG、拆层与中英日；生成来源及推导通道分开，实网能力未由原型证明。 |
| [REQ-276](verbatim_req/REQ_LEDGER_VERBATIM.md#req-276-3d像素视觉-delegated_prompt) | RD-6：BP-01腔体研磨钉盘Plinko 3D-Pixel切片与冷青冷凝光影 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | BP-01 冷凝腔、钉板七槽和镜头衔接只作样机分验。该号引文要求 RD-6 同回合模型发现、title/add 启动全员与 @meta-auditor、plan.json 和立即 swarm_wait；缺完整历史回执，不重演。 [原会话证据](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-276) |
| [REQ-277](verbatim_req/REQ_LEDGER_VERBATIM.md#req-277-世界观-delegated_prompt) | WM-1：世界模拟中间层（Meso Layer）第一期调研，60x60网格升维连续地形生态 | [M2.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2b) | WM-1 六权重、气温、生活路网及跨界连续性由日常运行消费；不能只有离线图。 |
| [REQ-278](verbatim_req/REQ_LEDGER_VERBATIM.md#req-278-3d像素视觉-delegated_prompt) | RD-7：弹珠台敌人定型×Nano Banana生图×轮廓3D-Pixel与法线深度贴图混合管线 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | RD-7 轮廓线以 59×59 游戏格、正交母版、≤1px 壳贴合、法线/深度实测为准。 |
| [REQ-279](verbatim_req/REQ_LEDGER_VERBATIM.md#req-279-3d像素视觉-delegated_prompt) | RD-7 Round 2：连续地形×战斗行军走廊×跨模块收口与生图门槛诊断 | [M2.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2b) | RD-7 地形线须提供相对平整的可战区域、无路荒野兜底和连续地貌，不改方格碰撞。 |
| [REQ-280](verbatim_req/REQ_LEDGER_VERBATIM.md#req-280-玩法数值-delegated_prompt) | 桌游式模拟玩家全流程走查（Paper Replay）打磨整体玩法 | [M1.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m1d) | 交桌游全流程、逐步资源和失败分支，桌面推演与最新战役实测分列，绝不冒作真人通关。 |
| [REQ-281](verbatim_req/REQ_LEDGER_VERBATIM.md#req-281-3d像素视觉-delegated_prompt) | RD-7表现层：敌人呼吸生命感×4档血量受损×正交异常状态特效及4x CPU节流验收 | [M2.D](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2d) | 三宿主差异化呼吸、100/60/25/10% 战损、异常分层、脚底接地及 4× CPU 压测。 |
| [REQ-282](verbatim_req/REQ_LEDGER_VERBATIM.md#req-282-3d像素视觉-delegated_prompt) | RD-8：统一WebGL2延迟渲染内核合体行军×13怪方案B图腾×6列真战斗闭环竖切 | [M2.C](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m2c) | RD-8 五走廊、13 图腾、9 占格、红槽/三段弹道及收车输出需过三附件迁移；清除狂暴大片橙与粒子拥挤。 |
| [REQ-283](verbatim_req/REQ_LEDGER_VERBATIM.md#req-283-3d像素视觉-delegated_prompt) | RD-9A：基于3D-Pixel体块+程序化PBR贴图的多环境生物与晶石寄生/共生生成管线 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | RD-9A v1 证明同种确定性与可组合性；不同栖地生物/寄生/共生入生产仍需 v2 实图和世界源。 |
| [REQ-284](verbatim_req/REQ_LEDGER_VERBATIM.md#req-284-3d像素视觉-delegated_prompt) | RD-9B：Boss与带词条精英敌人释放技能时的3D-Pixel专属动作系统 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | RD-9B 四 Boss、六词条样例及专属动作接真实技能时钟；不能由动作重复结算。 |
| [REQ-285](verbatim_req/REQ_LEDGER_VERBATIM.md#req-285-3d像素视觉-delegated_prompt) | RD-9A v2分会场1：无人深空生物与星球生态程序化生成调研 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 无人深空只取栖地/多体型/功能插槽方法，外部算法推断标明未知；先做可读母版。 |
| [REQ-286](verbatim_req/REQ_LEDGER_VERBATIM.md#req-286-3d像素视觉-delegated_prompt) | RD-9A v2分会场2：高差异辨识度生物科属×晶石共生/寄生方案 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 蛛形、水生钟囊、掘地甲壳、潮间星盘、浅海螺甲、硅碳共生分型；每种验环境与承重。 |
| [REQ-287](verbatim_req/REQ_LEDGER_VERBATIM.md#req-287-3d像素视觉-delegated_prompt) | RD-9A v2分会场3：晶石机械·尼尔机械纪元美学×回响炼金师正典融合方案 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 尼尔参考只取体块负形、关节、风化，两支分别落城邦粗锻与旧纪封闭瓷甲，同一宿主多态可辨。 |
| [REQ-288](verbatim_req/REQ_LEDGER_VERBATIM.md#req-288-3d像素视觉-delegated_prompt) | RD-9A v2分会场4：世界观正典晶石敌人×Alpha 6功能相与不可逆退化方案 | [M4.B](02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m4b) | 六功能相与宿主的活体→侵蚀→休眠→惰性留痕分轴；59/48px 盲辨与实战验收，Beta 不生光。 |
