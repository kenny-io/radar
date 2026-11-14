# QA record: cheerio-users-reader (T2, independent QA)

Revision under test: `d421af8e` on `kenny-dev/cheerio-users-reader`, worktree `.claude/worktrees/vigorous-bun-88cc86`, tree clean apart from `.factory/cheerio-users-reader/qa*` (and the PM's untracked `verification.md`). Base: my own checkout of `main` `ead40f9b` with its own `npm ci` (removed at the end). macOS arm64 (10 cores), Node 22.18, cheerio 1.2.0, throwaway Postgres 16 on `127.0.0.1:55451` (stopped at the end). No network: the sites are a function behind a stubbed `fetch` and a stubbed `node:http(s)` request, the dev stub site, or files served on `127.0.0.1`. Date: 2026-11-14.

Every probe is in `.factory/cheerio-users-reader/qa/` and was run with `npx tsx` from the root of the checkout under test unless it says otherwise; evidence is in `qa/evidence/`. The machine was busy with other sessions for the whole afternoon (load average 10 to 150). Every timing figure that mattered was taken one case per process, and anything that failed under load was run again alone before it was counted.

## Release recommendation

**Ship, with D1 either fixed first or accepted in writing as a follow-up.** Nothing here is a regression: on every input I tried the branch does what the base does or better, ordinary results are identical, the outcomes are the ones the brief lists, the web process stays responsive through every parse-stalling document, and the build, the type check and the tests pass.

What it does not yet do is what the brief's problem statement promises for the owner's action. The deciding logic that stayed in `realCover/page.ts` is not bounded by the reader's answer (D1): one page of the business's own site with a long `alt` text still holds the web process for seconds to minutes. The base has the same stall, so merging makes nothing worse, but "a page cannot stall the process that reads it" is not yet true for real covers, and `DIVERGENCES.md` and `docs/CONTRACTS.md` say it is. The fix is small (cap `alt`, `name` and `h1` in the reader's answer; drop the `slice` in `altNamesSubject`).

D2 (reads of different requests wait in one line) is by design and is far better than the base; the PM should know its size. D3 to D5 are low.

## Acceptance criteria

| AC | Verdict | Evidence |
| --- | --- | --- |
| AC1 no cheerio in the callers | pass | `realCover/page.ts`, `realCover/index.ts`, `social/source.ts`, `backlinks/linkcheck.ts` and what they import (`fetch.ts`, `picture.ts`, `network.ts`, `crawl.ts`, `ownSite.ts`) have no mention of cheerio; in `src` only the string the child runs (`pageReader.ts`) and `stalling.fixtures.ts` do. Still parsed in the caller, as text and by design: `robots.txt` by `robots-parser` (`findSubjectPicture`), and a `text/plain` source by one regular expression (`readUrl`; 2 MB took 27 ms). |
| AC2 time | pass | The 13 shapes of `stalling.fixtures.ts` through the seven ways a document reaches the four functions (owner page, owner home page, automatic candidate, automatic home page, sitemap, pack source, link check), real 5 s limit, one case per process: 96 rows, longest 5,231 ms; the two-reader (out of memory) cases 1.6 to 2.5 s (`evidence/hostile-branch.jsonl`, rows `shape:`). The same shapes grown to each caller's cap: 5.2 s and 2.4 s. Through the HTTP route with a real database: 5.0 to 5.2 s (`evidence/outcomes.jsonl`). Under `next start`: 5.04 s and 2.6 s. |
| AC3 responsiveness | pass as written; exceeded by documents outside the brief's table (D1) | Brief's shapes: the caller's 10 ms timer was never more than 17 ms late (96 rows). My own 113 documents: at most 57 ms wherever the cost is the reader's or the transfer (3 MB of control characters, a 7.98 MB answer), and **105 ms to over 90 s where the cost is the caller's own deciding logic** (D1). |
| AC4 memory | pass | The 173 KB font page through each HTML caller: the caller's unreadable outcome in 2.3 to 2.5 s, the calling process alive, the next read fine; reader peak 488 MB resident, caller 195 to 225 MB. On the base the same six calls end the process (`SIGABRT`, `evidence/hostile-base.jsonl`). Under `next start` the web server kept its pid and answered `/api/health` throughout. |
| AC5 outcomes | pass | Each outcome through the HTTP route a browser calls (`POST /api/b/{bid}/act`), real session, real Postgres, real reader: `qa/outcomes.qa.test.mjs`, 15 tests, `evidence/outcomes.jsonl`. Details under "Outcomes". |
| AC6 same results | pass | My own corpus through the public functions on both checkouts: 364 cases, 283,489 values, differences only past the reader's bounds (17 cases, listed below). Dev stub site, nine domains: 1,115 cases, 7,298 values, **0 differences**. The engineer's record regenerated on my base checkout by the documented steps is byte-identical to the stored one (sha256 `81ca6957…`). Edited tests: `realCover/page.test.ts` and `analysis/devsite.test.ts` differ from the base only by `await`/`async`, the parentheses that needs, and one header comment. |
| AC7 web process and browser | pass | `npm run build`: exit 0. `next start`: link re-checks against locally served pages (my own scripts and pages, `qa/web/`), server answering `/api/health` every 10 ms meanwhile: slowest answer 3.9 ms during stalling and out-of-memory documents, 49 ms while 3,000,000 control characters were written out for the reader, 9.9 ms over 2,383 requests while seven re-checks waited in line (`evidence/web-next-start-run3.jsonl`). Browser, `next dev` with `RADAR_DEV_STUBS=1`: signed up through the UI, onboarding, approved and drafted an article, used "Use a picture from your site" three times; a reader ran as a child of the dev server. Details under "Web process" and "Browser". |
| AC8 type check, full suite | pass | `npm run typecheck`: 0 errors. Affected folders: 22 files, 1,356 passed. Full suite: no failure that is not on the base (table under "Regression runs"). |
| AC9 documents | pass with three inaccurate statements (D3) | File headers, `docs/CONTRACTS.md` and the two `DIVERGENCES.md` rows describe what the code does, bounds and outcomes included, except for the statements in D3. |

## Defects

### D1. What the caller still decides is not bounded by the answer: one page holds the calling process for seconds to minutes (High against the feature's aim; the base has it too, so not a regression)
Against: the brief's Decision ("works on the reader's answer, which is bounded so that this work is small"), AC3 beyond its listed pages, and the new `DIVERGENCES.md` row ("A page under the fetch limit could hold the process for tens of seconds … the owner action runs in the web process").

The reader bounds how many entities, images and addresses it answers, and how long an address is. It does not bound the length of an `alt` text, an entity `name` or the `h1` (only the 8 MB answer does), and the code that reads those in the calling process is not linear:

- `altNamesSubject` (`realCover/page.ts`) copies the rest of the word list at every word (`words.slice(at)`): quadratic in the number of words of one `alt`.
- `nameTokens` runs NFKD over the whole text; one character can become eighteen (U+FDFA).
- `ownSiteUrl` and `skippedByName` parse each address; an internationalised host name costs about 0.23 µs per character, twice per image.
- `slugTokens` (automatic search, every sitemap address) decodes and NFKD-normalises the last path segment.

Who reaches it: the owner's action whenever the article has a subject (`a.imageDirections.subject`), which is the case the feature exists for, on a domain nobody has verified; and the automatic search in the worker for a page whose `h1` is the subject's name.

Reproduce, each alone, from the worktree root (`node --expose-gc --import tsx .factory/cheerio-users-reader/qa/hostile.mjs "<case>"`, or `node .factory/cheerio-users-reader/qa/run-hostile.mjs <out.jsonl> "<part of the name>"`). Timer late = how long the calling process could do nothing else:

| Document, all within the 3 MB fetch cap | `pictureFromAddress` (web) | `findSubjectPicture` (worker) | Base |
| --- | --- | --- | --- |
| one `<img>` whose alt is 20,000 one-letter words (39 KB) | 105 ms | 105 ms | 115 ms |
| … 50,000 words (98 KB) | 1,230 ms | 1,257 ms | 1,303 ms |
| … 100,000 words (195 KB) | 5,236 ms | 5,239 ms | not run |
| … 1,400,000 words (2.7 MB) | no answer after 90 s, killed | the same | not run (by the square, about 17 minutes) |
| 40 `<img>` whose alts are 23,000 × U+FDFA each (2.8 MB) | no answer after 90 s | the same | no answer after 45 s |
| one entity whose name is 950,000 × U+FDFA, two own images | 2,471 ms, caller peak 767 MB resident | 1,269 ms | 2,602 ms |
| 5,000 entities named 190 × U+FDFA (3 MB) | 2,013 ms | 1,033 ms | 2,189 ms |
| `h1` of 950,000 × U+FDFA | 13 ms | 1,261 ms | 1,335 ms (automatic) |
| 5,000 entities, two images each on IDN hosts (3 MB) | 461 ms | 471 ms | 637 ms |
| 5,000 entities with two short relative images, page answering from an address of 1,990 characters (139 KB) | 240 ms | 202 ms | 253 ms |
| sitemap: 500 addresses whose path is 1,970 × U+FDFA | | 1,368 ms | 1,409 ms |
| sitemap: 780 addresses on IDN hosts of 1,990 characters | | 469 ms | 490 ms |
| sitemap: 1,600 addresses ending in 220 × `%EF%B7%BA` | | 463 ms | 470 ms |
| sitemap: 130,000 shortest relative addresses, the sitemap answering from an address of 1,990 characters | | 108 ms | 418 ms |

(`evidence/hostile-branch.jsonl`, `evidence/hostile-base.jsonl`.) Through the real route, with a session and a database, the 98 KB page answers `200` with the cover set and held the process 1,767 ms meanwhile (`evidence/outcomes.jsonl`, "alt of 50,000 one-letter words").

Expected: as for every other document, the calling process is not kept from its other work for more than about 100 ms. Actual: as above. For the engineer, through the PM: give `alt`, entity `name` and `h1` a length the reader cuts at (a few hundred characters covers every use: they are only compared with the subject's words, and the stored alt is cut to 200), make `altNamesSubject` compare in place, and consider cutting what `skippedByName`/`ownSiteUrl` are asked to parse when the page's own address is long. The sitemap loop's turn every 5,000 addresses does not help here: 500 to 3,000 addresses do the damage and the work after the loop (`bySlug`) has no turn at all.

### D2. One reader per process, one document at a time: ordinary reads wait behind other requests' stalling documents (Medium; not a regression: on the base the same documents hold the whole process)
Against: the brief's "Time" paragraph and `docs/CONTRACTS.md` ("a path can run one document's 5 s past it"), and what a person is told.

- `npx tsx .factory/cheerio-users-reader/qa/queue.mjs` (`evidence/queue.jsonl`), one process, an ordinary cover action and an ordinary link check started 100 ms after n stalling link checks: n = 1 → 5.2 s and 5.0 s; n = 3 → 15.5 s and 15.4 s; n = 6 → the link check answers after 30.9 s and the cover action fails after 30.9 s with `SitePictureError('unreachable')`, "Radar couldn’t reach that address. Check it and try again.", for an ordinary page of an ordinary site: its 25 s budget ran out while its page waited to be read.
- Under `next start`, six re-checks of six stalling pages at once, then a re-check of an ordinary page: the ordinary one answered after 30.9 s; `/api/health` was never slower than 9.9 ms meanwhile (`evidence/web-next-start-run3.jsonl`, last row but one).
- `backlinks.recheck` has no rate limit, so the line can be made as long as one likes; the cover action has 30 an hour per business.
- In the worker at most four jobs run, so a read waits at most three documents (15 s).

Expected by the documents: a path runs at most one document's limit past its budget. Actual: it waits for every document in front of it, and the cover action can then blame the address. The event loop is free throughout, which is the point of the feature; this is about the two features that read, not about the web process.

### D3. Statements that do not match what I measured or read (Low)
- `docs/CONTRACTS.md`, the header of `realCover/index.ts` and the brief: "a path can run one document's 5 s past [its budget]". Only with nothing else being read in that process (D2). Alone, the longest I produced was 20.7 s for the automatic search (four sitemaps that each stall, budget 20 s; `evidence/longest.jsonl`).
- Header of `social/source.ts` ("the web process, or the worker for autopilot") and the brief's table ("web (`actions/social.ts`)"): `readUrl` is called only from `createPack`, which runs in the `social.generate` job and in the automatic pack, both in the worker. `actions/social.ts` enqueues the job. Harmless, but a pack's source is not a web-process read.
- Headers of `realCover/page.ts` and `pageReader.ts` ("each as written and bounded", "bounded for them as well"): numbers of things and lengths of addresses are bounded; the length of `alt`, `name`, `h1` and of a pack's `title` and `description` is not (D1; the last two are in the brief's out-of-scope list).

### D4. "Re-check" tells a person something that did not happen when the page could not be read (Low; the base says the same after an unreachable page, the unreadable page is a new way to get there)
`src/features/backlinks/Backlinks.tsx` shows "Re-checked. The link is live again." when the answer's status is `live`, else "Re-checked. Still missing — the partner has been notified." After a page the reader cannot read the status is kept, so a live link gets "live again" though nothing was looked at, and a lost link gets "the partner has been notified" though no notice is sent on that path (`verifyLink` returns before `sendLostNotice`). `evidence/outcomes.jsonl`, rows `backlinks.recheck`.

### D5. Gaps in the tests (Low)
- No test, old or new, has an `<img>` with both `data-src` and `data-lazy-src`: swapping the two in the reader passes all 1,006 tests of the affected files (`evidence/mutants-other-tests.jsonl`).
- Leaving over-long share addresses out after the cut to 200 instead of before it passes all tests too (only seen on a page with more than 200 share addresses, some of them over 2,000 characters).
- The timing tests are sensitive to a crowded machine: with my own probes running beside them (load average about 80) 13 tests of the affected folders failed, among them tests of pull request 59 that this branch does not touch (`pageReader.test.ts`, `pageReader.busy.test.ts`, `analysis/unreadable.test.ts`): the out-of-memory page was `timed_out` at the tests' shortened limit instead of `crashed`. Run alone, all 1,356 pass.

## Outcomes (AC5)

Through the route, the action or the job a person's click starts (`evidence/outcomes.jsonl`):

| Caller | Document | What the person gets | Also |
| --- | --- | --- | --- |
| Owner's action | page stalls; ends two readers; makes cheerio throw; answer over 8 MB | 422 `no_picture`: "Radar couldn’t find a picture it can use on that page. Try the address of the picture itself." after 5.2 s, 3.0 s, 0.5 s, 0.3 s | cover unchanged in the database; nothing else asked of the site; one warning `[real cover] … could not be read (timed_out)` |
| Owner's action | home page stalls while read for its share images | the same copy after 5.0 s | page and home page asked, the share image not |
| Owner's action | ordinary page, reader started where cheerio is not found | 500 `server`: "Radar couldn’t finish this. Try again." | reported: `article.useSitePicture: The page reader could not run: cheerio did not load: Cannot find module 'cheerio'`; with the reader back the same page sets the cover |
| Automatic search | candidate stalls | nothing found, `searched: true` | so the miss is remembered and the page is not read on every draft |
| Automatic search | sitemap stalls | nothing found, `searched: true` | |
| Automatic search | home page stalls, tied picture is the share image | nothing found, `searched: false` | the picture is not fetched |
| Automatic search | reader cannot run | nothing found, `searched: false` | one line, `[real cover] search failed The page reader could not run: …`; nothing is reported (the search's own catch, as the brief says) |
| Re-check (link `live`, `lost`, `removal`) | page stalls; ends two readers; makes cheerio throw | 200, status as it was (all nine) | `lastCheckedAt` set; reported `backlinks.linkcheck degraded: The document could not be read: timed_out` (or `crashed (SIGABRT)`, `failed (Maximum call stack size exceeded)`); toast per D4 |
| Weekly `verifyBusiness` after that | the same nine pages | all nine fetched and read again, statuses unchanged | 24 s for the nine |
| Re-check | the lost link's page now reads and carries the link | `live` | |
| Re-check | ordinary page, reader cannot run | status kept | reported `backlinks.linkcheck degraded: The page reader could not run: …`: the message names the reader, the class of report (degraded) is the document's |
| `social.generate` job | page stalls; ends two readers; makes cheerio throw; answer over 8 MB | job `failed` at once, shown: "Radar couldn’t read that page. Check the link and try again." | not retried |
| `social.generate` job | ordinary page, reader cannot run | job put back (`queued`), "Radar couldn’t finish this. Try again." | reported with "The page reader could not run" |

"Cannot run" was produced by starting the reader in a directory without `node_modules` (`process.cwd()` pointed at `/private/tmp` for that one read): a real child, a real failure to load cheerio. The reader finds cheerio from the working directory of the process that starts it; `railway.web.json` starts the web process with `npm start` from the repository root and the build is not a standalone one, so cheerio is there in production as it was under my `next start`.

## Behaviour differences from the base

Intended (in the brief, or following from its bounds):
1. A document the reader cannot read gives each caller's outcome above. On the base the same documents hold the process (64,000 nested `<div>`: 23 to 42 s in every HTML caller) or end it (the 173 KB font page).
2. Past 5,000 entities nothing of the page's structured data is seen. That is more than names and pictures: the entity that makes a page an article or a listing is lost too. `bound: 5,001 entities, the last an article` → `article: false` (base `true`); in the automatic search such a page then gives a picture where the base passed it over (`candidate: 5,001 entities, the last makes it an article`). The brief names the number, not this consequence.
3. Past 200 share images as written. Written, not resolved: 250 tags that are 125 addresses each written two ways keep 100 addresses (base 125). On a home page with 201 share images the 201st is not known, so a page's share image equal to it is taken as the page's own (`owner :: a share image the home page carries as its 201st`: the base says `no_picture`, the branch takes the picture).
4. A sitemap's nested `loc` elements past 3,145,728 characters. From both sides: nested text of exactly that many characters ending with the subject's page → the page is found; one character more → not found. The base cannot read these sitemaps at all (4,000 levels deep: `RangeError`, "search failed", `searched: false`), so nothing the base had is lost.
5. 39/40/41 `<img>`, addresses of 1,999/2,000/2,001 characters, two images of an entity: identical on both.
6. A pack's source that is a flat page of many elements is unreadable after 5 s where the base read it after a long stall: 2 MB of `<p>x</p>` (base 92 s), `<li>item</li>` (35 s), spans (10 s), links (11 s, the brief's own case), `<br>` (380 s). An ordinary 2 MB page of product cards is read in 0.3 s on both (`evidence/dense-*.jsonl`).
7. A 3 MB page of 600,000 `<img>` (the case named "400,000 <img>" in the evidence builds 600,000) or 786,000 `<br>` ends the reader by memory (cover: `no_picture`; link: check failed); the base reads them in 0.5 to 1.5 s. 393,000 `<p>x</p>` in 3 MB is read (reader 472 MB resident). Pull request 59 accepted the same cap at 250,000 elements for a crawled page.
8. A reader that cannot run while the home page is read throws (the base's catch-all said "could not be read").

Unintended: none found. Outside the bounds above, 0 differences in 290,787 compared values.

One thing the two share that a reader of this record may trip over: a picture address that is under 2,000 characters as written and over it once resolved against the page gives `left_site` ("That address redirects away from …") from `fetchOwn`. Same on the base; not this task.

## Worst numbers

| What | Value | Where |
| --- | --- | --- |
| Longest settle, one document | 5,231 ms (owner, home page of 64,000 nested divs) | `hostile-branch.jsonl` |
| Longest settle, one call alone | 20,688 ms: automatic search, four sitemaps that stall | `longest.jsonl` |
| Longest settle with other reads in front | 30.9 s behind six stalling documents (D2) | `queue.jsonl`, `web-next-start-run3.jsonl` |
| Slowest answer of the web server (`next start`) while a document was read | 3.9 ms (stalling, out of memory), 49 ms (3,000,000 control characters) | `web-next-start-run3.jsonl` |
| Longest event-loop delay, brief's shapes | owner 6.5 ms, owner home 17 ms, automatic 7.5 ms, automatic home 12 ms, sitemap 7.6 ms, pack source 4.9 ms, link check 6.2 ms | `hostile-branch.jsonl` |
| Longest event-loop delay, my documents, cost in reader or transfer | pack source 32 ms (2 MB of control characters), link check 51 ms (3,000,000 CJK characters, 9 MB), cover 57 ms (3 MB of control characters) | `hostile-branch.jsonl` |
| Longest event-loop delay, my documents, cost in the caller | owner and automatic: over 90 s (D1); sitemap 1,368 ms (D1); with a `robots.txt` of 2,000 rules and 20,000 candidate addresses 908 ms (the known robots cost; base 1,159 ms) | `hostile-branch.jsonl` |
| Largest answer | 7.98 MB (one alt of 1,330,000 control characters); 7.44 MB sitemap; 6.0 MB for a sitemap with both kinds of nested `loc` full; a link's answer is 50 bytes whatever the page | `answers.jsonl` |
| Caller's delay receiving the largest answers | 11 to 19 ms | `answers.jsonl` |
| Reader peak resident memory | 488 MB (font page), 484 MB (600,000 `<img>`), 403 MB (JSON-LD nested 1,400,000 deep, read) | `hostile-branch.jsonl` |
| Caller peak resident memory | 767 MB during D1's NFKD case; otherwise 190 to 366 MB (366 MB: a 40 MB page for a link check, of which 3,000,000 characters are read) | `hostile-branch.jsonl` |
| Caller's heap still held after the call | at most 31.5 MB (the 2.85 MB name or `h1` in the result), otherwise under 2 MB | `hostile-branch.jsonl` |

Hostile documents that are simply read, quickly, with the caller untouched: JSON-LD of 2.9 MB in one string, 50,000 blocks, arrays 1,400,000 deep, objects 400,000 deep, an image array of 300,000, `@graph` inside `@graph` 100,000 times; a `srcset` of 200,000 candidates; 60,000 `<source>`; 55,000 share tags; 100,000 links that match or nearly match; a "billion laughs" DOCTYPE (not expanded); CDATA of 3 MB. One address of 1,400,000 commas in a `srcset` stalls the reader (`,+$`): unreadable after 5.2 s, as designed.

## The engineer's tests

They test what they claim, with a real child process throughout and cheerio replaced in the test process by a function that throws, so a parse in the calling process would fail the file. `sameAsBefore.test.ts`: the record is the base's (regenerated, byte-identical); the fixtures are broad (455 cases over every signal the reads take); of 68 wrong statements I put into a scratch copy of the reader and the callers, it noticed 62, and a 63rd (og:description before description) once I applied it to the right statement. Of the other five, three are noticed by other files of the engineer's (`unreadable.test.ts`: the share bound taken before each-once, an unreadable home page read as having no share images; `pageReader.reads.test.ts`: a sitemap `loc` not trimmed, which the callers cannot see because `ownSiteUrl` trims), and two by none: D5 (`evidence/mutants.jsonl`, `evidence/mutants-other-tests.jsonl`, `evidence/mutants-other-tests-rerun.jsonl`; the first follow-up run was on a crowded machine and two of its rows carry timing failures beside the real one, so those two were run again). Its limit is the brief's: "same" is shown for ordinary documents, and the bounds are shown from the reader's side; what a caller does with a long text (D1) is nobody's test.

## Web process (`next start`)

My own scripts (`qa/web/seed.mjs`, `pages-server.mjs`, `drive.mjs`), the engineer's method (link re-checks against pages on `127.0.0.1`, because real covers refuse internal addresses and dev stubs are off under `NODE_ENV=production`). `evidence/web-next-start-run3.jsonl`:

| Re-check of the link on | Answer | Link's status | Slowest `/api/health` meanwhile (asked every 10 ms) | Reader, child of the web server |
| --- | --- | --- | --- | --- |
| a page that carries it | 0.27 s (first run) | lost → live | 5.5 ms | started, working directory the worktree |
| 64,000 nested divs | 5.02 s | live → live | 3.0 ms of 379 | 112 MB, ended at its limit |
| 173 KB of open fonts | 2.74 s | live → live | 3.9 ms of 204 | 437 MB, ended twice |
| 100,000 nested spans; deep header SVG (both read, neither carries the link) | 3.6 s; 1.5 s | live → lost in the first run (correct: the page does not carry it; the notice is log-only without a mail key), lost → lost after | 2.8 ms; 3.7 ms | reused |
| 1.5 MB blog index; 85,000 links; 100,000 matching links (6 MB page); each carrying it | 0.12 to 0.37 s | lost → live in the first run | 2.0 to 8.3 ms | reused, 379 MB after the 6 MB page |
| 3,000,000 control characters | 0.34 s | not found | 49 ms | reused |
| six stalling pages at once, then an ordinary one | 30.9 s for the ordinary one (D2); the six after 5, 10, 15, 21, 26, 31 s | all kept | 9.9 ms of 2,383 | |

No health request failed in any run; the web server had the same pid at the end (27774), 123 to 372 MB resident.

One mistake of my own here, corrected: in runs 1 and 2 the driver looked for the reader with a synchronous `ps` every 300 ms, which held the driver itself, and its health timings read 64 to 116 ms during every long read. Run 3 looks without holding the driver; those are the figures above. Runs 1 and 2 are kept in `evidence/` for the statuses (they are where the links changed from lost to live), not for the timings.

## Browser (`next dev`, `RADAR_DEV_STUBS=1`, throwaway database, built-in browser)

As an ordinary person, nothing seeded: sign-up form → confirmation link (from the dev outbox) → password → onboarding with the stub domain `harbourstays.test` (analysis: 19 pages, logo, colours, so site analysis works end to end on the branch) → dashboard → calendar → opened a proposed article, retitled it "Living at Harbour House: what to expect", approved, "Draft now" → article → Media tab.

1. The draft already carried "Picture from your site. Radar found this picture of Harbour House on your site and used it as the cover. Source: harbourstays.test/places/harbour-house": the automatic search, in the worker, through the reader (`browser/1-…jpg`).
2. "Use a picture from your site", `https://harbourstays.test/places/harbour-house-annex`, **Use this picture**: the field emptied, the cover changed to the Annex's picture, the panel says "This cover is a picture from your site. Source: harbourstays.test/places/harbour-house-annex" (`browser/2-…jpg`); database: `by: owner`, that page, `/media/harbour-house-annex.png`. A reader (`node --max-old-space-size=384 …`, pid 42295) was then a child of the dev server (pid 38769), working directory the worktree (`browser/reader-in-dev-server.txt`).
3. `https://harbourstays.test/places/mill-lane-studios` (no usable picture): the address stays in the field and under it, as a status, "Radar couldn’t find a picture it can use on that page. Try the address of the picture itself."; the cover is unchanged (`browser/3-…jpg`). The route answered 422.
4. `/places/harbour-house` typed and sent with the Enter key: cover set; after a reload of the page the cover and its source line are still Harbour House (`browser/4-…jpg`).

Not done in the browser: an unreadable page (the stub site has none, and under `next start` the action cannot reach a local page); that copy is shown at the route in "Outcomes". Mobile widths were not checked: no client file changed.

## Regression runs

| Command | Branch `d421af8e` | Base `ead40f9b` |
| --- | --- | --- |
| `npm run typecheck`; `npx tsc --noEmit --incremental false` (my `.mjs` files present) | 0 errors; 0 errors | |
| `npm run build` | exit 0 | |
| `npx vitest run src/server/services/analysis src/server/services/realCover src/server/services/backlinks src/server/services/social src/server/services/sameAsBefore.test.ts` (no database) | 24 files: 22 passed, 2 skipped; 1,356 tests passed, 36 skipped. (A first run beside my own probes, load average about 80: 13 timing tests failed, see D5.) | |
| Full suite, no database (`npx vitest run`) | 222 files: 2 failed (`ai/openrouter.qa.test.ts` parity snapshot; `actions/realCover.db.test.ts` in `afterAll`), 167 passed, 53 skipped; 1 test failed, 4,039 passed, 646 skipped | 217 files: the same 2 failed, 162 passed, 53 skipped; 1 failed, 3,456 passed, 646 skipped |
| Full suite, one shared database each | 222 files: 6 failed; 6 tests failed, 4,619 passed, 75 skipped. Failed: `openrouter.qa` (known), `idle.cadence.db`, `idle.db`, `lifecycle/dispatch`, `lifecycle/education` (2 tests), `lifecycle/guides` | 217 files: 5 failed; 6 tests failed, 4,036 passed, 75 skipped. Failed: `openrouter.qa`, `idle.cadence.db`, `idle.db`, `lifecycle/autopilotIntro`, `lifecycle/dispatch` (2 tests) |
| The five shared-database files that failed on the branch, each alone | 24, 9, 14, 27 and 15 tests: all passed | |
| `DATABASE_URL=… STORAGE_DIR=<relative> npx vitest run --config .factory/cheerio-users-reader/qa/vitest.qa.config.mjs` | 15 passed | |

The five more files and 583 more tests on the branch are the engineer's new test files (`pageReader.reads`, `linkcheck`, `realCover/unreadable`, `sameAsBefore`, `social/source`). Every failure on the branch is in the set the PM named as known on the base (the parity snapshot, the `afterAll` without a database, and a varying handful of lifecycle and idle files on a shared database, on a machine at load average 75 to 150 during these runs); none is in `analysis`, `realCover`, `backlinks` or `social`. The full runs were taken once each.

## What I ran, and what I could not

Ran: `hostile.mjs` (209 cases on the branch, 49 on the base), `same.mjs` in both modes on both checkouts, `outcomes.qa.test.mjs` (route level, database), `queue.mjs`, `longest.mjs`, `answers.mjs`, `dense.mjs` on both, `mutate.mjs` (68 mutants, then 6 against all affected tests), the record regenerated on the base, `npm run build`, `next start` with `web/drive.mjs`, `next dev` with the browser, type check, affected folders, the full suite.

Could not, or did not: the owner's action against a hostile page inside `next start` or in the browser (no way to serve one that passes the public-address guard; shown through the same function and through the route instead); a pack's source inside the web process (it does not run there); alerts with a mail key (reports are read from the log line).

Another mistake of my own, corrected (the first is under "Web process"): my first route-level run gave `STORAGE_DIR` as an absolute path, which the storage code joins to the working directory, so ten cover files landed in a `private/` folder inside the worktree. Removed; the config's header now says to give a relative path.

## Noticed outside this task (list only)

- `checkLink` reads the whole response (`await r.text()`) before cutting it to 3,000,000 characters: a 40 MB page put the caller at 366 MB resident. With the brief's out-of-scope note on that fetch.
- A pack's `title` and `description` reach the prompt at any length (1.9 MB description → 1.9 M characters of brief). In the brief's out-of-scope list.
- `robots.txt` rules × candidate addresses in `findSubjectPicture`: 2,000 rules and 20,000 matching sitemap addresses held the worker 908 ms. Known, numbers only.
- `backlinks.recheck` has no rate limit.
- A page over 2,000,000 bytes as a pack's source is "couldn’t read that page" (the request is destroyed at the cap); the same on the base.
- A resolved picture address over 2,000 characters is reported as `left_site`.
