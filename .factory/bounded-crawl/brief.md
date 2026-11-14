# Brief: a site cannot hold the worker or flood requests through robots.txt or dead links

## Problem
`crawlSite` (`src/server/services/analysis/crawl.ts`) runs in the worker process, which runs four jobs on one JavaScript thread. Two things in it are controlled by the site and have no bound:

1. Every link and sitemap address the crawl discovers is checked against the site's robots.txt on the worker's thread (`robots.isAllowed` from `robots-parser`, called in `push`). The cost is rules × addresses, and for wildcard rules also rule length × address length.
2. Only pages that are read count towards the 100-page limit. An address that fails (404, a network error, not HTML, a redirect off the site) costs a request and counts for nothing, so a site of dead links is asked for every one of them.

Both were measured and left out of pull request 59 (`.factory/bounded-page-parse/brief.md`, "Out of scope").

## Measured on `c14e3459` (`kenny-dev/bounded-page-parse`; macOS arm64, Node 22.18, robots-parser 3.0.1)
Each row ran in its own process with a 120 s limit (`probe/run.mjs`). Rows: `probe/evidence/`.

### The library alone (`probe/robots-direct.mjs`)
| robots.txt | Address | One check |
| --- | --- | --- |
| 300 plain rules, 13 KB | 46 characters | 0.02 to 0.04 ms |
| 10,000 plain rules, 438 KB | 46 characters | 0.4 ms |
| 45,000 plain rules, 2 MB | 46 characters | 1.8 ms |
| 120,000 short rules, 1.9 MB | 2,000 characters | 114 ms |
| 300 rules with one `*` each, 7 KB | 2,000 characters | 3.8 ms |
| 300 rules with 17 `*` each, 14 KB | 2,000 characters | 58 to 67 ms |
| 7 rules of 1,000 `*` each, 14 KB | 2,000 characters | 63 ms |
| 1,000 rules of 1,000 `*` each, 2 MB | 2,000 characters | **8.7 s** |

Parsing the shapes above is not the cost: 2 MB of them parses in 40 to 150 ms. (QA found a shape whose parse is the cost: see "Decided after QA".)

Why: `matches()` allocates an array as long as the address for every rule, and for a rule with wildcards walks the address once per character of the rule. So one check costs up to (characters of rules) × (characters of address), and the page reader lets an address be 2,048 characters.

**One check of one address can hold the thread for 8.7 s.** No cap on the number of checks bounds that, and no cap on the number of rules does either unless it is below seven.

### Through `crawlSite` (`probe/robots-crawl.mjs`; "late" is the longest a 10 ms timer in the crawling process was late)
| robots.txt | Addresses to check | Timer late |
| --- | --- | --- |
| 300 plain rules | home page of 4,000 links | 54 ms |
| 300 plain rules | sitemap of 25,000 product addresses | 284 ms |
| 300 plain rules | sitemap of 75,000 | **449 ms** (an ordinary large site) |
| 1,000 plain rules | sitemap of 75,000 | 1.4 s |
| 10,000 plain rules | home page of 8,000 links | 3.0 s |
| 10,000 plain rules | sitemap of 75,000 | 12.0 s |
| 45,000 plain rules, 2 MB | home page of 20,000 links | 13.0 s |
| 300 rules with 17 `*`, 14 KB | home page of 240 long links | 14.1 s |
| 7 rules of 1,000 `*`, 14 KB | home page of 240 long links | 14.5 s |
| 1,000 rules of 1,000 `*`, 2 MB | home page of 3 long links | 25.5 s |
| 1,000 rules of 1,000 `*`, 2 MB | sitemap of 950 long addresses | **never came back**: killed at the 120 s limit, and the process's own 115 s timer had not fired (950 checks at 8.7 s is over two hours) |

### Dead links (`probe/dead-links.mjs`, no robots.txt)
| Site | Requests |
| --- | --- |
| home page of 4,000 dead links | 4,003 |
| home page of 20,000 dead links | 20,003 |
| sitemap of 75,000 dead addresses | 75,003 |
| home page of 8,000 dead links and a sitemap of 75,000 | 82,957 |
| 98 pages that are there, each linking to 20,000 addresses that are not | 260,963 after 115 s and still going (1.96 million to ask for) |
| home page of 4,000 dead links, `Crawl-delay: 1` | 118 after 115 s and still going (over an hour to finish; at the 5 s the delay is capped at, five and a half hours) |

The thread is not held (the timer was 1 to 49 ms late); the cost is the requests, and that nothing ends the crawl. The job that started it times out after 15 minutes and the crawl goes on behind it.

## Decision

### Robots: checked in the page reader, and only for addresses about to be fetched
- **Off the thread.** The robots.txt text is never parsed in the worker. The page reader (the child process of pull request 59) gets a fourth kind of read, `robots`: the text, the addresses to check, Radar's agent name. It answers which of them are not allowed, the sitemaps the file names, and the crawl delay. It has the reader's limits: 5 s per read by the reader's clock, the heap cap, a bounded answer. A read that fails counts against the crawl exactly as an unreadable page does (three and the crawl stops reading; all reads share the crawl's 60 s of reader time).
- **Lazily, in batches.** An address is checked when the crawl is about to fetch it, not when it is found. Found addresses wait unchecked, in the order found; when the crawl needs its next four (or one, with a crawl delay) and has fewer checked ones than that, it sends the next 200 waiting addresses to the reader. Checked-and-allowed addresses are fetched in the order they were found, which is the order the eager check gave.
- **A cap.** A crawl has at most 50,000 addresses checked. After that it stops, with the pages it has.

Why this and not the alternatives the task named:
- *A cap on checks alone, still on the thread*: one check can cost 8.7 s. Bounds nothing.
- *A cap on rules or on robots.txt size*: seven rules in 14 KB already cost 63 ms a check, and an ordinary site has a few hundred rules. No cap is both safe and harmless. A cost model of the library's matcher (rule characters × address characters) would work until the library changes.
- *Off the thread but still every address when found*: safe, but an ordinary site of 300 rules and a 75,000-address sitemap would take 1.5 to 3 s of the one reader every analysis shares, to check 75,000 addresses of which the crawl fetches a hundred or so. Close enough to the 5 s limit that a crowded machine would lose the site its sitemap.
- *Lazy alone, on the thread*: ordinary sites become cheap, hostile ones are unchanged.

So both parts are needed: off the thread is what bounds a hostile site, lazy is what keeps an ordinary one cheap.

Spike (scratchpad, not kept; a child process with `robots-parser` over IPC): 200 addresses against 300 rules took 3 ms there and back, against 1,000 rules 7 ms, against 2 MB of 45,000 rules 320 ms; the caller's 5 ms timer was 1 to 7 ms late.

### Dead links: at most 400 addresses asked for per crawl
The crawl loop stops after it has asked for 400 addresses, whatever became of them, and returns the pages it has. 400 is four requests for each page of the 100-page limit: a site three quarters of whose addresses fail still gets its 100 pages. The fixture sites of `sameAsMain.test.ts` ask for at most 119.

With the fixed requests before the loop (up to three tries for the home page, robots.txt, up to twelve sitemaps) a crawl makes at most 416 fetches, each following at most five redirects.

## What an ordinary large site still gets
Everything it gets today, in the same order. A robots.txt of a few hundred rules, a sitemap of tens of thousands of addresses and a shop home page of a few thousand links: the same pages, read in the same order, from the same requests. What changes for it:
- its addresses are checked 200 at a time as the crawl reaches them (3 ms each time for 300 rules), a few hundred in all instead of every one, and the worker's thread is not held for the 0.45 s it is held today;
- it would be cut short only if more than 300 of the first 400 addresses the crawl asks for are not pages, or if 50,000 addresses are checked before its hundredth page is found. 50,000 is the most one sitemap file may list by the sitemap protocol.

What a hostile site gets: its home page, and whatever it allowed to be read before three reads failed. A robots.txt that cannot be read at all in 5 s (QA measured one: many `User-agent` lines over many rules, see "Decided after QA") is treated as forbidding the crawl: `CrawlError('blocked')`.

## Design
`pageReader.ts`
- `READER_CODE` requires `robots-parser` beside cheerio (either failing to load is "the reader cannot run", the plain `Error`).
- New read `readRobots(text, url, agent, addresses, o?)` → `RobotsRead { disallowed: number[]; sitemaps: string[]; delay: number }`.
  - `disallowed`: positions in `addresses` for which `isAllowed(address, agent) === false`. (`undefined`, an address on another host or port, stays allowed, as today.)
  - `sitemaps`: `getSitemaps()`, each once, in order, at most `MAX_CHILD_SITEMAPS`, none longer than `MAX_ADDRESS_CHARS`.
  - `delay`: `Math.min(getCrawlDelay(agent) || 0, 5)`. Capped in the reader because JSON cannot carry `Infinity`; the crawl already waits `min(delay, 5)` seconds.
- The file header and the note on what the calling process still does per address are brought up to date.

`crawl.ts`
- No `robots-parser` import.
- After robots.txt is fetched (status under 400, as today): one `readRobots(text, robotsUrl, uaToken(), [origin + '/'])`. `PageUnreadable` → `CrawlError('blocked')`. The home address disallowed → `CrawlError('blocked')`, as today. It gives the sitemaps and the delay.
- No robots.txt (fetch failed or 400 and over): nothing is checked and the reader is not asked, as today.
- `push` only records an address not seen before. A helper gives the next `n` addresses to fetch: while it holds fewer than `n` checked ones, there are unchecked ones, the crawl has not given up and fewer than `MAX_ROBOTS_CHECKS` have been checked, it sends the next `ROBOTS_BATCH` (200) to `readRobots` through `readable(…)` and `timed(reading)`, and keeps those not disallowed. A failed read drops that batch.
- The loop: `while (pages.length < MAX_PAGES && !gaveUp(reading) && asked < MAX_REQUESTS)`; the batch is `min(delay ? 1 : 4, MAX_REQUESTS - asked)` addresses; an empty batch ends it. One `console.warn` when the request cap or the check cap is what stopped the crawl, like the one for reader time.
- Exported for tests: `MAX_REQUESTS = 400`, `MAX_ROBOTS_CHECKS = 50_000`.

Order is the same as before by construction: checked addresses followed by unchecked ones, filtered by robots, is the old queue at every moment; a batch is its first four.

## Acceptance criteria
- AC1. `crawl.ts` does not import `robots-parser`; no robots.txt text is parsed and no address is matched against robots rules in the calling process.
- AC2. Hostile robots.txt, through `crawlSite` with the real reader and default limits: for (a) 2 MB of 1,000 wildcard rules with a home page of long links and a sitemap of long addresses, (b) 14 KB of 7 such rules with 240 long links, (c) 10,000 plain rules with a sitemap of 75,000 addresses, (d) 45,000 plain rules with a home page of 20,000 links, the crawl settles within 25 s (three reads at their 5 s limit, plus the rest) and a 10 ms timer in the calling process is never more than 100 ms late (QA's probes; the suite's own check allows 500 ms as in pull request 59).
- AC3. Dead links: a home page of 20,000 dead links with a sitemap of 75,000 dead addresses, and 99 live pages of 20,000 dead links each, make at most 416 fetches in all and at most `MAX_REQUESTS` in the loop; the crawl returns the pages it read. Holds with a crawl delay too. (The second site is built with 98 live pages: see "Decided during implementation".)
- AC4. Same crawl for ordinary sites: `sameAsMain.test.ts` passes against the stored record without the record being changed; `devsite.test.ts` passes unchanged. Plus one test that an ordinary large site (300 rules of which some forbid linked addresses, a sitemap of 25,000 addresses, a home page of 4,000 links) is asked for exactly the addresses, in the order, that the same site gives when its links are filtered by `robots-parser` directly in the test.
- AC5. Outcomes, each with a test through `crawlSite`: robots.txt unreadable on the first read → `CrawlError('blocked')`; a batch whose check fails is not fetched, counts as one unreadable document, and three end the crawl with the pages it has; the reader unable to run → the plain `Error` propagates; no robots.txt → the reader is not asked about robots.
- AC6. Lazy: a crawl of a site with a 75,000-address sitemap, all allowed, has at most 600 addresses checked (the 400 it may ask for, rounded up to whole batches).
- AC7. `npm run typecheck` passes. Full suite: no failure that is not on the base (`openrouter.qa.test.ts` parity snapshot is known; the shared-database files are flaky and are rerun alone).
- AC8. `DIVERGENCES.md` O11 and the headers of `crawl.ts` and `pageReader.ts` say what now happens.

## Decided during implementation (T1, `e71fa27c`…`23cc287f`)
- AC2's 25 s is the bound for its four listed sites, not for every robots.txt. The text is sent to the reader and parsed again with each batch of 200, so a 2 MB robots.txt that forbids a whole 75,000-address sitemap keeps a crawl checking for 16 to 47 s (250 batches) until the cap on checks ends it (`probe/evidence/t1-most-checks.jsonl`; the worker's timer was at most 55 ms late). The general bound is the one every read of a crawl already had: 60 s of the reader's time between them, plus one read's limit. Keeping the parsed rules in the reader between batches would shorten this; not done, the reader keeps nothing between reads.
- A site that ends at the request cap logs one warning. That includes an ordinary site with more than 300 failing addresses among its first 400.
- AC2 (b), seven wildcard rules and 240 long links, is one failed batch of 200 and then 40 addresses answered in 2.5 s and fetched: 7.8 s, 43 requests. Not three failures.
- AC3's second site has 98 live pages (99 with the home page, one short of the page limit), not 99: with 99 the crawl reaches its hundred pages after 103 requests and the dead links are never asked for, on the base too.
- A crawl delay of minus infinity is answered as -1 by the reader (JSON carries neither infinity), which keeps "one request at a time, no wait" as before.
- Once a crawl has stopped reading, addresses already checked are not fetched.
- The first robots read's time counts towards the crawl's 60 s.
- Small differences from before, all intended: a `Sitemap:` line over 2,048 characters is not fetched; a batch whose check fails is dropped and not tried again.

## Decided after QA (`qa.md`, "ship" on `3f167e31`, D1 should fix, D2 and D3 low)
- D1, fixed by using at most the first 500 KiB of a robots.txt. The text goes to the reader again with every batch of checks, and QA made that cost the worker: a 2 MB robots.txt of control characters is 12 MB as JSON, each write held the thread up to 88 ms (the criterion is 100), a crawl can be made to do 345 such reads (not 250: a batch smaller than 200 happens once per page read), which took three fifths of the thread for 27 s, and the time a message takes to arrive is not on the reader's clock, so one crawl's reads took 75.5 s against the stated 60 s plus one limit. A crawl now keeps the first 500 KiB of the file, less a last line that the cut left unfinished, and that is all that is ever sent. 500 KiB is the least a crawler must read by RFC 9309 and what Google reads; rules after it are ignored, there as here. An ordinary robots.txt is a few kilobytes and loses nothing. Keeping the parsed rules in the reader between batches was the other remedy; not chosen, because rules kept in the one reader take heap from other analyses' pages (182 KB of robots.txt can parse to 916 MB), and dropping them whenever another document arrives would drop them in exactly the case that makes the most reads.
- D2, fixed: tests for the last batch of requests being cut to the cap, the last batch of checks being cut to the cap, and the first robots read's time counting towards the crawl's 60 s.
- D3, fixed in the wording: O11 says 416 addresses (up to 2,496 requests with redirects); the header of `pageReader.ts` gives the measured cost of writing a message and no longer says every robots.txt in the codebase is read there (`realCover/index.ts` still parses one in process, outside this change); the header of `crawl.ts` says the 60 s is the reader's clock.
- Wrong in this brief, corrected by QA: parsing can be the cost. robots-parser keeps every rule once for each agent of its group, so many `User-agent` lines followed by many rules cost agents × rules: 182 KB (1,000 agents, 10,000 rules) takes 2.6 s and 916 MB to parse, and 1 MB (3,000 and 60,000) ran a 1.5 GB process out of memory after 13 s. On the base that ends the worker. Here the reader ends instead and the crawl is `blocked` after 5.3 s.
- Stated, not changed: an ordinary crawl beside hostile ones gets all its pages but waits for the one reader, 15 s beside three failing checks and up to 60 s beside a crawl that uses its whole share (as in pull request 59, D3). A reader killed from outside twice during the first robots read makes the site `blocked`, a permanent failure, as a home page does in pull request 59.

## Out of scope
- How long a crawl may take by the clock. With 400 requests at up to 12 s each, four at a time, a site that answers slowly holds a crawl for 20 minutes (longer with a crawl delay), past the job's 15-minute limit. Before this it was unbounded. A deadline for the whole crawl is its own change.
- The other in-process cheerio users and the `fetchUrl` chunk issue listed in pull request 59's brief.
- `src/server/services/realCover/index.ts` parses the business's robots.txt with robots-parser in the calling process (capped at 500 KB). QA: a file under that size with 15,000 `User-agent` lines and 15,000 rules ran the library out of memory. On the base, not touched here.

## Delivery
Branch `kenny-dev/bounded-crawl` from `kenny-dev/bounded-page-parse` `c14e3459` (pull request 59, still open). Pull request stacked on that branch. No merge, no deploy (`main` auto-deploys to Railway).
