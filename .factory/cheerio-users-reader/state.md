# State
- Base: `main` `ead40f9b` (pull request 59 merged; rebased from `c14e3459`). Branch `kenny-dev/cheerio-users-reader`, worktree `.claude/worktrees/vigorous-bun-88cc86`.
- Delivery: pull request to `main`. No merge or deploy without the owner's go-ahead.

| Task | Owner | Status | Covers | Notes |
| --- | --- | --- | --- | --- |
| T0 reproduce, measure, decide | PM | verified | brief | `probe/`, `brief.md` |
| T1 reads, callers, tests | factory-engineer | review | AC1–AC9 | commits up to `19d343a1`; owns `analysis/pageReader.ts`, `realCover/{page,index}.ts`, `social/source.ts`, `backlinks/linkcheck.ts`, their tests, the documents |
| T1c fixes for QA round 1 (D1, D3, D5) | factory-engineer | active | AC3, AC9 | decisions in `brief.md` |
| T2 independent QA, browser check of the owner action | factory-qa | active | all | Round 1 on `d421af8e`: no regression, D1–D5 (`qa.md`). Round 2 after T1c. writes only under `.factory/cheerio-users-reader/qa*` |
| T3 delivery | PM | planned | | pull request |

## Blockers
None.

## Next action
T1c, then QA round 2.
