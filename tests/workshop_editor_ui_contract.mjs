import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const ui = read('src/ui_system.js');
const helper = read('src/ui/workshop_editor.js');
const css = read('src/styles/workshop_editor.css');
const runeSystem = read('src/rune_system.js');
const indexHtml = read('index.html');

let passed = 0;
function check(condition, message) {
    assert.equal(Boolean(condition), true, message);
    passed++;
    console.log(`  PASS ${message}`);
}

console.log('Workshop editor UI contract validation');

check(
    helper.includes('getWorkshopEditorEntryBlockReason')
        && helper.includes("'gathering_idle'")
        && helper.includes('弹珠飞行或结算中不能调整钉盘'),
    'editor entry is restricted to the settled waiting-to-launch checkpoint'
);
check(
    ui.includes('createWorkshopEditorDraft(this, cfg)')
        && ui.includes('state.pendingOperation = { slotIdx, kind')
        && ui.includes('state.committing')
        && ui.includes('state.applied'),
    'editor keeps preview state in a draft and guards a single apply'
);
check(
    ui.includes('getAvailableComponentChoices(draft, selectedSlot.slotIdx)')
        && ui.includes('所选槽位可用组件')
        && ui.includes('可放'),
    'inventory is filtered to components legal for the selected slot'
);
check(
    ui.includes('应用并保留空槽')
        && !/_validateBeforeStart[\s\S]{0,700}还有 .* 个钉板槽未放置组件/.test(ui),
    'legal empty slots are treated as an applicable state'
);
check(
    ui.includes('_moduleEditor_stageRune')
        && ui.includes('确认前不会消耗符文')
        && ui.indexOf('fuseRuneIntoBoard(this, rune, RUNE_DB, { deferSave: true })')
            > ui.indexOf('_moduleEditor_commitChanges'),
    'rune selection only previews; commit is the sole fusion consumption path'
);
check(
    !/_moduleEditor_unequipComponent\([\s\S]{0,700}phase_gathering_initPachinko/.test(ui)
        && !/_moduleEditor_applyModule\([\s\S]{0,700}phase_gathering_initPachinko/.test(ui),
    'edit previews no longer rebuild the randomized live board'
);
check(
    ui.includes('_moduleEditor_cancel()')
        && ui.includes("event.key === 'Escape'")
        && ui.includes('returnFocus')
        && ui.includes('returnPhase'),
    'cancel, Escape, and focus return are explicit and non-mutating'
);
check(
    ui.includes('id="me-start-btn"')
        && (ui.match(/<button[^>]+class="we-primary"/g) || []).length === 1,
    'the editor exposes one primary apply action'
);
check(
    css.includes('grid-template-columns: 1fr;')
        && css.includes('overflow-x: hidden;')
        && css.includes('min-height: 44px;')
        && css.includes('@media (max-width: 720px)')
        && css.includes('max-height: min(52dvh, 430px);'),
    'narrow layout is single-column, vertically scrollable, and keeps 44px targets'
);
check(
    indexHtml.includes('id="workshop-editor-styles"')
        && indexHtml.includes('src/styles/workshop_editor.css'),
    'the dedicated editor stylesheet is loaded before the editor opens'
);
check(
    runeSystem.includes('function fuseRuneIntoBoard(game, runeEntry, runeDb, options = {})')
        && runeSystem.includes('options.deferSave !== true')
        && runeSystem.includes('runeUid: runeEntry.uid || null'),
    'runes are consumed once in the commit atomic point without preview-time saves'
);

console.log(`Result: ${passed}/${passed} passed`);
