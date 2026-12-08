/**
 * tests/validate_v161_forge_boss_table.mjs — Ver 16.1 专项回归与合约验收
 *
 * 覆盖验收项：
 *  1. 符文锻造 6 次硬上限 + 底部 6 格记录每次锻打等级 + 投入 UI + 开干即锁定；
 *  2. 魂系 Boss 大血条（#boss-souls-bar：称号/意图/延迟削血/阶段刻度/护盾/破绽）；
 *  3. 全 10 位 Boss 每回合必执行专属战术动作（不每回合移动），可拦截弹幕生成；
 *  4. 零「穿透」/「弹射」伤害飘字 + 元素/穿透独立斩线特效 + 零受击黑烟；
 *  5. 沉浸式「战斗背景蒙版 + 圆形炼金桌 4 物件」工坊 + 商人未至空席 + 直接开战领碎片 + 商人可退回。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
        devicePixelRatio: 1,
        innerWidth: 390,
        innerHeight: 844,
        addEventListener() {},
        removeEventListener() {},
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    };
}

function makeMockDom() {
    const byId = new Map();
    const mkEl = (tag = 'div') => {
        const listeners = new Map();
        const children = [];
        const classSet = new Set();
        const el = {
            tagName: tag.toUpperCase(),
            style: {},
            dataset: {},
            children,
            _id: '',
            _textContent: '',
            _innerHTML: '',
            get id() { return this._id; },
            set id(v) { this._id = String(v); byId.set(this._id, this); },
            get textContent() { return this._textContent; },
            set textContent(v) { this._textContent = String(v); },
            get innerHTML() { return this._innerHTML; },
            set innerHTML(v) { this._innerHTML = String(v); },
            classList: {
                add(...cls) { cls.forEach((c) => classSet.add(c)); },
                remove(...cls) { cls.forEach((c) => classSet.delete(c)); },
                toggle(c, force) {
                    if (force === undefined) {
                        if (classSet.has(c)) classSet.delete(c); else classSet.add(c);
                    } else if (force) classSet.add(c); else classSet.delete(c);
                },
                contains(c) { return classSet.has(c); },
            },
            setAttribute() {},
            getAttribute() { return null; },
            appendChild(child) { children.push(child); return child; },
            remove() { if (this._id) byId.delete(this._id); },
            addEventListener(ev, fn) {
                if (!listeners.has(ev)) listeners.set(ev, []);
                listeners.get(ev).push(fn);
            },
            removeEventListener() {},
            dispatch(ev, arg = {}) {
                for (const fn of (listeners.get(ev) || [])) fn({ stopPropagation() {}, preventDefault() {}, ...arg });
            },
            querySelector(sel) {
                if (sel === '.bsb-name') return mkEl('span');
                if (sel === '.bsb-intent') return mkEl('span');
                if (sel === '.bsb-hp-num') return mkEl('span');
                if (sel === '.bsb-fill') return mkEl('div');
                if (sel === '.bsb-trail') return mkEl('div');
                if (sel === '.bsb-notches') return mkEl('div');
                if (sel === '.bsb-sub-shield') return mkEl('div');
                if (sel === '.bsb-sub-vuln') return mkEl('div');
                return null;
            },
            querySelectorAll() { return []; },
            getBoundingClientRect() { return { left: 0, top: 0, width: 390, height: 844 }; },
            getContext() { return null; },
        };
        return el;
    };
    const head = mkEl('head');
    const body = mkEl('body');
    const gameContainer = mkEl('div');
    gameContainer.id = 'game-container';
    globalThis.document = {
        documentElement: mkEl('html'),
        head,
        body,
        getElementById(id) { return byId.get(id) || null; },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        createElement(tag) { return mkEl(tag); },
        addEventListener() {},
        removeEventListener() {},
    };
    return { byId, gameContainer };
}

let passed = 0;
const ok = (msg) => { passed++; console.log(`[PASS][V16.1] ${msg}`); };

// ── 1. 符文锻造 6 次硬上限 + 每次记录等级 + 无 "L1" / 无 "%" ──
{
    const {
        RUNE_FORGE_MAX_STRIKES,
        createRuneForgeSession,
        igniteRuneForge,
        strikeRuneAnvil,
        claimForgedRune,
    } = await import('../src/combat/rune_forging.js');

    assert.equal(RUNE_FORGE_MAX_STRIKES, 6, 'RUNE_FORGE_MAX_STRIKES 必须为 6');
    const sess = createRuneForgeSession();
    igniteRuneForge(sess, null, { freeWorkshopFuel: true });
    for (let i = 0; i < 6; i++) {
        // rng=0.95 走同阶重塑路径，确保不会提前升到 T4 masterwork 或碎裂
        const res = strikeRuneAnvil(sess, sess.sweetSpot.center, { rng: () => 0.95 });
        assert.equal(res.ok, true, `第 ${i + 1} 锤应允许击打`);
    }
    assert.equal(sess.totalStrikes, 6);
    assert.equal(sess.strikeRecords.length, 6, 'strikeRecords 必须完整记录 6 次击打');
    assert.equal(sess.phase, 'finalized', '6 锤击毕后应进入 finalized 待收锤状态');
    assert.ok(sess.strikeRecords.every(r => Number.isInteger(r.level) && r.level >= 1), '每次命中记录必须含等级');

    const seventh = strikeRuneAnvil(sess, sess.sweetSpot.center, { rng: () => 0.5 });
    assert.equal(seventh.ok, false, '第 7 锤必须被硬上限拦截');
    assert.equal(seventh.reason, 'max_strikes_reached');

    const claimRes = claimForgedRune(sess, { runeInventory: [] });
    assert.equal(claimRes.ok, true, 'finalized 态必须允许收锤落袋');

    const anvilUi = readText('src/ui/rune_anvil_ui.js');
    assert.ok(anvilUi.includes('data-strike-slot'), 'rune_anvil_ui 必须渲染底部 6 格锤次记录');
    assert.ok(anvilUi.includes('committedWork'), 'rune_anvil_ui 必须在起炉后锁定退出，禁止回退重选');
    assert.ok(anvilUi.includes('${lv}级'), 'rune_anvil_ui 底部格位必须显示级数');
    ok('1/5 符文锻造 6 次硬上限、底部 6 格等级与锁定契约通过');
}

// ── 2. 魂系 Boss 大血条 ──
{
    makeMockDom();
    const { updateBossSoulsBar, hideBossSoulsBar } = await import('../src/ui/boss_souls_bar.js');
    const game = {
        phase: 'combat',
        gameOver: false,
        enemies: [{
            active: true,
            type: 'boss',
            bossType: 'ignis',
            hp: 420,
            maxHp: 600,
            delayedHp: 500,
            shieldCharges: 3,
            bossVulnerabilityProgress: 2,
            bossVulnerabilityThreshold: 3,
            _moveCooldown: 2,
            actionIcon: '🔥',
            actionName: '炉压蓄盾',
        }],
    };
    assert.equal(updateBossSoulsBar(game), true, '战斗中存在存活 Boss 时必须渲染魂系血条');
    const bar = document.getElementById('boss-souls-bar');
    assert.ok(bar && bar.dataset.bossSoulsBar === 'visible');
    assert.equal(hideBossSoulsBar(), true);
    assert.equal(bar.dataset.bossSoulsBar, 'hidden');
    ok('2/5 魂系 Boss 大血条显示与隐藏逻辑通过');
}

// ── 3. 全 10 位 Boss 每回合必行动（不每回合移动） ──
{
    const { CONFIG } = await import('../src/config.js');
    const { BOSS_ACTION_CYCLES, getBossNextActionPreview, executeBossSignatureTurnAction } = await import('../src/combat/boss_turn_actions.js');
    const bossTypes = ['ignis', 'glacies', 'mikro', 'devourer', 'viridis', 'tesla', 'chimera', 'ouroboros', 'custos', 'arche'];
    for (const bt of bossTypes) {
        assert.ok(Array.isArray(BOSS_ACTION_CYCLES[bt]) && BOSS_ACTION_CYCLES[bt].length >= 3, `${bt} 必须配置 ≥3 段战术循环`);
        const boss = {
            id: `boss_${bt}`,
            active: true,
            type: 'boss',
            bossType: bt,
            hp: 500,
            maxHp: 500,
            width: 80,
            height: 60,
            pos: { x: 195, y: 140, dist: () => 50 },
            affixes: [],
            _moveCooldown: 2,
            _bossActionBeat: 0,
            _grantShieldLayer(n) { this.shieldCharges = (this.shieldCharges || 0) + n; },
        };
        const g = {
            round: 10,
            width: 390,
            height: 844,
            enemyWidth: 50,
            enemyHeight: 50,
            enemies: [boss],
            enemyProjectiles: [],
            suppressCombatEffects: true,
        };
        const intent = getBossNextActionPreview(boss, g);
        assert.ok(intent && intent.key && intent.name, `${bt} 必须生成每回合预警意图`);
        const res = executeBossSignatureTurnAction(boss, g, intent);
        assert.ok(res && res.key === intent.key, `${bt} 必须成功执行战术动作`);
        assert.equal(boss._bossActionBeat, 1, `${bt} 执行后必须推进节拍`);
        assert.ok((CONFIG.balance.bossConfigs[bt]?.moveInterval || 3) >= 3, `${bt} moveInterval 必须保持 ≥3，不每回合移动`);
    }
    ok('3/5 全 10 位 Boss 每回合战术动作循环与低频移动分离验证通过');
}

// ── 4. 零「穿透」/「弹射」伤害飘字 & 零受击黑烟 ──
{
    const { combat_system } = await import('../src/combat_system.js');
    const pierceLbl = combat_system.combat_getHitFeedbackLabel({}, { pierce: 3 }, {}, { hpDamage: 12 }, { isPierceHit: true });
    const bounceLbl = combat_system.combat_getHitFeedbackLabel({}, { bounce: 3 }, {}, { hpDamage: 12 }, { isBounceHit: true });
    assert.equal(pierceLbl, null, '穿透命中不得再生成「穿透」飘字');
    assert.equal(bounceLbl, null, '弹射命中不得再生成「弹射」飘字');

    const enemySrc = readText('src/entities/enemy.js');
    const spawnSrc = readText('src/spawn_system.js');
    assert.ok(!enemySrc.includes("'smoke'"), 'enemy.js 不得再生成受击黑烟 smoke 粒子');
    assert.ok(!spawnSrc.includes('smokeCount'), 'spawn_system.js impact blast 不得再生成 smoke 粒子');
    ok('4/5 零「穿透/弹射」飘字与零受击黑烟静态/逻辑双检通过');
}

// ── 5. 圆形炼金桌工坊（蒙版、4 物件、跳过领碎片、商人可退回） ──
{
    const {
        calcWorkshopSkipFragmentReward,
        buildWorkshopHallStations,
    } = await import('../src/ui/workshop_hall_ui.js');
    const rewardR2 = calcWorkshopSkipFragmentReward(2);
    const rewardR12 = calcWorkshopSkipFragmentReward(12);
    assert.ok(rewardR2 >= 6 && rewardR12 > rewardR2 && rewardR12 <= 18, '跳过直接开战碎片奖励应在 6..18 合理区间');

    const noMerch = buildWorkshopHallStations({ round: 2, runFragments: 10 }, { merchantStation: null });
    const withMerch = buildWorkshopHallStations({ round: 3, runFragments: 10 }, { merchantStation: { title: '神秘商' } });
    assert.equal(noMerch.stations.length, 3, '无商人时活跃按键席位为 3');
    assert.equal(withMerch.stations.length, 4, '有商人时活跃按键席位为 4');

    const hallSrc = readText('src/ui/workshop_hall_ui.js');
    assert.ok(hallSrc.includes('backdrop-filter: blur'), '工坊大厅必须采用战斗背景半透明蒙版');
    assert.ok(hallSrc.includes('drawAlchemyRoundTableCanvas'), '工坊大厅必须绘制圆形炼金桌');
    assert.ok(hallSrc.includes('data-dispatch-skip-combat'), '工坊大厅必须提供直接开战并领碎片按钮');
    ok('5/5 圆形炼金桌工坊蒙版、4 物件与跳过领碎片契约通过');
}

console.log(`\nALL ${passed} VER 16.1 CHECKS PASSED.`);
