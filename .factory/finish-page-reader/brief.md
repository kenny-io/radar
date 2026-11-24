# Brief: finish the two page-reader follow-ups and deliver them as one change

## Why
Two pieces of work stopped before delivery on 2026-11-14 when their sessions ended. Both are still wanted on current `main` (`467749c7`), where nothing has replaced them:

| Work | Records | What it fixes on `main` today | Where it stopped |
| --- | --- | --- | --- |
| The other cheerio users read through the page reader | `.factory/cheerio-users-reader/` | A page under 3 MB can hold the web process for 30 s or end it ("heap out of memory" on a 173 KB page) through the owner's cover action and link re-checks, and the worker through a pack's source and the automatic cover search | QA round 1: no regression, findings D1–D5. Decisions written; fixes for D1, D3, D5 not built |
| A site cannot hold the worker or flood requests through robots.txt or dead links | `.factory/bounded-crawl/` | One robots.txt check can hold the worker 8.7 s (an ordinary 75,000-address sitemap: 0.45 s); a site of dead links is asked for every one (82,957 requests measured, never ends with a crawl delay) | QA round 1: ship, one finding. Fixes built (T1b), not yet re-checked by QA |

The owner asked on 2026-11-24 to finish what is unfinished if it is still beneficial. It is: Radar reads sites nobody has vetted, the four callers still import cheerio on `main`, and `crawl.ts` is unchanged there.

## Scope
- One branch, `kenny-dev/finish-page-reader`, from `main` `467749c7`: both branches merged in (`f00c7505`, `910a6859`). The only conflict was `analysis/pageReader.ts`, where each side added kinds of read; both are kept.
- T1c: build what `.factory/cheerio-users-reader/brief.md` decided after QA round 1 (D1, D3, D5). D2 and D4 are accepted as written there.
- QA on the integrated result: round 2 of both pieces, and the join between them.
- One pull request to `main`. No merge or deploy without the owner's go-ahead.

## Acceptance
- A1. The acceptance criteria of both briefs hold on the integrated branch.
- A2. D1 of the cheerio QA: QA's reproductions no longer hold the calling process (a 10 ms timer no more than 100 ms late on the brief's shapes and on QA's D1 documents), and ordinary results are still identical to the stored record.
- A3. The reader answers every kind of read from both pieces in one process: a crawl (robots, pages, sitemaps) and a cover, pack-source or link read interleaved give each its right answer.
- A4. Typecheck and the production build pass; the full suite fails nothing that `main` `467749c7` does not.

## Not in this work
What each brief lists as out of scope stays out. Nothing new is started from this.
