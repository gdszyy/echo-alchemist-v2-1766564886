# 敌人本体、能力动作与实战取样

本轮用同一种魔像、同一朝向和同一视觉种子比较四个核心词条。孢甲长在左肩与前臂，跳跃占两个背部喷口，疾速改变护目镜和双臂后掠刃，狂暴劈开右侧头甲与肩甲。没有词条的普通残渣保留玄武岩基底。正式行生成先从普通敌人掷词条，抽到至少一条会把实例升为精英。接收者后来被授予护盾或疾速时，形体也按当前能力重算。

| 可看的内容 | 取样方法 |
|---|---|
| [同种魔像的 16 个裸身](after-16-bodies.png) · [19 个单词条的裸身](after-trait-bodies.png) | 从正式 Enemy.draw 使用的本体缓存取图。包括 17 个随机词条和 2 个奖励词条，未画血量、状态数值或徽标。组合另外保留[游戏缓冲原尺寸](after-16-native.png)。组合板用于检查各器官可否同时辨识。 |
| [改造前](before-battle.png) · [改造后](after-battle.png) | 训练场的整张游戏画布。手动将八个对照敌人放在相同格位，两个镜头均以游戏实际机位绘制。 |
| [九种 V2 基底与占格](families-high.png) · [首领随从、蜂巢幼体、载机子机](followers-high.png) · [六种轨道回声](orbits-high.png) | 由各自的波次生成、载机放出、蜂巢孵化、首领随从配置和轨道附件生成入口取样。幼体没有继承词条。子机图的母机配有额外的能量装甲，子机实际携带疾速、跳跃和能量装甲。 |
| [八位历史首领、改造前和当前造型](bosses-historical-before-after.png) | 左列来自 6 月 24 日首领底稿。中列为换图前实机本体。右列由 spawn_spawnBoss 生成具名首领，加载当前像素图集后截取正式本体。每位有六个待机帧，低档定帧。玩家已确认十六组魔像和八位首领的历史原稿。 |
| [高档](pairs-high.png) · [中档](pairs-medium.png) · [低档](pairs-low.png) | 前两组为治愈与回声中继作用于再生精英。后两组从正式入口生成格拉西斯与特斯拉，分别触发冰缝、感电，接收者获得护盾、疾速。两端按实际游戏状态推进十帧再截取。特斯拉画面中接收者血量从 100 降至 99。 |
| [五种附着效果，低档](states-low.png) · [高档](states-high.png) | 同一疾速精英的裸状态与感电、风印、弹跳、散射、回声。调用各自的真实效果对象，使用同一 Enemy.draw 入口画第四帧及到期帧。三档共十五组在存续期间产生像素，期满均恢复基准图。 |
| [实弹普通命中与致死的连续帧](real-shot-hit-and-death.png) · [最后存活的整屏](real-shot-last-live.png) · [致死后第五帧整屏](real-shot-death-5.png) | 训练场 enemy_haste，以两次真实弹丸碰撞同一目标。第一发 200→180 HP，第二发致死，两发飞行各 28 个更新帧。最后一个活体缓存保留当帧形体、世界宽高和绘制比例，可用于甲片碎裂。 |

图像由桌面 Chromium 以 420×760 CSS 视口运行，游戏实际缓冲为 280×498。图集最近邻放大，战场整屏保留原始缓冲尺寸。这批数据能核对三个画质档的内容和数量，手机硬件的帧耗仍需另测。

运行读数在 [能力源、目标及每档取样数量](action-results.json)、[实弹 HP 与飞行帧](real-shot-results.json)及[附着效果变化像素与到期复原](state-results.json)。对应脚本位于 `tests/workshop_enemy_bodies.py`、`tests/workshop_enemy_bosses.py`、`tests/workshop_enemy_actions.py`、`tests/workshop_enemy_states.py` 和 `tests/workshop_enemy_shots.py`。

首领生产图集为 `src/pixel/enemy_boss_plates.png`，用 [分区与器官描刻脚本](make_boss_plates.py) 读取历史原件包生成。完整盾膜候选与六月的三族月牙分开存放，玩家已认定六月二十九日的完整盾膜及其受击动作。
