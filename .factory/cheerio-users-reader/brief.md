# Brief: the other cheerio users read through the page reader

## Problem
Pull request 59 moved site analysis's HTML and XML parsing into the page reader (`src/server/services/analysis/pageReader.ts`), because a document under 2 MB can hold the parsing thread for tens of seconds or end the process. Four other places still parse another site's document with cheerio in their own process, and two of them run in the web process, where a stall blocks every request:

| Caller | Document | Runs in |
| --- | --- | --- |
| `realCover/page.ts` `readPage`, `shareImages` (via `pictureFromAddress`) | a page on the business's own site, address typed by the owner | web (`actions/article.ts`) |
| the same, and `realCover/index.ts` `sitemapAddresses` (via `findSubjectPicture`) | pages and sitemaps of the business's own site | worker (draft job) |
| `social/source.ts` `extractPage` (via `readUrl`) | any address a user gives as a pack's source | worker (`social.generate` job, automatic packs) |
| `backlinks/linkcheck.ts` `checkLink` | a partner's or another business's page, up to 3,000,000 characters | web (`actions/backlinks.ts`), worker (verification jobs) |

## Measured before (`c14e3459`, where these four files are as on `main`; macOS arm64, Node 22.18)
`node .factory/cheerio-users-reader/probe/run-callers.mjs …`: each caller on each page in its own process, 30 s limit. Full rows: `probe/evidence/before.json`.

| Page | Cover page | Home share images | Cover sitemap | Social page | Link check |
| --- | --- | --- | --- | --- | --- |
| 100,000 `<style>` (1.8 MB) | 0.5 s | 0.3 s | 0.1 s | 14.9 s | 0.1 s |
| 85,000 links (1.9 MB) | 0.4 s | 0.2 s | 0.1 s | 10.8 s | 0.3 s |
| header SVG nested 64,000 deep (448 KB) | over 30 s | 6.9 s | 3.5 s | 7.0 s | 1.4 s |
| 64,000 nested `<div>` (320 KB) | over 30 s | over 30 s | 5.0 s | over 30 s | 24.8 s |
| 100,000 nested `<span>` (1 MB) | over 30 s | 16.3 s | 14.8 s | 29.2 s | 3.9 s |
| 60,000 `<img>` in a header (1.5 MB), read as XML | | | 5.5 s | | |
| 3,000 open `<font>`, 30,000 `<p>` (173 KB) | **process ends** | **process ends** | 1.4 s | **process ends** | **process ends** |
| ordinary blog index (1.5 MB) | 0.15 s | 0.13 s | 0.04 s | 0.13 s | 0.12 s |
| ordinary shop home page (1.5 MB) | 0.19 s | 0.14 s | 0.05 s | 0.16 s | 0.10 s |

Every caller stalls on some page, and every HTML caller dies on the 173 KB page ("JavaScript heap out of memory").

## Decision
Each caller's cheerio statements move into the page reader as one more kind of read. Everything the reader already gives applies unchanged: 5 s per document kept by its own watchdog, the 384 MB heap cap, answers of at most 8 MB, the queue, one more try when the reader is ended from outside, `PageUnreadable` for the document's fault and a plain `Error` when the reader cannot run.

Only the statements that touch the parsed document move. Logic that decides things (what is the business's own site, what a picture may be used for, which link counts) stays in typed code in the calling process and works on the reader's answer, which is bounded so that this work is small:

| Read | Statements moved into the reader | Stays in the caller |
| --- | --- | --- |
| cover page | `entities` (JSON-LD), the first non-empty `h1`, `og:type`, the first 40 `<img>` with their filters and `imgAddress`/`srcset`, `shareAddresses` | `ownSiteUrl`, `skippedByName`, the `add` order (structured data, images, share), article and listing, `shareKeys` |
| home share images | `shareAddresses` | `ownSiteUrl`, `shareKey` |
| cover sitemap | the XML parse and the two `loc` selections, as trimmed text | `ownSiteUrl`, `SITEMAP_SKIP`, the 20,000 cap, a turn of the event loop every 5,000 addresses |
| social page | all of `extractPage` | nothing |
| link check | the loop over `a[href]` with its comparison and `rel` rule | the fetch, the stub, the failure handling |

Bounds on these answers, chosen so no ordinary document reaches them:
- An address whose trimmed length is over 2,000 characters is returned empty or left out. `ownSiteUrl` refuses such an address already, so results are the same. The number is `ownSiteUrl`'s own, written once.
- At most 5,000 structured-data entities per page, each with its first two images (the caller only ever used two).
- At most 200 distinct share addresses.
- A cover sitemap gives at most 3 × 1024 × 1024 characters of each kind of `loc` text: the number of bytes real covers fetch of a sitemap (`PAGE_MAX_BYTES`), so only a sitemap whose `loc` elements are nested inside each other loses anything. (This brief first said 2,000,000, the crawler's cap; the engineer measured that a full 3 MB sitemap of 120-character addresses then kept 16,666 of its 18,395.)
- The link check needs `displayUrl` on both sides; the reader's copy sits beside a test that holds the two equal, as for `normUrl`.

What an ordinary large page still gets: everything. The 1.5 MB pages above take 0.04 to 0.19 s in-process today and are far from every bound.

## Outcomes when a document is unreadable
Each caller treats it as the nearest thing it already handles:
- Owner's cover action, the page they gave: `SitePictureError('no_picture')`, whose copy is already "Radar couldn't find a picture it can use on that page. Try the address of the picture itself."
- Automatic cover search, a candidate page: passed over, as a page that is not HTML is. The search still counts as finished, so the same page is not read again on every draft.
- Either path, the home page read for its share images: `null`, the existing "home page could not be read" answer (that picture is not used; the automatic search is not counted as finished).
- Automatic cover search, a sitemap: ignored, as one that could not be fetched is, except that the site did answer.
- Social source: `RadarError(URL_READ_ERROR)`, "Radar couldn't read that page. Check the link and try again."
- Link check: it lands in the existing `catch`: reported as a degraded failure, `reachable: false`, so the link's status is kept and it is checked again later. A link is never marked gone because its page could not be read.
- Reader cannot run: the plain `Error` goes where unexpected errors go today in each caller (the cover search's own `catch`, the action's error, the link check's `catch`).

Time: the cover paths already carry a budget (25 s owner, 20 s automatic) that stops their requests; a read does not watch it, so a path can run past its budget by as long as its documents wait for the reader and are read.

## Acceptance criteria
- AC1. `realCover/page.ts`, `realCover/index.ts`, `social/source.ts` and `backlinks/linkcheck.ts` do not import cheerio, and `pictureFromAddress`, `findSubjectPicture`, `readUrl` and `checkLink` parse nothing in the calling process.
- AC2. Time: each stalling page in the table, through each of those four functions, settles within the document's limit plus 1 s (twice the limit for a document that ends the reader twice).
- AC3. Responsiveness: while those calls run, a 10 ms timer in the calling process is not late by more than 100 ms (measured by probe; the suite's own tripwire is 500 ms as in pull request 59).
- AC4. Memory: the 173 KB font page through each HTML caller gives that caller's unreadable outcome and the calling process is still running.
- AC5. Outcomes as listed, each covered by a test through the public function.
- AC6. Same results: a set of ordinary documents through `readPage`, `shareImages`, `pictureFromAddress`, `findSubjectPicture`, `extractPage`/`readUrl` and `checkLink` gives results identical to a record made by the same harness on `c14e3459`. Existing tests pass with no assertion changed (calls that became asynchronous gain an `await`).
- AC7. Web process: `npm run build` passes; under `next start` a read through the reader works inside the web process (a backlink re-check against locally served pages, stalling ones included, with the server still answering other requests); and the owner's "picture from your site" action works in a browser under `next dev` with dev stubs. (Dev stubs are off under `next start`, which sets `NODE_ENV=production`, so the stub site cannot be used there.)
- AC8. `npm run typecheck` passes. Full suite: no failure that is not on the base.
- AC9. File headers, `docs/CONTRACTS.md` (real covers) and any `DIVERGENCES.md` row that describes these reads say what now happens.

## Decided during implementation
- The caller's own lists are looked up, not searched. With the bounds above, `add` in `realCover/page.ts` still held the web process 883 ms on a page of 5,000 entities with images on 10,000 other hosts (`offSite.includes`, `pictures.find`). A set and a map replace the two searches; results are identical against the record; the delay is 18 ms.
- A reader that cannot run while the home page is read for its share images throws, where the old catch-all would have answered "could not be read". It is not the page's fault and should be loud.
- A page of 85,000 links took 10.4 s as a pack's source before and is unreadable after 5 s now.
- Pull request 59 merged while this was being built (`main` `ead40f9b`); the branch is rebased onto it and its pull request targets `main`. The record of earlier results was made on `c14e3459`; the four callers are identical there and on `ead40f9b`.

## Decided after QA round 1 (`qa.md`, on `d421af8e`: no regression, ordinary results identical, five findings)
- D1, the caller's deciding logic is bounded too. The reader capped counts and address lengths but not the length of text, and the logic that stayed in the caller is not linear in it: one `<img>` with an `alt` of 100,000 words held the web process 5.2 s (`altNamesSubject` compares at every word), one entity name of 950,000 characters that expand under NFKD 2.5 s and 767 MB, 5,000 entities with images on IDN hosts 0.46 s, a sitemap of 500 addresses with such paths 1.4 s. `main` has all of these. Now:
  - in the reader's answer, `h1` and an entity's `name` are cut to 1,000 characters, and all names of a page together to 100,000 (names past that are empty); an `alt` over 1,000 characters is empty. A name or `h1` only ever confirms a page by being equal to the subject's name, and an alt only by naming the subject and nothing else, so cutting cannot turn a "no" into a "yes" for any subject under 1,000 characters; an over-long `h1` is cut rather than emptied because a page with no `h1` is judged by its structured data instead.
  - the loops left in the caller over the reader's answer (the pictures of a page, a sitemap's addresses, the addresses matched against the subject's name) give the event loop a turn by time, not by count, and the automatic search's loops stop when its budget is over.
- D2, accepted and stated: there is one reader per process and documents wait their turn, so an ordinary read can wait behind other requests' stalling documents (QA: 30.9 s behind six, and an owner's action then fails as "couldn't reach" because its budget ran out while it waited). On `main` the same six documents stop the whole process for longer. Backlink re-checks have no rate limit; that is listed below.
- D3, wording corrected: a path can run past its budget by the time its documents wait and are read, not by one document's limit; `readUrl` runs in the worker for `social.generate`, automatic packs and `social.media`, and since `main` `467749c7` also in the web process for one path (`social.mediaGenerate` reads a pack's link source); the wording says that; what is and is not bounded.
- D4, not in this work: after a re-check that could not read the page, the copy says what it says on `main` for a page that could not be reached.
- D5: tests added for the two changes no test noticed; the suite's time bounds get room for a crowded machine (thirteen timing tests, pull request 59's among them, failed at a load average of about 80 and pass alone).
- Following from the bounds, accepted: past 5,000 structured-data entities a page's article or listing type is not seen either; share images are counted as written, so a 201st is unknown.

## Decided while building T1c (on `kenny-dev/finish-page-reader`)
- A text the reader may have cut is nobody's name. Cutting alone can turn a "no" into a "yes": an `h1` or a name that is the subject's name, then characters that are no words up to the cut, then another word ("Wasl 611 ····· Annex") reads "Wasl 611" once cut. So an `h1` or a name of 1,000 characters, the most the reader gives, never confirms anything (`isNamed` in `realCover/page.ts`). The other way round, accepted: a text of 1,000 characters or more whose words were exactly the subject's confirmed before and does not now; an `alt` over 1,000 characters that named the subject with generic words only tied its picture before and is empty now.
- The names end at the total: the first name that would pass 100,000 characters is empty and so is every name after it, a short one included. The entities keep their pictures.
- The pace is 10 ms (`TURN_MS`): one pacer for a call, a `setImmediate` between slices. The automatic search's loops stop at its budget and the search counts as unfinished. The owner's loops do not stop at the budget (its requests do): stopping would answer "no picture" where "couldn't reach" is true.
- `pageFacts`, `namesSubject`, `subjectPictures` and `ownerPictures` return promises, because their loops give turns; tests gained `await` and no assertion changed. The test that counted a turn every 5,000 sitemap addresses is replaced by tests of turns by time.
- The automatic search takes its two candidates as it meets them, the checks by address before the one against robots.txt. Same candidates; QA's 20,000 candidates against 2,000 rules went from 908 ms to 5 ms as a side effect. One robots check of one address is still as dear as the rules make it (out of scope, as listed).
- `readUrl` does not run only in the worker on this `main`: `social.mediaGenerate` (web) reads a pack's source again to see whether it changed (`generateMedia` → `sourceFor` → `groundingFor` → `readUrl`, added with generated media after QA's round). The documents say where it runs; the read goes through the reader in either process.
- Time in the tests (`analysis/watched.fixtures.ts`): a document that has to be read or to fail by itself gets 30 s (`ROOMY_MS`), and only one that has to run out of time gets a test's short limit; a call may settle 4 s past its limit (`SETTLE_MS`, was 1 s); "well inside the limit" is 4 s (`WELL_INSIDE_MS`, was 2 or 2.5 s). The 100 ms and the one second of the acceptance criteria are the probes' to hold, alone, as before.

- PM, 2026-12-02, on T1c: accepted that a text as long as the reader's cut (1,000 characters) is nobody's name (`isNamed`). A cut `h1` or name could otherwise confirm a subject whose words are only its beginning; a real `h1` or name of 1,000 characters or more that is exactly the subject's is not expected, and "no picture" is the safe side.

## Out of scope
- `linkcheck.ts` fetches with redirects followed and no private-address guard; `social/source.ts` has its own. Not parsing.
- A social source's title and description are not length-limited before they go into a prompt.
- `backlinks.recheck` has no rate limit; `checkLink` reads the whole response before cutting it to 3,000,000 characters; the re-check copy after a page that could not be read or reached; robots rules × candidate addresses in `findSubjectPicture` (0.9 s measured).
- Robots checks and failed fetches in the crawler: session `crawl-robots-bounds`.

## Delivery
Branch `kenny-dev/cheerio-users-reader` on `main` `ead40f9b` (pull request 59 is merged). Pull request to `main`. No merge, no deploy.
