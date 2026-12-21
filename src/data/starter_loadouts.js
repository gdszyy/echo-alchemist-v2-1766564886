// One permanent shell per rune column. Never share mutable recipes with a run.
function bullet(type, damage, attrs) {
    return Object.freeze({ _marbleType: type, rarity: 'rare', damage, finalHits: 0,
        bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, venom: 0, ...attrs });
}

export const STARTER_LOADOUTS = Object.freeze([
    Object.freeze({ id: 'heavy', name: '重弹连弹包', focus: '高伤反弹', bullets: Object.freeze([
        bullet('bounce', 8, { bounce: 3 }), bullet('damage', 10, { bounce: 2 }),
        bullet('bounce', 7, { bounce: 2, multicast: 1 }),
    ]) }),
    Object.freeze({ id: 'fan', name: '穿裂散射包', focus: '扇射穿阵', bullets: Object.freeze([
        bullet('scatter', 6, { pierce: 2, scatter: 2 }), bullet('pierce', 7, { pierce: 3, scatter: 1 }),
        bullet('scatter', 6, { pierce: 1, scatter: 3 }),
    ]) }),
    Object.freeze({ id: 'ignition', name: '元素引燃包', focus: '火冰雷轮击', bullets: Object.freeze([
        bullet('pyro', 6, { pyro: 3, bounce: 1 }), bullet('cryo', 6, { cryo: 3, pierce: 1 }),
        bullet('lightning', 6, { lightning: 3, scatter: 1 }),
    ]) }),
]);

export function applyStarterLoadout(game, loadoutId) {
    const pack = STARTER_LOADOUTS.find(item => item.id === loadoutId);
    if (!game || !pack || game.starterLoadoutChosen || game.gameOver || (game.round || 1) !== 1) return false;
    const baseMagazine = pack.bullets.map((recipe, index) => ({
        ...recipe, _marbleIndex: index,
        _workshopOrigin: { id: 'starter:' + pack.id + ':' + index, type: recipe._marbleType, runeSlots: [] },
    }));
    game.workshopRun = { ...game.workshopRun, baseMagazine, overlay: null };
    game.ammoQueue = structuredClone(baseMagazine);
    game.starterLoadoutId = pack.id;
    game.starterLoadoutChosen = true;
    return true;
}
