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
import { getBossPreviewInfo, getBossShortName } from '../utils/boss_schedule_utils.js';
import { getEmplacementHotspots, skillDockStart } from './emplacement.js';
import { RAMPS, INK, UI } from './palette.js';
import { getIcon, getAttributeIcon, ATTRIBUTE_STYLE, attributeColor } from './icons.js';
import { getPixelTextCanvas, measurePixelText } from './pixel_font.js';
import { stonePanel, insetWell, brassButton, bar, img, label, rect } from './hud_kit.js';
import { syncHotspots } from './hud_hotspots.js';
import { PIXEL_FONT_FAMILY } from '../render/pixel_canvas.js';

/** 顶栏高度（CSS 像素）。sys_resize 用它计算战斗网格顶部，二者必须一致。 */
export const PIXEL_HUD_TOP_CSS = 24;
const PIXEL_GATHERING_HUD_TOP = 30;

const S = RAMPS.slate;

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

function drawPauseButton(game, g, W, topH, hot) {
    const height = topH - 4;
    const combat = game.phase === 'combat';
    const mouseTarget = combat ? Math.ceil(24 * W / Math.max(1, (game._displayWidth || W) - 0.5)) : 0;
    const width = Math.max(height, combat ? mouseTarget : touchTarget(game));
    const x = W - width - 2;
    const button = brassButton(g, x, 2, width, height, 'normal');
    img(g, getIcon('pause', 'slate', { outline: false }), button.x + ((button.w - 7) >> 1),
        button.y + ((button.h - 7) >> 1));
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
    stonePanel(g, -1, -1, W + 2, topH + 1);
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
    const digits = combat && topH < 9 ? '3x5' : '5x7';
    const amount = (value, x, color) => num(g, value, x,
        combat ? Math.max(0, Math.floor((topH - (digits === '3x5' ? 7 : 9)) / 2)) : cy + 1,
        color, { font: digits });
    let x = 4;
    // 回合
    x += text('回合', x, UI.textSub);
    x += 2;
    x += amount(game.round || 1, x, UI.textGold);
    x += 6;
    // 首领倒计时
    const th = bossThreat(game);
    if (th) {
        const danger = th.state !== 'countdown';
        const x0 = x;
        icon(getIcon('crown', danger ? 'blood' : 'brass'), x);
        x += 10;
        if (th.state === 'active') {
            x += text(th.text, x, RAMPS.blood[5]) + 3;
        } else {
            const nw = amount(th.turns, x, danger ? RAMPS.blood[5] : UI.textMain);
            x += nw + 1;
            x += text('回合', x, UI.textDim);
        }
        hot.push({ id: 'boss', x: x0, y: 0, w: x - x0, h: topH, label: th.state === 'active' ? `首领交战中，${th.text}，生命 ${th.hp}/${th.maxHp}` : `${th.turns} 回合后首领登场`, info: true });
        x += 6;
    }
    // 右侧：暂停、倍速、屏障、碎片
    let rx = W - 2;
    const bh = topH - 4;
    if (!externalControls) {
        const { x: pauseX, width: bw } = drawPauseButton(game, g, W, topH, hot);
        rx = pauseX;
        rx -= 2;
        const speed = game.baseTimeScale || 1;
        const speedText = speed === 0.42 ? '1/2' : `${Math.round(speed)}x`;
        const sw = Math.max(bw, measurePixelText(speedText, '3x5').w + 8);
        rx -= sw;
        const sc = brassButton(g, rx, 2, sw, bh, speed !== 1 ? 'active' : 'normal');
        num(g, speedText, sc.x + (sc.w >> 1), sc.y + ((sc.h - 5) >> 1), UI.textMain, { font: '3x5', outline: null, align: 'center' });
        hot.push({ id: 'speed', x: rx, y: 0, w: sw, h: combat ? topH : Math.max(topH, touchTarget(game)), label: `当前速度 ${speedText}，点击切换`, target: '#speed-btn' });
        rx -= 5;
    }
    // 屏障（实时）
    const shield = Math.max(0, game.playerShield | 0);
    const sTxt = String(shield);
    const sTw = measurePixelText(sTxt, digits).w + 2;
    rx -= sTw;
    amount(sTxt, rx, shield > 0 ? RAMPS.ice[5] : UI.textDim);
    rx -= 11;
    icon(getIcon('shield', shield > 0 ? 'ice' : 'slate', { dim: shield <= 0 }), rx);
    hot.push({ id: 'barrier', x: rx, y: 0, w: sTw + 11, h: topH, label: `屏障 ${shield} 层：敌人触碰防线时消耗`, info: true });
    rx -= 5;
    // 局内碎片
    const frags = Math.max(0, Math.floor(game.runFragments || 0));
    const fTxt = String(frags);
    const fTw = measurePixelText(fTxt, digits).w + 2;
    rx -= fTw;
    amount(fTxt, rx, RAMPS.fire[5]);
    rx -= 11;
    icon(getIcon('shard', 'fire'), rx);
    hot.push({ id: 'frags', x: rx, y: 0, w: fTw + 11, h: topH, label: `局内碎片 ${frags}（仅本局，在商人处使用）`, info: true });

    const shop = game.sys_getRunShopScheduleState?.();
    if (!shop || shop.hidden) return;
    const space = rx - x - 4;
    const drawShopControl = shop.isActive && !externalControls;
    const primary = shop.isActive ? (drawShopControl ? '进商店' : '商人到访') : `商人 ${shop.roundsUntilArrival} 回合后到`;
    const compact = shop.isActive ? (drawShopControl ? '商店' : '到访') : `${shop.roundsUntilArrival}轮后`;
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
    const showPrimary = primaryWidth <= space;
    if (drawShopControl) {
        const shopWidth = Math.max(showPrimary ? primaryWidth : compactWidth, touchTarget(game));
        const c = brassButton(g, x, 2, shopWidth, bh, 'active');
        text(showPrimary ? primary : compact, c.x + (c.w >> 1), UI.textMain, 'center');
        hot.push({ id: 'shop', x, y: 0, w: shopWidth, h: combat ? topH : Math.max(topH, touchTarget(game)),
            label: `进商店，商人到访至第 ${shop.activeUntilRound} 回合结束`, target: '#run-shop-status-open' });
    } else {
        text(showPrimary ? primary : compact, x, UI.textSub);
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

function drawSkillPanel(game, g, x, y, w, h, hot) {
    stonePanel(g, x, y, w, h);
    const sp = Math.max(0, game.skillPoints | 0);
    const cap = Math.max(sp, CONFIG.gameplay.maxSkillPoints || 0, 1);
    let cy = y + 3;
    label(g, 'SP', x + 4, cy - 1, RAMPS.cyan[4]);
    // SP 晶（显示容量）
    let gx = x + 18;
    const showCap = Math.min(cap, Math.floor((w - 22) / 9));
    for (let i = 0; i < showCap; i++) {
        img(g, getIcon(i < sp ? 'gem' : 'gemEmpty', i < sp ? 'cyan' : 'slate', { outline: i < sp }), gx + (i < sp ? 0 : 1), cy + (i < sp ? 0 : 1));
        gx += 9;
    }
    if (cap > showCap) num(g, `${sp}/${cap}`, x + w - 4, cy + 2, UI.textSub, { font: '3x5', align: 'right' });
    hot.push({ id: 'sp', x: x + 2, y: cy, w: w - 4, h: 10, label: `技能点 ${sp}/${cap}`, info: true });
    cy += 11;
    // 下一点 SP 充能
    const full = sp >= cap;
    const charge = full ? 1 : Math.max(0, Math.min(1, game.skillChargeActualValue || 0));
    const temp = full ? 0 : Math.max(0, Math.min(1 - charge, game.skillChargeTempValue || 0));
    bar(g, x + 4, cy, w - 8, 4, charge, full ? 'brass' : 'cyan', { secondary: temp });
    hot.push({ id: 'charge', x: x + 4, y: cy - 1, w: w - 8, h: 6, label: full ? 'SP 已满' : `下一点 SP 充能 ${Math.round(charge * 100)}%`, info: true });
    cy += 7;
    // 技能键
    const skills = Array.isArray(game.activeSkills) ? game.activeSkills : [];
    const potionUnlocked = !!(game.potionAlchemyUnlocked || (game.ownedRelics || []).includes('relic_sage_apothecary'));
    const slots = potionUnlocked ? 3 : 4;
    const target = touchTarget(game);
    const columns = target && (w - 8) < 4 * (target + 2) ? 2 : 4;
    const rows = 4 / columns;
    const bs = Math.max(1, Math.min(Math.max(22, target), Math.floor((w - 8) / columns) - 2,
        Math.floor((y + h - cy - 2) / rows) - 2));
    const slotAt = i => [x + 4 + (i % columns) * (bs + 2), cy + Math.floor(i / columns) * (bs + 2)];
    const usableTurn = game.phase === 'combat' && !game.isEnemyTurn;
    skills.slice(0, slots).forEach((skill, i) => {
        const [bx, by] = slotAt(i);
        const cost = Math.max(0, Number(skill.cost) || 0);
        const ok = usableTurn && sp >= cost;
        const c = brassButton(g, bx, by, bs, bs, ok ? 'normal' : 'disabled');
        const ramp = skillRamp(skill.color);
        const glyph = String(skill.name || '?').slice(0, 1);
        label(g, glyph, c.x + (c.w >> 1), c.y + ((c.h - 12) >> 1) - 1, ok ? RAMPS[ramp][RAMPS[ramp].length - 1] : UI.textDim, { align: 'center' });
        // 消耗晶（底边）
        for (let k = 0; k < Math.min(cost, 5); k++) {
            const px = c.x + 1 + k * 3;
            rect(g, px, c.y + c.h - 3, 2, 2, k < sp ? RAMPS.cyan[5] : S[3]);
        }
        const reason = ok ? '' : (game.isEnemyTurn ? '敌方行动中' : (sp < cost ? 'SP不足' : '仅战斗可用'));
        hot.push({ id: `skill${i}`, x: bx, y: by, w: bs, h: bs, label: `${skill.name}，消耗 ${cost} SP${reason ? `，不可用：${reason}` : ''}。${skill.desc || ''}`, disabled: !ok, action: () => game.combat_activateSkill(skill) });
    });
    const skillEditor = typeof document !== 'undefined' && document.getElementById('skill-editor-open-btn');
    for (let i = skills.length; i < slots; i++) {
        const [bx, by] = slotAt(i);
        if (i === skills.length && skillEditor && skillEditor.style.display !== 'none') {
            brassButton(g, bx, by, bs, bs, 'normal');
            img(g, getIcon('gear', 'brass'), bx + ((bs - 9) >> 1), by + ((bs - 9) >> 1));
            hot.push({ id: 'skilledit', x: bx, y: by, w: bs, h: bs,
                label: '技能装配', target: '#skill-editor-open-btn' });
        } else {
            insetWell(g, bx, by, bs, bs);
        }
    }
    if (potionUnlocked) {
        const [bx, by] = slotAt(slots);
        const pot = game.preparedPotionSpell;
        const charges = Math.max(0, Number(pot?.charges) || 0);
        const maxCharges = Math.max(charges, Number(pot?.maxCharges) || 0);
        const ok = usableTurn && !!pot && charges > 0;
        const c = brassButton(g, bx, by, bs, bs, ok ? 'normal' : 'disabled');
        img(g, getIcon('flask', ok ? 'rose' : 'slate', { dim: !ok }), c.x + ((c.w - 9) >> 1), c.y + 1);
        num(g, maxCharges ? `${charges}/${maxCharges}` : '0', c.x + (c.w >> 1), c.y + c.h - 6, UI.textMain, { font: '3x5', align: 'center' });
        hot.push({ id: 'potion', x: bx, y: by, w: bs, h: bs, label: pot ? `药剂，剩余 ${charges}/${maxCharges} 装药` : '药剂槽为空', disabled: !ok, action: () => game.combat_activatePotionSpell && game.combat_activatePotionSpell() });
    }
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

// @perf-impact: 每帧约 60–120 次 fillRect/drawImage（面板、图标、数字均缓存为小画布）；DOM 热区仅在位置或文案变化时写入。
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
        const dockTop = Math.round(((game.defeatLineY || (game.height - 120)) + 6) * sy);
        const rightX = skillDockStart(W);
        const panelH = H - dockTop - 2;
        hot.push(...getEmplacementHotspots(game));
        drawSkillPanel(game, ctx, rightX, dockTop, W - rightX - 2, panelH, hot);
    }
    ctx.restore();
    syncHotspots(game, hot);
}
