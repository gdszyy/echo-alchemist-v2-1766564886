# 战场读数、材质与真实事件留像

战场侧栏在点选敌人前显示选取提示。选中后展示该实体当前和最大生命、毒伤及当前温度对应的回合末灼烧，生命或温度改变时随实体刷新。关闭详情后恢复选取提示。

适用于 2026-12-04 街机研磨批次的像素战斗。设计与验收入口为 `docs/design/player-experience/arcade-workshop/battle-visuals.md`。由主控将本入口注册到公共规范，不改已有碰撞几何、十六魔像/八首领图集、炮膛、伤害或日程。

- `src/render/enemy_status_readout.js` 只读 `enemy.hp` 与当前毒结算条件。血量不向上取整、不缩成 K；长小数画约数标识，敌情显示真实值。回合毒包括有效层数、共鸣、冻结/解冻、过热、米克罗分身、负温及冰牢乘区；与即时引毒浮字分开。修改真实毒公式时必须同步此读口并用真实 `phase_enemy_processTurn` 对账。
- `src/pixel/enemy_readouts.js` 在本体下沿画生命和毒量/回。毒量太宽时拆行，温度侧列不能挤掉它。`src/ui/enemy_status_details.js` 在既有敌情中解释毒层、当前每回合伤害和剩余生命上限，冻结/无毒及时更新。
- `src/pixel/enemy_relic.js` 只消费结算方 `readEnemyRelicCarrier`。实际绘制的肩部挂点按完整相机矩阵回投到世界坐标，存在 WeakMap。唯一真实掉落登记 `sys_tryQueueEnemyRoundReward` 构造 `FieldLootItem` 后调用 `attachFieldRelicOrigin`；仅已确认 relic 类型得到视觉起点。十个战斗帧落到原实体位置附近，领取后由 `active/opacity` 清除；减少动态直接到终点。不能按邻近位置猜载体或创建第二个世界对象。
- `src/pixel/enemy_materials.js` 从本体 alpha 缓存树皮、木节/年轮、芽与流彩透膜。环孔保持透明。生长必须有真实正回血记录，后续伤害低于该笔 after 即停止短时展开；满血空放无展开。活甲档位取真实甲量，彩膜取真实剩余盾和失效条件。每个源画布最多十二种缓存；high/medium/low 为三/二/一片树皮，low 仍有木节和双色膜。减少动态用 low 静态细节。
- `src/pixel/enemy_transitions.js` 只记录真实变化前的身体与真实 Boss 重叠过滤移出的对象。新旧转化体互补裁切，不叠成两个目标；压碎在 Boss 真实下缘接触旧位置时启动。快照不放回敌人列表、不发击杀/奖励、不参与碰撞。时间取敌人现有战斗时钟，暂停冻结；game、epoch 或 actor 成员不匹配时失效。high/medium/low 碎片为四/二/零，接触语义三档保留。减少动态无碎屑。
- 新增绘制不抽战斗随机数、不改 HP/盾/位置/奖励；无 `shadowBlur`、渐变、额外粒子池或未追踪 wall-clock 回调。保留已有防御定向拦截画层和本体读口的原负责人。

`spawn_triggerBossEntranceShockwave` 的三类既有延迟统一走原 run scope scheduler，并额外核对捕获的 epoch、原 boss 仍 active 且仍在当前 enemies。兼容缺少 scheduler 的宿主也保留相同 guard。同局原延时、回调体与随机调用保持；换局或移出该首领后不对新阵播波、转化或顶推。验证必须使用 `tests/gpu_chrome.py` 的真实硬件 Chrome 和实际本地资源，不用软件渲染或静态绘制代替命中/动作证据。
