// Phase 1 世界模拟战役扩展 - 只读枚举与共享契约常量
// 严格对齐 docs/design/world-march/01_world_sim_fog_and_boss_ecology.md §0 与 campaign/04..06 正典。

export const WORLD_SIZE = 60;
export const CELL_SCALE_KM = 1.0;
export const WORLD_CENTER = Object.freeze({ gx: 30, gy: 30 });
export const CORE_RADIUS = 5;
export const MACRO_TILE_SIZE = 3;
export const MAX_CREEP_CELLS_PER_ERA = 2;
export const BATTLE_COLS = 6;
export const BATTLE_VISIBLE_ROWS = 9;
export const ROWS_PER_WORLD_CELL = 18;

export const RING_IDS = Object.freeze([
    'ring_outer',
    'ring_alpha',
    'ring_beta',
    'ring_core',
    'ring_coast',
]);

export const CELL_MODES = Object.freeze([
    'settlement_town',
    'wild_march',
    'ruin_site',
    'rift_gate',
    'core_sanctum',
]);

export const FOG_STATES = Object.freeze([
    'unexplored',
    'sensed_clue',
    'scouted',
    'visited',
]);

export const RUIN_REVEAL_STATES = Object.freeze([
    'unknown_fog',
    'rumored',
    'identified',
]);

export const ALPHA_ROLES = Object.freeze([
    'collector',
    'conduit',
    'reservoir',
    'frontier',
    'dormant',
    'generic',
]);

export const FACILITY_IDS = Object.freeze([
    'fac_pinboard',
    'fac_fusion_furnace',
    'fac_fractionator',
    'fac_anvil',
    'fac_alchemy_table',
    'fac_trial_rig',
    'fac_mantle_siphon',
    'fac_relay_tower',
    'fac_quarantine_pod',
]);

export const FACILITY_STATUSES = Object.freeze([
    'intact_base',
    'damaged',
    'buried',
    'player_built',
    'player_upgraded',
    'destroyed_salvageable',
]);

export const BATTLE_TILE_TYPES = Object.freeze([
    'open_ground',
    'ruin_wall',
    'destructible_pillar',
    'npc_camp_shelter',
    'crystal_vein',
    'high_ground',
    'low_basin',
    'water_channel',
    'waystone_beacon',
]);

export const BOSS_IDS = Object.freeze([
    'boss_watermill_warden',
    'boss_outpost_automaton',
    'boss_slag_forger',
    'boss_ignis',
    'boss_glacies',
    'boss_micro',
    'boss_devourer',
    'boss_viridis',
    'boss_tesla',
    'boss_chimera',
    'boss_tribe_chieftain',
    'boss_resonance_behemoth',
    'boss_hijacked_golem',
    'boss_custos',
    'boss_ouroboros',
    'boss_arche',
    'boss_quarantine_leviathan',
]);

export const LEGEND_STATES = Object.freeze([
    'living_oral',
    'dead_text',
    'eradicated',
]);

export const LEGEND_TYPES = Object.freeze([
    'TUNING_KEY_DOOMBRINGER',
    'UNNAMED_RIFT_DEMON',
]);

export const CORE_ANCHOR_NPCS = Object.freeze([
    'caspar',
    'vesper',
    'marta',
    'vera',
    'custos',
]);

export const COMPANION_ID = 'lira';

export const DEEP_ANCHOR_SIPHON_COORDS = Object.freeze([
    Object.freeze({ uid: 'Y0-SIPHON-01', gx: 30, gy: 30, ringId: 'ring_core' }),
    Object.freeze({ uid: 'Y0-SIPHON-02', gx: 47, gy: 30, ringId: 'ring_alpha' }),
    Object.freeze({ uid: 'Y0-SIPHON-03', gx: 39, gy: 45, ringId: 'ring_alpha' }),
    Object.freeze({ uid: 'Y0-SIPHON-04', gx: 21, gy: 45, ringId: 'ring_alpha' }),
    Object.freeze({ uid: 'Y0-SIPHON-05', gx: 13, gy: 30, ringId: 'ring_alpha' }),
    Object.freeze({ uid: 'Y0-SIPHON-06', gx: 21, gy: 15, ringId: 'ring_alpha' }),
    Object.freeze({ uid: 'Y0-SIPHON-07', gx: 39, gy: 15, ringId: 'ring_alpha' }),
]);

export const YEAR0_FACILITY_QUOTA = 48;
