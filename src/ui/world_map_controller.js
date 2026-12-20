import { getCampaignWorldSession, isCampaign100fMode } from '../campaign/campaign_meta_economy.js';
import { CAMPAIGN_TALENTS, evaluateCampaignTalentEffects } from '../campaign/campaign_meta_talents.js';
import { initializeCampaignMarchRuntime, enqueueCampaignMarchRoute } from '../campaign/world_march_runtime.js';
import { isPassable } from '../world_march/terrain_chunk_generator.js';
import { CELL_TYPE } from '../world_sim/cell.js';
import { inferAlphaRole } from '../world_sim/campaign/cell_adapter.js';
import { computeAlphaNetworkSnapshot, previewVeinCutImpact } from '../world_sim/campaign/alpha_network_telemetry.js';
import { triggerActiveTuningKeyScan } from '../world_sim/campaign/fog_clues_legend.js';
import { shouldShowMetaProgression } from './progressive_disclosure.js';
import { renderSettlementTownView } from './settlement_town_controller.js';

const openMaps = new WeakMap();
const MAP_SIZE = 60;
const TILE_SIZE = 8;
const ROLE_NAMES = {
    collector: '汲能源', conduit: '输能脉', reservoir: '储能核',
    frontier: '扩张前缘', dormant: '休眠晶脉', generic: '活性晶脉',
};
const FOG_NAMES = { unexplored: '未探索', sensed_clue: '感到微弱共鸣', scouted: '已侦察', visited: '已踏足' };
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const sameCoord = (a, b) => Boolean(a && b && a.gx === b.gx && a.gy === b.gy);
const copyCoord = coord => ({ gx: coord.gx, gy: coord.gy });
const percentage = value => `${Math.round(value * 1000) / 10}%`;

function getSession(game) {
    return game.campaignWorldSession || game.campaignMarchEngine?.session || getCampaignWorldSession(game);
}

function getMarch(game, session) {
    const engine = game.campaignMarchEngine;
    return engine?.session === session ? engine : null;
}

function currentCoord(game, session) {
    return getMarch(game, session)?.workshopCoord || session.playerCoord || session.spawnCoord;
}

function fogAt(session, coord) {
    return session.fogGrid?.[coord.gy]?.[coord.gx] || 'unexplored';
}

function canSeeTerrain(session, coord) {
    return ['scouted', 'visited'].includes(fogAt(session, coord));
}

function findPath(session, start, destination) {
    if (!start || !destination || fogAt(session, destination) === 'unexplored') return null;
    const startKey = `${start.gx},${start.gy}`;
    const endKey = `${destination.gx},${destination.gy}`;
    const parents = new Map([[startKey, null]]);
    const queue = [copyCoord(start)];
    for (let head = 0; head < queue.length; head++) {
        const coord = queue[head];
        const key = `${coord.gx},${coord.gy}`;
        if (key === endKey) {
            const path = [];
            for (let current = key; current !== startKey; current = parents.get(current)) {
                const [gx, gy] = current.split(',').map(Number);
                path.unshift({ gx, gy });
            }
            return path;
        }
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
            const next = { gx: coord.gx + dx, gy: coord.gy + dy };
            const nextKey = `${next.gx},${next.gy}`;
            if (next.gx < 0 || next.gx >= MAP_SIZE || next.gy < 0 || next.gy >= MAP_SIZE
                || parents.has(nextKey) || fogAt(session, next) === 'unexplored'
                || !session.engine?.grid?.[next.gy]?.[next.gx]?.exists) continue;
            parents.set(nextKey, key);
            queue.push(next);
        }
    }
    return null;
}

function queuedCells(engine) {
    const cells = [];
    for (const slice of engine?.forwardSliceBuffer || []) {
        if (slice.worldCoord && !sameCoord(cells.at(-1), slice.worldCoord)) cells.push(slice.worldCoord);
    }
    return cells;
}

function localSite(session, coord) {
    const settlement = (session.settlements || []).find(item => item.isActive && sameCoord(item.coord, coord));
    const relay = (session.facilities || []).find(item => !item.isSuperseded
        && item.facilityId === 'fac_relay_tower' && sameCoord(item.coord, coord));
    return { settlement, relay };
}

export class WorldMapController {
    constructor(game, options = {}) {
        if (!isCampaign100fMode(game)) throw new Error('world_map_campaign_only');
        this.game = game;
        this.options = options;
        this.session = getSession(game);
        this.eraIndex = this.session.eraIndex;
        this.openedSession = this.session;
        this.openedEraIndex = this.session.eraIndex;
        this.runEpoch = game._runLifecycleEpoch;
        this.runId = game._runId;
        this.selected = copyCoord(currentCoord(game, this.session));
        this.zoom = 1;
        this.preview = null;
        this.scanArmed = false;
        this.message = '';
        this.root = null;
        this.townView = null;
    }

    get engine() { return getMarch(this.game, this.session); }
    get staleEngine() {
        const previous = this.game.campaignMarchEngine;
        return Boolean(previous && !this.engine);
    }
    get position() { return currentCoord(this.game, this.session); }

    mount(container = this.options.container || document.body) {
        if (this.root) return this;
        this.previousFocus = document.activeElement;
        const root = document.createElement('div');
        root.id = 'world-map-overlay';
        root.className = 'wm-overlay';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.setAttribute('aria-label', '世界地图');
        root.tabIndex = -1;
        root.innerHTML = `<style>${WORLD_MAP_CSS}</style>
            <section class="wm-shell">
                <header class="wm-header"><div><span class="wm-eyebrow">行军记录</span><h1>世界地图</h1></div>
                    <div class="wm-telemetry" data-map-telemetry></div><button type="button" class="wm-close" data-map-action="close" aria-label="关闭地图">×</button></header>
                <div class="wm-layout"><section class="wm-map-area" aria-label="岛屿地图">
                    <div class="wm-map-tools"><span>探索中的岛屿</span><div><button type="button" data-map-action="zoom-out" aria-label="缩小地图">−</button><span data-map-zoom>1×</span><button type="button" data-map-action="zoom-in" aria-label="放大地图">＋</button><button type="button" data-map-action="center" aria-label="定位当前位置">⌖</button></div></div>
                    <div class="wm-viewport" data-map-viewport><canvas width="480" height="480" tabindex="0" data-map-canvas aria-label="岛屿地图。方向键选择地图格，点击或触碰选择目标。"></canvas></div>
                    <div class="wm-legend"><span><i class="wm-mark wm-mark-player"></i>所在位置</span><span><i class="wm-mark wm-mark-route"></i>计划路线</span><span><i class="wm-mark wm-mark-mist"></i>未探索</span></div>
                </section><section class="wm-panel" data-map-panel></section></div>
                <div class="wm-status" role="status" aria-live="polite" data-map-status></div>
            </section>`;
        this.root = root;
        this.shell = root.querySelector('.wm-shell');
        this.viewport = root.querySelector('[data-map-viewport]');
        this.canvas = root.querySelector('[data-map-canvas]');
        this.panel = root.querySelector('[data-map-panel]');
        root.addEventListener('click', event => this._onClick(event));
        root.addEventListener('keydown', event => this._onKey(event));
        for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'keyup']) {
            root.addEventListener(type, event => event.stopPropagation());
        }
        container.appendChild(root);
        openMaps.set(this.game, this);
        this.refresh();
        const focus = this.options.focusTelemetry && shouldShowMetaProgression(this.game)
            ? root.querySelector('[data-map-telemetry]') : this.canvas;
        focus?.focus();
        return this;
    }

    selectCoord(coord) {
        this._syncSession();
        const gx = Number(coord?.gx);
        const gy = Number(coord?.gy);
        if (!Number.isInteger(gx) || !Number.isInteger(gy) || gx < 0 || gy < 0 || gx >= MAP_SIZE || gy >= MAP_SIZE) {
            return { ok: false, reason: 'out_of_bounds' };
        }
        this.selected = { gx, gy };
        this.preview = null;
        this.scanArmed = false;
        this.message = '';
        this.refresh();
        return { ok: true, coord: copyCoord(this.selected) };
    }

    commitRoute() {
        this._syncSession();
        const unavailable = this._writeBlock();
        if (unavailable) return this._fail('当前战役已结束或地图已过期，请重新打开。', unavailable);
        if (this.staleEngine) return this._fail('世界已更新，行军状态尚未同步。', 'stale_engine');
        const path = findPath(this.session, this.position, this.selected);
        if (!path) return this._fail('目标尚未探明或没有已知通路，请先探索。', 'no_known_route');
        let engine = this.engine;
        if (!engine && !path.length) return this._fail('你已经在这里。', 'already_here');
        if (!engine) engine = initializeCampaignMarchRuntime(this.game, { session: this.session });
        if (!Array.isArray(engine.forwardSliceBuffer) || typeof engine.enqueueRouteCells !== 'function') {
            return this._fail('现有行军状态不支持规划路线。', 'unsupported_engine');
        }
        const oldBuffer = engine.forwardSliceBuffer.slice();
        const oldMask = engine.prevRow7Mask;
        const oldEntityId = engine._nextEntityId;
        const keep = [];
        if (engine.pendingCellRows > 0 && sameCoord(oldBuffer[0]?.worldCoord, this.position)) {
            for (const slice of oldBuffer) {
                if (!sameCoord(slice.worldCoord, this.position)) break;
                keep.push(slice);
            }
        }
        const runtime = this.game._campaignMarchRuntime;
        if (!path.length && keep.length === oldBuffer.length && !runtime?.autoRoute) {
            return this._fail('你已经在这里。', 'already_here');
        }
        const preservedRows = keep.length;
        const lastRow = keep.at(-1)?.rowTiles || engine.gridTiles?.[0];
        engine.forwardSliceBuffer = keep;
        if (lastRow?.length) engine.prevRow7Mask = lastRow.map(isPassable);
        try {
            if (this.game.marchEngine === engine) enqueueCampaignMarchRoute(this.game, path);
            else engine.enqueueRouteCells(path);
        } catch (error) {
            engine.forwardSliceBuffer = oldBuffer;
            engine.prevRow7Mask = oldMask;
            engine._nextEntityId = oldEntityId;
            return this._fail('路线准备失败，请重试。', 'route_failed');
        }
        if (runtime?.engine === engine) runtime.autoRoute = false;
        if (engine.mode === 'settlement_town' && path.length) {
            engine.mode = 'march_combat';
            engine.activeSettlement = null;
            engine.workshopCampType = null;
        }
        this.message = path.length
            ? `路线已设定，共 ${path.length} 格。返回战斗，完成回合后逐步行军。`
            : '已停止自动选路，当前地块仍会走完。';
        this.refresh();
        return { ok: true, routeCoords: path.map(copyCoord), preservedRows };
    }

    scan() {
        this._syncSession();
        const unavailable = this._writeBlock();
        if (unavailable) return this._fail('当前战役已结束或地图已过期，请重新打开。', unavailable);
        const result = triggerActiveTuningKeyScan(this.session, this.position, 3);
        this.preview = null;
        this.scanArmed = false;
        this.message = '扫描完成。回波会在附近持续 4 个世界时间片，可能引来敌人。';
        this.refresh();
        return { ok: true, ...result };
    }

    resumeAutoRoute() {
        this._syncSession();
        if (this._writeBlock() || this.staleEngine) return this._fail('地图已过期，请重新打开。', 'stale_view');
        const runtime = this.game._campaignMarchRuntime;
        if (!runtime || runtime.engine !== this.engine) return this._fail('行军尚未就绪。', 'unavailable');
        runtime.autoRoute = true;
        this.message = '现有路线走完后，将继续自动探索。';
        this.refresh();
        return { ok: true };
    }

    previewCut() {
        this._syncSession();
        const unavailable = this._writeBlock();
        if (unavailable) return this._fail('当前战役已结束或地图已过期，请重新打开。', unavailable);
        const cell = this.session.engine?.grid?.[this.selected.gy]?.[this.selected.gx];
        if (!canSeeTerrain(this.session, this.selected) || cell?.crystalState !== CELL_TYPE.ALPHA) {
            return this._fail('请选择已侦察的活性晶脉。', 'no_visible_alpha');
        }
        this.preview = previewVeinCutImpact(this.session, [this.selected]);
        this.message = '预测不会改变当前世界，实际演化可能不同。';
        this.refresh();
        return { ok: true, impact: this.preview };
    }

    openTown() {
        this._syncSession();
        const unavailable = this._writeBlock();
        if (unavailable) return this._fail('当前战役已结束或地图已过期，请重新打开。', unavailable);
        if (!sameCoord(this.selected, this.position)) return this._fail('抵达后才能进入。', 'not_at_site');
        if (this.staleEngine) return this._fail('世界已更新，行军状态尚未同步。', 'stale_engine');
        const { settlement, relay } = localSite(this.session, this.position);
        const engine = this.engine;
        const noEnemies = !engine?.enemies?.some(enemy => enemy.hp > 0)
            && !this.game.enemies?.some(enemy => enemy.hp > 0);
        const stopped = noEnemies && (!engine || engine.mode === 'settlement_town'
            || !engine.forwardSliceBuffer?.length || engine.workshopCampType === 'key_landmark');
        if (!stopped || settlement?.isUnderSiege) return this._fail('清除附近威胁并停靠后才能进入。', 'not_safe');
        if (!settlement && !relay) return this._fail('当前位置没有可进入的聚落或中继。', 'no_site');
        if (!this.root) return { ok: false, reason: 'not_mounted' };
        this.townView = renderSettlementTownView(this.game, settlement?.settlementId || null, {
            relayId: settlement ? undefined : relay.uid,
            onBack: () => this._closeTown(),
            onChange: () => this.refresh(),
        });
        if (!this.townView) return this._fail('此地点暂时无法进入。', 'town_unavailable');
        this.shell.hidden = true;
        this.root.appendChild(this.townView);
        this.townView.focus();
        return { ok: true, settlementId: settlement?.settlementId || null, relayId: relay?.uid || null };
    }

    _closeTown() {
        const view = this.townView;
        this.townView = null;
        view?.controller?.destroy?.({ restoreFocus: false });
        view?.remove();
        if (!this.root) return;
        this.shell.hidden = false;
        this.refresh();
        this.root.querySelector('[data-map-action="town"]')?.focus();
    }

    _fail(message, reason) {
        this.message = message;
        this.refresh();
        return { ok: false, reason };
    }

    _syncSession() {
        const latest = this.game.campaignWorldSession || this.session;
        if (latest === this.session && latest.eraIndex === this.eraIndex) return;
        this.session = latest;
        this.eraIndex = latest.eraIndex;
        this.selected = copyCoord(currentCoord(this.game, latest));
        this.preview = null;
        this.scanArmed = false;
    }

    _writeBlock() {
        if (this.game.gameOver || !isCampaign100fMode(this.game)) return 'game_over';
        if (this.session !== this.openedSession || this.session.eraIndex !== this.openedEraIndex
            || this.game._runLifecycleEpoch !== this.runEpoch || this.game._runId !== this.runId) return 'stale_view';
        return null;
    }

    refresh() {
        if (!this.root) return;
        this._syncSession();
        const focusedAction = this.panel.contains(document.activeElement) ? document.activeElement.dataset.mapAction : null;
        const telemetry = this.root.querySelector('[data-map-telemetry]');
        if (shouldShowMetaProgression(this.game)) {
            const snapshot = computeAlphaNetworkSnapshot(this.session);
            telemetry.innerHTML = `<span>网络共鸣</span><strong>${percentage(snapshot.alphaNetworkFactor)}</strong>${snapshot.isLowSignal ? '<small>信号微弱</small>' : ''}`;
            telemetry.tabIndex = -1;
        } else {
            telemetry.replaceChildren();
            telemetry.removeAttribute('tabindex');
        }
        this._renderPanel();
        const nextAction = focusedAction === 'scan' && this.scanArmed ? 'scan-confirm'
            : focusedAction === 'scan-confirm' && !this.scanArmed ? 'scan' : focusedAction;
        if (nextAction) this.panel.querySelector(`[data-map-action="${nextAction}"]`)?.focus();
        this._drawMap();
        this.root.querySelector('[data-map-status]').textContent = this.message;
        this.root.querySelector('[data-map-zoom]').textContent = `${this.zoom}×`;
    }

    _renderPanel() {
        const coord = this.selected;
        const cell = this.session.engine?.grid?.[coord.gy]?.[coord.gx];
        const visible = canSeeTerrain(this.session, coord);
        const position = this.position;
        const { settlement, relay } = visible ? localSite(this.session, coord) : {};
        const name = settlement?.name || (relay ? '中继塔' : visible && !cell?.exists ? '水域' : visible ? '荒野' : FOG_NAMES[fogAt(this.session, coord)]);
        const role = visible && cell?.crystalState === CELL_TYPE.ALPHA ? ROLE_NAMES[inferAlphaRole(this.session.engine, coord.gx, coord.gy)] : '';
        const path = findPath(this.session, position, coord);
        const local = sameCoord(coord, position);
        const routeText = local ? '当前位置' : path ? `已知路线 ${path.length} 格` : '需先探索通路';
        let impact = '';
        if (this.preview) {
            const p = this.preview;
            let metaImpact = '';
            if (shouldShowMetaProgression(this.game)) {
                metaImpact = `<span>网络共鸣 ${percentage(p.factorBefore)} → ${percentage(p.factorAfter)}${p.triggersLowSignalWarning ? ' · 信号微弱' : ''}</span>`;
                if (p.triggersLowSignalWarning) {
                    const effects = evaluateCampaignTalentEffects(this.game.campaignMeta?.ownedLevels || {}, {
                        alphaRatio: p.alphaRatioAfter, alphaNetworkFactor: p.factorAfter,
                    });
                    const owned = CAMPAIGN_TALENTS.filter(item => item.category === 'A2' && effects.talents[item.id].level > 0);
                    const values = owned.map(item => {
                        const talent = effects.talents[item.id];
                        return `${escapeHtml(item.name)} ${talent.baseValue} → ${talent.effectiveValue}`;
                    });
                    metaImpact += `<span>记忆强化效能 ${percentage(effects.multipliers.A2)}${values.length ? ` · ${values.join('，')}` : ' · 尚未刻录记忆强化'}</span>`;
                }
            }
            impact = `<div class="wm-impact"><strong>切脉预测</strong><span>连锁休眠 ${p.newlyDormantCoords.length} 格 · 退化 ${p.newlyBetaCoords.length} 格</span>${metaImpact}</div>`;
        }
        this.panel.innerHTML = `<div class="wm-detail"><div class="wm-detail-top"><div><span class="wm-eyebrow">${escapeHtml(FOG_NAMES[fogAt(this.session, coord)])}</span><h2>${escapeHtml(name)}</h2></div><span class="wm-coord">${coord.gx} / ${coord.gy}</span></div>
            <p>${escapeHtml(role || routeText)}</p><p class="wm-route-note">${escapeHtml(role ? routeText : `所在 ${position.gx} / ${position.gy}`)}</p></div>
            ${impact}<div class="wm-actions">
                ${local && (settlement || relay) ? `<button type="button" class="wm-primary" data-map-action="town">${settlement ? '进入聚落' : '查看中继塔'}</button>` : ''}
                <button type="button" class="${local && (settlement || relay) ? '' : 'wm-primary'}" data-map-action="route" ${!path || this.staleEngine ? 'disabled' : ''}>${local ? '取消后续路线' : '设定路线'}</button>
                ${this.game._campaignMarchRuntime?.autoRoute === false ? '<button type="button" data-map-action="auto-route">恢复自动探索</button>' : ''}
                ${role ? '<button type="button" data-map-action="preview">预估切脉影响</button>' : ''}
                <button type="button" data-map-action="${this.scanArmed ? 'scan-confirm' : 'scan'}">${this.scanArmed ? '确认主动扫描' : '主动音叉扫描'}</button>
            </div><p class="wm-warning">${this.scanArmed ? '扫描半径 3 格，附近留下噪声并可能吸引敌人。再次点击确认。' : '主动扫描会留下噪声，持续 4 个世界时间片。'}</p>`;
    }

    _drawMap() {
        const ctx = this.canvas.getContext('2d');
        if (!ctx) return;
        ctx.imageSmoothingEnabled = false;
        for (let gy = 0; gy < MAP_SIZE; gy++) {
            for (let gx = 0; gx < MAP_SIZE; gx++) {
                const coord = { gx, gy };
                const cell = this.session.engine?.grid?.[gy]?.[gx];
                const fog = fogAt(this.session, coord);
                let color = '#171d1e';
                if (fog === 'sensed_clue') color = '#34403a';
                if (fog === 'scouted' || fog === 'visited') {
                    color = !cell?.exists ? '#1d343c' : cell.crystalState === CELL_TYPE.ALPHA ? '#648b68'
                        : cell.crystalState === CELL_TYPE.BETA ? '#73868b' : cell.crystalState === CELL_TYPE.BIO ? '#9a9b6c' : '#786f56';
                }
                ctx.fillStyle = color;
                ctx.fillRect(gx * TILE_SIZE, gy * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            }
        }
        for (const site of [...(this.session.settlements || []), ...(this.session.facilities || [])]) {
            if (!site.coord || !canSeeTerrain(this.session, site.coord)) continue;
            if (!(site.isActive || (site.facilityId === 'fac_relay_tower' && !site.isSuperseded))) continue;
            ctx.fillStyle = site.isActive ? '#f4d489' : '#9ee0d8';
            ctx.fillRect(site.coord.gx * TILE_SIZE + 2, site.coord.gy * TILE_SIZE + 2, 4, 4);
        }
        const queued = queuedCells(this.engine);
        if (queued.length) {
            ctx.strokeStyle = '#b18a52';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(this.position.gx * TILE_SIZE + 4, this.position.gy * TILE_SIZE + 4);
            for (const coord of queued) ctx.lineTo(coord.gx * TILE_SIZE + 4, coord.gy * TILE_SIZE + 4);
            ctx.stroke();
        }
        const path = findPath(this.session, this.position, this.selected) || [];
        ctx.strokeStyle = '#f2ca7b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(this.position.gx * TILE_SIZE + 4, this.position.gy * TILE_SIZE + 4);
        for (const coord of path) ctx.lineTo(coord.gx * TILE_SIZE + 4, coord.gy * TILE_SIZE + 4);
        ctx.stroke();
        ctx.strokeStyle = '#fff1c2';
        ctx.lineWidth = 2;
        ctx.strokeRect(this.selected.gx * TILE_SIZE + 1, this.selected.gy * TILE_SIZE + 1, 6, 6);
        ctx.fillStyle = '#ffe49b';
        ctx.fillRect(this.position.gx * TILE_SIZE + 2, this.position.gy * TILE_SIZE + 2, 4, 4);
        this.canvas.style.width = `${this.zoom * 100}%`;
    }

    _onClick(event) {
        event.stopPropagation();
        if (event.target === this.canvas) {
            const rect = this.canvas.getBoundingClientRect();
            this.selectCoord({ gx: Math.floor((event.clientX - rect.left) / rect.width * MAP_SIZE), gy: Math.floor((event.clientY - rect.top) / rect.height * MAP_SIZE) });
            return;
        }
        const action = event.target.closest('[data-map-action]')?.dataset.mapAction;
        if (action === 'close') this.destroy();
        if (action === 'route') this.commitRoute();
        if (action === 'auto-route') this.resumeAutoRoute();
        if (action === 'town') this.openTown();
        if (action === 'preview') this.previewCut();
        if (action === 'scan') { this.scanArmed = true; this.refresh(); }
        if (action === 'scan-confirm') this.scan();
        if (action === 'zoom-in' || action === 'zoom-out') {
            this.zoom = Math.max(1, Math.min(8, this.zoom * (action === 'zoom-in' ? 2 : 0.5)));
            this.refresh();
            this._center(this.selected);
        }
        if (action === 'center') this._center(this.position);
    }

    _center(coord) {
        this.viewport.scrollLeft = this.canvas.clientWidth * (coord.gx + 0.5) / MAP_SIZE - this.viewport.clientWidth / 2;
        this.viewport.scrollTop = this.canvas.clientHeight * (coord.gy + 0.5) / MAP_SIZE - this.viewport.clientHeight / 2;
    }

    _onKey(event) {
        event.stopPropagation();
        if (event.key === 'Escape') {
            event.preventDefault();
            if (this.townView) this._closeTown(); else this.destroy();
            return;
        }
        if (event.key === 'Tab') {
            const scope = this.townView || this.shell;
            const focusable = [...scope.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), canvas[tabindex="0"], [tabindex]:not([tabindex="-1"])')];
            const first = focusable[0];
            const last = focusable.at(-1);
            const current = document.activeElement;
            if (event.shiftKey && (current === first || !focusable.includes(current))) {
                event.preventDefault();
                (last || scope).focus();
            } else if (!event.shiftKey && (current === last || !focusable.includes(current))) {
                event.preventDefault();
                (first || scope).focus();
            }
            return;
        }
        if (event.target !== this.canvas) return;
        const delta = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] }[event.key];
        if (!delta) return;
        event.preventDefault();
        this.selectCoord({ gx: Math.max(0, Math.min(MAP_SIZE - 1, this.selected.gx + delta[0])), gy: Math.max(0, Math.min(MAP_SIZE - 1, this.selected.gy + delta[1])) });
        this._center(this.selected);
    }

    destroy() {
        if (!this.root) return;
        const root = this.root;
        this.root = null;
        this.townView?.controller?.destroy?.({ restoreFocus: false });
        this.townView?.remove();
        this.townView = null;
        root.remove();
        if (openMaps.get(this.game) === this) openMaps.delete(this.game);
        if (this.previousFocus?.isConnected) this.previousFocus.focus();
        this.options.onClose?.();
    }

    close() { this.destroy(); }
}

export function renderWorldMapOverlay(game, options = {}) {
    if (!isCampaign100fMode(game)) return null;
    const existing = openMaps.get(game);
    if (existing?.root?.isConnected) return existing;
    return new WorldMapController(game, options).mount();
}

const WORLD_MAP_CSS = `
#world-map-overlay{position:fixed;inset:0;z-index:15000;display:grid;place-items:center;padding-top:var(--pwa-safe-top,env(safe-area-inset-top,0px));box-sizing:border-box;background:rgba(7,10,11,.93);color:#ece2c9;font-family:inherit;overscroll-behavior:contain}
#world-map-overlay *{box-sizing:border-box}#world-map-overlay [hidden]{display:none!important}
#world-map-overlay .wm-shell{width:min(100%,980px);height:min(calc(100dvh - var(--pwa-safe-top, env(safe-area-inset-top, 0px))),760px);display:flex;flex-direction:column;background:#202625;border:1px solid #766a4c;box-shadow:inset 0 0 0 3px #303633;overflow:hidden}
#world-map-overlay .wm-header{flex:none;display:flex;align-items:center;gap:12px;padding:9px 14px;border-bottom:1px solid #5a5949;background:#292e2b}
#world-map-overlay h1,#world-map-overlay h2{margin:0;font-size:20px;color:#f4e4be;line-height:1.2}#world-map-overlay h2{font-size:19px}
#world-map-overlay .wm-eyebrow{display:block;color:#a89b7b;font-size:11px;letter-spacing:.14em;margin-bottom:3px}
#world-map-overlay .wm-telemetry{margin-left:auto;display:flex;align-items:center;gap:7px;color:#b8c8b5;font-size:12px}#world-map-overlay .wm-telemetry strong{color:#bce5cb;font-size:16px}#world-map-overlay .wm-telemetry small{color:#ffbb7b}
#world-map-overlay button{border-image:none!important;background-image:none!important;min-height:44px;border:1px solid #766b51;border-radius:3px;background:#373b32;color:#f4e5c5;font:inherit;font-size:14px;font-weight:600;cursor:pointer;touch-action:manipulation}
#world-map-overlay button:hover:not(:disabled),#world-map-overlay button:focus-visible,#world-map-overlay canvas:focus-visible{outline:2px solid #f0c776;outline-offset:2px}
#world-map-overlay button:disabled{opacity:.45;cursor:not-allowed}#world-map-overlay button.wm-primary{background:#aa7834;color:#fff8df;border-color:#e0bb70}
#world-map-overlay .wm-close{width:44px;min-width:44px;font-size:24px;line-height:1}
#world-map-overlay .wm-layout{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:14px;padding:12px 14px}
#world-map-overlay .wm-map-area{min-width:0;min-height:0;display:flex;flex-direction:column;align-items:stretch}
#world-map-overlay .wm-map-tools{display:flex;align-items:center;justify-content:space-between;min-height:38px;font-size:12px;color:#c7bda2}
#world-map-overlay .wm-map-tools>div{display:flex;align-items:center;gap:5px}#world-map-overlay .wm-map-tools button{width:44px;font-size:17px}
#world-map-overlay .wm-viewport{width:min(100%,calc(100dvh - 165px));max-height:100%;align-self:center;aspect-ratio:1;overflow:auto;background:#11191a;border:3px solid #74674d;overscroll-behavior:contain;touch-action:pan-x pan-y}
#world-map-overlay canvas{display:block;height:auto;aspect-ratio:1;image-rendering:pixelated;cursor:crosshair}
#world-map-overlay .wm-legend{display:flex;gap:12px;justify-content:center;padding:7px 0;color:#bab59e;font-size:11px}#world-map-overlay .wm-mark{display:inline-block;width:8px;height:8px;margin-right:4px;background:#ffe49b}#world-map-overlay .wm-mark-route{background:#d6a952}#world-map-overlay .wm-mark-mist{background:#56625a}
#world-map-overlay .wm-panel{min-height:0;overflow:auto;border-left:1px solid #56594a;padding-left:14px}#world-map-overlay .wm-detail{padding:9px 0 12px}#world-map-overlay .wm-detail-top{display:flex;align-items:start;justify-content:space-between;gap:10px}
#world-map-overlay .wm-coord{color:#d7c28f;font-variant-numeric:tabular-nums;font-size:13px;white-space:nowrap}#world-map-overlay p{margin:5px 0;color:#d0ccb9;font-size:13px;line-height:1.4}#world-map-overlay p.wm-route-note{color:#a9ae9c;font-size:12px}
#world-map-overlay .wm-actions{display:grid;gap:7px}#world-map-overlay .wm-actions button{width:100%;padding:8px 12px}
#world-map-overlay .wm-impact{display:grid;gap:4px;padding:9px;margin-bottom:9px;border-left:3px solid #dba95b;background:#343931;font-size:12px;line-height:1.4}
#world-map-overlay p.wm-warning{color:#e2b984;font-size:12px;margin-top:8px}#world-map-overlay .wm-status{flex:none;min-height:24px;padding:3px 14px 7px;color:#e6ca91;font-size:12px}
@media(max-width:650px){#world-map-overlay .wm-shell{height:calc(100dvh - var(--pwa-safe-top, env(safe-area-inset-top, 0px)))}#world-map-overlay .wm-header{padding:6px 10px}#world-map-overlay .wm-layout{display:flex;flex-direction:column;gap:3px;padding:5px 10px;overflow:auto}#world-map-overlay .wm-map-tools{min-height:34px}#world-map-overlay .wm-viewport{width:min(100%,calc(100dvh - 365px));min-width:220px;flex:none}#world-map-overlay .wm-legend{padding:4px 0}#world-map-overlay .wm-panel{overflow:visible;border-left:0;border-top:1px solid #56594a;padding:4px 0 0}#world-map-overlay .wm-detail{padding:2px 0 5px}#world-map-overlay .wm-detail-top{align-items:center}#world-map-overlay .wm-actions{grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}#world-map-overlay .wm-actions button{padding:6px;font-size:13px}#world-map-overlay .wm-impact{margin-bottom:4px;padding:5px}#world-map-overlay p.wm-warning{margin-top:4px}#world-map-overlay .wm-status{padding:2px 10px 5px}}
`;
