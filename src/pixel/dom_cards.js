/**
 * 换弹卡只保留可比较的三个区。buildAmmoPlateModel 统一使用 computeBulletStarProfile
 * 校准评分，连续星条由解剖弹窗的 renderStarBarSvg 绘制。
 */
import { getExtraMulticast, MULTICAST_RULE_EXPLAINER } from '../utils/ammo_readability.js';
import { marbleArt } from './art_registry.js';
import { getAmmoTokenCanvas, getAmmoTokenDataUrl } from './ammo_token.js';
import { buildAmmoPlateModel, renderAttrSvgIcon } from '../ui/bullet_card.js';

export const TIER_LABEL = Object.freeze(['普通', '稀有', '史诗', '传说']);
const TIER_KEY = { common: 'C', rare: 'B', epic: 'A', legendary: 'S', transcendent: 'S' };

function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
}

function resolveCompositeSpriteUrl(recipe, fallbackMarbleType) {
    try {
        const cvs = getAmmoTokenCanvas(recipe, 48);
        if (cvs && typeof cvs.toDataURL === 'function') {
            return cvs.toDataURL();
        }
    } catch { /* fallback to marbleArt below */ }
    const mUrl = marbleArt(fallbackMarbleType === 'normal' ? 'white' : fallbackMarbleType);
    return mUrl && mUrl.url ? mUrl.url : '';
}

// 平顶六边形。共用一套方向向量，确保网格、数据点和外沿图标始终同轴。
const RADAR_DIRECTIONS = Array.from({ length: 6 }, (_, i) => {
    const angle = (i - 2) * Math.PI / 3;
    return [Math.cos(angle), Math.sin(angle)];
});

function radarPoint(index, radius) {
    const [dx, dy] = RADAR_DIRECTIONS[index];
    return [54 + radius * dx, 48 + radius * dy].map(n => Number(n.toFixed(2)));
}

const RADAR_RIM = RADAR_DIRECTIONS.map((_, i) => radarPoint(i, 34));
const RADAR_MIDLINE = RADAR_DIRECTIONS.map((_, i) => radarPoint(i, 17));
const RADAR_DIAL = `
    <polygon class="ea-radar-dial" points="${RADAR_RIM.join(' ')}" fill="rgba(7, 10, 18, 0.78)" stroke="rgba(148, 163, 184, 0.30)" stroke-width="1"/>
    <polygon class="ea-radar-midline" points="${RADAR_MIDLINE.join(' ')}" fill="none" stroke="rgba(148, 163, 184, 0.14)" stroke-width="0.75" stroke-dasharray="2 2"/>
    <g stroke="rgba(148, 163, 184, 0.09)" stroke-width="0.6">
        ${RADAR_RIM.map(([x, y]) => `<line x1="54" y1="48" x2="${x}" y2="${y}"/>`).join('')}
    </g>`;

function renderRadarSvg(axes) {
    // 低星属性保持可见，空轴只给数据面留下中心锚点，不改变实际评分。
    const points = axes.map((axis, i) =>
        radarPoint(i, axis.value > 0 ? Math.max(8, 34 * axis.stars / 5) : 3.4)
    );
    const markers = axes.map((axis, i) => {
        const data = `data-axis="${axis.key}" data-stars="${axis.stars}" data-value="${axis.value}"`;
        if (!axis.value) {
            const [x, y] = RADAR_RIM[i];
            return `<circle class="ea-radar-axis" ${data} cx="${x}" cy="${y}" r="2" fill="rgba(100, 116, 139, 0.30)"/>`;
        }
        const [x, y] = points[i];
        const [cx, cy] = radarPoint(i, 44);
        return `<g class="ea-radar-axis is-active" ${data} color="${axis.color}">
            <circle class="ea-radar-point" cx="${x}" cy="${y}" r="2.5" fill="currentColor"/>
            <g transform="translate(${cx - 6.5} ${cy - 6.5})">${renderAttrSvgIcon(axis.icon, { size: 13, color: axis.color })}</g>
        </g>`;
    }).join('');
    return `<svg class="ea-radar" viewBox="0 0 108 96" aria-hidden="true">
        ${RADAR_DIAL}
        <polygon class="ea-radar-profile" points="${points.join(' ')}" fill="#7dd3fc" fill-opacity="0.28" stroke="#94dcfc" stroke-width="1.5" stroke-linejoin="round"/>
        ${markers}
    </svg>`;
}

function renderPlateChip(chip, readOnly) {
    const tone = chip.isRefine ? 'refine' : chip.isAffix ? 'affix' : chip.key;
    const icon = chip.key ? renderAttrSvgIcon(chip.key, { size: 14 }) : '';
    return `<span class="ea-plate-chip" data-mechanism="${_escapeHtml(tone)}" aria-label="${_escapeHtml(chip.label || chip.text)}">${icon}${_escapeHtml(readOnly ? chip.label : chip.text)}</span>`;
}

// 标签只显示前三项，环框必须从完整配方和精炼记录独立判定。
function resolveSpecialFrameFlags(recipe, starProfile) {
    return {
        transcendent: Boolean(recipe?._refine || recipe?.refinedForm || starProfile?.specials?.some(item => item.isRefine)),
        overcharge: Number(recipe?.overcharge) > 0,
        explosive: recipe?.explosive === true || Number(recipe?.explosive) > 0,
    };
}

function repeatAroundSocket(count, ornament) {
    return Array.from({ length: count }, (_, i) =>
        `<g transform="rotate(${i * 360 / count})">${ornament}</g>`
    ).join('');
}

// 以槽心为原点。金爪、接线端子、爆裂齿分别落在正轴、对角线和两者之间。
const SOCKET_RINGS = {
    transcendent: `
        <circle r="30.4" stroke="#f5d98a" stroke-width="1.2"/>
        <circle r="28.6" stroke="#c99638" stroke-width="1.1"/>
        ${repeatAroundSocket(4, `
            <path d="M0 -32L3.5 -29.5L0 -26.8L-3.5 -29.5Z" fill="#c99638" stroke="#38210b" stroke-width=".7"/>
            <path d="M0 -31.6L2 -29.5L0 -28L-2 -29.5Z" fill="#fff1b8"/>
            <circle cx="21" cy="-21" r="1.45" fill="#f5d98a" stroke="#714418" stroke-width=".6"/>`)}`,
    overcharge: repeatAroundSocket(4, `
        <path d="M-16.5 -21A26.7 26.7 0 0 1 16.5 -21" stroke="#38bdf8" stroke-width="1.8"/>
        <path d="M-6 -26L-3 -26.5L-1 -28L0 -24.5L2 -26.6L5 -26.2" stroke="#cefaff" stroke-width="1.2"/>
        <path transform="rotate(45)" d="M-3 -27.7L-2 -25H2L3 -27.7Z" fill="#0874ad" stroke="#7dd3fc" stroke-width="1.2"/>`),
    explosive: `
        <circle r="24.4" stroke="#f97316" stroke-width="1.8"/>
        <g transform="rotate(22.5)">
            ${repeatAroundSocket(8, `
                <path d="M-4 -24L-1.5 -27.5L3.5 -28L1 -24L-1 -23Z" fill="#f97316" stroke="#501b0d" stroke-width=".8"/>
                <path d="M-1.5 -24L0 -26L2.5 -27.5" stroke="#fb7185" stroke-width="1.4"/>
                <path class="ea-socket-spark" d="M-1.5 -27L4.5 -31L2 -27.5Z" fill="#ffac50"/>`)}
        </g>`,
};

export function renderAmmoPlateHtml(model, { selected = false, status, source = '', sprite, readOnly = false } = {}) {
    const { dmg, extraMulticast, hits } = model;
    const image = sprite ?? getAmmoTokenDataUrl(model.recipe, 48);
    const flags = resolveSpecialFrameFlags(model.recipe, model.starProfile);
    const effects = Object.keys(flags).filter(key => flags[key]);
    const classes = effects.map(key => ` is-fx-${key}`).join('');
    const attributes = effects.map(key => ` data-fx-${key}="true"`).join('');
    const ring = effects.length ? `<svg class="ea-socket-ring-fx" viewBox="0 0 64 64" aria-hidden="true">
        <g transform="translate(32 32)" fill="none" stroke-linejoin="round">
            ${effects.map(key => `<g data-socket-fx="${key}">${SOCKET_RINGS[key]}</g>`).join('')}
        </g>
    </svg>` : '';
    const badge = readOnly
        ? `<span class="vbc-corner-left">${_escapeHtml(status)}</span>`
        : `<span class="ea-plate-check" aria-hidden="true">${selected ? renderAttrSvgIcon('check', { size: 20, color: '#251500' }) : ''}</span>`;
    const wide = extraMulticast > 0 && String(dmg).length + String(hits).length > 4;
    const attack = `<div class="vbc-stats-inline ea-atk-badge${wide ? ' is-wide' : ''}">
        ${extraMulticast > 0 ? `<b class="ea-atk-multi">×${hits}</b>` : ''}
        ${renderAttrSvgIcon('damage', { size: 18 })}<strong>${dmg}</strong>
    </div>`;
    // 结算快照没有详情入口，旧快照也未保存雷达维度，保留可读的属性值。
    const chips = readOnly ? [...model.allChips] : model.chips;
    if (readOnly && model.recipe) {
        for (const entry of model.entries || model.profile?.entries || []) {
            if (!chips.some(chip => chip.key === entry.key || chip.label === entry.name + ' ' + entry.value)) {
                chips.push({ key: entry.key, label: entry.name + ' ' + entry.value });
            }
        }
    }
    return `<div class="ea-plate-head vbc-corner-bar">
        ${badge}
        ${readOnly ? '' : attack}
    </div>
    <div class="ea-plate-readout">
        <span class="ea-marble-socket${classes}"${attributes}>
            ${image ? `<img class="px-ammo-card__marble" src="${_escapeHtml(image)}" alt="" draggable="false">` : ''}
            ${ring}
            ${source ? `<small>${_escapeHtml(source)}</small>` : ''}
        </span>
        ${readOnly ? attack : renderRadarSvg(model.axes)}
    </div>
    <div class="ea-plate-chips">${chips.map(chip => renderPlateChip(chip, readOnly)).join('')}</div>`;
}

function _escapeHtml(raw) {
    return String(raw ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/** 卡身和详键是同一视觉铭牌内的两个兄弟控件。 */
export function buildPixelAmmoCard({
    recipe, globalIdx = 0, selected, order = 1, source = '', scoring = {}, pixel = true,
    onToggle, onInspect = null,
}) {
    const model = buildAmmoPlateModel(recipe, globalIdx, scoring);
    const { rarity, shapeLabel, starProfile, statsBadge } = model;
    const tier = TIER_KEY[rarity];
    const status = selected ? `第${order}个装填` : '未选中';
    const card = el('div', `replace-ammo-card ea-plate${pixel ? ' px-ammo-card' : ''}${selected ? ' is-selected' : ''}`);
    Object.assign(card.dataset, {
        tier, rarity, globalIdx, overallStars: starProfile.overallStars, scoringDepth: starProfile.depth,
    });
    const body = el('div', 'ea-plate-body');
    body.tabIndex = 0;
    body.setAttribute('role', 'button');
    body.setAttribute('aria-pressed', String(selected));
    const axes = model.axes.map(axis => axis.label + axis.value).join('，');
    const label = [source, status, statsBadge, axes, ...model.allChips.map(chip => chip.label)];
    body.setAttribute('aria-label', label.filter(Boolean).join(' · '));
    if (getExtraMulticast(recipe, { respectSingleLock: true }) > 0) {
        body.setAttribute('aria-description', MULTICAST_RULE_EXPLAINER);
    }
    const sprite = resolveCompositeSpriteUrl(recipe, recipe._marbleType || recipe.type || model.primaryKey);
    body.innerHTML = renderAmmoPlateHtml(model, { selected, source, sprite });
    body.onclick = event => {
        if (!event.target.closest('[data-vbc-info-btn],button,a,input,select,textarea')) onToggle();
    };
    body.onkeydown = event => {
        if (event.target !== body || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        if (!event.repeat) onToggle();
    };
    card.appendChild(body);
    if (onInspect) {
        const info = el('button', 'vbc-info-btn', '详');
        info.innerHTML = `<span class="ea-info-cap">${info.textContent}</span>`;
        info.type = 'button';
        info.dataset.vbcInfoBtn = 'true';
        info.setAttribute('aria-label', `查看${shapeLabel}详细属性`);
        info.title = '查看精确属性与星级明细（不影响选择状态）';
        for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'keydown', 'keyup']) {
            info.addEventListener(type, event => event.stopPropagation());
        }
        info.onclick = event => {
            event.stopPropagation();
            onInspect(recipe);
        };
        card.appendChild(info);
    }
    return card;
}
