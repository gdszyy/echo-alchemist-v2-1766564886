# M0.B 刻录事务与熔炉信号修复交付报告

本轮要求同一批 10 晶萃至多入账 10 印记，熔炉 B 类天赋在 0% 信号时不给额外收益。保留暂停、冷渣和标准局结转。

依据 [总实施路线 M0.B](../../02_UNIFIED_IMPLEMENTATION_ROADMAP.md#m0b)、[冲突裁定 §三](../../01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md) 和 [玩法、经济与运行时对齐审计](../../tracks/03_gameplay_economy_runtime_alignment.md)。

## 交付结果

**两项 M0.B 修复已落地。三条主门禁通过，七条规定命令共通过五条。** WP-4 旧夹具和工坊既有教程断言仍未通过。原始退出码与定位见下文。

| 验收 | 修复前 | 修复后 |
| --- | --- | --- |
| 10 晶萃存盘、刻录、恢复旧盘、两个入口争用 | 恢复出 10 晶萃，第二次又入账 10，余额 20 | 恢复出 0 晶萃，重放入账 0，余额 10 |
| 写入失败、中断、重试、购尽余额后恢复旧盘 | 原有门禁未覆盖完整事务 | 拒写后口袋仍为 10。已提交但中断时只恢复原收据。买光后余额仍为 0，首刻收据不变 |
| 熔炉满级 B 类在 0% / 100% 信号 | 0% 仍多 2 珠、2 伤害和 1 SP | 0% 磁偏折、克隆、暴击增伤、SP 全为 0。100% 分别为 0.08、2、2、1。断网四枚零槽珠仍回捞 1 枚 |
| 暂停及局末结转 | 原有暂停恢复与模式分支存在 | 暂停正常。标准局 19 碎片结转使余额 9 → 28。战役碎片、精华的旧账户结转均为 0 |

## 修复方案

1. 刻录时读取最新账户，检查当前世界、坐标、有效载体与声称的转换通道。一次 `localStorage` 写入同时保存到账金额、首刻收据、同局累计晶萃扣款及本次余额。收据由局 ID 和单调累计扣款标识。提交成功后才更新内存口袋。写入结果不明时读回收据确认，旧请求返原收据 ID 与 0 增量。购买和跨世结算从持久账户读取，避免在同一会话中用旧账户缓存覆盖收据。
2. 行军存档保存已应用的扣款游标。恢复时按同局收据扣掉旧快照尚未应用的部分，不改安全暂停点，也不从快照恢复局外余额。快照早于部分已消费拾取时，差额在该局恢复进度时先抵扣后来重放的晶萃。无游标的旧快照从零对账。修复前没有留下收据的历史交易不能从旧余额反推。
3. 工坊和聚落点击使用同一刻录函数，提交时重验位置和局身份，用展示时的收据版本拒绝已处理请求。支持 Web Locks 的同源浏览器用同一个账户锁串行执行这两个点击入口。本次用模拟锁验证了两个真实控制器的接线和冲突行为，未开真实浏览器跨标签验收。同步购买与跨世结算不属于两处点击的锁域，未认定跨页面所有账户写入均为串行。
4. 拆珠时取实时克隆值，倾台物理步进时取实时磁偏折，结算时取实时暴击伤害和 SP。战役整颗、整伤及整点 SP 均向下截断，基础珠与冷渣回捞保留。同一盘面在 0%、19%、20%、50%、100%、145% 和再次归零时逐次实测。标准局沿用原天赋数值和局末结转。
5. 验收范围为 Node、模拟 DOM 和真实游戏模块。未改绘制、混合模式或质量档位。磁偏折只在有倾角的物理步读取一个天赋，沿用现有高、中、低档渲染预算，未进行 GPU 或移动端发版验收。

独立复核使用两个模块实例和模拟共享锁，在第一笔写入期间发出第二笔请求，实测首次入账 10、第二次入账 0 并返回 `already_recorded`、最终余额 10。另将断网克隆临时改回 2 做内存反证，WP-5B 报错并退出 1。两次探针均未改磁盘文件。

## changed_files

| 文件与精确锚点 | 本次改动 |
| --- | --- |
| [campaign_meta_economy.js:60](../../../../../src/campaign/campaign_meta_economy.js#L60)、[80](../../../../../src/campaign/campaign_meta_economy.js#L80)、[129](../../../../../src/campaign/campaign_meta_economy.js#L129)、[155](../../../../../src/campaign/campaign_meta_economy.js#L155)、[218](../../../../../src/campaign/campaign_meta_economy.js#L218) | 载体核验、原子收据、恢复对账、失败确认和购买读最新账户 |
| [world_march_runtime.js:356](../../../../../src/campaign/world_march_runtime.js#L356)、[380](../../../../../src/campaign/world_march_runtime.js#L380)、[409](../../../../../src/campaign/world_march_runtime.js#L409) | 检查点写入及恢复扣款游标，清理旧运行时 |
| [workshop_hall_ui.js:2562](../../../../../src/ui/workshop_hall_ui.js#L2562)、[2842](../../../../../src/ui/workshop_hall_ui.js#L2842) | 展示可刻额、验证当前工坊中继，以展示版本提交 |
| [settlement_town_controller.js:88](../../../../../src/ui/settlement_town_controller.js#L88)、[246](../../../../../src/ui/settlement_town_controller.js#L246) | 聚落接相同的账户锁、校验与收据，更新回执 |
| [campaign_meta_talents.js:89](../../../../../src/campaign/campaign_meta_talents.js#L89)、[95](../../../../../src/campaign/campaign_meta_talents.js#L95) | 共用有效值计算，按事件读取单项 B 类天赋 |
| [plinko_fusion.js:661](../../../../../src/plinko_fusion.js#L661)、[835](../../../../../src/plinko_fusion.js#L835)、[1041](../../../../../src/plinko_fusion.js#L1041)、[1051](../../../../../src/plinko_fusion.js#L1051)、[1959](../../../../../src/plinko_fusion.js#L1959) | 熔炉拆珠、倾台与结算只兑现实时 B 类数值 |
| [validate_campaign_wp2_economy.mjs:206](../../../../../tests/validate_campaign_wp2_economy.mjs#L206)、[357](../../../../../tests/validate_campaign_wp2_economy.mjs#L357) | 真实载体、写前失败、写后中断、首刻耗尽及标准／战役结转 |
| [validate_campaign_wp5a_runtime.mjs:341](../../../../../tests/validate_campaign_wp5a_runtime.mjs#L341) | 实际暂停、两个点击入口、重复恢复、已花印记和重放拾取 |
| [validate_campaign_wp5b_live_scaling.mjs:469](../../../../../tests/validate_campaign_wp5b_live_scaling.mjs#L469) | 同盘动态信号、真实弹珠横向速度、产物伤害、入账 SP 及冷渣 |
| [m0b_delivery_report.md](./m0b_delivery_report.md) | 原始证据、变更和验收记录 |

## commands_run

| 命令 | 退出码 | 实测 |
| --- | --- | --- |
| `node tests/validate_campaign_wp2_economy.mjs` | 0 | 经济四组通过，新增故障、首刻回放与两模式结转均通过 |
| `node tests/validate_campaign_wp5a_runtime.mjs` | 0 | 暂停、两入口竞发、旧盘重进、购尽余额及后续拾取对账通过 |
| `node tests/validate_campaign_wp5b_live_scaling.mjs` | 0 | 10/10 组，包括 0% 与 100% 熔炉实值 |
| `node tests/validate_campaign_wp3_march_friction.mjs` | 0 | AC-7 至 AC-9 通过 |
| `node tests/validate_campaign_wp4_disclosure_narrative.mjs` | 1 | [旧夹具第 189 行](../../../../../tests/validate_campaign_wp4_disclosure_narrative.mjs#L189) 向无世界会话、无中继 ID 的对象注入。换用真实载体的内存对照退出 0，磁盘原脚本未改 |
| `node tests/validate_campaign_wp5c_ui_controllers.mjs` | 0 | 地图、聚落、中继、跨世及 HUD 控制器通过 |
| `node tests/validate_workshop_flow.mjs` | 1 | [第 344 行](../../../../../tests/validate_workshop_flow.mjs#L344) 的教程边界断言失败。在 `6e967b7` 提交内容的只读对照中同样失败 |

### 未通过项

- WP-4 首世文案探针通过，原脚本在无载体的旧账本夹具处停止。在内存中仅补实际完好塔、所在地和 UID 后，同一脚本的 AC-10、AC-11 均退出 0。该对照不是原命令转绿。落盘修正需更新不在白名单的 WP-4 测试夹具。
- 工坊教程断言在 HEAD 与当前树均失败。现行 `workshopAllowsRegrind` 允许教程中使用研磨，持有旧弹时 `workshop_handleSafeBoundary` 不强制开启选择。原断言要求相反，且测试与这两个函数均不在本次白名单。仍需由工坊维护方对齐教程合同和测试。 [工坊边界](../../../../../src/ui/workshop_hud.js#L402) · [教程研磨判据](../../../../../src/workshop_regrind.js#L181)

Git 工作树保留本轮白名单内改动及既有其他批次改动。未执行任何 Git 写操作、未清理 `scratch/`，也未启动开发服务。索引、其他规范、TODO 和流程洞察不在本次写入白名单。目标路径 `git diff --check` 通过。全树差异检查仍报告两个已有战役设计文档的行尾空白，保持原样。


## 修复前基线与失败证据

以下 5 条命令均在修改 `src/` 前实际执行。三个原有门禁均退出 0。两条探针分别调用实际行军检查点与经济入口、实际熔炉拆珠与结算入口，使用内存测试数据，均在目标断言退出 1。

### 原 WP-2 经济门禁

命令（退出码 0）

```powershell
node tests/validate_campaign_wp2_economy.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS AC-3: merge, L1/L2 and true-death balances
PASS AC-4: 40 cap, fidelity, outer relays, purchase isolation and storage failure
PASS AC-5: 25 talents and all signal thresholds
PASS AC-6: real WP-1 death evolution, five steps, persistence and replay
ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).
(node:40460) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

### 原 WP-5A 运行时门禁

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5a_runtime.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次
[RunSave] 局内存档已清除
[RunSave] 回合 1 存档成功
[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界
[RunSave] 局内存档已清除
[RunSave] 局内存档已清除
[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 局内存档已清除
[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军
(node:38540) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

### 原 WP-5B 实时缩放门禁

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5b_live_scaling.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS campaign same-instance recipe, actual hits, SP, laser, A1 and A2 scaling
PASS campaign elemental temperature uses live pyro and cryo efficiency
PASS signal changes update active and restored combo thresholds without stacking
PASS first-hit charge reads signal at the actual hit, including a shot fired at zero signal
PASS standard mode never reads campaign effects or changes CONFIG
PASS campaign skill-point grant entry retains the dynamic capacity
PASS campaign perfect-clear reward retains the dynamic capacity
PASS campaign round-start grant retains the dynamic capacity
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 成功恢复回合 2 的存档
PASS A2 defense slows the actual first-wave enemy advance
PASS WP-5B AC-14: 9/9 live-scaling groups
(node:30364) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

### 反例 A：旧检查点重复刻录

命令（退出码 1）

```powershell
@'
import assert from 'node:assert/strict';
import { CAMPAIGN_META_STORAGE_KEY, injectVolatileExtractToImprints } from './src/campaign/campaign_meta_economy.js';
import { initializeCampaignMarchRuntime, saveCampaignMarchCheckpoint, restoreCampaignMarchCheckpoint } from './src/campaign/world_march_runtime.js';
import { createCampaignWorldSession } from './src/world_sim/campaign/campaign_world_session.js';

const store = new Map();
globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
const makeGame = () => ({ campaignMode: 'campaign_100f', _runId: 'm0b-regression-fixture', round: 1, enemies: [], crystalTerrains: [] });
const game = makeGame();
const world = createCampaignWorldSession({ seed: 'm0b-red-a' });
const relay = world.facilities.find(f => f.facilityId === 'fac_relay_tower' && f.status === 'intact_base');
world.playerCoord = { ...relay.coord };
initializeCampaignMarchRuntime(game, { session: world, autoRoute: false });
game.runVolatileAlphaExtract = 10;
const checkpoint = JSON.stringify(saveCampaignMarchCheckpoint(game));
const record = instance => injectVolatileExtractToImprints(instance, 10, 'intact_relay', { relayId: relay.uid });
const first = record(game);
assert.equal(first.imprints, 10);
const resumed = makeGame();
restoreCampaignMarchCheckpoint(resumed, JSON.parse(checkpoint));
const restoredExtract = resumed.runVolatileAlphaExtract;
const replay = record(resumed);
const currency = JSON.parse(store.get(CAMPAIGN_META_STORAGE_KEY)).metaPhaseImprints;
console.log(JSON.stringify({ checkpointExtract: JSON.parse(checkpoint).volatileAlphaExtract, first: first.imprints, restoredExtract, replay: replay.imprints ?? 0, currency }));
assert.equal(currency, 10, 'the same saved extract must never be credited twice');
'@ | node --input-type=module -
```

原始输出

```text
(node:30224) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
{"checkpointExtract":10,"first":10,"restoredExtract":10,"replay":10,"currency":20}
node:internal/modules/run_main:107
    triggerUncaughtException(
    ^

AssertionError [ERR_ASSERTION]: the same saved extract must never be credited twice

20 !== 10

    at file:///D:/_project/echo-alchemist-v2-1766564886/[eval1]:25:8
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5) {
  generatedMessage: false,
  code: 'ERR_ASSERTION',
  actual: 20,
  expected: 10,
  operator: 'strictEqual',
  diff: 'simple'
}

Node.js v26.2.0
```

### 反例 B：0% 信号仍产生额外收益

命令（退出码 1）

```powershell
@'
import assert from 'node:assert/strict';
import { readPlinkoTalents, buildPlinkoBoardConfig, dissolveDonorToMarbles, finalizePlinkoFusion } from './src/plinko_fusion.js';

const game = {
    campaignMode: 'campaign_100f',
    campaignWorldSession: { alphaNetworkTelemetry: { alphaRatio: 0, alphaNetworkFactor: 0 } },
    campaignMeta: { ownedLevels: { plinko_magnet_bias: 2, plinko_essence_clone: 2, plinko_crit_overload: 2 } },
};
const talents = readPlinkoTalents(game);
const board = buildPlinkoBoardConfig(talents, 7, () => 0.9);
const donorRecipe = { damage: 1, pyro: 1, scatter: 1 };
const marbles = dissolveDonorToMarbles(donorRecipe, board.talents);
const result = finalizePlinkoFusion({
    primaryRecipe: { damage: 1 }, donorRecipe, board, marbles,
    drops: [{ ...marbles[0], bucket: 0, multiplier: 2, gain: 2 }],
});
const measured = {
    factor: board.alphaFactor, magnet: board.magnetMaxBias, cloned: marbles.filter(m => m.cloned).length,
    critBonusDamage: result.critBonusDamage, critBonusSp: result.critBonusSp,
};
console.log(JSON.stringify(measured));
assert.deepEqual(measured, { factor: 0, magnet: 0, cloned: 0, critBonusDamage: 0, critBonusSp: 0 });
'@ | node --input-type=module -
```

原始输出

```text
(node:70880) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/plinko_fusion.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
{"factor":0,"magnet":0,"cloned":2,"critBonusDamage":2,"critBonusSp":1}
node:internal/modules/run_main:107
    triggerUncaughtException(
    ^

AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
+ actual - expected

  {
+   cloned: 2,
+   critBonusDamage: 2,
+   critBonusSp: 1,
-   cloned: 0,
-   critBonusDamage: 0,
-   critBonusSp: 0,
    factor: 0,
    magnet: 0
  }

    at file:///D:/_project/echo-alchemist-v2-1766564886/[eval1]:22:8
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5) {
  generatedMessage: true,
  code: 'ERR_ASSERTION',
  actual: {
    factor: 0,
    magnet: 0,
    cloned: 2,
    critBonusDamage: 2,
    critBonusSp: 1
  },
  expected: {
    factor: 0,
    magnet: 0,
    cloned: 0,
    critBonusDamage: 0,
    critBonusSp: 0
  },
  operator: 'deepStrictEqual',
  diff: 'simple'
}

Node.js v26.2.0
```

## 修复后实测原始输出

### 同命令重放反例 A

命令（退出码 0）

```powershell
@'
import assert from 'node:assert/strict';
import { CAMPAIGN_META_STORAGE_KEY, injectVolatileExtractToImprints } from './src/campaign/campaign_meta_economy.js';
import { initializeCampaignMarchRuntime, saveCampaignMarchCheckpoint, restoreCampaignMarchCheckpoint } from './src/campaign/world_march_runtime.js';
import { createCampaignWorldSession } from './src/world_sim/campaign/campaign_world_session.js';

const store = new Map();
globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
const makeGame = () => ({ campaignMode: 'campaign_100f', _runId: 'm0b-regression-fixture', round: 1, enemies: [], crystalTerrains: [] });
const game = makeGame();
const world = createCampaignWorldSession({ seed: 'm0b-red-a' });
const relay = world.facilities.find(f => f.facilityId === 'fac_relay_tower' && f.status === 'intact_base');
world.playerCoord = { ...relay.coord };
initializeCampaignMarchRuntime(game, { session: world, autoRoute: false });
game.runVolatileAlphaExtract = 10;
const checkpoint = JSON.stringify(saveCampaignMarchCheckpoint(game));
const record = instance => injectVolatileExtractToImprints(instance, 10, 'intact_relay', { relayId: relay.uid });
const first = record(game);
assert.equal(first.imprints, 10);
const resumed = makeGame();
restoreCampaignMarchCheckpoint(resumed, JSON.parse(checkpoint));
const restoredExtract = resumed.runVolatileAlphaExtract;
const replay = record(resumed);
const currency = JSON.parse(store.get(CAMPAIGN_META_STORAGE_KEY)).metaPhaseImprints;
console.log(JSON.stringify({ checkpointExtract: JSON.parse(checkpoint).volatileAlphaExtract, first: first.imprints, restoredExtract, replay: replay.imprints ?? 0, currency }));
assert.equal(currency, 10, 'the same saved extract must never be credited twice');
'@ | node --input-type=module -
```

原始输出

```text
(node:61224) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
{"checkpointExtract":10,"first":10,"restoredExtract":0,"replay":0,"currency":10}
(node:61224) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

### 同命令重放反例 B

命令（退出码 0）

```powershell
@'
import assert from 'node:assert/strict';
import { readPlinkoTalents, buildPlinkoBoardConfig, dissolveDonorToMarbles, finalizePlinkoFusion } from './src/plinko_fusion.js';

const game = {
    campaignMode: 'campaign_100f',
    campaignWorldSession: { alphaNetworkTelemetry: { alphaRatio: 0, alphaNetworkFactor: 0 } },
    campaignMeta: { ownedLevels: { plinko_magnet_bias: 2, plinko_essence_clone: 2, plinko_crit_overload: 2 } },
};
const talents = readPlinkoTalents(game);
const board = buildPlinkoBoardConfig(talents, 7, () => 0.9);
const donorRecipe = { damage: 1, pyro: 1, scatter: 1 };
const marbles = dissolveDonorToMarbles(donorRecipe, board.talents);
const result = finalizePlinkoFusion({
    primaryRecipe: { damage: 1 }, donorRecipe, board, marbles,
    drops: [{ ...marbles[0], bucket: 0, multiplier: 2, gain: 2 }],
});
const measured = {
    factor: board.alphaFactor, magnet: board.magnetMaxBias, cloned: marbles.filter(m => m.cloned).length,
    critBonusDamage: result.critBonusDamage, critBonusSp: result.critBonusSp,
};
console.log(JSON.stringify(measured));
assert.deepEqual(measured, { factor: 0, magnet: 0, cloned: 0, critBonusDamage: 0, critBonusSp: 0 });
'@ | node --input-type=module -
```

原始输出

```text
(node:56368) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/plinko_fusion.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
{"factor":0,"magnet":0,"cloned":0,"critBonusDamage":0,"critBonusSp":0}
(node:56368) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

### WP-2 经济

命令（退出码 0）

```powershell
node tests/validate_campaign_wp2_economy.mjs
```

原始输出

```text
(node:48844) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/cell.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS M0.B economy: invalid carriers rejected, rejected write left 10 intact, post-write interruption recovered one receipt, spend-to-zero replay added 0
PASS M0.B interrupted live update: committed balance 10, same-instance retry credited 0
PASS M0.B settlement: standard balance 9 → 28 (+19); campaign legacy fragment and essence credits 0
PASS AC-3: merge, L1/L2 and true-death balances
PASS AC-4: 40 cap, fidelity, outer relays, purchase isolation and storage failure
PASS AC-5: 25 talents and all signal thresholds
PASS AC-6: real WP-1 death evolution, five steps, persistence and replay
ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).
```

### WP-5A 运行时

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5a_runtime.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次
[RunSave] 局内存档已清除
[RunSave] 回合 1 存档成功
[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界
[RunSave] 局内存档已清除
[RunSave] 局内存档已清除
[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 局内存档已清除
[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS M0.B pause and relay race: saved 10, first credit 10, old slot restored 0, both replay entries added 0, balance 10
[RunSave] 成功恢复回合 1 的存档
PASS M0.B spent balance and old pause slot: balance stays 0 and the first-carve receipt is unchanged
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS M0.B debit catch-up: 15 replayed extract absorbed once, 7 fresh extract survives a new pause and resume
(node:13172) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

### WP-5B 实时缩放

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5b_live_scaling.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS campaign same-instance recipe, actual hits, SP, laser, A1 and A2 scaling
PASS campaign elemental temperature uses live pyro and cryo efficiency
PASS signal changes update active and restored combo thresholds without stacking
PASS first-hit charge reads signal at the actual hit, including a shot fired at zero signal
PASS standard mode never reads campaign effects or changes CONFIG
PASS campaign skill-point grant entry retains the dynamic capacity
PASS campaign perfect-clear reward retains the dynamic capacity
PASS campaign round-start grant retains the dynamic capacity
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 成功恢复回合 2 的存档
PASS A2 defense slows the actual first-wave enemy advance
  0%: magnet 0, clones 0, damage 0, SP 0, cold slag rescues 1; 100%: magnet 0.08, clones 2, damage 2, SP 1
PASS M0.B furnace split, magnet and finalization follow event-time signal
PASS WP-5B AC-14: 10/10 live-scaling groups
(node:60492) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

### WP-3 行军磨合

命令（退出码 0）

```powershell
node tests/validate_campaign_wp3_march_friction.mjs
```

原始输出

```text
(node:78888) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/damage_calc.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-7 · 战役敌血、零印币冲量、设施锁定和中继状态
PASS AC-8 · 旧券停发、冷压稳定剂、物理回捞、Fever 与专精保阶
PASS WP-3 · 标准局与百层战役的非独立熔炉可在替换页提交
PASS AC-9 · 安全收锤、主动确认超锻、零容错碎裂警示
[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过
(node:78888) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

### WP-4 披露与叙事

命令（退出码 1）

```powershell
node tests/validate_campaign_wp4_disclosure_narrative.mjs
```

原始输出

```text
(node:28416) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/data/narrative_fragments.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS Probe C: 115 entries in each first-life state, zero forbidden terms, 11 narrative details checked per state
node:internal/modules/run_main:107
    triggerUncaughtException(
    ^

AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

undefined !== 25

    at file:///D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp4_disclosure_narrative.mjs:189:8
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5) {
  generatedMessage: true,
  code: 'ERR_ASSERTION',
  actual: undefined,
  expected: 25,
  operator: 'strictEqual',
  diff: 'simple'
}

Node.js v26.2.0
```

### WP-5C 控制器

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5c_ui_controllers.mjs
```

原始输出

```text
(node:74512) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/campaign_world_session.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction
PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click
PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening
PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration
(node:74512) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

### 工坊流程

命令（退出码 1）

```powershell
node tests/validate_workshop_flow.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
node:internal/modules/run_main:107
    triggerUncaughtException(
    ^

AssertionError [ERR_ASSERTION]: guided runs can still open the boundary choice
    at check (file:///D:/_project/echo-alchemist-v2-1766564886/tests/validate_workshop_flow.mjs:181:12)
    at file:///D:/_project/echo-alchemist-v2-1766564886/tests/validate_workshop_flow.mjs:344:5 {
  generatedMessage: false,
  code: 'ERR_ASSERTION',
  actual: false,
  expected: true,
  operator: '==',
  diff: 'simple'
}

Node.js v26.2.0
```

### WP-4 真实载体内存对照

命令（退出码 0）

```powershell
@'
import { registerHooks } from 'node:module';

registerHooks({
    load(url, context, nextLoad) {
        const result = nextLoad(url, context);
        if (!url.endsWith('/tests/validate_campaign_wp4_disclosure_narrative.mjs')) return result;
        const before = "assert.equal(injectVolatileExtractToImprints(menu, 25, 'intact_relay').imprints, 25);";
        const source = Buffer.from(result.source).toString('utf8');
        if (!source.includes(before)) throw new Error('WP-4 fixture anchor not found');
        const withWorld = [
            "const { createCampaignWorldSession } = await import('../src/world_sim/campaign/campaign_world_session.js');",
            "menu.campaignWorldSession = createCampaignWorldSession({ seed: 'm0b-wp4-carrier-fixture' });",
            "const relay = menu.campaignWorldSession.facilities.find(f => f.facilityId === 'fac_relay_tower'",
            "    && f.status === 'intact_base' && !['Y0-RELAY-11', 'Y0-RELAY-12'].includes(f.uid));",
            "menu.campaignWorldSession.playerCoord = { ...relay.coord };",
            "assert.equal(injectVolatileExtractToImprints(menu, 25, 'intact_relay', { relayId: relay.uid }).imprints, 25);",
        ].join('\n');
        return { ...result, source: source.replace(before, withWorld) };
    },
});
await import('./tests/validate_campaign_wp4_disclosure_narrative.mjs');
'@ | node --input-type=module -
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS Probe C: 115 entries in each first-life state, zero forbidden terms, 11 narrative details checked per state
PASS AC-10: four gate states, both awakening paths, first-life copy, legacy modes and gated UI
PASS AC-11: 23% -> 19%, three dormant cells, A2 at 50%, full grid unchanged
(node:41828) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/data/narrative_fragments.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:41828) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

### 工坊流程 HEAD 只读对照

命令（退出码 1）

```powershell
@'
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const git = (args, options) => execFileSync('git', ['--no-optional-locks', ...args], options);
const names = git(['ls-tree', '-r', '--name-only', 'HEAD', 'src', 'tests'], { encoding: 'utf8' })
    .trim().split(/\r?\n/).filter(name => /\.[cm]?js$/.test(name));
const objects = git(['cat-file', '--batch'], {
    input: names.map(name => 'HEAD:' + name).join('\n') + '\n',
    maxBuffer: 32 * 1024 * 1024,
});
const baseline = new Map();
let offset = 0;
for (const name of names) {
    const tail = objects.indexOf(10, offset);
    const length = Number(objects.subarray(offset, tail).toString().split(' ')[2]);
    if (!Number.isSafeInteger(length)) throw new Error('Missing baseline blob: ' + name);
    offset = tail + 1;
    baseline.set(name, objects.subarray(offset, offset + length).toString('utf8'));
    offset += length + 1;
}
registerHooks({
    load(url, context, nextLoad) {
        const key = url.startsWith('file:') ? relative(process.cwd(), fileURLToPath(url)).split(sep).join('/') : '';
        return baseline.has(key) ? { format: 'module', source: baseline.get(key), shortCircuit: true } : nextLoad(url, context);
    },
});
console.log('Loaded baseline JavaScript from', git(['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(), 'without checking out files');
await import('./tests/validate_workshop_flow.mjs');
'@ | node --input-type=module -
```

原始输出

```text
Loaded baseline JavaScript from 6e967b7 without checking out files
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
node:internal/modules/run_main:107
    triggerUncaughtException(
    ^

AssertionError [ERR_ASSERTION]: guided runs can still open the boundary choice
    at check (file:///D:/_project/echo-alchemist-v2-1766564886/tests/validate_workshop_flow.mjs:181:12)
    at file:///D:/_project/echo-alchemist-v2-1766564886/tests/validate_workshop_flow.mjs:344:5
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5) {
  generatedMessage: false,
  code: 'ERR_ASSERTION',
  actual: false,
  expected: true,
  operator: '==',
  diff: 'simple'
}

Node.js v26.2.0
```


## R2 返工修复（40 上限更早检查点重放守恒）

**冷审唯一阻断项已修复。R2 指定的五条门禁与最小复现均退出 0。** 原报告中的 WP-4 旧夹具和工坊教程断言已由冷审裁定为非阻断，本轮未修改或重跑这两项。真实载体核验未放宽。

### 修复前红证据

原局两笔名义奖励各 30，受口袋上限实际只入袋 30、10。刻录 40 后从两笔拾取之前恢复，旧逻辑按名义金额抵扣债务，第二笔回放把原来已丢弃的 20 变成可刻录余额。冷审最小复现和两个新门禁都在本轮修改生产代码之前先失败。

#### 冷审最小复现

命令（退出码 1）

```powershell
@'
import assert from "node:assert/strict";
import { grantVolatileAlphaExtract as grant } from "./src/campaign/campaign_meta_economy.js";
const game = {
  campaignMode: "campaign_100f",
  runVolatileAlphaExtract: 0,
  _campaignExtractCursor: { spent: 0, unappliedDebit: 40 }
};
for (const reward of [30, 30]) grant(game, reward);
assert.equal(game.runVolatileAlphaExtract, 0);
'@ | node --input-type=module -
```

原始输出

```text
(node:31904) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
node:internal/modules/run_main:107
    triggerUncaughtException(
    ^

AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

20 !== 0

    at file:///D:/_project/echo-alchemist-v2-1766564886/[eval1]:9:8
    at ModuleJob.run (node:internal/modules/esm/module_job:439:25)
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    at async node:internal/modules/esm/loader:245:26
    at async ModuleLoader.executeModuleJob (node:internal/modules/esm/loader:242:20)
    at async asyncRunEntryPointWithESMLoader (node:internal/modules/run_main:101:5) {
  generatedMessage: true,
  code: 'ERR_ASSERTION',
  actual: 20,
  expected: 0,
  operator: 'strictEqual',
  diff: 'simple'
}

Node.js v26.2.0
```

`node tests/validate_campaign_wp2_economy.mjs` 退出 1。

```text
AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
+ actual - expected

  [
    0,
+   20
-   0
  ]

    at file:///D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp2_economy.mjs:300:12
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5) {
  generatedMessage: true,
  code: 'ERR_ASSERTION',
  actual: [ 0, 20 ],
  expected: [ 0, 0 ],
  operator: 'deepStrictEqual',
  diff: 'simple'
}

Node.js v26.2.0
```

`node tests/validate_campaign_wp5a_runtime.mjs` 退出 1。

```text
AssertionError [ERR_ASSERTION]: empty-slot: replay pocket

20 !== 0

    at file:///D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp5a_runtime.mjs:540:12 {
  generatedMessage: false,
  code: 'ERR_ASSERTION',
  actual: 20,
  expected: 0,
  operator: 'strictEqual',
  diff: 'simple'
}

Node.js v26.2.0
```

### 修复与改动文件

- 每笔刻录在原账户原子写入中追加一个批次边界，记录该刻录时本局累计收到的名义奖励量与累计扣款。名义奖励量只用来定位原刻录时点。恢复时从旧档口袋开始，按 40 上限重算实际入袋，到各批次边界再应用对应历史刻录。原先完全溢出的拾取仍推进批次进度，但不进入口袋。两次刻录之间的容量分别计算。
- 行军 v2 检查点保存拾取进度及重放中途的口袋状态。即使在两笔历史拾取之间暂停、退出和重进，也用权威收据继续对账。读取 v1 仍兼容。缺少批次边界的旧数据和无拾取 ID 的直接调用按受上限约束的口袋补扣，不把未入袋数量当作可抵扣本金。
- 历史批次尚未追平时不发出新刻录报价，避免再次改变原批次的口袋容量。重放结束后，原先没刻录的余额保留，下一笔新拾取按正常容量入袋。恢复不改银行余额，也不修改安全暂停点。

| 文件与位置 | R2 改动 |
| --- | --- |
| [campaign_meta_economy.js:69](../../../../../src/campaign/campaign_meta_economy.js#L69)、[92](../../../../../src/campaign/campaign_meta_economy.js#L92)、[152](../../../../../src/campaign/campaign_meta_economy.js#L152)、[188](../../../../../src/campaign/campaign_meta_economy.js#L188)、[198](../../../../../src/campaign/campaign_meta_economy.js#L198)、[250](../../../../../src/campaign/campaign_meta_economy.js#L250) | 按批次重建受限口袋，保留进度与未花余额。账户交易同时提交重放边界，中继报价使用对账后结果 |
| [world_march_runtime.js:19](../../../../../src/campaign/world_march_runtime.js#L19)、[356](../../../../../src/campaign/world_march_runtime.js#L356)、[380](../../../../../src/campaign/world_march_runtime.js#L380) | 写入行军检查点 v2，兼容恢复 v1 与 v2 |
| [validate_campaign_wp2_economy.mjs:297](../../../../../tests/validate_campaign_wp2_economy.mjs#L297) | 无 ID、单批、多批、已有 15、部分刻录、整笔溢出、触顶后部分刻录的数值验证 |
| [validate_campaign_wp5a_runtime.mjs:491](../../../../../tests/validate_campaign_wp5a_runtime.mjs#L491) | 真实中继与旧暂停档，重放中途二次暂停和恢复，结束后再得 7 |
| [m0b_delivery_report.md](./m0b_delivery_report.md) | 追加 R2 前后证据 |

### 实测结果

| 原局操作 | 原局入袋 | 银行印记保持 | 重放后口袋／报价 | 新拾取 7 后口袋／报价 |
| --- | ---: | ---: | ---: | ---: |
| 空档，拾取 30、30，刻录 40 | 30、10 | 40 | 0／0 | 7／7 |
| 空档，两批拾取 30、30，每批刻录 40 | 30、10，再 30、10 | 80 | 0／0 | 7／7 |
| 暂停时口袋已有 15，拾取 30，刻录 40 | 25 | 40 | 0／0 | 7／7 |
| 空档，拾取 15，只刻录 10 | 15 | 10 | 5／5 | 12／12 |
| 空档，拾取 40、30，刻录 40 | 40、0 | 40 | 0／0 | 7／7 |
| 空档，拾取 20、30，只刻录 10 | 20、20 | 10 | 30／30 | 37／37 |

另用固定随机种子复核 20 局的 320 个早期检查点，混合部分刻录、触顶丢弃和重放中途再次保存。口袋、报价、新拾取及账户对账无差异。

### R2 commands_run

#### WP-2 经济

命令（退出码 0）

```powershell
node tests/validate_campaign_wp2_economy.mjs
```

原始输出

```text
(node:35952) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/cell.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS M0.B economy: invalid carriers rejected, rejected write left 10 intact, post-write interruption recovered one receipt, spend-to-zero replay added 0
PASS M0.B interrupted live update: committed balance 10, same-instance retry credited 0
PASS R2 economy single-cap: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy two-caps: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy saved-15: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
PASS R2 economy fully-discarded-pickup: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve-after-cap: bank 10, replay pocket/quote 30/30, fresh pocket/quote 37/37
PASS M0.B settlement: standard balance 9 → 28 (+19); campaign legacy fragment and essence credits 0
PASS AC-3: merge, L1/L2 and true-death balances
PASS AC-4: 40 cap, fidelity, outer relays, purchase isolation and storage failure
PASS AC-5: 25 talents and all signal thresholds
PASS AC-6: real WP-1 death evolution, five steps, persistence and replay
ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).
```

#### WP-5A 行军与暂停

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5a_runtime.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次
[RunSave] 局内存档已清除
[RunSave] 回合 1 存档成功
[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界
[RunSave] 局内存档已清除
[RunSave] 局内存档已清除
[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 局内存档已清除
[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS M0.B pause and relay race: saved 10, first credit 10, old slot restored 0, both replay entries added 0, balance 10
[RunSave] 成功恢复回合 1 的存档
PASS M0.B spent balance and old pause slot: balance stays 0 and the first-carve receipt is unchanged
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS M0.B debit catch-up: 15 replayed extract absorbed once, 7 fresh extract survives a new pause and resume
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause empty-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause two-carves: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
(node:75240) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

#### WP-5B 实时缩放

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5b_live_scaling.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS campaign same-instance recipe, actual hits, SP, laser, A1 and A2 scaling
PASS campaign elemental temperature uses live pyro and cryo efficiency
PASS signal changes update active and restored combo thresholds without stacking
PASS first-hit charge reads signal at the actual hit, including a shot fired at zero signal
PASS standard mode never reads campaign effects or changes CONFIG
PASS campaign skill-point grant entry retains the dynamic capacity
PASS campaign perfect-clear reward retains the dynamic capacity
PASS campaign round-start grant retains the dynamic capacity
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 成功恢复回合 2 的存档
PASS A2 defense slows the actual first-wave enemy advance
  0%: magnet 0, clones 0, damage 0, SP 0, cold slag rescues 1; 100%: magnet 0.08, clones 2, damage 2, SP 1
PASS M0.B furnace split, magnet and finalization follow event-time signal
PASS WP-5B AC-14: 10/10 live-scaling groups
(node:15860) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

#### WP-3 行军磨合

命令（退出码 0）

```powershell
node tests/validate_campaign_wp3_march_friction.mjs
```

原始输出

```text
(node:51012) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/damage_calc.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-7 · 战役敌血、零印币冲量、设施锁定和中继状态
PASS AC-8 · 旧券停发、冷压稳定剂、物理回捞、Fever 与专精保阶
PASS WP-3 · 标准局与百层战役的非独立熔炉可在替换页提交
PASS AC-9 · 安全收锤、主动确认超锻、零容错碎裂警示
[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过
(node:51012) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

#### WP-5C 控制器

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5c_ui_controllers.mjs
```

原始输出

```text
(node:69776) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/campaign_world_session.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction
PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click
PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening
PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration
(node:69776) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

#### 冷审最小复现重跑

与上面的冷审最小复现命令完全相同，退出码 0。

原始输出

```text
(node:79400) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

#### 守恒对照探针

命令（退出码 0）

```powershell
@'
import assert from 'node:assert/strict';
import {
    CAMPAIGN_META_STORAGE_KEY, grantVolatileAlphaExtract as grant,
    injectVolatileExtractToImprints as carve, previewVolatileExtractInjection as quote,
    syncCampaignExtractCheckpoint as sync,
} from './src/campaign/campaign_meta_economy.js';
import { createCampaignWorldSession } from './src/world_sim/campaign/campaign_world_session.js';

const memory = new Map();
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
const world = createCampaignWorldSession({ seed: 'm0b-r2-conservation' });
const relay = world.facilities.find(item => item.uid === 'Y0-RELAY-01');
world.playerCoord = { ...relay.coord };
let rng = 260611;
const roll = limit => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return (rng >>> 8) % limit; };
let checked = 0;
for (let run = 0; run < 20; run++) {
    memory.clear();
    const make = () => ({ campaignMode: 'campaign_100f', campaignWorldSession: world, _runId: 'r2-audit-' + run, runVolatileAlphaExtract: 0 });
    const live = make();
    const rewards = [];
    const checkpoints = [];
    for (let index = 0; index < 16; index++) {
        checkpoints.push({ index: rewards.length, extract: structuredClone(sync(live)) });
        const reward = roll(62);
        rewards.push(reward);
        grant(live, reward);
        if (live.runVolatileAlphaExtract && roll(3) < 2) {
            const count = 1 + roll(live.runVolatileAlphaExtract);
            assert.equal(carve(live, count, 'intact_relay', { relayId: relay.uid }).imprints, count);
        }
    }
    const expected = live.runVolatileAlphaExtract;
    const balance = memory.get(CAMPAIGN_META_STORAGE_KEY);
    for (const { index, extract } of checkpoints) {
        let replay = make();
        sync(replay, extract);
        for (let i = index; i < rewards.length; i++) {
            grant(replay, rewards[i]);
            if (i % 3 === 1) {
                const middle = structuredClone(sync(replay));
                replay = make();
                sync(replay, middle);
            }
        }
        assert.equal(replay.runVolatileAlphaExtract, expected, 'run ' + run + ' checkpoint ' + index);
        assert.equal(quote(replay, relay.uid).limit, expected);
        assert.equal(grant(replay, 7), Math.min(7, 40 - expected));
        assert.equal(memory.get(CAMPAIGN_META_STORAGE_KEY), balance);
        checked++;
    }
}
console.log(JSON.stringify({ runs: 20, checkpoints: checked, replayBalanceMismatches: 0, freshPickupMismatches: 0 }));
'@ | node --input-type=module -
```

原始输出

```text
(node:21820) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
{"runs":20,"checkpoints":320,"replayBalanceMismatches":0,"freshPickupMismatches":0}
```

本轮只改上述五个白名单文件。既有工作区改动保持原样，未执行 Git 写操作，未启动开发服务。自动索引、TODO 与其他规范不在本次写入范围。

## R3 返工修复（纯 v2 改线新拾取区分与旧格式 Fail-Closed）

**三个冷审阻断反例已转绿。六条指定门禁和冷审 R1 最小复现全部退出 0。** WP-4 和工坊教程保持 R2 冷审的非阻断裁定，本轮未修改这两个入口或放宽真实载体校验。 [R2 冷审裁决](./m0_cold_acceptance_verdict_r2.md)

### 修复内容与位置

- 刻录收据现在按拾取归属记录实际入袋量和已刻量，同时保存因满袋而完全作废的指纹。优先使用调用方给出的事件或来源 ID。未传 ID 时，使用回合、玩家坐标、行军随机游标、世界时间片、奖励量和同态序号。恢复 v2 时，对每笔记录直接扣除已刻份额，不再等待以前路线的名义奖励总量。命中作废指纹依然入袋 0，不删除持久收据。改线后的新指纹按正常 40 上限入袋。
- 无来源历史的直接抵扣调用仍保留。单次奖励先整体落入模拟口袋并受 40 上限截断，再抵扣实际入袋量。同一次奖励不拆成刻录前后两段。
- 旧格式没有完整溯源时不猜测历史量。从 v1 导入后仍能正常玩当前局并首次刻录，新收据标记 `provenanceIncomplete`。恢复落后于已提交刻录的旧档时锁定晶萃，口袋、后续入袋和中继报价保持 0。锁定随检查点存读，重新保存为 v2 也不会解除。未落后于账本的当前检查点不受锁影响。

| 文件与位置 | R3 改动 |
| --- | --- |
| [campaign_meta_economy.js:64](../../../../../src/campaign/campaign_meta_economy.js#L64)、[78](../../../../../src/campaign/campaign_meta_economy.js#L78)、[89](../../../../../src/campaign/campaign_meta_economy.js#L89)、[145](../../../../../src/campaign/campaign_meta_economy.js#L145)、[158](../../../../../src/campaign/campaign_meta_economy.js#L158)、[227](../../../../../src/campaign/campaign_meta_economy.js#L227)、[246](../../../../../src/campaign/campaign_meta_economy.js#L246) | 识别来源，整体截断匿名拾取，按来源对账，锁定旧档，在同一原子写入中保存入袋、已刻和作废记录 |
| [world_march_runtime.js:380](../../../../../src/campaign/world_march_runtime.js#L380)、[407](../../../../../src/campaign/world_march_runtime.js#L407) | 无行军快照时按旧格式对账。先恢复世界锚点，再恢复来源游标和账本状态 |
| [validate_campaign_wp2_economy.mjs:363](../../../../../tests/validate_campaign_wp2_economy.mjs#L363)、[383](../../../../../tests/validate_campaign_wp2_economy.mjs#L383)、[402](../../../../../tests/validate_campaign_wp2_economy.mjs#L402)、[419](../../../../../tests/validate_campaign_wp2_economy.mjs#L419) | 区分新来源和同态作废，覆盖两种旧格式和四笔同态奖励 |
| [validate_campaign_wp5a_runtime.mjs:367](../../../../../tests/validate_campaign_wp5a_runtime.mjs#L367)、[562](../../../../../tests/validate_campaign_wp5a_runtime.mjs#L562)、[588](../../../../../tests/validate_campaign_wp5a_runtime.mjs#L588) | 保留原 v1 旧档断言和独立的 v2 后续拾取断言，新增真实暂停与恢复的正反例 |
| [m0b_delivery_report.md](./m0b_delivery_report.md) | 追加前后命令和全量输出 |

### 验收结果

| 场景 | 实测 |
| --- | --- |
| v2 满袋旧暂停档，改线领取新 15 | 入袋 15。再次暂停读回，口袋／报价仍为 15／15 |
| 同一个 v2 旧档，重走已作废的 30 | 入袋 0，口袋／报价 0／0。同样是 30 但来源或行军随机游标不同时，正常入袋 30 |
| 满袋 v1 导入后刻录 40，再恢复先前空袋 v1 | 新收据标记溯源不完整。重放 30、30 均入袋 0，口袋／报价 0／0 |
| v1 空袋与无来源记录的 R1 收据 | 重放四笔 15 均入袋 0，口袋／报价 0／0。将锁定状态再存为 v2 不解除锁定 |
| 完整 v2 空袋重放四笔 15 | 原始入袋 15、15、10、0，重放四笔均入袋 0。新得 7 后口袋／报价 7／7 |
| 直接调用无 ID 的 R1 最小脚本 | 两笔 30 入袋 0、0，重放口袋 0。新得 7 正常入袋 |
| 固定种子改序对照 | 20 局共 320 个早期检查点，按来源倒序重放并在中途存读档。银行与预期未花余额无差异 |

### R3 commands_run

#### 修复前三个反例

命令（退出码 1）

```powershell
@'
import assert from 'node:assert/strict';
import { CAMPAIGN_META_STORAGE_KEY, grantVolatileAlphaExtract as grant, injectVolatileExtractToImprints as record,
    previewVolatileExtractInjection as quote, syncCampaignExtractCheckpoint as sync } from './src/campaign/campaign_meta_economy.js';
import { createCampaignWorldSession } from './src/world_sim/campaign/campaign_world_session.js';

const storage = new Map();
globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, raw) => storage.set(key, raw) };
const world = createCampaignWorldSession({ seed: 'm0b-r3-counterexamples' });
const relay = world.facilities.find(f => f.uid === 'Y0-RELAY-01');
world.playerCoord = { ...relay.coord };
const make = id => ({ _runId: id, campaignMode: 'campaign_100f', round: 1, campaignWorldSession: world, runVolatileAlphaExtract: 0 });
const save = (game, version) => {
    const checkpoint = { ...structuredClone(sync(game)), version };
    if (version === 1) delete checkpoint.extractCursor;
    return checkpoint;
};
const load = (id, checkpoint) => { const game = make(id); sync(game, checkpoint); return game; };
const carve = game => { assert.equal(record(game, 40, 'intact_relay', { relayId: relay.uid }).imprints, 40); };
const balances = game => [game.runVolatileAlphaExtract, quote(game, relay.uid).limit];
const actual = [];

{
    const original = make('v2-route');
    for (const n of [30, 30]) grant(original, n);
    const full = save(original, 2);
    assert.equal(grant(original, 30), 0);
    carve(original);
    const changed = load('v2-route', full);
    const admitted = grant(changed, 15);
    const paused = load('v2-route', save(changed, 2));
    const same = load('v2-route', full);
    grant(same, 30);
    actual.push([admitted, ...balances(paused), ...balances(same)]);
    console.log('V2_ROUTE', JSON.stringify(actual.at(-1)));
}
storage.clear();
{
    const original = make('v1-new');
    const empty = save(original, 1);
    for (const n of [30, 30]) grant(original, n);
    carve(load('v1-new', save(original, 1)));
    const replay = load('v1-new', empty);
    const returns = [30, 30].map(n => grant(replay, n));
    actual.push([...returns, ...balances(replay)]);
    console.log('V1_NEW_RECEIPT', JSON.stringify(actual.at(-1)));
}
storage.clear();
{
    const original = make('v1-r1');
    const empty = save(original, 1);
    for (const n of [15, 15, 15, 15]) grant(original, n);
    carve(original);
    const account = JSON.parse(storage.get(CAMPAIGN_META_STORAGE_KEY));
    account.extractCarvings['v1-r1'] = { ...account.firstCarveReceipt };
    storage.set(CAMPAIGN_META_STORAGE_KEY, JSON.stringify(account));
    const replay = load('v1-r1', empty);
    const returns = [15, 15, 15, 15].map(n => grant(replay, n));
    actual.push([...returns, ...balances(replay)]);
    console.log('V1_R1_RECEIPT', JSON.stringify(actual.at(-1)));
}

assert.deepEqual(actual, [[15,15,15,0,0], [0,0,0,0], [0,0,0,0,0,0]]);
'@ | node --input-type=module -
```

原始输出

```text
(node:68416) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
V2_ROUTE [0,0,0,0,0]
V1_NEW_RECEIPT [0,20,20,20]
V1_R1_RECEIPT [0,0,0,15,15,15]
node:internal/modules/run_main:107
    triggerUncaughtException(
    ^

AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
+ actual - expected

  [
    [
-     15,
-     15,
-     15,
      0,
      0,
-   ],
-   [
      0,
      0,
      0,
+   ],
+   [
      0,
+     20,
+     20,
+     20
    ],
    [
      0,
      0,
      0,
+     15,
+     15,
+     15
-     0,
-     0,
-     0
    ]
  ]

    at file:///D:/_project/echo-alchemist-v2-1766564886/[eval1]:62:8
    at ModuleJob.run (node:internal/modules/esm/module_job:439:25)
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    at async node:internal/modules/esm/loader:245:26
    at async ModuleLoader.executeModuleJob (node:internal/modules/esm/loader:242:20)
    at async asyncRunEntryPointWithESMLoader (node:internal/modules/run_main:101:5) {
  generatedMessage: true,
  code: 'ERR_ASSERTION',
  actual: [ [ 0, 0, 0, 0, 0 ], [ 0, 20, 20, 20 ], [ 0, 0, 0, 15, 15, 15 ] ],
  expected: [ [ 15, 15, 15, 0, 0 ], [ 0, 0, 0, 0 ], [ 0, 0, 0, 0, 0, 0 ] ],
  operator: 'deepStrictEqual',
  diff: 'simple'
}

Node.js v26.2.0
```

#### 同一探针修复后重跑

命令与上一个探针相同（退出码 0）。

原始输出

```text
(node:40064) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
V2_ROUTE [15,15,15,0,0]
V1_NEW_RECEIPT [0,0,0,0]
V1_R1_RECEIPT [0,0,0,0,0,0]
```

#### WP-2 经济

命令（退出码 0）

```powershell
node tests/validate_campaign_wp2_economy.mjs
```

原始输出

```text
(node:7344) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/cell.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS M0.B economy: invalid carriers rejected, rejected write left 10 intact, post-write interruption recovered one receipt, spend-to-zero replay added 0
PASS M0.B interrupted live update: committed balance 10, same-instance retry credited 0
PASS R2 economy single-cap: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy two-caps: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy saved-15: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
PASS R2 economy fully-discarded-pickup: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve-after-cap: bank 10, replay pocket/quote 30/30, fresh pocket/quote 37/37
PASS R3 economy v2 reroute: new 15 survives save, same-state void 30 stays 0, a new source worth 30 is admitted
PASS R3 economy v1 with new receipt: current run can play, old slot and its v2 resave stay locked at 0/0
PASS R3 economy R1 receipt: stale v1 and v2 slots cannot admit or quote any replayed reward
PASS R3 economy four identical v2 rewards: recorded contributions 15/15/10, the fourth stays void, next 7 is admitted
PASS M0.B settlement: standard balance 9 → 28 (+19); campaign legacy fragment and essence credits 0
PASS AC-3: merge, L1/L2 and true-death balances
PASS AC-4: 40 cap, fidelity, outer relays, purchase isolation and storage failure
PASS AC-5: 25 talents and all signal thresholds
PASS AC-6: real WP-1 death evolution, five steps, persistence and replay
ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).
```

#### WP-5A 行军与暂停

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5a_runtime.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次
[RunSave] 局内存档已清除
[RunSave] 回合 1 存档成功
[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界
[RunSave] 局内存档已清除
[RunSave] 局内存档已清除
[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 局内存档已清除
[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS M0.B pause and relay race: saved 10, first credit 10, old slot restored 0, both replay entries added 0, balance 10
[RunSave] 成功恢复回合 1 的存档
PASS M0.B spent balance and old pause slot: balance stays 0 and the first-carve receipt is unchanged
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS M0.B debit catch-up: 15 replayed extract absorbed once, 7 fresh extract survives a new pause and resume
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause empty-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause two-carves: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2 reroute: same-state void reward 0/0; alternative 15/15 survives a real pause and load
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-new-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-r1-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2-four-pickups: replay pocket/quote 0/0, next pickup pocket/quote 7/7, bank 40
(node:75344) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

#### WP-5B 实时缩放

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5b_live_scaling.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS campaign same-instance recipe, actual hits, SP, laser, A1 and A2 scaling
PASS campaign elemental temperature uses live pyro and cryo efficiency
PASS signal changes update active and restored combo thresholds without stacking
PASS first-hit charge reads signal at the actual hit, including a shot fired at zero signal
PASS standard mode never reads campaign effects or changes CONFIG
PASS campaign skill-point grant entry retains the dynamic capacity
PASS campaign perfect-clear reward retains the dynamic capacity
PASS campaign round-start grant retains the dynamic capacity
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 成功恢复回合 2 的存档
PASS A2 defense slows the actual first-wave enemy advance
  0%: magnet 0, clones 0, damage 0, SP 0, cold slag rescues 1; 100%: magnet 0.08, clones 2, damage 2, SP 1
PASS M0.B furnace split, magnet and finalization follow event-time signal
PASS WP-5B AC-14: 10/10 live-scaling groups
(node:56700) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

#### WP-3 行军磨合

命令（退出码 0）

```powershell
node tests/validate_campaign_wp3_march_friction.mjs
```

原始输出

```text
(node:2200) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/damage_calc.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-7 · 战役敌血、零印币冲量、设施锁定和中继状态
PASS AC-8 · 旧券停发、冷压稳定剂、物理回捞、Fever 与专精保阶
PASS WP-3 · 标准局与百层战役的非独立熔炉可在替换页提交
PASS AC-9 · 安全收锤、主动确认超锻、零容错碎裂警示
[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过
(node:2200) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

#### WP-5C 控制器

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5c_ui_controllers.mjs
```

原始输出

```text
(node:69012) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/campaign_world_session.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction
PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click
PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening
PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration
(node:69012) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

#### V15.4 技能协同 T0 对拍

命令（退出码 0）

```powershell
node tests/validate_v154_skill_synergy_t0_parity.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json

ALL 97/97 V15.4 SKILL SYNERGY T0 PARITY CHECKS PASSED.
(node:57780) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:57780) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
```

#### 冷审 R1 最小复现与新拾取

命令（退出码 0）

```powershell
@'
import assert from 'node:assert/strict';
import { grantVolatileAlphaExtract as grant } from './src/campaign/campaign_meta_economy.js';
const game = {
    campaignMode: 'campaign_100f',
    runVolatileAlphaExtract: 0,
    _campaignExtractCursor: { spent: 0, unappliedDebit: 40 },
};
assert.deepEqual([grant(game, 30), grant(game, 30)], [0, 0]);
assert.equal(game.runVolatileAlphaExtract, 0);
assert.equal(grant(game, 7), 7);
assert.equal(game.runVolatileAlphaExtract, 7);
console.log('R1_MINIMUM_REPLAY [0,0] pocket=0 fresh=7 pocket=7');
'@ | node --input-type=module -
```

原始输出

```text
(node:62596) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
R1_MINIMUM_REPLAY [0,0] pocket=0 fresh=7 pocket=7
```

#### 改序守恒补充探针

命令（退出码 0）

```powershell
@'
import assert from 'node:assert/strict';
import { CAMPAIGN_META_STORAGE_KEY, grantVolatileAlphaExtract as grant,
    injectVolatileExtractToImprints as carve, previewVolatileExtractInjection as quote,
    syncCampaignExtractCheckpoint as sync } from './src/campaign/campaign_meta_economy.js';
import { createCampaignWorldSession } from './src/world_sim/campaign/campaign_world_session.js';

const storage = new Map();
globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, raw) => storage.set(key, raw) };
const world = createCampaignWorldSession({ seed: 'r3-reorder' });
const relay = world.facilities.find(item => item.uid === 'Y0-RELAY-01');
world.playerCoord = { ...relay.coord };
let random = 3611;
const roll = limit => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return (random >>> 8) % limit; };
let checked = 0;
for (let run = 0; run < 20; run++) {
    storage.clear();
    const make = () => ({ campaignMode: 'campaign_100f', _runId: 'reorder-' + run, round: 1, campaignWorldSession: world });
    const live = make();
    const checkpoints = [];
    const rewards = [];
    for (let index = 0; index < 16; index++) {
        checkpoints.push({ offset: rewards.length, slot: structuredClone(sync(live)) });
        const reward = { amount: 1 + roll(45), eventId: run + '-' + index };
        rewards.push(reward);
        grant(live, reward.amount, reward);
        if (live.runVolatileAlphaExtract && (index === 15 || roll(3) < 2)) {
            const consumed = 1 + roll(live.runVolatileAlphaExtract);
            assert.equal(carve(live, consumed, 'intact_relay', { relayId: relay.uid }).imprints, consumed);
        }
    }
    const expected = live.runVolatileAlphaExtract;
    const bank = storage.get(CAMPAIGN_META_STORAGE_KEY);
    for (const { offset, slot } of checkpoints) {
        let replay = make();
        sync(replay, slot);
        for (const reward of rewards.slice(offset).reverse()) {
            grant(replay, reward.amount, reward);
            if (roll(3) === 0) {
                const mid = structuredClone(sync(replay));
                replay = make();
                sync(replay, mid);
            }
        }
        assert.equal(replay.runVolatileAlphaExtract, expected, 'balance at run ' + run + ' offset ' + offset);
        assert.equal(quote(replay, relay.uid).limit, expected);
        assert.equal(grant(replay, 7, { sourceId: 'fresh' }), Math.min(7, 40 - expected));
        assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), bank);
        checked++;
    }
}
console.log(JSON.stringify({ reorderedCheckpoints: checked, bankMismatches: 0, pickupMismatches: 0 }));
'@ | node --input-type=module -
```

原始输出

```text
(node:40460) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
{"reorderedCheckpoints":320,"bankMismatches":0,"pickupMismatches":0}
```

本轮只改上述五个白名单文件。既有工作区改动保留，未执行 Git 写操作，未启动开发服务。未修改自动索引、TODO 或其他规范。

## R4 返工修复（Boss 跨回合击杀稳定来源 ID）

**同一个存活 Boss 跨回合复杀不再重复发晶萃。六条指定门禁均退出 0。** [R3 冷审裁决](./m0_cold_acceptance_verdict_r3.md)

### 调用点与实体身份

递归执行 `rg -n 'grantVolatileAlphaExtract\s*\(' src`，只找到一个生产发放调用和一个函数定义。其他源文件没有需要补稳定 ID 的晶萃发放入口。

行军生成将实体 ID 写入 `marchEnemyId`。普通战斗存档保存这个字段，读档重建 `Enemy` 时原样填回。死亡事件携带这只敌人的实际对象。监听器将该字段作为 `boss_extract:<实体 ID>` 传给原晶萃发放函数。来源不再随击杀回合、位置或随机游标改变，原掉落数量判断、胜利条件和真实载体核验均未改动。 [行军实体生成](../../../../../src/campaign/world_march_runtime.js#L221) · [存档序列化](../../../../../src/game_system.js#L5086) · [读档重建](../../../../../src/game_system.js#L6041) · [死亡事件](../../../../../src/game_system.js#L2823)

| 文件与位置 | R4 改动 |
| --- | --- |
| [core.js:631](../../../../../src/core.js#L631) | Boss 发放使用检查点保留的 `marchEnemyId` |
| [validate_campaign_wp5a_runtime.mjs:640](../../../../../tests/validate_campaign_wp5a_runtime.mjs#L640)、[712](../../../../../tests/validate_campaign_wp5a_runtime.mjs#L712)、[727](../../../../../tests/validate_campaign_wp5a_runtime.mjs#L727) | 增加正式行军生成、暂停存读、死亡断言、实际回合结算及不同 Boss 对照，并检查收据确实记下 15 晶萃 |
| [m0b_delivery_report.md](./m0b_delivery_report.md) | 追加红证据与六条命令原始输出 |

### 同一检查点的三组对照

第 4 回合保存存活的 `boss_ignis`（`boss_11`）。原局击杀后在完好中继刻录 15。两次重进使用同一份暂停档。

| 操作 | 修复前口袋／报价 | 修复后口袋／报价 |
| --- | ---: | ---: |
| 重进后仍在第 4 回合击杀 `boss_11` | 0／0 | 0／0 |
| 重进后经正式回合结算推进到第 5 回合，再击杀 `boss_11` | 15／15 | 0／0 |
| 击杀另一只行军 Boss `boss_glacies`（`boss_27`） | 15／15 | 15／15 |

账户在三组对照中始终保持第一笔入账后的 15 印记。两个重放分支未提交第二笔刻录。

### 修复前红证据

`node tests/validate_campaign_wp5a_runtime.mjs` 在修改生产代码前退出 1。以下是针对跨回合复杀的原始读数与目标断言。

```text
CHECK R4_BOSS {"entity":"boss_11","differentEntity":"boss_27","rounds":[4,5],"bank":15,"sameRound":[0,0],"laterRound":[15,15],"different":[15,15]}
node:internal/modules/run_main:107
    triggerUncaughtException(
    ^

AssertionError [ERR_ASSERTION]: one saved Boss must not yield two spendable rewards across rounds
+ actual - expected

  [
+   15,
+   15
-   0,
-   0
  ]

    at file:///D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp5a_runtime.mjs:751:12 {
  generatedMessage: false,
  code: 'ERR_ASSERTION',
  actual: [ 15, 15 ],
  expected: [ 0, 0 ],
  operator: 'deepStrictEqual',
  diff: 'simple'
}

Node.js v26.2.0
```

### R4 commands_run

#### WP-2 经济

命令（退出码 0）

```powershell
node tests/validate_campaign_wp2_economy.mjs
```

原始输出

```text
(node:27168) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/cell.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS M0.B economy: invalid carriers rejected, rejected write left 10 intact, post-write interruption recovered one receipt, spend-to-zero replay added 0
PASS M0.B interrupted live update: committed balance 10, same-instance retry credited 0
PASS R2 economy single-cap: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy two-caps: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy saved-15: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
PASS R2 economy fully-discarded-pickup: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve-after-cap: bank 10, replay pocket/quote 30/30, fresh pocket/quote 37/37
PASS R3 economy v2 reroute: new 15 survives save, same-state void 30 stays 0, a new source worth 30 is admitted
PASS R3 economy v1 with new receipt: current run can play, old slot and its v2 resave stay locked at 0/0
PASS R3 economy R1 receipt: stale v1 and v2 slots cannot admit or quote any replayed reward
PASS R3 economy four identical v2 rewards: recorded contributions 15/15/10, the fourth stays void, next 7 is admitted
PASS M0.B settlement: standard balance 9 → 28 (+19); campaign legacy fragment and essence credits 0
PASS AC-3: merge, L1/L2 and true-death balances
PASS AC-4: 40 cap, fidelity, outer relays, purchase isolation and storage failure
PASS AC-5: 25 talents and all signal thresholds
PASS AC-6: real WP-1 death evolution, five steps, persistence and replay
ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).
```

#### WP-5A 行军与暂停

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5a_runtime.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次
[RunSave] 局内存档已清除
[RunSave] 回合 1 存档成功
[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界
[RunSave] 局内存档已清除
[RunSave] 局内存档已清除
[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 局内存档已清除
[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS M0.B pause and relay race: saved 10, first credit 10, old slot restored 0, both replay entries added 0, balance 10
[RunSave] 成功恢复回合 1 的存档
PASS M0.B spent balance and old pause slot: balance stays 0 and the first-carve receipt is unchanged
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS M0.B debit catch-up: 15 replayed extract absorbed once, 7 fresh extract survives a new pause and resume
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause empty-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause two-carves: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2 reroute: same-state void reward 0/0; alternative 15/15 survives a real pause and load
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-new-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-r1-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2-four-pickups: replay pocket/quote 0/0, next pickup pocket/quote 7/7, bank 40
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
CHECK R4_BOSS {"entity":"boss_11","differentEntity":"boss_27","rounds":[4,5],"bank":15,"sameRound":[0,0],"laterRound":[0,0],"different":[15,15]}
PASS R4 Boss reward identity across pause, round advancement, and a distinct Boss
(node:77680) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

#### WP-5B 实时缩放

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5b_live_scaling.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS campaign same-instance recipe, actual hits, SP, laser, A1 and A2 scaling
PASS campaign elemental temperature uses live pyro and cryo efficiency
PASS signal changes update active and restored combo thresholds without stacking
PASS first-hit charge reads signal at the actual hit, including a shot fired at zero signal
PASS standard mode never reads campaign effects or changes CONFIG
PASS campaign skill-point grant entry retains the dynamic capacity
PASS campaign perfect-clear reward retains the dynamic capacity
PASS campaign round-start grant retains the dynamic capacity
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 成功恢复回合 2 的存档
PASS A2 defense slows the actual first-wave enemy advance
  0%: magnet 0, clones 0, damage 0, SP 0, cold slag rescues 1; 100%: magnet 0.08, clones 2, damage 2, SP 1
PASS M0.B furnace split, magnet and finalization follow event-time signal
PASS WP-5B AC-14: 10/10 live-scaling groups
(node:35208) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

#### WP-3 行军磨合

命令（退出码 0）

```powershell
node tests/validate_campaign_wp3_march_friction.mjs
```

原始输出

```text
(node:53568) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/damage_calc.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-7 · 战役敌血、零印币冲量、设施锁定和中继状态
PASS AC-8 · 旧券停发、冷压稳定剂、物理回捞、Fever 与专精保阶
PASS WP-3 · 标准局与百层战役的非独立熔炉可在替换页提交
PASS AC-9 · 安全收锤、主动确认超锻、零容错碎裂警示
[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过
(node:53568) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

#### WP-5C 控制器

命令（退出码 0）

```powershell
node tests/validate_campaign_wp5c_ui_controllers.mjs
```

原始输出

```text
(node:75200) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/campaign_world_session.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction
PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click
PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening
PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration
(node:75200) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

#### V15.4 技能协同 T0 对拍

命令（退出码 0）

```powershell
node tests/validate_v154_skill_synergy_t0_parity.mjs
```

原始输出

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json

ALL 97/97 V15.4 SKILL SYNERGY T0 PARITY CHECKS PASSED.
(node:23172) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:23172) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
```

本轮只改 Boss 发奖调用、WP-5A 门禁和本报告。已有工作区改动保留，未执行 Git 写操作，未启动开发服务。自动索引、TODO 和其他规范未改。



## R5 返工修复（跨路线 Boss 遭遇稳定身份、Fail-Closed 与 R3 匿名收据兼容）

六条指定门禁全部退出 `0`。Boss 奖励现在以本世的世界遭遇键记账，行军实体编号只用于关联场上的同一个对象。下表数值为口袋晶萃 / 完好中继可刻录报价。

| WP-5A 实测场景 | 修前 | 修后 |
|---|---:|---:|
| 生成前旧档绕行一格，`boss_ignis@45,23` 由 `boss_11` 改为 `boss_26` | `15 / 15` | `0 / 0` |
| 生成前旧档改线至 `boss_glacies@22,13`，两条线的 Boss 都是 `boss_11` | `0 / 0` | `15 / 15` |
| 仅有替代字段的死亡事件，以及空对象事件 | 两例均 `15 / 15` | 两例均 `0 / 0` |
| R3 匿名收据 `[4,28,30,144,0,15]:1`，恢复第 4 回合再击杀 `boss_11` | `15 / 15` | `0 / 0` |

原 R4 对照仍通过。恢复第 4 回合后当轮或经正式回合结算推进至第 5 回合，击杀同一 Boss 都是 `0 / 0`。另一只 `boss_27` 正常获得 `15 / 15`。额外验证了无需依赖过期锁的 R3 指纹精确命中，以及只保存了旧行军编号的 R4 收据重放，两者都是 `0 / 0`。

### 改动文件与行号

| 文件 | 行号 | 改动 |
|---|---|---|
| `src/world_march/continuous_march_engine.js` | 220–232、533–540 | 唯一的 Boss 生成分支写入 `模板 ID@世界坐标`。旧档已排队但尚未生成的 Boss 用切片原有坐标恢复该键。 |
| `src/campaign/world_march_runtime.js` | 132–145、167–181、224–229、294–310、416–426 | 将世界遭遇键从行军投影传给活体 Boss，再写回检查点。读档后在回合接管或死亡事件发出前从同一行军记录补回。旧档活体缺键时，只有仍启用的 Boss 放置点能被存档行来源印证才补建遭遇键。 |
| `src/core.js` | 625–635 | 只为有 `marchBossEncounterId` 的战役 Boss 发放晶萃。只认 `boss_extract:<遭遇键>`，不回退到实体编号、模板或匿名发放。第 656 行 R100 胜利条件未改。 |
| `src/campaign/campaign_meta_economy.js` | 17–18、66–85、100–119、175–195、295–305 | 新收据标记 `sourceProvenanceVersion: 2`。对未版本化的 R3 已扣款匿名记录检查原锚点和序号。旧 R3 匿名或 R4 行军编号收据无法证明来源且检查点落后于扣款时锁定旧档口袋和报价。正常 R5 收据按来源独立对账。 |
| `tests/validate_campaign_wp2_economy.mjs` | 166–199 | 为合成 Boss 奖励事件补真实格式的遭遇键，保留晶萃上限、圈层与标准局断言。 |
| `tests/validate_campaign_wp5a_runtime.mjs` | 491–510、640–881 | 实走生成前的两条分叉路线，经正式击杀、暂停和回合结算对账。补缺身份载荷、R3 匿名旧档和 R4 行军编号收据，保留原有跨回合对照。 |

递归核查 `src/`，唯一的生产发放调用在 `src/core.js:632`。没有修改真实载体校验、暂停入口或 R100 胜利条件。

### 修复前实测

先加 R5 回归用例，生产代码尚未修改时运行 `node tests/validate_campaign_wp5a_runtime.mjs`，退出 `1`。最终断言停在第一个反例，前一行已记录四组错误读数。

```text
CHECK R5_BOSS {"sameLandmark":{"entities":["boss_11","boss_26"],"balances":[15,15]},"differentLandmark":{"entities":["boss_11","boss_11"],"balances":[0,0]},"missingIdentity":[[15,15],[15,15]],"r3ReceiptReplay":[15,15],"r3PickupKey":"[4,28,30,144,0,15]:1"}
AssertionError [ERR_ASSERTION]: the same landmark cannot pay twice after allocating a different arena ID
  actual: [ 15, 15 ],
  expected: [ 0, 0 ],
```

### 修复后实测

按以下顺序运行全部六条门禁。每条 `COMMAND` 后均为实际输出，`EXIT` 为对应进程退出码。

<details>
<summary>展开六条门禁的完整原始输出</summary>

```text
COMMAND node tests/validate_campaign_wp2_economy.mjs
(node:61328) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/cell.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS M0.B economy: invalid carriers rejected, rejected write left 10 intact, post-write interruption recovered one receipt, spend-to-zero replay added 0
PASS M0.B interrupted live update: committed balance 10, same-instance retry credited 0
PASS R2 economy single-cap: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy two-caps: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy saved-15: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
PASS R2 economy fully-discarded-pickup: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve-after-cap: bank 10, replay pocket/quote 30/30, fresh pocket/quote 37/37
PASS R3 economy v2 reroute: new 15 survives save, same-state void 30 stays 0, a new source worth 30 is admitted
PASS R3 economy v1 with new receipt: current run can play, old slot and its v2 resave stay locked at 0/0
PASS R3 economy R1 receipt: stale v1 and v2 slots cannot admit or quote any replayed reward
PASS R3 economy four identical v2 rewards: recorded contributions 15/15/10, the fourth stays void, next 7 is admitted
PASS M0.B settlement: standard balance 9 → 28 (+19); campaign legacy fragment and essence credits 0
PASS AC-3: merge, L1/L2 and true-death balances
PASS AC-4: 40 cap, fidelity, outer relays, purchase isolation and storage failure
PASS AC-5: 25 talents and all signal thresholds
PASS AC-6: real WP-1 death evolution, five steps, persistence and replay
ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).
EXIT 0
COMMAND node tests/validate_campaign_wp5a_runtime.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次
[RunSave] 局内存档已清除
[RunSave] 回合 1 存档成功
[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界
[RunSave] 局内存档已清除
[RunSave] 局内存档已清除
[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 局内存档已清除
[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS M0.B pause and relay race: saved 10, first credit 10, old slot restored 0, both replay entries added 0, balance 10
[RunSave] 成功恢复回合 1 的存档
PASS M0.B spent balance and old pause slot: balance stays 0 and the first-carve receipt is unchanged
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS M0.B debit catch-up: 15 replayed extract absorbed once, 7 fresh extract survives a new pause and resume
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause empty-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause two-carves: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2 reroute: same-state void reward 0/0; alternative 15/15 survives a real pause and load
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-new-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-r1-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2-four-pickups: replay pocket/quote 0/0, next pickup pocket/quote 7/7, bank 40
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
CHECK R4_BOSS {"entity":"boss_11","differentEntity":"boss_27","rounds":[4,5],"bank":15,"sameRound":[0,0],"laterRound":[0,0],"different":[15,15]}
PASS R4 Boss reward identity across pause, round advancement, and a distinct Boss
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
CHECK R5_BOSS {"sameLandmark":{"entities":["boss_11","boss_26"],"balances":[0,0]},"differentLandmark":{"entities":["boss_11","boss_11"],"balances":[15,15]},"missingIdentity":[[0,0],[0,0]],"r3ReceiptReplay":[0,0],"r3PickupKey":"[4,28,30,144,0,15]:1","exactLegacyMatch":[0,0],"r4ReceiptReplay":[0,0]}
PASS R5 Boss encounter identity across alternate routes, invalid events, and R3 receipt migration
(node:15308) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
EXIT 0
COMMAND node tests/validate_campaign_wp5b_live_scaling.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS campaign same-instance recipe, actual hits, SP, laser, A1 and A2 scaling
PASS campaign elemental temperature uses live pyro and cryo efficiency
PASS signal changes update active and restored combo thresholds without stacking
PASS first-hit charge reads signal at the actual hit, including a shot fired at zero signal
PASS standard mode never reads campaign effects or changes CONFIG
PASS campaign skill-point grant entry retains the dynamic capacity
PASS campaign perfect-clear reward retains the dynamic capacity
PASS campaign round-start grant retains the dynamic capacity
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 成功恢复回合 2 的存档
PASS A2 defense slows the actual first-wave enemy advance
  0%: magnet 0, clones 0, damage 0, SP 0, cold slag rescues 1; 100%: magnet 0.08, clones 2, damage 2, SP 1
PASS M0.B furnace split, magnet and finalization follow event-time signal
PASS WP-5B AC-14: 10/10 live-scaling groups
(node:47488) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
EXIT 0
COMMAND node tests/validate_campaign_wp3_march_friction.mjs
(node:60880) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/damage_calc.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-7 · 战役敌血、零印币冲量、设施锁定和中继状态
PASS AC-8 · 旧券停发、冷压稳定剂、物理回捞、Fever 与专精保阶
PASS WP-3 · 标准局与百层战役的非独立熔炉可在替换页提交
PASS AC-9 · 安全收锤、主动确认超锻、零容错碎裂警示
[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过
(node:60880) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
EXIT 0
COMMAND node tests/validate_campaign_wp5c_ui_controllers.mjs
(node:66308) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/campaign_world_session.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction
PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click
PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening
PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration
(node:66308) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
EXIT 0
COMMAND node tests/validate_v154_skill_synergy_t0_parity.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json

ALL 97/97 V15.4 SKILL SYNERGY T0 PARITY CHECKS PASSED.
(node:73008) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:73008) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
EXIT 0
```

</details>

工作树保留既有改动。本轮只写白名单内四个生产文件、两个门禁和本报告。未执行 Git 写操作或启动开发服务。未改自动索引、TODO 或其他文档。`git diff --check -- src/core.js` 通过，全仓检查只报告两份既有战役文档的尾随空格。

## R6 返工修复（R3→R5 迁移反例 Fail-Closed 封堵）

两组 R3→R5 迁移反例均已修复，六条指定门禁全部退出 `0`。下表为口袋晶萃 / 完好中继可刻录报价，两组迁移验收的银行余额均保持 `15`。

| WP-5A 实测场景 | 修前 | 修后 |
|---|---:|---:|
| R3 匿名拾取 `15`，载入第 5 回合档后用 R5 首次刻录，再从第 4 回合活体档击杀同一 Boss | `15 / 15` | `0 / 0` |
| R3 已刻录，存档与收据各记扣款 `15`，从第 4 回合经正式结算到第 5 回合再击杀同一 Boss | `15 / 15` | `0 / 0` |
| 纯 R5 改走另一地标 `boss_glacies@22,13` | `15 / 15` | `15 / 15` |
| 纯 v2 满袋旧档改线后新领 `15`，再暂停读回 | `15 / 15` | `15 / 15` |

### 改动文件与行号

| 文件 | 行号 | 改动 |
|---|---|---|
| `src/campaign/campaign_meta_economy.js` | 81–87 | 按收据中的实际扣款判定来源是否可归属，不因 `sourceProvenanceVersion` 为 `2` 跳过旧匿名键或旧行军编号。已扣款却无明细、或明确标记来源不完整，也按不可归属处理。 |
| `src/campaign/campaign_meta_economy.js` | 107–118、185–196 | 账本存在无法归属的旧扣款时，尚未登记的 `boss_extract:` 奖励直接返回 `0`，不再按当前回合猜匿名键，也不依赖游标是否落后。普通拾取仍按原规则对账，包括 WP-2 已有的具名非 Boss 正例。整袋锁定仍只作用于落后且来源不完整的旧档，完整的 v2 匿名拾取不触发。 |
| `tests/validate_campaign_wp5a_runtime.mjs` | 563–588、659–684、839–933 | 第 4 回合真实死亡事件采用 R3 匿名发奖，在第 5 回合正式检查点读回后首次刻录。另用已对齐的旧收据分支推进至第 5 回合，验证两者都在口袋未锁定时拒绝重复的具名奖励。保留 Boss 改线和纯 v2 新拾取正例。 |

### 修复前实测

在生产代码未修改时，运行 `node tests/validate_campaign_wp5a_runtime.mjs`，退出 `1`。输出先记录两个分支的错误余额，再停在第一条断言。

```text
CHECK R6_BOSS_MIGRATION {"firstCarve":{"receiptVersion":2,"legacyPaid":15,"balances":[15,15]},"alignedLater":{"round":5,"slotSpent":15,"receiptSpent":15,"balances":[15,15]},"bank":15}
AssertionError [ERR_ASSERTION]: writing a modern receipt does not attribute an anonymous R3 Boss pickup
  actual: [ 15, 15 ],
  expected: [ 0, 0 ],
```

### 修复后实测

按以下顺序运行全部六条门禁。`COMMAND` 后为实际输出，`EXIT` 为对应进程退出码。

<details>
<summary>展开六条门禁的完整原始输出</summary>

```text
COMMAND node tests/validate_campaign_wp2_economy.mjs
(node:11060) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/cell.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS M0.B economy: invalid carriers rejected, rejected write left 10 intact, post-write interruption recovered one receipt, spend-to-zero replay added 0
PASS M0.B interrupted live update: committed balance 10, same-instance retry credited 0
PASS R2 economy single-cap: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy two-caps: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy saved-15: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
PASS R2 economy fully-discarded-pickup: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve-after-cap: bank 10, replay pocket/quote 30/30, fresh pocket/quote 37/37
PASS R3 economy v2 reroute: new 15 survives save, same-state void 30 stays 0, a new source worth 30 is admitted
PASS R3 economy v1 with new receipt: current run can play, old slot and its v2 resave stay locked at 0/0
PASS R3 economy R1 receipt: stale v1 and v2 slots cannot admit or quote any replayed reward
PASS R3 economy four identical v2 rewards: recorded contributions 15/15/10, the fourth stays void, next 7 is admitted
PASS M0.B settlement: standard balance 9 → 28 (+19); campaign legacy fragment and essence credits 0
PASS AC-3: merge, L1/L2 and true-death balances
PASS AC-4: 40 cap, fidelity, outer relays, purchase isolation and storage failure
PASS AC-5: 25 talents and all signal thresholds
PASS AC-6: real WP-1 death evolution, five steps, persistence and replay
ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).
EXIT 0
COMMAND node tests/validate_campaign_wp5a_runtime.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次
[RunSave] 局内存档已清除
[RunSave] 回合 1 存档成功
[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界
[RunSave] 局内存档已清除
[RunSave] 局内存档已清除
[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 局内存档已清除
[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS M0.B pause and relay race: saved 10, first credit 10, old slot restored 0, both replay entries added 0, balance 10
[RunSave] 成功恢复回合 1 的存档
PASS M0.B spent balance and old pause slot: balance stays 0 and the first-carve receipt is unchanged
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS M0.B debit catch-up: 15 replayed extract absorbed once, 7 fresh extract survives a new pause and resume
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause empty-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause two-carves: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2 reroute: same-state void reward 0/0; alternative 15/15 survives a real pause and load
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-new-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-r1-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2-four-pickups: replay pocket/quote 0/0, next pickup pocket/quote 7/7, bank 40
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
CHECK R4_BOSS {"entity":"boss_11","differentEntity":"boss_27","rounds":[4,5],"bank":15,"sameRound":[0,0],"laterRound":[0,0],"different":[15,15]}
PASS R4 Boss reward identity across pause, round advancement, and a distinct Boss
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
CHECK R5_BOSS {"sameLandmark":{"entities":["boss_11","boss_26"],"balances":[0,0]},"differentLandmark":{"entities":["boss_11","boss_11"],"balances":[15,15]},"missingIdentity":[[0,0],[0,0]],"r3ReceiptReplay":[0,0],"r3PickupKey":"[4,28,30,144,0,15]:1","alignedSameRound":[0,0],"r4ReceiptReplay":[0,0]}
PASS R5 Boss encounter identity across alternate routes, invalid events, and R3 receipt migration
CHECK R6_BOSS_MIGRATION {"firstCarve":{"receiptVersion":2,"legacyPaid":15,"balances":[0,0]},"alignedLater":{"round":5,"slotSpent":15,"receiptSpent":15,"balances":[0,0]},"bank":15}
PASS R6 first carve from an R3 pickup and aligned R3 cross-round replay both stay at 0/0
(node:60264) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
EXIT 0
COMMAND node tests/validate_campaign_wp5b_live_scaling.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS campaign same-instance recipe, actual hits, SP, laser, A1 and A2 scaling
PASS campaign elemental temperature uses live pyro and cryo efficiency
PASS signal changes update active and restored combo thresholds without stacking
PASS first-hit charge reads signal at the actual hit, including a shot fired at zero signal
PASS standard mode never reads campaign effects or changes CONFIG
PASS campaign skill-point grant entry retains the dynamic capacity
PASS campaign perfect-clear reward retains the dynamic capacity
PASS campaign round-start grant retains the dynamic capacity
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 成功恢复回合 2 的存档
PASS A2 defense slows the actual first-wave enemy advance
  0%: magnet 0, clones 0, damage 0, SP 0, cold slag rescues 1; 100%: magnet 0.08, clones 2, damage 2, SP 1
PASS M0.B furnace split, magnet and finalization follow event-time signal
PASS WP-5B AC-14: 10/10 live-scaling groups
(node:75240) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
EXIT 0
COMMAND node tests/validate_campaign_wp3_march_friction.mjs
(node:24628) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/damage_calc.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-7 · 战役敌血、零印币冲量、设施锁定和中继状态
PASS AC-8 · 旧券停发、冷压稳定剂、物理回捞、Fever 与专精保阶
PASS WP-3 · 标准局与百层战役的非独立熔炉可在替换页提交
PASS AC-9 · 安全收锤、主动确认超锻、零容错碎裂警示
[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过
(node:24628) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
EXIT 0
COMMAND node tests/validate_campaign_wp5c_ui_controllers.mjs
(node:66648) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/campaign_world_session.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction
PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click
PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening
PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration
(node:66648) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
EXIT 0
COMMAND node tests/validate_v154_skill_synergy_t0_parity.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json

ALL 97/97 V15.4 SKILL SYNERGY T0 PARITY CHECKS PASSED.
(node:46124) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:46124) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
EXIT 0
```

</details>

本轮仅修改经济模块、WP-5A 门禁和本报告。未改真实载体校验、暂停入口或胜利条件。保留既有工作区改动，未执行 Git 写操作或启动开发服务，未改索引、TODO 或其他规范。全仓 `git diff --check` 仍只报告两份既有战役文档的尾随空格。

## R7 返工修复（对称跨命名空间 Fail-Closed 与实时账户同步）

生产修复和 WP-5A 常驻探针已落地，两组冷审阻断项均归零。WP-2 夹具对齐前，原脚本在第 382 行退出 `1`。经补充授权完成夹具对齐后，六条指定门禁重新实跑，全部退出 `0`。本节保留两个阶段的实测记录。

| WP-5A 实测场景 | 修前 | 修后 |
|---|---|---|
| 已刻录具名 Boss 奖励，再读 R3 第 5 回合匿名余额档 | 口袋 / 报价 `15 / 15` | `0 / 0`，原槽扣款 `0`，读档与收据扣款均为 `15` |
| 同一具名收据存在时，现场再次尝试匿名发奖 | 口袋 / 报价 `15 / 15` | 发奖 `0`，口袋 / 报价 `0 / 0` |
| 另一实例已为旧匿名余额刻录，先打开的实例此后击杀同一 Boss | 口袋 / 报价 `15 / 15`，账户缓存未刷新 | `0 / 0`，账户缓存已刷新 |
| 双实例都先拾取，再按具名优先或匿名优先刻录 | 两种顺序均在第二次尝试额外入账 `15`，银行到 `30` | 两种顺序的报价与重试后口袋均 `0 / 0`，银行保持 `15` |
| 纯 v2 改线新拾取及纯 R5 不同地标 Boss | `15 / 15` | `15 / 15` |

### 改动文件与行号

| 文件 | 行号 | 改动 |
|---|---|---|
| `src/campaign/campaign_meta_economy.js` | 81–100、126–136、181–193 | 以已扣款记录区分现代具名与未归属来源。同一拒绝规则用于现场发奖和口袋对账，只拒绝另一命名空间已扣款且没有对应账本条目的拾取。发奖前重读持久账户并更新实例缓存，存储不可用或读取异常时使用原缓存。 |
| `tests/validate_campaign_wp5a_runtime.mjs` | 853、935–1024 | 保留真实 R3 格式的第 5 回合匿名余额档，验证具名刻录后读档和反向现场发奖，另验先打开实例看到另一实例的新扣款。覆盖两个实例都先拾取的两种提交顺序，并检查第二次刻录不会入账。 |

未修改真实载体校验、暂停入口或胜利条件。

### 修复前实测

生产代码未修改时运行 `node tests/validate_campaign_wp5a_runtime.mjs`，退出 `1`。测试在首条断言失败前已经记录三组读数。

```text
CHECK R7 RESTORE_OLD_EARNED {"slotSpent":0,"loadedSpent":15,"receiptSpent":15,"balances":[15,15],"reverseGrant":15,"reverseGrantBalances":[15,15],"bank":15}
CHECK R7 ALREADY_OPEN_RUN {"heldSlotSpent":0,"receiptSpent":15,"refreshed":false,"balances":[15,15],"bank":15}
CHECK R7 BOTH_PICKED_BEFORE_CARVE [{"first":"named","beforeRetry":[15,15],"afterRetry":[15,15],"firstRejection":"already_recorded","secondCredit":15,"bank":30},{"first":"anonymous","beforeRetry":[15,15],"afterRetry":[15,15],"firstRejection":"already_recorded","secondCredit":15,"bank":30}]
AssertionError [ERR_ASSERTION]: a named carve invalidates the unmatched balance in the old anonymous slot
  actual: [ 15, 15 ],
  expected: [ 0, 0 ],
```

### 生产修复后、WP-2 夹具对齐前实测

WP-2 原夹具先记录匿名扣款，又在同一个 `runId` 对普通具名 `new-route-source` 要求入袋 `30`。R7 对称规则返回 `0`，与旧断言冲突。该用例不是 Boss 掉落夹具，磁盘文件保持不变。将该断言和纯具名正例隔离后，在内存中诊断运行完整 WP-2 得到 `4/4`，不计作原命令通过。

```text
DIAGNOSTIC ONLY: candidate WP-2 fixture in memory; on-disk script unchanged
ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).
PASS R7 storage fallback unavailable
PASS R7 storage fallback read throws
```

以下为磁盘上六条指定命令的完整输出。`EXIT` 为对应进程退出码。

<details>
<summary>展开六条门禁的完整原始输出</summary>

```text
COMMAND node tests/validate_campaign_wp2_economy.mjs
(node:26812) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/cell.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS M0.B economy: invalid carriers rejected, rejected write left 10 intact, post-write interruption recovered one receipt, spend-to-zero replay added 0
PASS M0.B interrupted live update: committed balance 10, same-instance retry credited 0
PASS R2 economy single-cap: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy two-caps: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy saved-15: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
PASS R2 economy fully-discarded-pickup: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve-after-cap: bank 10, replay pocket/quote 30/30, fresh pocket/quote 37/37
node:internal/modules/run_main:107
    triggerUncaughtException(
    ^

AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

0 !== 30

    at file:///D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp2_economy.mjs:382:12
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5) {
  generatedMessage: true,
  code: 'ERR_ASSERTION',
  actual: 0,
  expected: 30,
  operator: 'strictEqual',
  diff: 'simple'
}

Node.js v26.2.0
EXIT 1
COMMAND node tests/validate_campaign_wp5a_runtime.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次
[RunSave] 局内存档已清除
[RunSave] 回合 1 存档成功
[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界
[RunSave] 局内存档已清除
[RunSave] 局内存档已清除
[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 局内存档已清除
[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS M0.B pause and relay race: saved 10, first credit 10, old slot restored 0, both replay entries added 0, balance 10
[RunSave] 成功恢复回合 1 的存档
PASS M0.B spent balance and old pause slot: balance stays 0 and the first-carve receipt is unchanged
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS M0.B debit catch-up: 15 replayed extract absorbed once, 7 fresh extract survives a new pause and resume
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause empty-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause two-carves: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2 reroute: same-state void reward 0/0; alternative 15/15 survives a real pause and load
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-new-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-r1-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2-four-pickups: replay pocket/quote 0/0, next pickup pocket/quote 7/7, bank 40
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
CHECK R4_BOSS {"entity":"boss_11","differentEntity":"boss_27","rounds":[4,5],"bank":15,"sameRound":[0,0],"laterRound":[0,0],"different":[15,15]}
PASS R4 Boss reward identity across pause, round advancement, and a distinct Boss
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
CHECK R5_BOSS {"sameLandmark":{"entities":["boss_11","boss_26"],"balances":[0,0]},"differentLandmark":{"entities":["boss_11","boss_11"],"balances":[15,15]},"missingIdentity":[[0,0],[0,0]],"r3ReceiptReplay":[0,0],"r3PickupKey":"[4,28,30,144,0,15]:1","alignedSameRound":[0,0],"r4ReceiptReplay":[0,0]}
PASS R5 Boss encounter identity across alternate routes, invalid events, and R3 receipt migration
CHECK R6_BOSS_MIGRATION {"firstCarve":{"receiptVersion":2,"legacyPaid":15,"balances":[0,0]},"alignedLater":{"round":5,"slotSpent":15,"receiptSpent":15,"balances":[0,0]},"bank":15}
PASS R6 first carve from an R3 pickup and aligned R3 cross-round replay both stay at 0/0
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 5 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
CHECK R7 RESTORE_OLD_EARNED {"slotSpent":0,"loadedSpent":15,"receiptSpent":15,"balances":[0,0],"reverseGrant":0,"reverseGrantBalances":[0,0],"bank":15}
CHECK R7 ALREADY_OPEN_RUN {"heldSlotSpent":0,"receiptSpent":15,"refreshed":true,"balances":[0,0],"bank":15}
CHECK R7 BOTH_PICKED_BEFORE_CARVE [{"first":"named","beforeRetry":[0,0],"afterRetry":[0,0],"firstRejection":"already_recorded","secondCredit":0,"bank":15},{"first":"anonymous","beforeRetry":[0,0],"afterRetry":[0,0],"firstRejection":"already_recorded","secondCredit":0,"bank":15}]
PASS R7 symmetric receipt reconciliation and live persisted account refresh
(node:15748) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
EXIT 0
COMMAND node tests/validate_campaign_wp5b_live_scaling.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS campaign same-instance recipe, actual hits, SP, laser, A1 and A2 scaling
PASS campaign elemental temperature uses live pyro and cryo efficiency
PASS signal changes update active and restored combo thresholds without stacking
PASS first-hit charge reads signal at the actual hit, including a shot fired at zero signal
PASS standard mode never reads campaign effects or changes CONFIG
PASS campaign skill-point grant entry retains the dynamic capacity
PASS campaign perfect-clear reward retains the dynamic capacity
PASS campaign round-start grant retains the dynamic capacity
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 成功恢复回合 2 的存档
PASS A2 defense slows the actual first-wave enemy advance
  0%: magnet 0, clones 0, damage 0, SP 0, cold slag rescues 1; 100%: magnet 0.08, clones 2, damage 2, SP 1
(node:80528) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
PASS M0.B furnace split, magnet and finalization follow event-time signal
PASS WP-5B AC-14: 10/10 live-scaling groups
EXIT 0
COMMAND node tests/validate_campaign_wp3_march_friction.mjs
(node:51348) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/damage_calc.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-7 · 战役敌血、零印币冲量、设施锁定和中继状态
PASS AC-8 · 旧券停发、冷压稳定剂、物理回捞、Fever 与专精保阶
PASS WP-3 · 标准局与百层战役的非独立熔炉可在替换页提交
PASS AC-9 · 安全收锤、主动确认超锻、零容错碎裂警示
[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过
(node:51348) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
EXIT 0
COMMAND node tests/validate_campaign_wp5c_ui_controllers.mjs
(node:62188) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/campaign_world_session.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction
PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click
PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening
PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration
(node:62188) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
EXIT 0
COMMAND node tests/validate_v154_skill_synergy_t0_parity.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json

ALL 97/97 V15.4 SKILL SYNERGY T0 PARITY CHECKS PASSED.
(node:32236) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:32236) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
EXIT 0
```

</details>

本轮只修改授权的经济模块、WP-5A 门禁和本报告。保留已有工作区改动，未执行 Git 写操作，未启动开发服务。索引、TODO 和其他规范未改。全仓 `git diff --check` 仍只报告两份既有战役文档的尾随空格。

### WP-2 夹具对齐后复验

经补充授权，仅调整 `tests/validate_campaign_wp2_economy.mjs:367–396` 和本报告。`wp2-r3-route` 保留匿名改线 `15 / 15` 与已作废拾取 `0 / 0`，另断言不同命名空间的具名拾取被拒绝。具名 `30 / 30` 正例迁至 `wp2-r7-named-route`，两笔前置拾取均提供独立的 Boss 遭遇 `sourceId`。

从磁盘原样重跑六条指定 Node 命令，进程均退出 `0`。以下为实测关键输出。

```text
COMMAND node tests/validate_campaign_wp2_economy.mjs
PASS R3 economy v2 reroute: new 15 survives save, same-state void 30 stays 0
PASS R7 economy source isolation: anonymous ledger rejects a named pickup at 0/0, named ledger admits a different source at 30/30
ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).
EXIT 0
COMMAND node tests/validate_campaign_wp5a_runtime.mjs
PASS R7 symmetric receipt reconciliation and live persisted account refresh
EXIT 0
COMMAND node tests/validate_campaign_wp5b_live_scaling.mjs
PASS WP-5B AC-14: 10/10 live-scaling groups
EXIT 0
COMMAND node tests/validate_campaign_wp3_march_friction.mjs
[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过
EXIT 0
COMMAND node tests/validate_campaign_wp5c_ui_controllers.mjs
PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction
PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click
PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening
PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration
EXIT 0
COMMAND node tests/validate_v154_skill_synergy_t0_parity.mjs
ALL 97/97 V15.4 SKILL SYNERGY T0 PARITY CHECKS PASSED.
EXIT 0
```

复验核对 `src/campaign/campaign_meta_economy.js` 与 `tests/validate_campaign_wp5a_runtime.mjs` 的文件哈希，均与对齐前一致。未执行 Git 写操作。

## R8 返工修复（发奖前同步已提交扣款至本地口袋与读异常 Fail-Closed）

已打开的实例在另一实例刻录旧余额 `30` 后，击杀新地标 `boss_glacies@22,13` 现在完整入袋 `15`。六条指定门禁重新实跑，全部退出 `0`。

| 实测场景 | 修前 | 修后 |
|---|---|---|
| B 已缓存口袋 `30`，A 刻录后 B 击杀新地标 Boss | 新入袋 `10`，当刻口袋 / 报价 `40 / 10`，下一回合读档 `10 / 10` | 新入袋 `15`，当刻与下一回合读档均为 `15 / 15` |
| A 刻录后 B 才读档，再击杀同一新地标 Boss | `15 / 15` | `15 / 15` |
| `localStorage.getItem` 抛错或账户 JSON 损坏时尝试领取 | 当刻 `15 / 0` 并留下拾取记录 | 当刻与恢复读取后均为 `0 / 0`，不记录拾取 |

上述分支的银行余额均保持在首次合法刻录后的 `30`。

### 改动文件与行号

| 文件 | 行号 | 改动 |
|---|---|---|
| `src/campaign/campaign_meta_economy.js` | 114–143 | 发奖先读持久账户。读取抛错直接返回 `0`，不回退到旧缓存。成功后更新账户，已有收据、关账或锁定时同步本地口袋和游标，再处理来源与容量。关闭或锁定的口袋不发奖，无历史匿名债游标继续使用既有抵扣流程。 |
| `tests/validate_campaign_wp5a_runtime.mjs` | 1027–1108 | 用真实 Boss 死亡发奖、完好中继、下一回合自动存档与读档复现两个实例。对照先打开与后读档，并验证两类读异常不发奖、不写拾取记录。 |

### 修复前实测

生产代码未修改时运行 `node tests/validate_campaign_wp5a_runtime.mjs`，退出 `1`。脚本在断言失败前记录了两类异常。

```text
CHECK R8 R7_CAP [{"mode":"already_open","bank":30,"cacheBefore":30,"paidRemaining":0,"encounter":"boss_glacies@22,13","newAdmitted":10,"immediate":[40,10],"after":[10,10]},{"mode":"reload_after_carve","bank":30,"cacheBefore":0,"paidRemaining":0,"encounter":"boss_glacies@22,13","newAdmitted":15,"immediate":[15,15],"after":[15,15]}]
CHECK R8 ACCOUNT_READ_FAILURE [{"mode":"getItem throws","immediate":[15,0],"pickupRecorded":true,"afterRecovery":[15,15],"bank":30},{"mode":"invalid JSON","immediate":[15,0],"pickupRecorded":true,"afterRecovery":[15,15],"bank":30}]
AssertionError [ERR_ASSERTION]: already_open
  actual: 10,
  expected: 15,
```

### 修复后实测

额外内存探针验证已结算本局和持久世界已推进至下一世的两种关账状态，发奖均返回 `0`，本地旧口袋清零。

```text
PASS R8 closed pocket settled run
PASS R8 closed pocket newer era
```

以下为六条指定命令的完整实测输出。`EXIT` 为对应进程退出码。

<details>
<summary>展开六条门禁的完整原始输出</summary>

```text
COMMAND node tests/validate_campaign_wp2_economy.mjs
(node:69692) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/cell.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS M0.B economy: invalid carriers rejected, rejected write left 10 intact, post-write interruption recovered one receipt, spend-to-zero replay added 0
PASS M0.B interrupted live update: committed balance 10, same-instance retry credited 0
PASS R2 economy single-cap: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy two-caps: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy saved-15: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
PASS R2 economy fully-discarded-pickup: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve-after-cap: bank 10, replay pocket/quote 30/30, fresh pocket/quote 37/37
PASS R3 economy v2 reroute: new 15 survives save, same-state void 30 stays 0
PASS R7 economy source isolation: anonymous ledger rejects a named pickup at 0/0, named ledger admits a different source at 30/30
PASS R3 economy v1 with new receipt: current run can play, old slot and its v2 resave stay locked at 0/0
PASS R3 economy R1 receipt: stale v1 and v2 slots cannot admit or quote any replayed reward
PASS R3 economy four identical v2 rewards: recorded contributions 15/15/10, the fourth stays void, next 7 is admitted
PASS M0.B settlement: standard balance 9 → 28 (+19); campaign legacy fragment and essence credits 0
PASS AC-3: merge, L1/L2 and true-death balances
PASS AC-4: 40 cap, fidelity, outer relays, purchase isolation and storage failure
PASS AC-5: 25 talents and all signal thresholds
PASS AC-6: real WP-1 death evolution, five steps, persistence and replay
ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).
EXIT 0
COMMAND node tests/validate_campaign_wp5a_runtime.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次
[RunSave] 局内存档已清除
[RunSave] 回合 1 存档成功
[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界
[RunSave] 局内存档已清除
[RunSave] 局内存档已清除
[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 局内存档已清除
[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS M0.B pause and relay race: saved 10, first credit 10, old slot restored 0, both replay entries added 0, balance 10
[RunSave] 成功恢复回合 1 的存档
PASS M0.B spent balance and old pause slot: balance stays 0 and the first-carve receipt is unchanged
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS M0.B debit catch-up: 15 replayed extract absorbed once, 7 fresh extract survives a new pause and resume
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause empty-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause two-carves: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2 reroute: same-state void reward 0/0; alternative 15/15 survives a real pause and load
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-new-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-r1-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2-four-pickups: replay pocket/quote 0/0, next pickup pocket/quote 7/7, bank 40
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
CHECK R4_BOSS {"entity":"boss_11","differentEntity":"boss_27","rounds":[4,5],"bank":15,"sameRound":[0,0],"laterRound":[0,0],"different":[15,15]}
PASS R4 Boss reward identity across pause, round advancement, and a distinct Boss
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
CHECK R5_BOSS {"sameLandmark":{"entities":["boss_11","boss_26"],"balances":[0,0]},"differentLandmark":{"entities":["boss_11","boss_11"],"balances":[15,15]},"missingIdentity":[[0,0],[0,0]],"r3ReceiptReplay":[0,0],"r3PickupKey":"[4,28,30,144,0,15]:1","alignedSameRound":[0,0],"r4ReceiptReplay":[0,0]}
PASS R5 Boss encounter identity across alternate routes, invalid events, and R3 receipt migration
CHECK R6_BOSS_MIGRATION {"firstCarve":{"receiptVersion":2,"legacyPaid":15,"balances":[0,0]},"alignedLater":{"round":5,"slotSpent":15,"receiptSpent":15,"balances":[0,0]},"bank":15}
PASS R6 first carve from an R3 pickup and aligned R3 cross-round replay both stay at 0/0
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 5 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
CHECK R7 RESTORE_OLD_EARNED {"slotSpent":0,"loadedSpent":15,"receiptSpent":15,"balances":[0,0],"reverseGrant":0,"reverseGrantBalances":[0,0],"bank":15}
CHECK R7 ALREADY_OPEN_RUN {"heldSlotSpent":0,"receiptSpent":15,"refreshed":true,"balances":[0,0],"bank":15}
CHECK R7 BOTH_PICKED_BEFORE_CARVE [{"first":"named","beforeRetry":[0,0],"afterRetry":[0,0],"firstRejection":"already_recorded","secondCredit":0,"bank":15},{"first":"anonymous","beforeRetry":[0,0],"afterRetry":[0,0],"firstRejection":"already_recorded","secondCredit":0,"bank":15}]
PASS R7 symmetric receipt reconciliation and live persisted account refresh
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 7 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 10 存档成功
[RunSave] 回合 11 存档成功
[RunSave] 回合 12 存档成功
[RunSave] 成功恢复回合 12 的存档
[RunSave] 成功恢复回合 12 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[RunSave] 回合 13 存档成功
[RunSave] 成功恢复回合 13 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[RunSave] 回合 13 存档成功
[RunSave] 成功恢复回合 13 的存档
[RunSave] 成功恢复回合 12 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[RunSave] 成功恢复回合 12 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
CHECK R8 R7_CAP [{"mode":"already_open","bank":30,"cacheBefore":30,"paidRemaining":0,"encounter":"boss_glacies@22,13","newAdmitted":15,"immediate":[15,15],"after":[15,15]},{"mode":"reload_after_carve","bank":30,"cacheBefore":0,"paidRemaining":0,"encounter":"boss_glacies@22,13","newAdmitted":15,"immediate":[15,15],"after":[15,15]}]
CHECK R8 ACCOUNT_READ_FAILURE [{"mode":"getItem throws","immediate":[0,0],"pickupRecorded":false,"afterRecovery":[0,0],"bank":30},{"mode":"invalid JSON","immediate":[0,0],"pickupRecorded":false,"afterRecovery":[0,0],"bank":30}]
PASS R8 committed debits clear capacity before grant, and unreadable accounts admit no reward
(node:59984) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
EXIT 0
COMMAND node tests/validate_campaign_wp5b_live_scaling.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS campaign same-instance recipe, actual hits, SP, laser, A1 and A2 scaling
PASS campaign elemental temperature uses live pyro and cryo efficiency
PASS signal changes update active and restored combo thresholds without stacking
PASS first-hit charge reads signal at the actual hit, including a shot fired at zero signal
PASS standard mode never reads campaign effects or changes CONFIG
PASS campaign skill-point grant entry retains the dynamic capacity
PASS campaign perfect-clear reward retains the dynamic capacity
PASS campaign round-start grant retains the dynamic capacity
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 成功恢复回合 2 的存档
PASS A2 defense slows the actual first-wave enemy advance
  0%: magnet 0, clones 0, damage 0, SP 0, cold slag rescues 1; 100%: magnet 0.08, clones 2, damage 2, SP 1
PASS M0.B furnace split, magnet and finalization follow event-time signal
PASS WP-5B AC-14: 10/10 live-scaling groups
(node:76020) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
EXIT 0
COMMAND node tests/validate_campaign_wp3_march_friction.mjs
(node:41520) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/damage_calc.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-7 · 战役敌血、零印币冲量、设施锁定和中继状态
PASS AC-8 · 旧券停发、冷压稳定剂、物理回捞、Fever 与专精保阶
PASS WP-3 · 标准局与百层战役的非独立熔炉可在替换页提交
PASS AC-9 · 安全收锤、主动确认超锻、零容错碎裂警示
[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过
(node:41520) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
EXIT 0
COMMAND node tests/validate_campaign_wp5c_ui_controllers.mjs
(node:67568) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/campaign_world_session.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction
PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click
PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening
PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration
(node:67568) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
EXIT 0
COMMAND node tests/validate_v154_skill_synergy_t0_parity.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json

ALL 97/97 V15.4 SKILL SYNERGY T0 PARITY CHECKS PASSED.
(node:33972) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:33972) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
EXIT 0
```

</details>

仅修改授权的经济模块、WP-5A 门禁和本报告。WP-2 夹具未改。真实载体校验、暂停入口和胜利条件均保留。未执行 Git 写操作，未启动开发服务，未改索引、TODO 或其他规范。全仓 `git diff --check` 仍只报告两份既有战役文档的尾随空格。

## R9 返工修复（严格存储判空与可恢复掩码同步）

两处存储异常均已修复，六条指定门禁全数退出 `0`。余额对账以重新读取的持久收据为准，故障期间不发奖、不展示未核实的本地余额，也不清除拾取底账。

| WP-5A 实测场景 | 修前口袋 / 报价 | 修后口袋 / 报价 |
|---|---|---|
| 账户键存在、值为 `''`，旧实例击杀已刻录的 Boss | 当刻 `15 / 15` 且登记拾取，恢复读取后 `15 / 0` | 当刻与恢复后 `0 / 0`，无拾取记录，银行仍为 `15` |
| 缓存 `30` 已由另一实例刻录，分别注入读取抛错和截断 JSON | 两例当刻与恢复报价后均为 `30 / 0` | 两例当刻与恢复报价后均为 `0 / 0`，无拾取记录，银行仍为 `30` |
| 对照组未刻录的合法 `30`，故障期间连续查询报价 | 当刻 `30 / 0`，恢复后 `30 / 30` | 当刻 `0 / 0`，两次掩码仍保留 `30`，恢复后自动回到 `30 / 30`，拾取底账不变 |

### 改动文件与行号

| 文件 | 行号 | 改动 |
|---|---|---|
| `src/campaign/campaign_meta_economy.js` | 31–38、67–72、122–146、214–258、273–289 | 只有缺少账户键才回退，已有键必须解析为对象。读异常时隐藏可见余额并保留原余额与拾取。正常读取时先用保留值和最新收据对账，在同步口袋时一并清除掩码。恢复后直接发奖也先对账，再算 `40` 上限。 |
| `tests/validate_campaign_wp5a_runtime.mjs` | 964–998、1008–1044、1071–1180 | 增加空字符串、已刻录缓存及合法未刻录缓存的对照。保留 R8 发奖前同步用例，不提前调用会同步状态的报价。原 R7 双实例用例仍断言两次重试均未入账，并增加报价已将本地余额同步为零的断言。 |

### 修复前实测

生产代码未修改时运行 `node tests/validate_campaign_wp5a_runtime.mjs`，退出 `1`。首条断言失败前已记录三个场景的读数。

```text
CHECK R9 STORED_EMPTY {"immediate":[15,15],"recovered":[15,0],"pickupRecorded":true,"bank":15}
CHECK R9 PAID_CACHE_READ_FAILURE [{"mode":"getItem throws","cacheBefore":30,"afterGrant":30,"immediate":[30,0],"quotedAvailable":30,"retained":null,"pickupRecorded":false,"afterRecovery":[30,0],"bank":30},{"mode":"invalid JSON","cacheBefore":30,"afterGrant":30,"immediate":[30,0],"quotedAvailable":30,"retained":null,"pickupRecorded":false,"afterRecovery":[30,0],"bank":30}]
CHECK R9 UNPAID_CACHE_READ_FAILURE {"immediate":[30,0],"quotedAvailable":30,"retained":null,"recovered":[30,30],"pickupsPreserved":true,"unverifiedCleared":false}
AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
```

### 修复后实测

额外内存探针验证空字符串、`null`、数组、字符串、布尔值和数字均不会被接受为持久账户。存储恢复后若先发奖而未先报价，已有合法 `30` 仍会参与容量计算，新发的 `15` 只入袋 `10`，口袋为 `40`。

```text
PASS R9 invalid account shapes rejected, and a recovered grant sees the retained 30 before capping at 40
```

下方为六条指定命令的完整输出。`EXIT` 为对应进程退出码。

<details>
<summary>展开六条门禁的完整原始输出</summary>

```text
COMMAND node tests/validate_campaign_wp2_economy.mjs
(node:45868) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/cell.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS M0.B economy: invalid carriers rejected, rejected write left 10 intact, post-write interruption recovered one receipt, spend-to-zero replay added 0
PASS M0.B interrupted live update: committed balance 10, same-instance retry credited 0
PASS R2 economy single-cap: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy two-caps: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy saved-15: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
PASS R2 economy fully-discarded-pickup: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
PASS R2 economy partial-carve-after-cap: bank 10, replay pocket/quote 30/30, fresh pocket/quote 37/37
PASS R3 economy v2 reroute: new 15 survives save, same-state void 30 stays 0
PASS R7 economy source isolation: anonymous ledger rejects a named pickup at 0/0, named ledger admits a different source at 30/30
PASS R3 economy v1 with new receipt: current run can play, old slot and its v2 resave stay locked at 0/0
PASS R3 economy R1 receipt: stale v1 and v2 slots cannot admit or quote any replayed reward
PASS R3 economy four identical v2 rewards: recorded contributions 15/15/10, the fourth stays void, next 7 is admitted
PASS M0.B settlement: standard balance 9 → 28 (+19); campaign legacy fragment and essence credits 0
PASS AC-3: merge, L1/L2 and true-death balances
PASS AC-4: 40 cap, fidelity, outer relays, purchase isolation and storage failure
PASS AC-5: 25 talents and all signal thresholds
PASS AC-6: real WP-1 death evolution, five steps, persistence and replay
ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).
EXIT 0
COMMAND node tests/validate_campaign_wp5a_runtime.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次
[RunSave] 局内存档已清除
[RunSave] 回合 1 存档成功
[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界
[RunSave] 局内存档已清除
[RunSave] 局内存档已清除
[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 局内存档已清除
[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS M0.B pause and relay race: saved 10, first credit 10, old slot restored 0, both replay entries added 0, balance 10
[RunSave] 成功恢复回合 1 的存档
PASS M0.B spent balance and old pause slot: balance stays 0 and the first-carve receipt is unchanged
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS M0.B debit catch-up: 15 replayed extract absorbed once, 7 fresh extract survives a new pause and resume
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause empty-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause two-carves: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2 reroute: same-state void reward 0/0; alternative 15/15 survives a real pause and load
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-new-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-r1-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2-four-pickups: replay pocket/quote 0/0, next pickup pocket/quote 7/7, bank 40
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
CHECK R4_BOSS {"entity":"boss_11","differentEntity":"boss_27","rounds":[4,5],"bank":15,"sameRound":[0,0],"laterRound":[0,0],"different":[15,15]}
PASS R4 Boss reward identity across pause, round advancement, and a distinct Boss
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
CHECK R5_BOSS {"sameLandmark":{"entities":["boss_11","boss_26"],"balances":[0,0]},"differentLandmark":{"entities":["boss_11","boss_11"],"balances":[15,15]},"missingIdentity":[[0,0],[0,0]],"r3ReceiptReplay":[0,0],"r3PickupKey":"[4,28,30,144,0,15]:1","alignedSameRound":[0,0],"r4ReceiptReplay":[0,0]}
PASS R5 Boss encounter identity across alternate routes, invalid events, and R3 receipt migration
CHECK R6_BOSS_MIGRATION {"firstCarve":{"receiptVersion":2,"legacyPaid":15,"balances":[0,0]},"alignedLater":{"round":5,"slotSpent":15,"receiptSpent":15,"balances":[0,0]},"bank":15}
PASS R6 first carve from an R3 pickup and aligned R3 cross-round replay both stay at 0/0
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 5 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
CHECK R7 RESTORE_OLD_EARNED {"slotSpent":0,"loadedSpent":15,"receiptSpent":15,"balances":[0,0],"reverseGrant":0,"reverseGrantBalances":[0,0],"bank":15}
CHECK R7 ALREADY_OPEN_RUN {"heldSlotSpent":0,"receiptSpent":15,"refreshed":true,"balances":[0,0],"bank":15}
CHECK R7 BOTH_PICKED_BEFORE_CARVE [{"first":"named","beforeRetry":[0,0],"afterQuote":0,"afterRetry":[0,0],"firstRejection":"insufficient_extract","firstCredit":0,"secondCredit":0,"bank":15},{"first":"anonymous","beforeRetry":[0,0],"afterQuote":0,"afterRetry":[0,0],"firstRejection":"insufficient_extract","firstCredit":0,"secondCredit":0,"bank":15}]
PASS R7 symmetric receipt reconciliation and live persisted account refresh
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 7 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 10 存档成功
[RunSave] 回合 11 存档成功
[RunSave] 回合 12 存档成功
[RunSave] 成功恢复回合 12 的存档
[RunSave] 成功恢复回合 12 的存档
[RunSave] 成功恢复回合 12 的存档
[RunSave] 成功恢复回合 12 的存档
[RunSave] 成功恢复回合 12 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[RunSave] 回合 13 存档成功
[RunSave] 成功恢复回合 13 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[RunSave] 回合 13 存档成功
[RunSave] 成功恢复回合 13 的存档
[RunSave] 成功恢复回合 12 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[RunSave] 成功恢复回合 12 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
CHECK R8 R7_CAP [{"mode":"already_open","bank":30,"cacheBefore":30,"encounter":"boss_glacies@22,13","newAdmitted":15,"immediate":[15,15],"after":[15,15]},{"mode":"reload_after_carve","bank":30,"cacheBefore":0,"encounter":"boss_glacies@22,13","newAdmitted":15,"immediate":[15,15],"after":[15,15]}]
CHECK R8 ACCOUNT_READ_FAILURE [{"mode":"getItem throws","cacheBefore":0,"afterGrant":0,"immediate":[0,0],"quotedAvailable":0,"retained":0,"pickupRecorded":false,"afterRecovery":[0,0],"bank":30},{"mode":"invalid JSON","cacheBefore":0,"afterGrant":0,"immediate":[0,0],"quotedAvailable":0,"retained":0,"pickupRecorded":false,"afterRecovery":[0,0],"bank":30}]
CHECK R9 STORED_EMPTY {"immediate":[0,0],"recovered":[0,0],"pickupRecorded":false,"bank":15}
CHECK R9 PAID_CACHE_READ_FAILURE [{"mode":"getItem throws","cacheBefore":30,"afterGrant":0,"immediate":[0,0],"quotedAvailable":0,"retained":30,"pickupRecorded":false,"afterRecovery":[0,0],"bank":30},{"mode":"invalid JSON","cacheBefore":30,"afterGrant":0,"immediate":[0,0],"quotedAvailable":0,"retained":30,"pickupRecorded":false,"afterRecovery":[0,0],"bank":30}]
CHECK R9 UNPAID_CACHE_READ_FAILURE {"immediate":[0,0],"quotedAvailable":0,"retained":30,"recovered":[30,30],"pickupsPreserved":true,"unverifiedCleared":true}
PASS R8 committed debits clear capacity before grant, and unreadable accounts admit no reward
PASS R9 invalid account data masks the pocket until valid storage reconciles the retained pickups
(node:61912) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
EXIT 0
COMMAND node tests/validate_campaign_wp5b_live_scaling.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS campaign same-instance recipe, actual hits, SP, laser, A1 and A2 scaling
PASS campaign elemental temperature uses live pyro and cryo efficiency
PASS signal changes update active and restored combo thresholds without stacking
PASS first-hit charge reads signal at the actual hit, including a shot fired at zero signal
PASS standard mode never reads campaign effects or changes CONFIG
PASS campaign skill-point grant entry retains the dynamic capacity
PASS campaign perfect-clear reward retains the dynamic capacity
PASS campaign round-start grant retains the dynamic capacity
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 成功恢复回合 2 的存档
PASS A2 defense slows the actual first-wave enemy advance
  0%: magnet 0, clones 0, damage 0, SP 0, cold slag rescues 1; 100%: magnet 0.08, clones 2, damage 2, SP 1
PASS M0.B furnace split, magnet and finalization follow event-time signal
PASS WP-5B AC-14: 10/10 live-scaling groups
(node:79660) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
EXIT 0
COMMAND node tests/validate_campaign_wp3_march_friction.mjs
(node:78404) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/damage_calc.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-7 · 战役敌血、零印币冲量、设施锁定和中继状态
PASS AC-8 · 旧券停发、冷压稳定剂、物理回捞、Fever 与专精保阶
PASS WP-3 · 标准局与百层战役的非独立熔炉可在替换页提交
PASS AC-9 · 安全收锤、主动确认超锻、零容错碎裂警示
[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过
(node:78404) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
EXIT 0
COMMAND node tests/validate_campaign_wp5c_ui_controllers.mjs
(node:73928) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/campaign_world_session.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction
PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click
PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening
PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration
(node:73928) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
EXIT 0
COMMAND node tests/validate_v154_skill_synergy_t0_parity.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json

ALL 97/97 V15.4 SKILL SYNERGY T0 PARITY CHECKS PASSED.
(node:64388) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:64388) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
EXIT 0
```

</details>

仅修改授权的经济模块、WP-5A 门禁与本报告，WP-2 夹具未改。真实载体校验、暂停和胜利条件均保留。未执行 Git 写操作或启动开发服务，索引、TODO 和其他规范未改。全仓 `git diff --check` 仍只报告两份既有战役文档的尾随空格。
