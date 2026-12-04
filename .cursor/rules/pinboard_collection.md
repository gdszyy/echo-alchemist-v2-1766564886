# 钉盘实例、库存与圆域赋能

本轮权威实现：`src/pinboard_collection.js`、`src/pinboard_modules.js`、`src/pinboard_geometry.js`；UI接线 `src/ui/pinboard_infusion.js`。用户12月4日反馈，主控工作项 REQ-20261204-arcade-workshop。全局难度和掉率不在此模块调整。

## 局内数据与生命期

- currentModuleLayout: 格子数组；anchor为独立实例，覆盖格为 `{ref:anchor}`，空格保持null。至少保留一块在场实例，1/2块配置合法，空格不生成隐形替补。
- ownedModuleComponents: 收纳实例。实例 `{id,uid,rarity,pegStates,pluginStates,pegStateOverflow,pegStateGeometryKey}`。rarity取实例自身，旧档缺失由现有形制定补，不在切形时覆盖。
- pegStates按modulePegIdx键保存实际类型/等级/来源/infusedRuneId/fusionSourceLevel/nx/ny。nx/ny是模块矩形内归一位点。几何变动按属性优先、距离最近、索引稳定分配，超量特殊属性进入pegStateOverflow；大盘再恢复，不静默丢失。
- pinboardPacks: uid/rarity；pinboardCleaners: 非负整数；pinboardCollectionVersion=1；pinboardStarterSeeded: 一次性标记。四字段跟随局内存档，开新局清空包和清洗剂、seeded=false；旧档无版本以seeded=true保留已玩盘。
- 临时 pinboardInfusionPreview 和 WeakMap token不保存，刷新后必须重新预览。

## 操作与成本

所有持久操作限定gathering_idle；sys_saveRunState返回true才成功，否则回滚数组和物理钉。商店grantPinboardPack的deferSave是唯一例外，由已验证购买事务统一扣费保存，不得以它直接免费赠包。

合成恰三块同稀有度、不同uid的实例（可含在场盘）→一个高一级包；不另扣金币。不允许消耗最后一块在场盘；传说封顶拒绝。开包消耗该包，只出一个该级形制进入收纳，不自动装备。包抽取为该稀有度现有MODULE_DEFS均匀选一；费用与商店购买归商店规则。

赋能：真实符文库存索引，Lv1/2/3/4分别半径60/80/100/120逻辑像素，逐白色圆钉概率35/50/65/80%。预览不扣，确认扣一枚，零命中也收费；没有有效白钉拒绝。忽略已有属性钉和挡板，不全局增加元素权重。验证token绑定原符文、库存数组、目标实体、坐标和模块，取消/重入/过期/重复确认拒绝。成功后emit `pinboard:infused` 由教学绘制波，绘制不负责概率或扣费。

清洗：需一件已购洗盘器，成功扣1，清除当前装备盘全部钉属性及溢出属性；保留几何/独立机关与收纳盘。无道具、已全白或重复按不扣；保存失败回滚。清洗后的显式normal覆盖形制内建属性，重建不复活。

新局：模块白钉不再逐次随机染色。实际盘构造后调用 initializeStarterPinboard，只有显式seeded=false且非restore时随机选三个不重复物理位点，分别bounce/damage/pierce并保存；实际顺序/坐标由返回results和pinboard:starter-seeded事件交教学。旧存档不补抽。

## 物理与验证边界

沿用CONFIG.physics的圆钉间距：两个peg半径+两个最大弹珠半径+spacingBuffer；挡板保留线段碰撞。减少装备盘会真正减少实体和碰撞候选，不承诺某次投珠的总碰撞必然单调（弹道会改变）。high/medium/low同一几何和概率；未增加粒子、混合模式或发光。圆钉绘制继续消费既有CONFIG.performance阴影/光晕预算；教学线自己的波绘制须独立评估。

验证入口：`node tests/validate_pinboard_geometry.mjs`、`node tests/validate_pinboard_collection.mjs`、`node tests/workshop_editor_transaction.mjs`；GPU与真实入口回执见 tmp/codex/REQ-20261204-arcade-workshop/builds/。主控统一刷新索引和独立验收，不把单元测试当作全部入口可玩结论。

主控12月4日追加：换形只接收模板稀有度≤本盘稀有度。getPinboardShapeOptions过滤，changePinboardShape直接调用亦拒绝越级；不因外形免费拿超阶机关，实例UID/稀有度不变。

编辑器打开时以本线CSS条件临时隐藏#tutorial-card.is-gathering-compact并禁用该卡过渡和命中。关闭删除编辑层后自然恢复原教程，不跳步骤、不注销等待事件、不改完成标记。375×812真实触屏21项遮挡/圆心/确认/退出/原状态保持检查见builds/gpu/tutorial375-checks.json。
