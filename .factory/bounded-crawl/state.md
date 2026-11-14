# State
- Base: `kenny-dev/bounded-page-parse` `c14e3459` (pull request 59, open). Branch `kenny-dev/bounded-crawl`, worktree `.claude/worktrees/inspiring-khorana-e9df68`.
- Delivery: pull request stacked on `kenny-dev/bounded-page-parse`. No merge or deploy without the owner's go-ahead.

| Task | Owner | Status | Covers | Notes |
| --- | --- | --- | --- | --- |
| T0 reproduce, measure, decide | PM | verified | brief | `probe/`, `brief.md` |
| T1 robots read in the reader, lazy checks, request cap, tests, docs | factory-engineer | planned | AC1–AC8 | owns `src/server/services/analysis/{pageReader,crawl}.ts`, their tests, `DIVERGENCES.md` O11 |
| T2 independent QA | factory-qa | planned | all | `qa.md`, probes under `qa/` |
| T3 delivery | PM | planned | | stacked pull request |

## Blockers
None.

## Next action
T1.
