/**
 * src/pixel/dom_cards.js — 像素模式的菜单卡片（DOM），内容与画布 HUD 同一口径
 *
 * 子弹卡（替换弹药页）：旧卡片只在底部列出属性层数，并把「基础伤害」当成「增幅」层数显示
 * （recipe.damage 是子弹基础伤害，不是增幅层数）；像素卡改为：
 *   形态名（基础弹 / 复合弹 / 光束炮…）+ 稀有度 → 基础伤害（与战斗 HUD「本发 · 基础」同一数）
 *   + 连射发数 → 全部属性（图标 + 名称 + 层数）→ 特殊标记（套娃 / 七彩）。
 * 外观只用像素组件（pixel_theme.css 的 .px-ammo-card 规则）与程序化图标。
 * @module pixel/dom_cards
 */
import {
    getAmmoReadabilityProfile,
    getExtraMulticast,
    getTotalShotCount,
    MULTICAST_RULE_EXPLAINER,
} from '../utils/ammo_readability.js';
import { ATTRIBUTE_STYLE } from './icons.js';
import { attributeArt, marbleArt } from './art_registry.js';
import { getAmmoTokenCanvas } from './ammo_token.js';

export const TIER_LABEL = Object.freeze(['普通', '稀有', '史诗', '传说']);
const TIER_KEY = ['C', 'B', 'A', 'S'];

const M3_ATTR_COLOR = Object.freeze({
    damage: '#ef4444',
    pierce: '#c084fc',
    bounce: '#f472b6',
    scatter: '#f59e0b',
    pyro: '#fb923c',
    cryo: '#67e8f9',
    lightning: '#facc15',
    venom: '#4ade80',
    echo: '#818cf8',
    laser: '#38bdf8',
    multicast: '#fde047',
    wind: '#34d399',
    flying_sword: '#38bdf8',
    explosive: '#fb923c',
    matryoshka: '#c084fc',
    rainbow: '#fde68a',
});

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
        const cvs = getAmmoTokenCanvas(recipe, 32);
        if (cvs && typeof cvs.toDataURL === 'function') {
            return cvs.toDataURL();
        }
    } catch { /* fallback to marbleArt below */ }
    const mUrl = marbleArt(fallbackMarbleType === 'normal' ? 'white' : fallbackMarbleType);
    return mUrl && mUrl.url ? mUrl.url : '';
}

/**
 * [v11.1] 重构子弹替换卡片：
 * - 使用 M3 多属性复合弹珠渲染图标（一眼看出火/冰/电/穿透/反弹/回响/剧毒/伤害）
 * - 紧凑防截断排版：375×667 双行 6 卡完整展示零裁剪
 * - 选中角标内置于卡片右上角，不被溢出裁剪
 */
export function buildPixelAmmoCard({ recipe, selected, tier, mainAttrKey, onToggle }) {
    const p = getAmmoReadabilityProfile(recipe);
    const card = el('div', `replace-ammo-card px-ammo-card${selected ? ' is-selected' : ''}`);
    card.dataset.tier = TIER_KEY[tier] || 'C';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-pressed', selected ? 'true' : 'false');

    const marbleType = recipe._marbleType || recipe.type || mainAttrKey || 'white';
    const head = el('div', 'px-ammo-card__head');
    const spriteUrl = resolveCompositeSpriteUrl(recipe, marbleType);
    head.appendChild(icon(spriteUrl, 'px-ammo-card__marble'));

    const title = el('div', 'px-ammo-card__title');
    const primary = p.entries[0];
    const shortName = recipe._ammoFusion
        ? `合成·${p.shapeLabel}`
        : (primary ? `${primary.name}${p.shapeLabel.replace(/弹$/, '')}` : p.shapeLabel);
    title.appendChild(el('div', 'px-ammo-card__name', shortName));
    const metaRow = el('div', 'px-ammo-card__meta');
    metaRow.appendChild(el('span', `px-ammo-card__tier tier-${card.dataset.tier}`, `${card.dataset.tier}·${TIER_LABEL[tier] || TIER_LABEL[0]}`));
    if (selected) metaRow.appendChild(el('span', 'px-ammo-card__check', '✓已选'));
    title.appendChild(metaRow);
    head.appendChild(title);
    card.appendChild(head);

    const extraMulticast = getExtraMulticast(recipe, { respectSingleLock: true });
    const totalShots = getTotalShotCount(recipe);
    const dmg = el('div', 'px-ammo-card__dmg');
    const dmgBadge = el('span', 'px-ammo-card__dmg-val', `伤 ${p.damage}`);
    dmg.appendChild(dmgBadge);
    if (extraMulticast > 0) {
        const mcTag = el('span', 'px-ammo-card__mc', `连×${totalShots}`);
        mcTag.title = `连射+${extraMulticast} (${totalShots}连发)：${MULTICAST_RULE_EXPLAINER}`;
        dmg.appendChild(mcTag);
    }
    if ((recipe.scatter || 0) > 0) {
        dmg.appendChild(el('span', 'px-ammo-card__sc', `散${recipe.scatter}`));
    }
    card.appendChild(dmg);

    const list = el('div', 'px-ammo-card__attrs');
    const rows = p.entries
        .filter((e) => e.key !== 'scatter' && e.key !== 'damage' && e.key !== 'multicast')
        .map((e) => ({
            key: e.key,
            name: (ATTRIBUTE_STYLE[e.key] || {}).name || e.name,
            value: String(Math.round(e.value)),
        }));
    if (recipe.isMatryoshka) rows.push({ key: 'matryoshka', name: '套娃', value: '✓' });
    if (recipe.type === 'rainbow' || recipe._marbleType === 'rainbow') rows.push({ key: 'rainbow', name: '七彩', value: '✓' });
    if (!rows.length && !(recipe.scatter > 0)) {
        if (extraMulticast > 0) {
            const mcPill = el('span', 'px-ammo-card__attr');
            mcPill.style.borderColor = `${M3_ATTR_COLOR.multicast}66`;
            mcPill.style.color = M3_ATTR_COLOR.multicast;
            mcPill.title = MULTICAST_RULE_EXPLAINER;
            mcPill.appendChild(el('span', '', `连+${extraMulticast}(${totalShots}发)`));
            list.appendChild(mcPill);
        } else {
            list.appendChild(el('span', 'px-ammo-card__empty', '纯胚弹'));
        }
    } else {
        rows.slice(0, 6).forEach((r) => {
            const pill = el('span', 'px-ammo-card__attr');
            const col = M3_ATTR_COLOR[r.key] || '#cbd5e1';
            pill.style.borderColor = `${col}66`;
            pill.style.color = col;
            const a = attributeArt(r.key);
            if (a && a.url) pill.appendChild(icon(a.url, 'px-ammo-card__attr-ico'));
            pill.appendChild(el('span', '', `${r.name.slice(0, 2)}${r.value}`));
            list.appendChild(pill);
        });
    }
    card.appendChild(list);

    card.title = selected ? '已选择，点击取消（未入选自动存入弹药库存）' : '点击选择这枚子弹上阵';
    card.onclick = onToggle;
    card.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle();
        }
    };
    return card;
}
