/**
 * rune_system.js - 符文词条系统核心逻辑
 *
 * 提供以下函数：
 * - parseRuneGrid(grid, runewordDb): 解析 3x3 符文网格，匹配激活词条并返回合并后的属性加成对象
 * - calcRuneBaseStats(runeGrid, runeDb): 遍历网格，根据每个符文的 baseStat 和 level 累加基础属性层数
 * - rune_merge(runeObjects, runeInventory): 三同ID同等级符文合成为高一等级符文
 * - rune_reforge(runeObjects, runeInventory, game): 任意三符文重铸为新符文
 *
 * 变更记录 (Task 1: 数据结构升级)：
 * - 兼容新的对象格式 { id: string, level: number }，同时保持对旧字符串格式的向后兼容
 * - 新增 getRuneId(entry) 辅助函数，统一提取符文 ID
 *
 * 变更记录 (Task 3: 符文基础属性层数应用)：
 * - 新增 calcRuneBaseStats(runeGrid, runeDb)：遍历网格累加基础属性层数
 *
 * 变更记录 (Task 4: 符文合成与重铸逻辑)：
 * - 新增 rune_merge(runeObjects, runeInventory)：三同ID同等级符文合成为高一等级符文
 * - 新增 rune_reforge(runeObjects, runeInventory, game)：任意三符文重铸为新符文
 * - 新增 _removeRuneFromInventory 辅助函数
 *
 * 变更记录 (Spell Form V1: 符文组合法术化)：
 * - 3 符文词条默认按“核心轴线法阵”解析：pattern[1] 必须嵌套在 3x3 中心，
 *   pattern[0]/pattern[2] 作为外环试剂放在同一条穿心轴线两端（端点可反向）。
 * - 个别特殊词条可设置 spellFormula.shape = 'loose_line' 回退旧版同一路径无序匹配。
 */

import { loot_calcRuneDrop } from './loot_system.js';
import { getPegInfusionBlockReason, RUNE_DB, RUNEWORD_DB, RUNE_COLUMN_INDICES } from './rune_config.js';

export { RUNE_COLUMN_INDICES };

const CENTER_CELL_INDEX = 4;

const LEGACY_LINE_PATHS = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
];

const CORE_AXIS_PATHS = [
    [3, 4, 5],
    [1, 4, 7],
    [0, 4, 8],
    [2, 4, 6],
];

export const MAX_CORE_AXIS_RUNEWORD_LEVEL = CORE_AXIS_PATHS.length;

/**
 * getRuneId - 从网格条目中提取符文 ID（向后兼容辅助函数）
 *
 * @param {string|Object|null} entry - 网格条目，可以是：
 *   - null/undefined: 空格
 *   - string: 旧格式，直接作为 runeId（向后兼容）
 *   - Object { id, level }: 新格式，提取 id 字段
 * @returns {string|null} 符文 ID，若为空则返回 null
 */
function getRuneId(entry) {
    if (entry === null || entry === undefined) return null;
    if (typeof entry === 'string') return entry; // 向后兼容旧格式
    if (typeof entry === 'object' && entry.id) return entry.id; // 新格式
    return null;
}

function getRuneLevel(entry) {
    return entry?.level > 0 ? entry.level : 1;
}

const COLUMN_DEFAULTS = Object.freeze({
    damageMult: 1, shieldIgnore: 0, critChanceBonus: 0, executePct: 0, fragOnKill: 0,
    affinityBonusMult: 1, burnThresholdDelta: 0, pierceDecayReduction: 0,
    bounceBonus: 0, scatterBonus: 0, venomDotMult: 1,
});

function readColumn(grid, slotIndex, runeDb) {
    const runes = [];
    for (const cellIndex of RUNE_COLUMN_INDICES[slotIndex] || []) {
        const entry = grid[cellIndex];
        const id = getRuneId(entry);
        if (!id) continue;
        const def = runeDb.find(rune => rune.id === id);
        if (!def?.columnEffect) continue;
        const level = Number.isFinite(entry.level) ? Math.max(1, Math.floor(entry.level)) : 1;
        runes.push({ id, level, cellIndex, element: def.element, columnEffect: def.columnEffect });
    }
    return runes;
}

function addColumnEffect(result, effect, level) {
    for (const [key, value] of Object.entries(effect)) {
        if (!Object.hasOwn(COLUMN_DEFAULTS, key)) continue;
        result[key] += (value - COLUMN_DEFAULTS[key]) * level;
    }
}

// A slot outside the three physical columns (e.g. a phantom) has no implicit column.
export function calcRuneColumnBonusesForBullet(runeGrid = [], slotIndex = 0, recipe = {}, runeDb = RUNE_DB) {
    const result = { ...COLUMN_DEFAULTS, affinityMatched: false, activeBadges: [] };
    if (!Number.isInteger(slotIndex) || !RUNE_COLUMN_INDICES[slotIndex]) return result;
    for (const rune of readColumn(runeGrid, slotIndex, runeDb)) {
        const { element, level, columnEffect } = rune;
        addColumnEffect(result, columnEffect.universal, level);
        const matched = Number(recipe?.[element]) > 0;
        if (matched) {
            addColumnEffect(result, columnEffect.affinity, level);
            result.affinityMatched = true;
        }
        result.activeBadges.push({ id: rune.id, cellIndex: rune.cellIndex, element, level, matched });
    }
    return result;
}

// A row can link three bullets even outside the centre. This is a column
// combo, not a new spell activation: parseRuneGrid still uses CORE_AXIS_PATHS.
const CROSS_COLUMN_PATHS = LEGACY_LINE_PATHS.filter(path => path[0] % 3 !== path[2] % 3);

export function evaluateRuneGridByColumns(runeGrid = [], runeDb = RUNE_DB, runewordDb = RUNEWORD_DB) {
    const activeCells = new Set();
    const columns = RUNE_COLUMN_INDICES.map((cells, slotIndex) => {
        const runes = readColumn(runeGrid, slotIndex, runeDb);
        for (const rune of runes) activeCells.add(rune.cellIndex);
        return { slotIndex, cells, runes };
    });
    const ids = runeGrid.map(getRuneId);
    const crossCombos = [];
    for (const word of runewordDb) {
        if (!word.pattern?.length) continue;
        const paths = isCoreAxisWord(word)
            ? findCoreAxisMatches(word.pattern, ids, word.spellFormula, CROSS_COLUMN_PATHS)
            : findLooseLineMatches(word.pattern, ids).filter(path => path.some(i => i % 3 !== path[0] % 3));
        if (paths.length) crossCombos.push({ ...word, level: paths.length, paths });
    }
    return { columns, crossCombos, activeCells };
}

/**
 * parseRuneGrid - 解析 3x3 符文网格，返回激活词条的合并属性加成
 *
 * @param {Array<string|Object|null>} grid - 长度为 9 的数组，表示 3x3 网格（索引 0~8 对应左上到右下）
 *   支持两种格式：
 *   - 旧格式（向后兼容）: string runeId 或 null
 *   - 新格式: { id: string, level: number } 对象或 null
 *   索引布局：
 *     0 | 1 | 2
 *     3 | 4 | 5
 *     6 | 7 | 8
 * @param {Array<Object>} runewordDb - 词条数据库，每个词条含 id, name, pattern[], stats{}, spellFormula{}
 * @returns {{ activeStats: Object, activatedRunewords: Array<Object>, activatedCells: Set<number> }}
 *   - activeStats: 所有激活词条的 stats 合并对象，如 { pyro: 3, bounce: 1 }
 *   - activatedRunewords: 激活的词条对象数组
 *   - activatedCells: 参与激活词条的网格格子索引集合（用于高亮显示）
 */
function parseRuneGrid(grid, runewordDb) {
    // 将网格条目统一转换为符文 ID 数组（兼容新旧格式）
    const idGrid = grid.map(entry => getRuneId(entry));

    const activatedRunewords = [];
    const activatedCells = new Set();
    const activeStats = {};

    // 遍历每个词条，检查是否有路径匹配
    for (const runeword of runewordDb) {
        const pattern = runeword.pattern;
        if (!pattern || pattern.length === 0) continue;

        let localMatchedCells = new Set();
        const matches = findRunewordSpellMatches(runeword, idGrid);
        const matchCount = matches.length;

        for (const matched of matches) {
            matched.forEach(idx => localMatchedCells.add(idx));
        }

        if (matchCount > 0) {
            // 复制 runeword 对象，并注入 level 字段
            const activatedRuneword = { ...runeword, level: matchCount };
            activatedRunewords.push(activatedRuneword);
            
            // 记录参与激活的格子索引
            localMatchedCells.forEach(idx => activatedCells.add(idx));
            
            // 合并 stats (如果新词条还有 stats 的话，兼容处理)
            if (runeword.stats) {
                for (const [key, val] of Object.entries(runeword.stats)) {
                    activeStats[key] = (activeStats[key] || 0) + (val * matchCount);
                }
            }
        }
    }

    return { activeStats, activatedRunewords, activatedCells };
}

/**
 * calcRuneBaseStats - 计算网格中所有符文的基础属性层数加成
 *
 * 遍历 runeGrid（9个格子），根据每个符文的 baseStat、baseStatPerLevel 字段和 level 值，
 * 累加属性层数，返回基础属性加成对象。
 *
 * 层数计算公式：层数 = level × baseStatPerLevel
 * 其中 baseStatPerLevel 按稀有度分级：普通=1, 稀有=2, 史诗=3
 *
 * 兼容两种网格格式：
 * - 字符串格式（旧）: 'rune_pyro_1' → level 默认为 1
 * - 对象格式（新）: { id: 'rune_pyro_1', level: 2 } → level 为对象中的值
 *
 * @param {Array<string|Object|null>} runeGrid - 长度为 9 的符文网格数组
 * @param {Array<Object>} runeDb - 符文数据库（RUNE_DB），每个符文含 id, baseStat, baseStatPerLevel 字段
 * @returns {Object} 基础属性加成对象，如 { pyro: 3, bounce: 2 }
 *
 * @example
 * // 网格中有一个 Level 2 的烈焰符文（普通, baseStatPerLevel=1）和一个 Level 1 的炎核符文（稀有, baseStatPerLevel=2）
 * calcRuneBaseStats(
 *   [{ id: 'rune_pyro_1', level: 2 }, null, null, null, null, null, null, null, { id: 'rune_pyro_2', level: 1 }],
 *   RUNE_DB
 * )
 * // 返回: { pyro: 4 }  （烈焰: 2×1=2 + 炎核: 1×2=2）
 */
function calcRuneBaseStats(runeGrid, runeDb) {
    const baseStats = {};

    for (let i = 0; i < runeGrid.length; i++) {
        const cell = runeGrid[i];
        if (cell === null || cell === undefined) continue;

        // 提取符文 ID 和等级（兼容字符串和对象两种格式）
        let runeId, level;
        if (typeof cell === 'string') {
            runeId = cell;
            level = 1; // 字符串格式默认等级为 1
        } else if (typeof cell === 'object' && cell.id) {
            runeId = cell.id;
            level = (typeof cell.level === 'number' && cell.level > 0) ? cell.level : 1;
        } else {
            continue; // 无效格子，跳过
        }

        // 在 RUNE_DB 中查找对应符文定义
        const runeDef = runeDb.find(r => r.id === runeId);
        if (!runeDef) continue;

        // 获取 baseStat 字段（优先使用 baseStat，回退到 element）
        const statKey = runeDef.baseStat || runeDef.element;
        if (!statKey) continue;

        // 获取 baseStatPerLevel（稀有度加成倍率，默认为 1 向后兼容）
        const statPerLevel = (typeof runeDef.baseStatPerLevel === 'number' && runeDef.baseStatPerLevel > 0)
            ? runeDef.baseStatPerLevel
            : 1;

        // 累加属性层数：层数 = level × baseStatPerLevel
        baseStats[statKey] = (baseStats[statKey] || 0) + level * statPerLevel;
    }

    return baseStats;
}

function isCoreAxisWord(word) {
    return word.pattern?.length === 3 && word.spellFormula?.shape !== 'loose_line';
}

/**
 * findRunewordSpellMatches - 按词条法阵公式查找所有匹配轴线
 *
 * 默认法阵为“核心轴线法阵”：pattern[1] 是核心符文，必须落在 3x3 中央；
 * pattern[0] / pattern[2] 是外环试剂，必须放在任意穿过中央的轴线两端。
 * 这让符文组合从“凑材料”更接近“试剂 + 核心 + 试剂”的施法合成。
 *
 * 特殊词条可通过 spellFormula.shape = 'loose_line' 使用旧版全路径无序匹配。
 *
 * @param {Object} runeword - RUNEWORD_DB 中的词条定义
 * @param {Array<string|null>} idGrid - 完整 9 格符文 ID 网格
 * @returns {number[][]} 匹配到的格子索引数组列表
 */
function findRunewordSpellMatches(runeword, idGrid) {
    const pattern = runeword.pattern || [];
    const formula = runeword.spellFormula || {};
    if (!isCoreAxisWord(runeword)) {
        return findLooseLineMatches(pattern, idGrid);
    }
    return findCoreAxisMatches(pattern, idGrid, formula);
}

/**
 * findCoreAxisMatches - 查找核心嵌套在中央的三符文轴线法阵
 *
 * @param {string[]} pattern - 词条 pattern 数组
 * @param {Array<string|null>} idGrid - 完整 9 格符文 ID 网格
 * @param {Object} formula - 可选法阵公式配置
 * @returns {number[][]}
 */
function findCoreAxisMatches(pattern, idGrid, formula = {}, paths = CORE_AXIS_PATHS) {
    const { coreRuneId: centerRune, outerRuneIds: outerPattern } = getAxisIngredients(pattern, formula);
    const endpointOrder = formula.endpointOrder || 'flex';
    const matches = [];

    for (const indices of paths) {
        const [left, center, right] = indices;
        if (!centerRune || idGrid[center] !== centerRune) continue;
        const endpointRunes = [idGrid[left], idGrid[right]];
        if (endpointRunes.some(r => r === null || r === undefined)) continue;

        const endpointsMatch = endpointOrder === 'fixed'
            ? endpointRunes.every((rune, idx) => rune === outerPattern[idx])
            : sequenceMatchesPatternUnordered(endpointRunes, outerPattern);

        if (endpointsMatch) {
            matches.push([...indices]);
        }
    }

    return matches;
}

function getAxisIngredients(pattern, formula) {
    const centerSlot = Number.isInteger(formula?.centerSlot) ? formula.centerSlot : 1;
    return {
        coreRuneId: pattern[centerSlot],
        outerRuneIds: pattern.filter((_, index) => index !== centerSlot),
    };
}

/**
 * findLooseLineMatches - 旧版同一路径无序匹配回退
 *
 * @param {string[]} pattern - 词条 pattern 数组
 * @param {Array<string|null>} idGrid - 完整 9 格符文 ID 网格
 * @returns {number[][]}
 */
function findLooseLineMatches(pattern, idGrid) {
    const matches = [];
    for (const indices of LEGACY_LINE_PATHS) {
        const matched = findPatternInSequence(pattern, indices, idGrid);
        if (matched) matches.push(matched);
    }
    return matches;
}

/**
 * findPatternInSequence - 在路径的符文序列中查找 pattern（旧版无序）
 *
 * @param {string[]} pattern - 词条 pattern 数组
 * @param {number[]} indices - 路径的格子索引数组（与 grid 对应）
 * @param {Array<string|null>} idGrid - 完整的 9 格符文 ID 网格（已统一为字符串格式）
 * @returns {number[]|null} 若匹配成功，返回参与匹配的格子索引数组；否则返回 null
 */
function findPatternInSequence(pattern, indices, idGrid) {
    const patternLen = pattern.length;

    // 策略：在 indices 数组中，找到一个子序列（连续索引），
    // 其对应的非 null 符文集合（忽略顺序）与 pattern 集合一致。
    // 由于 3x3 网格中路径长度固定为 3，且大部分 pattern 长度也为 3，
    // 这里依然支持在较长路径中滑动窗口查找（虽然目前路径都是 3）。

    // 枚举所有可能的起始位置
    for (let start = 0; start <= indices.length - patternLen; start++) {
        // 提取从 start 开始的 patternLen 个格子
        const slice = indices.slice(start, start + patternLen);
        const sliceRunes = slice.map(i => idGrid[i]);

        // 无序匹配：slice 中的符文（忽略 null 和顺序）与 pattern 组成一致
        if (sequenceMatchesPatternUnordered(sliceRunes, pattern)) {
            return slice;
        }
    }

    return null;
}

/**
 * sequenceMatchesPatternUnordered - 检查格子序列（含 null）是否与 pattern 无序匹配
 *
 * 规则：过滤掉 null 后，剩余符文的种类和数量与 pattern 完全相同（忽略顺序）
 *
 * @param {Array<string|null>} sliceRunes - 格子序列中的符文（可含 null，已统一为字符串格式）
 * @param {string[]} pattern - 目标 pattern
 * @returns {boolean}
 */
function sequenceMatchesPatternUnordered(sliceRunes, pattern) {
    const filtered = sliceRunes.filter(r => r !== null && r !== undefined);
    if (filtered.length !== pattern.length) return false;

    // 统计 pattern 中各符文出现的次数
    const patternCounts = {};
    for (const id of pattern) {
        patternCounts[id] = (patternCounts[id] || 0) + 1;
    }

    // 统计 filtered 中各符文出现的次数
    const filteredCounts = {};
    for (const id of filtered) {
        filteredCounts[id] = (filteredCounts[id] || 0) + 1;
    }

    // 比较两个统计对象是否一致
    const patternKeys = Object.keys(patternCounts);
    const filteredKeys = Object.keys(filteredCounts);
    if (patternKeys.length !== filteredKeys.length) return false;

    return patternKeys.every(key => patternCounts[key] === filteredCounts[key]);
}

// ==================== 法阵缺口与可用材料 ====================

/** 用解析器的实际匹配路径定位词条，不能把不同路径激活的格子拼成一条轴。 */
export function analyzeRuneGridAxes(grid = [], inventory = [], runewordDb = []) {
    const ids = grid.map(getRuneId);
    const owned = new Set(inventory.map(getRuneId));
    const axes = CORE_AXIS_PATHS.map((cells, axisIndex) => ({
        axisIndex, cells: [...cells], status: 'idle', activeRuneword: null, almostMatches: [],
    }));

    for (const word of runewordDb) {
        if (word.pattern?.length !== 3) continue;
        const matches = findRunewordSpellMatches(word, ids);
        for (const path of matches) {
            const axis = axes.find(({ cells }) => cells.every((cell, i) => cell === path[i]));
            if (!axis || axis.activeRuneword) continue;
            axis.activeRuneword = { ...word, level: matches.length };
            axis.status = 'active';
        }
    }

    for (const axis of axes) {
        if (axis.activeRuneword) continue;
        const placed = axis.cells.map(cell => ids[cell] ?? null);
        if (placed.filter(Boolean).length !== 2) continue;
        const gap = placed.indexOf(null);
        for (const word of runewordDb) {
            if (!isCoreAxisWord(word)) continue;
            const { coreRuneId, outerRuneIds: [left, right] } = getAxisIngredients(word.pattern, word.spellFormula);
            const orientations = [[left, coreRuneId, right]];
            if (left !== right && word.spellFormula?.endpointOrder !== 'fixed') {
                orientations.push([right, coreRuneId, left]);
            }
            const expected = orientations.find(order => placed.every((id, i) => i === gap || id === order[i]));
            if (!expected) continue;
            const neededRuneId = expected[gap];
            axis.almostMatches.push({
                runeword: word, missingCell: axis.cells[gap], neededRuneId,
                ownedInInventory: owned.has(neededRuneId),
            });
        }
        if (axis.almostMatches.length) axis.status = 'almost';
    }
    return axes;
}

function countRuneIds(entries) {
    const counts = new Map();
    for (const entry of entries) {
        const id = getRuneId(entry);
        if (id) counts.set(id, (counts.get(id) || 0) + 1);
    }
    return counts;
}

/** 中心只占用一枚。端点按每轴用量计算，允许端点同名或与中心同名。 */
export function findFormableRunewords(grid = [], inventory = [], runewordDb = []) {
    const counts = countRuneIds(grid.slice(0, 9).concat(inventory));
    const active = parseRuneGrid(grid, runewordDb).activatedRunewords;
    const levels = new Map(active.map(word => [word.id, word.level]));
    const formable = [];
    for (const word of runewordDb) {
        if (!word.pattern?.length) continue;
        const isCore = isCoreAxisWord(word);
        const { coreRuneId, outerRuneIds } = isCore
            ? getAxisIngredients(word.pattern, word.spellFormula)
            : { coreRuneId: null, outerRuneIds: [...word.pattern] };
        if (isCore && !counts.has(coreRuneId)) continue;
        let maxLevel = isCore ? MAX_CORE_AXIS_RUNEWORD_LEVEL : 1;
        for (const [id, perAxis] of countRuneIds(outerRuneIds)) {
            const available = (counts.get(id) || 0) - (id === coreRuneId ? 1 : 0);
            maxLevel = Math.min(maxLevel, Math.floor(available / perAxis));
        }
        if (maxLevel < 1) continue;
        const currentLevel = levels.get(word.id) || 0;
        formable.push({
            id: word.id, runeword: word, maxLevel, isCurrentlyActive: currentLevel > 0,
            currentLevel, coreRuneId, outerRuneIds,
        });
    }
    return formable.sort((a, b) => a.isCurrentlyActive - b.isCurrentlyActive
        || b.maxLevel - a.maxLevel
        || (a.runeword.name || a.id).localeCompare(b.runeword.name || b.id, 'zh-CN'));
}

// ==================== 符文合成与重铸系统 ====================

/** 同 ID、同等级的网格与背包材料，索引始终指向调用方的原数组。 */
export function findMergeableRuneGroups(runeGrid = [], runeInventory = []) {
    const groups = new Map();
    const collect = (entry, index, zone) => {
        const id = getRuneId(entry);
        if (!id) return;
        const level = getRuneLevel(entry);
        const key = `${id}::${level}`;
        if (!groups.has(key)) {
            groups.set(key, { id, level, totalCount: 0, gridIndices: [], inventoryIndices: [] });
        }
        const group = groups.get(key);
        group[zone].push(index);
        group.totalCount++;
    };
    runeGrid.slice(0, 9).forEach((entry, i) => collect(entry, i, 'gridIndices'));
    runeInventory.forEach((entry, i) => collect(entry, i, 'inventoryIndices'));
    return [...groups.values()]
        .filter(group => group.totalCount >= 3)
        .map(group => ({
            ...group, mergeCount: Math.floor(group.totalCount / 3), usesGrid: group.gridIndices.length > 0,
        }))
        .sort((a, b) => b.usesGrid - a.usesGrid || b.level - a.level
            || b.totalCount - a.totalCount || a.id.localeCompare(b.id));
}

/** 先确定全部消耗位置，再原地合成。中心、激活格、低序号格依次优先保留。 */
export function rune_merge_smart(id, level, runeGrid, runeInventory, runewordDb = null) {
    const group = findMergeableRuneGroups(runeGrid, runeInventory)
        .find(candidate => candidate.id === id && candidate.level === level);
    if (!group) {
        return {
            success: false, result: null, upgradedGridIndex: null,
            consumedFromGrid: 0, consumedFromInventory: 0, error: '材料不足 3 枚',
        };
    }
    const { gridIndices, inventoryIndices, usesGrid } = group;
    if (usesGrid && runewordDb) {
        const { activatedCells } = parseRuneGrid(runeGrid, runewordDb);
        gridIndices.sort((a, b) => activatedCells.has(b) - activatedCells.has(a) || a - b);
    }
    const upgradedGridIndex = gridIndices.includes(CENTER_CELL_INDEX) ? CENTER_CELL_INDEX : gridIndices[0] ?? null;
    const fromInventory = inventoryIndices.slice(usesGrid ? -2 : -3);
    const consumedFromGrid = 3 - fromInventory.length;
    const result = { id, level: level + 1 };
    for (const index of fromInventory.reverse()) runeInventory.splice(index, 1);
    if (usesGrid) {
        runeGrid[upgradedGridIndex] = result;
        const others = gridIndices.filter(index => index !== upgradedGridIndex);
        for (let i = 1; i < consumedFromGrid; i++) runeGrid[others.pop()] = null;
    } else {
        runeInventory.push(result);
    }
    return {
        success: true, result, upgradedGridIndex,
        consumedFromGrid, consumedFromInventory: fromInventory.length, error: null,
    };
}

const REFORGE_RARITY_WEIGHT = { common: 0, rare: 10, epic: 40, legendary: 80 };

/** 仅推荐背包下标，不移除材料，也不触发重铸的随机掉落。 */
export function selectReforgeCandidates(inventory = [], grid = [], runewordDb = [], runeDb = RUNE_DB) {
    const empty = { indices: [], expectedLevel: 1, hasHighValueWarning: false };
    if (inventory.length < 3) return empty;
    const needed = new Set(findFormableRunewords(grid, inventory, runewordDb)
        .filter(word => !word.isCurrentlyActive)
        .flatMap(word => word.runeword.pattern));
    const rarities = new Map(runeDb.map(rune => [rune.id, rune.rarity]));
    const candidates = [];
    inventory.forEach((entry, index) => {
        const id = getRuneId(entry);
        if (!id) return;
        const level = getRuneLevel(entry);
        const rarity = rarities.get(id) ?? entry.rarity ?? 'common';
        const score = level * 100 + (REFORGE_RARITY_WEIGHT[rarity] ?? 0) + (needed.has(id) ? 25 : 0);
        candidates.push({ index, level, rarity, score });
    });
    if (candidates.length < 3) return empty;
    const selected = candidates.sort((a, b) => a.score - b.score).slice(0, 3);
    return {
        indices: selected.map(rune => rune.index),
        expectedLevel: Math.max(1, Math.floor(selected.reduce((sum, rune) => sum + rune.level, 0) / 3)),
        hasHighValueWarning: selected.some(rune =>
            rune.level >= 2 || rune.rarity === 'epic' || rune.rarity === 'legendary'),
    };
}

/**
 * _removeRuneFromInventory - 从 runeInventory 中移除一个符文对象（精确匹配 id 和 level）
 *
 * 每次调用只移除一个匹配项（防止一次性移除多个相同符文）。
 *
 * @param {Array<{id: string, level: number}>} runeInventory - 符文背包数组
 * @param {{ id: string, level: number }} runeObj - 要移除的符文对象
 * @returns {boolean} 是否成功移除
 */
function _removeRuneFromInventory(runeInventory, runeObj) {
    const idx = runeInventory.findIndex(r => r.id === runeObj.id && r.level === runeObj.level);
    if (idx === -1) return false;
    runeInventory.splice(idx, 1);
    return true;
}

/**
 * rune_merge - 符文合成：三个同 ID、同等级的符文合成为高一等级的同名符文
 *
 * 规则（来自设计文档 §4.1）：
 *   Rune A (Lv X) × 3  =>  Rune A (Lv X+1)
 *
 * @param {Array<{id: string, level: number}>} runeObjects - 三个符文对象数组
 * @param {Array<{id: string, level: number}>} runeInventory - 符文背包（会被原地修改）
 * @returns {{
 *   success: boolean,
 *   result: {id: string, level: number}|null,
 *   error: string|null
 * }}
 *   - success: 合成是否成功
 *   - result: 合成产出的新符文对象（成功时）
 *   - error: 失败原因描述（失败时）
 */
function rune_merge(runeObjects, runeInventory) {
    // ---- 输入校验 ----
    if (!Array.isArray(runeObjects) || runeObjects.length !== 3) {
        return { success: false, result: null, error: '合成需要恰好 3 个符文对象' };
    }

    const [runeA, runeB, runeC] = runeObjects;

    // 校验三个符文的 id 必须相同
    if (runeA.id !== runeB.id || runeA.id !== runeC.id) {
        return {
            success: false,
            result: null,
            error: `合成失败：三个符文的 id 必须相同（当前：${runeA.id}, ${runeB.id}, ${runeC.id}）`
        };
    }

    // 校验三个符文的 level 必须相同
    if (runeA.level !== runeB.level || runeA.level !== runeC.level) {
        return {
            success: false,
            result: null,
            error: `合成失败：三个符文的 level 必须相同（当前：${runeA.level}, ${runeB.level}, ${runeC.level}）`
        };
    }

    const sharedId = runeA.id;
    const sharedLevel = runeA.level;

    // ---- 预检：确认背包中有足够数量的符文（原子性保障）----
    // 统计背包中 id 和 level 均匹配的符文数量
    const matchCount = runeInventory.filter(r => r.id === sharedId && r.level === sharedLevel).length;
    if (matchCount < 3) {
        return {
            success: false,
            result: null,
            error: '合成失败：背包中不存在足够数量的目标符文'
        };
    }

    // ---- 从背包移除三个符文 ----
    [runeA, runeB, runeC].forEach(rune => _removeRuneFromInventory(runeInventory, rune));

    // ---- 生成合成结果 ----
    const mergedRune = { id: sharedId, level: sharedLevel + 1 };
    runeInventory.push(mergedRune);

    return { success: true, result: mergedRune, error: null };
}

/**
 * rune_reforge - 符文重铸：任意三个符文重铸为一个全新的随机符文
 *
 * 规则（来自设计文档 §4.2）：
 *   - 等级计算：newLevel = Math.max(1, Math.floor((lvA + lvB + lvC) / 3))
 *   - 种类选择：调用 loot_calcRuneDrop(game) 智能掉落算法获取新符文 ID
 *
 * @param {Array<{id: string, level: number}>} runeObjects - 三个符文对象数组（任意组合）
 * @param {Array<{id: string, level: number}>} runeInventory - 符文背包（会被原地修改）
 * @param {Object} game - Game 实例（传递给 loot_calcRuneDrop 用于智能掉落计算）
 * @returns {{
 *   success: boolean,
 *   result: {id: string, level: number}|null,
 *   error: string|null
 * }}
 *   - success: 重铸是否成功
 *   - result: 重铸产出的新符文对象（成功时）
 *   - error: 失败原因描述（失败时）
 */
function rune_reforge(runeObjects, runeInventory, game) {
    // ---- 输入校验 ----
    if (!Array.isArray(runeObjects) || runeObjects.length !== 3) {
        return { success: false, result: null, error: '重铸需要恰好 3 个符文对象' };
    }

    const [runeA, runeB, runeC] = runeObjects;

    // ---- 计算新等级 ----
    const lvA = runeA.level;
    const lvB = runeB.level;
    const lvC = runeC.level;
    const newLevel = Math.max(1, Math.floor((lvA + lvB + lvC) / 3));

    // ---- 调用智能掉落算法获取新符文 ID ----
    // loot_calcRuneDrop 返回 { runeId, level }，重铸仅需 runeId，level 由三个输入符文算得
    const reforgeDropResult = loot_calcRuneDrop(game);
    const newId = reforgeDropResult.runeId;
    if (!newId) {
        return {
            success: false,
            result: null,
            error: '重铸失败：loot_calcRuneDrop 未能返回有效的符文 ID'
        };
    }

    // ---- 预检：确认背包中有足够数量的符文（原子性保障）----
    // 对每个输入符文逐一检查背包中是否存在匹配项（考虑重复符文的情况）
    const inventoryCopy = [...runeInventory];
    const allPresent = [runeA, runeB, runeC].every(rune => {
        const idx = inventoryCopy.findIndex(r => r.id === rune.id && r.level === rune.level);
        if (idx === -1) return false;
        inventoryCopy.splice(idx, 1); // 临时移除，避免重复计数
        return true;
    });
    if (!allPresent) {
        return {
            success: false,
            result: null,
            error: '重铸失败：背包中不存在足够数量的目标符文'
        };
    }

    // ---- 从背包移除三个符文 ----
    [runeA, runeB, runeC].forEach(rune => _removeRuneFromInventory(runeInventory, rune));

    // ---- 生成重铸结果 ----
    const reforgedRune = { id: newId, level: newLevel };
    runeInventory.push(reforgedRune);

    return { success: true, result: reforgedRune, error: null };
}

function comparePlacement(grid, cellIndex, runeEntry, runewordDb) {
    const nextGrid = [...grid];
    nextGrid[cellIndex] = runeEntry;
    const before = parseRuneGrid(grid, runewordDb).activatedRunewords;
    const after = parseRuneGrid(nextGrid, runewordDb).activatedRunewords;
    const previousLevels = new Map(before.map(word => [word.id, word.level]));
    const gains = after.filter(word => word.level > (previousLevels.get(word.id) || 0));
    return { before, after, previousLevels, gains };
}

/** 新增和升阶返回放置后的词条，降阶和消失返回放置前的词条。 */
export function predictPlacementDetails(grid = [], cellIndex, runeEntry, runewordDb = []) {
    const { before, after, previousLevels, gains } = comparePlacement(grid, cellIndex, runeEntry, runewordDb);
    const nextLevels = new Map(after.map(word => [word.id, word.level]));
    return {
        newRunewords: gains.filter(word => !previousLevels.has(word.id)),
        upgradedRunewords: gains.filter(word => previousLevels.has(word.id)),
        lostRunewords: before.filter(word => word.level > (nextLevels.get(word.id) || 0)),
    };
}

/**
 * getNewRunewordsOnPlacement - 预测在特定格子放入特定符文后，会新增哪些词条
 *
 * @param {Array<string|Object|null>} currentGrid - 当前 9 格网格
 * @param {number} cellIndex - 要放入的格子索引 (0-8)
 * @param {string|Object} runeEntry - 要放入的符文
 * @param {Array<Object>} runewordDb - 词条数据库
 * @returns {Array<Object>} 新增激活的词条对象数组
 */
function getNewRunewordsOnPlacement(currentGrid, cellIndex, runeEntry, runewordDb) {
    // 旧接口按数据库顺序混排新增与升阶。
    return comparePlacement(currentGrid, cellIndex, runeEntry, runewordDb).gains;
}

/**
 * fuseRuneIntoBoard - [v2 钉板模块化] 把符文消耗到钉板上
 *
 * 把一颗符文从 game.runeInventory 中移除，并把其元素属性写入 game.pendingFusions，
 * 由 phase_gathering_initPachinko 在采集阶段开始前应用到随机普通钉子。
 *
 * 融合数量上限 = 符文等级（高级符文一次注入更多）。
 *
 * @param {Object} game - 游戏实例（含 runeInventory / pendingFusions）
 * @param {Object} runeEntry - 要融合的符文 { id, level, uid? }
 * @param {Array}  runeDb - RUNE_DB
 * @param {{deferSave?: boolean}} options - 编辑器提交时可延迟持久化，以便同一次应用只保存一次
 * @returns {{ ok: boolean, message: string, element?: string, count?: number }}
 */
function fuseRuneIntoBoard(game, runeEntry, runeDb, options = {}) {
    if (!game || !runeEntry) {
        return { ok: false, message: '无效的符文或游戏实例' };
    }
    const runeId = getRuneId(runeEntry);
    if (!runeId) return { ok: false, message: '无法识别符文 ID' };

    const runeDef = (runeDb || []).find(r => r.id === runeId);
    if (!runeDef) return { ok: false, message: '符文定义不存在' };

    const element = runeDef.element || runeDef.baseStat;
    const blockReason = getPegInfusionBlockReason(element);
    if (blockReason) return { ok: false, message: blockReason };

    const level = (typeof runeEntry.level === 'number' && runeEntry.level > 0) ? runeEntry.level : 1;

    // 提交点必须同时完成“从仓库扣一枚符文”和“写入一次融合结果”。
    if (!Array.isArray(game.runeInventory)) {
        return { ok: false, message: '符文仓库不可用' };
    }
    let removeIdx = -1;
    if (runeEntry.uid) {
        removeIdx = game.runeInventory.findIndex(r => r && r.uid === runeEntry.uid);
    }
    if (removeIdx === -1) {
        removeIdx = game.runeInventory.findIndex(r => {
            const id = getRuneId(r);
            const lv = (typeof r === 'object' && typeof r.level === 'number') ? r.level : 1;
            return id === runeId && lv === level;
        });
    }
    if (removeIdx === -1) {
        return { ok: false, message: '符文不在背包中' };
    }

    if (!Array.isArray(game.pendingFusions)) game.pendingFusions = [];
    game.runeInventory.splice(removeIdx, 1);
    game.pendingFusions.push({
        element,
        count: level,
        runeId,
        runeUid: runeEntry.uid || null,
        sourceLevel: level,
    });
    if (options.deferSave !== true && typeof game.sys_saveData === 'function') {
        game.sys_saveData();
    }

    return { ok: true, message: `已融合 ${runeDef.name || runeId} → 钉板将赋予 ${level} 颗 ${element} 钉子`, element, count: level };
}

export { parseRuneGrid, calcRuneBaseStats, getRuneId, rune_merge, rune_reforge, getNewRunewordsOnPlacement, fuseRuneIntoBoard };
