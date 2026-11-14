# State
- Base: `kenny-dev/bounded-page-parse` `c14e3459` (pull request 59, open). Branch `kenny-dev/bounded-crawl`, worktree `.claude/worktrees/inspiring-khorana-e9df68`.
- Delivery: pull request stacked on `kenny-dev/bounded-page-parse`. No merge or deploy without the owner's go-ahead.

| Task | Owner | Status | Covers | Notes |
| --- | --- | --- | --- | --- |
| T0 reproduce, measure, decide | PM | verified | brief | `probe/`, `brief.md` |
| T1 robots read in the reader, lazy checks, request cap, tests, docs | factory-engineer | review | AC1–AC8 | `e71fa27c` (reader and crawl), `b7f57bd5` (tests), `286741c4` (O11), `23cc287f` (probes: `probe/evidence/after-*.jsonl`, `t1-most-checks.jsonl`). Analysis folder: 8 files, 384 tests pass; typecheck passes. Full suite not run by the engineer |
| T2 independent QA | factory-qa | planned | all | `qa.md`, probes under `qa/` |
| T3 delivery | PM | planned | | stacked pull request |

## Blockers
None.

## T1 notes for review
- Existing tests adjusted in `unreadable.test.ts`: the reader "cannot be started" case now fails at robots.txt (reads `[]`), with the old home-page case kept beside it on a site without robots.txt; the two-crawls case expects the request-cap warning for its site of 4,000 missing posts in place of no warning; the mock passes `readRobots` through with its time counted as none where a test pretends every document's time.
- Beyond the brief: a crawl delay of minus infinity is answered as -1 (JSON cannot carry it either); `next()` hands out nothing once the crawl has stopped reading, so addresses already checked are not fetched for nothing; the first robots read's time counts towards the crawl's 60 s.
- Measured and not bounded further (`t1-most-checks.jsonl`): the robots.txt text is sent and parsed again with every batch, so 2 MB of it forbidding a 75,000-address sitemap keeps a crawl checking for 16 to 47 s (250 batches) before the cap on checks ends it; the worker's timer was at most 55 ms late. The crawl's 60 s of reader time is the bound when the rules are dearer.

## Next action
T2 (independent QA) on `23cc287f`.
