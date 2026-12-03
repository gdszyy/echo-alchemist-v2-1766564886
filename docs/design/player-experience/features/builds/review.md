# 构筑、掉落与反制 · 独立验收

## 结果

**独立验收通过，主控可接收本线本地候选。** 原研磨装填与「存好并继续」的草稿中断、混沌契约取消时吞掉内存原料包的问题，均有修前真实反例和修后直接证据。商店成本的适用条件已更正。初审曾将混沌升级按钮列为实际阻断；修前真实按钮在回调前已经解锁，取消和确认均成功，此项更正为调用时序加固。

| 角度 | 判据层级与结论 | 接收依据 |
| --- | --- | --- |
| 证据 | L-需求，通过 | 固定局面的176个样本键两侧均有读数，0个未命中。普通局分开报告旧三局与最新一局R12，主动装备/释放另有实际输入和战果。 |
| 边界 | L-需求，通过 | 商店同次付费刷新与跨次等待已分开；温度、回复、疾行的强弱限定局面和行动窗。单条自然未成型轨迹保留为观察结果。 |
| 机制 | L-需求、L-机制，通过 | 两端待瞄保存、材料守恒、连锁击杀沿用原核验。四条流程逐项检查取消和确认，另查两包只消耗首包。原反例能区分页面无错误和业务中断。 |
| 交付 | L-需求，通过（本线本地候选） | 恢复快照与受审最终源码可定位。GPU与最终源码之间的唯一调用差异已独立还原并核对哈希，最终阶段契约、保存和生命周期原始日志通过。接收范围截至本线候选。 |

### 返修结果

- **研磨装填。** 修前取消与确认都清空已结算台面、隐藏按钮，确认仍停留研磨，退款保存返回 false。修后取消保留台面、7/8/9原三发、三枚炉内符文与24碎片；确认只问一次，余额变32、草稿清空，原三发进入战斗。实看修前后截图。
- **研磨「存好并继续」。** 修前取消与确认都弹两次，在内存提前入队一个包，持久队列空，台面与按钮消失。修后取消停留研磨抉择，画面仍有「现在研磨」「存好并继续」；确认只问一次且返8，带12/13/14旧弹开战，暂存包的 ID、三枚原料与一次延期在内存、存档中一致。截图见 `evidence/transition-store-before/store-cancel-after.png`、`evidence/transition-final-all/store-{cancel,accept}-after.png`。
- **混沌契约的待处理原料包。** 修前确认成功，取消则内存丢包而旧档仍有包。修后取消保持当前包、三枚炉内符文与24碎片，确认只消费首包并返8。在另有下一包的场景，第二包的 ID 与原料同时保留在内存、战斗存档，未再延期。回合解析器识别草稿占用的转换，避免再由通用横幅询问。落点为 `src/ui/workshop_hud.js:157`、`src/game_system.js:2466`。双包最终画面与状态见 `evidence/transition-final-two-packs/chaosPack-accept-after.png` 和同名 JSON。
- **混沌升级。** 原候选实际按钮的 `chaosActive=false`、`savePoint=selection` 及退款成功均在旧 trace 中可见。新实现将确认提前至随机结果与演出之前；取消保留原充能7/8/9与炉内材料，确认后余额32、历史一条、12/13/14三发开战。此处原始定向 API 的负例不作玩家按钮失效的证据。见 `evidence/transition-before/chaos-{cancel,accept}.json` 与 `src/ui_system.js:1415`。
- **商店费用。** `recovery/overlay/docs/design/player-experience/features/builds/README.md:44` 已写明同次到访、单符文位且连续三页命中时至少136。跨三次到访若自然获所需货架，可只花116商品合价，承担等待与不保证命中的条件。与新到访清架、首次铺货、仅手动刷新时扣10的源码一致。

### 其他已核项目

- 同样三枚符文上排与中轴的桌面、触控首击13/18，整发52/18，均消耗一枚弹。两端都是通过 UI 激活、卸下并重装主动技能；与不释放对照，十敌各损3.9 HP并降温60℃，花2 SP。药剂同样由三个实际投料/封装动作形成，十敌各损2.4 HP、降40℃，消耗一装药。两端常温放药后仍有10/10敌行动；预冷到−60℃时放药为0/10，不放药的这组是7/10。
- 受控战果中，护盾、治疗、再生混编的专注/动能平均击杀2.125/1，净削146.125/76。Glacies 两构筑均净削0。低档疾行样本全部越线，升档冰霜与穿透均通过观察窗，不能据此归因为冰冻。自然局给出供给和出现时点，局部战果给出条件收益。主设计仍需选择补缺机会、货架与可用反制回合。
- 逐读窄保存的旧检查点身份、时间、回合、原库存/盘面、弹仓、暂停租约和危险状态守卫；更新从旧载荷复制，写入列出的装备或药剂关联字段。两端的加装、拆除、一键排布刷新前后盘面和库存一致。药剂放弃余额24→32，刷新与重复进入后仍32，历史只有一条。合成必须在局内库存存档成功后才发跨局碎片，独立写入之间的异常边界在正式说明末尾已交代。
- 排布通过正式解析器评分；四组穿心轴的端点扣数，按实例区分重复材料，同分优先保留原位。规范明确仓库为空时沿用原盘。检查了三枚、五枚、原盘平局、大库存与旧字符串对应测试。实看桌面和触屏的图鉴/详情，Lv.4 选择、基础说明和实际效果分行可读；触屏成功、零词条、空库存三张回执均位于面板前景。药剂卡明确写出降温和冻结条件。
- 原始连锁负腿中，新星或弹丸引发的首领爆裂只记首个击杀、一个符文，无首领排程和清场。修后两条均有三个不同击杀 ID、五个符文、一条首领日志、R12可生成首领、一次清场。新星与普通击杀的演出继续调用原预算入口；本地计数仅验证结算和调用。

## 证据

判据来自委派中的需求、项目炼成与状态规范，机制类正反例以实际原始输出为准。PSS 使用 `e2e-browser-acceptance-testing/canonical/failures/presence-assertion-masks-broken-behaviour.v0.1.0.json` 的“存在不等于行为”判据；本次实查其 evaluations 目录未命中。独立评审者仅收到任务包，未参与设计、实现或备料；没有作者模型资料，不声明跨模型族资质。

源码初审位置为 `C:/Users/Administrator/.codex/worktrees/feature-builds/echo-alchemist-v2-1766564886`，分支 `codex/REQ-20261203-feature-builds`，当次 `git rev-parse --short HEAD` 输出 `290bb04`。已直接读取该树的正式包、两份 gzip 和源码差异。后续读取期间该路径变为不可访问，已通知主控。下列等价原始记录取自共享备料目录，也是本文所在目录。命令只读取旧记录，未运行游戏、另生样本或修改候选。

原未提交候选已从宿主快照 `02adb29fc096c906d97d69af8f923e0893ea74fa` 恢复至 `recovery/overlay/`。原工作目录消失的事实保留，原因未归属。复验对象是该快照加后续定向补丁得到的本线私有候选，集成基线为 `290bb04`。下文“最终候选的差量复算”给出 GPU 所用代码与停写后代码的精确对应。

已打开实图的正式相对目录为 `docs/design/player-experience/features/builds/evidence/`。逐张查看了 `fixed-copy/codex-layout/word-four-{touch,desktop}-{codex,modal}.png`、`fixed-copy/ui/auto-five-touch-success-toast.png`、`fixed-copy/ui/auto-single-touch-{zero,empty}-toast.png`、`fixed-ui/cryo-three-touch-fitted.png`、`fixed-copy/potion/potion-touch-sealed-card.png`、`fixed-copy/potion/potion-desktop-reloaded-card.png`、`fixed-panel-save/transactions/potion-abort-desktop-no-repeat.png`。截图支持可见性，施放和存档结论另用 JSON 核对。

以下均在本文所在目录用 PowerShell 执行。第一个枚举从基线和候选完整 replay、四份点名自然轨迹读取。配对以套件、局面、种子为组，以构筑作组内对照。输出中的战果列依次为样本数、输出、净削、击杀均值、越线数。第二个枚举直接读取两端点名的操作、返还和修复前后连锁，不外推未列入口。

```powershell
$env:PYTHONIOENCODING='utf-8'
@'
from pathlib import Path
import json,gzip,collections,statistics
p=Path('.')
def read(f):
    path=p/f
    with (gzip.open(path,'rt',encoding='utf-8-sig') if f.endswith('.gz') else path.open(encoding='utf-8-sig')) as s:
        return json.load(s)
cols='initial final damage netHpRemoved healing hits enemyTurns freezeTurns fired kills breached gameOver playerShield budget runeActivation recipe shotRows'.split()
def key(r): return tuple(r[col] for col in ('suite','scenario','seed','build'))
cur=read('paired/candidate/replay-176.json'); old=read('paired/replay-176.json')
a={key(r):r for r in cur}; z={key(r):r for r in old}; pairs=collections.defaultdict(list)
for k,r in a.items(): pairs[k[:3]].append(r)
print('rows old/new keys missing/extra:',len(cur),len(old),len(a),len(z),len(z.keys()-a.keys()),len(a.keys()-z.keys()))
print('suite counts',sorted(collections.Counter(r['suite'] for r in cur).items()),'groups',len(pairs),'zero attack/hit/damage',sum(min(r['fired'],r['hits'],r['damage'])<=0 for r in cur))
print('unequal historical fields',sum(any(r[c]!=z[k][c] for c in cols) for k,r in a.items()),'unequal pair setup',sum(any(r['initial']!=group[0]['initial'] or r['budget']!=group[0]['budget'] for r in group) for group in pairs.values()))
for (suite,scene,build),rs in sorted((k,[r for r in cur if (r['suite'],r['scenario'],r['build'])==k]) for k in set((r['suite'],r['scenario'],r['build']) for r in cur)):
    print(suite,scene,build,len(rs),*(round(statistics.mean(r[c] for r in rs),3) for c in ('damage','netHpRemoved','kills')),sum(r['breached'] for r in rs))
for name in ('A2','B3','C3'):
    logs=read('paired/natural-original/'+name+'.json')['events']
    print(name,'shots',logs[-1]['shots'],'visits',[(r['round'],r['event'],r['wallet']) for r in logs if ('shop' in r['event'] or 'aid' in r['event'])])
events=read('evidence/natural-build-window.json')['events'];r=events[-1]
print('R12:',r['round'],r['shots'],r['wallet'],r['inventory'],r['potionUnlocked'],'shop events',sum('shop' in e['action'] for e in events))
'@ | python -X utf8 -B -
```

```text
rows old/new keys missing/extra: 176 176 176 176 0 0
suite counts [('base', 96), ('counterplay', 16), ('runewords', 64)] groups 72 zero attack/hit/damage 0
unequal historical fields 0 unequal pair setup 0
base armored bounce 8 84 55 1 0
base armored cryo 8 91.35 77.26 1 0
base armored pierce 8 181.51 70.577 1 0
base boss bounce 8 84 0 0 0
base boss cryo 8 92.925 0 0 0
base boss pierce 8 138.6 0 0 0
base early bounce 8 84 84 6 0
base early cryo 8 87.57 84 6 0
base early pierce 8 92.092 84 6 0
base haste bounce 8 84 84 0 8
base haste cryo 8 92.925 92.925 0 8
base haste pierce 8 191.769 191.28 0.375 8
counterplay haste upgraded_cryo 8 390.609 300 3 0
counterplay haste upgraded_pierce 8 577.385 530.769 4 0
runewords armored word_focused 8 178.75 146.125 2.125 0
runewords armored word_kinetic 8 105 76 1 0
runewords boss word_focused 8 191.75 0 0 0
runewords boss word_kinetic 8 105 0 0 0
runewords early word_focused 8 165.75 84 6 0
runewords early word_kinetic 8 105 84 6 0
runewords haste word_focused 8 180.375 171.5 1 8
runewords haste word_kinetic 8 105 100 1 8
A2 shots 21 visits [(3, 'shop-enter', 1), (3, 'aid-received', 13), (3, 'shop-exit', 13), (4, 'shop-enter', 15), (4, 'shop-exit', 15), (8, 'shop-enter', 23)]
B3 shots 21 visits [(3, 'shop-enter', 6), (3, 'aid-received', 18), (3, 'shop-exit', 0), (4, 'shop-enter', 3), (4, 'shop-exit', 3)]
C3 shots 21 visits [(1, 'shop-enter', 12), (1, 'shop-exit', 12), (3, 'shop-enter', 13), (3, 'aid-received', 25), (3, 'shop-exit', 7), (4, 'shop-enter', 8), (4, 'shop-exit', 8), (8, 'shop-enter', 10), (8, 'shop-exit', 10)]
R12: 12 33 8 [{'id': 'rune_bounce_1', 'level': 1}, {'id': 'rune_bounce_1', 'level': 1}] False shop events 0
```

```powershell
$env:PYTHONIOENCODING='utf-8'
@'
from pathlib import Path
import json,collections
p=Path('.')
def rd(path): return json.loads((p/path).read_text(encoding='utf-8-sig'))
for suffix in ('negative','fixed'):
 for c in rd('frost/raw-chain-'+suffix+'.json')['relicChains']:
  print(suffix,c['rootType'],c['neighborType'],c['runKillCount'],[o['id'] for o in c['killed']],c['runeDrops'],len(c['bossDefeatedLog']),c['nextBossDueAtRound12'],c['clearCount'])
for device in ('desktop','touch'):
 for variant in ('edge','axis'):
  r=rd('evidence/'+device+'-'+variant+'.json')
  print(device,variant,len(r['actions']),r['firstImpact']['hpDamage'],r['afterShot']['roundDamage'],len(r['beforeFire']['ammo']),len(r['afterShot']['ammo']))
 for leg in ('cast','control'):
  r=rd('evidence/fixed-skill/frost-nova-'+device+'-'+leg+'.json');s=r['after']
  print(device,leg,s['skillPoints'],collections.Counter((n['hp'],n['temp']) for n in s['enemies']),s['magazine']==r['beforeCast']['magazine'])
 r=rd('evidence/final-potion/potion-'+device+'.json');s=r['afterRelease']
 print(device,'potion',len(r['feed3']['inventory']),r['sealed']['spell']['charges'],s['spell']['charges'],collections.Counter((n['hp'],n['temp']) for n in s['enemies']),s['magazine']==r['beforeRelease']['magazine'])
 for temp in (0,-60):
  vs=[]
  for leg in ('control','release'):
   r=rd('evidence/potion-'+device+'-turn-'+str(temp)+'-'+leg+'.json')
   vs.append(sum(t['actionExecuted'] for t in r['enemyTurn']))
  print(device,'next actions',temp,vs)
 r=rd('evidence/fixed-panel-save/transactions/potion-abort-'+device+'.json')
 print(device,'refund balances,entries',[(r[k]['live']['runFragments'],len(r[k]['live']['potionRecipeHistory'])) for k in ('readyDraft','aborted','abortResumed','noReplayedRefund')])
 for case in ('add','remove','auto'):
  r=rd('evidence/fixed-save-v2/'+case+'-'+device+'.json')
  print(device,case,'same grid/inventory after reload',all(r['inMemory'][k]==r['resumed'][k] for k in ('grid','inventory')))
for item in rd('final-checks/summary.json'):
 log=(p/'final-checks'/item['log']).read_text(encoding='utf-8-sig')
 print(item['log'],item['exit'],[l for l in log.splitlines() if l.startswith(('Result:', 'ℹ pass ','ℹ fail ','Frost nova kill settlement'))])
'@ | python -X utf8 -B -
```

```text
negative frost_nova normal 1 ['victim'] 1 0 False 1
negative frost_nova boss 1 ['victim'] 1 0 False 0
negative projectile boss 1 ['victim'] 1 0 False 0
fixed frost_nova normal 2 ['victim', 'neighbor'] 2 0 False 1
fixed frost_nova boss 3 ['victim', 'neighbor', 'far'] 5 1 True 1
fixed projectile boss 3 ['victim', 'neighbor', 'far'] 5 1 True 1
desktop edge 10 13 52 3 2
desktop axis 13 18 18 3 2
desktop cast 0 Counter({(96.1, -60): 10}) True
desktop control 2 Counter({(100, 0): 10}) True
desktop potion 0 3 2 Counter({(97.6, -40): 10}) True
desktop next actions 0 [10, 10]
desktop next actions -60 [7, 0]
desktop refund balances,entries [(24, 0), (32, 1), (32, 1), (32, 1)]
desktop add same grid/inventory after reload True
desktop remove same grid/inventory after reload True
desktop auto same grid/inventory after reload True
touch edge 11 13 52 3 2
touch axis 14 18 18 3 2
touch cast 0 Counter({(96.1, -60): 10}) True
touch control 2 Counter({(100, 0): 10}) True
touch potion 0 3 2 Counter({(97.6, -40): 10}) True
touch next actions 0 [10, 10]
touch next actions -60 [7, 0]
touch refund balances,entries [(24, 0), (32, 1), (32, 1), (32, 1)]
touch add same grid/inventory after reload True
touch remove same grid/inventory after reload True
touch auto same grid/inventory after reload True
final-1.log 0 ['Result: 69 passed, 0 failed']
final-2.log 0 ['ℹ pass 11', 'ℹ fail 0']
final-3.log 0 ['Result: 77/77 passed']
final-4.log 0 ['Frost nova kill settlement passed 4 direct/area controls and 5 chain/cleanup checks.']
final-5.log 0 []
```

### 最终候选的差量复算

以四入口乘取消/确认为闭集，即八种；另有双包保护一条。各自修前记录与 v3 业务结果逐项回读，均有相应文件，0个未命中。下表输出列依次为业务断言全部成立、实际询问次数、结束阶段、当前弹仓、草稿材料数、余额、已存历史条数、内存队列、已存队列、页面错误数。代表性反例是「存好并继续」负腿中两个操作都无页面脚本错误，采集 completed 也为 true，却发生双询问、内存入队而存档没有。由可见画面、原生确认及本地存档记录共同判业务结果。

九条最终浏览器记录来自正式 GPU 路径的同一 GeForce RTX 4070/D3D11 环境。源文件逐项比对时，和停写后的版本只有 `src/game_system.js:2464` 一处差异。测试时使用可选调用；交付时恢复了项目静态契约识别的 typeof 函数检查和普通调用。在该处理函数存在的真实路径，两种写法都调用同一个方法一次并保留返回值；在缺少方法的回退路径，未认领时继续沿用通用横幅。内存反向替换这唯一一处后恰好重得 GPU 原始字节及哈希。此局部差量由最终代码的真实保存/重载、生命周期及原阶段契约共同覆盖，足以接收；GPU、集成与业务接受各自按取证对象报告。以下命令只读取备料及最终源码，未新跑样本。

```powershell
$env:PYTHONIOENCODING='utf-8'
@'
from pathlib import Path
from itertools import product
import json, hashlib
P=Path('evidence'); L=lambda f:json.loads(f.read_text(encoding='utf-8-sig'))
kinds=['workshop','chaos','store','chaosPack']; choices=['cancel','accept']
before={'workshop':'transition-before','chaos':'transition-before','store':'transition-store-before','chaosPack':'transition-chaosPack-before'}
sets=[('before',[(P/before[k]/f'{k}-{d}.json') for k,d in product(kinds,choices)]),('final',[(P/'transition-final-all'/f'{k}-{d}.json') for k,d in product(kinds,choices)]),('two-packs',[P/'transition-final-two-packs/chaosPack-accept.json'])]
for batch,files in sets:
 print(batch,'missing',[str(f) for f in files if not f.is_file()])
 for f in files:
  d=L(f); a=d['after']; s=a['saved']; q=lambda v:[(i['id'],i['count']) for i in v.get('pendingPacks',[])]
  if batch!='before':
   bad=[]
   for name,h in d['overlay'].items():
    data=Path('recovery/overlay',name).read_bytes()
    if hashlib.sha256(data).hexdigest()==h: continue
    assert name=='src/game_system.js',name
    today=b"typeof this.workshop_handleSafeBoundary === 'function'\n                ? this.workshop_handleSafeBoundary() : false"
    assert data.count(today)==1 and hashlib.sha256(data.replace(today,b'this.workshop_handleSafeBoundary?.()')).hexdigest()==h
    bad.append(name)
   assert bad==['src/game_system.js'],bad
  print(f.stem, all(d['checks'].values()),len(d['dialogs']),a['phase'],a['liveAmmo'],len(a['draft']['consumed']),a['wallet'],len(s['history']),q(a),q(s),len(d['errors']))
for name in ('transition-store-before','transition-chaosPack-before','transition-final-all','transition-final-two-packs'):
 g=L(P/name/'gpu.json');print(name,g['chrome'],g['renderer'],g['canvas2d'],g['compositing'],g['rasterization'],g['webgl'])
'@ | python -X utf8 -B -
```

```text
before missing []
workshop-cancel False 1 gathering [7, 8, 9] 3 24 0 [] [] 0
workshop-accept False 1 gathering [7, 8, 9] 3 24 0 [] [] 0
chaos-cancel True 1 selection [] 3 24 0 [] [] 0
chaos-accept True 1 combat [12, 13, 14] 0 32 1 [] [] 0
store-cancel False 2 gathering [12, 13, 14] 3 24 0 [('transition-fixture', 1)] [] 0
store-accept False 2 gathering [12, 13, 14] 3 24 0 [('transition-fixture', 1)] [] 0
chaosPack-cancel False 1 meta [1, 1, 1] 3 24 0 [] [('transition-fixture', 0)] 0
chaosPack-accept True 1 combat [1, 1, 1] 0 32 1 [] [] 0
final missing []
workshop-cancel True 1 gathering [7, 8, 9] 3 24 0 [] [] 0
workshop-accept True 1 combat [7, 8, 9] 0 32 1 [] [] 0
chaos-cancel True 1 selection [] 3 24 0 [] [] 0
chaos-accept True 1 combat [12, 13, 14] 0 32 1 [] [] 0
store-cancel True 1 gathering [] 3 24 0 [] [] 0
store-accept True 1 combat [12, 13, 14] 0 32 1 [('transition-fixture', 1)] [('transition-fixture', 1)] 0
chaosPack-cancel True 1 meta [] 3 24 0 [('transition-fixture', 0)] [('transition-fixture', 0)] 0
chaosPack-accept True 1 combat [1, 1, 1] 0 32 1 [] [] 0
two-packs missing []
chaosPack-accept True 1 combat [1, 1, 1] 0 32 1 [('next-transition-fixture', 0)] [('next-transition-fixture', 0)] 0
transition-store-before 159.0.8154.33 ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 (0x00002786) Direct3D11 vs_5_0 ps_5_0, D3D11) enabled enabled enabled enabled
transition-chaosPack-before 159.0.8154.33 ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 (0x00002786) Direct3D11 vs_5_0 ps_5_0, D3D11) enabled enabled enabled enabled
transition-final-all 159.0.8154.33 ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 (0x00002786) Direct3D11 vs_5_0 ps_5_0, D3D11) enabled enabled enabled enabled
transition-final-two-packs 159.0.8154.33 ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 (0x00002786) Direct3D11 vs_5_0 ps_5_0, D3D11) enabled enabled enabled enabled
```

最终 Node 记录位于 `final-checks/post-gpu-phase-contract/`。阶段静态套件经独立核对的31个源与测试输入逐字节一致，保存和生命周期直接使用 overlay。生命/弹药/草稿的终态另有上述真实浏览器数据。

```powershell
$env:PYTHONIOENCODING='utf-8'
@'
from pathlib import Path
import hashlib,json
root=Path('final-checks/post-gpu-phase-contract')
m=json.loads((root/'manifest.json').read_text(encoding='utf-8-sig'))
overlay=Path('recovery/overlay')
mirror=Path(m['checks'][0]['where'])
names=m['phaseMirrorIdenticalInputs']
print('listed',len(names),'distinct',len(set(names)),'mismatches',[n for n in names if (mirror/n).read_bytes()!=(overlay/n).read_bytes()])
for c in m['checks']:
 s=(root/(c['label']+'.stdout.log')).read_text(encoding='utf-8-sig')
 print(c['label'],c['exit'],[ln.strip() for ln in s.splitlines() if ln.strip().startswith('Result:')])
raw=(overlay/'src/game_system.js').read_bytes()
v=raw.replace(b"typeof this.workshop_handleSafeBoundary === 'function'\n                ? this.workshop_handleSafeBoundary() : false",b'this.workshop_handleSafeBoundary?.()')
print('final',len(raw),hashlib.sha256(raw).hexdigest(),'GPU',len(v),hashlib.sha256(v).hexdigest())
'@ | python -X utf8 -B -
```

```text
listed 31 distinct 31 mismatches []
phase-contracts 0 ['Result: 175/175 passed']
save-persistence 0 ['Result: 93 passed, 0 failed']
run-lifecycle 0 ['Result: 113/113 passed']
final 258958 cd2826816af4aacf457fa34d876d4836f38cfcbfc8a599f8af6a6143831caa62 GPU 258879 b2232c4fc666cd4ed37aed838be79ca84f99ccc4bdff77bc0308e99d7375f176
```

## 未声称

本判决只涉及本线本地候选。首领成熟配方击杀时间、完整自然成型率、全局难度调整、用户业务接受及生产状态均在此次判决范围之外。没有对未改研磨来料频率或战斗治疗提示提出改动。

## 未验证

三档实体手机帧率、真人初见理解、跨浏览器存储故障强事务及全量 WCAG 未测。共享主工作树合并、集成复验和用户业务接受由主控另行记录。本评审仅核已有材料，未启动新游戏、测试批次或服务，唯一写入文件为本报告。
