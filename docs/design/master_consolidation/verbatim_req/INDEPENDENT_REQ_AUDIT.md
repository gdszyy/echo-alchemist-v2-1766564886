# Echo Alchemist V2 独立用户原话需求冷审计报告

**VERDICT: BLOCKED**

**覆盖 288/288，漏号 0，重号 0。** 冻结 Markdown 与 JSON 中的 288 条引文逐条相符，忽略换行和空白差异。每条都能回到会话目录，41 个会话的分项数量与目录一致。总装也确实为全部编号分了包。阻塞原因不是缺编号，而是 **7 条未在冲突账本闭环的矛盾，以及若干只有归属、没有准确验收对象的关键条款**。

| 唯一状态码 | 用户直接要求 | 历史委派 | 合计 |
|---|---:|---:|---:|
| `IMPLEMENTED_IN_CODE` | 33 | 0 | **33** |
| `DESIGN_LOCKED_IN_MASTER` | 65 | 22 | **87** |
| `PARTIAL` | 144 | 17 | **161** |
| `CONFLICT` | 6 | 1 | **7** |
| `OMITTED` | 0 | 0 | **0** |
| `SUPERSEDED_BY_USER` | 0 | 0 | **0** |
| `OPEN_OWNER_DECISION` | 0 | 0 | **0** |
| **合计** | **248** | **40** | **288** |

`OMITTED = 0` 指没有一条**整条**同时从总装和代码中消失，不代表没有漏掉子句。旧概率精炼、旧出商频率、100 层设想等均是**局部**被替代，同条仍有效的要求没有一起作废。`01` 第六节的 D-01～D-04 是真实待决分支，但不能用它们把整条生态、成长或剧情需求都转交用户。

## BLOCKER_FIX_LIST

下列动作由 **`@codex-master-synth`** 补入指定章节和工程包。本报告是只读审计，没有代改 Group 1 的文件。

| 涉及需求 | 阻塞事实 | 必须补齐的动作与目标章节 |
|---|---|---|
| REQ-012、013 | 对真实弹道判定函数输入弹位 `(50,220)`、速度 `(4,-0.25)`、左右壁 `0/360`、无底墙、敌中心 `(34,164)`、尺寸 `38×38`。函数返回 `hopeless`，但按同一侧壁折返，第 176 帧弹心在 `(34,176)`，已经进入敌框。正式更新路径会据此销弹，不会进入长弹道加速。 | 在 `01` 第三节登记误杀，在 `02` M1.D 加入这个可达反例和一个真正不可达的对照。不得只测“能清死弹”。证据 `src/combat/trajectory_guard.js:124`、`src/entities/projectile.js:654`。 |
| REQ-023、048、120 | 未选新弹有入库路径，但满库时先把新弹插到头部，再直接截掉尾部。玩家可以看到“已存入”，同时失去另一枚旧弹。 | 在 `01` 第三节和 `02` M1.C 登记满库冲突。验收比较操作前后每一枚弹的身份和去向，覆盖换装、研磨直入合成、取消和重进，明确容量不足时的玩家选择。证据 `src/combat/ammo_vault.js:63`、`src/plinko_fusion.js:1424`。 |
| REQ-036、135 | 普通直击是纯色数字，但电网与焦土造成实际 HP 损失时仍显示“电网 -N”“焦土 -N”。已有穿透、弹射断言通过也挡不住这两个反例。 | 在 `01` 第三节和 `02` M3.B 分开规定“伤害数字”和“独立状态提示”，验普通命中、二次伤害、地面持续伤害。证据 `src/combat_system.js:5086`、`:5203`、`:7120`。 |
| REQ-041、099、128 | 机制把单发定义为 **0 次额外连射**。炮台 LCD 却把 `1 + 额外次数` 标成“连射 N 发”。单发会得到“连射 1 发”，不是缺少动画，是读数含义错了。 | 在 `01` 第三、四节和 `02` M3.B 区分“本轮总发数”和“额外连射数”。用单发、额外两发、持续激光做三组标签与实发对账。证据 `src/utils/ammo_readability.js:85`、`src/pixel/emplacement.js:44`、`src/ui/hud.js:2793`。 |
| REQ-146、171 | `00` 要求两层散射画主弹加左右两枚小弹。真实配方 `computeScatterSplit(2)` 返回 `totalShots=2`、`partialCount=1`、`partialShare=0.4`，即一主加一枚 40% 副弹。后续“每层 20%”没有明确撤回左右对称要求。 | 在 `01` 第三、四节明确两层时的弹数、左右分配、每弹份额及展示口径，联动 `02` M1.D/M2.D。同一配方比对卡图、炮口和真实发射，不得让画面虚构第二枚副弹。证据 `00:228`、`src/combat/attribute_scaling.js:485`、`src/combat/projectile_recipe.js:78`。 |
| REQ-247 | 原话是“不考虑旧存档继承”。`00` 进一步写成“新战役零历史资产继承”，而当前账户读取固定键，还可从该账户恢复 `worldSave`。旧版迁移、同岛续局、同岛转世与另开新世界是四件事。 | 在 `01` 第三节、`02` M1.B/M4.C 给出四种操作的保留矩阵，去掉无原话依据的清账推论。不得为了满足“不迁旧档”而清掉同一世界的局外成长。证据 `00:339`、`src/campaign/campaign_meta_economy.js:26`、`:45`。 |
| REQ-257～260 | Opus 三次空退有记录。REQ-260 及 `00` 写 Neon High，但行军终审记录的是随后获准的方案 A，由 **Hydrogen High** 独立验收。Neon 主控不是终审签发者。 | 在 `01` 第一、五节和 `02` M4.C 分列原指定、失败尝试、换型授权、真实签发者和报告轮次。保留已有设计终审结果，不把它登记为 Neon 或 Opus 的通过。证据 `00:357`、`docs/design/world-march/05_opus_acceptance_report_v2.md:16`、`:20`。 |
| REQ-038、076、092、151、153 | “未遇赔率变异”与“落入零槽”不是同一事件，REQ-092 又明确修订为双 Fever 值。另有一个实际红项：V16.6 回归在 R1 断言至少 3 枚稀有珠，本次实得 2；此前的史诗及以上断言已通过。 | 在 `01` 第三节和 `02` M1.C 分开记录旧保底替代、标准局/战役阈值、入舱/实际出货。核清 R1 的“3 枚”究竟是有效基准还是过期断言，不能把它写成用户要求，也不能把整套门标绿。证据 `src/plinko_fusion.js:241`、`tests/validate_v166_terrain_boss_packs_rarity.mjs:68`。 |
| REQ-165、201、241 | 三个验收对象错位。PWA 要和样板并行，但 M3.C 以前置 M3.B 描述整包工作。协防不能只验围城和传说，还要验玩家解锁并使用晶石巨人。SS-1 预览失败也不是正式游戏 PWA manifest 失败。 | `02` M3.A/M3.C 分出可并行的下载进度样例与最终离线门。M4.A 联动 M1.D 补“围城→击败倒戈魔像→取得控制匣→实战召唤”。M2.C/M3.C 单列 SS-1 的三个相对 manifest、HTTP 地址及真实模型加载，禁用 fallback 冒充修复。证据 `02:170`、战役 06 §4、`scratch/ss_devices/demo_workbench.html:488`、`:501`。 |
| REQ-017、070、071、082、083、106、113、138、151、172、173、238、272、276 | 一些条目保留了标题，却没有足以验收的原对象。典型例子是用桌面游戏截图代替 Suno Create 页、用本地图集代替已发布图集、用 RD 实验页代替历史启动回执。 | 在 `01` 第五节和 `02` M0.A/M4.C 按原会话绑定截图、版本、页面、下载文件、接收方或启动记录。找不到就逐条标缺证，不要求重演外部操作。REQ-272、276 必须按冻结**引文**核模型发现、组员及独立审计员启动、`plan.json` 和等待记录，而不是按摘要验画面。 |

## 证据与判读范围

- **冻结输入**为 [Markdown 需求台账](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/verbatim_req/REQ_LEDGER_VERBATIM.md)、[JSON 需求台账](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/verbatim_req/REQ_LEDGER_VERBATIM.json)和[会话目录](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/verbatim_req/CONVERSATION_CATALOG.json)。此处的全量结论只针对冻结的 288 项，不外推为对原始对话重新抽取后也必定零遗漏。例如 JSON 还把“看看实际截图”单列为控制轮，本报告没有擅自增造第 289 条。
- **逐行定位方式**：下表每行的 `REQ` 精确对应冻结台账同名小节和 `00` 第五节同号行；“包”精确对应 `02` 同名章节。`01:数字`、`00:数字`、`02:数字` 均为文件行号。三个入口是[总框架宪章 00](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/00_MASTER_FRAMEWORK_CHARTER.md:65)、[冲突与缺口 01](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md:7)、[实施路线图 02](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/02_UNIFIED_IMPLEMENTATION_ROADMAP.md:15)。
- **本次执行了 16 个定向 Node 验证，15 个退出 0，1 个退出 1。** V17.1 为 31/31，V17.2 为 33/33，另核了弹药持久化、技能、Fever、换弹手势、工坊音效、包接线、战役经济与运行时等。失败项是上列 V16.6 第 68 行。独立调用还复现了浅角弹和两层散射，并用三个种子核到外围三处、Beta 内圈两处人类聚落。没有把 Node 的资源 fallback、静态选择器、旧验收书或纸面推演计为本次真机验收。
- **状态按整条原话判定。** 已有局部代码而仍缺主要行为或证据，用 `PARTIAL` 并指出差额。原任务本来就是设计、报告或样机时，注明它自身已有的结果；其要求已被完整锁定，不因此升级为主游戏代码实现。下表中“未证”表示没有足够证据签发该结论，不表示断言该功能不存在。

## 逐条明细 · REQ-001～050

| REQ | 唯一状态码 | 包 | 核对结果与证据 |
|---|---|---|---|
| REQ-001 | `PARTIAL` | M0.A | 有中文工程诊断，但其范围是架构、缺陷、性能和工程规范。未绑定指定线上版本、DeepSeek Swarm 及不好玩的实玩证据。`docs/archive/completed_tasks/diagnosis-report.md:11`、`01:99`。 |
| REQ-002 | `DESIGN_LOCKED_IN_MASTER` | M0.A | `00:74` 明确交付中文结论及原报告位置。不能拿另一份中文报告代签 REQ-001。 |
| REQ-003 | `DESIGN_LOCKED_IN_MASTER` | M0.A | `00:75` 保留先架构、再逐页流程与数值、最后体验打磨的顺序；交互阶段由 M3 承接。 |
| REQ-004 | `PARTIAL` | M4.C | `TODO.md:6` 有旧版部署号，不能证明本轮所指迭代已发布。缺对应提交、部署版本和线上冒烟的同版关系。 |
| REQ-005 | `DESIGN_LOCKED_IN_MASTER` | M1.C | `00` 第三节和 `02` M3.A 分开普通 20F 与教程；不得以教程赠品、教程页面代验。 |
| REQ-006 | `DESIGN_LOCKED_IN_MASTER` | M3.A | M3.A 指定 375×667、390×844，并保留真机操作；“移动优先”有具体对象。 |
| REQ-007 | `DESIGN_LOCKED_IN_MASTER` | M1.C | 清场整备要改变下一轮弹药、工位或战斗，子弹合成有实际库存输入；见 `00` 第三节、`02:75`。 |
| REQ-008 | `IMPLEMENTED_IN_CODE` | M1.C | 普通副弹逐层拆珠，两层反弹产生两份反弹输入。特殊形态排除另遵 REQ-150。`src/plinko_fusion.js:798`。 |
| REQ-009 | `PARTIAL` | M1.C | 专用 12 槽与随机外翼已实现。还缺玩家实际倾台、天赋组合下各倍率的出货分布对原概率意图的校准。`src/plinko_fusion.js:32`、`:718`。 |
| REQ-010 | `PARTIAL` | M1.D | 技能联动定向测试 56/56；原引文同时要求重做子弹及合成界面。机制测试不能代替这两个界面的重构验收。`tests/validate_v154_skill_e2e.mjs`、`00:82`。 |
| REQ-011 | `PARTIAL` | M3.B | 合成界面已有真实提交，未证选主、选副、撤销、合成、替换各状态在小屏连续可用。`src/ui/plinko_fusion_ui.js:2839`。 |
| REQ-012 | `CONFLICT` | M1.D | 浅角向上、可以折返命中的弹被判 `hopeless` 并销毁。`src/combat/trajectory_guard.js:124`、`src/entities/projectile.js:654`。`01` 未登记此反例。 |
| REQ-013 | `PARTIAL` | M1.D | 正确进入 `long_loop` 的弹会加速，并调整子步进；REQ-012 的那类可达长弹道先被销毁。`src/entities/projectile.js:676`、`:686`。 |
| REQ-014 | `IMPLEMENTED_IN_CODE` | M2.D | 实战大伤调用慢镜，门控成功后实际写入慢镜计时器，回答了“目前还有吗”。`src/combat_system.js:3533`、`src/game_system.js:3063`、`:3086`。 |
| REQ-015 | `PARTIAL` | M1.C | 主、副弹身份和真实投料存在。未证从选择到融合演出均可只靠珠形辨属性，不依赖汉字。`src/ui/plinko_fusion_ui.js:2839`、`00:87`。 |
| REQ-016 | `PARTIAL` | M3.A | 机械炮座和换弹座已有实现；缺普通局首次进入、选弹和开炮三帧中炮身均不被遮住的实机证据。`src/ui/hud.js:2647`、`02:148`。 |
| REQ-017 | `PARTIAL` | M3.A | 两个红框控件没有绑定可复核的原图。同行 HP 小数要求另在 REQ-018 得证，不能用来证明红框已修。`00:89`、冻结台账 REQ-017。 |
| REQ-018 | `IMPLEMENTED_IN_CODE` | M3.B | 敌人 HP 区分整数与最多一位小数，小数使用小字号和半透明；像素读数有独立处理。`src/entities/enemy.js:11045`、`src/pixel/enemy_readouts.js:23`。 |
| REQ-019 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 每次 UI 迭代保留可失败的移动门禁，并要求旧错误样本能触发替代断言。`docs/qa/mobile_ui_adversarial_gate.md:9`、`02:148`。 |
| REQ-020 | `PARTIAL` | M2.C | 已接设备方向事件和物理倾斜权重；未证两种机台都达到手指、体感、画面倾角和实际落点一致。`src/ui/plinko_fusion_ui.js:1410`、`src/plinko_fusion.js:1851`。 |
| REQ-021 | `PARTIAL` | M2.C | 倾斜确实进入计算；缺在同设备同种子下比较中性、左右倾斜实际落点的结果。角度文字不是该结果。`src/plinko_fusion.js:1916`、`00:93`。 |
| REQ-022 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 玩家研磨 HUD 不展示历史轨迹或正态提示，调试台另算。旧基线也记录了清理，不据此签当前全入口。`00:94`、`TODO.md:13`。 |
| REQ-023 | `CONFLICT` | M1.C | 能换下入库再合成，但满库直接截尾，与“不消失”和 `00` 第三节“满库显式处理”冲突。`src/combat/ammo_vault.js:69`、`:75`；`01` 未列此路径。 |
| REQ-024 | `PARTIAL` | M3.A | 375×667 已列硬门；旧版有实机记录，缺当前弹珠台从顶端到槽口、底部按钮同屏可达的证据。`TODO.md:8`、`02:148`。 |
| REQ-025 | `PARTIAL` | M1.C | 有库存上下文和随机倍率。中段 0 可随机成 1 的设想被 REQ-050“中间的五六格都给它变成 0”局部替代；仍缺库存优先选择的全流程复核。`src/plinko_fusion.js:718`、`:1645`。 |
| REQ-026 | `PARTIAL` | M1.C | 遗物控制池、未解锁奇迹位及稀有演出都有代码。缺一次指定未解锁珠从出舱到庆祝、再交给玩家的完整事件对账。`src/ui/gacha_ceremony.js:262`、`:293`、`:3067`。 |
| REQ-027 | `PARTIAL` | M2.C | 试射可使用本次配方；未证投三珠、镜头下移、左下介绍和装填贯穿同一正常流程。`src/ui/bullet_showcase.js:612`、`02:122`。 |
| REQ-028 | `PARTIAL` | M2.D | 复合渲染有轮廓、色相、层阶及裂纹；缺实际战场尺度下对全部指定混合属性的一眼辨认，特别是毒边、回响和穿透兼反弹。`src/render/composite_ammo_visuals.js:220`、`:1680`。 |
| REQ-029 | `PARTIAL` | M1.C | 抽珠和熔炉均有物理求解；未证每种跳过、快进和正常播放都使用同一次采样、产生同一份结果。`src/ui/gacha_ceremony.js:2424`、`src/plinko_fusion.js:2139`。 |
| REQ-030 | `DESIGN_LOCKED_IN_MASTER` | M3.A | `00:102` 同时保留删除“瞄准”按钮与打磨出舱、落槽、蜕变演出，未把删按钮当整条完成。 |
| REQ-031 | `PARTIAL` | M1.C | 旧基线记有随机槽和灰店修正；未证当前已购强槽的多局位置分布。旧独立钉盘店又被 REQ-115“跟其他……一样进行购买”局部替代。`TODO.md:13`、`00:103`。 |
| REQ-032 | `PARTIAL` | M2.C | 有有界倾斜权重和作用时窗；缺极端手倾下收益不过高的实测分布。`src/plinko_fusion.js:39`、`:1851`。 |
| REQ-033 | `PARTIAL` | M2.D | 复合弹可编码回响，但不能据此证明运动中的小尺寸钉盘珠可辨，缺钉盘同屏对照。`src/render/composite_ammo_visuals.js:161`、`00:105`。 |
| REQ-034 | `PARTIAL` | M3.B | 换弹卡已有统一渲染；缺出问题页面当前视口下的整卡及顶部留白回归。`src/ui/bullet_card.js:1089`、`00:106`。 |
| REQ-035 | `PARTIAL` | M2.C | 旧基线记录了入珠、变形和对照面板；缺当前同笔融合的原样、产物和数值差对拍。`TODO.md:10`、`src/ui/plinko_fusion_ui.js:2839`。 |
| REQ-036 | `CONFLICT` | M3.B | 普通直击显示 `-N`，电网、焦土却把机制名称写入实际伤害飘字。`src/combat_system.js:5086`、`:5203`、`:7120`。 |
| REQ-037 | `DESIGN_LOCKED_IN_MASTER` | M0.A | 活跃入口、归档、索引及验证器都有责任包；历史整理有记录，当前混合工作树不冒充已归档。`TODO.md:15`、`02:19`。 |
| REQ-038 | `PARTIAL` | M1.C | 普通/特殊池与同化有实现；稀有度回归在 R1 未全过，且缺“实际抽到”而非“舱内存在”的分布。`src/ui/gacha_ceremony.js:293`、`tests/validate_v166_terrain_boss_packs_rarity.mjs:68`。 |
| REQ-039 | `PARTIAL` | M1.D | 预演连接战斗方法，但仍有自己的发射调度、炮口和 `burstQueue`；不能签“直接用同一套发射逻辑”。`src/ui/bullet_showcase.js:183`、`:612`、`:651`。 |
| REQ-040 | `IMPLEMENTED_IN_CODE` | M1.C | 倾斜在顶部、底部及超时后归零，只在受限区间影响物理，还设有斜挡轨。`src/plinko_fusion.js:1718`、`:1851`、`:1916`。 |
| REQ-041 | `IMPLEMENTED_IN_CODE` | M1.D | 生成和拆料按“额外发数”计，基础首发不产连射珠。显示端另有 REQ-099 的独立冲突。`src/utils/ammo_readability.js:85`、`src/plinko_fusion.js:804`。 |
| REQ-042 | `PARTIAL` | M1.D | 已有层数成本、物理上限；还缺低初值到后期全融的真实分布，以及该数值专项审阅结果与当前版本的对应。`src/combat/attribute_scaling.js:35`、`01:60`。 |
| REQ-043 | `IMPLEMENTED_IN_CODE` | M1.D | 激光连射进入持续照射状态，逐 tick 结算并结束，不是排队发三颗普通弹。`src/combat_system.js:7948`、`:8396`。 |
| REQ-044 | `IMPLEMENTED_IN_CODE` | M1.D | 大伤慢镜有绝对伤害门槛和冷却，普通一两点残血命中不能仅凭比例触发。格挡等独立演出不是大伤路径。`src/combat/damage_calc.js:761`、`src/game_system.js:3063`。 |
| REQ-045 | `PARTIAL` | M1.C | 抽珠、同化、符文、融合损耗均有入口；缺把初始钉分布、稀有属性来源、损耗和首次资源教学贯通的一局账。`00:117`、`src/ui/gacha_ceremony.js:293`。 |
| REQ-046 | `PARTIAL` | M3.A | 总装保留 AAA 阈值，CSS 也有目标值；缺抽珠按钮各状态最终合成背景上的实测对比度。`00:118`、`src/styles/plinko_fusion.css:6`。 |
| REQ-047 | `PARTIAL` | M3.B | 已有火力、弹道、元素评分及特殊形态；缺玩家不读长文即可比较两颗混合弹的视觉验收。`src/ui/bullet_card.js:350`、`:1089`。 |
| REQ-048 | `IMPLEMENTED_IN_CODE` | M1.C | 研磨直入融合时收集未选候选，两个完成分支都把它们入库。该动作会保住新弹；满库挤掉其他旧弹另计 REQ-023。`src/plinko_fusion.js:1381`、`:1559`、`:1613`。 |
| REQ-049 | `PARTIAL` | M3.B | 有三卡预演和大 CTA 的界面实现；缺窄屏横滑、点选及“下一步”连续触控的实机证据。`src/styles/plinko_fusion.css:1704`、`src/ui/bullet_showcase.js:1309`。 |
| REQ-050 | `IMPLEMENTED_IN_CODE` | M1.C | 中间六槽固定为零，常态外翼 1/2，概率到 3，天赋改变概率；Fever 独立附加，不算常态刷 4。`src/plinko_fusion.js:33`、`:702`、`:730`。 |

## 逐条明细 · REQ-051～100

| REQ | 唯一状态码 | 包 | 核对结果与证据 |
|---|---|---|---|
| REQ-051 | `PARTIAL` | M1.D | 白板 1 点只拆一颗，有属性弹不重复拆基础伤害。精炼产风/剑被 REQ-170“分馏和子弹包作为唯一出货途径”替代；其他属性回收与旧产出承诺仍须分模式对账。`src/plinko_fusion.js:798`、`01:58`。 |
| REQ-052 | `PARTIAL` | M1.C | 摇出、水车、钉盘三段有实现，且可模拟；缺基准十颗最终期望约两颗、允许零出货及扩容后各段损失的统计。`src/ui/gacha_ceremony.js:701`、`:3750`。 |
| REQ-053 | `PARTIAL` | M3.B | 有实弹演示及伤害记录，但未证图鉴统计、符文图鉴、技能特效三者按实际配方一致。`src/ui/bullet_showcase.js:395`、`00:130`。 |
| REQ-054 | `PARTIAL` | M1.D | 技能端到端验证通过；缺从新普通局自然首充、只给弱额外充能，到符文默认合技、后续升级的连续证据。`tests/validate_v154_skill_e2e.mjs`、`00:131`。 |
| REQ-055 | `PARTIAL` | M2.C | `00:132` 收编零产出不播、逐颗环绕和前后对比；逐颗**属性播报**、主弹保留上移以及数量变化后的节奏未逐项得证。 |
| REQ-056 | `DESIGN_LOCKED_IN_MASTER` | M1.D | 精炼方案讨论有归属，当前锁定浓缩专精；REQ-170 修改的是方案内容，没有撤回“设计精炼”的请求。`00:133`、`01:58`。 |
| REQ-057 | `PARTIAL` | M1.D | 旧 3～12 弹射概率炼超凡被 REQ-170 的唯一来源取代；风、剑、棱镜、元素体验和吸附后回格仍有效，未整条验证。`00:134`、`01:45`。 |
| REQ-058 | `IMPLEMENTED_IN_CODE` | M2.D | 实际配方决定主体，纯反弹是球，有穿透才取箭形，激光和飞剑有明确优先级。`src/render/composite_ammo_visuals.js:220`、`:1680`。 |
| REQ-059 | `PARTIAL` | M2.C | 试射使用计算出的炮口；缺从分馏出货位置滚到目标位，以及靶子全流程不显示假治疗的联合证据。`src/ui/bullet_showcase.js:612`、`00:136`。 |
| REQ-060 | `PARTIAL` | M3.B | 评分、详情和属性权重已有；选中与详情不冲突、血条横向进度及战斗面板同口径尚未同屏验。`src/ui/bullet_card.js:350`、`:1541`。 |
| REQ-061 | `PARTIAL` | M3.B | 未知形态卡存在，但精炼已经改制；标准局旧首炼承诺未净，不能证明不满足条件时所有错误入口都隐藏。`src/ui/bullet_card.js:1193`、`01:58`。 |
| REQ-062 | `DESIGN_LOCKED_IN_MASTER` | M3.B | 统一卡片槽位、比例和信息布局，弱化换色边框而保留焦点，已按同号行纳入 M3.B。`00:139`。 |
| REQ-063 | `PARTIAL` | M2.C | 分馏有分段稀有聚焦。未证每个适用环节的金光慢镜，以及融合元素逐颗前移、微晃、可读停顿。`src/ui/gacha_ceremony.js:3067`、`00:140`。 |
| REQ-064 | `DESIGN_LOCKED_IN_MASTER` | M3.C | `00:141` 要求同一组工坊/战斗事件做音效覆盖、层次及疲劳的前后对照，不以音频文件数代验。 |
| REQ-065 | `PARTIAL` | M3.C | 已有暗黑炼金混合音频方案；缺同版 BGM 编曲、音色试听与像素 UI 风格的联合验收。`src/audio.js:306`、`00:142`。 |
| REQ-066 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 玩家界面、图鉴及引导统一世界内“分馏仪”等名称，不能仅改页面标题。`00:143`。 |
| REQ-067 | `IMPLEMENTED_IN_CODE` | M1.C | 基准抽取批量与球舱总容量分开，必须等整批到架才放行；扩容另算。`src/ui/gacha_ceremony.js:701`、`:3004`、`:3084`。 |
| REQ-068 | `DESIGN_LOCKED_IN_MASTER` | M3.B | 表层展示插图、图标和数量，说明收进可打开的图鉴详情。`00:145`、`02:158`。 |
| REQ-069 | `IMPLEMENTED_IN_CODE` | M3.C | 方案 C 有主仓混合播放、实际 Foley 槽及合成回退；本次 V16.3 验了随包音源，不据此声称任何指定 Suno 下载完成。`src/audio.js:307`、`:613`。 |
| REQ-070 | `PARTIAL` | M3.C | 已有网页制作、拆轨及 MIDI 导入规范；缺指定已登录网页从生成到下载的可重放记录，以及后续加速流程的验证。音乐生产单第 124、167 行；`00:147`。 |
| REQ-071 | `PARTIAL` | M3.A | 原会话承接 Suno 登录态，桌面分辨率用于看全该页面。游戏桌面布局不能证明看过 Suno 全部控件。冻结台账 REQ-070～071、`00:148`。 |
| REQ-072 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 锁定球旋转时外部灯位不跟贴图转，要求用连续帧而非单张金属球验质感。`00:149`、`02:136`。 |
| REQ-073 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 出货、封挡由装置和图标表达，不重复写字，并保留操作语义。`00:150`。 |
| REQ-074 | `IMPLEMENTED_IN_CODE` | M3.B | 战斗换弹座展示实际弹体，非灰边五星面板；详情另开。`src/ui/hud.js:2647`、`:2761`，V15.1 机械炮座检查通过。 |
| REQ-075 | `IMPLEMENTED_IN_CODE` | M3.B | 一发在膛、两发候补；轻点交换、长按详情有独立手势和属性数据。`src/ui/hud.js:466`、`:668`、`:2768`。 |
| REQ-076 | `PARTIAL` | M1.C | 多副弹投入已实现。原“未遇赔率变异”后来被 REQ-092“落空会带来1点持久fever值……和1点临时fever值”修订；现在不要求连续落空，`00:153` 的收编措辞仍不准。`src/plinko_fusion.js:241`、`:899`。 |
| REQ-077 | `IMPLEMENTED_IN_CODE` | M1.C | 分馏存在物理密道分支，记录实际绕行珠，能在模拟结果与正常仪式追踪。`src/ui/gacha_ceremony.js:3312`、`:3426`、`:3777`。 |
| REQ-078 | `PARTIAL` | M2.D | V14 已验红伤、紫穿的钉色映射；还缺全属性在同化当帧、钉盘运动、成品三个位置的颜色一致性。`tests/validate_v140_polish_overhaul.mjs:139`、`00:155`。 |
| REQ-079 | `IMPLEMENTED_IN_CODE` | M1.C | 实际读取持有遗物的 `unlock_marble` 和 `marbleType`，分开已解锁池与未解锁池，供舱体使用。`src/ui/gacha_ceremony.js:262`、`:293`。 |
| REQ-080 | `IMPLEMENTED_IN_CODE` | M2.C | 采用用户允许的“能量吸收到球”方案。撞钉生成能量球，球体有充能光环。`src/entities.js:3244`、`src/pixel/board_render.js:127`、`:286`。 |
| REQ-081 | `IMPLEMENTED_IN_CODE` | M2.C | 有接珠槽、滚入目标位、显属性、收板和伸炮台路径，非落珠后瞬移。`src/game_phase.js:4794`、`:5030`、`src/ui/bullet_showcase.js:282`。 |
| REQ-082 | `PARTIAL` | M3.C | 历史反馈是 Create 页没看见所称人机验证。无当时页面证据，不能判定它存在、缺失或阻塞下载。`00:159`、冻结台账 REQ-082。 |
| REQ-083 | `PARTIAL` | M3.C | 有 Get MIDI 和交付规格，但没有把该次曲目、实际下载文件与对应音频逐一绑定。音乐生产单第 167～171 行；`00:160`。 |
| REQ-084 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 先列每页信息、环境目的、玩家动作，再按统一材质改版，并用炮台遮挡反验。`00:161`、`02:148`。 |
| REQ-085 | `DESIGN_LOCKED_IN_MASTER` | M3.B | UI/Icon 清单、组件归属、去掉掉落物裸 `L1`、技能说明分层均列入对应包。`00:162`、`02:158`。 |
| REQ-086 | `PARTIAL` | M1.C | 有催化偏向、逐锤塑形及主动超锻；缺敌人掉料、材料可见反馈、投料、成型和失手后果的一条真实玩家路径。`src/combat/rune_forging.js:419`、`:1256`。 |
| REQ-087 | `PARTIAL` | M3.C | 引文有六项。抽珠音效和风剑有实证，图鉴、五档珠、超过三颗的承接演出未全部闭环。不能只验图鉴和声音。`00:164`、`00:165`、`00:166`。 |
| REQ-088 | `PARTIAL` | M1.D | 稀有度及本征层数会写入实际珠；未证所有珠种、尤其传奇珠均符合所述 1～5 层及同行演出要求。特殊属性另遵 REQ-170 单层。`src/ui/workshop_hud.js:380`。 |
| REQ-089 | `PARTIAL` | M2.C | 有稀有度和接珠槽；缺五档金属实珠对照及多于三枚时每枚去向和实际落珠动画。`src/ui/gacha_ceremony.js:150`、`src/game_phase.js:4794`。 |
| REQ-090 | `PARTIAL` | M1.D | 星级与精炼规则已有。缺普通局与百层战役初、中、末实际构筑评分分布，不能靠封顶推断后期可读。`src/ui/bullet_card.js:350`、`01:60`。 |
| REQ-091 | `IMPLEMENTED_IN_CODE` | M2.C | 出口根据实际珠距计算、平滑更新并绘制辉光。`src/ui/gacha_ceremony.js:1330`、`:1408`、`:5450`。 |
| REQ-092 | `PARTIAL` | M1.C | 持久/临时值、衰减、全槽至少 1、游走加成均有实现，普通 Fever 测试 8/8；战役目前首发 6 后转 10，未实现总装锁定的第二次 8。`src/plinko_fusion.js:86`、`:271`、`:386`，`01:57`。 |
| REQ-093 | `PARTIAL` | M3.C | 合成与采样路径均存在；缺响度匹配的同段试听，不能由轨数或资源大小证明织体和过渡改善。`src/audio.js:544`、`00:170`。 |
| REQ-094 | `PARTIAL` | M2.D | 复合弹有统一绘制入口，图鉴也有预览；缺金属展示球与高速多元素弹同场比较，以及所有超凡效果逐项演示。`src/render/composite_ammo_visuals.js:1661`、`src/ui/bullet_card.js:2070`。 |
| REQ-095 | `PARTIAL` | M3.B | 无整页纵滚的样式契约测试通过；缺当前真理之书长列表在真实手机上可达最后一项且可返回的证据。`tests/validate_v151_ui_shell_noscroll.mjs`、`02:158`。 |
| REQ-096 | `PARTIAL` | M1.C | 三工位已分流，测试可区分三席、四席；工坊是否来自实有设施、每席场景是否按背景搭建，仍非全部落地。`tests/validate_v161_forge_boss_table.mjs:249`、`02:75`。 |
| REQ-097 | `PARTIAL` | M3.B | 战斗顶栏旧工具条已隐藏；“每回合”被 REQ-124“不要每回合都出商人”修订。缺真实到访立绘、出现演出和第四席可退的连贯证据。`src/ui/regrind_entry.js` 的 `update()`、`00:174`。 |
| REQ-098 | `PARTIAL` | M3.A | 已有拦截输入的遮罩；开抽屉、叠其他模态、左右黑边和旋屏组合下的透点/裁切未证。`src/ui/hud.js:2171`、`00:175`。 |
| REQ-099 | `CONFLICT` | M3.B | 机械座、滑轨和手势成立，但 LCD 的值含基础首发，标签却叫“连射”。与 REQ-041 的额外次数口径冲突，`01` 未裁决。`src/pixel/emplacement.js:44`、`src/ui/hud.js:2793`。 |
| REQ-100 | `IMPLEMENTED_IN_CODE` | M3.B | 详情按维度显示标题、星级、属性图标数量，点击才展开释义。气泡关闭及小屏边界有定向验证。`src/ui/bullet_card.js:1541`、`:1627`。 |

## 逐条明细 · REQ-101～150

| REQ | 唯一状态码 | 包 | 核对结果与证据 |
|---|---|---|---|
| REQ-101 | `PARTIAL` | M3.A | 演出、场景 UI、信息呈现和独立剧情线已分归 M3/M4；缺当时三组各自遍历全游戏的结果与覆盖清单。`00:183`、`01:99`。 |
| REQ-102 | `DESIGN_LOCKED_IN_MASTER` | M3.B | 规则分行编号、数值按伤害类型着色，并以长中文不截字验收。`00:184`。 |
| REQ-103 | `DESIGN_LOCKED_IN_MASTER` | M3.B | 图鉴预演须留弹道观察距离，多效果分别轮播，不能贴脸一帧结算。`00:185`。 |
| REQ-104 | `PARTIAL` | M3.B | 半行截字已登记；缺具体页面修前/修后同版证据，以及“先修这个 bug 发一版”的对应发布凭证。`00:186`、`02` M4.C。 |
| REQ-105 | `DESIGN_LOCKED_IN_MASTER` | M4.A | 人物、立绘、地形、敌人/Boss、渐进解锁和 ECA 已有空间路线及内容分包，未签百层实玩。`00:187`、`02:178`。 |
| REQ-106 | `PARTIAL` | M3.A | 移动视口门已定，但“这个 bug”没有绑定原图、具体页面与当前触控复现。`00:188`。 |
| REQ-107 | `DESIGN_LOCKED_IN_MASTER` | M3.B | 锁定行商只卖货、不做换装和钉盘管理；当前商人模式也有跳转到局内摊位的分流。`00:189`、`src/ui/marble_shop.js:234`。 |
| REQ-108 | `PARTIAL` | M3.B | 阶段商店已有直购阵型；旧弹珠商店模块仍能构建“抽钉盘券”页。旧顶栏隐藏，不能反推所有可达入口都已退役。`src/data/stage_shop_catalog.js:572`、`src/ui/marble_shop_pinboards.js:243`。 |
| REQ-109 | `DESIGN_LOCKED_IN_MASTER` | M4.B | 行商依真实通路，晶化活体远攻要有来源和预警，保留现有战斗规则，不新增通用玩家 HP。`00` 第一、三节，`00:191`。 |
| REQ-110 | `PARTIAL` | M1.C | 默认技能/连射槽和购买强槽的规则已收编；缺解锁回溯、分裂后在非左下位置真正触发的多局样本。`00:192`、`src/data/stage_shop_catalog.js:617`。 |
| REQ-111 | `PARTIAL` | M1.D | 技能联动和可购钉板组件都有实现；缺对原先“鸡肋”的各模块逐项证明正常局可获取、可触发、有收益。`src/data/stage_shop_catalog.js:583`、`00:193`。 |
| REQ-112 | `PARTIAL` | M4.C | 最终多维验收和剧情独立已有责任；两次阶段发版、两模块各轮对抗、验后再做 UI 的实际阶段凭证不全。`00:194`、`01:99`。 |
| REQ-113 | `PARTIAL` | M3.A | 原文仅“又是uibug”。已要求追回原入口和截图，但没有证据可据以判具体问题已修。`00:195`、冻结台账 REQ-113。 |
| REQ-114 | `PARTIAL` | M3.B | 机械换弹已有定向回归；缺该轮多发 UI 问题的根因复盘及一条能稳定击中旧问题的关联反例。`00:196`、`tests/validate_v151_diegetic_cannon.mjs`。 |
| REQ-115 | `PARTIAL` | M1.C | 同店出售钉盘和拖拽符文均有代码；旧抽券支路隔离及玩家从获取符文自然学会手动同化未证。`src/data/stage_shop_catalog.js:572`、`src/ui/pinboard_infusion.js:264`。 |
| REQ-116 | `DESIGN_LOCKED_IN_MASTER` | M3.B | 最矮手机视口仍须看见筛选后的列表，能选择、返回，不许页签挤没内容。`00:198`、`02:158`。 |
| REQ-117 | `IMPLEMENTED_IN_CODE` | M1.C | 锻造消费分档概率、好区倍率、中心双升、催化品质及元素偏向，未升阶走本档处理。S 级保证值进入实际升阶判断。`src/combat/rune_forging.js:17`、`:902`、`:1256`。 |
| REQ-118 | `PARTIAL` | M2.C | 炮体有后坐和机械弹座；仍缺正式战斗发射瞬间不被独立 UI 板遮住的实机画面。`src/ui/bullet_showcase.js:631`、`src/ui/hud.js:2647`。 |
| REQ-119 | `IMPLEMENTED_IN_CODE` | M2.D | 穿透走独立尖形绘制分支，不再按普通球绘制；V16.7 检查了枪尖和核心。`src/render/composite_ammo_visuals.js:382`、`:1680`。 |
| REQ-120 | `PARTIAL` | M1.C | 有融合提交和候选归档；“研磨后直接继续”的原主弹、取消、满库及刷新仍缺逐 ID 守恒，满库另见 REQ-023。`src/plinko_fusion.js:1381`、`:1440`。 |
| REQ-121 | `PARTIAL` | M3.B | 图鉴画廊和模拟器存在；未证各超凡说明、实际效果、播放速度、无遮挡面积逐枚匹配。`src/ui/bullet_card.js:2070`、`src/ui/bullet_showcase.js:612`。 |
| REQ-122 | `PARTIAL` | M1.D | 三方向包、评分、子剑已有实证；需复核不可弃遗物及 10 穿透约 2.5 星。50% 纯净被 REQ-153“减少到30%”替代，概率精炼超凡被 REQ-170 的唯一来源替代。`00:204`。 |
| REQ-123 | `DESIGN_LOCKED_IN_MASTER` | M3.B | “右对齐、滑轨在卡内”保留为**采用卡片方案时**的条件，不误约束已改用实体弹座的布局。`00:205`。 |
| REQ-124 | `PARTIAL` | M1.A | 普通局第四席能缺席；战役商队启用仍受存活城市数驱动，未完全做到按真实可行通路到访。`src/world_sim/campaign/fog_clues_legend.js:374`、`:688`，`01:40`。 |
| REQ-125 | `PARTIAL` | M0.A | Hydrogen 的同线指定后来被 REQ-142“swarm换成deepseek”更改，但同一引文中的钉子、拖拽、碰撞、能量球未撤回。只归档模型名不足。`00:207`、REQ-126～128。 |
| REQ-126 | `PARTIAL` | M1.C | 拖符文与范围预览有实现；缺无直接闪电钉、仅冰火融合产闪电、多层收益及无扫光阻塞的一组联验。`src/ui/pinboard_infusion.js:28`、`:264`。 |
| REQ-127 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 明确要求 Boss 进场前后逐 ID 比可见敌人与碰撞体，不以画面上仍有贴图判存活。`00:209`。 |
| REQ-128 | `PARTIAL` | M2.C | 悬浮再吸附的时序已有；缺能量数量、额外连射增量和 LCD 三者可被玩家区分的证明。`src/effects/particles.js:1685`、`src/ui/hud.js:2793`。 |
| REQ-129 | `DESIGN_LOCKED_IN_MASTER` | M3.B | 满量投料的内部列表必须滚动，375×667 的确认、取消按钮仍可达。`00:211`。 |
| REQ-130 | `PARTIAL` | M1.D | 已有转化效率及阶梯成本；缺按用户描述重放第 14 回合全融，并说明新规则把 33 伤害/25 连射改成什么结果。`src/plinko_fusion.js:1089`、`01:60`。 |
| REQ-131 | `PARTIAL` | M1.C | Boss 免费三选一及按回合分档有真实入口；战役按空间挑战强度定档、重放不重复领奖未充分得证。`src/ui/boss_pack_reward_ui.js:63`、`:82`。 |
| REQ-132 | `PARTIAL` | M2.D | Boss 意图、动作和护盾反馈已有代码；缺各类机制不看文字即可识别的同屏验证。`src/combat/boss_turn_actions.js:247`、`02:136`。 |
| REQ-133 | `IMPLEMENTED_IN_CODE` | M1.C | 按火力、弹道、元素三维逐点降低转化效率；Fever 有点火延迟和对应能量表，不靠硬限每炉投料颗数处理膨胀。`src/plinko_fusion.js:74`、`:1089`、`src/ui/plinko_fusion_ui.js:1849`。 |
| REQ-134 | `IMPLEMENTED_IN_CODE` | M1.C | 六锤硬上限、六条记录、最终级别和第七锤拒绝均有证据。`src/combat/rune_forging.js:28`、`:1122`，`tests/validate_v161_forge_boss_table.mjs:123`。 |
| REQ-135 | `PARTIAL` | M2.D | Boss 专属血条已接，常见穿透/反弹标签与黑烟有定向检查；实际持续伤害仍有文字，且投入 UI、音效未整体验收。`src/ui/boss_souls_bar.js:317`、`src/combat_system.js:5203`。 |
| REQ-136 | `PARTIAL` | M3.A | 三/四席、跳过给局内碎片有回归。未证真实战场背板、实体操作承诺点及商人退出后续选在同一局全部成立。`tests/validate_v161_forge_boss_table.mjs:245`、`00:218`。 |
| REQ-137 | `IMPLEMENTED_IN_CODE` | M1.D | 有逐回合战术动作循环，移动间隔与行动节拍分离；测试验证当轮意图确实执行。`src/combat/boss_turn_actions.js:167`、`:405`。 |
| REQ-138 | `PARTIAL` | M0.A | 记录了按序完成历史 T1～T3 的义务，未把“剩余内容”绑定到当时的具体清单及回执。`00:220`、`01:99`。 |
| REQ-139 | `PARTIAL` | M2.C | 独立交互物件要求保留；摆在桌上的构图被 REQ-148“更多应该类似于一个环形场景”修正。同场景真实热点与用途尚未完整验证。`00:221`、`02:122`。 |
| REQ-140 | `PARTIAL` | M3.C | 已有实际 Foley，V16.3 验到 22 槽、44 个 OGG；这不能证明用户指出的 MIDI 听感已由合适音源和编配改善。`src/audio.js:613`、`tests/validate_v163_workbench_foley_orbs.mjs:143`。 |
| REQ-141 | `IMPLEMENTED_IN_CODE` | M2.C | 能量球按自身速度追踪移动目标，只绘自身轨迹及抵达反馈，无球到球的拉丝导线。`src/effects/particles.js:1728`、`src/game_phase.js:4672`。 |
| REQ-142 | `DESIGN_LOCKED_IN_MASTER` | M0.A | 同轮后续机制线改 DeepSeek 的范围已保留；不追溯改写已完成的其他专项。`00:224`、`01:99`。 |
| REQ-143 | `PARTIAL` | M1.C | 四设施、部件上限、材料/符文门槛已设计；缺每一项升级从基础弱化档到实际消费者的逐件验证。`00` 第三节、`02:75`、`docs/design/v17_facility_upgrade_system.md`。 |
| REQ-144 | `PARTIAL` | M1.D | 有机制和节奏审计资料；逐机制真实首见、空窗/过载和导演调节的同版本量化结果仍不全。`docs/design/v17_mechanics_pacing_director_audit.md`、`01:60`。 |
| REQ-145 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 要求每个页面动作能传递具体玩法信息，并分别验辨识、背景风格、材质和误触。`00:227`、`02:148`。 |
| REQ-146 | `CONFLICT` | M2.D | 总装验“两层、主弹加左右小弹”；实际两层只发一枚 40% 副弹。REQ-171 确认伤害份额，不足以裁定左右分布。`00:228`、`src/combat/attribute_scaling.js:485`。 |
| REQ-147 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 先做一个普通局环形工位或战斗真屏，取得主理人确认再推广。`00:229`、`02:148`。 |
| REQ-148 | `PARTIAL` | M2.C | 环形空间及车尾工位已锁；旧圆桌仍有通过自身断言的实现，缺真实空间弧度、设备尺度和操作方向的同屏验收。`tests/validate_v161_forge_boss_table.mjs:254`、`02:122`。 |
| REQ-149 | `PARTIAL` | M4.A | 战役身份、物件来源和解锁顺序有设计；未证用户从正常首页就能选中 100F，体验第一段解锁，不用调试开局。`00:231`、`02:178`。 |
| REQ-150 | `PARTIAL` | M1.C | 特殊属性不可拆有代码、有激光反例；钉盘编辑、购买、返回及禁直接同化的完整普通局路径未联合验证。`src/plinko_fusion.js:578`、`:798`，`00:232`。 |

## 逐条明细 · REQ-151～200

| REQ | 唯一状态码 | 包 | 核对结果与证据 |
|---|---|---|---|
| REQ-151 | `PARTIAL` | M3.A | 仍缺原橙箱截图与触发条件。包、护盾、同化音画已有部分代码，R1 稀有珠回归未全过，不能由地形已有画法倒推原箱子已修。`00:238`、V16.6 测试第 68 行。 |
| REQ-152 | `PARTIAL` | M2.D | 有护罩状态和 Boss 姿态；缺玩家根据材质或动作识别不同词条、盾和释放的验收。不能把 V16.6 未执行到的最后一段报通过。`src/entities/enemy.js:6120` 附近的护盾绘制、`02:136`。 |
| REQ-153 | `PARTIAL` | M1.C | 约 30% 纯净、五张包图、同化回响和缩圈检查通过。R1 史诗及以上断言通过，随后稀有珠数量断言失败；舱内存在不等于玩家实际出货。`tests/validate_v166_terrain_boss_packs_rarity.mjs:67`、`:68`。 |
| REQ-154 | `PARTIAL` | M2.D | 一至四词条可分配至不同解剖部件；缺各基座、Boss 的真实组合图与小尺寸可辨性，不能只统计部件数。`tests/validate_v167_pack_gacha_pierce_grafts_rune_ui.mjs:25`、`02:136`。 |
| REQ-155 | `IMPLEMENTED_IN_CODE` | M1.C | 已购包从工坊传进分馏，舱体按包内种类和频数分配，结算应用稀有度，不只是替换横幅。`src/ui/workshop_hud.js:366`、`:380`、`src/ui/gacha_ceremony.js:305`。 |
| REQ-156 | `PARTIAL` | M2.D | 穿甲外形成形，锻后也有配置入口；缺用户要求的手感、全局 UI 和材质统一的实机验收。`src/render/composite_ammo_visuals.js:1680`、`src/ui/rune_anvil_ui.js:2328`。 |
| REQ-157 | `PARTIAL` | M3.B | 锻后可“立即镶嵌”，亦有其他配置入口；未证从自然获得符文、配置、返回原流程的可用性和整体材质。`src/ui/rune_anvil_ui.js:2331`、`00:244`。 |
| REQ-158 | `PARTIAL` | M4.C | 有历史部署记录；Git 曾触发或可能触发 Railway，不等于目标提交部署成功。缺目标版本部署与线上核对。`TODO.md:6`、`00:245`。 |
| REQ-159 | `PARTIAL` | M3.A | 炮体和炮座实现存在，但“进去就看不到”是初始镜头、遮罩和布局问题，缺首入窄屏实机帧。`src/ui/hud.js:2647`、`00:246`。 |
| REQ-160 | `PARTIAL` | M3.A | 有组件规范与部分逐页映射；没有每个页面的设计意图、实际消费者和同版截图全表。`01:75`、`02:148`。 |
| REQ-161 | `PARTIAL` | M0.A | 已区分工作树、提交、部署；未把全部半成品或已做未上线功能绑定到具体版本和部署凭证。`02:19`、`01:98`。 |
| REQ-162 | `PARTIAL` | M3.A | 文字、右侧链条锚点和宽度自适应有明确验收项；未绑定原图与三种宽度的同页面修后图。`00:249`、`02:148`。 |
| REQ-163 | `PARTIAL` | M3.C | SW 有资源写缓存路径。缺首开预下载、二开断网、仅拉变化资源、热更失败恢复和进度呈现的一组真实请求记录。`sw.js:84`、`:124`、`02:168`。 |
| REQ-164 | `PARTIAL` | M3.A | 三实物热点、悬名、窗边行商、战场渐变背板、读数与按钮区分均登记；普通局真实画面、NPC 字级及三次转场未完整验。`00:251`、`02:148`。 |
| REQ-165 | `PARTIAL` | M3.A | “样板图由我确认再扩页”已锁。`00:252` 说 PWA 并行，但 `02:170` 又以前置 M3.B 描述整包；缺不等待全量 UI 的进度条交付节点。 |
| REQ-166 | `DESIGN_LOCKED_IN_MASTER` | M4.B | 筛选页、首页背景及其他素材要区分本地自造、混装与原厂，落实到标志器物、材料和工法。`00:253`、`01:16`。 |
| REQ-167 | `PARTIAL` | M3.A | 背板人物、分馏/锻造朝向、字影、商人立绘均有归属；缺同一张正常局画面验证四项。`00:254`、`02:148`。 |
| REQ-168 | `DESIGN_LOCKED_IN_MASTER` | M4.B | 科技文化历史、物件原理、概念图、样板认可、批产的先后关系保留；不是先产整套 UI 再解释。`00:255`、`00` 第一节。 |
| REQ-169 | `IMPLEMENTED_IN_CODE` | M1.D | 尺寸按分档剖面做有限增长，各属性有层阶 VFX。原举例 100 层被 REQ-171“最多50”修订，现行 50 层有单调性和上限检查。`src/combat/attribute_scaling.js:885`、`src/render/composite_ammo_visuals.js:146`。 |
| REQ-170 | `IMPLEMENTED_IN_CODE` | M1.D | 当前配方和发射规则有巡回子剑、回鞘重索敌、属性 VFX、按反弹折射、三特殊单层、确定性浓缩和两种真实超凡来源。`src/combat/ammo_refinement.js:2112`、`src/combat/collision.js:523`、`src/ui/gacha_ceremony.js:571`，V17.1 31/31。旧券错误承诺另记 REQ-061。 |
| REQ-171 | `IMPLEMENTED_IN_CODE` | M1.D | 九普通属性 50 层、阶梯注入、溢层词条、专属强化、毒按伤害本金衰减、散射每层 20% 均有当前验证。`src/combat/attribute_scaling.js:485`、`:643`、`src/combat_system.js:6467`，V17.2 33/33。两层左右分配另记 REQ-146。 |
| REQ-172 | `PARTIAL` | M3.B | 精炼在弹药库，已有实际点击消费者；概念图集是否发布为可供用户审阅的版本未证。`src/combat/ammo_vault.js:957`、`:995`、`00:259`。 |
| REQ-173 | `PARTIAL` | M3.C | 图集 Hub 与检查要求存在；缺用户实际打开的 HTML 版本、图片请求成功和正文已渲染的对照。`00:260`、`scratch/independent_acceptance_audit_20261209.md:146`。 |
| REQ-174 | `DESIGN_LOCKED_IN_MASTER` | M4.B | 能源、结构、材料、公差、维修和反例先于概念图，混装“能跑”不能取代原理核算。`00:261`、`01:16`、概念方法卷 §2。 |
| REQ-175 | `DESIGN_LOCKED_IN_MASTER` | M4.B | 从居民一天的劳动、食水、燃料、环境、病害和日用品反推服装与文化；有 12 类活动的专项核查。`00` 第一节、`scratch/independent_acceptance_audit_20261209.md:40`。 |
| REQ-176 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 同风格先过场景、器具、战斗动效、打击感和辨识度，再扩产。`00:263`、`02:148`。 |
| REQ-177 | `DESIGN_LOCKED_IN_MASTER` | M0.A | 派工前定方法、里程碑、清单，完成后按原标准验概念；概念工程与生产工程分开。`00:3`、`:264`、`02:202`。 |
| REQ-178 | `DESIGN_LOCKED_IN_MASTER` | M2.C | 车载、另驮和驻地重件分账；分馏曲柄、传动和材料走向须可解释。`00` 第一、二节，`02:122`。 |
| REQ-179 | `DESIGN_LOCKED_IN_MASTER` | M2.C | P-7 区分外部封闭机匣与开盖后的游戏化腔内视图，不把整块裸钉盘当车载外壳。`00:25`、`02:122`。 |
| REQ-180 | `DESIGN_LOCKED_IN_MASTER` | M4.B | 装置、发射器、商队、族群、城镇及原厂设施均保留升级和生命周期要求；四种外观与设施状态正交。`00:15`、`:267`、`01:90`。 |
| REQ-181 | `PARTIAL` | M2.C | 已指定 BP-01、出口、动力和机匣的核对标准；没有准确绑定当轮“这个不对”的图与修订图。`00:268`、冻结台账 REQ-181。 |
| REQ-182 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 独立文化科技审查与全套 UI 准入是两票；现有专项审计明确不能由概念通过代签实机。`scratch/independent_acceptance_audit_20261209.md:188`、`01:75`。 |
| REQ-183 | `DESIGN_LOCKED_IN_MASTER` | M0.A | 可修缺陷与待裁决问题分开，历史图文裁决和新 D-01～04 各有位置。`01:101`、`00:270`。 |
| REQ-184 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 1A～5A 被保留；维斯帕只是外围锚点，不能代替四圈五摊所有经营者。`00:17`、`01:13`、`:110`、`02` M4.A。 |
| REQ-185 | `PARTIAL` | M2.D | 已有 3D 像素可行性研究和 RD 样机；尚无正式入口的同场敌人、实弹 A/B。主画布仍取 2D。`src/core.js:265`、`01:69`、`02:136`。 |
| REQ-186 | `PARTIAL` | M2.B | 晶石障碍的碰撞、盾、掉落/SP 有依据；零自产光、随坡生根和同帧遮挡仍未在正式画面合验。`01:70`、`:71`、`02:112`。 |
| REQ-187 | `DESIGN_LOCKED_IN_MASTER` | M1.D | 原对象就是桌游推演，已找到三种画像和逐回合报告；其设计价值被锁定，不将纸面结果报成实玩。`scratch/tabletop_playthrough_polish_20261210.md:162`、`:232`。 |
| REQ-188 | `PARTIAL` | M0.A | 三份总装及独立 288 条对账已具备；本次发现的 7 条冲突说明“无遗漏且已实现”的最终目标尚未达到。`00:65`、`02:202`、本报告阻塞清单。 |
| REQ-189 | `PARTIAL` | M4.A | NPC 初遇次序、从少量设施起步已锁；三五十年被 REQ-211“70 到 150 年”修订。缺真实战役连续触发逐件解锁而非一次全开的证据。`00:12`、`01:38`。 |
| REQ-190 | `PARTIAL` | M4.A | 个人实验舱、异地重生、基础钉板和缺胆冷炉有设计；缺一条普通战役路径验出生地、设施 UID 及不可误用冷炉。`00:15`、`01:90`。 |
| REQ-191 | `DESIGN_LOCKED_IN_MASTER` | M4.B | 晶石能源、时代工艺、建筑装置和研磨物理有统一上层正典与 R-15 数值来源。`00` 第一节、战役 04、概念方法卷 §2。 |
| REQ-192 | `PARTIAL` | M1.A | 跨世板块、音叉和非直线路线已入框架；缺从不同出生点靠提示、冒招怪风险绕路回核心的真实连续回放。`00:279`、`02:51`。 |
| REQ-193 | `PARTIAL` | M4.B | 内环人类、异种和可预警远程行为已区分；未证玩家在自己的发射阶段前能实际读懂、应对该攻击。`00:280`、`01:45`。 |
| REQ-194 | `DESIGN_LOCKED_IN_MASTER` | M4.B | 安全白胚加工、受控极化、碰撞释能、退极化分属不同物态与能量账户，回答了车削为何不等于战斗撞击。`00:13`、战役 04 的晶石物理章节。 |
| REQ-195 | `PARTIAL` | M4.A | 四圈、海边支线、外围三精英和真实部件均锁定；缺三次取得、安装及熟练度演出有别的真实路线。`00:14`、`:15`、`02:178`。 |
| REQ-196 | `PARTIAL` | M4.A | 已定义居民供给、音叉引怪和据点协防；缺正常行军中失去供方后不再有食物、追兵仍按位置追踪的反例。`00:283`、`02:178`。 |
| REQ-197 | `PARTIAL` | M1.A | 有路线入队、迷雾和聚落数据；缺先见匿名遗址、后得证词改名，再跨世凭地标重定位的连续证据。`src/campaign/world_march_runtime.js:107`、`00:284`。 |
| REQ-198 | `PARTIAL` | M1.A | 热流、微板块与地貌演化有基线；缺某一块挤压至迁移后山谷位置变化且核心深锚不漂的逐格实证。`00:285`、`02:51`。 |
| REQ-199 | `PARTIAL` | M1.A | 有原厂 UID 账本；未贯通便宜维修、自造、出土、玩家升级以及下世拾回同一件升级物。`src/world_sim/campaign/island_canon_init.js:450`、`01:90`。 |
| REQ-200 | `PARTIAL` | M4.A | 口述/文字传说、内环冷兵器和非枪械防卫已进正典；缺实际传播、失传、考古恢复及不引入额外玩家承伤系统的联验。`00:287`、`01:39`、`:45`。 |

## 逐条明细 · REQ-201～248

| REQ | 唯一状态码 | 包 | 核对结果与证据 |
|---|---|---|---|
| REQ-201 | `PARTIAL` | M4.A | 封洞、尾随、证人和敌意被收编；战役 06 §4 另有围城后解锁**己方协防晶石巨人**，M4.A 的出站门并不要求玩家取得控制匣并实际召唤。`00:293`、`02:178`、战役 06 第 286、292 行。 |
| REQ-202 | `PARTIAL` | M4.A | 无主角时的世界演化和匿名破城有实现，但商路仍依存活城数，证词是否真能丢失或仅留文本也未闭环。`src/world_sim/campaign/fog_clues_legend.js:594`、`:688`，`01:39`、`:40`。 |
| REQ-203 | `PARTIAL` | M1.A | 低密度推进、清屏赶路、侧翼和路线接线存在；城镇转换、真实世界回写、战役终局仍未形成完全空间驱动的链，阿刻判断仍含 R100。`src/world_march/continuous_march_engine.js:16`、`src/core.js:653`、`01:33`。 |
| REQ-204 | `DESIGN_LOCKED_IN_MASTER` | M1.A | 先建立 WorldCellRecord 和回写，再连接战斗移动，依赖顺序明确。`00` 第四节、`02:51`。 |
| REQ-205 | `PARTIAL` | M1.A | 格地形、敌池、设施、雾与 Boss 偏好已有基础；缺从环境线索主动寻 Boss、地形限制站位、跨世重建且不按固定回合召唤的整局证明。`src/world_sim/campaign/cell_adapter.js:184`、`src/core.js:653`。 |
| REQ-206 | `IMPLEMENTED_IN_CODE` | M1.A | 可视化 Demo 是仓内独立可运行入口，直接创建真实世界会话并绘格、聚落、商队、首领。该条问的是 Demo，不是主游戏接线。`tools/world_march_lab/index.html:295`、`tools/world_march_lab/main.js:86`、`:139`。 |
| REQ-207 | `PARTIAL` | M1.A | 有预热和多点生命播种；缺多个种子的开局稳态、定期适生群落出现和长期不过密的联合分布。D-01 仅在实测与目标不兼容时才需要拍板。`src/world_sim/campaign/island_canon_init.js:276`、`:328`，`01:105`。 |
| REQ-208 | `PARTIAL` | M1.A | 18 行/格、清屏推进 4～6 行已设定；未证当前可走陆地面积、实际过格次数分布及故事行程和地形变化相称。`src/world_march/continuous_march_engine.js:16`、`02:55`。 |
| REQ-209 | `IMPLEMENTED_IN_CODE` | M1.A | 人类不是只在内圈播种。本次三个新会话种子均得到外围 3 个、Beta 圈 2 个聚落，与按热生态位落点的生产代码一致。`src/world_sim/campaign/island_canon_init.js:276`、`:343`。 |
| REQ-210 | `PARTIAL` | M1.A | 地质、风温和迁徙已有规划，但缺从同一次挤压到气候再到生物迁移的实测链。70×70 是备选，后续 REQ-212 明确提出“做成 60×60”。`src/world_sim/campaign/constants.js:4`、`00:302`。 |
| REQ-211 | `PARTIAL` | M1.A | 存在分段跨世演化；未证同一气候变化对小部落迁徙死亡、大部落存续及后世地层产生所要求的差异。`src/world_sim/campaign/cross_era_drift.js:1216`、`02:51`。 |
| REQ-212 | `PARTIAL` | M1.A | 网格是 60×60，商队有实体；“两城存活”仍可置通商为真，不能保证安全通道、敌对部落和 Alpha 伤害都约束交易。`src/world_sim/campaign/constants.js:4`、`src/world_sim/campaign/fog_clues_legend.js:688`，`01:40`。 |
| REQ-213 | `IMPLEMENTED_IN_CODE` | M1.A | 按实际采出比例增加文明度，格记录 Alpha/Beta 份额，邻接 Alpha 可侵入开采空隙；采矿由世界更新调用。`src/world_sim/campaign/crystal_mining.js:179`、`:189`、`:198`，`src/world_sim/campaign/cell_adapter.js:456`。 |
| REQ-214 | `PARTIAL` | M1.A | 已有采掘和文明转化两级门槛；缺跨多世样本证明不会生态过盛，也没有把资源耗尽与恢复分布验完。`src/world_sim/campaign/crystal_mining.js:157`、`:189`。 |
| REQ-215 | `PARTIAL` | M4.A | 已能从采矿、破城等事件生成带坐标及原因的故事；还不能保证每类故事都保留真实见证者、世代和前后状态。`src/world_sim/campaign/crystal_mining.js:237`、`src/world_sim/campaign/fog_clues_legend.js:625`、`01:39`。 |
| REQ-216 | `PARTIAL` | M4.A | 知识、传说和来源接口有设计及部分写入；缺普通常识与署名传奇各自的传承/失传，以及在地图、交易、ECA 的实际读取。`src/world_sim/campaign/crystal_mining.js:224`、`00` 第四节。 |
| REQ-217 | `DESIGN_LOCKED_IN_MASTER` | M2.A | 已保留指定四视图 sprite-stacking 研究路径和契约；它不是与 RD 正式后端并列的生产引擎。`scratch/ss_core/STACK_CONTRACT.md`、`scratch/ss_core/stack_renderer.js:18`、`01:69`。 |
| REQ-218 | `PARTIAL` | M2.C | 场景、装置、敌人、弹珠、子弹均有 SS 产物；缺指定来源会话的场景细化任务与各真实接收方、各自结果的一一对应。`00:310`、`scratch/ss_poc/POC_FINAL_VERDICT.md:9`。 |
| REQ-219 | `PARTIAL` | M2.A | 实验内核验证了贴图、光照和分辨率；生产入口还是 Canvas 2D，未把三仪精度、自然地形、敌人还原和大分辨率性能放在同一生产帧验。`src/core.js:265`、`01:69`、`:73`。 |
| REQ-220 | `DESIGN_LOCKED_IN_MASTER` | M2.C | 细节可解释、实机效果、交互引导、性能和玩法均保留为同场景验收条件。`00:312`、`02:122`、`:136`。 |
| REQ-221 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 以六列、两壁、炮口、防线和真实反弹几何约束 st02，概念图只提供不冲突的材质信息。`00` 第二节、`00:313`、`01:61`。 |
| REQ-222 | `PARTIAL` | M2.C | RD-2B 有世界远景样机，RD-5 有另行调研；未证正式停车工坊读取当局岛格而不是另起模拟，也未证明在线生成能力。`01:92`、`02:122`、RD-5 验收书 §2.1。 |
| REQ-223 | `PARTIAL` | M2.D | 已有固定机位母版、轮廓壳和法线/深度路线；样机不能证明指定在线生成来源或正式战斗中同锚点、同遮挡。`01:72`、`02:136`。 |
| REQ-224 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 游戏尺寸和机位先出高细节敌人母版，再简化几何，不能用小格可读性为积木拼接开脱。`00:316`、`02:136`。 |
| REQ-225 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 基座有反弹面，敌形冷边、血量归属、词条遮挡分别验，有同场压力样本。`00:317`、`02:136`。 |
| REQ-226 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 去四黄点、先出纯基座图，兼验 UI 清晰与材质；无需从用户举例推断必须增加新装饰。`00:318`。 |
| REQ-227 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 血条布局、按种属区分基材、三层正交词条已收编；随后的 REQ-228 对质感不满意，并未撤回三层规范。`00:319`、`:320`。 |
| REQ-228 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 用户打回血条和基座材质，验收明确要求重对比，不以先前推荐方案已认可代签。`00:320`。 |
| REQ-229 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 1×1、2×2 等不同足迹要有独立承重、槽口和纹理尺度，不能放大同一基座。`00:321`、`02:136`。 |
| REQ-230 | `PARTIAL` | M2.D | 呼吸、血量分档、异常状态已有专项样机；未证主战场使用真实 HP 与状态时钟驱动、同时叠加仍清楚。`00:322`、`02:136`、`:188`。 |
| REQ-231 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 保留台间隙、允许敌体略越界、从台内露出，用游戏机位验接地和焦点。`00:323`。 |
| REQ-232 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 1×2 与 2×1 分别建模，比较承力、接缝、反弹面，不以简单旋转拉伸交付。`00:324`。 |
| REQ-233 | `DESIGN_LOCKED_IN_MASTER` | M2.D | B 方案必须从台内断面破出，而非从完整外边缘生长。`00:325`。 |
| REQ-234 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 保留 B 的大头骨和同材连接；剔除多余泛光、拼贴感，在小图验证焦点并保留基座凹凸法线。`00:326`、`02:136`。 |
| REQ-235 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 嵌入平面应按真实模型深度和切面遮挡，抬手越墙可见，不作整张二维硬裁。`00:327`、`02:102`。 |
| REQ-236 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 1、3 号调整全侧姿态，2 号检查暗部轮廓分离；指定对象没有被泛化成全体提亮。`00:328`、`02:136`。 |
| REQ-237 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 血槽质感和白字分验，数字可越自身血槽但不能被误读为邻敌 HP。`00:329`。 |
| REQ-238 | `PARTIAL` | M2.D | 原话已批准 B 批量制作，后续有 13 体产物；缺指定 `36e64aad…` 表现层对话实际收件凭证。不能把文件存在当作已同步。`00:330`、冻结台账 REQ-238。 |
| REQ-239 | `PARTIAL` | M4.B | RD-9A 和 RD-9B 两路有实际研究产物；尚未由真实栖地选中生物、再由正式 Boss/精英技能时钟驱动动作。`01:74`、`02:188`。 |
| REQ-240 | `DESIGN_LOCKED_IN_MASTER` | M0.A | 换 Hydrogen 的历史决定有对应记录。生态报告明确 R1～4 仍为 Opus、R5～6 为 Hydrogen，不回改旧轮次。`docs/design/campaign/07_opus_heterogeneous_acceptance_report.md:5`、`:15`。 |
| REQ-241 | `PARTIAL` | M3.C | 出错对象是 **SS-1 工坊预览**。其页面通过 HTTP 读取 decals、workbench、launcher 三份相对 manifest，失败会退回样例。验正式 PWA 缓存不能关闭本条。`scratch/ss_devices/demo_workbench.html:297`、`:488`、`:501`。 |
| REQ-242 | `DESIGN_LOCKED_IN_MASTER` | M2.C | 核心黑箱装置有占屏 60%～75%、390 默认与高精度特写约束，同时受同场预算限制。`00:334`、`02:122`。 |
| REQ-243 | `PARTIAL` | M2.B | 地质结构、六权重、温度、邻接和中间层已有研究；落到同岛生产时，跨块接缝、居民路径、积水、粮仓与收成还未联验。`01:41`、`02:112`。 |
| REQ-244 | `DESIGN_LOCKED_IN_MASTER` | M2.B | 地质与材质算法分研，先用参考图拆出细节检查项，再对照程序结果、耗时和可连续生成性。`00:336`、`02:112`。 |
| REQ-245 | `PARTIAL` | M1.A | 模拟唯一写方已写入宪章；行动适配仍可把活 Alpha 直接写成 Beta，不符合现定的失供、休眠、矿化顺序。该缺口已登记。`src/world_sim/campaign/cell_adapter.js:417`、`01:34`。 |
| REQ-246 | `PARTIAL` | M1.B | 双门、刻录、网络因子已有实现；部分熔炉消费者断网仍获益，账户与晶萃也非原子提交。只有最后载体灭失后的余额处置属于 D-02。`src/campaign/campaign_meta_economy.js:63`、`01:52`、`:53`、`:106`。 |
| REQ-247 | `CONFLICT` | M1.B | 旧存档无需迁移，不等于另开战役应清掉所有同版历史资产。`00:339` 的零继承表述与固定账户/世界恢复行为不一致，`01` 未分情形裁决。`src/campaign/campaign_meta_economy.js:26`、`:45`。 |
| REQ-248 | `PARTIAL` | M4.B | 四条研究线真实存在；机械线十件被退回，研究报告、母版或局部指标不能代替全部科属的实图、可拆解性和程序化复现。`01:74`、`02:195`。 |

## 逐条明细 · REQ-249～288（历史委派）

这些编号审的是**当时委派的具体对象**。表中明确区分“样机有验收书”“设计审计已执行”和“功能进入主游戏”，也不把四次独立失败误记为四次通过。

| REQ | 唯一状态码 | 包 | 核对结果与证据 |
|---|---|---|---|
| REQ-249 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 三个根因均被保留：后台塑料框、程序几何材质贫乏、UI 脱离场景。由普通局实屏比稿，不只更换配色。`00:346`、`02:148`。 |
| REQ-250 | `PARTIAL` | M4.A | 身份、设施来历、环形空间和结局保留；五幕十 Boss 固定排期被 REQ-195 的圈层与 REQ-203“在地图上移动而不是回合”局部替代。实际胜利仍含 R100 条件。`src/core.js:653`、`01:33`。 |
| REQ-251 | `DESIGN_LOCKED_IN_MASTER` | M4.A | 动态生态、热对流、传播和圈层专项有战役 03～07 设计交付，工程消费另归 M1.A。不把设计终审当运行时证明。`00:348`、战役 07 §3。 |
| REQ-252 | `PARTIAL` | M4.C | R1 独立 Opus 会话及 **FAIL** 有终审汇总可追溯；当前 R6 报告不是 R1 当轮逐条证据的原件。战役 07 第 3、15、45 行。 |
| REQ-253 | `PARTIAL` | M4.C | R2 独立会话及 **FAIL** 单列，有分项轨迹；未取得该轮完整原始发现、修订版与复验正文的对应。战役 07 第 15、45 行。 |
| REQ-254 | `PARTIAL` | M4.C | R3 独立会话及 **FAIL** 有记录，后续还检查 R3 缺陷无回退；仍不能用 R6 代替 R3 终审原件。战役 07 第 6、15 行。 |
| REQ-255 | `PARTIAL` | M4.C | R4 为 **7/10 PASS、总体 FAIL**，R4-01/02 后续有复验。缺当轮完整独立报告的原始版本，不能倒填“R4 通过”。战役 07 第 15、37、38 行。 |
| REQ-256 | `DESIGN_LOCKED_IN_MASTER` | M1.A | 行军、生态寻 Boss、机制敌和地形四域的写者及设计卷可追溯，先世界后战斗的依赖保留。`docs/design/world-march/05_opus_acceptance_report_v2.md:15`、`:17`，`02:51`。 |
| REQ-257 | `PARTIAL` | M4.C | 首个指定 Opus 尝试已创建后空退，没有有效终审输出；后续其他验收者的结果不归给首轮。行军终审 v2 第 21 行、冻结台账 REQ-257。 |
| REQ-258 | `PARTIAL` | M4.C | 重开的第二个 Opus 会话同样空退，与首轮是不同记录；无该会话签发报告。行军终审 v2 第 21 行、冻结台账 REQ-258。 |
| REQ-259 | `PARTIAL` | M4.C | 第三次重试也在空退清单，未完成 Opus 敌对终审；不能将三次启动统计为三次有效审计。行军终审 v2 第 17、21 行、冻结台账 REQ-259。 |
| REQ-260 | `CONFLICT` | M4.C | 冻结委派及 `00:357` 指 Neon High；成品记载后续方案 A 授权并由 Hydrogen High 担任独立终审，Neon 是主控。`01:99` 只有通则，没有裁决这条身份差异。行军终审 v2 第 16、20～26 行。 |
| REQ-261 | `DESIGN_LOCKED_IN_MASTER` | M3.A | 找到实际五轨冷审，包括逐项红线、18 AC、图版、实机准入及两项终裁。历史 NO-GO 和后续 1A～5A 分列，不冒充全 UI 解禁。`scratch/independent_acceptance_audit_20261209.md:72`、`:122`、`:160`、`:188`。 |
| REQ-262 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 体素/3D 像素研究用于候选选型，最终以真实敌人与实弹同屏、足迹、光照及性能判断。`00:359`、`01:72`、`02:136`。 |
| REQ-263 | `DESIGN_LOCKED_IN_MASTER` | M2.A | SS-0 具有 Python 基准、JS `StackRenderer`、冻结契约和原型验收书；按原型交付保留，没有将 260 宽 CPU 后端列为正式后端。`scratch/ss_core/stack_renderer.js:18`、`scratch/ss_core/ACCEPTANCE_N0.md` 项 1、`01:69`。 |
| REQ-264 | `DESIGN_LOCKED_IN_MASTER` | M2.C | SS-1 便携三仪、独立炮台、尾板铰链和黑箱原则均有样机及验收；真实停车格、库存和同车接线另属 M2.C。`scratch/ss_devices/ACCEPTANCE_N1.md` 检查项 1、`00:361`。 |
| REQ-265 | `DESIGN_LOCKED_IN_MASTER` | M2.D | SS-2 四谱系十二原型、指定小格、2A 冷边与 Z-70 四角读数有独立样机报告。正式场内压力门仍保留。`scratch/ss_enemies/ACCEPTANCE_N2.md` 终审及复验表、`00:362`。 |
| REQ-266 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 展示球、高速弹、小副弹尺寸和三重空心爆点分别有要求；SS 阶段对齐不能代替主游戏碰撞点。`scratch/ss_ammo/ACCEPTANCE_N3N4.md` 总门禁表、`02:136`。 |
| REQ-267 | `DESIGN_LOCKED_IN_MASTER` | M2.B | SS-S1 的 6×8 子块、九种战场地形和地层/圈层色板已有烘焙专项验收；生产读取逻辑地形而非由图写回。`scratch/ss_terrain/ACCEPTANCE_S1.md` 第一节、`00:364`。 |
| REQ-268 | `DESIGN_LOCKED_IN_MASTER` | M2.C | 指定 390×844 互动沙盒及 G-01～06 有独立 **PASS**；这张票仅属于 SS-PoC，不是生产四阶段贯通。`scratch/ss_poc/POC_FINAL_VERDICT.md:5`、`:11`。 |
| REQ-269 | `DESIGN_LOCKED_IN_MASTER` | M2.A | RD-1 样机可直接核到三个颜色附件及独立深度，实验有性能验收。正式入口仍为 2D，因此不计生产实现。`scratch/rd_pbr_pixel/rd1_engine_lab/pbr_pixel_engine.js:1312`、`src/core.js:265`。 |
| REQ-270 | `DESIGN_LOCKED_IN_MASTER` | M2.C | RD-2 工坊实机实验页有自身 PASS；60%～75% 占屏、PBR 和三步操作引导继续作为移植条件。RD-2 `ACCEPTANCE_RD2.md` 终验结论、`02:122`。 |
| REQ-271 | `PARTIAL` | M2.D | 有 RD-3 三轮验收的合并成品，但本条是**已归档的委派**。缺可将其自身启动、A/B 帧和引导结果与 REQ-272 正式线区分的证据。`00:368`、RD-3 `ACCEPTANCE_RD3.md` §1。 |
| REQ-272 | `PARTIAL` | M2.D | 正式 RD-3 产物和独立审计员活动可见；冻结引文要求的模型发现、建组、`plan.json`、等待回执不能由实验页推出。冻结台账第 2283 行、RD-3 `meta/swarm-retro.md:24`、`00:369`。 |
| REQ-273 | `DESIGN_LOCKED_IN_MASTER` | M2.C | RD-2B 已有远景与老木车样机验收；正式工坊必须消费当局世界、格和朝向，不复制另一座岛。RD-2B `ACCEPTANCE_RD2B.md` 终验表、`02:122`。 |
| REQ-274 | `DESIGN_LOCKED_IN_MASTER` | M2.D | RD-4 有可玩弹球切片及终审记录，三段瞄准、六列、机关均有归属。独立复验写盘失败后由总控补验，不额外声称独立终签。RD-4 `ACCEPTANCE_RD4.md` 验收流程、`01:61`。 |
| REQ-275 | `PARTIAL` | M2.A | RD-5 有调研、离线规范化和可运行观察台；报告明确 `live_api_tested: false`。冻结引文本身截在项目名中，不能由摘要补出未冻结的尾文或实网成功。RD-5 `ACCEPTANCE_RD5.md` §2.1、冻结台账 REQ-275。 |
| REQ-276 | `PARTIAL` | M2.C | BP-01 研磨样机、求解器和复盘均存在；该号冻结引文却是同回合派工、审计员、计划文件和等待指令，缺这组实际回执。冻结台账第 2307 行、RD-6 `meta/swarm-retro.md:1`、`00:373`。 |
| REQ-277 | `DESIGN_LOCKED_IN_MASTER` | M2.B | 60×60 低维世界升为连续地表、生态和生活痕迹的研究有中间层成果，生产验收另有边缘与收成反例。`01:41`、`02:112`、`00:374`。 |
| REQ-278 | `PARTIAL` | M2.D | 59×59 形态、固定正交视角、≤1 px 壳误差和贴图混合均有样机设计；仍缺指定生成来源和正式战斗中同一深度/法线/遮挡的完整证明。`00:375`、`01:72`、`02:136`。 |
| REQ-279 | `DESIGN_LOCKED_IN_MASTER` | M2.B | RD-7 地形线明确相对平坦战斗区与无路荒野兜底，Round 2 曾因接口与荒野车辙退回，复验后有该轮 PASS。RD-7 地形 `ACCEPTANCE_RD7_ROUND2.md` 总裁决、`00:376`。 |
| REQ-280 | `DESIGN_LOCKED_IN_MASTER` | M1.D | 原委派是桌游式模拟，已有三种画像、回合决策和资源账；未拿它替代真实玩家通关。`scratch/tabletop_playthrough_polish_20261210.md:4`、`:162`、`:232`。 |
| REQ-281 | `DESIGN_LOCKED_IN_MASTER` | M2.D | 三体不同呼吸、接地、四档 HP、正交异常与 CPU 节流已归入演出及压力场验收；各项必须由真实状态驱动。`00:378`、`02:136`、`:188`。 |
| REQ-282 | `PARTIAL` | M2.C | RD-8 统一切片有自身 PASS；实际内核仍为四颜色附件，与目标三附件不同。正式同车闭环、满叠粒子密度和整帧预算尚未同时证明。RD-8 `engine/unified_pbr_pixel_engine.js:2743`、`01:69`、`:73`。 |
| REQ-283 | `PARTIAL` | M4.B | RD-9A v1 有确定性生成和组合实验；用户后来明确质量不足，尚缺以实际栖地驱动、按 v2 实图门槛进入可玩敌群。RD-9A `ACCEPTANCE_RD9A.md` 终判、`01:74`、REQ-248。 |
| REQ-284 | `DESIGN_LOCKED_IN_MASTER` | M4.B | RD-9B 有四 Boss、六词条专属动作样例及自身验收；正式接技能时钟、前摇/释放/回震不重复结算另设门。RD-9B `ACCEPTANCE_RD9B.md` 裁决、`02:188`。 |
| REQ-285 | `DESIGN_LOCKED_IN_MASTER` | M4.B | 分会场一有实际人员、研究与方法产物。借用栖地和组合方法，未验证的外部算法不写成事实。分会场一 `FINAL_SUMMARY.md:9`、`:29`，`02:193`。 |
| REQ-286 | `DESIGN_LOCKED_IN_MASTER` | M4.B | 五类差异宿主和独立硅碳支系明确，每种有栖境、运动、承重与可分解母版要求。分会场二 `TAXA_RESEARCH_AND_PROMPTS.md:11`、`02:194`。 |
| REQ-287 | `PARTIAL` | M4.B | 两支机械谱系与十张图确有产物，但 R1 十件均返工；缺返修母版的 59/48px 去名辨认、材质纠错和战场复验。分会场三 `renders/CRITIC_AUDIT_R1.md:3`、`02:195`。 |
| REQ-288 | `PARTIAL` | M4.B | 六功能相、休眠与不可逆矿化已分轴，有源图及合成后指标；局部明度改善不能代替全部功能相、宿主和多状态的 59/48px 盲辨及真实战斗验证。分会场四 `renders/type_c_metrics.json:3`、`renders/type_c_post_composite_metrics.json:2`、`01:74`。 |

**交付边界。** 冷审计已完成，判决为 **BLOCKED**，不是“审计未完成”。报告针对本机 `refactor/v9-milestone1`、HEAD `6e967b7` 及当时可见的未提交工作树。开始和结束时的 Git 状态一致，本地已有改动均保留；未修改源码、文档、索引或测试，未提交、推送、部署或启动开发服务。按提示词的严格只读约定，以上 Markdown 即完整交付正文，未宣称邮差已将它写入 `INDEPENDENT_REQ_AUDIT.md`。