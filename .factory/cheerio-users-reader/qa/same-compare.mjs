// Compares two files written by same.mjs, value by value.
//   node .factory/cheerio-users-reader/qa/same-compare.mjs <base.json> <branch.json>
import fs from 'node:fs';
const [a, b] = process.argv.slice(2).map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
let values = 0; const differences = [];
const walk = (x, y, at, key) => {
  if (x && y && typeof x === 'object' && typeof y === 'object' && Array.isArray(x) === Array.isArray(y)) { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], `${at}.${k}`, key); return; }
  values++;
  if (JSON.stringify(x) !== JSON.stringify(y)) differences.push({ case: key, at, base: JSON.stringify(x)?.slice(0, 300), branch: JSON.stringify(y)?.slice(0, 300) });
};
const keys = new Set([...Object.keys(a.out), ...Object.keys(b.out)]);
for (const k of keys) { if (!(k in a.out) || !(k in b.out)) { differences.push({ case: k, at: '', base: k in a.out ? 'present' : 'absent', branch: k in b.out ? 'present' : 'absent' }); continue; } walk(a.out[k], b.out[k], '', k); }
const kinds = {}; for (const k of keys) { const kind = k.split(' :: ')[0]; kinds[kind] = (kinds[kind] || 0) + 1; }
console.log(`base: ${a.root}\nbranch: ${b.root}\ncases: ${keys.size} (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')})\nvalues compared: ${values}\ndifferences: ${differences.length} in ${new Set(differences.map(d => d.case)).size} cases`);
for (const d of differences) console.log(JSON.stringify(d));
