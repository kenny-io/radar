# State
- Base: `kenny-dev/bounded-page-parse` `c14e3459` (pull request 59, open; itself on `main` `b3ad2d50`). Branch `kenny-dev/cheerio-users-reader`, worktree `.claude/worktrees/vigorous-bun-88cc86`.
- Delivery: pull request stacked on 59. No merge or deploy without the owner's go-ahead.

| Task | Owner | Status | Covers | Notes |
| --- | --- | --- | --- | --- |
| T0 reproduce, measure, decide | PM | verified | brief | `probe/`, `brief.md` |
| T1 reads, callers, tests | factory-engineer | active | AC1–AC9 | owns `analysis/pageReader.ts`, `realCover/{page,index}.ts`, `social/source.ts`, `backlinks/linkcheck.ts`, their tests, the documents |
| T2 independent QA, browser check of the owner action | factory-qa | planned | all | writes only under `.factory/cheerio-users-reader/qa*` |
| T3 delivery | PM | planned | | pull request |

## Blockers
None.

## Next action
T1.
