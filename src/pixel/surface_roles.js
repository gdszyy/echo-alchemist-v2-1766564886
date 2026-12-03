/* Legacy CSS references whose pixel successor is a shared frame or a room.
 * Canvas HUD owns the in-battle console; these bindings also cover DOM previews. */
const roles = {
    'panel-trim': ['round_title_panel_9s', 'merchant_journey_topbar_runtime_candidate',
        'rune_launcher_9s', 'rune_launcher_v2_9s', 'skill_charge_panel_9s'],
    panel: ['bottom_panel_9s', 'gathering_ammo_panel_9s', 'combat_console_left_wing_runtime_candidate',
        'combat_console_right_selected_runtime_candidate', 'settings_modal_9s', 'skill_bar_panel_9s'],
    inset: ['rune_grid_bg_9s', 'rune_grid_v2_9s', 'ammo_queue_panel_9s', 'combat_current_ammo_core_socket_runtime_candidate',
        'rune_info_plate_v2_9s', 'round_threat_plate_9s'],
    button: ['combat_damage_analysis_button_runtime_candidate','combat_rune_config_button_runtime_candidate','skill_button_frame_9s'],
    common: ['border_common_9s','replace_card_frame_C_9s'], rare: ['border_rare_9s','replace_card_frame_B_9s'],
    epic: ['border_epic_9s','replace_card_frame_A_9s'], legendary: ['border_legendary_9s','replace_card_frame_S_9s'],
    cursed: ['border_cursed_9s'],
};
const values = new Map();
for (const [role, stems] of Object.entries(roles)) {
    for (const stem of stems) values.set(stem, 'var(--px-frame-' + role + ')');
}
for (const [stem, room] of Object.entries({gameover_bg:'observatory', relic_overlay_bg:'relic', replace_ammo_bg:'foundry', truth_book_bg_9s:'archive'})) {
    const url = new URL('../../assets/pixel-production/rooms/' + room + '.png', import.meta.url);
    values.set(stem, 'url("' + url.href + '")');
}

export function pixelSurfaceValue(path) {
    return values.get(path.split('/').pop().replace(/\.[^.]+$/, '')) || null;
}
