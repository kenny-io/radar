#!/usr/bin/env python3
# QA round 2 (finish-page-reader): one wrong statement at a time, in a SCRATCH COPY of the revision (never the
# worktree), with the test files that should notice run on it, in order, until one fails. One JSON line per mutant.
# The first row is the unchanged copy with every file, so that a failure the load causes is not taken for a mutant noticed.
#   python3 .factory/finish-page-reader/qa/mutate.py <scratch copy with node_modules> [name filter ...] >> evidence/mutants.jsonl
# The scratch copy is `git archive HEAD | tar -x` plus a copy of node_modules. Each file is restored after its mutant.
import json, os, re, subprocess, sys, time

ROOT = os.path.abspath(sys.argv[1]); only = sys.argv[2:]
if '.claude/worktrees' in ROOT or not os.path.exists(os.path.join(ROOT, 'src')): sys.exit('give a scratch copy, not the worktree')
A = 'src/server/services/analysis/'; C = 'src/server/services/realCover/'
R = A + 'pageReader.ts'; CR = A + 'crawl.ts'; P = C + 'page.ts'; I = C + 'index.ts'
COVER = [C + 'unreadable.test.ts', C + 'page.test.ts', C + 'index.test.ts', 'src/server/services/sameAsBefore.test.ts', A + 'pageReader.reads.test.ts']
READER = [A + 'pageReader.test.ts', A + 'pageReader.busy.test.ts', A + 'pageReader.reads.test.ts']
CRAWL = [A + 'bounded.test.ts', A + 'unreadable.test.ts', A + 'crawl.test.ts', A + 'sameAsMain.test.ts']
ALL_TIMED = READER + [A + 'bounded.test.ts', A + 'unreadable.test.ts', C + 'unreadable.test.ts', 'src/server/services/social/source.test.ts', 'src/server/services/backlinks/linkcheck.test.ts']

M = [
 ('baseline: nothing changed, every file', R, "export const PAGE_READ_MS = 5000;", "export const PAGE_READ_MS = 5000;", sorted(set(COVER + READER + CRAWL + ALL_TIMED))),
 # D5 of the cheerio QA, round 1: the two changes no test noticed then.
 ('D5: data-src and data-lazy-src swapped', R, "usable(img.attr('data-src')) || usable(img.attr('data-lazy-src'))", "usable(img.attr('data-lazy-src')) || usable(img.attr('data-src'))", COVER),
 ('D5: over-long share addresses left out after the cut to 200', R, "[...new Set(out.filter(Boolean))].filter(notTooLong).slice(0, MAX_SHARE_ADDRESSES)", "[...new Set(out.filter(Boolean))].slice(0, MAX_SHARE_ADDRESSES).filter(notTooLong)", COVER),
 # D1's bounds in the reader.
 ('D1: an over-long alt is cut, not emptied', R, "alt: alt.length > MAX_COVER_ALT_CHARS ? '' : alt", "alt: alt.slice(0, MAX_COVER_ALT_CHARS)", COVER),
 ('D1: an alt of exactly 1,000 is emptied', R, "alt.length > MAX_COVER_ALT_CHARS ? ''", "alt.length >= MAX_COVER_ALT_CHARS ? ''", COVER),
 ('D1: h1 not cut', R, "|| '').slice(0, MAX_COVER_NAME_CHARS);", "|| '');", COVER),
 ('D1: h1 cut at 1,001', R, "|| '').slice(0, MAX_COVER_NAME_CHARS);", "|| '').slice(0, MAX_COVER_NAME_CHARS + 1);", COVER),
 ('D1: name not cut', R, "let name = text(v.name).slice(0, MAX_COVER_NAME_CHARS);", "let name = text(v.name);", COVER),
 ('D1: names have no total', R, "if (nameChars + name.length > MAX_COVER_NAMES_CHARS) { name = ''; nameChars = MAX_COVER_NAMES_CHARS; } else nameChars += name.length;", "", COVER),
 ('D1: a short name after the total is still given', R, "{ name = ''; nameChars = MAX_COVER_NAMES_CHARS; }", "{ name = ''; }", COVER),
 ('D1: the total is passed by one name', R, "if (nameChars + name.length > MAX_COVER_NAMES_CHARS)", "if (nameChars > MAX_COVER_NAMES_CHARS)", COVER),
 # The decision: a text as long as the cut names nobody.
 ('isNamed: a cut text may be a name', P, "text.length < MAX_COVER_NAME_CHARS && sameTokens", "sameTokens", COVER),
 ('isNamed: a text of 999 characters is refused too', P, "text.length < MAX_COVER_NAME_CHARS && sameTokens", "text.length < MAX_COVER_NAME_CHARS - 1 && sameTokens", COVER),
 # Pacing.
 ('pace: never by time', P, "due: () => !!budget?.aborted || performance.now() - since >= TURN_MS,", "due: () => !!budget?.aborted,", COVER),
 ('pace: the budget does not stop a loop', P, "return !budget?.aborted;\n    },", "return true;\n    },", COVER),
 ('pace: pictures of a page not paced', P, "for (const mention of mentions) { if (pace.due() && !(await pace.turn())) break; add(...mention); }", "for (const mention of mentions) { add(...mention); }", COVER),
 ('pace: share keys of a page not paced', P, "for (const raw of read.share) { if (pace.due() && !(await pace.turn())) break; const own", "for (const raw of read.share) { const own", COVER),
 ('pace: subjectPictures not paced', P, "for (const p of page.pictures) {\n    if (pace.due() && !(await pace.turn())) break;", "for (const p of page.pictures) {", COVER),
 ('pace: names not paced', P, "for (const name of page.entityNames) { if (pace.due() && !(await pace.turn())) break; if", "for (const name of page.entityNames) { if", COVER),
 ('pace: sitemap addresses not paced', I, "if (out.length >= MAX_SITEMAP_ADDRESSES || (pace.due() && !(await pace.turn()))) break; const u", "if (out.length >= MAX_SITEMAP_ADDRESSES) break; const u", COVER),
 ('pace: child sitemaps not paced', I, "for (const loc of map.sitemaps) { if (pace.due() && !(await pace.turn())) break; const child", "for (const loc of map.sitemaps) { const child", COVER),
 ('pace: slugs not paced', I, "{ if (pace.due() && !(await pace.turn())) break; const extra = slugExtra", "{ const extra = slugExtra", COVER),
 ('pace: candidates not paced', I, "if (candidates.length >= MAX_CANDIDATES || (pace.due() && !(await pace.turn()))) break;", "if (candidates.length >= MAX_CANDIDATES) break;", COVER),
 ('pace: the automatic search has no budget on its pacer', I, "const pace = pacer(b.signal);", "const pace = pacer();", COVER),
 ('pace: the owner\'s loops stop at the budget', I, "const pace = pacer(); // the owner's path", "const pace = pacer(b.signal); // the owner's path", COVER),
 ('search: an aborted budget still counts as searched', I, "return { picture: null, searched: searched && !b.signal.aborted };", "return { picture: null, searched };", COVER),
 # The tests' time bounds (ROOMY_MS, SETTLE_MS, WELL_INSIDE_MS): what do the tests still hold of the reader's clock?
 ('clock: the watchdog never ends the reader (only the backstop, two seconds late)', R, "timer = ms > 0 ? setTimeout(() => process.kill(process.pid, '${WATCHDOG_SIGNAL}'), ms) : null;", "timer = null;", ALL_TIMED),
 ('clock: the watchdog ends the reader 1.5 s after the limit', R, "process.kill(process.pid, '${WATCHDOG_SIGNAL}'), ms) : null;", "process.kill(process.pid, '${WATCHDOG_SIGNAL}'), ms + 1500) : null;", ALL_TIMED),
 # (A mutant that made every document two seconds slower was started and stopped: every file then runs for a quarter of an hour.)
 # The join: what one side's load failure does to the other's reads.
 ('join: robots-parser failing to load is not "cannot run"', R, "unavailable = unavailable || 'robots-parser did not load: '", "void ('robots-parser did not load: '", READER + CRAWL),
 ('join: the cover read is missing from the table', R, "cover: m => cover(m.text), share:", "share:", COVER),
 ('join: the robots read is missing from the table', R, "robots: m => robots(m.text, m.url, m.agent, m.addresses),", "", READER + CRAWL),
 # D2 of the crawl QA: the three limits no test held, and the cut.
 ('crawl D2: the last batch of requests is not cut to the cap', CR, "Math.min(delay ? 1 : 4, MAX_REQUESTS - asked)", "(delay ? 1 : 4)", CRAWL),
 ('crawl D2: the last batch of checks is not cut to the cap', CR, "Math.min(ROBOTS_BATCH, MAX_ROBOTS_CHECKS - checked)", "ROBOTS_BATCH", CRAWL),
 ('crawl D2: the first robots read\'s time does not count', CR, "readRobots(robotsTxt, robotsUrl, agent, [origin + '/'], timed(reading))", "readRobots(robotsTxt, robotsUrl, agent, [origin + '/'])", CRAWL),
 ('crawl cut: no cut, the whole robots.txt is used', CR, "if (body.length <= MAX_ROBOTS_BYTES) return body.toString('utf8');", "if (body.length >= 0) return body.toString('utf8');", CRAWL),
 ('crawl cut: at the cap wherever it falls (half a line is kept)', CR, "if (!lineBreak(body[end])) while (end > 0 && !lineBreak(body[end - 1])) end--; // unless the cut is where a line ends", "", CRAWL),
 ('crawl cut: a line that ends exactly at the cap is dropped', CR, "if (!lineBreak(body[end])) while (end > 0", "while (end > 0", CRAWL),
 ('crawl cut: a carriage return does not end a line', CR, "const lineBreak = (byte: number) => byte === 0x0a || byte === 0x0d;", "const lineBreak = (byte: number) => byte === 0x0a;", CRAWL),
 ('crawl cut: a body of exactly the cap is cut too', CR, "if (body.length <= MAX_ROBOTS_BYTES) return", "if (body.length < MAX_ROBOTS_BYTES) return", CRAWL),
 ('crawl cut: the cap is 501 KiB', CR, "export const MAX_ROBOTS_BYTES = 500 * 1024;", "export const MAX_ROBOTS_BYTES = 501 * 1024;", CRAWL),
 ('crawl cut: with no line break in the first 500 KiB, that much is used as one line', CR, "return body.subarray(0, end).toString('utf8');", "return body.subarray(0, end || MAX_ROBOTS_BYTES).toString('utf8');", CRAWL),
]

for name, f, a, b, tests in M:
    if only and not any(o in name for o in only): continue
    path = os.path.join(ROOT, f); src = open(path).read()
    if src.count(a) != 1:
        print(json.dumps({'mutant': name, 'file': f, 'skipped': 'the statement is there %d times' % src.count(a)}), flush=True); continue
    open(path, 'w').write(src.replace(a, b)); began = time.time(); failed = {}; passed = []
    try:
        for t in tests:
            try:
                r = subprocess.run(['npx', 'vitest', 'run', t], cwd=ROOT, capture_output=True, text=True, timeout=900)
                out = re.sub(r'\x1b\[[0-9;]*m', '', r.stdout + r.stderr); code = r.returncode
            except subprocess.TimeoutExpired:
                out = ''; code = 'no end after 900 s'
            if code == 0: passed.append(os.path.basename(t)); continue
            lines = [l.strip()[:200] for l in out.split('\n') if l.strip().startswith(('×', 'FAIL', 'Error:', 'AssertionError'))]
            failed[os.path.basename(t)] = {'exit': code, 'tests': ([l.strip() for l in out.split('\n') if l.strip().startswith('Tests ')] or ['?'])[0], 'first': lines[:4]}
            if not name.startswith('baseline'): break  # one file that notices is enough; the files after it are not run
    finally:
        open(path, 'w').write(src)
    print(json.dumps({'mutant': name, 'file': f, 'noticed': bool(failed), 'failedIn': failed, 'passedIn': passed, 'seconds': round(time.time() - began), 'load1': round(os.getloadavg()[0])}), flush=True)
