import { restorePegType, setModulePegState } from './pinboard_modules.js';

function addPegs(game, type, count, level = 1) {
    if (type === 'lightning') return;
    const available = game.pegs.filter(peg => Number.isInteger(peg.moduleSlotIdx)
        && peg.shape !== 'barrier' && peg.type === 'normal');
    for (let n = 0; n < count && available.length; n++) {
        const [peg] = available.splice(Math.floor(Math.random() * available.length), 1);
        peg.type = type;
        peg.level = level;
        setModulePegState(game.currentModuleLayout[peg.moduleSlotIdx], peg, {
            type, level, source: 'stage-bonus',
        });
    }
}

// A resize, shape change, save recovery or wash can rebuild the same board
// repeatedly. Only entering a different batch grants its peg bonuses.
export function applyPinboardStageBonuses(game, cfg, starterSeededNow) {
    for (const peg of game.pegs || []) restorePegType(peg);
    if (game._runStateRestoreActive || game.phase !== 'gathering' || (!game.workshopState?.active && !game._isTutorialRun)) return;
    const stage = game.workshopState?.packageId || String(game.round);
    if (game.pinboardBonusStage === stage) return;
    game.pinboardBonusStage = stage;
    if (starterSeededNow) return;

    const pink = game.pegs.filter(peg => peg.type === 'pink').length;
    addPegs(game, 'pink', Math.max(0, (game.pinkPegCount || 0) - pink));
    if (game.pinboardStartUpgradesApplied) return;
    if (game._isTutorialRun) {
        addPegs(game, 'wind', game._tutorialInitWindPegs || 0, 3);
        addPegs(game, 'flying_sword', game._tutorialInitSwordPegs || 0, 3);
    }
    addPegs(game, 'wind', cfg.initWindPegs || 0);
    addPegs(game, 'flying_sword', cfg.initSwordPegs || 0);
    game.pinboardStartUpgradesApplied = true;
}
