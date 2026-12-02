# Cross-area contracts (actions, components, job kinds shared between feature areas)

Areas are built in parallel. These names and shapes are fixed so areas can call each other. If you own an item, implement
it exactly as listed (you may add optional fields). If you consume one, call it exactly as listed.

## Actions (POST /api/b/:bid/act — `app.act(name, input)`)

### onboarding area
- `onboarding.analyze` `{ keepEdits? }` → `{ jobId }` — job `analysis.site` (ref = businessId). Rate-limited (429 `rate_limited`, 503 `busy`) for guests and accounts without access; copy in `src/server/abuse/rateLimit.ts` → `COPY`.
- `onboarding.step` `{ step: 'review'|'gsc'|'save' }` (Owner) → `{}` — remembered for resume and Back links (`Workspace.onboarding.step`).
- `onboarding.save` `{ tz? }` (Owner) → `{ committed: boolean, next: '/dashboard'|'/signup'|'/start-trial', id }` — sets `savedAt`, `tz` (ignored unless a valid IANA zone) and step `save`; commits the draft only when a signed-in actor has access. Already active → `{ committed: false, next: '/dashboard' }`.
- `onboarding.finish` `{ tz? }` — deprecated alias of `onboarding.save` (open tabs).
- `profile.update` `{ profile: Profile, editedKeys: string[] }` — saves the profile, marks keys edited (e.g. `'business.positioning'`, `'keywords.list'`, `'brand.logo'`), enqueues `keywords.estimate` if any keyword has null vol/kd. Logo data URLs are uploaded to storage.
- `profile.reanalyze` `{}` → `{ jobId }` — re-runs analysis keeping edited fields.
- Job kind `keywords.estimate` payload `{}` (businessId set) — fills `vol`/`kd` for profile keywords that are null (and intent when missing). Any area may enqueue it: `enqueue('keywords.estimate', {}, { businessId, singletonKey: 'kw-est:' + bid })`.

### performance area (Search Console, Performance, AI Visibility)
- `gsc.properties` (read) `{}` → `{ properties: { v, l, note, recommended, otherSite }[] }` — after the `gsc` OAuth popup succeeds.
- `gsc.connect` `{ property }` — saves property, status `syncing`, queues the 16-month backfill.
- `gsc.resume` `{}` · `gsc.disconnect` `{}`
- `gsc.reconnect` `{}` — Editor or higher, after Google OAuth: validates access to the existing property, retains historical rows and the saved backfill cursor, then queues the remaining backfill or an incremental pull. Authorization failures require reconnection instead of `gsc.resume`; transient failures retain Resume.
- `gsc.summary` (read) `{ days: 7|28|90 }` → `{ cur: Totals, prev: Totals|null, series: DayPoint[] } | null` (types in `src/server/services/gsc/metrics.ts`)
- `suggestions.list` (read) `{}` → `{ id, prio, title, why, impact, page, kind, state: 'open'|'calendar'|'dismissed' }[]` sorted by impact. Dashboard uses the top open High one.
- OAuth provider name: `gsc` (via `openOAuth('gsc', bid)`).

### content area (Calendar, Article)
- `article.approve` `{ entryId, withoutPublishing?: boolean }` — review/draft/approved (generated) → `scheduled`; with `withoutPublishing` → `approved` (the "Not now — approve without publishing" path). Requires a blog connection unless `withoutPublishing`.
- `article.unschedule` `{ entryId }` — scheduled → review.
- `article.useSitePicture` `{ entryId, url }` → `{ url, page, src }` — Editor. `url` is the address of a page or of a picture on the business's own domain or a subdomain of it (trimmed, at most 2,000 characters; a missing scheme or a path-only address is completed). The picture is cropped to 1200×628, stored as a PNG under the business's `hero/` folder and becomes the cover. Refused like the other media actions (`article_locked`, `publication_pending`, `article_busy`, not found, forbidden) before anything is fetched, and again under the row lock on save. Limited to 30 an hour per business (`rate_limited`, 429). Error codes, each with its own message: `invalid_address`, `not_your_site` (400); `left_site`, `unreachable`, `no_picture`, `off_site_picture`, `too_large`, `too_small`, `not_a_picture`, `blank_picture` (422); `image_failed` (502, storage); `article_changed` (409, the cover's url, seed or style changed during the fetch; a direction or alt typed meanwhile is not a conflict).
- `article.regenerateBodyImages` `{ entryId }` → `{ jobId }` — Editor, generated editable drafts only; repeated requests join the active image job. Replaces only body images after every new image is stored. Refuses queued/published articles, active full drafts, and failed publications with a pending remote draft.
- Drafting: entries move `approved → drafting → review` (or `scheduled` when autopilot && a connection exists && !paused).
- New drafts/rewrites plan 2 section illustrations (3 for long articles, limited by useful sections). A body image is always made by an image model and is never the brand template. When the set cannot be made (no usable image model, a provider or storage failure) the draft still completes with `bodyImages: []` and `Article.bodyImagesIssue { reason: 'unavailable' | 'failed', at }`; storing a set removes that key. Optional `Article.bodyImages`/`bodyImagesGeneratedAt` preserve legacy compatibility.
- Image directions: after the text is final, one `article.imageDirections` call (utility tier, no retries, recorded in `ai_calls`) reads the article and returns a literal scene and alt text for the cover and for each planned body image, plus the one named real-world subject if there is one. Each slot is checked against the article and replaced by a direction built from the title, heading and section text when it cannot be used; the step never fails a draft. The set is cached as `Article.imageDirections { key, source: 'ai' | 'fallback', subject, cover, sections, at }`, where `key` is a hash of title, body and length; a `fallback` set is never reused. `ArticleBodyImage.prompt`/`alt` hold the section's direction and alt. All of these fields are server-owned: `article.save` strips them from a client patch. Stable heading+occurrence anchors use `src/lib/articleImages.ts` in Editor, Preview, HTML, Markdown and Notion. Text-only Block tuples and claim indices stay unchanged; media URLs/anchors are server-owned and cannot be autosaved by clients.
- Real covers (`src/server/services/realCover/`, `.factory/real-subject-covers/architecture.md`): the cover can be a real picture from the business's own site. `Article.img.real { by: 'radar' | 'owner', url, page, src, at, w, h, fit: 'crop' | 'backdrop', subject? }` describes it and applies only while `real.url === img.url`: read it through `realCoverOf` (`src/lib/articleImages.ts`), never directly, because any writer that replaces the cover without knowing the record leaves it behind. `img.urlKey` stays `style:seed`, so every reader that shows or publishes `img.url` needs no change. `img.noReal: true` is set when a person switches back to a generated cover. `Article.realCoverMiss { key, at }` remembers for 7 days a finished search that found nothing (`key` = the subject's words + `@` + domain). All three are server-owned: `article.save` strips them from a client patch. No SQL migration.
  - Automatic: in a draft or rewrite, after the direction step, when `imageDirections.source === 'ai'` and the subject's kind is `building`, `place` or `product`, Radar looks for the subject's page on the business's domain (crawled pages, then the sitemap). A page is the subject's only when its h1 is the subject's name word for word; a page with no h1 at all may be confirmed by a structured-data entity of a non-generic type with exactly that name; the title never confirms a page. Articles and listings (blog and news paths, and any path with a `tag`, `tagged`, `label`, `category`, `topic`, `author`, `search` or `archive` segment) are never the subject's page. From that page Radar takes only a picture tied to the subject: the `image` of a structured-data entity with exactly the subject's name (not a Review, Rating, Offer, Comment or media object), or an `<img>` whose alt text is the subject's name plus nothing but generic picture words (`GENERIC_PICTURE_WORDS` in `realCover/page.ts`: photo, photos, image, images, picture, pictures, pic, of, the, a, an, exterior, interior; English only) and a numeral straight after photo, image, picture or pic. "Wasl 611 · photo 1" and "Exterior of Wasl 611" tie; "Wasl 611 Tower B · photo 1", "Wasl 611 View", "Wasl 611 Building 2" and "1 Wasl 611" do not. A share image (`og:image`, `twitter:image`, `image_src`) is never taken automatically because it is a share image. A tied picture whose address is also one of the page's own share images (compared by host without `www.` and path) is taken only after the home page is read (robots.txt respected, counted in the 12 requests) and does not carry it; when the home page cannot be read it is not taken and the search counts as unfinished. On both paths an address is never a candidate when any segment of its path has the word `opengraph`, `og`, `twitter`, `social` or `share` (between `/`, `-`, `_`, `.`): `/og.png`, `/api/og`, `/places/x/opengraph-image`, `/social-card.png`. No AI call. At most 12 requests in 20 s; robots.txt is obeyed for Radar's crawler name; it never fails a draft. Found: the picture is the cover (`by: 'radar'`, alt = the subject's name) and no cover is generated. Not found: the cover is generated as before. A miss is remembered only when the list of pages was read: with no crawled candidate and a sitemap that gave no HTTP answer or a 5xx, the search counts as unfinished, whatever robots.txt answered; a 404 for the sitemap is a finished search.
  - Owner action on a page address: the subject's pictures first, then every structured-data picture, then share images, then every `<img>`; two at most are tried. A share image is used only when the home page does not carry it, compared by host without `www.` and path (the query string is ignored). A structured-data picture takes the alt text of the `<img>` with the same address.
  - Precedence: an existing real cover is kept by every draft and rewrite, whoever chose it. Radar does not look when the cover direction is the owner's, when `img.modelRequired` or `img.noReal` is set, or within 7 days of a miss for the same subject and domain. Only a person replaces a real cover.
  - Every request goes through `fetchOwn`: each hop must be on the business's domain or a subdomain (`ownSiteUrl`, `src/lib/ownSite.ts`), over https (http is upgraded, never fetched), with no explicit port or userinfo, and not an internal address; at most 3 redirects; a redirect off the domain ends the attempt. Pictures over 8 MB are rejected, not truncated. `SitePictureError('unreachable')` carries the HTTP `status` when the site answered with one, and none when there was no answer. Only the crawler's `user-agent`, `accept` and `accept-language` are sent. Other hosts, CDNs included, are never fetched.
  - No page and no sitemap is parsed in the process that asks (the web process for the owner action, the worker for a draft). They are read in the page reader's child process (`src/server/services/analysis/pageReader.ts`), which site analysis uses too: 5 s per document by its own clock, a 384 MB heap cap, at most 8 MB per answer. It gives what the document says and `realCover/page.ts` (`pageFacts`) and `realCover/index.ts` decide on that: which addresses are the business's own, which files are not pictures, what kind of page it is. What it gives is bounded: a page's first 40 `<img>`, at most 5,000 structured-data entities with two images each, at most 200 share images, and for a sitemap at most 3,145,728 characters of sitemap addresses and as many of page addresses (`MAX_COVER_LOC_CHARS`, the same number as the 3 MB that is fetched of a sitemap, `PAGE_MAX_BYTES`, so a sitemap whose `loc` elements are not nested inside each other loses nothing; 20,000 own-site page addresses are kept, as before); an address over 2,000 characters, which `ownSiteUrl` refuses, is left out. A document it cannot read is the nearest thing each path already has: the page a person gave is `SitePictureError('no_picture')`; a candidate page of the automatic search is passed over as a page that is not HTML is, and the search still counts as finished; the home page read for its share images "cannot be read", so that picture is not used and an automatic search counts as unfinished; a sitemap is ignored, though the site answered. A reader that cannot run is not a document's fault: the plain `Error` reaches the action's caller, and the automatic search's own catch (nothing found, nothing remembered). A read does not watch the 25 s or 20 s budget, so a path can run one document's 5 s past it.
  - A picture must be JPEG, PNG or WebP by its response header and by its bytes, complete, not animated, at most 25 megapixels (read from the file header before any decode) and at least 600×314 after EXIF rotation. A picture that decodes blank (looked at 512 pixels on its longer side: nothing visible, or one flat colour) is refused as `blank_picture`; transparent areas alone are fine, and so is one thin or small object on a plain background. A file damaged part of the way through that still decodes to a partly blank picture is not detected. The decode and the draw run in a short-lived child process (`node -e`, one at a time, environment reduced to `PATH` and `NODE_ENV`), because the decoder ends the process on some malformed files. Logo detection during site analysis decodes through the same process and the same queue (`src/server/services/untrustedImage.ts`).
  - Dev stubs: every stub domain serves `/places/harbour-house`, `/places/harbour-house-annex` (each with a picture) and `/places/mill-lane-studios` (none), and `/media/{portrait,tiny,too-large,broken,page}.png`; the stubbed direction step names a place as the subject when the title contains its name.
- Article writes merge submitted fields onto the latest JSON under a short entry-row lock. Draft/image admission, approval and publication share that lock; image completion detects body edits and expired worker attempts before atomically replacing its fields.

### publishing area
- `blog.test` `{ type, id?, fields, target?, targetId?, oauthRef? }` → `{ ok, http?, message? }` (creates then deletes a draft)
- `blog.saveConnection` `{ type, id?, fields, target?, targetId?, oauthRef?, mode?, ack?, time?, tz? }` → `{ connection }`
- `blog.disconnect` `{ id }` · `blog.setDefault` `{ id }` · `blog.pause` `{ paused: boolean }`
- `blog.setMode` `{ mode: 'review'|'autopilot', ack?: boolean, time?, tz? }` (autopilot requires `ack`)
- `blog.schedule` `{ time?: 'HH:MM', tz?: string }` — Settings → Publishing → Schedule
- `publish.now` `{ entryId }` · `publish.retry` `{ entryId }`
- Components: `PublishIntro`, `BlogConnect`, `PublishingSettings` (props in their placeholder files).
- Server helper: `src/server/services/publishing/render.ts` → `blocksToHtml(blocks, opts)` / `blocksToMarkdown(blocks, opts)`; optional `opts.bodyImages` are inserted after resolved sections. Publishing validates tenant-owned stored URLs and makes them absolute before serialization; the cover remains a separate featured image.

### social area
- Component `PackThumb` (props in placeholder).
- Generate flow opens from `app.go('social', { generate: true })`.
- Unset `B.social.auto` preferences default to daily library drafts at 08:00 in `B.tz`, for LinkedIn/X with branded images. Explicit saved preferences remain authoritative. Draft settings can pause or customize generation.
- Daily packs use a stable `auto-${businessId}-${date}` ID; retries never replace existing pack data. The worker uses profile, calendar, published articles, cached blog content and search suggestions, with profile-only fallback.
- **Custom posts** (`.factory/custom-post-scheduling/architecture.md`). A custom pack is a `SocialPack` with `source.kind: 'custom'`, `auto: false`, an id starting with `c` and `order` = the platforms in pick order; every post has `author: 'user'` (set once, never cleared). Text is stored verbatim (no `enforce`/`fitTo`/`keepOnlyLink`/competitor stripping); over-limit text is saved and blocked by preflight at schedule, post now and send. `author: 'user'` means Radar never renders an image for the post, never sets `aiMedia` (X `made_with_ai`, TikTok `is_aigc`), and `packPreflightInput` counts a missing image as none. Helpers: `src/lib/customPost.ts` (`isCustomPack`, `defaultPostName`, `UPLOAD_IMAGE_TYPES`, `storedImageType`) and `textBudget(k, text, { video? })` in `src/lib/socialPublish.ts` (`{ used, max, unit, over }`; copy-only platforms `max: null`), which `preflight` uses for `too_long`.
  - `social.createCustom` (Editor) `{ name?: string ≤120, posts: { platform, text ≤20000 }[1..8] }` → `{ packId }`. Synchronous, no job, no AI, not flag-gated, no reminder email. 400 `duplicate_platform` `'Pick each platform once.'`; 400 `empty` `'Write something to post.'` when every text is blank; 400 `invalid` for zod failures (unknown keys are refused: the input is strict). Blank name → `defaultPostName(first non-blank text)`.
  - `POST /api/b/{bid}/social-image` (Editor, `assertAuthOrigin`, `gateBusiness`; not flag-gated): multipart `{ packId, platform (not youtube), file }` → `200 { ok: true, image: { url, meta: { bytes, type }, width, height } }`; errors `{ ok: false, error, code }` and the previous media is kept. Type comes from the bytes (JPEG/PNG/WebP stills; no GIF, no animated WebP); max 5 MB; Radar re-encodes in a child process (upright, no EXIF; Instagram → JPEG within 4:5–1.91:1, TikTok → JPEG/WebP within 1080 px on the short side). Replaces any image or video on that post, bumps `mediaRevision`, resets TikTok consent. Codes: 413 `too_large` ("Choose an image smaller than 5 MB."), 400 `invalid_image` (wrong type, incomplete, animated, too many pixels, undecodable, Instagram ratio, YouTube, missing file; `error` is the copy to show), 400 `invalid` (malformed `packId`/`platform`), 403 `forbidden` (origin or Viewer), 404 `not_found` (pack, post, or business), 409 `not_custom` (only custom packs take uploads), 409 `locked` / `posted` (publishing on only), 409 `media_pending`. Also bumps the workspace revision and tracks `social.imageUploaded` (no text or bytes).
  - `social.imageRemove` (Editor; not flag-gated) `{ packId, platform }` → `{ removed: true }`; custom packs only (409 `not_custom`), 404 `not_found`, and the same 409 `locked` / `posted` checks as the upload.
  - On a custom pack `social.regenText`, `social.regenImage`, `social.style`, `social.mediaPrepare`, `social.mediaGenerate` and `social.mediaStyle` refuse with 409 `custom_pack` ("You wrote this post, so Radar won’t rewrite it."). `autoSchedule` and Autopilot never touch custom packs. Video upload for custom Instagram/TikTok/YouTube posts uses `POST /api/b/{bid}/social-video` (flag-gated); on a custom pack it also clears the image.

### platform area (Dashboard, Settings, Team, Backlinks)
- `settings.ai` `{ task: 'writing'|'research', model }` · `settings.calendarDefaults` `{ market?, language?, cadence?, perWeek? }`
- `settings.instructions` `{ set, text }` — role Editor; one writing-instruction set per call. `set` is one of `INSTRUCTION_KEYS` (`all`, `articles`, `social`, `community`, `linkedin`, `x`, `reddit`, `facebook`, `quora`, `hn`); `text` is normalized with `cleanInstruction` and limited to `INSTRUCTION_MAX` (1,500) characters (`400 too_long`, never truncated); empty text removes the set. Returns `{ ok: true }` only (never the text). See “Writing instructions” below.
- `team.invite` `{ email, role }` · `team.role` `{ memberId, role }` · `team.remove` `{ memberId }`
- `feature.request` `{ text }`
- `backlinks.*` (internal to the area)
- Server helper for publishing: `src/server/services/backlinks/outbound.ts` → `applyApprovedOutboundLinks(bid: string, entryUrl: string | null, html: string): Promise<string>` (inserts approved outbound links with rel + disclosure). Publishing calls it before sending HTML (import it; the platform area creates it).

## Workspace fields everyone can rely on
See `src/lib/types.ts` → `Workspace`. Notably `B.today`, `B.tz`, `B.counts`, `B.measured`, `B.kwSuggestions`, `B.site`, `B.jobs`.
`B.instructions` (`WritingInstructions`) is always present (`{}` when none) and readable by every role; `B.ai` carries only `{ writing, research }`.

## Job kinds (for `app.jobFor(kind, ref)`)
- `analysis.site` (ref = businessId) — progress `{ phase: 'site'|'biz'|'content'|'aud'|'brand'|'done', results: { site?: string, biz?: string, content?: string, aud?: string, brand?: string }, colors?: [p, s], logoMissing?: boolean, failed?: string }`
- `calendar.generate` (ref = businessId) — progress `{ phase: 0..6, results: string[], keep: boolean }`
- `article.draft` (ref = entryId) — progress `{ blocks: Block[], partial: string, stage?, completed?, total? }` (streaming; text remains visible while images render)
- `article.bodyImages` (ref = entryId) — progress `{ stage: 'images', completed, total }`; result `{ entryId, bodyImagesGeneratedAt, count }`. Resolves image directions first (the cached set when the text is unchanged, else one text call), then asks the image model strictly for every section. Any failure (no usable image model, provider, storage) fails the job, preserves the old set and exposes the existing queue retry/failure state. Success also stores `imageDirections` and removes `bodyImagesIssue`. The job never changes the cover.
- `gsc.backfill` (ref = businessId) — progress `{ pct }`
- `brief.scan` (ref = date, one per business and day: Scan again during a running scan joins it) — payload `{ mode: 'first'|'again'|'keep', date, fromJob?, background?: true, round? }`; progress `{ step, threadsRead, failed?: platform, steps, mode, quiet? }` (`quiet`: Keep runs and background rescans, never shown as the scan view unless joined); result `{ mode, added, addedIds, since, failed?, partial?, notified?: true, skipped?: 'no_day'|'past', skippedPlats?: platform[] }` (`skippedPlats`: background runs, the platforms that failed and were skipped) (`notified`: the server already toasted the members, so the client shows no toast of its own)
- `social.generate` (ref = client token) — progress `{ done: number }`, result `{ packId }`
- `social.autoRun` — payload `{ date: string }` (business-local day), result `{ packId: string | null }`; cron atomically marks/enqueues once per business/day and catches up after the due time until midnight. Library drafts are the default; legacy explicit scheduling remains opt-in.
- `visibility.collect` (ref = resultId)

## Social channels (post now, schedule, calendar)

Instagram/TikTok/YouTube extensions: `.factory/multiplatform-publishing/architecture.md`; deployment setup: [SOCIAL_PUBLISHING.md](SOCIAL_PUBLISHING.md).

The original design is in `.factory/social-channels/architecture.md`, and the types are in `src/lib/types.ts` (`SocialAccount`, `Pub`, …).

The shared rules live in `src/lib/socialPublish.ts`: ids, preflight, locking, time zones, routing and copy. The client and the server both call these functions, and neither re-implements them. That file, `types.ts` and this section belong to the architect, through the PM.

Everything in this section is behind the business-level flag `RADAR_SOCIAL_PUBLISHING`, surfaced as `B.social.publishing`. With the flag off, every action below returns 404 `not_enabled` (`COPY.notEnabled`) and the UI renders exactly as before.

### Workspace fields (publishing on)
- `B.now`: the server time in ISO format.
- `B.social.publishing`, `B.social.accounts: SocialAccount[]` (at most one per channel; `expiresAt` is set on LinkedIn accounts), and `B.social.channels: SocialChannel[]` (channels this deployment can connect).
- `pack.posts[k].pub`, `.imageMeta` and `.compressed`.
- On brief items, `item.pub` is set, and `item.st === 'scheduled'` while the pub is scheduled or sending. `counts.briefOpen` excludes scheduled items.
- `brief.img.meta[]` is on the item's images.
- Stable ids (`sid`) are `s:{packId}:{platform}` and `b:{YYYY-MM-DD}:{itemId}`. Item ids may contain `:`, so always use `parseSid` and never `split(':')`.

### OAuth providers (`openOAuth(provider, bid, { reconnect: '1' }?)`)
- `x` connects the `x` channel, `linkedin` the `li_profile` channel, and `linkedin_page` the `li_page` channel. The provider name is `chOf(ch).provider`.
  - `linkedin` and `linkedin_page` are separate LinkedIn apps, so `LINKEDIN_CLIENT_*` and `LINKEDIN_PAGE_CLIENT_*` hold different credentials.
- The popup result is `{ ok, result: { oauthRef, ch } }`. Finish it with `social.connect`. For a first-time `li_page`, call `social.pages` first.

### Actions (all role Editor; inputs are zod-validated; rules and error copy are in architecture.md §6)
- `social.pages` (read) `{ oauthRef }` → `{ pages: SocialPage[], error? }`
- `social.instagramAccounts` (Editor read) `{ oauthRef }` → `{ accounts, error? }`; lists only the accounts in this user's encrypted Unified Login authorization.
- `social.connect` `{ ch, oauthRef, pageId?, accountId? }` → `{ account: SocialAccount, reconnected: boolean, released: number }`
  - A reconnect keeps the account id and refuses a different remote account. A new Unified Instagram connection requires an explicit `accountId` from its pending account list; `/me` is never treated as the Instagram account.
- `social.disconnect` `{ acctId }` → `{ ch, unscheduled: number }`
- `social.postNow` `{ sid, acctId? }` → `{ pub: Pub }` (`posted`, `sending` while processing, or `failed`)
  - Use it for pack posts, Brief posts, **Try again**. Never for replies: the server refuses `social.postNow` on a reply with `COPY.replyNotAllowed`.
  - X **Reply now** always uses X's own reply box: `replyMode === 'intent'` whenever the thread URL has a status id, connected or not. The client opens `xReplyIntentUrl(id, text)` in a new tab from the click and calls `brief.item { st: 'copied' }`. No pub is created.
- `social.schedule` `{ sid, date, time, acctId? }` → `{ pub }`
  - Use it for Schedule, Reschedule and the Move post window. Replies are refused.
- `social.move` `{ sid, date }` → `{ pub }`
  - Drag only. It keeps the stored time, and its refusals are the `moveCheck` copy.
- `social.unschedule` `{ sid }` → `{ ok: true }`
- `social.scheduleAll` `{ packId, date, rows: { platform: 'x'|'linkedin'|'instagram'|'tiktok'|'youtube', time, acctId }[] }` → `{ scheduled: number }` (all or nothing)
- `social.publishOptions` `{ packId, platform, options }` → `{ options }`; title/visibility/kids-audience for YouTube, audience/interactions/disclosures/consent for TikTok.
- `social.videoRemove` `{ packId, platform }` → `{ removed: true }`.
- `social.tiktokCreatorInfo` (Editor read) `{ acctId }` → `{ creator }` with current creator audience choices and restrictions.
- `POST /api/b/{bid}/social-video`: multipart `{ packId, platform, file }` → `{ ok: true, video }`; Editor + business billing gate + publishing flag, real owned MP4/WebM up to 100 MB, edit lock. Stored `post.video` replaces still media for publication.
- `social.compress` `{ sid }` → `{ compressed: number }`
- `social.devSimulate` `{ acctId, what: 'expire' | 'lapse' }` → `{ ok: true }` (`RADAR_DEV_STUBS=1` only)
- Changed existing actions:
  - `social.auto` accepts `auto.post: 'library'|'schedule'`. `'schedule'` needs a live account.
  - `social.text`, `regenText`, `regenImage`, `style`, `brief.item`, `brief.rewrite` and `brief.visuals` refuse with `COPY.lockedEdit` (409 `locked`) while the post is locked.
  - `brief.item` refuses `st` or `pl` changes while scheduled (`COPY.unscheduleFirst`).

### Job kinds and cron
- Accepted Instagram/TikTok/YouTube operations persist a private `payload.providerRef` and remain `sending`. Worker recovery resumes the existing operation; ambiguous creates are never automatically reinitialized. The public projection contains no token/reference payload.
- `social.send` (ref = sid, payload `{ pubId }`, `maxAttempts: 1`): sends one claimed pub, or verifies a stuck one. No UI progress, because the UI reads `pub` from the workspace.
- Cron `social.publisher` (every minute): enqueues due rows, fails rows more than 24 h late as `stale`, and re-checks stuck `sending` rows.
- Cron `social.tokens` (once per account per day): token refresh.
- `social.autoRun` (existing) also schedules eligible X, LinkedIn and Instagram posts when `auto.post === 'schedule'`.

### Components (frontend, `src/features/social/channels/*`; all read `useApp()`)
- `SocialAccounts()` is the Settings section body.
- `ConnectSocial({ ch: SocialChannel | null, open: boolean, onClose(): void, onConnected?(a: SocialAccount): void, reconnect?: SocialAccount | null })`
- `PublishBox({ pack: SocialPack, k: Platform, post: SocialPost, nImg: number, onCopy(): void, onDownload(): void })`
- `ScheduleModal({ open, onClose, title: string, sub?: string, initial: { date, time }, onSave(v: { date, time }): void, extra?: ReactNode, acct?: SocialAccount | null, lockTime?: boolean })`. `lockTime` disables the time select (held posts can move by day only). With `acct`, shows `expiryNote(acct, B.tz)` as a warn Status when `expiresBefore(acct, dueMs)`.
- `src/client/laterQueue.ts`: the pure queue behind `actLater` / `flushLater()` on `useApp()`. `flushLater` covers `actLater` only; the Daily Brief sends its own pending edit (`brief.item {edit}`) before `social.postNow` / `social.schedule`.
- Settings accepts `?social=1` (scrolls to Social accounts); Connect/Reconnect links elsewhere use it.
- `packPanelState`: `posted` wins over `not_connected`, so a published post keeps its history ("As {account}", View on) after a disconnect. The panel must render it when the account is gone (use `pub.acctLabel` when the account is gone; omit the "As …" line if that is empty too).
- `ScheduleAll({ pack: SocialPack })` renders nothing unless `showScheduleAll`.
- `SocialChip({ it: SocialItem, onOpen(it: SocialItem): void, compact?: boolean })`. The drag payload is `it.id` (the sid). A tap on `pointer: coarse` opens Move post.
- `WeekStrip()` is the Dashboard "This week" body.
- `LogoLabel({ k: string, children })`
- Hooks and helpers in `useSocial.ts`:
  - `useNowMs()` gives `Date.now()` corrected by `B.now`, re-rendering every 30 s.
  - `moveSocial(app, sid, date)` runs a client-side `moveCheck`, toasts, then calls `social.move`.
  - `openSocial(go, it)` routes to the pack (`go('social', { pack, plat })`) or the Brief (`go('brief')`).
- `useApp().flushLater(): Promise<void>` sends pending autosaves now. Call it before `postNow`, `schedule` or `scheduleAll`.

## Gating, anonymous onboarding and billing (`.factory/marketing-trial-gating/architecture.md`)

Types live in `src/lib/types.ts` (`SubStatus`, `DraftStep`, `OnboardingState`, `DraftSummary`, `PendingProfile`, `BillingState`, `TrialPageProps`, `OnboardingStageProps`, `AuthResult`) and constants in `src/lib/billing.ts`. `RADAR_BILLING` off reproduces the old behavior for signed-in users.

### Server guards (pages call only these; `src/server/billing/guard.ts`)
- `trialGuard()` → `{ redirect }` | `{ props: TrialPageProps }` — no user → `/signup`; access → `/dashboard` (`?saved=profile` when it committed a saved draft).
- `startGuard(domain?)` / `onboardingGuard(domain?)` → `{ redirect }` | `{ props: OnboardingStageProps }` — `/start` is for guests (a real user goes to `/onboarding`); `/onboarding` without a user goes to `/start` (guest cookie) or `/signup`.
- `signupContext()` → `{ pending: PendingProfile | null }` — the Signup pending variant when this browser's guest has a **saved** draft.
- `resolveEntry(user)` — used by `(app)/layout.tsx`: renders, or redirects to `/onboarding` (no business, or a draft not saved) or `/start-trial` (saved draft or owned business without access). A guest on an app route goes to `/signup`.

### Auth endpoints
- `POST /api/auth/signup` `{ name, email, turnstileToken, next? }` → generic `{ ok: true, verificationRequired: true }`. Creates no session and does not claim the guest draft. Password is chosen by the mailbox holder after confirmation.
- `POST /api/auth/verification/resend` `{ email, turnstileToken, next? }` → the same generic response for unknown, verified and unverified addresses. Sends only to unverified accounts within shared IP/email/global budgets. Also provides existing password-account recovery without the old password.
- `/verify-email#token=<opaque>` → explicit password setup form; client scrubs fragment immediately. GET never verifies an account. `POST /api/auth/verify-email` `{ token, password }` consumes an unexpired, single-use token, verifies mailbox ownership, replaces the password, revokes old sessions/tokens, then claims this browser's guest draft and returns `{ ok: true, next }`. Invalid/expired/reused links return `400 verification_invalid`.
- `POST /api/auth/signin` `{ email, password, next? }` → `{ ok: true, next }` for verified password accounts. Unverified legacy accounts must complete email confirmation before authenticated access. Session/draft/invite access requires verified identity.
- Google requires a verified provider identity and looks up the stable Google subject. Matching email alone never merges accounts; conflicting identities return `/signin?error=google_link`. Existing Google accounts retain Google access; legacy attached passwords are revoked by migration. Dev stub (not production): `/api/auth/google/start?dev_as=<email>`.
- Signup and resend always share10/IP/hour,3/address/hour and300global/hour mail budgets, plus their route IP limits. Default protection is rate-only. `RADAR_SIGNUP_TURNSTILE=1` additionally requires server-validated Turnstile with action `turnstile-spin-v2` and hostname matching APP_URL; enabled bot protection never silently falls back. Missing production mail configuration always fails closed. Missing/invalid human check → 403; limits → 429; unavailable provider/config → 503.
- `POST /api/auth/signout` clears the session and guest cookie. Password verification and successful Google sign-in claim guest drafts; pending signup does not.

### Business endpoints
- `POST /api/b` `{ domain, turnstileToken? }` → `{ ok, id, guest }` — creates a guest when nobody is signed in (429 `rate_limited`, 403 `human_check_failed`). Same domain as the draft: reset, keep Search Console; another domain: also clears GSC, crawl pages and `onboarding`.
- `/api/b/:bid/act`, `/workspace`, `/events`: + **402 `subscription_required`** (owner without access, billing on; the client goes to `/start-trial`) and 404 for a guest outside its own draft. A guest's draft accepts only `onboarding.analyze|step|save|finish`, `profile.update`, `job.get`, `gsc.properties`, `gsc.connect` (else 402).
- `GET /api/b/current?id=<bid>&next=<path>` → 303 to `next` (a same-site page path; otherwise `/dashboard`) after making `bid` current. Server components that commit a profile (`trialGuard`, the `(app)` layout's self-heal) redirect through it, because they can't set cookies. 401 / 404 (not a member) / 402 (locked) as `POST /api/b/current`.
- `BusinessSummary.access` (`false` = hidden from the switcher, never current) and `Workspace.onboarding` are always set by the server; clients treat an absent `access` as `true`.

### Billing endpoints (`src/app/api/billing/**`; errors are `{ ok: false, error, code }` with user copy)
| Call | Success | Error codes |
|---|---|---|
| `GET /api/billing/state` | `BillingState` (bare, no `ok`) | 401 |
| `GET /api/billing/overview` | `BillingOverview` for the signed-in user's account, including persisted dates, cancellation state and `canManage` (bare, no `ok`) | 401 |
| `POST /api/billing/portal` | `{ ok: true, url }`, a fresh Stripe-hosted portal session for the caller's stored customer | 401; forbidden origin (403); `no_subscription` (409); `rate_limited` (429); `billing_unavailable` (503) |
| `POST /api/billing/start` `{ paymentMethodId }` | `{ ok, clientSecret, paymentIntentId, trialEnd }`, or `{ ok, activated: true, state }` when an earlier $1 already succeeded | `already_active`, `restart_required`, `trial_used`, `payment_processing` (409); `invalid_payment_method` (400); `rate_limited` (429); `billing_unavailable` (503) |
| `POST /api/billing/restart` `{ paymentMethodId }` | `{ ok, clientSecret, subscriptionId }`, or `{ ok, activated: true, state }` | `already_active`, `not_lapsed` (409); 400; 429; 503 |
| `POST /api/billing/confirm` `{ paymentIntentId }` \| `{ subscriptionId }` | `{ ok, state }` with `state.access === true`; sets `radar_biz` to the business just committed | `not_yours` (403); `payment_not_succeeded` (409: not active yet; retry, then poll state); `activation_failed` (502) |
| `POST /api/billing/webhook` | Stripe only (signature) | 400 bad signature or no secret; 500 handler failure |

- The client always passes `payment_method` to `confirmCardPayment` (a restart against an open invoice doesn't use the subscription default).
- Overview and portal are account-scoped, independent of selected business, membership and billing enforcement. No client customer ID or return URL is accepted. Responses are private and uncached; overview contains no Stripe identifiers. Complimentary payers retain management access. Settings → Billing and the restart screen share the management action; the server chooses a fixed Radar return path. Portal session URLs contain bearer secrets and must never be logged or stored.
- New trial/restart payments await successful validation of the configured price: active, recurring, licensed, per-unit, $50 USD, month, interval count one. Failed or mismatched prices return 503 before customer/payment creation. Portal access does not depend on price validation.
- `trialEnd` comes from the server (now + 72 h, to the second) and never changes after start; show `state.trialEnd` after confirm.
- `state.dueTodayCents` in restart mode is what the restart will charge: the open invoice's `amount_due` (`past_due`, `unpaid`, an unpaid restart), else $50 less any unused credit ($49 when the trial was canceled before its first invoice). Show it on the button and timeline.
- Events: `trial.started`, `trial.payment_failed`, `sub.status_changed`, `onboarding.claimed`, `onboarding.draft_replaced`, `business.onboarded` (from `commitDraft`, the only path to an active business). They carry ids and enum props only.

### Stub provider (`RADAR_DEV_STUBS=1`, no `STRIPE_SECRET_KEY`, never production; `state.provider === 'stub'`)
- PaymentMethod ids are minted by the client stub: `pm_stub_<succeed|decline|3ds>_<last4>`; the fingerprint is `fp_stub_<last4>`, so **one trial per card number per database** (use another Luhn-valid number for the next account, or get `trial_used`).
- `POST /api/billing/dev/confirm-intent` `{ paymentIntentId, outcome: 'succeed'|'decline'|'auth_fail', webhook?: boolean }` → stripe-js `{ paymentIntent: { id, status } }` | `{ error: { type, code, decline_code?, message, payment_intent } }` (HTTP 200). The PaymentIntent id is `clientSecret.split('_secret_')[0]`. `decline` (or a `decline` card) → `type: 'card_error', code: 'card_declined'`; `auth_fail` → `code: 'payment_intent_authentication_failure'`. `webhook: true` also delivers the events Stripe would send, through the real handlers (the "tab closed after paying" path).
- `POST /api/billing/dev/simulate` `{ status }` → `{ ok, state }` — moves the account's subscription (`past_due`/`unpaid` open a $49 invoice: $50 less the $1 credit; `active`; `canceled`) and runs the webhook path. Stub state is in memory: a dev server restart forgets subscriptions (`simulate` then answers 409 `no_subscription`).
- Both dev endpoints answer 404 unless the stub is the provider.
- The stub deliberately does not emulate a hosted portal. Its overview reports `canManage: false`, and portal requests return 503. Use a real Stripe sandbox to verify hosted card updates, invoices and cancellation.

### Server helpers other areas may call
- `ownAccess(user)`, `bizAccess({ ownerId })`, `accessSummary(uid)` — `src/server/billing/access.ts`. A guest never has access.
- `commitDraft(bid, q?, later?)`, `draftOf(ownerId)` — `src/server/billing/draft.ts`.
- Background jobs for an active business whose owner has no access finish as `{ skipped: 'no_access' }` (`src/server/jobs/queue.ts`); `social.send` is exempt.

### Custom image direction

- `social.regenImage { packId, platform, prompt? }` and `article.regenerateImage { entryId, prompt? }` accept trimmed, nonempty custom direction of at most 1000 characters. `brief.visuals` accepts the same optional `prompt` (`null` clears it for automatic visuals). Omitted prompts preserve the previous saved direction; older callers remain valid.
- Social direction is per platform (`SocialPost.imagePrompt`). Regeneration and style changes reuse it. Only image fields change after the file is stored; concurrent post text, other platforms, copy history and publication state are preserved. A request token prevents stale image completion, including overlapping style changes.
- Article cover direction uses the existing `Article.img.prompt`. `Generate from prompt` flushes autosave and explicitly requires model generation, including for template styles. A successful custom cover persists `img.modelRequired`; subsequent cover/body regeneration and cover rerenders during drafting retain strict mode. Cover mutation refuses active body-image jobs as well as scheduled/published/pending-publication states.
- Who wrote the cover direction: `img.promptBy` is `'radar'` (the direction step; drawn as a literal scene and replaceable) or `'owner'` (a person; sent to the model as written, never rewritten, and appended to every body-image request as the overall look). `article.save` sets `promptBy: 'owner'` when the submitted prompt differs from the stored one and `altBy: 'owner'` when the alt differs; Radar then leaves that alt alone. The creation default is the exception, because a tab or older bundle that missed the draft still sends it: a submitted prompt equal to it never replaces a direction with `promptBy: 'radar'`, is never marked the owner's, and over a direction a person typed is stored with `promptBy` removed. The workspace sends only the image field that was edited (`src/features/article/autosave.ts`). An article with no `promptBy` counts as the owner's unless its prompt is exactly the creation default `'Calm, editorial image about ' + kw` (`coverDirectionIsOwners` in `src/lib/articleImages.ts`).
- `article.regenerateImage` without a prompt, on a drafted article in a model style whose direction is not the owner's, takes the cover direction and alt from the article's current text (`imageDirections`, at most one text call within 20 s) and saves `promptBy: 'radar'`. A supplied prompt counts as typed only when it differs from the stored direction (whitespace aside) or the stored direction is already the owner's; the Media field is prefilled, so `Generate from prompt` can send back text nobody typed. An untyped prompt sets neither `promptBy: 'owner'` nor `modelRequired`: a drafted article takes the contextual direction in any style, an undrafted one keeps its direction as stored, and the model is required for that request only. With a typed prompt, an alt that is not the owner's (`altBy`) becomes the neutral `Illustration for {title}`, since the alt Radar wrote described its own scene. On a model style it is strict whoever wrote the direction: it never stores the brand template, and on failure the previous cover is kept and the error is returned. Template styles (Branded graphic, Infographic) draw a new variation from the title and run no direction step.
- On a cover that is a real picture (`realCoverOf(img)` is not null): a style change in `article.save` renders nothing and moves `img.urlKey` to the new `style:seed`, so the picture stays; the style applies to body images and to the cover a switch back would generate. `article.regenerateImage` is "Use a generated cover instead": same input and return value, the generated cover replaces the picture, `img.real` is removed and `img.noReal: true` is set. The direction is chosen as above. With a model style it is strict, and on failure the picture is kept and the existing error returned; with Branded graphic or Infographic the result is that template. The alt becomes the direction step's alt when directions were resolved, otherwise the neutral `Illustration for {title}`, unless the alt is the owner's.
- Placeholder cover: when a model-style cover is rendered without strictness (a draft's first cover, a style change in `article.save`, the publisher's late render) and no image model delivers, the brand template is stored and `img.placeholder { reason: 'unavailable' | 'failed', at }` is set. The next render that is not a fallback removes it. The publisher publishes a placeholder cover, and an article with no body images, as they are; its late render writes `img.url`, `img.urlKey` and the mark in one statement.
- Custom requests always invoke an image model. Missing configuration, provider failure or storage failure cannot be reported as a successful template render. Previous complete media remains available; unavailable-generation errors are user safe and distinct from retryable generation failures. Generated named subjects may differ from the real subject. A real picture comes only from the business's own site (Real covers, content area); there is no upload from the owner's computer, no picture from any other host, and no reference image is sent to an image model.
- Brief custom visuals persist direction, pending style/count, a unique request token and exact job ID. They replace the previous complete image set atomically after all requested images are stored. Partial failures retain the complete prior set and retry direction. Request/seed and worker-attempt checks reject stale output; the workspace projects expired or failed referenced jobs into a recoverable state even after the recent-jobs feed ages out. Change request and Remove remain available during generation.
- Image generation actions remain Editor writes scoped to the active business. Publication locks are checked before generation and before committing the result. Input cannot replace stored media URLs, metadata or request identity.

## Marketing Autopilot

- `settings.autopilot` `{ enabled: boolean }` · `settings.autopilotRun` `{}` — Owner-only marketing delegation and an immediate program check. Defaults off; enabling starts the worker program. `B.autopilot` exposes `{ enabled, enabledAt, lastRunAt, lastError, summary? }` without internal authorization identifiers.
- `autopilot.run` — business-scoped program coordinator. Internal activation provenance guards autonomous calendar/article/social work; disabling or re-enabling revokes earlier activations. Existing manual and independently enabled automation remains separate. See `.factory/autopilot/architecture.md`.

## Writing instructions (`.factory/writing-instructions/architecture.md`)

- Stored sparsely in `businesses.ai.instructions` (`{ [set]: text }`); no column, no migration. `settings.instructions` and `settings.ai` each merge their own key in one SQL statement, so concurrent saves never erase each other. Rows without the key read as no instructions.
- `AiInput.instructions?: { surface: 'article' | 'social' | 'community'; platforms? }` (`src/server/ai/instructions.ts`). `ai.run` resolves the saved sets from the same `businesses.ai` row it reads for the model and appends one delimited block to the end of `system`: `all` → content type → each listed platform. With nothing applicable, `system` is passed through unchanged. Only these sites set it: `article.draft`, `article.meta`, `article.rewrite`, `suggestions.refreshDraft` (`article`); `social.post` (`social` + its platform); `brief.reply`, `brief.brand` (`community` + thread platform); `brief.posts` (`social` + requested feed platforms); `brief.rewrite` (by item kind and platform). Planning, research, fact-check, image, visibility, backlink, support and email calls never set it.
- Instructions never reach `Profile`, `profileContext`, number allow-lists, job payloads, `ai_calls` or `events`. Deterministic cleaners (`social/rules.ts`, `brief/rules.ts`, article number checks) run unchanged after generation.
- Dev stubs: `stubRun` prints `[ai:stub] <purpose> received workspace writing instructions` followed by the block (development only).

## Delete a business (2026-11, `.factory/delete-business/architecture.md` §9)

Shared, isomorphic: `src/lib/deletion.ts` (`DELETE_RETENTION_DAYS = 7`, `DELETE_RETENTION_HOURS = 168`, `domainMatches(typed, domain)`,
`FLASH_KEY`) and, in `src/lib/types.ts`, `DeletedBusiness`, `DeleteBusinessResult`, `RestoreBusinessResult`, `Me.deleted`,
`OnboardingStageProps.deleted`. `BusinessSummary.status` and `Workspace.status` never carry `'deleted'`.

- **`POST /api/b/:bid/delete { domain }`** → `{ ok, data: DeleteBusinessResult }` (`{ id, name, domain, deletedAt, purgeAt, nextId }`),
  and `radar_biz` is set to `nextId` when there is one. Owner only, same-origin, never a guest. Errors: 400 `domain_mismatch`,
  400 `invalid`, 401, 402 `subscription_required` (a locked business), 403 `forbidden`, 404 `not_found`, 404 `business_deleted`
  (already deleted: treat as done), 409 `not_active` (a draft).
- **`POST /api/b/restore { id }`** → `{ ok, data: RestoreBusinessResult }` (`{ id, name, open }`), and `radar_biz` is set to the id when
  `open`. `open: false` = restored but locked for no subscription. Owner only; a repeat answers 200. Errors: 400 `invalid`, 401, 403
  (cross-site), 404 `restore_not_found` (unknown, not the owner, a draft, already wiped), 410 `restore_expired` (its `purgeAt` has passed,
  whether or not the wipe has run).
- **`GET /api/me`** → `Me` with `deleted: DeletedBusiness[]`: the caller's own deleted businesses whose `purgeAt` is still ahead, newest
  delete first. `businesses` never contains a deleted business, for anyone.
- **Every `/api/b/:bid/…` route** answers 404 `{ code: 'business_deleted', error: 'Business wasn’t found.' }` to a member of a deleted
  business, and the ordinary 404 `not_found` to anyone else. The event stream sends the delete's `rev` and then ends.
  `GET /api/b/current` redirects to `/dashboard` instead.
- **Server only**: `deleteBusiness`, `restoreBusiness`, `listDeleted(userId)` from `@/server/deletion`; `businessDeleted()`,
  `isBusinessDeleted(bid)` from `@/server/deletion/state` (imports only the database and the error type).
- **Jobs and cron**: a job of a deleted business ends `done` with `result: { skipped: 'deleted' }`. Cron `business.purge` (hourly, from
  minute 23) enqueues job `business.purge` (no business id, singleton, one attempt), whose result is
  `{ due, wiped, failed, filesDeleted, filesKept }`, or `{ skipped: 'off' }`, or `{ blocked: 'too_many_due', due }`.
- **Storage**: `deletePrefix(bid, keep): Promise<{ deleted, kept }>` and `keptKey(bid, url)` in `src/server/services/storage.ts`;
  `publishedImageKeys(bid, rows)` in `src/server/deletion/keep.ts`.
- **Email**: lifecycle type `business_deleted`, data `{ deletedBusiness: { id, name, domain, deletedAt, purgeAt } }`, event key
  `business-deleted:<bid>:<deletedAt>`.

## First five optimizations (2026-11)

Design and reasons: `.factory/first-five-optimizations/architecture.md`.

- **Client version header.** The app sends `x-radar-client: 2` on every request. Without it a request is a legacy tab and gets the pre-change responses (`GET /workspace` and write replies carry whole articles; write replies are `{ ok, data, workspace }`). Remove the legacy branch one release after deploy.
- **`POST /api/b/:bid/act { action, input, reply?: 'rev' }`.** Read → `{ ok, data }`. Write with `reply: 'rev'` → `{ ok, data, rev }` and no workspace is built (every debounced `actLater` save). Other writes → `{ ok, data, rev, workspace }`. `bump(bid)` returns the new revision.
- **Articles.** `B.articles[entryId]` is an `ArticleSummary { generated, outline, v }` (`v` = `articles.updated_at` in ms). The body loads with read action `article.get { entryId }` → `{ article, v }` through `useArticle(entryId)` (`src/client/articles.ts`; rules in `src/client/articleSync.ts`). `article.save` and `article.source` return `{ ok, v, prev }`. `AppCtx.busy()` is true while a save is queued, flushing or in flight; never apply fetched article data while it is. `B.jobs[].progress` of a finished `article.draft` job carries no `blocks` or `partial` (`jobProgress` in `server/workspace.ts`); the live stream comes from the SSE `job` event and from running jobs.
- **Activity signal.** `businesses.last_active_at` is written at most hourly by a non-read action, the read action `app.seen {}` (pinged by `useSeenPing` on mount, business switch and navigation) and the `/email/open` and `/email/learn` links. `GET /workspace`, other reads, SSE, jobs and guests never write it. Tiers and cadence live in `src/server/idle.ts` (`activityTier`, `cadenceDue`): active < 7 days (or Autopilot on, or committed < 7 days ago), idle 7–30, dormant 30+.
- **Gated crons.** `brief.rescan` runs for active businesses only and only when `brief_days.acted_at` is later than the day's newest `brief.scan` job (an item was copied, marked posted, skipped, or scheduled/posted from Radar). `social.auto`: idle at most once per 7 days, dormant paused. `visibility.nightly` (the cron keeps its name) is weekly since 2026-11-10. It enqueues one full `visibility.run` (payload `{}`), inside 02:00–05:59 business time and at most once per business-local day, when, counting from the business's newest `visibility.run` that counts, either (a) it is the business's Sunday and that run was created 2 or more business-local calendar days ago, or (b) that run was created 8 or more such days ago or there is none in the last 10 days, on any weekday (a missed, failed or empty Sunday is caught up the next night). A run counts when it has no `promptIds`, is not `failed` (queued and running count), and did not finish with result `total > 0` and `collected = 0`. `visibility.run` result is now `{ total, collected }`: cells in scope and how many got a new measurement in that run (a result without `collected`, from before this change, counts); `visibility.collect` result stays `{ status }`. Active, idle and Autopilot alike, dormant paused (`visibilityDue`, `VIS_WEEKDAY`, `VIS_SKIP_WITHIN_DAYS`, `VIS_OVERDUE_DAYS`, `VIS_LOOKBACK_DAYS` in `src/server/idle.ts`). `RADAR_VISIBILITY_CADENCE=nightly` restores the earlier rule (active every night, idle at most once per 7 days). `visibility.addPrompt` now also enqueues `visibility.run` with `{ promptIds: [id] }` (singleton `vis-prompt:<id>`); its response is unchanged. A returning business gets one `visibility.run` if none started in 24 h; that run takes the day's `vis:<bid>:<date>` mark, so the cron does not add a second one the same night, and being a full run it counts for the rule above. `brief.scan` result `skipped` gains `'no_slots'` (background rescans with no reply slot left read no source). `visibility.collect` makes no extraction call when the answer cannot name the business, and a run bumps the revision once.
- **First run.** `commitDraft` writes `onboarding.firstRun` and starts `calendar.generate`, a first `brief.scan` and `visibility.run`. `B.firstRun { at, items: FirstRunItem[] }` is present while one is queued, running or failed (up to 7 days); the Dashboard shows `FirstWeek`. Actions `firstRun.retry { key }` → `{ jobId | null }` and `firstRun.dismiss {}` (Editor).
- **Billing.** `billing_accounts.past_due_at` is set on `active → past_due` only. `accountGrants(a, now)` includes grace: `RADAR_PAST_DUE_GRACE_HOURS` (default 48, `0` = none). `B.billing { payer, graceEndsAt?, trialEndsAt? }` feeds `GraceBanner` and `TrialChip`; `BillingOverview.graceEndsAt` is present only during grace. Dev route `POST /api/billing/dev/simulate` accepts `pastDueHoursAgo` (stub only).
- **Activity.** Notifications are kept 30 days. `activity.list { before?: id, limit? ≤ 50 }` → `{ items: ActivityItem[], unread, seenAt }` (Viewer); `activity.seen {}` moves the member's `members.activity_seen_at` cursor and does not bump the revision. `B.counts.activityUnread`; `B.failed { calendar, drafts }` holds the newest failed `calendar.generate` / `article.draft` job per item until a later run replaces it.
- **Navigation.** `go(page, params, { replace?, scroll? })`. Calendar state is in the URL: `/calendar?view=list&filter=<key>&open=<entryId>` (defaults omitted). `go('article', { id, back })` adds `?back=`; only `/calendar…` and `/dashboard…` are accepted.
- **Toasts.** Tone `bad` stays until dismissed and is announced with `role="alert"`; others keep 4.2 s and `role="status"`.
- **CSS.** A stylesheet imported only by a page under `(app)` remounts `AppProvider` on first load. Put screen CSS in `radar.css` or import it from `AppShell.tsx`.

