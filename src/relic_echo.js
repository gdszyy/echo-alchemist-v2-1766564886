import { RELIC_ECHO_RULE } from './config.js';
export { RELIC_ECHO_RULE } from './config.js';

// One deterministic award per newly compiled marble. Ties prefer elements.

export function relicEchoPreview(recipe) {
    const key = RELIC_ECHO_RULE.attributes.reduce((best, next) =>
        (recipe?.[next] || 0) > (recipe?.[best] || 0) ? next : best, RELIC_ECHO_RULE.attributes[0]);
    const before = recipe?.[key] || 0;
    return before >= RELIC_ECHO_RULE.threshold
        ? { key, before, after: before + RELIC_ECHO_RULE.bonus } : null;
}

export function applyRelicEcho(recipe) {
    if (recipe._echoReverberation) return recipe;
    const award = relicEchoPreview(recipe);
    if (!award) return recipe;
    recipe[award.key] = award.after;
    recipe._echoReverberation = { ...award, bonus: RELIC_ECHO_RULE.bonus };
    return recipe;
}
