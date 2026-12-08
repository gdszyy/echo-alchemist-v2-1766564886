/**
 * src/combat/ammo_vault.js — [Ver 17.2] 持久化弹药库存系统、375×667 弹药管理页与「⚗️ 精炼专精 · 溢层化词条」共享工作台
 *
 * 设计要点：
 *  1) 换下来的旧子弹、未参合新弹或多余炼成弹药全部自动存入 `game.ammoVault`（上限 18 枚），绝不消失；
 *  2) 出战弹匣固定 3 槽，库存可随时与任意出战槽 1 键互换，或直接作为副弹送入「炼金倍率熔炉」；
 *  3) 内置「⚗️ 浓缩转化」共享工作台：直接复用 `ammo_refinement.renderCondensationPanelHtml`（唯一事实源），
 *     逐属性展示「门槛 / 耗层 / 保留 / 倍率」，100% 确定性溢层化能，绝不出现概率淬火、微裂 -1 层、垫刀 +15%、返还碎片等随机语义；
 *     旧 8 大形态（疾风/飞剑/集束星雨/熔核/冰棺/磁暴/瘟疫/棱镜）不再由精炼台产出，超凡子弹唯一出货途径为分馏仪与子弹包；
 *  4) 严守 G3/G4/G5 与 WCAG 2.1 AAA 门禁：挂载 document.body、阻断全套指针冒泡、getAmmoTokenCanvas() 零破图、
 *     禁用态实底高对比（严禁 opacity < 0.85）。
 */
import { workshopCloneRecipes } from '../workshop_flow.js';
import { audio } from '../audio.js';
import { getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import * as BulletCard from '../ui/bullet_card.js';
import { showToast } from '../utils/math_utils.js';
// [Ver 17.1] 单层特殊属性 / 浓缩转化徽标（唯一事实源，与子弹卡同源）
import { getCondensedBadges } from './attribute_scaling.js';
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
    isRefinementFeatureUnlocked,
    isRefinementFormDiscovered,
    normalizeRefineFormKey,
    previewRefinement,
    // [Ver 17.1] 浓缩转化 SSOT（引擎已代理旧接口，这里直接接新面板/事件）
    renderCondensationPanelHtml,
    bindCondensationWorkspaceEvents,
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

function safeComputeStarProfile(recipe, opts = {}) {
    if (typeof BulletCard.computeBulletStarProfile === 'function') {
        try {
            return BulletCard.computeBulletStarProfile(recipe || {}, opts);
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
    // [Ver 17.1] 单层特殊属性：只出图标 + 名称，绝不拼「超载5 / 回响3 / 激光4」
    if (Number(recipe?.overcharge) > 0) specials.push({ icon: '⚡', label: '超载' });
    if (recipe?.isLaser || Number(recipe?.laser) > 0) specials.push({ icon: '🔦', label: '激光' });
    if (recipe?.explosive) specials.push({ icon: '💥', label: '爆破' });
    if (Number(recipe?.echo) > 0) specials.push({ icon: '🔁', label: '回响' });
    return { overallStars, specials };
}

/**
 * [Ver 17.2] 精炼专精词条 + Ⅴ阶满层印章（与子弹卡同一段 HTML，读数不可能不一致）。
 * 层数/50、阶梯注入成本、分阶强化徽章由引擎 `renderCondensationPanelHtml` 的 `rc-row / rc-perk-chip` 权威呈现，
 * 此处只补词条徽记与提示，绝不重复堆同一组读数。
 */
function renderMasteryStrip(recipe, hint = '') {
    if (!recipe || typeof recipe !== 'object') return '';
    const fromCard = typeof BulletCard.buildMasteryBadgesHtml === 'function'
        ? BulletCard.buildMasteryBadgesHtml(recipe, { maxBadges: 3, compact: true })
        : '';
    const hintHtml = hint
        ? `<div style="font-size:9px;color:#9ca3af;margin-top:2px;">${hint}</div>`
        : '';
    if (fromCard || hintHtml) {
        return `<div class="av-mastery-block" data-mastery-block="v172">${fromCard}${hintHtml}</div>`;
    }
    const badges = getCondensedBadges(recipe);
    if (!badges.length) return '';
    return `<div class="vbc-mastery-row" style="display:flex;gap:4px;flex-wrap:wrap;margin-top:2px;">${
        badges.slice(0, 3).map(b => `<span class="vbc-condensed-chip" data-condensed-attr="${b.attrKey || b.key || 'unknown'}" style="font-size:9px;font-weight:800;color:#fde68a;background:rgba(120,53,15,0.55);border:1px solid #a16207;border-radius:4px;padding:0 4px;">⚗${b.text}</span>`).join('')
    }</div>`;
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
    // [Ver 17.1] 浓缩转化：100% 确定性、无微裂、无概率、无碎片返还
    if (outcome.kind === 'condensation') {
        if (outcome.succeeded) {
            const roman = outcome.roman || ROMAN_RANKS[outcome.rank] || 'Ⅰ';
            const meta = BulletCard.getAttrMeta(outcome.attrKey || 'damage');
            // [Ver 17.2] 不再报“×倍率”（mult 恒为 1），改报具体词条名与效果
            const affix = outcome.affixName ? ` · ${outcome.affixName} Lv.${outcome.level || outcome.rank || 1}` : '';
            const spent = Number(outcome.lostLayers) > 0 ? `耗 ${outcome.lostLayers} 层 · ` : '';
            const detail = outcome.affixDesc || `专精${roman} 已注入本弹`;
            return `
            <div class="rf-feedback-banner is-success" data-condense-outcome="success">
                ✅ 精炼专精 · 溢层化词条【${meta.icon} ${meta.name}${affix}】${spent}${detail}
            </div>
        `;
        }
        return `
        <div class="rf-feedback-banner is-shatter" data-condense-outcome="blocked">
            ⚠️ 未能溢层化：${outcome.reason || '层数不足或已达 Ⅳ 阶封顶'}
        </div>
    `;
    }
    const icon = outcome.def?.icon || '⚗️';
    const name = outcome.def?.name || outcome.formKey;
    if (outcome.succeeded) {
        const roman = ROMAN_RANKS[outcome.rank] || 'Ⅰ';
        const ticketNote = outcome.ticketUsed ? ' · 首炼券免费' : '';
        const prefix = outcome.newlyDiscovered ? '✨ 觉醒新形态！已揭晓' : '✨ 淬火升阶成功！已觉醒';
        return `
            <div class="rf-feedback-banner is-success" data-refine-outcome="success">
                ${prefix}【${icon} ${name}${roman}】${ticketNote}
            </div>
        `;
    }
    const pityPct = Math.round((outcome.newPity || 0) * 100);
    return `
        <div class="rf-feedback-banner is-shatter" data-refine-outcome="fail">
            淬火微裂：轻损 ${outcome.lostLayers} 层 · 下次成功率 +15%（累计 +${pityPct}%）· 返 ${outcome.refundedFragments} 碎片
        </div>
    `;
}

/**
 * [Ver 17.1] 全站统一的紧凑四维星级选弹轨（横向 flex:0 0 auto，绝不纵向拉伸成空盒）。
 * mode='condensation' 时状态标只显示「可溢层 / 专精阶 N / 已炼」，绝不出现概率百分比。
 */
function renderRefineTargetRail(targets, selectedTargetIdx, game, mode = 'legacy') {
    return targets.map((item, idx) => {
        const active = idx === selectedTargetIdx;
        let statusBadgeHtml = '';
        if (item.refinedThisRound) {
            statusBadgeHtml = `<span class="vbc-ctx-pill is-locked">已炼</span>`;
        } else if (mode === 'condensation') {
            if (item.hasEligible) {
                statusBadgeHtml = `<span class="vbc-ctx-pill is-ticket">可溢层</span>`;
            } else if (Number(item.condensedTotalRank) > 0) {
                statusBadgeHtml = `<span class="vbc-ctx-pill">专精阶 ${Number(item.condensedTotalRank) || 0}</span>`;
            }
        } else if (item.hasEligible) {
            const bestPct = Math.round((item.bestChance || 0) * 100);
            const topTicket = item.eligible[0]?.ticketApplied;
            statusBadgeHtml = topTicket
                ? `<span class="vbc-ctx-pill is-ticket">券100%</span>`
                : `<span class="vbc-ctx-pill">淬${bestPct}%</span>`;
        }
        return BulletCard.renderBulletCardHtml(item.recipe, {
            index: idx,
            compact: true,
            round: game?.round,
            selected: active,
            badgeText: item.label,
            statusBadgeHtml,
            showInfoBtn: true,
            infoBtnAttrs: `data-refine-info="${idx}"`,
            dataAttrs: `data-refine-target="${idx}"`,
            tokenSize: 34,
        });
    }).join('');
}

/**
 * [Ver 13.3] 按需解锁「？？？ 形态」概率淬火共享工作台：
 *  1) 仅当弹匣/库存中存在满足超凡门槛或已觉醒形态的弹药时解锁，绝不提前剧透 8 张 0/3 锁定卡；
 *  2) 选弹区复用全站统一紧凑四维星级弹药卡（.vbc-rail + renderBulletCardHtml + 独立「详」按钮）；
 *  3) 形态区仅展示当前选中子弹「已符合条件」或「已觉醒」的形态；未首次觉醒前严格遮罩为「？？？ 形态 + 概率」。
 */
export function renderRefinementWorkspaceHtml(game, state = {}, options = {}) {
    const targets = collectRefinementTargets(game, options.context || null);
    if (targets.length === 0) {
        return `<div class="av-empty">当前没有可检视的弹药</div>`;
    }

    const unlocked = isRefinementFeatureUnlocked(game, options.context || null);
    if (!unlocked) {
        return `
            <div class="av-refine-workspace" data-refine-workspace data-refine-locked="true">
                <div class="rf-empty-resonance">
                    <div class="rf-empty-title">尚未感应到超凡共鸣</div>
                    <div class="rf-empty-sub">当任意弹药的单项弹道或元素层数达到阈值时，此区域将自动浮现未知超凡形态与感应概率。</div>
                    <button type="button" class="pf-mini-btn" data-refine-codex aria-label="查阅超凡子弹全图鉴" style="margin-top:8px;background:#141923;color:#fde9a6;border:1.5px solid #a6823c;">📖 查阅超凡子弹图鉴</button>
                </div>
            </div>
        `;
    }

    const evalOpts = { game };
    const runRefineCount = Number(game?.runRefineCount) || 0;
    const hasTicket = !!game?.firstRefineTicket;

    // 默认优先聚焦到第一枚可精炼或已觉醒超凡的子弹
    let selectedTargetIdx = Number.isInteger(state.targetIdx) ? state.targetIdx : -1;
    if (selectedTargetIdx < 0 || selectedTargetIdx >= targets.length) {
        const firstReady = targets.findIndex(t => t.hasEligible);
        const firstRefined = firstReady >= 0 ? firstReady : targets.findIndex(t => t.refinedForms.length > 0);
        selectedTargetIdx = firstRefined >= 0 ? firstRefined : 0;
    }
    const target = targets[selectedTargetIdx];
    const recipe = target.recipe;

    // [Ver 17.1] 浓缩转化工作台（确定性 100%）：精炼台不再产出 8 大超凡形态，
    // 直接复用引擎 SSOT 面板（collectRefinementTargets / getCondensationProgress 同源），
    // 彻底移除「概率淬火 / 微裂 -1 层 / 垫刀 +15% / 返 3 碎片」整套随机语义。
    if (typeof renderCondensationPanelHtml === 'function') {
        const condenseCount = Number(game?.runCondenseCount) || 0;
        const condenseHeaderHtml = `
            <div class="rf-topbar">
                <span class="rf-topbar-stat">⚗️ 精炼专精 · 溢层化词条 · 本局 ${condenseCount} 次</span>
                <span class="rf-topbar-icons">
                    <span class="rf-ticket-badge" title="溢层化词条：50 层封顶后的多余层数 100% 转为精炼专精等级，无概率、无随机损失">✅ 溢层必成</span>
                    <span class="rf-mini-pill" title="精炼专精词条：🔥 余烬熔痕 / ❄ 脆冰裂斩 / 等 9 属性 × 4 级">📜 词条</span>
                    <button type="button" class="pf-mini-btn rf-codex-btn" data-refine-codex aria-label="查看全部超凡子弹图鉴" title="超凡子弹全图鉴">📖 图鉴</button>
                </span>
            </div>
        `;
        const condenseRailHtml = renderRefineTargetRail(targets, selectedTargetIdx, game, 'condensation');
        return `
            <div class="av-refine-workspace" data-refine-workspace data-refine-mode="condensation">
                ${condenseHeaderHtml}
                ${renderOutcomeBannerHtml(state.lastOutcome)}
                <div class="rf-section-head">
                    <span class="rf-section-title">选择弹药</span>
                    <span class="rf-section-hint">50 层封顶 · 溢层转精炼词条（Ⅳ 阶封顶）</span>
                </div>
                <div class="vbc-rail">${condenseRailHtml}</div>
                ${renderMasteryStrip(recipe, '精炼专精 · 溢层化词条')}
                ${renderCondensationPanelHtml(game, { targetIdx: selectedTargetIdx, lastOutcome: null }, { context: options.context || null })}
            </div>
        `;
    }

    // 仅筛选当前选中子弹「已满足门槛可淬火」或「已觉醒」的形态（绝不堆砌未满足条件的 8 张空锁卡）
    const visibleEntries = [];
    for (const def of REFINEMENT_RECIPE_LIST) {
        const st = evaluateRefinementStatus(recipe, def.formKey, evalOpts);
        if (st.eligible || st.currentRank > 0) {
            visibleEntries.push({
                def,
                status: st,
                discovered: isRefinementFormDiscovered(game, def.formKey, recipe),
            });
        }
    }
    // 可淬火且成功率高者靠前，已满阶排后
    visibleEntries.sort((a, b) => {
        if (a.status.eligible !== b.status.eligible) return a.status.eligible ? -1 : 1;
        return (b.status.chance - a.status.chance) || (b.status.currentRank - a.status.currentRank);
    });

    let selectedFormKey = normalizeRefineFormKey(state.recipeId || '');
    if (!visibleEntries.some(e => e.def.formKey === selectedFormKey)) {
        selectedFormKey = visibleEntries[0]?.def.formKey || '';
    }
    const activeEntry = visibleEntries.find(e => e.def.formKey === selectedFormKey) || visibleEntries[0] || null;

    const headerStripHtml = `
        <div class="rf-topbar">
            <span class="rf-topbar-stat">⚗️ ${runRefineCount}/${MAX_REFINE_PER_RUN}</span>
            <span class="rf-topbar-icons">
                ${hasTicket
                    ? `<span class="rf-ticket-badge">🎫 Ⅰ阶 100%</span>`
                    : `<span class="rf-mini-pill" title="淬火微裂仅损 1 层">💔-1</span><span class="rf-mini-pill" title="垫刀下次成功率 +15%">⚒️+15%</span><span class="rf-mini-pill" title="微裂返还 3 碎片">💎+3</span>`
                }
                <button type="button" class="pf-mini-btn rf-codex-btn" data-refine-codex aria-label="查看全部超凡子弹图鉴" title="超凡子弹全图鉴">📖 图鉴</button>
            </span>
        </div>
    `;

    const outcomeHtml = renderOutcomeBannerHtml(state.lastOutcome);

    // 1. 全站统一紧凑四维星级弹药卡横向选弹轨（flex:0 0 auto，绝不纵向拉伸成空盒）
    const targetCardsHtml = renderRefineTargetRail(targets, selectedTargetIdx, game, 'legacy');

    // 2. 按需形态感应区：无符合条件形态时保持克制静默态；未首次觉醒前严格遮罩为「？？？ 形态 + 概率」
    let formsSectionHtml = '';
    let detailHtml = '';
    let actionBtnHtml = '';

    if (!activeEntry) {
        formsSectionHtml = `
            <div class="rf-empty-resonance">
                <div class="rf-empty-title">此弹尚未触发超凡共鸣</div>
                <div class="rf-empty-sub">请点选上方标有「淬%」的弹药，或继续叠高单一弹道 / 元素层数后再来感应。</div>
            </div>
        `;
        actionBtnHtml = `
            <button type="button" class="pf-btn-primary rf-action-btn av-refine-exec-btn" disabled aria-disabled="true">
                此弹暂未感应到超凡形态
            </button>
        `;
    } else {
        const formCardsHtml = visibleEntries.map(({ def, status: st, discovered }) => {
            const active = def.formKey === activeEntry.def.formKey;
            const chancePct = Math.round((st.chance || 0) * 100);
            const barPct = st.maxed ? 100 : (st.eligible ? chancePct : Math.round((st.progressRatio || 0) * 100));
            const pityPct = Math.round((st.pityBonus || 0) * 100);
            const curRoman = st.currentRank > 0 ? ROMAN_RANKS[st.currentRank] : '';
            const barTierCls = st.maxed || chancePct >= 100 ? 'is-max' : (chancePct >= 70 ? 'is-high' : (chancePct >= 40 ? 'is-mid' : 'is-low'));

            let statusTag = '';
            if (st.maxed) {
                statusTag = `<span class="rf-chance-badge is-max">满Ⅲ</span>`;
            } else if (st.eligible) {
                statusTag = st.ticketApplied
                    ? `<span class="rf-ticket-badge">🎫 100%</span>`
                    : `<span class="rf-chance-badge ${chancePct >= 100 ? 'is-max' : ''}">${chancePct}%</span>`;
            } else {
                statusTag = `<span class="rf-chance-badge is-muted">${st.layers}/${st.minReq}</span>`;
            }

            const titleHtml = discovered
                ? `<span class="rf-form-name" style="color:${def.color};">${def.icon} ${def.shortName}${curRoman}</span>`
                : `<span class="rf-form-name is-mystery">◈ ？？？ 形态</span>`;
            const subLeft = discovered
                ? `${def.sourceLabel}${st.layers}`
                : `由${def.sourceLabel}(${st.layers})感应`;
            const subRight = pityPct > 0
                ? `<span style="color:#e8cf8e;font-weight:800;">垫刀+${pityPct}%</span>`
                : `<span>${discovered ? (st.maxed ? '已满阶' : `→ ${ROMAN_RANKS[st.nextRank]}`) : '未知阶'}</span>`;
            const codexLinkHtml = discovered
                ? `<span class="rf-form-codex-chip" role="button" tabindex="0" data-refine-form-codex="${def.formKey}" title="查看${def.name}超凡图鉴" style="padding:0 4px;border:1px solid #6e5529;background:#141923;color:#fde9a6;font-size:9px;font-weight:800;cursor:pointer;">📖</span>`
                : '';

            return `
                <button type="button" class="av-refine-recipe-card rf-form-card ${active ? 'is-active' : ''} ${st.eligible ? 'is-ready' : ''} ${discovered ? '' : 'is-mystery'}"
                    data-refine-recipe="${def.formKey}" data-refine-discovered="${discovered ? 'true' : 'false'}">
                    <div class="rf-form-head">
                        ${titleHtml}
                        ${statusTag}
                    </div>
                    <div class="rf-prob-bar ${barTierCls}">
                        <div class="rf-prob-fill ${barTierCls}" style="width:${barPct}%;"></div>
                    </div>
                    <div class="rf-form-sub">
                        <span>${subLeft}</span>
                        <span style="display:inline-flex;align-items:center;gap:4px;">${subRight}${codexLinkHtml}</span>
                    </div>
                </button>
            `;
        }).join('');

        formsSectionHtml = `
            <div class="rf-section-head">
                <span class="rf-section-title">感应形态</span>
                <span class="rf-section-hint">${visibleEntries.length} 项共鸣</span>
            </div>
            <div class="rf-form-grid ${visibleEntries.length === 1 ? 'is-single' : ''}">${formCardsHtml}</div>
        `;

        const { def: activeDef, status, discovered } = activeEntry;
        const preview = previewRefinement(recipe, activeDef.formKey, evalOpts);
        const curRankLabel = status.currentRank > 0 ? `${activeDef.shortName}${ROMAN_RANKS[status.currentRank]}` : '未觉醒';
        const nextRankLabel = status.maxed ? '已满阶 Ⅲ' : `${activeDef.name}${ROMAN_RANKS[status.nextRank]}`;
        const chancePct = Math.round((status.chance || 0) * 100);
        const failPct = Math.max(0, 100 - chancePct);
        const pityPct = Math.round((status.pityBonus || 0) * 100);
        const detailBarTier = chancePct >= 100 ? 'is-max' : (chancePct >= 70 ? 'is-high' : (chancePct >= 40 ? 'is-mid' : 'is-low'));

        if (preview) {
            const headingHtml = discovered
                ? `<span style="font-size:11.5px;font-weight:900;color:${activeDef.color};">${activeDef.icon} ${curRankLabel} ➜ ${nextRankLabel}</span>`
                : `<span style="font-size:11.5px;font-weight:900;color:#e8cf8e;">◈ ？？？ · 未知超凡形态</span>`;
            const successText = discovered
                ? `${activeDef.icon} ${nextRankLabel}`
                : `◈ ？？？ 形态`;
            const afterCardHtml = discovered
                ? renderCompareBulletCard(preview.after, '成功态', 'primary')
                : BulletCard.renderMysteryForgedCardHtml(preview.before, {
                    chancePct,
                    badgeText: '未知态',
                    sourceHint: `${activeDef.sourceLabel}共鸣`,
                });

            detailHtml = `
                <div class="rf-section-head">
                    <span class="rf-section-title">淬火预演</span>
                    <span class="rf-section-hint">${chancePct}%</span>
                </div>
                <div class="rf-detail-panel">
                    <div class="rf-prob-head">
                        ${headingHtml}
                        <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
                            ${status.ticketApplied ? `<span class="rf-ticket-badge">🎫 100%</span>` : ''}
                            ${pityPct > 0 ? `<span class="rf-pity-pill ${pityPct >= 30 ? 'is-warm' : ''}">⚒️+${pityPct}%</span>` : ''}
                            <span class="rf-prob-pct ${detailBarTier}">${chancePct}%</span>
                            ${discovered
                                ? `<button type="button" class="pf-mini-btn rf-form-codex-btn" data-refine-form-codex="${activeDef.formKey}" aria-label="查看${activeDef.name}超凡图鉴" title="直达${activeDef.name}超凡图鉴">📖</button>`
                                : `<button type="button" class="pf-mini-btn" data-refine-codex aria-label="查阅超凡子弹总览图鉴" title="查阅超凡图鉴">📖</button>`
                            }
                        </div>
                    </div>
                    <div class="rf-prob-bar ${detailBarTier}">
                        <div class="rf-prob-fill ${detailBarTier}" style="width:${chancePct}%;"></div>
                    </div>
                    <div class="rf-kv-list">
                        <div class="rf-kv-row"><span class="rf-kv-key">消耗</span><span class="rf-kv-val">${formatCostSummary(preview)}</span></div>
                        <div class="rf-kv-row"><span class="rf-kv-key">成功</span><span class="rf-kv-val">${successText}</span></div>
                        <div class="rf-kv-row"><span class="rf-kv-key">微裂</span><span class="rf-kv-val">${failPct}% · 💔-${preview.failLoss} · ⚒️+15% · 💎+${preview.failRefundFragments}</span></div>
                    </div>
                </div>
                <div class="av-refine-compare">
                    <div>${renderCompareBulletCard(preview.before, '淬火前', '')}</div>
                    <div class="rf-compare-arrow">➜</div>
                    <div>${afterCardHtml}</div>
                </div>
            `;

            const execLabel = status.ticketApplied
                ? (discovered ? `首炼券免费淬火 · ${activeDef.name}Ⅰ（100%）` : `首炼券免费觉醒 · ？？？ 形态（100%）`)
                : (discovered ? `概率淬火 · ${activeDef.name}${ROMAN_RANKS[status.nextRank]}（${chancePct}%）` : `感应淬火 · ？？？ 形态（${chancePct}%）`);

            actionBtnHtml = `
                <button type="button" class="pf-btn-primary rf-action-btn av-refine-exec-btn ${status.ticketApplied ? 'is-ticket' : ''}"
                    data-refine-exec="${activeDef.formKey}" data-refine-src="${target.ref.source}" data-refine-idx="${target.ref.index}">
                    ${execLabel}
                </button>
            `;
        } else {
            // 已觉醒形态但未到下一阶门槛或已满阶
            detailHtml = `
                <div class="rf-detail-panel">
                    <div class="rf-prob-head">
                        <span style="font-size:11.5px;font-weight:900;color:${activeDef.color};">${activeDef.icon} ${activeDef.name}（${curRankLabel} ➜ ${nextRankLabel}）</span>
                        <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
                            ${pityPct > 0 ? `<span class="rf-pity-pill ${pityPct >= 30 ? 'is-warm' : ''}">垫刀 +${pityPct}%</span>` : ''}
                            <button type="button" class="pf-mini-btn rf-form-codex-btn" data-refine-form-codex="${activeDef.formKey}" aria-label="查看${activeDef.name}超凡图鉴" title="直达${activeDef.name}超凡图鉴">📖 图鉴</button>
                        </div>
                    </div>
                    <div class="rf-kv-list">
                        <div class="rf-kv-row"><span class="rf-kv-key">门槛</span><span class="rf-kv-val">${activeDef.requireSummary}</span></div>
                        <div class="rf-kv-row"><span class="rf-kv-key">下阶</span><span class="rf-kv-val">${status.tier?.effect || activeDef.gainSummary}</span></div>
                        <div class="rf-kv-row"><span class="rf-kv-key">进度</span><span class="rf-kv-val">${status.reason || status.progressText}</span></div>
                    </div>
                </div>
            `;
            actionBtnHtml = `
                <button type="button" class="pf-btn-primary rf-action-btn av-refine-exec-btn"
                    data-refine-exec="${activeDef.formKey}" data-refine-src="${target.ref.source}" data-refine-idx="${target.ref.index}"
                    disabled aria-disabled="true">
                    ${status.reason || status.progressText}
                </button>
            `;
        }
    }

    return `
        <div class="av-refine-workspace" data-refine-workspace>
            ${headerStripHtml}
            ${outcomeHtml}
            <div class="rf-section-head">
                <span class="rf-section-title">选择弹药</span>
                <span class="rf-section-hint">不锁连射 · 换弹至多降 1 阶</span>
            </div>
            <div class="vbc-rail">${targetCardsHtml}</div>
            ${renderMasteryStrip(recipe, '精炼专精 · 溢层化词条')}
            ${formsSectionHtml}
            ${detailHtml}
            ${actionBtnHtml}
        </div>
    `;
}

/**
 * 绑定「⚗️ 超凡概率淬火」共享工作台事件（含卡片「详」按钮零冲突查属性）
 */
export function bindRefinementWorkspaceEvents(container, game, state, { context = null, standalone = false, onRefresh = null, onRefined = null } = {}) {
    if (!container) return;
    container.querySelectorAll('[data-refine-info]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const idx = Number(btn.dataset.refineInfo);
            const targets = collectRefinementTargets(game, context);
            const t = targets[idx];
            if (t?.recipe && typeof BulletCard.openBulletAnatomyModal === 'function') {
                BulletCard.openBulletAnatomyModal(game, t.recipe);
            }
        });
    });
    container.querySelectorAll('[data-refine-target]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (e.target && e.target.closest && e.target.closest('[data-vbc-info-btn]')) return;
            e.stopPropagation();
            const idx = Number(btn.dataset.refineTarget);
            state.targetIdx = idx;
            state.lastOutcome = null;
            audio.playUiClick('select');
            const targets = collectRefinementTargets(game, context);
            const t = targets[idx];
            if (t?.eligible?.length > 0 && !t.eligible.some(r => r.formKey === normalizeRefineFormKey(state.recipeId))) {
                state.recipeId = t.eligible[0].formKey;
            }
            if (typeof onRefresh === 'function') onRefresh();
        });
    });
    container.querySelectorAll('[data-refine-codex]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            audio.playUiClick('tap');
            game?.ui_openTruthBook?.({ fromOverlay: true, categoryId: 'transcendent' });
        });
    });
    const openFormCodex = (el, e) => {
        e.preventDefault();
        e.stopPropagation();
        audio.playUiClick('tap');
        const formKey = normalizeRefineFormKey(el.dataset.refineFormCodex || '');
        game?.ui_openTruthBook?.({
            fromOverlay: true,
            categoryId: 'transcendent',
            entryId: formKey ? `truth_transcendent_${formKey}` : undefined,
        });
    };
    container.querySelectorAll('[data-refine-form-codex]').forEach(el => {
        el.addEventListener('click', (e) => openFormCodex(el, e));
        el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') openFormCodex(el, e);
        });
    });
    container.querySelectorAll('[data-refine-recipe]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (e.target && e.target.closest && e.target.closest('[data-refine-form-codex]')) return;
            e.stopPropagation();
            state.recipeId = normalizeRefineFormKey(btn.dataset.refineRecipe);
            state.lastOutcome = null;
            audio.playUiClick('select');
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
        if (standalone) {
            audio.playRefineOutcome(res.succeeded, !!res.newlyDiscovered);
        }
        if (res.succeeded) {
            // [Ver 17.1] 浓缩转化：确定性 100%，只报「XX 浓缩Ⅱ ×1.7」，绝不报概率/形态/票据
            if (res.kind === 'condensation') {
                const meta = BulletCard.getAttrMeta(res.attrKey || 'damage');
                showToast(`✅ 精炼专精：${meta.icon}${meta.name} · ${res.affixName || `专精${res.roman || 'Ⅰ'}`}${res.affixDesc ? `（${res.affixDesc}）` : ''}`);
            } else {
                const roman = ROMAN_RANKS[res.rank] || 'Ⅰ';
                const verb = res.newlyDiscovered ? '✨ 首次觉醒新形态！' : '✨ 淬火升阶成功！';
                showToast(`${verb}${res.def.icon} ${res.def.name}${roman}${res.ticketUsed ? '（首炼券免费）' : ''}`);
            }
        } else if (res.kind === 'condensation') {
            showToast(res.reason || '溢层化词条条件未满足');
        } else {
            showToast(`淬火微裂：轻损 ${res.lostLayers} 层，下次成功率 +15% & 返 ${res.refundedFragments} 碎片`);
        }
        if (typeof onRefined === 'function') onRefined(res);
        if (typeof onRefresh === 'function') onRefresh();
    });
    // [Ver 17.1] 浓缩转化面板行（[data-condense-attr]）：与概率淬火事件并存，互不抢占
    if (typeof bindCondensationWorkspaceEvents === 'function') {
        try {
            bindCondensationWorkspaceEvents(container, game, state, {
                context,
                onRefresh: typeof onRefresh === 'function' ? onRefresh : null,
                onCondensed: typeof onRefined === 'function' ? onRefined : null,
            });
        } catch { /* 引擎缺省时静默降级 */ }
    }
}

/**
 * 打开 375×667 移动端原生弹药库管理弹窗（出战 3 槽 ↔ 弹药库存互换 / 按需解锁超凡淬火 / 一键进熔炉）
 */
export function openAmmoVaultModal(game, { onOpenFusion = null, onClose = null, initialTab = 'vault' } = {}) {
    if (typeof document === 'undefined' || !game) return false;
    const existing = document.getElementById('ammo-vault-overlay');
    if (existing) existing.remove();

    let selectedMag = 0;
    let activeTab = (initialTab === 'refine' && isRefinementFeatureUnlocked(game, null)) ? 'refine' : 'vault';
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
        const refineUnlocked = isRefinementFeatureUnlocked(game, null);
        if (!refineUnlocked && activeTab === 'refine') activeTab = 'vault';
        const refinableCount = allTargets.filter(t => t.hasEligible).length;
        const hasTicket = !!game.firstRefineTicket;
        const evalOpts = { game };

        // [Ver 17.1] 仅当浓缩转化（确定性 100%）按需解锁后才展示双页签；未解锁时直接呈现纯净弹药换装
        const tabBarHtml = refineUnlocked
            ? `
                <div class="av-tab-bar">
                    <button type="button" class="av-tab-btn ${activeTab === 'vault' ? 'is-active' : ''}" data-av-tab="vault">
                        弹药换装 (${vault.length})
                    </button>
                    <button type="button" class="av-tab-btn ${activeTab === 'refine' ? 'is-active' : ''}" data-av-tab="refine">
                        <span>⚗️ 精炼专精</span>
                        ${hasTicket ? `<span class="rf-ticket-badge">券</span>` : ''}
                        ${refinableCount > 0 ? `<span class="rf-chance-badge">${refinableCount}</span>` : ''}
                    </button>
                </div>
            `
            : '';

        let bodyHtml = '';
        if (activeTab === 'refine' && refineUnlocked) {
            bodyHtml = renderRefinementWorkspaceHtml(game, refineState, { context: null });
        } else {
            // 出战 3 槽复用全站统一四维星级弹药卡
            const magHtml = mag.map((r, i) => {
                const elig = getEligibleRefinements(r, evalOpts);
                const locked = isRefinedThisRound(r, game.round || 1);
                let statusBadgeHtml = '';
                if (elig.length > 0) {
                    statusBadgeHtml = `<span class="vbc-ctx-pill">可溢层</span>`;
                } else if (locked) {
                    statusBadgeHtml = `<span class="vbc-ctx-pill is-locked">已炼</span>`;
                }
                return BulletCard.renderBulletCardHtml(r, {
                    index: i,
                    compact: true,
                    round: game?.round,
                    selected: selectedMag === i,
                    badgeText: `出战 #${i + 1}`,
                    statusBadgeHtml,
                    showInfoBtn: true,
                    infoBtnAttrs: `data-av-info-mag="${i}"`,
                    dataAttrs: `data-av-mag="${i}"`,
                    tokenSize: 34,
                });
            }).join('');

            const magRefinedMap = new Map();
            for (const r of mag) {
                for (const rf of getAllRefinedForms(r)) {
                    const prev = magRefinedMap.get(rf.formKey);
                    if (!prev || rf.rank > prev.rank) magRefinedMap.set(rf.formKey, rf);
                }
            }
            const magRefinedCodexBarHtml = magRefinedMap.size > 0
                ? `<div class="av-refined-codex-bar" style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:4px;padding:4px 6px;background:#121620;border:1px solid #3c4657;">
                    <span style="font-size:10px;font-weight:800;color:#f3dfaa;">✦ 超凡直达</span>
                    ${Array.from(magRefinedMap.values()).map(rf => `
                        <button type="button" class="pf-mini-btn" data-av-form-codex="${rf.formKey}" title="查看${rf.name}超凡图鉴" style="min-height:22px;padding:0 6px;background:#141923;color:#fde9a6;border:1px solid #a6823c;font-size:10px;font-weight:800;">📖 ${rf.icon}${rf.shortName}${rf.roman}</button>
                    `).join('')}
                </div>`
                : '';

            const vaultHtml = vault.length > 0
                ? vault.map((r, idx) => {
                    const elig = getEligibleRefinements(r, evalOpts);
                    const refinedForms = getAllRefinedForms(r);
                    const refinedBtnsHtml = refinedForms.map(rf => `
                        <button type="button" class="pf-mini-btn" data-av-form-codex="${rf.formKey}" title="查看${rf.name}超凡图鉴" style="min-height:24px;padding:0 6px;background:#141923;color:#fde9a6;border:1px solid #a6823c;font-size:10px;font-weight:800;">📖 ${rf.icon}${rf.shortName}${rf.roman}</button>
                    `).join('');
                    const cardHtml = BulletCard.renderBulletCardHtml(r, {
                        index: idx,
                        compact: true,
                        round: game?.round,
                        badgeText: `库存 #${idx + 1}`,
                        statusBadgeHtml: elig.length > 0 ? `<span class="vbc-ctx-pill">可溢层</span>` : '',
                        showInfoBtn: true,
                        infoBtnAttrs: `data-av-info-vault="${idx}"`,
                        dataAttrs: `tabindex="-1"`,
                        tokenSize: 34,
                    });
                    return `
                        <div class="av-vault-card">
                            <div class="av-vault-card-main">${cardHtml}</div>
                            <div class="av-vault-card-actions">
                                <button type="button" class="av-swap-btn" data-av-swap="${idx}">⇄ 换入 #${selectedMag + 1}</button>
                                ${elig.length > 0 ? `<button type="button" class="av-swap-btn is-refine" data-av-quick-refine-vault="${idx}">⚗️ 溢层 ${elig[0].icon || ''}${elig[0].roman || ''}</button>` : ''}
                                ${refinedBtnsHtml}
                            </div>
                        </div>
                    `;
                }).join('')
                : '<div class="av-empty">当前库存为空 · 研磨换下或未参合的子弹都会自动保存于此，随时可无损换装或投入倍率熔炉。</div>';

            bodyHtml = `
                <div class="av-section-title"><span>当前出战弹匣</span><span class="av-section-sub">点选待替换槽位</span></div>
                <div class="av-mag-grid">${magHtml}</div>
                ${magRefinedCodexBarHtml}
                <div class="av-section-title"><span>弹药库存</span><span class="av-section-sub">换下不消失 · 优先用于熔炉</span></div>
                <div class="av-vault-list">${vaultHtml}</div>
            `;
        }

        const canOpenFusion = (mag.length + vault.length) >= 2 && typeof onOpenFusion === 'function';

        overlay.innerHTML = `
            <div class="av-shell">
                <div class="pf-topbar">
                    <div class="pf-title-group">
                        <div class="pf-title">
                            <span>${refineUnlocked ? '📦 弹药库与精炼专精' : '📦 弹药库存'}</span>
                            <span class="pf-ev-badge">📦 ${vault.length}/${MAX_AMMO_VAULT_SIZE}</span>
                        </div>
                    </div>
                    <div class="pf-top-actions">
                        <button type="button" class="pf-mini-btn" data-av-transcendent-codex aria-label="打开超凡子弹全图鉴" title="超凡子弹全图鉴" style="background:#141923;color:#fde9a6;border:1.5px solid #a6823c;">✦ 超凡图鉴</button>
                        <button type="button" class="pf-mini-btn" data-av-codex aria-label="查看弹药库与精炼专精图鉴说明" title="精炼专精图鉴说明">📖</button>
                        <button type="button" class="pf-mini-btn" data-av-close>完成</button>
                    </div>
                </div>

                ${tabBarHtml}
                ${bodyHtml}

                <div class="pf-footer-actions">
                    ${canOpenFusion ? '<button type="button" class="pf-btn-primary" data-av-fusion>进入倍率熔炉合成</button>' : ''}
                    <button type="button" class="pf-btn-secondary" data-av-close style="flex:0 0 84px;">返回</button>
                </div>
            </div>
        `;

        overlay.querySelector('[data-av-transcendent-codex]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            audio.playUiClick('tap');
            game?.ui_openTruthBook?.({ fromOverlay: true, categoryId: 'transcendent' });
        });
        overlay.querySelector('[data-av-codex]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            audio.playUiClick('tap');
            game?.ui_openTruthBook?.(activeTab === 'refine'
                ? { fromOverlay: true, categoryId: 'transcendent' }
                : { fromOverlay: true, entryId: 'truth_core_workshop_dispatch' });
        });
        overlay.querySelectorAll('[data-av-form-codex]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                audio.playUiClick('tap');
                const formKey = normalizeRefineFormKey(btn.dataset.avFormCodex || '');
                game?.ui_openTruthBook?.({
                    fromOverlay: true,
                    categoryId: 'transcendent',
                    entryId: formKey ? `truth_transcendent_${formKey}` : undefined,
                });
            });
        });
        overlay.querySelectorAll('[data-av-close]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeModal();
            });
        });
        overlay.querySelectorAll('[data-av-tab]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                activeTab = (btn.dataset.avTab === 'refine' && refineUnlocked) ? 'refine' : 'vault';
                render();
            });
        });
        overlay.querySelectorAll('[data-av-info-mag]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const i = Number(btn.dataset.avInfoMag);
                if (mag[i]) BulletCard.openBulletAnatomyModal(game, mag[i]);
            });
        });
        overlay.querySelectorAll('[data-av-info-vault]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const i = Number(btn.dataset.avInfoVault);
                if (vault[i]) BulletCard.openBulletAnatomyModal(game, vault[i]);
            });
        });
        overlay.querySelectorAll('[data-av-mag]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (e.target && e.target.closest && e.target.closest('[data-vbc-info-btn]')) return;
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

        if (activeTab === 'refine' && refineUnlocked) {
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
