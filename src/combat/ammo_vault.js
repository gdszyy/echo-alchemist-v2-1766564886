/**
 * src/combat/ammo_vault.js — [Ver 13.1] 持久化弹药库存系统、375×667 弹药管理页与「⚗️ 八大超凡概率淬火精炼」共享工作台
 *
 * 设计要点：
 *  1) 换下来的旧子弹、未参合新弹或多余炼成弹药全部自动存入 `game.ammoVault`（上限 18 枚），绝不消失；
 *  2) 出战弹匣固定 3 槽，库存可随时与任意出战槽 1 键互换，或直接作为副弹送入「炼金倍率熔炉」；
 *  3) 内置「⚗️ 属性精炼」共享工作台，展示全部 8 套独立超凡形态（疾风/飞剑/集束星雨/熔核/冰棺/磁暴/瘟疫/棱镜反应核），
 *     实时显示 10%–100% 淬火概率条、垫刀 +15% 稳定度、R3 首炼券免费 100% 角标、3 行精简 diff，
 *     并在点击后明确区分「✨ 淬火成功升阶！」与「💥 淬火微裂：轻损 1 层，下次成功率 +15% & 返 3 碎片」真实反馈；
 *  4) 严守 G3/G4/G5 与 WCAG 2.1 AAA 门禁：挂载 document.body、阻断全套指针冒泡、getAmmoTokenCanvas() 零破图、
 *     禁用态实底高对比（严禁 opacity < 0.85）。
 */
import { workshopCloneRecipes } from '../workshop_flow.js';
import { getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import * as BulletCard from '../ui/bullet_card.js';
import { showToast } from '../utils/math_utils.js';
import {
    MAX_REFINE_PER_RUN,
    REFINEMENT_RECIPE_LIST,
    ROMAN_RANKS,
    applyRefinementToBullet,
    collectRefinementTargets,
    evaluateRefinementStatus,
    getAllRefinedForms,
    getEligibleRefinements,
    hasAnyRefinement,
    isRefinedThisRound,
    normalizeRefineFormKey,
    previewRefinement,
} from './ammo_refinement.js';

export const MAX_AMMO_VAULT_SIZE = 18;

export function ensureAmmoVault(game) {
    if (!game) return [];
    if (!Array.isArray(game.ammoVault)) game.ammoVault = [];
    return game.ammoVault;
}

function isStorableRecipe(recipe) {
    if (!recipe || typeof recipe !== 'object') return false;
    if (recipe._workshopCarry) return false;
    return hasAnyRefinement(recipe)
        || Number(recipe.damage) > 0 || Number(recipe.bounce) > 0 || Number(recipe.pierce) > 0
        || Number(recipe.pyro) > 0 || Number(recipe.cryo) > 0 || Number(recipe.lightning) > 0
        || Number(recipe.venom) > 0 || Number(recipe.scatter) > 0 || Number(recipe.laser) > 0
        || Number(recipe.wind) > 0 || Number(recipe.flying_sword) > 0 || Number(recipe.overcharge) > 0
        || Number(recipe.echo) > 0 || Number(recipe.multicast) > 0
        || !!recipe.isLaser || !!recipe.explosive || recipe.type === 'flying_sword';
}

/**
 * 将换下或未上阵的子弹存入持久化弹药库存
 */
export function storeBulletsInVault(game, recipes = [], { silent = false, toastPrefix = '换下子弹' } = {}) {
    if (!game) return 0;
    const vault = ensureAmmoVault(game);
    const list = Array.isArray(recipes) ? recipes : [recipes];
    const cloned = workshopCloneRecipes(list.filter(isStorableRecipe));
    let added = 0;
    for (const r of cloned) {
        delete r._workshopCarry;
        delete r._marbleIndex;
        vault.unshift(r);
        added += 1;
    }
    if (vault.length > MAX_AMMO_VAULT_SIZE) {
        vault.length = MAX_AMMO_VAULT_SIZE;
    }
    if (added > 0 && !silent && typeof document !== 'undefined') {
        try {
            showToast(`📦 ${added} 枚${toastPrefix}已存入弹药库存（共 ${vault.length} 枚）`);
        } catch { /* headless env */ }
    }
    return added;
}

export function removeVaultBullet(game, vaultIndex) {
    const vault = ensureAmmoVault(game);
    if (!Number.isInteger(vaultIndex) || vaultIndex < 0 || vaultIndex >= vault.length) return null;
    const [removed] = vault.splice(vaultIndex, 1);
    return removed || null;
}

function getActiveMagazineSlots(game) {
    const base = Array.isArray(game?.workshopRun?.baseMagazine) && game.workshopRun.baseMagazine.length > 0
        ? game.workshopRun.baseMagazine
        : (Array.isArray(game?.ammoQueue) ? game.ammoQueue.filter(r => r && !r._workshopCarry) : []);
    return base;
}

/**
 * 将出战弹匣指定槽位与弹药库存指定槽位互换
 */
export function swapMagazineWithVault(game, magIndex, vaultIndex) {
    if (!game) return false;
    const vault = ensureAmmoVault(game);
    const mag = getActiveMagazineSlots(game);
    if (!Number.isInteger(magIndex) || magIndex < 0 || magIndex >= mag.length) return false;
    if (!Number.isInteger(vaultIndex) || vaultIndex < 0 || vaultIndex >= vault.length) return false;

    const nextMag = workshopCloneRecipes(mag);
    const [fromMag] = workshopCloneRecipes([nextMag[magIndex]]);
    const [fromVault] = workshopCloneRecipes([vault[vaultIndex]]);
    nextMag[magIndex] = fromVault;
    vault[vaultIndex] = fromMag;

    const carry = Array.isArray(game.ammoQueue)
        ? workshopCloneRecipes(game.ammoQueue.filter(r => r && r._workshopCarry))
        : [];
    if (game.workshopRun) {
        game.workshopRun.baseMagazine = workshopCloneRecipes(nextMag);
    }
    game.ammoQueue = [...carry, ...workshopCloneRecipes(nextMag)];
    game._chargedAmmoQueue = null;
    if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
    if (typeof game.ui_renderRecipeHUD === 'function') game.ui_renderRecipeHUD();
    try { game.sys_saveRunState?.(); } catch { /* ignore */ }
    return true;
}

function spriteUrl(recipe, size = 36) {
    try {
        const c = getAmmoTokenCanvas(recipe, size);
        return typeof c?.toDataURL === 'function' ? c.toDataURL() : '';
    } catch {
        return '';
    }
}

function safeComputeStarProfile(recipe) {
    if (typeof BulletCard.computeBulletStarProfile === 'function') {
        try {
            return BulletCard.computeBulletStarProfile(recipe || {});
        } catch { /* fallback below */ }
    }
    const m = BulletCard.buildBulletCardModel(recipe || {}, 0);
    const traits = m.traits || [];
    const totalLayers = traits.reduce((s, t) => s + (Number(t.value) || 0), 0);
    const overallStars = Math.max(1, Math.min(5, Math.round(1 + (m.dmg + m.extraMulticast * 2 + totalLayers) / 6)));
    const specials = [];
    for (const rf of getAllRefinedForms(recipe)) {
        specials.push({
            icon: rf.icon,
            label: `${rf.shortName}${rf.roman}`,
            color: rf.color,
            bg: rf.def.bg,
            border: rf.def.border,
        });
    }
    if (recipe?.wind > 0) specials.push({ icon: '🌪️', label: `疾风${recipe.wind}` });
    if (recipe?.flying_sword > 0 || recipe?.type === 'flying_sword') specials.push({ icon: '⚔️', label: `飞剑${Math.max(1, Number(recipe?.flying_sword) || 0)}` });
    if (recipe?._prismRefined) specials.push({ icon: '🌈', label: '棱镜' });
    if (recipe?.overcharge > 0) specials.push({ icon: '⚡', label: `超载${recipe.overcharge}` });
    if (recipe?.isLaser || recipe?.laser > 0) specials.push({ icon: '🔦', label: '激光' });
    if (recipe?.explosive) specials.push({ icon: '💥', label: '爆破' });
    if (recipe?.echo > 0) specials.push({ icon: '🔊', label: `回响${recipe.echo}` });
    return { overallStars, specials };
}

function formatStarLine(recipe) {
    const prof = safeComputeStarProfile(recipe);
    const stars = Math.max(1, Math.min(5, Math.round(Number(prof?.overallStars) || 1)));
    const filled = '★'.repeat(stars);
    const empty = '☆'.repeat(5 - stars);
    const specials = Array.isArray(prof?.specials)
        ? prof.specials.slice(0, 2).map(s => {
            if (typeof s === 'string') return `<span style="padding:0 4px;border-radius:4px;background:#064e3b;color:#f0fdf4;font-size:9px;font-weight:800;">${s}</span>`;
            const icon = s?.icon || '';
            const text = s?.label || s?.short || s?.name || '';
            return `<span class="vbc-refine-chip" style="padding:0 4px;border-radius:4px;background:#1e293b;border:1px solid #fbbf24;color:#fef3c7;font-size:9px;font-weight:800;">${icon}${text}</span>`;
        }).join('')
        : '';
    return `<span style="color:#fde047;letter-spacing:-0.5px;">${filled}<span style="color:#475569;">${empty}</span></span>${specials}`;
}

function renderCompareBulletCard(recipe, badgeText, role = '') {
    if (!recipe) return '';
    if (typeof BulletCard.renderBulletCardHtml === 'function') {
        return BulletCard.renderBulletCardHtml(recipe, {
            role,
            badgeText,
            compact: true,
            dataAttrs: 'tabindex="-1" style="pointer-events:none;width:100%;"',
        });
    }
    const m = BulletCard.buildBulletCardModel(recipe, 0);
    const url = spriteUrl(recipe, 36);
    return `
        <div class="vbc-card is-compact ${role ? `is-${role}` : ''}">
            <div class="vbc-head">
                <img src="${url}" alt="" style="width:28px;height:28px;image-rendering:pixelated;" />
                <span class="vbc-name">${m.shapeLabel}</span>
                ${badgeText ? `<span class="vbc-role-tag">${badgeText}</span>` : ''}
            </div>
            <div class="vbc-stats-row">
                <span class="vbc-dmg">${m.statsBadge}</span>
                <span>${formatStarLine(recipe)}</span>
            </div>
        </div>
    `;
}

function formatCostSummary(preview) {
    if (!preview) return '';
    if (preview.ticketApplied) return '🎫 R3 首炼券免费（0 层消耗）';
    const parts = [];
    for (const [key, val] of Object.entries(preview.consumed || {})) {
        const meta = BulletCard.getAttrMeta(key);
        const beforeVal = Number(preview.before?.[key]) || 0;
        const afterVal = Number(preview.after?.[key]) || 0;
        parts.push(`${meta.icon}${meta.name} ${beforeVal}→${afterVal} (-${val})`);
    }
    const floorHint = preview.formKey === 'prism'
        ? '各在场元素保底留 1'
        : `保底留 ${preview.floor} 层`;
    return parts.length > 0 ? `${parts.join(' · ')}（${floorHint}）` : `无消耗（${floorHint}）`;
}

function renderOutcomeBannerHtml(outcome) {
    if (!outcome || !outcome.ok) return '';
    const icon = outcome.def?.icon || '⚗️';
    const name = outcome.def?.name || outcome.formKey;
    if (outcome.succeeded) {
        const roman = ROMAN_RANKS[outcome.rank] || 'Ⅰ';
        const ticketNote = outcome.ticketUsed ? ' · 首炼券免费 0 消耗' : '';
        return `
            <div class="rf-feedback-banner is-success" data-refine-outcome="success" style="padding:6px 8px;border-radius:8px;background:#064e3b;border:1.5px solid #34d399;color:#f0fdf4;font-size:11px;font-weight:900;line-height:1.4;">
                ✨ 淬火成功升阶！已觉醒【${icon} ${name}${roman}】${ticketNote}
            </div>
        `;
    }
    const pityPct = Math.round((outcome.newPity || 0) * 100);
    return `
        <div class="rf-feedback-banner is-shatter" data-refine-outcome="fail" style="padding:6px 8px;border-radius:8px;background:#451a03;border:1.5px solid #fbbf24;color:#fef3c7;font-size:11px;font-weight:900;line-height:1.4;">
            💥 淬火微裂：轻损 ${outcome.lostLayers} 层，下次成功率 +15%（累计 +${pityPct}%）& 返 ${outcome.refundedFragments} 碎片
        </div>
    `;
}

/**
 * 共享「⚗️ 八大超凡概率淬火」交互面板渲染器（同时供弹药库弹窗与倍率熔炉顶栏精炼视图复用）
 */
export function renderRefinementWorkspaceHtml(game, state = {}, options = {}) {
    const targets = collectRefinementTargets(game, options.context || null);
    if (targets.length === 0) {
        return `<div class="av-empty">当前没有可检视的弹药</div>`;
    }

    const evalOpts = { game };
    const runRefineCount = Number(game?.runRefineCount) || 0;
    const hasTicket = !!game?.firstRefineTicket;

    // 默认优先聚焦到第一枚可精炼的子弹
    let selectedTargetIdx = Number.isInteger(state.targetIdx) ? state.targetIdx : -1;
    if (selectedTargetIdx < 0 || selectedTargetIdx >= targets.length) {
        const firstReady = targets.findIndex(t => t.hasEligible);
        selectedTargetIdx = firstReady >= 0 ? firstReady : 0;
    }
    const target = targets[selectedTargetIdx];
    const recipe = target.recipe;

    let selectedFormKey = normalizeRefineFormKey(state.recipeId || '');
    if (!REFINEMENT_RECIPE_LIST.some(r => r.formKey === selectedFormKey)) {
        selectedFormKey = target.eligible[0]?.formKey || REFINEMENT_RECIPE_LIST[0].formKey;
    }

    const status = evaluateRefinementStatus(recipe, selectedFormKey, evalOpts);
    const preview = previewRefinement(recipe, selectedFormKey, evalOpts);
    const activeDef = REFINEMENT_RECIPE_LIST.find(r => r.formKey === selectedFormKey) || REFINEMENT_RECIPE_LIST[0];

    const headerStripHtml = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding:4px 7px;border-radius:8px;background:#0f172a;border:1px solid #334155;">
            <span style="font-size:10px;font-weight:800;color:#e2e8f0;">🔥 概率淬火（10%→100%）· 本局 ${runRefineCount}/${MAX_REFINE_PER_RUN}</span>
            ${hasTicket
                ? `<span class="rf-ticket-badge">🎫 R3首炼券 · Ⅰ阶免费100%</span>`
                : `<span style="font-size:9.5px;font-weight:700;color:#cbd5e1;">微裂仅损1层 · 垫刀+15% · 返3碎片</span>`
            }
        </div>
    `;

    const outcomeHtml = renderOutcomeBannerHtml(state.lastOutcome);

    const targetChipsHtml = targets.map((item, idx) => {
        const active = idx === selectedTargetIdx;
        const m = BulletCard.buildBulletCardModel(item.recipe, idx);
        const url = spriteUrl(item.recipe, 24);
        const bestPct = Math.round((item.bestChance || 0) * 100);
        const lockedRound = item.refinedThisRound;
        let statePill = '';
        if (lockedRound) {
            statePill = `<span style="padding:0 4px;border-radius:4px;background:#1e293b;color:#e2e8f0;border:1px solid #64748b;font-size:9px;font-weight:900;">🔒本回合已炼</span>`;
        } else if (item.hasEligible) {
            const topTicket = item.eligible[0]?.ticketApplied;
            statePill = topTicket
                ? `<span class="rf-ticket-badge" style="padding:0 4px;border-radius:4px;background:#fbbf24;color:#090d16;font-size:9px;font-weight:900;">🎫100%</span>`
                : `<span style="padding:0 4px;border-radius:4px;background:#34d399;color:#090d16;font-size:9px;font-weight:900;">⚗️${bestPct}%</span>`;
        }
        const refinedTags = item.refinedForms.slice(0, 2).map(f =>
            `<span class="vbc-refine-chip" style="padding:0 3px;border-radius:3px;background:#1e293b;border:1px solid #fbbf24;color:#fef3c7;font-size:8.5px;font-weight:900;">${f.icon}${f.roman}</span>`
        ).join('');
        return `
            <button type="button" class="av-refine-target-chip ${active ? 'is-selected' : ''} ${item.hasEligible ? 'is-ready' : ''}" data-refine-target="${idx}"
                style="flex:0 0 auto;display:flex;align-items:center;gap:5px;padding:5px 8px;border-radius:8px;cursor:pointer;text-align:left;background:${active ? '#1e293b' : '#0f172a'};color:#f8fafc;border:1.5px solid ${active ? '#fbbf24' : (item.hasEligible ? '#34d399' : '#475569')};">
                <img src="${url}" alt="" style="width:22px;height:22px;image-rendering:pixelated;flex-shrink:0;" />
                <div style="display:flex;flex-direction:column;gap:1px;">
                    <div style="display:flex;align-items:center;gap:4px;font-size:10.5px;font-weight:800;color:${active ? '#fde047' : '#f8fafc'};white-space:nowrap;">
                        <span>${item.label}</span>${statePill}${refinedTags}
                    </div>
                    <div style="font-size:9.5px;color:#cbd5e1;white-space:nowrap;">${m.shapeLabel} · ${m.statsBadge}</div>
                </div>
            </button>
        `;
    }).join('');

    // 8 大独立超凡形态 4×2 网格（375×667 零溢出一屏尽览）
    const recipeCardsHtml = REFINEMENT_RECIPE_LIST.map((def) => {
        const st = evaluateRefinementStatus(recipe, def.formKey, evalOpts);
        const active = def.formKey === selectedFormKey;
        const chancePct = Math.round((st.chance || 0) * 100);
        const barPct = st.maxed ? 100 : (st.eligible ? chancePct : Math.round((st.progressRatio || 0) * 100));
        const pityPct = Math.round((st.pityBonus || 0) * 100);
        const curRoman = st.currentRank > 0 ? ROMAN_RANKS[st.currentRank] : '';

        let statusTag = '';
        if (st.maxed) {
            statusTag = `<span style="font-size:8.5px;font-weight:900;padding:0 3px;border-radius:3px;background:#fbbf24;color:#090d16;">满Ⅲ</span>`;
        } else if (st.eligible) {
            statusTag = st.ticketApplied
                ? `<span class="rf-ticket-badge" style="font-size:8.5px;font-weight:900;padding:0 3px;border-radius:3px;background:#fbbf24;color:#090d16;">🎫100%</span>`
                : `<span style="font-size:8.5px;font-weight:900;padding:0 3px;border-radius:3px;background:#34d399;color:#090d16;">${chancePct}%</span>`;
        } else {
            statusTag = `<span style="font-size:8.5px;font-weight:800;padding:0 3px;border-radius:3px;background:#1e293b;color:#e2e8f0;border:1px solid #475569;">${st.layers}/${st.minReq}</span>`;
        }

        const barColor = st.maxed ? '#fbbf24' : (st.eligible ? (chancePct >= 80 ? '#34d399' : (chancePct >= 40 ? '#fbbf24' : '#fdba74')) : '#64748b');
        const barTierCls = st.maxed || chancePct >= 100 ? 'is-max' : (chancePct >= 70 ? 'is-high' : (chancePct >= 40 ? 'is-mid' : 'is-low'));

        return `
            <button type="button" class="av-refine-recipe-card ${active ? 'is-active' : ''} ${st.eligible ? 'is-ready' : ''}" data-refine-recipe="${def.formKey}"
                style="display:flex;flex-direction:column;gap:3px;padding:5px 5px;border-radius:8px;cursor:pointer;text-align:left;background:${active ? '#1e293b' : '#0f172a'};color:#f8fafc;border:1.5px solid ${active ? '#fbbf24' : (st.eligible ? '#34d399' : '#334155')};min-width:0;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:2px;min-width:0;">
                    <span style="font-size:10px;font-weight:900;color:${def.color};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${def.icon}${def.shortName}${curRoman}</span>
                    ${statusTag}
                </div>
                <div class="rf-prob-bar ${barTierCls}" style="height:4px;border-radius:999px;background:#020617;overflow:hidden;">
                    <div class="rf-prob-fill ${barTierCls}" style="height:100%;width:${barPct}%;background:${barColor};"></div>
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;font-size:8.5px;color:#cbd5e1;white-space:nowrap;">
                    <span>${def.sourceLabel}${st.layers}</span>
                    ${pityPct > 0 ? `<span style="color:#fde047;font-weight:900;">+${pityPct}%</span>` : `<span>${ROMAN_RANKS[st.nextRank] || 'Ⅲ'}</span>`}
                </div>
            </button>
        `;
    }).join('');

    const curRankLabel = status.currentRank > 0 ? `${activeDef.shortName}${ROMAN_RANKS[status.currentRank]}` : '未觉醒';
    const nextRankLabel = status.maxed ? '已满阶 Ⅲ' : `${activeDef.name}${ROMAN_RANKS[status.nextRank]}`;
    const chancePct = Math.round((status.chance || 0) * 100);
    const failPct = Math.max(0, 100 - chancePct);
    const pityPct = Math.round((status.pityBonus || 0) * 100);
    const probBarColor = chancePct >= 80 ? '#34d399' : (chancePct >= 40 ? '#fbbf24' : '#fdba74');
    const detailBarTier = chancePct >= 100 ? 'is-max' : (chancePct >= 70 ? 'is-high' : (chancePct >= 40 ? 'is-mid' : 'is-low'));

    const detailHtml = preview
        ? `
            <div style="padding:7px 8px;border-radius:9px;background:#0f172a;border:1px solid #334155;display:flex;flex-direction:column;gap:5px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
                    <span style="font-size:11.5px;font-weight:900;color:${activeDef.color};">${activeDef.icon} ${curRankLabel} ➜ ${nextRankLabel}</span>
                    <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
                        ${status.ticketApplied ? `<span class="rf-ticket-badge">🎫 首炼券 100%</span>` : ''}
                        ${pityPct > 0 ? `<span class="rf-pity-pill ${pityPct >= 30 ? 'is-warm' : ''}">🛡️ 垫刀 +${pityPct}%</span>` : ''}
                        <span style="font-size:11px;font-weight:900;color:${probBarColor};">成功率 ${chancePct}%</span>
                    </div>
                </div>
                <div class="rf-prob-bar ${detailBarTier}" style="height:8px;border-radius:999px;background:#020617;border:1px solid #334155;overflow:hidden;">
                    <div class="rf-prob-fill ${detailBarTier}" style="height:100%;width:${chancePct}%;background:${probBarColor};transition:width 0.18s ease;"></div>
                </div>
                <div style="display:flex;flex-direction:column;gap:3px;font-size:10px;line-height:1.4;">
                    <div style="color:#fca5a5;font-weight:800;">① 消耗：${formatCostSummary(preview)}</div>
                    <div style="color:#6ee7b7;font-weight:800;">② ✨ 成功（${chancePct}%）：${preview.tier.effect}</div>
                    <div style="color:#fde68a;font-weight:800;">③ 💥 微裂（${failPct}%）：仅轻损 ${preview.failLoss} 层（守保底），永久垫刀 +15% & 返 ${preview.failRefundFragments} 碎片</div>
                </div>
            </div>
            <div class="av-refine-compare" style="display:grid;grid-template-columns:1fr 18px 1fr;gap:4px;align-items:stretch;">
                <div>${renderCompareBulletCard(preview.before, '淬火前', '')}</div>
                <div style="display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:900;color:#fbbf24;">➜</div>
                <div>${renderCompareBulletCard(preview.after, '成功态', 'primary')}</div>
            </div>
        `
        : `
            <div style="padding:8px 9px;border-radius:9px;background:#0f172a;border:1px solid #334155;display:flex;flex-direction:column;gap:5px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                    <span style="font-size:11.5px;font-weight:900;color:${activeDef.color};">${activeDef.icon} ${activeDef.name}（${curRankLabel} ➜ ${nextRankLabel}）</span>
                    ${pityPct > 0 ? `<span class="rf-pity-pill ${pityPct >= 30 ? 'is-warm' : ''}">🛡️ 垫刀 +${pityPct}%</span>` : ''}
                </div>
                <div style="font-size:10px;color:#cbd5e1;line-height:1.45;">${activeDef.desc}</div>
                <div style="display:flex;flex-direction:column;gap:2px;font-size:10px;font-weight:800;">
                    <span style="color:#fca5a5;">① 门槛：${activeDef.requireSummary}</span>
                    <span style="color:#6ee7b7;">② 质变：${status.tier?.effect || activeDef.gainSummary}</span>
                    <span style="color:#fde68a;">③ 进度：${status.reason || status.progressText}</span>
                </div>
            </div>
        `;

    const canExecute = !!preview;
    const executeBtnStyle = canExecute
        ? (status.ticketApplied
            ? 'background:#34d399 !important;color:#090d16 !important;border:2px solid #a7f3d0 !important;opacity:1 !important;'
            : 'background:#fbbf24 !important;color:#090d16 !important;border:2px solid #fef08a !important;opacity:1 !important;')
        : 'background:#1e293b !important;color:#e2e8f0 !important;border:2px dashed #64748b !important;opacity:1 !important;cursor:not-allowed;';

    const executeLabel = !canExecute
        ? `⏳ ${status.reason || status.progressText}`
        : (status.ticketApplied
            ? `🎫 首炼券免费淬火【${activeDef.icon} ${activeDef.name}Ⅰ】（100%）`
            : `🔥 概率淬火【${activeDef.icon} ${activeDef.name}${ROMAN_RANKS[status.nextRank]}】（${chancePct}%）`);

    return `
        <div class="av-refine-workspace" data-refine-workspace style="display:flex;flex-direction:column;gap:6px;flex:1 1 0;min-height:0;overflow-y:auto;padding-right:2px;">
            ${headerStripHtml}
            ${outcomeHtml}
            <div style="font-size:10px;font-weight:800;color:#6ee7b7;">① 选择子弹（不锁连射 · 换弹最多降 1 阶传承）</div>
            <div class="pf-mag-scroll" style="display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;">${targetChipsHtml}</div>

            <div style="font-size:10px;font-weight:800;color:#7dd3fc;">② 选择八大独立超凡形态（10% 起炼 · 满额 100%）</div>
            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;">${recipeCardsHtml}</div>

            <div style="font-size:10px;font-weight:800;color:#fde68a;">③ 淬火概率与 3 行精简对照</div>
            ${detailHtml}

            <button type="button" class="pf-btn-primary rf-action-btn av-refine-exec-btn ${status.ticketApplied ? 'is-ticket' : ''}" data-refine-exec="${selectedFormKey}" data-refine-src="${target.ref.source}" data-refine-idx="${target.ref.index}"
                ${canExecute ? '' : 'disabled aria-disabled="true"'}
                style="min-height:44px;border-radius:10px;font-size:12.5px;font-weight:900;${executeBtnStyle}">
                ${executeLabel}
            </button>
        </div>
    `;
}

/**
 * 绑定「⚗️ 八大超凡概率淬火」共享工作台事件
 */
export function bindRefinementWorkspaceEvents(container, game, state, { context = null, standalone = false, onRefresh = null, onRefined = null } = {}) {
    if (!container) return;
    container.querySelectorAll('[data-refine-target]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = Number(btn.dataset.refineTarget);
            state.targetIdx = idx;
            state.lastOutcome = null;
            const targets = collectRefinementTargets(game, context);
            const t = targets[idx];
            if (t?.eligible?.length > 0 && !t.eligible.some(r => r.formKey === normalizeRefineFormKey(state.recipeId))) {
                state.recipeId = t.eligible[0].formKey;
            }
            if (typeof onRefresh === 'function') onRefresh();
        });
    });
    container.querySelectorAll('[data-refine-recipe]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            state.recipeId = normalizeRefineFormKey(btn.dataset.refineRecipe);
            state.lastOutcome = null;
            if (typeof onRefresh === 'function') onRefresh();
        });
    });
    container.querySelector('[data-refine-exec]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const btn = e.currentTarget;
        if (btn.disabled) return;
        const formKey = normalizeRefineFormKey(btn.dataset.refineExec);
        const source = btn.dataset.refineSrc === 'vault' ? 'vault' : 'mag';
        const index = Number(btn.dataset.refineIdx);
        const res = applyRefinementToBullet(game, { source, index, context, standalone }, formKey, {
            useTicket: !!game?.firstRefineTicket,
        });
        if (!res.ok) {
            showToast(res.reason || '精炼条件未满足');
            return;
        }
        state.lastOutcome = res;
        if (res.succeeded) {
            const roman = ROMAN_RANKS[res.rank] || 'Ⅰ';
            showToast(`✨ 淬火成功升阶！${res.def.icon} ${res.def.name}${roman}${res.ticketUsed ? '（首炼券免费）' : ''}`);
        } else {
            showToast(`💥 淬火微裂：轻损 ${res.lostLayers} 层，下次成功率 +15% & 返 ${res.refundedFragments} 碎片`);
        }
        if (typeof onRefined === 'function') onRefined(res);
        if (typeof onRefresh === 'function') onRefresh();
    });
}

/**
 * 打开 375×667 移动端原生弹药库管理弹窗（出战 3 槽 ↔ 弹药库存互换 / ⚗️ 八大超凡淬火 / 一键进熔炉）
 */
export function openAmmoVaultModal(game, { onOpenFusion = null, onClose = null, initialTab = 'vault' } = {}) {
    if (typeof document === 'undefined' || !game) return false;
    const existing = document.getElementById('ammo-vault-overlay');
    if (existing) existing.remove();

    let selectedMag = 0;
    let activeTab = initialTab === 'refine' ? 'refine' : 'vault';
    const refineState = { targetIdx: -1, recipeId: '', lastOutcome: null };

    const overlay = document.createElement('div');
    overlay.id = 'ammo-vault-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '弹药库与属性精炼');

    // G3 门禁：阻断全部指针/鼠标/触控事件穿透
    const stopLeak = (e) => { e.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        overlay.addEventListener(evt, stopLeak, { passive: true });
    });

    const closeModal = () => {
        overlay.style.opacity = '0';
        overlay.style.transition = 'opacity 60ms ease';
        setTimeout(() => {
            overlay.remove();
            if (typeof onClose === 'function') onClose();
        }, 80);
    };

    const render = () => {
        const mag = getActiveMagazineSlots(game);
        const vault = ensureAmmoVault(game);
        if (selectedMag >= mag.length) selectedMag = Math.max(0, mag.length - 1);

        const allTargets = collectRefinementTargets(game, null);
        const refinableCount = allTargets.filter(t => t.hasEligible).length;
        const hasTicket = !!game.firstRefineTicket;
        const evalOpts = { game };

        const tabBarHtml = `
            <div class="av-tab-bar" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;flex:0 0 auto;">
                <button type="button" data-av-tab="vault"
                    style="min-height:34px;border-radius:8px;font-size:12px;font-weight:900;cursor:pointer;background:${activeTab === 'vault' ? '#fbbf24' : '#111827'};color:${activeTab === 'vault' ? '#090d16' : '#f8fafc'};border:1.5px solid ${activeTab === 'vault' ? '#fef08a' : '#94a3b8'};">
                    📦 弹药换装 (${vault.length})
                </button>
                <button type="button" data-av-tab="refine"
                    style="min-height:34px;border-radius:8px;font-size:12px;font-weight:900;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:5px;background:${activeTab === 'refine' ? '#34d399' : '#111827'};color:${activeTab === 'refine' ? '#090d16' : '#f8fafc'};border:1.5px solid ${activeTab === 'refine' ? '#a7f3d0' : (refinableCount > 0 ? '#34d399' : '#94a3b8')};">
                    <span>⚗️ 超凡淬火</span>
                    ${hasTicket ? `<span style="padding:0 4px;border-radius:999px;background:#fbbf24;color:#090d16;font-size:9.5px;font-weight:900;">🎫券</span>` : ''}
                    ${refinableCount > 0 ? `<span style="padding:0 5px;border-radius:999px;background:#fbbf24;color:#090d16;font-size:10px;font-weight:900;">${refinableCount}</span>` : ''}
                </button>
            </div>
        `;

        let bodyHtml = '';
        if (activeTab === 'refine') {
            bodyHtml = renderRefinementWorkspaceHtml(game, refineState, { context: null });
        } else {
            const magHtml = mag.map((r, i) => {
                const m = BulletCard.buildBulletCardModel(r, i);
                const url = spriteUrl(r, 32);
                const elig = getEligibleRefinements(r, evalOpts);
                const locked = isRefinedThisRound(r, game.round || 1);
                const attrs = (m.traits || []).slice(0, 3).map(a => `<span style="color:${a.color || '#cbd5e1'};">${a.name}${a.value}</span>`).join(' ');
                return `
                    <button type="button" class="av-slot-card ${selectedMag === i ? 'is-selected' : ''}" data-av-mag="${i}">
                        <div class="av-slot-head">
                            <span>出战 #${i + 1}</span>
                            ${elig.length > 0 ? `<span style="padding:0 4px;border-radius:4px;background:#34d399;color:#090d16;font-size:9px;font-weight:900;">⚗️${Math.round((elig[0].chance || 0.1) * 100)}%</span>` : (locked ? `<span style="padding:0 4px;border-radius:4px;background:#1e293b;color:#e2e8f0;font-size:8.5px;font-weight:800;">🔒已炼</span>` : (m.tier > 0 ? `<span class="vbc-tier">★${m.tier}</span>` : ''))}
                        </div>
                        <div class="av-slot-body">
                            <img src="${url}" alt="" class="pf-sprite-orb" />
                            <div class="av-slot-meta">
                                <div class="av-slot-name">${m.shapeLabel}</div>
                                <div class="av-slot-stat">${m.statsBadge}</div>
                            </div>
                        </div>
                        <div style="font-size:9.5px;display:flex;align-items:center;gap:3px;overflow:hidden;">${formatStarLine(r)}</div>
                        <div class="av-slot-attrs">${attrs || '<span style="color:#94a3b8;">纯净胚</span>'}</div>
                    </button>
                `;
            }).join('');

            const vaultHtml = vault.length > 0
                ? vault.map((r, idx) => {
                    const m = BulletCard.buildBulletCardModel(r, idx);
                    const url = spriteUrl(r, 28);
                    const elig = getEligibleRefinements(r, evalOpts);
                    const attrs = (m.traits || []).slice(0, 3).map(a => `<span style="color:${a.color || '#cbd5e1'};">${a.name}${a.value}</span>`).join(' ');
                    return `
                        <div class="av-vault-card">
                            <div class="av-slot-body">
                                <img src="${url}" alt="" class="pf-mag-sprite" style="width:26px;height:26px;" />
                                <div class="av-slot-meta">
                                    <div class="av-slot-name" style="display:flex;align-items:center;gap:4px;">
                                        <span>${m.shapeLabel}${m.tier > 0 ? ` ★${m.tier}` : ''}</span>
                                        ${formatStarLine(r)}
                                    </div>
                                    <div class="av-slot-stat">${m.statsBadge} · ${attrs || '纯净'}</div>
                                </div>
                            </div>
                            <div style="display:flex;gap:4px;flex-shrink:0;">
                                ${elig.length > 0 ? `<button type="button" class="av-swap-btn" data-av-quick-refine-vault="${idx}" style="background:#34d399 !important;color:#090d16 !important;border-color:#a7f3d0 !important;">⚗️${Math.round((elig[0].chance || 0.1) * 100)}%</button>` : ''}
                                <button type="button" class="av-swap-btn" data-av-swap="${idx}" style="background:#064e3b !important;color:#f0fdf4 !important;border-color:#34d399 !important;">⇄ 换入 #${selectedMag + 1}</button>
                            </div>
                        </div>
                    `;
                }).join('')
                : '<div class="av-empty">当前库存为空 · 研磨换下或未参合的子弹都会自动保存于此，可用于随时换装、八大超凡淬火或投入倍率熔炉合成</div>';

            bodyHtml = `
                <div class="av-section-title">⚔️ 当前出战弹匣（点选要替换的槽位）</div>
                <div class="av-mag-grid">${magHtml}</div>
                <div class="av-section-title">🗃️ 弹药库存（换下不消失 · 优先用于倍率熔炉合成）</div>
                <div class="av-vault-list">${vaultHtml}</div>
            `;
        }

        const canOpenFusion = (mag.length + vault.length) >= 2 && typeof onOpenFusion === 'function';

        overlay.innerHTML = `
            <div class="av-shell">
                <div class="pf-topbar">
                    <div class="pf-title-group">
                        <div class="pf-title"><span>📦 弹药库与精炼</span><span class="pf-ev-badge">库存 ${vault.length}/${MAX_AMMO_VAULT_SIZE}</span></div>
                        <div class="pf-subtitle">${activeTab === 'refine' ? '八大独立超凡概率淬火：10% 起炼、微裂仅损 1 层 & 垫刀 +15%' : '先点选上方出战槽，再点击库存子弹即可无损互换'}</div>
                    </div>
                    <button type="button" class="pf-mini-btn" data-av-close style="background:#111827 !important;color:#f8fafc !important;border:1.5px solid #94a3b8 !important;">完成</button>
                </div>

                ${tabBarHtml}
                ${bodyHtml}

                <div class="pf-footer-actions" style="display:flex;gap:8px;">
                    ${canOpenFusion ? '<button type="button" class="pf-btn-primary" data-av-fusion style="background:#fbbf24 !important;color:#090d16 !important;border:2px solid #fef08a !important;">🎰 进入倍率熔炉合成</button>' : ''}
                    <button type="button" class="pf-mini-btn" data-av-close style="flex:0 0 84px;min-height:42px;background:#111827 !important;color:#f8fafc !important;border:1.5px solid #94a3b8 !important;">返回</button>
                </div>
            </div>
        `;

        overlay.querySelectorAll('[data-av-close]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeModal();
            });
        });
        overlay.querySelectorAll('[data-av-tab]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                activeTab = btn.dataset.avTab === 'refine' ? 'refine' : 'vault';
                render();
            });
        });
        overlay.querySelectorAll('[data-av-mag]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                selectedMag = Number(btn.dataset.avMag) || 0;
                render();
            });
        });
        overlay.querySelectorAll('[data-av-swap]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const vIdx = Number(btn.dataset.avSwap);
                if (swapMagazineWithVault(game, selectedMag, vIdx)) {
                    showToast(`⇄ 已与出战 #${selectedMag + 1} 互换弹药`);
                    render();
                }
            });
        });
        overlay.querySelectorAll('[data-av-quick-refine-vault]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const vIdx = Number(btn.dataset.avQuickRefineVault);
                const targets = collectRefinementTargets(game, null);
                const matchIdx = targets.findIndex(t => t.ref.source === 'vault' && t.ref.index === vIdx);
                refineState.targetIdx = matchIdx >= 0 ? matchIdx : 0;
                refineState.recipeId = targets[refineState.targetIdx]?.eligible?.[0]?.formKey || '';
                refineState.lastOutcome = null;
                activeTab = 'refine';
                render();
            });
        });
        overlay.querySelector('[data-av-fusion]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            overlay.remove();
            onOpenFusion();
        });

        if (activeTab === 'refine') {
            bindRefinementWorkspaceEvents(overlay, game, refineState, {
                context: null,
                standalone: true,
                onRefresh: render,
            });
        }
    };

    document.body.appendChild(overlay);
    render();
    return true;
}
