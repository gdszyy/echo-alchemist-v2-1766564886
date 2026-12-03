// Pixel replacements shared by CSS and direct image callers.
const INSTRUMENT_PATHS = new Set([
    'ui/panels/potion/potion_alchemy_furnace_runtime.svg',
    'ui/sprites/ammo_queue_slot.png',
    'ui/sprites/gathering_charge_fill.png',
    'ui/sprites/gathering_charge_track.png',
    'ui/sprites/potion/potion_bottle_slot_runtime.svg',
    'ui/sprites/potion/potion_circle_rejected_runtime.svg',
    'ui/sprites/potion/potion_circle_stable_runtime.svg',
    'ui/sprites/potion/potion_collapse_smoke_runtime.svg',
    'ui/sprites/potion/potion_unknown_core_runtime.svg',
    'ui/sprites/potion/potion_unknown_link_runtime.svg',
    'ui/sprites/replace_card_attr_slot.png',
    'ui/sprites/rune_slot_filled.png',
    'ui/sprites/rune_slot_highlight.png',
    'ui/sprites/rune_slot_hover.png',
    'ui/sprites/rune_slot_idle.png',
    'ui/sprites/settings_btn_32.png',
    'ui/sprites/skill_charge_actual_fill.png',
    'ui/sprites/skill_charge_burst.png',
    'ui/sprites/skill_charge_crystal_empty.png',
    'ui/sprites/skill_charge_crystal_full.png',
    'ui/sprites/skill_charge_temp_fill.png',
    'ui/sprites/skill_cooldown_overlay.png',
    'ui/sprites/skill_editor_button.png',
    'ui/sprites/skill_sp_gem_hex_empty_runtime_candidate.png',
    'ui/sprites/skill_sp_gem_hex_full_runtime_candidate.png',
    'ui/sprites/skip_btn_metal.png',
    'ui/sprites/sp_gem_empty_32.png',
    'ui/sprites/sp_gem_full_32.png',
    'ui/sprites/speed_btn_x1.png',
    'ui/sprites/speed_btn_x2.png',
    'ui/sprites/speed_btn_x3.png',
    'ui/sprites/speed_btn_xslow.png',
]);
export function instrumentUrl(relativePath) {
    if (!INSTRUMENT_PATHS.has(relativePath)) return null;
    const stem = relativePath.split('/').pop().split('.')[0];
    return new URL('../../assets/pixel-production/instruments/' + stem + '.png', import.meta.url).href;
}
