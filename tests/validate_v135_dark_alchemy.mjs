/**
 * tests/validate_v135_dark_alchemy.mjs — Ver 13.5 暗黑炼金视听质感 + 叙事重命名 + 六合彩 40 球摇 10 齐备放行验收
 *
 * 覆盖四项核心需求：
 *  1. 暗黑炼金哥特室内乐 BGM 引擎 v2（D 和声小调 8 小节进行、圣所 0 电子底鼓、羽管键琴/玻璃琴/管风琴/大提琴/圣咏、8 Boss 全兼容）；
 *  2. 像素暗黑炼金 UI 质感覆盖层（html.art-pixel 硬像素直角与锻铁古铜浮雕 + 修正遗留 11 槽/×0~×4/🎰 文案）；
 *  3. 暗黑炼金叙事统一命名（清除游艺厅/抽奖机/摇奖机，统一为「⚗️ 炼金分馏仪 / 混汞摇球釜 / 十二曜黄铜分馏轮 / 秘银裁定钉盘」）；
 *  4. 第 1 段六合彩 40 球摇球釜物理抽选 10 颗入候审轨，严格保证「出齐了才放行」（rackedCount < N 时绝对闭锁总闸，0 颗提前进水车）。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function makeParam(initial = 0) {
    return {
        value: initial,
        setValueAtTime(v) { this.value = v; return this; },
        linearRampToValueAtTime(v) { this.value = v; return this; },
        exponentialRampToValueAtTime(v) { this.value = v; return this; },
        setTargetAtTime(v) { this.value = v; return this; },
        cancelScheduledValues() { return this; },
    };
}

function makeMockAudioContext() {
    const nodeBase = () => ({
        connect() { return this; },
        disconnect() {},
    });
    return {
        currentTime: 10.0,
        state: 'running',
        sampleRate: 44100,
        resume() { return Promise.resolve(); },
        createGain() { return { ...nodeBase(), gain: makeParam(1) }; },
        createOscillator() {
            return {
                ...nodeBase(),
                type: 'sine',
                frequency: makeParam(440),
                detune: makeParam(0),
                start() {},
                stop() {},
            };
        },
        createBiquadFilter() {
            return {
                ...nodeBase(),
                type: 'lowpass',
                frequency: makeParam(1000),
                Q: makeParam(1),
                gain: makeParam(0),
            };
        },
        createWaveShaper() { return { ...nodeBase(), curve: null, oversample: 'none' }; },
        createDelay() { return { ...nodeBase(), delayTime: makeParam(0.2) }; },
        createStereoPanner() { return { ...nodeBase(), pan: makeParam(0) }; },
        createDynamicsCompressor() {
            return {
                ...nodeBase(),
                threshold: makeParam(-16),
                knee: makeParam(6),
                ratio: makeParam(2.4),
                attack: makeParam(0.01),
                release: makeParam(0.2),
            };
        },
        createBufferSource() {
            return { ...nodeBase(), buffer: null, loop: false, start() {}, stop() {} };
        },
        createConvolver() { return { ...nodeBase(), buffer: null }; },
        createBuffer(ch, len) {
            return {
                numberOfChannels: ch,
                length: len,
                getChannelData() { return new Float32Array(len); },
            };
        },
    };
}

function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

let passed = 0;
function ok(msg) {
    passed++;
    console.log(`[PASS] ${msg}`);
}

// ── 1. 暗黑炼金 BGM 引擎 v2 编曲与音色验证 ──
{
    const { MusicEngine, DARK_ALCHEMY_PROGRESSION } = await import('../src/music_engine.js');
    assert.equal(DARK_ALCHEMY_PROGRESSION.length, 8, '暗黑炼金和声进行必须包含 8 个演进小节');
    assert.equal(DARK_ALCHEMY_PROGRESSION[0].name, 'Dm');
    assert.equal(DARK_ALCHEMY_PROGRESSION[2].name, 'Eb(bII)');
    assert.equal(DARK_ALCHEMY_PROGRESSION[3].name, 'A7b9');

    const ctx = makeMockAudioContext();
    const sm = {
        ctx,
        bgmGain: ctx.createGain(),
        noiseBuffer: ctx.createBuffer(1, 2048),
        muted: false,
        _createReverbNode: () => ctx.createConvolver(),
    };
    const music = new MusicEngine(sm);
    assert.equal(music.rootFreq, 73.42, '默认根音必须锁定 D2 (73.42Hz) 与炼金 SFX 音阶同频');

    // 圣所/工坊模式运行 2 小节（32 步）：必须 0 电子底鼓，但有羽管键琴、玻璃琴、圣咏、钟表滴答
    music.setSceneMode('sanctuary');
    music.setIntensity(0.30);
    music.setBpm(96);
    for (let bar = 0; bar < 2; bar++) {
        music._bar = bar;
        music._onBarStart(ctx.currentTime + bar * 2.5);
        for (let step = 0; step < 16; step++) {
            music._scheduleStep(step, ctx.currentTime + bar * 2.5 + step * 0.15);
        }
    }
    assert.equal(music._stats.kicks, 0, '圣所/工坊模式绝不能出现 4-on-the-floor 电子底鼓');
    assert.ok(music._stats.harpsichord >= 16, `圣所应有充沛羽管键琴分解和弦 (got ${music._stats.harpsichord})`);
    assert.ok(music._stats.glassHarmonica >= 2, `圣所应有幽邃玻璃琴泛音 (got ${music._stats.glassHarmonica})`);
    assert.ok(music._stats.clockTicks >= 8, `圣所应有克制钟表擒纵滴答 (got ${music._stats.clockTicks})`);
    assert.ok(music._stats.choir >= 1, `圣所应有修道院圣咏铺垫 (got ${music._stats.choir})`);
    ok('1a. 暗黑炼金 BGM 圣所模式（D 和声小调 8 小节）：0 电子底鼓，羽管键琴/玻璃琴/圣咏/钟表滴答齐奏');

    // 战斗模式运行 2 小节：战鼓 + 弓弦大提琴 + 铁砧 + 哥特簧管主奏全数触发
    music.setSceneMode('combat');
    music.setIntensity(0.80);
    music.setBpm(118);
    const beforeLead = music._stats.lead;
    const beforeAnvil = music._stats.anvil;
    for (let bar = 2; bar < 4; bar++) {
        music._bar = bar;
        music._onBarStart(ctx.currentTime + bar * 2.0);
        for (let step = 0; step < 16; step++) {
            music._scheduleStep(step, ctx.currentTime + bar * 2.0 + step * 0.12);
        }
    }
    assert.ok(music._stats.kicks > 0, '战斗模式应触发皮革仪式战鼓');
    assert.ok(music._stats.bass > 0, '战斗模式应触发弓弦大提琴低音');
    assert.ok(music._stats.anvil > beforeAnvil, '战斗高潮应触发锻铁炼金砧边击');
    assert.ok(music._stats.lead > beforeLead, '战斗高潮应触发哥特簧管与教堂钟鸣主奏');
    ok('1b. 暗黑炼金 BGM 战斗模式：仪式战鼓、弓弦大提琴、铁砧与哥特簧管主奏无异常触发');

    // 8 Boss 配置全量兼容与速度域校准（110..150 BPM，非 173~188 夜店极速）
    const bosses = ['ignis', 'glacies', 'mikro', 'devourer', 'viridis', 'tesla', 'chimera', 'ouroboros'];
    for (const id of bosses) {
        const applied = music.applyBossProfile(id, { snap: true });
        assert.equal(applied, true, `Boss profile ${id} 应成功加载`);
        assert.ok(music.bpm >= 110 && music.bpm <= 150, `Boss ${id} calm BPM=${music.bpm} 应在暗黑管弦区间 110~150`);
        music._scheduleStep(0, ctx.currentTime);
        music._scheduleStep(2, ctx.currentTime + 0.1);
        music.setRage(true);
        assert.ok(music._bpmTarget >= 115 && music._bpmTarget <= 150, `Boss ${id} rage BPM=${music._bpmTarget} 应在 115~150`);
        music._scheduleStep(4, ctx.currentTime + 0.2);
    }
    music.clearBossProfile();
    assert.equal(music.rootFreq, 73.42, 'clearBossProfile() 应恢复 D2 (73.42Hz) 主调');
    music.riser(0.5);
    music.downlifter(0.5);
    music.impact();
    music.drumFill();
    music.finalCue();
    ok('1c. 全 8 个 Boss profile（常态/狂暴）及过渡特效零报错且速度全部落在暗黑炼金管弦区间');

    const coreSrc = readText('src/core.js');
    assert.ok(coreSrc.includes('const BPM_CALM = 96;') && coreSrc.includes('const BPM_BATTLE = 118;'), 'core.js 速度档位应更新为 96/118/132/144');
    assert.ok(coreSrc.includes("music.setSceneMode('sanctuary')") && coreSrc.includes("music.setSceneMode('combat')"), 'core.js 应联动 setSceneMode');
    ok('1d. src/core.js 自适应速度与场景模式钩子同步完成');
}

// ── 2. 像素暗黑炼金 UI 质感与遗留文案修正验证 ──
{
    const plinkoCss = readText('src/styles/plinko_fusion.css');
    const uiSysSrc = readText('src/ui_system.js');
    const hallSrc = readText('src/ui/workshop_hall_ui.js');
    assert.ok(plinkoCss.includes('[Ver 13.5] 像素暗黑炼金质感统一覆盖层'), 'plinko_fusion.css 缺少 Ver 13.5 像素暗黑炼金覆盖层');
    assert.ok(plinkoCss.includes('html.art-pixel .gacha-shell') && plinkoCss.includes('border-radius: 0 !important'), '缺少像素直角切齐覆盖');
    assert.ok(!uiSysSrc.includes('11槽') && !uiSysSrc.includes('🎰'), 'ui_system.js 仍残留旧 11 槽/🎰 文案');
    assert.ok(
        (hallSrc.includes('12槽倍率') || uiSysSrc.includes('12槽'))
        && (hallSrc.includes('炼金分馏仪') || uiSysSrc.includes('炼金分馏仪')),
        '工坊大厅未更新为 12 槽与分馏文案'
    );
    ok('2. 像素暗黑炼金 CSS 覆盖层与工坊三选一文案修正校验通过');
}

// ── 3. 暗黑炼金叙事统一命名验证 ──
{
    const gachaSrc = readText('src/ui/gacha_ceremony.js');
    assert.ok(!/游艺厅|抽奖机|摇奖机/.test(gachaSrc), 'src/ui/gacha_ceremony.js 不得残留「游艺厅/抽奖机/摇奖机」破坏沉浸感的命名');
    assert.ok(gachaSrc.includes('⚗️ 炼金分馏仪'), '标题必须为「⚗️ 炼金分馏仪」');
    assert.ok(gachaSrc.includes('混汞摇球釜') && gachaSrc.includes('十二曜黄铜分馏轮') && gachaSrc.includes('秘银裁定钉盘'), '三段炼金叙事命名缺失');
    ok('3. 全分馏仪界面与画布叙事命名彻底去游艺厅化，契合暗黑炼金世界观');
}

// ── 4. 第 1 段六合彩 40 球摇出 10 颗 & 严格「出齐了才放行」物理不变量验证 ──
{
    const { createArcadeGachaEngine, simulateArcadeGachaRun } = await import('../src/ui/gacha_ceremony.js');

    // 4a. 逐帧实机模式校验：必须 40 球入釜，逐颗抽出至 10/10 齐备前总闸绝不放行！
    const engine = createArcadeGachaEngine(
        { round: 6, ownedRelics: ['relic_pyro', 'relic_cryo', 'relic_pierce'] },
        { candidateCount: 10, rng: makeRng(1352026) }
    );
    assert.equal(engine.drumTotalCount, 40, '摇球釜初始总球数必须为 40');
    assert.equal(engine.drumBalls.length, 40);
    assert.equal(engine.candidateCount, 10, '默认第一波只摇出 10 颗');
    assert.equal(engine.gateReleased, false, '初始总闸必须闭锁');

    let sawPartialRack = false;
    let sawFullRackStillLocked = false;
    let stepWhenGateOpened = -1;
    let stepWhenRackFull = -1;

    for (let step = 0; step < 3600 && engine.phase !== 'ready'; step++) {
        engine.stepGachaPhysics(1 / 60, true);
        if (engine.rackedCount > 0 && engine.rackedCount < 10) {
            sawPartialRack = true;
            assert.equal(engine.gateReleased, false, `step ${step}: 仅摇出 ${engine.rackedCount}/10 时绝不可开闸放行！`);
            assert.equal(engine.releasedFromShaker, 0, `step ${step}: 未集齐 10 颗前 releasedFromShaker 必须为 0`);
            const premature = engine.balls.filter(b => b.state === 'chute_to_wheel' || b.state === 'wheel_ride' || b.state === 'pinboard');
            assert.equal(premature.length, 0, `step ${step}: 发现 ${premature.length} 颗弹珠未齐备即提前进入水车！`);
        }
        if (engine.rackedCount === 10 && stepWhenRackFull < 0) {
            stepWhenRackFull = step;
        }
        if (engine.rackedCount === 10 && !engine.gateReleased) {
            sawFullRackStillLocked = true; // 10/10 齐备后还有短暂齐备展示停顿再开闸
        }
        if (engine.gateReleased && stepWhenGateOpened < 0) {
            stepWhenGateOpened = step;
            assert.equal(engine.rackedCount, 10, '开闸瞬间候审轨必须严格集齐 10/10 颗');
            assert.equal(engine.drumBalls.filter(db => db.drawn).length, 10, '开闸瞬间 40 球摇球釜必须正好离开 10 颗（剩余 30 颗）');
        }
    }
    assert.equal(engine.phase, 'ready', '分馏仪应在 3600 步内完整走完三段');
    assert.ok(sawPartialRack, '必须经历逐颗出珠排入候审轨的渐进过程');
    assert.ok(sawFullRackStillLocked, '10/10 出齐后应有短暂齐备展示停顿再开闸');
    assert.ok(stepWhenRackFull > 0 && stepWhenGateOpened > stepWhenRackFull, `开闸步(${stepWhenGateOpened}) 必须严格晚于 10/10 齐备步(${stepWhenRackFull})`);
    assert.equal(engine.gateReleasedBeforeFull, false, 'gateReleasedBeforeFull 不变量必须恒为 false');
    ok(`4a. 逐帧物理校验通过：40球摇出10颗（齐备于 step ${stepWhenRackFull}，开闸于 step ${stepWhenGateOpened}，未齐前 0 颗提前放行）`);

    // 4b. 50 组多档位 (N=10 / 15 / 20) 批量无头回归：零提前放行、零卡死、零越界
    for (const N of [10, 15, 20]) {
        for (let i = 0; i < 20; i++) {
            const res = simulateArcadeGachaRun({ round: 4 }, { candidateCount: N, rng: makeRng(9000 + N * 100 + i) });
            assert.equal(res.drumTotalCount, 40, `N=${N} 釜内总球数应为 40`);
            assert.equal(res.extractedCount, N, `N=${N} 抽出数必须严格等于 ${N}`);
            assert.equal(res.rackedCount, N, `N=${N} 入轨齐备数必须严格等于 ${N}`);
            assert.equal(res.gateReleased, true);
            assert.equal(res.gateReleasedBeforeFull, false, `N=${N} seed=${i} 不得提前开闸`);
            assert.equal(res.stuckCount, 0, `N=${N} seed=${i} 不得卡珠`);
            assert.equal(res.outOfBoundsCount, 0, `N=${N} seed=${i} 不得越界`);
            assert.ok(res.finalMarbles.length >= 1, '最终到手至少 1 枚（含余烬保底）');
        }
    }
    ok('4b. 60 组多档位（N=10/15/20）无头批量物理回归：100% 40球入釜、出齐放行、0卡珠、0越界');
}

console.log(`\nALL ${passed} VER 13.5 DARK ALCHEMY CHECKS PASSED.`);
