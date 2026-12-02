# QA record: finish-page-reader (T2, independent QA of the integrated branch)

Revision under test: `21df6169` on `kenny-dev/finish-page-reader`, worktree `.claude/worktrees/cool-dirac-60b241`, tree clean apart from `.factory/finish-page-reader/qa*`. Base: the PM's checkout of `main` `ddc4ccbf` with its own `node_modules` (read and run, nothing changed in it). macOS arm64 (10 cores), Node 22.18, cheerio 1.2.0, robots-parser 3.0.1, Next 15.5.28, the PM's throwaway Postgres 16 on `127.0.0.1:55470` (my own databases `qa_browser_1`, `qa_web_2`, `qa_tests_3`, dropped at the end; the server is left running). No network, no provider keys: the sites are functions behind a stubbed `fetch`, DNS and `node:http(s)` request, the dev stub site, or files served on `127.0.0.1`. Date: 2026-12-02.

Every probe is in `.factory/finish-page-reader/qa/` and was run from the root of the checkout under test; evidence is in `qa/evidence/`. `<worktree>` and `<scratch>` in the evidence stand for the two local paths. **The machine was crowded all day by other sessions (one-minute load average 30 to 200 on ten cores).** Timing rows carry the load they were taken at, anything near a limit was run again, and where the same case was run on `main` it was run under the same conditions.

## Release recommendation

**Ship with one named condition: F1 is fixed first, or accepted in writing as a follow-up with the documents corrected.** Nothing I found is a regression against `main`. Both briefs' criteria hold on the integrated branch, QA round 1's findings on both sides are fixed as decided (cheerio D1, D3, D5; crawl D1, D2, D3), the reader answers every kind of read from both pieces in one process without losing or crossing one, ordinary results are identical to `main`, and the browser flow works end to end.

F1 is the same kind of thing as round 1's D1 and `main` has it too: the automatic cover search still has one loop over a reader's answer that is not paced, and a sitemap index that names a sitemap it has already read 100,000 times holds the worker's thread for 23.6 s in one stretch (1.6 s for the simplest form of it). The branch's documents say this cannot happen. The fix is one line (do not queue an address already seen). F2 to F4 are low.

## Acceptance criteria (this brief)

| | Verdict | Evidence |
| --- | --- | --- |
| A1 both briefs' criteria hold on the integrated branch | pass (per-brief tables below) | everything under `qa/evidence/` |
| A2 QA's D1 reproductions no longer hold the calling process; ordinary results identical to the record | **pass as written; exceeded by a document outside the listed ones (F1)** | Round 1's 209 cases, one per process: longest the 10 ms timer was late 66.9 ms (13 brief shapes × 7 ways in, 96 rows: 19 ms); round 1's D1 documents 1.3 to 66.9 ms where they were 105 ms to "no answer after 90 s" (`cover-hostile-branch.jsonl`). `sameAsBefore.test.ts` passes with record, fixtures and test file byte-identical to round 1's (`git diff d421af8e HEAD` empty; record sha256 `81ca6957…`, the value round 1 regenerated on its base). My own corpus against `main` `ddc4ccbf`: 364 cases, 283,491 values, differences only in the same 17 cases past the count bounds as in round 1; dev stub site 1,115 cases, 0 differences (`cover-same-corpus.txt`, `cover-same-stubs.txt`) |
| A3 every kind of read from both pieces in one process | pass | `join-reads.jsonl` (979 reads of nine kinds, answers known by construction: 979 right, none out of order), `join-callers.jsonl` (a crawl beside the four public functions, twice 49 calls: all identical to the same call alone). Details under "The join" |
| A4 type check, build, full suite | type check verified by me (0 errors with my files present); build and the full suite are the PM's runs, not repeated | Affected files one at a time: 18 files pass (13 of them in an unchanged copy of the revision at load 95, the baseline row of `mutants.jsonl`; the other 5 and `actions/realCover.db.test.ts` with a fresh database in the worktree). The production build the PM made of this revision (`.next`, 11:32, after the last source commit) is what my `next start` pass ran |

## Defects

### F1. One loop over a sitemap's answer is still not paced: a sitemap index naming a sitemap already read holds the worker's thread for up to 23.6 s (High against the feature's aim and against what the documents now say; `main` has it, so not a regression)
Against: cheerio brief, "Decided after QA round 1", D1 ("the loops left in the caller over the reader's answer … give the event loop a turn by time, not by count, and the automatic search's loops stop when its budget is over"); `DIVERGENCES.md` ("What the web process or the worker then decides on an answer is done 10 ms at a time") and `docs/CONTRACTS.md` (the same, and "the automatic search stops where it is when its budget is over"); AC3 beyond its listed pages.

Where: `sitemapAddresses` in `realCover/index.ts`. The two loops over `map.sitemaps` and `map.urls` are paced. The loop around them is not: `const at = queue.shift()!; if (seen.has(at)) continue;`. Child sitemaps are queued without asking whether they were read or queued already, so an index that names an address already read as often as fits in 3 MB (55,000 absolute, 100,000 relative) leaves that many entries to pass over, each with a `shift()` of a large array, with no turn of the event loop. The budget cannot stop it either: the signal's timer cannot fire while the thread is held.

Who reaches it: the automatic search in the worker (a draft of an article whose subject is a building, place or product, when no crawled page is named after it), on the business's own domain, which nobody has vetted. Not the owner's action (it reads no sitemap).

Reproduce, each alone, from the worktree root (`node --expose-gc --import tsx .factory/finish-page-reader/qa/cover/attack.mjs "<case>"`, or `node .factory/finish-page-reader/qa/cover/run-attack.mjs <out.jsonl> "<part of the name>" 400`; for `main`, the same from the base checkout with `QA_ROOT` set to it):

| Sitemaps of the site, each within the 3 MB that is fetched | Timer late, branch | Call | `main` |
| --- | --- | --- | --- |
| `autoSitemap \| sitemap index naming the same own-site child 55,000 times (3 MB)`: `/sitemap.xml` names itself | 1,568 to 1,649 ms (4 runs; 2,945 ms in a first run at load 126) | 2.0 s | 1,727 to 1,732 ms |
| `… naming 4 children, each naming the same child 55,000 times`: the index names `/s1.xml`, which names itself | 6,338 to 7,005 ms (4 runs) | 7.0 to 7.7 s | 6,227 to 6,255 ms |
| `autoSitemap \| sitemap indexes /s, /a and /b, each naming itself 100,000 times (3 MB each) and the next one once` (robots.txt: `Sitemap: /s`) | **23,571 ms** | 40.5 s, against a budget of 20 s; the answer is `searched: true` | 23,648 ms, 38.9 s |

A profile of the first case has 1,659 ms of the process's own time in `sitemapAddresses` and nothing else over 60 ms. (`cover-attack-branch.jsonl`, `cover-attack-rerun-branch.jsonl`, `cover-attack-main.jsonl`.)

Expected: as for every other document, the worker is not kept from its other three jobs for more than about 100 ms, and the search ends at its 20 s. Actual: as above. For the engineer, through the PM: queue a child only when it is neither read nor queued (a set beside `queue`), or walk the queue by index; then the loop has at most as many passes as distinct addresses, of which four are read. `parseSitemaps` in `crawl.ts` has the same shape of loop but cannot be made to spin: the reader gives each child once, at most 100 of them, and the crawl reads twelve.

### F2. An over-long alt comes back empty, and an empty alt lets a later mention of the same picture name it: a "no" on `main` becomes a "yes" (Low; a difference from `main` that no brief decided)
Against: cheerio brief, D1 ("an alt only by naming the subject and nothing else, so cutting cannot turn a 'no' into a 'yes'"), and the PM's question whether a cut text can still do that. By `h1`: no. By an entity's name: no (a name of 1,000 characters is refused by `isNamed`, a name past the 100,000 is empty and every name after it too, and a picture keeps the first name it was listed under). By alt: yes, in one construction.

`pageFacts` lists a picture once "with the first alt text any mention of it has" (`if (!first.alt && alt) first.alt = alt`). On `main` an `<img>` whose alt is 1,200 characters about another place keeps that alt, and a second `<img>` of the same address with `alt="Acme Tower"` changes nothing: the picture is not tied to Acme Tower. On the branch the first alt arrives empty, the second is taken, and the automatic search uses the picture.

Reproduce: `node --import tsx .factory/finish-page-reader/qa/cover/decide.mjs` in each checkout (`cover-decide-branch.jsonl`, `cover-decide-main.jsonl`), row "alt: the same picture twice, first with 1,200 characters that name another place, then with the subject alone": `main` "no picture, searched true", branch "picture /m/a.jpg, alt "Acme Tower"". With 900 characters in the first alt both say no.

Expected by the decision: no subject gains a picture by the cut. Actual: one does, where the page itself labels the picture with exactly the subject's name in another place, so the harm is small. If it is to be closed: let an over-long alt stay in the answer as something that is not empty and names nobody (as a cut name does), or do not let a later alt replace one the reader emptied. The 23 rows of that file also show the differences that were decided, each as decided: an `h1` or a name of 1,000 characters or more that is exactly the subject no longer confirms; a name past the 100,000 is not seen; an alt over 1,000 characters ties nothing, and the owner's picture comes back without it.

### F3. Statements that are not what I measured or read (Low)
- `DIVERGENCES.md` ("Reading the site's pages and sitemaps") and `docs/CONTRACTS.md`: "what the web process or the worker then decides on an answer is done 10 ms at a time". Not for the queue of `sitemapAddresses` (F1). And not quite for a page: `pageFacts` walks every entity's `@type` strings before its first turn (`found.filter`, `found.flatMap`), and the reader bounds neither how many types an entity has nor how long one is. 700,000 one-letter types in one entity (2.8 MB) held the calling process 36 to 45 ms in eight runs (`main`: 306 to 359 ms); 5,000 entities of 140 types 12 to 34 ms. Inside the criterion, but it is the one piece of the answer that is bounded only by the page's 3 MB, and the header of `pageReader.ts` lists what is bounded without it.
- Header of `pageReader.ts`, a robots.txt of 500 KiB of control characters is written out "8 to 11 ms a time and 21 ms at most": 13 to 27.6 ms for the longest single write here, at a load of about 100 (`crawl-round2-hold.jsonl`, `longestSendMs`). The other figures of that paragraph hold: 2.2 to 4.6 s of the thread over a crawl made to check as often as it can, 251 and 345 reads.

Checked and accurate: `readUrl` runs in the web process for `social.mediaGenerate` (`actions/socialMedia.ts` → `generateMedia` → `sourceFor` → `groundingFor` → `readUrl`; `social.mediaPrepare` does not read the source in the web process) and in the worker for `social.generate`, automatic packs and the `social.media` job; a path runs past its budget by its wait in the reader's line (the next-start pass below: 30.9 s behind six stalling documents); O11's 416 addresses and 2,496 requests (reached exactly, `crawl-flood.jsonl`); the 500 KiB in whole lines; the reader's clock against the wall clock (63.7 s for the crawl that uses its whole 60 s); real covers still parse a robots.txt in their own process.

### F4. Gaps in the tests (Low)
Six of 40 wrong statements pass every test of the affected files (`mutants.jsonl`, `mutants-pace-tail.jsonl`; all 40 under "The tests"):
- `isNamed` refusing a text of 999 characters as well: nothing holds that an `h1` or a name just under the cut still confirms its subject. (The code is right: `cover-decide-branch.jsonl`, the two rows at 999.)
- The turn taken out of four of the paced loops: a page's share keys (`pageFacts`), `subjectPictures`, the names in `namesSubject`, and the candidates in `findSubjectPicture`. The first three are small inside the reader's bounds (15 to 23 ms with the turns on my dearest page for them), so only the tests' reach is at stake. The fourth is the loop that asks robots.txt about each candidate address, the one round 1 measured at 908 ms for 2,000 rules against 20,000 addresses: its pacing is what keeps that from holding the worker when the rules forbid the candidates, and no test would notice it gone.
- The owner's pacer given the budget: the decision that the owner's loops do not stop at the budget ("stopping would answer 'no picture' where 'couldn't reach' is true") is held by no test.

The time bounds (`ROOMY_MS`, `SETTLE_MS`, `WELL_INSIDE_MS`) are not a gap of this kind; see "The tests".

## Things seen that are not defects of this branch
- A document that finishes within a millisecond or so of its limit: the reader writes its answer and then tells its watchdog there is no document; if the limit runs out between the two, the reader ends with the watchdog's signal while this process has already given it the next document, which would then be the one called `timed_out`. Reasoned from the code (unchanged from `main`); not reproduced in 150 rounds of a document given a limit of about its own time, 26 of which were read inside it (`join-reads.jsonl`, last row: the document behind was right 150 times).
- After a successful "Use this picture" by a click, keyboard focus is on the page body (the field has emptied). No client file is changed by this branch.
- The cover's alt text after the owner's action is the article's subject ("Harbour House") also when the picture came from the Annex's page. `actions/article.ts`, unchanged, by its own comment.
- D2 of the cheerio QA is as accepted: an ordinary re-check behind six stalling ones answered after 30.9 s.

## Cheerio round 2

### D1 again (`cover/hostile.mjs`, round 1's file unchanged; `run-hostile.mjs`; `cover-hostile-branch.jsonl`, load 30 to 45)
All 209 cases gave a line; none was killed. Outcomes are round 1's except where the fix changes them (the four cases that never answered now answer; an alt of 1,400,000 control characters is emptied instead of making the answer too large; one borderline page timed out under load where it was read in 3.9 s then).

| Document | Timer late, `pictureFromAddress` | `findSubjectPicture` | Round 1 |
| --- | --- | --- | --- |
| one `<img>`, alt of 20,000 / 50,000 / 100,000 one-letter words | 3.6 / 2.0 / 1.3 ms | 1.5 / 1.8 / 2.0 ms | 105 / 1,230 / 5,236 ms |
| … 1,400,000 words (2.7 MB) | 5.7 ms | 9.1 ms | no answer after 90 s |
| 40 `<img>` whose alts are 23,000 × U+FDFA | 16.9 ms | 19.5 ms | no answer after 90 s |
| one entity named 950,000 × U+FDFA | 13.9 ms, caller peak 210 MB | 17.1 ms | 2,471 ms, 767 MB |
| 5,000 entities named 190 × U+FDFA | 14.8 ms | 18.7 ms | 2,013 ms |
| `h1` of 950,000 × U+FDFA | 14.3 ms | 17.3 ms | 1,261 ms (automatic) |
| 5,000 entities, images on IDN hosts (290 / 1,990 characters) | 15.9 / 16.4 ms | 20.9 / 19.3 ms | 461 ms |
| 5,000 entities, relative images, page at an address of 1,990 characters | 31.5 ms | 6.1 ms | 240 ms |
| sitemap: 500 addresses whose path is 1,970 × U+FDFA | | 57 to 65 ms in nine runs; 111 ms in one run taken beside my own mutation run | 1,368 ms |
| sitemap: 780 addresses on IDN hosts | | 20.5 ms | 469 ms |
| sitemap: 1,600 addresses ending in 220 × `%EF%B7%BA` | | 10.7 ms | 463 ms |
| sitemap: 130,000 shortest relative addresses from an address of 1,990 characters | | 65 to 73 ms in seven runs | 108 ms |
| robots.txt of 2,000 rules against 20,000 candidate addresses | | 12.1 ms | 908 ms |

The 13 shapes of the brief through the seven ways in (96 rows): timer at most 19 ms late; a stall settles in at most 5,179 ms; the 15 rows that end two readers in 1.5 to 2.6 s; the next read works after every one. Largest figures over all 209: timer 66.9 ms; one document 5,212 ms; reader 489 MB resident; caller 365 MB (the 40 MB page of which a link check reads 3,000,000 characters, as in round 1), otherwise at most 308 MB.

The two sitemap rows near 65 ms are the nearest to the criterion that the listed documents come, and they are steady there. The one run at 111 ms was taken while my own test runs were competing for the machine; with none of my work running, at a load of about 120 from other sessions, the same case was 57 to 63 ms five times. I count the criterion as met.

### My own documents, aimed at what the caller does with the answer (`cover/attack.mjs`, 35 cases, `cover-attack-branch.jsonl`; the cases near a limit again, three times, and on `main`)
- F1 (above) is the one that holds the process.
- Types (F3): 36 to 45 ms. One `@type` of 2.9 MB, `og:type` of 2.9 MB: 6 to 12 ms.
- Names, `h1` and alt at the cut (100 names of 999 or 1,000 × U+FDFA; 5,000 names making exactly 100,000 characters; `h1` of 999 × U+FDFA; 40 alts of 1,000 × U+FDFA; 40 alts of 500 words): 1.2 to 9.7 ms.
- 200 share images on IDN hosts of 1,990 characters on the page and on the home page: 15 to 23 ms in six runs (`main` 258 to 261 ms); the first two runs, at load 112, showed 134 and 36 ms and did not repeat.
- Images of 1,000 path segments; 20,000 sitemap addresses that begin with the subject and are all articles by their path; 1,500 addresses of 1,970 × U+FDFA after the subject's words: 3 to 21 ms.
- A robots.txt of 45,000 `Sitemap:` lines, or 250 on IDN hosts (real covers parse it in process, out of scope): 59 to 72 ms, the same on `main`.

### The decision that a text of 1,000 characters names nobody (`cover/decide.mjs`, 23 pages through both functions on both checkouts)
Holds for `h1` and for names, both ways round as written in the brief; the one "no" that becomes a "yes" is by alt (F2). Boundaries exact: an `h1` or a name of 999 characters that is the subject's confirms, of 1,000 does not; names making exactly 100,000 characters are all given and one more character empties the next; an alt of exactly 1,000 characters ties its picture, of 1,001 does not. White space is counted after it is collapsed.

### Same as `main`
See A2. The 17 differing cases are the count bounds (5,001 entities, 201 share images, nested `loc` past 3,145,728 characters), as accepted in the brief.

### D3 and D5
D3: under F3 ("Checked and accurate"). D5: the two changes no test noticed in round 1 are noticed now, each by the test written for it; the mutants are under "The tests".

## Bounded crawl round 2

Per-brief criteria, rerun on this branch with the probes round 1 used and the unfinished round-2 probes of the earlier QA agent (copied into `qa/crawl/`, read, and run by me; their old results were not used):

| | Verdict | Evidence |
| --- | --- | --- |
| AC1 no robots-parser in the crawl | pass | after a crawl, 0 files of robots-parser loaded in the crawling process, 2 reads sent to the reader; `main`: 2 files (`crawl-ac1.jsonl`) |
| AC2 hostile robots.txt | pass | the four listed sites, three runs each at load 110 to 120: timer at most 18.1 ms late; settled in 15.6 s, 7.9 s, 0.6 s, 0.5 s (bound 25 s) (`crawl-hold-ac2.jsonl`) |
| AC3 dead links | pass | 19 attempts: never more than 400 addresses in the loop, 416 `fetchUrl` calls and 2,496 raw fetches at the most, each reached exactly; with a crawl delay too (`crawl-flood.jsonl`) |
| AC4 same crawl for ordinary sites | pass | my 36 sites on `main` `ddc4ccbf` and on the branch: 33 give the same requests in the same order and the same result in every field; the other 3 are the sites built to ask for more than 400 addresses, whose pages are identical and whose requests stop at the cap, with the one warning. Dev stub mode, 8 domains: the same pages in the same order (`crawl-same.jsonl`, `crawl-stubs-*.jsonl`). An ordinary large site (300 rules, 30,000 or 75,000 sitemap addresses, 4,000 links): timer 4.8 to 16.4 ms late |
| AC5 outcomes | pass | reader killed once during the first robots read or a batch check (SIGKILL, SIGTERM): same result as undisturbed; twice during a batch: that batch dropped; twice or frozen during the first read: `blocked`; an ordinary crawl beside hostile ones gets all its 100 pages (`crawl-fail.jsonl`) |
| AC6 lazy | pass | the crawls above check 200 to 600 addresses; the cap of 50,000 is hit exactly (251 reads) |
| AC7, AC8 | see A4 and F3 | |
| Robots semantics | pass | 2,084 reads against robots-parser in this process, 0 differences (`crawl-robots.jsonl`) |

**D1 (the text written out with every batch): fixed.** The cut (`cut.mjs`, through `crawlSite`, comparing the text the reader was sent with a reference written from the rule alone, and the addresses then asked for with what robots-parser allows for that text): 38 named cases and 1,000 generated ones, 0 failures (`crawl-cut.jsonl`). Among them the three the PM named: a line that ends exactly at the cut is kept whether LF, CR or CRLF follows; a cut inside a two-byte or four-byte character drops that line and leaves no replacement character; with no line break in the first 500 KiB nothing is sent and the site is crawled. A body of exactly 512,000 bytes is used whole; rules after the cut are ignored, a group that closes the site included (the decided consequence). One thing to know: 500 KiB of bytes that are not UTF-8 are sent as up to 1.1 MB of text (each becomes a three-byte replacement character); control characters remain the dearest to write.

The dearest text that survives the cut (`round2-hold.mjs`, eight shapes, load about 100, `crawl-round2-hold.jsonl`): timer at most 31.8 ms late (round 1: 88.8 ms), no stretch over 50 ms, 2.2 to 4.6 s of the thread over a crawl (round 1: 12.4 to 16.7 s), 251 and 345 robots reads, and the crawl whose reads use its whole 60 s takes 63.7 s by the wall clock (round 1: 75.5 s): inside 60 s plus one limit. Four hostile crawls at once: 11.9, 20.3 and, in one run at load 70 to 120, 89.8 ms (`crawl-fail.jsonl`, `crawl-fail-four-rerun.jsonl`).

**D2 (three limits no test held): fixed.** Each of the three one-line changes round 1 found unnoticed now fails exactly one test of `bounded.test.ts`, the one written for it: the last batch of requests not cut to the cap ("a batch shorter than four before the cap"), the last batch of checks not cut ("the last batch of checks is cut to what is left of the 50,000"), the first robots read's time not counted ("the time of the crawl’s first robots read counts towards its reader time too"). Seven wrong versions of the cut are all noticed as well (no cut; half a line kept; a line ending at the cap dropped; a carriage return not ending a line; a body of exactly the cap cut; a cap of 501 KiB; no line break taken as one line) (`mutants-crawl-join.jsonl`).

**D3 (wording): fixed**, with the one figure under F3.

## The join (A3)

`join/reads.mjs`, the reader's nine reads called directly, each document carrying its own number so that the right answer is known without asking the reader (`join-reads.jsonl`):

| Scenario | Result |
| --- | --- |
| 40 of each kind (360) asked at once in a shuffled order | 360 right, settled in the order asked, one reader |
| 270 good documents with nine of their own fault among them (a page, a cover page, a link page, a cover sitemap, a pack's page and a robots.txt that stall; a cover page and a link page that end two readers each; a pack's page that answers over 8 MB) | 279 right (each bad one with its own reason: `timed_out`, `crashed`, `failed`), in the order asked; 10 readers started, which is one after each stall and two for each document that ends two |
| three chains that each wait for their answers: a crawl's order (robots, page, sitemap, brand, then robots and pages by turns), covers (cover, share, cover sitemap), packs and links; a stall and an out-of-memory page in the second and third | 331 right; 4 readers started, as expected |
| the reader killed from outside while it has a document, once and twice | once: the document is read by the next reader; twice: `crashed (SIGKILL)`; the nine documents behind it right both times |
| idle stop | the reader is gone after its idle time, the next reads start one and are right; a read inside the idle time keeps it |
| the reader cannot find cheerio, or robots-parser, or either | every one of the nine kinds is the plain `Error` "The page reader could not run: cheerio did not load…" or "…robots-parser did not load…"; with the modules back all nine are right. A reader without robots-parser refuses cover, pack and link reads too, as the crawl brief decided ("either failing to load") |

`join/callers.mjs`, one process, through the public functions (`join-callers.jsonl`): a crawl of a 38-page site with robots.txt, a sitemap index and two sitemaps, then the brand read of its home page, while `pictureFromAddress`, `findSubjectPicture`, `readUrl` and `checkLink` are asked 12 times each. Asked all at once: 49 of 49 identical to the same call alone (the crawl: the same pages in the same order with the same fields, and the same brand read). In three chains beside a slower crawl, with a stalling page for the owner and for a link check, a page that ends two readers and a page that answers too much for a pack: 49 of 49 identical, the four bad documents each gave their caller's outcome (`no_picture`; `reachable: false`; twice "Radar couldn’t read that page"), 4 readers were started as expected, the timer was at most 25.5 ms late.

What I read for in the merged `READER_CODE` and found sound: no name declared twice or shadowed to effect (`text`, `clean`, `link`, `robots`, `sitemap` against `coverSitemap`); the constants of each side are written once and placed by value; one `read` table, an unknown kind is an error answer and not a crash; the 8 MB check and the watchdog wrap every kind alike; the queue, the retry and the idle stop are `main`'s, unchanged.

## Browser (`next dev`, `RADAR_DEV_STUBS=1`, my own database, the built-in browser; `evidence/browser/`)

As an ordinary person, nothing seeded: sign-up form → confirmation link (from the dev outbox, `web/confirm-link.mjs`) → password → onboarding with `harbourstays.test`: "Analysis complete", 19 pages, logo, two colours (`1-…jpg`); a reader was a child of the worker meanwhile (`reader-processes-after-analysis.txt`) → review → dashboard → calendar → a proposed article retitled to contain "Harbour House", approved, "Draft now" → article → Media.

1. The draft carried "Picture from your site. Radar found this picture of Harbour House on your site and used it as the cover. Source: harbourstays.test/places/harbour-house" (`2-…jpg`).
2. "Use a picture from your site", `https://harbourstays.test/places/harbour-house-annex`, **Use this picture**: the field emptied, the cover changed, "This cover is a picture from your site. Source: harbourstays.test/places/harbour-house-annex" (`3-…jpg`). Readers were children of the web server (`health-during-owner-actions.jsonl`, `reader-processes-after-owner-actions.txt`).
3. Refused, each with the address kept in the field, the cover unchanged and the message as a status under the field: `…/places/mill-lane-studios` by the Enter key → "Radar couldn’t find a picture it can use on that page. Try the address of the picture itself." (`4-…jpg`); `https://example.com/photo.jpg` → "That address isn’t on harbourstays.test. Radar only uses pictures from your own site."; `http://127.0.0.1:3471/api/health` → "Enter the address of a page or picture on harbourstays.test."
4. `/places/harbour-house` by Enter: cover set; after a reload the cover and its source line are still Harbour House.
5. At 390 px: no horizontal scroll (document width 390); field 350 px wide, button 40 px high, the refusal fits under it (`5-…jpg`); `harbourstays.test/places/harbour-house-annex` without a scheme sets the cover.
6. "Use a generated cover instead": the branded graphic is back, with its prompt and Generate buttons (`6-…jpg`).
7. Backlinks, after joining the network: "Re-check" on the stub's lost link → "Re-checked. Still missing — the partner has been notified." A pack from an article URL: generated, "From an article URL". **Neither reaches the reader in stub mode**: `checkLink` and `readUrl` answer from their stubs before any read. They are covered by the next section and by the join.

The only console errors were the four refused requests (two 422, two 400). The server's health under `next dev` says nothing about the reader: over those 90 s it answered 2,426 times without a failure, 21 times in over 100 ms and once in 3.4 s, while routes were compiling on a machine at load 180.

## Web process (`next start`, the PM's build of this revision, dev stubs off; round 1's scripts copied to `qa/web/`; `web-next-start.jsonl`, load about 170)

Link re-checks through the HTTP action against pages served on `127.0.0.1`, `/api/health` asked every 10 ms meanwhile:

| Re-check of the link on | Answer | Slowest health answer | Reader, child of the web server |
| --- | --- | --- | --- |
| a page that carries it | 0.18 s, lost → live | 4.4 ms | started |
| 64,000 nested divs | 5.03 s, status kept | 3.3 ms of 381 | ended at its limit |
| 173 KB of open fonts | 2.89 s, status kept | 4.1 ms of 218 | 459 MB, two ended |
| 100,000 nested spans; deep header SVG | 3.7 s; 1.5 s | 5.0; 2.2 ms | reused |
| 1.5 MB blog index; 85,000 links; 100,000 matching links (6 MB) | 0.14 to 0.36 s, lost → live | 2.7 to 11.5 ms | reused |
| 3,000,000 control characters | 0.38 s | 52.5 ms | reused |
| six stalling pages at once, then an ordinary one | the ordinary one after 30.9 s (D2, accepted) | 16.8 ms of 2,392 | |

No health request failed; the web server kept its pid.

## The tests

`mutate.py`: one wrong statement at a time in a scratch copy of the revision (never the worktree), the test files that should notice run in order until one fails. The unchanged copy first, every file: 13 of 13 pass at load 95, so a failure below is the mutant's and not the load's; I also read which test failed, and in every "noticed" row it is a test about the statement changed.

40 mutants, 34 noticed (`mutants.jsonl`, `mutants-clock.jsonl`, `mutants-crawl-join.jsonl`, `mutants-pace-tail.jsonl`):
- **D5 of the cheerio QA, both noticed now.** `data-src` and `data-lazy-src` swapped: fails "<img>: data-src before data-lazy-src when the tag has both, whichever is written first" (`page.test.ts`). Over-long share addresses left out after the cut to 200 instead of before: fails "a share address that is too long to be one does not count towards them" (`realCover/unreadable.test.ts`).
- D1's bounds in the reader, 8 of 8: an alt cut instead of emptied; an alt of exactly 1,000 emptied; `h1` not cut; `h1` cut at 1,001; a name not cut; no total for names; a short name given after the total; the total passed by one name.
- The decision: a cut text taken for a name is noticed; a text of 999 refused is not (F4).
- Pacing and budget, 8 of 13: no pacing by time, the budget not stopping a loop, the pictures of a page, a sitemap's addresses, its child sitemaps, the slugs, the automatic search's pacer without its budget, an aborted search counted as finished are noticed; the five under F4 are not.
- The join, 3 of 3: robots-parser failing to load not counted as "cannot run"; the cover read or the robots read missing from the reader's table.
- The crawl, 10 of 10 (above).
- The reader's clock, 2 of 2: a watchdog that never ends the reader fails four tests of `pageReader.test.ts`, one that ends it 1.5 s late fails three.

**The widened time bounds.** What the suite itself no longer holds: "limit plus one second" for a stall (now plus four), "twice the limit" for the page that ends two readers (it is given 30 s for each reader and may take 60), and "well inside the limit" is four seconds of five. The fixtures' header and the test titles say so, and the brief gives those figures to the probes. Two things make me content with that. The clock mutants show the suite still tells a reader ended by its own watchdog at the limit from one ended late or by the backstop (by the signal it ended with and by the tests that time two documents in a row), so what was lost is the margin, not the thing. And the figures hold where they are now kept: over 209 documents here a stall settled at most 0.21 s past its limit, a page that ends two readers took 1.5 to 2.9 s, ordinary large pages 0.2 to 0.6 s (but for the 85,000 links as a pack's source, unreadable after 5 s as the brief decided), with the machine at load 30 to 170. No test claims more than it proves. A slowdown of between one and four seconds in settling would now pass the suite and be caught only by a probe; that is the price of a suite that passes on a crowded machine, and all 13 files did pass at load 95.

The tests that were on `main` and are touched: `realCover/page.test.ts` and `analysis/devsite.test.ts` differ by `await`/`async` and a header comment (checked line by line: no assertion lost, 23 new lines of a new test); `pageReader.busy.test.ts` by a limit of four seconds where it had one; `realCover/index.test.ts` not at all. `analysis/pageReader.test.ts` and `analysis/unreadable.test.ts` carry the time bounds above and the robots read; of those two I read the changed time bounds and the removed lines of the first, not every line (round 1 of the crawl QA reviewed the adjustments to the second).

## Regression runs

| Command | Result |
| --- | --- |
| `npm run typecheck` (my files present) | 0 errors |
| the 13 test files of `analysis` (pageReader, pageReader.busy, pageReader.reads, bounded, unreadable, crawl, sameAsMain), `realCover` (unreadable, page, index), `sameAsBefore`, `social/source`, `backlinks/linkcheck`, one `npx vitest run <file>` at a time, in an unchanged copy of the revision at load 95 | 13 passed (`mutants.jsonl`, first row; 390 s) |
| `src/lib/ownSite.test.ts`, `analysis/brand.test.ts`, `analysis/devsite.test.ts`, `realCover/fetch.test.ts`, `realCover/picture.test.ts`, one at a time in the worktree, load 60 to 74 | 78, 104, 24, 33, 94 passed |
| `DATABASE_URL=…/qa_tests_3 STORAGE_DIR=.data/qa-finish-uploads npx vitest run src/server/actions/realCover.db.test.ts` | 57 passed |

No timing test failed in any of these, on a machine more crowded than the one the bounds were widened for. The build and the full suite are the PM's (5 failures, all in files that fail on `main` in the same run); I did not repeat them.

## What I did not verify
- Linux, the production processor, a real network, a real site, provider keys. The reader's watchdog signal is recorded in its own header as not yet run on Linux.
- The full repository suite and `npm run build` (the PM's runs).
- The owner's action against a hostile page in a browser or under `next start` (a local page cannot pass the public-address guard; shown through the function and through the route in round 1, through the function here).
- A pack's source and a link check reaching the reader from the browser (dev stubs answer first); `social.mediaGenerate` in the web process end to end (it needs generated media). Both reads are shown through `readUrl` and `checkLink`, and `checkLink` inside the web process under `next start`.
- F1 on a slower processor, and whether a real job beside it times out.
- The limit race under "Things seen": reasoned, not reproduced.
- Quiet-machine timings: every figure here was taken at a load of 30 or more.
- Passing checks show the cases I built; they do not prove every document.

## Notes
- Mistakes of my own, corrected: a first version of the timing-race probe with a small document respawned readers for eight minutes and was stopped without a result (its 150-round form is the one recorded); copying `node_modules` for the mutation copies set Spotlight indexing off and raised the load to 180 for some minutes, during which the first run of my attack cases was taken (every case near a limit was run again); in the browser my "select all" in the title field did not select, so the article's title is the old one with "Living at Harbour House: what to expect" appended.
- Left as found: `tsconfig.json` restored after `next dev` (`git checkout -- tsconfig.json`), `.next-qa` removed, my servers stopped, `.next` untouched, my uploads (`.data/qa-finish-uploads`), my three databases and the scratch copies of the revision removed. `git status` shows `.factory/finish-page-reader/qa.md` and `qa/` only. Nothing is committed.
- `qa/cover/hostile.mjs`, `lib.mjs`, `same*.mjs` and `run-hostile.mjs` are round 1's files unchanged; `qa/crawl/` is the earlier agent's round-1 and unfinished round-2 probes unchanged; `qa/web/seed.mjs`, `pages-server.mjs` and `drive.mjs` are round 1's. Written for this round: `cover/attack.mjs`, `run-attack.mjs`, `decide.mjs`, `join/reads.mjs`, `join/callers.mjs`, `web/confirm-link.mjs`, `web/health.mjs`, `mutate.py`.

## Recheck of `fa16f9d9`

Revision: `fa16f9d9` (was `21df6169`), same worktree, same base (`main` `ddc4ccbf`). `git diff 21df6169..fa16f9d9` touches `analysis/pageReader.ts` (one statement of the reader and comments), `realCover/index.ts`, `realCover/page.ts`, `realCover/unreadable.test.ts`, `DIVERGENCES.md`, `docs/CONTRACTS.md`. A recheck of F1 to F4 and of what the change could have broken, not a new round. Date: 2026-12-02, 13:30 to 14:05. Probes added under `qa/`: `cover/sitemaps.mjs`, `cover/alt.mjs`, `cover/types.mjs`, `mutate-recheck.py`, six "recheck:" cases, a processor-time column and an idle control in `cover/attack.mjs`. Evidence: `qa/evidence/recheck/`.

**Load.** The PM's full suite and other sessions had the machine at a one-minute load average of 250 to 480 for the first twenty minutes and 29 to 40 at the end. At a load of 300 and more a 10 ms timer says little: a process doing 60 ms of work is stretched to 100 to 170 ms, while one doing nothing is 6 to 21 ms late (the control). So each timing below is given at the load it was taken at, the quiet rounds are the ones to read, and processor time is given beside the timer where it settles the matter.

### Recommendation

**Ship.** F1 to F4 are fixed. Nothing the change touches is broken: which sitemaps are read and in what order is `main`'s, ordinary results are `main`'s, the differences from `main` are the decided ones. What is left is low: one step that is still in one piece and that the documents do not name (R1, not from this change), two statements a test does not hold (R2), three sentences (R3).

### F1 (the queue of sitemaps): fixed

| My reproductions (`cover/attack.mjs`) | `21df6169` | `fa16f9d9`, load 29 to 39 (three runs) | `fa16f9d9`, load 84 to 480 (five runs) |
| --- | --- | --- | --- |
| indexes `/s`, `/a`, `/b`, each naming itself 100,000 times | timer 23,571 ms late, call 40.5 s | **timer 9.8 to 11.1 ms late, call 0.85 to 0.91 s**, 123 ms of processor time in the one run that recorded it | 42 to 103 ms, call 2.0 to 4.4 s, 161 to 166 ms of processor time |
| `/sitemap.xml` naming itself 55,000 times | 1,568 to 1,649 ms | 9.8 to 11.5 ms, call 0.3 s | 25 to 70 ms |
| an index naming one child 55,000 times, the child naming itself | 6,338 to 7,005 ms | 10.0 to 11.2 ms, call 0.45 to 0.53 s | 9.5 to 103 ms |
| the same harness doing nothing for two seconds (control) | | 8 to 19 ms | 6 to 21 ms |

The search ends in under a second on a quiet machine and in at most 4.4 s on the most crowded one, against its 20 s. The timer is where an idle process's is. (`cover-attack-calm.jsonl`, `cover-attack-2.jsonl`, `cover-attack.jsonl`; the 103 ms rows are at load 473 to 477.)

The new queue, attacked (same files; requests in each row's `asked`): an index naming four different children 26,000 times each, every child the same index again (reads `/sitemap.xml`, `/c0.xml`, `/c1.xml`, `/c2.xml`); an index of 100,000 distinct children (`/sitemap.xml` and the first three); an index naming a sitemap on another host 60,000 times and then one of its own (the one of its own is found and read, the other host is never asked); `/sitemap.xml` redirecting to `/r.xml`, which names both 50,000 times each; a robots.txt naming the same four sitemaps 9,000 times each, each an index of the four 26,000 times (the four, once each); a robots.txt naming 17,000 sitemaps on other hosts and then one on the site (found); 45,000 distinct `Sitemap:` lines (the first four). Timer 2.1 to 16 ms late at load 29 to 39 in three rounds; in three more rounds at load 106 to 488, 2 to 96 ms but for two rows (121 ms at load 195, on a call that took 25 ms of processor time, and 139 ms at load 477); longest call 4.3 s.

**Which sitemaps are read, and in what order, is as on `main`** (`cover/sitemaps.mjs`, 26 sites of ordinary size on both checkouts, every request in order and the result: 26 of 26 identical; `cover-sitemaps-branch.jsonl`, `cover-sitemaps-main.jsonl`). Among them: five children (four sitemaps in all are read), an index naming itself and its children many times, children naming the index and each other, the same child written five ways, a query string, children on another host, a subdomain, over http, with a port, names that say posts or tags, children that are missing, down or not XML, three failures in a row, redirects to another sitemap, to each other and to another host, robots.txt naming six (some twice, some elsewhere), five, two indexes, post and tag sitemaps, only other hosts, a first sitemap of 20,000 pages, 500 distinct children, none at all. One thing "each once" does not mean, on `main` as here: a sitemap that another redirects to and that is also named is asked for by both addresses.

### F2 (an over-long alt): fixed

- The row of `cover/decide.mjs` that was a "yes" (the same picture twice, first 1,200 characters naming another place, then the subject alone): "no picture" again, as on `main` (`recheck/cover-decide-branch.jsonl` against `cover-decide-main.jsonl`). With 1,001 and with 1,000 characters in the first alt too (`cover/alt.mjs`).
- The reader's answer stays bounded: an alt of 1,001, 1,002, 1,200 or 100,000 characters comes back as 1,001; of 1,000 as 1,000 (`cover-alt-branch.jsonl`, `readerGaveAltCharacters`).
- Edges: an alt of exactly 1,000 characters that names the subject ties its picture, as on `main`; of 1,001 does not (decided). White space is counted after it is collapsed.
- The owner's cover: over 21 pages the alt the cover would be stored with (`fit(alt, 200)`, the checkout's own) is identical on `main` and the branch, character for character, also where the cut falls inside an emoji. It is at most 200 characters, and 201 for a text without a space, which is `fit`'s doing on `main` as well. `pictureFromAddress` itself now returns at most 1,001 characters of an alt where `main` returns all of it.

### F3 (wording, and the types): fixed, with three sentences to tighten (R3)

Types are walked at the caller's pace. The 700,000-types page: **22.7 to 29.4 ms late in six runs at load 31 to 39** (36 to 45 ms at `21df6169`, 306 to 359 ms on `main`), 29 to 40 ms in four runs at load 98 to 283, and 64 to 172 ms in the six runs taken at load 413 to 479. What is left is receiving the answer, as the documents now say. An entity of several types is generic when any of them is, wherever it stands in the list, as on `main` (`cover/types.mjs`, 11 pages, identical on both checkouts).

Read against the code and my measurements, the changed text is accurate on: the alt cut to 1,001 and what it does; four sitemaps, each once, in the order first named; types not bounded by the reader; loops that ask before each item, the automatic ones stopping at the budget and the owner's not; five seconds for a document and up to ten for one that ends its reader; "measured, not enforced"; the reader's header on writing a robots.txt (it gives both sets of figures with their load).

### F4 (test gaps): fixed

The six wrong statements that passed every test at `21df6169` are each noticed now, by the test written for it (`mutate-recheck.py`, in scratch copies; `recheck/mutants-a.jsonl`, `mutants-b.jsonl`):

| Mutant | Fails |
| --- | --- |
| `isNamed` refuses 999 characters too | "a text one character short of the cut is whole: an h1 or a name of 999 characters that is the subject’s confirms it, one of 1,000 does not" |
| share keys not paced | "pageFacts: the types of its entities, the pictures it mentions, its share keys" and "pageFacts, a budget that ends" |
| `subjectPictures` not paced | "subjectPictures: every picture of the page" |
| names not paced | "namesSubject: the names, up to the one that is the subject’s" |
| candidates not paced | "the automatic search: each crawled address is put into words, and each candidate address is asked of robots.txt, at that pace" |
| the owner's pacer given the budget | "the owner’s path does not stop at its budget" |

Fifteen wrong versions of what T1d added: 12 noticed (a sitemap queued again; what robots.txt names twice kept twice; robots.txt's first four taken whether on the site or not; the queue read from its end; post and tag sitemaps queued; an alt of any length naming the subject; an alt of exactly 1,000 refused; the reader cutting to 1,000, emptying, or not cutting; types not paced; a budget that ends among the types leaving the entity in hand as specific). Of the three that pass, one changes nothing (the cap in `wait` is also kept by the two loops that feed it), and two are R2.

**Not flaky under load:** the one file with the new tests, `realCover/unreadable.test.ts`, five times in the worktree: 106 of 106 each time, at load 299, 288, 249, 115 and 52 (`recheck/test-runs.txt`), and it passed or failed only as the mutant demanded in 21 more runs at load 42 to 330. **None passes by construction:** every new test is failed by at least one mutant above. The pace tests count turns with a pace of their own and the candidates test with a clock that moves 10 ms per reading, so no time is measured in them; the three sitemap tests also hold the tripwire of 500 ms.

### Same as `main`

- `sameAsBefore.test.ts`: 461 passed; record, fixtures and test file untouched by the diff.
- My corpus (`cover/same.mjs`, both checkouts run again): 364 cases, 283,491 values, **322 differences in the same 17 cases as before, each difference identical to the one at `21df6169`**; dev stub site 1,115 cases, 0 differences (`recheck/cover-same-corpus.txt`, `cover-same-stubs.txt`).
- Other cover tests in the worktree: `page.test.ts` 152, `index.test.ts` 124, `pageReader.reads.test.ts` 6, `devsite.test.ts` 24, all passed.
- The join, because the reader's code changed by one statement: three scenarios of `join/reads.mjs` again, 970 reads, all right and in order (`recheck/join-reads.jsonl`). The crawl, the browser flow and `next start` are not touched by the diff and were not repeated.

**Differences from `main`, all of them as I know them.** The engineer's five automatic differences are right, and each is a decided one. They are the text bounds; the count bounds decided earlier are still there, and one of the five has two shapes worth knowing:

1. An `h1` of 1,000 characters or more that is exactly the subject's: the page no longer confirms (two rows, 1,000 and 1,001). Yes on `main`, no here.
2. An entity's name of 1,000 characters or more that is exactly the subject's, on a page with no `h1`: the same.
3. An entity named the subject after the page's first 100,000 characters of names: not seen.
4. An alt over 1,000 characters that named the subject with generic words: ties nothing. Also in these two shapes: a picture whose first `<img>` has no alt and whose second names the subject in 1,200 characters; and a picture whose first alt names the subject in 1,200 characters and whose second is the subject alone (the first stays the picture's alt, and it names nobody). Both yes on `main`, no here; both on the safe side.
5. The count bounds, as accepted in the cheerio brief (the 17 corpus cases, five of them automatic): past 5,000 entities a name, a picture and an article or listing type are not seen, so a page whose 5,001st entity is the subject gives no picture where `main` gives one, and a page whose 5,001st entity makes it an article gives a picture where `main` passes it over; past 200 share images; nested `loc` text past 3,145,728 characters (three cases that `main` cannot read at all and the branch reads).
6. Not a result: `pictureFromAddress` returns at most 1,001 characters of an alt; what is stored is the same.

No "no" on `main` that is a "yes" here by a cut text. Sitemaps: none.

### What is left (all low)

**R1. One step over a sitemap's answer is still in one piece, and no document names it (Low; not from this change: the statement is the same at `21df6169`, and `main` builds the same set).** `findSubjectPicture` builds `new Set([...rows.map(r => r.url), ...listed])` before the paced loop over it. With the 20,000 addresses the search keeps, each close to 2,000 characters, that is 40 MB of text to hash at once: **73 ms alone** (the statement by itself, 20,000 addresses of 1,983 characters, load 289). It is what my listed case "sitemap: 130,000 shortest relative addresses, sitemap answering from an address of 1,990 characters" has been showing all along: 65 to 73 ms at `21df6169`, **69 to 71 ms now at load 29 to 39**, 76 ms at load 285, **97 to 166 ms in three runs at load 320**, and 117 to 453 ms in three runs taken while the load climbed from 57 to 314 (a profile has 78 ms of the process's own time in `findSubjectPicture`). The other listed document near the line, 500 addresses whose path is 1,970 × U+FDFA, is where it was: 57 to 60 ms at load 29 to 39, 77 to 84 ms at load 320, 78 to 151 ms in those same three climbing runs; I did not find which step that one is. Under 100 ms on this machine unless it is very crowded; bounded by 20,000 addresses of 2,000 characters; on a slower processor I would expect it over. Reproduce: `node --expose-gc --import tsx .factory/finish-page-reader/qa/cover/hostile.mjs "autoSitemap | sitemap: 130,000 shortest relative addresses, sitemap answering from an address of 1,990 characters"`. If it is to be closed: keep the set inside the paced loop (add each address as it is come to).

**R2. Two statements of T1d no test holds (Low).**
- The turn in the loop over the sitemaps robots.txt names: taken out, every test passes. What it guards is small (500 KiB of robots.txt names 45,000 at most; with the turn in place my two robots.txt cases were 2 to 37 ms late, and I did not measure them without it).
- `generic ||= GENERIC.has(t)` made `generic = GENERIC.has(t)`, so that an entity is generic by its last type only: every test passes, `sameAsBefore` included, because no fixture has an entity whose generic type is not its last. The code is right (`cover/types.mjs`: "Organization, Place", "Person, Place, Product" and "Place, WebPage, TouristAttraction" are generic on both checkouts); the statement was rewritten in this change and nothing would notice it going wrong.

**R3. Three sentences that claim a little more than is held (Low).**
- `docs/CONTRACTS.md` ("Outside those loops and not paced: parsing robots.txt and checking one address against it") and the header of `realCover/index.ts` ("Not paced: robots.txt is parsed here, and one address is checked against it"): read as the whole list, and R1 is not on it. Nor are the smaller single passes that only build lists (the mentions of a page, its entity names, the home page's 200 share keys, the sort of the slugs), none of which I could make cost more than about 20 ms.
- Header of `realCover/page.ts`, "every loop over the answer is paced by time": every loop that does work per item is; the list-building passes above are not.
- `DIVERGENCES.md` and `docs/CONTRACTS.md`, "the process's 10 ms timer was 1 to 70 ms late at a load average of 95 to 255": true of the load it names and a little low for my record (65 to 76 ms on the document of R1 at a load of 30 to 285), and at a load of 320 the same document was 97 to 166 ms. "Measured, not enforced" is the honest frame; the figure would be safer as "up to about 75 ms, and past 100 ms on a very crowded machine".

### Not verified in this recheck
- Typecheck, build and the full suite (the PM's).
- The crawl, the browser flow, `next start`, the rest of the join: not touched by the diff.
- Linux, a slower processor, a real site.
- Timings on a quiet machine: the quietest rounds were at a load of 29 to 39.
- The mutants are the ones I thought of; a statement none of them changes is not shown to be held.

### Housekeeping
Nothing committed, no source file changed, `tsconfig.json` as committed, nothing of mine left running, Postgres on 55470 untouched (not used in this recheck). The scratch copies for the mutants are removed. `git status`: `qa.md`, `qa/cover/attack.mjs` (modified), and the new files under `qa/`.
