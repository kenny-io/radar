# State
- Base: `kenny-dev/bounded-page-parse` `c14e3459` (pull request 59, open). Branch `kenny-dev/bounded-crawl`, worktree `.claude/worktrees/inspiring-khorana-e9df68`.
- Delivery: pull request stacked on `kenny-dev/bounded-page-parse`. No merge or deploy without the owner's go-ahead.

| Task | Owner | Status | Covers | Notes |
| --- | --- | --- | --- | --- |
| T0 reproduce, measure, decide | PM | verified | brief | `probe/`, `brief.md` |
| T1 robots read in the reader, lazy checks, request cap, tests, docs | factory-engineer | review | AC1–AC8 | `e71fa27c` (reader and crawl), `b7f57bd5` (tests), `286741c4` (O11), `23cc287f` (probes: `probe/evidence/after-*.jsonl`, `t1-most-checks.jsonl`). Analysis folder: 8 files, 384 tests pass; typecheck passes. Full suite not run by the engineer |
| T1b fixes after QA: robots.txt capped at 500 KiB (D1), three tests for unheld limits (D2), wording (D3) | factory-engineer | review | D1–D3 of `qa.md`, "Decided after QA" in the brief | `c953546b` (the cap), `ea9fdf97` (tests), `84cee9a9` (O11 and the two headers), `b2af2eda` (probes: `probe/evidence/after-qa-d1.jsonl`, `t1b-capped.jsonl`, `after-robots-crawl.jsonl` rerun). Analysis folder: 8 files, 397 tests pass; typecheck passes. Full suite not run by the engineer |
| T2 independent QA | factory-qa | planned | all | `qa.md`, probes under `qa/` |
| T3 delivery | PM | planned | | stacked pull request |

## Blockers
None.

## T1 notes for review
- Existing tests adjusted in `unreadable.test.ts`: the reader "cannot be started" case now fails at robots.txt (reads `[]`), with the old home-page case kept beside it on a site without robots.txt; the two-crawls case expects the request-cap warning for its site of 4,000 missing posts in place of no warning; the mock passes `readRobots` through with its time counted as none where a test pretends every document's time.
- Beyond the brief: a crawl delay of minus infinity is answered as -1 (JSON cannot carry it either); `next()` hands out nothing once the crawl has stopped reading, so addresses already checked are not fetched for nothing; the first robots read's time counts towards the crawl's 60 s.
- Measured and not bounded further (`t1-most-checks.jsonl`): the robots.txt text is sent and parsed again with every batch, so 2 MB of it forbidding a 75,000-address sitemap keeps a crawl checking for 16 to 47 s (250 batches) before the cap on checks ends it; the worker's timer was at most 55 ms late. The crawl's 60 s of reader time is the bound when the rules are dearer.

## T1b notes for review
- QA's three D1 probes no longer measure what they measured: their 2 MB of control characters are on one line, the cut falls in that line and the line is dropped, so the crawl sends 27 bytes of those files (timer 88.8 → 15 ms, thread 12.8 s → 0.06 s). `probe/t1b-capped.mjs` is the same three sites with the control characters in lines of 1,000, so that 500 KiB is kept and sent, run on `3f167e31` and on the capped code (`t1b-capped.jsonl`).
- On those: the thread's time came down fourfold (13.0 → 3.1 s, 17.8 → 4.3 s, 11.8 → 2.9 s). The longest the timer was late came down less than that, 2.2 to 3.8 times (70.8 → 30.0 ms, 56.0 → 14.9 ms, 70.9 → 24.4 ms). A crawl's reads by the wall clock: 81.1 → 64.5 s for the shape that uses its whole 60 s of counted time, which is inside 60 s plus one limit by half a second on this machine.
- A line that ends exactly where the cut falls is kept (the byte after the cut is looked at): the instruction said to cut back to the last line break, which would drop a whole line there.
- The test for a robots.txt that cannot be read at first no longer uses 2 MB of half a million lines (with 500 KiB of it the parse is 36 ms, too near any limit a test could give): it uses QA's 182 KB of a thousand agents and ten thousand rules, once with 0.3 s and once with the reader's own limits.

## Next action
PM: review T1b on `b2af2eda`, full suite, delivery.
