#!/usr/bin/env python3
# Recheck of fa16f9d9 (F4): the six wrong statements no test noticed at 21df6169, and wrong versions of what T1d added,
# each alone in a SCRATCH COPY of the revision (never the worktree), with the cover tests run on it in order until one
# fails. One JSON line per mutant. `part` picks every second mutant, so that two copies can share the work.
#   python3 .factory/finish-page-reader/qa/mutate-recheck.py <scratch copy with node_modules> [0|1] >> evidence/recheck/mutants.jsonl
import json, os, re, subprocess, sys, time

ROOT = os.path.abspath(sys.argv[1]); part = int(sys.argv[2]) if len(sys.argv) > 2 else None
if '.claude/worktrees' in ROOT or not os.path.exists(os.path.join(ROOT, 'src')): sys.exit('give a scratch copy, not the worktree')
A = 'src/server/services/analysis/'; C = 'src/server/services/realCover/'
R = A + 'pageReader.ts'; P = C + 'page.ts'; I = C + 'index.ts'
COVER = [C + 'unreadable.test.ts', C + 'page.test.ts', C + 'index.test.ts', 'src/server/services/sameAsBefore.test.ts', A + 'pageReader.reads.test.ts']

M = [
 # The six that passed every test at 21df6169.
 ('survivor: isNamed refuses a text of 999 characters too', P, "text.length < MAX_COVER_NAME_CHARS && sameTokens", "text.length < MAX_COVER_NAME_CHARS - 1 && sameTokens"),
 ('survivor: share keys of a page not paced', P, "for (const raw of read.share) { if (pace.due() && !(await pace.turn())) break; const own", "for (const raw of read.share) { const own"),
 ('survivor: subjectPictures not paced', P, "for (const p of page.pictures) {\n    if (pace.due() && !(await pace.turn())) break;", "for (const p of page.pictures) {"),
 ('survivor: names not paced', P, "for (const name of page.entityNames) { if (pace.due() && !(await pace.turn())) break; if", "for (const name of page.entityNames) { if"),
 ('survivor: candidates not paced', I, "if (candidates.length >= MAX_CANDIDATES || (pace.due() && !(await pace.turn()))) break;", "if (candidates.length >= MAX_CANDIDATES) break;"),
 ('survivor: the owner\'s loops stop at the budget', I, "const pace = pacer(); // the owner's path", "const pace = pacer(b.signal); // the owner's path"),
 # F1: the queue of sitemaps.
 ('F1: a sitemap already read or waiting is queued again', I, "if (queue.length < MAX_SITEMAPS && !queue.includes(address)) queue.push(address);", "if (queue.length < MAX_SITEMAPS) queue.push(address);"),
 ('F1: the queue takes more than four (robots.txt names five)', I, "if (queue.length < MAX_SITEMAPS && !queue.includes(address)) queue.push(address);", "if (!queue.includes(address)) queue.push(address);"),
 ('F1: what robots.txt names twice is kept twice', I, "if (own.ok && !declared.includes(own.url.href)) declared.push(own.url.href);", "if (own.ok) declared.push(own.url.href);"),
 ('F1: the first four robots.txt names, on the site or not', I, "const own = ownSiteUrl(s, o.domain, origin + '/robots.txt'); if (own.ok && !declared.includes(own.url.href)) declared.push(own.url.href);", "const own = ownSiteUrl(s, o.domain, origin + '/robots.txt'); if (own.ok && !declared.includes(own.url.href)) declared.push(own.url.href); else if (!own.ok) declared.push('');"),
 ('F1: the sitemaps robots.txt names are not looked at at the search\'s pace', I, "if (declared.length >= MAX_SITEMAPS || (pace.due() && !(await pace.turn()))) break;", "if (declared.length >= MAX_SITEMAPS) break;"),
 ('F1: the queue is read from its end', I, "const at = queue[next];", "const at = queue[queue.length - 1 - next];"),
 ('F1: a child is queued before the names that say posts or tags are passed over', I, "if (child.ok && !SITEMAP_SKIP.test(child.url.href)) wait(child.url.href);", "if (child.ok) wait(child.url.href);"),
 # F2: an over-long alt.
 ('F2: an alt of any length may name the subject', P, "  if (alt.length > MAX_COVER_ALT_CHARS) return false;\n", ""),
 ('F2: an alt of exactly 1,000 is refused', P, "if (alt.length > MAX_COVER_ALT_CHARS) return false;", "if (alt.length >= MAX_COVER_ALT_CHARS) return false;"),
 ('F2: the reader cuts an alt to 1,000 (it no longer says it was cut)', R, "alt: alt.slice(0, MAX_COVER_ALT_CHARS + 1)", "alt: alt.slice(0, MAX_COVER_ALT_CHARS)"),
 ('F2: the reader empties an over-long alt again', R, "alt: alt.slice(0, MAX_COVER_ALT_CHARS + 1)", "alt: alt.length > MAX_COVER_ALT_CHARS ? '' : alt"),
 ('F2: the reader does not cut an alt', R, "alt: alt.slice(0, MAX_COVER_ALT_CHARS + 1)", "alt"),
 # F3: an entity's types.
 ('F3: types not paced', P, "for (const t of e.types) { if (pace.due() && !(await pace.turn())) break walk; types.add(t);", "for (const t of e.types) { types.add(t);"),
 ('F3: an entity is generic by its last type only', P, "generic ||= GENERIC.has(t); }", "generic = GENERIC.has(t); }"),
 ('F3: a budget that ends among the types leaves the entity in hand as specific', P, "if (pace.due() && !(await pace.turn())) break walk; types.add(t);", "if (pace.due() && !(await pace.turn())) break; types.add(t);"),
]

for n, (name, f, a, b) in enumerate(M):
    if part is not None and n % 2 != part: continue
    path = os.path.join(ROOT, f); src = open(path).read()
    if src.count(a) != 1:
        print(json.dumps({'mutant': name, 'file': f, 'skipped': 'the statement is there %d times' % src.count(a)}), flush=True); continue
    open(path, 'w').write(src.replace(a, b)); began = time.time(); failed = {}; passed = []
    try:
        for t in COVER:
            try:
                r = subprocess.run(['npx', 'vitest', 'run', t], cwd=ROOT, capture_output=True, text=True, timeout=900)
                out = re.sub(r'\x1b\[[0-9;]*m', '', r.stdout + r.stderr); code = r.returncode
            except subprocess.TimeoutExpired:
                out = ''; code = 'no end after 900 s'
            if code == 0: passed.append(os.path.basename(t)); continue
            lines = [l.strip()[:260] for l in out.split('\n') if l.strip().startswith('×')]
            failed[os.path.basename(t)] = {'exit': code, 'tests': ([l.strip() for l in out.split('\n') if l.strip().startswith('Tests ')] or ['?'])[0], 'failedTests': lines[:6]}
            break
    finally:
        open(path, 'w').write(src)
    print(json.dumps({'mutant': name, 'file': f, 'noticed': bool(failed), 'failedIn': failed, 'passedIn': passed, 'seconds': round(time.time() - began), 'load1': round(os.getloadavg()[0])}), flush=True)
