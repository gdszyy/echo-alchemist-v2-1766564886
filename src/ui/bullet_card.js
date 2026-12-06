/**
 * src/ui/bullet_card.js — [v10.0] 统一可视化弹药卡（Visual Bullet Card）与弹药解剖弹窗
 *
 * 复用场景：
 *   1) 战斗底部 3 槽可视弹匣条（主膛 + 候弹 1/2，一键切弹与点击解剖）
 *   2) 全屏「炼金倍率熔炉」合成页顶部选弹区（主弹/副弹点选）
 *   3) 弹药详情解剖弹窗（完整属性、输出预估、合成阶数）
 */
import { CONFIG } from '../config.js';
import {
    getAmmoReadabilityProfile,
    getExtraMulticast,
    getTotalShotCount,
    formatMulticastBadge,
    MULTICAST_RULE_EXPLAINER,
} from '../utils/ammo_readability.js';
import { readQueuedShot } from '../combat/emplacement_load.js';

export const BULLET_ATTR_META = {
    pyro:       { name: '火焰', short: '火', icon: '🔥', color: '#fb923c', bg: 'rgba(251,146,60,0.20)', border: 'rgba(251,146,60,0.65)' },
    cryo:       { name: '冰霜', short: '冰', icon: '❄️', color: '#67e8f9', bg: 'rgba(103,232,249,0.20)', border: 'rgba(103,232,249,0.65)' },
    lightning:  { name: '闪电', short: '雷', icon: '⚡', color: '#facc15', bg: 'rgba(250,204,21,0.22)', border: 'rgba(250,204,21,0.68)' },
    venom:      { name: '剧毒', short: '毒', icon: '☠️', color: '#4ade80', bg: 'rgba(74,222,128,0.20)', border: 'rgba(74,222,128,0.68)' },
    bounce:     { name: '弹射', short: '弹', icon: '🔄', color: '#f472b6', bg: 'rgba(244,114,182,0.20)', border: 'rgba(244,114,182,0.68)' },
    pierce:     { name: '穿透', short: '穿', icon: '↗️', color: '#a855f7', bg: 'rgba(168,85,247,0.22)', border: 'rgba(168,85,247,0.68)' },
    scatter:    { name: '散射', short: '散', icon: '✴️', color: '#d97706', bg: 'rgba(217,119,6,0.20)', border: 'rgba(217,119,6,0.62)' },
    laser:      { name: '激光', short: '光', icon: '🔦', color: '#38bdf8', bg: 'rgba(56,189,248,0.22)', border: 'rgba(56,189,248,0.68)' },
    echo:       { name: '回响', short: '响', icon: '🔊', color: '#cbd5e1', bg: 'rgba(203,213,225,0.20)', border: 'rgba(203,213,225,0.60)' },
    multicast:  { name: '连射', short: '连', icon: '⭐', color: '#fde047', bg: 'rgba(253,224,71,0.22)', border: 'rgba(253,224,71,0.72)' },
    damage:     { name: '增伤', short: '伤', icon: '💎', color: '#ef4444', bg: 'rgba(239,68,68,0.20)', border: 'rgba(239,68,68,0.68)' },
    wind:       { name: '疾风', short: '风', icon: '🌪️', color: '#5eead4', bg: 'rgba(94,234,212,0.20)', border: 'rgba(94,234,212,0.65)' },
    explosive:  { name: '爆破', short: '爆', icon: '💥', color: '#fca5a5', bg: 'rgba(252,165,165,0.22)', border: 'rgba(252,165,165,0.65)' },
    flying_sword: { name: '飞剑', short: '剑', icon: '⚔️', color: '#bae6fd', bg: 'rgba(186,230,253,0.20)', border: 'rgba(186,230,253,0.65)' },
};

export function getAttrMeta(key) {
    if (BULLET_ATTR_META[key]) return BULLET_ATTR_META[key];
    const cfg = CONFIG?.ui?.attributeDisplay?.[key];
    return {
        name: cfg?.name || key,
        short: String(cfg?.name || key).slice(0, 1),
        icon: cfg?.icon || '✦',
        color: cfg?.color || '#cbd5e1',
        bg: 'rgba(148,163,184,0.18)',
        border: 'rgba(148,163,184,0.45)',
    };
}

export function getFusionTier(recipe) {
    if (!recipe || !recipe._ammoFusion) return 0;
    const t = Number(recipe._ammoFusion.tier);
    return Number.isFinite(t) && t > 0 ? t : 1;
}

/**
 * 提取可视化弹药卡的结构化展示模型
 */
export function buildBulletCardModel(recipe, index = 0) {
    const profile = getAmmoReadabilityProfile(recipe || {});
    const tier = getFusionTier(recipe);
    const dmg = Math.max(1, Math.round(Number(recipe?.damage) || 1));
    // Ver 12.0 权威语义：单发不算连射（extraMulticast=0, hits=1）；连射+N 对应总发数 1+N
    const extraMulticast = getExtraMulticast(recipe, { respectSingleLock: true });
    const hits = getTotalShotCount(recipe);
    const multicastBadge = formatMulticastBadge(recipe, 'full');
    const traits = profile.entries.filter(e => e.key !== 'damage' && e.key !== 'multicast');
    const primaryKey = traits[0]?.key || (recipe?.isLaser ? 'laser' : (extraMulticast > 0 ? 'multicast' : 'damage'));
    const primaryMeta = getAttrMeta(primaryKey);
    const isCarry = !!recipe?._workshopCarry;
    const isRefill = !!(recipe?._workshopOrigin?.id && String(recipe._workshopOrigin.id).startsWith('refill:'));

    return {
        index,
        recipe,
        profile,
        tier,
        dmg,
        hits,
        extraMulticast,
        multicastBadge,
        shapeLabel: profile.shapeLabel || '基础弹',
        primaryKey,
        primaryMeta,
        traits,
        isCarry,
        isRefill,
        statsBadge: extraMulticast > 0 ? `伤${dmg} ×${hits}` : `伤${dmg}`,
    };
}

/**
 * 渲染统一可视化弹药卡 HTML（适配 390px 移动端窄槽与熔炉选弹）
 */
export function renderBulletCardHtml(recipe, options = {}) {
    const {
        index = 0,
        role = '',          // 'chamber' | 'reserve' | 'primary' | 'donor' | ''
        badgeText = '',     // 如 '主膛' / '主弹' / '拆解' / '换弹'
        compact = false,
        disabled = false,
        disabledReason = '',
        dataAttrs = '',
    } = options;

    if (!recipe) {
        return `<div class="vbc-card vbc-empty ${compact ? 'is-compact' : ''}" ${dataAttrs}>
            <div class="vbc-empty-dot">○</div>
            <div class="vbc-empty-label">空槽</div>
        </div>`;
    }

    const m = buildBulletCardModel(recipe, index);
    const maxPills = compact ? 3 : 4;
    const pills = m.traits.slice(0, maxPills).map(entry => {
        const meta = getAttrMeta(entry.key);
        return `<span class="vbc-pill" style="color:${meta.color};background:${meta.bg};border-color:${meta.border};">${meta.icon}${entry.value}</span>`;
    });
    if (pills.length === 0) {
        if (m.extraMulticast > 0) {
            const mm = getAttrMeta('multicast');
            pills.push(`<span class="vbc-pill" style="color:${mm.color};background:${mm.bg};border-color:${mm.border};" title="${MULTICAST_RULE_EXPLAINER}">${mm.icon}连射+${m.extraMulticast}(${m.hits}连发)</span>`);
        } else {
            const dm = getAttrMeta('damage');
            pills.push(`<span class="vbc-pill" style="color:${dm.color};background:${dm.bg};border-color:${dm.border};">纯胚</span>`);
        }
    }
    const extraCount = Math.max(0, m.traits.length - maxPills);
    if (extraCount > 0) {
        pills.push(`<span class="vbc-pill vbc-pill-more">+${extraCount}</span>`);
    }

    const roleClass = role ? `is-${role}` : '';
    const tierBadge = m.tier > 0 ? `<span class="vbc-tier" title="${m.tier}阶合成弹">★${m.tier}</span>` : '';
    const topBadge = badgeText ? `<span class="vbc-role-tag">${badgeText}</span>` : '';
    const carryTag = m.isCarry ? `<span class="vbc-carry-tag">留弹</span>` : '';

    return `<button type="button" class="vbc-card ${roleClass} ${compact ? 'is-compact' : ''} ${disabled ? 'is-disabled' : ''}"
        style="--vbc-accent:${m.primaryMeta.color};--vbc-accent-bg:${m.primaryMeta.bg};"
        ${disabled ? 'disabled aria-disabled="true"' : ''} ${dataAttrs}>
        <div class="vbc-head">
            <span class="vbc-orb" style="color:${m.primaryMeta.color};border-color:${m.primaryMeta.border};background:${m.primaryMeta.bg};">${m.primaryMeta.icon}</span>
            <span class="vbc-name">${m.shapeLabel}</span>
            ${tierBadge}
            ${topBadge}
            ${carryTag}
        </div>
        <div class="vbc-stats-row">
            <span class="vbc-dmg">${m.statsBadge}</span>
            ${disabledReason ? `<span class="vbc-disabled-msg">${disabledReason}</span>` : ''}
        </div>
        <div class="vbc-pills">${pills.join('')}</div>
    </button>`;
}

/**
 * 打开移动端友好的「弹药解剖弹窗」（展示完整属性、单发出膛预估与合成阶数）
 */
export function openBulletAnatomyModal(game, ammoIndex = 0) {
    const queue = Array.isArray(game?.ammoQueue) ? game.ammoQueue : [];
    const recipe = queue[ammoIndex] || queue[0];
    if (!recipe || typeof document === 'undefined') return false;

    const existing = document.getElementById('bullet-anatomy-overlay');
    if (existing) existing.remove();

    const m = buildBulletCardModel(recipe, ammoIndex);
    let shotEstimate = '';
    try {
        const shot = readQueuedShot(game, queue, ammoIndex, ammoIndex === 0);
        if (shot) shotEstimate = `出膛预估：${shot.power} · ${shot.burst}`;
    } catch { /* fallback */ }

    const allRows = [];
    allRows.push({
        icon: '💥',
        name: '基础伤害',
        val: `${m.dmg}`,
        color: '#fef08a',
        desc: '单次碰撞基础伤害（受符文、遗物与技能倍率加成）',
    });
    if (m.extraMulticast > 0) {
        allRows.push({
            icon: '⭐',
            name: `连射+${m.extraMulticast} (${m.hits}连发)`,
            val: `×${m.hits}`,
            color: '#fde047',
            desc: MULTICAST_RULE_EXPLAINER,
        });
    }
    for (const entry of m.traits) {
        const meta = getAttrMeta(entry.key);
        allRows.push({
            icon: meta.icon,
            name: meta.name,
            val: `${entry.value} 层`,
            color: meta.color,
            desc: CONFIG?.ui?.attributeDisplay?.[entry.key]?.desc || `携带 ${entry.value} 层「${meta.name}」属性效果`,
        });
    }

    const overlay = document.createElement('div');
    overlay.id = 'bullet-anatomy-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '弹药详情');
    overlay.innerHTML = `
        <div class="vbc-anatomy-sheet">
            <div class="vbc-anatomy-head">
                <div class="vbc-anatomy-title-wrap">
                    <span class="vbc-orb vbc-orb-lg" style="color:${m.primaryMeta.color};border-color:${m.primaryMeta.border};background:${m.primaryMeta.bg};">${m.primaryMeta.icon}</span>
                    <div>
                        <div class="vbc-anatomy-title">${m.shapeLabel}${m.tier > 0 ? ` <span class="vbc-tier">★${m.tier}阶</span>` : ''}</div>
                        <div class="vbc-anatomy-sub">${shotEstimate || `弹匣第 ${ammoIndex + 1} 槽 · ${m.statsBadge}`}</div>
                    </div>
                </div>
                <button type="button" class="vbc-anatomy-close" aria-label="关闭">✕</button>
            </div>
            <div class="vbc-anatomy-list">
                ${allRows.map(row => `
                    <div class="vbc-anatomy-row">
                        <span class="vbc-anatomy-row-icon">${row.icon}</span>
                        <div class="vbc-anatomy-row-info">
                            <div class="vbc-anatomy-row-name" style="color:${row.color};">${row.name}</div>
                            <div class="vbc-anatomy-row-desc">${row.desc}</div>
                        </div>
                        <span class="vbc-anatomy-row-val" style="color:${row.color};">${row.val}</span>
                    </div>
                `).join('')}
            </div>
            <div class="vbc-anatomy-foot">
                ${ammoIndex > 0 ? `<button type="button" class="vbc-anatomy-action vbc-anatomy-swap">切换此弹入膛</button>` : ''}
                <button type="button" class="vbc-anatomy-action vbc-anatomy-ok">关闭</button>
            </div>
        </div>
    `;

    const close = () => overlay.remove();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('.vbc-anatomy-close')?.addEventListener('click', close);
    overlay.querySelector('.vbc-anatomy-ok')?.addEventListener('click', close);
    overlay.querySelector('.vbc-anatomy-swap')?.addEventListener('click', () => {
        close();
        if (typeof game?.ui_swapAmmoToChamber === 'function') {
            game.ui_swapAmmoToChamber(ammoIndex);
        }
    });

    (document.getElementById('game-container') || document.body).appendChild(overlay);
    return true;
}
