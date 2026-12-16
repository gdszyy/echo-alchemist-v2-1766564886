/**
 * src/ui/kit/tokens.js — L0 暗黑炼金像素 UI 设计令牌单一事实源（JS / Canvas / Node 通用）
 *
 * 与 src/ui/kit/tokens.css、src/pixel/palette.js 及 docs/ui_architecture/00~03 100% 同源。
 * @module ui/kit/tokens
 */

export const MOBILE_BOTTOM_DOCK_H = 96;
export const DESKTOP_BOTTOM_DOCK_H = 108;

/** 全站唯一 L0–L9 Z-Index 阶梯常量（零碰撞单一事实源） */
export const Z_INDEX = Object.freeze({
    // L0: 战场画布与底栏 (1–99)
    CANVAS: 1,
    HOTSPOTS: 30,
    DOCK: 42,
    WORKSHOP_HUD: 58,
    TILT_DOCK: 68,
    RUN_SHOP_DOCK: 72,
    // L1: 全局常驻顶栏 HUD (100–199)
    TOP_BAR: 150,
    HUD: 150,
    // L2: 全屏阶段场景页 (1000–1999)
    PHASE_META: 1010,
    PHASE_SHOP: 1020,
    PHASE_GAMEOVER: 1030,
    PHASE_SELECTION: 1040,
    PHASE_RELIC: 1050,
    PHASE_RUNE_LAUNCHER: 1060,
    PHASE_TRUTH_BOOK: 1090,
    PHASE_TRAINING: 1100,
    // L3: 信息抽屉与局内商店 (2000–2999)
    DRAWER: 2100,
    RUN_SHOP_OFFER: 2200,
    RUN_SHOP: 2210,
    MARBLE_SHOP: 2220,
    CHAOS_SLOT: 2230,
    // L4: 工坊流转与核心机关全屏弹层 (3000–3999)
    OVERLAY_DISPATCH: 3100,
    OVERLAY_GACHA: 3200,
    OVERLAY_GACHA_FLYER: 3210,
    OVERLAY_PLINKO: 3300,
    ANVIL_FORGE: 3350,
    OVERLAY_VAULT: 3400,
    OVERLAY_SHOWCASE: 3500,
    OVERLAY_DEMO: 3600,
    OVERLAY_SKILL_GUIDE: 3650,
    // L5: 系统暂停与二次确认 (4000–4499)
    PAUSE: 4100,
    CONFIRM: 4200,
    // L6: 弹药解剖详情弹窗 (5000–5499)
    BULLET_ANATOMY: 5100,
    // L7: 跨浮层真理之书顶置态 (6000–6499)
    TRUTH_BOOK_OVERLAY: 6100,
    // L8: 全局提示与过场横幅 (7000–7999)
    BOSS_BANNER: 7100,
    CEREMONY_COMBAT_FX: 7150,
    ROUND_BANNER: 7200,
    CEREMONY_STAGE: 7250,
    TUTORIAL: 7300,
    DISCLOSURE: 7350,
    TOAST: 7500,
    // L9: 非交互屏幕后处理覆膜 (9000)
    CRT: 9000,
});

/** 战斗与通用安全区常量（严格对齐 01_playfield_scenes_audit.md） */
export const SAFE_AREA = Object.freeze({
    MOBILE_BOTTOM_DOCK_H,
    DESKTOP_BOTTOM_DOCK_H,
    MOBILE_RESERVE_H: 104,
    DESKTOP_RESERVE_H: 116,
    COMPACT_HEIGHT_BREAKPOINT: 720,
    DOCK_CLEARANCE_PX: 8,
    CANNON_DEFEAT_MARGIN_PX: 10,
    MOBILE_CANNON_BASE_R: 30,
    DESKTOP_CANNON_BASE_R: 32,
    TOP_BAR_H: 36,
    MIN_TOUCH_PX: 44,
});

/** L0–L3 暗黑炼金表面材质令牌 */
export const SURFACES = Object.freeze({
    ink: '#07060c',
    void: '#0c0b14',
    obsidian0: '#0f1218',
    obsidianShell: '#10131c',
    well: '#0a0d12',
    wellOrb: '#0d1320',
    wellBronze: '#291f0d',
    wellJade: '#102a22',
    wellBlood: '#2b1416',
    iron1: '#141923',
    iron2: '#181d25',
    iron3: '#1c222e',
    ironDisabled: '#161b24',
    ironBevelHi: '#293142',
    lineQuiet: '#2b3342',
    lineIron: '#3c4657',
    lineHover: '#4a576c',
    brassShadow: '#544326',
    brassDim: '#6e5529',
    brassMid: '#a6823c',
    brassCta: '#d4a644',
    brassHi: '#f4c856',
    brassGleam: '#fde9a6',
    jadeCta: '#4ec796',
    jadeRim: '#3d8c70',
    bloodRim: '#9e4b4b',
});

/** WCAG 2.1 AAA 文本对比色阶（信息面文字 ≥ 7:1） */
export const TEXT_COLORS = Object.freeze({
    main: '#f0f3f5',
    parchment: '#f0e8d4',
    sub: '#cbd3dc',
    muted: '#b8c4d4',
    gold: '#f3dfaa',
    disabled: '#d4dae0',
    onBrass: '#07060c',
});

/** 符文 / 遗物稀有度唯一色阶令牌 */
export const RARITY_TOKENS = Object.freeze({
    common: Object.freeze({ label: '普通', ramp: 'slate', border: '#828d9a', hi: '#d4dae0', pip: '#828d9a', bg: '#141923' }),
    rare: Object.freeze({ label: '稀有', ramp: 'ice', border: '#38bdf8', hi: '#bae6fd', pip: '#38bdf8', bg: '#0c1728' }),
    epic: Object.freeze({ label: '史诗', ramp: 'arcane', border: '#c084fc', hi: '#e9d5ff', pip: '#c084fc', bg: '#170e26' }),
    legendary: Object.freeze({ label: '传说', ramp: 'brass', border: '#efc75a', hi: '#fde9a6', pip: '#efc75a', bg: '#241a09' }),
    transcendent: Object.freeze({ label: '超凡', ramp: 'brass', border: '#efc75a', hi: '#fde9a6', pip: '#efc75a', bg: '#241a09' }),
    cursed: Object.freeze({ label: '诅咒', ramp: 'blood', border: '#e8685c', hi: '#fba494', pip: '#e8685c', bg: '#2b1416' }),
});

/** 全局唯一 19 属性语义色盘（100% 同源无反转） */
export const SEMANTIC_ATTR_COLORS = Object.freeze({
    damage: Object.freeze({ name: '增幅', short: '伤', main: '#ef4444', text: '#fca5a5', ramp: 'blood', glyph: 'sword' }),
    multicast: Object.freeze({ name: '连射', short: '连', main: '#60a5fa', text: '#93c5fd', ramp: 'ice', glyph: 'speed' }),
    pyro: Object.freeze({ name: '火焰', short: '火', main: '#fb923c', text: '#fdba74', ramp: 'fire', glyph: 'flame' }),
    cryo: Object.freeze({ name: '冰霜', short: '冰', main: '#67e8f9', text: '#a5f3fc', ramp: 'cyan', glyph: 'snow' }),
    lightning: Object.freeze({ name: '闪电', short: '雷', main: '#facc15', text: '#fef08a', ramp: 'volt', glyph: 'bolt' }),
    venom: Object.freeze({ name: '剧毒', short: '毒', main: '#4ade80', text: '#86efac', ramp: 'venom', glyph: 'drop' }),
    pierce: Object.freeze({ name: '穿透', short: '穿', main: '#a855f7', text: '#d8b4fe', ramp: 'arcane', glyph: 'arrow' }),
    bounce: Object.freeze({ name: '弹性', short: '弹', main: '#f472b6', text: '#f9a8d4', ramp: 'rose', glyph: 'bounce' }),
    scatter: Object.freeze({ name: '散射', short: '散', main: '#f59e0b', text: '#fcd34d', ramp: 'brass', glyph: 'trident' }),
    laser: Object.freeze({ name: '激光', short: '光', main: '#38bdf8', text: '#7dd3fc', ramp: 'cyan', glyph: 'beam' }),
    explosive: Object.freeze({ name: '爆破', short: '爆', main: '#f97316', text: '#fca5a5', ramp: 'fire', glyph: 'burst' }),
    overcharge: Object.freeze({ name: '超载', short: '载', main: '#38bdf8', text: '#bae6fd', ramp: 'ice', glyph: 'battery' }),
    echo: Object.freeze({ name: '回响', short: '响', main: '#cbd5e1', text: '#e2e8f0', ramp: 'slate', glyph: 'rings' }),
    wind: Object.freeze({ name: '疾风', short: '风', main: '#2dd4bf', text: '#99f6e4', ramp: 'mint', glyph: 'tornado' }),
    flying_sword: Object.freeze({ name: '飞剑', short: '剑', main: '#bae6fd', text: '#bae6fd', ramp: 'cyan', glyph: 'flysword' }),
    rainbow: Object.freeze({ name: '七彩', short: '棱', main: '#fde68a', text: '#fde68a', ramp: 'arcane', glyph: 'star' }),
    matryoshka: Object.freeze({ name: '套娃', short: '娃', main: '#d946ef', text: '#f0abfc', ramp: 'rose', glyph: 'nested' }),
    resonance: Object.freeze({ name: '共鸣', short: '鸣', main: '#fbbf24', text: '#fde68a', ramp: 'brass', glyph: 'bell' }),
    white: Object.freeze({ name: '纯净', short: '白', main: '#f8fafc', text: '#f8fafc', ramp: 'slate', glyph: 'hollow' }),
});

/** 八大超凡精炼形态唯一色盘 */
export const REFINE_COLORS = Object.freeze({
    wind: '#5eead4',
    sword: '#bae6fd',
    cluster: '#fbbf24',
    solar: '#fdba74',
    permafrost: '#67e8f9',
    tesla: '#fde047',
    plague: '#4ade80',
    prism: '#f0abfc',
});
