// Red-team recompute of 03 §B.8 using ONLY inputs the 01/02 producers can actually emit.
// Run: node docs/design/v154/04_red_team_recalc.mjs
const tanh = Math.tanh;
const soft = (U, cap) => (U <= 1 || cap <= 1 + 1e-9) ? 1 : 1 + (cap - 1) * tanh((U - 1) / (cap - 1));
const lerp = (a, b, t) => a + (b - a) * t;
// 03 §B.3 per-depth caps (copied from 03 table)
const CAPS = {
  15:  { pin: 1.811, o: 1.695 }, 30: { pin: 2.623, o: 2.391 }, 40: { pin: 3.024, o: 2.735 },
  60:  { pin: 3.645, o: 3.267 }, 100: { pin: 4.5, o: 4.0 },
};
// base per round (deep recipe) from 03 table
const BASE = { 15: 1524, 30: 3513, 40: 4169, 60: 5494, 100: 6692 };
// 01 §5.3 producer ceiling for U_pin by round
const PIN_U = { 15: 2.0, 30: 2.6, 40: 3.2, 60: 4.0, 100: 4.0 };
// 02 §4.3 producer ceilings for U_cat: T3 no grand = 4.0 ; grand = 6.0 (needs 3 casts/turn)
// rxn: 6 distinct reactions -> U=4.0 ; od: CR 12 -> U=4.0
const rows = [];
for (const d of [15, 30, 40, 60, 100]) {
  const c = CAPS[d];
  const pin = soft(PIN_U[d], c.pin);
  for (const [label, ucat] of [['noGrand', Math.min(4.0, d >= 20 ? 4.0 : 2.5)], ['grand', d >= 20 ? 6.0 : 2.5]]) {
    const cat = soft(ucat, c.o), rxn = soft(4.0, c.o), od = soft(4.0, c.o);
    const reg = pin * cat * rxn * od;
    const vuln1 = Math.max(1.35, soft(1.35, c.o));        // first exposure of a boss
    const vuln3 = soft(1.35 * 2, c.o);                    // 3rd break (needs boss to survive 2 exposures)
    rows.push({ d, cat: label, pin: +pin.toFixed(2), catM: +cat.toFixed(2), rxn: +rxn.toFixed(2), od: +od.toFixed(2),
      PiReg: +reg.toFixed(1), perRoundReg: Math.round(BASE[d] * reg),
      burst1stExposure: Math.round(BASE[d] * reg * vuln1), burst3rdBreak: Math.round(BASE[d] * reg * Math.max(1.35, vuln3)) });
  }
}
console.table(rows);
const R60 = rows.find(r => r.d === 60 && r.cat === 'noGrand');
const R100 = rows.find(r => r.d === 100 && r.cat === 'noGrand');
console.log('R60  deep, achievable U, first-exposure burst =', R60.burst1stExposure, R60.burst1stExposure >= 1e6 ? '>=1M' : '<1M');
console.log('R100 deep, achievable U, first-exposure burst =', R100.burst1stExposure, R100.burst1stExposure >= 1e6 ? '>=1M' : '<1M');
// per-hit ceiling 40*HP_c (03 B.6.3): HP_c R60=11600, R100=99600
console.log('single-hit ceiling R60 =', 40 * 11600, ' R100 =', 40 * 99600);
