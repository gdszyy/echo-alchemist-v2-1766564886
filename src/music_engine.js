/**
 * music_engine.js - 暗黑炼金哥特室内乐与钟表管弦引擎 v2（纯合成 / 零采样 / 零依赖）
 *
 * Ver 13.5 编曲与音色全面重构：
 * - 告别旧版 148 BPM 电子夜店 Psytrance（四踩 club kick + Q=9 酸贝斯 + Q=12 嘶吼）。
 * - 调式与音律：D 和声小调 / D 弗里几亚属调（D2 = 73.42Hz，与 src/audio.js ALCHEMY_SCALE_HZ 同源锁定），
 *   8 小节哥特炼金和声进行：Dm → Dm(add9) → E♭(♭II拿波里) → A7♭9 → Gm → B♭maj7 → E♭/C#dim → A7。
 * - 专属暗黑炼金乐器族（复用 SoundManager 的 AudioContext / bgmGain / noiseBuffer / _createReverbNode）：
 *   1. 大教堂管风琴与大提琴低音持续音（Cathedral Pipe Organ Drone）
 *   2. 炼金羽管键琴 / 鲁特钢片琴分解和弦（Alchemical Harpsichord Pluck）
 *   3. 幽邃玻璃琴（Haunted Glass Harmonica — 烧杯湿指泛音）
 *   4. 暗黑弓弦大提琴低音（Bowed Cello Contrabass — 温润 Q=2.0，零酸噪）
 *   5. 皮革仪式战鼓 / 定音鼓（Leather Ritual War-Drum — 圣所/工坊静音，战斗与 Boss 奏响）
 *   6. 黄铜钟表擒纵滴答（Clockwork Brass Escapement Tick-Tock）& 铁砧边击（Forged Anvil Rim）
 *   7. 双共振峰修道院圣咏合唱（Dual-Formant Cloister Choir）
 *   8. 哥特簧管与大教堂钟鸣主奏（Gothic Pipe-Reed & Cathedral Bell Lead）
 * - 场景自适应：setSceneMode('sanctuary' | 'combat' | 'boss') + setIntensity(0~1) + setThreat(0~1)
 *   + 完整兼容 8 个 Boss 独立配置（ignis / glacies / mikro / devourer / viridis / tesla / chimera / ouroboros）。
 */

/**
 * 8 小节暗黑炼金和声进行（相对 D2 = 73.42Hz 的半音偏移）
 * D Harmonic Minor / Phrygian Dominant: Dm → Dm(add9) → Eb(bII) → A7b9 → Gm → Bbmaj7 → Eb6/C#dim → A7b9
 */
export const DARK_ALCHEMY_PROGRESSION = [
    {
        name: 'Dm',
        rootSemis: 0,
        chord: [0, 3, 7, 12],
        arp: [0, 7, 12, 15, 19, 15, 12, 7,  0, 7, 12, 14, 15, 12, 7, 3],
        bell: 27, // F4
        cello: [0, null, null, 0, null, null, 7, null, 0, null, null, 3, null, null, 7, null],
    },
    {
        name: 'Dm(add9)',
        rootSemis: 0,
        chord: [0, 2, 3, 7],
        arp: [0, 7, 14, 15, 19, 15, 14, 7,  0, 7, 12, 15, 24, 19, 15, 12],
        bell: 26, // E4
        cello: [0, null, null, 0, null, null, 2, null, 3, null, null, 7, null, null, 0, null],
    },
    {
        name: 'Eb(bII)',
        rootSemis: 1,
        chord: [1, 5, 8, 13],
        arp: [1, 8, 13, 17, 20, 17, 13, 8,  1, 8, 13, 15, 17, 13, 8, 5],
        bell: 29, // G4
        cello: [1, null, null, 1, null, null, 8, null, 1, null, null, 5, null, null, 8, null],
    },
    {
        name: 'A7b9',
        rootSemis: 7,
        chord: [7, 11, 14, 20],
        arp: [7, 11, 14, 19, 20, 19, 14, 11,  7, 11, 17, 19, 23, 19, 17, 11],
        bell: 23, // C#4 (leading tone!)
        cello: [7, null, null, 7, null, null, 11, null, 7, null, null, 10, null, null, 7, null],
    },
    {
        name: 'Gm',
        rootSemis: 5,
        chord: [5, 8, 12, 17],
        arp: [5, 12, 17, 20, 24, 20, 17, 12,  5, 12, 17, 19, 20, 17, 12, 8],
        bell: 32, // Bb4
        cello: [5, null, null, 5, null, null, 12, null, 5, null, null, 8, null, null, 12, null],
    },
    {
        name: 'Bbmaj7',
        rootSemis: 8,
        chord: [8, 12, 15, 19],
        arp: [8, 15, 19, 20, 24, 20, 19, 15,  8, 12, 15, 19, 22, 19, 15, 12],
        bell: 31, // A4
        cello: [8, null, null, 8, null, null, 12, null, 8, null, null, 15, null, null, 12, null],
    },
    {
        name: 'Eb/C#dim',
        rootSemis: 1,
        chord: [1, 5, 8, 11],
        arp: [1, 8, 11, 17, 20, 17, 11, 8,  11, 14, 17, 20, 23, 20, 17, 14],
        bell: 29, // G4
        cello: [1, null, null, 1, null, null, 11, null, 11, null, null, 8, null, null, 7, null],
    },
    {
        name: 'A7b9_cadence',
        rootSemis: 7,
        chord: [7, 11, 14, 17],
        arp: [7, 14, 17, 19, 23, 19, 17, 14,  7, 11, 14, 19, 23, 24, 23, 19],
        bell: 24, // D4 resolution anticipation
        cello: [7, null, 7, null, 10, null, 11, null, 7, null, null, 11, null, 14, 7, null],
    },
];

const DEFAULT_ROOT_HZ = 73.42; // D2 — 与 src/audio.js 炼金谐振音阶 D 和声小调严格同频

class MusicEngine {
    /**
     * @param {SoundManager} soundManager - 已初始化的 SoundManager 实例
     */
    constructor(soundManager) {
        this.sm = soundManager;
        this.ctx = soundManager.ctx;
        this.out = soundManager.bgmGain;

        // ── 音乐子主控与合成乐床独立淡入淡出总线（供方案 C AI 分轨无缝交叉淡入淡出）──
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.46;
        this.bedGain = this.ctx.createGain();
        this.bedGain.gain.value = 1.0;
        this.bedGain.connect(this.musicGain);

        // ── 乐器总线 ──
        this._bassGain = 0.58;
        this.drumBus    = this.ctx.createGain(); this.drumBus.gain.value    = 0.62;
        this.bassBus    = this.ctx.createGain(); this.bassBus.gain.value    = this._bassGain;
        this.hatBus     = this.ctx.createGain(); this.hatBus.gain.value     = 0.24; // 钟表擒纵与铁砧
        this.chamberBus = this.ctx.createGain(); this.chamberBus.gain.value = 0.48; // 羽管键琴 + 玻璃琴（核心暗黑炼金声部）
        this.leadBus    = this.ctx.createGain(); this.leadBus.gain.value    = 0.0;  // 哥特簧管与钟鸣主奏
        this.droneBus   = this.ctx.createGain(); this.droneBus.gain.value   = 0.20; // 管风琴持续音 + 修道院圣咏

        // ── 轻度呼吸动态总线（pumpBus）—— 仅在战斗战鼓敲下时产生克制的声场呼吸，而非夜店泵感 ──
        this.pumpBus = this.ctx.createGain(); this.pumpBus.gain.value = 1.0;
        this._pumpDepth = 0.72; // 温润克制（旧版 0.36 为夜店深泵）
        this.pumpBus.connect(this.bedGain);

        // ── 干净低音 Sub 总线（弓弦大提琴基频）──
        this.subBus = this.ctx.createGain(); this.subBus.gain.value = 0.56;
        this.subBus.connect(this.pumpBus);

        this.drumBus.connect(this.bedGain);
        this.hatBus.connect(this.bedGain);

        // ── 过渡特效总线（riser / downlifter / impact / 迫近警报，独立直连 musicGain，AI 分轨激活时仍可叠加转场）──
        this.fxBus = this.ctx.createGain(); this.fxBus.gain.value = 0.85;
        this.fxBus.connect(this.musicGain);

        // ════════════ 暗黑炼金声学机架 ════════════
        // (1) 大提琴温润饱和与 280Hz 清淤 EQ
        this.bassDrive  = this.ctx.createGain(); this.bassDrive.gain.value = 1.05;
        this.bassShaper = this.ctx.createWaveShaper();
        this.bassShaper.curve = this._makeSoftClipCurve(1.45); // 温润电子管饱和，取代旧版 3.0 酸失真
        this.bassShaper.oversample = '2x';
        this.bassEQ = this.ctx.createBiquadFilter();
        this.bassEQ.type = 'peaking';
        this.bassEQ.frequency.value = 280;
        this.bassEQ.Q.value = 1.0;
        this.bassEQ.gain.value = -4.5;
        this.bassBus.connect(this.bassDrive);
        this.bassDrive.connect(this.bassShaper);
        this.bassShaper.connect(this.bassEQ);
        this.bassEQ.connect(this.pumpBus);

        // (2) 炼金石室立体声回声（附点八分 / 八分乒乓延迟，低通 3400Hz 模拟古石墙吸音）
        this.delaySend = this.ctx.createGain(); this.delaySend.gain.value = 0.24;
        const eighth0 = (60 / 96) / 2;
        const dA = this.ctx.createDelay(1.2); dA.delayTime.value = eighth0;
        const dB = this.ctx.createDelay(1.2); dB.delayTime.value = Math.min(1.1, eighth0 * 1.5);
        const dfb = this.ctx.createGain(); dfb.gain.value = 0.34;
        const dLP = this.ctx.createBiquadFilter(); dLP.type = 'lowpass'; dLP.frequency.value = 3400;
        const panL = this.ctx.createStereoPanner(); panL.pan.value = -0.78;
        const panR = this.ctx.createStereoPanner(); panR.pan.value =  0.78;
        this._delayA = dA; this._delayB = dB;
        this.delaySend.connect(dLP);
        dLP.connect(dA);
        dA.connect(dB);
        dB.connect(dfb); dfb.connect(dA);
        dA.connect(panL); dB.connect(panR);
        panL.connect(this.bedGain); panR.connect(this.bedGain);

        this.leadHPF = this.ctx.createBiquadFilter();
        this.leadHPF.type = 'highpass'; this.leadHPF.frequency.value = 140; this.leadHPF.Q.value = 0.7;
        this.leadBus.connect(this.leadHPF);
        this.leadHPF.connect(this.delaySend);
        this.chamberBus.connect(this.delaySend);
        this.hatBus.connect(this.delaySend);

        // (3) 大教堂石砌穹顶 IR 混响（长而温暖，高频暗化 4200Hz）
        this.reverb = soundManager._createReverbNode(1.6, 2.3);
        const wet = this.ctx.createGain(); wet.gain.value = 0.34;
        this._wet = wet;
        this.reverb.connect(this.bedGain);

        this.chamberBus.connect(this.bedGain); // 干声清晰
        this.chamberBus.connect(wet);          // 湿声入穹顶
        this.leadHPF.connect(this.pumpBus);
        this.leadHPF.connect(wet);
        this.droneBus.connect(this.pumpBus);
        this.droneBus.connect(wet);
        this.fxBus.connect(wet);

        this._wetHPF = this.ctx.createBiquadFilter();
        this._wetHPF.type = 'highpass'; this._wetHPF.frequency.value = 260;
        this._wetLPF = this.ctx.createBiquadFilter();
        this._wetLPF.type = 'lowpass'; this._wetLPF.frequency.value = 4200;
        wet.connect(this._wetHPF); this._wetHPF.connect(this._wetLPF); this._wetLPF.connect(this.reverb);

        // (4) 母线温润压缩与模拟胶水
        this.musicComp = this.ctx.createDynamicsCompressor();
        this.musicComp.threshold.value = -16;
        this.musicComp.knee.value = 8;
        this.musicComp.ratio.value = 2.4;
        this.musicComp.attack.value = 0.01;
        this.musicComp.release.value = 0.22;
        this.masterSat = this.ctx.createWaveShaper();
        this.masterSat.curve = this._makeSoftClipCurve(1.3);
        this.masterSat.oversample = '2x';
        this.masterEQ = this.ctx.createBiquadFilter();
        this.masterEQ.type = 'peaking';
        this.masterEQ.frequency.value = 290;
        this.masterEQ.Q.value = 1.0;
        this.masterEQ.gain.value = -2.0;

        this.musicGain.connect(this.masterEQ);
        this.masterEQ.connect(this.musicComp);
        this.musicComp.connect(this.masterSat);
        this.masterSat.connect(this.out);

        // ── 节拍 / 场景 / 调式状态 ──
        this.bpm = 96;             // 暗黑炼金圣所默认庄重速度
        this._bpmTarget = 96;
        this._bpmGlide = 0.06;
        this.rootFreq = DEFAULT_ROOT_HZ; // D2 = 73.42Hz
        this.sceneMode = 'sanctuary';    // 'sanctuary' | 'combat' | 'boss'
        this.intensity = 0.30;
        this.playing = false;
        this._step = 0;
        this._bar = 0;
        this._rootOffset = 0;
        this._nextStepTime = 0;
        this._timer = null;
        this._drone = null;

        this._progression = DARK_ALCHEMY_PROGRESSION;
        this._defaultBassPatterns = DARK_ALCHEMY_PROGRESSION.map((b) => b.cello);
        this._bassPatterns = this._defaultBassPatterns;
        this._activePattern = this._bassPatterns[0];
        this._defaultRootCycle = [0, 0, 1, 7, 5, 8, 1, 7];
        this._rootCycle = this._defaultRootCycle;
        this._defaultLeadNotes = [24, 27, 25, 23, 29, 31, 27, 23]; // D4/F4/Eb4/C#4/G4/A4/F4/C#4
        this._leadNotes = this._defaultLeadNotes;
        this._leadDriveCurve = this._makeSoftClipCurve(1.8);

        // ── Boss profile 兼容层 ──
        this.profile = null;
        this.bossId = null;
        this.section = 'calm';
        this._padChord = [0, 3, 7, 12];
        this._bassFill = 'auto';
        this._sig = {};
        this._drumShaker = true;
        this._drumTom = false;
        this._kickHalf = false;
        this._allowLead = true;
        this._allowOoh = true;
        this._driftCycle = null;
        this._fxCycleDeg = null;
        this._fxCycleIdx = 0;

        // ── 威胁/逼近轴 ──
        this.threat = 0;
        this._baseIntensity = 0.30;
        this._threatZone = 'safe';
        this._approach = null;
        this._threatToBoss = true;

        // ── 可观测声部计数器（供调试与自动化回归验收）──
        this._stats = {
            kicks: 0,
            harpsichord: 0,
            glassHarmonica: 0,
            bass: 0,
            choir: 0,
            lead: 0,
            clockTicks: 0,
            anvil: 0,
        };
    }

    // ─────────────────────────────────────────────
    //  音高与当前小节和声工具
    // ─────────────────────────────────────────────

    _noteFreq(semis) {
        return this.rootFreq * Math.pow(2, (this._rootOffset + semis) / 12);
    }

    /** 相对于主调 D2（不受 _rootOffset 二次叠加）的绝对音阶音高 */
    _absNoteFreq(semis) {
        return this.rootFreq * Math.pow(2, semis / 12);
    }

    _currentBarSpec() {
        return this._progression[this._bar % this._progression.length];
    }

    /** 是否处于工坊/菜单/选卡静谧圣所状态 */
    _isSanctuary() {
        if (this.profile || this.sceneMode === 'boss') return false;
        if (this.sceneMode === 'sanctuary') return this.intensity <= 0.42 && this.threat < 0.35;
        return this.intensity <= 0.36 && this.threat < 0.25;
    }

    /** 切换场景模式：'sanctuary'（工坊/圣所）| 'combat'（战斗）| 'boss'（Boss 决战） */
    setSceneMode(mode) {
        const next = (mode === 'combat' || mode === 'boss') ? mode : 'sanctuary';
        this.sceneMode = next;
        const t = this.ctx.currentTime;
        if (next === 'sanctuary') {
            this.chamberBus.gain.setTargetAtTime(0.54, t, 0.4);
            this.droneBus.gain.setTargetAtTime(0.24, t, 0.4);
            this.drumBus.gain.setTargetAtTime(0.45, t, 0.4);
            this._wet.gain.setTargetAtTime(0.38, t, 0.4);
        } else if (next === 'combat') {
            this.chamberBus.gain.setTargetAtTime(0.44, t, 0.4);
            this.droneBus.gain.setTargetAtTime(0.20, t, 0.4);
            this.drumBus.gain.setTargetAtTime(0.68, t, 0.4);
            this._wet.gain.setTargetAtTime(0.30, t, 0.4);
        } else {
            this.chamberBus.gain.setTargetAtTime(0.46, t, 0.35);
            this.droneBus.gain.setTargetAtTime(0.25, t, 0.35);
            this.drumBus.gain.setTargetAtTime(0.76, t, 0.35);
            this._wet.gain.setTargetAtTime(0.34, t, 0.35);
        }
    }

    // ─────────────────────────────────────────────
    //  效果器工具
    // ─────────────────────────────────────────────

    _makeSoftClipCurve(k = 1.6) {
        const n = 1024, curve = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const x = (i / (n - 1)) * 2 - 1;
            curve[i] = Math.tanh(k * x);
        }
        return curve;
    }

    _syncDelay() {
        if (!this._delayA) return;
        const t = this.ctx.currentTime;
        const eighth = (60 / this.bpm) / 2;
        this._delayA.delayTime.setTargetAtTime(Math.min(1.0, eighth), t, 0.06);
        this._delayB.delayTime.setTargetAtTime(Math.min(1.15, eighth * 1.5), t, 0.06);
    }

    // ─────────────────────────────────────────────
    //  暗黑炼金合成乐器族
    // ─────────────────────────────────────────────

    /**
     * ① 皮革仪式战鼓 / 定音鼓（取代旧版夜店 1200Hz square click 4-on-the-floor kick）
     * 深沉羊皮鼓腔 + 定音鼓五度泛音 + 柔和皮槌瞬态
     */
    playKick(t, gain = 0.85) {
        this._stats.kicks++;
        const c = this.ctx;
        // 鼓腔基频（D2 附近定音下扫）
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(118, t);
        o.frequency.exponentialRampToValueAtTime(44, t + 0.15);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(gain, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        o.connect(g); g.connect(this.drumBus);
        o.start(t); o.stop(t + 0.30);

        // 鼓膜非谐泛音（1.58× 三角波，模拟羊皮框架鼓共振）
        const skin = c.createOscillator(), sg = c.createGain();
        skin.type = 'triangle';
        skin.frequency.setValueAtTime(186, t);
        skin.frequency.exponentialRampToValueAtTime(73.42, t + 0.09);
        sg.gain.setValueAtTime(0.0001, t);
        sg.gain.linearRampToValueAtTime(gain * 0.24, t + 0.004);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        skin.connect(sg); sg.connect(this.drumBus);
        skin.start(t); skin.stop(t + 0.13);

        // 皮槌敲击低频气团（带通 260Hz，零刺耳电子 click）
        if (this.sm.noiseBuffer) {
            const n = c.createBufferSource(); n.buffer = this.sm.noiseBuffer;
            const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 260; bp.Q.value = 1.4;
            const ng = c.createGain();
            ng.gain.setValueAtTime(0.0001, t);
            ng.gain.linearRampToValueAtTime(gain * 0.22, t + 0.003);
            ng.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
            n.connect(bp); bp.connect(ng); ng.connect(this.drumBus);
            n.start(t); n.stop(t + 0.05);
        }
    }

    /**
     * ② 炼金羽管键琴 / 鲁特古琴拨弦（暗黑炼金核心辨识度音色）
     * 锯齿主弦 + 八度三角泛音 + 羽毛拨片瞬态 → 共振低通快扫
     */
    playHarpsichordPluck(t, freq, gain = 0.28, dur = 0.38) {
        this._stats.harpsichord++;
        const c = this.ctx;
        const o1 = c.createOscillator(), o2 = c.createOscillator();
        const filt = c.createBiquadFilter(), body = c.createBiquadFilter(), g = c.createGain();

        o1.type = 'sawtooth';
        o2.type = 'triangle';
        o1.frequency.setValueAtTime(freq, t);
        o2.frequency.setValueAtTime(freq * 2.001, t); // 轻微失谐的八度偶弦（双弦古键琴质感）

        const g2 = c.createGain(); g2.gain.value = 0.34;
        filt.type = 'lowpass';
        filt.Q.value = 2.1;
        filt.frequency.setValueAtTime(Math.min(5400, freq * 7.5), t);
        filt.frequency.exponentialRampToValueAtTime(Math.max(380, freq * 1.9), t + Math.min(0.24, dur * 0.7));

        // 琴箱木质共鸣峰（820Hz 微微抬升，古朴不薄脆）
        body.type = 'peaking';
        body.frequency.value = 820;
        body.Q.value = 1.5;
        body.gain.value = 3.5;

        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(gain, t + 0.004);
        g.gain.exponentialRampToValueAtTime(gain * 0.28, t + 0.09);
        g.gain.exponentialRampToValueAtTime(0.0008, t + dur);

        o1.connect(filt);
        o2.connect(g2); g2.connect(filt);
        filt.connect(body); body.connect(g); g.connect(this.chamberBus);
        o1.start(t); o2.start(t);
        o1.stop(t + dur + 0.04); o2.stop(t + dur + 0.04);

        // 拨片细微木击瞬态
        if (this.sm.noiseBuffer) {
            const p = c.createBufferSource(); p.buffer = this.sm.noiseBuffer;
            const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3100; bp.Q.value = 2.5;
            const pg = c.createGain();
            pg.gain.setValueAtTime(0.0001, t);
            pg.gain.linearRampToValueAtTime(gain * 0.14, t + 0.0015);
            pg.gain.exponentialRampToValueAtTime(0.0005, t + 0.012);
            p.connect(bp); bp.connect(pg); pg.connect(this.chamberBus);
            p.start(t); p.stop(t + 0.018);
        }
    }

    /**
     * ③ 幽邃玻璃琴（Haunted Glass Harmonica — 炼金器皿湿指摩弦泛音）
     * 缓慢涌现的正弦基频 + 晶莹 2×/3× 玻璃泛音 + 轻柔 3.4Hz 呼吸颤音
     */
    playGlassHarmonica(t, freq, dur = 1.45, gain = 0.18) {
        this._stats.glassHarmonica++;
        const c = this.ctx;
        const o1 = c.createOscillator(), o2 = c.createOscillator(), o3 = c.createOscillator();
        const g1 = c.createGain(), g2 = c.createGain(), g3 = c.createGain(), outG = c.createGain();
        const vib = c.createOscillator(), vibG = c.createGain();

        o1.type = 'sine'; o1.frequency.setValueAtTime(freq, t);
        o2.type = 'sine'; o2.frequency.setValueAtTime(freq * 2.002, t);
        o3.type = 'sine'; o3.frequency.setValueAtTime(freq * 3.004, t);
        g1.gain.value = 1.0; g2.gain.value = 0.22; g3.gain.value = 0.06;

        vib.type = 'sine'; vib.frequency.value = 3.4;
        vibG.gain.value = freq * 0.0045;
        vib.connect(vibG); vibG.connect(o1.frequency);

        const attack = Math.min(0.22, dur * 0.25);
        outG.gain.setValueAtTime(0.0001, t);
        outG.gain.linearRampToValueAtTime(gain, t + attack);
        outG.gain.exponentialRampToValueAtTime(0.0008, t + dur);

        o1.connect(g1); o2.connect(g2); o3.connect(g3);
        g1.connect(outG); g2.connect(outG); g3.connect(outG);
        outG.connect(this.chamberBus);

        o1.start(t); o2.start(t); o3.start(t); vib.start(t);
        const stopAt = t + dur + 0.06;
        o1.stop(stopAt); o2.stop(stopAt); o3.stop(stopAt); vib.stop(stopAt);
    }

    /**
     * ④ 暗黑弓弦大提琴低音（Bowed Cello Contrabass，取代旧版 Q=9 酸贝斯）
     * 干净深沉正弦 Sub + 双弓弦大提琴温润共鸣（Q=2.0，零尖刺 squelch）
     */
    playBass(t, freq, dur = 0.26) {
        this._stats.bass++;
        const c = this.ctx;
        const safeDur = Math.max(0.16, dur);

        // ① 干净低音提琴基频（绕过失真，进 subBus）
        const sub = c.createOscillator(), subG = c.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(freq, t);
        subG.gain.setValueAtTime(0.0001, t);
        subG.gain.linearRampToValueAtTime(0.76, t + 0.012);
        subG.gain.exponentialRampToValueAtTime(0.001, t + safeDur);
        sub.connect(subG); subG.connect(this.subBus);
        sub.start(t); sub.stop(t + safeDur + 0.03);

        // ② 弓弦大提琴泛音层（sawtooth + triangle 微微失谐 7 cents → 木质共鸣低通 Q=2.0）
        const oA = c.createOscillator(), oB = c.createOscillator();
        const hp = c.createBiquadFilter(), f = c.createBiquadFilter(), g = c.createGain();
        oA.type = 'sawtooth'; oB.type = 'triangle';
        oA.frequency.setValueAtTime(freq, t);
        oB.frequency.setValueAtTime(freq * 2, t); oB.detune.value = 7;

        hp.type = 'highpass'; hp.frequency.value = 95;
        f.type = 'lowpass'; f.Q.value = 2.0; // 温润弓弦共振（非旧版 Q=9 酸滤波）
        const peak = 460 + this.intensity * 620;
        f.frequency.setValueAtTime(peak, t);
        f.frequency.exponentialRampToValueAtTime(175, t + safeDur * 0.85);

        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.46, t + 0.014); // 弓毛起音，柔和厚重
        g.gain.exponentialRampToValueAtTime(0.001, t + safeDur);

        oA.connect(hp); oB.connect(hp); hp.connect(f); f.connect(g); g.connect(this.bassBus);
        oA.start(t); oB.start(t); oA.stop(t + safeDur + 0.04); oB.stop(t + safeDur + 0.04);
    }

    /** 轻度声场呼吸（仅在战鼓敲响时微压 pumpBus，取代旧版重度夜店侧链） */
    duck(t) {
        const p = this.pumpBus.gain;
        const beat = 60 / this.bpm;
        p.cancelScheduledValues(t);
        p.setValueAtTime(this._pumpDepth, t);
        p.setTargetAtTime(1.0, t, beat * 0.16);
    }

    /**
     * ⑤ 黄铜钟表擒纵滴答（Clockwork Brass Escapement Tick-Tock，取代旧版 7kHz 电子 hi-hat）
     * 契合「炼金分馏仪 / 十二曜黄铜齿轮」暗黑炼金机械质感
     */
    playHat(t, open = false, gain = 0.45) {
        this._stats.clockTicks++;
        const c = this.ctx;
        // 金属擒纵轮微响（两级交替音高模拟 tick / tock）
        const tickFreq = open ? 3680 : 2840;
        const o = c.createOscillator(), og = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(tickFreq, t);
        o.frequency.exponentialRampToValueAtTime(tickFreq * 0.72, t + 0.018);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime(gain * 0.24, t + 0.0015);
        og.gain.exponentialRampToValueAtTime(0.0005, t + 0.022);
        o.connect(og); og.connect(this.hatBus);
        o.start(t); o.stop(t + 0.028);

        if (this.sm.noiseBuffer) {
            const src = c.createBufferSource(); src.buffer = this.sm.noiseBuffer;
            const bp = c.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = open ? 5400 : 4100;
            bp.Q.value = open ? 2.4 : 5.2;
            const g = c.createGain();
            const dur = open ? 0.085 : 0.024;
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(gain * (open ? 0.36 : 0.26), t + 0.002);
            g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
            src.connect(bp); bp.connect(g); g.connect(this.hatBus);
            src.start(t); src.stop(t + dur + 0.02);
        }
    }

    /** ⑥ 炼金沙漏 / 药杵轻刷（Crucible Sand Brush，取代刺耳 9kHz 电子沙锤） */
    playShaker(t) {
        if (!this.sm.noiseBuffer) return;
        const c = this.ctx;
        const src = c.createBufferSource(); src.buffer = this.sm.noiseBuffer;
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5000; bp.Q.value = 2.0;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.075, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.055);
        src.connect(bp); bp.connect(g); g.connect(this.hatBus);
        src.start(t); src.stop(t + 0.07);
    }

    /** ⑦ 锻铁炼金砧边击（Forged Iron Anvil Rim — 战斗重音与 Boss 节拍点缀） */
    playAnvilRim(t, gain = 0.22) {
        this._stats.anvil++;
        const c = this.ctx;
        const freqs = [688, 1142, 1986];
        freqs.forEach((f, idx) => {
            const o = c.createOscillator(), g = c.createGain();
            o.type = idx === 0 ? 'triangle' : 'sine';
            o.frequency.setValueAtTime(f, t);
            const lv = gain * (idx === 0 ? 0.6 : idx === 1 ? 0.32 : 0.16);
            const dur = idx === 0 ? 0.14 : 0.09;
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(lv, t + 0.002);
            g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
            o.connect(g); g.connect(this.hatBus);
            o.start(t); o.stop(t + dur + 0.02);
        });
    }

    /**
     * ⑧ 双共振峰修道院圣咏合唱（Dual-Formant Cloister Choir）
     * 暖三角 + 失谐锯齿 → 双元音共振峰 (420Hz + 960Hz) → 丝滑人声包络
     */
    playOoh(t, freq, dur = 0.65, dest = null) {
        this._stats.choir++;
        const c = this.ctx;
        const oA = c.createOscillator(), oB = c.createOscillator(), oC = c.createOscillator();
        const lp = c.createBiquadFilter(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter();
        const g = c.createGain();

        oA.type = 'sawtooth'; oB.type = 'sawtooth'; oC.type = 'triangle';
        oA.frequency.setValueAtTime(freq, t);
        oB.frequency.setValueAtTime(freq * 1.0045, t);
        oC.frequency.setValueAtTime(freq * 0.996, t);

        lp.type = 'lowpass'; lp.frequency.value = 1150; lp.Q.value = 0.7;
        f1.type = 'peaking'; f1.frequency.value = 420; f1.Q.value = 2.0; f1.gain.value = 6.5; // "oo/ah" 第一共振峰
        f2.type = 'peaking'; f2.frequency.value = 960; f2.Q.value = 2.2; f2.gain.value = 4.5; // 第二共振峰

        const attack = Math.min(0.09, dur * 0.25);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.36, t + attack);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);

        oA.connect(lp); oB.connect(lp); oC.connect(lp);
        lp.connect(f1); f1.connect(f2); f2.connect(g); g.connect(dest || this.droneBus);
        const stopAt = t + dur + 0.06;
        oA.start(t); oB.start(t); oC.start(t);
        oA.stop(stopAt); oB.stop(stopAt); oC.stop(stopAt);
    }

    /**
     * ⑨ 哥特簧管与大教堂钟鸣主奏（保留 playScreech 方法名以 100% 兼容 Boss profile 与 _alarm）
     * 告别旧版 Q=12 酸嘶吼与 7Hz 尖啸，改用 2:1 + 2.756:1 教堂钟泛音 + 4.8Hz 古典揉弦 + 温润簧管滤波
     */
    playScreech(t, carrierFreq, dur = 0.48) {
        this._stats.lead++;
        const c = this.ctx;
        const carrier = c.createOscillator(), bell = c.createOscillator(), vib = c.createOscillator();
        const modGain = c.createGain(), vibGain = c.createGain();
        const shaper = c.createWaveShaper(), filt = c.createBiquadFilter(), g = c.createGain();

        // 簧管基频 + 大教堂钟声泛音调制（2.756:1 钟体金属色，但调制深度克制优美）
        carrier.type = 'sawtooth';
        bell.type = 'sine';
        bell.frequency.setValueAtTime(carrierFreq * 2.756, t);
        modGain.gain.setValueAtTime(carrierFreq * 0.85, t);
        modGain.gain.exponentialRampToValueAtTime(carrierFreq * 0.08, t + dur);
        bell.connect(modGain); modGain.connect(carrier.frequency);

        // 古典管弦揉弦（4.8Hz，柔和富有表现力）
        vib.type = 'sine'; vib.frequency.value = 4.8;
        vibGain.gain.value = carrierFreq * 0.009;
        vib.connect(vibGain); vibGain.connect(carrier.frequency);

        carrier.frequency.setValueAtTime(carrierFreq, t);

        // 温润簧管共振低通（Q=2.8，由明转暗，零刺耳酸噪）
        filt.type = 'lowpass'; filt.Q.value = 2.8;
        filt.frequency.setValueAtTime(Math.min(4800, carrierFreq * 5.2), t);
        filt.frequency.exponentialRampToValueAtTime(Math.max(520, carrierFreq * 1.4), t + dur);

        shaper.curve = this._leadDriveCurve; shaper.oversample = '2x';

        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.24, t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0008, t + dur);

        carrier.connect(shaper); shaper.connect(filt); filt.connect(g); g.connect(this.leadBus);
        const stopAt = t + dur + 0.06;
        carrier.start(t); carrier.stop(stopAt);
        bell.start(t); bell.stop(stopAt);
        vib.start(t); vib.stop(stopAt);
    }

    /** ⑩ 大教堂管风琴持续音（Cathedral Pipe Organ Drone：基音 + 失谐低弦 + 纯五度音栓） */
    _startDrone() {
        const c = this.ctx, t = c.currentTime;
        const oA = c.createOscillator(), oB = c.createOscillator(), oFifth = c.createOscillator();
        const f = c.createBiquadFilter(), g = c.createGain(), fg = c.createGain();
        const lfo = c.createOscillator(), lfoGain = c.createGain();
        const base = this._noteFreq(0) / 2; // D1 = 36.71Hz 教堂踏板低音

        oA.type = 'triangle';
        oB.type = 'sawtooth';
        oFifth.type = 'sine';
        oA.frequency.value = base;
        oB.frequency.value = base * 1.003;
        oFifth.frequency.value = base * 1.498; // 纯五度管风琴音栓
        fg.gain.value = 0.28;

        f.type = 'lowpass'; f.Q.value = 1.6; f.frequency.value = 340;
        lfo.type = 'sine'; lfo.frequency.value = 0.055; // 教堂风箱缓慢呼吸
        lfoGain.gain.value = 110;
        lfo.connect(lfoGain); lfoGain.connect(f.frequency);

        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(1.0, t + 3.2);

        oA.connect(f); oB.connect(f);
        oFifth.connect(fg); fg.connect(f);
        f.connect(g); g.connect(this.droneBus);
        oA.start(t); oB.start(t); oFifth.start(t); lfo.start(t);
        this._drone = { oA, oB, oFifth, lfo, g, f };
    }

    _retuneDrone(t) {
        if (!this._drone) return;
        const base = this._noteFreq(0) / 2;
        const { oA, oB, oFifth } = this._drone;
        oA.frequency.setTargetAtTime(base, t, 0.45);
        oB.frequency.setTargetAtTime(base * (1.003 + this.threat * 0.015), t, 0.45);
        if (oFifth) oFifth.frequency.setTargetAtTime(base * 1.498, t, 0.45);
    }

    _stopDrone() {
        if (!this._drone) return;
        const { oA, oB, oFifth, lfo, g } = this._drone;
        const t = this.ctx.currentTime;
        try {
            g.gain.cancelScheduledValues(t);
            g.gain.setValueAtTime(g.gain.value, t);
            g.gain.linearRampToValueAtTime(0.0001, t + 0.5);
            oA.stop(t + 0.6); oB.stop(t + 0.6);
            if (oFifth) oFifth.stop(t + 0.6);
            lfo.stop(t + 0.6);
        } catch (e) { /* 已停止忽略 */ }
        this._drone = null;
    }

    // ─────────────────────────────────────────────
    //  过渡特效（炼金风箱蓄力 / 沉降 / 铜钟震击 / 定音鼓过门）
    // ─────────────────────────────────────────────

    riser(dur = 1.2) {
        if (this.sm.muted) return;
        const c = this.ctx, t = c.currentTime;
        if (this.sm.noiseBuffer) {
            const src = c.createBufferSource(); src.buffer = this.sm.noiseBuffer; src.loop = true;
            const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.6;
            bp.frequency.setValueAtTime(240, t);
            bp.frequency.exponentialRampToValueAtTime(4200, t + dur);
            const g = c.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.24, t + dur);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.18);
            src.connect(bp); bp.connect(g); g.connect(this.fxBus);
            src.start(t); src.stop(t + dur + 0.25);
        }
        const o = c.createOscillator(), og = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(this._noteFreq(0), t);
        o.frequency.exponentialRampToValueAtTime(this._noteFreq(12), t + dur);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.exponentialRampToValueAtTime(0.11, t + dur);
        og.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.18);
        o.connect(og); og.connect(this.fxBus);
        o.start(t); o.stop(t + dur + 0.25);
    }

    downlifter(dur = 1.0) {
        if (this.sm.muted) return;
        const c = this.ctx, t = c.currentTime;
        if (this.sm.noiseBuffer) {
            const src = c.createBufferSource(); src.buffer = this.sm.noiseBuffer; src.loop = true;
            const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.3;
            bp.frequency.setValueAtTime(3800, t);
            bp.frequency.exponentialRampToValueAtTime(220, t + dur);
            const g = c.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.18, t + 0.08);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            src.connect(bp); bp.connect(g); g.connect(this.fxBus);
            src.start(t); src.stop(t + dur + 0.1);
        }
        const o = c.createOscillator(), og = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(this._noteFreq(12), t);
        o.frequency.exponentialRampToValueAtTime(this._noteFreq(-12), t + dur);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.exponentialRampToValueAtTime(0.09, t + 0.08);
        og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(og); og.connect(this.fxBus);
        o.start(t); o.stop(t + dur + 0.1);
    }

    impact() {
        if (this.sm.muted) return;
        const c = this.ctx, t = c.currentTime;
        // 深沉古钟 + 定音鼓震击
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(110, t);
        o.frequency.exponentialRampToValueAtTime(36.71, t + 0.55);
        g.gain.setValueAtTime(0.75, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
        o.connect(g); g.connect(this.fxBus);
        o.start(t); o.stop(t + 0.70);
        // 铜钟泛音共鸣
        this.playGlassHarmonica(t, this._noteFreq(12), 0.9, 0.14);
        if (this.sm.noiseBuffer) {
            const src = c.createBufferSource(); src.buffer = this.sm.noiseBuffer;
            const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
            const ng = c.createGain();
            ng.gain.setValueAtTime(0.32, t);
            ng.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
            src.connect(lp); lp.connect(ng); ng.connect(this.fxBus);
            src.start(t); src.stop(t + 0.3);
        }
    }

    playTom(t, freq = 146.83, gain = 0.58) {
        const c = this.ctx;
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(freq * 1.28, t);
        o.frequency.exponentialRampToValueAtTime(freq, t + 0.14);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(gain, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        o.connect(g); g.connect(this.drumBus);
        o.start(t); o.stop(t + 0.24);
    }

    drumFill() {
        if (this.sm.muted) return;
        const eighth = 60 / this.bpm / 2, sixteenth = eighth / 2;
        let t = this.ctx.currentTime + 0.02;
        for (let i = 0; i < 8; i++) {
            const fast = i >= 4;
            this.playTom(t, 185 - i * 13, 0.52 + i * 0.03);
            t += fast ? sixteenth : eighth;
        }
    }

    finalCue() {
        if (this.sm.muted) return;
        const beat = 60 / this.bpm;
        const t = this.ctx.currentTime + 0.02;
        this.playOoh(t, this._noteFreq(12), beat * 1.9);
        this.playGlassHarmonica(t, this._noteFreq(24), beat * 2.2, 0.22);
        this.playOoh(t + beat * 0.95, this._noteFreq(19), beat * 2.2); // D→A 庄重教堂收束
    }

    // ─────────────────────────────────────────────
    //  Boss profile 层（暗黑炼金管弦速度重校 116–146 BPM，保留 8 Boss 独特调性与签名）
    // ─────────────────────────────────────────────

    _bossProfiles() {
        return {
            ignis: {       // 熔炉守卫·伊格尼斯：E 弗里几亚 b2/b5（炽烈锻铁）
                bpm: 128, rootHz: 82.41, rootCycle: [0, 0, 1, 0],
                padChord: [0, 1, 7, 12], allowLead: true, allowOoh: false,
                calm: { intensity: 0.55, bassFill: 'straight8',
                        leadNotes: [12, 13, 19, 18], sig: { buildSweep: true } },
                rage: { intensity: 1.0, bpm: 138, bassFill: 'driving16',
                        leadNotes: [18, 13, 18, 19],
                        sig: { buildSweep: true, impactOnEnter: true } },
            },
            glacies: {     // 霜晶缝合怪·格拉西斯：D# 冰晶玻璃琴（清冷锋利）
                bpm: 122, rootHz: 77.78, rootCycle: [0, 0, 0, 0],
                bassPatterns: [[null, 0, 0, 4, null, 0, 7, 0, null, 0, 4, 0, null, 7, 0, 12]],
                padChord: [0, 4, 7, 12], allowLead: false, allowOoh: true,
                calm: { intensity: 0.48, bassFill: 'sparse', sig: { glassBells: true } },
                rage: { intensity: 0.88, bpm: 132, bassFill: 'offbeat',
                        sig: { glassBells: true, vocalChop: true, chopDeg: 1, chopN: 4, chopStep: 4 } },
            },
            mikro: {       // 裂变母体·米克罗：F 和声小调大七度（诡异躁动）
                bpm: 138, rootHz: 87.31, rootCycle: [0, 0, 0, 0],
                bassPatterns: [[null, 0, 10, 0, null, 11, 0, 7, null, 0, 10, 0, null, 7, 0, 11]],
                padChord: [0, 3, 7, 11], leadNotes: [12, 23, 12, 18],
                allowLead: true, allowOoh: false,
                calm: { intensity: 0.62, bassFill: 'offbeat' },
                rage: { intensity: 1.0, bpm: 146, bassFill: 'straight8',
                        sig: { vocalChop: true, chopDeg: 6, chopN: 6, chopStep: 2 } },
            },
            devourer: {    // 贪婪之渊·噬神者：低沉慢拍大管风琴与大提琴雪崩
                bpm: 116, rootHz: 65.41, rootCycle: [0, 0, 0, 0],
                padChord: [0, 3, 7, 12], allowLead: false, allowOoh: true,
                shaker: false, kickHalf: true,
                calm: { intensity: 0.45, bassFill: 'pedal' },
                rage: { intensity: 0.95, bpm: 124, bassFill: 'avalanche', sig: { impactOnEnter: true } },
            },
            viridis: {     // 翠绿共生体·维里迪斯：F 多利亚大六度悬浮圣咏
                bpm: 124, rootHz: 87.31, rootCycle: [0, 0, 0, 0],
                padChord: [0, 9, 12, 9], allowLead: false, allowOoh: true,
                calm: { intensity: 0.52, bassFill: 'pedal' },
                rage: { intensity: 0.88, bpm: 134, bassFill: 'driving16' },
            },
            tesla: {       // 雷霆幻影·特斯拉：F 小调阴沉电弧 + 定音鼓反拍
                bpm: 132, rootHz: 87.31, rootCycle: [0, 0, 0, 0],
                bassPatterns: [[null, 0, 0, 8, null, 0, 5, 0, null, 0, 8, 0, null, 5, 0, 0]],
                padChord: [0, 3, 7, 12], allowLead: true, allowOoh: false,
                calm: { intensity: 0.58, bassFill: 'offbeat', leadNotes: [12, 19, 17, 12] },
                rage: { intensity: 1.0, bpm: 142, bassFill: 'driving16',
                        leadNotes: [18, 23, 12, 19], sig: { tomRoll: true } },
            },
            chimera: {     // 混沌融合体·奇美拉：E↔D# 半音失稳哥特快板
                bpm: 142, rootHz: 82.41, rootCycle: [0, 0, -1, 0],
                bassPatterns: [[null, 0, 0, 0, null, 0, 11, 0, null, 0, 0, 0, null, 7, 0, 6]],
                padChord: [0, 3, 6, 12], allowLead: true, allowOoh: false,
                calm: { intensity: 0.62, bassFill: 'offbeat', driftCycle: [0, 0, -1, 0],
                        leadNotes: [18, 12, 18, 15] },
                rage: { intensity: 1.0, bpm: 146, bassFill: 'offbeat', driftCycle: [-1, 0, -1, -1],
                        leadNotes: [18, 15, 18, 18], sig: { burstImpact: true } },
            },
            ouroboros: {   // 永恒回声·奥罗波罗斯：D# 庄严循环动机 + 五度教堂和弦
                bpm: 118, rootHz: 77.78, rootCycle: [0, 0, 0, 0],
                padChord: [0, 1, 9, 6], allowLead: false, allowOoh: true,
                fxCycleDeg: [1, 6, 9],
                calm: { intensity: 0.48, bassFill: 'pedal', sig: { fxCycle: true, fxPeriod: 8 } },
                rage: { intensity: 0.92, bpm: 128, bassFill: 'pedal',
                        sig: { fxCycle: true, fxPeriod: 2, fifthStab: true } },
            },
        };
    }

    applyBossProfile(bossId, opts = {}) {
        const P = this._bossProfiles()[bossId];
        if (!P) {
            this.clearBossProfile();
            return false;
        }
        this.profile = P;
        this.bossId = bossId;
        this.setSceneMode('boss');
        if (P.rootHz) this.setRootFreq(P.rootHz);
        if (P.bassPatterns) { this._bassPatterns = P.bassPatterns; this._activePattern = P.bassPatterns[0]; }
        if (P.rootCycle) this._rootCycle = P.rootCycle;
        this._padChord = P.padChord || [0, 3, 7, 12];
        this._fxCycleDeg = P.fxCycleDeg || null;
        this._fxCycleIdx = 0;
        this._kickHalf = !!P.kickHalf;
        const snap = !!opts.snap;
        if (P.bpm) { snap ? this.setBpm(P.bpm) : this.glideBpm(P.bpm); }
        this.setSection(opts.section || 'calm', snap);
        return true;
    }

    /** 退出 Boss 配置，恢复 D2 暗黑炼金 8 小节哥特和声进行 */
    clearBossProfile() {
        this.profile = null;
        this.bossId = null;
        this.section = 'calm';
        this._bassFill = 'auto';
        this._sig = {};
        this._drumShaker = true;
        this._drumTom = false;
        this._kickHalf = false;
        this._allowLead = true;
        this._allowOoh = true;
        this._driftCycle = null;
        this._fxCycleDeg = null;
        this._bassPatterns = this._defaultBassPatterns;
        this._activePattern = this._bassPatterns[0];
        this._rootCycle = this._defaultRootCycle;
        this._leadNotes = this._defaultLeadNotes;
        this._padChord = [0, 3, 7, 12];
        this.setRootFreq(DEFAULT_ROOT_HZ);
        this._retuneDrone(this.ctx.currentTime);
    }

    setSection(sec, snap = false) {
        this.section = (sec === 'rage') ? 'rage' : 'calm';
        if (!this.profile) return;
        const P = this.profile, S = P[this.section] || {};
        this._bassFill   = S.bassFill || P.bassFill || 'auto';
        this._sig        = S.sig || {};
        this._drumShaker = (S.shaker !== undefined) ? S.shaker : (P.shaker !== undefined ? P.shaker : true);
        this._drumTom    = !!S.tom;
        this._allowLead  = (S.allowLead !== undefined) ? S.allowLead : (P.allowLead !== false);
        this._allowOoh   = (S.allowOoh  !== undefined) ? S.allowOoh  : (P.allowOoh === true);
        this._driftCycle = S.driftCycle || P.driftCycle || null;
        if (S.leadNotes) this._leadNotes = S.leadNotes;
        else if (P.leadNotes) this._leadNotes = P.leadNotes;
        if (S.intensity !== undefined) this.setIntensity(S.intensity);
        const bpm = S.bpm || P.bpm;
        if (bpm) { snap ? this.setBpm(bpm) : this.glideBpm(bpm); }
        const needLead = this._allowLead ||
            this._sig.glassBells || this._sig.fxCycle || this._sig.fifthStab || this._sig.vocalChop;
        const t = this.ctx.currentTime;
        const leadByInt = this.intensity > 0.55 ? (this.intensity - 0.55) / 0.45 : 0;
        this.leadBus.gain.setTargetAtTime(Math.max(leadByInt, needLead ? 0.5 : 0), t, 0.4);
        if (this._sig.impactOnEnter) this.impact();
    }

    setRage(on) { this.setSection(on ? 'rage' : 'calm'); }

    _scheduleBass(s, t, barSpec) {
        const fill = this._bassFill || 'auto';
        const I = this.intensity;
        const stepDur = 60 / this.bpm / 4;
        switch (fill) {
            case 'pedal':
                if (s % 4 === 0) this.playBass(t, this._noteFreq(0), stepDur * 2.4);
                else if (s % 2 === 0 && I > 0.55) this.playBass(t, this._noteFreq(0), stepDur * 1.4);
                else if (I > 0.85) this.playBass(t, this._noteFreq(0), stepDur * 1.1);
                return;
            case 'avalanche':
            case 'driving16':
                this.playBass(t, this._noteFreq(0), stepDur * 1.15);
                return;
            case 'straight8':
                if (s % 2 === 0) this.playBass(t, this._noteFreq(0), stepDur * 1.6);
                return;
            case 'sparse':
                if (s % 4 === 2) this.playBass(t, this._noteFreq(0), stepDur * 2.2);
                else if (s % 2 === 0 && I > 0.7) this.playBass(t, this._noteFreq(0), stepDur * 1.4);
                return;
            default: {
                if (this.profile) {
                    const off = this._activePattern[s];
                    if (off !== null && off !== undefined && this._bassStepActive(s)) {
                        this.playBass(t, this._noteFreq(off), stepDur * 1.7);
                    }
                    return;
                }
                // 通用暗黑炼金大提琴声部：严格走 8 小节哥特和声进行
                const semi = barSpec.cello[s];
                if (semi !== null && semi !== undefined) {
                    const isSanct = this._isSanctuary();
                    if (!isSanct || s === 0 || s === 8) {
                        this.playBass(t, this._absNoteFreq(semi), stepDur * (isSanct ? 4.2 : 2.1));
                    }
                }
            }
        }
    }

    _scheduleSignatures(s, t, phrase) {
        const sig = this._sig;
        if (!sig) return;
        if (sig.fxCycle && this._fxCycleDeg && s % (sig.fxPeriod || 4) === 0) {
            const deg = this._fxCycleDeg[this._fxCycleIdx % this._fxCycleDeg.length];
            this._fxCycleIdx++;
            this.playScreech(t, this._noteFreq(12 + deg), 0.52);
        }
        if (sig.vocalChop && s % (sig.chopStep || 4) === 2) {
            const deg = (sig.chopDeg !== undefined) ? sig.chopDeg : 6;
            this._vocalChop(t, this._noteFreq(24 + deg), sig.chopN || 6, (60 / this.bpm) * 0.5);
        }
        if (sig.glassBells && s % 4 === 2) {
            const deg = this._padChord[phrase % this._padChord.length];
            this._glassBell(t, this._noteFreq(24 + deg));
        }
        if (sig.fifthStab && (s === 4 || s === 12)) {
            this.playScreech(t, this._noteFreq(19), 0.22);
        }
        if (sig.tomRoll && s % 4 === 3) {
            this.playTom(t, 146.83, 0.5);
        }
    }

    _vocalChop(t, freq, n = 6, span = 0.3) {
        const dt = span / Math.max(1, n);
        for (let i = 0; i < n; i++) {
            this.playOoh(t + i * dt, freq, dt * 0.9, this.leadBus);
        }
    }

    _glassBell(t, freq) {
        this.playGlassHarmonica(t, freq, 0.9, 0.22);
    }

    // ─────────────────────────────────────────────
    //  调度器（lookahead）+ 8 小节暗黑炼金编曲排程
    // ─────────────────────────────────────────────

    _onBarStart(t) {
        this._activePattern = this._bassPatterns[this._bar % this._bassPatterns.length];

        let newOffset;
        if (this.profile) {
            const phrase = Math.floor(this._bar / 4);
            const cycle = this._driftCycle || this._rootCycle;
            newOffset = cycle[phrase % cycle.length];
        } else {
            // 每小节跟随 8 小节暗黑炼金和声进行平稳移根（Dm → Dm9 → Eb → A7b9 → Gm → Bb → Eb/C# → A7）
            newOffset = this._currentBarSpec().rootSemis;
        }
        if (newOffset !== this._rootOffset) {
            this._rootOffset = newOffset;
            this._retuneDrone(t);
        }

        if (this._sig) {
            if (this._sig.buildSweep && this._bar % 8 === 0 && this._bar > 0) {
                this.riser((60 / this.bpm) * 2);
            }
            if (this._sig.burstImpact && this._bar % 6 === 2) {
                this.impact();
            }
        }
    }

    _bassStepActive(s) {
        const sub = s % 4;
        const rank = sub === 2 ? 0.15 : (sub === 3 ? 0.4 : 0.7);
        return this.intensity >= rank;
    }

    _scheduleStep(s, t) {
        if (this.sm.muted) return;

        const phrase = Math.floor(this._bar / 4);
        const barSpec = this._currentBarSpec();
        const isSanct = this._isSanctuary();
        const stepDur = 60 / this.bpm / 4;

        // ── 1. 皮革仪式战鼓（圣所静默 0 电子底鼓；战斗为 1/3 拍庄严仪式鼓 + 附点切分；Boss 加密）──
        if (!isSanct) {
            let kickOn = false;
            if (this.profile) {
                kickOn = this._kickHalf ? (s === 0 || s === 8) : (s % 4 === 0);
            } else if (this.intensity >= 0.78) {
                kickOn = (s === 0 || s === 6 || s === 8 || s === 12); // 紧张推动仪式节奏
            } else {
                kickOn = (s === 0 || s === 8 || (s === 14 && this._bar % 2 === 1)); // 庄严 1/3 拍战鼓
            }
            if (kickOn) {
                this.playKick(t, s === 0 ? 0.90 : 0.72);
                this.duck(t);
            }
        }

        // ── 2. 加速心跳（威胁迫近）──
        if (this.threat > 0.2) {
            const hb = this.threat < 0.4 ? 8 : this.threat < 0.65 ? 4 : this.threat < 0.85 ? 2 : 1;
            if (s % hb === 0) this._heartbeat(t, 0.28 + this.threat * 0.48);
        }

        // ── 3. 第 8 小节末定音鼓过门 ──
        if (!isSanct && this._bar % 8 === 7 && this.intensity > 0.5 && s >= 12) {
            this.playTom(t, 175 - (s - 12) * 18, 0.55);
        }

        // ── 4. 暗黑弓弦大提琴低音 ──
        this._scheduleBass(s, t, barSpec);

        // ── 5. 炼金羽管键琴巴洛克分解和弦（暗黑炼金第一听觉名片）──
        if (isSanct) {
            // 圣所/工坊：优雅从容的八分音符巴洛克分解和弦 + 第 0/8 步玻璃琴飘缈泛音
            if (s % 2 === 0) {
                const semi = barSpec.arp[s];
                const accent = (s === 0 || s === 8) ? 0.30 : (s % 4 === 0 ? 0.23 : 0.17);
                this.playHarpsichordPluck(t, this._absNoteFreq(12 + semi), accent, stepDur * 2.8);
            }
            if (s === 0) {
                this.playGlassHarmonica(t, this._absNoteFreq(barSpec.bell), stepDur * 10, 0.17);
            } else if (s === 8 && this._bar % 2 === 1) {
                this.playGlassHarmonica(t, this._absNoteFreq(barSpec.bell + 5), stepDur * 7, 0.12);
            }
        } else {
            // 战斗 / Boss：十六分或八分哥特羽管键琴紧迫固定低音/分解和弦
            const playArp = (this.intensity > 0.68) ? true : (s % 2 === 0);
            if (playArp) {
                const semi = this.profile
                    ? this._padChord[(s + this._bar) % this._padChord.length] + 12
                    : barSpec.arp[s] + 12;
                const freq = this.profile ? this._noteFreq(semi) : this._absNoteFreq(semi);
                const vel = (s % 4 === 0) ? 0.25 : 0.15;
                this.playHarpsichordPluck(t, freq, vel, stepDur * 1.9);
            }
            // 每 2 小节起始一记幽邃玻璃琴泛音点染神秘感
            if (s === 0 && this._bar % 2 === 0) {
                this.playGlassHarmonica(t, this._absNoteFreq(barSpec.bell), stepDur * 8, 0.13);
            }
        }

        // ── 6. 黄铜钟表擒纵滴答 & 药杵沙刷 & 铁砧边击 ──
        if (isSanct) {
            // 圣所：克制的四分/反拍机械钟表滴答（暗示炼金分馏仪精密运转）
            if (s % 4 === 0) this.playHat(t, s === 8, 0.22);
        } else if (this.intensity > 0.15) {
            if (this.intensity > 0.72) {
                if (s % 2 === 0) this.playHat(t, s % 4 === 2, 0.42);
                if (this._drumShaker && s % 2 === 1) this.playShaker(t);
                if (s === 12) this.playAnvilRim(t, 0.22); // 第 4 拍铁砧重音
            } else if (this.intensity > 0.42) {
                if (s % 2 === 0) this.playHat(t, s % 4 === 2, 0.34);
                if (s === 12 && this._bar % 2 === 1) this.playAnvilRim(t, 0.16);
            } else {
                if (s % 4 === 2) this.playHat(t, true, 0.26);
            }
        }

        // ── 7. 修道院双共振峰圣咏合唱 ──
        if (this._allowOoh) {
            if (isSanct) {
                // 圣所：每 2 小节铺一次辽阔轻柔的教堂圣咏和弦长音
                if (s === 0 && this._bar % 2 === 0) {
                    const deg = barSpec.chord[1]; // 三音营造暗小调悲壮氛围
                    this.playOoh(t, this._absNoteFreq(12 + deg), stepDur * 12);
                }
            } else if (this.intensity > 0.48) {
                const chord = this.profile ? this._padChord : barSpec.chord;
                if (this.intensity > 0.78) {
                    if (s % 4 === 0) {
                        const deg = chord[(s / 4) % chord.length];
                        const freq = this.profile ? this._noteFreq(12 + deg) : this._absNoteFreq(12 + deg);
                        this.playOoh(t, freq, stepDur * 3.8);
                    }
                } else if (s === 0 || s === 8) {
                    const deg = chord[(this._bar + (s === 8 ? 2 : 1)) % chord.length];
                    const freq = this.profile ? this._noteFreq(12 + deg) : this._absNoteFreq(12 + deg);
                    this.playOoh(t, freq, stepDur * 6.5);
                }
            }
        }

        // ── 8. 哥特簧管与大教堂钟鸣主奏（战斗高潮 / Boss）──
        if (!isSanct && this._allowLead && this.intensity > 0.60) {
            const note = this._leadNotes[this._bar % this._leadNotes.length];
            const leadFreq = this.profile ? this._noteFreq(note) : this._absNoteFreq(note);
            if (s === 0 || s === 12) {
                this.playScreech(t, leadFreq, stepDur * 4.0);
            }
            if (phrase % 2 === 1 && s === 6) {
                const ansFreq = this.profile ? this._noteFreq(note - 3) : this._absNoteFreq(note - 2);
                this.playScreech(t, ansFreq, stepDur * 3.2);
            }
        }

        // ── 9. Boss 专属签名声部 ──
        if (this.profile) this._scheduleSignatures(s, t, phrase);
    }

    _scheduler() {
        const ahead = 0.1;
        if (this.bpm !== this._bpmTarget) {
            this.bpm += (this._bpmTarget - this.bpm) * this._bpmGlide;
            if (Math.abs(this._bpmTarget - this.bpm) < 0.25) {
                this.bpm = this._bpmTarget;
                this._syncDelay();
            }
        }
        const stepDur = 60 / this.bpm / 4;
        while (this._nextStepTime < this.ctx.currentTime + ahead) {
            if (this._step === 0) this._onBarStart(this._nextStepTime);
            this._scheduleStep(this._step, this._nextStepTime);
            this._nextStepTime += stepDur;
            this._step++;
            if (this._step >= 16) { this._step = 0; this._bar++; }
        }
        this._timer = setTimeout(() => this._scheduler(), 25);
    }

    // ─────────────────────────────────────────────
    //  公共控制
    // ─────────────────────────────────────────────

    start() {
        if (this.playing) return;
        if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} }
        this.playing = true;
        this._step = 0;
        this._bar = 0;
        this._rootOffset = 0;
        this._activePattern = this._bassPatterns[0];
        this._nextStepTime = this.ctx.currentTime + 0.06;
        this._startDrone();
        this._startApproach();
        this._applyThreatToDrone();
        this._scheduler();
    }

    stop() {
        if (!this.playing) return;
        this.playing = false;
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        this._stopDrone();
        this._stopApproach();
    }

    setIntensity(v) {
        this._baseIntensity = Math.max(0, Math.min(1, v));
        this._applyIntensity();
    }

    _applyIntensity() {
        this.intensity = Math.max(this._baseIntensity, this.threat * 0.8);
        const t = this.ctx.currentTime;
        const lead = this.intensity > 0.55 ? (this.intensity - 0.55) / 0.45 : 0;
        this.leadBus.gain.setTargetAtTime(lead * 0.85, t, 0.5);
        this.bassDrive.gain.setTargetAtTime(0.95 + this.intensity * 0.45, t, 0.5);
        this.delaySend.gain.setTargetAtTime(0.20 + this.intensity * 0.14, t, 0.5);
        // 温润呼吸深度（战斗 0.72 → 危机 0.58，避免抽风式 EDM 泵压）
        this._pumpDepth = (0.78 - this.intensity * 0.14) - this.threat * 0.06;
    }

    // ─────────────────────────────────────────────
    //  威胁/逼近轴
    // ─────────────────────────────────────────────

    setThreat(p) {
        this.threat = Math.max(0, Math.min(1, p));
        this._applyIntensity();
        this._rideApproach();
        this._applyThreatToDrone();
        this._updateThreatZone();
    }

    setThreatToBoss(on) { this._threatToBoss = !!on; }

    _startApproach() {
        if (this._approach) return;
        const c = this.ctx, t = c.currentTime;
        const src = c.createBufferSource();
        src.buffer = this.sm.noiseBuffer; src.loop = true;
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.value = 4.2; bp.frequency.value = 280;
        const g = c.createGain(); g.gain.value = 0.0001;
        src.connect(bp); bp.connect(g); g.connect(this.fxBus);
        const sine = c.createOscillator();
        sine.type = 'sine'; sine.frequency.value = 1400;
        const sg = c.createGain(); sg.gain.value = 0.0001;
        sine.connect(sg); sg.connect(this.fxBus);
        src.start(t); sine.start(t);
        this._approach = { src, bp, g, sine, sg };
    }

    _stopApproach() {
        if (!this._approach) return;
        const { src, sine } = this._approach;
        const t = this.ctx.currentTime;
        try { src.stop(t + 0.05); sine.stop(t + 0.05); } catch (e) {}
        this._approach = null;
    }

    _rideApproach() {
        if (!this._approach) return;
        const { bp, g, sine, sg } = this._approach;
        const t = this.ctx.currentTime, p = this.threat;
        bp.frequency.setTargetAtTime(280 + p * p * 2600, t, 0.25);
        g.gain.setTargetAtTime(p < 0.05 ? 0.0001 : 0.04 + p * 0.18, t, 0.25);
        sine.frequency.setTargetAtTime(1400 + p * 2800, t, 0.25);
        sg.gain.setTargetAtTime(p < 0.45 ? 0.0001 : (p - 0.45) * 0.06, t, 0.25);
    }

    _applyThreatToDrone() {
        if (!this._drone) return;
        const base = this._noteFreq(0) / 2;
        this._drone.oB.frequency.setTargetAtTime(base * (1.003 + this.threat * 0.015), this.ctx.currentTime, 0.3);
    }

    _zoneOf(p) { return p >= 0.85 ? 'critical' : p >= 0.6 ? 'danger' : p >= 0.3 ? 'caution' : 'safe'; }

    _updateThreatZone() {
        const z = this._zoneOf(this.threat);
        if (z === this._threatZone) return;
        const order = { safe: 0, caution: 1, danger: 2, critical: 3 };
        const dir = order[z] > order[this._threatZone] ? 'in' : 'out';
        this._threatZone = z;
        this.onThreatZone(z, dir);
    }

    onThreatZone(zone, dir) {
        if (dir === 'in') {
            if (zone === 'caution') this.riser(0.8);
            else if (zone === 'danger') this.impact();
            else if (zone === 'critical') {
                this.impact();
                this._alarm();
                if (this._threatToBoss && this.profile) this.setRage(true);
            }
        } else {
            this.downlifter(0.7);
        }
    }

    /** 告破钟鸣警报：小二度与三全音大教堂丧钟 */
    _alarm() {
        const t = this.ctx.currentTime;
        this.playScreech(t, this._noteFreq(18), 0.32);
        this.playScreech(t + 0.14, this._noteFreq(19), 0.32);
    }

    _heartbeat(t, gain) {
        const c = this.ctx, o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(58, t);
        o.frequency.exponentialRampToValueAtTime(36.71, t + 0.13);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.01, gain), t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
        o.connect(g); g.connect(this.subBus);
        o.start(t); o.stop(t + 0.17);
    }

    setVolume(v) {
        const vol = Math.max(0, Math.min(1, v));
        this.musicGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.1);
    }

    /**
     * [Ver 13.7] 方案 C 混合音乐平滑控制合成乐床增益（不影响 fxBus 过渡特效）
     */
    setBedGain(target = 1.0, fadeSec = 0.5) {
        if (!this.bedGain) return;
        const now = this.ctx.currentTime;
        const safeTarget = Math.max(0.0001, Math.min(1.0, Number(target) || 0.0001));
        const safeFade = Math.max(0.04, Number(fadeSec) || 0.5);
        try {
            if (typeof this.bedGain.gain.cancelScheduledValues === 'function') {
                this.bedGain.gain.cancelScheduledValues(now);
            }
            const cur = Math.max(0.0001, this.bedGain.gain.value || safeTarget);
            this.bedGain.gain.setValueAtTime(cur, now);
            this.bedGain.gain.linearRampToValueAtTime(safeTarget, now + safeFade);
        } catch {
            this.bedGain.gain.setTargetAtTime(safeTarget, now, safeFade * 0.35);
        }
    }

    getVolume() { return this.musicGain.gain.value; }

    setBpm(b) { this.bpm = this._bpmTarget = Math.max(60, Math.min(200, b)); this._syncDelay(); }

    glideBpm(b) { this._bpmTarget = Math.max(60, Math.min(200, b)); }

    setRootFreq(f) { this.rootFreq = f; }
    isPlaying() { return this.playing; }
}

export { MusicEngine };
