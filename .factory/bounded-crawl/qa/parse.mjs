// The brief says "Parsing is not the cost: 2 MB of any shape parses in 40 to 150 ms". robots-parser keeps every rule
// once for each agent of the group it stands in, so a file of many User-agent lines followed by many rules costs
// agents x rules to parse, in time and in memory. The library alone, in this process, one shape per process (run.mjs).
//   node .factory/bounded-crawl/qa/parse.mjs <case> | --list        (plain node: nothing of Radar is loaded)
import { createRequire } from 'node:module';
const robotsParser = createRequire(process.cwd() + '/package.json')('robots-parser');
const b36 = i => i.toString(36);
const shape = (agents, rules) => `${Array.from({ length: agents }, (_, i) => `User-agent: bot${b36(i)}\n`).join('')}User-agent: *\n${Array.from({ length: rules }, (_, i) => `Disallow: /zz${b36(i)}\n`).join('')}`;
const CASES = { '1 agent, 100,000 rules': [1, 100_000], '50 agents, 10,000 rules': [50, 10_000], '150 agents, 8,000 rules': [150, 8000], '200 agents, 10,000 rules': [200, 10_000], '400 agents, 10,000 rules': [400, 10_000], '1,000 agents, 10,000 rules': [1000, 10_000], '3,000 agents, 60,000 rules (1 MB)': [3000, 60_000], '15,000 agents, 15,000 rules (under 500 KB, the cap of the real-cover search)': [15_000, 15_000] };
if (process.argv[2] === '--list') { console.log(JSON.stringify(Object.keys(CASES))); process.exit(0); }
const [agents, rules] = CASES[process.argv[2]]; const text = shape(agents, rules);
let late = 0, last = performance.now(); setInterval(() => { const now = performance.now(); late = Math.max(late, now - last - 10); last = now; }, 10).unref();
await new Promise(r => setTimeout(r, 50));
const t = performance.now(); const robots = robotsParser('https://site.example/robots.txt', text); const parseMs = performance.now() - t;
const t2 = performance.now(); const allowed = robots.isAllowed('https://site.example/', 'RadarBot'); const checkMs = performance.now() - t2;
await new Promise(r => setTimeout(r, 30));
console.log(JSON.stringify({ case: process.argv[2], kb: Math.round(Buffer.byteLength(text) / 1024), rulesKept: (agents + 1) * rules, parseMs: Math.round(parseMs), oneCheckMs: Math.round(checkMs * 100) / 100, allowed, timerLateMs: Math.round(late), rssMb: Math.round(process.memoryUsage().rss / 1048576) }));
