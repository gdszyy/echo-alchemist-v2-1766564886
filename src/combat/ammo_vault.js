/**
 * src/combat/ammo_vault.js — [Ver 13.0] 持久化弹药库存系统、375×667 弹药管理页与「⚗️ 属性精炼」共享工作台
 *
 * 设计要点：
 *  1) 换下来的旧子弹、未参合新弹或多余炼成弹药全部自动存入 `game.ammoVault`（上限 18 枚），绝不消失；
 *  2) 出战弹匣固定 3 槽，库存可随时与任意出战槽 1 键互换，或直接作为副弹送入「炼金倍率熔炉」；
 *  3) 内置「⚗️ 属性精炼」标签页与共享工作台，任意子弹达到疾风/飞剑/棱镜门槛自动亮起翠金角标，
 *     实时对照精炼前后四维星级卡并一键完成超凡蜕变；
 *  4) 遵循 G3/G4/G5 与 WCAG 2.1 AAA 门禁：挂载 document.body、阻断全套指针冒泡、getAmmoTokenCanvas() 零破图、
 *     禁用态实底高对比（严禁 opacity < 0.85）。
 */
import { workshopCloneRecipes } from '../workshop_flow.js';
import { getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import * as BulletCard from '../ui/bullet_card.js';
import { showToast } from '../utils/math_utils.js';
import {
    REFINEMENT_RECIPE_LIST,
    applyRefinementToBullet,
    collectRefinementTargets,
    evaluateRefinementStatus,
    getEligibleRefinements,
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
    return Number(recipe.damage) > 0 || Number(recipe.bounce) > 0 || Number(recipe.pierce) > 0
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
            if (typeof s === 'string') return `<span style="padding:0 4px;border-radius:4px;background:rgba(94,234,212,0.2);color:#99f6e4;font-size:9px;font-weight:800;">${s}</span>`;
            const icon = s?.icon || '';
            const text = s?.label || s?.short || s?.name || '';
            const col = s?.color || '#99f6e4';
            const bg = s?.bg || 'rgba(94,234,212,0.2)';
            const bdr = s?.border || 'rgba(94,234,212,0.55)';
            return `<span style="padding:0 4px;border-radius:4px;background:${bg};border:1px solid ${bdr};color:${col};font-size:9px;font-weight:800;">${icon}${text}</span>`;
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

function formatRefineDeltaBadges(preview) {
    if (!preview) return '';
    const badges = [];
    for (const [key, val] of Object.entries(preview.consumed || {})) {
        const meta = BulletCard.getAttrMeta(key);
        const beforeVal = Number(preview.before?.[key]) || 0;
        const afterVal = Number(preview.after?.[key]) || 0;
        badges.push(`<span style="display:inline-flex;align-items:center;gap:2px;padding:2px 6px;border-radius:5px;background:rgba(239,68,68,0.18);border:1px solid rgba(248,113,113,0.55);color:#fecaca;font-size:10px;font-weight:800;">${meta.icon}${meta.name} ${beforeVal}→${afterVal} (-${val})</span>`);
    }
    for (const [key, val] of Object.entries(preview.granted || {})) {
        const meta = BulletCard.getAttrMeta(key);
        const beforeVal = Number(preview.before?.[key]) || 0;
        const afterVal = Number(preview.after?.[key]) || 0;
        badges.push(`<span style="display:inline-flex;align-items:center;gap:2px;padding:2px 6px;border-radius:5px;background:rgba(16,185,129,0.22);border:1px solid rgba(52,211,153,0.72);color:#a7f3d0;font-size:10px;font-weight:900;">${meta.icon}${meta.name} ${beforeVal}→${afterVal} (+${val})</span>`);
    }
    if (preview.after?._prismRefined && !preview.before?._prismRefined) {
        badges.push(`<span style="display:inline-flex;align-items:center;gap:2px;padding:2px 6px;border-radius:5px;background:rgba(240,171,252,0.22);border:1px solid rgba(240,171,252,0.72);color:#f5d0fe;font-size:10px;font-weight:900;">🌈 棱镜核激活</span>`);
    }
    return badges.join('');
}

/**
 * 共享「⚗️ 属性精炼」交互面板渲染器（同时供弹药库弹窗与倍率熔炉顶栏精炼视图复用）
 */
export function renderRefinementWorkspaceHtml(game, state = {}, options = {}) {
    const targets = collectRefinementTargets(game, options.context || null);
    if (targets.length === 0) {
        return `<div class="av-empty">当前没有可检视的弹药</div>`;
    }

    // 默认优先聚焦到第一枚可精炼的子弹
    let selectedTargetIdx = Number.isInteger(state.targetIdx) ? state.targetIdx : -1;
    if (selectedTargetIdx < 0 || selectedTargetIdx >= targets.length) {
        const firstReady = targets.findIndex(t => t.hasEligible);
        selectedTargetIdx = firstReady >= 0 ? firstReady : 0;
    }
    const target = targets[selectedTargetIdx];
    const recipe = target.recipe;

    let selectedRecipeId = state.recipeId || '';
    if (!REFINEMENT_RECIPE_LIST.some(r => r.id === selectedRecipeId)) {
        selectedRecipeId = target.eligible[0]?.id || REFINEMENT_RECIPE_LIST[0].id;
    }

    const status = evaluateRefinementStatus(recipe, selectedRecipeId);
    const preview = previewRefinement(recipe, selectedRecipeId);
    const activeDef = REFINEMENT_RECIPE_LIST.find(r => r.id === selectedRecipeId) || REFINEMENT_RECIPE_LIST[0];

    const targetChipsHtml = targets.map((item, idx) => {
        const active = idx === selectedTargetIdx;
        const m = BulletCard.buildBulletCardModel(item.recipe, idx);
        const url = spriteUrl(item.recipe, 24);
        const readyPill = item.hasEligible
            ? `<span style="padding:0 4px;border-radius:4px;background:#34d399;color:#090d16;font-size:9px;font-weight:900;">⚗️可精炼</span>`
            : '';
        return `
            <button type="button" class="av-refine-target-chip ${active ? 'is-selected' : ''} ${item.hasEligible ? 'is-ready' : ''}" data-refine-target="${idx}"
                style="flex:0 0 auto;display:flex;align-items:center;gap:5px;padding:5px 8px;border-radius:8px;cursor:pointer;text-align:left;background:${active ? '#1f2937' : '#0f172a'};color:#f8fafc;border:1.5px solid ${active ? '#fbbf24' : (item.hasEligible ? '#34d399' : '#475569')};">
                <img src="${url}" alt="" style="width:22px;height:22px;image-rendering:pixelated;flex-shrink:0;" />
                <div style="display:flex;flex-direction:column;gap:1px;">
                    <div style="display:flex;align-items:center;gap:4px;font-size:10.5px;font-weight:800;color:${active ? '#fde047' : '#f8fafc'};white-space:nowrap;">
                        <span>${item.label}</span>${readyPill}
                    </div>
                    <div style="font-size:9.5px;color:#cbd5e1;white-space:nowrap;">${m.shapeLabel} · ${m.statsBadge}</div>
                </div>
            </button>
        `;
    }).join('');

    const recipeCardsHtml = REFINEMENT_RECIPE_LIST.map((def) => {
        const st = evaluateRefinementStatus(recipe, def.id);
        const active = def.id === selectedRecipeId;
        const pct = Math.round((st.progressRatio || 0) * 100);
        return `
            <button type="button" class="av-refine-recipe-card ${active ? 'is-active' : ''} ${st.eligible ? 'is-ready' : ''}" data-refine-recipe="${def.id}"
                style="display:flex;flex-direction:column;gap:3px;padding:6px 7px;border-radius:9px;cursor:pointer;text-align:left;background:${active ? '#1e293b' : '#0f172a'};color:#f8fafc;border:1.5px solid ${active ? def.color : (st.eligible ? '#34d399' : '#334155')};">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
                    <span style="font-size:11px;font-weight:900;color:${def.color};white-space:nowrap;">${def.icon} ${def.shortName}</span>
                    <span style="font-size:9px;font-weight:900;padding:1px 4px;border-radius:4px;background:${st.eligible ? '#34d399' : '#1e293b'};color:${st.eligible ? '#090d16' : '#e2e8f0'};border:1px solid ${st.eligible ? '#a7f3d0' : '#475569'};">${st.eligible ? '就绪' : `${pct}%`}</span>
                </div>
                <div style="font-size:9.5px;color:#e2e8f0;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${st.progressText}</div>
                <div style="height:4px;border-radius:999px;background:#020617;overflow:hidden;">
                    <div style="height:100%;width:${pct}%;background:${st.eligible ? '#34d399' : def.color};"></div>
                </div>
            </button>
        `;
    }).join('');

    const warningsHtml = preview?.warnings?.length
        ? preview.warnings.map(w => `<div style="font-size:10px;font-weight:800;color:#fde68a;background:rgba(245,158,11,0.16);border:1px solid rgba(251,191,36,0.55);border-radius:6px;padding:4px 7px;line-height:1.4;">${w}</div>`).join('')
        : '';

    const compareHtml = preview
        ? `
            <div class="av-refine-compare" style="display:grid;grid-template-columns:1fr 22px 1fr;gap:5px;align-items:stretch;">
                <div>${renderCompareBulletCard(preview.before, '精炼前', '')}</div>
                <div style="display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:900;color:#fbbf24;">➜</div>
                <div>${renderCompareBulletCard(preview.after, '精炼后', 'primary')}</div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:4px;justify-content:center;">${formatRefineDeltaBadges(preview)}</div>
            ${warningsHtml}
        `
        : `
            <div style="padding:10px;border-radius:9px;background:#0f172a;border:1px solid #334155;display:flex;flex-direction:column;gap:6px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                    <span style="font-size:12px;font-weight:900;color:${activeDef.color};">${activeDef.icon} ${activeDef.name}</span>
                    <span style="font-size:10px;font-weight:800;color:#fde68a;">${activeDef.requireSummary}</span>
                </div>
                <div style="font-size:10.5px;color:#cbd5e1;line-height:1.45;">${activeDef.desc}</div>
                <div style="display:flex;flex-wrap:wrap;gap:6px;font-size:10px;font-weight:800;">
                    <span style="color:#fca5a5;">消耗：${activeDef.costSummary}</span>
                    <span style="color:#6ee7b7;">蜕变：${activeDef.gainSummary}</span>
                </div>
                <div style="font-size:10.5px;font-weight:800;color:#fbbf24;padding:4px 7px;border-radius:6px;background:rgba(251,191,36,0.12);border:1px solid rgba(251,191,36,0.35);">
                    ⏳ 当前进度：${status.reason || status.progressText}
                </div>
            </div>
        `;

    const canExecute = !!preview;
    const executeBtnStyle = canExecute
        ? 'background:#fbbf24 !important;color:#090d16 !important;border:2px solid #fef08a !important;opacity:1 !important;'
        : 'background:#1e293b !important;color:#e2e8f0 !important;border:2px dashed #64748b !important;opacity:1 !important;cursor:not-allowed;';

    return `
        <div class="av-refine-workspace" data-refine-workspace style="display:flex;flex-direction:column;gap:7px;flex:1 1 0;min-height:0;overflow-y:auto;padding-right:2px;">
            <div style="font-size:10.5px;font-weight:800;color:#6ee7b7;">① 选择要精炼的子弹（达标自动亮起翠金角标）</div>
            <div class="pf-mag-scroll" style="display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;">${targetChipsHtml}</div>

            <div style="font-size:10.5px;font-weight:800;color:#7dd3fc;">② 选择超凡精炼配方（消耗溢出属性 → 保留保底层数）</div>
            <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;">${recipeCardsHtml}</div>

            <div style="font-size:10.5px;font-weight:800;color:#fde68a;">③ 精炼前后实时对照</div>
            ${compareHtml}

            <button type="button" class="pf-btn-primary av-refine-exec-btn" data-refine-exec="${selectedRecipeId}" data-refine-src="${target.ref.source}" data-refine-idx="${target.ref.index}"
                ${canExecute ? '' : 'disabled aria-disabled="true"'}
                style="min-height:44px;border-radius:10px;font-size:13px;font-weight:900;${executeBtnStyle}">
                ${canExecute ? `⚗️ 一键执行【${activeDef.icon} ${activeDef.name}】` : `⏳ 未达标 · ${status.progressText}`}
            </button>
        </div>
    `;
}

/**
 * 绑定「⚗️ 属性精炼」共享工作台事件
 */
export function bindRefinementWorkspaceEvents(container, game, state, { context = null, standalone = false, onRefresh = null, onRefined = null } = {}) {
    if (!container) return;
    container.querySelectorAll('[data-refine-target]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = Number(btn.dataset.refineTarget);
            state.targetIdx = idx;
            const targets = collectRefinementTargets(game, context);
            const t = targets[idx];
            if (t?.eligible?.length > 0 && !t.eligible.some(r => r.id === state.recipeId)) {
                state.recipeId = t.eligible[0].id;
            }
            if (typeof onRefresh === 'function') onRefresh();
        });
    });
    container.querySelectorAll('[data-refine-recipe]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            state.recipeId = btn.dataset.refineRecipe;
            if (typeof onRefresh === 'function') onRefresh();
        });
    });
    container.querySelector('[data-refine-exec]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const btn = e.currentTarget;
        if (btn.disabled) return;
        const recipeId = btn.dataset.refineExec;
        const source = btn.dataset.refineSrc === 'vault' ? 'vault' : 'mag';
        const index = Number(btn.dataset.refineIdx);
        const res = applyRefinementToBullet(game, { source, index, context, standalone }, recipeId);
        if (!res.ok) {
            showToast(res.reason || '精炼条件未满足');
            return;
        }
        showToast(`✨ ${res.def.icon} ${res.def.name}完成！已蜕变为超凡形态`);
        if (typeof onRefined === 'function') onRefined(res);
        if (typeof onRefresh === 'function') onRefresh();
    });
}

/**
 * 打开 375×667 移动端原生弹药库管理弹窗（出战 3 槽 ↔ 弹药库存互换 / ⚗️ 属性精炼 / 一键进熔炉）
 */
export function openAmmoVaultModal(game, { onOpenFusion = null, onClose = null, initialTab = 'vault' } = {}) {
    if (typeof document === 'undefined' || !game) return false;
    const existing = document.getElementById('ammo-vault-overlay');
    if (existing) existing.remove();

    let selectedMag = 0;
    let activeTab = initialTab === 'refine' ? 'refine' : 'vault';
    const refineState = { targetIdx: -1, recipeId: '' };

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

        const tabBarHtml = `
            <div class="av-tab-bar" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;flex:0 0 auto;">
                <button type="button" data-av-tab="vault"
                    style="min-height:34px;border-radius:8px;font-size:12px;font-weight:900;cursor:pointer;background:${activeTab === 'vault' ? '#fbbf24' : '#111827'};color:${activeTab === 'vault' ? '#090d16' : '#f8fafc'};border:1.5px solid ${activeTab === 'vault' ? '#fef08a' : '#94a3b8'};">
                    📦 弹药换装 (${vault.length})
                </button>
                <button type="button" data-av-tab="refine"
                    style="min-height:34px;border-radius:8px;font-size:12px;font-weight:900;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:5px;background:${activeTab === 'refine' ? '#34d399' : '#111827'};color:${activeTab === 'refine' ? '#090d16' : '#f8fafc'};border:1.5px solid ${activeTab === 'refine' ? '#a7f3d0' : (refinableCount > 0 ? '#34d399' : '#94a3b8')};">
                    <span>⚗️ 属性精炼</span>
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
                const elig = getEligibleRefinements(r);
                const attrs = (m.traits || []).slice(0, 3).map(a => `<span style="color:${a.color || '#cbd5e1'};">${a.name}${a.value}</span>`).join(' ');
                return `
                    <button type="button" class="av-slot-card ${selectedMag === i ? 'is-selected' : ''}" data-av-mag="${i}">
                        <div class="av-slot-head">
                            <span>出战 #${i + 1}</span>
                            ${elig.length > 0 ? `<span style="padding:0 4px;border-radius:4px;background:#34d399;color:#090d16;font-size:9px;font-weight:900;">⚗️精炼</span>` : (m.tier > 0 ? `<span class="vbc-tier">★${m.tier}</span>` : '')}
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
                    const elig = getEligibleRefinements(r);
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
                                ${elig.length > 0 ? `<button type="button" class="av-swap-btn" data-av-quick-refine-vault="${idx}" style="background:#34d399 !important;color:#090d16 !important;border-color:#a7f3d0 !important;">⚗️精炼</button>` : ''}
                                <button type="button" class="av-swap-btn" data-av-swap="${idx}" style="background:#064e3b !important;color:#f0fdf4 !important;border-color:#34d399 !important;">⇄ 换入 #${selectedMag + 1}</button>
                            </div>
                        </div>
                    `;
                }).join('')
                : '<div class="av-empty">当前库存为空 · 研磨换下或未参合的子弹都会自动保存于此，可用于随时换装、属性精炼或投入倍率熔炉合成</div>';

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
                        <div class="pf-subtitle">${activeTab === 'refine' ? '消耗溢出弹射/穿透/元素，精炼为超凡疾风、飞剑或棱镜核' : '先点选上方出战槽，再点击库存子弹即可无损互换'}</div>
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
                refineState.recipeId = targets[refineState.targetIdx]?.eligible?.[0]?.id || '';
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
