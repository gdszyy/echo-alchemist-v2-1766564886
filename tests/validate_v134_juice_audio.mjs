/**
 * tests/validate_v134_juice_audio.mjs — Ver 13.4 三大核心需求自动化验真脚本
 *
 * 验证范围：
 *  1) 子弹合成 3D 镜头前慢动作逐颗特写演出（computePlinkoEvolutionPlan + 3D 透视投影 + 零收益直跳 + 旧版字段 100% 兼容）；
 *  2) 抽弹珠三阶段高稀有度慢动作与金光射线（getGachaMarbleRarityTier / Stage 1/2/3 rareSpotlight 实机触发 + 无头蒙特卡洛零干扰）；
 *  3) 炼金共鸣音频引擎 v6（全站唯一 AudioContext 零散消灭 + 补齐全部 combat_system playEffect 缺失分流 + 静音/多声部上限 + 全套新演出音效零异常）。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function walkJsFiles(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkJsFiles(full));
        else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
    }
    return out;
}

function createMulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * 完整 Web Audio API 内存 Spy（供无头 Node 测试 SoundManager v6 信号图、滤波、声部上限与静音）
 */
function installMockWebAudio() {
    const stats = {
        contextsCreated: 0,
        oscillators: 0,
        bufferSources: 0,
        filters: 0,
        gains: 0,
        convolvers: 0,
        panners: 0,
        compressors: 0,
        startedNodes: [],
    };

    const makeAudioParam = (init = 0) => ({
        value: init,
        setValueAtTime(v) { this.value = v; },
        linearRampToValueAtTime(v) { this.value = v; },
        exponentialRampToValueAtTime(v) { this.value = v; },
        setTargetAtTime(v) { this.value = v; },
    });

    class MockAudioNode {
        connect(dest) { return dest; }
        disconnect() {}
    }

    class MockGainNode extends MockAudioNode {
        constructor() {
            super();
            stats.gains += 1;
            this.gain = makeAudioParam(1);
        }
    }

    class MockBiquadFilterNode extends MockAudioNode {
        constructor() {
            super();
            stats.filters += 1;
            this.type = 'lowpass';
            this.frequency = makeAudioParam(1000);
            this.Q = makeAudioParam(1);
            this.gain = makeAudioParam(0);
        }
    }

    class MockStereoPannerNode extends MockAudioNode {
        constructor() {
            super();
            stats.panners += 1;
            this.pan = makeAudioParam(0);
        }
    }

    class MockDynamicsCompressorNode extends MockAudioNode {
        constructor() {
            super();
            stats.compressors += 1;
            this.threshold = makeAudioParam(-24);
            this.knee = makeAudioParam(30);
            this.ratio = makeAudioParam(12);
            this.attack = makeAudioParam(0.003);
            this.release = makeAudioParam(0.25);
        }
    }

    class MockConvolverNode extends MockAudioNode {
        constructor() {
            super();
            stats.convolvers += 1;
            this.buffer = null;
        }
    }

    class MockOscillatorNode extends MockAudioNode {
        constructor() {
            super();
            stats.oscillators += 1;
            this.type = 'sine';
            this.frequency = makeAudioParam(440);
            this.detune = makeAudioParam(0);
            this.onended = null;
        }
        start() { stats.startedNodes.push(this); }
        stop() { /* defer onended for polyphony test unless explicitly flushed */ }
    }

    class MockBufferSourceNode extends MockAudioNode {
        constructor() {
            super();
            stats.bufferSources += 1;
            this.buffer = null;
            this.loop = false;
            this.playbackRate = makeAudioParam(1);
            this.onended = null;
        }
        start() { stats.startedNodes.push(this); }
        stop() {}
    }

    class MockAudioContext {
        constructor() {
            stats.contextsCreated += 1;
            this.sampleRate = 44100;
            this.currentTime = 1.0;
            this.state = 'running';
            this.destination = new MockAudioNode();
        }
        createGain() { return new MockGainNode(); }
        createBiquadFilter() { return new MockBiquadFilterNode(); }
        createStereoPanner() { return new MockStereoPannerNode(); }
        createDynamicsCompressor() { return new MockDynamicsCompressorNode(); }
        createConvolver() { return new MockConvolverNode(); }
        createOscillator() { return new MockOscillatorNode(); }
        createBufferSource() { return new MockBufferSourceNode(); }
        createBuffer(channels, length, sampleRate) {
            const data = Array.from({ length: channels }, () => new Float32Array(length));
            return {
                numberOfChannels: channels,
                length,
                sampleRate,
                duration: length / sampleRate,
                getChannelData: (ch) => data[ch],
            };
        }
        resume() { this.state = 'running'; return Promise.resolve(); }
        suspend() { this.state = 'suspended'; return Promise.resolve(); }
    }

    globalThis.window = globalThis.window || {};
    globalThis.window.AudioContext = MockAudioContext;
    return {
        stats,
        flushEnded() {
            while (stats.startedNodes.length > 0) {
                const n = stats.startedNodes.pop();
                n.onended?.();
            }
        },
    };
}

let passed = 0;
function ok(label) {
    passed += 1;
    console.log(`  ✔ ${label}`);
}

console.log('=== Ver 13.4 3D 合成慢动作 + 抽弹珠金光慢动作 + 炼金音效引擎专项验证 ===');

// ── 1) 全仓零散 AudioContext 审计 ──
{
    const srcFiles = walkJsFiles(path.join(ROOT, 'src'));
    const rogueFiles = [];
    for (const file of srcFiles) {
        const rel = path.relative(ROOT, file).replace(/\\/g, '/');
        if (rel === 'src/audio.js') continue;
        const txt = fs.readFileSync(file, 'utf8');
        // 排除注释中的说明，只检有效代码实例化/引用 window.AudioContext
        const stripped = txt.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        if (/\b(?:AudioContext|webkitAudioContext)\b/.test(stripped)) {
            rogueFiles.push(rel);
        }
    }
    assert.deepEqual(rogueFiles, [], `发现零散本地 AudioContext: ${rogueFiles.join(', ')}`);
    ok('全仓零散 AudioContext 已彻底清除（仅 src/audio.js 持有唯一 AudioContext）');
}

// ── 2) 炼金共鸣音频引擎 v6 全接口 & DSP 链路验真 ──
const mockAudio = installMockWebAudio();
const { SoundManager, audio, _setAudioInstance, ALCHEMY_SCALE_HZ, ensureAudioReady } = await import('../src/audio.js');

{
    assert.equal(ALCHEMY_SCALE_HZ.length, 13, 'D大调五声炼金音阶应包含 13 级音高');
    for (let i = 1; i < ALCHEMY_SCALE_HZ.length; i++) {
        assert.ok(ALCHEMY_SCALE_HZ[i] > ALCHEMY_SCALE_HZ[i - 1], '音阶频率必须严格递增');
    }

    const sm = new SoundManager();
    _setAudioInstance(sm);
    assert.equal(ensureAudioReady(), sm, 'ensureAudioReady 应复用已注入实例');
    assert.equal(mockAudio.stats.contextsCreated, 1, '全局仅创建 1 个 AudioContext');
    assert.equal(sm.dcBlocker.type, 'highpass', '主总线必须包含 28Hz 高通去直流滤波');
    assert.equal(sm.warmthShelf.type, 'highshelf', '主总线必须包含高频柔化 Shelf 滤波');
    assert.ok(sm.compressor, '主总线必须挂载 DynamicsCompressor 限幅保护');
    assert.equal(sm.pegReverbNode.buffer.numberOfChannels, 2, '石室阻尼卷积混响必须为立体声双通道 IR');
    ok('SoundManager v6 主总线（HPF + WarmthShelf + Stereo Damped Reverb + Compressor）拓扑完整');

    // 验证所有 combat_system.js 与旧链路调用的 playEffect key 均真正发声且零异常
    const allEffects = [
        'pyro', 'cryo', 'lightning', 'venom', 'explosion', 'collect',
        'wind', 'sword', 'prism', 'hit', 'kill', 'split', 'powerup',
        'laser', 'magic', 'ice', 'fire', 'bounce', 'pierce', 'scatter', 'multicast',
    ];
    for (const key of allEffects) {
        mockAudio.flushEnded();
        sm.lastPlayTime = {};
        const before = mockAudio.stats.oscillators + mockAudio.stats.bufferSources;
        audio.playEffect(key);
        const after = mockAudio.stats.oscillators + mockAudio.stats.bufferSources;
        assert.ok(after > before, `playEffect('${key}') 必须产生真实多声部发声（非空转）`);
    }
    ok(`全部 ${allEffects.length} 种 playEffect 战斗/元素/超凡音效键均有独立 DSP 发声层`);

    // 验证 Ver 13.4 全部新演出音频接口（熔炉 3D 展示 + 游艺厅抽奖 + 淬火 + UI）
    const beforeNew = mockAudio.stats.oscillators + mockAudio.stats.bufferSources;
    mockAudio.flushEnded();
    sm.lastPlayTime = {};
    audio.playFusionPeg(2, 3, -0.2);
    audio.playFusionSlotLand(0, 0);
    audio.playFusionSlotLand(1, 0.1);
    audio.playFusionSlotLand(2, -0.3);
    audio.playFusionSlotLand(3, 0.5);
    audio.playFusionOrbShowcase('pyro', 0, 3);
    audio.playFusionOrbShowcase('cryo', 1, 2);
    audio.playFusionOrbShowcase('lightning', 2, 1);
    audio.playFusionOrbShowcase('venom', 3, 2);
    audio.playFusionCharge();
    audio.playFusionBurst(8);
    mockAudio.flushEnded();
    sm.lastPlayTime = {};
    audio.playGachaShakerClink(0.8);
    audio.playGachaGateOpen();
    audio.playGachaWheelSlot('open');
    audio.playGachaWheelSlot('locked');
    audio.playGachaWheelSlot('deflect');
    audio.playGachaPinTick(3, 4);
    audio.playGachaRareSlowMo('rare', 1);
    audio.playGachaRareSlowMo('ultra', 2);
    audio.playGachaRareSlowMo('miracle', 2);
    audio.playGachaGoldenReveal('miracle');
    audio.playGachaWinChime(1, false, false);
    audio.playGachaWinChime(1, true, true);
    audio.playGachaEmberPity();
    mockAudio.flushEnded();
    sm.lastPlayTime = {};
    audio.playRefineOutcome(true, true);
    audio.playRefineOutcome(false, false);
    audio.playUiClick('confirm');
    audio.playUiClick('cancel');
    audio.playUiClick('select');
    audio.playUiClick('tap');
    const afterNew = mockAudio.stats.oscillators + mockAudio.stats.bufferSources;
    assert.ok(afterNew - beforeNew >= 40, `Ver 13.4 新演出音频组应生成丰富多层次声部（实得 ${afterNew - beforeNew}）`);
    ok('熔炉 3D 慢动作 / 游艺厅金光慢动作 / 淬火 / 触觉 UI 共 16 组新音效全量无报错发声');

    // 验证静音完全阻断发声
    mockAudio.flushEnded();
    sm.toggleMute();
    assert.equal(sm.muted, true);
    const beforeMute = mockAudio.stats.oscillators + mockAudio.stats.bufferSources;
    audio.playFusionOrbShowcase('pyro', 0, 2);
    audio.playGachaGoldenReveal('miracle');
    audio.playEffect('explosion');
    audio.playHit('normal', 8);
    assert.equal(mockAudio.stats.oscillators + mockAudio.stats.bufferSources, beforeMute, '静音状态下严禁生成新声部');
    sm.toggleMute();
    assert.equal(sm.muted, false);
    ok('静音开关彻底拦截全部新旧演出发声并可无损恢复');

    // 验证并发声部软上限防爆音
    mockAudio.flushEnded();
    sm.lastPlayTime = {};
    for (let i = 0; i < 60; i++) {
        sm._playToneLayer({ type: 'sine', freq: 440 + i, volume: 0.05, duration: 0.2, priority: 'normal' });
    }
    assert.ok(sm._activeVoices <= 28, `并发声部软上限必须 <= 28，实得 ${sm._activeVoices}`);
    mockAudio.flushEnded();
    assert.equal(sm._activeVoices, 0, '声部结束后必须精确归零释放配额');
    ok('并发声部软上限（MAX_ACTIVE_VOICES = 28）与释放回滚验证通过');
}

// ── 3) 子弹合成 3D 慢动作逐颗特写演出验真 ──
const { computePlinkoEvolutionPlan } = await import('../src/ui/plinko_fusion_ui.js');
{
    const simWithGains = {
        gains: { pyro: 3, cryo: 2, bounce: 1, damage: 0 }, // damage=0 熔渣不参演
    };
    const plan = computePlinkoEvolutionPlan(simWithGains);
    assert.equal(plan.skipEvolution, false);
    assert.equal(plan.showcaseEnabled, true, '有收益合成必须开启 3D 镜头前逐颗慢动作展示');
    assert.ok(plan.showcaseSlowMoScale > 0 && plan.showcaseSlowMoScale <= 0.35, `背景慢动作时间缩放应 <= 0.35，实得 ${plan.showcaseSlowMoScale}`);
    assert.equal(plan.showcaseItems.length, 3, '仅展示真正获得增幅的 3 种元素，×0 熔渣必须排除');
    assert.ok(plan.showcaseTotalDuration > plan.totalDuration, '3D 慢动作逐颗特写总时长应大于旧版快速齐飞时长，杜绝“呲溜闪过”');

    for (let i = 0; i < plan.showcaseItems.length; i++) {
        const it = plan.showcaseItems[i];
        assert.ok(it.startSec < it.emergeEndSec, `第 ${i} 颗应有清晰飞近镜头段`);
        assert.ok(it.emergeEndSec < it.hoverEndSec, `第 ${i} 颗应有清晰屏前慢动作悬停晃动段`);
        assert.ok(it.hoverEndSec < it.endSec, `第 ${i} 颗应有优雅回轨归位段`);
        assert.ok((it.hoverEndSec - it.emergeEndSec) >= 0.28, `第 ${i} 颗屏前慢动作停留应 >= 0.28s 保证肉眼清晰读出`);
        if (i > 0) {
            assert.ok(it.startSec >= plan.showcaseItems[i - 1].endSec - 0.001, '每颗元素必须逐个依次飘出，严禁糊成一团同时飞走');
        }
    }
    // 旧版字段 100% 兼容校验（totalGain = 3+2+1 = 6 -> 5..10 颗档位 0.15s/颗）
    assert.equal(plan.orbCount, 6);
    assert.equal(plan.perOrbInterval, 0.15);
    assert.equal(plan.holdPauseSec, 0.28);
    assert.equal(plan.orbs.length, 6);

    // 零收益必须保持直跳结算
    const zeroPlan = computePlinkoEvolutionPlan({
        gains: { pyro: 0, cryo: 0 },
    });
    assert.equal(zeroPlan.skipEvolution, true);
    assert.equal(zeroPlan.showcaseEnabled, false);
    assert.equal(zeroPlan.showcaseItems.length, 0);

    const fusionUiSrc = fs.readFileSync(path.join(ROOT, 'src/ui/plinko_fusion_ui.js'), 'utf8');
    assert.ok(fusionUiSrc.includes('project3D'), 'plinko_fusion_ui.js 必须实装 3D 透视投影函数');
    assert.ok(fusionUiSrc.includes('evoBgTime'), 'plinko_fusion_ui.js 必须实装背景时间膨胀慢动作时钟');
    assert.ok(fusionUiSrc.includes('playFusionOrbShowcase'), 'plinko_fusion_ui.js 必须联动播放 3D 逐颗展示专属音效');
    ok('子弹合成 3D 镜头前慢动作逐颗特写计划、透视投影与旧版兼容契约全部验证通过');
}

// ── 4) 抽弹珠三阶段高稀有度慢动作与金光特效验真 ──
const {
    getGachaMarbleRarityTier,
    isHighRarityGachaBall,
    createArcadeGachaEngine,
    simulateArcadeGachaRun,
} = await import('../src/ui/gacha_ceremony.js');

{
    // 稀有度分级断言
    assert.equal(getGachaMarbleRarityTier({ type: 'pyro', miracle: true }), 'miracle');
    assert.equal(isHighRarityGachaBall({ type: 'pyro', miracle: true }), true);
    for (const u of ['laser', 'explosive', 'echo', 'resonance', 'rainbow', 'matryoshka']) {
        assert.equal(getGachaMarbleRarityTier({ type: u, miracle: false }), 'legendary', `${u} 应判定为 legendary`);
        assert.equal(isHighRarityGachaBall({ type: u }), true);
    }
    for (const r of ['pierce', 'scatter', 'pyro', 'cryo', 'lightning', 'venom']) {
        assert.equal(getGachaMarbleRarityTier({ type: r, miracle: false }), 'rare', `${r} 应判定为 rare`);
        assert.equal(isHighRarityGachaBall({ type: r }), true);
    }
    for (const c of ['white', 'damage', 'bounce']) {
        assert.equal(getGachaMarbleRarityTier({ type: c, miracle: false }), 'common', `${c} 应判定为 common`);
        assert.equal(isHighRarityGachaBall({ type: c }), false);
    }
    ok('抽奖弹珠四组样例（common / rare / legendary / miracle）100% 精准');

    // 实机三阶段高稀有度慢动作触发验证（emitEffects = true）
    const unlockedGame = {
        round: 10,
        unlockedMarbles: ['pyro', 'cryo', 'lightning', 'pierce', 'laser', 'explosive'],
        ownedRelics: [],
    };
    const observedStages = new Set();
    const observedTimeScales = [];

    for (let seed = 1; seed <= 20; seed++) {
        const engine = createArcadeGachaEngine(unlockedGame, {
            rng: createMulberry32(seed * 7919),
            candidateCount: 12,
        });
        let lastTriggerCount = 0;
        let steps = 0;
        while (engine.phase !== 'ready' && steps < 4200) {
            const realDt = 1 / 60;
            if (engine.rareSpotlight.active) {
                engine.rareSpotlight.realTimer += realDt;
                if (engine.rareSpotlight.realTimer >= engine.rareSpotlight.duration) {
                    engine.rareSpotlight.active = false;
                    engine.rareSpotlight.realTimer = 0;
                }
            }
            const physicsDt = engine.rareSpotlight.active
                ? realDt * engine.rareSpotlight.timeScale
                : realDt;
            engine.stepGachaPhysics(physicsDt, true);
            if (engine.rareSpotlight.triggerCount > lastTriggerCount) {
                lastTriggerCount = engine.rareSpotlight.triggerCount;
                observedStages.add(engine.rareSpotlight.stage);
                observedTimeScales.push(engine.rareSpotlight.timeScale);
                assert.ok(
                    engine.rareSpotlight.timeScale > 0 && engine.rareSpotlight.timeScale <= 0.35,
                    `Stage ${engine.rareSpotlight.stage} 慢动作倍率必须 <= 0.35，实得 ${engine.rareSpotlight.timeScale}`
                );
            }
            steps++;
        }
        assert.equal(engine.phase, 'ready', `seed=${seed} 实时慢动作演进必须在步数上限内正常完成`);
        if (observedStages.has(1) && observedStages.has(2) && observedStages.has(3)) break;
    }

    assert.ok(observedStages.has(1), 'Stage 1（骰盅停稳）必须成功触发高稀有度慢动作与金光');
    assert.ok(observedStages.has(2), 'Stage 2（水车通行/顶滑）必须成功触发高稀有度慢动作与金光');
    assert.ok(observedStages.has(3), 'Stage 3（钉盘出货槽）必须成功触发高稀有度慢动作与金光');
    ok(`抽弹珠 Stage 1 / Stage 2 / Stage 3 全部实机触发高稀有度慢动作金光（共记录 ${observedTimeScales.length} 次，慢动作倍率 ${Math.min(...observedTimeScales).toFixed(2)}×–${Math.max(...observedTimeScales).toFixed(2)}×）`);

    // 无头蒙特卡洛隔离验证（emitEffects = false 零干扰、零卡珠）
    for (let s = 1; s <= 40; s++) {
        const res = simulateArcadeGachaRun(unlockedGame, { rng: createMulberry32(s * 3571) });
        assert.equal(res.stuckCount, 0, `无头蒙特卡洛 seed=${s} 不得出现卡珠`);
        assert.equal(res.outOfBoundsCount, 0, `无头蒙特卡洛 seed=${s} 不得越界`);
        assert.ok(res.finalMarbles.length >= 1, `无头蒙特卡洛 seed=${s} 含余烬保底至少出货 1 枚`);
    }
    const headlessEngine = createArcadeGachaEngine(unlockedGame, { rng: createMulberry32(42) });
    let hSteps = 0;
    while (headlessEngine.phase !== 'ready' && hSteps < 3600) {
        headlessEngine.stepGachaPhysics(1 / 60, false);
        hSteps++;
    }
    assert.equal(headlessEngine.rareSpotlight.triggerCount, 0, 'emitEffects=false 无头模式严禁触发视觉慢动作聚光灯');
    ok('无头蒙特卡洛 40 局零卡珠零越界，且 emitEffects=false 彻底隔离视觉慢动作');

    const gachaSrc = fs.readFileSync(path.join(ROOT, 'src/ui/gacha_ceremony.js'), 'utf8');
    assert.ok(gachaSrc.includes("ctx.globalCompositeOperation = 'lighter'"), 'gacha_ceremony.js 必须实装体积旋转金光射线');
    const { GACHA_SPOTLIGHT_PALETTES: palettes } = await import('../src/ui/gacha_ceremony.js');
    assert.equal(palettes.rare.closeup, '蓝光慢动作特写');
    assert.equal(palettes.epic.closeup, '紫光慢动作特写');
    assert.equal(palettes.legendary.closeup, '金光慢动作特写');
    assert.ok(!gachaSrc.includes('稀有金光') && gachaSrc.includes('is-rare-gold'), '金色光效仅供传说以上的出货');
    ok('抽奖射线、特写徽章和托盘按品阶区分蓝光、紫光和金光');
}

console.log(`\nALL ${passed} VER 13.4 JUICE & AUDIO CHECKS PASSED.`);
