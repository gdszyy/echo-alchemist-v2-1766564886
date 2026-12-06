# 敌人生命、基座和换弹的交付进度

| # | 里程碑 | 交付物 | 到达判据 | 判定证据 | 状态 | 责任方 | 依赖列 | 写区 |
|---|---|---|---|---|---|---|---|---|
| M1 | 旧版与意图 | 三端实机、分工和设计 | 从旧版实测可复现遮挡和点击失败 = 3 | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:3 | 已过门 | 主控、体验评审 | — | 需求卡和旧版取证 |
| M2 | 游戏候选 | 生命材质、亮孔、换弹与整体 UI | 六类敌人五档盲读及三端真实换弹命中 = 全部 | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:43 | 已过门 | 战斗美术、炮台、工作台与主控 | M1 | 游戏代码、美术和回归 |
| M3 | 原服务发布 | 新版公网及存档实玩 | 线上变更文件逐个相等且从真实入口可开火 = 全部 | docs/design/diegetic-combat-ui/review/公网复验.md:3 | 已过门 | 主控与独立试玩 | M2 | 现有正式服务及取证 |

## 门次记录
| 门次 | 里程碑 | 判定 | 判者 | 判者与写者关系 | 依据 |
|---|---|---|---|---|---|
| G1 | M1 | pass | 管理方:主控 | 非写者 | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:3 |
| G2 | M2 | rework | 复核方:独立试玩 | 非写者 | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:33 |
| G3 | M2 | pass | 复核方:独立试玩 | 非写者 | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:43 |
| G4 | M3 | pass | 复核方:独立试玩 | 非写者 | docs/design/diegetic-combat-ui/review/公网复验.md:3 |

## 状态事件台账
| 事件 | 站号 | 时间 | 从态 | 到态 | 谁 | 交付物写者 | 依据 |
|---|---|---|---|---|---|---|---|
| E1 | M1 | 2026-12-03 | — | 计划 | 管理方:主控 | 主控、试玩 | docs/work_items/active/REQ-20261203-diegetic-combat-ui.md:3 |
| E2 | M2 | 2026-12-03 | — | 计划 | 管理方:主控 | 战斗、炮台、工作台与主控 | docs/work_items/active/REQ-20261203-diegetic-combat-ui.md:3 |
| E3 | M3 | 2026-12-03 | — | 计划 | 管理方:主控 | 主控 | docs/work_items/active/REQ-20261203-diegetic-combat-ui.md:3 |
| E4 | M1 | 2026-12-03 | 计划 | 已到达 | 管理方:主控 | — | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:3 |
| E5 | M1 | 2026-12-03 | 已到达 | 已过门 | 管理方:主控 | — | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:3 |
| E6 | M2 | 2026-12-03 | 计划 | 已到达 | 管理方:主控 | — | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:33 |
| E7 | M2 | 2026-12-03 | 已到达 | 返工中 | 管理方:主控 | — | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:33 |
| E8 | M2 | 2026-12-03 | 返工中 | 已到达 | 管理方:主控 | — | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:43 |
| E9 | M2 | 2026-12-03 | 已到达 | 已过门 | 管理方:主控 | — | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:43 |
| E10 | M3 | 2026-12-03 18:21 | 计划 | 已到达 | 管理方:主控 | — | docs/design/diegetic-combat-ui/release/public-files.json:2 |
| E11 | M3 | 2026-12-03 18:25 | 已到达 | 已过门 | 管理方:主控 | — | docs/design/diegetic-combat-ui/review/公网复验.md:3 |

## 节点评估
| 节点 | 后续站与依赖 | 已通过各站回查 | 结论与依据 |
|---|---|---|---|
| M1 | 增加桌面命中和小屏遮挡检查 | 取证指向公开旧版 | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:3 |
| M2 | 进入现有服务发布 | 生命数值实时刷新后，重新盲评最终材质 | docs/design/diegetic-combat-ui/review/独立试玩与验收.md:43 |

| M3 | 剩余站数 0 | 发布、两端本局和旧档专项分别核实 | docs/design/diegetic-combat-ui/review/公网复验.md:3 |
