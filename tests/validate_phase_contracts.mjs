/**
 * validate_phase_contracts.mjs - Static contracts for phase cleanup and fate-moment return flow.
 *
 * Usage:
 *   node tests/validate_phase_contracts.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFENSE_CONTACT_TIMING } from '../src/data/defense_contact_timing.js';

globalThis.window ??= {};
globalThis.document ??= { getElementById: () => null };
const { hud_system } = await import('../src/ui/hud.js');
const { compileKnownAmmo } = await import('../src/combat/ammo_magazine.js');
const { ui_system } = await import('../src/ui_system.js');
const { CONFIG, RELIC_DB, getRelicGiftFragments } = await import('../src/config.js');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(relPath) {
    return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

function readPngSize(relPath) {
    const filePath = path.join(repoRoot, relPath);
    if (!fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
    return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
    };
}

let passed = 0;
let failed = 0;
const failures = [];

function check(condition, message) {
    if (condition) {
        passed++;
    } else {
        failed++;
        failures.push(message);
        console.log(`  x ${message}`);
    }
}

function has(source, pattern) {
    return typeof pattern === 'string' ? source.includes(pattern) : pattern.test(source);
}

console.log('===================================================');
console.log('  Phase cleanup and fate-moment contract validation');
console.log('===================================================\n');

const uiSystem = read('src/ui_system.js');
const gameSystem = read('src/game_system.js');
const gamePhase = read('src/game_phase.js');
const renderSystem = read('src/render_system.js');
const bitmapIcons = read('src/bitmap_icons.js');
const gameOver = read('src/ui/game_over.js');
const runShop = read('src/ui/run_shop.js');
const workshopHud = read('src/ui/workshop_hud.js');
const shop = read('src/ui/shop.js');
const runeLauncher = read('src/ui/rune_launcher.js');
const potionSpellContent = read('src/potion_spell_content.js');
const indexHtml = read('index.html');
const spawnSystem = read('src/spawn_system.js');
const combatSystem = read('src/combat_system.js');
const particles = read('src/effects/particles.js');
const pixiEffects = read('src/render/pixi_effect_adapter.js');
const audioSystem = read('src/audio.js');
const collisionSystem = read('src/combat/collision.js');
const projectile = read('src/entities/projectile.js');
const enemy = read('src/entities/enemy.js');
const core = read('src/core.js');
const config = read('src/config.js');
const calcUtils = read('src/calc_utils.js');
const systems = read('src/systems.js');
const enemyV2Metadata = read('src/data/enemy_v2_metadata.js');
const wavePresets = read('src/wave_presets.js');
const emitterGeometry = read('src/utils/emitter_geometry.js');
const targetingOverlayGenerator = read('scripts/generate_enemy_targeting_overlays.py');
const enemyVisualAssets = read('src/data/enemy_visual_assets.js');
const enemySpriteManifest = read('assets/sprites/enemies/enemy_sprite_manifest.json');

check(has(uiSystem, /ui_resetCombatPhaseHud\s*\(options\s*=\s*\{\}\)/), 'ui_resetCombatPhaseHud exists');
check(has(calcUtils, /calc_isEnemyInsideCombatWalls\s*\(enemy\)[\s\S]*sys_getCombatBounds[\s\S]*bottom\s*>\s*bounds\.top/), 'combat clear counting uses wall-intersection helper');
check(!has(gamePhase, /pos\.y\s*>\s*0\s*&&\s*this\.phase_isEnemyClearable/), 'combat clear checks no longer gate enemies by pos.y > 0');
check(!has(combatSystem, /unlockedSlots\.push\(['"]skill_point['"]\)/), 'skill recompute no longer injects pinboard skill_point slots');
check(has(combatSystem, /for\s*\(\s*const\s+baseSlot\s+of\s*\[\s*['"]multicast['"]\s*,\s*['"]skill_point['"]\s*\]\s*\)/), 'skill recompute initializes default multicast and skill_point base slots');
check(has(gamePhase, /type\s*===\s*['"]multicast['"]\s*\|\|\s*type\s*===\s*['"]skill_point['"]/), 'pinboard generation preserves default multicast and skill_point slots');
check(
    has(config, /id:\s*['"]relic_sage_apothecary['"][\s\S]{0,260}effect:\s*['"](?:unlock|enhance)_potion_alchemy['"]/) &&
    has(config, /const\s+POTION_SPELL_DB\s*=\s*\[[\s\S]*potion_frost_seal[\s\S]*potion_overload_vial/) &&
    has(config, /potionAlchemyFailRefundRatio:\s*0\.35/) &&
    has(config, /POTION_SPELL_DB,/),
    'sage apothecary relic and potion spell database are configured and exported'
);
check(
    has(shop, /relic\.effect\s*===\s*['"]unlock_potion_alchemy['"][\s\S]{0,260}potionAlchemyUnlocked\s*=\s*true/) &&
    has(runeLauncher, /ui_confirmPotionAlchemy\s*\(/) &&
    has(runeLauncher, /resolvePotionSpellContent\s*\(runes,\s*RUNEWORD_DB\)/) &&
    has(potionSpellContent, /resolvePotionSpellContent\s*\(selectedRunes\s*=\s*\[\],\s*runewordDb\s*=\s*\[\]\)/) &&
    has(potionSpellContent, /runeword_meltdown[\s\S]{0,120}potion_molten_flask/) &&
    has(indexHtml, /id=["']rune-tab-potion["'][\s\S]{0,120}ui_switchRuneTab\(['"]potion['"]\)/) &&
    has(indexHtml, /id=["']rune-potion-panel["'][\s\S]*id=["']potion-confirm-btn["']/),
    'sage apothecary unlocks the C4 spellContent alchemy table flow'
);
check(
    has(core, /potionAlchemyUnlocked\s*=\s*true/) &&
    has(gameSystem, /preparedPotionSpell:\s*this\.preparedPotionSpell/) &&
    has(gameSystem, /knownPotionSpellIds:\s*\(this\.knownPotionSpellIds\s*\|\|\s*\[\]\)\.slice\(\)/) &&
    has(gameSystem, /this\.potionAlchemyUnlocked\s*=\s*true/),
    'potion alchemy run state is initialized, saved, and restored'
);
check(
    has(runeLauncher, /ui_handlePotionAlchemyInterrupt\s*\(context\s*=\s*['"]manual['"][\s\S]*_ui_abortPotionAlchemyDraft\(context\)/) &&
    has(runeLauncher, /ui_closeRuneLauncher\s*\(options\s*=\s*\{\}\)[\s\S]{0,420}options\.interruptContext\s*\|\|\s*['"]close_launcher['"][\s\S]{0,120}confirm:\s*options\.force\s*!==\s*true/) &&
    has(runeLauncher, /const\s+leavingPotion\s*=\s*tab\s*!==\s*['"]potion['"][\s\S]{0,260}ui_handlePotionAlchemyInterrupt\(['"]switch_tab['"]\)/) &&
    has(gamePhase, /phase_startCombatPhase\s*\(\)\s*\{[\s\S]{0,260}ui_handlePotionAlchemyInterrupt\(['"]enter_combat['"]\)/) &&
    has(gameSystem, /sys_showRoundStartBanner\s*\(\)[\s\S]*ui_handlePotionAlchemyInterrupt\(['"]enter_combat['"]\)[\s\S]*return\s+false/) &&
    has(gameSystem, /this\._potionAlchemyDraft\.restoredFromSave\s*=\s*true/) &&
    has(runeLauncher, /const\s+currentCharges[\s\S]{0,260}(?:ui_showConfirmModal|window\.confirm)/),
    'potion alchemy C1 interruption and overwrite boundaries are guarded'
);
check(
    has(combatSystem, /combat_activatePotionSpell\s*\(\)/) &&
    has(combatSystem, /combat_applyPotionSpell\s*\(potionDef,\s*prepared\)/) &&
    has(combatSystem, /prepared\.charges\s*=\s*Math\.max\(0,\s*\(Number\(prepared\.charges\)\s*\|\|\s*0\)\s*-\s*1\)/) &&
    has(systems, /potionUnlocked[\s\S]{0,220}preparedPotion/) &&
    has(systems, /game\.combat_activatePotionSpell\(\)/),
    'prepared potion spells render in the skill bar and release without SP cost'
);
check(has(uiSystem, /ui_clearTransientOverlays\s*\(options\s*=\s*\{\}\)/), 'ui_clearTransientOverlays exists');
check(has(uiSystem, /ui_abandonRunToMeta\s*\(\)/), 'ui_abandonRunToMeta exists');
check(has(uiSystem, /if\s*\(this\.phase\s*!==\s*['"]combat['"]\)\s*\{\s*this\.ui_resetCombatPhaseHud\(\{\s*preserveStatusPanel:\s*this\.phase\s*===\s*['"]training['"]\s*\}\)/s), 'ui_updateUI resets combat HUD outside combat and preserves training status panel');
check(has(uiSystem, /const\s+terminalPhase\s*=\s*\[[^\]]*['"]meta['"][^\]]*['"]shop['"][^\]]*['"]truth_book['"][^\]]*['"]gameover['"][^\]]*\]\.includes\(this\.phase\)/s), 'terminal phases are centralized for transient overlay cleanup');
check(has(uiSystem, /if\s*\(terminalPhase\)\s*\{\s*this\.ui_clearTransientOverlays\(\{[\s\S]{0,180}keepRuneLauncher:\s*false[\s\S]{0,120}forceRuneLauncher:\s*true/s), 'terminal phases force-close transient launcher ownership');
check(has(uiSystem, /const\s+pcSidebarPhaseActive\s*=\s*\[[^\]]*['"]gathering['"][^\]]*['"]combat['"][^\]]*['"]selection['"][^\]]*['"]training['"][^\]]*\]\.includes\(this\.phase\)/s), 'PC sidebar whitelist includes only run phases and training');
check(
    has(systems, /id:\s*['"]boss_ouroboros_attachment_slots['"]/) &&
    has(systems, /setupOuroborosAttachmentSlotAcceptance/) &&
    has(systems, /advanceOuroborosAttachmentSlotAcceptance/) &&
    has(systems, /_applyOuroborosAttachment\(normalizedIndex,\s*game,\s*\{\s*feedback:\s*false\s*\}\)/) &&
    !has(systems, /setupOuroborosAttachmentSlotAcceptance[\s\S]{0,1600}_ouroborosSpawnEchoes/),
    'training ground previews Ouroboros attachment slot sprites on the boss ring without spawning moving orbit_echo minions'
);
check(has(uiSystem, /ui_isFateMomentPhase\s*\(\)\s*\{[^}]*this\.phase\s*===\s*['"]selection['"][^}]*fateMomentContext[^}]*active/s), 'ui_isFateMomentPhase maps active fate context onto selection phase');
check(has(uiSystem, /ui_abandonRunToMeta\s*\(\)\s*\{[^}]*ui_clearTransientOverlays/s), 'abandon run clears transient overlays');
check(has(uiSystem, /ui_abandonRunToMeta\s*\(\)\s*\{[\s\S]*phase_switchPhase\(['"]meta['"]\)/), 'abandon run returns to meta through phase_switchPhase');
check(has(uiSystem, /ui_openTruthBook\s*\(options\s*=\s*\{\}\)/), 'ui_openTruthBook accepts return-state options');
check(has(uiSystem, /this\.truthBookReturnState\s*=\s*options\.returnState\s*\|\|\s*defaultReturnState/), 'truth book records return state on open');
check(has(uiSystem, /const\s+returnState\s*=\s*this\.truthBookReturnState\s*\|\|\s*\{\s*phase:\s*['"]meta['"]\s*\}/), 'truth book close reads stored return state');
check(has(uiSystem, /if\s*\(targetPhase\s*===\s*['"]selection['"]\)[\s\S]*this\.selectionMode\s*=\s*returnState\.selectionMode[\s\S]*this\.fateMomentContext\s*=\s*\{\s*\.\.\.returnState\.fateMomentContext\s*\}/), 'truth book restores fate selection context');
check(has(uiSystem, /_meta_ensureResourceStore\s*\(\)/), 'meta resource store migration helper exists');
const account = {
    ...ui_system, saveData: { runeFragments: 6 }, runeInventory: [{ id: 'pyro' }],
    sys_saveData() {}, ui_updateMetaCurrency() {},
};
check(account.meta_getResourceCount('rune_fragments') === 6 && account.saveData.currency === 6
    && account.saveData.resources.rune_fragments === 6, 'legacy fragments are mirrored into the account resource store');
const purchaseDraft = { resources: { rune_fragments: 11, rune_pyro: 2 } };
check(account.meta_getResourceCount('rune_pyro', purchaseDraft) === 2
    && account.meta_getResourceCount('rune_pyro') === 0 && account.saveData.runeFragments === 6,
    'purchase previews read the selected account without adding run inventory');
check(account.meta_spendResource('rune_fragments', 2) && account.saveData.resources.rune_fragments === 4
    && account.saveData.runeFragments === 4 && account.saveData.currency === 4,
    'spending keeps both legacy account balances in sync');
check(has(uiSystem, /meta_addCurrency\s*\(amount,\s*resourceId\s*=\s*['"]rune_fragments['"]\)/), 'meta_addCurrency adds to unified rune fragment resource by default');
check(has(uiSystem, /document\.getElementById\(['"]meta-currency-value['"]\)\s*\|\|\s*document\.getElementById\(['"]meta-currency-display['"]\)/), 'meta currency UI updates the actual home screen currency element');
check(
    has(uiSystem, /let\s+enemyShieldLayers\s*=\s*0/) &&
    has(uiSystem, /enemyShieldLayers\s*\+=\s*shieldLayers/) &&
    has(uiSystem, /shieldCountEl\.innerText\s*=\s*String\(enemyShieldLayers\)/) &&
    has(indexHtml, /assets\/ui\/icons\/enemy_affixes\/affix_shield\.png[\s\S]{0,180}id=["']combat-shield-count["']/),
    'combat status shield metric shows enemy shield layers with the enemy shield affix icon'
);
check(
    has(enemy, /_DEFENSE_HUD_ICON_SRC\s*=\s*\{[\s\S]{0,160}shield:\s*['"]assets\/ui\/icons\/enemy_affixes\/affix_shield\.png['"][\s\S]{0,180}radiantAegis:\s*['"]assets\/ui\/icons\/enemy_affixes\/affix_radiantAegis\.png['"]/) &&
    has(enemy, /this\._drawDefenseHudBadges\(ctx,\s*w,\s*h\)[\s\S]{0,80}this\._drawStatusBadges\(ctx,\s*w,\s*h\)/) &&
    has(enemy, /_drawDefenseHudBadges\(ctx,\s*w,\s*h\)\s*\{[\s\S]{0,260}id:\s*['"]shield['"][\s\S]{0,420}id:\s*['"]radiantAegis['"]/) &&
    has(enemy, /_drawDefenseHudBadges\(ctx,\s*w,\s*h\)[\s\S]*_getAffixOverlayImage\(_DEFENSE_HUD_ICON_SRC\[item\.id\]\)[\s\S]*ctx\.drawImage\(icon\.img/) &&
    has(enemy, /ctx\.fillStyle\s*=\s*item\.color\s*\|\|\s*['"]#f8fafc['"]/) &&
    has(enemy, /ctx\.fillText\(item\.label,\s*countX,\s*midY\s*\+\s*0\.5\)/) &&
    !has(enemy, /badges\.push\(\{\s*text:\s*`盾/) &&
    !has(enemy, /badges\.push\(\{\s*text:\s*`彩/),
    'enemy-local shield and radiantAegis values are colored persistent icon HUD badges beside HP, not text-only hit feedback'
);
check(
    has(enemy, /energyArmor:\s*['"]assets\/ui\/icons\/enemy_affixes\/affix_energyArmor\.png['"]/) &&
    has(enemy, /phaseShield:\s*['"]assets\/ui\/icons\/enemy_affixes\/affix_phaseShield\.png['"]/) &&
    has(enemy, /livingArmor:\s*['"]assets\/ui\/icons\/enemy_affixes\/affix_livingArmor\.png['"]/) &&
    fs.existsSync(path.join(repoRoot, 'assets/ui/icons/enemy_affixes/affix_energyArmor.png')) &&
    fs.existsSync(path.join(repoRoot, 'assets/ui/icons/enemy_affixes/affix_phaseShield.png')) &&
    fs.existsSync(path.join(repoRoot, 'assets/ui/icons/enemy_affixes/affix_livingArmor.png')) &&
    has(enemySpriteManifest, /"energyArmor"\s*:\s*"affix_energyArmor\.png"/) &&
    has(enemySpriteManifest, /"phaseShield"\s*:\s*"affix_phaseShield\.png"/) &&
    has(enemySpriteManifest, /"livingArmor"\s*:\s*"affix_livingArmor\.png"/) &&
    has(enemyVisualAssets, /energyArmor:\s*['"]affix_energyArmor\.png['"]/) &&
    has(enemyVisualAssets, /phaseShield:\s*['"]affix_phaseShield\.png['"]/) &&
    has(enemyVisualAssets, /livingArmor:\s*['"]affix_livingArmor\.png['"]/) &&
    has(enemy, /pushDefenseItem\(['"]energyArmor['"],\s*this\.energyArmorShield\)/) &&
    has(enemy, /pushDefenseItem\(['"]livingArmor['"],\s*this\.livingArmorHp\)/) &&
    !has(enemy, /badges\.push\(\{\s*text:\s*`蓄\$\{Math\.ceil\(this\.energyArmorShield\)\}`/) &&
    !has(enemy, /badges\.push\(\{\s*text:\s*`甲\$\{pct\}%`/),
    'enemy-local numeric armor pools use persistent defense HUD badges and do not show percent armor status labels'
);
check(
    has(enemy, /_resolveDefenseImpactVector\(source\s*=\s*null\)[\s\S]{0,500}sourceVel\s*=\s*source\s*&&\s*\(source\.vel\s*\|\|\s*source\.velocity\)/) &&
    has(enemy, /return\s*\{\s*mode:\s*['"]directional['"][\s\S]{0,180}sideAngle[\s\S]{0,180}travelAngle/) &&
    has(enemy, /return\s*\{\s*mode:\s*['"]front['"][\s\S]{0,120}sideAngle:\s*-Math\.PI\s*\/\s*2/) &&
    has(enemy, /_triggerDefenseImpactFx\(['"]shield['"],\s*source/) &&
    has(enemy, /_triggerDefenseImpactFx\(['"]ward['"],\s*source/) &&
    has(enemy, /_triggerDefenseImpactFx\(['"]radiantAegis['"],\s*source/) &&
    has(enemy, /_triggerDefenseImpactFx\(['"]energyArmor['"],\s*source/) &&
    has(enemy, /_triggerDefenseImpactFx\(['"]phaseShield['"],\s*source/) &&
    has(enemy, /_triggerDefenseImpactFx\(['"]lowDamageImmune['"],\s*source/) &&
    has(enemy, /style:\s*['"]ward['"]/) &&
    has(enemy, /style:\s*['"]radiant['"]/) &&
    has(enemy, /style:\s*['"]energy['"]/) &&
    has(enemy, /style:\s*['"]living['"]/) &&
    has(enemy, /style:\s*['"]phase['"]/) &&
    has(enemy, /style:\s*['"]shell['"]/) &&
    has(enemy, /const\s+traceEnergyCurtain\s*=\s*\(xOffset\s*=\s*0,\s*spanScale\s*=\s*1,\s*depthScale\s*=\s*1\)/) &&
    has(enemy, /const\s+drawWavefront\s*=\s*\(offset,\s*spanScale,\s*alphaMult,\s*color,\s*lineMult\s*=\s*1\)/) &&
    has(enemy, /ctx\.quadraticCurveTo\(depth[\s\S]{0,260}ctx\.quadraticCurveTo\(depth/) &&
    has(enemy, /ctx\.ellipse\(0,\s*0,\s*rx,\s*ry/) &&
    has(enemy, /if\s*\(perfLevel\s*!==\s*['"]low['"]\)\s*\{[\s\S]{0,220}createLinearGradient\(-depth\s*\*\s*0\.58,\s*0,\s*depth\s*\*\s*1\.12,\s*0\)/) &&
    has(enemy, /palette\.gradientHit\s*\|\|\s*palette\.ray\s*\|\|\s*palette\.stroke/) &&
    has(enemy, /rayCount\s*=\s*options\.rayCount\s*\|\|\s*\(perfLevel\s*===\s*['"]low['"]\s*\?\s*3\s*:\s*6\)/) &&
    has(enemy, /const\s+veinCount\s*=\s*perfLevel\s*===\s*['"]low['"]\s*\?\s*4\s*:\s*7/) &&
    has(enemy, /ctx\.bezierCurveTo\(-depth\s*\*\s*0\.02[\s\S]{0,180}depth\s*\*\s*0\.46/) &&
    has(enemy, /const\s+ribCount\s*=\s*perfLevel\s*===\s*['"]low['"]\s*\?\s*4\s*:\s*6/) &&
    has(enemy, /_DEFENSE_TREE_SHIELD_MEMBRANE_SRCS\s*=\s*\[[\s\S]{0,360}overlay_defense_tree_shield_membrane/) &&
    has(enemy, /kind\s*===\s*['"]livingArmor['"][\s\S]{0,160}_DEFENSE_TREE_SHIELD_MEMBRANE_SRCS/) &&
    has(enemy, /flipX:\s*!isTree/) &&
    has(enemy, /ctx\.scale\(layer\.flipX\s*===\s*false\s*\?\s*1\s*:\s*-1,\s*1\)/) &&
    has(enemy, /style\s*===\s*['"]living['"]\s*\?\s*['"]livingArmor['"]/) &&
    !has(enemy, /drawBreakCuts\(['"]livingArmor['"]/) &&
    has(enemy, /palette\.ray\s*\|\|\s*palette\.stroke/) &&
    has(enemy, /palette\.pressure\s*\|\|\s*palette\.stroke/) &&
    DEFENSE_CONTACT_TIMING.livingArmor.break === 30 &&
    DEFENSE_CONTACT_TIMING.phaseShield.block === 26 &&
    DEFENSE_CONTACT_TIMING.lowDamageImmune.block === 14 &&
    has(enemy, /_livingArmorBreakTimer\s*=\s*DEFENSE_CONTACT_TIMING\.livingArmor\.break[\s\S]{0,160}_triggerDefenseImpactFx\(['"]livingArmor['"],\s*source,\s*DEFENSE_CONTACT_TIMING\.livingArmor\.break,\s*\{\s*break:\s*true/) &&
    has(enemy, /_phaseShieldBlockTimer\s*=\s*Math\.max\(\s*this\._phaseShieldBlockTimer\s*\|\|\s*0,\s*DEFENSE_CONTACT_TIMING\.phaseShield\.block\s*\)/) &&
    has(enemy, /_lowDamageImmuneBlockTimer\s*=\s*Math\.max\(\s*this\._lowDamageImmuneBlockTimer\s*\|\|\s*0,\s*DEFENSE_CONTACT_TIMING\.lowDamageImmune\.block\s*\)/),
    'defense block feedback records projectile-facing direction, falls back to front-facing energy shields, and keeps all shield-like types visually distinct'
);
check(
    has(enemy, /_triggerShieldAssimilationFx\(source\s*=\s*null,\s*duration\s*=\s*22\)/) &&
    has(enemy, /_drawShieldAssimilationFeedback\(ctx,\s*w,\s*h,\s*r,\s*perfLevel\s*=\s*['"]high['"]\)/) &&
    has(enemy, /_shieldAssimilationTimer\s*>\s*0/) &&
    has(enemy, /target\._grantShieldLayer\(1,\s*\{\s*cause:\s*['"]radiantAegis['"],\s*source:\s*this,\s*duration:\s*24\s*\}\)/) &&
    !has(enemy, /target\._triggerDefenseImpactFx\(['"]radiantAegis['"],\s*null,\s*18\)/),
    'radiantAegis shield spread uses a separate target-side shield assimilation effect instead of radiant block feedback'
);
check(
    has(enemy, /const\s+makeDamageResult\s*=\s*\(hpDamage,\s*extra\s*=\s*\{\}\)\s*=>\s*\{[\s\S]{0,520}hpDamage:\s*safeHpDamage[\s\S]{0,260}blockedDamage:\s*safeBlockedDamage[\s\S]{0,220}blockedBy:\s*resultBlockedBy[\s\S]{0,180}defenseBlocked:/) &&
    has(enemy, /recordDefenseBlock\(['"]ward['"],\s*absorbed\)/) &&
    has(enemy, /recordDefenseBlock\(['"]livingArmor['"],\s*armorDamage\)/) &&
    has(enemy, /const\s+isElementalHit\s*=\s*!!\(cfg\s*&&[\s\S]{0,260}cfg\.wind/) &&
    has(enemy, /const\s+armorShouldCatchHit\s*=\s*!!cfg\s*&&\s*actualDamage\s*>\s*0\s*&&\s*\(isPierce\s*\|\|\s*isBounceHit\s*\|\|\s*!isElementalHit\)/) &&
    has(enemy, /if\s*\(armorShouldCatchHit\)\s*\{[\s\S]{0,1800}return\s+makeDamageResult\(0,\s*\{\s*livingArmorBlocked:\s*true,\s*blockedBy:\s*['"]livingArmor['"]\s*\}\)/) &&
    has(enemy, /recordDefenseBlock\(['"]energyArmor['"],\s*absorbed\)/) &&
    has(enemy, /recordDefenseBlock\(['"]radiantAegis['"],\s*absorbed\)/) &&
    has(enemy, /const\s+shieldKind\s*=\s*isPhaseShieldBlock\s*\?\s*['"]phaseShield['"]\s*:\s*['"]shield['"]/) &&
    has(enemy, /recordDefenseBlock\(shieldKind,\s*shieldBlocked\)/) &&
    has(enemy, /recordDefenseBlock\(['"]lowDamageImmune['"],\s*actualDamage\)/),
    'Enemy.takeDamage returns unified hp/block damage metadata for every shield-like defense layer'
);
check(
    has(combatSystem, /const\s+hpDamage\s*=\s*damageResult\.hpDamage\s*\?\?\s*damageResult\.actualDamage\s*\?\?\s*0/) &&
    has(combatSystem, /const\s+blockLabels\s*=\s*\{[\s\S]{0,420}phaseShield:[\s\S]{0,120}radiantAegis:[\s\S]{0,120}energyArmor:[\s\S]{0,120}livingArmor:[\s\S]{0,120}lowDamageImmune:/) &&
    has(combatSystem, /damageResult\.defenseBlocked\s*\|\|\s*\(damageResult\.blockedDamage\s*\|\|\s*0\)\s*>\s*0/) &&
    has(combatSystem, /const\s+spawnPrimaryHitImpact\s*=\s*\(\)\s*=>\s*\{[\s\S]*spawn_(?:createParticle|pushParticleWithLimit)/) &&
    has(combatSystem, /const\s+blockedByDefense\s*=\s*!!\(damageResult\.defenseBlocked\s*\|\|\s*\(damageResult\.blockedDamage\s*\|\|\s*0\)\s*>\s*0\s*\|\|\s*damageResult\.blockedBy\)/) &&
    has(combatSystem, /const\s+actualDmg\s*=\s*damageResult\.hpDamage\s*\?\?\s*damageResult\.actualDamage\s*\?\?\s*0[\s\S]{0,220}if\s*\(actualDmg\s*>\s*0\s*&&\s*!blockedByDefense\)\s*\{[\s\S]{0,80}spawnPrimaryHitImpact\(\)/) &&
    has(combatSystem, /if\s*\(this\.showDamageNumbers\)\s*\{[\s\S]{0,100}if\s*\(actualDmg\s*>\s*0\)[\s\S]{0,420}if\s*\(hitFeedback\)[\s\S]{0,220}actualDmg\s*>\s*0\s*\?\s*\(isCrit\s*\?\s*36\s*:\s*24\)\s*:\s*10/),
    'combat hit feedback shows shield-block labels while primary hit particles only play when no defense layer blocked the projectile'
);
check(
    has(combatSystem, /const\s+swordHpDamage\s*=\s*swordResult\.hpDamage\s*\?\?\s*swordResult\.actualDamage\s*\?\?\s*0[\s\S]{0,160}combat_recordDamage\(swordHpDamage/) &&
    has(combatSystem, /const\s+spreadHpDamage\s*=\s*spreadResult\.hpDamage\s*\?\?\s*spreadResult\.actualDamage\s*\?\?\s*0[\s\S]{0,160}combat_recordDamage\(spreadHpDamage/) &&
    has(combatSystem, /const\s+hpDamage\s*=\s*result\.hpDamage\s*\?\?\s*result\.actualDamage\s*\?\?\s*0[\s\S]{0,520}末日/) &&
    has(enemy, /const\s+damageResult\s*=\s*victim\.takeDamage\(99999,\s*null,\s*false,\s*\{\s*enemyAttack:\s*true\s*\}\)[\s\S]{0,80}if\s*\(damageResult\.killed\)/) &&
    !has(enemy, /const\s+isDead\s*=\s*victim\.takeDamage/),
    'secondary damage and execute call sites consume takeDamage.hpDamage/killed instead of raw requested damage or truthy result objects'
);

check(has(gameSystem, /_proceedToFateMomentSelection\s*\(\)\s*\{[\s\S]*this\.fateMomentContext\s*=\s*\{[\s\S]*active:\s*true/), '_proceedToFateMomentSelection activates fateMomentContext');
check(has(gameSystem, /resources:\s*\{\s*rune_fragments:\s*0\s*\}/), 'persistent save defaults include unified resource store');
check(has(gameSystem, /if\s*\(typeof\s+this\._meta_ensureResourceStore\s*===\s*['"]function['"]\)\s*this\._meta_ensureResourceStore\(\)/), 'save load migrates legacy resource fields');
check(has(gameSystem, /ui_showRelicSelection\(\{\s*resumeTarget:\s*['"]round_start_resolver['"]/), 'round-start reward resolver opens relic overlay with resume target');
check(has(gameSystem, /wavePresetUsage/), 'wave preset usage is persisted in run save state');
check(has(gameSystem, /wavePresetRoundUsed/), 'wave preset round lock is persisted in run save state');
check(has(gameSystem, /phase:\s*this\.phase\s*\|\|\s*['"]meta['"]/), 'run save state persists the active phase');
check(has(gameSystem, /marblesPool:\s*marblesPoolData/), 'run save state persists selection marble candidates');
check(has(gameSystem, /selectedMarbles:\s*\(this\.selectedMarbles\s*\|\|\s*\[\]\)\.slice\(\)/), 'run save state persists selected marble indices');
check(has(gameSystem, /const\s+savedPhase\s*=\s*state\.phase\s*\|\|\s*null/), 'run load reads the saved active phase');
check(has(gameSystem, /this\.marblesPool\s*=\s*state\.marblesPool\.map\(m\s*=>\s*\{[\s\S]*new\s+MarbleDefinition\(m\.type\s*\|\|\s*['"]bounce['"]\)/), 'run load restores saved marble candidates as MarbleDefinition instances');
check(has(gameSystem, /const\s+shouldRestoreSelection\s*=\s*savedPhase\s*===\s*['"]selection['"][\s\S]*this\.fateMomentContext[\s\S]*this\.selectionMode[\s\S]*!==\s*['"]standard['"]/), 'run load detects saved fate selection before running resolver');
check(has(gameSystem, /else\s+if\s*\(shouldRestoreSelection\)\s*\{[\s\S]*phase_switchPhase\(['"]selection['"]\)[\s\S]*spawn_generateMarbleOptions\(\)[\s\S]*ui_refreshSelectionModeUI\(\)[\s\S]*spawn_showMarblePreview/), 'run load restores selection UI instead of falling through to round-start resolver');
check(has(gameSystem, /sys_showRoundStartBanner\s*\(\)\s*\{[\s\S]*phase_switchPhase\(['"]combat['"]\)[\s\S]*phase_startCombatPhase\(\)/), 'normal round-start banner transitions to combat, not gathering');
check(has(gameSystem, /sys_queueRoundStartReward\(\{\s*type:\s*['"]marble_pack['"][\s\S]{0,120}source:\s*['"]run_start['"]/), 'run start queues a mixed marble pack after the first relic');
check(has(gameSystem, /sys_startMarblePackGrind\(reward = \{\}\)[\s\S]+?this\.workshop_startPack\(enqueued\.pack/) &&
    has(workshopHud, /workshop_startPack\(pack, options = \{\}\)[\s\S]+?this\.phase_startGatheringPhase\(\)/),
    'a starter reward opens its fixed package at the grinding bench');
check(!has(gameSystem, /sourceRewardType\s*===\s*['"]marble_pack['"]/), 'marble packs no longer enter selection mode');
const marbleShop = read('src/ui/marble_shop.js');
const shopEntry = read('src/ui/regrind_entry.js');
const regrindHud = read('src/ui/workshop_regrind_hud.js');
check(has(core, /run_shop,\s*marble_shop_system/)
    && has(shopEntry, /command === 'marbles'[\s\S]{0,180}ui_openMarbleShop/)
    && has(regrindHud, /case 'regrind-shop':[\s\S]{0,180}ui_showRunShop/)
    && !has(runShop, /run-shop-arcade-link/)
    && !has(runShop, /kind:\s*['"](?:marble_pack|module)['"]/),
    'combat, idle grinding and the former merchant all lead to the pure-sell stage shop; old stock stays off the shelf');
const { marble_shop_system } = await import('../src/ui/marble_shop.js');
const { MARBLE_SHOP_PRICE } = await import('../src/marble_shop_data.js');
const { workshopCreatePurchaseJournal, workshopApplyPurchaseJournal } = await import('../src/workshop_flow.js');
const shopCheckpoint = { savedAt: 1000, round: 4, phase: 'combat', resumePoint: 'combat_idle', runFragments: MARBLE_SHOP_PRICE };
let drawJournal;
const draw = {
    _runId: 'phase-contract-draw', round: 4, phase: 'combat', runFragments: MARBLE_SHOP_PRICE, pendingWorkshopPacks: [],
    sys_commitWorkshopPurchase(operation) {
        drawJournal = workshopCreatePurchaseJournal(shopCheckpoint, drawJournal, operation);
        return { ok: !!drawJournal };
    },
    workshop_enqueuePack(pack) {
        this.pendingWorkshopPacks.push(pack);
        return { pack };
    },
    ...marble_shop_system,
};
const firstDraw = draw.ui_buyMarbleShopPack({ rng: () => 0 });
const repeatedDraw = draw.ui_buyMarbleShopPack({ rng: () => 0 });
const restoredDraw = workshopApplyPurchaseJournal(shopCheckpoint, drawJournal);
const reappliedDraw = workshopApplyPurchaseJournal(restoredDraw.state, drawJournal);
check(MARBLE_SHOP_PRICE === 12 && firstDraw.ok && repeatedDraw.reason === 'funds'
    && draw.phase === 'combat' && draw.runFragments === 0 && draw.pendingWorkshopPacks.length === 1
    && drawJournal?.operations.length === 1 && drawJournal.operations[0].price === MARBLE_SHOP_PRICE
    && restoredDraw.state?.runFragments === 0 && reappliedDraw.appliedIds.length === 0
    && reappliedDraw.state?.pendingWorkshopPacks.length === 1
    && reappliedDraw.state.pendingWorkshopPacks[0].id === firstDraw.pack.id
    && has(gameSystem, /this\.workshop_handleSafeBoundary\(\)/)
    && has(workshopHud, /workshop_handleSafeBoundary\(\)[\s\S]+?this\.workshop_startPack\(pack,/),
    'one fragment draw stays in combat and enqueues a sealed pack; journal replay cannot charge or enqueue it again');
const affinityRelics = RELIC_DB.filter(relic => relic.effect === 'unlock_marble');
check(affinityRelics.length > 0 && affinityRelics.every(relic => {
    const bottomOnly = CONFIG.gameplay.bottomRewardOnlyTypes.includes(relic.marbleType);
    return bottomOnly ? relic.desc.includes('底部奖励区') && !relic.desc.includes('碎片')
        : relic.desc.includes(`${getRelicGiftFragments()} 局内碎片`) && !relic.desc.includes('胚珠');
}), 'marble affinity relic cards identify their actual reward before selection');
check(has(uiSystem, /const\s+isMarblePack\s+=\s+type\s*===\s*['"]marble_pack['"][\s\S]{0,1600}if\s*\(isMarblePack\s*&&\s*packArtSpec\)\s*\{[\s\S]{0,200}title\s*=\s*packArtSpec\.title/)
    && has(uiSystem, /const\s+packArtSpec\s*=\s*isMarblePack\s*\?\s*resolveMarblePackArtSpec\(rewardMeta\)/)
    && has(marbleShop, /function revealNext[\s\S]{0,900}session\.resultPanel\?\.replaceChildren\(renderReveal\(session\)\)/)
    && has(marbleShop, /marble-shop-reveal-skip/),
    'grinding rewards have their own title and the independent shop reveals its fixed draw separately');
check(has(indexHtml, /#round-start-banner\s*\{[\s\S]{0,140}position:\s*absolute;[\s\S]{0,80}inset:\s*0;/), 'round-start banner centers inside the game container');
check(
    has(uiSystem, /const\s+isFateSelection\s*=\s*this\.selectionMode\s*===\s*['"]chaos_essence['"][\s\S]{0,120}this\.selectionMode\s*===\s*['"]pure_essence['"]/) &&
    has(uiSystem, /const\s+canReroll\s*=\s*isFateSelection\s*&&/),
    'marble packs are semantically distinct from fate selection reroll'
);
check(has(config, /combatSideInsetRatio\s*:\s*0\.08/), 'combat side inset ratio is configured');
check(has(gameSystem, /combatGridLeftX[\s\S]*combatGridRightX[\s\S]*combatGridWidth[\s\S]*this\.enemyWidth\s*=\s*\(this\.combatGridWidth\s*\/\s*CONFIG\.gameplay\.enemyCols\)/), 'sys_resize derives enemy grid width from inset combat arena');
check(has(gameSystem, /sys_getCombatBounds\s*\(\)/), 'combat bounds helper exists');
check(has(gameSystem, /sys_getCombatColumnCenterX\s*\(col,\s*spanCols\s*=\s*1\)/), 'combat column center helper exists');
check(
    has(gamePhase, /wallLeftX\s*=\s*combatBounds\.left[\s\S]{0,160}wallRightX\s*=\s*combatBounds\.right[\s\S]{0,160}render_combat_walls\(this\.ctx,\s*wallLeftX,\s*wallRightX,\s*wallTopY\)/) &&
    has(renderSystem, /render_combat_walls\s*\(ctx,\s*wallLeftX,\s*wallRightX,\s*wallTopY\)[\s\S]*lineTo\(wallRightX,\s*wallTopY\)/),
    'combat walls are drawn at inset arena bounds'
);
check(
    has(renderSystem, /const\s+leftArtX\s*=\s*wallLeftX\s*-\s*wallW/) &&
    has(renderSystem, /const\s+rightArtX\s*=\s*wallRightX/) &&
    has(renderSystem, /ctx\.drawImage\(leftImg,\s*leftArtX,\s*wallTopY,\s*wallW,\s*wallH\)/) &&
    has(renderSystem, /ctx\.drawImage\(rightImg,\s*rightArtX,\s*wallTopY,\s*wallW,\s*wallH\)/) &&
    has(renderSystem, /ctx\.drawImage\(topImg,\s*topArtX,\s*topArtY,\s*topArtW,\s*topH\)/),
    'combat wall bitmap art stays outside enemy physics bounds'
);
check(
    has(enemy, /const\s+inset\s*=\s*Math\.max\(0,\s*Math\.min\(Math\.min\(w,\s*h\)\s*\*\s*0\.16,\s*options\.inset\s*\?\?\s*2\)\)/) &&
    has(enemy, /const\s+frameLineWidth\s*=\s*Math\.max\(2\.6,\s*Math\.min\(4,\s*Math\.min\(fw,\s*fh\)\s*\*\s*0\.055\)\)/) &&
    has(enemy, /const\s+_relicFrameW\s*=\s*this\.width\s*\|\|\s*w/) &&
    has(enemy, /const\s+_relicFrameH\s*=\s*this\.height\s*\|\|\s*h/) &&
    has(enemy, /_drawRelicMaterialFrame\(ctx,\s*_relicFrameW,\s*_relicFrameH,\s*_relicFrameR/) &&
    has(enemy, /inset:\s*2/) &&
    !has(enemy, /drawTopTab\(/),
    'relic reward metal frame aligns with physical enemy bounds and leaves HP text clear'
);
check(has(gamePhase, /leftBound\s*=\s*combatBounds\.left\s*\+\s*radius[\s\S]*rightBound\s*=\s*combatBounds\.right\s*-\s*radius[\s\S]*rightBound\s*-\s*current\.x[\s\S]*leftBound\s*-\s*current\.x/), 'combat aim guide uses inset arena side walls');
check(
    has(emitterGeometry, /muzzle\s*=\s*base\.add\(aimDir\.mult\(EMITTER_PORT_OFFSET_Y\)\)/) &&
    has(emitterGeometry, /port:\s*new\s+Vec2\(base\.x,\s*base\.y\)/),
    'launcher geometry exposes both turret center port and visual muzzle endpoint'
);
check(
    has(bitmapIcons, /EMITTER_BARREL_SRC\s*=\s*versionBitmapSrc\('assets\/ui\/sprites\/emitter_barrel_rotating_v5_runtime\.png'\)/) &&
    has(bitmapIcons, /EMITTER_DRAW_SIZE\s*=\s*156/) &&
    has(bitmapIcons, /EMITTER_BARREL_DRAW_SIZE\s*=\s*110/) &&
    has(bitmapIcons, /EMITTER_PORT_OFFSET_Y\s*=\s*82/),
    'launcher uses the scaled v5 cannon barrel with a raised muzzle anchor'
);
check(
    has(gameSystem, /calcCombatLauncherGeometryToTarget\(this\.width,\s*this\.height,\s*targetPos\)[\s\S]{0,180}targetPos\.sub\(launcherGeometry\.port\)[\s\S]{0,180}pendingFireOrigin\s*=\s*launcherGeometry\.muzzle/),
    'combat release direction uses turret center while projectile origin uses visual muzzle'
);
check(
    has(gamePhase, /calcCombatLauncherGeometryToTarget\(this\.width,\s*this\.height,\s*this\.lastMousePos\)[\s\S]{0,120}const\s+start\s*=\s*aimGeometry\.muzzle[\s\S]{0,160}let\s+dir\s*=\s*aimGeometry\.aimDir/),
    'combat aim guide starts at the visual muzzle while keeping turret-center aim direction'
);
check(
    has(gamePhase, /fallbackMuzzle\s*=\s*calcCombatLauncherGeometry\(this\.width,\s*this\.height,\s*shot\.vel\)\.muzzle[\s\S]{0,800}_launcherShotAimRotation\s*=\s*Math\.atan2\(shot\.vel\.y,\s*shot\.vel\.x\)[\s\S]{0,400}render_queueLauncherBarrelFireEffect\(shot\.vel,\s*shot\.recipe\)/),
    'burstQueue shots, including greedy wheel refires, use muzzle fallback, hold the barrel angle, and flash'
);
check(
    has(renderSystem, /render_queueLauncherBarrelFireEffect\s*\(vel,\s*recipe\s*=\s*\{\}\)/) &&
    has(renderSystem, /_launcherBarrelFireFx/) &&
    has(renderSystem, /EMITTER_MUZZLE_FLASH_SRCS/) &&
    has(renderSystem, /drawImage\(\s*flashImg/),
    'launcher barrel fire feedback is rendered from generated muzzle bitmap frames'
);
check(
    has(bitmapIcons, /EMITTER_RING_SRC\s*=\s*versionBitmapSrc\('assets\/ui\/sprites\/emitter_turret_ring_v1\.png'\)/) &&
    has(bitmapIcons, /EMITTER_RING_DRAW_SIZE\s*=\s*104/) &&
    has(renderSystem, /const\s+ringImg\s*=\s*getUiBitmap\(EMITTER_RING_SRC\)/) &&
    has(renderSystem, /ctx\.translate\(cx,\s*cy\s*\+\s*recoilY\s*\+\s*4\)/) &&
    has(renderSystem, /ctx\.drawImage\(\s*ringImg/),
    'launcher renders generated rotating ring inside the base circle'
);
check(!has(spawnSystem, /spawn_createLauncherFireEffect/), 'old launcher particle/shockwave muzzle VFX is removed');
check(
    has(spawnSystem, /maxRadius:\s*Math\.max\(72,\s*Math\.min\(220,\s*radius\)\)/) &&
    has(spawnSystem, /damageRadius:\s*radius/) &&
    has(spawnSystem, /coverageRing:\s*true/) &&
    has(spawnSystem, /spawn_createExplosionHitGust\(target,\s*originX,\s*originY,\s*opts\s*=\s*\{\}\)/) &&
    has(spawnSystem, /explosion hit gust[\s\S]{0,180}spark\/ember burst per damaged enemy/) &&
    has(projectile, /spawn_createProjectileExplosion\(this\.pos\.x,\s*this\.pos\.y[\s\S]{0,260}radius,\s*[\s\S]{0,140}isOvercharge:\s*true/) &&
    has(projectile, /spawn_createExplosionHitGust\(en,\s*this\.pos\.x,\s*this\.pos\.y/) &&
    has(combatSystem, /spawn_createExplosionHitGust\(other,\s*projectile\.pos\.x,\s*projectile\.pos\.y/) &&
    has(combatSystem, /spawn_createExplosionHitGust\(other,\s*enemy\.pos\.x,\s*enemy\.pos\.y/) &&
    has(particles, /this\.damageRadius\s*=\s*Number\.isFinite\(optionBag\.damageRadius\)[\s\S]{0,180}this\.coverageRing\s*=\s*!!optionBag\.coverageRing/) &&
    has(particles, /const\s+targetSplashRadius\s*=\s*this\.coverageRing\s*&&\s*damageRadius\s*>\s*0\s*\?\s*damageRadius\s*:\s*radius/) &&
    has(particles, /const\s+coverageProgress\s*=\s*this\.coverageRing\s*\?\s*\(1\s*-\s*Math\.pow\(1\s*-\s*Math\.min\(1,\s*t\),\s*3\)\)\s*:\s*t/) &&
    has(particles, /const\s+splashRadius\s*=\s*this\.coverageRing\s*\?\s*Math\.max\(2,\s*targetSplashRadius\s*\*\s*coverageProgress\)\s*:\s*radius/) &&
    has(particles, /const\s+spokeCount\s*=\s*isLow\s*\?\s*Math\.min\(5,\s*this\.spokes\.length\)\s*:\s*this\.spokes\.length/) &&
    has(particles, /ctx\.arc\(this\.x,\s*this\.y,\s*splashRadius,\s*0,\s*Math\.PI\s*\*\s*2\)/) &&
    has(particles, /const\s+rawTravel\s*=\s*this\.coverageRing[\s\S]{0,260}const\s+travel\s*=\s*1\s*-\s*Math\.pow\(1\s*-\s*rawTravel,\s*3\)/) &&
    has(particles, /targetSplashRadius\s*:\s*radius\)\s*\*\s*\(startReach\s*\+\s*\(shard\.reach\s*-\s*startReach\)\s*\*\s*travel\)/) &&
    !has(particles, /lineDashOffset\s*=\s*[^;\n]*t\s*\*/) &&
    has(pixiEffects, /const\s+damageRadius\s*=\s*Number\.isFinite\(sw\.damageRadius\)/) &&
    has(pixiEffects, /const\s+coverageAlpha\s*=\s*sw\.coverageRing/) &&
    has(pixiEffects, /const\s+targetSplashRadius\s*=\s*sw\.coverageRing\s*&&\s*damageRadius\s*>\s*0\s*\?\s*damageRadius\s*:\s*radius/) &&
    has(pixiEffects, /const\s+coverageProgress\s*=\s*sw\.coverageRing\s*\?\s*\(1\s*-\s*Math\.pow\(1\s*-\s*Math\.min\(1,\s*t\),\s*3\)\)\s*:\s*t/) &&
    has(pixiEffects, /const\s+splashRadius\s*=\s*sw\.coverageRing\s*\?\s*Math\.max\(2,\s*targetSplashRadius\s*\*\s*coverageProgress\)\s*:\s*radius/) &&
    has(pixiEffects, /gfx\.drawCircle\(sw\.x,\s*sw\.y,\s*splashRadius\)/) &&
    has(pixiEffects, /const\s+rawTravel\s*=\s*sw\.coverageRing[\s\S]{0,240}const\s+travel\s*=\s*1\s*-\s*Math\.pow\(1\s*-\s*rawTravel,\s*3\)/) &&
    !has(pixiEffects, /sw\.seed\s*\+\s*t\s*\*\s*0\.7/),
    'projectile explosion VFX expands from a bright full circle, flies shards outward, and blows red particles off damaged enemies'
);
check(has(spawnSystem, /sys_getCombatColumnCenterX\(c\)/), 'normal enemy spawn columns use inset arena centers');
check(has(spawnSystem, /sys_getCombatColumnCenterX\(startCol,\s*cols\)/), 'wave preset spawn columns use inset arena centers');
check(has(spawnSystem, /sys_getCombatColumnCenterX\(sc,\s*chosen\.cols\)/), 'archetype spawn columns use inset arena centers');
check(has(spawnSystem, /bossBounds[\s\S]*bossBounds\.left\s*\+\s*bossBounds\.right/), 'boss spawn centers on inset combat arena');
check(has(collisionSystem, /moveBounds[\s\S]*newPos\.x\s*-\s*halfW\s*<\s*moveBounds\.left[\s\S]*newPos\.x\s*\+\s*halfW\s*>\s*moveBounds\.right/), 'enemy movement is clamped to inset combat arena');
check(has(collisionSystem, /leftBound\s*=\s*combatBounds\.left\s*\+\s*CONFIG\.physics\.bulletRadius[\s\S]*rightBound\s*=\s*combatBounds\.right\s*-\s*CONFIG\.physics\.bulletRadius[\s\S]*leftBound\s*-\s*start\.x[\s\S]*rightBound\s*-\s*start\.x/), 'laser wall reflection uses inset combat arena');
check(has(projectile, /leftBound\s*=\s*combatBounds\.left\s*\+\s*this\.radius[\s\S]*rightBound\s*=\s*combatBounds\.right\s*-\s*this\.radius[\s\S]*this\.pos\.x\s*<\s*leftBound[\s\S]*this\.pos\.x\s*>\s*rightBound/), 'projectile wall bounce uses inset combat arena');
check(!has(projectile, /ownedRelics\.includes\(['"]energy_shield['"]\)[\s\S]{0,360}destroy\s*\(/), 'energy shield wall collision does not destroy bullets after bounce/pierce are exhausted');
check(has(projectile, /let\s+shieldWallDurabilityConsumed\s*=\s*false/), 'energy shield wall collision tracks per-step durability consumption');
check(has(projectile, /ownedRelics\.includes\(['"]energy_shield['"]\)\s*&&\s*!\s*shieldWallDurabilityConsumed[\s\S]{0,180}this\.bouncesLeft--[\s\S]{0,120}shieldWallDurabilityConsumed\s*=\s*true[\s\S]{0,180}this\.piercesLeft--[\s\S]{0,120}shieldWallDurabilityConsumed\s*=\s*true/), 'energy shield wall collision consumes at most one durability layer per movement step');
check(has(config, /energy_shield[\s\S]{0,280}最多消耗一层[\s\S]{0,120}不会被墙吞没/), 'energy shield relic copy states one-layer wall durability consumption and no bullet swallowing');
check(has(enemy, /_tryResolveDefenseBarrierMove\s*\(game,\s*moveAmount\)/), 'enemies resolve guardian barrier movement before normal advance');
check(has(enemy, /this\.dropTargetY\s*=\s*barrierY[\s\S]{0,180}_defenseBarrierArrivedThisTurn\s*=\s*true/), 'guardian barrier first contact clamps enemy at the defense line without spending a layer');
check(has(enemy, /const\s+barrierDamage\s*=\s*this\._getDefenseBarrierDamage\(game\)[\s\S]{0,120}game\.playerShield\s*=\s*Math\.max\(0,\s*\(game\.playerShield\s*\|\|\s*0\)\s*-\s*barrierDamage\)[\s\S]{0,120}_defenseBarrierHitThisTurn\s*=\s*true/), 'guardian barrier later movement collision spends footprint-scaled shield layers');
check(has(enemy, /_getDefenseBarrierDamage\s*\(game\)[\s\S]{0,220}_getFootprintCells\(game\)[\s\S]{0,180}siegeBreakerDamageMult/), 'guardian barrier damage scales by enemy footprint and siegeBreaker multiplier');
check(has(gamePhase, /_defenseBarrierArrivedThisTurn\s*=\s*false[\s\S]{0,100}_defenseBarrierHitThisTurn\s*=\s*false/), 'guardian barrier per-turn collision flags reset at enemy phase start');
check(has(gamePhase, /_restoreLivingArmorForTurn[\s\S]{0,160}_tickPhaseShieldForTurn[\s\S]{0,160}_tickArmorSporeForTurn/), 'enemy turn start restores living armor, advances phase shield, and distributes armor spores');
check(
    has(enemy, /_tickBossPhysicsForTurn\s*\(\)[\s\S]{0,2600}bossType\s*===\s*['"]devourer['"][\s\S]{0,2600}bossType\s*===\s*['"]ouroboros['"]/) &&
    has(enemy, /_tickBossMechanicsForTurn\s*\(game\)[\s\S]{0,1200}_tickTeslaNetwork\(game\)[\s\S]{0,1200}_tickGlaciesFrostSeams\(game\)[\s\S]{0,1200}_tickViridisSporeArmor\(game\)[\s\S]{0,1200}_tickDevourerMawField\(game\)[\s\S]{0,1200}_tickChimeraMawField\(game,\s*\{\s*summon:\s*false\s*\}\)[\s\S]{0,1200}_tickOuroborosOrbit\(game\)/) &&
    has(enemy, /startTurnAction\s*\(game\)[\s\S]{0,420}_tickBossPhysicsForTurn\(\)[\s\S]{0,2600}_tickBossMechanicsForTurn\(game\)/),
    'Boss turn start uses centralized physics and mechanics tick gateways'
);
check(has(enemy, /if\s*\(!skipMove\s*&&\s*this\._isChimeraBoss\?\.\(\)\)\s*\{[\s\S]{0,120}this\._chimeraSummonFeedersForTurn\(game\)/), 'Chimera summons thermal feeds after normal action resolution instead of turn-start tick');
check(
    has(config, /ignis:\s*\{[\s\S]*?moveInterval:\s*3/) &&
    has(config, /glacies:\s*\{[\s\S]*?moveInterval:\s*4/) &&
    has(config, /mikro:\s*\{[\s\S]*?moveInterval:\s*4/) &&
    has(config, /devourer:\s*\{[\s\S]*?moveInterval:\s*3/) &&
    has(config, /viridis:\s*\{[\s\S]*?moveInterval:\s*4/) &&
    has(config, /tesla:\s*\{[\s\S]*?moveInterval:\s*3/) &&
    has(config, /chimera:\s*\{[\s\S]*?moveInterval:\s*4/) &&
    has(config, /ouroboros:\s*\{[\s\S]*?moveInterval:\s*4/),
    'Boss movement intervals stay slow: 3 or 4 turns per move'
);
check(
    has(enemy, /const\s+interval\s*=\s*Math\.max\(2,\s*this\._moveInterval\s*\|\|\s*3\)/) &&
    has(spawnSystem, /const\s+defaultMoveInterval\s*=\s*Math\.max\(2,\s*bossCfg\.moveInterval\s*\|\|\s*3\)/) &&
    !has(gamePhase, /else\s+if\s*\(\s*e\.berserked\s*\)[\s\S]{0,80}e\._willMoveThisTurn\s*=\s*true/) &&
    !has(enemy, /_moveCooldown\s*=\s*0;\s*[\s\S]{0,140}狂暴模式/),
    'Boss berserk movement still respects the slow movement cooldown'
);
check(
    has(gamePhase, /render_combat_defeatLine\s*\(\s*this\.ctx\s*\)/) &&
    has(renderSystem, /防线屏障 \$\{shield\}/),
    'combat render exposes active guardian barrier layers at the defense line'
);
check(
    has(gameSystem, /if\s*\(\(this\.playerShield\s*\|\|\s*0\)\s*>\s*0\)/) &&
    has(gameSystem, /const\s+barrierY\s*=\s*this\.defeatLineY\s*-\s*e\.height\s*\/\s*2/) &&
    has(gameSystem, /e\.dropTargetY\s*=\s*Math\.min\(e\.dropTargetY,\s*barrierY\)/) &&
    has(gameSystem, /e\.pos\.y\s*=\s*Math\.min\(e\.pos\.y,\s*barrierY\)/),
    'defeat check clamps shielded enemies back to the barrier instead of consuming shield'
);
check(!has(gameSystem, /playerShield[\s\S]{0,220}e\.active\s*=\s*false/), 'guardian barrier no longer deletes enemies during defeat checks');
check(has(enemy, /blockedPierce:\s*isPierce/), 'deflectionWard damage result reports pierce blocking on absorbed pierce hits');
check(has(projectile, /const\s+blockedPierce\s*=\s*!!\(damageResult\s*&&\s*damageResult\.blockedPierce\)/), 'projectile collision reads blockedPierce from damage result');
check(has(projectile, /blockedPierce\s*&&\s*this\.piercesLeft\s*>\s*0[\s\S]{0,120}this\.piercesLeft--[\s\S]{0,180}穿透无效/), 'blocked pierce consumes a pierce layer and does not pass through the deflection ward');
check(has(projectile, /affixes\s*&&\s*e\.affixes\.includes\(['"]deflectShell['"]\)[\s\S]{0,520}deflectShellNormalRotateAmp[\s\S]{0,420}normal\s*=\s*new\s+Vec2/), 'deflectShell rotates the collision normal for 1x1 enemy bounce targeting');
check(has(read('src/combat_system.js'), /return\s+damageResult/), 'combat damage returns enemy takeDamage result to projectile collision');
check(has(config, /guardian_barrier[\s\S]{0,260}防线屏障[\s\S]{0,220}移动撞击消耗 1 层屏障/), 'guardian barrier relic copy describes defense-line collision layers');
check(
    has(config, /energyArmorThresholdPct/) &&
    has(config, /phaseShieldCycle/) &&
    has(config, /overloadStepPct/) &&
    has(config, /livingArmorPct/) &&
    has(config, /siegeBreakerDamageMult/) &&
    has(config, /carrierSpawnInterval/),
    'enemy-targeting affix config includes only the approved armor, barrier, overload, and carrier thresholds'
);
check(has(gameSystem, /energyArmorShield[\s\S]{0,260}livingArmorHp[\s\S]{0,260}livingArmorBaseMax[\s\S]{0,260}livingArmorStacked[\s\S]{0,260}phaseShieldTurn[\s\S]{0,260}overloadBonusThisTurn[\s\S]{0,260}carrierCooldown/), 'run save state persists enemy-targeting affix state');
const bossSaveFields = [
    /bossOwnerId:\s*e\.bossOwnerId/,
    /bossMinionRole:\s*e\.bossMinionRole/,
    /bossMechanicTags:\s*Array\.isArray\(e\.bossMechanicTags\)/,
    /furnacePressure:\s*e\.furnacePressure/,
    /viridisSporeBloom:\s*e\.viridisSporeBloom/,
    /teslaFieldPower:\s*e\.teslaFieldPower/,
    /teslaSummonCharge:\s*e\._teslaSummonCharge/,
    /frostSeamTurns:\s*e\.frostSeamTurns/,
    /devourerDigestCooldown:\s*e\._devourerDigestCooldown/,
    /chimeraHeatStacks:\s*e\.chimeraHeatStacks/,
    /chimeraDigestCooldown:\s*e\._chimeraDigestCooldown/,
    /_bossVulnerabilityProgress:\s*e\._bossVulnerabilityProgress/,
    /ouroborosDamageGateProgress:\s*e\._ouroborosDamageGateProgress/,
    /ouroborosDamageGateSeq:\s*e\._ouroborosDamageGateSeq/,
];
const bossLoadFields = [
    /e\.bossOwnerId\s*=\s*d\.bossOwnerId/,
    /e\.bossMinionRole\s*=\s*d\.bossMinionRole/,
    /e\.bossMechanicTags\s*=\s*Array\.isArray\(d\.bossMechanicTags\)/,
    /e\.furnacePressure\s*=\s*d\.furnacePressure/,
    /e\.viridisSporeBloom\s*=\s*d\.viridisSporeBloom/,
    /e\.teslaFieldPower\s*=\s*d\.teslaFieldPower/,
    /e\._teslaSummonCharge\s*=\s*d\.teslaSummonCharge/,
    /e\.frostSeamTurns\s*=\s*d\.frostSeamTurns/,
    /e\._devourerDigestCooldown\s*=\s*d\.devourerDigestCooldown/,
    /e\.chimeraHeatStacks\s*=\s*d\.chimeraHeatStacks/,
    /e\._chimeraDigestCooldown\s*=\s*d\.chimeraDigestCooldown/,
    /e\._bossVulnerabilityProgress\s*=\s*d\._bossVulnerabilityProgress/,
    /e\._ouroborosDamageGateProgress\s*=\s*d\.ouroborosDamageGateProgress/,
    /e\._ouroborosDamageGateSeq\s*=\s*d\.ouroborosDamageGateSeq/,
];
check(
    bossSaveFields.every(re => has(gameSystem, re)) && bossLoadFields.every(re => has(gameSystem, re)),
    'run save/load persists Boss mechanic resources, minion metadata, and vulnerability state'
);
check(has(enemy, "const affixes = ['haste', 'jump'];") && has(enemy, 'drone._isCarrierDrone = true;') && has(enemy, /_getCarrierBayPosition/) && has(enemy, /_pushCarrierBayOccupant/) && has(enemy, /_carrierLaunchDroneMovement/), 'carrier pushes bay occupants and immediately launches haste+jump drones from bay slot 5');
check(
    has(enemyVisualAssets, /export function resolveDynamicEnemyOverlayPaths/) &&
    has(enemyVisualAssets, /energyArmorShield/) &&
    has(enemyVisualAssets, /livingArmorStacked/) &&
    has(enemyVisualAssets, /phaseShieldDisabledThisTurn/) &&
    has(enemyVisualAssets, /_overloadBonusThisTurn/) &&
    has(enemy, /resolveDynamicEnemyOverlayPaths\(this\)/) &&
    has(enemy, /overlayKey === this\._visualOverlayKey/),
    'stateful enemy-targeting overlays can be resolved without changing assetKey'
);
check(
    has(enemy, /_drawAffixBitmapOverlays\(ctx,\s*w,\s*h\)\s*\{[\s\S]{0,160}if\s*\(!this\.affixes/) &&
    has(enemy, /\.filter\(\(item\)\s*=>\s*this\.type\s*!==\s*['"]boss['"]\s*\|\|\s*targetingOverlayAffixes\.has\(item\.affix\)\)/) &&
    !has(enemy, /_drawAffixBitmapOverlays\(ctx,\s*w,\s*h\)\s*\{[\s\S]{0,120}this\.type\s*===\s*['"]boss['"]/),
    'Boss enemy-targeting overlays are drawn instead of suppressing their Canvas fallback'
);
const targetingOverlayFiles = [
    'overlay_affix_shield.png',
    'overlay_affix_radiantAegis.png',
    'overlay_energy_armor_charged.png',
    'overlay_energy_armor_empty.png',
    'overlay_phase_shield_active.png',
    'overlay_phase_shield_disabled.png',
    'overlay_living_armor_high.png',
    'overlay_living_armor_mid.png',
    'overlay_living_armor_low.png',
    'overlay_living_armor_stack_high.png',
    'overlay_living_armor_stack_mid.png',
    'overlay_living_armor_stack_low.png',
    'overlay_overload_reactor_1.png',
    'overlay_overload_reactor_2.png',
    'overlay_overload_reactor_3.png',
    'overlay_affix_lowDamageImmune.png',
    'overlay_affix_armorSpore.png',
    'overlay_affix_siegeBreaker.png',
    'overlay_affix_carrier.png',
    'overlay_affix_deflectShell.png',
];
check(
    targetingOverlayFiles.every(file => fs.existsSync(path.join(repoRoot, 'assets/sprites/enemies/overlays', file))) &&
    fs.existsSync(path.join(repoRoot, 'assets/ui/icons/enemy_affixes/affix_radiantAegis.png')) &&
    has(enemySpriteManifest, /"dynamicOverlays"\s*:\s*\{[\s\S]*"energyArmor"[\s\S]*"phaseShield"[\s\S]*"livingArmor"[\s\S]*"overloadReactor"/) &&
    has(enemySpriteManifest, /"affixIcons"\s*:\s*\{[\s\S]*"radiantAegis"\s*:\s*"affix_radiantAegis\.png"/) &&
    has(enemySpriteManifest, /"radiantAegis"\s*:\s*"overlay_affix_radiantAegis\.png"/) &&
    has(enemySpriteManifest, /"lowDamageImmune"\s*:\s*"overlay_affix_lowDamageImmune\.png"/) &&
    has(enemy, /hasReadyOverlay\s*=\s*\(id\)/) &&
    has(enemy, /targetingOverlayAffixes\.has\(item\.affix\)/),
    'enemy-targeting PNG border overlays are generated, manifest-registered, and prioritized over Canvas fallback'
);
const targetingOverlayFootprints = ['2x1', '1x2', '2x2', '3x1', '1x3', '2x3', '3x2', '3x3'];
const sampledFootprintOverlaySizes = [
    ['overlay_phase_shield_active_3x2.png', 384, 256],
    ['overlay_living_armor_high_2x3.png', 256, 384],
    ['overlay_affix_shield_3x2.png', 384, 256],
    ['overlay_affix_radiantAegis_3x2.png', 384, 256],
    ['overlay_affix_lowDamageImmune_3x1.png', 384, 128],
    ['overlay_affix_carrier_3x2.png', 384, 256],
    ['overlay_energy_armor_charged_2x1.png', 256, 128],
    ['overlay_overload_reactor_3_3x2.png', 384, 256],
];
check(
    has(enemyVisualAssets, /function\s+_resolveOverlayVariantFile\s*\(affix,\s*fileOrDef,\s*footprint\s*=\s*['"]1x1['"]\)/) &&
    has(enemyVisualAssets, /_TARGETING_OVERLAY_AFFIXES[\s\S]{0,90}['"]shield['"][\s\S]{0,90}['"]radiantAegis['"]/) &&
    has(enemyVisualAssets, /return\s+fileOrDef\.replace\([^\n]+`\_\$\{footprint\}\.png`\)/) &&
    has(enemyVisualAssets, /const\s+footprint\s*=\s*`\$\{cols\}x\$\{rows\}`/) &&
    has(enemyVisualAssets, /resolveDynamicEnemyOverlayPaths[\s\S]*const\s+footprint\s*=\s*`\$\{\(enemy\.gridCols\s*\|\|\s*1\)\}x\$\{\(enemy\.gridRows\s*\|\|\s*1\)\}`/) &&
    has(targetingOverlayGenerator, /FOOTPRINTS\s*=\s*\[\(1,\s*1\),\s*\(2,\s*1\),\s*\(1,\s*2\),\s*\(2,\s*2\),\s*\(3,\s*1\),\s*\(1,\s*3\),\s*\(2,\s*3\),\s*\(3,\s*2\),\s*\(3,\s*3\)\]/) &&
    has(targetingOverlayGenerator, /def\s+expand_overlay_to_footprint\s*\(src,\s*cols,\s*rows\):/) &&
    has(targetingOverlayGenerator, /def\s+carrier\s*\(\):[\s\S]{0,180}draw_segmented_frame\(img,\s*91,\s*"#67e8f9",\s*sides=\("top",\s*"left",\s*"right"\)/) &&
    targetingOverlayFootprints.every(footprint => targetingOverlayFiles.every(file => fs.existsSync(path.join(
        repoRoot,
        'assets/sprites/enemies/overlays',
        file.replace(/\.png$/, `_${footprint}.png`)
    )))) &&
    sampledFootprintOverlaySizes.every(([file, width, height]) => {
        const size = readPngSize(path.join('assets/sprites/enemies/overlays', file));
        return size && size.width === width && size.height === height;
    }) &&
    fs.existsSync(path.join(repoRoot, 'docs/design/enemy_targeting_overlay_footprints_contact_sheet.png')),
    'enemy-targeting PNG border overlays have footprint-specific variants and runtime size selection'
);
check(
    has(enemy, /_drawEnemyTargetingFallback\s*\(ctx,\s*w,\s*h\)/) &&
    has(enemy, /_armorSporeTrailTimer/) &&
    has(enemy, /case\s+['"]carrier['"]/) &&
    has(enemy, /fillRect\(-cellW\s*\/\s*2\s*\+\s*pad,\s*pad\s*\*\s*0\.55/) &&
    has(enemy, /hasAffix\(['"]deflectShell['"]\)[\s\S]{0,140}\(this\.gridCols\s*\|\|\s*1\)\s*<=\s*1/),
    'enemy-targeting affixes have Canvas fallback art for spore trails, carrier bay holes, and 1x1 deflect shells'
);
check(
    has(enemy, /@section:targeting_fallback_border_frame/) &&
    has(enemy, /drawEdgeSegment\s*=\s*\(/) &&
    has(enemy, /drawCornerBracket\s*=\s*\(/) &&
    has(enemy, /drawArrowHead\s*=\s*\(/) &&
    has(enemy, /edgePointToward\s*=\s*\(/) &&
    has(enemy, /hasAffix\(['"]carrier['"]\)[\s\S]{0,900}bayLeft[\s\S]{0,900}bayRight/) &&
    has(enemy, /hasAffix\(['"]deflectShell['"]\)[\s\S]{0,900}Math\.PI \* 0\.48/) &&
    has(enemy, /ctx\.restore\(\);\s*return;\s*\}\s*\}\s*_drawAffixBitmapOverlays/),
    'enemy-targeting Canvas fallback is border-frame art and returns before old center-blocking glyphs'
);
check(
    has(systems, /id:\s*['"]ev2_enemy_targeting_fallback['"]/) &&
    has(systems, /setupTargetingFallbackAcceptance/) &&
    has(systems, /name:\s*['"]蓄能甲['"]/) &&
    has(systems, /name:\s*['"]相位护盾·断['"]/) &&
    has(systems, /name:\s*['"]过量炉\+3['"]/) &&
    has(systems, /name:\s*['"]低伤免疫['"]/) &&
    has(systems, /name:\s*['"]活甲 >50%['"]/) &&
    has(systems, /name:\s*['"]叠甲 <20%['"]/) &&
    has(systems, /_armorSporeTrailFromX\s*=\s*sporeSource\.pos\.x/),
    'training ground exposes an enemy-targeting fallback acceptance scenario'
);
check(
    has(systems, /@section:enemy_v2_targeting_footprints/) &&
    has(systems, /id:\s*['"]ev2_enemy_targeting_footprints['"]/) &&
    has(systems, /setupTargetingFootprintAcceptance/) &&
    has(systems, /name:\s*['"]overload 3x3['"][\s\S]{0,140}affixes:\s*\[['"]overloadReactor['"]\][\s\S]{0,100}baseArchetype:\s*['"]gravityWell['"]/) &&
    has(systems, /name:\s*['"]phase 1x2['"][\s\S]{0,140}affixes:\s*\[['"]phaseShield['"],\s*['"]shield['"]\][\s\S]{0,100}baseArchetype:\s*['"]echoSpire['"]/) &&
    has(systems, /name:\s*['"]energy 2x1['"][\s\S]{0,140}affixes:\s*\[['"]energyArmor['"]\][\s\S]{0,100}baseArchetype:\s*['"]deflector['"]/) &&
    has(systems, /name:\s*['"]immune 3x1['"][\s\S]{0,140}affixes:\s*\[['"]lowDamageImmune['"]\][\s\S]{0,100}baseArchetype:\s*['"]bastion['"]/) &&
    has(systems, /name:\s*['"]living 2x3['"][\s\S]{0,140}affixes:\s*\[['"]livingArmor['"]\][\s\S]{0,100}baseArchetype:\s*['"]hive['"]/) &&
    has(systems, /name:\s*['"]carrier 3x2['"][\s\S]{0,140}affixes:\s*\[['"]carrier['"]\][\s\S]{0,100}baseArchetype:\s*['"]carrier['"]/) &&
    has(systems, /name:\s*['"]siege 3x1['"][\s\S]{0,140}affixes:\s*\[['"]siegeBreaker['"]\][\s\S]{0,100}baseArchetype:\s*['"]bastion['"]/),
    'training ground exposes a footprint-aware enemy-targeting overlay acceptance scenario'
);
check(has(spawnSystem, /footprintCells\s*=\s*5/) && has(spawnSystem, /\[1,\s*0,\s*1\]/) && has(config, /carrierSpawnInterval:\s*1/), 'carrier is a five-cell U footprint with empty slot 5 and spawns every turn');
check(has(systems, /针对提示：\$\{meta\.targeting\}/), 'V2 bestiary uses targeting tips rather than counter tips');
check(has(enemyV2Metadata, /targeting:\s*['"][^'"]*穿透会被拦下/), 'deflector metadata states pierce is blocked by the ward');
check(!has(enemyV2Metadata, /\bcounter:/), 'V2 enemy metadata no longer uses counter fields');
check(has(gameSystem, /runShopFirstOfferRound\)\s*\|\|\s*3|runShopFirstOfferRound\s*\|\|\s*3/), 'run shop first scheduled visit defaults to round 3');
check(has(gameSystem, /runShopVisitDurationRounds\s*\|\|\s*2/), 'run shop visits default to a two-round stay');
check(has(gameSystem, /sys_rollNextRunShopRound[\s\S]*nextChapterShop[\s\S]*runShopNextOfferRound\s*=\s*targetRound/), 'run shop next visit rolls on chapter cadence');
check(has(gameSystem, /sys_maybeOfferRunShopBeforeRoundStart\s*\(\)\s*\{[\s\S]*sys_updateRunShopScheduleForRound\(\)[\s\S]*return\s+false/), 'round-start merchant schedule updates without blocking the banner');
check(has(gameSystem, /_runShopInventoryGeneratedForRound/), 'run shop inventory generation marker is persisted with run state');
check(has(gameSystem, /runShopStarterBoostDamageRounds/), 'starter merchant boost damage duration is persisted with run state');
check(has(gamePhase, /function\s+buildFallbackMarbleQueue\s*\(game\)/), 'gathering has fallback marble queue builder');
check(has(gamePhase, /phase_startGatheringPhase\s*\(\)\s*\{[\s\S]*this\.marbleQueue\s*=\s*buildFallbackMarbleQueue\(this\)/), 'gathering phase rebuilds missing marbleQueue before empty grind');
check(has(gamePhase, /while\s*\(\s*queue\.length\s*<\s*required\s*\)\s*\{[\s\S]*new\s+MarbleDefinition\(pickType\(\)\)/), 'fallback marble queue fills partial stale pools to the required count');
check(has(gamePhase, /runShopStarterBoostDamageRounds[\s\S]*flatDamageBonus[\s\S]*runShopStarterBoostDamageAmount/), 'starter merchant damage boost expires during round finalization');
const {getLaserBeamWidth, traceEnemyContact} = await import('../src/combat/collision_shapes.js');
check(has(gamePhase, /function getCombatAimEnemyHit[\s\S]*?traceEnemyContact\(enemy, start, dir,[^;]+radius, includeStart\)/)
    && has(projectile, /traceEnemyContact\(enemy, start, dir, distance, this.radius/),
    'combat aim and moving ammunition trace the same body with their projectile radius');
const wheel = {pos:{x:0,y:0},width:20,height:20,collisionShape:'arc',
    collisionData:{radius:8,thickness:2,startAngle:0,endAngle:2*Math.PI}};
const ringExit = traceEnemyContact(wheel, {x:0,y:0}, {x:1,y:0}, 12, 1);
check(ringExit && Math.abs(ringExit.dist-6)<.1 && ringExit.normal.x<-.98,
    'a projectile starting in the central ring hole meets its inner face');
check(has(gamePhase, /function\s+buildCombatAimScatterOffsets[\s\S]*computeScatterSplit[\s\S]*physicalCopies[\s\S]*resolveBulletAttrPerks[\s\S]*scatterAngleReduction/)
    && has(gamePhase, /const\s+guideCount\s*=\s*Math\.min\(10,\s*childCount\)/)
    && !has(gamePhase, /extraScatterShots/)
    && !has(gamePhase, /Math\.floor\(scatterCount\s*\/\s*2\)/),
    'combat aim guide mirrors the 20%/layer scatter split (computeScatterSplit.physicalCopies), applies the perk angle reduction and drops the legacy resonance branch');
check(
    // [Ver 17.1] 激光为单层特殊属性：laser 只有 0|1，宽度改由 damage / pierce / explosive / 浓缩阶平滑增长，
    // 并且 laser 层数再多也不加宽（旧公式 3+4·laser+10·explosive 已废弃）。
    getLaserBeamWidth({isLaser:true}) === 3 && getLaserBeamWidth({laser:Infinity,isLaser:true}) === 3 &&
    getLaserBeamWidth({laser:'2',explosive:1}) === getLaserBeamWidth({laser:1,explosive:1}) &&
    getLaserBeamWidth({laser:1,explosive:1}) > getLaserBeamWidth({laser:1}) &&
    getLaserBeamWidth({laser:9,damage:6}) === getLaserBeamWidth({laser:1,damage:6}) &&
    getLaserBeamWidth({laser:1,damage:400,pierce:30,explosive:1}) < 24 &&
    has(combatSystem, /const\s+pierceLevel\s*=\s*Math\.max\(0,\s*toFiniteNumber\(recipe\.pierce,\s*0\)\)/) &&
    has(combatSystem, /const\s+mainWidth\s*=\s*getLaserBeamWidth\(recipe\)/) &&
    has(audioSystem, /const\s+safeFreq\s*=\s*Number\.isFinite\(Number\(freq\)\)/) &&
    has(audioSystem, /(?:osc\.frequency\.setValueAtTime\(safeFreq,\s*now\)|freq:\s*safeFreq)/),
    'laser shots with isLaser but no laser level normalize finite beam/audio parameters'
);
check(has(gamePhase, /const\s+allPegTypes\s*=\s*\[\s*['"]bounce['"]\s*,\s*['"]damage['"]\s*\]/), 'gathering random peg pool only includes pure bounce and damage pegs');
check(has(read('src/pinboard_modules.js'), /const\s+RANDOMIZABLE_PEG_TYPES\s*=\s*\[\s*['"]bounce['"]\s*,\s*['"]damage['"]\s*\]/), 'module pinboard random peg pool only includes pure bounce and damage pegs');
check(!has(read('src/pinboard_modules.js'), /const\s+defaultLayout\s*=\s*createDefaultModuleLayout\(count,\s*defaultSlots\)/), 'pinboard normalization does not refill intentionally emptied active slots');
check(has(read('src/ui_system.js'), /_moduleEditor_describeRuneTargets[\s\S]*槽位[\s\S]*_moduleEditor_buildRunePreviewChainHtml[\s\S]*作用位置/), 'pinboard rune fusion preview names the target module slot');
check(has(indexHtml, /id=["']rune-pinboard-fusion-summary["']/), 'rune launcher has a pinboard fusion feedback container');
check(has(read('src/ui/rune_launcher.js'), /_ui_updatePinboardFusionDisplay[\s\S]*_moduleEditor_collectFusionSummary[\s\S]*发射器可用线索/), 'rune launcher renders pinboard fusion hints from module editor summary');
check(has(config, /id:\s*['"]pinboard_second_row['"][\s\S]*effect:\s*['"]module_row_unlock['"][\s\S]*targetSlots:\s*10/), 'relic database includes second-row pinboard unlock relic');
check(!has(config, /name:\s*['"]旧/), 'relic database no longer contains relic names starting with 旧');

check(has(gameOver, /ui_clearTransientOverlays\s*\(\)/), 'gameover trigger clears transient overlays');
check(has(gameOver, /meta_addCurrency\(settled\)/), 'gameover settlement writes leftover run fragments through unified resource API');
check(has(read('src/ui/shop.js'), /meta_getResourceCount\(['"]rune_fragments['"]\)/), 'meta shop currency display reads unified rune fragment resource');
check(has(indexHtml, /id=["']shop-resource-overview["']/), 'meta shop has a visible resource overview container');
check(has(read('src/ui/shop.js'), /primaryIds\s*=\s*\['rune_fragments',\s*'alchemy_essence'\][\s\S]*META_SHOP_CONFIG\.resources/), 'meta shop resource overview renders primary configured resources');
check(has(read('src/ui/shop.js'), /debugStartRelicIds[\s\S]*selectedSet[\s\S]*debugStartRelicId/), 'debug relic picker persists multiple next-run relics with legacy single-id compatibility');
check(has(read('src/game_system.js'), /debugStartRelicIds[\s\S]*debugStartRelics[\s\S]*forEach\(relic[\s\S]*ui_selectRelic\(relic,\s*\{\s*skipClose:\s*true/), 'new run applies every selected debug start relic');
check(has(indexHtml, /relic-debug-picker \.relic-card\.selected/), 'debug relic picker has visible multi-select state');
check(has(read('src/config.js'), /debugShopDefaultEnabled:\s*false/), 'debug tool category is hidden by default');
check(has(read('src/ui/shop.js'), /debugShopDisabled[\s\S]*debugShopDefaultEnabled[\s\S]*echo_debug_shop['"]\)\s*===\s*['"]1/), 'meta shop debug tab honors default-on config and localStorage override');
check(has(read('src/ui_system.js'), /debugShopDisabled[\s\S]*debugShopDefaultEnabled[\s\S]*echo_debug_shop['"]\)\s*===\s*['"]1/), 'debug purchase guard honors default-on config and localStorage override');
check(has(read('src/ui/rune_launcher.js'), /meta_getResourceCount\(['"]rune_fragments['"]\)/), 'rune launcher shard display reads unified rune fragment resource');
check(has(indexHtml, /game\.ui_requestAbandonRun\(\)/) && has(read('src/ui_system.js'), /ui_requestAbandonRun[\s\S]*ui_abandonRunToMeta/), 'pause abandon button uses ui_requestAbandonRun -> ui_abandonRunToMeta');
check(has(indexHtml, /id=["']run-shop-status-dock["']/), 'run-shop countdown dock exists');
check(has(runShop, /const\s+visiblePhase\s*=\s*this\.phase\s*===\s*['"]gathering['"]\s*\|\|\s*this\.phase\s*===\s*['"]combat['"]/), 'run shop countdown remains visible in gathering and combat');
check(has(gamePhase, /multicast:\s*Math\.max\(0,\s*Math\.floor\(marbleDef\?\.multicast\s*\|\|\s*0\)\)/), 'gathering sessions inherit stored marble multicast layers');
const inheritedShot = compileKnownAmmo({
    marbleQueue: [{ type:'white', collected:['pyro'], multicast:3 }],
    calc_compileCollectionToRecipe(marble, collected, multi) { return { type:marble.type, pyro:collected.length, multi }; },
})[0];
check(inheritedShot.multicast === 3 && inheritedShot.multi === true && inheritedShot.pyro === 1,
    'combat fallback compile preserves stored marble multicast layers');
check(has(indexHtml, /id=["']session-charge-stack["'][\s\S]{0,80}session-charge-stack/), 'gathering HUD has a three-session charge stack container');
const chargeRenderer = hud_system._hud_renderSessionChargeStack.toString();
check(chargeRenderer.includes('panel.dataset.marbleIndex = String(model.index)')
    && chargeRenderer.includes('session-charge-multicast')
    && chargeRenderer.includes('1 + model.multicast')
    && chargeRenderer.includes('panel.append(charge, main, stats, multi)'),
    'gathering HUD renders per-marble charge and multicast rows');
check(has(read('src/ui/hud.js'), /UI_HIT_PROGRESS[\s\S]{0,220}_hud_renderSessionChargeStack/), 'hit progress updates refresh the per-marble charge stack');
const canvasRectFixture = { left: 100, top: 50, width: 400, height: 200 };
const canvasPointFixture = hud_system.ui_getCanvasPointForElement.call({
    canvas: { getBoundingClientRect: () => canvasRectFixture },
    width: 800,
    height: 400,
}, {
    getBoundingClientRect: () => ({ left: 140, top: 70, width: 40, height: 20 }),
}, { anchorX: 0.25, anchorY: 0.75, clamp: false });
check(canvasPointFixture?.x === 100 && canvasPointFixture?.y === 70, 'gathering HUD converts anchored DOM coordinates into canvas coordinates independent of declaration order');
const clampedCanvasPointFixture = hud_system.ui_getCanvasPointForElement.call({
    canvas: { getBoundingClientRect: () => canvasRectFixture },
    width: 800,
    height: 400,
}, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }),
});
check(clampedCanvasPointFixture?.x === 0 && clampedCanvasPointFixture?.y === 0, 'gathering HUD clamps off-canvas DOM targets to the canvas bounds');
check(has(spawnSystem, /gathering-ammo-panel\[data-marble-index="\$\{chargeSession\.marbleIndex\}"\][\s\S]{0,420}ui_getCanvasPointForElement\(targetPanel\)/), 'gathering hit feedback targets the matching per-marble ammo panel');
const stageCatalog = read('src/data/stage_shop_catalog.js');
check(has(stageCatalog, /kind:\s*['"]starter_boost['"]/), 'first run-shop visit can generate a free starter boost item');
check(has(stageCatalog, /runShopStarterBoostDamageRounds/), 'starter boost item displays a temporary damage duration');
check(has(runShop, /ensureInventoryForCurrentVisit[\s\S]*_runShopInventoryGeneratedForRound/), 'run shop inventory is generated once per active visit');
check(has(runShop, /ui_updateRunShopScheduleUI\s*\(\)/), 'run shop exposes bottom countdown UI renderer');

console.log('\n===================================================');
console.log(`  Result: ${passed}/${passed + failed} passed`);
if (failures.length > 0) {
    console.log('\n  Failed checks:');
    failures.forEach(failure => console.log(`    - ${failure}`));
}
console.log('===================================================');

process.exit(failed > 0 ? 1 : 0);
