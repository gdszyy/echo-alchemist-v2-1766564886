/**
 * src/ui/boss_pack_reward_ui.js — [Ver 16.0] Boss 击杀免费赠送「稀有弹珠包三选一」UI
 *
 * 设计要点：
 *  - 挂载于 document.body，暗黑炼金风，无放弃按钮（三选一免费领取）。
 *  - 依据击杀回合与 Boss 阶位展示稀有度（稀有 6 珠 / 史诗 8 珠 / 传说 10 珠），
 *    提供「火力 / 弹道 / 元素」三方向研磨材料包，并以弹珠图像展示 50% 纯净 + 50% 偏向组成。
 *  - 选定后将选中料包立即插入 pendingRoundStartRewards 队首并继续 sys_startRoundStartResolver。
 */
import { audio } from '../audio.js';
import { createBossRewardPackChoices, getBossRewardPackRarity, GRIND_MATERIAL_PACK_DIRECTIONS, resolveMarblePackArtSpec } from '../data/stage_shop_catalog.js';
import { getAmmoTokenDataUrl } from '../pixel/ammo_token.js';
import { showToast } from '../utils/math_utils.js';
import { workshopMarbleDisplay, resolveTranscendentForm } from '../workshop_flow.js';

const RARITY_BADGE_MAP = {
    rare: { label: '稀有 · 6 珠', cls: 'is-rare' },
    epic: { label: '史诗 · 8 珠', cls: 'is-epic' },
    legendary: { label: '传说 · 10 珠', cls: 'is-legendary' },
};

function marbleTypeToPreviewRecipe(type) {
    if (!type || type === 'white') return { damage: 1 };
    // [Ver 17.1] 超凡珠：按签名属性出图，并带上 transcendent 品阶标记
    const transcendent = resolveTranscendentForm(type);
    if (transcendent) {
        return {
            damage: transcendent.baseDamage,
            ...transcendent.attrs,
            _marbleType: type,
            _marbleRarity: 'transcendent',
            _transcendentForm: transcendent.key,
            isTranscendent: true,
        };
    }
    if (type === 'laser') return { damage: 1, laser: 1, isLaser: true };
    if (type === 'flying_sword') return { damage: 1, flying_sword: 1, type: 'flying_sword' };
    return { damage: 1, [type]: 1 };
}

// 超凡珠金徽（内联样式，不依赖外部 CSS 即可清晰渲染）
const TRANSCENDENT_PILL_STYLE = 'border-color:#fbbf24;background:linear-gradient(160deg,rgba(120,53,15,0.92),rgba(69,26,3,0.92));box-shadow:0 0 0 1px rgba(253,224,71,0.55) inset;color:#fde047;';

function renderMarbleChipStrip(marbleTypes = []) {
    return marbleTypes.map((type) => {
        const meta = workshopMarbleDisplay(type);
        const isTranscendent = meta.isTranscendent === true;
        const pillStyle = isTranscendent ? TRANSCENDENT_PILL_STYLE : `border-color:${meta.color};`;
        const titleText = isTranscendent ? `✦ ${meta.name}（超凡出货）` : meta.name;
        let imgUrl = '';
        try {
            imgUrl = getAmmoTokenDataUrl(marbleTypeToPreviewRecipe(type), 20);
        } catch {
            imgUrl = '';
        }
        if (imgUrl) {
            return `<span class="bp-marble-pill${isTranscendent ? ' is-transcendent' : ''}" title="${titleText}" style="${pillStyle}"><img src="${imgUrl}" alt="${meta.name}" width="16" height="16" />${isTranscendent ? '<b class="bp-trans-star">✦</b>' : ''}</span>`;
        }
        return `<span class="bp-marble-pill${isTranscendent ? ' is-transcendent' : ''}" title="${titleText}" style="${pillStyle}color:${isTranscendent ? '#fde047' : meta.color};">${meta.icon}</span>`;
    }).join('');
}

export function showBossPackSelection(game, reward = {}, options = {}) {
    if (!game) return false;
    const rarity = reward.rarity || getBossRewardPackRarity(reward.round || game.round || 1, { isBigBoss: reward.isBigBoss });
    const choices = Array.isArray(reward.choices) && reward.choices.length === 3
        ? reward.choices
        : createBossRewardPackChoices(reward.round || game.round || 1, {
            isBigBoss: reward.isBigBoss,
            rarity,
        }, typeof game.runRng === 'function' ? game.runRng : Math.random);

    const commitChoice = (picked) => {
        if (!picked) return false;
        const roundNow = reward.round || game.round || 1;
        if (reward.id && typeof game.sys_completeRoundStartReward === 'function') {
            game.sys_completeRoundStartReward(reward.id);
        }
        if (!Array.isArray(game.pendingRoundStartRewards)) {
            game.pendingRoundStartRewards = [];
        }
        const packId = `boss-pack:${game._runLifecycleEpoch || 0}:${roundNow}:${picked.packDirection || 'mixed'}:${Date.now()}`;
        game.pendingRoundStartRewards.unshift({
            id: packId,
            type: 'marble_pack',
            packId: picked.packDirection || 'mixed',
            packDirection: picked.packDirection || 'mixed',
            biasMarble: picked.biasMarble || null,
            rarity: picked.rarity || rarity,
            source: 'boss_pack_choice',
            sourceLabel: picked.name || '首领稀有弹珠包',
            preservePackSize: true,
            marbleTypes: Array.isArray(picked.marbleTypes) ? picked.marbleTypes.slice() : ['white', 'white', 'white', 'damage', 'damage', 'damage'],
            // [Ver 17.1] 超凡出货留档（金徽 / 存档复算）
            hasTranscendent: picked.hasTranscendent === true,
            transcendentForm: picked.transcendentForm || null,
            transcendentChance: Number(picked.transcendentChance) || 0,
            transcendentOrigin: 'marble_pack',
            round: roundNow,
        });
        game._roundStartResolverActive = false;
        try {
            showToast?.(`🎁 已领取 ${picked.name}，立即投入分馏研磨！`);
        } catch { /* ignore */ }
        try { game.sys_saveRunState?.(); } catch { /* ignore */ }
        if (typeof options.onPicked === 'function') {
            options.onPicked(picked);
        } else if (typeof game.sys_startRoundStartResolver === 'function') {
            game.sys_startRoundStartResolver();
        }
        return true;
    };

    if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') {
        return commitChoice(choices[0]);
    }

    const prev = document.getElementById('boss-pack-reward-overlay');
    if (prev) prev.remove();

    const overlay = document.createElement('div');
    overlay.id = 'boss-pack-reward-overlay';
    overlay.className = 'boss-pack-overlay';
    overlay.setAttribute?.('role', 'dialog');
    overlay.setAttribute?.('aria-modal', 'true');

    const rarityMeta = RARITY_BADGE_MAP[rarity] || RARITY_BADGE_MAP.rare;
    const bossTitle = reward.bossName ? `击败 ${reward.bossName}` : '首领战利品';

    const cardsHtml = choices.map((item, idx) => {
        const dirMeta = GRIND_MATERIAL_PACK_DIRECTIONS[item.packDirection] || GRIND_MATERIAL_PACK_DIRECTIONS.firepower;
        const pureCount = item.marbleTypes.filter(t => t === 'white' || t === 'normal').length;
        const purePct = Math.round((pureCount / Math.max(1, item.marbleTypes.length)) * 100);
        const artSpec = resolveMarblePackArtSpec(item);
        // [Ver 17.1] 超凡金徽与「✦ 含超凡出货」标注
        const transcendentTypes = item.marbleTypes.filter(t => resolveTranscendentForm(t));
        const transcendentMeta = transcendentTypes.length > 0 ? resolveTranscendentForm(transcendentTypes[0]) : null;
        const hasTranscendent = item.hasTranscendent === true || transcendentTypes.length > 0;
        const transcendentChancePct = Math.round((Number(item.transcendentChance) || 0) * 100);
        const transcendentFlag = hasTranscendent
            ? `<div class="bp-transcendent-flag" style="display:flex;align-items:center;gap:5px;margin:2px 0 0;padding:3px 6px;border-radius:5px;border:1px solid rgba(253,224,71,0.85);background:linear-gradient(100deg,rgba(120,53,15,0.95),rgba(69,26,3,0.95));box-shadow:0 0 0 1px rgba(251,191,36,0.28) inset;color:#fde047;font-size:10.5px;font-weight:700;letter-spacing:0.4px;">
                        <span class="bp-transcendent-gem" style="display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff7cc,#fbbf24 55%,#b45309);color:#3f2504;font-size:9px;font-weight:900;">✦</span>
                        <span>含超凡出货${transcendentMeta ? ` · ${transcendentMeta.name}` : ''}</span>
                    </div>`
            : (transcendentChancePct > 0
                ? `<div class="bp-transcendent-chance" style="margin:2px 0 0;font-size:10px;color:rgba(253,224,71,0.72);letter-spacing:0.3px;">✦ ${transcendentChancePct}% 概率含超凡出货</div>`
                : '');
        return `
            <button type="button" class="boss-pack-card is-dir-${item.packDirection} ${rarityMeta.cls}${hasTranscendent ? ' has-transcendent' : ''}" data-bp-idx="${idx}" data-has-transcendent="${hasTranscendent ? '1' : '0'}">
                <div class="bp-card-head">
                    <span class="bp-dir-tag">${dirMeta.icon} ${dirMeta.label}方向</span>
                    <span class="bp-count-pill">${item.marbleTypes.length} 珠 · ${purePct}%纯净</span>
                </div>
                <div class="bp-card-body-row" style="display:flex;align-items:center;gap:10px;margin:4px 0;">
                    <img src="${artSpec.imgSrc}" alt="${item.name}" width="44" height="58" style="width:44px;height:58px;object-fit:cover;border-radius:6px;border:1px solid ${hasTranscendent ? '#fbbf24' : artSpec.border};image-rendering:pixelated;flex-shrink:0;" />
                    <div style="min-width:0;flex:1;text-align:left;">
                        <div class="bp-card-title">${item.name}</div>
                        <div class="bp-card-summary">${item.summary}</div>
                    </div>
                </div>
                ${transcendentFlag}
                <div class="bp-marble-strip">${renderMarbleChipStrip(item.marbleTypes)}</div>
                <div class="bp-card-cta">🎁 免费领取并研磨</div>
            </button>
        `;
    }).join('');

    const anyTranscendent = choices.some(item => item.hasTranscendent === true
        || (Array.isArray(item.marbleTypes) && item.marbleTypes.some(t => resolveTranscendentForm(t))));

    overlay.innerHTML = `
        <div class="boss-pack-shell">
            <div class="bp-header">
                <div class="bp-kicker">🏆 ${bossTitle} · R${reward.round || game.round || 1}</div>
                <div class="bp-title-row">
                    <h2>首领稀有弹珠包 · 三选一</h2>
                    <span class="bp-rarity-badge ${rarityMeta.cls}">${rarityMeta.label}</span>
                </div>
                <p class="bp-sub">免费择一立即投入分馏研磨（约 30% 纯净弹 + 70% 定向高阶素材）${rarity === 'legendary'
                    ? ` · ✦ 传说包 50% 含超凡珠${reward.isBigBoss ? '（大首领 100% 保底）' : ''}`
                    : (rarity === 'epic' ? ' · ✦ 史诗包 20% 含超凡珠' : '')}${anyTranscendent ? ' · 本批已析出超凡珠' : ''}</p>
            </div>
            <div class="bp-cards-list">${cardsHtml}</div>
        </div>
    `;

    let pickedOnce = false;
    overlay.querySelectorAll('[data-bp-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
            if (pickedOnce) return;
            pickedOnce = true;
            const idx = Number(btn.getAttribute('data-bp-idx'));
            const chosen = choices[idx] || choices[0];
            try { audio?.playUiClick?.('confirm'); } catch { /* ignore */ }
            overlay.remove();
            commitChoice(chosen);
        });
    });

    document.body.appendChild(overlay);
    return true;
}
