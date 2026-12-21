import { MARBLE_SHOP_RARITIES, MARBLE_SHOP_RARITY_BY_ID, rollMarbleShopRarity } from '../marble_shop_data.js';
import { MODULE_DEFS, getModuleInstance, getActiveModuleSlotSet, setModulePegState } from '../pinboard_modules.js';
import { CONFIG } from '../config.js';
import { commitFragmentSpend, SHOP_ALLOWED_ATTR_TYPES, getPaidPegInfusionPrice } from '../data/run_economy_config.js';
import * as pinboards from '../pinboard_collection.js';

export const PINBOARD_SHOP_PRICE = Object.freeze({ pack: 15, cleaner: 8 });
const PINBOARD_RARITIES = MARBLE_SHOP_RARITIES.map(tier => tier.id);

function pinboardRarityName(rarity) {
    return rarity === 'legendary' ? '传说' : MARBLE_SHOP_RARITY_BY_ID[rarity]?.label || '普通';
}

function pinboardName(board) {
    return MODULE_DEFS[board?.id]?.name || '钉盘';
}

function pinboardDescription({ board, installed, slot }) {
    const placement = installed ? `已装 · 第 ${slot} 槽` : `收纳 · 第 ${slot} 件`;
    return `${pinboardName(board)} · ${pinboardRarityName(board.rarity)} · ${placement}`;
}

export function buyPinboardShopItem(game, kind, { rng = Math.random } = {}) {
    const price = PINBOARD_SHOP_PRICE[kind];
    if (!Object.hasOwn(PINBOARD_SHOP_PRICE, kind) || !game._runId || game.gameOver
        || game._marbleShopBuyInFlight) return { ok: false, reason: 'unavailable' };
    const balance = Number(game.runFragments) || 0;
    if (balance < price) return { ok: false, reason: 'funds' };
    if (!game.sys_getRunSavePoint?.()) return { ok: false, reason: 'checkpoint_missing' };
    game._marbleShopBuyInFlight = true;
    const field = kind === 'pack' ? 'pinboardPacks' : 'pinboardCleaners';
    const before = game[field];
    const wasPresent = Object.hasOwn(game, field);
    let committed = false;
    try {
        const result = kind === 'pack'
            ? pinboards.grantPinboardPack(game, rollMarbleShopRarity(rng).id, { deferSave: true })
            : { ok: true };
        if (!result.ok) return result;
        if (kind === 'cleaner') game.pinboardCleaners = (game.pinboardCleaners || 0) + 1;
        game.runFragments = balance - price;
        committed = game.sys_saveRunState?.() === true;
        if (!committed) return { ok: false, reason: 'storage_failed' };
        game.ui_updateMetaCurrency?.();
        return result;
    } catch (error) {
        console.error('[MarbleShop] 钉盘购买写入失败:', error);
        return { ok: false, reason: 'storage_failed' };
    } finally {
        if (!committed) {
            game.runFragments = balance;
            if (wasPresent) game[field] = before;
            else delete game[field];
        }
        game._marbleShopBuyInFlight = false;
    }
}

function pinboardFailureMessage(reason) {
    if (reason === 'unsafe_phase') return '请在研磨待投时操作。';
    if (reason === 'storage' || reason === 'storage_failed') return '操作未保存，物品没有消耗。请重试。';
    return typeof reason === 'string' && /\p{Script=Han}/u.test(reason) ? reason : '当前无法完成操作，请重试。';
}

const pegLabels = { normal: '白钉', damage: '增幅', bounce: '弹射', pierce: '穿透', scatter: '散射',
    pyro: '火焰', cryo: '冰霜', venom: '剧毒' };
const infusionTypes = SHOP_ALLOWED_ATTR_TYPES.filter(type => Object.hasOwn(pegLabels, type));

function infusionSites(game) {
    const { layout } = pinboards.getPinboardCollection(game);
    const active = getActiveModuleSlotSet(game.unlockedModuleSlots ?? CONFIG.gameplay.moduleDefaultSlots, layout.length);
    return (game.pegs || []).filter(peg => active.has(peg.moduleSlotIdx)
        && getModuleInstance(layout[peg.moduleSlotIdx]) && Number.isInteger(peg.modulePegIdx)
        && (peg.shape ?? 'circle') === 'circle' && Object.hasOwn(pegLabels, peg.type));
}

export function buyPaidPegInfusion(game, peg, attr) {
    if (game.sys_getRunSavePoint?.() !== 'gathering_idle' || !infusionSites(game).includes(peg)
        || !infusionTypes.includes(attr)) return false;
    const level = peg.type === attr ? (peg.level || 1) + 1 : 1;
    const paid = game.runPaidPegInfusions || 0;
    const layout = structuredClone(game.currentModuleLayout);
    const state = { type: attr, level, infusedRuneId: null, fusionSourceLevel: null };
    setModulePegState(layout[peg.moduleSlotIdx], peg, { ...state, source: 'fragment' });
    // The live peg and its installed module are serialized separately.
    const before = Object.fromEntries(Object.keys(state).map(key => [key, peg[key]]));
    Object.assign(peg, state);
    const ok = commitFragmentSpend(game, getPaidPegInfusionPrice(paid),
        { currentModuleLayout: layout, runPaidPegInfusions: paid + 1 });
    if (!ok) Object.assign(peg, before);
    else {
        game.ui_updateMetaCurrency?.();
        game.workshop_syncPegSummary?.();
    }
    return ok;
}

export function createPinboardShopPage({ element, button, renderShopTab, putStatus, statusMessage }) {
    function finishPinboardAction(game, session, result, receipt, focusId) {
        if (result?.ok) {
            renderShopTab(game, session);
            (document.getElementById(focusId) || session.tabs.pinboards).focus();
        }
        putStatus(session, result?.ok ? receipt : pinboardFailureMessage(result?.reason));
    }

    function renderPinboardShelf(game, session, view, canEdit) {
        const shelf = element('section', { className: 'marble-shop-board-group' });
        shelf.append(element('h4', { text: '我的钉盘券' }));
        if (!view.packs.length) shelf.append(element('p', { text: '暂无钉盘券。' }));
        view.packs.forEach((pack, index) => {
            const name = pinboardRarityName(pack.rarity);
            const open = button(`开 ${name}券`, () => {
                const result = pinboards.openPinboardPack(game, pack.uid);
                finishPinboardAction(game, session, result,
                    `获得 ${name}钉盘：${pinboardName(result.module)}，已放入收纳。`, 'marble-shop-pinboard-inventory');
            }, { disabled: !canEdit });
            open.id = `marble-shop-open-ticket-${index}`;
            const row = element('div', { className: 'marble-shop-board-row' });
            row.append(element('span', { text: `${name}钉盘券 · 开出同级钉盘` }), open);
            shelf.append(row);
        });
        return shelf;
    }

    function renderPinboardShape(game, session, board) {
        const options = pinboards.getPinboardShapeOptions(game, board.uid);
        const control = element('div', { className: 'marble-shop-shape-panel' });
        if (!options.length) {
            control.append(element('small', { text: '此钉盘当前没有可切换的形制。' }));
            return control;
        }
        const group = element('div', {
            className: 'marble-shop-shape-options', role: 'radiogroup', 'aria-label': '新钉盘形制',
        });
        let selectedIndex = 0;
        function choose(index) {
            selectedIndex = index;
            choices.forEach((choice, i) => {
                choice.setAttribute('aria-checked', String(i === index));
                choice.tabIndex = i === index ? 0 : -1;
            });
            choices[index].focus();
        }
        const choices = options.map((option, index) => {
            const choice = button(option.name, () => choose(index));
            choice.setAttribute('role', 'radio');
            choice.setAttribute('aria-checked', String(index === selectedIndex));
            choice.tabIndex = index === selectedIndex ? 0 : -1;
            choice.value = option.id;
            choice.addEventListener('keydown', event => {
                const last = options.length - 1;
                const next = {
                    ArrowLeft: index === 0 ? last : index - 1,
                    ArrowUp: index === 0 ? last : index - 1,
                    ArrowRight: index === last ? 0 : index + 1,
                    ArrowDown: index === last ? 0 : index + 1,
                    Home: 0, End: last,
                }[event.key];
                if (next === undefined) return;
                event.preventDefault();
                event.stopPropagation();
                choose(next);
            });
            return choice;
        });
        group.append(...choices);
        const change = button('确认切换', () => {
            const result = pinboards.changePinboardShape(game, board.uid, options[selectedIndex].id);
            if (result.ok) session.shapeUid = null;
            const newBoard = result.module;
            const hasAttribute = state => state?.type && state.type !== 'normal';
            const overflow = (newBoard?.pegStateOverflow || []).filter(hasAttribute).length;
            const inherited = Object.values(newBoard?.pegStates || {}).filter(hasAttribute).length + overflow;
            finishPinboardAction(game, session, result,
                `已切换为${pinboardName(newBoard)}。继承 ${inherited} 处属性，其中暂存 ${overflow} 处。`, 'marble-shop-pinboard-inventory');
        });
        control.append(element('small', { text: `${pinboardName(board)} → 新形制。钉属性随位置继承，放不下的暂存。` }), group, change);
        return control;
    }

    function renderPinboardInventory(game, session, view, canEdit) {
        const inventory = element('section', { className: 'marble-shop-board-group', id: 'marble-shop-pinboard-inventory', tabindex: '-1' });
        inventory.append(element('h4', { text: '我的钉盘' }));
        const rows = [
            ...view.layout.flatMap((board, index) => board?.uid ? [{ board, installed: true, slot: index + 1 }] : []),
            ...view.inventory.flatMap((board, index) => board?.uid ? [{ board, installed: false, slot: index + 1 }] : []),
        ];
        const known = new Set(rows.map(({ board }) => board.uid));
        session.pinboardSelection = new Set([...session.pinboardSelection].filter(uid => known.has(uid)));
        const selection = session.pinboardSelection;
        const selected = rows.filter(({ board }) => selection.has(board.uid));
        const first = selected[0]?.board;
        const tier = PINBOARD_RARITIES.indexOf(first?.rarity);
        const rewardTier = selected.length === 3 && tier >= 0 ? PINBOARD_RARITIES[tier + 1] : null;
        rows.forEach((entry, index) => {
            const { board } = entry;
            const row = element('div', { className: 'marble-shop-board-row' });
            const check = element('input', { type: 'checkbox', id: `marble-shop-module-${index}` });
            check.dataset.moduleUid = board.uid;
            check.checked = selection.has(board.uid);
            check.disabled = !canEdit || !check.checked
                && (selection.size >= 3 || board.rarity === 'legendary' || (first != null && first.rarity !== board.rarity));
            check.addEventListener('change', () => {
                if (check.checked) selection.add(board.uid);
                else selection.delete(board.uid);
                renderShopTab(game, session);
                document.getElementById(check.id)?.focus();
            });
            const label = element('label', { className: 'marble-shop-board-choice' });
            label.append(check, element('span', { text: pinboardDescription(entry) }));
            const shape = button('切换形制', () => {
                session.shapeUid = session.shapeUid === board.uid ? null : board.uid;
                renderShopTab(game, session);
                (session.main.querySelector('[role="radio"][aria-checked="true"]') || document.getElementById(shape.id))?.focus();
            }, { disabled: !canEdit });
            shape.id = `marble-shop-shape-${index}`;
            shape.setAttribute('aria-expanded', String(session.shapeUid === board.uid));
            row.append(label, shape);
            inventory.append(row);
            if (canEdit && session.shapeUid === board.uid) inventory.append(renderPinboardShape(game, session, board));
        });
        const summary = element('div', { id: 'marble-shop-fuse-summary', role: 'group', 'aria-label': '合成材料和结果' });
        summary.append(element('p', { text: `已选 ${selected.length}/3。选择三块同稀有度钉盘，传说不可再合成。` }));
        if (selected.length) {
            const materials = element('ol', { id: 'marble-shop-fuse-materials', 'aria-label': '本次消耗的钉盘' });
            for (const entry of selected) materials.append(element('li', {
                text: pinboardDescription(entry), 'data-module-uid': entry.board.uid,
            }));
            summary.append(materials);
        }
        if (rewardTier) {
            const installed = rows.filter(entry => entry.installed).length;
            const remaining = installed - selected.filter(entry => entry.installed).length;
            summary.append(
                element('p', {
                    id: 'marble-shop-fuse-installed', text: `实装 ${installed} → ${remaining} 块`,
                    'data-before': installed, 'data-after': remaining,
                }),
                element('p', {
                    id: 'marble-shop-fuse-reward', text: `获得 1 张${pinboardRarityName(rewardTier)}钉盘券`,
                    'data-rarity': rewardTier,
                }),
            );
        }
        const confirmLabel = rewardTier ? `确认消耗 3 块，合成${pinboardRarityName(rewardTier)}钉盘券` : '确认合成';
        const fuse = button(confirmLabel, () => {
            const result = pinboards.fusePinboardModules(game, [...selection]);
            if (result.ok) selection.clear();
            finishPinboardAction(game, session, result, `已合成 ${pinboardRarityName(result.pack?.rarity)}钉盘券。`, 'marble-shop-open-ticket-0');
        }, { disabled: !canEdit || !rewardTier, primary: true });
        fuse.id = 'marble-shop-fuse';
        fuse.setAttribute('aria-describedby', 'marble-shop-fuse-summary');
        inventory.append(summary, fuse);
        return inventory;
    }

    function renderPinboardCleaner(game, session, view, canEdit, canPurchase) {
        const clean = element('section', { className: 'marble-shop-board-group' });
        const tools = view.cleaners ?? game.pinboardCleaners ?? 0;
        const count = pinboards.countCleanablePinboardPegs(game);
        clean.append(element('h4', { text: `清洗工具 · 持有 ${tools} 个` }));
        const buy = button(`买 1 个 · ${PINBOARD_SHOP_PRICE.cleaner} 局内碎片`, () => buyPinboard(game, session, 'cleaner'),
            { disabled: !canPurchase || game.runFragments < PINBOARD_SHOP_PRICE.cleaner });
        buy.id = 'marble-shop-buy-cleaner';
        clean.append(buy);
        if (!session.confirmCleaner) {
            const start = button('使用清洗工具', () => {
                session.confirmCleaner = true;
                renderShopTab(game, session);
                session.main.querySelector('#marble-shop-clean-cancel')?.focus();
            }, { disabled: !canEdit || tools < 1 || count < 1 });
            start.id = 'marble-shop-clean';
            clean.append(start);
            if (canEdit && count < 1) clean.append(element('small', { text: '已装钉盘没有可清洗的属性。' }));
            return clean;
        }
        const names = view.layout.filter(board => board?.uid).map(pinboardName).join('、');
        clean.append(element('p', { text: `清空已装的${names}共 ${count} 处钉属性，含自带属性。保留形制和机关。收纳盘不受影响。` }));
        const confirm = element('div', { className: 'marble-shop-board-row' });
        const cancel = button('取消', () => {
            session.confirmCleaner = false;
            renderShopTab(game, session);
            session.main.querySelector('#marble-shop-clean')?.focus();
        });
        cancel.id = 'marble-shop-clean-cancel';
        const apply = button('确认清洗 · 用 1 个', () => {
            const result = pinboards.cleanPinboard(game);
            if (result.ok) session.confirmCleaner = false;
            finishPinboardAction(game, session, result, `已清除 ${result.cleared} 处钉属性，使用 1 个清洗工具。`, 'marble-shop-buy-cleaner');
        }, { disabled: !canEdit || tools < 1 || count < 1, primary: true });
        apply.id = 'marble-shop-clean-confirm';
        confirm.append(cancel, apply);
        clean.append(confirm);
        return clean;
    }

    function buyPinboard(game, session, kind) {
        const result = game.ui_buyPinboardShopItem(kind);
        const receipt = kind === 'pack' ? `已获得 ${pinboardRarityName(result.pack?.rarity)}钉盘券。` : '已购买 1 个清洗工具。';
        const focusId = kind === 'pack' ? 'marble-shop-buy-pinboard' : 'marble-shop-buy-cleaner';
        finishPinboardAction(game, session, result.ok ? result : { ...result, reason: statusMessage(result) }, receipt, focusId);
    }

    function renderInfusion(game, session, canEdit) {
        const panel = element('div', { className: 'marble-shop-infusion' });
        panel.append(element('h3', { text: '碎片点金 / 升阶属性钉' }));
        const sites = infusionSites(game);
        if (!canEdit || !sites.length) {
            panel.append(element('small', { text: '在研磨台待投时可为已安装的圆钉点金。' }));
            return panel;
        }
        const price = getPaidPegInfusionPrice(game.runPaidPegInfusions);
        let target = sites[0];
        let attr = infusionTypes.includes(target.type) ? target.type : 'damage';
        const preview = element('small', { 'aria-live': 'polite' });
        const submit = button(`点金 · ${price} 碎片`, () => {
            if (price !== getPaidPegInfusionPrice(game.runPaidPegInfusions)) return;
            if (!buyPaidPegInfusion(game, target, attr)) return putStatus(session, '点金未保存，碎片未扣除。');
            finishPinboardAction(game, session, { ok: true }, `已点金 · ${pegLabels[attr]} Lv.${target.level}`, submit.id);
        }, { disabled: (game.runFragments || 0) < price, primary: true });
        submit.id = 'marble-shop-infuse-peg';
        const controls = [];
        const sync = () => {
            for (const [btn, value] of controls) btn.setAttribute('aria-pressed', String(value === attr || value === target));
            const next = target.type === attr ? (target.level || 1) + 1 : 1;
            preview.textContent = `${pegLabels[target.type]} Lv.${target.level || 1} → ${pegLabels[attr]} Lv.${next} · 同属性升阶，换属性从一级开始`;
        };
        for (const entries of [sites, infusionTypes]) {
            const row = element('div', { className: 'marble-shop-infusion-options' });
            for (const value of entries) {
                const isPeg = entries === sites;
                const label = isPeg ? `盘${value.moduleSlotIdx + 1} · 钉${value.modulePegIdx + 1} ${pegLabels[value.type]}` : pegLabels[value];
                const btn = button(label, () => {
                    if (isPeg) target = value;
                    else attr = value;
                    sync();
                });
                controls.push([btn, value]);
                row.append(btn);
            }
            panel.append(row);
        }
        sync();
        panel.append(preview, submit);
        return panel;
    }

    function renderPinboards(game, session) {
        const section = element('section', { className: 'marble-shop-section', 'aria-labelledby': 'marble-shop-pinboards-title' });
        const view = pinboards.getPinboardCollection(game);
        const savePoint = game.sys_getRunSavePoint?.();
        const canPurchase = !!savePoint;
        const canEdit = savePoint === 'gathering_idle';
        section.append(element('h3', { id: 'marble-shop-pinboards-title', text: '抽钉盘' }));
        const buy = button(`抽 1 张钉盘券 · ${PINBOARD_SHOP_PRICE.pack} 局内碎片`, event => {
            if (event.detail <= 1) buyPinboard(game, session, 'pack');
        }, { disabled: !canPurchase || game.runFragments < PINBOARD_SHOP_PRICE.pack, primary: true });
        buy.id = 'marble-shop-buy-pinboard';
        const balance = Number(game.runFragments) || 0;
        const price = element('div', { className: 'marble-shop-board-row' });
        price.append(buy);
        if (balance >= PINBOARD_SHOP_PRICE.pack) {
            price.append(element('small', { text: `持有 ${balance} → 剩 ${balance - PINBOARD_SHOP_PRICE.pack}` }));
        }
        section.append(price, element('small', { text: MARBLE_SHOP_RARITIES.map(tier => `${pinboardRarityName(tier.id)} ${tier.chance}%`).join(' · ') }));
        if (!canPurchase) section.append(element('small', { text: '等当前动作结束并可保存时购买。' }));
        else if (game.runFragments < PINBOARD_SHOP_PRICE.pack) section.append(element('small', { text: `还差 ${PINBOARD_SHOP_PRICE.pack - (game.runFragments || 0)} 局内碎片。` }));
        if (!canEdit) section.append(element('small', { text: '钉盘的开券、合成、切换与清洗可在研磨台待投时操作。' }));
        section.append(
            renderPinboardShelf(game, session, view, canEdit),
            renderInfusion(game, session, canEdit),
            renderPinboardInventory(game, session, view, canEdit),
            renderPinboardCleaner(game, session, view, canEdit, canPurchase),
        );
        return section;
    }

    return renderPinboards;
}
