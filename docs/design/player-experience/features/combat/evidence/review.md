# 战场治疗反馈与爆破击杀独立验收

## 结果

**复验通过，可接收本地候选。** 治疗者的列号、已离场标记、选中敌人的连线优先级均已纠正，满预算用例也已补成真实的 12/12。爆破、密阵选择与开火、R18 遮挡、R40 首领信息均通过指定范围的验收。下面保留首轮判决及反例读数，复验记录列在证据节开头。

| 检查面 | 首轮结论 | 可核结果 |
|---|---|---|
| 实际受疗（L-需求、L-机制） | 通过，限定样例 | 99→100 实增 1，全满和无治疗均为零。70→82→94 可分别归给两个源各 12，同一治疗者狂暴两次则合计 24。98.5→100 的低档满预算场景仍保存 1.5。 |
| 来源定位与退场（L-需求） | 不通过 | 三种尺寸都把第 2 列的来源写成第 3 列，恰好是该样例的受益者列。已离场字样会随弱引用回收消失。 |
| 1× 瞄准及反馈（L-需求） | 画面与输入样例通过，优先连线不通过 | 两枚相邻敌体之间有薄荷色短点，受益者右下有加号，施放者左下有短刻。其余敌体、防线和炮膛仍可见。两端的记号很小，尤其桌面原始画布。选中第三位受益者时仍保留头两条未选连线。 |
| R18 与首领回归（L-需求） | 通过，限定样例 | 三尺寸原阵提示均避开敌人、交互热点和防线，能开火并造成伤害。R40 真实生成特斯拉，顶栏和出场横幅均可读，进入 R41。 |
| 爆破伤害、击杀、记分、充能和奖励（L-需求、L-机制） | 通过 | 直击和溅射各杀一只，伤害总额仍为 45。死两只、计两杀、两次击杀充能、两笔独立分数和两笔进队奖励。重复处理尸体未新增任何回执。 |

## 证据

### 最终候选复验

| 首轮反例与判据 | 复验实证 | 最终结论 |
|---|---|---|
| 第 2 列误写第 3 列，右边界能写成不存在的第 7 列 | `candidate/src/combat/enemy_healing.js:23` 已扣除左边界。独立调用正式记录方法，标准列中心 1、2、6 各返回 1、2、6。逐张查看新版三尺寸像素详情与 390×844 位图详情，均显示“治疗者 #1（3排2列） · 治愈 +12”。 | 通过 |
| 同一治疗者在弱引用失效后失去“已离场”标记 | 使用下方原探针调用 `global.gc()`。回收前、回收后详情都显示同一源与“已离场”，`ref.deref()` 已实测为空。新判定在 `candidate/src/ui/enemy_healing_details.js:5`。旧档无来源继续走未知来源分支。 | 通过 |
| 选中第 3 个受益者只保留 1、2 号连线 | 用同一探针复测，现保留 [2,3]，总数 2。用 12 个其他种类的效果填满总预算，治疗连线不替换这些效果。见 `candidate/src/pixel/enemy_links.js:27`。 | 通过 |
| 初版“满特效队列”探针实际填入 0。生产的未配置值回退 12，初版测试直接把 undefined 当数组长度 | 最终 `matrix.js:45`–`:49` 取真实容量并独立断言非空、长度不增和双端剩余帧。给定的 `matrix.json / low-saturated-fraction` 中（上限、行动前、行动后）为 (12,12,12)，正式行动 HP 98.5→100，记录 1.5。独立内存输入在同样满队列下得受益/施放端各 22 帧。 | 通过 |
| 位图与像素实际绘制及输入 | 新读三种尺寸的像素第 6 帧和详情，以及 390×844 位图第 6、36 帧和详情。位图源在左下显示双短刻，受益者右下有加号，抽屉可见 99/100 和 +12；像素三端效果亦可见。位图敌体数字按既有绿条动画先停在 87（缓冲 45 帧，见 `candidate/src/entities/enemy.js:1002`），故取实际 HP、结算记录与后续详情核算。四个样例分别完成实点选敌和放手，弹仓 3→2、伤害 0→13，错误数组均为空。 | 通过 |

最终 `matrix.json` 全部 21 个用例名唯一。18 行观测 HP 和事件，共 16 条正向事件，独立复算每条 `amount = after - before > 0`，0 个不匹配。四行有意观测到零事件（满血、附环全满、无治疗、计划量为零）；另三行验证换批、离场及连线优先级。该矩阵条数和事件数均由下列读取命令从整文件计算。

```python
import json
R=lambda f: json.load(open(f, encoding="utf-8-sig"))
c=R("matrix.json")["cases"]
print("distinct,total",len(set(x["name"] for x in c)),len(c))
print("hp,event_rows,events,bad",sum("hp" in x for x in c),sum("events" in x for x in c),sum(len(x.get("events",[])) for x in c),sum(a["amount"]!=a["after"]-a["before"] or a["amount"]<=0 for x in c for a in x.get("events",[])))
print("empty events",",".join(x["name"] for x in c if x.get("events")==[]))
print("special",",".join(x["name"] for x in c if "events" not in x))
for x in R("visual.json")+R("visual-bitmap.json"): print(x["size"],x["entry"]["hp"],x["frames"][1]["hp"],x["details"]["text"].splitlines()[-1],x["beforeShot"]["ammo"],x["afterShot"]["ammo"],x["afterShot"]["damage"],x["errors"])
```

```text
distinct,total 21 21
hp,event_rows,events,bad 18 18 16 0
empty events full-zero,orbit-full-zero,no-healing-control,zero-planned-negative
special retention-and-replacement,departed-and-collected-source,selected-link-priority
[1366, 900] 87 99 治疗者 #1（3排2列） · 治愈 +12 3 2 13 []
[390, 844] 87 99 治疗者 #1（3排2列） · 治愈 +12 3 2 13 []
[375, 667] 87 99 治疗者 #1（3排2列） · 治愈 +12 3 2 13 []
[390, 844] 87 99 治疗者 #1（3排2列） · 治愈 +12 3 2 13 []
```

将下列内容传给 `node --input-type=module -`，分别检验棋盘边界与全为其他效果的满队列。

```js
import {recordEnemyHealing,readEnemyHealing} from './candidate/src/combat/enemy_healing.js';
import {showEnemyTransfer} from './candidate/src/pixel/enemy_links.js';
import {CONFIG} from './candidate/src/config.js';
const g={enemyWidth:404/6,enemyHeight:404/6,combatGridLeftX:38,combatGridTopY:90,round:18,perfQualityLevel:'low',ui:{},affixSkillVFXList:[]};
const actor=i=>({active:true,hp:99,width:g.enemyWidth,height:g.enemyHeight,pos:{x:38+(i-.5)*g.enemyWidth,y:90}});
for(const col of [1,2,6]){
  const source=actor(col),target=actor(4);
  recordEnemyHealing(g,source,target,87,12);
  console.log('column',col,readEnemyHealing(target,g).received[0].actor.label);
}
const source=actor(1),target=actor(3);g.ui.hoveredEnemy=target;
const cap=CONFIG.performance.low.affixSkillVFXLimit ?? 12;
console.log('configured,effective',CONFIG.performance.low.affixSkillVFXLimit,cap);
g.affixSkillVFXList=Array.from({length:cap},()=>({kind:'relay'}));
recordEnemyHealing(g,source,target,97.5,12);
showEnemyTransfer(g,source,target,'heal');
console.log('other effects retained',g.affixSkillVFXList.every(v=>v.kind==='relay'),g.affixSkillVFXList.length===cap);
console.log('entry/frames',readEnemyHealing(target,g).received[0].amount,readEnemyHealing(source,g).sendFrames,readEnemyHealing(target,g).receiveFrames);
```

```text
column 1 魔像 #1（1排1列）
column 2 魔像 #3（1排2列）
column 6 魔像 #5（1排6列）
configured,effective undefined 12
other effects retained true true
entry/frames 1.5 22 22
```

基线 `290bb04` 的核心监听、首领图像数据/绘制、魔像绘制、炮膛绘制与检查、盾膜、首领排期、波次数据和生成代码均与候选同文（归一化 CRLF）。枚举的十个路径为 `src/core.js`、`src/data/boss_sprite_assets.js`、`src/pixel/boss_sprites.js`、`src/pixel/enemy_sprites.js`、`src/pixel/emplacement.js`、`src/ui/emplacement_inspection.js`、`src/pixel/shield_membrane_atlas.js`、`src/utils/boss_schedule_utils.js`、`src/wave_presets.js`、`src/spawn_system.js`。`src/config.js` 相比该基线只增加治疗端点时长和连线数量两项表现参数及说明。`src/combat_system.js` 只有爆破击杀发事件这一处差异。`src/game_phase.js` 及 `src/ui/game_over.js` 对基线均无差异。

### 首轮证据（历史）

以下“初版”“候选”指当次首审版本。修后的文件和截图已覆盖同目录原路径，初审的输出保留在本文；较早“低档满队列”的原说法已由上述空样本复核更正，最终只以记录到 12/12 的用例为准。


- **初版错列，阻断。** 视觉脚本定义第 2 列的来源并点选其右侧目标。三份详情原图均能读到“治疗者 #1（3排3列） · 治愈 +12”，源的实际列都是 2。游戏有 6 列，R18 既有数据中最右列的治疗者代入原公式得到 7。原因是原身份函数以画布左端为起点，网格从内缩边界开始。复验应以 `sys_getCombatColumnCenterX` 放置或换算的一、二、六列作参照，验证文案列号和真实源相同。见 `visual.py:14`、`visual.py:53`、`candidate/src/game_system.js:675`、`candidate/src/game_system.js:721`、`candidate/src/combat/enemy_healing.js:23`、`candidate/src/config.js:946`。原门只查是否含 +12，此错列样例仍能通过。
- **已离场来源，初版不通过。** 同一只已离场治疗者仍有引用时带“已离场”，回收后普通详情刷新使该字样消失。原判定只认 `active === false`，弱引用失效会产生 undefined。须区分“有过已知实例、现已回收”与“旧档从来没有已知来源”。见 `design.md:13`、`candidate/src/combat/enemy_healing.js:26` 及初版 `candidate/src/ui/enemy_healing_details.js:17`、`:27`。
- **选中目标的优先级，初版不通过。** 低档有空余总预算，同一来源依次治疗 1、2、3 号目标，预先选中 3 号。实际连线只留 1、2，第三次调用被数量门提前返回。应在既有预算内让选中项替换未选项，并保留非治疗效果。见 `design.md:35`、初版 `candidate/src/pixel/enemy_links.js:28`。对这两处分支执行下方内存探针，未启动浏览器或更改被审文件。
- **真实方法与持久详情。** `matrix.json` 全部 18 行有 17 行给出当次 HP（含满血和无治疗反例），另 1 行为保留和换批检查。逐条复算全部有效事件 `after - before`，与记录的 amount 同值。普通自愈、维里迪斯、回响邻疗、格拉西斯霜缝、奥罗波罗斯附环与分体、奇美拉及附环吞食均有样例。原 99→100 却显示“❤️+12”的反例见 `baseline-probe.json`，候选同局面见 `candidate-probe.json`、`matrix.json` 首项。额外和立即行动的对照见 `matrix.js:21` 起。低档满队列至少有两端状态和敌情记录，原图是低档另一次正常预算样例。
- **密阵实帧。** 直接阅读 `healing-{1366x900,390x844,375x667}-frame-6.png` 与对应 `-details.png`。框外没有治疗飘字压住敌体中心或炮膛；桌面左面板和触屏敌情抽屉均能读到 HP 99/100、本次 +12。三份截图对应的 `visual.json` 中，首轮第 1、6、12、24、36 帧的两端剩余时长分别为 21、16、10、0、0。鼠标/触屏实际选中受益者，重新施疗后松手，三个视口弹药都从 3 到 2，伤害从 0 到 13。该次伤害未被归给所选受益者，真实输入证明可选择、瞄准并出弹命中阵中敌人。12px、400 字重，仅作辅助读数。
- **回归。** 已看三张 `formation-*.png` 和各自 JSON。桌面阵型提示在左栏下方，390 触屏在棋盘上方，375 在首两排间的空带。每个视口各 20 个敌人，敌人与控件的最大交叠为 0，防线覆盖和其他 toast 覆盖均为 0。R18、1×、发射后余弹 2、伤害 27.95。已看 `boss-04-boss.png`，出场横幅实际显示“雷霆幻影·特斯拉 出现！”，顶部显示“特斯拉”。`boss-run.json` 的 R40 生成事件和 R41 存活实体同为 tesla。与基线比对的十个文件覆盖魔像/首领原画入口、贴体盾、炮膛、排期与生成，结果列在下方；以两个实际回归样例和文件范围为限。
- **爆破。** 核对 `blast.py:11` 起的 R5 两只 4 HP 的设置、真实鼠标松手、复碰两只尸体和未强制覆写的结算记录。基线与候选依次显示“死亡、计杀、伤害”为 (2,1,45)、(2,2,45)，两只残余 HP 都为 [-26,-11]，得分 [4,4]。候选两条击杀事件共享 shotId，实体 0 是 direct，实体 1 是 explosive。充能 kill=true 两次，计分、奖励尝试和实际入队均为 [0,1]。两边的重复碰撞后逐字段 proof 相等。参考 `blast-baseline.json`、`blast-candidate.json`、`candidate/src/combat_system.js:4809`、根项目 `src/core.js:508`。把基线代入“死亡数等于计杀数”的判据会失败。候选通过。`syntax.json` 所列 10 个模块全部返回 0，另对新增的爆破模块执行 `node --check candidate/src/combat_system.js`，也返回 0。

### 离线复算

列号复算的枚举根为报告目录的全部三份 formation JSON 和 visual.json 全部视口。每行以既有原图/数据的棋盘左边界换算，初版的三端结果如下。

```python
import json,math,pathlib
r=lambda n: json.loads(pathlib.Path(n).read_text(encoding="utf-8-sig"))
for f in sorted(pathlib.Path(".").glob("formation-*.json")):
 d=r(f);s=d["shown"];stage=s["stage"][0];single=[e for e in s["enemies"] if e["box"][2]<90];left=min(e["box"][0] for e in single);h=next(e for e in single if "healer" in e["aff"]);cell=h["box"][2];x=h["xy"][0];print(f.name, "grid-left",round(left-stage,3),"game-column",1+math.floor((x-left)/cell),"label-column",1+math.floor((x-stage)/cell))
for d in r("visual.json"):
 f=r("formation-%dx%d.json"%tuple(d["size"]));s=f["shown"];left=min(e["box"][0] for e in s["enemies"]);cell=min(e["box"][2] for e in s["enemies"]);x=d["entry"]["source"][0];print(d["size"],"healer's actual column",1+math.floor((x-left)/cell),"text",d["details"]["text"].splitlines()[1])
```

```text
formation-1366x900.json grid-left 38 game-column 6 label-column 7
formation-375x667.json grid-left 29.687 game-column 6 label-column 7
formation-390x844.json grid-left 30.875 game-column 6 label-column 7
[1366, 900] healer's actual column 2 text 治疗者 #1（3排3列） · 治愈 +12
[390, 844] healer's actual column 2 text 治疗者 #1（3排3列） · 治愈 +12
[375, 667] healer's actual column 2 text 治疗者 #1（3排3列） · 治愈 +12
```

将以下内容从标准输入传给 `node --expose-gc --input-type=module -`。只调用被审模块的记录、详情、连线方法，临时对象与 DOM 替身留在进程内。

```js
import {recordEnemyHealing,readEnemyHealing} from './candidate/src/combat/enemy_healing.js';
import {updateEnemyHealingDetails} from './candidate/src/ui/enemy_healing_details.js';
import {showEnemyTransfer} from './candidate/src/pixel/enemy_links.js';
const g={round:1,_runLifecycleEpoch:1,enemyWidth:40,enemyHeight:40,combatGridLeftX:20,combatGridTopY:10,perfQualityLevel:'low',affixSkillVFXList:[],ui:{}};
const ent=(x)=>({active:true,pos:{x,y:50},hp:80,width:40,height:40,affixes:[]});
const target=ent(120);
const info={style:{},dataset:{},childNodes:[],append(n){this.childNodes.push(n)},replaceChildren(){this.childNodes=[]}};
globalThis.document={getElementById(id){return id==='info-healing'?info:{}},createElement:()=>({})};
let a=ent(80); a.affixes=['healer']; recordEnemyHealing(g,a,target,79,1);
const show=()=>{updateEnemyHealingDetails(target,g);return info.childNodes.map(n=>n.textContent).join(' | ')};
a.active=false; console.log('inactive',show()); a=null;
let i=0;const ref=readEnemyHealing(target,g).received[0].actor.entity;
for(;i<100 && ref.deref();i++){await new Promise(ok=>setImmediate(ok));global.gc();await new Promise(ok=>setImmediate(ok))}
console.log('reference available',Boolean(ref.deref()),'output',show());
const source=ent(0),targets=[ent(20),ent(40),ent(60)];g.ui.hoveredEnemy=targets[2];
targets.forEach(t=>showEnemyTransfer(g,source,t,'heal'));
console.log('selected recipient',3,'retained lines',g.affixSkillVFXList.map(e=>targets.indexOf(e.targetEntity)+1));
```

```text
inactive 第 1 回合 · 最近受疗 | 治疗者 #1（2排2列）（已离场） · 治愈 +1
reference available false output 第 1 回合 · 最近受疗 | 治疗者 #1（2排2列） · 治愈 +1
selected recipient 3 retained lines [ 1, 2 ]
```

## 未声称

本报告限本地候选与给定证据。真人首次辨认率、真机帧率、整页 WCAG、全怪物和首领逐一通关、已集成和线上发布均在本次结论之外。语法绿灯、矩阵条数和截图坐标只作辅助。

## 未验证

三种像素尺寸和 390×844 位图端已实看。低档满特效队列的真实方法、预算和不可丢弃端点已验，正式满队列时的最终屏幕观感没有单独原图。键盘单独全流程、相同种子至下一阶段的全量 HP／物资对拍亦未在包内证实。已完成本次指定候选验收，原实现者负责将正式工作树提交与本候选对照，主控负责集成。此次仅写本目录 review.md，未另起服务。共享工作树中的教程、需求卡及其他功能文档属并行工作，未纳入评审修改。
