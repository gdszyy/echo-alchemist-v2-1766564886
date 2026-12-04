# 战场血量、回合毒与敌人材质

本轮接续 2026-12-03 治疗来源反馈，在 `629c1e3` 内容基线上落实 12-04 战场视觉要求。共享任务分支为 `codex/REQ-20261204-arcade-workshop`。十六魔像、八首领、贴体定向防御与炮膛沿现行本体入口；伤害、难度、首领日程和奖励事务沿各原负责人。

玩家现在能在敌人脚边读到真实 HP，例如 127.5；毒滴显示当前条件下的扣血量及“/回”，不再拿 13 层冒充 13 点伤害。点击敌情可看到精确生命、毒层、每回合伤害和濒死时剩余生命的上限。即时闪电引毒继续用本次命中浮字，不能改成常驻回合读数。

载遗物线索的活敌，肩部实际不透明材质上固定一枚紫芯铜匣。只有结算登记成功的真实 `FieldLootItem` 从同一敌人的最后挂点脱离，十个战斗帧后停在原敌世界位置附近；领取/移除后清除。无标记、重复登记、首领覆盖清场都不会凭位置生成铜匣。

再生与活甲使用覆瓦树皮、断面、木节年轮和少量芽尖；形态读实际生命/护甲。只有真实正回血记录使芽短时展开，满血空放不展开。流彩罩依据实际身体 alpha 画浅青、粉紫和暖金的半透明连续边膜，中空环孔保留；方向受击与破裂沿原防御层。精英转化从原体互补裁切显露新体，首领压碎只取真实重叠过滤移出的旧体，在首领实际下缘接触时压薄碎开。这些留像没有 HP 字、不入碰撞、不加击杀或奖励。

## 依据与实现边界

设计者已查六月本体/盾动画参考和 `629c1e3` 的同机位 GPU 基线，规格保留于本轮证据包的 `design.md`。新增模块为 `enemy_status_readout`、`enemy_readouts`、`enemy_status_details`、`enemy_relic`、`enemy_materials`、`enemy_transitions`；接线限既有敌人画层、敌情、真实掉落与实际转化/覆盖分支。裸身轮廓、死亡本体捕获和碰撞改动归碰撞线，本线未更换其几何。

结算真源为 `loot_system.readEnemyRelicCarrier`；`game_system.sys_tryQueueEnemyRoundReward` 在构造已经确认的地面物件后调用 `attachFieldRelicOrigin`。挂点和过场状态只存在视觉 WeakMap，不写奖励/敌人世界字段。暂停使用现有战斗时钟；换局 epoch 与敌人列表成员不匹配时旧留像失效。

## 实测

全部浏览器检查由 `tests/gpu_chrome.py` 启动真实 Chrome 159，回执为 NVIDIA RTX 4070 / D3D11，Canvas2D、合成、光栅化、WebGL 均为 enabled。通过本地资源路由复用 `http://localhost:3002/` URL，没有启动服务或连接正式账号。测试明示放置的固定敌阵是可重复运行的场景输入，不冒充自然通关。

| 检查 | 实际观察与判据 |
| --- | --- |
| 回合毒对账 | 14 个真实 `phase_enemy_processTurn` 用例逐一比对 `takeDamage(...,true)` 的实际 HP 扣值，覆盖小数/不足一层、溢出、冷/冻结/过热/解冻、两类共鸣、米克罗分身和冰牢。普通 13 层为 11，冻结为 0，负温例为 12.1。 |
| 数字与敌情 | 127.5 不进位；敌情 13 层/11 回合毒/剩余生命 4 的三项分开，冻结 0、无毒隐藏。即时引毒 4 与回合 11 独立。 |
| 遗物 | 同一肩部挂点至落物起点误差不超过一个美术像素，第十帧到真实落点；真实登记一次，重复/无标记不多发；已领取物件不画。真实死亡连续帧保留 carrier、loot、kill、reward 变化。 |
| 材质与状态 | 真实奥罗波罗斯 alpha：758 个彩膜着色像素，1420 个透明像素均未漏色。三档绘制后 HP/甲/盾/位置/分数/奖励不变，战斗 RNG 调用为 0。 |
| 五类动作 | 治疗、彩盾、遗物、转化、压碎分别录制三档×减少动态开关，实际 rAF 时间间隔生成 GIF；每组保存 14 张原始帧和状态 JSON。治疗为 110→150→190，满血对照保持 200 且无接收反馈；彩盾由正值至 0。转化/压碎不增加击杀与奖励。 |
| 反例与生命周期 | 没有成功转化时无转化留像；空落点无压碎留像。真实暂停租约冻结时钟，恢复后自然消退；移出战场或换局 epoch 后旧留像失效。 |
| 旧首领回调 | 原三类延迟接入 run scope scheduler 并核对原首领成员/epoch。同局与去 guard 的相同回调体对照，延时均为 0/120/240/180/60 ms，各回调随机数与合计 140 次一致，实际转化与顶推生效。换局、移出原首领后新阵不变，强制调用捕获的旧回调亦无变化、0 次随机。 |
| 密集瞄准 | 20 敌，1366×900 鼠标及 390×844 触屏，high/medium/low 共 6 组真实拖动松手：弹药 3→2，伤害 13，所瞄目标 HP 200→187。 |
| 临时运行缺陷 | 冰霜新星与剑刃风暴原未绑定的 `random` 改读 `this.combatRandom || Math.random`；实际宿主注入及默认路径均命中，无 ReferenceError。 |

新增层的性能预算：high/medium/low 为三/二/一片树皮、四/二/零压碎碎片，生命/回合毒/载物和接触语义全部保留；减少动态使用低档静态材质和定点落物。材质最多缓存十二变体/源画布，不新增 shadowBlur、渐变、粒子或渲染 RNG。此为桌面硬件 Chrome 的可复查渲染结果，不是手机真机性能或真人首次识别结论。

## 复跑与交付

本地证据与脚本入口为 `tmp/codex/REQ-20261204-arcade-workshop/battle/result.md`，版本化备份见[原帧、状态与复跑脚本包](../features/combat/evidence/battle-20261204.zip)。在项目根目录安装已有 Playwright/Pillow 依赖后运行：

```powershell
python -X utf8 tmp/codex/REQ-20261204-arcade-workshop/battle/verify.py
python -X utf8 tmp/codex/REQ-20261204-arcade-workshop/battle/lifecycle.py healing aegis relic transform boss --tiers
python -X utf8 tmp/codex/REQ-20261204-arcade-workshop/battle/lifecycle.py healing aegis relic transform boss --tiers --reduced
python -X utf8 tmp/codex/REQ-20261204-arcade-workshop/battle/lifecycle.py no-transform empty-boss
python -X utf8 tmp/codex/REQ-20261204-arcade-workshop/battle/pause_clear.py
python -X utf8 tmp/codex/REQ-20261204-arcade-workshop/battle/dense_aim.py
python -X utf8 tmp/codex/REQ-20261204-arcade-workshop/battle/shockwave_lifecycle.py
```

独立验收已检出并推动修正敌情取整、挂点交接和转化重叠三项；首检为 `review.md`，修后非作者 `review-final.md` 对三项返修和追加首领延迟安全给出通过，8/8硬判据已核。两份报告均在证据包中。公共 TODO、索引刷新、全局回归、提交/推送由整局主控集中整合；本线没有线上发布或用户业务接受结论。首领旧延迟回调已按主控追加授权在本轮修正并实测，未扩大为其他首领机制的全量重构。
