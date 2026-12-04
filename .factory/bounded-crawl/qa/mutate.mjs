// Would the tests notice? Each mutation is one small change to crawl.ts or pageReader.ts, made in a scratch checkout
// of the revision under test (never in the worktree), the relevant test files run there, and the file restored.
//   node .factory/bounded-crawl/qa/mutate.mjs <scratch checkout at 3f167e31, with node_modules> [filter] > evidence/mutations.jsonl
// A mutation "survives" when every test still passes: nothing holds the behaviour it changed.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const root = path.resolve(process.argv[2]); const filter = process.argv[3];
const A = 'src/server/services/analysis/';
const CRAWL_TESTS = ['bounded.test.ts', 'unreadable.test.ts', 'sameAsMain.test.ts', 'crawl.test.ts', 'devsite.test.ts'].map(f => A + f);
const READER_TESTS = [...CRAWL_TESTS.slice(0, 1), A + 'pageReader.test.ts', A + 'sameAsMain.test.ts'];
/** [name, file, text to find (once), replacement, test files] */
const M = [
  ['every found address is checked in one read (no batches of 200)', 'crawl.ts', 'const ROBOTS_BATCH = 200;', 'const ROBOTS_BATCH = 1e9;', CRAWL_TESTS],
  ['batches of 1,000 instead of 200', 'crawl.ts', 'const ROBOTS_BATCH = 200;', 'const ROBOTS_BATCH = 1000;', CRAWL_TESTS],
  ['checks go on until 50 are ready, not until the next batch of requests is covered (more eager)', 'crawl.ts', 'while (ready.length < n && unchecked < found.length', 'while (ready.length < 50 * n && unchecked < found.length', CRAWL_TESTS],
  ['no cap on requests', 'crawl.ts', '&& asked < MAX_REQUESTS) {\n    const batch = await next(Math.min(delay ? 1 : 4, MAX_REQUESTS - asked));', ') {\n    const batch = await next(delay ? 1 : 4);', CRAWL_TESTS],
  ['the last batch of requests may pass the cap (a batch is always four)', 'crawl.ts', 'await next(Math.min(delay ? 1 : 4, MAX_REQUESTS - asked))', 'await next(delay ? 1 : 4)', CRAWL_TESTS],
  ['the cap on requests is 401', 'crawl.ts', '&& asked < MAX_REQUESTS) {', '&& asked <= MAX_REQUESTS) {', CRAWL_TESTS],
  ['an address the file does not apply to counts as forbidden (the "=== false" dropped)', 'pageReader.ts', 'if (rules.isAllowed(addresses[i], agent) === false) disallowed.push(i);', 'if (!rules.isAllowed(addresses[i], agent)) disallowed.push(i);', READER_TESTS],
  ['a batch whose check failed is fetched anyway', 'crawl.ts', 'if (!rules) continue; // which of them are allowed is not known: none is fetched', 'if (!rules) { for (const u of some) ready.push(u); continue; }', CRAWL_TESTS],
  ['allowed addresses of a batch go to the front of the queue', 'crawl.ts', 'some.forEach((u, i) => { if (!no.has(i)) ready.push(u); });', 'some.forEach((u, i) => { if (!no.has(i)) ready.unshift(u); });', CRAWL_TESTS],
  ['a batch of requests is taken from the end of what is ready', 'crawl.ts', "return gaveUp(reading) ? [] : ready.splice(0, n);", "return gaveUp(reading) ? [] : ready.splice(-n);", CRAWL_TESTS],
  ['positions of forbidden addresses are off by one', 'crawl.ts', 'if (!no.has(i)) ready.push(u);', 'if (!no.has(i + 1)) ready.push(u);', CRAWL_TESTS],
  ['no cap on checks', 'crawl.ts', '(robotsTxt === null || checked < MAX_ROBOTS_CHECKS)) {\n      const some = found.slice(unchecked, unchecked + Math.min(ROBOTS_BATCH, MAX_ROBOTS_CHECKS - checked));', 'true) {\n      const some = found.slice(unchecked, unchecked + ROBOTS_BATCH);', CRAWL_TESTS],
  ['the cap on checks is 50,200 (the last batch is not cut)', 'crawl.ts', 'unchecked + Math.min(ROBOTS_BATCH, MAX_ROBOTS_CHECKS - checked))', 'unchecked + ROBOTS_BATCH)', CRAWL_TESTS],
  ['a robots.txt that cannot be read at first is taken as no robots.txt', 'crawl.ts', "taken as forbidding the crawl`); throw new CrawlError('blocked'); }", "taken as forbidding the crawl`); rules = { disallowed: [], sitemaps: [], delay: 0 }; robotsTxt = null; }", CRAWL_TESTS],
  ['a forbidden home page is crawled', 'crawl.ts', "if (rules.disallowed.length) throw new CrawlError('blocked');", '', CRAWL_TESTS],
  ['addresses already checked are fetched after the crawl has stopped reading', 'crawl.ts', 'return gaveUp(reading) ? [] : ready.splice(0, n);', 'return ready.splice(0, n);', CRAWL_TESTS],
  ['the time of a batch check does not count towards the crawl’s reader time', 'crawl.ts', 'readRobots(robotsTxt, robotsUrl, agent, some, timed(reading))', 'readRobots(robotsTxt, robotsUrl, agent, some)', CRAWL_TESTS],
  ['the time of the first robots read does not count', 'crawl.ts', "readRobots(robotsTxt, robotsUrl, agent, [origin + '/'], timed(reading))", "readRobots(robotsTxt, robotsUrl, agent, [origin + '/'])", CRAWL_TESTS],
  ['a failed batch check does not count as an unreadable document', 'crawl.ts', "`${robotsUrl}, asked about ${some.length} address(es),`);", "`${robotsUrl}, asked about ${some.length} address(es),`); if (!rules) reading.unreadable--;", CRAWL_TESTS],
  ['the crawl delay is ignored', 'crawl.ts', 'sitemapUrls = rules.sitemaps; delay = rules.delay;', 'sitemapUrls = rules.sitemaps;', CRAWL_TESTS],
  ['the sitemaps robots.txt names are ignored', 'crawl.ts', 'sitemapUrls = rules.sitemaps; delay = rules.delay;', 'delay = rules.delay;', CRAWL_TESTS],
  ['robots.txt is asked for every agent, not for RadarBot', 'crawl.ts', "const robotsUrl = origin + '/robots.txt', agent = uaToken();", "const robotsUrl = origin + '/robots.txt', agent = '*';", CRAWL_TESTS],
  ['the home page’s check is of another address', 'crawl.ts', "agent, [origin + '/'], timed(reading))", "agent, [origin + '/robots.txt'], timed(reading))", CRAWL_TESTS],
  ['a robots.txt answered with an error status is used', 'crawl.ts', 'if (r.status < 400) robotsTxt = r.body.toString', 'if (r.status < 600) robotsTxt = r.body.toString', CRAWL_TESTS],
  ['a site without robots.txt has its addresses sent to the reader with an empty file', 'crawl.ts', '} catch { /* no robots */ }', "} catch { /* no robots */ }\n  robotsTxt ??= '';", CRAWL_TESTS],
  ['the reader answers the delay uncapped', 'pageReader.ts', 'const delay = Math.min(rules.getCrawlDelay(agent) || 0, ${MAX_ROBOTS_DELAY_S});', 'const delay = rules.getCrawlDelay(agent) || 0;', READER_TESTS],
  ['the reader answers every Sitemap line (no bound)', 'pageReader.ts', 'if (loc.length > MAX_ADDRESS_CHARS || sitemaps.has(loc)) continue; sitemaps.add(loc); if (sitemaps.size >= MAX_CHILD_SITEMAPS) break; }\n  // The crawl waits', 'sitemaps.add(loc); }\n  // The crawl waits', READER_TESTS],
  ['the reader asks robots.txt for every agent', 'pageReader.ts', 'rules.isAllowed(addresses[i], agent) === false', "rules.isAllowed(addresses[i], '*') === false", READER_TESTS],
  ['the crawl waits the delay uncapped (no five-second ceiling in the crawl)', 'crawl.ts', 'Math.min(delay, MAX_ROBOTS_DELAY_S) * 1000', 'delay * 1000', CRAWL_TESTS],
  ['a failed fetch counts for nothing towards the cap (only pages asked for and answered count)', 'crawl.ts', 'asked += batch.length;', 'asked += 0;', CRAWL_TESTS],
];
for (const [name, file, find, replace, tests] of M) {
  if (filter && !name.includes(filter)) continue;
  const at = path.join(root, A, file); const original = fs.readFileSync(at, 'utf8');
  if (original.split(find).length !== 2) { console.log(JSON.stringify({ mutation: name, error: `the text to change was found ${original.split(find).length - 1} times` })); continue; }
  let row;
  try {
    fs.writeFileSync(at, original.replace(find, () => replace));
    const began = Date.now();
    const run = spawnSync('npx', ['vitest', 'run', ...tests, '--reporter=json', '--outputFile=' + path.join(root, 'mutation-result.json'), '--bail=6'], { cwd: root, encoding: 'utf8', timeout: 600_000, env: { ...process.env, CI: '1' } });
    let failed = [], passed = 0, total = 0;
    try { const result = JSON.parse(fs.readFileSync(path.join(root, 'mutation-result.json'), 'utf8')); for (const f of result.testResults) for (const t of f.assertionResults) { total++; if (t.status === 'failed') failed.push(`${path.basename(f.name)}: ${t.fullName.slice(0, 150)}`); else if (t.status === 'passed') passed++; } } catch (e) { failed = ['no result: ' + String(run.stderr || run.error).slice(-300)]; }
    row = { mutation: name, file, survived: failed.length === 0 && run.status === 0, failedTests: failed.length, passed, total, exit: run.status, seconds: Math.round((Date.now() - began) / 1000), failing: failed.slice(0, 6) };
  } finally { fs.writeFileSync(at, original); fs.rmSync(path.join(root, 'mutation-result.json'), { force: true }); }
  console.log(JSON.stringify(row));
}
const status = spawnSync('git', ['status', '--short'], { cwd: root, encoding: 'utf8' }).stdout.trim();
console.log(JSON.stringify({ done: true, scratchCheckoutCleanAfterwards: status === '', status }));
