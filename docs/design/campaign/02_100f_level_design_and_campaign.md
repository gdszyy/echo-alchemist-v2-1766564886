# 《Echo Alchemist》100 关战役与关卡体系架构设计

> **文档状态**：Ver 15.1 战略定稿（B 组正典协同版 · 与 `docs/design/campaign/01_overall_story_arc_and_npcs.md`、`docs/world_lore_canon.md`、`docs/ui_architecture/05_bullet_scoring_100f_scaling.md` 100% 口径统一）  
> **目标工程**：`D:\_project\echo-alchemist-v2-1766564886`（严格基于现行 `src/config.js`、`src/spawn_system.js`、`src/wave_presets.js`、`src/combat/damage_calc.js`、`src/combat/ammo_refinement.js`、`src/ui/bullet_card.js`、`src/ui/workshop_hall_ui.js`、`src/music_engine.js`）  
> **核心使命**：将「晶冕纪（后世称永恒时代）永生复制体实验 / 失声首席科学家记忆接续 / Alpha 活性网络与 Beta 不可逆化石矿脉」的世界观正典，转译为**可玩、爽感每 3–5 关跃迁、数值闭环、零破坏现有 20 关基线**的 **五幕 100 关战役 + R101+ 无尽延伸体系**。

---

## 0. 正典对齐与模式兼容边界（Design Contract）

### 0.1 世界观正典与 B 组统一口径（#154 / #156 锁定）

| 约束维度 | 锁定口径 | 关卡与机制转译硬规则 |
|---|---|---|
| **时代与术语** | 旧时代自称「**晶冕纪**」，后世称核心设施与权限门为「**永恒时代**」；主角随身旧时代身份物件称「**共鸣音叉晶钥**」 | 严禁混入非正典姊妹库术语；所有关卡名、机关名、Boss 身份严格承袭 `docs/world_lore_canon.md` 与 `01_overall_story_arc_and_npcs.md` |
| **循环本质** | **非时间倒流 / 非平行世界 / 非宇宙重置**；世界历史真实累积，设施自修复并反复重新播种 | 重开/下一局表现与关卡文案对应「下一具克隆体在固定年龄觉醒，继承前世生存记忆」 |
| **Alpha / Beta 晶石铁律** | **Alpha** 具备 `collector / conduit / reservoir / frontier / dormant` 器官分化；**`ALPHA → BETA` 不可逆，Beta 永不复活** | 宏观地貌严格遵循 `world_sim_crystal_stability_research.md §4.1`：**外缘低活性带 → 活跃 Alpha 外圈 → 中心古老耗尽矿化的巨型 Beta 化石母脉与绝对坐标设施**；战场中任何 Beta 机关均不可复生为 Alpha |
| **6 位核心 NPC 对齐** | 回声伴侣 **回音（Lira）**；5 位同批延后重生的核心锚点：**神秘炼金商·维斯帕（Vesper）**、**工坊守炉人·卡斯帕（Caspar）**、**遗文院记录者·薇拉（Vera）**、**晶灾猎团医官·玛尔塔（Marta）**、**晶辉教团执政官/门誓·库斯托斯（Custos）** | 维斯帕绑定工坊三仪殿第 4 席位；卡斯帕绑定工坊免费炉火与锻铁/熔炉台；库斯托斯出任第四幕终章大首领 `boss_custos`（R80） |

### 0.2 双模式零破坏兼容架构（20 关现行基线 vs 100 关完整战役）

现有 `src/config.js` 采用 4 章 × 5 回合 = 20 回合紧凑标准局（`bossRounds.schedule: [5, 10, 15, 20, ...]`）。为保证平滑演进且**零破坏既有测试套件**，工程引入模式开关 `campaignMode`：

| 模式键 (`campaignMode`) | 总长度 | 首领排期 | 精锐/里程碑节点 | 兼容用途 |
|---|---:|---|---|---|
| **`standard_20f`**（默认兼容） | 20 关（后接无尽） | `[5, 10, 15, 20]`（4 位首领） | R3 商人首访 & 首炼券 | 100% 保持现有全部单测与速通体验零变化 |
| **`campaign_100f`**（本设计核心） | **100 关（5 幕 × 20 关）** | **每 10 关 1 座**：`[10, 20, 30, 40, 50, 60, 70, 80, 90, 100]`（奇数 10 关为幕间中首领，偶数 20 关为幕终大首领） | **每逢奇数 5 关**（R5/15/25/…/95）为「**精锐先锋波 / 晶石节点试炼**」（必出大型 V2 预设阵型 + 遗物祭坛或工坊质变里程碑） | 主线五幕完整叙事战役 |
| **`endless_101+`**（通关延伸） | R101 → ∞ | 每 10 关 1 座「异变首领（Boss Remix）」 | 每 5 关双词缀晶石灾害潮 | 严格接入 Ver 15.1 $C^1$ 对数收敛（$H=60$） |

---

## 第一章：五幕 100 关总蓝图（20 小节 × 5 关 + 无尽延伸接口）

### 1.1 五幕宏观总览表

| 幕次与回合 | 幕名与世界观地理定位 | 视觉地貌与色盘 | 核心晶石战场机关 | 敌人生态与大基底焦点 | 工坊三仪殿 + 维斯帕节奏 | BGM 情绪区间（`music_engine.js` D 小调） | 幕间 / 幕终首领 |
|---|---|---|---|---|---|---|---|
| **第一幕**<br>R1–R20 | **觉醒与余烬边镇**<br>外缘低活性宜居迁徙城邦与焦化 Beta 浅矿 | 焦煤石墙、暖琥珀熔炉灰、暗铁铸轨；侧边装饰带浮现粗犷炼金矿标（`#1a1412` / `#fb923c` / `#a6823c`） | `beta_vein_cluster`<br>**Beta 供能晶簇**（R4 首现，拆晶抢碎片防回盾） | 教学基本词缀（`shield / regen / healer / haste / jump / radiantAegis / livingArmor / deflectShell`）+ V2 `bastion` / `deflector` / `echoSpire` | R3 维斯帕首访赠应急包 + 首炼券；R5 首开熔炉合成；卡斯帕常驻每回合免费 1 炉火；维斯帕此后每 4–5 回合到访 | **觉醒与试探**<br>战斗 98–108 BPM，`intensity 0.35→0.52`；羽管键琴 + 铁砧擒纵为主，哥特簧管弱入 | **R10** 伊格尼斯<br>**R20** 格拉西斯 |
| **第二幕**<br>R21–R40 | **迁徙古道与旧城遗址**<br>第一代重生人类「适应与学习城市」废墟与多轮文明墓群 | 斑驳白灰教学碑墙、青铜坍塌拱廊、苍蓝冷雾；侧边带露出残破晶冕纪刻度铭文（`#111824` / `#38bdf8` / `#94a3b8`） | `alpha_resonant_prism`<br>**Alpha 谐振棱晶**（R22）+<br>`stasis_vat_barrier`<br>**废弃培养仓障壁**（R26） | 群体分裂、吞噬与弹道改造生态：`clone / devour / berserk / armorSpore / energyArmor / siegeBreaker / lowDamageImmune / phaseShield` + V2 `maw / siege / prism / hive / carrier` | R25 维斯帕上架「高密度钉板模块 + 史诗符文」；R28 钉盘达 96 钉满扩；工坊三仪殿进入“熔炉多珠喂养 + 锻铁冲 T2–T3”高频循环 | **苍凉与悬疑**<br>战斗 106–118 BPM，`intensity 0.48→0.65`；玻璃琴 + 立体声失谐铺底 + 乒乓回声加深，营造多轮遗迹回响感 | **R30** 米克罗<br>**R40** 噬神者 |
| **第三幕**<br>R41–R60 | **Alpha 裂隙与失控生态**<br>外圈活跃 Alpha 扩张环带（`collector/conduit/reservoir/frontier` 有机晶脉） | 裂谷紫红活性晶脉、荧光孢雾、雷暴紫电；侧边带出现搏动的能量流光血管（`#170d1f` / `#c084fc` / `#4ade80`） | `alpha_collector_conduit_net`<br>**Alpha 汲能脉网**（R42，断源/切线/炸仓）+ 与谐振棱晶组合 | 生态共生与高速过载生态：全 17 既有词缀满配（`overloadReactor` 放量）+ 新词缀 **`crystalSiphon`（晶石虹吸）** + V2 `gravityWell(3×3)` 压场 | R45 维斯帕开放「超凡淬火触媒（+15% 成功率）」；R50 遗物祭坛必现传说/流派终极遗物；三仪殿节奏偏向“超凡冲 Ⅱ/Ⅲ 阶 + 3×3 词条锁成型” | **狂躁与失控**<br>战斗 116–128 BPM，`intensity 0.62→0.80`；战鼓呼吸 `pumpBus` 强化 + 哥特簧管主奏全开 + 高频电弧空气层 | **R50** 维里迪斯<br>**R60** 特斯拉 |
| **第四幕**<br>R61–R80 | **Beta 化石母脉与自修复圣殿**<br>中心古老 Alpha 耗尽退化的巨型 Beta 化石矿床 + 绝对坐标永生设施外环 | 苍白晶化石柱、黑曜石与冷金黄铜防卫门、蓝青校准激光栅；侧边带转为精密钟表齿轮与权限符码（`#0c1219` / `#67e8f9` / `#d4af37`） | `self_repair_aegis_wall`<br>**晶冕自修复屏障**（R62）+<br>R76 预热 `eternity_auth_pylon`<br>**永恒时代权限锁柱** | 设施机械防卫与双极热核生态：引入新词缀 **`thermalNull`（绝热矿壳）** 与 **`permissionLock`（权限锁定）**；重装/棱盾/相位/低伤免疫高频联防 | R65 维斯帕解锁「遗物共鸣重铸服务（防遗物池抽干）」与「双阶传说符文」；每座首领前 2 回合（R68/R78）维斯帕必现身大补给 | **庄严与压迫**<br>战斗 112–124 BPM（厚重稳压），`intensity 0.68→0.86`；修道院三音圣咏 + 大教堂混响 + 教堂钟鸣主奏，机械威压感拉满 | **R70** 奇美拉<br>**R80** 库斯托斯 |
| **第五幕**<br>R81–R100 | **永恒时代之门与首席之抉择**<br>权限门后的永生实验核心实验室（登记者索引 / 胚体铸床 / 培养仓 / 自修复中枢） | 纯白金光与深空曜黑交错、悬浮透明记忆晶碑、全息星盘穹顶；侧边带映出历代主角无声剪影与日志刻度（`#07080f` / `#fef3c7` / `#e879f9`） | **全机关终极交响**：`eternity_auth_pylon` 常驻 + Alpha 脉网与自修复屏障轮换组合（严守总占格 ≤ 4） | 终局核心守卫与记忆镜像：引入新词缀 **`mirrorArchive`（残响覆写）**；全 V2 大型基底 + 双词缀精英占比升至 45%–55% | R85/R95 维斯帕开启「终极黑市（直接出售已带 Ⅱ 阶精炼胚弹 / 传说全谱符文 / 满级主动技书）」；R99 战前开放「全仪殿终极整备（三席任选其二）」 | **史诗悲怆与决断**<br>战斗 120–136 BPM，`intensity 0.78→1.00`；全编管弦：Sub 八度踏板 + 三共振峰圣咏 + 羽管键琴高速琶音 + 钟鸣高潮；R100 P3 转入肃穆升调终章 | **R90** 奥罗波罗斯<br>**R100** 零号残响·阿刻 |

---

### 1.2 五幕 20 小节（每 5 关一节）逐节推进与体验剧本

#### 第一幕：觉醒与余烬边镇（R1–R20）
> **叙事基调**：主角在固定年龄突发记忆回流，在失声中凭随身密钥辨认出当代粗糙的炼金术实为残缺晶石工程；在卡斯帕与玛尔塔协助下清除焦化矿带初阶畸变体。

| 小节 | 回合 | 场景地貌与机关节奏 | 敌人/预设与词缀解锁 | 工坊/商人/构筑里程碑 |
|---|---|---|---|---|
| **1-1** | R1–R5 | 边镇外墙与灰烬营地；**R4 首次投放 Beta 供能晶簇**（教学“先拆晶再打怪”） | R1–R2 无词缀纯手感熟悉（HP 5→8）；R3 引入 `shield`；R4 预警半强度 `radiantAegis`；**R5 精锐先锋波**（`regen` + 首只精锐双词缀，无 Boss 压死新手） | **R3**：维斯帕首访免费赠「商人应急包」+ 发放 `firstRefineTicket`（首炼券）+ 觉醒主动技 1 槽；**R5**：解锁**倍率熔炉（首合成里程碑）** + 首个遗物祭坛 |
| **1-2** | R6–R10 | 焦化浅矿坑与旧精炼炉道；每 2 回合 1–2 枚 Beta 晶簇 | R6 引入 `healer` & `livingArmor` + 预设 `early_bastion_brace(3×1)`；R8 引入 `haste` & `deflectShell`；R9 引入 `jump` & 预设 `teach_deflection_ward(2×1)`；**R10 首座中首领：熔炉守卫·伊格尼斯** | **R8**：维斯帕第 2 次造访（上架首枚高性价比钉板模块）；**R10 击杀伊格尼斯**：必掉 25 碎片 + 破甲/火焰系主题符文 + 遗物祭坛 + **钉盘扩容至 72 钉（第二行槽位解锁）** |
| **1-3** | R11–R15 | 矿区冷寂裂谷（地热被 Alpha 前缘抽空，寒气弥漫）；Beta 晶簇开始与护盾前排协同 | R12 引入 `clone` / `devour` + 预设 `teach_echo_relay(1×2)`；R13 引入 `armorSpore`；R14 引入 `berserk`；**R15 精锐先锋波**（`bastion_wall` 升级版 + 霜缝前兆杂兵） | **R13**：维斯帕第 3 次造访；**R15**：达成**首次超凡淬火里程碑**（主弹借助 R3 首炼券或熔炉叠层觉醒首个 Ⅰ 阶超凡形态 + 首个稳定 3×3 符文词条成型） |
| **1-4** | R16–R20 | 冻裂矿井深层；Beta 晶簇偏向高排侧翼，考验反弹绕射 | R15–R18 预热 `energyArmor` 与 `prism` 雏形；R18–R19 霜缝小队预演（`jump + regen`）；**R20 第一幕终章大首领：霜晶缝合怪·格拉西斯** | **R18**：维斯帕战前补给（必刷 1 枚冰霜/穿透系符文或模块）；**R20 击杀格拉西斯**：解锁第一幕通关记忆碎片（回音指出“地热并非自然消失”），开启第二幕地图 |

#### 第二幕：迁徙古道与旧城遗址（R21–R40）
> **叙事基调**：跟随薇拉的残缺测绘图踏上古迁徙路线，穿过第一代重生人类的「适应与学习城市」废墟，目睹重复刻着主角容貌特征的旧墓碑与破损教学培养仓。

| 小节 | 回合 | 场景地貌与机关节奏 | 敌人/预设与词缀解锁 | 工坊/商人/构筑里程碑 |
|---|---|---|---|---|
| **2-1** | R21–R25 | 迁徙古道界碑与外城坍塌门楼；**R22 首现 Alpha 谐振棱晶**（1 枚居中偏侧，教学“5 次以下白嫖增伤，6 次过载炸脉冲”） | R20–R22 引入 `siegeBreaker` / `lowDamageImmune` + 预设 `maw_food_chain_v2(2×2)` & `siege_push_line(3×2)`；**R25 精锐先锋波**（`prism_refraction(1×3)` + 谐振棱晶光学考题） | **R23**：维斯帕造访（商品池升级至稀有/史诗为主）；**R25**：达成**首次双超凡联动里程碑**（主弹开启第 2 形态或 1+2 号弹形成双流派互补）+ 精锐遗物祭坛 |
| **2-2** | R26–R30 | 适应城市教学广场与破裂医疗培养区；**R26 首现废弃培养仓障壁（2×1）**，与 Beta 晶簇错位摆放 | R24 引入 `phaseShield` & `hive_incubator(2×3)`；R26 引入 `overloadReactor`；R28–R29 预演 `clone + healer` 增殖潮；**R30 第二幕中首领：裂变母体·米克罗** | **R28**：钉盘满扩至 **96 钉（12 模块槽全开）** + 维斯帕战前补给（倾向雷电/散射）；**R30 击杀米克罗**：解锁“适应城市并非自然城市，而是投放学校”的铁证 |
| **2-3** | R31–R35 | 旧城下层档案馆与断裂导能渠；谐振棱晶 + 培养仓组合出现，考验弹道控次与顶板洗头 | R28–R34 放量 `carrier_launch_deck(3×2)` 与 `gravity_blackout(3×3)` 首演；**R35 精锐先锋波**（双大型基底首现：`deflector + echoSpire` + 培养仓阵地） | **R33**：维斯帕造访（开放“高阶特殊槽扩展与双词缀符文定向刷新”）；**R35**：熔炉进入第二轮 Fever 高潮，3×3 符文盘基本铺满 7–9 格 |
| **2-4** | R36–R40 | 沉渊地基裂口（被多轮城邦崩塌填埋的旧地基）；双机关高频博弈 | R36–R39 强化 `devour + shield + phaseShield` 吞噬供能链；**R40 第二幕终章大首领：贪婪之渊·噬神者** | **R38**：维斯帕战前补给（倾向弹射/激光）；**R40 击杀噬神者**：发现旧城地基之下直接连向活跃 Alpha 扩张外圈，开启第三幕 |

#### 第三幕：Alpha 裂隙与失控生态（R41–R60）
> **叙事基调**：深入剧烈活跃的 Alpha 晶石外圈辐射带，亲眼见证晶石网络像活体器官般抽能、输电、扩张并催生吞噬文明的衍生生态；玛尔塔与卡斯帕对晶石技术爆发理念分歧。

| 小节 | 回合 | 场景地貌与机关节奏 | 敌人/预设与词缀解锁 | 工坊/商人/构筑里程碑 |
|---|---|---|---|---|
| **3-1** | R41–R45 | 活跃 Alpha 晶刺前缘（`frontier`）；**R42 首现 Alpha 汲能脉网**（1 源井 `collector` → 1 储能仓 `reservoir`，教学断源/切线/炸仓） | 引入第三幕专属新词缀 **`crystalSiphon`（晶石虹吸：受汲能脉网增幅时每回合额外叠盾，断源后立即陷入 1 回合易伤）**；**R45 精锐先锋波**（`hive + maw` 生态围城） | **R44**：维斯帕上架「**Alpha 淬火触媒**（下次超凡精炼成功率 +15%）」；**R45**：精锐遗物祭坛，玩家弹匣主弹平均达 3.5★–4★ |
| **3-2** | R46–R50 | 孢雾晶林（活性晶石与菌群共生带）；Alpha 脉网优先连接后排治疗/活甲单位 | R46–R49 强化 `livingArmor + armorSpore + healer + regen` 孢甲阵线；**R50 第三幕中首领：翠绿共生体·维里迪斯** | **R48**：维斯帕战前补给（倾向火焰/剧毒）；**R50 击杀维里迪斯**：达成**全形态成型里程碑**（3 枚主力弹分工明确，至少 1 枚达 Ⅱ–Ⅲ 阶超凡，3 主动技槽全满） |
| **3-3** | R51–R55 | 高压雷暴裂谷（`thunderstormEnergy` 持续充能区）；Alpha 脉网 + 谐振棱晶双机关联动（过载阈值降为 5 次，换取更高单次增伤 `+28%`） | R51–R54 放量 `haste + clone + overloadReactor + energyArmor` 高速电弧编队；**R55 精锐先锋波**（`gravityWell(3×3) + prism(1×3)` 极限弹道题） | **R54**：维斯帕造访（史诗/传说符文占比提升至 55%）；**R55**：锻铁砧进入冲刺 Lv.3 史诗/传说符文阶段，2–3 条高阶符文词条稳定联动 |
| **3-4** | R56–R60 | 裂隙核心引雷盆地；场上固定生成 1 组汲能脉网 + 1 枚谐振棱晶 | R56–R59 预演 `conductor` 高速导体小队与雷暴充能波；**R60 第三幕终章大首领：雷霆幻影·特斯拉** | **R58**：维斯帕战前补给（倾向冰霜/弹射）；**R60 击杀特斯拉**：冲破外圈活跃 Alpha 环带，抵达中心古老矿化的巨型 Beta 化石盆地，开启第四幕 |

#### 第四幕：Beta 化石母脉与自修复圣殿（R61–R80）
> **叙事基调**：进入地图中央早已耗尽失活的巨型 Beta 化石母脉——旧时代「永恒时代」重生设施的绝对坐标正深埋于此。面对冷酷自修复防卫阵列，以及失忆后沦为狂热守门执政官的昔日同僚库斯托斯。

| 小节 | 回合 | 场景地貌与机关节奏 | 敌人/预设与词缀解锁 | 工坊/商人/构筑里程碑 |
|---|---|---|---|---|
| **4-1** | R61–R65 | 化石母脉矿壁与外环闸门；**R62 首现晶冕自修复屏障（2×1 / 3×1）**（2 回合开闭周期，毒/火抑修、冰冻跳修） | 引入第四幕专属新词缀 **`thermalNull`（绝热矿壳：单回合温变幅度减半，防止纯单温无脑冻杀/爆燃，引导混伤/穿透/棱镜）**；**R65 精锐先锋波**（`bastion + siege` 双重装推线） | **R64**：维斯帕解锁「**遗物共鸣重铸**（已满池遗物可升阶强化或换取高阶符文/精炼券）」；**R65**：精锐遗物祭坛，补齐终盘核心诅咒/传说遗物 |
| **4-2** | R66–R70 | 设施排热冷热废料通道；自修复屏障 + Beta 供能晶簇（大型矿脉版，单块掉落 `+14~18` 碎片） | R66–R69 预演冷热双温怪与 `devour + phaseShield + thermalNull` 组合；**R70 第四幕中首领：混沌融合体·奇美拉** | **R68**：维斯帕战前补给（倾向剧毒/激光）；**R70 击杀奇美拉**：打通圣殿外环机械闸门，进入门誓守卫防区 |
| **4-3** | R71–R75 | 圣殿回廊与防卫机关塔；自修复屏障与双词缀重甲守卫交错布防，**R74 起允许同屏出现 2 组异类机关（总占格 ≤ 3）** | R71–R74 强化 `radiantAegis + energyArmor + lowDamageImmune + deflectShell` 高防阵线；**R75 精锐先锋波**（双 `carrier(3×2)` 或 `gravityWell + deflector` 圣殿禁卫阵） | **R74**：维斯帕造访（必刷 1 枚传说符文 + 1 枚超凡保底触媒）；**R75**：玩家主力弹药普遍进入 4★–4.8★，2 枚以上弹药拥有 Ⅱ/Ⅲ 阶超凡形态 |
| **4-4** | R76–R80 | 永恒时代之门前庭广场；**R76 首次预热永恒时代权限锁柱（1×2）**（1 根，教学属性解码反转为我方中继塔） | 引入新词缀 **`permissionLock`（权限锁定：带指定属性印记，命中对应属性或元素反应立刻解除减伤并眩晕 1 回合）**；**R80 第四幕终章大首领：圣殿门誓·库斯托斯（新 #9）** | **R78**：维斯帕战前终极补给（必含多元素破锁/棱镜/飞剑/疾风组件）；**R80 击败库斯托斯**：库斯托斯回忆片段碎裂复苏，主角以随身密钥开启永恒时代之门，步入终幕 |

#### 第五幕：永恒时代之门与首席之抉择（R81–R100）
> **叙事基调**：穿过权限门，踏入登记者索引厅、胚体铸床、成熟培养仓走廊与晶石自修复中枢，真相全部拼合——主角正是初代失声实验的首席科学家，而如今的主角是由 N 世真实生存记忆塑成的新灵魂。

| 小节 | 回合 | 场景地貌与机关节奏 | 敌人/预设与词缀解锁 | 工坊/商人/构筑里程碑 |
|---|---|---|---|---|
| **5-1** | R81–R85 | 登记者索引回廊；**永恒时代权限锁柱（1–2 根）常驻** + 自修复屏障轮换 | 引入终幕专属新词缀 **`mirrorArchive`（残响覆写：敌方受击首次触发玩家弹药最高元素时，临时复制 1 项低阶抵抗，逼迫玩家利用 3 槽弹匣轮换或棱镜多元素打穿）**；**R85 精锐先锋波**（索引守卫混合 V2 编队） | **R84**：维斯帕开启「**终极黑市**」（可购自带 Ⅱ 阶超凡胚弹 / 传说符文 / 主动技满级手册）；**R85**：进入极限抗压与三槽全协同阶段 |
| **5-2** | R86–R90 | 胚体铸床与晶石自修复中枢外环；权限锁柱 + Alpha 谐振棱晶高频组合 | R86–R89 预演六相轮转精英与高频词缀共振波；**R90 第五幕大首领：永恒回声·奥罗波罗斯** | **R88**：维斯帕战前补给；**R90 击杀奥罗波罗斯**：彻底击停设施外层机械复种闭环，直通零号原始档案核心室 |
| **5-3** | R91–R95 | 零号实验核心前厅（悬浮着历代主角遗留的晶石观测记录）；全 6 类晶石机关按导演剧本轮换（严守总占格 ≤ 4） | R91–R94 终极高压编队（双词缀精英率 50%，全 9 种大型 V2 基底自由组合）；**R95 终极精锐先锋波**（三精英联防 + 双权限锁柱 + Alpha 脉网） | **R94**：维斯帕最后一次常驻黑市造访；**R95**：最终遗物祭坛（全传说/终极遗物池），完成三槽弹匣最终打磨 |
| **5-4** | R96–R100 | 零号档案核与失控 Alpha 母阵；R96–R98 逐波清理最终核心防卫卫队；R99 为**决战前休整与双仪殿整备波** | R96–R98 终极综合波次；**R99 战前仪式波**（低威胁高掉落矿脉波，确保玩家满 SP、调优弹序）；**R100 100 关战役终极首领：零号残响·阿刻（新 #10）** | **R99 战前终极工坊**：允许玩家从三仪殿中**连选两席**（如最后一次熔炉 + 锻铁/精炼）+ 维斯帕清仓折扣；**R100 斩杀阿刻**：触发「首席之抉择」三结局演出（**A 断环与晨曦 / B 无声守望者·接无尽 / C 多周目真结局·重写共鸣协议**）+ 解锁 **R101+ 无尽回响** |

---

### 1.3 R101+ 无尽延伸接口（Endless Resonance）

击败 R100「零号残响·阿刻」并完成终局抉择后，玩家可选择「**归档结算**」或继续踏入「**R101+ 无尽回响（Endless Resonance）**」：

1. **数值收敛接口（100% 对接 Ver 15.1 SSOT）**：
   - 子弹评分阈值自动切入 `STAR_SCALING_CURVE` 的 $d > 100$ 分支：$S_{100} + S'_{100} \cdot H \cdot \ln(1 + (d - 100)/H)$（$H=60$，严格 $C^1$ 平滑单调不爆炸）；
   - 超凡精炼自动锁顶于 `effTier = 12.00`（`potencyMult = 1.720×`、`baseDamageCap = 62`），杜绝后期精炼膨胀失控；
   - 精炼局内总次数上限从 R101 起每突破 20 关额外 `+4` 次（便于玩家更换/迭代终极弹珠）。
2. **周期循环与灾害词缀**：
   - 每 20 关为一轮「无尽轮次（Cycle $N$）」，战场视觉在五幕主题中轮转，并附加 1 条「**轮次晶石变异规则**」（如：谐振棱晶过载阈值 `-1` 但增伤 `+15%` / Beta 晶簇双倍掉落但回盾 `+1` / 权限锁柱反转后持续 `+1` 回合）；
   - 每 10 关刷新 1 座「**异变首领（Boss Remix）**」：从 10 位首领池中无重复轮抽，额外挂载 1 项高阶词缀或 1 组晶石机关协同；
   - 性能硬保护：R101+ 强制执行同屏粒子与大型敌数量硬上限（同屏大型 V2 基底 ≤ 2、总敌数 ≤ 18、晶石机关占格 ≤ 4），确保移动端帧率稳定。

---

## 第二章：Alpha / Beta 晶石战场互动关卡机制（6 大 2D 物理弹珠地形机关）

> **核心设计准则**：现有战斗主战场为 **`6` 列（`CONFIG.gameplay.enemyCols = 6`）× 约 `8` 行** 的 2D 物理弹珠/砖块碰撞网格（左右壁由 `game.sys_getCombatBounds()` 界定，激光走 `combat_laser_castRay()` 与 `combat_laser_processPenetration()`）。6 种晶石机关全部复用同一套网格坐标、AABB / `polygon` 碰撞外形与敌人移动占位判定，**绝不引入独立物理引擎，却从根本上改写玩家的瞄准角度、反弹路线、元素选型与集火优先级**！

### 2.1 六大 Alpha / Beta 晶石机关总表

| # | 机关名称 & ID | 晶石类型 & 正典原型 | 占格与碰撞形状 | 首现回合 | 玩家主动利用收益 | 放任/失误代价 | 改变的弹道与构筑决策 |
|---|---|---|---|---:|---|---|---|
| **1** | **Beta 供能晶簇**<br>`beta_vein_cluster` | **Beta**（不可逆化石矿体，击碎即开采，永不复生） | `1×1` 六角切面矩形 | Act I · **R4** | 击碎爆出 **+6~18 局内碎片**（直走 `RuneShardDrop` 飞囊）+ **+35% SP 充能**，并打开后排空道 | 每回合末为**十字相邻 1 格敌人**回 `1` 层护盾或 `6%` HP；被敌人踩碎直接赋予敌人 `+2` 护盾 | 迫使玩家放弃“盲射前排”，主动规划**贴墙反弹绕后拆晶断奶**；穿透/爆破对晶簇 `1.25×` 易伤 |
| **2** | **Alpha 谐振棱晶**<br>`alpha_resonant_prism` | **Alpha**（`conduit` 高通量谐振节，过载即不可逆矿化为 Beta） | `1×1` 正六边形 `polygon`（斜面改向） | Act II · **R22** | 弹珠撞击/穿过**前 2 次不耗弹射/穿透耐久**，获 **伤害 `+22%`（上限 `+66%`）+ 主元素 `+2` 层**；激光免费分束 1 道 60% 折射光；单回合累计命中 `3–5` 次，回合末触发周围 2 格元素协振冲击 | 单回合内碰撞/激光脉冲 **≥ 6 次（过载阈值）** 触发**全屏 Alpha 脉冲**：全场非 Boss 敌人**立刻额外前推 1 行**（或额外触发 1 次词缀），随后棱晶不可逆矿化为无效果 Beta 碎岩 | 建立极致**控次博弈**：单发高伤/激光/精准穿透流借棱晶白嫖倍增与折射；高连射/散射流必须**刻意绕开棱晶**防炸脉冲压线！ |
| **3** | **废弃培养仓障壁**<br>`stasis_vat_barrier` | **旧时代设施残骸**（适应城市半损成熟培养仓） | `2×1` 横向复合 AABB 格栅 | Act II · **R26** | **完整态**：阻挡敌人直推，玩家可射向其顶部缝隙把弹珠卡进上方敌群**反复“洗头”弹射**；用**火/毒/穿透**灭活击碎，**0 刷怪且必掉 1 枚随机符文或同化精华** | 若被敌方 `siege` 或贴线敌人压碎，立刻释放 **2 只满血迅捷畸变体**；纯物理硬拆会逸出 1 只 `25% HP` 残响幼体（可被 `mortal_burst` 等收割利用） | 把传统障碍物变成**“顶部反弹天花板 + 战术提款机”**双重资产，同时奖励火焰/剧毒/穿透构筑无伤拆仓 |
| **4** | **Alpha 汲能脉网**<br>`alpha_collector_conduit_net` | **Alpha 网络器官**（`collector` 汲能根 + `conduit` 光脉 + `reservoir` 储能仓） | 源井 `1×1` + 储能仓 `1×1` + 可视连线（`conduit` 不挡球） | Act III · **R42** | **断源**（毁后排 `collector`）：整网断供，储能仓 1 回合后矿化为可采 Beta 晶；**切线**（风阵/冰柱/持续激光跨过 `conduit`）：本回合截断输能并抢得 **+1 SP**；**炸仓**（轰爆满能 `reservoir`）：对 140px 内敌军造成 **12% 最大生命真实爆震**（Boss 减半） | 不断源/不切线时，每回合给连接目标或储能仓叠 `+15%` 能量护盾 + 极速，3 回合满能后向空位长出 `1×1` 阻路 `frontier` 晶刺；敌人抢先触碰满能仓会反手全员回盾 | 完整落地 `world_sim_alpha_role_design.md` 的**「断源·切线·炸仓」器官读图玩法**，大幅抬升飞剑/穿透/激光/疾风/冰棺的策略上限 |
| **5** | **晶冕自修复屏障**<br>`self_repair_aegis_wall` | **旧时代自修复防卫门**（晶石自修复核心外环光栅） | `2×1` 或 `3×1` 横向脉冲门栅 | Act IV · **R62** | **开启态**：100% 反弹普通弹珠与激光（可用来打**水平往复反弹或折光绕角**）；**散热态**（每 2 回合交替）：虚化露芯，受击 `1.4×`；彻底摧毁后使正后方整列敌人陷入 **2 回合「系统暴露」（易伤 +30% 且清护盾）** | 回合末未被摧毁时**自动修复 35% 已损耐久**（带灼烧/剧毒时修复压低至 `10%`，被冰冻时跳过当回合修复） | 打破纯瞬伤无脑平推：需要**抓住 2 回合散热窗口集火**，或利用**火/毒抑修、冰冻停修**配合穿透/飞剑拆墙破列 |
| **6** | **永恒时代权限锁柱**<br>`eternity_auth_pylon` | **永恒时代核心锁具**（权限验证晶石方尖碑） | `1×2` 纵向方尖碑 AABB | Act IV · **R76** 预热<br>Act V · **R81** 常驻 | 每根锁柱刻有 1 种权限印记（穿透/火/冰/雷/毒/元素反应）；用**对应属性、棱镜反应核或主动技密钥脉冲**命中 3 次，锁柱**反转归顺我方 2 回合**，化作「首席共振中继塔」：擦过/穿过的弹珠额外分裂 1 枚 **50% 威力回声弹** + 回复 **+15% SP** | 锁定期间每根锁柱为全场敌军（含 Boss）提供 **12% 最终减伤（上限 36%）**，且非匹配属性对锁柱仅造成 `25%` 伤害 | 强制验证 Act V 玩家的**3 槽互补弹匣构筑**与**主动技/棱镜反应核**调度能力，杜绝单一纯色流派闭眼通关 |

### 2.2 晶石机关的战场可读性、公平性与性能硬铁律

1. **空间防死锁守恒（Anti-Choke Invariant）**：
   - 单场战斗所有晶石机关占格总和：**Act I–II ≤ 2 格**，**Act III–IV ≤ 3 格**，**Act V / Boss 战 ≤ 4 格**；
   - 任意横行必须保留 **≥ 2 列连续非障碍通道**（`spawn_system.js` 放置前校验），严禁出现“全横排堵死导致敌人堆叠卡死或弹珠彻底无法上穿”的非法布局；
   - 晶石机关永远不会生成在底线防线 2 行以内，且 `alpha_resonant_prism` 至少距左右墙 1 列，确保斜面折射角清晰可预测。
2. **瞄准线联动（Aim Guide Awareness）**：
   - `combat_laser_castRay()` 与弹道预测虚线直接读取晶石机关的碰撞面（`hitType: 'crystal_prism' | 'crystal_wall' | 'crystal_node'`），玩家拖拽瞄准时**实时看到棱晶折射方向或屏障反射角**，0 盲猜挫败感。
3. **三档性能预算兼容（`CONFIG.performance`）**：
   - `high`：完整晶体切面微光 + `conduit` 流动光点（每条上限 4 粒）+ 过载计数点（1–6 颗实体宝石灯，严守「零文字贴标」原则）；
   - `medium`：`conduit` 改为虚线流光，砍半粒子；
   - `low`：**0 `shadowBlur`、0 额外粒子**，保留高对比度纯色几何轮廓 + 清晰实心计数点，确保策略可读性 100% 不打折。

---

## 第三章：10 座首领完整体系（每 10 关 1 座 · 整合 8 既有 + 2 全新规划）

### 3.1 10 位首领统一排期总表（100% 对齐 `src/config.js` 与 #156 定稿）

| 关数 | ID（代码键） | 首领全称 | 规格 | 世界观身份 | 破绽属性谱与判定模式 | 专属资源与核心机制 | 二阶段狂暴变化（≤50% HP，R100 含三阶段） | 克制构筑引导 & 战场机关协同 | 音乐签名（`music_engine.js`） |
|---:|---|---|---|---|---|---|---|---|---|
| **R10** | `boss_ignis`<br>(`ignis`) | **熔炉守卫·伊格尼斯** | 幕间中首领<br>(`isBigBoss: false`) | 边镇失控的 Beta 矿炉防卫魔像（沾染 Alpha 晶尘过载） | **`pierce + pyro`**<br>「破甲熔炉」<br>`hits: 3` | **温压炉心（`furnacePressure` 0→45）**：受热升温积累温压，满 45 触发流彩护盾；**冰霜命中可按 0.6× 泄压**；火焰命中推破绽但不走常规灼烧（`combat.md §0.2.1`） | 护盾层数翻倍（`×2`）；每回合自升温 `+30` 并释放 80px 火焰溅射 | 引导：**穿透/飞剑破盾 + 火焰打破绽 / 冰霜控温泄压**；战场刷 1 枚 Beta 晶簇，拆晶抢碎片防其加盾 | 128→138 BPM，E2(82.41Hz)，`driving16` 炉火铁砧 |
| **R20** | `boss_glacies`<br>(`glacies`) | **霜晶缝合怪·格拉西斯** | 第一幕终章大首领<br>（100F 升格 `Act-Boss`） | Alpha 前缘抽干地热后缝合遗骸与退化 Beta 冰晶形成的首代晶灾巨兽 | **`cryo + pierce`**<br>「冻结裂隙」<br>`damage: 10%` | **霜缝缝合（`frostSeam`）**：跳跃落地并缝合周围 2 格内至多 3 名敌人（非反制伤害减 35% + 每回合回血 4%）；穿透切缝增伤 `+20%`，冰霜切缝令其下回合跳缝 | 跳跃距离升至 3 行；每次缝合上限增至 5 目标且持续 `+1` 回合；落地附加寒霜冲击波 | 引导：**穿透/飞剑斩断多体霜缝 + 冰霜/冰棺反制断奶**；战场刷 2 枚 Beta 晶簇，诱使玩家先清后排再集火 | 122→132 BPM，D#2(77.78Hz)，玻璃钟鸣 + 圣咏切片 |
| **R30** | `boss_micro`<br>(`mikro`) | **裂变母体·米克罗** | 幕间中首领<br>(`isBigBoss: false`) | 适应城市破裂培养槽中受 Alpha 网络滋养的失控细胞增殖母体 | **`lightning + scatter`**<br>「群体断链」<br>`hits: 5` | **分身减伤网**：每存活 1 个分身提供 `10%` 减伤（上限 `50%`），配合 `healer` 互相回血形成人海 | 受击分身概率拉满 **100%**；每 2 回合向空培养仓注能孵化双胞幼体 | 引导：**闪电链/磁暴超凡 + 散射/集束星雨**全屏清分身剥减伤；配合 1 处废弃培养仓障壁，用火/毒无伤清仓 | 138→146 BPM，F2(87.31Hz)，疾速切分电脉冲 |
| **R40** | `boss_devourer`<br>(`devourer`) | **贪婪之渊·噬神者** | 第二幕终章大首领<br>（100F 升格 `Act-Boss`） | 盘踞旧城沉渊地基的巨型 Alpha 仓储型（`reservoir`）畸变晶胃 | **`bounce + laser`**<br>「深渊开口」<br>`damage: 8%` | **胃域吞噬链**：每 2 回合拉拽并吞噬 2 格内小怪，**直接继承猎物当前血量、护盾与温度/负面状态**，并定期召唤养料奴仆 | 全屏吞噬范围（`range: 99`），消化间隔缩至每 1 回合；吞噬带毒/冰冻猎物会反噬自身！ | 引导：**弹射/疾风（借侧墙与棱晶反复切入）+ 激光折射**远程抢杀养料或“给养料下毒/冻伤喂毒饵”；配合 1 枚 Alpha 谐振棱晶 | 116→124 BPM，C2(65.41Hz)，沉重半速战鼓 + 雪崩低音 |
| **R50** | `boss_viridis`<br>(`viridis`) | **翠绿共生体·维里迪斯** | 第三幕中首领<br>(`isBigBoss: true`) | Alpha 扩张前缘（`frontier`）催生的晶化生态母树，历代生态灭绝的活体见证 | **`pyro + venom`**<br>「孢甲净化」<br>`damage: 12%` | **孢甲绽放（`sporeBloom` 0→18）**：随从与治疗不断积攒孢甲值，满 4 爆发活体护甲（`livingArmor + armorSpore`）；火焰造成 `60%` 破甲加成、剧毒蚀盾并倒扣孢甲值 `-4` | 放弃治疗他人（`healerRange: 0`），将全部孢能灌注自身（自愈 `1.5×` 封顶），孢甲爆发目标增至 3 名 | 引导：**火焰/熔核（焦土剥盾）+ 剧毒/瘟疫（毒囊爆裂与炎毒扩散）**瓦解再生循环；配合 1 组 Alpha 汲能脉网，断源即可大减孢能增速 | 124→134 BPM，F2(87.31Hz)，厚重生物持续低音踏板 |
| **R60** | `boss_tesla`<br>(`tesla`) | **雷霆幻影·特斯拉** | 第三幕终章大首领<br>(`isBigBoss: true`) | Alpha 裂隙高压雷暴汲能网络凝聚的超高频电弧巨构 | **`cryo + bounce`**<br>「导体接地」<br>`hits: 4` | **电磁场能（`teslaFieldPower` 0→36）**：雷电命中导体小怪会**反向为其充能极速**！每 12 场能获得额外行动；**冰霜直扣 6 场能并消导体极速，弹射直扣 8 场能并令其接地 1 回合** | 额外再 `+1` 行动（最高 4 动），满 18 场能即招双导体并释放连锁电击 | 引导：**冰霜/冰棺控场泄能 + 弹射/疾风接地压制**（强力惩罚无脑纯雷电单系通吃！）；配合 Alpha 汲能脉网切线抢 SP | 132→142 BPM，F2(87.31Hz)，高压定音鼓滚奏 + 锐利合成主奏 |
| **R70** | `boss_chimera`<br>(`chimera`) | **混沌融合体·奇美拉** | 第四幕中首领<br>(`isBigBoss: true`) | Beta 圣殿外环排热口与液氮冷却塔间诞生的双极热核废料守卫 | **`venom + laser`**<br>「污染胃域」<br>`damage: 9%` | **左右双温吞噬**：初始 60℃ 半狂暴，每回合在左侧招 `-100℃` 寒料、右侧招 `+100℃` 热料并同时吞噬 2 只叠加温差层数与护盾 | 狂暴护盾倍率 `×2`，召唤上限升至每回合 3 只双温养料，温差失衡时触发全屏热冲击波 | 引导：**剧毒/瘟疫（解冻额外结算毒伤 + 爆燃扩毒）+ 精准激光/棱镜反应核**精准剖解左右养料；配合 1 道自修复屏障提供激光折射面 | 142→146 BPM，E2(82.41Hz)，异化漂移音阶 `driftCycle` |
| **R80** | **`boss_custos`**<br>(`custos`) **【新 #9】** | **圣殿门誓·库斯托斯** | 第四幕终章大首领<br>(`isBigBoss: true`) | **核心锚点反派**：失忆的旧时代安保权限负责人，接驳永恒时代自修复守卫机壳死守大门 | **`wind/bounce + sword/pierce`**<br>「权限解耦」<br>`damage: 11%`（风/飞剑/超载额外 `1.35×` 破绽进度） | **自修复协议值（`repairIntegrity` 0→100）**：开局在左右各竖 1 根**永恒时代权限锁柱** + 前置 1 道短程自修复护幕；锁柱每存活 1 根便为其每回合修复 `+15` 协议值与 `2` 层相位护盾；协议满 100 发动「门誓裁决」强推全线 1 行并回盾 | **二阶段「圣殿过载接驳」**：脱去外甲切换高频相位护盾，两根锁柱印记每 2 回合轮换，但**反转任意 1 根锁柱**即可立即清零其协议值并令其暴露 1 回合！ | 引导：**疾风风阵 + 飞剑穿透 + 棱镜/多槽弹匣解码锁柱**，首次把“机关反转转化为爆发炮台”做成 Boss 战核心解法！ | **新谱规划**：118→130 BPM，D2(73.42Hz) 弗里几亚属调；重型教堂钟鸣 + 三音圣咏 + 铁砧重拍 |
| **R90** | `boss_ouroboros`<br>(`ouroboros`) | **永恒回声·奥罗波罗斯** | 第五幕内殿大首领<br>(`isBigBoss: true`) | 永恒时代之门内的「晶石自修复六相闭环巨构」（象征登记者→铸床→培养→适应→修复→复种） | **动态六相全谱轮转**<br>（每回合切 1 组：`pierce+cryo` / `laser+pyro` / `lightning+scatter` / `cryo+bounce` / `pierce+laser` / `lightning+bounce`） | **六枚轨道附体**：每回合转位 1 次（鳞盾/愈合/裂群/疾步/吞尾/雷回）；命中当回合对应附体属性或打穿 `12%` 伤害门即可瘫痪该附体 2 回合 | **二阶段「终末闭环加速」**：每次转位同时激活 2 枚对角附体，但瘫痪主附体会产生连锁震荡波波及对角附体并额外掉 SP 晶球 | 引导：**3 槽弹匣多属性互补 + 棱镜反应核（强制全谱响应）+ 符文词条元素聚变**，杜绝偏科构筑 | 118→128 BPM，D#2(77.78Hz)，周期轮转 `fxCycle` + 五度重音 |
| **R100** | **`boss_arche`**<br>(`arche`) **【新 #10】** | **零号残响·阿刻**<br>（初代原型·回声之核） | **100 关战役终极首领**<br>(`isFinalBoss: true`) | 滞留核心实验室的**原始首席科学家未送达意识档案 × 失控 Alpha 晶石母核**融合体 | **三阶段演进破绽**：<br>P1 `pierce + pyro/solar`<br>P2 `prism / 任意元素反应`<br>P3 `任意超凡形态 / 词条反应 + 高频连击` | **回声同步率（`echoSync` 0→100）** + **三阶段全系统总考**（详见 3.2 节） | **三阶段终局史诗演出（100% → 65% → 30% → 0%）**：从 Beta 归档壳 → Alpha 失控脉网 → 记忆共振奇点，击碎前世记忆晶柱反哺玩家炮膛超凡过载！ | 终极验证：**3 槽弹匣轮换 + 八大超凡任意成型流派 + Alpha 脉网断源切线 + 权限锁柱反转 + 主动技精准时机** | **新谱规划**：三段式 124→134→144 BPM，D 小调→最终 P3 升调转 E 弗里几亚；全编圣咏 + 羽管键琴急板 + 玻璃琴回忆孤音 |

### 3.2 终极首领 `boss_arche`（R100 零号残响·阿刻）三阶段机制细化

| 阶段与血量阈值 | 形态名与叙事演出（极简 1–2 句台词） | 战场机关动态生成 | 核心机制与玩家反制高光 |
|---|---|---|---|
| **P1**（100%–65%） | **Beta 归档壳**<br>*「实验记录 #000：原始模板完整，异常变量即将回收。」* | 左右各生成 1 根**权限锁柱**（物理穿透 / 火焰） | 高额自修复壳 + 每 2 回合召唤 1 名「**残响克隆体**」（带有玩家上一发弹药的弱化元素抵抗）。用穿透/火焰破壳并反转锁柱可快速压进 P2 |
| **P2**（65%–30%） | **Alpha 失控脉网**<br>*「失控扩张是唯一解——它甚至接通了你本不该拥有的记忆。」* | 锁柱碎裂，后排角落生成 **2 处 Alpha 汲能根 (`collector`)** 牵引光脉直连阿刻本体 | 只要 2 条光脉连通，阿刻每回合回复 `6%` 护盾并令 `echoSync +25`；玩家通过**断源/切线（穿透/飞剑/疾风/冰棺/激光）**截断双脉，不仅打断充能，还会立刻触发「**系统破绽**」让阿刻暴露 1 回合（易伤 `1.45×`）！ |
| **P3**（30%–0%，狂暴） | **记忆共振奇点**<br>*「你已不再是我……那么，就用你的历代记忆来覆写权限吧！」* | 场上生成 2 枚「**前世记忆晶柱**」（低血量，含 1 枚 Alpha 谐振棱晶特性，但永不过载反噬） | 每回合开启终局倒计时压力波，但**每击碎 1 枚前世记忆晶柱**，立即为玩家炮膛注入 **「无声共鸣」（本回合连射 +1、所有超凡触发率 100%、SP 立刻回满）**，让玩家以全游最爽的爆发烟花亲手击穿 R100！ |

### 3.3 防单一流派通吃校验矩阵（10 首领 × 全构筑覆盖表）

> 验证标准：没有任何单一元素或单一物理流派能在 10 位首领中一路无阻，但任何「1 主核 + 1 副核 + 1 功能弹」的 3 槽互补构筑均可通吃 100 关！

| 构筑/超凡方向 | 主场破绽/强克制首领 | 被明显反制/需换槽应对的首领 | 推荐互补搭档 |
|---|---|---|---|
| **🔥 火焰 / 熔核 (`solar`)** | R10 伊格尼斯（破绽）、R50 维里迪斯（60% 孢甲破防）、R90 愈合附体、R100 P1 | R10（无常规燃烧伤）、R70 奇美拉（右热料喂食）、Act IV `thermalNull` 绝热怪 | 搭配 **穿透/飞剑** 或 **剧毒/瘟疫**（炎毒爆燃扩散） |
| **❄️ 冰霜 / 冰棺 (`permafrost`)** | R10（温压泄压）、R20 格拉西斯（断霜缝）、R60 特斯拉（直扣场能+清极速）、R90 鳞盾/疾步 | R70 奇美拉（左寒料）、攻城履带 `siege`（免疫冰冻） | 搭配 **弹射/疾风** 或 **穿透/飞剑** |
| **⚡ 闪电 / 磁暴 (`tesla`)** | R30 米克罗（链雷清分身）、R90 裂群/雷回附体、高压群体波次 | **R60 特斯拉（雷电命中导体会反向充能极速！）** | 搭配 **冰霜/冰棺** 或 **剧毒（闪毒联动）** |
| **☠️ 剧毒 / 瘟疫 (`plague`)** | R50 维里迪斯（蚀盾倒扣孢能）、R70 奇美拉（污染胃域）、Act IV 自修复屏障（压低修复率） | R30 米克罗高频清脆分身效率弱于雷/散射 | 搭配 **火焰（爆燃扩毒）** 或 **激光/闪电（闪毒直触）** |
| **🔄 弹射 / 疾风 (`wind`)** | R40 噬神者（破绽）、R60 特斯拉（接地泄能）、R80 库斯托斯（权限解耦）、R90 疾步/雷回 | `deflectionWard` 棱盾兽（直挡反弹/穿透）、Alpha 谐振棱晶（过量弹跳易炸脉冲） | 搭配 **元素直伤/棱镜** 或 **冰霜** |
| **↗️ 穿透 / 飞剑 (`sword`)** | R10 伊格尼斯、R20 格拉西斯、R80 库斯托斯、R90 鳞盾/吞尾、R100 P1 & P2 断源 | `deflectionWard` 棱盾兽（需元素破障） | 搭配 **火焰/冰霜** 或 **散射** |
| **🔱 散射 / 集束星雨 (`cluster`)** | R30 米克罗（5 次命中破绽）、R90 裂群附体、R100 P3 连击共鸣 | `lowDamageImmune` 低伤免疫怪（碎弹易刮痧）、谐振棱晶过载 | 搭配 **高单伤增幅/激光/熔核** |
| **☄️ 激光 / 🌈 棱镜反应核 (`prism`)** | R40 噬神者、R70 奇美拉、R90 六相全谱、R100 P2 元素反应、Act V 权限锁柱万能解码 | `prism` 折光棱柱敌（干扰射线角）、高投入门槛（需中后期成型） | 作为 2/3 号位万能解码核，与任意物理主弹完美互补 |

---

## 第四章：1–100 关数值与节奏闭环（严格对齐 Ver 15.1 SSOT）

### 4.1 六大核心锚点全维数值对账表（R1 / R20 / R40 / R60 / R80 / R100 + R120 无尽）

> 下表所有 Ver 15.1 基线数字均直接由现行源码 `calcRoundBaseEnemyHp()`、`getStarThresholds()`、`getRefinementDepthScaling()` 实测导出，与 `docs/ui_architecture/05_bullet_scoring_100f_scaling.md` 及 `tests/validate_v151_scoring_scale.mjs` **小数点级 100% 一致**。

| 评估维度 | **R1**（觉醒起点） | **R20**（Act I 终） | **R40**（Act II 终） | **R60**（Act III 终） | **R80**（Act IV 终） | **R100**（战役终局） | **R120**（无尽参照） |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Ver 15.1 现行基准敌 HP** (`hpExponent=1.055`) | **`5`** | **`191`** | **`1,081`** | **`4,675`** | **`18,078`** | **`65,691`** | `229,439` |
| **100F 战役推荐缓坡敌 HP**（见 4.2 节，R1–20 零差） | **`5`** | **`191`** | **`911`** | **`2,846`** | **`7,082`** | **`15,323`** | `30,056` |
| **多格大型敌占比 / 单屏上限** | `0%` / 0 | `15%` / 1 | `28%` / 1–2 | `38%` / 2 | `45%` / 2 | `50%` / 2 | `55%` / 2 |
| **带盾/防御层覆盖率** | `0%` | `28%` | `42%` | `54%` | `65%` | `72%` | `75%` |
| **双词缀精英概率**（常规 / Boss 后高压） | `0%` / `0%` | `20%` / `45%` | `28%` / `53%` | `36%` / `61%` | `44%` / `69%` | `52%` / `77%` | `55%` / `80%` |
| **Ver 15.1 火力 3★ / 5★ 阈值** | `9.0 / 20.0` | `17.2 / 38.2` | `31.4 / 69.7` | `53.6 / 119.2` | `87.1 / 193.6` | **`135.5 / 301.1`** | `184.9 / 410.9` |
| **Ver 15.1 弹道 3★ / 5★ 阈值** | `11.0 / 24.0` | `20.7 / 45.1` | `37.2 / 81.1` | `62.9 / 137.2` | `101.2 / 220.7` | **`156.2 / 340.8`** | `212.3 / 463.1` |
| **Ver 15.1 元素 3★ / 5★ 阈值** | `9.0 / 20.0` | `17.5 / 38.9` | `32.8 / 72.8` | `57.8 / 128.5` | `97.2 / 216.0` | **`156.8 / 348.3`** | `218.9 / 486.4` |
| **精炼收敛 `effTier` / `potencyMult` / `baseDmgCap`** | `0.00 / 1.00× / 12` | `3.94 / 1.24× / 29` | `6.75 / 1.41× / 40` | `8.88 / 1.53× / 49` | `10.58 / 1.63× / 56` | **`12.00 / 1.72× / 62`** | `12.00 / 1.72× / 62` |
| **玩家期望单发有效波次伤害（3★ 合格 / 5★ 毕业）** | `8 / 18` | `145 / 340` | `680 / 1,650` | `2,250 / 5,600` | `5,800 / 14,800` | **`12,800 / 33,500`** | `22,000 / 58,000` |
| **3 发标准弹匣单回合总期望输出（3★ / 5★）** | `24 / 54` | `435 / 1,020` | `2,040 / 4,950` | `6,750 / 16,800` | `17,400 / 44,400` | **`38,400 / 100,500`** | `66,000 / 174,000` |
| **单局累计获得局内碎片（击杀 + Beta 晶簇 + Boss）** | `~6` | `~260` | `~640` | `~1,150` | `~1,780` | **`~2,550`** | `~3,400` |
| **单局累计倍率熔炉合成次数（含 Fever 触发次）** | `0` (`0`) | `5–7` (`1`) | `12–16` (`2–3`) | `20–26` (`4–5`) | `28–35` (`6–7`) | **`36–45` (`8–10`)** | `45+` (`10+`) |
| **单局累计锻铁砧打造次数（免费炉火 + 付费续锻）** | `0` | `7–10` | `15–20` | `24–30` | `32–40` | **`40–50`** | `50+` |
| **单局累计超凡精炼成功次数（含 Ⅰ→Ⅲ 阶升阶）** | `0` | `2–3` | `5–7` | `9–12` | `13–16` | **`17–21`** | `21+` |

### 4.2 关键数值闭环审计：V12 软上限 × Ver 15.1 收敛曲线 × R60–R100 剪刀差治理

对比 4.1 表第 1、2 行与第 10、11 行，可以精准暴露出直接把现有 20 关公式拉伸至 100 关时的 **3 个工程级数值风险**，本规范给出确定性解法：

1. **风险 A（R60–R100 指数剪刀差）**：
   - 现有 `calcRoundBaseEnemyHp(r)` 采用全程固定 `hpExponent = 1.055`，导致 R20→R100 普通敌血量膨胀 **`344×`**（`191 → 65,691`）；而 V12 `calcEffectiveBaseDamage` 与 `shotDamageScale` 均为对数软上限，Ver 15.1 精炼在 R100 封顶 `potencyMult = 1.72× / baseDmgCap = 62`。在无额外调整下，R80–R100 常规杂兵会逼迫玩家极度依赖百分比伤害（冰棺 Ⅲ 斩杀 / 殒命爆裂 / Alpha 炸仓），非百分比流派出现刮痧。
   - **解法（双轨并存，默认零破坏）**：
     - `standard_20f` 保持 `hpExponent = 1.055` 100% 不动；
     - `campaign_100f` 启用**分段缓坡指数 `hpExponentByAct`**（R1–R20 严格维持 `1.055` 与现行公式 **0 误差**；R21–40 `1.046` → R41–60 `1.038` → R61–80 `1.032` → R81–100 `1.028` → R101+ `1.025`），使 R100 普通敌基准 HP 收敛至 **`15,323`**（3★ 弹匣单回合输出 `38,400` 可在 2–3 回合干脆清场，5★ 毕业弹输出 `100,500` 可打出爽快割草，同时保留高血多格精英与 Boss 的战术压迫力）！
     - 同时若保留 `1.055` 高难挑战档（如「裂晶高难词条」），可通过 `Alpha 谐振棱晶 (+66%)`、`Alpha 炸仓 (12% MaxHP)` 与 `权限锁柱反转 (+50% 回声弹)` 提供足够的战术伤害杠杆！
2. **风险 B（大型 V2 基底多格血量倒挂）**：
   - 现行 `wave_presets.js` 大型敌血量为 `baseHP * hpMult * gridCols * gridRows`，其中 `gravityWell(3×3, hpMult: 6.0)` 系数高达 **`54×`**——超过现行 `bigBossMult = 8.5`！到了 R60+，一只非 Boss 的 3×3 引力炉心会比同幕大 Boss 还肉。
   - **解法**：在 `campaign_100f` 引入 **大型基底多格血量软上限**：`effectiveFootprintMult = Math.min(20, hpMult * Math.pow(gridCols * gridRows, 0.72))`，保证 3×3 稀有精英约 `16–20× baseHP`，而 Boss 始终以动态血量 + 破绽机制占据最高威压位。
3. **风险 C（`MAX_REFINE_PER_RUN = 6` 与 100 关长局冲突）**：
   - 现行 `src/combat/ammo_refinement.js:23` 针对 20 关设定 `MAX_REFINE_PER_RUN = 6`。在 100 关战役中，玩家有 3 枚主力弹且每枚可挂 2–3 个超凡形态（Ⅰ→Ⅱ→Ⅲ 阶），6 次上限在 R30 就耗尽，导致后 70 关精炼系统彻底休眠！
   - **解法**：保持 `standard_20f` 为 `6` 次零变化；`campaign_100f` 改为**按幕解锁额度**：基础 `6` 次，每跨入新一幕（R21 / R41 / R61 / R81）自动 `+4` 次（100 关合计 **`22` 次**，无尽每 20 关再 `+4` 次），完美闭环 4.1 表的 `17–21` 次成长预期！

---

### 4.3 工坊三仪殿 + 神秘商维斯帕 + 遗物祭坛节奏闭环

#### A. 常规回合「工坊三仪殿」（完全承接 Ver 15.1 `src/ui/workshop_hall_ui.js`）
每清完 1 关进入工坊，呈现暗黑炼金 3 席（维斯帕到访时自动切换 2×2 四席零竖滚网格）：
1. **炼金分馏仪（`grind`）**：每幕 1–2 次核心补弹与钉盘同化扩盘；R1–R28 期间高优先级，满 96 钉后转向定向刷取高稀有胚弹喂给熔炉。
2. **炼金倍率熔炉（`fusion` / 早回合 `regrind_or_pack`）**：R5 解锁完整 12 槽倍率弹珠机 + Ver 15.1 **双通道 Fever（`persistentFever + temporaryFever >= 10` 全槽抬底 ×1 + 往返游标最高 ×4）**，平均每 4–5 次合成必爆一次高潮 Fever！
3. **炼金锻铁砧（`rune_forge`）**：承接 Ver 15.1 卡斯帕「**每回工坊单次免费炉火（免 12 碎片起炉）**」，让玩家在资金吃紧时也能零门槛打 T0 合格符文补 3×3 词条，富裕时付费续锻赌 T1–T4 超锻传说符文！

#### B. 第 4 席位「神秘炼金商·维斯帕（Vesper）」100 关到访修正
- **现行缺陷定位**：`src/config.js:1239` 规定 `runShopRandomWaitMin: 3`，后续等待为 `3..currentRound` 随机回合——在 20 关尚可，但在 R60–R100 会出现「一次离开等 40 回合不来」的严重节奏断档！
- **100 关修正公式**：
  - **首访锁定 R3**（不变，保留免费「商人应急包」）；
  - **后续周期封顶**：等待回合改为 `randomInt(3, 5)`（即稳定**每 4–5 关到访 1 次**，每次停留 2 回合）；
  - **首领战前保底现身**：每逢 **R8 / R18 / R28 / R38 / R48 / R58 / R68 / R78 / R88 / R98**（每座首领前 2 回合），若维斯帕未在场则强制插队到访，且商品池第 3 栏按下一座 Boss 的破绽属性提供 1 件定向倾向符文/模块，大幅提升玩家备战成就感！
  - **五幕黑市商品升阶**：
    - Act I–II：常规钉板模块 + 特殊槽扩容 + 普通/稀有符文；
    - Act III：新增「**Alpha 淬火触媒（45 碎片，下次超凡精炼成功率 +15%）**」与史诗符文；
    - Act IV：新增「**遗物共鸣重铸券（60 碎片）**」，防止中后期遗物池抽干；
    - Act V：开启终极黑市，刷新「**自带 Ⅱ 阶超凡胚弹**」与「**主动技满级秘典**」。

#### C. 遗物祭坛节奏与防抽干机制
- **固定祭坛节点**：每逢 **奇数 5 关精锐先锋波**（R5/15/…/95，提供 3 选 1 常规/稀有/史诗遗物）与 **每 10 关首领斩杀**（R10/20/…/100，提供 4 选 1 稀有/史诗/传说遗物），配合普通敌动态掉落保底（`relicSpawnMiss = 12`），平均每 4–5 关获得 1 次重要遗物或等价黑市补偿；
- **防遗物池抽干（Act IV–V 专属）**：当 `RELIC_DB` 中未拥有/未满层遗物不足 3 件时，祭坛自动生成「**遗物升阶·共鸣晶核**」（使已有核心战斗遗物倍率 `+25%`）或「**高额碎片包（+48 碎片）+ 1 次免费超凡淬火券**」，确保 R70–R100 每一次祭坛依然激动人心！

#### D. 玩家 3–5 关爽感跃迁心流弧线（Power Spike Cadence）

```mermaid
flowchart LR
    R1["R1-R2<br>觉醒手感期"] --> R3["R3 首跃迁<br>首炼券 + 维斯帕应急包<br>+ 主动技 1 槽觉醒"]
    R3 --> R5["R5 次跃迁<br>首精锐波 + 首合成开启<br>+ 首遗物祭坛"]
    R5 --> R10["R10 一幕高潮<br>首 Boss 伊格尼斯<br>+ 钉盘扩至 72 钉"]
    R10 --> R15["R15 质变点<br>首超凡 Ⅰ 阶觉醒<br>+ 首符文词条激活"]
    R15 --> R25["R25 联动点<br>首双超凡联动<br>+ 逼近 96 钉满扩"]
    R25 --> R50["R50 全形态成型<br>3 槽分工 + Ⅱ/Ⅲ 阶超凡<br>+ 3 主动技全开"]
    R50 --> R80["R80-R100 极限博弈<br>锁柱反转 + 脉网切线<br>+ 阿刻三阶段终局"]
```

---

## 第五章：分阶段工程落地路线图（Phase 1 → Phase 3）与零破坏 Schema 草案

> **架构铁律**：所有新增数据结构均以**增量配置对象 / 独立新模块**接入，严禁覆写 `standard_20f` 的默认字段值，确保现有全部回归测试（`validate_v150_master_redesign.mjs`、`validate_v151_scoring_scale.mjs`、`ui_adversarial_gate.mjs` 等）**100% 零修改通过**。

### 5.1 三阶段施工路线图

| 阶段 | 核心目标 | 精准涉及文件 | 风险等级 | 验收门槛（Done Definition） |
|---|---|---|---|---|
| **Phase 1**<br>100 关骨架与经济平滑扩容 | 接入 `campaignMode: 'campaign_100f'`；10 首领日程与奇数 5 关精锐先锋波；R1–100 缓坡血量/多格血量软顶/词缀曲线；修正维斯帕等待上限与精炼按幕扩容（6→22 次） | `src/config.js`<br>`src/utils/boss_schedule_utils.js`<br>`src/spawn_system.js`<br>`src/wave_presets.js`<br>`src/ui/run_shop.js`<br>`src/combat/ammo_refinement.js` | **低**（纯数据配置 + 条件分支） | 1) `standard_20f` 既有测试 100% 全绿；<br>2) 新增 `tests/validate_campaign_100f_curve.mjs`：无头跑通 R1–R100 波次生成、血量单调性、商人最大等待 ≤5 回合、精炼上限=22、大型敌不倒挂 Boss HP |
| **Phase 2**<br>Alpha / Beta 晶石战场地形机关引擎 | 落地 6 大晶石战场机关实体、网格占位与防死锁检查、弹珠碰撞/激光折射挂钩、回合末供能/断源/过载/自修复/权限反转结算与三档性能降级渲染 | 新增 `src/campaign/crystal_terrain_config.js`<br>新增 `src/combat/crystal_terrain_system.js`<br>轻接 `src/spawn_system.js`、`src/combat_system.js`、`src/combat/collision.js`、`src/render_system.js` | **中**（涉及战斗物理碰撞与射线） | 1) 连续 100 次模拟生成无越界、无重叠、任意行保留 ≥2 列通道、总占格 ≤4；<br>2) 6 种机关交互（Beta 永不复活 / Alpha 6 次过载矿化 / 脉网断源切线 / 锁柱 3 击反转）全覆盖无头单测；<br>3) `perfQualityLevel==='low'` 0 `shadowBlur` |
| **Phase 3**<br>2 位新首领 + 五幕视觉/BGM + 终局抉择与无尽 | 实装 `boss_custos`（R80）与 `boss_arche`（R100 三阶段）配置/逻辑/精灵/音乐 Profile；实装五幕调色盘与侧边装饰带切换；实装 R100 终局抉择与 R101+ 无尽入口 | `src/config.js`（`BOSS_DB` / `bossConfigs`）<br>`src/spawn_system.js`<br>`src/combat_system.js`<br>`src/music_engine.js`<br>`src/render_system.js`<br>`src/ui/game_over.js` | **中高**（新 Boss 机制与终局 UI） | 1) 10 位 Boss 全部可在试炼场/战役按排期登场、破绽击破、狂暴切阶段且无卡死；<br>2) R100 击杀正确触发结局抉择并可无缝切入 R101+，验证 `getStarThresholds(dim, 120)` 对数收敛；<br>3) 全站 UI 零竖滚与 WCAG AAA 守恒 |

---

### 5.2 可直接接入现有代码的数据结构草案（JS / JSON Schema）

#### Schema 1：`CAMPAIGN_100F_CONFIG`（挂入 `src/config.js` 供 `ENEMY_CURVE_CONFIG`、`spawn_system.js`、`boss_schedule_utils.js` 读取）

```javascript
export const CAMPAIGN_100F_CONFIG = Object.freeze({
    modeId: 'campaign_100f',
    totalRounds: 100,
    endlessStartRound: 101,

    // R1-R20 与现行 1.055 完全一致（0 误差），R21+ 分段缓坡消除 V12 软上限剪刀差
    hpExponentByAct: [
        { act: 1, range: [1, 20],   exponent: 1.055 },
        { act: 2, range: [21, 40],  exponent: 1.046 },
        { act: 3, range: [41, 60],  exponent: 1.038 },
        { act: 4, range: [61, 80],  exponent: 1.032 },
        { act: 5, range: [81, 100], exponent: 1.028 },
        { act: 6, range: [101, 999], exponent: 1.025 }, // R101+ 无尽
    ],

    // 大型 V2 基底多格血量软封顶：Math.min(cap, hpMult * Math.pow(cols*rows, exp))
    largeFootprintHpCap: { power: 0.72, maxMult: 20.0 },

    // 10 首领固定排期 + 奇数 5 关精锐先锋波
    bossRounds: {
        firstBoss: 10,
        fixedInterval: 10,
        schedule: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
        bossOrder: [
            { round: 10,  id: 'ignis',     tier: 'mid_boss',   isBigBoss: false, act: 1 },
            { round: 20,  id: 'glacies',   tier: 'act_boss',   isBigBoss: true,  act: 1 },
            { round: 30,  id: 'mikro',     tier: 'mid_boss',   isBigBoss: false, act: 2 },
            { round: 40,  id: 'devourer',  tier: 'act_boss',   isBigBoss: true,  act: 2 },
            { round: 50,  id: 'viridis',   tier: 'mid_boss',   isBigBoss: true,  act: 3 },
            { round: 60,  id: 'tesla',     tier: 'act_boss',   isBigBoss: true,  act: 3 },
            { round: 70,  id: 'chimera',   tier: 'mid_boss',   isBigBoss: true,  act: 4 },
            { round: 80,  id: 'custos',    tier: 'act_boss',   isBigBoss: true,  act: 4 },
            { round: 90,  id: 'ouroboros', tier: 'mid_boss',   isBigBoss: true,  act: 5 },
            { round: 100, id: 'arche',     tier: 'final_boss', isBigBoss: true,  act: 5 },
        ],
        eliteVanguardRounds: [5, 15, 25, 35, 45, 55, 65, 75, 85, 95],
    },

    // 工坊、商人维斯帕与超凡精炼 100 关节奏校准
    pacing: {
        merchantFirstRound: 3,
        merchantWaitRange: [3, 5],          // 彻底修复高回合 3..round 等待爆炸
        merchantPreBossGuaranteedOffset: 2, // 每座 Boss 前 2 回合必现身（R8/18/.../98）
        refinementBaseRunCap: 6,
        refinementPerActBonus: 4,           // Act1=6, Act2=10, Act3=14, Act4=18, Act5=22
        preFinalDoubleWorkshopRound: 99,    // R99 决战前允许三仪殿连选两席
    },

    // 五幕主题、机关预算、新词缀与 BGM 区间
    acts: [
        {
            act: 1, id: 'act1_ember_frontier', name: '觉醒与余烬边镇', range: [1, 20],
            palette: { bg: '#14100e', accent: '#fb923c', trim: '#a6823c' },
            bgm: { bpmRange: [98, 108], intensityRange: [0.35, 0.52], leadBias: 'harpsichord' },
            terrainBudgetCells: 2,
            terrainPool: ['beta_vein_cluster'],
            newAffixes: [],
        },
        {
            act: 2, id: 'act2_adaptation_ruins', name: '迁徙古道与旧城遗址', range: [21, 40],
            palette: { bg: '#0f1621', accent: '#38bdf8', trim: '#94a3b8' },
            bgm: { bpmRange: [106, 118], intensityRange: [0.48, 0.65], leadBias: 'glassHarmonica' },
            terrainBudgetCells: 2,
            terrainPool: ['beta_vein_cluster', 'alpha_resonant_prism', 'stasis_vat_barrier'],
            newAffixes: [],
        },
        {
            act: 3, id: 'act3_alpha_rift', name: 'Alpha 裂隙与失控生态', range: [41, 60],
            palette: { bg: '#150c1d', accent: '#c084fc', trim: '#4ade80' },
            bgm: { bpmRange: [116, 128], intensityRange: [0.62, 0.80], leadBias: 'gothicReed' },
            terrainBudgetCells: 3,
            terrainPool: ['alpha_collector_conduit_net', 'alpha_resonant_prism', 'beta_vein_cluster'],
            newAffixes: ['crystalSiphon'],
        },
        {
            act: 4, id: 'act4_beta_sanctum', name: 'Beta 化石母脉与自修复圣殿', range: [61, 80],
            palette: { bg: '#0c1219', accent: '#67e8f9', trim: '#d4af37' },
            bgm: { bpmRange: [112, 124], intensityRange: [0.68, 0.86], leadBias: 'cathedralChoir' },
            terrainBudgetCells: 3,
            terrainPool: ['self_repair_aegis_wall', 'beta_vein_cluster', 'eternity_auth_pylon'],
            newAffixes: ['thermalNull', 'permissionLock'],
        },
        {
            act: 5, id: 'act5_gate_of_eternity', name: '永恒时代之门与首席之抉择', range: [81, 100],
            palette: { bg: '#07080f', accent: '#fef3c7', trim: '#e879f9' },
            bgm: { bpmRange: [120, 136], intensityRange: [0.78, 1.00], leadBias: 'fullOrchestra' },
            terrainBudgetCells: 4,
            terrainPool: ['eternity_auth_pylon', 'alpha_collector_conduit_net', 'self_repair_aegis_wall', 'alpha_resonant_prism'],
            newAffixes: ['mirrorArchive'],
        },
    ],
});
```

#### Schema 2：`CRYSTAL_TERRAIN_DB`（新建 `src/campaign/crystal_terrain_config.js`，接入 `spawn_system.js` & `combat_system.js` / `collision.js`）

```javascript
export const CRYSTAL_TERRAIN_CONSTRAINTS = Object.freeze({
    maxTotalOccupiedCells: 4,
    minOpenColsPerRow: 2,          // 6 列网格内任意行至少保留 2 列通道
    minRowsAboveDefeatLine: 2,     // 严禁贴底生成干扰防线判定
    allowBetaResurrection: false,  // 正典硬不变量：Beta 永不复活为 Alpha
});

export const CRYSTAL_TERRAIN_DB = Object.freeze({
    beta_vein_cluster: {
        id: 'beta_vein_cluster',
        crystalPhase: 'BETA',      // 不可逆惰性矿体
        footprint: { cols: 1, rows: 1 },
        collisionShape: 'aabb',
        unlockRound: 4,
        destructible: true,
        hpRatioOfRoundBase: 0.65,
        damageTakenMult: { pierce: 1.25, explosive: 1.25 },
        onDestroy: { fragmentsRange: [6, 18], spChargeGain: 0.35 },
        onEnemyTurnTick: { adjacentRangeCells: 1, grantShieldCharges: 1, fallbackHealPct: 0.06 },
        onEnemyCrush: { grantCrusherShieldCharges: 2, dropFragments: 0 },
    },
    alpha_resonant_prism: {
        id: 'alpha_resonant_prism',
        crystalPhase: 'ALPHA',
        alphaRole: 'conduit',
        footprint: { cols: 1, rows: 1 },
        collisionShape: 'hexagon', // 复用 collision_shapes.js polygon 切面
        unlockRound: 22,
        destructible: false,       // 仅在过载后不可逆矿化为惰性 Beta 碎岩
        freeDurabilityHitsPerShot: 2,
        damageAmpPerHit: 0.22,
        damageAmpCap: 0.66,
        bonusElementStacks: 2,
        laserSplitDamageRatio: 0.60,
        resonanceSweetSpot: [3, 5],
        overloadThreshold: 6,      // Act III 雷暴小节可覆写为 5
        onOverload: {
            advanceNonBossEnemiesRows: 1,
            mineralizeToBetaRubble: true, // ALPHA -> BETA 不可逆退化
        },
    },
    stasis_vat_barrier: {
        id: 'stasis_vat_barrier',
        crystalPhase: 'FACILITY',
        footprint: { cols: 2, rows: 1 },
        collisionShape: 'aabb',
        unlockRound: 26,
        destructible: true,
        hpRatioOfRoundBase: 1.8,
        blocksEnemyAdvance: true,
        shellVulnMult: { bounce: 1.5, cryo: 1.5 },
        sterileKillAttrs: ['pyro', 'venom', 'pierce'], // 灭活击碎 0 刷怪 + 掉符文/精华
        onSterileDestroy: { grantRandomRuneChance: 0.65, fallbackEssence: true },
        onBruteDestroy: { spawnEchoSpawnCount: 1, spawnHpPct: 0.25, guaranteedFragments: 8 },
        onEnemyCrush: { spawnSwarmCount: 2, spawnHpPct: 1.0 },
    },
    alpha_collector_conduit_net: {
        id: 'alpha_collector_conduit_net',
        crystalPhase: 'ALPHA',
        alphaRole: 'collector',    // 运行时成对生成 collector(1x1) + reservoir(1x1) + conduit 连线
        footprint: { cols: 1, rows: 1 },
        pairNodes: ['collector', 'reservoir'],
        unlockRound: 42,
        collectorHpRatio: 1.1,
        reservoirHpRatio: 1.6,
        turnTransferShieldPct: 0.15,
        frontierGrowthChargeTurns: 3,
        onCutConduitBySkillOrField: { blockTransferThisTurn: true, grantPlayerSp: 1 },
        onCollectorDestroyed: { severNetwork: true, mineralizeReservoirAfterTurns: 1 },
        onChargedReservoirDestroyed: { aoeRadiusPx: 140, maxHpTrueDmgPct: 0.12, bossDmgScale: 0.5 },
    },
    self_repair_aegis_wall: {
        id: 'self_repair_aegis_wall',
        crystalPhase: 'FACILITY',
        footprint: { cols: 2, rows: 1 }, // Act IV-V 可选 3x1（仍严守保留 >=2 列通道）
        collisionShape: 'aabb',
        unlockRound: 62,
        destructible: true,
        hpRatioOfRoundBase: 2.6,
        cycleTurns: { active: 1, vent: 1 }, // 1 回合反射开启 / 1 回合虚化散热（易伤 1.4x）
        ventDamageTakenMult: 1.40,
        endTurnRepairMissingHpPct: 0.35,
        suppressedRepairPctOnDot: 0.10,     // 灼烧/剧毒抑制自修复
        skipRepairOnFrozen: true,
        onDestroy: { exposeBackColumnTurns: 2, exposeDamageAmp: 0.30, stripAllShields: true },
    },
    eternity_auth_pylon: {
        id: 'eternity_auth_pylon',
        crystalPhase: 'FACILITY',
        footprint: { cols: 1, rows: 2 },
        collisionShape: 'aabb',
        unlockRound: 76,
        destructible: false,
        enemyDamageReductionPerPylon: 0.12,
        maxGlobalReduction: 0.36,
        mismatchDamageMult: 0.25,
        authSealPool: ['pierce', 'pyro', 'cryo', 'lightning', 'venom', 'reaction'],
        decodeHitsRequired: 3,              // 棱镜反应核或主动技密钥脉冲视为万能匹配
        onDecodedConvertToAlly: {
            durationTurns: 2,
            echoSplitDamageRatio: 0.50,
            spChargeGainPerPass: 0.15,
        },
    },
});
```

#### Schema 3：两位新首领 `boss_custos`（R80）与 `boss_arche`（R100）配置草案（直接对齐 `CONFIG.balance.bossConfigs` 与 `music_engine.js`）

```javascript
export const NEW_CAMPAIGN_BOSS_CONFIGS = {
    custos: {
        id: 'boss_custos',
        name: '圣殿门誓·库斯托斯',
        isBigBoss: true,
        act: 4,
        scheduledRound: 80,
        hpMult: 1.25,
        affixes: ['phaseShield', 'radiantAegis', 'permissionLock'],
        vulnerability: {
            attrs: ['bounce', 'pierce', 'wind', 'flying_sword', 'overcharge'],
            label: '权限解耦',
            mode: 'damage',
            damageRatio: 0.11,
            counterBonusMult: 1.35,
        },
        moveInterval: 4,
        repairIntegrityMax: 100,
        repairIntegrityPerPylon: 15,
        pylonSpawnCount: 2,              // 开战左右各 1 根 eternity_auth_pylon
        pylonSealRotateIntervalP2: 2,    // 狂暴后每 2 回合轮换锁柱印记
        onPylonConvertedByPlayer: { resetIntegrity: true, exposeTurns: 1 },
        themeWeights: { bounce: 2.5, pierce: 2.5, overcharge: 2.0 },
        musicProfile: {
            bpm: 118, rootHz: 73.42, rootCycle: [0, 1, 7, 0],
            padChord: [0, 3, 7, 12], allowLead: true, allowOoh: true,
            calm: { intensity: 0.64, bassFill: 'pedal', sig: { churchBell: true } },
            rage: { intensity: 0.96, bpm: 130, bassFill: 'driving16', sig: { churchBell: true, impactOnEnter: true } },
        },
    },
    arche: {
        id: 'boss_arche',
        name: '零号残响·阿刻',
        isBigBoss: true,
        isFinalBoss: true,
        act: 5,
        scheduledRound: 100,
        hpMult: 1.55,
        affixes: ['radiantAegis', 'mirrorArchive'],
        phases: [
            {
                phase: 1, hpThreshold: 1.00, label: 'Beta 归档壳',
                vulnerability: { attrs: ['pierce', 'pyro'], label: '归档外壳', mode: 'damage', damageRatio: 0.10 },
                terrainSpawn: [{ id: 'eternity_auth_pylon', count: 2, seals: ['pierce', 'pyro'] }],
                cloneSummonInterval: 2,
            },
            {
                phase: 2, hpThreshold: 0.65, label: 'Alpha 失控脉网',
                vulnerability: { attrs: ['pyro', 'cryo', 'lightning', 'venom', 'laser'], label: '脉网断流', mode: 'reaction', threshold: 4 },
                terrainSpawn: [{ id: 'alpha_collector_conduit_net', count: 2 }],
                syncGainPerActiveLink: 25,
                onAllLinksSevered: { exposeTurns: 1, exposedDamageMult: 1.45 },
            },
            {
                phase: 3, hpThreshold: 0.30, label: '记忆共振奇点',
                vulnerability: { attrs: ['any_refined_form', 'reaction'], label: '无声共鸣', mode: 'hits', hitThreshold: 6 },
                memoryPillarCount: 2,
                onMemoryPillarBroken: { tempMulticastBonus: 1, guaranteedRefinementProc: true, refillSp: true },
            },
        ],
        moveInterval: 5,
        themeWeights: { pyro: 1.8, cryo: 1.8, lightning: 1.8, venom: 1.8, pierce: 1.8, bounce: 1.8, laser: 1.8 },
        musicProfile: {
            bpm: 124, rootHz: 73.42, rootCycle: [0, 1, 7, 8],
            padChord: [0, 3, 7, 14], allowLead: true, allowOoh: true,
            calm: { intensity: 0.72, bassFill: 'straight8', sig: { harpsichordArp: true } },
            rage: { intensity: 1.00, bpm: 144, bassFill: 'driving16', sig: { keyShiftSemis: 2, fullChoir: true, impactOnEnter: true } },
        },
    },
};
```

### 5.3 自动化回归与数值平衡验收清单（供后续编码 Swarm 照单验收）

1. **既有 20 关基线零破坏（必跑）**：`node tests/validate_v150_master_redesign.mjs`、`node tests/validate_v151_scoring_scale.mjs`、`node tests/ui_adversarial_gate.mjs`、`node tests/validate_v151_workshop_scenes.mjs`、`node tests/validate_v151_ui_shell_noscroll.mjs` 全部保持 exit 0。
2. **Phase 1 新增验证 `tests/validate_campaign_100f_curve.mjs`**：
   - 验证 R1–R20 在 `campaign_100f` 与 `standard_20f` 下普通敌 HP 逐关 100% 一致；
   - 验证 R1–R100（及 R101–R150）基准 HP 与 `getStarThresholds` 严格单调递增；
   - 验证 `boss_schedule_utils.js` 在 `campaign_100f` 下精确按 `[10,20,30,40,50,60,70,80,90,100]` 排出 10 位不重复首领；
   - 验证商人维斯帕在 100 回合模拟中最大空窗严格 `≤ 5` 回合且每座 Boss 前 2 回合到访率 100%；
   - 验证 `MAX_REFINE_PER_RUN` 在 `campaign_100f` 下随幕解锁至 `22` 次，且四大 P0 不变量全守恒。
3. **Phase 2 新增验证 `tests/validate_crystal_terrain.mjs`**：
   - 连续 200 次随机布局压力测试：`occupiedCells <= 4`、`openColsPerRow >= 2`、0 敌阵重叠、0 贴底生成；
   - 验证 `alpha_resonant_prism` 第 5 击不触发脉冲、第 6 击必触发前压脉冲并不可逆矿化为 `BETA`（且永不复生为 `ALPHA`）；
   - 验证 `alpha_collector_conduit_net` 断源/切线/炸仓三路径与 `eternity_auth_pylon` 3 击反转归顺我方 2 回合。
4. **Phase 3 新增验证 `tests/validate_boss_custos_arche.mjs`**：
   - 验证 `boss_custos` 锁柱反转清零自修复协议并触发 1 回合暴露；
   - 验证 `boss_arche` 100%→65%→30%→0% 三阶段平滑切换、前世记忆晶柱击碎回满 SP 与超凡过载，以及击败后进入 R101+ 无尽模式不崩溃。
