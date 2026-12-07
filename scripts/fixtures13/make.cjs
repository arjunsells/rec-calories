// Deterministic SYNTHETIC populated journal, shaped as CHAD v12i writes it (app12.js save: schema 5, appVersion 12):
// entries ~4/day, questsV5 days (water, habits, gym workouts on gym days), goto12, planned12, savedFoods12, plus device
// keys (chad.gym, rec-calories-theme). 2026-10-08..2026-12-06 (Darwin days). No real personal data.
// Usage: node scripts/fixtures13/make.cjs   -> writes scripts/fixtures13/populated-v12i.json
const fs = require('node:fs'), path = require('node:path');
let seed = 13; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = a => a[Math.floor(rnd() * a.length)];
const FIRST = '2026-10-08', LAST = '2026-12-06';
const days = []; for (let t = Date.parse(FIRST + 'T00:00:00Z'); t <= Date.parse(LAST + 'T00:00:00Z'); t += 864e5) days.push(new Date(t).toISOString().slice(0, 10));
const FOODS = {
  Breakfast: [['Synthetic oats + whey', 420, 38, 55, 8], ['Synthetic egg wrap', 380, 30, 32, 14]],
  Lunch: [['Synthetic chicken rice bowl', 610, 52, 70, 12], ['Synthetic tuna salad', 420, 40, 20, 18]],
  Dinner: [['Synthetic beef stir-fry', 650, 55, 60, 18], ['Synthetic salmon + potato', 600, 45, 50, 20]],
  Snacks: [['Synthetic protein yoghurt', 160, 20, 12, 2], ['Synthetic banana', 105, 1, 27, 0], ['Synthetic shake', 240, 40, 8, 4]]
};
const PLAN = ['rest', 'push', 'pull', 'muaythai', 'delts', 'upper', 'legs'];          // train10 ids by weekday (Sun=0)
const LIFTS = { push: ['Incline DB press', 'Machine chest press', 'Cable side raise'], pull: ['Chest-supported row', 'Lat pulldown', 'Incline DB curl'], delts: ['Machine side raise', 'EZ curl', 'Pushdown'], upper: ['Smith incline', 'T-bar or seal row', 'Side raise'], legs: ['Hack squat', 'RDL', 'Leg press'] };
const entries = [], questsV5 = {};
days.forEach((day, n) => {
  const skip = n % 11 === 7; // a few unlogged days so streaks break realistically
  if (!skip) ['Breakfast', 'Lunch', 'Dinner', 'Snacks'].forEach((meal, i) => {
    if (meal === 'Breakfast' && n % 3 === 0) return;
    const [name, kcal, protein, carbs, fat] = pick(FOODS[meal]);
    const hour = [7, 12, 18, 15][i];
    entries.push({ id: 'syn-' + day + '-' + i, day, name, kcal, protein, carbs, fat, at: new Date(Date.parse(day + 'T' + String(hour).padStart(2, '0') + ':' + String(10 + i).padStart(2, '0') + ':00+09:30')).toISOString(), meal, source: n % 5 ? 'manual' : 'saved' });
    if (meal === 'Snacks' && n % 4 === 0) { const [nm, k, p, c, f] = pick(FOODS.Snacks); entries.push({ id: 'syn-' + day + '-x', day, name: nm, kcal: k, protein: p, carbs: c, fat: f, at: new Date(Date.parse(day + 'T20:30:00+09:30')).toISOString(), meal: 'Snacks', source: 'goto', goto: 'g-shake' }); }
  });
  const wd = new Date(day + 'T00:00:00Z').getUTCDay(), plan = PLAN[wd], d = { water: skip ? 1 : 2 + (n % 3) * 0.5, steps: n % 6 !== 0, sleep: n % 3 !== 0 };
  if (LIFTS[plan] && !skip) {
    const start = Date.parse(day + 'T16:05:00+09:30'); let at = start + 360000; const sets = [];
    LIFTS[plan].forEach((x, j) => { for (let k = 0; k < 3; k++) { sets.push({ x, kg: 20 + j * 10 + Math.floor(n / 14) * 2.5, reps: 8 + k, at }); at += 150000; } });
    d.workout = { id: plan, start, end: at + 60000, sets }; d.training = true; d.cardio = true;
  } else if (plan === 'muaythai') { d.training = true; d.cardio = true; }
  questsV5[day] = d;
});
const journal = {
  schemaVersion: 5, appVersion: 12, journeyStartDate: FIRST, target: 1900, proteinGoal: 180, carbsGoal: 150, fatGoal: 45, entries, questsV5,
  goto12: { items: [{ id: 'g-oats', name: 'Synthetic oats + whey', kcal: 420, p: 38, c: 55, f: 8, when: '7 am', meal: 'Breakfast' }, { id: 'g-bowl', name: 'Synthetic chicken rice bowl', kcal: 610, p: 52, c: 70, f: 12, when: '12 pm', meal: 'Lunch' }, { id: 'g-shake', name: 'Synthetic shake', kcal: 240, p: 40, c: 8, f: 4, when: '8 pm', meal: 'Snacks' }] },
  planned12: { '2026-12-07': [{ id: 'pl-1', name: 'Synthetic planned dinner', kcal: 640, p: 50, c: 55, f: 20, at: '2026-12-06T10:00:00.000Z' }] },
  savedFoods12: [{ id: 'sf-1', name: 'Synthetic burrito bowl', kcal: 720, protein: 45, carbs: 80, fat: 22, at: '2026-11-30T03:00:00.000Z' }]
};
const out = {
  'rec-calories-v1': JSON.stringify(journal),
  'rec-calories-v11-backup': JSON.stringify({ schemaVersion: 5, appVersion: 11, journeyStartDate: FIRST, target: 1900, proteinGoal: 180, entries: entries.slice(0, 20) }),
  'chad.gym': JSON.stringify({ day: LAST, ex: 0 }),
  'rec-calories-theme': 'dark'
};
fs.writeFileSync(path.join(__dirname, 'populated-v12i.json'), JSON.stringify(out, null, 1) + '\n');
console.log('fixture: ' + days.length + ' days, ' + entries.length + ' entries, ' + Object.values(questsV5).filter(d => d.workout).length + ' workouts');
