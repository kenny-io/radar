// Compares two outputs of same.mjs (the base's and the change's), site by site and part by part, exactly.
//   node .factory/bounded-crawl/qa/same-compare.mjs <base.json> <change.json> > evidence/same.jsonl
import fs from 'node:fs';
import { createHash } from 'node:crypto';
const [a, b] = [2, 3].map(i => JSON.parse(fs.readFileSync(process.argv[i], 'utf8')));
const sha = v => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
function firstDifference(x, y, at = '') {
  if (x === y) return null;
  if (typeof x !== typeof y || x === null || y === null || typeof x !== 'object') return `${at || '.'}: ${JSON.stringify(x)?.slice(0, 140)} != ${JSON.stringify(y)?.slice(0, 140)}`;
  if (Array.isArray(x) !== Array.isArray(y)) return `${at}: array against object`;
  const keys = Array.isArray(x) ? Array.from({ length: Math.max(x.length, y.length) }, (_, i) => i) : [...new Set([...Object.keys(x), ...Object.keys(y)])];
  for (const k of keys) { const d = firstDifference(x[k], y[k], `${at}${Array.isArray(x) ? `[${k}]` : '.' + k}`); if (d) return d; }
  return null;
}
let same = 0, different = 0;
for (const domain of new Set([...Object.keys(a.sites), ...Object.keys(b.sites)])) {
  const x = a.sites[domain], y = b.sites[domain];
  if (!x || !y) { console.log(JSON.stringify({ domain, missingIn: x ? 'change' : 'base' })); different++; continue; }
  const parts = { requests: firstDifference(x.requests, y.requests), result: firstDifference(x.result, y.result), progress: firstDifference(x.progress, y.progress), warnings: firstDifference(x.warnings, y.warnings) };
  const identical = Object.values(parts).every(d => d === null);
  identical ? same++ : different++;
  const loop = s => s.requests.filter(r => !/robots\.txt$|\.xml$/.test(new URL(r.url).pathname)).length;
  console.log(JSON.stringify({ domain, identical, pages: [x.result.pages?.length ?? x.result.crawlError, y.result.pages?.length ?? y.result.crawlError], requests: [x.requests.length, y.requests.length], mostInFlight: [Math.max(0, ...x.requests.map(r => r.inFlight)) + 1, Math.max(0, ...y.requests.map(r => r.inFlight)) + 1],
    sha: { requests: [sha(x.requests), sha(y.requests)], result: [sha(x.result), sha(y.result)], progress: [sha(x.progress), sha(y.progress)] }, warnings: [x.warnings.length, y.warnings.length], ms: [x.ms, y.ms], hasRules: y.hasRules, forbiddenAskedFor: [x.forbiddenAskedFor, y.forbiddenAskedFor],
    ...(identical ? {} : { differences: parts, changeIsPrefixOfBase: { requests: firstDifference(x.requests.slice(0, y.requests.length), y.requests) === null, pages: Array.isArray(y.result.pages) && firstDifference(x.result.pages?.slice(0, y.result.pages.length), y.result.pages) === null } }) }));
}
console.log(JSON.stringify({ sites: same + different, identical: same, different, base: a.root, change: b.root }));
