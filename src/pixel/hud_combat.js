/**
 * src/pixel/hud_combat.js — 像素模式局内 HUD（画布即时绘制，每帧直读游戏状态）
 *
 * 信息层级见 docs/design/pixel_art_mode.md §4：
 * - 顶栏（研磨 + 战斗）：回合 · 首领倒计时 · 商人 | 碎片 · 屏障（实时）· 倍速 · 暂停
 * - 炮台本体：弹膛、候弹轨和九格符文座，热区与机身同位置
 * - 战斗底部右：SP（显示容量）+ 下一点充能条 + 技能键（消耗晶）+ 药剂键（装药）
 * 可点区域登记到 hotspots，由 hud_hotspots.js 生成透明 DOM 按钮（键盘焦点 / 无障碍 / 复用原处理函数）。
 * @module pixel/hud_combat
 */
import { CONFIG, BOSS_DB, ENEMY_CURVE_CONFIG } from '../config.js';
import { calcRuneColumnBonusesForBullet, getRuneId, RUNE_COLUMN_INDICES } from '../rune_system.js';
import { drawCompositeAmmo } from '../render/composite_ammo_visuals.js';
import { getBossPreviewInfo, getBossShortName } from '../utils/boss_schedule_utils.js';
import { getEmplacementHotspots, skillDockStart } from './emplacement.js';
import { RAMPS, INK, UI } from './palette.js';
import { getIcon, getAttributeIcon, ATTRIBUTE_STYLE, attributeColor } from './icons.js';
import { getPixelTextCanvas, measurePixelText } from './pixel_font.js';
import { stonePanel, insetWell, brassButton, bar, img, label, rect } from './hud_kit.js';
import { syncHotspots } from './hud_hotspots.js';
import { getCombatPlayfieldMetrics } from '../utils/emitter_geometry.js';
import { resolveIconSpec, getRegistryIconCanvas } from '../ui/kit/icon_registry.js';
import { PIXEL_FONT_FAMILY } from '../render/pixel_canvas.js';
import { showToast } from '../utils/math_utils.js';
// [Ver 17.0 B3] 目标回合数唯一事实源（SSOT）：顶栏不再自算 100F / 无尽 / 普通三态
import { resolveRunTargetRounds } from '../game_system.js';

/** 顶栏高度（CSS 像素）。sys_resize 用它计算战斗网格顶部，二者必须一致。 */
export const PIXEL_HUD_TOP_CSS = 24;
const PIXEL_GATHERING_HUD_TOP = 30;

const S = RAMPS.slate;

// ─── 顶栏局内碎片囊坐标锚点与脉冲状态（供击杀碎晶飞入） ─────────
let _lastFragmentPouch = null;
const _fragPouchPulse = {
    startedAt: 0,
    durationMs: 420,
    delta: 0,
    lastDeltaAt: 0,
};

/**
 * 获取顶栏局内碎片囊在逻辑画布空间（及 CSS 视口空间）的精确坐标锚点。
 * 击杀掉落碎晶（RuneShardDrop）可直接调用本接口飞入顶栏碎片囊。
 * @param {object} [game]
 * @returns {{ x:number, y:number, left:number, top:number, right:number, bottom:number, width:number, height:number, cx:number, cy:number, cssRect?:object }}
 */
export function getRunFragmentPouchRect(game = null) {
    const g = game || _lastFragmentPouch?.game || (typeof window !== 'undefined' ? window.game : null);
    if (_lastFragmentPouch && (!g || _lastFragmentPouch.game === g)) {
        return {
            ..._lastFragmentPouch.logicRect,
            cssRect: _lastFragmentPouch.cssRect ? { ..._lastFragmentPouch.cssRect } : null,
        };
    }
    const W = Math.max(1, Number(g?.width) || 375);
    const width = 34;
    const height = PIXEL_HUD_TOP_CSS;
    const left = Math.round(W * 0.64);
    const top = 0;
    const cx = left + width * 0.5;
    const cy = top + height * 0.5;
    return {
        x: left,
        y: top,
        left,
        top,
        right: left + width,
        bottom: top + height,
        width,
        height,
        cx,
        cy,
        cssRect: null,
    };
}

/**
 * 触发顶栏局内碎片囊的飞入脉冲高光与 +N 累加短标（350ms 合并窗口）。
 * @param {number} [delta=0]
 * @param {object} [game=null]
 */
export function pulseRunFragmentPouch(delta = 0, game = null) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const add = Math.max(0, Math.floor(Number(delta) || 0));
    if (now - _fragPouchPulse.lastDeltaAt <= 350 && add > 0) {
        _fragPouchPulse.delta += add;
    } else if (add > 0) {
        _fragPouchPulse.delta = add;
    } else if (now - _fragPouchPulse.startedAt > _fragPouchPulse.durationMs) {
        _fragPouchPulse.delta = 0;
    }
    _fragPouchPulse.startedAt = now;
    _fragPouchPulse.lastDeltaAt = now;
    if (game && Number.isFinite(game._displayedRunFragments) && add > 0) {
        game._displayedRunFragments = Math.min(
            Math.max(0, Math.floor(game.runFragments || 0)),
            game._displayedRunFragments + add
        );
    }
    return { ..._fragPouchPulse };
}

// Hit geometry is in art pixels; coarse pointers need a physical CSS-sized target.
const coarsePointer = globalThis.matchMedia?.('(pointer: coarse)');
const anyCoarsePointer = globalThis.matchMedia?.('(any-pointer: coarse)');
function touchTarget(game) {
    return coarsePointer?.matches
        ? Math.ceil(44 / (game.pixelLayout?.cssPerArtPx || 1)) : 0;
}

function num(g, text, x, y, color, o = {}) {
    const c = getPixelTextCanvas(String(text), { font: o.font || '5x7', color, outline: o.outline === undefined ? INK : o.outline });
    const scale = o.scale || 1;
    const w = c.width * scale;
    let px = x;
    if (o.align === 'right') px -= w;
    else if (o.align === 'center') px -= w >> 1;
    g.drawImage(c, px | 0, y | 0, w, c.height * scale);
    return w;
}

function bossThreat(game) {
    const info = getBossPreviewInfo(game, ENEMY_CURVE_CONFIG);
    if (!info) return null;
    if (info.activeBoss) {
        const active = info.activeBoss;
        return {
            state: 'active',
            text: getBossShortName(info.bossId, CONFIG.balance?.bossConfigs, BOSS_DB) || '首领',
            maxHp: active.maxHp,
            hp: Math.ceil(active.hp),
        };
    }
    const turns = Math.max(0, info.turnsUntil | 0);
    return { state: turns <= 1 ? 'soon' : 'countdown', turns };
}

// ─── 顶栏 ────────────────────────────────────────────────────

// @perf-impact: Opaque pixel bevels only, identical on all performance tiers.
function ironDeck(g, x, y, w, h) {
    rect(g, x, y, w, h, '#0f131b');
    rect(g, x, y, w, h >> 1, '#141923');
    rect(g, x, y, w, 1, '#394050');
}

function forged(g, x, y, w, h, rim = '#876936', recessed = false) {
    rect(g, x + 1, y, w - 2, h, INK);
    rect(g, x, y + 1, w, h - 2, INK);
    rect(g, x + 1, y + 1, w - 2, h - 2, rim);
    rect(g, x + 2, y + 2, w - 4, h - 4, recessed ? '#10141d' : '#232935');
    rect(g, x + 2, y + 2, w - 4, 1, recessed ? '#070a10' : '#505462');
    rect(g, x + 2, y + h - 3, w - 4, 1, recessed ? '#343948' : '#10131c');
    return { x: x + 2, y: y + 2, w: w - 4, h: h - 4 };
}

function etchedSocket(g, x, y, size) {
    forged(g, x, y, size, size, '#544838', true);
    const cx = x + (size >> 1), cy = y + (size >> 1);
    for (let i = -4; i <= 4; i++) {
        const dx = 4 - Math.abs(i);
        rect(g, cx - dx, cy + i, 1, 1, '#323949');
        rect(g, cx + dx, cy + i, 1, 1, '#495062');
    }
    rect(g, cx, cy - 1, 1, 3, '#716046');
}

function drawPauseButton(game, g, W, topH, hot) {
    const height = topH - 4;
    const combat = game.phase === 'combat';
    const mouseTarget = combat ? Math.ceil(24 * W / Math.max(1, (game._displayWidth || W) - 0.5)) : 0;
    const width = Math.max(height, combat ? mouseTarget : touchTarget(game));
    const x = W - width - 2;
    if (combat) {
        forged(g, x, 2, width, height);
        const mid = x + (width >> 1);
        rect(g, mid - 4, (topH >> 1) - 4, 3, 8, '#e5be67');
        rect(g, mid + 1, (topH >> 1) - 4, 3, 8, '#e5be67');
    } else {
        const button = brassButton(g, x, 2, width, height, 'normal');
        img(g, getIcon('pause', 'slate', { outline: false }), button.x + ((button.w - 7) >> 1),
            button.y + ((button.h - 7) >> 1));
    }
    hot.push({ id: 'pause', x, y: 0, w: width, h: combat ? topH : Math.max(topH, touchTarget(game)),
        label: '暂停与设置', target: '#settings-btn' });
    return { x, width, height };
}

function combatTopBarLabel(g, text, x, topH, color, align = 'left') {
    // The patched game context clamps all font sizes to at least 12 art pixels.
    // The combat readout needs a smaller real size when the board scales down.
    const prototype = Object.getPrototypeOf(g);
    g.save();
    g.font = `${Math.min(12, Math.max(1, topH - 2))}px ${PIXEL_FONT_FAMILY}, sans-serif`;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    const metrics = prototype.measureText.call(g, text);
    if (color) {
        const asc = metrics.actualBoundingBoxAscent || 0;
        const desc = metrics.actualBoundingBoxDescent || 0;
        const baseline = asc + Math.max(0, Math.floor((topH - asc - desc) / 2));
        g.fillStyle = color;
        prototype.fillText.call(g, text, Math.round(x), baseline);
    }
    g.restore();
    return metrics.width;
}

function drawTopBar(game, g, W, topH, hot) {
    if (game.phase === 'combat') {
        ironDeck(g, 0, 0, W, topH);
        rect(g, 0, topH - 2, W, 1, '#9a7433');
    } else stonePanel(g, -1, -1, W + 2, topH + 1);
    const cy = ((topH - 9) >> 1) + 0;
    const combat = game.phase === 'combat';
    const mobileToolbar = combat && document.body.classList.contains('regrind-mobile');
    const externalControls = mobileToolbar || (combat && anyCoarsePointer?.matches && game._regrindEntry);
    if (mobileToolbar && document.body.classList.contains('is-regrind-choice-open')) return;
    const text = (value, x, color, align) => combat
        ? combatTopBarLabel(g, value, x, topH, color, align)
        : label(g, value, x, cy - 2, color, { align });
    const icon = (sprite, x) => {
        if (!combat) return img(g, sprite, x, cy);
        if (!sprite) return;
        const h = Math.min(sprite.height, topH);
        const w = Math.round(sprite.width * h / sprite.height);
        g.drawImage(sprite, Math.round(x), Math.floor((topH - h) / 2), w, h);
    };
    const largeDigits = combat && topH >= 17 && W >= 340 && !game.playerShield;
    const digits = largeDigits || (combat && topH < 9) ? '3x5' : '5x7';
    const scale = largeDigits ? 2 : 1;
    const digitHeight = (digits === '3x5' ? 7 : 9) * scale;
    const amount = (value, x, color) => num(g, value, x,
        combat ? Math.max(0, (topH - digitHeight) >> 1) : cy + 1, color, { font: digits, scale });
    let x = 4;
    // 回合（v10.2：直接内嵌于原生顶栏，如 R2/20 或 100F 战役 R2/100，不占战场空间）
    const intel = typeof game.sys_getUpcomingBossIntel === 'function' ? game.sys_getUpcomingBossIntel() : null;
    const totalRounds = resolveRunTargetRounds(game, intel);
    const roundText = `R${game.round || 1}/${totalRounds}`;
    if (combat) {
        const width = Math.ceil(combatTopBarLabel(g, roundText, 0, topH)) + 10;
        forged(g, x, 2, width, topH - 4, '#9a7433', true);
        text(roundText, x + 5, '#e5be67');
        x += width + 5;
    } else x += text(roundText, x, UI.textGold) + 5;
    // 首领倒计时 + 破绽属性微型像素图标（零文字压敌人）
    const th = bossThreat(game);
    if (th) {
        const danger = th.state !== 'countdown';
        const x0 = x;
        icon(getIcon('crown', danger ? 'blood' : 'brass'), x);
        x += 10;
        if (th.state === 'active') {
            x += text(th.text, x, RAMPS.blood[5]) + 2;
        } else {
            const color = danger ? RAMPS.blood[5] : UI.textMain;
            x += (combat && W >= 340 ? text(`${th.turns}回合 ·`, x, color) : amount(th.turns, x, color)) + 2;
        }
        // 在皇冠旁并排显示 2 个首领破绽属性的像素图标（如穿刺箭 + 火焰）
        const vulnAttrs = Array.isArray(intel?.vulnAttrs) ? intel.vulnAttrs.slice(0, 2) : [];
        for (const attrKey of vulnAttrs) {
            const sp = getAttributeIcon(attrKey);
            if (sp) { icon(sp, x); x += 9; }
        }
        const bossHint = intel
            ? `${intel.roundsUntilBoss <= 0 ? '首领压阵' : `${intel.roundsUntilBoss}回合后首领`}：${intel.bossName} · 破绽：${intel.vulnLabel}`
            : (th.state === 'active' ? `首领交战中，${th.text}` : `${th.turns} 回合后首领登场`);
        hot.push({
            id: 'boss', x: x0, y: 0, w: Math.max(18, x - x0), h: topH,
            label: bossHint,
            action: () => { showToast(`👑 ${bossHint}`); },
        });
        x += 4;
    }
    // 右侧：暂停、倍速、屏障、碎片
    let rx = W - 2;
    const bh = topH - 4;
    if (!externalControls) {
        const { x: pauseX, width: bw } = drawPauseButton(game, g, W, topH, hot);
        rx = pauseX;
        rx -= 2;
        const speed = game.baseTimeScale || 1;
        const speedText = combat ? (speed === 0.42 ? '½×' : `${speed}×`) : (speed === 0.42 ? '1/2' : `${Math.round(speed)}x`);
        const sw = Math.max(bw, measurePixelText(speedText, '3x5').w + 8);
        rx -= sw;
        if (combat) {
            forged(g, rx, 2, sw, bh, speed === 1 ? '#876936' : '#e5be67');
            text(speedText, rx + sw / 2, '#ffe4a1', 'center');
        } else {
            const sc = brassButton(g, rx, 2, sw, bh, speed !== 1 ? 'active' : 'normal');
            num(g, speedText, sc.x + (sc.w >> 1), sc.y + ((sc.h - 5) >> 1), UI.textMain, { font: '3x5', outline: null, align: 'center' });
        }
        hot.push({ id: 'speed', x: rx, y: 0, w: sw, h: combat ? topH : Math.max(topH, touchTarget(game)), label: `当前速度 ${speedText}，点击切换`, target: '#speed-btn' });
        rx -= 5;
    }
    // 屏障（实时）
    if (combat) {
        const gold = String(Math.max(0, Math.floor(game.runCurrency || 0)));
        rx -= measurePixelText(gold, digits).w * scale + 2;
        amount(gold, rx, '#ffe4a1');
        rx -= 11;
        icon(getIcon('gem', 'brass'), rx);
        rx -= 5;
    }
    if (!combat || game.playerShield > 0) {
        const shield = Math.max(0, game.playerShield | 0);
        const sTxt = String(shield);
        const sTw = measurePixelText(sTxt, digits).w + 2;
        rx -= sTw;
        amount(sTxt, rx, shield > 0 ? RAMPS.ice[5] : UI.textDim);
        rx -= 11;
        icon(getIcon('shield', shield > 0 ? 'ice' : 'slate', { dim: shield <= 0 }), rx);
        hot.push({ id: 'barrier', x: rx, y: 0, w: sTw + 11, h: topH, label: `屏障 ${shield} 层：敌人触碰防线时消耗`, info: true });
        rx -= 5;
    }
    // 局内碎片（带精确坐标锚点记录 + 飞入脉冲高光 & +N 累加短标）
    const rawFrags = Math.max(0, Math.floor(game.runFragments || 0));
    const frags = Number.isFinite(game._displayedRunFragments)
        ? Math.max(0, Math.floor(game._displayedRunFragments))
        : rawFrags;
    const fTxt = String(frags);
    const fTw = measurePixelText(fTxt, digits).w * scale + 2;
    const fragRight = rx;
    rx -= fTw;
    const fragNumX = rx;
    rx -= 11;
    const fragLeft = rx;
    const fragW = Math.max(18, fragRight - fragLeft);

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const pulseAge = nowMs - _fragPouchPulse.startedAt;
    const pulsing = _fragPouchPulse.startedAt > 0 && pulseAge >= 0 && pulseAge < _fragPouchPulse.durationMs;
    if (pulsing) {
        const t = 1 - pulseAge / _fragPouchPulse.durationMs;
        g.save();
        rect(g, fragLeft - 2, 1, fragW + 3, Math.max(8, topH - 2), t > 0.45 ? '#3a2210' : '#24180d');
        g.strokeStyle = t > 0.5 ? '#fde9a6' : '#efc75a';
        g.lineWidth = 1;
        g.strokeRect(fragLeft - 1.5, 1.5, fragW + 2, Math.max(7, topH - 3));
        g.restore();
    }
    amount(fTxt, fragNumX, pulsing ? RAMPS.brass[6] : (combat ? '#c6d9ee' : RAMPS.fire[5]));
    icon(getIcon('shard', pulsing ? 'brass' : (combat ? 'ice' : 'fire')), fragLeft);

    if (pulsing && _fragPouchPulse.delta > 0) {
        const alpha = Math.min(1, (1 - pulseAge / _fragPouchPulse.durationMs) * 1.45);
        const floatY = topH + 2 + Math.round((pulseAge / _fragPouchPulse.durationMs) * 5);
        g.save();
        g.globalAlpha = Math.max(0.25, alpha);
        num(g, `+${_fragPouchPulse.delta}`, fragLeft + (fragW >> 1), floatY, RAMPS.brass[6], {
            font: '3x5',
            align: 'center',
        });
        g.restore();
    }

    // 记录实时逻辑坐标与 CSS 视口坐标，供 getRunFragmentPouchRect() 消费
    const sx = game.pixelLayout?.sx || (W / Math.max(1, game.width || W));
    const sy = game.pixelLayout?.sy || (game.canvas.height / Math.max(1, game.height || game.canvas.height));
    const logicLeft = fragLeft / sx;
    const logicTop = 0;
    const logicW = fragW / sx;
    const logicH = topH / sy;
    let cssRect = null;
    const canvasRect = game.canvas?.getBoundingClientRect?.();
    if (canvasRect && canvasRect.width > 0 && canvasRect.height > 0) {
        const cLeft = canvasRect.left + (fragLeft / W) * canvasRect.width;
        const cTop = canvasRect.top;
        const cW = (fragW / W) * canvasRect.width;
        const cH = (topH / game.canvas.height) * canvasRect.height;
        cssRect = {
            x: cLeft, y: cTop, left: cLeft, top: cTop,
            right: cLeft + cW, bottom: cTop + cH, width: cW, height: cH,
            cx: cLeft + cW * 0.5, cy: cTop + cH * 0.5,
        };
    }
    _lastFragmentPouch = {
        game,
        updatedAt: nowMs,
        artRect: { x: fragLeft, y: 0, w: fragW, h: topH },
        logicRect: {
            x: logicLeft, y: logicTop, left: logicLeft, top: logicTop,
            right: logicLeft + logicW, bottom: logicTop + logicH,
            width: logicW, height: logicH,
            cx: logicLeft + logicW * 0.5, cy: logicTop + logicH * 0.5,
        },
        cssRect,
    };

    hot.push({ id: 'frags', x: fragLeft, y: 0, w: fragW, h: topH, label: `局内碎片 ${rawFrags}（本局用于锻造符文、技能升级与商摊）`, info: true });
    // [v10.2] 伤害分析原生像素按钮内嵌至顶栏右侧（取代压战场的浮空 DOM 按钮）
    if (combat) {
        rx -= 4;
        const chartW = Math.max(14, bh);
        rx -= chartW;
        const cc = forged(g, rx, 2, chartW, bh);
        img(g, getIcon('chart', 'brass', { outline: false }), cc.x + ((cc.w - 7) >> 1), cc.y + ((cc.h - 7) >> 1));
        hot.push({
            id: 'stats', x: rx, y: 0, w: chartW, h: topH,
            label: '伤害分析与敌人状态',
            action: () => game.ui_toggleDamagePanel?.(),
        });
    }

    const shop = game.sys_getRunShopScheduleState?.();
    if (!shop || shop.hidden) return;
    const space = rx - x - 4;
    // [Ver 15.2] 神秘商人改为仅在工坊大厅第 4 席位出现，顶栏绝不再画可点击「进商店」按钮，只保留紧凑倒计时/到访提示
    const drawShopControl = false;
    const primary = combat ? (shop.isActive ? '商 到访' : `商 ${shop.roundsUntilArrival}`)
        : (shop.isActive ? '商人到访' : `商人 ${shop.roundsUntilArrival} 回合后到`);
    const compact = shop.isActive ? '到访' : `${shop.roundsUntilArrival}轮后`;
    const micro = shop.isActive ? '商' : `${shop.roundsUntilArrival}R`;
    const buttonPadding = drawShopControl ? 8 : 0;
    const measure = value => {
        if (combat) return combatTopBarLabel(g, value, 0, topH);
        g.save();
        g.font = '12px sans-serif';
        const width = g.measureText(value).width;
        g.restore();
        return width;
    };
    const primaryWidth = Math.ceil(measure(primary)) + buttonPadding;
    const compactWidth = Math.ceil(measure(compact)) + buttonPadding;
    const microWidth = Math.ceil(measure(micro)) + buttonPadding;
    const showPrimary = primaryWidth <= space;
    if (drawShopControl) {
        const shopWidth = Math.max(showPrimary ? primaryWidth : compactWidth, touchTarget(game));
        const c = brassButton(g, x, 2, shopWidth, bh, 'active');
        text(showPrimary ? primary : compact, c.x + (c.w >> 1), UI.textMain, 'center');
        hot.push({ id: 'shop', x, y: 0, w: shopWidth, h: combat ? topH : Math.max(topH, touchTarget(game)),
            label: `进商店，商人到访至第 ${shop.activeUntilRound} 回合结束`, target: '#run-shop-status-open' });
    } else if (showPrimary) {
        text(primary, x, UI.textSub);
    } else if (compactWidth <= space) {
        text(compact, x, UI.textSub);
    } else if (microWidth <= space) {
        text(micro, x, UI.textSub);
    }
}

// ─── 战斗底部 ─────────────────────────────────────────────────

function drawAmmoOrb(g, x, y, r, rampName) {
    const R = RAMPS[rampName] || S;
    for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
            const d = dx * dx + dy * dy;
            if (d > r * r + r * 0.8) continue;
            let c = R[Math.min(R.length - 2, 3)];
            if (d > (r - 1) * (r - 1) + (r - 1) * 0.8) c = (dx + dy) < 0 ? R[Math.min(R.length - 1, 4)] : R[1];
            else if (dx + dy < -r * 0.4) c = R[R.length - 1];
            rect(g, x + dx, y + dy, 1, 1, c);
        }
    }
}

function skillRamp(color) {
    // 技能色只用于选择最接近的元素色阶
    const map = { '#67e8f9': 'ice', '#a78bfa': 'arcane', '#f97316': 'fire', '#ef4444': 'blood', '#34d399': 'mint', '#4ade80': 'venom', '#facc15': 'volt', '#fbbf24': 'brass' };
    if (map[color]) return map[color];
    const c = String(color || '').toLowerCase();
    const r = parseInt(c.slice(1, 3), 16) || 0;
    const gg = parseInt(c.slice(3, 5), 16) || 0;
    const b = parseInt(c.slice(5, 7), 16) || 0;
    if (r > gg && r > b) return gg > 120 ? 'fire' : 'blood';
    if (gg > r && gg > b) return b > 150 ? 'mint' : 'venom';
    if (b > r && b > gg) return r > 120 ? 'arcane' : 'ice';
    return 'cyan';
}

function skillIconName(skill) {
    const id = String(skill?.id || '');
    if (id.includes('overload')) return 'bolt';
    if (id.includes('pyro') || id.includes('meltdown') || id.includes('flame')) return 'flame';
    if (id.includes('cryo') || id.includes('frost')) return 'snow';
    if (id.includes('lightning') || id.includes('thunder') || id.includes('static')) return 'bolt';
    if (id.includes('volley') || id.includes('pierce') || id.includes('blade')) return 'arrow';
    if (id.includes('echo') || id.includes('kinetic')) return 'bounce';
    if (id.includes('venom')) return 'drop';
    if (id.includes('aegis') || id.includes('shield')) return 'shield';
    if (id.includes('gravity')) return 'rings';
    if (id.includes('prismatic')) return 'star';
    return 'burst';
}

function drawSkillPanel(game, g, x, y, w, h, hot) {
    forged(g, x, y, w, h, '#695435', true);
    const sp = Math.max(0, game.skillPoints | 0);
    const cap = Math.max(sp, CONFIG.gameplay.maxSkillPoints || 3, 1);
    let cy = y + 4;
    label(g, 'SP', x + 5, cy - 1, '#e5be67');
    const showCap = Math.min(cap, Math.floor((w - 24) / 12));
    const step = Math.floor((w - 24) / showCap);
    for (let i = 0; i < showCap; i++) {
        const gx = x + 20 + step * i + (step >> 1);
        const lit = i < sp;
        for (let row = -5; row <= 5; row++) {
            const dx = 5 - Math.max(0, Math.abs(row) - 2);
            rect(g, gx - dx, cy + 5 + row, dx * 2 + 1, 1, lit ? '#9a7433' : '#414354');
            if (Math.abs(row) < 5) rect(g, gx - dx + 1, cy + 5 + row, dx * 2 - 1, 1,
                lit ? (row < 0 ? '#e5be67' : '#ba772e') : '#090d14');
        }
        if (lit) rect(g, gx - 2, cy + 2, 3, 2, '#fff3bf');
    }
    if (cap > showCap) num(g, `${sp}/${cap}`, x + w - 4, cy + 2, UI.textSub, { font: '3x5', align: 'right' });
    hot.push({ id: 'sp', x: x + 2, y: cy, w: w - 4, h: 10, label: `技能点 ${sp}/${cap}`, info: true });
    cy += 13;
    // 下一点 SP 永久充能条（v10.0 零衰减）
    const full = sp >= cap;
    const charge = full ? 1 : Math.max(0, Math.min(1, game.skillChargeActualValue || 0));
    bar(g, x + 4, cy, w - 8, 4, charge, 'brass');
    hot.push({ id: 'charge', x: x + 4, y: cy - 1, w: w - 8, h: 6, label: full ? 'SP 已满' : `下一点 SP 永久充能 ${Math.round(charge * 100)}%`, info: true });
    cy += 7;
    // [v10.2] 沉浸式像素石板 2×2 布局：3 个 V10 联动主动技（带专属像素图标 + 费用点）+ 第 4 格「技能说明与流派切换」
    const skills = Array.isArray(game.activeSkills) ? game.activeSkills.slice(0, 3) : [];
    const columns = 2;
    const rows = 2;
    const bs = Math.max(16, Math.min(Math.floor((w - 8) / columns) - 2, Math.floor((y + h - cy - 2) / rows) - 2));
    const gridW = columns * bs + (columns - 1) * 2;
    const startX = x + Math.max(3, Math.floor((w - gridW) / 2));
    const slotAt = i => [startX + (i % columns) * (bs + 2), cy + Math.floor(i / columns) * (bs + 2)];
    const usableTurn = game.phase === 'combat' && !game.isEnemyTurn;

    for (let i = 0; i < 3; i++) {
        const [bx, by] = slotAt(i);
        const skill = skills[i];
        if (!skill) {
            etchedSocket(g, bx, by, bs);
            continue;
        }
        const cost = Math.max(0, Number(skill.cost) || 1);
        const ok = usableTurn && sp >= cost;
        const c = forged(g, bx, by, bs, bs, ok ? '#e5be67' : '#705a36');
        const spec = resolveIconSpec(`skill:${skill.id}`);
        const ic = getRegistryIconCanvas(`skill:${skill.id}`, {
            ramp: ok ? (spec.ramp || skillRamp(skill.color)) : 'slate',
            state: ok ? 'normal' : 'dim',
        });
        const iconScale = Math.max(1, Math.min(2, Math.floor((c.h - 5) / ic.height), Math.floor(c.w / ic.width)));
        const iw = ic.width * iconScale, ih = ic.height * iconScale;
        g.drawImage(ic, c.x + ((c.w - iw) >> 1), c.y + Math.max(1, ((c.h - ih - 4) >> 1)), iw, ih);
        // 底部清晰 SP 消耗点
        const dotCount = Math.min(cost, 4);
        const dotsW = dotCount * 3 - 1;
        const dotX0 = c.x + ((c.w - dotsW) >> 1);
        for (let k = 0; k < dotCount; k++) {
            rect(g, dotX0 + k * 3, c.y + c.h - 3, 2, 2, ok ? '#e5be67' : S[3]);
        }
        const reason = ok ? '' : (game.isEnemyTurn ? '敌方行动中' : (sp < cost ? 'SP不足' : '仅战斗可用'));
        hot.push({
            id: `skill${i}`, x: bx, y: by, w: bs, h: bs,
            label: `${skill.name}（${cost} SP）${reason ? `，不可用：${reason}` : ''}。${skill.desc || ''}`,
            disabled: !ok,
            action: () => game.combat_activateSkill(skill),
        });
    }

    // 第 4 格保留技能图鉴与奥义切换入口，外观为凹刻符印。
    const [gx4, gy4] = slotAt(3);
    etchedSocket(g, gx4, gy4, bs);
    hot.push({
        id: 'skillguide', x: gx4, y: gy4, w: bs, h: bs,
        label: '技能说明与流派奥义切换',
        action: () => game.ui_openMobileSkillGuide?.(),
    });
}

// ─── 研磨底部：三颗弹珠各自的收集结果 ─────────────────────────

function marbleLabel(model) {
    const type = model.marble && model.marble.type;
    const st = ATTRIBUTE_STYLE[type];
    if (st) return st.name;
    const raw = model.marble && typeof model.marble.getName === 'function' ? model.marble.getName() : '';
    return String(raw || '弹珠').replace(/弹珠|弹珠/g, '').slice(0, 3) || '弹珠';
}

function drawGatheringPanels(game, g, W, H, hot) {
    // The inline workshop owns package, flight and review feedback. Keeping the
    // legacy canvas cards here would render the same three marbles a second time.
    if (game.workshopState?.active) return;
    let models = [];
    try { models = typeof game._hud_getGatheringSessionViewModels === 'function' ? game._hud_getGatheringSessionViewModels() : []; } catch (_) { models = []; }
    models = models.slice(0, 3);
    if (!models.length) return;
    const gap = 3;
    const cw = Math.floor((W - 4 - gap * (models.length - 1)) / models.length);
    const ch = 46;
    const y = H - ch - 2;
    models.forEach((m, i) => {
        const x = 2 + i * (cw + gap);
        stonePanel(g, x, y, cw, ch, { trim: m.active });
        const ramp = m.marble ? (ATTRIBUTE_STYLE[m.marble.type] ? ATTRIBUTE_STYLE[m.marble.type].ramp : 'slate') : 'slate';
        drawAmmoOrb(g, x + 7, y + 8, 3, ramp);
        const lw = label(g, `弹${i + 1}`, x + 13, y + 2, UI.textDim);
        label(g, marbleLabel(m), x + 15 + lw, y + 2, UI.textMain);
        // 收集结果：按层数合计（唯一口径）
        const counts = new Map();
        for (const item of m.collection || []) {
            const type = typeof item === 'string' ? item : (item && item.type);
            if (!type || !ATTRIBUTE_STYLE[type]) continue;
            const amount = Math.max(1, Math.floor((item && typeof item === 'object' && item.level) ? item.level : 1));
            counts.set(type, (counts.get(type) || 0) + amount);
        }
        const ay = y + 17;
        if (!counts.size) {
            label(g, '待收集', x + 5, ay - 2, UI.textDim);
        } else {
            let ax = x + 4;
            const maxChips = Math.max(1, Math.floor((cw - 8) / 19));
            const list = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
            list.slice(0, maxChips).forEach(([k, v]) => {
                img(g, getAttributeIcon(k), ax, ay);
                num(g, v, ax + 10, ay + 3, attributeColor(k, 'light'), { font: '3x5' });
                ax += 19;
            });
            if (list.length > maxChips) num(g, `+${list.length - maxChips}`, x + cw - 4, ay + 3, UI.textSub, { font: '3x5', align: 'right' });
        }
        // 多重射击进度：命中达到目标 → 本颗弹珠多发射 1 发
        const by = y + ch - 10;
        const mcText = `×${1 + (m.multicast || 0)}`;
        const mw = measurePixelText(mcText).w + 3;
        bar(g, x + 4, by + 1, cw - 10 - mw, 5, m.target > 0 ? m.currentHits / m.target : 0, 'volt');
        num(g, mcText, x + cw - 4, by, (m.multicast || 0) > 0 ? RAMPS.volt[4] : UI.textSub, { align: 'right' });
        hot.push({ id: `marble${i}`, x, y, w: cw, h: ch, label: `弹${i + 1}：${marbleLabel(m)}，命中 ${m.currentHits}/${m.target} 后多发射 1 发，当前每次发射 ${1 + (m.multicast || 0)} 发`, info: true });
    });
}

// @perf-impact: 主膛与候补槽共用像素字库。候补卡由 DOM 覆盖画布，徽章跟随卡片重建，
// 不测量布局，也不在每帧重写节点。换弹时读取配方原槽位，不能用当前队列位置代替。
const COLUMN_BADGE_SIZE = 16;
const dockBadges = new WeakMap();
const columnMatches = new WeakMap();

function hasColumnMatch(grid, column, recipe) {
    if (!grid?.length || !recipe) return false;
    const cells = RUNE_COLUMN_INDICES[column];
    const last = columnMatches.get(recipe);
    // 共鸣只取决于该列符文和对应属性是否存在，层数改变但仍为正时无需重算。
    if (last?.column === column && cells.every((cell, i) => getRuneId(grid[cell]) === last.ids[i])
        && last.activeBadges.every(badge => badge.matched === (recipe[badge.element] > 0))) {
        return last.affinityMatched;
    }
    const { affinityMatched, activeBadges } = calcRuneColumnBonusesForBullet(grid, column, recipe);
    const ids = cells.map(cell => getRuneId(grid[cell]));
    columnMatches.set(recipe, { column, ids, affinityMatched, activeBadges });
    return affinityMatched;
}

function paintColumnBadge(ctx, x, y, column, matched, chamber = false) {
    const rim = matched ? RAMPS.mint[4] : '#9a7433';
    const edge = matched ? RAMPS.brass[5] : '#e5be67';
    rect(ctx, x, y, 16, 16, INK);
    rect(ctx, x + 1, y + 1, 14, 14, rim);
    rect(ctx, x + 2, y + 2, 12, 12, chamber ? '#113831' : (matched ? RAMPS.mint[0] : S[1]));
    rect(ctx, x + 4, y + 1, 8, 1, edge);
    rect(ctx, x + 4, y + 14, 8, 1, edge);
    const color = chamber ? '#9cffce' : (matched ? RAMPS.brass[6] : S[9]);
    num(ctx, column + 1, x + 8, y + 3, color,
        { font: '3x5', scale: 2, align: 'center', outline: null });
}

// Keep the existing gesture-owning buttons and the canvas cannon's separate inspection hotspot.
const DOCK = 'html.art-pixel #phase-combat #combat-marble-dock';
const IRON_STYLE = `
html.art-pixel #multiplier-display #multiplier-val {
    color:#ffe5a0 !important; border:1px solid #c8a04a !important; border-radius:0 !important;
    padding:4px 11px; background:linear-gradient(#604827,#362817 45%,#241b14) !important;
    box-shadow:inset 0 1px #e5be67,inset 0 -2px #140f0d !important;
    clip-path:polygon(5px 0,calc(100% - 5px) 0,100% 5px,100% calc(100% - 5px),calc(100% - 5px) 100%,5px 100%,0 calc(100% - 5px),0 5px);
}
${DOCK} {
    bottom:2px !important; left:2px !important; width:calc(73.5% - 6px) !important;
    max-height:none !important; min-height:0 !important; height:var(--iron-deck-height) !important;
}
${DOCK} .cmd-mech-chassis {
    display:flex !important; box-sizing:border-box; height:100%; padding:4px 2px !important; gap:5px;
}
${DOCK} .cmd-mech-carriage {
    display:grid !important; grid-template-columns:repeat(3,minmax(0,1fr)); grid-template-rows:minmax(0,1fr);
    gap:5px; flex:1; width:auto; min-width:0;
}
${DOCK} .cmd-rune-rail {
    position:relative; flex:0 0 32px; height:100%; padding:3px 0;
    background:linear-gradient(90deg,#262d39,#181e29 60%,#10151e) !important;
    color:#eed297 !important; border:1px solid #9a7433 !important;
    box-shadow:inset 0 2px #444650,inset 0 -3px #080a11 !important;
}
${DOCK} .cmd-rune-rail-txt {font-size:13px; line-height:1.2; color:#edd398}
${DOCK} .cmd-rune-rail::after {
    content:""; position:absolute; top:3px; right:3px; width:5px; height:5px;
    border-radius:50%; background:#514634; border:1px solid #090b12;
}
${DOCK}.has-resonance .cmd-rune-rail::after {background:#82ffd2; box-shadow:0 0 4px #29bc86}
${DOCK} .cmd-reserve-slot .cmd-column-badge[data-resonance="false"] {filter:sepia(1) saturate(1.7)}
${DOCK} .cmd-breech-hit .cmd-column-badge {outline:1px solid #62ce9a}
${DOCK} .cmd-reserve-slot, ${DOCK} button.cmd-breech-hit {
    position:relative !important; inset:auto !important; display:flex; flex-direction:column;
    box-sizing:border-box; width:100% !important; max-width:none; min-width:0; height:100%; min-height:0;
    align-items:center; border:1px solid #846737 !important; border-radius:2px !important;
    background:linear-gradient(#232a36,#0e121b 20%,#151a24) !important;
    box-shadow:inset 0 0 0 2px #080b12,inset 0 -4px #363a45 !important;
}
${DOCK} button.cmd-breech-hit {
    order:-1; justify-content:center; border:2px solid #e5be67 !important;
    background:radial-gradient(ellipse,#59401e,#231e19 65%,#10121a) !important;
    box-shadow:inset 0 0 0 2px #37240e,inset 0 2px 8px #ae8137 !important;
}
${DOCK} .cmd-chamber-orb {width:min(94%,64px); max-height:94%; object-fit:contain; pointer-events:none}
${DOCK} .cmd-card-rail-track {width:100%; min-height:0; flex:1; background:none; border:none}
${DOCK} .cmd-rail-guide, ${DOCK} .cmd-rail-groove {display:none}
${DOCK} .cmd-empty-well {border:1px solid #343943; background:#0c1018}
${DOCK} .cmd-slot-telemetry {width:100%}
`;

// @perf-impact: One stylesheet per document, one static orb per loadout. No animation loop or blur.
const chamberInserts = new WeakMap();
function syncIronDeck(game, dock, height) {
    const root = dock?.firstElementChild;
    if (!root?.ownerDocument) return false;
    let insert = chamberInserts.get(root);
    if (!insert) {
        const button = root.querySelector('.cmd-breech-hit');
        if (!button) return false;
        const doc = root.ownerDocument;
        if (!doc.getElementById('px-combat-iron')) {
            const style = doc.createElement('style');
            style.id = 'px-combat-iron';
            style.textContent = IRON_STYLE;
            doc.head.appendChild(style);
        }
        const canvas = doc.createElement('canvas');
        canvas.width = canvas.height = 64;
        canvas.className = 'cmd-chamber-orb';
        canvas.setAttribute('aria-hidden', 'true');
        button.appendChild(canvas);
        insert = { canvas };
        chamberInserts.set(root, insert);
    }
    if (insert.height !== height) {
        dock.style.setProperty('--iron-deck-height', height + '%');
        insert.height = height;
    }
    const recipe = game.ammoQueue?.[0];
    if (insert.recipe !== recipe) {
        const ctx = insert.canvas.getContext('2d');
        ctx.clearRect(0, 0, 64, 64);
        if (recipe) drawCompositeAmmo(ctx, recipe, {
            x: 32, y: 32, radius: 17, animated: false, shadow: false, quality: 'low',
        });
        insert.recipe = recipe;
    }
    return true;
}

function reserveBadge(dock, position, column, matched) {
    const root = dock.firstElementChild;
    if (!root) return;
    let badges = dockBadges.get(root);
    if (!badges) {
        badges = [];
        dockBadges.set(root, badges);
    }
    let badge = badges[position];
    if (!badge) {
        if (column == null) return;
        const slot = position === 0 ? root.querySelector('.cmd-breech-hit')
            : root.querySelector(`[data-cmd-slot="${position}"]`);
        if (!slot) return;
        badge = dock.ownerDocument.createElement('canvas');
        badge.width = badge.height = COLUMN_BADGE_SIZE;
        badge.className = 'cmd-column-badge';
        badge.style.cssText = 'position:absolute;right:4px;top:4px;width:16px;height:16px;z-index:4;pointer-events:none;image-rendering:pixelated';
        slot.appendChild(badge);
        badges[position] = badge;
    }
    if (column == null) {
        if (!badge.hidden) badge.hidden = true;
        return;
    }
    const number = String(column + 1);
    if (!badge.hidden && badge.dataset.column === number && badge.dataset.resonance === String(matched)) return;
    badge.hidden = false;
    badge.dataset.column = number;
    badge.dataset.resonance = String(matched);
    badge.setAttribute('aria-label', `符文第 ${number} 列${matched ? '，属性共鸣' : ''}`);
    const ctx = badge.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    paintColumnBadge(ctx, 0, 0, column, matched, position === 0);
}

export function drawAmmoColumnBadges(game, ctx, chamber, dock, ironDeckReady = false) {
    const queue = game.ammoQueue || [];
    let resonance = false;
    for (let position = 0; position < 3; position++) {
        const recipe = queue[position];
        const index = recipe?.slotIndex;
        const column = Number.isInteger(index) && index >= 0 && index < 3 ? index : position;
        const matched = hasColumnMatch(game.runeGrid, column, recipe);
        resonance ||= matched;
        if (position > 0 || ironDeckReady) {
            if (dock) reserveBadge(dock, position, recipe ? column : null, matched);
        } else if (chamber && recipe) {
            const x = chamber.x + chamber.w - Math.floor(COLUMN_BADGE_SIZE / 2);
            const y = chamber.y + 2;
            paintColumnBadge(ctx, x, y, column, matched);
        }
    }
    if (ironDeckReady) {
        for (const id in game.activeRunewordEffects) {
            if (game.activeRunewordEffects[id]) {
                resonance = true;
                break;
            }
        }
        dock.classList.toggle('has-resonance', resonance);
    }
}

// @perf-impact: 固定三槽、四技能位，SP 按面板宽度限量。主膛缩略图与徽章按状态更新。
/**
 * 每帧调用（在世界层之后）。只在研磨 / 战斗阶段绘制。
 */
export function drawPixelHud(game, ctx) {
    const phase = game.phase;
    if (phase !== 'combat' && phase !== 'gathering') {
        syncHotspots(game, []);
        return;
    }
    const W = game.canvas.width;
    const H = game.canvas.height;
    const sy = game.pixelLayout ? game.pixelLayout.sy : 1;
    let topH = Math.round(PIXEL_GATHERING_HUD_TOP * sy);
    if (phase === 'combat') {
        const nominal = Math.round(PIXEL_HUD_TOP_CSS * H / (game._displayHeight || game.height || H));
        const firstRowTop = (game.combatGridTopY - game.enemyHeight / 2) * sy;
        // Leave at least one buffer pixel of clear field for a compressed, locked viewport.
        topH = Math.min(nominal, Math.max(0, Math.floor(firstRowTop - 1)));
    }
    const hot = [];
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
    if (phase === 'gathering' && game._workshopUsesGuides) {
        const status = game.workshopState?.status;
        // Ready and launched share the same off-board pause control.
        if (status !== 'ready' && status !== 'launched') drawPauseButton(game, ctx, W, topH, hot);
    } else if (topH > 0) {
        drawTopBar(game, ctx, W, topH, hot);
    }
    if (phase === 'gathering') drawGatheringPanels(game, ctx, W, H, hot);
    if (phase === 'combat') {
        const metrics = getCombatPlayfieldMetrics(game.width, game.height);
        const dockTop = Math.round((game.height - metrics.dockHeight) * sy);
        const rightX = skillDockStart(W);
        const panelH = Math.max(36, H - dockTop - 2);
        const mounts = getEmplacementHotspots(game);
        hot.push(...mounts);
        const dock = globalThis.document?.getElementById?.('combat-marble-dock');
        ironDeck(ctx, 0, dockTop, W, H - dockTop);
        rect(ctx, 0, dockTop, W, 2, '#9a7433');
        rect(ctx, 0, dockTop, W, 1, '#c8a04a');
        const ready = syncIronDeck(game, dock, (panelH - 2) * 100 / H);
        drawAmmoColumnBadges(game, ctx, mounts.find(item => item.id === 'chamberGlass'), dock, ready);
        drawSkillPanel(game, ctx, rightX, dockTop + 2, W - rightX - 2, panelH - 2, hot);
    }
    ctx.restore();
    syncHotspots(game, hot);
}
