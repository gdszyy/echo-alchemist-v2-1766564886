# 构筑证据复核

## 普通局到第 12 回合

桌面 Chrome 从独立空存档开始，实点跳过教程、开始炼成，使用普通模式。未注入符文、货币、配方、随机序列或敌人。基线为 `290bb04`，69 条事件，页面错误 0。

- R1 四件遗物中选「走私者的行囊」，实际获得两个一级弹跃符文。投 3 枚弹珠后点「装填并出战」。R1–R12 逐回合仍观察到这两枚符文，9 格始终为空。记录中没有新符文入库、装备、第二次研磨或药剂解锁。
- R1–R11 共实射 33 次，每回合 3 次。R2 实点倍速至 3×。R12 选「守护者结界」，防线变为 5 层，弹仓仍有 3 发，碎片 8，开战就绪后结束。
- 该条轨迹没有可核实的进店、报价或购买事件。它保留了事件和截图，临时浏览器会话关闭时未导出可继续的存档。该次证据只能确认两枚符文入库，未验证自然获得后实际消耗它们。
- 独立的同类普通局商店记录来自发行文件 `17b5956`。A 档 R3 领补给后有 13 碎片，买 18 碎片的弹珠包还差 5。R4 还差 3，R8 以 23→5 买到并入队。B、C 档 R3 领补给后分别 18、25 碎片，均买到，R4 已研磨新料。首商补给三档都实际发出 12 碎片、2 层盾与两回合基础伤害 +1。三局支持商店提供实际获得新研磨材料的途径，购买窗口会随局内收入而变化。

| 开战就绪 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 累计发射 | 0 | 3 | 6 | 9 | 12 | 15 | 18 | 21 | 24 | 27 | 30 | 33 |
| 局内碎片 | 0 | 0 | 0 | 1 | 2 | 2 | 2 | 5 | 5 | 8 | 8 | 8 |

[普通局 JSON](evidence/natural-build-window.json) · [R12 截图](evidence/natural-round12.png) · [历史三局商店证据](paired/natural-original/resource-window.json)

## 同料装配与出手

基线 `290bb04` 同一份 R1 检查点，桌面鼠标和 390×844 触摸执行实际界面。两端以同样的一级寒冰、穿刺、寒冰对比上排与中排。中排移除穿刺后，穿刺回库，专注射击消失，重装后恢复。相同目标从 HP 100 开始，上排首击降至 87、该次出手合计伤害 52（四连射）。中排首击降至 82、合计伤害 18（单发，未暴击）。两次出手均从弹仓消耗一发。该固定弹包证明站位改变实际发射配方与伤害。

[装配对照汇总](evidence/rune-socket-summary.json) · [触屏操作路径](first-path.md)

## 修复树自动排布与共鸣说明

桌面和触屏均用真实入口操作。一级寒冰 ×2、一级弹跃 ×2、一级穿刺 ×1 从空盘一键排布，穿刺位于中央，两条对置轴激活「专注射击」「动能衰变」。反转原库存顺序后仍激活相同两种，四个样本的五枚等级和数量均保持，库存归零。桌面实画可直接看到「已排布，激活 2 种词条」。触屏初版写入同一提示，但全屏炼金台层级高于通用 Toast，390×844 实画里提示被遮住。

修复后，两端实点并在约 400ms 截图，分别可读「已排布，激活 2 种词条」「已排布，当前组合未激活词条」「库存中没有符文」。后一次回执替换前一次，随后定时消失。三种排布提示在触屏用专项层级 301，桌面仍用 200，均不拦截点按。炼金台普通投料提示仍用默认层级 200。

[触屏两词条回执](evidence/fixed-copy/ui/auto-five-touch-success-toast.png) · [触屏零词条回执](evidence/fixed-copy/ui/auto-single-touch-zero-toast.png) · [触屏空库存回执](evidence/fixed-copy/ui/auto-single-touch-empty-toast.png) · [桌面两词条回执](evidence/fixed-copy/ui/auto-five-desktop-success-toast.png) · [桌面零词条及空库 JSON](evidence/fixed-copy/ui/auto-single-desktop.json)

一级寒冰的详情显示「装入后，冰霜共鸣累积 1 层」，汇总标题为「共鸣层数」，说明达到门槛后激活。装后汇总「冰霜 1 层」、没有共鸣效果卡。两端炮膛的下一发配方保持原值，实际开火的弹仓 3→2，飞弹的冰霜属性全部为 0。三级寒冰的详情和汇总读出 3 层，并出现一阶共鸣卡。

[桌面五枚实画](evidence/fixed-ui/auto-five-desktop.png) · [触屏初版五枚实画](evidence/fixed-ui/auto-five-touch.png) · [触屏两词条实画](evidence/ui-scroll/auto-five-touch-words.png) · [桌面倒序 JSON](evidence/fixed-ui/auto-five-reversed-desktop.json) · [触屏倒序 JSON](evidence/fixed-ui/auto-five-reversed-touch.json) · [一级详情实画](evidence/fixed-ui/cryo-one-touch-picker.png) · [一级汇总实画](evidence/ui-scroll/cryo-one-touch-fitted.png) · [一级炮膛实画](evidence/fixed-ui/cryo-one-touch-chamber.png) · [一级实际发射 JSON](evidence/fixed-ui/cryo-one-touch.json) · [三级汇总实画](evidence/ui-scroll/cryo-three-touch-fitted.png)

### 四轴聚合词条

桌面和触屏用一枚一级穿刺加八枚一级寒冰实点一键排布，九孔占满，中央穿刺，四条轴合并成一种「专注射击 Lv.4」。词条实际效果为 50% 暴击率、350% 暴击伤害倍率，炮膛配方读出 50%。首版详情初开能读到 Lv.4 的动态数值，但详情和图鉴只提供 Lv.1–3，浏览其他等级后无法切回 Lv.4。详情同时显示了静态规则中的 Lv.1 数字。

[触屏首版详情实画](evidence/word-four-before/word-four-touch-modal.png) · [触屏首版图鉴实画](evidence/word-four-before/word-four-touch-codex.png) · [桌面首版 JSON](evidence/word-four-before/word-four-desktop.json)

修复后两端的详情和图鉴都从实装 Lv.4 打开，能切去 Lv.1 看到 20%／200%，再切回 Lv.4 看到 50%／350%。每次只选中一个等级。固定说明标出「Lv.1 基础效果」，动态区显示所选等级。返回配置时实装仍是 Lv.4；移除中央穿刺后图鉴默认 Lv.1，仍可预览 Lv.4，未发现词条仍隐藏等级。

中间版虽能切换四档，图鉴仍把标题、效果与等级按钮挤成几列。改为纵向卡片后，两端再跑同一满盘实测，触屏效果行宽 280 CSS px，桌面宽 278 CSS px。两端说明各占两行，四个等级按钮均在卡内，按钮名称横排可读。选档往返、实装 Lv.4、已发现未激活与未发现隐藏判据均再次通过。

[触屏详情实画](evidence/fixed-copy/codex-layout/word-four-touch-modal.png) · [触屏图鉴实画](evidence/fixed-copy/codex-layout/word-four-touch-codex.png) · [桌面图鉴实画](evidence/fixed-copy/codex-layout/word-four-desktop-codex.png) · [触屏往返 JSON](evidence/fixed-copy/codex-layout/word-four-touch.json) · [桌面往返 JSON](evidence/fixed-copy/codex-layout/word-four-desktop.json)

## 主动技能解锁、装备和释放

桌面与触屏分别从相同 R1 受控存档各运行一对。存档只准备三枚可用符文、2 SP 和起始 HP 100 的敌阵。技能起初未解锁，商店技能购买列表为空。实点中轴装入寒冰、弹跃、冰晶，激活「冰霜新星」词条并解锁同名主动技能。新技能自动补入空装备位后，通过战场「技能装配」入口手动卸下并重新装备。卡片显示来源「词条」和 2 SP，重新装备后出现在实战技能槽。触屏关闭技能装配后，另用现有关闭键收起挡在槽位上的敌人详情抽屉。

| 对照 | 技能点 | 10 个 R1 敌人 | 本回合伤害 | 弹仓 |
| --- | --- | --- | --- | --- |
| 已装备，未按释放 | 2→2 | 各 HP 100、0℃ | 0 | 原三发 |
| 实点冰霜新星 | 2→0 | 各 HP 100→96.1、0→−60℃ | 39 | 原三发 |

两端结果一致。释放后的按钮明示「SP不足」。现行技能和战场按钮未为这项技能配置独立冷却，释放受战斗阶段、敌方行动与技能点限制。

[桌面对照](evidence/fixed-skill/frost-nova-desktop-control.json) · [桌面释放](evidence/fixed-skill/frost-nova-desktop-cast.json) · [触屏对照](evidence/fixed-skill/frost-nova-touch-control.json) · [触屏释放](evidence/fixed-skill/frost-nova-touch-cast.json) · [触屏技能装配实画](evidence/fixed-skill/frost-nova-touch-cast-equipped.png)

## 药剂实配与出手

受控 R1 检查点预置药剂解锁遗物和一级寒冰、冰晶、寒冰，10 个敌人均从 HP 100、温度 0 开始。两端实际点选三枚符文，库存依次从 3 降到 0。稳定后界面只揭示可封装，选药瓶并封装才显示「霜封药剂」，装药 3/4。从战斗药剂槽真实点击后，装药 3→2，技能点保持 0，弹仓三发及配方保持原值。每个敌人 HP 100→97.6、温度 0→−40，`isFrozen=true`、`frozenTurns=60`，本回合共记约 24 点伤害。

[桌面出手 JSON](evidence/potion-desktop.json) · [触屏出手 JSON](evidence/potion-touch.json)

### 同存档的敌方行动对照

每对都从同一份存档重新加载，双方实际炼成并封装相同药剂；对照保持封存，实验组从同一药槽出手。直接调用游戏原有的敌方回合开始入口，由正常扫描逐敌结算、执行行动并完成位移。这样可隔离普攻命中带来的温度与伤害变化。对照未改敌人回合函数、随机数或数值配置，预冷组只在该对两份存档中共用同一个 −60℃ 初温。

常温组从 0℃ 放药以后，游戏虽给全体写入冻结显示标记，下一次扫描依然按温度结算。未放药的敌人温度 0→0℃，放药的敌人从结算前 −40℃ 回升至 −20℃。两边各 10 只都执行行动并向前移动。当前药剂卡写的是「冻结全场并造成少量冰属性伤害」，该 R1 常温场景证实显示冻结与阻止敌方行动会分离。

预冷组用于核实该回放能测到真的冻结。未放药的敌人 −60→−30℃，桌面 7 只执行、4 只前移，触屏 7 只执行、6 只前移。放药后以 −100℃ 进入扫描，结算至 −50℃，10 只全数跳过行动，也没有前移。预冷对照落在随机冻结区，实现允许未放药也有少数冻结。

共享备料树追加取证时，同时有另一任务修改弹药耗尽时显示的一句文案。探针保留三发直接起扫描，未经过该文案分支，药剂与逐敌行动实现仍来自 `290bb04`。

[常温桌面对照](evidence/potion-desktop-turn-0-control.json) · [常温桌面放药](evidence/potion-desktop-turn-0-release.json) · [常温触屏对照](evidence/potion-touch-turn-0-control.json) · [常温触屏放药](evidence/potion-touch-turn-0-release.json)

[预冷桌面对照](evidence/potion-desktop-turn--60-control.json) · [预冷桌面放药](evidence/potion-desktop-turn--60-release.json) · [预冷触屏对照](evidence/potion-touch-turn--60-control.json) · [预冷触屏放药](evidence/potion-touch-turn--60-release.json)

### 药剂说明与续玩

两端实际封装后，当前药剂卡和炼金笔记都显示「药瓶对全场敌人造成少量冰伤并使其降温。温度够低的敌人可能冻结，跳过行动。」封装前仍仅显示稳定性，像素药槽继续显示剩余装药 3/4。传统药槽在当前像素布局中隐藏，实际 DOM 的 `title` 取到同一句新说明。将实际封装结果和炼金履历放入独立的合法续玩夹具后，重载的两处正文和药槽读数与封装时一致。

首轮从未改写的原存档实投三枚并封装后，关闭炼金台，在待瞄状态未开火、未放药就刷新。两端存档仍保留三枚投料而没有药剂，新瓶只在当前页面内存。续玩后药剂消失、三枚符文回库、原回合和原弹仓保持。此负例独立于上面的已封装文案回放。随后修复了这条安全检查点的窄保存，以下是真实刷新后原生存档的结果。

[触屏重载卡面](evidence/fixed-copy/potion/potion-touch-reloaded-card.png) · [触屏重载笔记](evidence/fixed-copy/potion/potion-touch-reloaded-notes.png) · [桌面文案 JSON](evidence/fixed-copy/potion/potion-desktop.json) · [触屏文案 JSON](evidence/fixed-copy/potion/potion-touch.json) · [桌面实际续玩负例](evidence/potion-native-save/potion-desktop.json) · [触屏实际续玩负例](evidence/potion-native-save/potion-touch.json)

### 药剂和独立技能保存修复复验

桌面和触屏仍从同一受控 R1 待瞄检查点打开实际控件，未经发射或施放便刷新。两端各验证以下四条，八个回放均通过。续玩仍保留原回合和弹仓。

| 路径 | 真实刷新后的结果 | JSON |
| --- | --- | --- |
| 已投三枚的草稿 | 续玩保持投入账 3/3、库存 0、尚未封装。重新打开炼金台仍可封装，药名继续隐藏 | [桌面](evidence/fixed-panel-save/transactions/potion-draft-desktop.json) · [触屏](evidence/fixed-panel-save/transactions/potion-draft-touch.json) |
| 封装完成 | 相同原始存档直接续玩，霜封药剂 3/4、库存 0 | [桌面](evidence/fixed-panel-save/seal-replay/potion-desktop.json) · [触屏](evidence/fixed-panel-save/seal-replay/potion-touch.json) |
| 放弃后返还 | 从恢复草稿确认切页放弃，只返 8 局内碎片，三枚符文不返。再次刷新并切到炼金台、切回配置，余额和一条返还历史均保持 | [桌面](evidence/fixed-panel-save/transactions/potion-abort-desktop.json) · [触屏](evidence/fixed-panel-save/transactions/potion-abort-touch.json) |
| 独立技能装配 | 卸下基础技能奥术飞弹后刷新，仍卸下。重装后再刷新，仍已装备。另一项基础技能和符文保持原样 | [桌面](evidence/fixed-panel-save/transactions/independent-skill-desktop.json) · [触屏](evidence/fixed-panel-save/transactions/independent-skill-touch.json) |

## 基线刷新负例

在 `290bb04` 的同一 R1 安全检查点，两端分别实点添加、移除、自动装配，确认界面和内存变化，再刷新并从首页继续。桌面侧栏无需点关闭，触屏先点关闭炼金台。六次均恢复同回合与原弹仓，`editRetained=false`。本地存档在刷新前仍是旧网格与旧库存，能解释续玩为何恢复旧构筑。

| 路径 | 刷新前 | 刷新续玩后 | 原始证据 |
| --- | --- | --- | --- |
| 手动添加 | 中排 3 枚，库存 0，专注射击生效 | 网格空、库存 3、词条消失 | [桌面](evidence/add-desktop.json) · [触屏](evidence/add-touch.json) |
| 手动移除 | 中排中心空、库存穿刺 1、词条消失 | 第 3 枚符文回到网格、库存 0、专注射击重新生效 | [桌面](evidence/remove-desktop.json) · [触屏](evidence/remove-touch.json) |
| 自动装配 | 网格 3 枚、库存 0、无词条 | 网格空、库存 3、无词条 | [桌面](evidence/auto-desktop.json) · [触屏](evidence/auto-touch.json) |

## 保存修复复验

首版候选只调用普通存档入口。触屏手动添加后关闭并刷新，仍恢复旧盘。复查发现，从战斗检查点续玩后，本回合的完整重存被安全点守卫拒绝。已在独立修复树复验窄保存方案。桌面与触屏的手动添加、移除、自动排列共六次均保留新网格和库存。刷新前从本地存档读回的数据与提交时一致，续玩后仍是同一回合与原弹仓，词条及其实际效果与刷新前一致。

| 路径 | 修复后的结果 | JSON |
| --- | --- | --- |
| 手动添加 | 中排完整，库存 0，专注射击有效 | [桌面](evidence/fixed-save-v2/add-desktop.json) · [触屏](evidence/fixed-save-v2/add-touch.json) |
| 手动移除 | 中央保持空格，穿刺保留在库存，专注射击不再生效 | [桌面](evidence/fixed-save-v2/remove-desktop.json) · [触屏](evidence/fixed-save-v2/remove-touch.json) |
| 自动装配 | 中心穿刺与两端寒冰保持，库存 0，专注射击有效 | [桌面](evidence/fixed-save-v2/auto-desktop.json) · [触屏](evidence/fixed-save-v2/auto-touch.json) |

[补丁首版触屏负例](evidence/fixed-save/add-touch.json)

## 历史采集命令（当前须走GPU统一入口）

下面保留原执行命令以追溯证据，不能在当前直接启动无头浏览器。后续复跑必须按README通过主控维护的tests/gpu_chrome.py核验真实ANGLE/合成状态，并写独有gpu.json；软件渲染即退出。

## 历史复跑

从 `builds` 目录运行。浏览器路由直接读取工作树文件，禁用 service worker。普通局使用实时随机结果，如需再次采样，在单独的证据目录使用脚本，保留本次原始日志。

```powershell
$repo = 'C:/Users/Administrator/.codex/worktrees/echo-player-experience/echo-alchemist-v2-1766564886'
$fixRoot = 'C:/Users/Administrator/.codex/worktrees/feature-builds/echo-alchemist-v2-1766564886'
python -B evidence/natural_build_window.py --root $repo
python -B evidence/rune_socket_replay.py --root $repo --device both
python -B evidence/potion_and_persistence_replay.py --root $repo --cases potion add remove auto --device both --out evidence/baseline-rerun
python -B evidence/potion_and_persistence_replay.py --root $repo --potion-turn --device both
python -B evidence/arrangement_ui_replay.py --root $fixRoot --out evidence/fixed-ui --device both
python -B evidence/skill_unlock_replay.py --root $fixRoot --out evidence/fixed-skill --device both
python -B evidence/potion_and_persistence_replay.py --root $fixRoot --cases add remove auto --device both --expect-retained --out evidence/fixed-save-v2
python -B evidence/arrangement_ui_replay.py --root $fixRoot --out evidence/fixed-copy/ui --device both --cases auto-five auto-single word-four --expect-level-four --expect-visible-toast
python -B evidence/arrangement_ui_replay.py --root $fixRoot --out evidence/fixed-copy/codex-layout --device both --cases word-four --expect-level-four --expect-codex-readable
python -B evidence/potion_and_persistence_replay.py --root $fixRoot --out evidence/fixed-copy/potion --cases potion --device both --potion-description '药瓶对全场敌人造成少量冰伤并使其降温。温度够低的敌人可能冻结，跳过行动。'
python -B evidence/potion_and_persistence_replay.py --root $fixRoot --out evidence/fixed-panel-save/seal-replay --cases potion --device both --potion-save-only
python -B evidence/loadout_transactions_replay.py --root $fixRoot --out evidence/fixed-panel-save/transactions --device both --cases potion-draft potion-abort independent-skill
```
