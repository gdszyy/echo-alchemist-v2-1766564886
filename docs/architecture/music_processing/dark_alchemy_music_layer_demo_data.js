export const SCENES = Object.freeze({
  sanctuary: { label: '圣所', bpm: 96, level: 1, file: 'bgm_sanctuary_dmin_96bpm.mp3' },
  combat: { label: '战斗', bpm: 118, level: 3, file: 'bgm_combat_dmin_118bpm.mp3' },
  boss_calm: { label: 'Boss Calm', bpm: 132, level: 4, file: 'bgm_boss_calm_dmin_132bpm.mp3' },
  boss_rage: { label: 'Boss Rage', bpm: 144, level: 5, file: 'bgm_boss_rage_dmin_144bpm.mp3' },
});

export const ROLES = Object.freeze([
  ['bass', '低音'],
  ['cello', '低弦'],
  ['strings', '弦乐'],
  ['pluck', '拨弦'],
  ['bell', '钟琴'],
  ['brass', '铜管'],
  ['choir', '合唱'],
  ['perc', '打击'],
]);

export function comparisonFile(source, scene, comparison) {
  if (source === 'A') return `/assets/audio/stems/${SCENES[scene].file}`;
  const suffix = source === 'B' ? 'P2' : 'P3';
  const name = comparison === 'scene' || comparison === 'scene_fixed'
    ? scene : comparison === 'phrase' ? `${scene}_phrase` : comparison;
  return `/scratch/bgm_alignment_audio/${name}_${suffix}.wav`;
}
