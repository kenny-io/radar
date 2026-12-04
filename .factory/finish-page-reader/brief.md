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

## Decided after QA of `21df6169` (2026-12-02)
QA's record is `qa.md`: no regression against `main` `ddc4ccbf`, ship on the condition that F1 is settled. All four findings are fixed here, in T1d, before delivery.

- **F1, fixed.** `sitemapAddresses` must not queue a sitemap that is already read or already waiting, so a sitemap index that names itself 100,000 times costs one entry and the loop has nothing to spin on. `main` has the same fault; it is fixed here because this work's own documents say the search yields every 10 ms. Accepted when QA's reproduction (three 3 MB indexes naming themselves) keeps a 10 ms timer within 100 ms and the search ends inside its budget.
- **F2, fixed: the result stays as on `main`.** An alt over the limit must not read as "no alt". A picture whose first alt is too long to be a name is not tied to the subject by a later `<img>` of the same address, as on `main`. The same rule as for h1 and entity names: a cut text names nobody and cannot turn a no into a yes.
- **F3, fixed.** The `@type` strings of a cover page are bounded in the reader or walked at the caller's pace, whichever leaves ordinary results identical; the documents say what was measured, with the load, not "at most".
- **F4, fixed.** Tests for the six changes QA made that no test noticed: `isNamed` at 999 characters, the turn in the four paced loops (share keys, `subjectPictures`, names, the candidates loop), and the owner's pacer not taking the budget.

## Decided while building T1d
- **F1.** The queue of sitemaps holds each address once, read or waiting, and never more than the four that are read: a fifth is not kept, because the search could never come to it. The same for what robots.txt names: the first four on the business's own site, each once. Which sitemaps are read, and in what order, is as before. Within one index an address named again is not parsed again.
- **F2.** An `alt` over 1,000 characters is cut to 1,001, not to 1,000 and not emptied: its length then says it was cut, an `alt` of exactly 1,000 still ties as before, and `altNamesSubject` refuses anything longer. The owner's cover keeps 200 characters of an alt (`fit` in `actions/article.ts`), which are the same 200 of the cut text as of the whole, so the owner's result is `main`'s again; the earlier "the owner's picture comes back without it" no longer holds.
- **F3.** Types are walked at the caller's pace, not bounded in the reader: no page loses a type, so no result differs from `main` for any page. What pacing cannot shorten is receiving the answer (one message, at most 8 MB): 700,000 type strings still cost the caller 24 to 27 ms at a load average of 255, against 36 to 45 ms in one piece. A document that ends its reader is given to a second, so a document in the reader's line can take 10 s, not 5; the documents say so now.
- **F4.** The pace of `pageFacts`, `namesSubject` and `subjectPictures` is tested with a pace of the test's own (always due, counting turns), and the candidates loop with a clock that moves 10 ms each time it is read: exact counts, no time measured, nothing that a crowded machine can change. No test was left out as flaky.


## Decided after the recheck of `fa16f9d9` (2026-12-02)
QA's recheck (`qa.md`, "Recheck of `fa16f9d9`") says ship: F1 to F4 are fixed. Three low leftovers, settled by the PM without another build round:

- **R1, accepted and named.** The automatic search gathers the crawled and the listed addresses into one set before its paced loop: 73 ms for 20,000 addresses of 2,000 characters, the same on `main`. It is bounded (20,000 addresses of 2,000 characters at most) and well under what this work set out to remove (seconds). The documents now name it as not paced.
- **R2, accepted.** Two statements no test holds: the turn in the loop over robots.txt's sitemaps, and `generic ||= GENERIC.has(t)`. The code is right by QA's reading and by its comparison with `main` on 11 pages of several types; no test is added.
- **R3, fixed.** The three sentences are corrected in `docs/CONTRACTS.md`, `DIVERGENCES.md` and the headers of `realCover/index.ts` and `realCover/page.ts`: the measurement is given with QA's quiet and loaded figures, and gathering passes are listed as not paced. Comments and documents only.
