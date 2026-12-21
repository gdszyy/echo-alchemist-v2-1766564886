import { drawRelicChoices as drawOffer } from '../relic_choices.js';

// Preserve the generator's run_start route guarantees and keep the cap local
// to this offer. A display limit cannot enlarge the configured offer.
export function drawRelicChoices(game, options = {}, random = Math.random) {
    const choices = drawOffer(game, options, random);
    const limit = options.choiceLimit;
    return Number.isSafeInteger(limit) && limit > 0 ? choices.slice(0, limit) : choices;
}
