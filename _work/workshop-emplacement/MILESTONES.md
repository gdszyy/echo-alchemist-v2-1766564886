# 研磨、炮台与敌人视觉
用户要求和分工见本需求卡。本轮从生产版本 63aaa1f 起步，工作起点 c92bd30。现生产游戏提交 a2419ad2eb。下列站点以实际运行、独立评审和原版认样为依据。
| # | 里程碑 | 交付物 | 到达判据 | 判定证据 | 状态 | 责任方 | 依赖列 | 写区 |
|---|---|---|---|---|---|---|---|---|
| M1 | 暗黑原稿考证 | 魔像、Boss、盾三组来源和动画 | 回读带原版来源的素材组 = 3 | docs/design/workshop-emplacement/review/前置验收.md:7 | 已过门 | 历史考证者 | — | docs/design/workshop-emplacement/history |
| M2 | 弹珠和研磨定位 | 设计与独立玩家已走的现状 | 回读获取、备战、投珠、装填、回访五种决策 = 5 | docs/design/workshop-emplacement/review/前置验收.md:58 | 已过门 | 游戏设计师、玩家模拟 | — | docs/design/workshop-emplacement/workshop |
| M3 | 炮台实装 | 实际符文座、当前弹和候弹的装填读数 | 回读各状态画面和实际装弹配方字段 = 全等 | docs/design/workshop-emplacement/review/候选验收.md:7 | 已过门 | 炮台设计与工程 | — | src/pixel 和炮台控件 |
| M4 | 研磨、钉盘和可续玩状态 | 从安全取得、投放到装填，编辑草稿与确认/取消 | 回读桌面和触屏购包、投珠、完成、编辑、返回均可达 = 2 | docs/design/workshop-emplacement/review/候选验收.md:87 | 已过门 | 游戏工程 | M2 | 研磨、商店、钉盘编辑 |
| M5 | 词条本体和敌人特效 | 同底不同词条、复合词条、施放、受击及死亡的像素表现 | 回读约定视觉抽样有对应身体变化和实战效果 = 全部 | docs/design/workshop-emplacement/review/候选验收.md:67 | 已过门 | 战斗美术与工程 | — | 敌人像素模块 |
| M6 | 护盾源版本辨认 | 用户独立认定的盾膜、触发与动作参考 | 回读玩家选定的护盾身份和来源 = 全等 | G9 复评，玩家已认定该版。docs/design/workshop-emplacement/history/README.md:37 | 已过门 | 用户与主控 | M1 | 历史样本 |
| M7 | 护盾实装 | 按认可样本实现贴体与实际受弹方向、级别预算 | 回读当前和原版形态、实际防御结果 = 全等 | docs/design/workshop-emplacement/review/护盾终验.md:44 | 已过门 | 战斗美术与工程 | M6 | 护盾渲染模块 |
| M8 | 集成与发布 | 完整游戏路径、非作者验收和现有服务 | 回读验收、线上文件与可玩版本 = 全等 | docs/design/workshop-emplacement/review/护盾终验.md:64 | 已过门 | 主控与非作者评审 | M3、M4、M5、M7 | 项目与现有正式服务 |

## 门次记录
| 门次 | 里程碑 | 判定 | 判者 | 判者与写者关系 | 依据 |
|---|---|---|---|---|---|
| G1 | M1 | pass | 复核方:review_corrections | 非写者 | docs/design/workshop-emplacement/review/前置验收.md:7 |
| G2 | M2 | rework | 复核方:review_corrections | 非写者 | docs/design/workshop-emplacement/review/前置验收.md:9 |
| G3 | M2 | pass | 复核方:review_corrections | 非写者 | docs/design/workshop-emplacement/review/前置验收.md:58 |
| G4 | M3 | pass | 复核方:review_corrections | 非写者 | docs/design/workshop-emplacement/review/候选验收.md:7 |
| G5 | M5 | rework | 复核方:review_corrections | 非写者 | docs/design/workshop-emplacement/review/候选验收.md:10 |
| G6 | M4 | rework | 复核方:review_corrections | 非写者 | docs/design/workshop-emplacement/review/候选验收.md:49 |
| G7 | M5 | pass | 复核方:review_corrections | 非写者 | docs/design/workshop-emplacement/review/候选验收.md:67 |
| G8 | M4 | pass | 复核方:review_corrections | 非写者 | docs/design/workshop-emplacement/review/候选验收.md:87 |
| G9 | M6 | pass | 复核方:玩家 | 非写者 | G9 复评，玩家已认定该版。docs/design/workshop-emplacement/history/README.md:37 |
| G10 | M7 | rework | 复核方:review_corrections | 非写者 | docs/design/workshop-emplacement/review/护盾终验.md:28 |
| G11 | M7 | pass | 复核方:review_corrections | 非写者 | docs/design/workshop-emplacement/review/护盾终验.md:44 |
| G12 | M8 | pass | 复核方:review_corrections | 非写者 | docs/design/workshop-emplacement/review/护盾终验.md:64 |

## 状态事件台账
| 事件 | 站号 | 时间 | 从态 | 到态 | 谁 | 交付物写者 | 依据 |
|---|---|---|---|---|---|---|---|
| E1 | M1 | 2026-12-03 13:18 | — | 计划 | 管理方:主控 | 执行:历史考证 | docs/work_items/active/REQ-20261203-workshop-and-emplacement.md:1 |
| E2 | M2 | 2026-12-03 13:18 | — | 计划 | 管理方:主控 | 执行:工作台设计、独立玩家 | docs/work_items/active/REQ-20261203-workshop-and-emplacement.md:1 |
| E3 | M3 | 2026-12-03 13:18 | — | 计划 | 管理方:主控 | 执行:炮台设计工程 | docs/work_items/active/REQ-20261203-workshop-and-emplacement.md:1 |
| E4 | M4 | 2026-12-03 13:18 | — | 计划 | 管理方:主控 | 执行:研磨工程、编辑工程 | docs/work_items/active/REQ-20261203-workshop-and-emplacement.md:1 |
| E5 | M5 | 2026-12-03 13:18 | — | 计划 | 管理方:主控 | 执行:战斗美术 | docs/work_items/active/REQ-20261203-workshop-and-emplacement.md:1 |
| E6 | M6 | 2026-12-03 13:18 | — | 计划 | 管理方:主控 | 执行:用户、历史考证 | docs/work_items/active/REQ-20261203-workshop-and-emplacement.md:1 |
| E7 | M7 | 2026-12-03 13:18 | — | 计划 | 管理方:主控 | 执行:战斗美术 | docs/work_items/active/REQ-20261203-workshop-and-emplacement.md:1 |
| E8 | M8 | 2026-12-03 13:18 | — | 计划 | 管理方:主控 | 执行:发布与独立评审 | docs/work_items/active/REQ-20261203-workshop-and-emplacement.md:1 |
| E9 | M2 | 2026-12-03 13:18 | 计划 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/player/冷启动走查.md:1 |
| E10 | M1 | 2026-12-03 13:33 | 计划 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/history/README.md:9 |
| E11 | M1 | 2026-12-03 13:33 | 已到达 | 已过门 | 管理方:主控 | — | docs/design/workshop-emplacement/review/前置验收.md:7 |
| E12 | M2 | 2026-12-03 13:33 | 已到达 | 返工中 | 管理方:主控 | — | docs/design/workshop-emplacement/review/前置验收.md:9 |
| E13 | M2 | 2026-12-03 13:33 | 返工中 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/workshop/研磨与编辑.md:15 |
| E14 | M2 | 2026-12-03 13:34 | 已到达 | 已过门 | 管理方:主控 | — | docs/design/workshop-emplacement/review/前置验收.md:58 |
| E15 | M3 | 2026-12-03 13:52 | 计划 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/turret/README.md:1 |
| E16 | M3 | 2026-12-03 13:52 | 已到达 | 已过门 | 管理方:主控 | — | docs/design/workshop-emplacement/review/候选验收.md:7 |
| E17 | M5 | 2026-12-03 13:52 | 计划 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/enemies/bosses-historical-before-after.png |
| E18 | M5 | 2026-12-03 13:52 | 已到达 | 返工中 | 管理方:主控 | — | docs/design/workshop-emplacement/review/候选验收.md:10 |
| E19 | M4 | 2026-12-03 13:59 | 计划 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/player/新版试玩.md:3 |
| E20 | M4 | 2026-12-03 13:59 | 已到达 | 返工中 | 管理方:主控 | — | docs/design/workshop-emplacement/review/候选验收.md:49 |
| E21 | M5 | 2026-12-03 14:03 | 返工中 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/effects/死亡动作.md:50 |
| E22 | M5 | 2026-12-03 14:04 | 已到达 | 已过门 | 管理方:主控 | — | docs/design/workshop-emplacement/review/候选验收.md:67 |
| E23 | M4 | 2026-12-03 14:18 | 返工中 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/turret/ground-discharge.json |
| E24 | M4 | 2026-12-03 14:18 | 已到达 | 已过门 | 管理方:主控 | — | docs/design/workshop-emplacement/review/候选验收.md:87 |
| E25 | M6 | 2026-12-03 14:18 | 计划 | 受阻 | 管理方:主控 | — | 需要人拍板；决定对象：玩家辨认六月二十九日七种盾膜与定向受击回放是否为曾认可的版本；选项：原稿和动作吻合、原稿吻合动作不同、继续找另一个版本；各自后果：按现有原件像素复刻、追查另一版触发与动画、沿历史继续查找；建议：请先比对七种完整盾膜和右侧中弹动图，能同时认出材质与动作时采用六月二十九日现场；接续点：收到玩家辨认后对照 docs/design/workshop-emplacement/history/README.md:9 并继续护盾实装 |
| E26 | M6 | 2026-12-03 15:17 | 受阻 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/history/README.md:37 |
| E27 | M6 | 2026-12-03 15:18 | 已到达 | 已过门 | 管理方:主控 | — | G9 复评，玩家已认定该版。docs/design/workshop-emplacement/history/README.md:37 |
| E28 | M7 | 2026-12-03 15:36 | 计划 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/shields/evidence/README.md:1 |
| E29 | M7 | 2026-12-03 15:42 | 已到达 | 返工中 | 管理方:主控 | — | docs/design/workshop-emplacement/review/护盾终验.md:28 |
| E30 | M7 | 2026-12-03 16:01 | 返工中 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/shields/art.md:9 |
| E31 | M7 | 2026-12-03 16:01 | 已到达 | 已过门 | 管理方:主控 | — | docs/design/workshop-emplacement/review/护盾终验.md:44 |
| E32 | M8 | 2026-12-03 16:35 | 计划 | 已到达 | 管理方:主控 | — | docs/design/workshop-emplacement/review/证据/railway-dark-release.json:1 |
| E33 | M8 | 2026-12-03 16:40 | 已到达 | 已过门 | 管理方:主控 | — | docs/design/workshop-emplacement/review/护盾终验.md:64 |

## 节点评估
| 节点 | 后续站与依赖 | 已通过各站回查 | 结论与依据 |
|---|---|---|---|
| M2 | 编辑站加入手机真 touch 事件收得到却无法完成的回归，保留原依赖 | 现状由正式网址复现，旧版、设计和候选实玩分别标明 | 研磨设计与现况已到达，新版行为待实际验证 |
| M1 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/history/README.md:9 |
| M1 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/前置验收.md:7 |
| M2 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/前置验收.md:9 |
| M2 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/workshop/研磨与编辑.md:15 |
| M2 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/前置验收.md:58 |
| M3 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/turret/README.md:1 |
| M3 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/候选验收.md:7 |
| M5 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/enemies/bosses-historical-before-after.png |
| M5 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/候选验收.md:10 |
| M4 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/player/新版试玩.md:3 |
| M4 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/候选验收.md:49 |
| M5 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/effects/死亡动作.md:50 |
| M5 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/候选验收.md:67 |
| M4 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/turret/ground-discharge.json |
| M4 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/候选验收.md:87 |
| M6 | 其余依赖不变 | 按本站约定回读 | 需要人拍板；决定对象：玩家辨认六月二十九日七种盾膜与定向受击回放是否为曾认可的版本；选项：原稿和动作吻合、原稿吻合动作不同、继续找另一个版本；各自后果：按现有原件像素复刻、追查另一版触发与动画、沿历史继续查找；建议：请先比对七种完整盾膜和右侧中弹动图，能同时认出材质与动作时采用六月二十九日现场；接续点：收到玩家辨认后对照 docs/design/workshop-emplacement/history/README.md:9 并继续护盾实装 |
| M6 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/history/README.md:37 |
| M6 | 其余依赖不变 | 按本站约定回读 | G9 复评，玩家已认定该版。docs/design/workshop-emplacement/history/README.md:37 |
| M7 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/shields/evidence/README.md:1 |
| M7 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/护盾终验.md:28 |
| M7 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/shields/art.md:9 |
| M7 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/护盾终验.md:44 |
| M8 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/证据/railway-dark-release.json:1 |
| M8 | 其余依赖不变 | 按本站约定回读 | docs/design/workshop-emplacement/review/护盾终验.md:64 |
