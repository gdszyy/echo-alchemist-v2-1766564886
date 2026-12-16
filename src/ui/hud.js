/**
 * src/ui/hud.js - HUD 渲染模块
 * 
 * 职责：战斗/收集阶段的抬头显示（HUD）渲染
 * - 弹药槽位显示（当前弹药、下一发弹药）
 * - 配方 HUD（收集阶段横向滚动、战斗阶段浮动卡片）
 * - 回合伤害统计图表
 * - 收集队列 UI
 * - 分数乘数显示
 * - UI 缓存管理
 * 
 * 通信方式：通过 bind(this) 组合模式注入到 Game 实例
 * [Task 3.2 已完成] 通过 hud_initEventListeners() 注册 EventBus 监听器
 * 
 * @module ui/hud
 */

import { CONFIG } from '../config.js';
import { eventBus, EVENT_TYPES } from '../event_bus.js';
import { RUNE_DB, RARITY_DISPLAY, STAT_DISPLAY } from '../rune_config.js';
import { getAmmoIconSrc, getAttributeIconSrcByKey } from '../bitmap_icons.js';
import { getAmmoReadabilityProfile } from '../utils/ammo_readability.js';
import { resolveArtSrc } from '../render/art_mode.js';
import { canCycleCombatAmmo, cycleCombatAmmo } from '../combat/ammo_magazine.js';
import { showAmmoErrorDialog } from './ammo_error_dialog.js';
import { captureChamberBeforeCycle, beginChamberCycle, MECH_SWAP_DURATION_MS } from '../pixel/emplacement_reload.js';
import { computeCannonLcdShotCount } from '../pixel/emplacement.js';
import { openCombatRunes } from '../pixel/hud_hotspots.js';
import {
    renderBulletCardHtml,
    openBulletAnatomyModal,
    computeBulletStarProfile,
    renderStarRowHtml,
    buildCompactBulletAttrChips,
} from './bullet_card.js';
import {
    drawCompositeAmmo,
    extractCompositeProfile,
    getScatterFormation,
    COMPOSITE_COLORS,
} from '../render/composite_ammo_visuals.js';
import {
    resolveMarbleTier,
} from '../render/marble_craft_renderer.js';
import { audio } from '../audio.js';
import { getAmmoTokenDataUrl } from '../pixel/ammo_token.js';
import { showToast } from '../entities.js';
import { getCombatPlayfieldMetrics, computeGameSpatialBounds } from '../utils/emitter_geometry.js';
import { getRunFragmentPouchRect, pulseRunFragmentPouch } from '../pixel/hud_combat.js';
import { getCampaignMetaState, isCampaign100fMode } from '../campaign/campaign_meta_economy.js';
import { renderWorldMapOverlay } from './world_map_controller.js';
import { SEMANTIC_ATTR_COLORS, Z_INDEX } from './kit/tokens.js';
import { renderGameIcon, renderRuneTierPipsHtml } from './kit/icon_registry.js';
import {
    renderAlchButton,
    renderAlchChip,
    renderAlchSkillCard,
    renderAlchModalHeader,
    getSkillCompactDelta,
} from './kit/primitives.js';
import { openInfoBubble } from './kit/info_bubble.js';
import {
    RUNEWORD_SKILL_HOOKS,
    getActiveRunewordLevels,
    getSkillSynergyTier,
    getSkillTags,
    normalizeRunewordEffectId,
    selectRunewordMutations,
} from '../combat/skill_synergy.js';
import {
    getMetaProgressionDisclosure,
    triggerSkillSynergyTierTip,
    triggerPinballMechUnlockTip,
    triggerCrystalEnemyFirstTip,
} from './progressive_disclosure.js';

function syncMetaShopShortcut(game) {
    if (isCampaign100fMode(game)) getCampaignMetaState(game);
    const gate = getMetaProgressionDisclosure(game);
    const shortcut = document.querySelector?.('#phase-meta button[onclick="game.meta_openShop()"]');
    const balanceBadge = document.getElementById('meta-currency-display')?.closest?.('.stat-pill');
    for (const element of [shortcut, balanceBadge]) {
        if (!element) continue;
        if (!gate.metaProgression) {
            element.setAttribute('data-meta-gate-state', gate.metaGateState);
            element.style.display = 'none';
        } else if (element.hasAttribute('data-meta-gate-state')) {
            element.removeAttribute('data-meta-gate-state');
            element.style.removeProperty('display');
        }
    }
}

const activeCampaignMaps = new WeakMap();
const mapPhases = new Set(['combat', 'gathering', 'selection', 'relic']);

function openCampaignMap(game, opener, focusTelemetry) {
    if (!isCampaign100fMode(game) || game.gameOver || !mapPhases.has(game.phase)) return;
    if (focusTelemetry && !getMetaProgressionDisclosure(game).metaProgression) return;
    if (activeCampaignMaps.has(game)) return;
    game.input_cancelActiveInteraction?.(null, { reason: 'overlay:campaign_map' });
    const lease = game.sys_acquirePauseLease?.('campaign_map');
    const onClose = () => {
        activeCampaignMaps.delete(game);
        if (lease) game.sys_releasePauseLease?.(lease);
        syncCampaignMapShortcuts(game);
        if (opener.isConnected) opener.focus({ preventScroll: true });
    };
    try {
        const map = renderWorldMapOverlay(game, { focusTelemetry, onClose });
        if (map) activeCampaignMaps.set(game, map);
        else onClose();
    } catch (error) {
        onClose();
        throw error;
    }
}

// Keep controls off the playfield. The desktop HUD has a sidebar; the same
// actions fit inside the existing pause menu on either screen size.
function syncCampaignMapShortcuts(game) {
    const available = isCampaign100fMode(game) && !game.gameOver && mapPhases.has(game.phase);
    if (!available) activeCampaignMaps.get(game)?.destroy();
    if (available) getCampaignMetaState(game);
    const showTelemetry = available && getMetaProgressionDisclosure(game).metaProgression;
    for (const [slot, parent] of [
        ['hud', document.getElementById('pc-left-combat')],
        ['pause', document.getElementById('pause-truth-book-button')?.parentElement],
    ]) {
        if (!parent) continue;
        for (const [action, label, visible] of [
            ['map', '孤岛地图', available], ['telemetry', '载波遥测', showTelemetry],
        ]) {
            const id = `campaign-${slot}-${action}`;
            const existing = document.getElementById(id);
            if (!visible) {
                existing?.remove();
            } else if (!existing) {
                const button = document.createElement('button');
                button.id = id;
                button.type = 'button';
                button.className = 'pause-setting-row';
                button.textContent = label;
                button.setAttribute('aria-haspopup', 'dialog');
                button.style.minHeight = '44px';
                button.addEventListener('click', () => openCampaignMap(game, button, action === 'telemetry'));
                parent.insertBefore(button, slot === 'hud' ? document.getElementById('pc-left-drawer-mount') : null);
            }
        }
    }
}

const COMBAT_DOCK_SLOT_COUNT = 3;
const COMBAT_DOCK_RESERVE_INDICES = Object.freeze([1, 2]);
const COMBAT_DOCK_LONG_PRESS_MS = 360;
const COMBAT_DOCK_MOVE_CANCEL_PX = 10;
const COMBAT_DOCK_CANVAS_RES = 104;

// ── [Ver 15.4] 暗黑炼金战斗坞：超频 / 共鸣爆发 / 格挡共鸣环（05 §B.2 / §B.4 / §B.5） ──
const MCD_OC_DIAMOND_SLOTS = 3;              // 超频菱形 ≤3 枚（T3 上限）
const MCD_CRYSTAL_RING_SEGMENTS = 12;        // 共鸣环 12 段
const MCD_CRYSTAL_RING_MAX = 12;             // 共鸣点数上限（每回合 ≤12）
const MCD_BURST_DISPLAY_MIN = 1.15;          // 催化有效倍率 < 1.15 时爆发行不展示
const MCD_PARRY_MIN_ROUND = 6;               // R1–R5 绝不出现（T0 逐位一致）
const MCD_PARRY_FULL_ROUND = 8;              // R8+ 无条件常驻
const MCD_PARRY_FALLBACK_GAP = 16;           // 与炮台左边距（parryButtonRect 未来时的同源降级）
const MCD_PARRY_FALLBACK_SIZE = 64;
const MCD_V154_MECH_MODULE_RE = /(pop_bumper|slingshot_(?:left|right)|spinner|kickout_infusion|drop_target_bank)/;
const MCD_V154_LIVING_ARCHETYPES = Object.freeze([
    'α_flea', 'α_swoop', 'β_spire', 'alpha_flea', 'alpha_swoop', 'beta_spire',
]);
const MCD_CBL_LAYER_ORDER = Object.freeze(['pin', 'cat', 'rxn', 'od', 'vuln']);
const MCD_CBL_LAYER_LABELS = Object.freeze({ pin: '钉盘', cat: '催化', rxn: '反应', od: '共鸣', vuln: '易伤' });
const MCD_RUNEWORD_LABELS = Object.freeze({
    meltdown: '熔毁',
    absolute_zero: '绝对零度',
    frost_nova: '冰霜新星',
    thunderstorm: '雷暴',
    thunder_scatter: '雷散',
    kinetic_surge: '动能激增',
    toxic_bloom: '剧毒绽放',
    overload_core: '过载核心',
    elemental_fusion: '元素聚变',
    focused_fire: '集火',
});

function _mcdFinite(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function _mcdRoundOf(game) {
    return Math.max(1, Math.floor(_mcdFinite(game?.round ?? game?.currentRound, 1)));
}

/** 超频货币（只读快照；不在 HUD 里隐式创建状态） */
function _mcdOverclockOf(game) {
    const oc = game && typeof game === 'object' ? game.skillOverclock : null;
    return {
        charges: Math.max(0, Math.min(99, Math.floor(_mcdFinite(oc?.charges, 0)))),
        gainedThisRound: Math.max(0, Math.min(99, Math.floor(_mcdFinite(oc?.gainedThisRound, 0)))),
    };
}

/** 共鸣爆发窗口（只读快照） */
function _mcdBurstOf(game) {
    const burst = game && typeof game === 'object' ? game.resonanceBurst : null;
    return {
        active: burst?.active === true,
        shotsLeft: Math.max(0, Math.min(9, Math.floor(_mcdFinite(burst?.shotsLeft, 0)))),
        bonus: Math.max(0, _mcdFinite(burst?.bonus, 0)),
    };
}

/** 联动阶位 T0–T3（异常时降阶为 T0，绝不阻断渲染） */
function _mcdSkillTierOf(game) {
    try {
        return Math.max(0, Math.min(3, Math.floor(_mcdFinite(getSkillSynergyTier(game), 0))));
    } catch (_) {
        return 0;
    }
}

/** 已激活且带 P0 钩子的词条变异（10 条 P0，读 SSOT 钩子表） */
function _mcdActiveMutations(game) {
    try {
        const levels = getActiveRunewordLevels(game);
        const out = [];
        levels.forEach((rwLv, id) => {
            const effectId = normalizeRunewordEffectId(id);
            const hook = RUNEWORD_SKILL_HOOKS[effectId];
            if (!hook) return;
            if (hook.tier && hook.tier !== 'P0') return;
            out.push({
                effectId,
                rwLv: Math.max(1, Math.min(3, Math.floor(_mcdFinite(rwLv, 1)))),
                match: Array.isArray(hook.match) ? hook.match.slice() : [],
            });
        });
        return out.sort((a, b) => (b.rwLv - a.rwLv) || a.effectId.localeCompare(b.effectId));
    } catch (_) {
        return [];
    }
}

/** 某技能本回合实际会吃到的首条词条变异（与 runSkillPipeline 同源选择器） */
function _mcdSkillMutationOf(game, skill, tier) {
    if (!skill) return null;
    const maxByTier = CONFIG?.skillSynergy?.mutation?.maxByTier;
    const limit = Math.max(0, Math.min(2, Math.floor(_mcdFinite(maxByTier?.[tier], 0))));
    if (limit <= 0) return null;
    try {
        const tags = getSkillTags(skill);
        const picked = selectRunewordMutations(game, tags, limit);
        const first = Array.isArray(picked) ? picked[0] : null;
        if (!first) return null;
        return {
            effectId: first.effectId,
            rwLv: Math.max(1, Math.min(3, Math.floor(_mcdFinite(first.rwLv, 1)))),
            label: MCD_RUNEWORD_LABELS[first.effectId] || first.effectId,
        };
    } catch (_) {
        return null;
    }
}

/** 钉盘上是否有 P0 机构（研磨/战斗同一 `moduleLayout`） */
function _mcdHasPinballMechanism(game) {
    const layout = Array.isArray(game?.moduleLayout) ? game.moduleLayout : [];
    return layout.some((entry) => {
        const id = typeof entry === 'string' ? entry : (entry?.id || entry?.moduleId || '');
        return MCD_V154_MECH_MODULE_RE.test(String(id || ''));
    });
}

/** 场上是否有活体晶石（3 个 P0 原型之一） */
function _mcdHasLivingCrystalEnemy(game) {
    const list = Array.isArray(game?.enemies) ? game.enemies : [];
    return list.some((enemy) => {
        if (!enemy || enemy.active === false) return false;
        const archetype = String(enemy.archetype || enemy.type || enemy.id || '');
        return MCD_V154_LIVING_ARCHETYPES.includes(archetype);
    });
}

/** 共鸣环 12 段（每段 30°，不依赖 conic-gradient mask，缩放下不失真） */
function _mcdCrystalRingHtml() {
    return Array.from({ length: MCD_CRYSTAL_RING_SEGMENTS }, (_, i) =>
        `<span class="mcd-parry-seg" style="transform:rotate(${i * (360 / MCD_CRYSTAL_RING_SEGMENTS)}deg);"></span>`
    ).join('');
}

function _ensureMechDockFallbackStyle() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById('cmd-mech-dock-fallback-style')) return;
    const style = document.createElement('style');
    style.id = 'cmd-mech-dock-fallback-style';
    style.textContent = `
        :where(#combat-marble-dock.cmd-mech-dock) {
            height: 90px;
            max-height: 92px;
            background: transparent;
            border: none;
            box-shadow: none;
            pointer-events: none;
        }
        @media (min-height: 721px) and (min-width: 421px) {
            :where(#combat-marble-dock.cmd-mech-dock) {
                height: 100px;
                max-height: 104px;
            }
        }
        :where(.cmd-dock-inner.cmd-mech-chassis) {
            background: transparent;
            border: none;
            box-shadow: none;
            pointer-events: none;
            padding: 0;
            gap: 4px;
        }
        :where(.cmd-dock-inner.cmd-mech-chassis .cmd-rune-rail),
        :where(.cmd-dock-inner.cmd-mech-chassis .cmd-reserve-slot) {
            pointer-events: auto;
        }
        :where(.cmd-slots-grid.cmd-mech-carriage) {
            display: grid;
            grid-template-columns: minmax(0, 1fr) minmax(46px, 58px) minmax(0, 1fr);
            gap: 4px;
            align-items: stretch;
            pointer-events: none;
        }
        :where(.cmd-breech-hit) {
            width: 100%;
            height: 100%;
            padding: 0;
            margin: 0;
            background: transparent;
            border: none;
            box-shadow: none;
            color: transparent;
            cursor: pointer;
            pointer-events: auto;
            box-sizing: border-box;
        }
        :where(.cmd-breech-hit:disabled),
        :where(.cmd-breech-hit[aria-disabled="true"]) {
            pointer-events: none;
            cursor: default;
        }
        :where(.cmd-slot-telemetry) {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 3px;
            width: 100%;
            min-height: 22px;
            padding: 0 2px;
            box-sizing: border-box;
            pointer-events: none;
        }
        :where(.cmd-lcd-counter) {
            display: inline-flex;
            align-items: baseline;
            justify-content: center;
            gap: 1px;
            padding: 1px 4px;
            background: #051011;
            border: 1px solid #7a5c22;
            color: #5eead4;
            font-family: ui-monospace, 'Consolas', monospace;
            font-size: 11px;
            font-weight: 900;
            line-height: 1.05;
            letter-spacing: 0.04em;
        }
        :where(.cmd-lcd-counter.is-multi) {
            color: #fde047;
            border-color: #d4a644;
        }
        :where(.cmd-lcd-counter.is-empty) {
            color: #94a3b8;
            border-color: #313a46;
        }
        :where(.cmd-lcd-unit) {
            font-size:10px;
            opacity: 0.9;
        }
        :where(.cmd-attr-leds) {
            display: inline-flex;
            align-items: center;
            gap: 2px;
            pointer-events: none;
        }
        :where(.cmd-attr-led) {
            width: 13px;
            height: 13px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            background: #0b111d;
            border: 1px solid var(--led-color, #475569);
            box-sizing: border-box;
        }
        :where(.cmd-attr-led-icon) {
            width: 10px;
            height: 10px;
            object-fit: contain;
            display: block;
            image-rendering: pixelated;
        }
        :where(.cmd-attr-led-dot) {
            width: 6px;
            height: 6px;
            border-radius: 999px;
            background: var(--led-color, #cbd5e1);
            display: block;
        }
        :where(.cmd-rail-guide) {
            position: absolute;
            top: 1px;
            left: 3px;
            font-size:10px;
            line-height: 1;
            color: #d4a644;
            pointer-events: none;
            z-index: 3;
        }
        @keyframes cmd-mech-slot-kick {
            0% { transform: translateY(0) scale(1); }
            35% { transform: translateY(-5px) scale(0.95); border-color: #fef08a; }
            75% { transform: translateY(2px) scale(1.02); }
            100% { transform: translateY(0) scale(1); }
        }
        :where(.cmd-reserve-slot.is-mech-swapping) {
            animation: cmd-mech-slot-kick 260ms cubic-bezier(0.22, 1, 0.36, 1);
        }
    `;
    document.head.appendChild(style);
}

function _openAnatomyForSlot(game, slotIndex) {
    if (typeof game?._openBulletAnatomyModal === 'function') {
        return game._openBulletAnatomyModal(slotIndex);
    }
    return openBulletAnatomyModal(game, slotIndex);
}

function _ensureChamberHotspotLongPress(game) {
    if (typeof document === 'undefined') return;
    const hotspot = document.querySelector('#px-hud-hotspots [data-hotspot="chamberGlass"]');
    if (!hotspot || hotspot.dataset.v151BreechLp === '1') return;
    hotspot.dataset.v151BreechLp = '1';

    let lpTimer = null;
    let startX = 0;
    let startY = 0;
    let suppressClickUntil = 0;

    const cancel = () => {
        if (lpTimer !== null) {
            clearTimeout(lpTimer);
            lpTimer = null;
        }
    };

    hotspot.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        cancel();
        startX = e.clientX || 0;
        startY = e.clientY || 0;
        lpTimer = setTimeout(() => {
            lpTimer = null;
            suppressClickUntil = Date.now() + 650;
            if (audio && typeof audio.playUiClick === 'function') {
                audio.playUiClick('confirm');
            }
            _openAnatomyForSlot(game, 0);
        }, COMBAT_DOCK_LONG_PRESS_MS);
    }, { passive: true });

    hotspot.addEventListener('pointermove', (e) => {
        if (lpTimer === null) return;
        // 严格对齐 hud_hotspots.js 的 8px 拖拽瞄准阈值，拖拽立即取消长按绝不干扰瞄准！
        if (Math.hypot((e.clientX || 0) - startX, (e.clientY || 0) - startY) >= 8) {
            cancel();
        }
    }, { passive: true });

    hotspot.addEventListener('pointerup', cancel, { passive: true });
    hotspot.addEventListener('pointercancel', cancel, { passive: true });
    hotspot.addEventListener('pointerleave', cancel, { passive: true });

    hotspot.addEventListener('click', (e) => {
        if (Date.now() < suppressClickUntil) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    }, true);

    hotspot.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        cancel();
        _openAnatomyForSlot(game, 0);
    });
}

function _resolveMarbleAuraColor(profile) {
    if (!profile) return '#94a3b8';
    if (profile.maxRefineRank > 0) return COMPOSITE_COLORS.refineGold || '#fbbf24';
    if (profile.pyro > 0) return COMPOSITE_COLORS.pyro || '#fb923c';
    if (profile.cryo > 0) return COMPOSITE_COLORS.cryo || '#67e8f9';
    if (profile.lightning > 0) return COMPOSITE_COLORS.lightning || '#facc15';
    if (profile.venom > 0) return COMPOSITE_COLORS.venom || '#4ade80';
    if (profile.isLaser) return COMPOSITE_COLORS.laser || '#38bdf8';
    if (profile.wind > 0) return COMPOSITE_COLORS.wind || '#2dd4bf';
    if (profile.flyingSword > 0) return COMPOSITE_COLORS.flyingSwordAura || '#38bdf8';
    if (profile.explosive > 0) return COMPOSITE_COLORS.explosive || '#f97316';
    if (profile.pierce > 0) return COMPOSITE_COLORS.pierce || '#a855f7';
    if (profile.scatter > 0) return COMPOSITE_COLORS.scatter || '#f59e0b';
    if (profile.bounce > 0) return COMPOSITE_COLORS.bounce || '#f472b6';
    if (profile.damageLevel > 0) return COMPOSITE_COLORS.damage || '#ef4444';
    return '#94a3b8';
}

function _hexToRgbTriplet(hex) {
    const clean = String(hex || '').replace('#', '').trim();
    if (clean.length === 3) {
        return [
            parseInt(clean[0] + clean[0], 16) || 148,
            parseInt(clean[1] + clean[1], 16) || 163,
            parseInt(clean[2] + clean[2], 16) || 184,
        ];
    }
    if (clean.length >= 6) {
        return [
            parseInt(clean.slice(0, 2), 16) || 148,
            parseInt(clean.slice(2, 4), 16) || 163,
            parseInt(clean.slice(4, 6), 16) || 184,
        ];
    }
    return [148, 163, 184];
}

/**
 * [Ver 15.1] 实时绘制战斗底部放大版（46–54px CSS / 104px 高清缓冲）统一单引擎弹珠本体：
 * - 严格单引擎一次调用 `drawCompositeAmmo`（内部已统一 5 档亮金锻造环 + 高饱和多元素琉璃核 + 世界锁光 + 全元素/超凡外环特效）
 * - 彻底消除旧版 `drawMetallicMarble` + `drawCompositeAmmo` 双调用叠画与重复手绘高光
 */
function _drawCombatDockMarbleFrame(ctx, recipe, size, time, slotIndex) {
    if (!ctx || !recipe) return;
    const W = size;
    const H = size;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const p = extractCompositeProfile(recipe);
    const isPrimary = slotIndex === 0;
    const auraHex = _resolveMarbleAuraColor(p);
    const [ar, ag, ab] = _hexToRgbTriplet(auraHex);

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.imageSmoothingEnabled = true;

    // 1. 内凹黑曜石弹井与元素/超凡呼吸光晕
    const pulse = 0.85 + 0.15 * Math.sin(time * (isPrimary ? 3.2 : 2.1) + slotIndex * 1.4);
    const wellGrad = ctx.createRadialGradient(cx, cy, W * 0.06, cx, cy, W * 0.48);
    wellGrad.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, ${(isPrimary ? 0.36 : 0.24) * pulse})`);
    wellGrad.addColorStop(0.58, `rgba(${ar}, ${ag}, ${ab}, ${(isPrimary ? 0.13 : 0.07) * pulse})`);
    wellGrad.addColorStop(1, 'rgba(6, 10, 18, 0)');
    ctx.fillStyle = wellGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, W * 0.48, 0, Math.PI * 2);
    ctx.fill();

    const hasWideOrbit = p.cryo > 0 || p.wind > 0 || p.flyingSword > 0 || p.isLaser || p.rainbow || p.maxRefineRank > 0;
    const baseR = W * (hasWideOrbit ? 0.265 : 0.295);
    const hoverY = Math.sin(time * (isPrimary ? 2.8 : 2.0) + slotIndex * 1.6) * (isPrimary ? 1.5 : 0.9);

    // 2. 固定世界方向底部接触阴影
    ctx.fillStyle = 'rgba(2, 6, 23, 0.50)';
    ctx.beginPath();
    ctx.ellipse(cx + 1.5, cy + baseR * 0.96, baseR * 0.78, baseR * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. 统一单引擎绘制（严禁再叠画 drawMetallicMarble + drawCompositeAmmo！）
    const marbleTier = resolveMarbleTier(recipe);
    if (p.scatter > 0) {
        // [Ver 17.0 B1] 唯一阵型数据源：z 升序绘制（主弹最后画在最上层），仅主弹带稀有度环
        const formation = getScatterFormation(p.scatter, baseR, { angleMult: recipe._scatterAngleMultiplier });
        const ordered = formation.slice().sort((a, b) => a.z - b.z);
        for (const entry of ordered) {
            const isMain = entry.role === 'main';
            const subR = Math.max(7, baseR * entry.scale);
            const subRecipe = isMain
                ? recipe
                : { ...recipe, scatter: 0, isScatterChild: true, _scatterRole: entry.role, _scatterInheritRatio: entry.dmgShare };
            drawCompositeAmmo(ctx, subRecipe, {
                x: cx + entry.dx,
                y: cy + hoverY + entry.dy,
                radius: subR,
                angle: -Math.PI / 2,
                time,
                rot: time * 0.45 + slotIndex * 0.9,
                tier: marbleTier,
                animated: true,
                shadow: false,
                showRarityRing: entry.ring === true && isPrimary,
                inScatterFormation: true,
            });
        }
    } else {
        drawCompositeAmmo(ctx, recipe, {
            x: cx,
            y: cy + hoverY,
            radius: baseR * 1.04,
            angle: -Math.PI / 2,
            time,
            rot: time * 0.55 + slotIndex * 1.1,
            tier: marbleTier,
            animated: true,
            shadow: false,
            showRarityRing: true,
        });
    }

    ctx.restore();
}

function _buildCombatDockQueueSignature(queue) {
    const parts = [String(queue.length)];
    for (let i = 0; i < COMBAT_DOCK_SLOT_COUNT; i++) {
        const r = queue[i];
        if (!r) {
            parts.push('empty');
            continue;
        }
        const rf = r._refine?.forms ? Object.entries(r._refine.forms).map(([k, v]) => `${k}:${v?.rank || v || 0}`).sort().join(',') : '';
        parts.push([
            r.damage || 0, r.multicast || 0, r.pyro || 0, r.cryo || 0, r.lightning || 0, r.venom || 0,
            r.pierce || 0, r.bounce || 0, r.scatter || 0, r.isLaser ? 1 : 0, r.laser || 0,
            r.explosive ? 1 : 0, r.overcharge || 0, r.echo || 0, r.wind ? 1 : 0,
            r.type || '', r._replaceWithSonSword ? 1 : 0, r.flying_sword || 0,
            r.rainbow ? 1 : 0, r.isMatryoshka ? 1 : 0, r._ammoFusion?.tier || 0, rf,
        ].join('.'));
    }
    return parts.join('|');
}

function _bindCombatMarbleSlotGestures(game, slotEl, slotIndex) {
    let pressTimer = null;
    let activePointerId = null;
    let startX = 0;
    let startY = 0;
    let longPressTriggered = false;
    let movedTooFar = false;
    let suppressClickUntil = 0;

    const cancelPress = () => {
        if (pressTimer !== null) {
            clearTimeout(pressTimer);
            pressTimer = null;
        }
        activePointerId = null;
        slotEl.classList.remove('is-pressing');
    };

    slotEl.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        cancelPress();
        activePointerId = e.pointerId ?? 'primary';
        startX = e.clientX || 0;
        startY = e.clientY || 0;
        longPressTriggered = false;
        movedTooFar = false;
        slotEl.classList.add('is-pressing');

        pressTimer = setTimeout(() => {
            pressTimer = null;
            longPressTriggered = true;
            suppressClickUntil = Date.now() + 650;
            slotEl.classList.remove('is-pressing');
            slotEl.classList.add('is-longpress-fired');
            setTimeout(() => slotEl.classList.remove('is-longpress-fired'), 260);
            if (audio && typeof audio.playUiClick === 'function') {
                audio.playUiClick('confirm');
            }
            _openAnatomyForSlot(game, slotIndex);
        }, COMBAT_DOCK_LONG_PRESS_MS);
    });

    slotEl.addEventListener('pointermove', (e) => {
        if (pressTimer === null) return;
        if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
        const dist = Math.hypot((e.clientX || 0) - startX, (e.clientY || 0) - startY);
        if (dist > COMBAT_DOCK_MOVE_CANCEL_PX) {
            movedTooFar = true;
            cancelPress();
        }
    });

    const endPress = (e) => {
        e.stopPropagation();
        cancelPress();
    };
    slotEl.addEventListener('pointerup', endPress);
    slotEl.addEventListener('pointercancel', endPress);
    slotEl.addEventListener('pointerleave', () => {
        if (pressTimer !== null) cancelPress();
    });

    slotEl.addEventListener('click', (e) => {
        e.stopPropagation();
        if (longPressTriggered || Date.now() < suppressClickUntil) {
            e.preventDefault();
            longPressTriggered = false;
            return;
        }
        if (movedTooFar) {
            movedTooFar = false;
            return;
        }
        if (slotIndex === 0) {
            _openAnatomyForSlot(game, 0);
        } else if (typeof game.combat_swapAmmoSlot === 'function') {
            game.combat_swapAmmoSlot(slotIndex);
        } else if (typeof game.ui_swapAmmoToChamber === 'function') {
            game.ui_swapAmmoToChamber(slotIndex);
        }
    });

    slotEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        cancelPress();
        _openAnatomyForSlot(game, slotIndex);
    });

    slotEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            if (slotIndex === 0) {
                _openAnatomyForSlot(game, 0);
            } else if (typeof game.combat_swapAmmoSlot === 'function') {
                game.combat_swapAmmoSlot(slotIndex);
            } else if (typeof game.ui_swapAmmoToChamber === 'function') {
                game.ui_swapAmmoToChamber(slotIndex);
            }
        } else if (e.key === 'i' || e.key === 'I' || e.key === 'ContextMenu') {
            e.preventDefault();
            e.stopPropagation();
            _openAnatomyForSlot(game, slotIndex);
        }
    });
}

/**
 * 构建符文图标 DOM 元素（hud.js 内部辅助函数）
 * 生成带黑底、稀有度边框、等级角标的 .rune-icon-frame span 元素。
 * @param {object} runeDef - RUNE_DB 中的符文定义对象
 * @param {number} runeLevel - 符文等级
 * @returns {HTMLElement} span 元素
 */
function _buildRuneIconEl(runeDef, runeLevel) {
    const rarity = (runeDef && runeDef.rarity) ? runeDef.rarity : 'common';
    const runeId = (runeDef && runeDef.id) ? runeDef.id : 'rune_pyro_1';
    const lv     = Math.max(1, Math.min(3, Math.floor(Number(runeLevel) || 1)));
    const frame  = document.createElement('span');
    frame.className = `rune-icon-frame alch-rune-tile rarity-${rarity} lv-${lv}`;
    frame.setAttribute('aria-label', `${runeDef?.name || '符文'} ${lv}阶`);
    frame.innerHTML = renderGameIcon(`rune:${runeId}`, { size: 18 }) + renderRuneTierPipsHtml(lv, rarity);
    return frame;
}

function _safeAttributeKey(key) {
    return String(key || 'empty').replace(/[^a-zA-Z0-9_-]/g, '');
}

function _attributeChipAssetUrl(key) {
    return `url("${resolveArtSrc(`/assets/ui/sprites/attribute_chips/attribute_chip_${_safeAttributeKey(key)}.png`)}")`;
}

function _attributeIconAssetUrl(key) {
    const src = getAttributeIconSrcByKey(_safeAttributeKey(key));
    return src ? `url("${src}")` : 'none';
}

function _buildAttributeChip(entry, className = '') {
    const key = _safeAttributeKey(entry && entry.key);
    const value = Math.max(0, Math.floor(Number(entry && entry.value) || 0));
    const chip = document.createElement('span');
    chip.className = `attribute-chip attr-chip-${key}${className ? ` ${className}` : ''}`;
    chip.dataset.attribute = key;
    chip.style.setProperty('--chip-color', (entry && entry.color) || '#cbd5e1');
    chip.style.setProperty('--attribute-chip-image', _attributeChipAssetUrl(key));
    chip.style.setProperty('--attribute-icon-image', _attributeIconAssetUrl(key));
    chip.title = `${(entry && entry.name) || key} ${value}`;

    const icon = document.createElement('span');
    icon.className = 'attribute-chip-icon';
    icon.setAttribute('aria-hidden', 'true');

    const count = document.createElement('span');
    count.className = 'attribute-chip-value';
    count.textContent = value > 0 ? String(value) : '';

    chip.append(icon, count);
    return chip;
}

function _buildCombatAttributePlaceholder(slotIndex) {
    const chip = _buildAttributeChip({
        key: 'empty',
        value: 0,
        name: `属性槽 ${slotIndex + 1}`,
        color: '#64748b',
    }, 'combat-ammo-attribute-chip is-empty');
    chip.title = `属性槽 ${slotIndex + 1}`;
    return chip;
}

function _buildCombatAttributeMoreSlot(hiddenEntries) {
    const chip = _buildAttributeChip({
        key: 'empty',
        value: 0,
        name: '更多属性',
        color: hiddenEntries[0] ? hiddenEntries[0].color : '#cbd5e1',
    }, 'combat-ammo-attribute-chip is-more');
    const valueEl = chip.querySelector('.attribute-chip-value');
    if (valueEl) valueEl.textContent = `+${hiddenEntries.length}`;
    chip.title = hiddenEntries.map(entry => `${entry.name} ${entry.value}`).join(' · ');
    return chip;
}

function _buildCombatAttributeSlots(profile, maxSlots = 4) {
    const entries = Array.isArray(profile && profile.entries) ? profile.entries : [];
    const damageDisplay = CONFIG.ui.attributeDisplay.damage || {};
    const sourceEntries = entries.length > 0 ? entries : [{
        key: 'damage',
        value: Math.max(0, Math.floor(Number(profile && profile.damage) || 0)),
        name: damageDisplay.name || '基础伤害',
        icon: damageDisplay.icon || '',
        color: damageDisplay.color || '#a855f7',
    }];
    const hiddenEntries = sourceEntries.length > maxSlots ? sourceEntries.slice(maxSlots - 1) : [];
    const visibleEntries = hiddenEntries.length > 0 ? sourceEntries.slice(0, maxSlots - 1) : sourceEntries.slice(0, maxSlots);
    const slots = visibleEntries.map(entry => _buildAttributeChip(entry, 'combat-ammo-attribute-chip'));
    if (hiddenEntries.length > 0) {
        slots.push(_buildCombatAttributeMoreSlot(hiddenEntries));
    }
    while (slots.length < maxSlots) {
        slots.push(_buildCombatAttributePlaceholder(slots.length));
    }
    return slots;
}

function _buildCombatQueueAttributeIcon(entry, className = '') {
    const key = _safeAttributeKey(entry && entry.key);
    const value = Math.max(0, Math.floor(Number(entry && entry.value) || 0));
    const icon = document.createElement('span');
    icon.className = `combat-ammo-queue-attr-icon attr-icon-${key}${className ? ` ${className}` : ''}`;
    icon.dataset.attribute = key;
    icon.style.setProperty('--chip-color', (entry && entry.color) || '#cbd5e1');
    icon.style.setProperty('--attribute-icon-image', _attributeIconAssetUrl(key));
    icon.title = `${(entry && entry.name) || key} ${value}`;

    const count = document.createElement('span');
    count.className = 'combat-ammo-queue-attr-value';
    count.textContent = value > 0 ? String(value) : '';

    icon.appendChild(count);
    return icon;
}

function _buildCombatQueueAttributeMoreIcon(hiddenEntries) {
    const icon = _buildCombatQueueAttributeIcon({
        key: 'empty',
        value: 0,
        name: 'More',
        color: hiddenEntries[0] ? hiddenEntries[0].color : '#cbd5e1',
    }, 'is-more');
    const count = icon.querySelector('.combat-ammo-queue-attr-value');
    if (count) count.textContent = `+${hiddenEntries.length}`;
    icon.title = hiddenEntries.map(entry => `${entry.name} ${entry.value}`).join(' / ');
    return icon;
}

function _buildCombatQueueAttributeIcons(profile, maxIcons = 4) {
    const entries = Array.isArray(profile && profile.entries) ? profile.entries : [];
    const damageDisplay = CONFIG.ui.attributeDisplay.damage || {};
    const sourceEntries = entries.length > 0 ? entries : [{
        key: 'damage',
        value: Math.max(0, Math.floor(Number(profile && profile.damage) || 0)),
        name: damageDisplay.name || 'Damage',
        icon: damageDisplay.icon || '',
        color: damageDisplay.color || '#a855f7',
    }];
    const hiddenEntries = sourceEntries.length > maxIcons ? sourceEntries.slice(maxIcons - 1) : [];
    const visibleEntries = hiddenEntries.length > 0 ? sourceEntries.slice(0, maxIcons - 1) : sourceEntries.slice(0, maxIcons);
    const icons = visibleEntries.map(entry => _buildCombatQueueAttributeIcon(entry));
    if (hiddenEntries.length > 0) {
        icons.push(_buildCombatQueueAttributeMoreIcon(hiddenEntries));
    }
    return icons;
}

function _playRuneAcquireReveal(runeDef, runeLevel, delay = 0) {
    if (typeof document === 'undefined' || !runeDef) return;
    setTimeout(() => {
        const reveal = document.createElement('div');
        reveal.className = `rune-acquire-reveal rarity-${runeDef.rarity || 'common'}`;
        const iconFrame = _buildRuneIconEl(runeDef, runeLevel || 1);
        const textWrap = document.createElement('div');
        textWrap.className = 'rune-acquire-copy';
        const label = document.createElement('div');
        label.className = 'rune-acquire-label';
        label.textContent = '符文获得';
        const name = document.createElement('div');
        name.className = 'rune-acquire-name';
        name.textContent = `${runeDef.name || runeDef.id || '未知符文'} Lv.${runeLevel || 1}`;
        textWrap.append(label, name);
        reveal.append(iconFrame, textWrap);
        document.body.appendChild(reveal);
        setTimeout(() => reveal.remove(), 1250);
    }, Math.max(0, delay || 0));
}

/**
 * HUD 渲染方法集合
 * 通过 bind(this) 组合模式作为实例方法注入到 Game 实例
 */
export const hud_system = {

    ui_openCombatRunes(event) {
        return openCombatRunes(this, event);
    },

    ui_cycleCombatAmmo() {
        if (!canCycleCombatAmmo(this)) return false;
        const previous = captureChamberBeforeCycle(this);
        if (!cycleCombatAmmo(this)) return false;
        beginChamberCycle(this, previous);
        this.ui_updateAmmoUI();
        this.ui_renderRecipeHUD();
        return true;
    },


/**
     * @method updateMultiplierUI
     * @description 更新分数乘数 UI。
     */
    ui_updateMultiplierUI() {
        const el = document.getElementById('multiplier-val');
        const container = document.getElementById('multiplier-display');
        if (!el || !container) return;
        const mult = Number(this.scoreMultiplier) || 1;
        if (mult <= 1.01) {
            container.classList.add('opacity-0');
            container.classList.remove('opacity-100');
            return;
        }
        el.innerText = `连击 ×${mult.toFixed(1)}`;
        container.classList.remove('opacity-0');
        container.classList.add('opacity-100');
        el.classList.remove('pop-anim');
        void el.offsetWidth;
        el.classList.add('pop-anim');
    },


/**
     * @method saveShotDamage
     * @description 保存当前子弹的伤害统计到历史记录
     */
    ui_saveShotDamage() {
        if (this.currentShotDamage > 0) {
            // 保存到历史记录，最多保存3个
            this.shotDamageHistory.unshift({  // [Mixin 正常用法：读取 Game 实例状态]
                total: this.currentShotDamage,
                byAttr: JSON.parse(JSON.stringify(this.currentShotDamageByAttr))
            });
            if (this.shotDamageHistory.length > 3) {  // [Mixin 正常用法：读取 Game 实例状态]
                this.shotDamageHistory.pop();  // [Mixin 正常用法：读取 Game 实例状态]
            }
            // 更新显示
            this.ui_updateRoundDamage();
            // 子弹完成 → 主动刷新一次实时面板（rAF 节流）
            if (typeof this.ui_scheduleDamageStatsRefresh === 'function') {
                this.ui_scheduleDamageStatsRefresh();
            }
        }
    },


/**
     * @method updateRoundDamage
     * @description 更新当前子弹伤害显示（带滚动数字效果）
     */
    ui_updateRoundDamage() {
        const el = document.getElementById('round-damage-val');
        const container = document.getElementById('round-damage-display');
        if (!el || !container) return;

        // 使用本回合实时累计伤害 (roundDamage)
        const targetValue = Math.floor(this.roundDamage);  // [Mixin 正常用法：读取 Game 实例状态]
        const currentValue = parseInt((el.innerText || '0').replace(/,/g, '')) || 0;

        // 实时 DPS 副标签：单独的 #round-damage-dps 元素，在主数字旁显示
        let dpsEl = document.getElementById('round-damage-dps');
        if (!dpsEl) {
            dpsEl = document.createElement('span');
            dpsEl.id = 'round-damage-dps';
            dpsEl.className = 'ml-2 text-xs font-bold text-amber-300';
            el.parentNode && el.parentNode.appendChild(dpsEl);
        }
        const dps = Math.floor(this._dps || 0);
        dpsEl.innerText = dps > 0 ? `(秒伤 ${dps.toLocaleString()})` : '';

        if (targetValue > 0) {
            container.classList.remove('opacity-0');
            container.classList.add('opacity-100');

            // 如果差值较小，直接更新，避免频繁启动定时器
            if (Math.abs(targetValue - currentValue) < 5) {
                el.innerText = targetValue.toLocaleString();
                return;
            }

            // 滚动数字效果
            if (this._damageScrollInterval) clearInterval(this._damageScrollInterval);

            const duration = 300;
            const steps = 10;
            const stepValue = (targetValue - currentValue) / steps;
            let currentStep = 0;

            this._damageScrollInterval = setInterval(() => {
                currentStep++;
                const newValue = Math.floor(currentValue + stepValue * currentStep);
                el.innerText = newValue.toLocaleString();

                if (currentStep >= steps) {
                    el.innerText = targetValue.toLocaleString();
                    clearInterval(this._damageScrollInterval);
                }
            }, duration / steps);
        } else {
            container.classList.add('opacity-0');
            container.classList.remove('opacity-100');
            el.innerText = '0';
        }
    },

    /**
     * @method ui_scheduleDamageStatsRefresh
     * @description 实时伤害统计面板刷新 —— rAF 节流。
     *   每次 combat_recordDamage 调用都会请求刷新，但实际重建 DOM 的频率最高 60fps，
     *   且仅在「伤害面板可见 + 正在查看当前回合」时执行，避免无意义工作。
     */
    ui_scheduleDamageStatsRefresh() {
        if (this._damageStatsRafScheduled) return;
        // 仅当查看当前回合（实时数据）时才需要刷新
        if (this.currentViewingRound !== 0) return;
        // 仅当伤害 tab 实际可见时才刷新
        const tabEl = document.getElementById('tab-damage');
        if (!tabEl || tabEl.classList.contains('hidden')) return;

        this._damageStatsRafScheduled = true;
        const run = () => {
            this._damageStatsRafScheduled = false;
            // 再次确认仍处于实时查看模式，且面板仍可见（rAF 异步期间状态可能已变）
            if (this.currentViewingRound !== 0) return;
            const t = document.getElementById('tab-damage');
            if (!t || t.classList.contains('hidden')) return;
            this.ui_updateDamageStats();
        };
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(run);
        } else {
            setTimeout(run, 16);
        }
    },


/**
     * @method updateDamageStats
     * @description 更新伤害统计图表显示
     */
    ui_updateDamageStats() {
        const container = document.getElementById('damage-stats-container');
        if (!container) return;
        container.innerHTML = '';
        // [v13.0] 垂直卡片布局 + 隐形细轨道滚动条（替代原生灰条）
        container.className = 'flex flex-col gap-3 h-full w-full p-2 overflow-y-auto custom-scrollbar v13-thin-scrollbar';
        container.style.scrollbarWidth = 'thin';
        container.style.scrollbarColor = 'rgba(148, 163, 184, 0.35) transparent';

        // --- 1. 获取数据源 ---
        let shotsData = [];
        let roundNumber = this.round;

        if (this.currentViewingRound === 0) {
            shotsData = this.shotDamageHistory;
        } else {
            const historyIndex = this.roundDamageHistory.length - this.currentViewingRound;
            if (historyIndex >= 0 && historyIndex < this.roundDamageHistory.length) {
                shotsData = this.roundDamageHistory[historyIndex].shots;
                roundNumber = this.roundDamageHistory[historyIndex].round;
            }
        }

        // --- 2. 渲染顶部导航（紧凑单行 + 高对比导航按钮，杜绝 375px 下「秒伤 0」竖排折行） ---
        const header = document.createElement('div');
        header.className = 'damage-stats-nav w-full flex justify-between items-center bg-slate-900/95 px-2.5 py-1.5 rounded-lg shrink-0 sticky top-0 z-10 border border-slate-600/70 shadow-md gap-1.5';

        const prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'damage-nav-btn shrink-0 px-2 py-0.5 rounded bg-slate-800 text-slate-100 border border-slate-500/70 font-bold';
        prevBtn.style.backgroundColor = '#111827';
        prevBtn.style.color = '#f8fafc';
        prevBtn.style.border = '1.5px solid #94a3b8';
        prevBtn.textContent = '◀';
        prevBtn.setAttribute('aria-label', '上一回合伤害');
        prevBtn.addEventListener('click', () => this.ui_switchDamageRound(1));

        const roundLabel = document.createElement('div');
        roundLabel.className = 'damage-nav-center flex-1 min-w-0 text-xs font-bold text-amber-300 flex items-center justify-center gap-1.5 whitespace-nowrap overflow-hidden';
        const isLive = this.currentViewingRound === 0;
        if (isLive) {
            const dot = document.createElement('span');
            dot.className = 'inline-block w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0';
            dot.title = '实时';
            roundLabel.appendChild(dot);
            const liveText = document.createElement('span');
            liveText.className = 'whitespace-nowrap shrink-0';
            liveText.textContent = `R${roundNumber} 实时`;
            roundLabel.appendChild(liveText);
            const dpsBadge = document.createElement('span');
            dpsBadge.className = 'damage-dps-pill text-[11px] font-bold text-amber-200 bg-slate-950/90 border border-amber-400/40 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0';
            dpsBadge.textContent = `秒伤 ${Math.floor(this._dps || 0).toLocaleString()}`;
            roundLabel.appendChild(dpsBadge);
        } else {
            const histText = document.createElement('span');
            histText.className = 'whitespace-nowrap';
            histText.textContent = `第 ${roundNumber} 回合`;
            roundLabel.appendChild(histText);
        }

        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'damage-nav-btn shrink-0 px-2 py-0.5 rounded bg-slate-800 text-slate-100 border border-slate-500/70 font-bold';
        nextBtn.style.backgroundColor = '#111827';
        nextBtn.style.color = '#f8fafc';
        nextBtn.style.border = '1.5px solid #94a3b8';
        nextBtn.textContent = '▶';
        nextBtn.setAttribute('aria-label', '下一回合伤害');
        nextBtn.addEventListener('click', () => this.ui_switchDamageRound(-1));

        header.appendChild(prevBtn);
        header.appendChild(roundLabel);
        header.appendChild(nextBtn);
        container.appendChild(header);

        let renderShots = Array.isArray(shotsData) ? shotsData : [];
        if (this.currentViewingRound === 0 && renderShots.length === 0 && this.shotDamageMap && this.shotDamageMap.size > 0) {
            renderShots = Array.from(this.shotDamageMap.values())
                .filter(s => s && s.total > 0)
                .map(s => ({ total: s.total, byAttr: { ...s.byAttr } }));
        }

        if (!renderShots || renderShots.length === 0) {
            const runTotal = Math.ceil(this.runDamageTotal || 0);
            if (runTotal > 0) {
                const kills = Math.max(0, Math.floor(this.runKillCount || 0));
                const summaryEmpty = document.createElement('div');
                summaryEmpty.className = 'bg-slate-900/90 p-3 rounded-xl border border-amber-500/40 text-center mt-2';
                summaryEmpty.innerHTML = `
                    <div class="text-xs font-extrabold text-amber-300">本局累计总伤：${runTotal.toLocaleString()}</div>
                    <div class="text-[11px] text-slate-200 mt-1">已击败敌人 ${kills} 名 · 当前回合尚未完成新发射</div>
                `;
                container.appendChild(summaryEmpty);
            } else {
                const empty = document.createElement('div');
                empty.className = 'text-slate-300 text-center text-xs mt-8';
                empty.textContent = '暂无伤害数据';
                container.appendChild(empty);
            }
            return;
        }

        // [Ver 13.1] 统一语义与 8 大超凡精炼伤害归因（粉弹射/紫穿透/橙散射/红伤/橙火/青冰/黄雷/绿毒 + 疾风/飞剑/星雨/熔核/冰棺/磁暴/瘟疫/棱镜）
        const dsColors = CONFIG?.ui?.damageStats || {};
        const typeConfig = {
            bounce:       { name: '⤴️ 弹射', color: dsColors.bounce || '#f472b6' },
            pierce:       { name: '↗️ 穿透', color: dsColors.pierce || '#a855f7' },
            scatter:      { name: '✴️ 散射', color: dsColors.scatter || '#f59e0b' },
            damage:       { name: '💎 基础', color: dsColors.damage || '#ef4444' },
            cryo:         { name: '❄️ 冰霜', color: dsColors.cryo || '#67e8f9' },
            pyro:         { name: '🔥 火焰', color: dsColors.pyro || '#fb923c' },
            lightning:    { name: '⚡ 闪电', color: dsColors.lightning || '#facc15' },
            wind:         { name: '🌪️ 疾风', color: dsColors.wind || '#5eead4' },
            flying_sword: { name: '⚔️ 飞剑', color: dsColors.flying_sword || '#38bdf8' },
            sword:        { name: '⚔️ 飞剑', color: dsColors.sword || dsColors.flying_sword || '#38bdf8' },
            cluster:      { name: '☄️ 星雨', color: dsColors.cluster || '#fbbf24' },
            solar:        { name: '🌋 熔核', color: dsColors.solar || '#fb923c' },
            permafrost:   { name: '🧊 冰棺', color: dsColors.permafrost || '#67e8f9' },
            tesla:        { name: '🌩️ 磁暴', color: dsColors.tesla || '#fde047' },
            plague:       { name: '☣️ 瘟疫', color: dsColors.plague || '#4ade80' },
            prism:        { name: '🌈 棱镜', color: dsColors.prism || '#f0abfc' },
            explosive:    { name: '💥 爆破', color: dsColors.explosive || '#fca5a5' },
            laser:        { name: '🔦 光束', color: dsColors.laser || '#38bdf8' },
            resonance:    { name: '🔔 共鸣', color: dsColors.resonance || '#fbbf24' },
            venom:        { name: '☠️ 剧毒', color: dsColors.venom || '#4ade80' },
            overcharge:   { name: '⚡ 超载', color: dsColors.overcharge || '#f59e0b' },
            echo:         { name: '🔊 回响', color: dsColors.echo || '#cbd5e1' },
            skill:        { name: '✨ 技能', color: dsColors.skill || '#c4b5fd' },
        };
        const getAttrConf = (dtype) => typeConfig[dtype] || { name: dtype, color: dsColors.default || '#cbd5e1' };

        // --- 2.5 [v13.0] 本回合属性占比总览条 ---
        const roundAttrTotals = {};
        let roundGrandTotal = 0;
        renderShots.forEach(shot => {
            if (!shot || !(shot.total > 0) || !shot.byAttr) return;
            for (const [dtype, sources] of Object.entries(shot.byAttr)) {
                const tVal = typeof sources === 'number'
                    ? sources
                    : Object.values(sources || {}).reduce((a, b) => a + (Number(b) || 0), 0);
                if (tVal > 0) {
                    roundAttrTotals[dtype] = (roundAttrTotals[dtype] || 0) + tVal;
                    roundGrandTotal += tVal;
                }
            }
        });

        if (roundGrandTotal > 0) {
            const sortedOverview = Object.entries(roundAttrTotals).sort((a, b) => b[1] - a[1]);
            const overviewCard = document.createElement('div');
            overviewCard.className = 'damage-round-overview bg-slate-900/95 p-2.5 rounded-xl border border-amber-400/40 shadow-sm shrink-0';
            overviewCard.dataset.damageOverview = 'true';

            const ovHead = document.createElement('div');
            ovHead.className = 'flex items-center justify-between text-[11px] font-extrabold mb-2';
            ovHead.innerHTML = `
                <span class="text-slate-100">📊 本回合属性占比总览</span>
                <span class="text-amber-300">总伤 ${Math.ceil(roundGrandTotal).toLocaleString()}</span>
            `;
            overviewCard.appendChild(ovHead);

            const stackBar = document.createElement('div');
            stackBar.className = 'w-full h-2.5 bg-slate-950 rounded-full overflow-hidden flex border border-slate-700/70 mb-2';
            sortedOverview.forEach(([dtype, val]) => {
                const conf = getAttrConf(dtype);
                const pct = (val / roundGrandTotal) * 100;
                const seg = document.createElement('div');
                seg.style.width = `${Math.max(1.5, pct)}%`;
                seg.style.backgroundColor = conf.color;
                seg.title = `${conf.name}：${Math.ceil(val).toLocaleString()} (${Math.round(pct)}%)`;
                stackBar.appendChild(seg);
            });
            overviewCard.appendChild(stackBar);

            const chipWrap = document.createElement('div');
            chipWrap.className = 'flex flex-wrap gap-1.5';
            sortedOverview.slice(0, 6).forEach(([dtype, val]) => {
                const conf = getAttrConf(dtype);
                const pct = Math.max(1, Math.round((val / roundGrandTotal) * 100));
                const chip = document.createElement('span');
                chip.className = 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-700/80 text-[10px] font-bold text-slate-100';
                chip.innerHTML = `<span style="display:inline-block;width:7px;height:7px;border-radius:999px;background:${conf.color};"></span><span>${conf.name}</span><span style="color:${conf.color};">${pct}%</span>`;
                chipWrap.appendChild(chip);
            });
            overviewCard.appendChild(chipWrap);
            container.appendChild(overviewCard);
        }

        // --- 3. 遍历每一发子弹分别渲染（全中文化：第 N 发 / 总伤） ---
        renderShots.forEach((shot, index) => {
            const shotTotal = shot.total;
            if (shotTotal <= 0) return;

            const shotContainer = document.createElement('div');
            shotContainer.className = 'damage-shot-card bg-slate-900/90 p-3 rounded-xl border border-slate-700/80 relative shadow-sm';
            shotContainer.dataset.shotIndex = String(index + 1);

            const shotTitle = document.createElement('div');
            shotTitle.className = 'text-[11px] font-extrabold mb-2.5 flex justify-between items-center border-b border-slate-700/70 pb-1.5';
            shotTitle.innerHTML = `
                <span class="bg-slate-800 border border-slate-600/70 px-2 py-0.5 rounded text-slate-100">第 ${index + 1} 发</span>
                <span class="text-amber-300">总伤 ${Math.ceil(shotTotal).toLocaleString()}</span>
            `;
            shotContainer.appendChild(shotTitle);

            let maxTypeTotal = 0;
            const typeTotals = {};
            for (const [dtype, sources] of Object.entries(shot.byAttr || {})) {
                const tTotal = typeof sources === 'number'
                    ? sources
                    : Object.values(sources || {}).reduce((a, b) => a + (Number(b) || 0), 0);
                typeTotals[dtype] = tTotal;
                if (tTotal > maxTypeTotal) maxTypeTotal = tTotal;
            }

            const sortedTypes = Object.keys(shot.byAttr || {}).sort((a, b) => typeTotals[b] - typeTotals[a]);

            sortedTypes.forEach(dtype => {
                const sources = shot.byAttr[dtype];
                const typeTotal = typeTotals[dtype];
                if (typeTotal <= 0) return;

                const rowWidthPercent = maxTypeTotal > 0 ? (typeTotal / maxTypeTotal) * 100 : 0;
                const sharePct = shotTotal > 0 ? Math.max(1, Math.round((typeTotal / shotTotal) * 100)) : 0;

                const row = document.createElement('div');
                row.className = 'flex flex-col gap-1 mb-2 last:mb-0';

                const label = document.createElement('div');
                label.className = 'flex justify-between items-center text-[11px] px-0.5';

                const conf = getAttrConf(dtype);
                label.innerHTML = `
                    <span style="color:${conf.color}" class="font-extrabold">${conf.name}</span>
                    <span class="text-slate-100 text-[10.5px] font-bold">${Math.ceil(typeTotal).toLocaleString()} <span class="text-slate-400 font-semibold">(${sharePct}%)</span></span>
                `;
                row.appendChild(label);

                const track = document.createElement('div');
                track.className = 'w-full h-2.5 bg-slate-950/90 border border-slate-800 rounded-md overflow-hidden relative';

                const barWrapper = document.createElement('div');
                barWrapper.style.width = `${Math.max(2, rowWidthPercent)}%`;
                barWrapper.className = 'h-full flex transition-all duration-300 relative';

                let sourceEntries = [];
                if (typeof sources === 'number') {
                    sourceEntries = [['main', sources]];
                } else {
                    sourceEntries = Object.entries(sources).sort((a, b) => (a[0] === 'main' ? -1 : 1));
                }

                sourceEntries.forEach(([stype, amount]) => {
                    const segmentPercent = (amount / typeTotal) * 100;
                    const segment = document.createElement('div');
                    segment.style.width = `${segmentPercent}%`;
                    segment.style.backgroundColor = conf.color;
                    if (stype === 'scatter') {
                        segment.style.backgroundImage = 'linear-gradient(45deg, rgba(255,255,255,0.28) 25%, transparent 25%, transparent 50%, rgba(255,255,255,0.28) 50%, rgba(255,255,255,0.28) 75%, transparent 75%, transparent)';
                        segment.style.backgroundSize = '5px 5px';
                    }
                    segment.style.opacity = (stype === 'main') ? '1' : '0.85';
                    segment.title = `${stype === 'main' ? '主子弹' : (stype === 'scatter' ? '散射来源' : stype)}：${Math.ceil(amount)}`;
                    barWrapper.appendChild(segment);
                });

                track.appendChild(barWrapper);
                row.appendChild(track);
                shotContainer.appendChild(row);
            });

            container.appendChild(shotContainer);
        });

        // 底部图例
        const legend = document.createElement('div');
        legend.className = 'mt-1 pt-2 border-t border-slate-700/80 flex flex-wrap gap-3 justify-center text-[10px] text-slate-300 font-semibold';
        legend.innerHTML = `
            <div class="flex items-center gap-1.5"><div class="w-2.5 h-2.5 rounded-sm bg-slate-200"></div> 主子弹</div>
            <div class="flex items-center gap-1.5"><div class="w-2.5 h-2.5 rounded-sm bg-slate-200" style="background-image: linear-gradient(45deg, rgba(15,23,42,0.55) 25%, transparent 25%, transparent 50%, rgba(15,23,42,0.55) 50%, rgba(15,23,42,0.55) 75%, transparent 75%, transparent); background-size: 5px 5px;"></div> 散射来源</div>
        `;
        container.appendChild(legend);
    },


/**
     * @method switchDamageRound
     * @description 切换伤害统计查看的回合
     */
    ui_switchDamageRound(direction) {
        this.currentViewingRound += direction;
        if (this.currentViewingRound < 0) this.currentViewingRound = 0;
        if (this.currentViewingRound > this.roundDamageHistory.length) {
            this.currentViewingRound = this.roundDamageHistory.length;
        }
        this.ui_updateDamageStats();
    },


/**
     * @method toggleDamagePanel
     * @description 切换伤害统计面板的显示/隐藏
     */
    ui_toggleDamagePanel() {
        if (!this.ui) return;
        
        const drawer = document.getElementById('info-drawer');
        if (!drawer) return;
        
        // PC 模式下 drawer 常驻展开，直接切换到伤害统计 tab
        if (drawer.dataset.pcDrawerMigrated) {
            this.ui.switchTab('damage');
            return;
        }
        
        const isOpen = !drawer.classList.contains('translate-y-full');
        
        if (isOpen) {
            // 关闭面板
            this.ui.closeDrawer();
        } else {
            // 打开面板并切换到伤害统计标签
            drawer.classList.remove('translate-y-full');
            this.ui.switchTab('damage');
        }
    },


/**
     * @method renderRecipeHUD
     * @description 渲染配方 HUD (严格单例渲染)
     */
    /**
     * [UI] 渲染配方界面的抬头显示 (HUD)。
     * 负责展示当前收集的弹珠属性和配方预览。
     */
    ui_renderRecipeHUD() {
        // 获取两个容器
        const gatheringHud = document.getElementById('gathering-hud-mount'); 
        const combatHud = document.getElementById('recipe-hud-container');
        
        // --- 战斗阶段 ---
        if (this.phase === 'combat') {  // [Mixin 正常用法：读取 Game 实例状态]
            // 1. 确保收集阶段的容器为空 (尽管 updateUI 已经隐藏了它的父级，清空更保险)
            if (typeof this._hud_renderSessionChargeStack === 'function') {
                this._hud_renderSessionChargeStack();
            }
            if (gatheringHud) gatheringHud.innerHTML = '';
            if (typeof this.hud_renderAmmoQueue === 'function') {
                this.hud_renderAmmoQueue();
            }

            // 2. 渲染战斗悬浮 HUD
            if (combatHud) {
                combatHud.classList.remove('hidden'); 
                combatHud.classList.add('recipe-hud-floating'); 
                combatHud.innerHTML = '';
                
                const recipes = this.ammoQueue || [];
                const upcomingRecipes = recipes.slice(1, 3);
                combatHud.classList.add('combat-ammo-console');
                combatHud.classList.toggle('is-empty', upcomingRecipes.length === 0);
                combatHud.classList.toggle('has-two-upcoming', upcomingRecipes.length > 1);
                combatHud.dataset.queueCount = String(upcomingRecipes.length);

                if (upcomingRecipes.length === 0) {
                    const empty = document.createElement('div');
                    empty.className = 'combat-ammo-empty-state';
                    empty.textContent = '无后续';
                    combatHud.appendChild(empty);
                } else {
                    const nextRecipe = upcomingRecipes[0];
                    const nextProfile = getAmmoReadabilityProfile(nextRecipe);
                    const nextIconSrc = getAmmoIconSrc(nextRecipe);

                    const nextSlot = document.createElement('div');
                    nextSlot.className = 'combat-ammo-next-slot';
                    nextSlot.dataset.ammoIndex = 'next-1';
                    nextSlot.style.setProperty('--ammo-accent', nextProfile.primary.color);
                    if (nextIconSrc) nextSlot.style.setProperty('--ammo-icon', `url("${nextIconSrc}")`);
                    nextSlot.title = nextProfile.summary;

                    const icon = document.createElement('span');
                    icon.className = 'combat-ammo-core-icon';
                    icon.setAttribute('aria-hidden', 'true');

                    const copy = document.createElement('span');
                    copy.className = 'combat-ammo-copy';
                    const label = document.createElement('span');
                    label.className = 'combat-ammo-label';
                    label.textContent = '换弹';
                    const name = document.createElement('span');
                    name.className = 'combat-ammo-name';
                    name.textContent = nextProfile.shapeLabel || '基础弹';
                    copy.append(label, name);

                    const damage = document.createElement('span');
                    damage.className = 'combat-ammo-damage';
                    damage.textContent = String(nextRecipe.damage || 0);
                    damage.title = 'damage';
                    nextSlot.append(icon, copy, damage);

                    const cycleButton = document.createElement('button');
                    cycleButton.type = 'button';
                    cycleButton.className = 'combat-cycle-ammo';
                    cycleButton.setAttribute('aria-label', `换弹，装入下一发：${nextProfile.summary}，基础伤害 ${nextProfile.damage}`);
                    cycleButton.title = cycleButton.getAttribute('aria-label');
                    cycleButton.disabled = !canCycleCombatAmmo(this);
                    cycleButton.addEventListener('click', () => {
                        const focused = document.activeElement === cycleButton;
                        if (this.ui_cycleCombatAmmo() && focused) {
                            this._hudAmmoCycleButton?.focus({ preventScroll: true });
                        }
                    });
                    nextSlot.appendChild(cycleButton);
                    this._hudAmmoCycleButton = cycleButton;

                    const attributeRow = document.createElement('div');
                    attributeRow.className = 'combat-ammo-attribute-row';
                    _buildCombatAttributeSlots(nextProfile, 4).forEach(slot => {
                        attributeRow.appendChild(slot);
                    });

                    combatHud.append(nextSlot, attributeRow);

                    const queueStrip = document.createElement('div');
                    queueStrip.className = 'combat-ammo-queue-strip';
                    queueStrip.classList.toggle('is-empty', upcomingRecipes.length <= 1);
                    upcomingRecipes.slice(1, 2).forEach((recipe, idx) => {
                        const profile = getAmmoReadabilityProfile(recipe);
                        const iconSrc = getAmmoIconSrc(recipe);
                        const chip = document.createElement('div');
                        chip.className = 'combat-ammo-queue-chip';
                        chip.dataset.queueIndex = String(idx + 2);
                        chip.style.setProperty('--ammo-accent', profile.primary.color);
                        if (iconSrc) chip.style.setProperty('--ammo-icon', `url("${iconSrc}")`);
                        chip.title = profile.summary;

                        const chipIcon = document.createElement('span');
                        chipIcon.className = 'combat-ammo-queue-icon';
                        chipIcon.setAttribute('aria-hidden', 'true');
                        const chipDamage = document.createElement('b');
                        chipDamage.textContent = String(recipe.damage || 0);

                        const chipAttrs = document.createElement('span');
                        chipAttrs.className = 'combat-ammo-queue-attrs';
                        const maxQueueAttributeIcons = (
                            typeof window !== 'undefined'
                            && window.matchMedia?.('(max-width: 1024px)').matches
                        ) ? 2 : 4;
                        _buildCombatQueueAttributeIcons(profile, maxQueueAttributeIcons).forEach(attrIcon => {
                            chipAttrs.appendChild(attrIcon);
                        });

                        chip.append(chipIcon, chipDamage, chipAttrs);
                        queueStrip.appendChild(chip);
                    });
                    if (upcomingRecipes.length <= 1) {
                        const emptyQueue = document.createElement('span');
                        emptyQueue.className = 'combat-ammo-queue-empty';
                        emptyQueue.textContent = '队列已空';
                        queueStrip.appendChild(emptyQueue);
                    }
                    const hiddenCount = Math.max(0, recipes.length - 3);
                    if (hiddenCount > 0) {
                        const more = document.createElement('div');
                        more.className = 'combat-ammo-queue-more';
                        more.textContent = `+${hiddenCount}`;
                        queueStrip.appendChild(more);
                    }
                    combatHud.appendChild(queueStrip);
                }

                // --- [继承加成] 显示符文基础属性、词条加成与全局额外伤害/击杀加成 ---
                const inheritCard = this._buildInheritanceCard();
                if (inheritCard) combatHud.appendChild(inheritCard);
            }
        }
        else {
            // --- 收集阶段 ---
            if (typeof this.hud_renderAmmoQueue === 'function') {
                this.hud_renderAmmoQueue();
            }

            // 1. 隐藏战斗 HUD
            if (combatHud) {
                combatHud.classList.add('hidden'); 
                combatHud.classList.remove('recipe-hud-floating'); 
                combatHud.innerHTML = '';
            }

            // 2. 渲染收集阶段横向滚动条
            if (gatheringHud && this.phase === 'gathering') {  // [Mixin 正常用法：读取 Game 实例状态]
                gatheringHud.innerHTML = ''; 
                this.marbleQueue.forEach((item, idx) => {  // [Mixin 正常用法：读取 Game 实例状态]
                    const isActive = idx === this.activeMarbleIndex;  // [Mixin 正常用法：读取 Game 实例状态]
                    this.ui_renderRecipeCard(gatheringHud, item, isActive, isActive ? 'current' : 'queue'); 
                }); 
                if (typeof this._hud_renderSessionChargeStack === 'function') {
                    this._hud_renderSessionChargeStack();
                }
            }
        }
    },


/**
     * @method renderRecipeCard
     * @description 渲染单个配方/弹珠卡片。
     * @param {HTMLElement} container - **重要参数** 容器元素。
     * @param {object} item - **重要参数** 弹珠定义或配方对象。
     * @param {boolean} isActive - 是否为当前激活项。
     * @param {string} statusClass - 状态 CSS 类名。
     */
    ui_renderRecipeCard(container, item, isActive, statusClass) {
        const el = document.createElement('div'); 
        el.className = `recipe-card ${statusClass}`; 
        
        const head = document.createElement('div'); 
        // [优化]：
        // 1. mb-0.5 (2px) 替代 mb-1 (4px)
        // 2. pb-0.5 (2px) 替代 pb-1 (4px)
        // 3. text-[10px] 稍微减小标题字号，使其更精致
        head.className = 'flex items-center justify-between mb-0.5 border-b border-slate-600/50 pb-0.5'; 
        
        const name = document.createElement('span'); 
        name.innerText = item.getName ? item.getName() : (item.name || '光球');
        name.className = 'font-bold text-amber-100 mr-2 text-[11px]'; // 标题字号 11px
        head.appendChild(name); 
        
        const mats = document.createElement('div'); 
        mats.className = 'mats-grid'; // 确保使用了新的 grid 类

        const counts = {}; 
        if (item.collected) { 
            item.collected.forEach(type => { 
                counts[type] = (counts[type] || 0) + 1; 
            }); 
        }

        const colors = {
            'flying_sword': { c: CONFIG.colors.flying_sword, l: CONFIG.ui.attributeDisplay.flying_sword.icon, n: '剑' },
            'bounce': { c: CONFIG.colors.matBounce, l: CONFIG.ui.attributeDisplay.bounce.icon, n: '弹' },
            'pierce': { c: CONFIG.colors.matPierce, l: CONFIG.ui.attributeDisplay.pierce.icon, n: '穿' },
            'scatter': { c: CONFIG.colors.matScatter, l: CONFIG.ui.attributeDisplay.scatter.icon, n: '散' },
            'damage': { c: CONFIG.colors.matDamage, l: CONFIG.ui.attributeDisplay.damage.icon, n: '强' },
            'cryo': { c: CONFIG.colors.matCryo, l: CONFIG.ui.attributeDisplay.cryo.icon, n: '冷' },
            'pyro': { c: CONFIG.colors.matPyro, l: CONFIG.ui.attributeDisplay.pyro.icon, n: '热' },
            'lightning': { c: CONFIG.colors.matLightning, l: CONFIG.ui.attributeDisplay.lightning.icon, n: '雷' },
            'laser': { c: CONFIG.colors.laser, l: CONFIG.ui.attributeDisplay.laser.icon, n: '光' },
            'wind': { c: CONFIG.colors.matWind, l: CONFIG.ui.attributeDisplay.wind.icon, n: '风' },
            'resonance': { c: CONFIG.colors.resonance, l: CONFIG.ui.attributeDisplay.resonance.icon, n: '鸣' },
            'venom': { c: CONFIG.colors.matVenom, l: CONFIG.ui.attributeDisplay.venom.icon, n: '毒' },
            'overcharge': { c: CONFIG.colors.matOvercharge, l: CONFIG.ui.attributeDisplay.overcharge.icon, n: '载' },
            'echo': { c: CONFIG.colors.matEcho, l: CONFIG.ui.attributeDisplay.echo.icon, n: '响' }
        };

        Object.keys(counts).forEach(type => { 
            const info = colors[type]; 
            if(!info) return; 
            const row = document.createElement('div'); 
            row.className = 'mat-row text-slate-300'; 
            // 图标和文字之间只留极小的间距
            row.innerHTML = `<span style="color:${info.c}; font-size:0.8em;">${info.l}</span> <span class="ml-0.5">${info.n}${counts[type]}</span>`; 
            mats.appendChild(row); 
        });
        
        if (item.lightning > 0) {
             const lightningBadge = document.createElement('div');
             lightningBadge.className = 'mat-row text-purple-300 font-bold';
             lightningBadge.innerHTML = `<span style="font-size:0.8em;">⚡</span> <span class="ml-0.5">反应: ${item.lightning}</span>`;
             mats.appendChild(lightningBadge);
        }
        
        if (Object.keys(counts).length === 0) { 
            mats.className = 'text-slate-500 text-[10px] mt-0.5'; // 无材料时也紧凑点
            mats.innerHTML = '<span>无材料</span>';
        } 
        
        if (item.multicast > 0) {
            const badge = document.createElement('div');
            // 样式：绝对定位在卡片右上角或醒目位置
            badge.className = 'absolute -top-2 -right-2 bg-slate-900 border border-slate-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full shadow-md z-10';
            
            // [BUGFIX #4] 修复连击徽章颜色条件顺序错误
            // 原 Bug: >= 5 在 >= 10 之前，导致金色徽章永远无法显示
            if (item.multicast >= 10) {
                badge.style.borderColor = '#facc15';
                badge.style.color = '#facc15';
                badge.style.boxShadow = '0 0 5px #facc15';
            } else if (item.multicast >= 5) {
                badge.style.borderColor = '#d8b4fe';
                badge.style.color = '#d8b4fe';
                badge.style.boxShadow = '0 0 5px #d8b4fe';
            }
            
            badge.innerText = `x${1+item.multicast}`;
            el.appendChild(badge); // 将徽章添加到卡片中
            
            // 确保父元素 el 有 relative 定位，以便 badge 绝对定位
            el.style.position = 'relative';
            // 确保 overflow 不是 hidden，否则徽章会被切掉
            el.style.overflow = 'visible'; 
        }

        el.append(head, mats); 
        container.appendChild(el);
    },

    _hud_getGatheringSessionViewModels() {
        const queue = Array.isArray(this.marbleQueue) ? this.marbleQueue : [];
        const sessions = Array.isArray(this.gatheringSessions) ? this.gatheringSessions : [];
        const count = Math.max(queue.length, sessions.length);
        const models = [];
        for (let i = 0; i < count; i++) {
            const session = sessions.find(s => s && Number.isInteger(s.marbleIndex) && s.marbleIndex === i) || sessions[i] || null;
            const marble = queue[i] || (session && session.marbleDef) || null;
            const currentHits = Math.max(0, Math.floor(session ? (session.currentHits || 0) : 0));
            const target = Math.max(1, Math.floor(session ? (session.nextTriggerThreshold || this.persistentThreshold || 1) : (this.persistentThreshold || 1)));
            const multicast = Math.max(0, Math.floor(session ? (session.multicast || 0) : ((marble && marble.multicast) || 0)));
            const active = !!(session && !session.isFinished && (session.activeBalls || 0) > 0);
            const collection = Array.isArray(session && session.collected)
                ? session.collected
                : (Array.isArray(marble && marble.collected) ? marble.collected : []);
            models.push({ index: i, marble, currentHits, target, multicast, active, collection, finished: !!(session && session.isFinished) });
        }
        return models;
    },

    _hud_renderSessionChargeStack() {
        const stack = document.getElementById('session-charge-stack');
        if (!stack) return false;

        const models = this._hud_getGatheringSessionViewModels ? this._hud_getGatheringSessionViewModels() : [];
        const shouldShow = this.phase === 'gathering' && models.length > 1;
        stack.classList.toggle('hidden', !shouldShow);
        stack.classList.toggle('gathering-ammo-panel-grid', shouldShow);

        const phaseEl = document.getElementById('phase-gathering');
        if (phaseEl) phaseEl.classList.toggle('has-ammo-panels', shouldShow);

        const gaugeEl = document.getElementById('hero-gauge-container');
        if (gaugeEl) gaugeEl.classList.toggle('has-session-panels', shouldShow);

        const legacyShell = document.getElementById('gauge-shell');
        const legacyMulticast = document.getElementById('multicast-ui');
        if (legacyShell) legacyShell.classList.toggle('hidden', shouldShow);
        if (legacyMulticast) legacyMulticast.classList.toggle('hidden', shouldShow);

        if (!shouldShow) {
            stack.innerHTML = '';
            return false;
        }

        stack.innerHTML = '';
        const fragment = document.createDocumentFragment();
        models.slice(0, 3).forEach(model => {
            const pct = model.target > 0 ? Math.max(0, Math.min(100, (model.currentHits / model.target) * 100)) : 0;
            const name = model.marble && model.marble.getName ? model.marble.getName() : `#${model.index + 1}`;
            const rawColor = model.marble && typeof model.marble.getColor === 'function'
                ? model.marble.getColor()
                : (model.marble && model.marble.color) || '#e2e8f0';
            const isGradient = typeof rawColor === 'string' && rawColor.includes('gradient');
            const accent = isGradient ? '#facc15' : rawColor;

            const panel = document.createElement('div');
            panel.className = `gathering-ammo-panel${model.active ? ' is-active' : ''}${pct >= 99 ? ' is-full' : ''}${model.finished ? ' is-finished' : ''}`;
            panel.dataset.marbleIndex = String(model.index);
            panel.title = `${name} · ${model.currentHits}/${model.target} · x${1 + model.multicast}`;
            panel.style.setProperty('--marble-accent', accent);
            panel.style.setProperty('--marble-bg', rawColor);

            const charge = document.createElement('div');
            charge.className = 'gathering-ammo-charge';
            const fill = document.createElement('span');
            fill.className = 'gathering-ammo-charge-fill';
            fill.style.width = `${pct}%`;
            const text = document.createElement('span');
            text.className = 'gathering-ammo-charge-text';
            text.textContent = `${model.currentHits}/${model.target}`;
            charge.append(fill, text);

            const main = document.createElement('div');
            main.className = 'gathering-ammo-main';
            const orb = document.createElement('span');
            orb.className = 'gathering-ammo-orb';
            const copy = document.createElement('span');
            copy.className = 'gathering-ammo-copy';
            const label = document.createElement('span');
            label.className = 'gathering-ammo-label';
            label.textContent = `弹 ${model.index + 1}`;
            const nameEl = document.createElement('span');
            nameEl.className = 'gathering-ammo-name';
            nameEl.textContent = name;
            copy.append(label, nameEl);
            main.append(orb, copy);

            const stats = document.createElement('div');
            stats.className = 'gathering-ammo-stats';
            const counts = new Map();
            for (const item of model.collection || []) {
                const type = typeof item === 'string' ? item : (item && item.type);
                if (!type || !CONFIG.ui.attributeDisplay[type]) continue;
                const amount = Math.max(1, Math.floor((item && typeof item === 'object' && item.level) ? item.level : 1));
                counts.set(type, (counts.get(type) || 0) + amount);
            }
            if (counts.size === 0) {
                const empty = document.createElement('span');
                empty.className = 'gathering-ammo-empty';
                empty.textContent = '待收集';
                stats.appendChild(empty);
            } else {
                Array.from(counts.entries()).slice(0, 4).forEach(([type, count]) => {
                    const display = CONFIG.ui.attributeDisplay[type];
                    const chip = _buildAttributeChip({
                        key: type,
                        value: count,
                        name: display.name || type,
                        icon: display.icon || '',
                        color: display.color || '#cbd5e1',
                    }, 'gathering-ammo-stat-chip');
                    stats.appendChild(chip);
                });
                if (counts.size > 4) {
                    const more = document.createElement('span');
                    more.className = 'gathering-ammo-stat-chip is-more';
                    more.textContent = `+${counts.size - 4}`;
                    stats.appendChild(more);
                }
            }

            const multi = document.createElement('span');
            multi.className = 'gathering-ammo-multicast session-charge-multicast';
            multi.textContent = `x${1 + model.multicast}`;

            panel.append(charge, main, stats, multi);
            fragment.appendChild(panel);
        });
        stack.appendChild(fragment);
        return true;
    },

    _hud_updateLegacyHitProgress(val, target) {
        const hitText = document.getElementById('hit-text');
        if (hitText) hitText.innerText = `${val}/${target}`;
        const pct = target > 0 ? Math.min(100, (val / target) * 100) : 0;
        const bar = document.getElementById('hit-bar');
        if (bar) {
            bar.style.width = `${pct}%`;
            if (pct >= 99) {
                bar.classList.add('bar-full');
            } else {
                bar.classList.remove('bar-full');
            }
        }
    },


/**
     * @method ui_getCanvasPointForElement
     * @description 将 DOM 元素中心点从视口坐标转换到当前游戏 canvas 坐标。
     * @param {HTMLElement} el - 目标 DOM 元素。
     * @param {object} options - anchorX / anchorY 控制取点，clamp 控制是否夹到画布内。
     */
    ui_getCanvasPointForElement(el, options = {}) {
        if (!el || typeof el.getBoundingClientRect !== 'function') return null;
        const canvasEl = this.canvas || document.getElementById('gameCanvas');
        const canvasRect = canvasEl && typeof canvasEl.getBoundingClientRect === 'function'
            ? canvasEl.getBoundingClientRect()
            : null;
        if (!canvasRect || !canvasRect.width || !canvasRect.height) return null;
        const scaleX = (this.width || canvasRect.width) / canvasRect.width;
        const scaleY = (this.height || canvasRect.height) / canvasRect.height;
        const canvasLeft = canvasRect.left;
        const canvasTop = canvasRect.top;

        const rect = el.getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) return null;

        const anchorX = Number.isFinite(options.anchorX) ? options.anchorX : 0.5;
        const anchorY = Number.isFinite(options.anchorY) ? options.anchorY : 0.5;
        let x = (rect.left + rect.width * anchorX - canvasLeft) * scaleX;
        let y = (rect.top + rect.height * anchorY - canvasTop) * scaleY;

        if (options.clamp !== false) {
            x = Math.max(0, Math.min(this.width || canvasRect.width, x));
            y = Math.max(0, Math.min(this.height || canvasRect.height, y));
        }
        return { x, y, el, rect };
    },


/**
     */
    ui_updateUICache() {
        // [Ver 14.1] 同步唯一安全区几何派生结果，确保炮台与防线在任何视口下恒高于底部 #combat-marble-dock (>=8px 净空)
        if (Number.isFinite(this.width) && Number.isFinite(this.height) && this.height > 0) {
            const metrics = getCombatPlayfieldMetrics(this.width, this.height);
            this.playfieldBottomReservePx = metrics.bottomReserve;
            this.cannonY = metrics.cannonY;
            if (!Number.isFinite(this.defeatLineY) || this.defeatLineY > metrics.defeatLineY) {
                this.defeatLineY = metrics.defeatLineY;
            }
        }
        const gaugeEl = document.getElementById('hero-gauge-container');
        if (gaugeEl) {
            const panelStack = document.getElementById('session-charge-stack');
            const targetEl = panelStack && !panelStack.classList.contains('hidden') && panelStack.children.length > 0
                ? panelStack
                : gaugeEl;
            const targetPoint = this.ui_getCanvasPointForElement
                ? this.ui_getCanvasPointForElement(targetEl)
                : null;
            // 缓存中心坐标
            this.uiCache = {
                x: targetPoint ? targetPoint.x : this.width / 2,
                y: targetPoint ? targetPoint.y : this.height - 100,
                // 缓存 DOM 引用，避免重复查询
                el: targetEl,
                targetEl,
                pulseLayer: document.getElementById('gauge-pulse-layer'),
                gaugeShell: document.getElementById('gauge-shell')
            };
        } else {
            // 兜底坐标
            this.uiCache = { x: this.width / 2, y: this.height - 100, el: null };
        }
    },

    /**
     * 只读空间几何探针（供防遮挡自动化门禁与调试断言调用）
     */
    debug_getSpatialBounds() {
        return computeGameSpatialBounds(this, {
            fragmentPouchRect: getRunFragmentPouchRect(this),
        });
    },

    /**
     * 获取顶栏局内碎片囊坐标锚点（供击杀碎晶飞入）
     */
    getRunFragmentPouchRect() {
        return getRunFragmentPouchRect(this);
    },

    /**
     * 触发顶栏局内碎片囊脉冲动画与 +N 累加飞字
     */
    pulseRunFragmentPouch(delta = 0) {
        return pulseRunFragmentPouch(delta, this);
    },

    /**
     * 局内碎片数量同步钩子（补齐全仓历史调用，兼顾表现读数追平与囊袋脉冲）
     */
    ui_updateRunFragments(opts = {}) {
        const total = Math.max(0, Math.floor(Number(this.runFragments) || 0));
        if (opts && opts.pulse) {
            pulseRunFragmentPouch(opts.delta || 0, this);
        } else {
            this._displayedRunFragments = total;
        }
        const skillSheetFrag = document.querySelector('#mobile-skill-guide-overlay [data-msg-frag-val] b');
        if (skillSheetFrag) skillSheetFrag.textContent = String(total);
        return total;
    },


/**
    /**
     * @method updateGatheringQueueUI
     * @description 更新收集阶段的弹珠队列UI。
     */
    ui_updateGatheringQueueUI() { 
        const q = document.getElementById('gathering-queue'); 
        const renderedPanels = typeof this._hud_renderSessionChargeStack === 'function'
            ? this._hud_renderSessionChargeStack()
            : false;
        if (!q) return;
        q.innerHTML = ''; 
        q.classList.toggle('hidden', renderedPanels);
        if (renderedPanels) return;
        for(let i = this.activeMarbleIndex; i < this.marbleQueue.length; i++) {  // [Mixin 正常用法：读取 Game 实例状态]
            const m = this.marbleQueue[i];  // [Mixin 正常用法：读取 Game 实例状态]
            const d = document.createElement('div'); 
            d.className = 'queue-dot flex-shrink-0'; 
            d.style.background = m.type === 'rainbow'
                ? CONFIG.colors.marbleRainbow
                : (typeof m.getColor === 'function' ? m.getColor() : (m.color || '#e2e8f0'));
            q.appendChild(d); 
        } 
    },


/**
     * @method updateAmmoUI
     * @description 更新战斗阶段的双槽位弹药UI (Current & Next)
     */
    /**
     * @method ui_swapAmmoToChamber
     * @description [v14.0] 战斗底部候弹槽一键直换入膛（优先委托至 combat_swapAmmoSlot 统一安全互换）。
     */
    ui_swapAmmoToChamber(targetIndex) {
        if (typeof this.combat_swapAmmoSlot === 'function') {
            return this.combat_swapAmmoSlot(targetIndex);
        }
        if (this.phase !== 'combat' || this.isEnemyTurn || this.isPaused) return false;
        if (this.projectiles?.length > 0 || this.burstQueue?.length > 0) {
            showToast('子弹飞行中，稍后再换弹');
            return false;
        }
        const idx = Math.floor(Number(targetIndex));
        if (!Array.isArray(this.ammoQueue) || idx <= 0 || idx >= this.ammoQueue.length) return false;
        const previous = captureChamberBeforeCycle(this);
        const incoming = this.ammoQueue[idx];
        this.ammoQueue[idx] = this.ammoQueue[0];
        this.ammoQueue[0] = incoming;
        beginChamberCycle(this, previous);
        if (audio && typeof audio.playUiClick === 'function') {
            audio.playUiClick('select');
        }
        this.ui_updateAmmoUI();
        this.ui_renderRecipeHUD?.();
        return true;
    },

    /**
     * @method ui_openMobileSkillGuide
     * @description [Ver 14.1] 极简组件化技能升级抽屉（SkillUpgradeSheet，L4 z:3650）：
     *   - 单卡采用 64px AlchSkillCard（像素 ICON + SP 晶点 + 技能名 + 3 格宝石点 + 单行量化跃升 + 单消耗钮）
     *   - 长篇机制说明默认折叠入 <details> 并附 📖 真理之书直达，单卡文字砍掉 ≥75%
     *   - 挂载 document.body + G3 六事件止泡 + PauseLease + Esc 焦点还原
     */
    ui_openMobileSkillGuide() {
        if (typeof document === 'undefined') return false;
        const existing = document.getElementById('mobile-skill-guide-overlay');
        if (existing) {
            if (typeof existing.__alchCleanup === 'function') existing.__alchCleanup();
            existing.remove();
        }

        const openerEl = document.activeElement;
        const container = document.body || document.getElementById('game-container');
        const activeIds = new Set((this.activeSkills || []).map(s => s?.id));
        const pool = Array.isArray(this.unlockedSkills) ? this.unlockedSkills : (this.activeSkills || []);
        const tactical = pool.filter(s => s?.slotRole === 'tactical');
        const resonances = pool.filter(s => s?.slotRole === 'resonance');
        const trumps = pool.filter(s => s && s.slotRole !== 'tactical' && s.slotRole !== 'resonance' && s.source !== 'legacy');
        const slotStatus = typeof this.combat_getSkillSlotStatus === 'function'
            ? this.combat_getSkillSlotStatus()
            : {
                awakened: !!this.firstSkillChargeUnlocked,
                slot1: { unlocked: !!this.firstSkillChargeUnlocked, ruleText: '首满充能觉醒', progressText: '' },
                slot2: { unlocked: resonances.length > 0, ruleText: 'R4 / 属性≥6 / 首领战', progressText: '' },
                slot3: { unlocked: trumps.length > 0, ruleText: '词条 / 遗物 / 商店', progressText: '' },
            };
        const fragments = Math.max(0, Math.floor(Number(this.runFragments) || 0));

        const renderLockedBar = (slotInfo, shortLabel) => {
            const prog = slotInfo?.progressText || slotInfo?.ruleText || '待解锁';
            return `<div class="alch-skill-locked-bar">`
                + `<span style="display:inline-flex;align-items:center;gap:5px;">${renderGameIcon('ui:lock', { size: 13 })}<span>${shortLabel}</span></span>`
                + renderAlchChip({ value: prog, tone: 'default' })
                + `</div>`;
        };

        const renderSection = (title, hint, items, slotIdx, slotInfo, lockedLabel) => {
            const cardsHtml = items.length === 0
                ? renderLockedBar(slotInfo, lockedLabel)
                : items.map(sk => {
                    const eq = activeIds.has(sk.id);
                    const lv = typeof this.combat_getSkillLevel === 'function' ? this.combat_getSkillLevel(sk.id) : 1;
                    const up = typeof this.combat_getSkillUpgradeInfo === 'function'
                        ? this.combat_getSkillUpgradeInfo(sk.id)
                        : { level: lv, maxLevel: 3, nextLevel: lv < 3 ? lv + 1 : null, cost: 18, canUpgrade: false };
                    return renderAlchSkillCard({
                        skillId: sk.id,
                        name: sk.name,
                        spCost: sk.cost,
                        level: lv,
                        maxLevel: up.maxLevel || 3,
                        nextLevel: up.nextLevel,
                        upgradeCost: up.cost,
                        canUpgrade: up.canUpgrade,
                        isEquipped: eq,
                        selectable: slotIdx > 0,
                        pickValue: slotIdx > 0 ? `${slotIdx}:${sk.id}` : '',
                        deltaText: getSkillCompactDelta(sk, lv, up.maxLevel || 3),
                        detailDesc: sk.desc || '',
                        codexEntryId: 'truth_core_skill_charge',
                        params: sk.params,
                    });
                }).join('');

            return `<div class="alch-skill-section">`
                + `<div class="alch-skill-section-head"><span>${title}</span>${hint ? `<span class="alch-skill-section-hint">${hint}</span>` : ''}</div>`
                + cardsHtml
                + `</div>`;
        };

        const headerHtml = renderAlchModalHeader({
            title: '技能',
            iconId: 'ui:skill',
            chips: [
                renderAlchChip({
                    iconId: 'currency:run_fragment',
                    value: fragments,
                    tone: 'gold',
                    title: '当前局内碎片',
                    attrs: { 'data-msg-frag-val': 'true' },
                }),
            ],
            showCodex: true,
            codexEntryId: 'truth_core_skill_charge',
            codexAttrs: { 'data-msg-codex': 'truth_core_skill_charge' },
            closeAttrs: { 'data-msg-close': 'true' },
        });

        // [Ver 15.4] ✦ 联动与超频（阶位 / 词条变异 / 超频枚数 / 五层 CBL 分解）
        const synergySectionHtml = typeof this._mcdBuildSynergySectionHtml === 'function'
            ? this._mcdBuildSynergySectionHtml()
            : '';

        const overlay = document.createElement('div');
        overlay.id = 'mobile-skill-guide-overlay';
        overlay.style.zIndex = String(Z_INDEX.OVERLAY_SKILL_GUIDE);
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', '技能配置与升级');
        overlay.innerHTML = `
            <div class="msg-sheet">
                ${headerHtml}
                ${synergySectionHtml}
                ${renderSection('槽1 · 战术', '', tactical, 0, slotStatus.slot1, '槽1 · 过载填装')}
                ${renderSection('槽2 · 奥义', resonances.length > 1 ? '点卡切装' : '', resonances, 1, slotStatus.slot2, '槽2 · 流派奥义')}
                ${renderSection('槽3 · 王牌', trumps.length > 1 ? '点卡切装' : '', trumps, 2, slotStatus.slot3, '槽3 · 战术王牌')}
            </div>
        `;

        const leaseToken = typeof this.sys_acquirePauseLease === 'function'
            ? this.sys_acquirePauseLease('skill_guide_sheet')
            : null;

        let closing = false;
        const onKeyDown = (ev) => {
            if (ev.key === 'Escape' && !this._overlayTruthBookOpen) {
                ev.preventDefault();
                ev.stopPropagation();
                close(ev);
            }
        };
        const cleanup = () => {
            if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeyDown, true);
            if (leaseToken && typeof this.sys_releasePauseLease === 'function') {
                this.sys_releasePauseLease(leaseToken);
            }
        };
        overlay.__alchCleanup = cleanup;

        const close = (e) => {
            if (closing) return;
            closing = true;
            if (e) {
                e.preventDefault();
                e.stopPropagation();
            }
            cleanup();
            overlay.style.opacity = '0';
            overlay.style.transition = 'opacity 60ms ease';
            setTimeout(() => {
                overlay.remove();
                if (openerEl && openerEl.isConnected && typeof openerEl.focus === 'function') {
                    try { openerEl.focus({ preventScroll: true }); } catch (_) {}
                }
            }, 80);
        };
        if (typeof window !== 'undefined') window.addEventListener('keydown', onKeyDown, true);

        const stopLeak = (e) => { e.stopPropagation(); };
        overlay.addEventListener('pointerdown', stopLeak);
        overlay.addEventListener('pointerup', stopLeak);
        overlay.addEventListener('mousedown', stopLeak);
        overlay.addEventListener('mouseup', stopLeak);
        overlay.addEventListener('touchstart', stopLeak, { passive: true });
        overlay.addEventListener('touchend', stopLeak, { passive: true });
        overlay.addEventListener('click', (e) => {
            e.stopPropagation();
            if (e.target === overlay) close(e);
        });
        overlay.querySelector('[data-msg-close]')?.addEventListener('click', close);
        overlay.querySelectorAll('[data-msg-codex]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const entryId = btn.dataset.msgCodex || 'truth_core_skill_charge';
                this.ui_openTruthBook?.({ fromOverlay: true, entryId, returnLabel: '返回技能' });
            });
        });
        overlay.querySelectorAll('[data-msg-pick]').forEach(el => {
            const pick = (e) => {
                if (e.target?.closest?.('button, summary, details')) return;
                e.stopPropagation();
                const [slotStr, skillId] = String(el.dataset.msgPick || '').split(':');
                this.combat_selectV10SkillSlot?.(Number(slotStr), skillId);
                this.ui_openMobileSkillGuide();
                showToast('技能槽已切换');
            };
            el.addEventListener('click', pick);
            el.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    pick(e);
                }
            });
        });
        overlay.querySelectorAll('[data-msg-upgrade]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const skillId = btn.dataset.msgUpgrade;
                const res = this.combat_upgradeSkill?.(skillId);
                if (res && res.ok) {
                    this.ui_openMobileSkillGuide();
                }
            });
        });

        container.appendChild(overlay);
        overlay.querySelector('[data-msg-close]')?.focus?.({ preventScroll: true });
        return true;
    },

    /**
     * @method ui_renderMobileCombatDock
     * @description [v13.0] 同步移动端战斗底栏 DOM：
     *   - 严格守卫 G1（像素炮台模式下绝不叠盖黄铜炮台）
     *   - 弹匣 3 槽复用新版四维星级 renderBulletCardHtml
     *   - 初始零技能时展示「⚡ 蓄能觉醒条（首次充满解锁主动技）」而非 3 个空位
     *   - 已解锁技能带 Lv 角标与 WCAG 2.1 AAA 对比度配色
     */
    ui_renderMobileCombatDock() {
        const dock = document.getElementById('mobile-combat-dock');
        if (dock) dock.classList.remove('is-visible');
        if (typeof this.hud_renderAmmoQueue === 'function') {
            this.hud_renderAmmoQueue();
        }
        // [Ver 15.4] 一次性里程碑提示 + 常驻格挡 / 共鸣环（非战斗阶段自身隐藏）
        this.ui_v154DisclosureTick?.();
        this.ui_renderCrystalParryButton?.();
        if (this.phase !== 'combat') return;

        // [v13.0] 仅在首次充能觉醒后按回合补给 +1 SP；未觉醒前严禁抢先发放空槽技能或免费 SP
        const roundNow = this.round || 1;
        if (this.firstSkillChargeUnlocked && this._lastSpGrantRound !== roundNow) {
            this._lastSpGrantRound = roundNow;
            const spCap = CONFIG?.gameplay?.maxSkillPoints || 3;
            this.skillPoints = Math.min(spCap, (this.skillPoints || 0) + 1);
        }
        if (this.firstSkillChargeUnlocked && (!Array.isArray(this.activeSkills) || this.activeSkills.length === 0)) {
            if (typeof this.combat_recomputeActiveSkills === 'function') {
                this.combat_recomputeActiveSkills({ allowEditorPopup: false });
            }
        }

        if (!dock) return;

        const queue = Array.isArray(this.ammoQueue) ? this.ammoQueue : [];
        const magHtml = [0, 1, 2].map(idx => {
            const recipe = queue[idx] || null;
            return renderBulletCardHtml(recipe, {
                index: idx,
                role: idx === 0 ? 'chamber' : 'reserve',
                badgeText: idx === 0 ? '主膛' : `候弹${idx}`,
                compact: true,
                round: this.round,
                showInfoBtn: !!recipe,
                infoBtnAttrs: `data-mcd-info-idx="${idx}"`,
                dataAttrs: `data-mcd-ammo-idx="${idx}"`,
            });
        }).join('');

        const sp = Math.max(0, Math.floor(Number(this.skillPoints) || 0));
        const spCap = Math.max(sp, CONFIG?.gameplay?.maxSkillPoints || 3, 1);
        const chargePct = Math.round(Math.max(0, Math.min(1, Number(this.skillChargeActualValue) || 0)) * 100);
        const activeSkills = Array.isArray(this.activeSkills) ? this.activeSkills.filter(Boolean) : [];
        const usableTurn = this.phase === 'combat' && !this.isEnemyTurn;

        // [Ver 15.4] 技能联动状态快照（只读；不在此创建任何战斗状态）
        const skillTier = _mcdSkillTierOf(this);
        const overclock = _mcdOverclockOf(this);
        const burst = _mcdBurstOf(this);
        let catalystEffective = 1;
        try {
            if (typeof this.combat_getEffectiveLayerMult === 'function') {
                catalystEffective = Math.max(1, _mcdFinite(this.combat_getEffectiveLayerMult('cat'), 1));
            }
        } catch (_) {
            catalystEffective = 1;
        }

        let skillRowHtml = '';
        if (activeSkills.length === 0) {
            skillRowHtml = `
                <div class="mcd-row mcd-awakening-row" data-skill-awakening="pending" style="display:flex;align-items:stretch;gap:5px;">
                    <div class="mcd-awakening-bar" style="flex:1;background:#0f172a;border:1.5px solid #fbbf24;border-radius:9px;padding:6px 10px;display:flex;flex-direction:column;justify-content:center;gap:4px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:900;color:#fef3c7;">
                            <span>⚡ 蓄能觉醒条（首次充满解锁主动技）</span>
                            <span style="color:#fbbf24;">${chargePct}%</span>
                        </div>
                        <div class="mcd-sp-bar" style="height:6px;background:#1e293b;border-radius:999px;overflow:hidden;">
                            <div class="mcd-sp-bar-fill" style="width:${chargePct}%;height:100%;background:linear-gradient(90deg,#f59e0b,#fde047);"></div>
                        </div>
                    </div>
                    <button type="button" class="mcd-skill-info-btn" data-mcd-guide="true" style="min-width:36px;background:#111827;color:#f8fafc;border:1.5px solid #94a3b8;" aria-label="技能解锁与升级指南">?</button>
                </div>
            `;
        } else {
            const gemsHtml = Array.from({ length: Math.min(spCap, 5) }, (_, idx) =>
                `<span class="mcd-sp-gem ${idx < sp ? 'is-full' : ''}"></span>`
            ).join('');
            const skillCols = `84px repeat(${activeSkills.length}, minmax(0, 1fr)) 34px`;
            const skillBtnsHtml = activeSkills.map(sk => {
                const cost = Math.max(0, Number(sk.cost) || 1);
                const lv = typeof this.combat_getSkillLevel === 'function' ? this.combat_getSkillLevel(sk.id) : 1;
                const ready = usableTurn && sp >= cost;
                const costLabel = !usableTurn ? '等待回合' : ready ? `${cost} SP` : `差 ${cost - sp} SP`;
                const btnStyle = ready
                    ? 'background:var(--ea-surface-3);color:var(--ea-text-primary);border:1.5px solid var(--ea-border-strong);cursor:pointer;'
                    : 'background:var(--ea-surface-1);color:var(--ea-text-muted);border:2px dashed var(--ea-border-default);cursor:not-allowed;';
                const lvStyle = ready
                    ? 'background:#090d16;color:#fde047;border:1px solid #090d16;'
                    : 'background:#0f172a;color:#f8fafc;border:1px solid #94a3b8;';
                // [Ver 15.4] 词条变异角标：12×12 行内图标（Law 1：列布局只挂 .mcd-skill-stack）
                const mutation = _mcdSkillMutationOf(this, sk, skillTier);
                const mutationHtml = mutation
                    ? `<span class="mcd-skill-mutation" title="词条变异 · ${mutation.label} Lv.${mutation.rwLv}" aria-label="词条变异 ${mutation.label} Lv.${mutation.rwLv}">${renderGameIcon('ui:rune', { size: 12 })}</span>`
                    : '';
                return `
                    <button type="button"
                        class="mcd-skill-btn ${ready ? 'is-ready' : 'is-disabled'}"
                        data-mcd-skill-id="${sk.id}"
                        data-skill-level="${lv}"
                        data-skill-mutation="${mutation ? mutation.effectId : ''}"
                        style="--skill-color:${sk.color || '#fbbf24'};${btnStyle}"
                        ${ready ? '' : 'disabled aria-disabled="true"'}
                        aria-label="${sk.name} Lv.${lv}，消耗 ${cost} SP${ready ? '' : '，' + costLabel}">
                        <span class="mcd-skill-stack">
                            <span class="mcd-skill-top">
                                <span class="mcd-skill-label">${sk.icon || '⚡'} ${sk.shortName || sk.name}</span>
                                ${mutationHtml}
                                <span class="mcd-skill-lv" style="font-size:10px;font-weight:900;padding:1px 4px;border-radius:4px;${lvStyle}">Lv.${lv}</span>
                            </span>
                            <span class="mcd-skill-cost" style="color:inherit;font-weight:900;">${costLabel}</span>
                        </span>
                    </button>
                `;
            }).join('');
            const ocCap = Math.max(0, Math.min(MCD_OC_DIAMOND_SLOTS, Math.floor(_mcdFinite(CONFIG?.skillSynergy?.overclock?.capByTier?.[skillTier], 0))));
            const ocFilled = Math.min(overclock.charges, MCD_OC_DIAMOND_SLOTS);
            const ocHtml = Array.from({ length: MCD_OC_DIAMOND_SLOTS }, (_, idx) =>
                `<span class="mcd-oc-gem${idx < ocFilled ? ' is-full' : ''}"></span>`
            ).join('');
            const ocHidden = skillTier < 1 || ocCap < 1;
            const showBurst = catalystEffective >= MCD_BURST_DISPLAY_MIN;
            // 可读文本 11px：窄列内用「✦×1.50 余2发」，完整语义走 title / aria-label / data-burst-text
            const burstVisibleText = `✦×${catalystEffective.toFixed(2)} 余${burst.shotsLeft}发`;
            const burstFullText = `共鸣爆发 ×${catalystEffective.toFixed(2)} · 余${burst.shotsLeft}发`;
            skillRowHtml = `
                <div class="mcd-row mcd-skill-row" data-skill-awakening="unlocked" style="grid-template-columns:${skillCols};">
                    <div class="mcd-sp-box" data-v154-sp-box="true" data-skill-tier="T${skillTier}">
                        <div class="mcd-sp-label" role="group" aria-label="技能点 ${sp}/${spCap}"><span class="mcd-sp-gems">${gemsHtml}</span><span class="mcd-sp-count">${sp}/${spCap}</span></div>
                        <div class="mcd-sp-meter">
                            <div class="mcd-oc-gems${ocHidden ? ' is-hidden' : ''}" data-oc-tier="T${skillTier}" title="超频 ${overclock.charges}/${ocCap}" aria-label="超频 ${overclock.charges}/${ocCap}">${ocHtml}</div>
                            <div class="mcd-sp-bar"><div class="mcd-sp-bar-fill" style="width:${chargePct}%;"></div></div>
                        </div>
                        <div class="mcd-burst-row" data-burst-active="${showBurst ? '1' : '0'}" data-burst-text="${burstFullText}" title="${burstFullText}" aria-label="${burstFullText}" aria-hidden="${showBurst ? 'false' : 'true'}">${burstVisibleText}</div>
                    </div>
                    ${skillBtnsHtml}
                    <button type="button" class="mcd-skill-info-btn" data-mcd-guide="true" style="background:#111827;color:#f8fafc;border:1.5px solid #94a3b8;" aria-label="技能解锁与升级指南">?</button>
                </div>
            `;
        }

        dock.innerHTML = `
            <div class="mcd-row mcd-mag-strip">
                ${magHtml}
                <button type="button" class="mcd-rune-pill" data-mcd-rune="true" style="background:#111827;color:#f8fafc;border:1.5px solid #94a3b8;" aria-label="打开符文炼金台">
                    <span>🔮</span>
                    <span>符文</span>
                </button>
            </div>
            ${skillRowHtml}
        `;

        dock.querySelectorAll('[data-mcd-info-idx]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const idx = Number(btn.dataset.mcdInfoIdx);
                if (Number.isInteger(idx) && queue[idx]) openBulletAnatomyModal(this, idx);
            });
        });
        dock.querySelectorAll('[data-mcd-ammo-idx]').forEach(el => {
            el.addEventListener('click', (e) => {
                if (e.target && e.target.closest && e.target.closest('[data-vbc-info-btn]')) return;
                e.stopPropagation();
                const idx = Number(el.dataset.mcdAmmoIdx);
                if (!Number.isInteger(idx) || !queue[idx]) return;
                if (idx === 0) openBulletAnatomyModal(this, 0);
                else this.ui_swapAmmoToChamber(idx);
            });
        });
        dock.querySelector('[data-mcd-rune]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            openCombatRunes(this);
        });
        dock.querySelector('[data-mcd-guide]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.ui_openMobileSkillGuide();
        });
        dock.querySelectorAll('[data-mcd-skill-id]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const sk = activeSkills.find(s => s && s.id === btn.dataset.mcdSkillId);
                if (sk) this.combat_activateSkill?.(sk);
            });
        });
    },

    /**
     * @method _mcdBuildSynergySectionHtml
     * @description [Ver 15.4] 技能抽屉里的「✦ 联动与超频」区块（05 §B.5）：
     *   - 联动阶位 T0–T3 / 超频枚数 / 当前词条变异 / 共鸣爆发窗口
     *   - 五层 CBL 分解直接读 `combat_getCompoundBreakdown()`（唯一 SSOT 查询口，只读不建状态）
     * @returns {string} 可直接插入 .msg-sheet 的 HTML
     */
    _mcdBuildSynergySectionHtml() {
        const tier = _mcdSkillTierOf(this);
        const cfg = CONFIG?.skillSynergy || {};
        const overclock = _mcdOverclockOf(this);
        const burst = _mcdBurstOf(this);
        const ocCap = Math.max(0, Math.min(MCD_OC_DIAMOND_SLOTS, Math.floor(_mcdFinite(cfg?.overclock?.capByTier?.[tier], 0))));
        const mutationCap = Math.max(0, Math.floor(_mcdFinite(cfg?.mutation?.maxByTier?.[tier], 0)));
        const burstBonus = _mcdFinite(cfg?.burst?.bonusByTier?.[tier], 0);
        const mutations = tier > 0 ? _mcdActiveMutations(this) : [];
        let breakdown = null;
        try {
            breakdown = typeof this.combat_getCompoundBreakdown === 'function'
                ? this.combat_getCompoundBreakdown()
                : null;
        } catch (_) {
            breakdown = null;
        }

        const filled = Math.min(overclock.charges, ocCap);
        const ocText = ocCap > 0
            ? `${'◆'.repeat(filled)}${'◇'.repeat(Math.max(0, ocCap - filled))} ${filled}/${ocCap}`
            : '未解锁（T0）';
        const tierHint = tier <= 0
            ? 'T0 · R1–R5 不启用'
            : `T${tier} · 变异 ${mutationCap} 条 · 爆发 +${burstBonus.toFixed(2)}`;
        const mutationText = mutations.length > 0
            ? mutations.slice(0, 4).map(m => `${MCD_RUNEWORD_LABELS[m.effectId] || m.effectId} Lv.${m.rwLv}`).join(' · ')
            : (tier > 0 ? '暂无匹配词条' : '未解锁（T0）');
        const burstText = burst.active
            ? `进行中 · 余 ${burst.shotsLeft} 发`
            : (tier >= 2 ? '可触发（连环引爆 / 反射蓄满）' : '未解锁（T2）');

        const cblCells = breakdown
            ? MCD_CBL_LAYER_ORDER.map(key => (
                `<span class="mcd-cbl-cell"><b>${MCD_CBL_LAYER_LABELS[key]}</b>${_mcdFinite(breakdown.layers?.[key], 1).toFixed(2)}</span>`
            )).join('')
            : '';
        const cblMeta = breakdown
            ? `合计 Π ${_mcdFinite(breakdown.product, 1).toFixed(2)} · R${Math.max(1, Math.floor(_mcdFinite(breakdown.depth, 1)))} · τ${Math.max(0, Math.floor(_mcdFinite(breakdown.tau, 0)))} · 敌血 ${Math.round(_mcdFinite(breakdown.hp, 0)).toLocaleString('en-US')}`
            : '进入战斗后显示五层实测值';

        return `<div class="alch-skill-section mcd-synergy-section" data-v154-synergy="true">
                <div class="alch-skill-section-head"><span>✦ 联动与超频</span><span class="alch-skill-section-hint">${tierHint}</span></div>
                <div class="mcd-synergy-card">
                    <div class="mcd-synergy-row"><span class="mcd-synergy-k">联动阶位</span><span class="mcd-synergy-v" data-v154-tier="T${tier}">T${tier}</span></div>
                    <div class="mcd-synergy-row"><span class="mcd-synergy-k">超频</span><span class="mcd-synergy-v">${ocText}</span></div>
                    <div class="mcd-synergy-row"><span class="mcd-synergy-k">词条变异</span><span class="mcd-synergy-v">${mutationText}</span></div>
                    <div class="mcd-synergy-row"><span class="mcd-synergy-k">共鸣爆发</span><span class="mcd-synergy-v">${burstText}</span></div>
                    <div class="mcd-synergy-divider"></div>
                    <div class="mcd-synergy-row"><span class="mcd-synergy-k">五层 CBL</span><span class="mcd-synergy-v is-muted">${cblMeta}</span></div>
                    <div class="mcd-cbl-grid">${cblCells || '<span class="mcd-cbl-cell is-empty">进入战斗后显示</span>'}</div>
                </div>
            </div>`;
    },

    /**
     * @method _mcdCombatOverlayBlocking
     * @description 当前是否被更高层弹层（暂停 / 技能抽屉 / 非战斗阶段页）遮住；格挡按钮据此隐藏。
     */
    _mcdCombatOverlayBlocking() {
        if (typeof document === 'undefined') return true;
        if (document.getElementById('mobile-skill-guide-overlay')) return true;
        const pause = document.getElementById('pause-overlay') || document.getElementById('phase-pause');
        if (pause && pause.getClientRects && pause.getClientRects().length > 0) return true;
        const activePhase = document.querySelector ? document.querySelector('.ui-overlay.active-phase') : null;
        if (activePhase && activePhase.id && activePhase.id !== 'phase-combat') return true;
        return false;
    },

    /**
     * @method _mcdOpenParryBubble
     * @description 点击格挡按钮 → Alch 信息气泡（自动格挡 + 晶石共鸣解释）。
     */
    _mcdOpenParryBubble(anchorEl) {
        const resonance = Math.max(0, Math.min(MCD_CRYSTAL_RING_MAX, Math.floor(_mcdFinite(this.crystalResonance, 0))));
        const silt = Math.max(0, Math.min(3, Math.floor(_mcdFinite(this.crystalSilt, 0))));
        const od = Math.max(1, 1 + 0.35 * resonance);
        return openInfoBubble(anchorEl, {
            title: '晶石格挡 · 共鸣环',
            badge: `共鸣 ${resonance}/12`,
            items: [
                { label: '自动格挡', value: '晶石弹进入格挡区（防线前 120px）自动反弹，不耗弹药。' },
                { label: '技能反射', value: '带「防御」词条的技能可主动架窗：每次反射 +3 共鸣、每回合 ≤2 次。' },
                { label: '共鸣', value: `当前 ${resonance} 点 → 共鸣层 ×${od.toFixed(2)}（每点 +0.35，每回合 ≤12）。` },
                { label: '晶淤', value: silt > 0 ? `${silt} 层：本回合子弹 ×${(1 - 0.12 * silt).toFixed(2)}，回合开始清空。` : '无。漏接晶石弹会积 1 层。' },
                { label: '环', value: '外环 12 段 = 当前共鸣点数；满 12 段时共鸣层达上限。' },
            ],
            entryId: 'truth_core_skill_charge',
            game: this,
        });
    },

    /**
     * @method ui_renderCrystalParryButton
     * @description [Ver 15.4] 常驻 64×64 格挡 / 12 段共鸣环按钮（05 §B.2）：
     *   - 几何 100% 取自 `getCombatPlayfieldMetrics(W,H).parryButtonRect`（零魔法坐标，禁写死 83/656）
     *   - R1–R5 / 无晶石语境 `display:none`；R8+ 或存在共鸣/晶弹/晶淤时出现
     *   - 12 段环、晶淤角标（1–3）只更新类名与文本，不重建 DOM（零跳变）
     *   - 点按弹 Alch 信息气泡解释「自动格挡 + 晶石共鸣」
     * @returns {boolean} 按钮当前是否可见
     */
    ui_renderCrystalParryButton() {
        if (typeof document === 'undefined') return false;
        const host = document.getElementById('game-container');
        if (!host || typeof host.appendChild !== 'function') return false;

        const W = Math.max(1, _mcdFinite(this.width, 390));
        const H = Math.max(1, _mcdFinite(this.height, 844));
        const metrics = getCombatPlayfieldMetrics(W, H);
        const src = metrics?.parryButtonRect || null;
        const box = {
            x: _mcdFinite(src?.x ?? src?.left, metrics.cannonRect.left - MCD_PARRY_FALLBACK_GAP - MCD_PARRY_FALLBACK_SIZE),
            y: _mcdFinite(src?.y ?? src?.top, metrics.cannonRect.top),
            w: Math.max(1, _mcdFinite(src?.w ?? src?.width, MCD_PARRY_FALLBACK_SIZE)),
            h: Math.max(1, _mcdFinite(src?.h ?? src?.height, MCD_PARRY_FALLBACK_SIZE)),
        };

        const round = _mcdRoundOf(this);
        const resonance = Math.max(0, Math.min(MCD_CRYSTAL_RING_MAX, Math.floor(_mcdFinite(this.crystalResonance, 0))));
        const silt = Math.max(0, Math.min(3, Math.floor(_mcdFinite(this.crystalSilt, 0))));
        const shots = Array.isArray(this.enemyProjectiles)
            ? this.enemyProjectiles.filter(s => s && s.state !== 'dead').length
            : 0;
        const crystalContext = resonance > 0 || shots > 0 || silt > 0;
        const blocked = typeof this._mcdCombatOverlayBlocking === 'function'
            ? this._mcdCombatOverlayBlocking()
            : false;
        const visible = this.phase === 'combat'
            && !blocked
            && round >= MCD_PARRY_MIN_ROUND
            && (round >= MCD_PARRY_FULL_ROUND || crystalContext);

        let btn = document.getElementById('mcd-crystal-parry-btn');
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'mcd-crystal-parry-btn';
            btn.type = 'button';
            btn.className = 'mcd-parry-btn';
            btn.setAttribute('data-v154-parry', 'true');
            btn.innerHTML = `<span class="mcd-parry-ring" aria-hidden="true">${_mcdCrystalRingHtml()}</span>`
                + '<span class="mcd-parry-core"><b>0</b><span>格挡</span></span>'
                + '<span class="mcd-parry-silt is-hidden" aria-hidden="true"></span>';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const owner = btn.__mcdGameOwner || null;
                if (owner && typeof owner._mcdOpenParryBubble === 'function') owner._mcdOpenParryBubble(btn);
            });
            host.appendChild(btn);
        }
        btn.__mcdGameOwner = this;

        const stageW = Math.max(1, _mcdFinite(host.clientWidth, W));
        const stageH = Math.max(1, _mcdFinite(host.clientHeight, H));
        const sx = stageW / W;
        const sy = stageH / H;

        btn.style.left = `${Math.round(box.x * sx)}px`;
        btn.style.top = `${Math.round(box.y * sy)}px`;
        btn.style.width = `${Math.round(box.w * sx)}px`;
        btn.style.height = `${Math.round(box.h * sy)}px`;
        btn.style.display = visible ? 'flex' : 'none';
        btn.dataset.crystalResonance = String(resonance);
        btn.dataset.crystalSilt = String(silt);
        btn.dataset.round = String(round);
        btn.classList.toggle('is-armed', resonance >= MCD_CRYSTAL_RING_MAX);
        btn.classList.toggle('is-alert', silt > 0);
        btn.setAttribute('aria-label', `晶石格挡，共鸣 ${resonance}/${MCD_CRYSTAL_RING_MAX}${silt > 0 ? `，晶淤 ${silt} 层` : ''}，点按查看机制`);

        const segs = btn.querySelectorAll('.mcd-parry-seg');
        segs.forEach((seg, i) => seg.classList.toggle('is-lit', i < resonance));
        const core = btn.querySelector('.mcd-parry-core b');
        if (core) core.textContent = String(resonance);
        const badge = btn.querySelector('.mcd-parry-silt');
        if (badge) {
            badge.textContent = silt > 0 ? String(silt) : '';
            badge.classList.toggle('is-hidden', silt <= 0);
        }
        return visible;
    },

    /**
     * @method ui_v154DisclosureTick
     * @description [Ver 15.4] 一次性里程碑提示（T1–T3 联动阶位 / 机构上盘 / 活体晶石）。
     *   - 按「回合 + 阶位 + 晶弹/晶淤 + 机构 + 活体晶石」缓存 key，同一状态只评估一次
     *   - 每条 key 由 progressive_disclosure 全局去重（localStorage），教程局静默
     * @returns {boolean} 本次是否弹出了新提示
     */
    ui_v154DisclosureTick() {
        if (typeof document === 'undefined') return false;
        const round = _mcdRoundOf(this);
        const tier = _mcdSkillTierOf(this);
        const silt = Math.max(0, Math.floor(_mcdFinite(this.crystalSilt, 0)));
        const shots = Array.isArray(this.enemyProjectiles)
            ? this.enemyProjectiles.filter(s => s && s.state !== 'dead').length
            : 0;
        const mech = _mcdHasPinballMechanism(this);
        const living = _mcdHasLivingCrystalEnemy(this);
        const key = `${round}|${tier}|${shots > 0 ? 1 : 0}|${silt}|${mech ? 1 : 0}|${living ? 1 : 0}`;
        if (this._mcdTipTickKey === key) return false;
        this._mcdTipTickKey = key;

        let fired = false;
        if (tier >= 1) fired = triggerSkillSynergyTierTip(this, tier) || fired;
        if (mech) fired = triggerPinballMechUnlockTip(this) || fired;
        if (living || shots > 0) fired = triggerCrystalEnemyFirstTip(this) || fired;
        return fired;
    },

    /**
     * @method _hud_stopMarbleDockAnim
     * @description 停止战斗底部 3 槽实时弹珠动画循环，避免离战后空转消耗。
     */
    _hud_stopMarbleDockAnim() {
        if (this._cmdRafId && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this._cmdRafId);
        }
        this._cmdRafId = null;
    },

    /**
     * @method hud_renderAmmoQueue
     * @description [Ver 15.1] 战斗底部沉浸式黄铜机械「2 候补换弹机构」(#combat-marble-dock)：
     *   - Slot 0 主膛弹实体嵌在上方炮台琉璃炮膛内，底部不再重复摆 3 格平卡
     *   - 底部机械底盘由左「符文」黄铜拉杆 + 候补槽 1 (`ammoQueue[1]`) + 中央联动齿轮与主膛 LCD 联锁窗 + 候补槽 2 (`ammoQueue[2]`) 组成
     *   - 每颗候补弹下方嵌入复古 7 段液晶连射计数器（`.cmd-lcd-counter` 显示 `01`/`03`/`05` + `连`）+ 至多 3 个纯 ICON 指示灯（零文字堆砌）
     *   - 轻点候补槽（<360ms）触发 260ms 机械滑轨/齿轮切换动画（`.is-mech-swapping` + 齿轮旋动 120°）；长按 >=360ms 或右键开详情绝不误换
     */
    hud_renderAmmoQueue() {
        if (typeof document === 'undefined') return false;
        const phaseCombat = document.getElementById('phase-combat');
        let dock = document.getElementById('combat-marble-dock');

        if (this.phase !== 'combat') {
            this._hud_stopMarbleDockAnim();
            if (dock) {
                dock.classList.remove('is-active', 'is-mech-swapping', 'is-swap-left', 'is-swap-right');
                dock.setAttribute('aria-hidden', 'true');
            }
            this._cmdLastSig = '';
            return false;
        }
        if (!phaseCombat) return false;

        _ensureMechDockFallbackStyle();
        _ensureChamberHotspotLongPress(this);

        if (!dock) {
            dock = document.createElement('div');
            dock.id = 'combat-marble-dock';
            dock.className = 'cmd-dock cmd-mech-dock';
            dock.setAttribute('role', 'region');
            dock.setAttribute('aria-label', '机械供弹弹匣');
            const stopBleed = (e) => { e.stopPropagation(); };
            ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
                dock.addEventListener(evt, stopBleed, { passive: true });
            });
            const legacyDock = document.getElementById('combat-bottom-dock');
            if (legacyDock && legacyDock.parentNode === phaseCombat) {
                phaseCombat.insertBefore(dock, legacyDock);
            } else {
                phaseCombat.appendChild(dock);
            }
        } else {
            dock.classList.add('cmd-mech-dock');
        }

        dock.classList.add('is-active');
        dock.setAttribute('aria-hidden', 'false');

        const queue = Array.isArray(this.ammoQueue) ? this.ammoQueue : [];
        const isBusy = Boolean(
            this.isEnemyTurn
            || this.isChargingShot
            || this._continuousLaserFiring
            || (Array.isArray(this.projectiles) && this.projectiles.length > 0)
            || (Array.isArray(this.burstQueue) && this.burstQueue.length > 0)
        );
        dock.classList.toggle('is-busy', isBusy);

        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const swapElapsed = this._lastAmmoSwapTime ? (nowMs - this._lastAmmoSwapTime) : Infinity;
        const justSwapped = Boolean(
            (this._mechSwapAnim && this._mechSwapAnim.active)
            || (Number.isFinite(swapElapsed) && swapElapsed >= 0 && swapElapsed < MECH_SWAP_DURATION_MS + 40)
        );
        const swapSlot = this._mechSwapAnim?.fromSlot || this._lastAmmoSwapSlot || 0;
        const sig = _buildCombatDockQueueSignature(queue);

        const clearSwapClasses = () => {
            dock.classList.remove('is-mech-swapping', 'is-swap-left', 'is-swap-right');
            dock.querySelectorAll?.('.is-mech-swapping, .is-just-swapped, .is-lcd-flash').forEach(el => {
                el.classList.remove('is-mech-swapping', 'is-just-swapped', 'is-lcd-flash');
            });
        };

        const buildReserveSlot = (idx, canvasBindings, extraCount) => {
            const recipe = queue[idx] || null;
            const railSide = idx === 1 ? 'left' : 'right';
            const slotEl = document.createElement('div');
            slotEl.dataset.cmdSlot = String(idx);
            slotEl.dataset.reserveRail = railSide;

            if (!recipe) {
                slotEl.className = 'cmd-slot cmd-reserve-slot is-reserve is-empty';
                slotEl.setAttribute('aria-disabled', 'true');
                slotEl.setAttribute('aria-label', `候补弹槽 ${idx} 待装填`);
                slotEl.innerHTML = `
                    <div class="cmd-card-rail-track">
                        <span class="cmd-rail-guide is-${railSide}" aria-hidden="true">▲</span>
                        <div class="cmd-rail-groove" aria-hidden="true"></div>
                        <div class="cmd-orb-stage"><div class="cmd-empty-well" aria-hidden="true"></div></div>
                    </div>
                    <div class="cmd-slot-telemetry">
                        <div class="cmd-lcd-counter is-empty" data-shot-count="0" aria-label="空槽">
                            <span class="cmd-lcd-digits">--</span>
                        </div>
                    </div>
                `;
                return slotEl;
            }

            const profile = getAmmoReadabilityProfile(recipe);
            const comp = extractCompositeProfile(recipe);
            const allChips = buildCompactBulletAttrChips(recipe, { maxChips: 4 });
            // 极简纯 ICON 指示灯（最多 3 个，剔除已在 LCD 展示的连射与 +more 文字）
            const iconLeds = allChips.filter(c => c && !c.isMore && c.key !== 'multicast').slice(0, 3);
            const auraHex = _resolveMarbleAuraColor(comp);
            const shotCount = computeCannonLcdShotCount(recipe);
            const shotLabel = shotCount > 1 ? `连射 ${shotCount} 发` : '单发';
            const lcdDigits = shotCount < 10 ? `0${shotCount}` : String(shotCount);
            const isSwappedSlot = justSwapped && idx === swapSlot;

            slotEl.setAttribute('role', 'button');
            slotEl.setAttribute('tabindex', '0');
            slotEl.dataset.marbleTier = resolveMarbleTier(recipe);
            slotEl.dataset.shotCount = String(shotCount);
            slotEl.className = `cmd-slot cmd-reserve-slot is-reserve${comp.maxRefineRank > 0 ? ' is-refined' : ''}${isSwappedSlot ? ' is-mech-swapping is-just-swapped' : ''}`;
            slotEl.style.setProperty?.('--cmd-aura', auraHex);
            slotEl.setAttribute('aria-pressed', 'false');
            slotEl.setAttribute(
                'aria-label',
                `候补弹槽 ${idx}，轻点机械换入主膛：${profile.shapeLabel || '弹珠'}，基础伤害 ${profile.damage}，${shotLabel}，长按或右键查看完整详情`
            );
            slotEl.title = `${profile.shapeLabel || '弹珠'} · 伤${profile.damage} · ${shotLabel}（轻点换弹 · 长按/右键查详情）`;

            const holdBar = document.createElement('span');
            holdBar.className = 'cmd-hold-bar';
            holdBar.setAttribute('aria-hidden', 'true');

            const railGuide = document.createElement('span');
            railGuide.className = `cmd-rail-guide is-${railSide}`;
            railGuide.setAttribute('aria-hidden', 'true');
            railGuide.textContent = '▲';

            const stage = document.createElement('div');
            stage.className = 'cmd-orb-stage';
            const canvas = document.createElement('canvas');
            canvas.className = 'cmd-marble-canvas';
            canvas.dataset.cmdCanvas = String(idx);
            canvas.width = COMBAT_DOCK_CANVAS_RES;
            canvas.height = COMBAT_DOCK_CANVAS_RES;
            stage.appendChild(canvas);

            const telemetry = document.createElement('div');
            telemetry.className = 'cmd-slot-telemetry';

            const lcd = document.createElement('div');
            lcd.className = `cmd-lcd-counter${shotCount >= 2 ? ' is-multi' : ''}${isSwappedSlot ? ' is-lcd-flash' : ''}`;
            lcd.dataset.shotCount = String(shotCount);
            lcd.setAttribute('aria-label', shotLabel);
            const digitsEl = document.createElement('span');
            digitsEl.className = 'cmd-lcd-digits';
            digitsEl.textContent = lcdDigits;
            const unitEl = document.createElement('span');
            unitEl.className = 'cmd-lcd-unit';
            unitEl.textContent = shotCount > 1 ? '连' : '发';
            lcd.append(digitsEl, unitEl);
            telemetry.appendChild(lcd);

            if (iconLeds.length > 0) {
                const leds = document.createElement('div');
                leds.className = 'cmd-attr-leds';
                leds.setAttribute('aria-hidden', 'true');
                iconLeds.forEach(chip => {
                    const led = document.createElement('span');
                    led.className = `cmd-attr-led${chip.isRefine ? ' is-refine' : ''}`;
                    led.dataset.attrKey = chip.key;
                    led.title = chip.name;
                    led.style.setProperty?.('--led-color', chip.dotColor || chip.color || '#cbd5e1');
                    if (chip.iconSrc) {
                        const ico = document.createElement('img');
                        ico.src = chip.iconSrc;
                        ico.alt = '';
                        ico.className = 'cmd-attr-led-icon';
                        ico.draggable = false;
                        led.appendChild(ico);
                    } else {
                        const dot = document.createElement('i');
                        dot.className = 'cmd-attr-led-dot';
                        dot.setAttribute('aria-hidden', 'true');
                        led.appendChild(dot);
                    }
                    leds.appendChild(led);
                });
                telemetry.appendChild(leds);
            }

            const railTrack = document.createElement('div');
            railTrack.className = 'cmd-card-rail-track';
            const railGroove = document.createElement('div');
            railGroove.className = 'cmd-rail-groove';
            railGroove.setAttribute('aria-hidden', 'true');
            railTrack.append(railGuide, railGroove, stage);

            slotEl.append(holdBar);
            if (idx === 2 && extraCount > 0) {
                const extraBadge = document.createElement('span');
                extraBadge.className = 'cmd-slot-extra';
                extraBadge.textContent = `+${extraCount}`;
                extraBadge.title = `队列中共有 ${queue.length} 颗弹珠`;
                slotEl.appendChild(extraBadge);
            }
            slotEl.append(railTrack, telemetry);
            _bindCombatMarbleSlotGestures(this, slotEl, idx);
            canvasBindings.push({ idx, recipe, canvas });
            return slotEl;
        };

        if (this._cmdLastSig !== sig || !dock.querySelector?.('.cmd-mech-carriage')) {
            this._cmdLastSig = sig;
            dock.innerHTML = '';

            const inner = document.createElement('div');
            inner.className = 'cmd-dock-inner cmd-mech-chassis';

            // 左侧：紧凑竖排黄铜机械「符文」拉杆按钮
            const runeRail = document.createElement('div');
            runeRail.setAttribute('role', 'button');
            runeRail.setAttribute('tabindex', '0');
            runeRail.className = 'cmd-rune-rail';
            runeRail.dataset.cmdRune = 'true';
            runeRail.setAttribute('aria-label', '打开炼金台配置符文');
            runeRail.title = '配置符文';
            runeRail.innerHTML = `${renderGameIcon('ui:rune', { size: 14 })}<span class="cmd-rune-rail-txt"><span>符</span><span>文</span></span>`;
            runeRail.addEventListener('click', (e) => {
                e.stopPropagation();
                openCombatRunes(this, e);
            });
            runeRail.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    openCombatRunes(this, e);
                }
            });
            inner.appendChild(runeRail);

            // 中央：双轨黄铜机械供弹座（仅放候补槽 1 + 中央啮合齿轮/主膛 LCD 联锁窗 + 候补槽 2）
            const grid = document.createElement('div');
            grid.className = 'cmd-slots-grid cmd-mech-carriage';
            const canvasBindings = [];
            const extraCount = Math.max(0, queue.length - COMBAT_DOCK_SLOT_COUNT);

            // 1) 左侧候补槽 1 (ammoQueue[1])
            grid.appendChild(buildReserveSlot(COMBAT_DOCK_RESERVE_INDICES[0], canvasBindings, extraCount));

            // 2) 中央完全透明透底热区 (.cmd-breech-hit)：无背景块、无文字遮挡、无重复齿轮，让 Canvas 机械炮台 100% 显露
            const chamberRecipe = queue[0] || null;
            const chamberShots = computeCannonLcdShotCount(chamberRecipe);
            const chamberProfile = chamberRecipe && getAmmoReadabilityProfile(chamberRecipe);
            const chamberLabel = chamberProfile
                ? `主膛当前弹珠详情，${chamberProfile.shapeLabel}，基础伤害 ${chamberProfile.damage}，${chamberShots > 1 ? `连射 ${chamberShots} 发` : '单发'}`
                : '主膛当前无弹珠';
            const breechHit = document.createElement('button');
            breechHit.type = 'button';
            breechHit.className = `cmd-breech-btn cmd-breech-hit${justSwapped ? ' is-mech-swapping' : ''}${chamberRecipe ? '' : ' is-empty'}`;
            breechHit.dataset.cmdBreechInspect = '0';
            breechHit.dataset.shotCount = String(chamberShots);
            breechHit.setAttribute(
                'aria-label',
                chamberRecipe ? chamberLabel + '，点击或长按查看完整详情' : chamberLabel
            );
            breechHit.title = breechHit.getAttribute('aria-label');
            if (chamberRecipe) {
                _bindCombatMarbleSlotGestures(this, breechHit, 0);
            } else {
                breechHit.disabled = true;
                breechHit.setAttribute('aria-disabled', 'true');
            }
            grid.appendChild(breechHit);

            // 3) 右侧候补槽 2 (ammoQueue[2])
            grid.appendChild(buildReserveSlot(COMBAT_DOCK_RESERVE_INDICES[1], canvasBindings, extraCount));

            inner.appendChild(grid);
            dock.appendChild(inner);
            this._cmdCanvasBindings = canvasBindings;

            // 立即绘制首帧，确保首屏无空白闪烁
            const initTime = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
            for (const item of canvasBindings) {
                const ctx = item.canvas.getContext?.('2d');
                if (ctx) _drawCombatDockMarbleFrame(ctx, item.recipe, COMBAT_DOCK_CANVAS_RES, initTime, item.idx);
            }

            if (justSwapped) {
                dock.classList.add('is-mech-swapping', swapSlot === 1 ? 'is-swap-left' : 'is-swap-right');
                if (this._cmdSwapPulseTimer) clearTimeout(this._cmdSwapPulseTimer);
                this._cmdSwapPulseTimer = setTimeout(clearSwapClasses, MECH_SWAP_DURATION_MS + 20);
                this._cmdSwapPulseTimer?.unref?.();
            }
        } else {
            if (Array.isArray(this._cmdCanvasBindings)) {
                for (const item of this._cmdCanvasBindings) {
                    if (queue[item.idx]) item.recipe = queue[item.idx];
                }
            }
            if (justSwapped) {
                clearSwapClasses();
                dock.classList.add('is-mech-swapping', swapSlot === 1 ? 'is-swap-left' : 'is-swap-right');
                dock.querySelectorAll?.('.cmd-reserve-slot').forEach(el => {
                    const sIdx = Number(el.dataset.cmdSlot);
                    if (sIdx === swapSlot) {
                        void el.offsetWidth;
                        el.classList.add('is-mech-swapping', 'is-just-swapped');
                        el.querySelector?.('.cmd-lcd-counter')?.classList.add('is-lcd-flash');
                    }
                });
                dock.querySelector?.('.cmd-breech-hit')?.classList.add('is-mech-swapping');
                if (this._cmdSwapPulseTimer) clearTimeout(this._cmdSwapPulseTimer);
                this._cmdSwapPulseTimer = setTimeout(clearSwapClasses, MECH_SWAP_DURATION_MS + 20);
            }
        }

        // 启动轻量 30fps 实时特效渲染循环（尊重 prefers-reduced-motion）
        const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const bindings = Array.isArray(this._cmdCanvasBindings) ? this._cmdCanvasBindings : [];
        if (bindings.length === 0 || reducedMotion || typeof requestAnimationFrame !== 'function') {
            this._hud_stopMarbleDockAnim();
            return true;
        }
        if (!this._cmdRafId) {
            let lastDraw = 0;
            const tick = (ts) => {
                if (this.phase !== 'combat' || !dock.isConnected || !dock.classList.contains('is-active')) {
                    this._cmdRafId = null;
                    return;
                }
                if (!lastDraw || (ts - lastDraw) >= 32) {
                    lastDraw = ts;
                    const tSec = ts / 1000;
                    const liveBindings = Array.isArray(this._cmdCanvasBindings) ? this._cmdCanvasBindings : [];
                    for (const item of liveBindings) {
                        if (!item.canvas?.isConnected) continue;
                        const ctx = item.canvas.getContext?.('2d');
                        if (ctx) _drawCombatDockMarbleFrame(ctx, item.recipe, COMBAT_DOCK_CANVAS_RES, tSec, item.idx);
                    }
                }
                this._cmdRafId = requestAnimationFrame(tick);
            };
            this._cmdRafId = requestAnimationFrame(tick);
        }
        return true;
    },

    /**
     * @method ui_updateChapterIntel
     * @description [v10.2] 首领与回合情报已直接内嵌原生像素顶栏（drawTopBar），此处保持隐藏避免压住首行敌人。
     */
    ui_updateChapterIntel() {
        if (this.phase === 'meta') syncMetaShopShortcut(this);
        syncCampaignMapShortcuts(this);
        this.ui_renderMobileCombatDock();
        const el = document.getElementById('mobile-chapter-intel');
        if (el) el.style.display = 'none';
    },

    ui_updateAmmoUI() {
        this.ui_updateChapterIntel();
        const currentContainer = document.getElementById('current-ammo-render');
        const nextContainer = document.getElementById('next-ammo-render');
        const statsContainer = document.getElementById('current-bullet-stats');
        
        if (!currentContainer || !nextContainer) return;

        // 清空当前内容
        currentContainer.innerHTML = '';
        nextContainer.innerHTML = '';

        // 1. 渲染当前弹药 (Queue[0]) — [Ver 13.2] 统一复合弹体成像 + 灰描边水平星条面板 + 点击查看详细属性
        if (this.ammoQueue.length > 0) {  // [Mixin 正常用法：读取 Game 实例状态]
            const currentRecipe = this.ammoQueue[0];  // [Mixin 正常用法：读取 Game 实例状态]
            const currentProfile = getAmmoReadabilityProfile(currentRecipe);
            const starProfile = computeBulletStarProfile(currentRecipe, { round: this.round });
            this.ui_renderAmmoIcon(currentContainer, currentRecipe, true);

            if (statsContainer) {
                const specsHtml = starProfile.specials.slice(0, 3).map(s => (
                    s.isRefine
                        ? `<span class="vbc-special-tag vbc-refine-chip is-rank-${s.rank}" style="color:${s.color};">${s.icon}${s.label}</span>`
                        : `<span class="vbc-special-tag" style="color:${s.color};background:${s.bg};border-color:${s.border};">${s.icon}${s.label}</span>`
                )).join('');
                statsContainer.innerHTML = `
                    <div class="combat-star-hud-card" role="button" tabindex="0" title="点击查看当前子弹详细属性" style="display:flex;flex-direction:column;gap:2px;cursor:pointer;min-width:112px;padding:3px 6px;border-radius:7px;background:rgba(10,16,29,0.92);border:1px solid rgba(148,163,184,0.35);">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
                            <span style="font-size:12px;font-weight:700;color:var(--ea-text-primary);">主膛 · ${currentProfile.shapeLabel || '基础弹'} · 伤${currentProfile.damage}${currentProfile.effectiveMulticast > 0 ? ` ×${currentProfile.multicastCount}` : ''}</span>
                            <span style="font-size:10px;font-weight:900;color:#f8fafc;background:#1e293b;border:1px solid #94a3b8;border-radius:4px;padding:0 4px;">详</span>
                        </div>
                        ${specsHtml ? `<div class="vbc-specials-row">${specsHtml}</div>` : ''}
                        <div class="vbc-star-matrix">${starProfile.dimensions.map(d => renderStarRowHtml(d, { compact: true })).join('')}</div>
                    </div>
                `;
                statsContainer.onclick = (e) => {
                    e.stopPropagation();
                    openBulletAnatomyModal(this, 0);
                };
            }

            // 移除发射动画类（如果是重新渲染）
            currentContainer.classList.remove('shoot-anim');
            currentContainer.style.cursor = 'pointer';
            currentContainer.onclick = (e) => {
                e.stopPropagation();
                openBulletAnatomyModal(this, 0);
            };
        } else {
            currentContainer.innerHTML = '<span class="text-slate-600 text-xs">空</span>';
            if (statsContainer) {
                statsContainer.innerHTML = '<span class="text-slate-600">-- 弹药耗尽 --</span>';
                statsContainer.onclick = null;
            }
        }

        // 2. 渲染下一发弹药 (Queue[1])
        if (this.ammoQueue.length > 1) {  // [Mixin 正常用法：读取 Game 实例状态]
            const nextRecipe = this.ammoQueue[1];  // [Mixin 正常用法：读取 Game 实例状态]
            this.ui_renderAmmoIcon(nextContainer, nextRecipe, false);
            nextContainer.title = `${getAmmoReadabilityProfile(nextRecipe).summary}（点击查看详情）`;
            nextContainer.style.cursor = 'pointer';
            nextContainer.onclick = (e) => {
                e.stopPropagation();
                openBulletAnatomyModal(this, 1);
            };
        } else {
            nextContainer.innerHTML = '<span class="text-slate-700 text-xs">--</span>';
            nextContainer.removeAttribute('title');
            nextContainer.onclick = null;
        }
    },


/**
     * 辅助方法：在UI中绘制一个纯CSS的子弹图标
     */
    ui_renderAmmoIcon(container, recipe, isCurrent) {
        const size = isCurrent ? 48 : 38;
        const div = document.createElement('div');
        const profile = getAmmoReadabilityProfile(recipe);
        container.title = profile.summary;

        // [Ver 13.2] 统一使用复合分层弹体成像（与战斗飞行/卡片 100% 一致，绝不错配旧位图）
        const compositeUrl = getAmmoTokenDataUrl(recipe, size);
        const iconSrc = compositeUrl || getAmmoIconSrc(recipe);
        const recipeType = recipe.type || recipe._marbleType;
        if (iconSrc) {
            div.style.width = `${size}px`;
            div.style.height = `${size}px`;
            div.style.backgroundImage = `url('${iconSrc}')`;
            div.style.backgroundSize = 'contain';
            div.style.backgroundRepeat = 'no-repeat';
            div.style.backgroundPosition = 'center';
            div.style.position = 'relative';
        } else {
            // Fallback：同源语义色盘（消费 L0 SEMANTIC_ATTR_COLORS，消灭历史错色回退）
            div.style.width = `${size}px`;
            div.style.height = `${size}px`;
            div.style.borderRadius = '50%';
            let bg = SEMANTIC_ATTR_COLORS.white.main;
            let shadow = 'none';
            if (recipe.isLaser) {
                bg = '#ffffff';
                const glowSize = 10 + (recipe.laser || 0) * 2;
                shadow = `0 0 ${glowSize}px ${SEMANTIC_ATTR_COLORS.laser.main}, inset 0 0 5px ${SEMANTIC_ATTR_COLORS.laser.main}`;
            } else if (recipe.explosive) { bg = SEMANTIC_ATTR_COLORS.explosive.main; shadow = `0 0 10px ${SEMANTIC_ATTR_COLORS.explosive.main}`; }
            else if (recipe.pyro)       { bg = SEMANTIC_ATTR_COLORS.pyro.main; shadow = `0 0 8px ${SEMANTIC_ATTR_COLORS.pyro.main}`; }
            else if (recipe.cryo)       { bg = SEMANTIC_ATTR_COLORS.cryo.main; shadow = `0 0 8px ${SEMANTIC_ATTR_COLORS.cryo.main}`; }
            else if (recipe.lightning)  { bg = SEMANTIC_ATTR_COLORS.lightning.main; shadow = `0 0 8px ${SEMANTIC_ATTR_COLORS.lightning.main}`; }
            else if (recipe.pierce)     { bg = SEMANTIC_ATTR_COLORS.pierce.main; }
            else if (recipe.bounce)     { bg = SEMANTIC_ATTR_COLORS.bounce.main; }
            else if (recipe.venom || recipeType === 'venom') { bg = SEMANTIC_ATTR_COLORS.venom.main; shadow = `0 0 8px ${SEMANTIC_ATTR_COLORS.venom.main}`; }
            else if (recipe.overcharge || recipeType === 'overcharge') { bg = SEMANTIC_ATTR_COLORS.overcharge.main; shadow = `0 0 8px ${SEMANTIC_ATTR_COLORS.overcharge.main}`; }
            else if (recipe.echo || recipeType === 'echo') { bg = SEMANTIC_ATTR_COLORS.echo.main; shadow = `0 0 8px ${SEMANTIC_ATTR_COLORS.echo.main}`; }
            div.style.background = bg;
            div.style.boxShadow = shadow;
            div.style.position = 'relative';
            if (recipe.isLaser)  div.style.border = '2px solid #fff';
            if (recipe.scatter)  div.style.border = `2px solid ${SEMANTIC_ATTR_COLORS.scatter.main}`;
            if (recipe.venom || recipeType === 'venom') div.style.border = `2px solid ${SEMANTIC_ATTR_COLORS.venom.main}`;
            if (recipe.overcharge || recipeType === 'overcharge') div.style.border = `2px solid ${SEMANTIC_ATTR_COLORS.overcharge.main}`;
            if (recipe.echo || recipeType === 'echo') div.style.border = `2px solid ${SEMANTIC_ATTR_COLORS.echo.main}`;
        }

        // multicast 角标（位图/fallback 均保留）
        if (profile.effectiveMulticast > 0) {
            const badge = document.createElement('div');
            badge.innerText = `x${profile.multicastCount}`;
            badge.className = 'absolute -top-2 -right-2 text-[10px] bg-orange-500 text-white rounded-full px-1 font-bold leading-tight';
            container.appendChild(badge);
        }

        container.appendChild(div);
    },

    /**
     * @method hud_initEventListeners
     * @description [Task 3.2] 注册 EventBus 监听器，响应业务层发出的 UI 更新事件。
     *   在游戏初始化时调用（sys_initGame 或 sys_resetGame 中）。
     */
      hud_initEventListeners() {
        const modeButton = document.getElementById('mode-btn-campaign');
        if (modeButton && typeof MutationObserver !== 'undefined') {
            // 菜单内切模式不切 phase；游戏和按钮操作都通过 aria-pressed 同步。
            new MutationObserver(() => syncMetaShopShortcut(this))
                .observe(modeButton, { attributes: true, attributeFilter: ['aria-pressed'] });
        }
        // @section:hud_multicast_listeners - 连射倍率显示与飞行特效事件监听器
        // ── 连射倍率显示 ────────────────────────────────────────────
        eventBus.on(EVENT_TYPES.UI_MULTICAST_UPDATE, ({ total, bonusAmount }) => {
            if (typeof this._hud_renderSessionChargeStack === 'function') {
                this._hud_renderSessionChargeStack();
            }
            const ui = document.getElementById('multicast-ui');
            const num = document.getElementById('multicast-num');
            if (ui && num) {
                ui.classList.add('multicast-visible');
                num.innerText = `x${total}`;
                if (bonusAmount > 0) {
                    ui.classList.remove('multicast-pop');
                    void ui.offsetWidth;
                    ui.classList.add('multicast-pop');
                    num.classList.add('multicast-flash');
                    setTimeout(() => num.classList.remove('multicast-flash'), 300);
                }
            }
        });

        // ── 倍率转移飞行特效 ──────────────────────────────────────────
        eventBus.on(EVENT_TYPES.UI_MULTICAST_TRANSFER, ({ multicastValue, activeMarbleIndex }) => {
            // 工坊自带分弹珠的连射读数，旧研磨台才需要飞向配方卡的倍率标记。
            if (this.workshopState?.active) return;
            const startEl = document.querySelector(`.gathering-ammo-panel[data-marble-index="${activeMarbleIndex}"] .gathering-ammo-multicast`)
                || document.querySelector(`.session-charge-row[data-marble-index="${activeMarbleIndex}"] .session-charge-multicast`)
                || document.getElementById('multicast-ui');
            const targetEl = document.querySelector(`#gathering-hud-mount .recipe-card:nth-child(${activeMarbleIndex + 1})`);
            if (!startEl || !targetEl) return;
            const startRect = startEl.getBoundingClientRect();
            const targetRect = targetEl.getBoundingClientRect();
            const flyer = document.createElement('div');
            flyer.className = 'flying-badge';
            flyer.innerText = `x${multicastValue}`;
            const startX = startRect.left + startRect.width / 2 - 20;
            const startY = startRect.top + startRect.height / 2 - 20;
            flyer.style.left = `${startX}px`;
            flyer.style.top = `${startY}px`;
            flyer.style.transform = 'scale(1.2)';
            document.body.appendChild(flyer);
            requestAnimationFrame(() => {
                const targetX = targetRect.left + targetRect.width / 2 - 20;
                const targetY = targetRect.top + targetRect.height / 2 - 20;
                flyer.style.left = `${targetX}px`;
                flyer.style.top = `${targetY}px`;
                flyer.classList.add('arrived');
            });
            setTimeout(() => {
                flyer.remove();
                targetEl.style.transition = 'none';
                targetEl.style.filter = 'brightness(2) drop-shadow(0 0 10px orange)';
                targetEl.style.transform = 'scale(1.1)';
                setTimeout(() => {
                    targetEl.style.transition = 'all 0.3s';
                    targetEl.style.filter = 'none';
                    targetEl.style.transform = 'scale(1)';
                }, 100);
            }, 600);
        });

        // ── 命中进度条 ────────────────────────────────────────────────
        eventBus.on(EVENT_TYPES.UI_HIT_PROGRESS, ({ val, target }) => {
            const renderedStack = typeof this._hud_renderSessionChargeStack === 'function'
                ? this._hud_renderSessionChargeStack()
                : false;
            if (renderedStack) return;
            const hitText = document.getElementById('hit-text');
            if (hitText) hitText.innerText = `${val}/${target}`;
            const pct = target > 0 ? Math.min(100, (val / target) * 100) : 0;
            const bar = document.getElementById('hit-bar');
            if (bar) {
                bar.style.width = `${pct}%`;
                if (pct >= 99) {
                    bar.classList.add('bar-full');
                } else {
                    bar.classList.remove('bar-full');
                }
            }
        });

        // @section:hud_ammo_listeners - 弹药发射动画与命中进度条事件监听器
        eventBus.on(EVENT_TYPES.UI_AMMO_DIAGNOSTIC, showAmmoErrorDialog);
        // ── 弹药发射动画 ────────────────────────────────────────────
        eventBus.on(EVENT_TYPES.UI_AMMO_FIRED, () => {
            if (typeof this.hud_renderAmmoQueue === 'function') {
                this.hud_renderAmmoQueue();
            }
            const currentSlot = document.getElementById('current-ammo-render');
            if (currentSlot) {
                currentSlot.classList.add('shoot-anim');
                setTimeout(() => {
                    this.ui_updateAmmoUI();
                    const newCurrent = document.getElementById('current-ammo-render');
                    if (newCurrent) {
                        newCurrent.classList.add('slide-in-anim');
                        setTimeout(() => newCurrent.classList.remove('slide-in-anim'), 400);
                    }
                }, 150);
            } else {
                this.ui_updateAmmoUI();
            }
        });

        // @section:hud_rune_charge_listeners - 技能充能初始化/升级/进度更新事件监听器
        // ── 技能充能 UI 初始化 ──────────────────────────────────────────
        eventBus.on(EVENT_TYPES.UI_SKILL_CHARGE_INIT, ({ actualValue = 0, tempValue = 0, totalValue } = {}) => {
            // 持久条跨回合保留：回合开始时按当前持久条数值渲染，而非强制清零。
            const actual = Math.max(0, Math.min(1, actualValue));
            const total = Math.max(0, Math.min(1, totalValue ?? (actual + tempValue)));
            const temporary = Math.max(0, Math.min(1 - actual, total - actual));
            const meter = document.getElementById('combat-rune-charge-ui');
            if (meter) {
                meter.classList.remove('skill-charge-bursting');
                meter.style.setProperty('--skill-charge-actual', `${actual * 100}%`);
                meter.style.setProperty('--skill-charge-temp', `${temporary * 100}%`);
                meter.style.setProperty('--skill-charge-total', `${total * 100}%`);
            }
            const slot = document.getElementById('combat-rune-single-slot');
            if (slot) {
                // 保留 glow-overlay，清除其他内容
                const glowOverlay = slot.querySelector('.rune-slot-glow-overlay');
                slot.innerHTML = '';
                if (glowOverlay) slot.appendChild(glowOverlay);
                const mark = document.createElement('span');
                mark.className = 'skill-charge-slot-mark';
                mark.textContent = 'SP';
                slot.appendChild(mark);
                slot.className = 'empty skill-charge-slot';
            }
            const fill = document.getElementById('combat-charge-bar-fill');
            if (fill) {
                fill.classList.remove('charge-burst');
                fill.style.width = `${total * 100}%`;
            }
            const tempFill = document.getElementById('combat-charge-bar-temp-fill');
            if (tempFill) {
                tempFill.style.left = `${actual * 100}%`;
                tempFill.style.width = `${temporary * 100}%`;
            }
        });

        // ── 充能满 → 发放技能点反馈（带闪光特效）────────────────────────────────
        eventBus.on(EVENT_TYPES.UI_SKILL_CHARGE_LEVEL_UP, ({ awarded = 1 }) => {
            const meter = document.getElementById('combat-rune-charge-ui');
            const slot = document.getElementById('combat-rune-single-slot');
            const shell = document.getElementById('combat-charge-bar-shell');
            const fill = document.getElementById('combat-charge-bar-fill');
            const tempFill = document.getElementById('combat-charge-bar-temp-fill');

            if (meter) {
                meter.classList.remove('skill-charge-bursting');
                void meter.offsetWidth;
                meter.classList.add('skill-charge-bursting');
                setTimeout(() => meter.classList.remove('skill-charge-bursting'), 560);
                setTimeout(() => {
                    meter.style.setProperty('--skill-charge-actual', '0%');
                    meter.style.setProperty('--skill-charge-temp', '0%');
                    meter.style.setProperty('--skill-charge-total', '0%');
                }, 400);
            }

            // 充能条闪光脱去动画
            if (fill) {
                fill.classList.remove('charge-burst');
                void fill.offsetWidth; // 重流
                fill.classList.add('charge-burst');
                setTimeout(() => {
                    fill.classList.remove('charge-burst');
                    fill.style.width = '0%';
                }, 400);
            }
            if (tempFill) {
                tempFill.style.left = '0%';
                tempFill.style.width = '0%';
            }

            // 外壳发光
            if (shell) {
                shell.classList.add('charge-full-flash');
                setTimeout(() => shell.classList.remove('charge-full-flash'), 450);
            }

            // 技能点槽刷新
            if (slot) {
                slot.classList.remove('rune-refresh');
                void slot.offsetWidth; // 重流
                const glowOverlay = slot.querySelector('.rune-slot-glow-overlay');
                slot.innerHTML = '';
                if (glowOverlay) slot.appendChild(glowOverlay);
                const mark = document.createElement('span');
                mark.className = 'skill-charge-slot-mark skill-charge-slot-mark--gain';
                mark.textContent = `+${awarded} SP`;
                slot.appendChild(mark);
                slot.className = 'has-rune rune-refresh skill-charge-slot skill-charge-awarding';
                setTimeout(() => {
                    slot.classList.remove('rune-refresh');
                    const currentGlow = slot.querySelector('.rune-slot-glow-overlay');
                    slot.innerHTML = '';
                    if (currentGlow) slot.appendChild(currentGlow);
                    const steadyMark = document.createElement('span');
                    steadyMark.className = 'skill-charge-slot-mark';
                    steadyMark.textContent = 'SP';
                    slot.appendChild(steadyMark);
                    slot.className = 'empty skill-charge-slot';
                }, 650);
            }
        });

        // ── 充能条进度更新 ────────────────────────────────────────────────
        eventBus.on(EVENT_TYPES.UI_SKILL_CHARGE_UPDATE, ({ value, actualValue, tempValue, totalValue }) => {
            const meter = document.getElementById('combat-rune-charge-ui');
            const fill = document.getElementById('combat-charge-bar-fill');
            const tempFill = document.getElementById('combat-charge-bar-temp-fill');
            const actual = Math.max(0, Math.min(1, actualValue ?? value ?? 0));
            const total = Math.max(0, Math.min(1, totalValue ?? value ?? actual));
            const temporary = Math.max(0, Math.min(1 - actual, tempValue ?? (total - actual)));
            if (meter) {
                meter.style.setProperty('--skill-charge-actual', `${actual * 100}%`);
                meter.style.setProperty('--skill-charge-temp', `${temporary * 100}%`);
                meter.style.setProperty('--skill-charge-total', `${total * 100}%`);
            }
            // One visual bar: the base fill is total charge; temp fill is a decaying overlay zone.
            if (fill && !fill.classList.contains('charge-burst')) {
                fill.style.width = `${total * 100}%`;
            }
            if (tempFill) {
                tempFill.style.left = `${actual * 100}%`;
                tempFill.style.width = `${temporary * 100}%`;
            }
        });

         // @section:hud_rune_claim_listeners - 符文领取飞入背包动画事件监听器（回局结束与敌人动作后）
        // ── 回局结束领取符文 → 入背包动画 ────────────────────────────────────
        eventBus.on(EVENT_TYPES.UI_RUNE_CHARGE_CLAIM, ({ runeDef, level }) => {
            const slot = document.getElementById('combat-rune-single-slot');
            if (!slot || !runeDef) return;
            _playRuneAcquireReveal(runeDef, level, 0);

            // 获取符文槽屏幕位置
            const slotRect = slot.getBoundingClientRect();
            const startX = slotRect.left + slotRect.width / 2;
            const startY = slotRect.top + slotRect.height / 2;

             // 创建飞行符文元素（使用新的 rune-icon-frame 系统）
            const flyEl = document.createElement('div');
            flyEl.className = 'rune-claim-fly';
            flyEl.style.left = `${startX - 18}px`;
            flyEl.style.top  = `${startY - 18}px`;
            // 水平偏移量：小幅左右随机浮动
            flyEl.style.setProperty('--fly-dx', `${(Math.random() - 0.5) * 30}px`);
            // 飞行元素内容：带稀有度边框和等级角标的符文图标
            flyEl.style.fontSize = '22px';
            const flyIconFrame = _buildRuneIconEl(runeDef, level);
            flyEl.appendChild(flyIconFrame);
            document.body.appendChild(flyEl);
            // 符文槽消失动画
            slot.classList.remove('rune-refresh');
            void slot.offsetWidth;
            slot.classList.add('rune-claim-out');
            // 动画结束后清理
            setTimeout(() => {
                flyEl.remove();
                // 保留 glow-overlay，清除其他内容
                const glowOverlay = slot.querySelector('.rune-slot-glow-overlay');
                slot.innerHTML = '';
                if (glowOverlay) slot.appendChild(glowOverlay);
                slot.className = 'empty';
            }, 900);
        });

        // ── 敌人动作后领取符文 → 多个符文依次飞入背包动画 ────────────────
        eventBus.on(EVENT_TYPES.UI_RUNE_CLAIM_AFTER_ENEMY, ({ runes }) => {
            if (!runes || runes.length === 0) return;

            // 获取目标区域：符文库存计数显示元素（飞入背包的终点）
            const targetEl = document.getElementById('rune-inventory-count') 
                          || document.getElementById('rune-inventory-container');

            runes.forEach((runeInfo, index) => {
                const { runeDef, level, source, x: lootX, y: lootY } = runeInfo;
                if (!runeDef) return;
                _playRuneAcquireReveal(runeDef, level, index * 150);

                // 延迟播放，多个符文依次错开（每个间隔 150ms）
                setTimeout(() => {
                    // 确定起始位置
                    let startX, startY;
                    if (source === 'charge') {
                        // 旧充能符文兼容路径：从充能槽位置出发
                        const chargeSlot = document.getElementById('combat-rune-single-slot');
                        if (chargeSlot) {
                            const rect = chargeSlot.getBoundingClientRect();
                            startX = rect.left + rect.width / 2;
                            startY = rect.top + rect.height / 2;
                        } else {
                            startX = window.innerWidth / 2;
                            startY = window.innerHeight / 2;
                        }
                    } else {
                        // 掉落符文：从 canvas 坐标转换为屏幕坐标
                        const canvas = document.getElementById('gameCanvas');
                        if (canvas && lootX != null && lootY != null) {
                            const canvasRect = canvas.getBoundingClientRect();
                            // 逻辑坐标 → 屏幕坐标：用逻辑尺寸（像素模式下 canvas.width 是低分辨率缓冲）
                            const scaleX = canvasRect.width  / (this.width  || canvas.width  || canvasRect.width);
                            const scaleY = canvasRect.height / (this.height || canvas.height || canvasRect.height);
                            startX = canvasRect.left + lootX * scaleX;
                            startY = canvasRect.top  + lootY * scaleY;
                        } else {
                            startX = window.innerWidth / 2;
                            startY = window.innerHeight / 3;
                        }
                    }

                    // 确定终点位置：符文库存区域
                    let endX = window.innerWidth - 60;
                    let endY = window.innerHeight - 60;
                    if (targetEl) {
                        const targetRect = targetEl.getBoundingClientRect();
                        endX = targetRect.left + targetRect.width / 2;
                        endY = targetRect.top  + targetRect.height / 2;
                    }

                    // 创建飞行符文元素
                    const flyEl = document.createElement('div');
                    flyEl.className = 'rune-claim-fly rune-claim-fly--to-bag';
                    flyEl.style.left = `${startX - 18}px`;
                    flyEl.style.top  = `${startY - 18}px`;
                    // 设置飞入背包的终点偏移量
                    flyEl.style.setProperty('--fly-to-x', `${endX - startX}px`);
                    flyEl.style.setProperty('--fly-to-y', `${endY - startY}px`);
                    flyEl.style.fontSize = '22px';

                    // 符文图标（带稀有度边框和等级角标）
                    const flyIconFrame = _buildRuneIconEl(runeDef, level);
                    flyEl.appendChild(flyIconFrame);
                    document.body.appendChild(flyEl);

                    // 旧充能符文兼容路径的消失动画
                    if (source === 'charge') {
                        const slot = document.getElementById('combat-rune-single-slot');
                        if (slot) {
                            slot.classList.remove('rune-refresh');
                            void slot.offsetWidth;
                            slot.classList.add('rune-claim-out');
                        }
                    }

                    // 动画结束后清理，并刷新背包显示
                    setTimeout(() => {
                        flyEl.remove();
                        if (source === 'charge') {
                            const slot = document.getElementById('combat-rune-single-slot');
                            if (slot) {
                                const glowOverlay = slot.querySelector('.rune-slot-glow-overlay');
                                slot.innerHTML = '';
                                if (glowOverlay) slot.appendChild(glowOverlay);
                                slot.className = 'empty';
                            }
                        }
                        // 最后一个符文飞入后刷新背包显示
                        if (index === runes.length - 1) {
                            this.ui_updateRuneGrid && this.ui_updateRuneGrid();
                        }
                    }, 900);
                }, index * 150);
            });
        });
    },

    /**
     * 构建继承加成卡片：展示当前所有附加属性、伤害继承
     * - 全局基础伤害加成（flatDamageBonus 来自 alchemist_powder_tube 等遗物）
     * - 嗜血初锋累计击杀加成（runewordKillCount，三角阈值）
     * - 词条共鸣属性加成（runewordStats）
     * @returns {HTMLElement|null}
     * @private
     */
    _buildInheritanceCard() {
        const flatDmg = this.flatDamageBonus || 0;
        const killCount = this.runewordKillCount || 0;
        const bloodthirstFx = this.activeRunewordEffects && this.activeRunewordEffects['bloodthirst_growth'];
        let bloodthirstBonus = 0;
        if (bloodthirstFx && killCount > 0) {
            const damagePerKill = (bloodthirstFx.params && bloodthirstFx.params.damagePerKill) || 0;
            const bonusTier = Math.floor((-1 + Math.sqrt(1 + 8 * killCount)) / 2);
            bloodthirstBonus = damagePerKill * bonusTier;
        }

        let runewordStats = {};
        if (this.runewordStats && typeof this.runewordStats === 'object') runewordStats = this.runewordStats;

        const runewordEntries = Object.entries(runewordStats).filter(([, v]) => v > 0);

        if (flatDmg <= 0 && bloodthirstBonus <= 0 && runewordEntries.length === 0) {
            return null;
        }

        const card = document.createElement('div');
        card.className = 'recipe-card mb-1';
        card.style.cssText = 'background:rgba(15,23,42,0.85);border:1px solid rgba(168,85,247,0.4);border-radius:6px;padding:4px 6px;';

        const header = document.createElement('div');
        header.className = 'border-b border-purple-500/20 pb-0.5 mb-1';
        header.innerHTML = '<span class="font-bold text-purple-300 text-[10px] tracking-wider">✨ 继承加成</span>';
        card.appendChild(header);

        const lines = [];
        if (flatDmg > 0) lines.push(`<span class="text-amber-300">⚔️ 基础伤害 +${flatDmg}</span>`);
        if (bloodthirstBonus > 0) lines.push(`<span class="text-red-300">🩸 嗜血 +${bloodthirstBonus} (${killCount}杀)</span>`);
        runewordEntries.forEach(([k, v]) => {
            const info = STAT_DISPLAY[k] || { name: k, icon: '' };
            lines.push(`<span class="text-amber-300">${info.icon} ${info.name} +${v}</span>`);
        });

        const grid = document.createElement('div');
        grid.className = 'flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] leading-tight';
        grid.innerHTML = lines.join('');
        card.appendChild(grid);
        return card;
    },

};

// 暴露到全局，供向后兼容
window.hud_system = hud_system;
