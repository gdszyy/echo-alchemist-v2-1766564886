# 遗物选择与即时兑现（2026-12-04）

入口 `src/ui/shop.js:ui_showRelicSelection/ui_selectRelic`；选池、真实条件、卡面上下文与稳定offer由`src/relic_choices.js`维护。替代旧的前三次recommend×3加权：普通run_start先从直接作战、弹道/盘面、符文构筑三路各抽一件，再按配置relicChoiceNum补足（当前4，不强改全局槽数）。符文路固定从两种走私者符文遗物选择，粉胶属于盘面路。同一面板不重复；稀有度沿原权重，不改伤害/掉落/货币价格。

中期前提来自当前剩弹，空仓时看已确认基础弹匣/上一轮快照；即时镜像/注入只认仍能消费的当前剩弹。满级、已有防墙/第二行、已有技能/满技能栏、没有合法三符文药剂配方、缺火/可转换连射/四属性/6层余韵门槛及互斥连射消费者不进普通池。雷暴线圈不要求原弹有雷；开幕齐射提供的连射可作来源，专注射击/散射矩阵/贪婪轮盘消费同一层数则过滤。属性协议按各轮转先消费套娃内弹，再调用真实applyFiringModifiers，至少一个顺序真有_attributeProtocolBonus才进池。混沌契约不再给依赖研磨的选项。完整调试库绕过普通池。

余韵由config.js的RELIC_ECHO_RULE统一定义阈值6、单项+2、并列顺序冰/火/雷/激光/超载/风/基础伤害。calc_utils.js只在新研磨编译时调applyRelicEcho；同颗recipe带_echoReverberation回执，重复处理不叠加。原料列表不写入奖励；同原料重编译仍得相同成品。combat补弹、读档恢复与混沌直编译不给旧弹追溯加成。试射读取克隆好的成品，不重新编译或发奖。

卡面写本次哪发/下一次研磨/下一轮生效及代价，不把提高未来原料概率写成改变当前弹匣，不把镜像/注入本轮效果写成长久。开幕齐射沿已有hook：首发+25%，非风/飞剑额外2连射；无需旧弹预先已有连射。

`relicOverlayReturnState`现有对象附choiceIds/selectionCounted/rerollUsed，helper只改同runId且pending含当前rewardId的既有安全run快照的offer元数据，以及既有relicSelectionCount/relicRerollUsed两字段；不绕过保存阻断重序列化实时敌阵，不发资源。读档按同rewardId复用候选和重掷次数，避免重载选池。领取/跳过仍由session.settled防重，原resolver以稳定rewardId完成并写下一个安全点。无有效检查点或写盘失败必须如实处理，不能写已保存。

跳过沿原12局内碎片一次和商人入口，不改为无收益。新遗物不能直接绕过ui_selectRelic写ownedRelics。主控集成后刷新shop/config/helper索引；专项单测tests/validate_relic_choices.mjs，GPU实机日志在tmp/codex/REQ-20261204-arcade-workshop/relics/。
