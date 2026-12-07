/**
 * src/pixel/dom_cards.js — [v13.0] 四维星级可视化子弹替换卡（DOM）
 *
 * 与 bullet_card.js 严格同源（computeBulletStarProfile + getAmmoTokenCanvas）：
 *   - 头部：38px 实装复合弹珠成像 + 综合星级（1..5★）+ 形态短名 + 选中角标（✓已选）
 *   - 独立特殊形态角标行（爆破/激光/超载/回响/疾风/飞剑/棱镜/套娃）
 *   - 3 维对齐分色星条：火力（红伤+金连） / 弹道（粉弹+紫穿+橙散） / 元素（橙火/青冰/黄雷/绿毒）
 *   - 适配 375×667 双行 6 卡并排 0.3 秒对比强弱，零裁切。
 * @module pixel/dom_cards
 */
import {
    getAmmoReadabilityProfile,
    getExtraMulticast,
    getTotalShotCount,
    MULTICAST_RULE_EXPLAINER,
} from '../utils/ammo_readability.js';
import { marbleArt } from './art_registry.js';
import { getAmmoTokenCanvas } from './ammo_token.js';
import {
    computeBulletStarProfile,
    renderStarBarSvg,
    renderOverallStarsHtml,
} from '../ui/bullet_card.js';

export const TIER_LABEL = Object.freeze(['普通', '稀有', '史诗', '传说']);
const TIER_KEY = ['C', 'B', 'A', 'S'];

function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
}

function icon(url, cls = 'px-ammo-card__icon') {
    const i = el('img', cls);
    i.src = url || '';
    i.alt = '';
    i.setAttribute('aria-hidden', 'true');
    i.draggable = false;
    return i;
}

function resolveCompositeSpriteUrl(recipe, fallbackMarbleType) {
    try {
        const cvs = getAmmoTokenCanvas(recipe, 38);
        if (cvs && typeof cvs.toDataURL === 'function') {
            return cvs.toDataURL();
        }
    } catch { /* fallback to marbleArt below */ }
    const mUrl = marbleArt(fallbackMarbleType === 'normal' ? 'white' : fallbackMarbleType);
    return mUrl && mUrl.url ? mUrl.url : '';
}

function buildStarRowDom(dim) {
    const row = el('div', `vbc-star-row is-compact${dim.exactStars <= 0 ? ' is-zero' : ''}`);
    row.dataset.dim = dim.key;
    row.dataset.exactStars = String(dim.exactStars ?? dim.stars ?? 0);
    row.dataset.fillPct = String(dim.fillPercent ?? 0);
    row.appendChild(el('span', 'vbc-star-lbl', dim.label));
    const pips = el('span', 'vbc-star-pips');
    const exactLabel = (dim.exactStars || 0) > 0 ? `${Number(dim.exactStars).toFixed(1)}★` : '0★';
    pips.setAttribute('aria-label', `${dim.label}${exactLabel}`);
    pips.innerHTML = renderStarBarSvg(dim, { compact: true });
    row.appendChild(pips);
    return row;
}

/**
 * [v13.2] 四维可视化子弹替换卡片：
 * - 38px 复合弹珠实装图 + 中性阶位徽章 + 右上角独立「详」按钮（与选弹点击零冲突）
 * - 独立特殊形态与八大超凡金框徽标行 + 3 维灰描边连续水平星条
 */
export function buildPixelAmmoCard({ recipe, selected, tier, mainAttrKey, onToggle, onInspect = null }) {
    const p = getAmmoReadabilityProfile(recipe || {});
    const sp = computeBulletStarProfile(recipe || {});
    const extraMulticast = getExtraMulticast(recipe, { respectSingleLock: true });
    const totalShots = getTotalShotCount(recipe);
    const resolvedTierKey = TIER_KEY[tier] || sp.tierKey || 'C';

    const card = el('div', `replace-ammo-card px-ammo-card px-ammo-star-card tier-${resolvedTierKey}${selected ? ' is-selected' : ''}${typeof onInspect === 'function' ? ' has-info-btn' : ''}`);
    card.dataset.tier = resolvedTierKey;
    card.dataset.overallStars = String(sp.overallStars);
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-pressed', selected ? 'true' : 'false');

    // 右上角独立「详」按钮：点击仅弹出精确属性解剖，绝不误触选中/取消
    if (typeof onInspect === 'function') {
        const infoBtn = document.createElement('button');
        infoBtn.type = 'button';
        infoBtn.className = 'vbc-info-btn';
        infoBtn.dataset.vbcInfoBtn = 'true';
        infoBtn.textContent = '详';
        infoBtn.setAttribute('aria-label', `查看${p.shapeLabel || '子弹'}详细属性`);
        infoBtn.title = '查看精确属性与星级明细（不影响选择状态）';
        infoBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            onInspect(recipe);
        });
        card.appendChild(infoBtn);
    }

    // 1. 固定四角顶栏：左上角（选中态/槽位标）· 右上角（中性阶位徽章 + 独立「详」按钮）
    const cornerBar = el('div', 'vbc-corner-bar');
    const cornerLeft = el('div', 'vbc-corner-left');
    if (selected) {
        cornerLeft.appendChild(el('span', 'px-ammo-card__check', '✓已选'));
    } else if (recipe?._ammoFusion) {
        cornerLeft.appendChild(el('span', 'vbc-tier', `熔${Math.max(1, Number(recipe._ammoFusion.tier) || 1)}`));
    } else {
        cornerLeft.appendChild(el('span', 'vbc-role-tag', '候弹'));
    }
    const cornerRight = el('div', 'vbc-corner-right');
    const tierHolder = document.createElement('span');
    tierHolder.innerHTML = renderOverallStarsHtml(sp.overallStars, { tierKey: sp.tierKey, exactScore: sp.overallExact });
    if (tierHolder.firstElementChild) cornerRight.appendChild(tierHolder.firstElementChild);
    cornerBar.appendChild(cornerLeft);
    cornerBar.appendChild(cornerRight);
    card.appendChild(cornerBar);

    // 2. 中部行：34px 复合弹珠实装圆井 + 形态短名 + 伤害/连发直出（与全站 .vbc-card 100% 同构）
    const marbleType = recipe?._marbleType || recipe?.type || mainAttrKey || 'white';
    const head = el('div', 'px-ammo-card__head');
    const frame = el('span', `vbc-token-frame tier-${sp.tierKey}`);
    const spriteUrl = resolveCompositeSpriteUrl(recipe, marbleType);
    frame.appendChild(icon(spriteUrl, 'px-ammo-card__marble'));
    head.appendChild(frame);

    const titleWrap = el('div', 'px-ammo-card__title');
    const primary = p.entries[0];
    const shortName = recipe?._ammoFusion
        ? `熔·${p.shapeLabel}`
        : (primary ? `${primary.name}${p.shapeLabel.replace(/弹$/, '')}` : p.shapeLabel);
    titleWrap.appendChild(el('div', 'px-ammo-card__name', shortName));

    const statsInline = el('div', 'vbc-stats-inline');
    statsInline.appendChild(el('span', 'vbc-stat-dmg', `伤${p.damage}`));
    if (extraMulticast > 0) {
        statsInline.appendChild(el('span', 'vbc-stat-multi', `×${totalShots}`));
    }
    titleWrap.appendChild(statsInline);
    head.appendChild(titleWrap);
    card.appendChild(head);

    // 2. 维度 4 · 独立特殊形态与 Ver 13.1 八大超凡并列金框徽标行（有则亮，无则保持净空）
    if (sp.specials.length > 0) {
        const specRow = el('div', 'vbc-specials-row');
        const maxShow = 3;
        sp.specials.slice(0, maxShow).forEach((s) => {
            const cls = s.isRefine ? `vbc-special-tag vbc-refine-chip is-rank-${s.rank}` : 'vbc-special-tag';
            const tag = el('span', cls, `${s.icon}${s.label}`);
            tag.style.color = s.color;
            if (s.isRefine) {
                tag.dataset.refineForm = s.key;
                tag.dataset.refineRank = String(s.rank);
            } else {
                tag.style.background = s.bg;
                tag.style.borderColor = s.border;
            }
            specRow.appendChild(tag);
        });
        if (sp.specials.length > maxShow) {
            specRow.appendChild(el('span', 'vbc-special-tag vbc-special-more', `+${sp.specials.length - maxShow}`));
        }
        card.appendChild(specRow);
    }

    // 3. 维度 1–3 · 对齐分色星条（火力 / 弹道 / 元素）
    const matrix = el('div', 'vbc-star-matrix');
    sp.dimensions.forEach((dim) => {
        matrix.appendChild(buildStarRowDom(dim));
    });
    card.appendChild(matrix);

    const refineHint = Array.isArray(sp.refinedForms) && sp.refinedForms.length > 0
        ? ` · 超凡：${sp.refinedForms.map(rb => `${rb.icon}${rb.short}${rb.rankRoman}`).join(' ')}`
        : '';
    const exactHint = extraMulticast > 0
        ? `伤${p.damage} · 连射+${extraMulticast}(${totalShots}连发)${refineHint} · ${MULTICAST_RULE_EXPLAINER}`
        : `伤${p.damage}${refineHint}`;
    card.title = `${selected ? '已选择，点击取消（未入选自动存入弹药库存）' : '点击选择这枚子弹上阵'} | ${exactHint}`;
    card.onclick = onToggle;
    card.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle();
        }
    };
    return card;
}
