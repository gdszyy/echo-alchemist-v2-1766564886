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
import { workshopMarbleDisplay } from '../workshop_flow.js';

const RARITY_BADGE_MAP = {
    rare: { label: '稀有 · 6 珠', cls: 'is-rare' },
    epic: { label: '史诗 · 8 珠', cls: 'is-epic' },
    legendary: { label: '传说 · 10 珠', cls: 'is-legendary' },
};

function marbleTypeToPreviewRecipe(type) {
    if (!type || type === 'white') return { damage: 1 };
    if (type === 'laser') return { damage: 1, laser: 1, isLaser: true };
    if (type === 'flying_sword') return { damage: 1, flying_sword: 1, type: 'flying_sword' };
    return { damage: 1, [type]: 1 };
}

function renderMarbleChipStrip(marbleTypes = []) {
    return marbleTypes.map((type) => {
        const meta = workshopMarbleDisplay(type);
        let imgUrl = '';
        try {
            imgUrl = getAmmoTokenDataUrl(marbleTypeToPreviewRecipe(type), 20);
        } catch {
            imgUrl = '';
        }
        if (imgUrl) {
            return `<span class="bp-marble-pill" title="${meta.name}" style="border-color:${meta.color};"><img src="${imgUrl}" alt="${meta.name}" width="16" height="16" /></span>`;
        }
        return `<span class="bp-marble-pill" title="${meta.name}" style="border-color:${meta.color};color:${meta.color};">${meta.icon}</span>`;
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
        return `
            <button type="button" class="boss-pack-card is-dir-${item.packDirection} ${rarityMeta.cls}" data-bp-idx="${idx}">
                <div class="bp-card-head">
                    <span class="bp-dir-tag">${dirMeta.icon} ${dirMeta.label}方向</span>
                    <span class="bp-count-pill">${item.marbleTypes.length} 珠 · ${purePct}%纯净</span>
                </div>
                <div class="bp-card-body-row" style="display:flex;align-items:center;gap:10px;margin:4px 0;">
                    <img src="${artSpec.imgSrc}" alt="${item.name}" width="44" height="58" style="width:44px;height:58px;object-fit:cover;border-radius:6px;border:1px solid ${artSpec.border};image-rendering:pixelated;flex-shrink:0;" />
                    <div style="min-width:0;flex:1;text-align:left;">
                        <div class="bp-card-title">${item.name}</div>
                        <div class="bp-card-summary">${item.summary}</div>
                    </div>
                </div>
                <div class="bp-marble-strip">${renderMarbleChipStrip(item.marbleTypes)}</div>
                <div class="bp-card-cta">🎁 免费领取并研磨</div>
            </button>
        `;
    }).join('');

    overlay.innerHTML = `
        <div class="boss-pack-shell">
            <div class="bp-header">
                <div class="bp-kicker">🏆 ${bossTitle} · R${reward.round || game.round || 1}</div>
                <div class="bp-title-row">
                    <h2>首领稀有弹珠包 · 三选一</h2>
                    <span class="bp-rarity-badge ${rarityMeta.cls}">${rarityMeta.label}</span>
                </div>
                <p class="bp-sub">免费择一立即投入分馏研磨（约 30% 纯净弹 + 70% 定向高阶素材）</p>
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
