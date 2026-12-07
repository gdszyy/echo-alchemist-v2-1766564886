/**
 * scripts/generate_scheme_c_audio.mjs — Ver 13.7 方案 C 暗黑炼金 AI 音频一键生成脚本
 *
 * 支持两条官方 API 管线（均采用原生 Node fetch，零外部 npm 依赖）：
 *   1) BGM 分轨：Google Gemini API Interactions 端点（model: lyria-3.5 或 --clip 使用 lyria-3-clip-preview）
 *      需要环境变量 GEMINI_API_KEY
 *   2) 炼金 Foley 拟音：ElevenLabs Sound Generation API（POST /v1/sound-generation）
 *      需要环境变量 ELEVENLABS_API_KEY
 *
 * 常用命令：
 *   node scripts/generate_scheme_c_audio.mjs --dry-run                    # 预演检查全部提示词与目标文件（无需 Key）
 *   node scripts/generate_scheme_c_audio.mjs --bgm-only                   # 生成 4 首暗黑炼金核心场景分轨
 *   node scripts/generate_scheme_c_audio.mjs --bgm-only --clip            # 使用 30s lyria-3-clip-preview 快速打样
 *   node scripts/generate_scheme_c_audio.mjs --sfx-only --variants 2      # 生成 18 组 × 2 变体暗黑炼金拟音
 *   node scripts/generate_scheme_c_audio.mjs --only sanctuary,refine_quench_ok
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildManifestFromDisk } from './sync_audio_manifest.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const AUDIO_DIR = path.join(REPO_ROOT, 'assets', 'audio');

export const SCHEME_C_BGM_PROMPTS = Object.freeze({
    sanctuary: {
        filename: 'bgm_sanctuary_dmin_96bpm.mp3',
        bpm: 96,
        prompt: 'Dark gothic alchemy sanctuary background music, 96 BPM, D harmonic minor, strictly instrumental, seamless loopable 60-second chamber orchestration. Pipe organ low D2 drone, delicate baroque harpsichord arpeggios, eerie wet-glass harmonica overtones, bowed solo cello, subtle antique brass clockwork ticking, distant muffled cathedral stone-hall reverb. Mysterious, arcane, somber, medieval occult workshop mood. NO electronic kick drum, NO EDM beat, NO modern synth bass, NO vocals.',
    },
    combat: {
        filename: 'bgm_combat_dmin_118bpm.mp3',
        bpm: 118,
        prompt: 'Dark gothic alchemy tactical combat music, 118 BPM, D harmonic minor and D Phrygian dominant, strictly instrumental, seamless loopable 60-second arrangement. Driving bowed cello ostinato, crisp harpsichord counter-melody, deep leather ritual war drums and timpani pulses, muted anvil percussion accents, haunting dark strings and low brass swells, cathedral stone chamber acoustics. Tense, methodical, occult dark fantasy battle. NO EDM four-on-the-floor kick, NO dubstep, NO vocals.',
    },
    boss_calm: {
        filename: 'bgm_boss_calm_dmin_132bpm.mp3',
        bpm: 132,
        prompt: 'Epic dark gothic alchemy boss battle phase 1, 132 BPM, D Phrygian dominant, strictly instrumental, seamless loopable 60-second composition. Menacing grand pipe organ chords, aggressive staccato dark strings, relentless pounding war drums and taiko, wordless monastic male choir chants, tolling cathedral bronze bell motif, forged iron anvil strikes. Ominous, theatrical, dark fantasy alchemy boss theme. NO spoken lyrics, NO pop synth.',
    },
    boss_rage: {
        filename: 'bgm_boss_rage_dmin_144bpm.mp3',
        bpm: 144,
        prompt: 'Frenzied dark gothic alchemy final boss phase 2 climax, 144 BPM, D harmonic minor, strictly instrumental, seamless loopable 60-second finale. Virtuosic frantic harpsichord and dark string runs, thunderous double-time ritual war drums and metallic anvil slams, soaring pipe organ fortissimo, dramatic wordless cathedral choir crescendo, dissonant tritone brass stabs. Relentless, desperate, gothic occult finale. NO EDM club beat, NO spoken lyrics.',
    },
});

export const SCHEME_C_SFX_PROMPTS = Object.freeze({
    gacha_shaker_clink: { durationSec: 0.5, prompt: 'Heavy glass alchemy marble clinking crisply inside a hollow antique brass rotary chamber, short dry foley tap, stone workshop room tone' },
    gacha_gate_open: { durationSec: 0.7, prompt: 'Heavy brass alchemy sluice gate unlatching with mechanical ratchet click and resonant metallic slide, crisp tactile steampunk gothic foley' },
    gacha_wheel_open: { durationSec: 0.5, prompt: 'Antique brass clockwork ratchet wheel tooth clicking smoothly into place with warm bell resonance, crisp dark alchemy apparatus foley' },
    gacha_wheel_locked: { durationSec: 0.5, prompt: 'Heavy wrought iron deadbolt slamming shut with dull metallic thud and short muted clank, ominous dark dungeon lock foley' },
    gacha_rare_slowmo: { durationSec: 1.8, prompt: 'Cinematic time-dilation sub bass drop blended with shimmering golden alchemy glass resonance and distant cathedral bronze bell swell' },
    gacha_golden_reveal: { durationSec: 2.0, prompt: 'Majestic gothic alchemy discovery chime, resonant golden cathedral bells and crystal harmonics swelling in a stone hall, dark fantasy loot reveal' },
    forge_peg_hit: { durationSec: 0.5, prompt: 'Small mithril silver pin struck cleanly by a dense glass marble, bright delicate metallic ping with short warm tail, dry studio foley' },
    forge_orb_showcase: { durationSec: 1.2, prompt: 'Mystical alchemy crystal orb levitating closer with airy glass refraction whoosh and harmonic chime shimmer, slow-motion magical focus' },
    forge_evolve_burst: { durationSec: 1.8, prompt: 'Arcane crucible fusion burst, deep forge sub impact followed by crystalline harmonic bloom and warm brass resonance in a gothic stone hall' },
    refine_quench_ok: { durationSec: 1.6, prompt: 'Red-hot forged metal plunged into dark alchemy oil with crisp sizzling steam hiss, immediately crowned by a triumphant bronze anvil chime' },
    refine_crack: { durationSec: 0.9, prompt: 'Obsidian gemstone and thick alchemy flask developing a sharp hairline fracture crack with subtle ceramic tinkling shards, restrained foley' },
    combat_shoot: { durationSec: 0.5, prompt: 'Compact antique brass pneumatic alchemy cannon firing a dense marble, punchy mechanical hammer click with tight low-end air thump' },
    combat_hit_pyro: { durationSec: 0.6, prompt: 'Alchemical Greek fire vial igniting on impact with fierce flame whoosh and crackling ember burst, punchy dark fantasy combat SFX' },
    combat_hit_cryo: { durationSec: 0.6, prompt: 'Instant frost crystal flash-freeze and sharp brittle ice shattering on impact, crisp cold high-frequency sparkle, dark fantasy SFX' },
    combat_hit_lightning: { durationSec: 0.5, prompt: 'Tesla brass coil high-voltage electric arc snapping sharply with tight thunder crackle, dark alchemy steampunk lightning hit SFX' },
    combat_hit_venom: { durationSec: 0.6, prompt: 'Corrosive green alchemy acid splashing and sizzling fiercely with wet bubbling hiss, short punchy dark fantasy poison impact' },
    combat_explosion: { durationSec: 1.1, prompt: 'Alchemical black-powder bomb detonation in a stone chamber, deep chesty sub rumble with shattering glass and muffled stone echo' },
    ui_brass_click: { durationSec: 0.5, prompt: 'Tactile antique brass dial detent click against carved obsidian slate, crisp subtle luxury mechanical UI click foley' },
});

function extractBase64AudioFromInteraction(json) {
    if (!json || typeof json !== 'object') return null;
    if (json.output_audio?.data) return json.output_audio.data;
    const collections = [json.outputs, json.steps, json.candidates];
    for (const list of collections) {
        if (!Array.isArray(list)) continue;
        for (let i = list.length - 1; i >= 0; i--) {
            const item = list[i];
            if (item?.type === 'audio' && item.data) return item.data;
            if (item?.audio?.data) return item.audio.data;
            if (item?.inlineData?.data && String(item.inlineData.mimeType || '').startsWith('audio/')) {
                return item.inlineData.data;
            }
            const parts = item?.content?.parts || item?.outputs || item?.parts;
            if (Array.isArray(parts)) {
                for (let j = parts.length - 1; j >= 0; j--) {
                    const p = parts[j];
                    if (p?.type === 'audio' && p.data) return p.data;
                    if (p?.inlineData?.data && String(p.inlineData.mimeType || '').startsWith('audio/')) {
                        return p.inlineData.data;
                    }
                }
            }
        }
    }
    return null;
}

async function generateLyriaStem(key, spec, { apiKey, model }) {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Api-Revision': '2026-05-20',
            'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
            model,
            input: spec.prompt,
        }),
    });
    if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Lyria HTTP ${res.status} (${key}): ${body.slice(0, 240)}`);
    }
    const json = await res.json();
    const b64 = extractBase64AudioFromInteraction(json);
    if (!b64) {
        throw new Error(`Lyria 响应未包含音频数据 (${key})`);
    }
    const outPath = path.join(AUDIO_DIR, 'stems', spec.filename);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
    return outPath;
}

async function generateElevenLabsSfx(slotId, spec, variantIndex, { apiKey }) {
    const res = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'xi-api-key': apiKey,
        },
        body: JSON.stringify({
            text: spec.prompt,
            duration_seconds: Math.max(0.5, Math.min(22, spec.durationSec)),
            prompt_influence: 0.45,
        }),
    });
    if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`ElevenLabs HTTP ${res.status} (${slotId}#${variantIndex}): ${body.slice(0, 240)}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const suffix = String(variantIndex).padStart(2, '0');
    const outPath = path.join(AUDIO_DIR, 'sfx', `${slotId}_${suffix}.mp3`);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    return outPath;
}

async function main() {
    const args = process.argv.slice(2);
    const dryRun = args.includes('--dry-run');
    const bgmOnly = args.includes('--bgm-only');
    const sfxOnly = args.includes('--sfx-only');
    const useClip = args.includes('--clip');
    const onlyIdx = args.indexOf('--only');
    const onlySet = onlyIdx >= 0 && args[onlyIdx + 1]
        ? new Set(args[onlyIdx + 1].split(',').map((s) => s.trim()).filter(Boolean))
        : null;
    const varIdx = args.indexOf('--variants');
    const variants = Math.max(1, Math.min(3, Number(varIdx >= 0 ? args[varIdx + 1] : 2) || 2));

    const runBgm = !sfxOnly;
    const runSfx = !bgmOnly;
    const lyriaModel = useClip ? 'lyria-3-clip-preview' : 'lyria-3.5';

    const bgmTargets = Object.entries(SCHEME_C_BGM_PROMPTS).filter(([k]) => !onlySet || onlySet.has(k));
    const sfxTargets = Object.entries(SCHEME_C_SFX_PROMPTS).filter(([k]) => !onlySet || onlySet.has(k));

    if (dryRun) {
        console.log('=== 方案 C 暗黑炼金 AI 音频生成预演 (--dry-run) ===');
        if (runBgm) {
            console.log(`\n[BGM 分轨 · Google Gemini API · model=${lyriaModel} · 需要 GEMINI_API_KEY]`);
            for (const [k, spec] of bgmTargets) {
                console.log(`  - ${k} (${spec.bpm} BPM) -> assets/audio/stems/${spec.filename}`);
                console.log(`    Prompt: ${spec.prompt}`);
            }
        }
        if (runSfx) {
            console.log(`\n[炼金拟音 Foley · ElevenLabs Sound Generation · ${variants} 变体/槽位 · 需要 ELEVENLABS_API_KEY]`);
            for (const [k, spec] of sfxTargets) {
                console.log(`  - ${k} (${spec.durationSec}s ×${variants}) -> assets/audio/sfx/${k}_01..0${variants}.mp3`);
                console.log(`    Prompt: ${spec.prompt}`);
            }
        }
        console.log('\n预演完成（未发起网络请求）。配置环境变量后去掉 --dry-run 即可直接生成并自动更新 assets/audio/manifest.json。');
        return;
    }

    const geminiKey = process.env.GEMINI_API_KEY || '';
    const elevenKey = process.env.ELEVENLABS_API_KEY || '';
    let generatedCount = 0;

    if (runBgm) {
        if (!geminiKey) {
            console.warn('[generate_scheme_c_audio] 未检测到 GEMINI_API_KEY，跳过 BGM 分轨生成（可设置后运行 --bgm-only）。');
        } else {
            for (const [k, spec] of bgmTargets) {
                console.log(`[Lyria ${lyriaModel}] 正在生成分轨 ${k} (${spec.bpm} BPM)...`);
                const out = await generateLyriaStem(k, spec, { apiKey: geminiKey, model: lyriaModel });
                console.log(`  -> 已写入 ${path.relative(REPO_ROOT, out)}`);
                generatedCount++;
            }
        }
    }

    if (runSfx) {
        if (!elevenKey) {
            console.warn('[generate_scheme_c_audio] 未检测到 ELEVENLABS_API_KEY，跳过炼金拟音生成（可设置后运行 --sfx-only）。');
        } else {
            for (const [slotId, spec] of sfxTargets) {
                for (let v = 1; v <= variants; v++) {
                    console.log(`[ElevenLabs] 正在生成拟音 ${slotId} 变体 #${v}/${variants}...`);
                    const out = await generateElevenLabsSfx(slotId, spec, v, { apiKey: elevenKey });
                    console.log(`  -> 已写入 ${path.relative(REPO_ROOT, out)}`);
                    generatedCount++;
                }
            }
        }
    }

    if (generatedCount > 0) {
        const manifestPath = path.join(AUDIO_DIR, 'manifest.json');
        let existing = null;
        if (fs.existsSync(manifestPath)) {
            try { existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch { existing = null; }
        }
        const { manifest, summary } = buildManifestFromDisk({ repoRoot: REPO_ROOT, audioDir: AUDIO_DIR, existingManifest: existing });
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
        console.log(`[generate_scheme_c_audio] 已自动刷新 manifest.json: BGM ${summary.stemsReady}/${summary.stemsTotal}, SFX ${summary.sfxSlotsReady}/${summary.sfxSlotsTotal} (${summary.sfxFilesTotal} 文件)`);
    } else {
        console.log('[generate_scheme_c_audio] 未生成任何新文件。若要查看所有提示词，请运行 --dry-run。');
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((err) => {
        console.error('[generate_scheme_c_audio] Error:', err.message || err);
        process.exit(1);
    });
}
