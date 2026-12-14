import { SoundManager } from '../../../src/audio.js';

const root = new URL('../../../', import.meta.url);
const $ = id => document.getElementById(id);
const groups = {
    摇奖: 'gacha_shaker_clink gacha_gate_open gacha_wheel_open gacha_wheel_locked gacha_rare_slowmo gacha_golden_reveal',
    熔炉: 'forge_peg_hit forge_slot_land forge_orb_showcase forge_fever_start forge_evolve_burst fusion_charge',
    锻造: 'anvil_strike refine_quench_ok refine_crack',
    碰钉: 'peg_hit_normal peg_hit_bounce',
    战斗: 'combat_shoot combat_hit_normal combat_hit_critical combat_hit_pyro combat_hit_cryo combat_hit_lightning combat_hit_venom combat_explosion combat_slash combat_split combat_shatter',
    拾取: 'pickup_collect pickup_powerup',
    首领: 'boss_entrance boss_break boss_enrage boss_defeat',
    商店: 'shop_merchant_arrival shop_purchase ui_brass_click',
    预警: 'boss_warning crystal_parry danger_heartbeat',
};
const calls = {
    gacha_shaker_clink: ['playGachaShakerClink'], gacha_gate_open: ['playGachaGateOpen'],
    gacha_wheel_open: ['playGachaWheelSlot', 'open'], gacha_wheel_locked: ['playGachaWheelSlot', 'locked'],
    gacha_rare_slowmo: ['playGachaRareSlowMo'], gacha_golden_reveal: ['playGachaGoldenReveal'],
    forge_peg_hit: ['playFusionPeg', 5, 1], forge_slot_land: ['playFusionSlotLand', 1],
    forge_orb_showcase: ['playFusionOrbShowcase'], forge_fever_start: ['playPlinkoFeverStart'],
    forge_evolve_burst: ['playFusionBurst'], fusion_charge: ['playFusionCharge'],
    anvil_strike: ['playAnvilStrike', 2], refine_quench_ok: ['playRefineOutcome', true],
    refine_crack: ['playRefineOutcome', false], peg_hit_normal: ['playHit', 'normal'],
    peg_hit_bounce: ['playHit', 'bounce'], combat_shoot: ['playShoot'],
    combat_hit_normal: ['playEnemyHit', 'normal'], combat_hit_critical: ['playEnemyHit', 'normal', { isCrit: true }],
    combat_hit_pyro: ['playEnemyHit', 'pyro'], combat_hit_cryo: ['playEnemyHit', 'cryo'],
    combat_hit_venom: ['playEnemyHit', 'venom'], combat_hit_lightning: ['playLightning'],
    combat_explosion: ['playExplosion'], combat_slash: ['playSlash'],
    combat_split: ['playEffect', 'split'], combat_shatter: ['playEffect', 'shatter'],
    pickup_collect: ['playCollect'], pickup_powerup: ['playPowerup'],
    boss_entrance: ['playBossEntrance'], boss_break: ['playBossBreak'],
    boss_enrage: ['playBossEnrage'], boss_defeat: ['playBossDefeat'],
    boss_warning: ['playBossTelegraphCue', 'crucible', 'volley'],
    shop_merchant_arrival: ['playMerchantArrival'], shop_purchase: ['playShopPurchase'],
    ui_brass_click: ['playUiClick'], crystal_parry: ['playCrystalParry'], danger_heartbeat: ['playDangerHeartbeat'],
};
const rows = new Map();
const history = new Array(256);
let eventIndex = 0;
function record(event) {
    history[eventIndex++ % history.length] = event;
    if (['play','skip','fallback'].includes(event.type)) lastEvent = event;
}
let manager, loading, manifest, selected, ticker, sequence, burst, lastEvent;
let mode = 'hybrid', group = '全部', blind = false, disposed = false, generation = 0;

function element(tag, text, parent) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
}
function notice(message) { $('activity').textContent = message; }
function handle(action) {
    return () => Promise.resolve().then(action).catch(error => notice('试听失败 · ' + error.message));
}
function waveform(canvas, buffer) {
    if (!buffer) return;
    const data = buffer.getChannelData(0);
    const ctx = canvas.getContext('2d');
    const mid = canvas.height / 2;
    ctx.fillStyle = '#8edbc6';
    for (let x = 0; x < canvas.width; x += 4) {
        const first = Math.floor(x / canvas.width * data.length);
        const end = Math.floor((x+4) / canvas.width * data.length);
        let peak = 0;
        for (let i = first; i < end; i++) peak = Math.max(peak, Math.abs(data[i]));
        const height = Math.max(1, mid * Math.min(peak * 1.4, 1));
        ctx.fillRect(x, mid-height, 2.5, height*2);
    }
}
function monitor() {
    const info = manager.getAudioPackStatus().sfx;
    $('readiness').textContent = info.loadedFiles + ' / 144 就绪 · 失败 ' + info.failedFiles;
    $('budget').textContent = '普通 ' + info.activeNormalVoices + ' / 20 · 优先 ' + info.activeHighVoices +
        ' · PCM ' + (info.decodedBytes / 1e6).toFixed(2) + ' MB';
    if (!lastEvent) return;
    const { type, slotId, variant } = lastEvent;
    lastEvent = null;
    if (type === 'play') {
        notice(blind ? '盲听中 · 点击任一版本结束盲听' : slotId + ' · v' + variant);
        document.querySelectorAll('.take').forEach(el =>
            el.classList.toggle('selected', !blind && slotId === selected && Number(el.dataset.variant) === variant));
    } else notice(slotId + (type === 'skip' ? ' · 冷却或声部已满' : ' · 合成回退'));
}

async function start() {
    if (disposed || !manifest) throw new Error('音效清单尚未就绪');
    if (!manager) {
        manager = new SoundManager({
            autoLoadManifest: false, audioPackMode: 'hybrid',
            fetchImpl: (url, options) => fetch(new URL(url, root), options),
            onSfxEvent: record,
        });
        manager.setSfxVolume(Number($('volume').value)/100);
        manager.resume();
        $('start').disabled = true;
        $('start').textContent = '加载中';
        ticker = setInterval(monitor, 200);
        loading = Promise.all([manager.masterReady, manager.applyProductionAudioPack(manifest)]).then(() => {
            if (disposed) return;
            $('start').textContent = '音频已启用';
            drawTakes();
            monitor();
        });
    }
    manager.resume();
    await loading;
    return manager;
}

function cancel() {
    generation++;
    clearTimeout(sequence);
    clearInterval(burst);
    burst = sequence = null;
    $('burst').textContent = '开始连击';
    blind = false;
}
function stop() {
    cancel();
    if (manager) {
        for (const voice of manager._voiceReleases.keys()) {
            try { voice.stop(manager.ctx.currentTime); } catch { /* ended */ }
        }
    }
    lastEvent = null;
    notice('已停止');
}
function select(id) {
    cancel();
    selected = id;
    const { row, takes, label, correlation } = rows.get(id);
    for (const item of rows.values()) item.row.setAttribute('aria-selected', String(item.row === row));
    $('title').textContent = label;
    $('slot-id').textContent = id;
    const range = (key, digits) => {
        const all = takes.map(t => t.measurements[key]);
        return Math.min(...all).toFixed(digits) + '–' + Math.max(...all).toFixed(digits);
    };
    const bytes = takes.reduce((total, t) => total+t.measurements.bytes, 0);
    $('stats').textContent = range('durationMs', 0) + ' ms · ' + bytes.toLocaleString('en-US') +
        ' B · ' + range('lufs400', 2) + ' LUFS400 · ' + range('truePeakDbtp', 2) + ' dBTP · CC0 1.0';
    $('correlation').textContent = '同槽变体最大互相关 ' + (correlation ?? '未记录');
    $('credits').replaceChildren();
    for (const take of takes) {
        const m = take.measurements;
        const authors = [...new Set(take.layers.map(layer => layer.credit))].join(' / ');
        element('p', 'v' + take.variant + ' · 有效 ' + m.effectiveMs.toFixed(1) +
            ' ms · 首尾静音 ' + m.leadMs.toFixed(2) + ' / ' + m.tailMs.toFixed(2) +
            ' ms · DC ' + m.dcOffset.toFixed(6) + ' · ' + authors, $('credits'));
    }
    drawTakes();
}
function drawTakes() {
    $('takes').replaceChildren();
    for (const t of rows.get(selected).takes) {
        const m = t.measurements;
        const button = element('button', '', $('takes'));
        button.className = 'take';
        button.dataset.variant = t.variant;
        element('strong', '▶ v' + t.variant, button);
        const canvas = element('canvas', '', button);
        canvas.width = 960;
        canvas.height = 78;
        waveform(canvas, manager?.packBuffers.get(t.url));
        const facts = element('span', m.durationMs.toFixed(1) + ' ms · ' + m.bytes + ' B · ' +
            m.lufs400.toFixed(2) + ' LUFS400 · ' + m.truePeakDbtp.toFixed(2) + ' dBTP · CC0 1.0', button);
        facts.className = 'facts';
        button.title = '有效 ' + m.effectiveMs.toFixed(2) + ' ms · DC ' + m.dcOffset.toFixed(6) +
            ' · ' + [...new Set(t.layers.map(l => l.category))].join(' / ');
        button.onclick = handle(() => playVariants([t]));
    }
}

async function playVariants(list, hide = false) {
    cancel();
    const token = generation;
    const sm = await start();
    if (token !== generation) return;
    blind = hide;
    const previous = sm.getAudioPackMode();
    function play(index) {
        if (token !== generation) return;
        const t = list[index];
        sm.setAudioPackMode('hybrid', { persist: false });
        try {
            const reference = rows.get(t.slotId).takes[0].measurements.lufs400;
            const match = hide ? 10 ** ((reference - t.measurements.lufs400)/20) : 1;
            const ok = sm._playFoleySlot(t.slotId, { variant: t.variant, rate: 1, volumeMul: match });
            if (!ok) notice(sm.muted ? '静音中' : '该变体尚未就绪');
        } finally {
            sm.setAudioPackMode(previous, { persist: false });
        }
        if (index+1 < list.length) sequence = setTimeout(() => play(index+1), t.measurements.durationMs+130);
    }
    play(0);
}
function trigger(id, nextMode = mode) {
    manager.setAudioPackMode(nextMode, { persist: false });
    const [method, ...args] = calls[id];
    const before = eventIndex;
    manager[method](...args);
    if (!manager.muted && nextMode === 'hybrid' && before === eventIndex) {
        record({ type: 'skip', slotId: id, reason: 'event cooldown' });
    }
    if (manager.muted) notice('静音中');
    else if (nextMode === 'synth') notice(id + ' · 合成回退');
}
async function audition(nextMode) {
    cancel();
    const token = generation;
    await start();
    if (token !== generation) return;
    mode = nextMode;
    document.querySelectorAll('[data-mode]').forEach(el => el.classList.toggle('accent', el.dataset.mode === mode));
    trigger(selected);
}
function filterRows() {
    const term = $('search').value.trim().toLowerCase();
    const visible = [];
    for (const [id, item] of rows) {
        item.row.hidden = (group !== '全部' && item.group !== group) || !(id+' '+item.label).toLowerCase().includes(term);
        if (!item.row.hidden) visible.push(id);
    }
    $('count').textContent = visible.length + ' / 40';
    $('empty').hidden = !!visible.length;
    if (visible.length && !visible.includes(selected)) select(visible[0]);
}
async function init() {
    const [pack, ledger] = await Promise.all(['assets/audio/manifest.json','tools/sfx_pipeline/sfx_source_license_manifest.json']
        .map(async path => {
            const response = await fetch(new URL(path, root));
            if (!response.ok) throw new Error(path + ' HTTP ' + response.status);
            return response.json();
        }));
    manifest = { ...pack, loaded: true };
    const credits = new Map(ledger.sources.map(item => [item.sha256, item.credit]));
    for (const t of ledger.outputs) for (const layer of t.layers) layer.credit = credits.get(layer.sha256);
    const report = await (await fetch('./sfx_pack_audit_report.md')).text();
    const correlations = new Map();
    for (const line of report.split('\n')) {
        if (!line.startsWith('| ')) continue;
        const cells = line.split('|').map(s => s.trim());
        if (Object.hasOwn(pack.sfx, cells[1])) correlations.set(cells[1], cells[8]);
    }
    for (const name of ['全部', ...Object.keys(groups)]) {
        const button = element('button', name, $('groups'));
        button.setAttribute('aria-pressed', String(name === group));
        button.onclick = () => {
            group = name;
            for (const el of $('groups').children) el.setAttribute('aria-pressed', String(button === el));
            filterRows();
        };
    }
    for (const [name, ids] of Object.entries(groups)) {
        for (const id of ids.split(' ')) {
            const takes = ledger.outputs.filter(t => t.slotId === id);
            const first = takes[0];
            const row = element('tr', '', $('slots'));
            row.dataset.slot = id;
            const cell = element('td', '', row);
            const label = manifest.sfx[id].label;
            element('button', label, cell);
            element('code', id, cell);
            element('td', first.bus+' · '+(first.mixMode === 'layer' ? '叠层' : '替换'), row);
            element('td', [].concat(first.cooldownMs).join('–'), row);
            element('td', takes.length, row);
            rows.set(id, { row, group: name, takes, label, correlation: correlations.get(id) });
            row.onclick = () => select(id);
        }
    }
    select('gacha_shaker_clink');
    filterRows();
    $('readiness').textContent = '144 个变体 · 待启用';
    $('start').onclick = handle(start);
    $('volume').oninput = () => manager?.setSfxVolume(Number($('volume').value)/100);
    $('mute').onclick = handle(async () => {
        const sm = await start();
        $('mute').setAttribute('aria-pressed', String(sm.toggleMute()));
        $('mute').textContent = sm.muted ? '取消静音' : '静音';
    });
    $('stop').onclick = stop;
    $('cycle').onclick = handle(() => playVariants(rows.get(selected).takes));
    $('blind').onclick = handle(() => {
        const takes = rows.get(selected).takes;
        return playVariants([takes[Math.floor(Math.random()*takes.length)]], true);
    });
    document.querySelectorAll('[data-mode]').forEach(el => el.onclick = handle(() => audition(el.dataset.mode)));
    $('again').onclick = handle(() => audition(mode));
    $('burst').onclick = handle(async () => {
        if (burst) return stop();
        cancel();
        const token = generation;
        await start();
        if (token !== generation) return;
        $('burst').textContent = '停止连击';
        trigger(selected);
        burst = setInterval(() => trigger(selected), 1000/parseInt($('hz').value, 10));
    });
    for (const [button,id] of [['critical','combat_hit_critical'], ['warning','boss_warning']]) {
        $(button).onclick = handle(async () => { await start(); trigger(id); });
    }
}
function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    clearInterval(ticker);
    manager?.dispose();
}
window.addEventListener('pagehide', dispose, { once: true });
window.sfxLab = { get manager() { return manager; }, start, dispose, stop, rows, ready: init().catch(e => {
    $('readiness').textContent = e.message;
    throw e;
}) };
