# QA: bounded-crawl (T2)

Revision tested: `3f167e31` on `kenny-dev/bounded-crawl` (source and tests as at `b7f57bd5`), against the base `6f455787`. Worktree `.claude/worktrees/inspiring-khorana-e9df68`. macOS arm64, Node 22.18, robots-parser 3.0.1. No UI in this change, so no browser work. Nothing reached the network: every site is a function behind a stubbed `fetch`, the page reader is the real one.

## Verdict

**Ship.** AC1 to AC8 hold as written, on checks I built from the brief and not from the engineer's tests. No defect blocks shipping. One finding should be fixed or accepted knowingly (D1), and there are three small gaps in the tests (D2) and some wording in the records that is not accurate (D3).

## Key numbers

| | Base `6f455787` | Change `3f167e31` |
| --- | --- | --- |
| Longest a 10 ms timer in the crawling process was late, the four AC2 sites (three runs each) | 14.0 s and 11.9 s on the two I ran | 2.2 to 16.8 ms |
| The same, over 43 hostile shapes | (12.1 s on the one I ran) | **88.8 ms** worst (one run of four of that shape; the others 59 to 70 ms). Criterion: 100 ms |
| An ordinary large site (300 rules, sitemap of 75,000, home page of 4,000 links) | 502 ms | 7 to 9 ms |
| AC2 sites, time to settle | (b) 14.3 s (c) 13.9 s, with 75,003 requests | (a) 15.6 s (b) 7.8 s (c) 0.6 s (d) 0.7 s. Bound: 25 s |
| Longest crawl made of reads alone | | **75.5 s** (D1). 60.6 and 61.9 s for the shapes that only use counted reader time |
| Requests in the loop, most | 75,000 and 79,000 on the two I ran | **400** |
| `fetchUrl` calls in all, most | | **416** |
| Raw fetches in all, redirect hops included, most | | **2,496** (416 × 6), with as many DNS lookups |
| Ordinary sites, difference from the base | | none in 33 of 36 sites; the other 3 differ only by the cap of 400 (intended) |

## What I ran

All probes are in `.factory/bounded-crawl/qa/`, evidence in `.factory/bounded-crawl/qa/evidence/`. Run from the worktree root.

| Command | What it is | Evidence |
| --- | --- | --- |
| `npx vitest run src/server/services/analysis` | twice, at 15:06 and 16:05 | 8 files, 384 tests passed both times (75 s) |
| `npm run typecheck` | | passes |
| `node .factory/bounded-crawl/qa/run.mjs .factory/bounded-crawl/qa/hold.mjs 150 [filter]` | 43 attempts to hold the process or run long, each in its own process with a 150 s limit | `hold.jsonl`, repeats in `hold-repeat.jsonl`, four of them on the base in `hold-base.jsonl` |
| `node --import tsx .factory/bounded-crawl/qa/flood.mjs` | 19 attempts to pass the request caps | `flood.jsonl` |
| `node --import tsx .factory/bounded-crawl/qa/same.mjs <out.json>` in each checkout, then `node .factory/bounded-crawl/qa/same-compare.mjs <base.json> <change.json>` | 36 sites of my own through `crawlSite` on the base and on the change, compared exactly | `same.jsonl` (digests and counts; the full outputs, 4 MB each, were in a scratch directory and are not kept) |
| `node --import tsx .factory/bounded-crawl/qa/stubs.mjs` in each checkout | dev-stub mode, 8 stub domains | `stubs.jsonl` |
| `node --import tsx .factory/bounded-crawl/qa/robots.mjs` | `readRobots` against `robots-parser` in this process | `robots.jsonl` |
| `node --import tsx .factory/bounded-crawl/qa/ac1.mjs` in each checkout | is robots-parser ever loaded in the crawling process | `ac1.jsonl` |
| `node .factory/bounded-crawl/qa/run.mjs .factory/bounded-crawl/qa/fail.mjs 200` | reader killed or frozen during a robots read; ordinary crawl beside hostile ones | `fail.jsonl` |
| `node .factory/bounded-crawl/qa/parse.mjs "<case>"` | what parsing alone costs, the library by itself | `parse.jsonl` |
| `node .factory/bounded-crawl/qa/mutate.mjs <scratch checkout of 3f167e31>` | 30 one-line changes to `crawl.ts` or `pageReader.ts`, each made in a scratch checkout and restored, with the tests run on it | `mutations.jsonl` |

The base was a `git worktree` of `6f455787` in the session's scratch directory, with `node_modules` copied from this worktree (the lockfile is identical between the two revisions) instead of `npm ci`. It and the mutation checkout are removed. `git status` here shows only `qa/`, `qa.md` and `brief.md`; see "Notes" for the last.

Load: the main run of `hold.mjs` was taken with a one-minute load average of 4 to 7. Another session was running its own hostile probes on this machine from about 15:45, and my mutation run raised the load to 20 and over; the rows taken after that carry their load average (one-minute 4 to 10). Every row records it.

## Results by acceptance criterion

**AC1, passed.** `crawl.ts` has no import of robots-parser and no call into it. At run time, after a crawl of a site with a robots.txt, the crawling process had loaded 0 files of robots-parser (the base: 2), and 2 robots reads went to the reader.

**AC2, passed.** The four listed sites, three runs each: timer at most 16.8 ms late, settled in 15.6 s, 7.8 s, 0.6 s and 0.7 s. (b) is one failed batch of 200 and then 40 addresses answered in 2.5 s and fetched, as the brief now says. Other shapes are under D1 and "What a hostile site can still cost".

**AC3, passed.** In 19 attempts the loop never asked for more than 400 addresses and a crawl never made more than 416 `fetchUrl` calls: dead links, non-HTML answers, network failures, redirects that end in a 404, redirects without end, redirects off the site at once and after four hops, redirects to a page already read, a crawl delay, pages that cannot be read (the crawl stops after 3, at 4 requests), a mix, robots.txt forbidding all but one address in 100 and in 200, and a first batch of three (the last batch is cut to one: exactly 400). 416 was reached exactly (3 home tries, robots.txt, 12 sitemaps, 400 addresses), and with every one of those behind five redirects it was 2,496 raw fetches. 400 requests went to another host when every address redirects off the site. With a crawl delay the cap holds too.

**AC4, passed.** `sameAsMain.test.ts` and `devsite.test.ts` pass; the record, the fixtures, both test files, `devsite.ts` and `crawl.test.ts` are byte-identical to the base (`git diff --quiet`). My own 36 sites: 33 give exactly the same raw requests in the same order (address, accept header, agent, how many were in flight), the same result in every field of every page, the same `onPage` progress and no warning. They cover a group for RadarBot beside one for everyone, wildcards, `$`, Allow inside Disallow, Allow and Disallow of equal length, an escape, a sitemap index with nested index and a missing sitemap, 17 `Sitemap:` lines, links to the other host form, redirects, 404s, non-HTML, failures, forbidden links scattered through lists of 3,000 to 3,800, crawl delays written six ways (one of them 7, so five seconds between pages), a home address that redirects to the www. host and a path, an http-only site, a robots.txt that is missing, a 500, unreachable, HTML, empty, binary, with a BOM, redirected. The 3 that differ are the three sites built to ask for more than 400 addresses: the change's requests and pages are a prefix of the base's, plus the one warning. Dev-stub mode: 8 stub domains identical to the base, no fetch.

**AC5, passed.** Covered by the engineer's tests (which the mutations show to be held, see below) and by `fail.jsonl`:
- reader killed once during the first robots read, or during a batch check (SIGKILL and SIGTERM): the read is given to a new reader and the crawl's result is identical to an undisturbed one;
- killed twice during the same batch check: that batch is dropped (its three allowed pages are not fetched), one warning, the crawl goes on with the rest;
- killed twice, or frozen, during the first robots read: `CrawlError('blocked')` after 0.3 s and 7.0 s. The job turns that into a permanent failure with the same copy as an unreachable site. This is the brief's rule applied to a reader that was ended from outside twice, not to the site; I note it, it is not a defect against the brief;
- a robots.txt whose parse runs the reader out of memory (3,000 `User-agent` lines and 60,000 rules, 1 MB): `blocked` after 5.3 s, two readers ended, timer 3.7 ms late.

**AC6, passed.** 75,000 allowed addresses: 400 checked in two reads. The cap of 50,000 was hit exactly in every shape that reaches it, including one where batches smaller than 200 come first (the last batch was cut to 29).

**AC7.** Typecheck passes. The analysis folder passes. The full suite was left to the PM, as asked.

**AC8, passed with the inaccuracies listed under D3.**

**Robots semantics, passed.** 2,084 reads compared with `robots-parser` in this process, 0 differences: 50 awkward files × 11 agent names × 52 addresses (other host, port, scheme, user info, upper-case host, percent-encoding in both cases, unicode, empty and broken addresses), 7 addresses for robots.txt itself, 1,500 generated files of 60 addresses each (17,741 forbidden answers among them), and six large texts (2 MB of control characters, of nulls, of bytes that are not UTF-8, of quotes; line separators; an emoji). Across the 27 of my 36 sites that have rules, no address that robots.txt forbids RadarBot was asked for as a page, on the base or the change. After a failed batch nothing of that batch is fetched; after the cap on checks nothing more is fetched; a closed home page ends the crawl before any page is read.

Unchanged from the base, and worth knowing: an address on the site's other host form (www. against bare) is fetched without that host's own robots.txt ever being asked (site `onlywww.example`: three pages on the bare host were fetched although its robots.txt says `Disallow: /`); sitemaps and redirect targets are not put to robots.txt.

## What a hostile site can still cost

Measured, bounded, and inside the criteria except where D1 says otherwise:
- Checks that are slow but answer: a crawl goes on checking until its 60 s of reader time are used. 61.9 s (one rule of two million wildcards), 60.6 s (200 agents × 10,000 rules).
- An ordinary crawl that shares the reader with such a crawl gets all its pages, identical to a crawl alone, and waits: 0.2 s alone, 15.4 s beside a crawl whose three checks fail, **60.7 s** beside one that uses its whole 60 s, 46.5 s beside three hostile crawls that ran out of addresses first. One turn of the reader for each read of the hostile crawl. That is the shared reader of pull request 59, now also used for robots reads; the bound is the hostile crawl's own.
- `Crawl-delay` of 5 or more: five seconds between requests, so the 400 addresses of a site of dead links take 33 minutes (6 dead links: 30.2 s). The brief puts time by the clock out of scope.

## Defects

### D1. The robots.txt text is written out again for every batch: up to 88 ms of the calling thread each time, 345 times in a crawl, and time the crawl is not charged for. Should fix, or accept knowingly.
- Criterion: the task's "never more than 100 ms" for any shape (met, with 11 ms to spare on this machine), and the general bound "a crawl's reads share 60 s of reader time plus one document's limit" (not met by the clock).
- Reproduce (revision `3f167e31`):
  1. `node .factory/bounded-crawl/qa/run.mjs .factory/bounded-crawl/qa/hold.mjs 150 "control characters, two-byte"`: a 2 MB robots.txt of control characters with one character outside Latin-1, forbidding a sitemap of 75,000 addresses.
  2. `… 150 "the most reads"`: the same text, 92 chained pages that bring four addresses each, then pages of 15,000 forbidden links.
  3. `… 150 "counted and uncounted"`: the same text with 100 `User-agent` lines and 10,000 rules in front.
- Expected: no stretch over 100 ms; reads of one crawl over within 65 s; the reader's time charged to the crawl that used it.
- Actual:
  1. each write of the 12 MB message held the thread up to 87.7 ms; the timer was 88.8 ms late in one run and 59.4, 62.8 and 70.0 ms in three more (one-byte text: 51 to 57 ms, which is the engineer's 55 ms). The crawl used 12.4 to 12.8 s of the calling thread in 20 s (62 %).
  2. 345 robots reads in one crawl (the engineer's figure was 250): 16.7 s of the calling thread in 27.2 s (61 %). The reader was occupied for 27.1 s and the crawl was charged 0.9 s of its 60 s, because the reader's clock starts after the message has arrived and been parsed.
  3. the crawl took **75.5 s**, 57.9 s of it counted.
- Why it matters: the worker's one thread is shared by four jobs, and this is one site taking three fifths of it for half a minute in slices just under the limit. On a slower processor than this laptop the slices are likely over 100 ms; I could not measure that. It is bounded in every case (by the cap on checks), and the four AC2 sites are nowhere near it.
- The brief's "Decided during implementation" already names the cause (the text sent and parsed with each batch) and a remedy (the reader keeping the rules between batches). It gives 55 ms and 250 batches; the figures above are what I found beyond that.
- Evidence: `hold.jsonl` (the three cases, and "control characters 2 MB one line"), `hold-repeat.jsonl`.

### D2. Three limits are not held by any test. Low.
`mutations.jsonl`: 25 of 30 mutations fail at least one test. Five survive. Two of them change nothing a test could see (`asked <= MAX_REQUESTS`: the next batch is then of size 0 and the loop ends the same way; the crawl's own `Math.min(delay, 5)`: the reader has already capped it). Three are real:
- the cut of the last batch of requests (`Math.min(…, MAX_REQUESTS - asked)` replaced by a batch that is always four): no test has a batch shorter than four before the cap, so 400 is always reached exactly. With such a batch the loop would ask for up to 403. The code is right (`flood.jsonl`, "a first batch of three": exactly 400); nothing holds it.
- the cut of the last batch of checks: the same, for 50,000. The code is right (`hold.jsonl`, "the most reads": the last batch is 29).
- the first robots read's time counting towards the crawl's 60 s (the engineer's note says it does; removing it fails nothing).

Caught, among others: checking everything at once or 1,000 at a time or more eagerly, no cap on requests, no cap on checks, the `=== false` dropped, a failed batch fetched anyway, either change of order, positions off by one, an unreadable robots.txt taken as none, a forbidden home page crawled, fetching after the crawl has stopped reading, a check's time or failure not counted, the delay or the sitemaps ignored, the wrong agent, an error status used, a site without robots.txt sent to the reader, the reader's delay or sitemap bounds removed.

The adjustments to `unreadable.test.ts` are justified and weaken nothing: the "cannot be started" case now fails at robots.txt because that is the first read, and the old home-page case is kept beside it on a site without robots.txt; the two-crawls case still asserts the same 14 pages and now asserts exactly one warning (the cap, for its 4,000 missing posts) where it asserted none; counting a robots read as no time applies only to the two tests that pretend every document's time, and `bounded.test.ts` holds that a check's time counts.

### D3. Wording that is not what happens. Low.
- `brief.md`, "Parsing is not the cost: 2 MB of any shape parses in 40 to 150 ms", and "(none measured)" for a robots.txt that cannot be read at first. robots-parser keeps every rule once for each agent of its group, so many `User-agent` lines followed by many rules cost agents × rules: 182 KB (1,000 agents, 10,000 rules) takes 2.6 s and 916 MB; 1 MB (3,000 and 60,000) runs a process with a 1.5 GB heap out of memory after 13 s (`parse.jsonl`). The change deals with it (blocked after 5.3 s); the base would have lost its worker to it, which is a stronger case for the change than the brief makes.
- `DIVERGENCES.md` O11, "416 requests in all": 416 addresses. With redirects it is up to 2,496 requests, as the header of `crawl.ts` says ("each following at most five redirects").
- `pageReader.ts` header, "38 ms for 2 MB of control characters": 44 to 55 ms here, and 49 to 88 ms when the text also holds a character outside Latin-1.
- `pageReader.ts` header, "every use of a site's robots.txt runs in one child process": true of the analysis crawl. `src/server/services/realCover/index.ts` still parses a site's robots.txt with robots-parser in the calling process (see below).
- `crawl.ts` header, "one crawl costs the reader at most that plus one document's limit": by the reader's clock. By the wall clock, see D1.

## Outside this change, for the PM's judgment
`realCover/index.ts` (`findSubjectPicture`) parses the business's robots.txt in process, capped at 500 KB. A file of that size with 15,000 `User-agent` lines and 15,000 rules ran a process with a 1.5 GB heap out of memory after 21 s without finishing the parse (`parse.jsonl`, the library alone). I did not run it through `findSubjectPicture`. It is on the base and not touched by this change.

## Not verified
- Linux, the production processor, a real network, the worker with four real jobs, the database. The reader's watchdog signal is recorded in its own header as not yet run on Linux.
- The full repository suite (left to the PM).
- Five redirect hops that all go to other hosts (up to 2,000 requests to third parties per crawl): reasoned from the code, measured only for one hop (400) and for four hops on the site and then one off it (400).
- The real-cover search end to end.
- Passing checks show the cases I built; they do not prove every shape of robots.txt or site.

## Notes
- `brief.md` was changed in the working tree at 15:05, as I began (a "Decided during implementation" section and a note on AC3). Not by me; I read it in that state. It is uncommitted.
- A first run of the four AC2 cases, before the harness was final, showed 21.5 ms for (c); I did not keep its rows. The kept runs are the three above.
