# 《回响炼金师 · 世界观与视觉概念总手册》第 3 卷

## 弹珠材质体系、全页面视觉重置规范与概念图集生图总纲

> **文档角色**：本卷是《回响炼金师》的**材质层唯一事实源（Material SSOT）**——回答三件事：
> ① 弹珠与晶石到底"长什么样、由什么工艺造成这样"；② 全站每一个核心页面用什么物理场景承载信息；③ 8 张核心概念图怎么被"复现式"地生成，使 `image-generator` 每次产出的风格 100% 一致。
>
> **正典继承（只读，不改）**：
> - `docs/design/campaign/04_crystal_physics_and_island_canon.md` §1.1–§1.6（Alpha/Beta 拓扑压电-声子超材料、`ALPHA → BETA` 不可逆退化、§1.4 弹珠三阶段双保险物理闭环、五档品阶）、§2.1–§2.3（五层能源工艺谱系、四层考古器物视觉辨识标准）
> - `docs/design/diegetic_ui_art_bible.md` §2.1（65 : 22 : 8 : 5 光比预算与 24 角色色板）、§2.2（D1–D6 六套物理材质配方）、§2.6（R1–R4 四条硬禁令）
> - `docs/design/world-march/04_march_battlefield_terrain_and_scene_craft.md` §3.1–§3.3（四层考古 × 五圈层色板、模块化素材清单、L0–L6 渲染层级栈与 60 FPS 预算）
> - 圆桌 V2 已在运行态验证的架构（全宽自适应 + 战场渐透蒙层 + 直接点实体器物 + 3–4 字立体浮标 + 远景窗边维斯帕），其形态由 `src/styles/workshop_hall_diegetic.css` 与 `src/ui/workshop_hall_ui.js` 实测确认。
>
> **工作边界**：本卷只新建本文一个文件。零修改 `src/`、`index.html`、`sw.js`、`tests/` 与任何既有正典；零触碰 `d:\aibet`；零 `git commit` / `git push`。文中凡涉及工程量（像素、字节、毫秒、格数）一律给出可被下游脚本断言的数值，不给"看起来差不多"的形容词。
>
> **时代称呼铁律**：旧时代自称 **「晶冕纪（The Crystalline Crown Era）」**；后世对核心设施、永生计划与权限门统称 **「永恒时代」**；当代为 **「晚复种时代」**。本卷不使用任何姊妹库专名。

---

## §0 三条科技工艺铁律：本卷唯一的尺

用户对"像什么、不像什么"的容忍度已经归零。纵观全部返工记录（彩色扭蛋机、天蓝药液、绿框按钮、双黄点剪影旅商、悬浮黑弹窗、350px 舞台盒、1.3 KB 几何拼块器物），病灶只有一个：**画面在替玩家描述"一个游戏界面"，而不是"一个真实存在的、被使用过的工坊"。**

因此本卷一切判断，先过下面三条铁律。三条全部来自正典的物理设定，不是审美偏好，因此**可被逐条断言、可被逐张 Prompt 自查**。

### T1 · 科技层级严格分层，且**永不混档**

正典 §2.1 已经把人造物的外观刚性绑定到"能源获取方式 + 材料加工工艺"。所以任何一件器物，必须能被一句话归入下面三档之一；**同一画面内允许并存（旧遗物就摆在本地桌上），但同一件器物绝不允许跨档拼接**（例：不能用旧时代的圆角白瓷做本地炉子的外壳，也不能给本地铁箍弹珠刻上晶冕纪的暗金晶纹）。

| 档 | 名称 | 能源 / 动力 | 材料与工艺 | 视觉标记（认档靠这三样） | 绝对禁止混入 |
|---|---|---|---|---|---|
| **L 档** | 纯本地工匠手工自造（晚复种 · 外围/内环） | 炭火、脚踏皮风箱、畜力、水力、重力滚轨 | 陶晶内胆 + 厚重铸铁防爆壳 + 黄铜**铆钉**（不是车削环）+ 手工吹制厚壁杂色玻璃 + 原木 + 麻绳 + 熟铁锻打 | ① 铆钉与**焊疤**外露；② 玻璃**厚壁、气泡、色不匀**；③ 木结构用**榫接 + 麻绳绑扎** | 无烟囱的洁净曲面、精密刻纹、镜面切边、无缝铸件 |
| **M 档** | 拾荒混装拼修（灾变过渡层） | 本地热源 + 拆来的旧时代零件 | 本地粗铁架**强行卡装**旧时代黄铜音叉 / 失配法兰 / 粗铜导线，焊缝与焦痕外露 | ① **失配**（螺栓孔对不上，另打新孔）；② 热冲击**玻璃化熔痕**；③ 铜绿只长在没被摸过的地方 | 完美的配合公差、原厂编号与本地件同色 |
| **H 档** | 旧时代原厂精密遗物（晶冕纪 / 永恒时代） | 地幔声子-晶格无线谐振供能（无烟囱、无粗电缆） | 压电白瓷 + 黑曜石基座 + 暗金自修复晶纹 + 铅铜屏蔽夹层 + 高纯透明微晶 | ① **绝对无尖角**（全圆角/流线倒角）；② 六角蜂窝网格 + 360° 环形舱壁；③ 断供处边缘附**惨白 Beta 钙化壳** | 尖角、烟囱、粗电缆、任何"正在发光的魔法阵" |

> **判档口诀**：**看得见钉子和疤 = L；看得见对不上的孔 = M；看不见一颗钉、只看见一条不闭合的亮棱 = H。**

### T2 · 无霓虹、无赛博、无泛西幻：**发光只属于能量，不属于装饰**

`diegetic_ui_art_bible.md` 已把光比锁死为 **65 : 22 : 8 : 5**，并规定 24 个主色之外不得新增主色。本卷把它翻译成三条作图判断：

1. **暗部必须有材质纹理**。深黑不是 `rgba(0,0,0,.8)` 的平涂，而是"能看见石缝、木纹、锤坑的黑"。
2. **辉光面积单屏 ≤ 8%**，且只有四类光源有权发光：炉火/炭床、烛焰、药液与晶石内的能量，以及法阵金线（只做 1–2px 线）。发光体**不得带黑色投影**（它自己是光源）。
3. **颜色不得承担它不该承担的语义**：翡翠绿只表达药液与正向，秘紫只表达 Fever/术法，炽金只表达局内碎片。**"稀有度"绝不靠加饱和度表达，只靠封装档位（G1→G5）的金属与结构表达。**

> **反例即判死**：`#38bdf8` 天蓝边、`#0ea5e9` 天蓝药液、`#4ec796` 玉绿按钮、`#a855f7` 赛博紫、999px 圆角胶囊、`backdrop-filter` 磨砂、任何 `box-shadow: 0 0 Npx` 扩散光晕、任何"玻璃球里塞 5 颗彩色小珠"。这些不是"不够好看"，是**世界里不存在**。

### T3 · 零悬浮、零黑膜：**每一件东西都必须"搁"在某个东西上**

`P2 零悬浮` + `P3 实体接触` 是本作与"通用手游"最锋利的切割线。可执行版本：

| 编号 | 断言 | 反例 |
|---|---|---|
| T3-a | 任何可交互物必须有**承托面**：钉在墙上、搁在桌上、嵌在柜里、挂在链上、压着蜡 | 居中悬浮的卡片、飘在半空的图标 |
| T3-b | 物体与承托面之间必须有**不透明度 = 1 的接触阴影带**（不是 `filter: blur`），阴影锁 **右下 +45°**，高光锁 **左上 135°** | 一团 4px 高斯模糊灰 |
| T3-c | 任何"承载文字"的面必须 alpha = 1（木/铁/铜/纸/石）；只有光晕、烟、粒子允许半透明 | `rgba(10,11,20,0.54)` 全屏膜 + 46% 透光 |
| T3-d | 稀有/新获得/选中**不得靠发光描边**表达，只靠"金属亮棱 +2 阶 + 接触阴影加深 + 局部光池" | 彩色描边呼吸灯 |

---

## §1 弹珠与晶石素材概念体系

### 1.1 先说结论：为什么"高光彩球"在世界里不可能存在

玩家骂的"通用手游高光彩球"，在物理上有五处硬矛盾。这五条不是审美批评，是**设定自洽性检查**，因此也直接给出替代方案：

| # | 高光彩球的画法 | 与本作物理设定的矛盾 | 本卷的替代（可画） |
|---|---|---|---|
| 1 | 球体全反射环境、边缘强 Fresnel 泛白 | Beta 是**多畴矿化基态**，晶界随机散射，表面必须偏哑光、乳浊、有磨痕 | 哑光乳灰/乳白 + 仅 1px 冷白棱（`#d9f2ff`） |
| 2 | 内部彩虹折射、色散星芒 | Beta 内部无长程拓扑相干，只会有**晶界与水磨划痕**，不会色散 | 内部可见**粗晶界 + 等距层纹 + 气泡/裂隙**，同色温 |
| 3 | 高饱和荧光色作为"属性色" | 元素是**电畴织构 + 残余应变图样**，是结构与纹样，不是染料 | 元素靠**切片纹样 + 泄能槽几何 + 金属处理**表达（§1.4） |
| 4 | 发光描边、外发光球壳 | 只有击发瞬间才允许有能量释放；未上弦的弹珠不该亮 | 未上弦 = 哑光；上弦 = 仅内部纹样对比 +23%；击发 = 8% 预算的瞬时光 |
| 5 | 裸球，无夹具、无承托 | 它必须被炮台夹持、被钉板上弦，一定是**被包边**的 | 五档封装工艺（§1.3）：永远有金属包边与承托关系 |

> 一句话：**弹珠不是"珠子"，是一枚被金属包住的、有内部结构的工业零件。** 玩家在 28px 大小上认出的第一件事应该是"它被谁做的、做到第几档"，第二件事才是"它是什么属性"。

### 1.2 弹珠的"三件套"解剖（一切绘制与生图的共同骨架）

任何一颗弹珠，由三个可独立换材的部件构成。这是本卷最重要的结构约定——**属性换的是「芯」，档位换的是「环」，工艺换的是「箍」**。

```text
         ┌──────────── ③ 封装环 / 包边（档位 G1–G5 的表达位）
         │              金属材质、环数、刻纹、闭合与否、铆钉数
         ▼
    ╭────────╮
   ╱  ② 芯  ╲   ← 晶石切片/晶核：Beta 白胚 / 高纯晶核 / Alpha 掺杂 / 原厂微晶 / 超凡谐振核
  │   ◍◍◍   │      属性（元素）在这里表达：晶界纹样 + 残余应变色温
   ╲        ╱
    ╰──┬───╯
       ▼
   ① 箍 / 衬（本地铸铅、粗铁箍、锻铜带 → 与炮台夹爪、钉板音栓的机械接口）
```

| 部件 | 物理来源（正典） | 可画要素 | 决定了什么 |
|---|---|---|---|
| **① 箍 / 衬（Shroud）** | 本地铸铅内衬、熟铁箍、锻铜带；防爆与夹持 | 箍的条数（1–3）、锻打锤痕、铆钉、麻绳/铜丝缠扎、焊疤 | **工艺档位下限**（最土的一层） |
| **② 芯（Core）** | Beta 白胚 → 精炼晶核 → Beta 晶壳 + 微量 Alpha → 原厂军规晶核 → 微型 Alpha 网络 | 乳浊度、粗晶界、层纹、暗金丝脉、钙化壳、蜂窝分区 | **属性（元素）与品阶上限** |
| **③ 环 / 包边（Ring）** | 锻铜铆环 → 精工黄铜共振环（12 音栓槽）→ 遗物声学刻纹环 → 超凡三爪悬托环 | 环数、槽数、刻纹几何（同心双股音叉 / 六角蜂窝）、**亮棱是否闭合** | **与 `fac_pinboard` 音栓的耦合精度**，也是玩家读档位的主通道 |

> **可断言约定**：**亮棱永不闭合**——任何金属环的高光亮棱至少留一处断口（暗示金属厚度与"它不是塑料"）。这条在 UI 铭牌、按钮、弹珠环上通用。

### 1.3 五档封装工艺（G1–G5）材质规格表

五档严格对齐正典 §1.6 的品阶锁定：**1 档普通（粗提 Beta 惰性矿胚）、2 档稀有（精炼高纯 Beta 晶核）、3 档史诗（Beta 晶壳 + 微量受控 Alpha 掺杂）、4 档传说（晶冕纪原厂军规封装核心）、5 档超凡（微型 Alpha 自组织网络）**。

| 档 | 工艺名 | 对应品阶 | ① 箍 / 衬 | ② 芯 | ③ 环 / 包边 | 表面做旧 | 尺寸（逻辑 / 资源） | 唯一允许的光 |
|---|---|---|---|---|---|---|---|---|
| **G1** | **本地铸铅衬 · 三箍铁** | 1 档 普通 | 铸铅内衬（灰白、软、有流痕）+ **3 道熟铁箍**（锻打，非车削，箍宽不一） | 低温水磨 Beta 白胚：**乳灰白、完全不透、表面磨痕与水痕** | 无环，仅 1 处铜丝缠扎接头 | 铁箍锈斑 `#6E3B2B`、铅衬发暗、缝隙积灰 | 28px / 24·48·96 三档 | 炉火反光 + 1px 灰白棱（不发光） |
| **G2** | **锻铜铆环** | 2 档 稀有 | 保留 2 道铁箍，加 1 条**锤打薄铜带** | 精炼高纯 Beta 晶核：**半透乳灰，可见粗晶界与细气泡** | 铜带铆接 **6–8 枚扁圆铆钉**（铆钉窝有铜绿） | 铜绿只在铆钉窝 `#3f6b58`；铜带边缘有锤平痕 | 32px | 铜亮棱 1px `#c8a04a` |
| **G3** | **精工黄铜共振环** | 3 档 史诗 | 铁箍隐入内层，外露 1 圈**车削 + 拉丝黄铜共振环** | Beta 晶壳 + **微量受控 Alpha 掺杂**：内部出现**极细暗金丝状脉**沿晶界走（`#c9a45c`），整体仍不透明 | 环面 **12 等分音栓槽**（与 `fac_pinboard` 12 音栓一一对应）；环内侧刻 0/45/90 三处校准线 | 拉丝方向一致（单向），槽底积油发黑 | 34px | 环外棱 1px 冷白 `#d9f2ff` + 槽底暗金 0.5px |
| **G4** | **遗物声学刻纹环** | 4 档 传说 | 黑曜石基座 + **铅铜屏蔽夹层**（可见 2 层不同金属的切边） | 高纯透明微晶：**内部等距细层纹**（像岩芯切片）+ 顶端若断供则一圈**惨白钙化壳** | **360° 无尖角包边**，表面**几何蚀刻**：同心双股音叉纹 + 六角蜂窝格；无一颗铆钉 | 极少锈蚀；钙化壳哑白、边界不规则 | 36px | 刻纹槽内 0.5px 暗金（**不是发光**）+ 冷白棱 |
| **G5** | **超凡谐振核** | 5 档 超凡 | 无箍（自撑），由**三爪黄铜悬托环**机械夹持（三处断口，环不闭合） | **微型 Alpha 自组织网络**：六角蜂窝骨架 + 6 功能相微区（collector/conduit/reservoir/frontier/dormant/generic 表现为亮暗不同的微区），临界点火 | 三爪环 + 3 个接触点；爪臂走线细如发丝 | 爪臂根部有热蚀痕；微区边界有微裂纹 | 38–40px | 内部晶界渗出光（**≤8% 面积**），色温由元素决定；爪臂不发光 |

**五档的"一眼分辨"三通道**（28px 缩略图下也必须成立，顺序即优先级）：

1. **轮廓与环数**：G1 三条粗细不一的铁箍 → G2 出现铜带与铆钉凸点 → G3 变成一条**规整等宽**的环 → G4 环**消失成连续曲面**（无钉无箍）→ G5 出现**离体三爪**与缺口。
2. **芯的乳浊度**：越往后越透（G1 完全不透 → G4 可看清内部层纹 → G5 内部有分区）。
3. **金属"贵贱"**：铁锈 → 铜绿 → 亮黄铜 → 黑曜+铅铜双色 → 黄铜三爪。

> **严禁**：用"加一圈发光""加饱和度""加粒子"表达高品阶。G5 比 G1 高级，是因为**它的夹具被重新发明了**，不是因为更亮。

### 1.4 九元素的辨识造型（在真实晶石切片与金属包边下）

元素 = **内部晶格纹样（电畴织构 / 残余应变图样）** + **外圈泄能槽几何（释能通道）** + **金属的热/化学痕迹**。三者都必须在"哑光金属 + 乳浊晶体"的前提下成立。

| 元素 | 内部晶格纹样（芯） | 泄能槽 / 包边几何（环·箍） | 金属处理（真实的化学/热痕迹） | 色温（占 5% 以内） | 动效指纹（击发 1 帧） | 严禁 |
|---|---|---|---|---|---|---|
| **火 pyro** | **层状熔蚀弧纹**（平行弧层，像被热浪推过的糖浆） | 3 道**喇叭口**（外宽内窄），口沿外翻 | 铜面局部**热蚀蓝黑**（去饱和，不是彩虹） | `#ff5c10` 芯 + `#fff0a8` 口沿 | 口沿先亮、芯后亮（10ms 差） | 火焰贴图、橙红渐变球 |
| **冰 cryo** | **解理阶梯**（直角台阶断面，像方解石碎口） | 4–6 道**细密平行窄缝** | 金属**挂霜白细晶**（只在背光侧） | `#d9f2ff` + 玻璃青 `#3c7488` | 缝隙先起霜、再泛白 | 冰晶粒子、蓝色泛光 |
| **电 tesla** | **枝晶**（分叉树枝状金属插层，向心生长） | **双股音叉缺口**（与 `fac_relay_tower` 同构） | 铜 + 铁双层（法拉第式），层间有 0.5px 暗缝 | `#eed58c` 短弧 | 缺口间 1 帧两点跳接 | 电弧特效、闪电贴图 |
| **毒 venom** | **多孔海绵状矿化斑**（钙化，孔洞大小不均） | **斜向渗流孔**（3 孔，非对称） | 铜绿 `#3f6b58` 从孔口**向外蔓延**（活铜绿的形状） | 孔内 `#2f7a52` | 渗流：孔口由内向外变暗 | 绿色烟雾、荧光绿边 |
| **风 gale** | **薄壁环切**（可见壁厚与中空） | 3 条**螺旋铜导流叶**（旋转 40°），叶间留通孔 | 铜叶边缘被气流磨得发亮（唯一亮处） | `#7e8a9e` | 尘粒**绕行**（不穿模） | 旋风贴图、透明球 |
| **穿透 pierce** | **三棱晶锥**（非球形，锥尖朝前） | 裸弹：**无环箍**，仅尾部 1 枚稳定铜针 | 铁灰哑光，锥面抛光（唯一高光在锥棱） | 0.5px `#d9f2ff` 锥棱 | 锥尖先行 1 帧压缩 | 金属子弹、拖光长尾 |
| **散射 scatter** | **14 面多面体切割**（可见切面边界） | 环上 **6 孔**泄能槽 + 6 铆钉交替 | 切面棱被磨亮，铆钉窝有铜绿 | 同色温 5% 微高光（**禁止多色**） | 6 孔同时亮（无先后） | 彩虹折射、多色星芒 |
| **飞剑 flying_sword** | **拉长六棱柱**（长宽比 2.2:1） | **两片夹持铁夹**（可见夹持缝与横向螺栓）+ 尾部**双股音叉** | 铁夹有锻打锤痕；叉尾铜焊 | 夹缝内 0.5px `#eed58c` | 双股叉同步震颤 | 光剑、发光线、剑光拖尾 |
| **激光 laser** | **单轴晶棒**（柱状，端面洁净切割） | **3 段黄铜筒**套接（可见套接台阶）+ 前端**透镜片** | 筒身拉丝、端面**镜面切边**（唯一锐利处） | 端面一点 `#7ef58a`（≤2px） | 端面 1 帧亮点 → 迅速归灭 | 光柱、光束、发光枪管 |

> **色盲安全**：九元素在 28px 缩略图上必须靠**轮廓（球形/锥形/柱形/多面）**与**内部纹样方向（横向弧 / 直角阶 / 放射枝 / 多孔 / 环壁）**区分。颜色只是第三通道。批量出图时必须做一次灰度检查：灰度化后 9 颗仍可两两区分，否则重画。

### 1.5 同一颗弹珠的三态：未上弦 / 已上弦 / 击发退极化

正典 §1.4 的三阶段闭环在视觉上必须"看得见"，否则玩家无法理解"为什么每回合要重新上弦"。

| 状态 | 时刻 | 芯 | 金属 | 接触阴影 | 战斗内额外 |
|---|---|---|---|---|---|
| **未上弦（raw）** | 研磨前、击发后 | 乳浊度最高、纹样几乎不可见 | 铁箍灰暗，亮棱 **0 阶**（不反光） | 浅（`0 3px 0 rgba(4,5,10,.72)`） | 弹匣槽内轻微下沉 1px |
| **已上弦（armed）** | 从 `fac_pinboard` 滚出、进入炮台 | 纹样对比 **+23%**，暗金丝脉清晰 | 金属亮棱 **+2 阶**（`#9a7433 → #c8a04a`），亮棱**不闭合** | 深（`0 3px 0 rgba(4,5,10,.85), 0 9px 0 -2px rgba(4,5,10,.5)`） | 炮台夹爪闭合、1px 冷白棱常亮 |
| **击发退极化（spent）** | 命中后回收 | 去饱和 **40%**、纹样消失、表面浮白霜与细裂 | 金属亮棱掉 1 阶、口沿热蚀加深 | 最深（弹体变"重"） | 落地 1 次 3 帧弹跳后静止，不进尾迹层 |

> **战斗可读性铁律**：玩家在 0.2 秒内要判断"这发还上不上弦"。因此**未上弦与已上弦的差异必须首先是明度差异**（金属亮棱阶数与阴影深度），其次才是纹样。绝不允许用发光与否来区分——那会在 8% 辉光预算里互相打架。

### 1.6 资产规格与三处落点

| 落点 | 逻辑尺寸 | 资源尺寸 | 承载层（`world-march/04` §3.3） | 约束 |
|---|---|---|---|---|
| 战斗弹匣槽 / 战场弹珠 | 28px（G1–G3）/ 34–40px（G4–G5） | 96×96 PNG（@3x），单件 ≥ 18 KB | L3（Y-sort 立体层）+ L4（尾迹层，仅击发 8 帧） | 接触阴影由 L2 统一批处理，**不烘进贴图** |
| 工坊圆桌 / 选珠页实物 | 96–140px | 320–420px PNG，单件 ≥ 24 KB（< 24 KB 视为未换图，可 grep 断言） | 圆桌 Z1 器物层（底图之上、光效之下） | 必须与承托面咬合，见 §2.2/§2.3 |
| 图鉴 / 真理之书图版 | 160–220px | 480×480 PNG，含 3 层（主体 / 材质高光 / 动态光效分离） | 书页内嵌窗（羊皮纸压槽） | 光效层单独输出，供运行时独立叠色 |

> 三处落点共用同一套 G1–G5 造型语言，但**不许共用同一张图**：战场版要去掉桌面接触阴影、压缩内部细节（28px 下细节会变成噪点）；书页版要保留层纹与刻纹（那是玩家"研究"的对象）。

---

## §2 全站核心页面概念重置蓝图

### 2.0 统一构图语法（全站共用，先立规矩再画页面）

任何一屏都必须能被切成**三段光区**，且三段的比例固定。这是"沉浸"能被工程化的唯一办法。

```text
┌──────────────────────────────────────────────┐
│ A 区 顶部静默带  0–18%（9:16）/ 0–22%（HUD）  │  ← 只放"挂在墙上/悬在梁上"的东西；留负空间给标题
│    亮度最低（石室 #0b0d17），无强反光           │
├──────────────────────────────────────────────┤
│ B 区 主承载区  18–72%                          │  ← 唯一允许放可交互物的地方；
│    一个主光源（炉火/烛）+ 1–2 局部光池          │    所有物件必须"搁"在实体面上；焦点降亮 12%
├──────────────────────────────────────────────┤
│ C 区 底座/抽屉区  72–100%                      │  ← 桌沿、柜体、抽屉、铭牌、主 CTA
│    接触阴影最重，α=1 的实体木/铁               │    拇指热区（≥44px）
└──────────────────────────────────────────────┘
```

| 参数 | 值 | 说明 |
|---|---|---|
| 主光源方向 | 左上 **135°**（高光）；投影右下 **+45°** | 全站唯一，器物可转，光不转 |
| 焦点降亮 | 非焦点区 **−12%** 亮度（不是加黑膜） | 用"减少受光"实现聚焦，替代遮罩 |
| 光池半径 | ≤ 2.2× 受光物短边 | 超出即为"泛光"，违反 D6 |
| 转场 | **光照转场**：光源被遮挡/压低 → 暗；新场景的灯先亮 | 禁止全屏 fade 黑膜（那会被读成弹窗） |
| 景深 | 前景实、中景实、远景虚（≤ 1.5px 光学虚化，非 blur 贴图） | 保留远景可辨识度（玩家要看见战场） |

### 2.1 首页（Title / Home）：把"科技层级全貌"画成一张地质断面

**要解决的问题**：现在的标题页只能告诉玩家"这是个像素游戏"。它必须一眼说清三件事——**这是一座岛**、**岛上有两个时代**、**你要从最土的那一层开始**。

#### 2.1.1 构图（9:16，从上到下五条带）

```text
  0–12%   雾与低云（冷靛 #1e2336 → #2b3348），负空间留给标题
 12–34%   远景：旧时代孤岛主体剪影
          · 双股音叉无线中继塔（成对、无烟囱、无电缆）+ 六角蜂窝主城
          · 地幔吸能井环带以 6 点弧线暗示；海面一条冷光
 34–52%   中景：本地聚落（暖）
          · 砖砌锻炉烟囱 2–3 座（有烟，烟是唯一"脏"的东西）
          · 木构风车（叶片有麻绳与补丁）、高架重力滚轨
          · 屋顶是瓦 + 铆接铁皮补丁（L 档铁证）
 52–72%   近景：玩家所在工坊的屋顶/断崖边缘（瓦、木梁、锈铁檐沟）
 72–100%  前景：孤岛地质断面（4 层，占画面 1/4，是全图的信息核心）
```

**地质断面四层（严格对齐 §2.3 四层考古辨识矩阵）**：

| 层（上→下） | 纪元 | 画什么 | 色 |
|---|---|---|---|
| 第 1 层 | 晚复种（当代） | 陶晶内胆 + 厚铸铁防爆壳 + 黄铜铆钉 + 麻绳 + 粗切 Beta 砖 | 铸铁黑 `#34383C` / 黄铜 `#B8863B` |
| 第 2 层 | 裂晶灾变过渡 | 断裂环形结构上**强焊粗铁箍**、热冲击玻璃化熔渣、被 Beta 脉包裹 | 焦黑熔渣 `#2D2A32` / 钙化惨白 `#D8D6CE` |
| 第 3 层 | 晶冕纪（永恒时代） | **无尖角**白瓷 + 六角蜂窝 + 暗金晶纹 + 铅铜夹层 | 白瓷 `#ECEFF4` / 暗金 `#C9A45C` |
| 第 4 层 | 前晶纪工业 | 铆接碳钢、生铁管网、红砖烟囱残基、法兰盘（**无晶石共生**） | 锈铁褐 `#6E3B2B` / 旧红砖 `#8C4235` |

#### 2.1.2 入口控件实体化方案（拒绝"开始游戏"按钮）

| 入口 | 世界里是什么 | 位置 | 交互物理感 | 禁止 |
|---|---|---|---|---|
| **主入口：唤醒** | 断崖边一架**黄铜水准仪/测深盘**，铸铁拉环挂在盘心 | 右下（拇指可达），C 区 | 拉环下沉 2px + 水准泡由斜转平 + 齿轮咬合 1 声 | 发光按钮、渐变绿框、圆角胶囊 |
| **继续** | 崖壁嵌的**蚀刻铜牌**（记录上一世的进度刻痕） | 主入口左上 24px | 铭牌亮棱 +2 阶，进度数字滚动 140ms | 半透明黑卡片 |
| **图鉴 / 真理之书** | 悬链**青铜印章**，压在石壁铁钉上 | 右上 A 区（静默带） | 铜章摆 ±0.6°（`alch-candle-pulse` 降幅） | 圆形霓虹图标 |
| **设置** | 铸铁小铜章 36×36 + 铜拨杆 | 右上 | 拨杆位移 1px | Emoji 齿轮 |

> **标题处理**：标题不描边、不发光、不加黑底。用**暗刻（engraved）**：亮金字压在深蚀刻槽里（`0 1px 0 #2b1a06` + `0 -1px 0 #ffe9a8`），字色 `#fbe7b8` 落在 `#1c1206` 槽上（15.13 : 1）。副标题用羊皮纸小条压在断崖铁件上，倾斜 −1.1°。

### 2.2 筛选 1（开局选珠 / 遗物匣）：一个真实木案，不是弹窗

**要解决的问题**：这是玩家对"这游戏是否认真"的第一判断点。它必须是**一张正在使用中的本地工匠木案**，玩家伸手去拨开盒子里的东西——而不是"三个卡牌浮在黑弹窗里"。

#### 2.2.1 物理场景清单（生图与建模共用）

| 位置 | 物件 | 工艺痕迹（必须有，否则不真实） |
|---|---|---|
| 中央偏下 | **开启的铜扣考古盒**（盖翻开 105°） | 黄铜包角、铜扣已磨白、盒内有**旧绒布托**（压出凹槽）、盖内贴一张手写标签（墨迹晕开） |
| 盒内 | **3 枚晶石弹珠**（本局三选一）+ 2 个空槽（绒布凹陷可见） | 弹珠**嵌在凹槽里**、槽底压痕与弹珠直径严格匹配；G1 三箍铁 / G3 黄铜共振环 / G4 遗物刻纹环 各一 |
| 右侧 | 铸铜卡尺 + 一小截蜡烛（在铜盘上，蜡油流成一小滩） | 蜡油滴落痕、烛芯黑头、卡尺口有咬痕 |
| 左侧 | 一叠羊皮纸（绘图用，压着一枚火漆章）+ 石墨粉 | 纸角卷起、石墨抹痕、指甲印 |
| 前方（C 区） | 桌沿 + 半开的抽屉 + 黄铜拉手 | 桌沿倒角被手掌磨亮（一条 8px 宽的暖亮带） |
| 远景 | 暗处一扇窗，窗外冷光；窗边隐约站着**维斯帕**（半明半暗） | 只做剪影 + 护目镜 2 点烛光反光（≤2px，非发光） |

> **桌面必须"脏"**：木屑、铜锉屑、一小片碎晶、蜡滴、指甲划痕。干净 = 塑料 = 假。

#### 2.2.2 交互三步（"3D 浮字 + 直接点实物 + 光照转场"）

| 步 | 触发 | 画面变化 | 时长/曲线 |
|---|---|---|---|
| **1 起** | 进入页面 | 光池只照盒内（四周 −12%）；3 枚弹珠从桌面"长出来"（`scaleY .86 → 1`，**无模糊、无位移**）；3D 浮字随弹珠一起升起 | 320ms `ease-out`，错帧 60ms |
| **2 触** | 悬停/按住某枚 | 弹珠**在凹槽内旋转 12–18°**（手指拨动的物理结果）；接触阴影加深；环亮棱 +2 阶；相邻两枚 −12%；浮字上移 2px | 140ms `steps(1)` 硬阶（不做平滑滚动） |
| **3 定** | 点选 | 光池收拢成 1 个椭圆（宽 = 弹珠 2.4×）；盒盖**微合 4°**；火漆"确认"盖章 420ms；其余桌面降到 0.62 亮度 | 盖章 420ms；转场用"烛火被风压低→暗" 260ms |

**3D 浮字规格（与圆桌 `.awh-prop-name-3d` 同源，全站唯一实现）**：

```
3–4 字（如"熔蚀弹""共振环""遗物核"）
字色 #ffe9a8，3 层金属挤出阴影（只用 y 位移，禁 blur，禁模糊底影）：
  0 1px 0 #8a5f1f, 0 2px 0 #5b3b0e, 0 3px 0 #2a1804
字距 0.08em，字号 13–15px，字重 700
落法：浮在实物正上方 8–12px 的"干净空处"（不得被铜管/链条/边框穿过）
左右席位随圆桌内收弧度轻微 rotateY：左席外倾 +10°、右席内收 −10°、中席 0、旅商 8°
```

> **常见错误**：把 3D 浮字做成"标签贴纸"（加黑底、加圆角、加描边）。浮字必须**没有底板**，靠 3 层挤出阴影自己"立起来"。
>
> **已知偏差（待收口）**：运行态选中态仍带 `0 0 20px rgba(255,200,104,.9)` 软光晕，与 `D6` 的"禁止 `0 0 Npx` 扩散光"字面冲突。建议改为"亮棱 +2 阶 + 1px 冷白描棱"，把发光留给炉火/药液/法阵三个真实光源。

#### 2.2.3 与 DOM 的映射（保 ID/class 不变）

| 视觉 | DOM 契约（沿用既有） | 改造方式 |
|---|---|---|
| 三枚弹珠实物 | `[data-dispatch-choice]`（保留值域） | 命中区 ≥ 44×44，包在实物图外围透明热区 |
| 3D 浮字 | `.awh-prop-name-3d` | 强制 4 层挤出（父级不得 `text-shadow: none !important`） |
| 铜扣盒 | 新增容器（不接管 label） | `clip-path` 不规整盒盖，禁 `border-radius` |
| 主 CTA（确认） | `.alch-wax-seal-btn` | 火漆 `clip-path` 蜡边，按下 2px 下沉 |
| 底部抽屉 | `.alch-drawer-recess` | 木纹 + 内凹 AO + 黄铜拉手 |

### 2.3 工坊圆桌：基于 V2 已验证架构，写死"战场渐透蒙层"规则

圆桌 V2 已经跑通，**它的形态就是本卷的基准，不要重做，只做科技分档升级**。先把已验证的架构固定成不变量：

#### 2.3.1 已验证架构的四条不变量

| # | 不变量 | 实测依据 | 后续不许做的事 |
|---|---|---|---|
| **R1** | **全宽自适应**：overlay 在 390 宽下 `left = 0, width = 390`，无黑边、无 440px 外壳 | `rtv2_01_safari_390x660.png` / `rtv2_02_pwa_390x844_merchant.png` 实测 | 不许回退成居中定宽盒子 |
| **R2** | **背面透出真实战场**（三段式渐透，见 §2.3.2） | 顶遮罩 `0.94 → 0.82@36px → 0@56px`；由下至上 `0.92 → 0.86@40% → 0.34@72% → 0.18@100%` | 不许加 `backdrop-filter`、不许方形黑卡、不许整屏 alpha<1 的黑色渐变当"底层" |
| **R3** | **直接点实体器物**：取消 64×46 缩略黑框，器物本体即入口 | `.awh-stage-frame` 已废弃（`W-10`） | 不许恢复"仪器缩略图" |
| **R4** | **3–4 字立体浮标 + 远景窗边维斯帕** | `.awh-prop-name-3d` 3 层金属挤出；旅商在拱窗 `left:74% / top:-5% / w:24% / h:42%`（实测盒顶 ≈493px）+ 椭圆径向蒙版（`ellipse 70% 78% at 50% 46%`） | 旅商不许出现矩形黑底/硬边卡片 |

#### 2.3.2 战场渐透蒙层规则（R2 的可断言版本）

这是"沉浸"与"穿帮"之间的唯一分界线。**三段，缺一不可**：

```text
 y = 0 ───────────────────────────────────────────
        ① 顶罩（挡旧 HUD 顶栏）
        linear-gradient(to bottom,
          rgba(5,4,9,0.94) 0, rgba(5,4,9,0.82) 36px, rgba(5,4,9,0) 56px)
        断言：截图顶部 0–36px 内不存在旧 HUD 文本像素
 y ≈ 56 ──────────────────────────────────────────
        ② 中段"看得见的战场"（透光，不是黑膜）
        线性由下至上：rgba(4,3,7,0.92) 0% → rgba(6,5,11,0.86) 40%
                      → rgba(7,6,13,0.34) 72% → rgba(7,6,13,0.18) 100%
        即：台面处最实（0.92）、向上渐透、到顶由 ① 完成补遮
        断言：能清楚分辨敌人轮廓、棋盘格线、炮台；但不得读出锐利文字
 y = 台面上沿 ────────────────────────────────────
        ③ 实体台面以下（α = 1）
        胡桃木台面 + 桌沿倒角 + 柜体/抽屉
        断言：台面区域内不存在任何战场像素
```

三条配套禁令：

1. **禁止 `backdrop-filter`**（把它变成"磨砂玻璃"就是弹窗）。
2. **禁止叠两层黑膜**（顶罩与中段渐变必须各自独立、互不覆盖超过 56px）。
3. **禁止把蒙层做成"中间透、四周黑"的径向**——那会让焦点偏向屏幕中心，而圆桌的焦点在三件器物上。

#### 2.3.3 L / M / H 三档桌面素材升级路径（同一布局，只换材质与"多出来的结构"）

三档共用**同一套坐标、同一套热区、同一套浮字位置**（保证运行态零回归），只换下面这张表的 12 项差异：

| 项 | L 档（纯本地自造 · 前期） | M 档（拾荒混装 · 中期） | H 档（旧时代遗物 · 后期） |
|---|---|---|---|
| 台面 | 厚胡桃木板，**可见 3 道板缝**与刨痕 | 台面上加一块**铆接铁板**补丁（边缘翘起） | 台面下沉为**黑曜石基座**，边缘一圈**无尖角**包边 |
| 分馏仪 | 手工吹制**厚壁杂色绿玻璃**曲颈瓶（气泡、色不匀）+ 木架 + 麻绳绑扎 | 瓶身外加**两道失配铁箍**，卡一只旧黄铜法兰（孔对不上，另打新孔） | 圆柱**高纯透明微晶**分馏腔 + 铅铜夹层 + 六角蜂窝托 |
| 熔炉 | **砖砌炉膛** + 陶晶内胆 + 铸铁防爆壳 + **脚踏皮风箱** | 炉侧强焊**旧时代黄铜音叉**做增压，焊缝焦黑 | 环形无尖角炉体 + 暗金自修复晶纹 + 无声子排烟口 |
| 铁砧 | 粗锻**熟铁砧**（锤痕深）+ 木墩 | 砧面加装**失配落锤限位架** | 铸铁基座 + **声学共振校准槽** + 蚀刻刻度 |
| 紧固件 | **铆钉 + 麻绳 + 木楔** | 铆钉 + **螺栓 + 粗铜导线** | **无钉**，只见不闭合亮棱与连续曲面 |
| 光源 | 炭火橙（唯一暖源）+ 1 根蜡烛 | 炭火 + **漏电微弧**（≤2px，铜绿侧） | 炉内晶格辉光（翡翠/秘紫）+ 冷石环境光 |
| 做旧 | 烟熏炭黑、木屑、蜡滴 | 焊疤、焦痕、玻璃化熔渣 | 极少锈蚀；断供处一圈**惨白钙化壳** |
| 远景窗 | 木框窗，冷光 | 木框 + 铁皮补丁 | 拱窗，窗外可见双股音叉塔剪影 |
| 维斯帕 | 站在窗边暗处（剪影 + 2 点反光） | 同上，身前多一只**样本管背架** | 同上，斗篷下摆可见铅铜屏蔽内衬 |
| 器物底座 | 木托 + 麻布垫 | 木托 + 铁板 | 白瓷凹槽 + 暗金刻纹 |
| 动态光效 | 炉火闪烁 + 药液气泡 | + 漏电微弧 + 蒸汽 | + 晶格呼吸 + 声子脉冲波纹 |
| 禁止 | 任何精密刻纹、任何洁净曲面 | 任何"完美配合" | 任何铆钉、烟囱、粗电缆 |

> **升级的实现方式**：不是"换一张全屏图"，而是**同一场景的三层叠换**——底图（台面/墙）、器物件（3 件）、光效层（5 个粒子系）。这样三档可以逐件过渡（玩家修好一件就换一件），也符合"设施随剧情逐个解锁"的叙事要求。

### 2.4 其余核心页：统一材质语法与实体载体映射表

**规则**：左列是"玩家想做的事"，中列是"它在世界里必须是什么实体"，右列是材质与光影。**没有中列，就不许出现在画面上。**

| 页面 / 功能 | 世界内实体载体 | 主材 / 次材 | 光影 | 交互物理感 | 严禁 |
|---|---|---|---|---|---|
| **战斗主界面** | 铸铁**仪表条**（横贯顶）+ **黑曜石弹匣凹槽**（3 槽）+ 7 段 LCD + 嵌铜刻尺（回合）+ 黄铜碎晶匣 | 铸铁 D2 / 黄铜 D3 / 黑曜石 | 逐控件 α=1；仪表条受炉火暖勾 1px | 指针微动；收碎片时匣口亮金扩张 420ms | 半透明顶栏 + `blur(8px)`；999px 胶囊；Emoji |
| **行商（维斯帕摊位）** | 折叠**木架摊** + 黄铜**天平**（砝码即价格）+ 一排**厚壁玻璃样本管** + 火漆账本 + 铁皮提灯 | 木 D1 / 玻璃 D5 / 黄铜 D3 / 羊皮纸 D4 | 提灯为唯一暖源；样本管透冷光 | 天平倾斜 = 成交；账本翻页 = 刷新货源 | 悬浮商品网格；霓虹价格签；"限时"闪烁 |
| **熔炉（热压合成）** | 砖砌炉膛 + 铸铁炉门 + **温度刻盘与汞柱**（取代 Fever 条）+ 炉顶紫烟 + 炉前铁砧台 | 铸铁 D2 / 耐火砖 / 玻璃管 / 紫烟 D6 | 炉膛为最强光源（22% 预算的主承载） | 拉风箱 = 加压；汞柱随 Fever 上升；满溢时液柱亮金脉冲 | 彩色进度条；紫粉渐变；炉门发光描边 |
| **锻铁台（符文锻造）** | 铸铁砧 + **落锤限位架** + 声学共振校准槽 + 6 格锤次刻痕（蚀刻在砧侧） | 铸铁 D2 / 黄铜 D3 | 落锤瞬间火星（≤8 颗，暖 `#fff3c8`），砧面反 1 点 | 三态：脱靶闷响/命中清响/甜区双响 + 砧面震颤 | 百分比数字；发光符文飘字；连击彩条 |
| **真理之书（图鉴）** | 皮面装订厚册（缝线可见）+ 黄铜包角 + 毛边书页 + 铁钉压页 + 桌角烛台 | 皮革 / 羊皮纸 D4 / 黄铜 D3 / 烛火 | 烛台为唯一暖源；书页受光呈米黄 | 翻页有纸纤维回弹 120ms；插图嵌在纸面压槽里 | 全屏半透明图鉴面板；卡牌网格；发光边框 |
| **工厂 / 精炼（分馏、钉板）** | 重力滚轨木架 + 可插拔铜/晶音栓阵列 + 手摇发条行星齿轮 | 木 D1 / 铜 D3 / 晶 | 药液翡翠绿（唯一液色）；轮系受炉火侧光 | 摇柄转动 = 分选；音栓插入 = 上弦 | 蓝色药液；玻璃球内彩珠；彩色扭蛋机 |
| **背包 / 弹药库** | 抽屉式**木格匣**（每格一个凹槽，弹珠嵌着）+ 黄铜编号牌 | 木 D1 / 黄铜 D3 / 绒布 | 翻格时局部光池 | 抽出格子 = 查看；放入 = 嵌入凹槽 | 卡片网格；滚动列表；图标平铺 |

> **跨页一致性检查（每次改动后跑一遍）**：把 7 个页面截图并排看，如果去掉文字后玩家分不清哪张是哪张，说明**材质语法没有统一**；如果去掉颜色后玩家分不清，说明**结构语言没有区分**（L/M/H 档位没有生效）。

---

## §3 8 张核心概念图（Concept Plates）标准化生图 Prompt 与验收卡

### 3.0 生图总纲：让 `image-generator` 只能产出一种风格

风格漂移的根因不是模型不行，是**每次重写了 prompt**。因此本卷采用"**一个全局前缀 + 一个全局负面 + 每张只追加场景差异**"的三段式。任何一张图，最终 prompt = `STYLE_CORE` + `PLATE_SCENE` + `PLATE_NEGATIVE`。

#### 3.0.1 全局风格前缀 `STYLE_CORE`（8 张逐字复用，不得改写）

```text
STYLE_CORE:
painterly-realistic dark industrial archaeology concept art, world of a small
volcanic island in the late "recovery era": handcrafted brass-and-cast-iron
precision instruments built by local artisans, layered over the silent ruins of a
lost crystalline civilisation. Strictly physical materials, no magic: hand-hammered
cast iron with visible hammer dimples and rivets, oxidised brass with verdigris only
inside crevices and rivet cups, worn walnut with planks and plane marks, thick
hand-blown green glass with bubbles and uneven wall thickness, aged parchment with
fibre grain, beeswax-red sealing wax, matte basalt, unpainted piezoelectric white
porcelain with soft rounded corners. Single warm key light from the upper left
(135 degrees): ember orange / candle flame. Cold indigo-grey ambient fill from the
room. Hard directional contact shadows cast to the lower right (45 degrees), no soft
gradient shadows. Light budget: about 65 percent cold indigo-grey shadow with visible
stone and metal texture, 22 percent warm ember key, 8 percent saturated emerald-green
and mystic-violet glow that only comes from real energy sources, 5 percent cold
specular rim highlights on metal edges. Matte surfaces only; soot, fingerprints,
solder seams, scratch marks, dust and small debris visible. Cinematic chiaroscuro,
deep blacks that still show material texture, muted desaturated palette, no bloom,
no lens flare, no glow smoothing. 35mm perspective, medium depth of field, props
sitting on real supporting surfaces with hard contact shadows. Concept-art keyframe,
high micro-detail, physically plausible construction, no text, no lettering,
no watermark, no signature.
```

#### 3.0.2 全局负面前缀 `GLOBAL_NEGATIVE`（8 张逐字复用）

```text
GLOBAL_NEGATIVE:
neon, neon outlines, glowing neon tubes, LED strips, cyberpunk, hologram,
holographic interface, sci-fi HUD, floating UI panels, glassmorphism, frosted glass
overlay, black translucent modal window, rounded pill UI, magic circle, arcane runes
glowing, spell effects, fantasy elves, ornate gothic filigree, baroque gold scrollwork,
generic mobile-game glossy orb, plastic shine, candy-colored crystal, rainbow
refraction, iridescent sparkles, purple-pink gradient lighting, bloom, lens flare,
bokeh balls, volumetric god rays, laser beams, energy swords, spaceships, chrome,
mirror-polished steel, chibi, anime, cartoon outlines, cel shading, pixel art,
oversaturated, HDR, flat vector, minimalist modern furniture, text, letters, caption,
logo, watermark, signature, extra fingers, deformed hands, disfigured faces,
low detail, blurry, jpeg artifacts.
```

> **为什么这么长**：每一条都对应一次真实跑偏（见 §3.10 复盘表）。负面 prompt 是"删掉未来"，比在正面里反复强调"不要"更有效。

#### 3.0.3 通用技术参数（8 张共用）

| 项 | 值 |
|---|---|
| 采样与风格 | 无 preset；`--style raw`；不做 upscale 二次重绘（会引入塑料感） |
| 输出尺寸 | 9:16 → 1440×2560；3:4 → 1536×2048；16:9 → 2560×1440（先出 1 张，验收通过再同 seed 出 2 变体） |
| seed 纪律 | 同一 Plate 的变体必须**记录 seed**并写进归档文件名（`p01_s123456_a.jpg`），便于复现 |
| 后处理 | 只允许：裁切、轻度降饱和（≤5%）、加暗角（≤12%）。**禁止**锐化、加发光、加粒子、加文字 |
| 归档 | `docs/design/concept_bible/plates/p0X_<slug>_<seed>_<v>.jpg` + 同名 `.md` 验收卡（本卷 §3.x 复制一份勾选） |

#### 3.0.4 每张图都要过的 6 条通用验收（不通过就重跑，不许修图糊过去）

| # | 断言 | 判法 |
|---|---|---|
| V1 | **无霓虹/无赛博**：全图不存在饱和青蓝边、发光描边、紫粉渐变光 | 目视 + 取色（出现 `#38bdf8` 系即废） |
| V2 | **无泛西幻**：不存在魔法阵、发光符文、精灵/哥特繁复纹样 | 目视 |
| V3 | **材质可摸**：木有纹、铁有锤坑、铜有亮棱不闭合、玻璃有气泡、纸有纤维 | 100% 放大看局部 |
| V4 | **零悬浮**：每个物件都能指出"它搁在什么上"，且有右下 +45° 硬投影 | 逐件点数 |
| V5 | **光比成立**：暗部有纹理，暖光面积明显小于冷暗面积，辉光面积 < 约 8% | 缩略图看第一眼是"暗"而不是"亮" |
| V6 | **无文字/无水印**；画面内不出现可读字符（可留不可读的刻痕） | 目视 + OCR 抽查 |

### Plate 01 · 首页全景：旧时代孤岛 × 本地手工业聚落

| 项 | 内容 |
|---|---|
| **用途** | 标题页背景（9:16），三层景深 + 地质断面 |
| **画幅** | 9:16 竖屏，1440×2560 |
| **中文说明** | 竖幅大远景。上半是冷雾中的孤岛天际线：**成对的双股音叉无线中继塔**（无烟囱、无电缆、无尖角）与六角蜂窝状主城剪影；中段暖区是**本地聚落**——两座砖砌锻炉烟囱冒着薄烟、一座木构风车（叶片打补丁、绑麻绳）、一段高架重力滚轨；前景是玩家所在工坊的瓦顶与锈铁檐沟；画面最下方 1/4 是**地质断面**，自上而下依次露出：陶晶内胆+铸铁防爆壳+黄铜铆钉、强焊粗铁箍与玻璃化熔渣、无尖角白瓷与暗金晶纹、铆接碳钢与红砖烟囱残基。顶部 12% 留空给标题，不放任何物件。 |
| **Prompt** | `STYLE_CORE` + `PLATE01: vertical wide establishing shot of a small volcanic island at dusk seen from a cliff ledge. Upper third: cold mist, a pair of tall twin-fork resonance towers of unpainted white porcelain with soft rounded corners, no chimneys and no cables, and a distant hexagonal honeycomb city silhouette. Middle band: a warm handcrafted settlement, two squat brick furnace chimneys with thin smoke, one wooden windmill with patched cloth sails tied with hemp rope, a raised timber gravity-rail trestle. Foreground: workshop roof tiles with rusted iron gutters and patched tin. Bottom quarter: a cut-away geological cross-section of the island showing four strata from top to bottom: glazed ceramic-lined cast-iron shell with brass rivets, crude welded iron hoops around vitrified slag, unpainted white porcelain with faint dark-gold crystalline veins and rounded edges, and riveted carbon steel with red brick chimney foundations. Empty dark sky in the top 12 percent for a title. Scale contrast between the two eras must be obvious: tiny warm human settlement below, enormous silent crystal-era towers above.` + `PLATE01_NEG: tall thin fantasy castle, cathedral spires, thatch village, steam locomotive, airship, glowing tower lights, floating crystal above the island, satellite dish, power lines, electrical cables, colourful rooftops, sunset oranges dominating, anime sky, dramatic clouds poster look.` |
| **验收卡** | ☐ 双股音叉塔成对且**无烟囱无电缆** ☐ 本地烟囱**有烟**、塔**不发光** ☐ 断面四层可从材质分辨（不是四条色带） ☐ 顶部 12% 干净可压标题 ☐ 暖区面积明显小于冷区 ☐ 无任何文字招牌 |
| **常见跑偏** | ① 画成"奇幻城堡+魔法塔" → 追加 `utility infrastructure, engineering cross-section, no crenellations`；② 断面画成"分层蛋糕" → 追加 `broken irregular strata edges, rubble and rebar at layer boundaries`；③ 塔发光 → 删掉正面所有 `glow` 词，追加 `unlit, daylight-grey porcelain` |

### Plate 02 · 筛选 1：木案上的遗物匣（沉浸式选珠）

| 项 | 内容 |
|---|---|
| **用途** | 开局三选一页面背景（9:16），顶部留标题区 |
| **画幅** | 9:16 竖屏，1440×2560 |
| **中文说明** | 30–45° 微俯视。一张**用旧了的本地工匠木案**占满画面：中央偏下是一只**开启的铜扣考古盒**（盖子翻开约 105°，黄铜包角磨白，盒内旧绒布托上压出 5 个凹槽，其中 3 个嵌着实体弹珠——从左到右分别是三箍铁弹（哑光乳白芯）、黄铜共振环弹（内见暗金丝脉）、遗物刻纹环弹（半透微晶+等距层纹））；右侧一支矮蜡烛在铜盘上（蜡油成滩、烛芯黑头）与一把铸铜卡尺；左侧一叠羊皮纸与一枚火漆章；前方桌沿被手掌磨出一条暖亮带，桌沿下半开抽屉露出黄铜拉手；背景极暗，远处一扇窗的冷光，窗边隐约站着穿粗麻斗篷、戴黄铜护目镜的旅商剪影。桌面有木屑、铜锉屑、一小片碎晶、蜡滴。顶部 18% 压暗留空。 |
| **Prompt** | `STYLE_CORE` + `PLATE02: three-quarter overhead view of a worn walnut artisan workbench filling the frame. Center: an opened archaeological case with tarnished brass corner brackets and a brass clasp worn shiny, lid open at about 105 degrees, inside old felt padding pressed with five round recesses, three of them holding physical marble-like industrial balls: left one is a matte milky-white stone core bound by three uneven hand-forged iron hoops, middle one has a turned brass resonance ring with twelve keyed notches and faint dark-gold filaments inside a translucent grey-white core, right one is a semi-transparent micro-crystalline core with evenly spaced strata inside a seamless rounded dark-obsidian and lead-copper rim. Right side: a short candle on a brass dish with a pool of wax, a cast-brass caliper with bite marks. Left side: a stack of parchment sheets weighted by a red wax seal, a pinch of graphite powder. Foreground: the front edge of the bench polished warm by hands, a half-open drawer with a brass pull. Background almost black, a cold-lit window with the silhouette of a hooded figure wearing brass dust goggles. Fine debris on the wood: sawdust, brass filings, one small crystal shard, wax drips. Top 18 percent dark and empty for a title. All objects rest on real surfaces with hard contact shadows.` + `PLATE02_NEG: three floating cards, card grid, UI slots, glowing selection ring, glass balls with colourful beads inside, treasure chest with gems, ornate jewellery box, velvet rope, dungeon table, magic tome, red glowing marbles.` |
| **验收卡** | ☐ 有 3 枚弹珠，且**档位各不相同**（铁箍/黄铜环/刻纹环） ☐ 弹珠**嵌在绒布凹槽里**（不是平放、不是悬浮） ☐ 盒盖有**铜扣与包角**，且被磨亮 ☐ 桌面有**至少 3 类碎屑** ☐ 蜡烛蜡油成滩、烛芯黑 ☐ 顶部 18% 可压标题 ☐ 远景有人影但**不可辨五官** |
| **常见跑偏** | ① 变成"宝箱开宝石" → 追加 `industrial specimen case, felt padding, machined metal rims, no gemstones`；② 弹珠变高光彩球 → 追加 `matte milky stone, no internal rainbow, no sparkle`；③ 出现卡牌/格子 → 追加 `no cards, no grid overlay, no user interface` |

### Plate 03 · 工坊三仪殿（L 档 · 纯本地工匠自造）

| 项 | 内容 |
|---|---|
| **用途** | 圆桌 L 档整套桌面素材的参考板（可抠图） |
| **画幅** | 16:9 横板，2560×1440 |
| **中文说明** | 一件件摊开的三件套器物，等距并置，全在**同一片深色平背景**上（便于抠图），底部有一条共用的木板台面与硬投影。左：**手工吹制厚壁杂色绿玻璃分馏仪**（瓶身有气泡、壁厚不匀、瓶颈用麻绳绑在木架上，下方一只接液小铜碗）；中：**砖砌熔炉**（陶晶内胆、铸铁防爆壳、黄铜铆钉、右侧脚踏皮风箱带褶皱皮囊与木踏板，炉门缝透出炭火橙光）；右：**粗锻熟铁砧**（锤痕深、木墩底座、砧旁一小堆炭与一把锻钳）。三件都要有真实使用痕迹：烟熏、炭黑、锈斑、蜡滴、磨亮的握把。 |
| **Prompt** | `STYLE_CORE` + `PLATE03: product-style three-quarter view of three handcrafted workshop devices arranged in a row on a single worn wooden plank surface, isolated against a flat very dark background with empty space around each object for easy cut-out. Left: a fractionating apparatus of thick uneven hand-blown dark-green glass with visible bubbles and wavy wall thickness, lashed with hemp rope to a rough timber frame, a small brass catch bowl underneath. Center: a squat brick furnace with a glazed ceramic inner lining, a heavy cast-iron blast shell, brass rivets, and a leather foot bellows with creased hide and a wooden treadle; ember-orange light only from the furnace door gap. Right: a rough forged anvil with deep hammer marks on a timber stump, a small heap of charcoal beside it and a pair of forging tongs. All three must show honest use: soot, charcoal dust, rust patches, wax drips, polished hand-worn grips, no clean new metal anywhere. Same warm key light from upper left, hard contact shadows to lower right.` + `PLATE03_NEG: laboratory glassware set, chemistry beakers, chrome still, steam-punk copper boiler with pipes, glowing blue liquid, fantasy alchemy table, floating objects, symmetrical layout, white seamless infinity background, product photography studio lighting.` |
| **验收卡** | ☐ 玻璃**厚壁 + 气泡 + 色不匀**（不是实验室器皿） ☐ 熔炉是**砖砌**且带**脚踏皮风箱** ☐ 铁砧有**深锤痕**且坐在**木墩**上 ☐ 三件共**同一块木台面**（同一透视/同一投影方向） ☐ 背景均匀可抠 ☐ 无任何发光线、无蓝色液体 ☐ 有烟熏/炭黑/锈斑 |
| **常见跑偏** | ① 变"化学实验器材" → 追加 `thick-walled rustic glass, crooked neck, rope lashing, ceramic crucible`；② 变蒸汽朋克 → 删除所有 `pipe, gauge, pressure valve`，追加 `no pipes, no pressure gauges, no riveted steel plate`；③ 三件透视不一致 → 追加 `single consistent horizon line, orthographic three-quarter view` |

### Plate 04 · 同一套三仪殿（H 档 · 旧时代精密遗物）对比板

| 项 | 内容 |
|---|---|
| **用途** | 圆桌 H 档材质参考 + 向玩家证明"科技层级跃迁" |
| **画幅** | 16:9 横板，2560×1440（与 Plate 03 **同机位、同台面、同光向**） |
| **中文说明** | 与 Plate 03 完全相同的三件套、完全相同的构图与光向，但全部换成晶冕纪原厂遗物：左为**圆柱高纯透明微晶分馏腔**（无尖角、铅铜夹层、六角蜂窝托、内部等距层纹）；中为**环形无尖角炉体**（暗金自修复晶纹在表面走线，无烟囱、无声子排烟口、断供处边缘一圈惨白钙化壳）；右为**铸铁基座上的声学共振校准砧**（砧面有蚀刻刻度与共振槽，无锤痕，边缘连续曲面）。整组**无一颗铆钉**，只有"不闭合的亮棱"与连续曲面。台上比 L 档少一件东西、多一层秩序。 |
| **Prompt** | `STYLE_CORE` + `PLATE04: same product-style three-quarter view, same wooden plank surface, same camera and same warm key light as a local-artisan set, but now every device is an intact relic of the lost crystal era. Left: a cylindrical fractionation chamber of high-purity transparent micro-crystal with evenly spaced internal strata, seated in a hexagonal honeycomb cradle, a lead-copper shielding layer visible as a thin two-tone metal edge, absolutely no sharp corners. Center: a toroidal furnace body with continuous rounded surfaces, faint dark-gold self-healing crystalline veins running across the surface, no chimney, no exhaust stack, no pipe; a ring of chalky white calcified shell crusts along the edge where power has failed. Right: an acoustic resonance calibration anvil on a cast base, the face etched with fine measurement graduations and a tuning slot, no hammer marks, edges flowing continuously. Not a single rivet anywhere in the image; only unclosed specular highlights along metal edges and continuous curved surfaces. Same empty dark background for cut-out.` + `PLATE04_NEG: glowing sci-fi device, blue holographic readout, alien technology, smooth white plastic, Apple product design, cyberpunk chrome, energy core floating, magic crystal ball, symmetrical shrine, gold filigree, ornate carved wood.` |
| **验收卡** | ☐ 与 Plate 03 **同机位/同台面/同光向**（并排看必须能对齐） ☐ 全图**零铆钉**、零烟囱、零管道 ☐ 至少一处**惨白钙化壳**（证明"断供"） ☐ 无尖角，边缘连续 ☐ 暗金晶纹是**表面走线**不是发光线条 ☐ 没有"科技感屏幕/全息" |
| **常见跑偏** | ① 变"外星科技/白色塑料" → 追加 `unpainted porcelain, matte ceramic, hand-thrown asymmetry, museum artefact`；② 晶纹发光 → 追加 `veins are engraved grooves filled with dark tarnish, not luminous`；③ 变神殿祭坛 → 追加 `workbench context, no altar, no symmetry, no candles in a row` |

### Plate 05 · 神秘行商 · 维斯帕（Vesper）正式概念立绘

| 项 | 内容 |
|---|---|
| **用途** | 圆桌远景人物、行商页立绘、剧情对话（彻底替换旧"双黄点剪影"） |
| **画幅** | 3:4 竖版，1536×2048 |
| **中文说明** | 半身到膝上。站在暗石拱窗旁，暖烛光从右下侧后方打来（**侧逆光**），所以脸只有一侧受光、斗篷边缘一圈琥珀描边、护目镜反射两点烛火。磨损粗麻连帽斗篷（披在肩上、帽檐压得低，布面有织补与盐渍），内层是**旧时代铅铜屏蔽内衬**（只在领口露出一线双色金属边）。头戴**复古黄铜防尘护目镜**（镜片轻微磨花、皮带头老化开裂），脖子上挂一只小铜天平。背架从肩后探出：一排**厚壁玻璃采样管**，每管装不同晶石样本（乳白/灰白/暗金丝脉，**不发光**），管口用火漆与麻绳封。左手握一本账本（火漆封、纸角卷起）。神态：**沉静、被看穿也不辩解**；嘴角无笑，眼睛不直视观者（看向侧下的光）。 |
| **Prompt** | `STYLE_CORE` + `PLATE05: three-quarter portrait of a mysterious travelling merchant standing beside a dark stone arch window, warm candle light from the lower right behind her shoulder (side back light), so only one side of the face is lit and a thin amber rim traces the hood edge. She wears a worn coarse hemp hooded cloak thrown over the shoulders, hood low, fabric with visible mends, salt stains and frayed hems; at the collar a sliver of a two-tone lead-copper shielding lining shows. Antique brass dust goggles pushed up on the brow, lenses slightly scratched, leather strap cracked with age. A small brass balance scale hangs at her neck. Behind her shoulder rises a wooden sampling rack holding a row of thick-walled glass tubes, each containing a different pale crystal specimen: milky white, grey-white, and one with fine dark-gold filaments, none of them glowing, each tube sealed with red wax and hemp twine. Her left hand holds a worn ledger with a wax seal and curled page corners. Expression: quiet, unreadable, unapologetic, eyes cast down toward the light rather than at the viewer. Matte fabrics, honest wear, no jewellery.` + `PLATE05_NEG: glowing eyes, magic staff, floating orbs, elf ears, ornate embroidered robe, high fantasy wizard, steampunk top hat, goggles with glowing lenses, neon rim light, anime face, beauty-model retouching, symmetrical studio portrait, smiling, jewellery, glowing crystal necklace.` |
| **验收卡** | ☐ **护目镜在额上**（不是发光双眼） ☐ 斗篷是**粗麻 + 织补 + 盐渍**，不是丝绒 ☐ 采样管**不发光**、管口有火漆/麻绳 ☐ 侧逆光成立（一侧脸亮、另一侧落暗） ☐ 领口可见一线**铅铜双色内衬** ☐ 表情沉静、**不看镜头** ☐ 无一粒珠宝、无发光配件 |
| **常见跑偏** | ① 又变"双黄点眼睛" → 追加 `eyes fully rendered with visible sclera and iris, goggles resting on the forehead`；② 变高等精灵法师 → 追加 `human, weathered skin, plain coarse cloth, zero ornament`；③ 变影棚美颜 → 追加 `available light photography, natural skin texture, pores, no studio beauty light` |

### Plate 06 · 老工匠 · 卡斯帕（Caspar）概念立绘

| 项 | 内容 |
|---|---|
| **用途** | 圆桌常驻 NPC、熔炉/铁砧页、剧情对话 |
| **画幅** | 3:4 竖版，1536×2048 |
| **中文说明** | 半身。左侧炉膛的炭火为唯一主光（暖橙），把皮围裙的褶皱与手臂上的汗照出硬边；右侧极暗。**锻铁皮围裙**（牛皮、被火星烫出密集小黑点、下沿毛边）、烫痕护腕（皮+铜片补丁）、手臂青筋与炭灰。右手持锻钳（钳口咬着一枚**未上弦的哑光弹珠**），左手扶砧沿。脸：六十岁以上，深皱纹夹着炭灰，右眉有一道旧疤，眼睛因常年看火而微眯。背景：砖墙与吊挂的钳具，全部暗。 |
| **Prompt** | `STYLE_CORE` + `PLATE06: three-quarter half-length portrait of a weathered old artisan standing at his anvil, lit only by the charcoal fire of a forge on the left (warm ember key light), the right side of the frame falling into deep textured darkness. He wears a heavy leather blacksmith apron scarred with dense tiny spark burns and a frayed lower hem, singed leather-and-brass-braced wrist guards, forearms streaked with soot and coal dust, visible veins. Right hand holds forging tongs gripping a single matte pale marble-like ball with three crude iron hoops, deliberately dull and unlit; left hand rests on the anvil edge. Face: past sixty, deep wrinkles lined with coal dust, an old scar through the right eyebrow, eyes narrowed from decades of looking into fire. Background: sooty brick wall and hanging tongs, all in shadow. Honest wear, no jewellery, no armour.` + `PLATE06_NEG: blacksmith in fantasy armour, glowing forge runes, muscular bodybuilder, clean white shirt, dwarf with huge beard, elf, heroic pose, volumetric smoke beams, sparks everywhere, anvil glowing red, smiling at camera.` |
| **验收卡** | ☐ 围裙上有**密集火星烫点**（不是破洞） ☐ 手中弹珠是**哑光、不发光**（未上弦态） ☐ 单侧炉火主光，右侧真暗且有纹理 ☐ 手部有炭灰与老茧，**指节比例正确** ☐ 脸有旧疤与灰线 ☐ 背景钳具是**吊挂**（有承托关系） |
| **常见跑偏** | ① 变"奇幻矮人铁匠" → 追加 `human proportions, no beard braids, no horned helmet`；② 火星满天 → 追加 `sparse sparks, only near the tongs, no firestorm`；③ 弹珠发光 → 追加 `dull matte stone, absolutely no glow` |

### Plate 07 · Alpha / Beta 与五档封装工艺材质板

| 项 | 内容 |
|---|---|
| **用途** | 美术定标板（内部用）+ 真理之书图版母版 |
| **画幅** | 16:9 横板，2560×1440 |
| **中文说明** | 一条**横向工艺谱系**：左侧深色绒布/木托上，**5 颗弹珠按档位一字排开**（G1 三箍铁 → G2 锻铜铆环 → G3 精工黄铜共振环 → G4 遗物声学刻纹环 → G5 超凡谐振核），每颗下方一块**对应金属料片**（锈铁片 / 铜带 / 拉丝黄铜 / 黑曜+铅铜 / 三爪铜件）；右侧一块**原石切片**：Beta 矿胚（乳灰、完全不透、磨痕）与 Alpha 晶柱（半透、内部层纹与暗金丝脉、**不发光**）并列，切片边缘可见**解理面与气泡**。整板**无文字**，只用物件与排列说话；背景极暗，一件件都有硬投影。 |
| **Prompt** | `STYLE_CORE` + `PLATE07: horizontal material study on a dark felt-and-walnut bench, five industrial marble-like balls laid out left to right in strict ascending craftsmanship, each resting in its own shallow recess with a hard contact shadow, and below each ball a matching raw material swatch: rusty hand-forged iron strip, hammered copper band, brushed brass plate, dark obsidian with a two-tone lead-copper edge, and a three-claw brass cradle. Ball one: matte milky stone core, three uneven iron hoops, lead liner. Ball two: translucent grey-white core with coarse grain boundaries, copper band with six flattened rivets and verdigris in the rivet cups. Ball three: turned brass resonance ring with twelve notched keyways and fine dark-gold filaments inside an opaque core. Ball four: seamless rounded obsidian-and-lead-copper rim etched with concentric twin-fork geometry and a honeycomb grid, translucent micro-crystal core with evenly spaced strata, a chalky calcified crust on one edge. Ball five: hexagonal honeycomb skeleton core with six subtly different micro-regions, held by a non-closing three-claw brass cradle, light seeping only along internal grain boundaries. To the right: two raw stone slices, a dull opaque milky Beta blank with grinding marks and a semi-transparent Alpha column with internal strata and dark-gold filaments, both clearly non-luminous, with visible cleavage faces and small bubbles. No text anywhere.` + `PLATE07_NEG: colour-coded rarity gems, glowing orbs, RGB gradient gems, mobile game item icons, infinity gauntlet, six gems, laboratory mineral display with labels, museum placards, white background, glossy resin spheres, candy.` |
| **验收卡** | ☐ 5 颗弹珠的**环/箍结构逐档不同**（不是只换颜色） ☐ 每颗**嵌在凹槽**且投影方向一致 ☐ G1 完全不透 / G4 可见内部层纹 / G5 可见分区 ☐ 原料片与弹珠**一一对应** ☐ Alpha/Beta 切片**都不发光** ☐ 全图**无一个可读字符** |
| **常见跑偏** | ① 变"稀有度宝石图鉴" → 追加 `no glow, no colour coding, industrial specimen, matte metal`；② 五颗只换色不换形 → 追加 `each must differ in structure: hoop count, ring notches, rivets, seamlessness, cradle`；③ 加标签文字 → 负面加 `labels, captions, arrows, callout lines` |

### Plate 08 · 暗黑实用主义炼金 UI 实体控件概念板

| 项 | 内容 |
|---|---|
| **用途** | 全站 UI 材质定标（铭牌、按钮、进度、石刻、蜡封） |
| **画幅** | 16:9 横板，2560×1440 |
| **中文说明** | 一张"零件摊开图"：在深色胡桃木板与石面上，并排放置 5 类实体控件，彼此**同一光向（左上 135°）、同一投影（右下 +45°）**，并各自**坐在自己的承托物上**：① **锻铜主按钮**（暗金锭面 + 2px 亮黄铜边 + 左端一枚暗红火漆徽章 + 顶棱 1px 高光，边缘有一处不闭合断口）；② **做旧羊皮纸便签**（毛边、水渍、折痕、一枚铁钉压角）；③ **黄铜进度条**（蚀刻槽 + 一颗黄铜滑块 + 槽底暗金刻度，两端铜箍）；④ **石刻铭牌**（青灰石面、暗刻字槽、四角铁销）；⑤ **火漆封章**（不规则蜡边、压印环、蜡面指纹）。板面留出空隙，让人能看清每种材质的"边缘怎么收"。 |
| **Prompt** | `STYLE_CORE` + `PLATE08: flat-lay material study of five physical UI artefacts on a dark walnut plank and grey stone surface, all sharing one light direction from upper left and identical hard contact shadows to lower right, each object resting on its own small support so nothing floats. One: a forged dark-brass push plate with a bevel face, a two-pixel bright brass rim that is deliberately broken at one corner, a small dark-red wax medallion on the left end and a single crisp highlight along the top edge. Two: a torn aged parchment note with deckled edges, water stains, one fold crease, pinned by a square iron nail. Three: a brass progress channel, an etched groove with a sliding brass rider and fine graduation marks inside the groove, capped by two copper collars. Four: a grey slate nameplate with recessed engraved letter-shaped grooves (illegible, abstract marks only) and four iron pins at the corners. Five: a sealing wax stamp with irregular melted edges and a pressed ring, a faint fingerprint in the wax. Generous dark gaps between objects so each material edge is legible.` + `PLATE08_NEG: flat UI kit, vector icons, button states sheet, glowing hover state, neon border, glassmorphism, drop shadow soft, rounded corners, plastic buttons, embossed gold letters, readable text, tooltips, cursor.` |
| **验收卡** | ☐ 5 类控件**光向与投影完全一致** ☐ 每件都有**承托物**（不是贴图） ☐ 铜边**有一处断口**（不闭合） ☐ 羊皮纸是**毛边 + 钉压**，不是圆角卡片 ☐ 进度条是**蚀刻槽 + 滑块**，不是渐变填充条 ☐ 蜡封有**不规则蜡边**与压印环 ☐ 全图**无可读文字** |
| **常见跑偏** | ① 变"UI kit 展示图" → 追加 `physical objects photographed on a bench, not a design system sheet`；② 圆角化 → 负面加 `rounded rectangle, card corners, 999px pill`；③ 文字出现 → 负面加 `letters, labels, numbers, glyphs` |

### 3.10 跑偏复盘表（每出一条废图，就往这里加一行）

| 症状 | 根因 | 修法（改哪里） |
|---|---|---|
| 整体偏"霓虹赛博" | 负面里没压 `LED/glassmorphism`，或正面出现 `glowing` | 先把正面所有 `glow/glowing` 删干净，再补 `unlit, matte, daylight-grey` |
| 偏"泛西幻" | 出现 `arcane, rune, filigree, tome` | 全部替换为工艺词：`engraved groove, tuning slot, calibration graduation` |
| 器物"浮"在画面里 | 没写承托面 | 正面补 `resting on a worn wooden bench, hard contact shadow to lower right` |
| 弹珠变高光彩球 | 用了 `glass sphere, crystal ball` | 换 `matte milky stone, industrial machined rim` |
| 出现"UI 感" | 画面里带了 `interface` 语义 | 负面补 `UI overlay, HUD, panel`，正面补 `physical object only` |
| 全图太亮、没有暗部 | 只写 `cinematic` 没写面积预算 | 把 `STYLE_CORE` 的 65/22/8/5 原样带上，别删 |
| 颜色发紫/发青 | 模型默认美化 | 负面补 `purple lighting, cyan rim light`，正面补 `warm ember and cold grey only` |

---

## §4 落地清单与验收门（交给下游视觉工程师）

### 4.1 本卷产出的资产需求（按优先级）

| 优先 | 资产 | 规格 | 来源 Plate | 断言 |
|---|---|---|---|---|
| P0 | `workshop_roundtable_l/m/h.webp` | 780×1688（L/M/H 三层叠换） | 03 / 04 | 台面以下 α=1；顶部 0–56px 三段蒙层就位 |
| P0 | `marble_g1..g5_<element>.png` | 96×96 @3x，单件 ≥ 18 KB | 07 | 接触阴影**不烘进贴图**；G1 完全不透 |
| P0 | `title_island_bg_9x16.webp` | 1440×2560 | 01 | 顶部 12% 无实体像素 |
| P1 | `filter1_case_scene_9x16.webp` | 1440×2560 | 02 | 3 枚弹珠嵌在凹槽；顶部 18% 干净 |
| P1 | `vesper_portrait.webp` / `caspar_portrait.webp` | 768×1024 | 05 / 06 | 护目镜在额上；无发光配件 |
| P1 | `ui_material_sheet.webp` | 2560×1440（参考，不上线） | 08 | 5 类控件光向一致 |
| P2 | 行商摊 / 熔炉 / 铁砧 / 真理之书 各 1 套 | ≥ 320px 宽单件，≥ 24 KB | 03/04 衍生 | 每件有承托面与 AO 接触带 |

### 4.2 可直接跑的验收门（沿用既有命名体系，追加 4 门）

| 门 | 断言 | 方法 |
|---|---|---|
| **G-MAT-1** 零高光彩球 | 弹珠贴图内不存在"高饱和多色渐变 + 白色星芒"像素簇 | 取色：单件内 ΔH > 60° 的像素占比 < 3% |
| **G-MAT-2** 三态可辨 | 同一元素 `raw / armed / spent` 三张图，灰度化后两两平均亮度差 ≥ 12% | 脚本批量算亮度 |
| **G-MAT-3** 五档结构差异 | G1–G5 的缩略轮廓（28px）两两不同；环数/钉数/断口至少一项不同 | 轮廓哈希 + 人工确认 |
| **G-MAT-4** 零悬浮 | 页面内每个可交互物件的包围盒下方 8px 内存在 α=1 的接触阴影带 | 截图局部采样 |
| **G-DIEG-9 ~ 12** | 沿用 `diegetic_ui_art_bible.md` §3.6（零 Emoji / 零塑料黑框 / 零霓虹胶囊 / 零穿帮 + 对比度 ≥ 7:1） | 同上 |

### 4.3 三条最容易在落地时被破坏的不变量

1. **接触阴影不许烘进贴图**（否则换承托面就穿帮）。
2. **亮棱永不闭合**（闭合的亮棱 = 塑料件，全站通用）。
3. **战场渐透蒙层三段不许合并**（合并即穿帮或即黑膜，二选一都是死）。

---

## §5 自检：8 张 Prompt × 三条科技工艺铁律

| Plate | T1 分层不混档 | T2 无霓虹/赛博/泛西幻 | T3 零悬浮/零黑膜 | 判定 |
|---|---|---|---|---|
| 01 首页全景 | 双股音叉塔(H，无烟囱无电缆) / 本地烟囱与风车(L) / 断面四层可辨 | 负面压 `glowing tower / fantasy castle / power lines` | 全部坐落于屋面/断崖，断面有实体 | PASS |
| 02 遗物匣 | 3 枚弹珠分别 G1/G3/G4；木案与铜扣盒(L) | 负面压 `cards / grid / treasure chest / glowing selection` | 弹珠嵌凹槽；盒搁桌面；桌面有碎屑 | PASS |
| 03 L 档三仪殿 | 全 L：铆钉、焊疤、厚壁玻璃、脚踏风箱、木墩砧 | 负面压 `chemistry set / steampunk boiler / blue liquid` | 三件共一台面 + 硬投影 | PASS |
| 04 H 档三仪殿 | 全 H：零铆钉、零烟囱、连续曲面、钙化壳 | 负面压 `sci-fi glowing / white plastic / holographic` | 同一台面同一机位 | PASS |
| 05 维斯帕 | L（粗麻、皮带头老化）+ H 遗物内衬一线（允许并存、不混件） | 负面压 `glowing eyes / elf / embroidered robe / neon rim` | 站在拱窗旁，肩后背架有机械承托 | PASS |
| 06 卡斯帕 | 全 L：皮围裙烫点、铜片护腕、熟铁砧 | 负面压 `fantasy armour / dwarf / rune forge` | 手扶砧沿；钳具吊挂 | PASS |
| 07 五档材质板 | G1→G5 结构逐档变化；Beta/Alpha 切片并列 | 负面压 `rarity gems / glowing orbs / RGB gradient` | 每颗嵌凹槽 + 对应料片 | PASS |
| 08 UI 控件板 | 锻铜/羊皮纸/黄铜/石刻/火漆 = 晚复种实体语法 | 负面压 `UI kit / neon hover / glassmorphism / pill` | 每件有承托；光向投影统一 | PASS |

> **一句话交付判据**：把 8 张图缩到 256px 宽并排放在一屏上，如果它们看起来像**同一个世界里的 8 张考据图**，而不是"8 个不同游戏的概念图"，本卷即成立。
