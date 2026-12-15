# Launch checklist — running Radar as a live product

Everything you need to create, configure and provide. Env var names match `.env.example`.
`{APP_URL}` = your production URL. Radar's production URL is **`https://radar.thally.io`** (set `APP_URL` to exactly this on web and worker), so e.g. the X callback is `https://radar.thally.io/api/oauth/x/callback`.

---

## 1. Infrastructure (required)

- [ ] **Domain** for the app (e.g. `app.yourdomain.com`) and a **sending domain** for email.
- [ ] **Postgres 16** — managed (Neon, Supabase, Railway, RDS…). → `DATABASE_URL`
- [ ] **Host with two always-on processes** (Railway, Render, Fly.io, a VM…):
  - Web: `npm run build && npm start`
  - Worker: `npm run worker` (jobs + the minute scheduler — drafting, publishing, Brief scans, GSC sync, AI visibility, link checks, auto packs)
  - Not a fit: serverless-only hosting (e.g. Vercel alone) — the worker must run continuously. You can put the web on Vercel and the worker elsewhere, sharing the DB.
- [ ] **Object storage** (logos, generated images) — S3, Cloudflare R2 or any S3-compatible bucket with public read on objects. → `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT` (R2/others), `S3_PUBLIC_URL`, plus `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`. Local disk only works on a single persistent server.
- [ ] Core env: `APP_URL`, `RADAR_SECRET_KEY` (generate: `openssl rand -base64 48` — keep it forever; it decrypts stored tokens), `NODE_ENV=production`. Make sure `RADAR_DEV_STUBS` is **unset/0**.
- [ ] Run `npm run db:migrate` on every deploy.
- [ ] Use `/api/health` for deployment readiness. It checks Postgres and returns only 200/503 with `{ok}`. This does not replace an external uptime monitor. Reconcile any Railway dashboard healthcheck override with `railway.web.json`.
- [ ] Budget Postgres connections across processes: default `DB_POOL_MAX=10` per web/worker process, plus migration/admin headroom. Checkout is bounded to five seconds. Confirm `max_connections` before increasing replicas or worker concurrency.
- [ ] Verify scheduled private backups and a restore drill. The current Hobby workspace rejected Railway native backup scheduling; the owner is arranging a private destination. A manual local snapshot and successful isolated restore do not provide scheduled offsite recovery.
- [ ] `CRAWLER_USER_AGENT` — point the URL at a real page describing the Radar bot (e.g. `RadarBot/1.0 (+https://yourdomain.com/bot)`).

## 2. Google — sign-in + Search Console (required)

- [ ] Google Cloud project → enable **Google Search Console API**.
- [ ] OAuth consent screen: app name, logo, support email, privacy policy + terms URLs, authorized domain.
- [ ] Scopes: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/webmasters.readonly`.
- [ ] OAuth client (Web application). Authorized redirect URIs:
  - `{APP_URL}/api/auth/google/callback`
  - `{APP_URL}/api/oauth/gsc/callback`
- [ ] → `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- [ ] **Submit for Google verification.** `webmasters.readonly` is a sensitive scope: until verified, only listed test users (max 100) can connect, and they see an "unverified app" warning.

## 3. AI models (required — at least the defaults)

Standard writing defaults to Claude Opus 5.5 and web research to Claude Sonnet 5.5. A saved model in Settings → AI models takes precedence over the deployment default. Configure all three direct providers to support every option.

Radar also picks the model by task (`src/server/ai/tiers.ts`), whatever Settings shows: scoring, classification and extraction calls run on a small model (Claude Haiku 5.5, then GPT-6 Luna, then Grok 4.7) at low reasoning effort and never read a business's choice; article drafts, refresh drafts and calendar topics ask Claude Fable 5.2 first, then GPT-6 Astra, then the standard model, unless the business picked a model other than the default.
- [ ] **OpenAI** API key (also used for Photography/Illustration images and the ChatGPT visibility column) → `OPENAI_API_KEY`
- [ ] **Anthropic** API key (also the Claude visibility column) → `ANTHROPIC_API_KEY`
- [ ] **xAI** API key (Grok models + the Grok visibility column) → `XAI_API_KEY`
- [ ] Verify model ids against your live keys (DIVERGENCES #4); override with `AI_MODEL_MAP` if any differ. Image model: `OPENAI_IMAGE_MODEL` (default `gpt-image-2.5-flare`).
- [ ] Set billing limits/alerts on each provider. Cost per call is logged in the `ai_calls` table (`task` is `writing`, `research`, `utility` or `premium`; prices in `src/server/ai/prices.ts`, read from the provider pages on 2026-11-10; a model with no listed price logs a null cost).
- [ ] **Claude Fable 5.2 on the direct Anthropic route** needs 30-day data retention on the Anthropic organization. A zero-retention organization gets `400 invalid_request_error`; the call then moves to GPT-6 Astra and the failed attempt shows in `ai_calls` (`model = claude-fable-5.2`, `provider = Anthropic`, `ok = false`). Fix the retention setting or set `RADAR_AI_PREMIUM_MODEL`.
- [ ] Model tier switches (all optional, environment only, same values on web and worker): `RADAR_AI_TIERS` (`off` restores the routing before tiers: writing default GPT-6 Sol, no effort setting; `premium` turns utility off; `utility` turns premium off), `RADAR_AI_UTILITY_MODEL`, `RADAR_AI_WRITING_MODEL`, `RADAR_AI_RESEARCH_MODEL`, `RADAR_AI_PREMIUM_MODEL`, `RADAR_AI_PREMIUM_FALLBACK`, `RADAR_AI_PREMIUM_EFFORT` (default `medium`), `RADAR_AI_EFFORT` (`off` = never send a reasoning-effort field). Watch `ai_calls` rows with `task = 'utility'` or `'premium'` and `ok = false` after the first deploy.
- [ ] Spend records: AI Visibility engine requests, image-model generations and Perplexity searches now write `ai_calls` rows (`task` = `visibility`, `image`, `search`), so `sum(cost_usd)` by `task` and `purpose` covers them. A null `cost_usd` means the route reported no cost and the model has no listed price, not that the call was free. `RADAR_SOCIAL_PACK_IMAGE=per_platform` restores one image generation per platform in a social pack (default: one per pack).
- [ ] *(Optional, recommended)* **OpenRouter** API key → `OPENROUTER_API_KEY`. Makes OpenRouter the first route for every AI call, image and AI Visibility check; the direct keys above become automatic fallback (and can be left out — models then run on OpenRouter only). Keep `PERPLEXITY_API_KEY` (§5) even with OpenRouter: Daily Brief's Reddit/LinkedIn/Quora/X search calls Perplexity's Search API directly (without it, the Brief falls back to the research model's web search, which finds fewer real threads). Optional overrides: `OPENROUTER_MODEL_MAP` (catalogue id → OpenRouter id, `""` disables one), `OPENROUTER_IMAGE_MODEL` (default `google/gemini-nano-banana-2.1`), `OPENROUTER_VIS_MODELS` (engine → model). Set a credit limit on the OpenRouter key; `ai_calls.provider` reads `openrouter` for calls it served.

## 4. Data providers

- [ ] **DataForSEO** (keyword volume, difficulty, related keywords, competitor gaps) — required for the calendar and keyword estimates. → `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD`. Without it, keywords stay "Estimating…".
- [ ] **YouTube Data API v3** — enable in the same Google Cloud project, create an API key (restrict it to that API). → `YOUTUBE_API_KEY`
- [ ] **Open PageRank** (free 30k domains/month, backlink authority) — now run by Keywords Everywhere: sign in at keywordseverywhere.com/openpagerank and create an Open PageRank key (`opr_live_…`; old DomCop keys no longer work) → `OPENPAGERANK_API_KEY`

## 5. AI Visibility engines

ChatGPT, Claude and Grok reuse the keys from §3. With `OPENROUTER_API_KEY` set, all five engines (Perplexity and Gemini included) are asked through OpenRouter first, so the two keys below become fallbacks for the visibility columns. `PERPLEXITY_API_KEY` is still used directly by Daily Brief search either way (§3). Add:
- [ ] **Perplexity** API key → `PERPLEXITY_API_KEY`
- [ ] **Google Gemini** API key (AI Studio) → `GEMINI_API_KEY`
- [ ] Check the queried model ids: `VIS_CHATGPT_MODEL`, `VIS_PERPLEXITY_MODEL`, `VIS_GEMINI_MODEL`, `VIS_CLAUDE_MODEL`, `VIS_GROK_MODEL`.
- Grok answers through OpenRouter use [Exa web search](https://openrouter.ai/docs/guides/features/server-tools/web-search) for `x-ai/` models. Each question allows two searches with up to five results each and 1,500 characters of excerpts per result. The direct xAI route uses [native search with a two-turn limit](https://docs.grok.com/developers/tools/tool-usage-details) and parallel tool calls disabled. The two routes can return different sources. These limits bound search work and actual costs vary. Compare `visibility.collect` costs, answer completion and citation coverage by provider after rollout. Direct Grok uses the [reported charge](https://docs.grok.com/developers/cost-tracking) when available and falls back to the token estimate.
- Collection schedule: once a week per business, on its Sunday night (02:00–05:59 in the business's timezone), so the Monday report email covers the same week. The Sunday run is skipped only when a full run (the first run, a catch-up on return) started on the Saturday before or earlier that Sunday. If a Sunday is missed (the worker was down), its run fails, or its run collects nothing because every assistant failed (for example a provider account out of credit), the business is collected on the next night it is 8 or more days since its last full run that collected anything, normally Monday, and the following Sunday runs as usual. A business whose runs keep failing or coming back empty is tried once a night, so a provider outage shows up as one `visibility.run` per business per night with result `{ total, collected: 0 }` until it is fixed. A prompt a user adds is collected at once, and "Collect now" still runs one cell on demand. Businesses nobody has used for 30 days are paused. Expect each week's AI Visibility provider spend to land on Sunday. `RADAR_VISIBILITY_CADENCE=nightly` on the worker restores nightly collection without a deploy of new code; the site, the app and the emails say weekly either way.
- Missing keys aren't fatal — those cells show "No data", never "not mentioned".

## 6. Daily Brief sources

- [ ] **Reddit** app (reddit.com/prefs/apps, type "web app"; app-only OAuth) → `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, `REDDIT_USER_AGENT` (format `web:radar:1.0 (by /u/youraccount)`). Commercial use requires Reddit's data API agreement — apply.
- [ ] **X API** project on a paid tier with recent search → `X_BEARER_TOKEN`
- Hacker News needs nothing. LinkedIn and Quora use the research model's web search (needs approval — DIVERGENCES #1/#2).

## 7. Blog connectors (per platform you want to offer)

WordPress (self-hosted), Ghost, Webhook and Framer need nothing from you — users enter their own credentials. For the OAuth platforms, create an app on each and set its redirect URI to `{APP_URL}/api/oauth/{provider}/callback`:

| Platform | Where | Redirect provider | Scopes / permissions | Env |
|---|---|---|---|---|
| Webflow | Workspace settings → Apps & Integrations → create a Data Client app (steps in §7.6) | `webflow` | `sites:read cms:read cms:write` | `WEBFLOW_CLIENT_ID/SECRET` |
| Notion | Notion Developer portal → new **public** connection (steps in §7.2) | `notion` | Read, Update and Insert content; no comments; no user information | `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET` |
| Wix | Wix Studio → Custom Apps → new app (steps in §7.7) | `wix` | Blog, Members, Media, Ricos, site owner email | `WIX_CLIENT_ID/SECRET`, `WIX_SHARE_URL_ID` (required while unlisted) |
| Shopify | Shopify Dev Dashboard (dev.shopify.com/dashboard; steps in §7.5) | `shopify` | `read_content,write_content` | `SHOPIFY_CLIENT_ID/SECRET`, `SHOPIFY_API_VERSION` (default `2026-10`) |
| WordPress.com | developer.wordpress.com/apps → Create New Application (steps in §7.1) | `wpcom` | `global` (Radar sends it; nothing to tick in the app) | `WPCOM_CLIENT_ID`, `WPCOM_CLIENT_SECRET` |
| GitHub (connection type `nextjs`) | GitHub → Developer settings → OAuth App (steps in §7.4) | `github` | `repo` | `GITHUB_CLIENT_ID/SECRET` |

Framer has no OAuth app and no callback: users paste a project URL and API key (§7.8).

Reviews and what works without them:

| Platform | Without review | Review needed for |
|---|---|---|
| GitHub | Works immediately for any user. An organization with OAuth app restrictions must approve Radar first | Nothing |
| Webflow | Any workspace user can install the Data Client app | An optional Webflow Marketplace listing |
| Wix | An unlisted app installs from its share link (`WIX_SHARE_URL_ID`) | A Wix App Market listing |
| Shopify | Dev stores, and custom distribution (one store, or the stores of one Plus organization) | An App Store listing, which Radar's current install flow can't pass (see §7.5) |
| WordPress.com, Notion | Work immediately | An optional Notion Marketplace listing |

A platform whose app isn't configured is hidden from the "Add a blog connection" picker, so nothing shows until its env vars are set on **web and worker**. The callback only matches when `APP_URL` is exactly `https://radar.thally.io`.

### 7.1 WordPress.com

- [ ] Sign in at **developer.wordpress.com/apps** with the WordPress.com account that will own the app, then choose **Create New Application**.
  - **Name:** Radar. **Description:** "Publishes articles you approve in Radar to your WordPress.com site." **Website URL:** `https://radar.thally.io`.
  - **Redirect URL:** `https://radar.thally.io/api/oauth/wpcom/callback` (exact match, https).
  - **Type:** Web.
- [ ] Open the app and copy **Client ID** → `WPCOM_CLIENT_ID` and **Client Secret** → `WPCOM_CLIENT_SECRET`. Set both on web and worker, then redeploy.
- Radar requests the `global` scope so its site picker can list every site the account can publish to. WordPress.com's own docs advise least privilege; a narrower scope would give a single-site token chosen on WordPress.com's consent screen instead.
- Tokens have no refresh token. If WordPress.com expires or revokes one, the connection shows **Needs reconnecting** and the user reconnects.
- WordPress.com shares posts to the site's connected social accounts (Jetpack Social / Publicize) when they're published, as it does for posts published in its own editor.

### 7.2 Notion

- [ ] In the **Notion Developer portal** (app.notion.com/developers/connections, reachable from notion.so/profile/integrations), create a **new public connection**.
  - **Installation scope:** **Any workspace**. This can't be changed later.
  - **Basic information:** name Radar, logo, website `https://radar.thally.io`, plus the privacy policy, terms of use and support email the form asks for (see §9).
  - **OAuth configuration → Redirect URIs:** `https://radar.thally.io/api/oauth/notion/callback`.
  - **Capabilities:** **Read content**, **Update content** and **Insert content**. Leave the comment capabilities off and set user capabilities to **No user information**.
  - No template is needed.
- [ ] Open the **Configuration** tab and copy **OAuth Client ID** → `NOTION_CLIENT_ID` and **OAuth Client Secret** → `NOTION_CLIENT_SECRET`. Set both on web and worker, then redeploy.
- Radar builds its own authorize URL, so it doesn't need the portal's "Authorization URL" field. Listing in the Notion Marketplace is optional and separate.
- Users must choose the database in Notion's page picker during Connect; Radar only sees what they share. Radar finds the title property itself, and also fills a rich-text **Slug** property, a rich-text **Description/Summary/Excerpt/Meta** property and a **Date** property when the database has them. If it has a **Status** (or a select named Status), Radar sets it to **Published** (or the nearest option, such as Live or Done) when it publishes.
- **View post** shows the page's public URL when the page is shared to the web. Otherwise it shows the `notion.so` URL, which only workspace members can open.
- The hero image becomes the page cover, using Radar's public image URL. Notion covers have no alt text.
- Radar uses Notion API version `2026-03-11`, where pages live in a database's *data source*.

### 7.3 Live checks (run once the env is set; dev stubs can't cover these)

Use a throwaway WordPress.com site and a throwaway Notion workspace. Record each result in `.factory/blog-connectors/verification.md`.

**WordPress.com**
1. Settings → Publishing → Add a blog connection → WordPress.com: the popup shows WordPress.com's consent screen, closes, and the site picker lists your sites.
2. **Test connection** succeeds, and the site's Posts → Trash has no "Radar connection test" left behind.
3. **Publish now** on an approved article. Check the post: title, slug, excerpt, headings, lists, links, the YouTube embed and the Sources list. Check the **featured image** and its **alt text** (Media library → the image).
4. Publish a second article with the same slug. The new post gets `-2`, and **View post** opens that URL.
5. A **refresh** entry for a post on that site updates the same post (same URL, no new post).
6. Revoke Radar at wordpress.com/me/security/connected-applications, then **Test connection**. Expect "The authorization expired. Reconnect and try again." A scheduled publish should mark the connection **Needs reconnecting**. Note the HTTP status WordPress.com returned (logged as `[blog.test]`).
7. Note in `verification.md` whether a connection still works after 2–3 weeks (whether code-flow tokens expire).

**Notion**
1. Add a blog connection → Notion. In the page picker, share one database. The Radar picker lists it by name.
2. **Test connection** succeeds and leaves only a trashed "Radar connection test" page.
3. **Publish now** on an article longer than 100 blocks. The page has the title, Slug, Description, Date and Status = Published, headings, bullets, the video, and Sources with links. The cover shows the hero image.
4. **View post** opens the notion.so page. Then share the database to the web, publish another article, and confirm **View post** shows the public URL.
5. A **refresh** entry whose URL ends in a page's Slug (or a notion.so URL) updates that page in place, with no new page.
6. Remove Radar under the workspace's Settings → Connections, then **Test connection**. Expect the expired-authorization copy. Remove only the database's access and expect a 404 message.
7. Note whether Notion returned a `refresh_token` (it is stored), and whether tokens expired over the following weeks.

### 7.4 GitHub (connection type `nextjs`)

- [ ] github.com/settings/developers → **OAuth Apps** → **New OAuth App**.
  - **Application name:** Radar. **Homepage URL:** `https://radar.thally.io`.
  - **Authorization callback URL:** `https://radar.thally.io/api/oauth/github/callback`.
  - Leave **Enable Device Flow** off.
- [ ] **Generate a new client secret.** Set **Client ID** → `GITHUB_CLIENT_ID` and the secret → `GITHUB_CLIENT_SECRET` on web and worker, then redeploy.
- Radar asks for the `repo` scope and lists repositories with push access, including personal, collaborator and organization/team repositories. Organization policy and single sign-on can still restrict the app. A GitHub App installed on chosen repositories (Contents and Pull requests: write) would be least privilege, but it needs a different flow. That's a product decision (DIVERGENCES, GitHub).
- For missing organization repositories, open GitHub → Settings → Applications → Authorized OAuth Apps → Radar → Organization access. An owner chooses **Grant**; a member requests approval from an owner. Owning an organization does not automatically approve Radar. For SAML organizations, sign in through the organization's SSO and reauthorize Radar. Restricted repositories may be omitted from listings or return 403/404.
- After approval, choose **Refresh repositories** in Radar's GitHub connection. Alternatively, choose **Enter repository manually**, enter `owner/repo` or its GitHub URL, and **Test connection** for an access check. Manual entry still requires GitHub permission; a successful test creates and deletes a temporary branch.
- Each article opens a pull request from a branch `radar/{slug}-{id}` with `{folder}/{slug}.mdx`. **Published** means the PR is open (DIVERGENCES #10).

### 7.5 Shopify

- [ ] Sign in to the **Dev Dashboard** (dev.shopify.com/dashboard) and **Create app**. Admin-created custom apps were retired on 1 January 2026.
  - **App URL:** `https://radar.thally.io`. Leave **Embed app in Shopify admin** off.
  - **Redirect URLs:** `https://radar.thally.io/api/oauth/shopify/callback`.
  - **Access scopes:** `read_content,write_content`.
  - Release the version.
- [ ] Copy **Client ID** → `SHOPIFY_CLIENT_ID` and **Client secret** → `SHOPIFY_CLIENT_SECRET`. Set `SHOPIFY_API_VERSION=2026-10` (2026-07 also works until July 2027). Set these on web and worker, then redeploy.
- Tokens are expiring offline tokens: 1-hour access, plus a 90-day refresh token that Radar rotates and saves. A store that publishes nothing for more than 90 days shows **Needs reconnecting**.
- **Distribution.** Radar's flow starts in Radar: the merchant types `yourstore.myshopify.com` and is sent to Shopify to approve.
  - That flow works on dev stores, and with **custom distribution** for one store or one Plus organization, with no review.
  - **An App Store listing** needs an install that starts in Shopify and an embedded admin (App Bridge and session tokens, App Store requirements 1.1.1, 2.2 and 2.3.1). Radar doesn't have that yet. Decide before offering Shopify to arbitrary merchants (DIVERGENCES, Shopify → App Store).
- Create a free **dev store** from the Dev Dashboard (same organization as the app) for the live checks.

### 7.6 Webflow

- [ ] In Webflow, go to **Workspace settings** → **Apps & Integrations** → **Develop** and create an app with a **Data Client** building block.
  - **Redirect URI:** `https://radar.thally.io/api/oauth/webflow/callback`.
  - **Scopes:** Sites read, CMS read, CMS write. These match `sites:read cms:read cms:write`, which Radar requests.
- [ ] Copy **Client ID** → `WEBFLOW_CLIENT_ID` and **Client secret** → `WEBFLOW_CLIENT_SECRET`. Set both on web and worker, then redeploy.
- Users can install it without Marketplace review. A listing is optional.
- The user's site must have been published at least once, and its collection must have no required fields that Radar can't fill. Radar fills name, slug, body, summary and image. Otherwise Radar shows a sentence saying what to fix.
- Items are created as drafts and go live only when Radar publishes them.

### 7.7 Wix

- [ ] Wix only lets **Wix Studio** accounts create apps. If manage.wix.com/account/custom-apps sends you to "Switch to Wix Studio", switching moves all your existing sites into a Studio workspace.
- [ ] In **Custom Apps**, choose **Create New App** → **Start From Scratch** (no CLI, no template code) and name it **Radar**.
- [ ] **Nothing to set in OAuth.** A new app's OAuth page shows only the App ID and App Secret; there is no redirect URL field. Radar passes `postInstallationUrl=https://radar.thally.io/api/oauth/wix/callback` to Wix's installer when the user connects.
- [ ] **Permissions.** Add these:
  - Manage Blog, Read Blog
  - Read Members
  - Manage Media Manager
  - Manage Ricos Document
  - Manage Your App
  - **Read Site Owner Email**

  Without the last one, every connection fails with the "no member profile" message.
- [ ] **Release a version**, then **Distribute → Share Install Link → Generate Link**. A link made before the permissions were saved installs without them, so release after adding them.
- [ ] **`WIX_SHARE_URL_ID`** (required while the app is unlisted): open the share link (`https://wix.to/…`); it redirects to `https://www.wix.com/app-market/install/{id}`. That id is the value. Without it, Wix can't resolve the install for anyone outside your account.
- [ ] Copy the **App ID** → `WIX_CLIENT_ID` and the **App Secret** → `WIX_CLIENT_SECRET`. The secret also verifies the `signedInstance` that Wix sends after install. Set all three on web and worker, then redeploy.
- **App Info** (icon, teaser, features, description) is only needed for an App Market listing, which needs Wix's review. Listing text can't contain the word "Wix".
- The site needs the **Wix Blog** app. Posts are credited to the site owner's member profile, so the owner must have signed in to their live site once. Radar never creates a member.

### 7.8 Framer (no app to create)

Users connect with their own project credentials. Nothing is needed from you.
- **Project URL:** copy it from the browser with the project open (`https://framer.com/projects/<name>--<id>`).
- **API key:** Site Settings → General → **API Keys**. It acts as the user who created it and only works for that project.
- The Framer Server API is free during its open beta. Framer doesn't document which plans can create keys, so check in a free project before offering Framer.
- **The CMS collection** must be user-managed (not synced by a plugin) and must have a **Formatted Text** field for the body. Radar also fills a Title/Name text field, a Summary/Description text field, an Image field and a Date field when the collection has them. A CMS detail page (e.g. `/blog/:slug`) makes **View post** point at the post.
- **Publishing a post publishes the whole Framer site**, including any unpublished changes in the editor (DIVERGENCES, Framer → site-wide publish).

### 7.9 Live checks for tranche 2

Record each result in `.factory/blog-connectors-2/verification.md`.

**Data calls (no OAuth review needed).** Each suite cleans up after itself; `RADAR_IT_IMAGE_URL` (a public https image) is optional for Shopify, Webflow and Wix.

| Platform | What you need | Command |
|---|---|---|
| GitHub | A throwaway repo with a `content/posts` folder, plus a token with push access. Passed 7/7 on 2026-10-25 against `kenny-io/radar-connector-test` (private, kept for re-runs; `RADAR_IT_GITHUB_REFRESH_URL=https://example.com/blog/hello-radar` uses its seed post) | `RADAR_IT_GITHUB_REPO=owner/repo RADAR_IT_GITHUB_TOKEN=… npx vitest run src/server/services/publishing/connectors/nextjs.live.test.ts` |
| Framer | A throwaway project's URL and API key | `RADAR_IT_FRAMER_URL=… RADAR_IT_FRAMER_KEY=… npx vitest run src/server/services/publishing/connectors/framer.live.test.ts` |
| Shopify | A dev store with the app installed, and the app's client credentials or an Admin token | `RADAR_IT_SHOPIFY_STORE=x.myshopify.com RADAR_IT_SHOPIFY_CLIENT_ID=… RADAR_IT_SHOPIFY_CLIENT_SECRET=… npx vitest run src/server/services/publishing/connectors/shopify.live.test.ts` |
| Webflow | A free site published once, with a Blog Posts collection, and a site API token (Site settings → Apps & integrations → API access: CMS read/write, Sites read) | `RADAR_IT_WEBFLOW_TOKEN=… RADAR_IT_WEBFLOW_COLLECTION=siteId:collectionId npx vitest run src/server/services/publishing/connectors/webflow.live.test.ts` |
| Wix | A free site with Wix Blog, an account API key with Blog, Media, Ricos and Members permissions, and the owner's member id (`GET https://www.wixapis.com/members/v1/members` with the key and `wix-site-id`) | `RADAR_IT_WIX_API_KEY=… RADAR_IT_WIX_SITE_ID=… RADAR_IT_WIX_MEMBER_ID=… npx vitest run src/server/services/publishing/connectors/wix.live.test.ts` |

Optional settings:
- **GitHub:** `RADAR_IT_GITHUB_PATH`, and `RADAR_IT_GITHUB_REFRESH_URL` (enables the refresh case).
- **Framer:** `RADAR_IT_FRAMER_COLLECTION`, and `RADAR_IT_FRAMER_PUBLISH=1`, which publishes the whole site. The test post stays on the live site until the next publish.
- **Shopify:** `RADAR_IT_SHOPIFY_TOKEN` instead of the client credentials, and `RADAR_IT_SHOPIFY_BLOG`.

**In the app (once each OAuth app exists).** For GitHub, Shopify, Webflow and Wix:
1. **Connect.** The consent or install screen appears, the popup closes, and the picker lists your repositories, blogs, collections or site.
2. **Test connection** succeeds and leaves nothing behind.
3. **Publish now:**
   - The title, slug, summary, headings, lists, links, the YouTube video and the Sources list all appear.
   - The hero image appears, with alt text where the platform supports it. Shopify, Webflow and Wix all do.
   - **View post** opens the live URL (for GitHub, the PR).
4. **A second article with the same slug** gets `-2`.
5. **A refresh entry** for an existing post updates it in place.
6. **Revoke the app** (uninstall it on Wix or Shopify; revoke it on GitHub or Webflow), then run **Test connection**. Expect the expired-authorization copy; a scheduled publish then shows **Needs reconnecting**.
7. **Note what each platform did with the embedded YouTube iframe** (kept, stripped, or converted).

The docs don't say, so this hasn't been verified:
- **Wix:** a reconnect to a site that already has the app returns to Radar.
- **Shopify:** a token is refreshed after an hour idle.

## 7b. Social channels (optional, behind a flag)

Instagram, TikTok and YouTube setup, callback URLs, media hosting and review requirements: [SOCIAL_PUBLISHING.md](SOCIAL_PUBLISHING.md). These additions need no migration. Verify the web/worker credentials and worker processing recovery before enabling accounts.

Original X/LinkedIn owner walkthrough: `.factory/social-channels/developer-apps-guide.md`. Design: `.factory/social-channels/architecture.md`.

- [ ] **Flag.** `RADAR_SOCIAL_PUBLISHING` — empty/`off` (default): nothing changes anywhere. `all`: on for every business. Otherwise a comma-separated list of business ids and/or owner emails (the opt-in group). Set the same value on **web and worker**. Turning it off stops all sends at once (scheduled posts stay in the database and resume when it is turned back on; anything more than 24 h late fails as "couldn’t go out on time").
- [ ] **Same `APP_URL` and `RADAR_SECRET_KEY` on web and worker** — the worker decrypts the stored tokens.

| App | Where | Redirect URI | Scopes | Env |
|---|---|---|---|---|
| X ("Radar"; plus a separate "Radar Dev" app for local work) | console.x.com → app → User authentication: **Web App** (confidential client), Read and write | `{APP_URL}/api/oauth/x/callback` | `tweet.read tweet.write users.read media.write offline.access` | `X_CLIENT_ID`, `X_CLIENT_SECRET` (or `XAPP_CLIENT_ID`, `XAPP_CLIENT_SECRET`) |
| LinkedIn profile ("Radar", App 1) | linkedin.com/developers → Products: **Share on LinkedIn** + **Sign In with LinkedIn using OpenID Connect** | `{APP_URL}/api/oauth/linkedin/callback` | `openid profile w_member_social` | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` (or `LINKEDINAPP_CLIENT_ID`, `LINKEDINAPP_CLIENT_SECRET`) |
| LinkedIn page ("Radar for Pages", App 2) | A **new** app with **Community Management API only** (needs LinkedIn approval: Development tier, then Standard tier) | `{APP_URL}/api/oauth/linkedin_page/callback` | `w_organization_social rw_organization_admin r_basicprofile` | `LINKEDIN_PAGE_CLIENT_ID`, `LINKEDIN_PAGE_CLIENT_SECRET` |

- A channel whose app isn’t configured shows "Not available yet" in Settings → Social accounts. There is no fallback between the two LinkedIn apps.
- **LinkedIn page approval takes longest — apply first.** Until Standard tier is approved, only connect your own pages (Development tier: 500 calls/app/day, 100/member/day). Page admins and content admins can both connect a page.
- **LinkedIn profile connections last 60 days** (no refresh token for self-serve apps). Radar warns about 7 days before, then shows "Reconnect needed" and holds that account’s scheduled posts until the user reconnects. Page connections refresh for 365 days, then need a reconnect too.
- **`LINKEDIN_API_VERSION`** (default `202610`). LinkedIn retires each version about 12 months after release; a retired version fails every LinkedIn post ("LinkedIn didn’t respond.") and logs `[social] LinkedIn API version … retired (426)`. **Bump it at least every 11 months** (next: before Oct 2027) and redeploy web + worker.
- **X is pay-per-use** (prepaid credits): about $0.015 per post and $0.20 per post with a link. Set a **spending limit** and consider auto-recharge in the X console. When credits run out, X posts fail with "X isn’t accepting posts from Radar right now." (code `quota`, never retried) and the logs show `[social] X quota`; `/api/admin/metrics` → `derived.social.quotaFailures` counts them.
- **X replies are never posted by Radar.** Self-serve X plans refuse API replies unless the original author mentioned the account (since Feb 2026), so Reply now opens X’s own prefilled reply box. Before launch, send X one Policy Support request about AI-drafted posts that a person reviews and sends.
- **Local X testing:** X wants `http://127.0.0.1` callbacks, so run with `APP_URL=http://127.0.0.1:3000` and the Radar Dev app’s credentials in `.env.local` only.
- **Metrics:** `/api/admin/metrics` → `derived.social` reports `scheduledSuccessRate`, `expiries`, `reconnects`, `accountsConnected` and `expiriesPerAccount`.
- [ ] Live checks (not possible with dev stubs): the checklist in `developer-apps-guide.md` §6 for X, the LinkedIn profile and the LinkedIn page.

## 7c. Billing — $1 card check, 3-day trial, $50/month (behind a flag)

Design: `.factory/marketing-trial-gating/architecture.md` (§7 Stripe, §8 limits, §21 owner decisions) and `.factory/stripe-billing/architecture.md` (customer management and setup). The in-memory stub and local account management are tested; real Stripe payment, 3-D Secure, delivered webhooks and hosted portal checks remain **not run** until authenticated account access is available.

### Provision and check Stripe configuration

Start with a separate Stripe sandbox. Supply keys through `.env.local` (ignored by Git) or your secret manager. Node 22 loads `.env` then `.env.local`; existing shell variables take precedence. Set `APP_URL` to the intended Radar origin, `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` and the existing pinned `STRIPE_API_VERSION`. Do not pass credentials as command arguments or paste them into chat.

```bash
npm run billing:check          # read-only; exits nonzero for missing or conflicting configuration
npm run billing:setup          # create/reuse sandbox product, price, portal configuration and webhook
npm run billing:check
```

`billing:setup` creates no customers, subscriptions or charges, never changes `RADAR_BILLING`, and never deploys. It reuses an explicitly configured price or the `radar_monthly_usd_50_v1` lookup key, a uniquely Radar-tagged product and portal configuration, and the webhook for the exact app origin. Lists are paginated and ambiguous/conflicting objects require operator review. It does not modify unrelated Stripe objects or an existing default portal configuration. Stripe automatically makes the first portal configuration the account default when none exists; review other apps sharing the account and always pass Radar's explicit configuration ID. Supply explicit `STRIPE_PRICE_ID`, `STRIPE_PORTAL_CONFIGURATION_ID` or optional setup-only `STRIPE_WEBHOOK_ENDPOINT_ID` when reusing existing objects. Existing prices must be active, fixed, licensed per-unit $50 USD every month with no quantity transformation.

New webhook secrets are saved only to `.data/stripe-billing/test.env` (or `live.env`), an ignored owner-only file (0600). The setup command prints object IDs and missing variable names, never credentials. Reruns preserve the signing secret only for the exact saved endpoint. Stripe cannot return an existing webhook's secret through the API: if no matching saved secret exists, get its signing secret from the Dashboard and store it securely as `STRIPE_WEBHOOK_SECRET`. Never commit or share this output file. Copy the generated price/configuration/signing-secret values securely to the web and worker environments along with the mode-matched API keys; the file intentionally contains no API keys. A saved file is for provisioning continuity and does not automatically configure the running app.

For live provisioning, first complete all sandbox scenarios below, use live-mode keys, the production HTTPS `APP_URL`, then run `npm run billing:setup -- --live`. The explicit live switch permits configuration creation only. It does not enable billing or touch existing subscriptions. Keep the currently pinned API version until its replacement has been reviewed and tested.

A successful configuration check verifies shapes and settings, not an actual delivered webhook or payment. Verify signed deliveries, trial conversion, declines, 3-D Secure and portal actions before enabling the gate. Tax configuration remains an operator decision: automatic tax is not enabled by these commands; if required, configure tax registrations and integration behavior before live collection. See [Stripe recurring-payment taxes](https://docs.stripe.com/billing/taxes/collect-taxes).

### Application and rollout checklist

- [ ] **Migrations.** `npm run db:migrate` applies `0007_trial_gating` (additive tables and columns) and `0008_grandfather`, a data migration that gives every account owning an active business at that moment a complimentary account (`billing_accounts.comp`, reason `grandfather`), so nobody using Radar today meets the trial page. Deploy with `RADAR_BILLING=off`.
- [ ] **Stripe, test mode first.**
  - A product "Radar" with one **active recurring, licensed per-unit price, $50.00 USD every month** (`interval_count=1`) → `STRIPE_PRICE_ID`. Trial/restart creation awaits validation; a mismatch or unavailable price returns 503 before taking new money. Successful validations are cached per provider and price.
  - API keys → `STRIPE_SECRET_KEY` (a restricted runtime key: write Customers including balance transactions, PaymentIntents, PaymentMethods, Subscriptions, Invoices and Billing Portal Sessions; read Prices) and `STRIPE_PUBLISHABLE_KEY`. Provisioning/checking also needs Products, Prices, Webhook Endpoints and Billing Portal Configurations permissions; use a separate restricted setup key rather than retaining setup write access in the runtime key.
  - Dedicated `STRIPE_PORTAL_CONFIGURATION_ID`: invoice history, payment method updates, billing name/email/address updates and cancellation **at period end**, with subscription price/quantity updates disabled. `billing:setup` preserves any existing default. Stripe makes its first configuration the default automatically; Radar always should use its explicit configuration ID. If omitted at runtime, the default portal configuration applies; review it before use.
  - `STRIPE_API_VERSION`: keep the pinned `2026-05-27.dahlia` (later Dahlia versions are additive). Stripe's newest major line is Endive (`2026-09-30.endive`, possibly breaking); read its changelog before moving the pin. The code reads `items.data[0].current_period_end` and the invoice `confirmation_secret`, which need Basil (2025-03-31) or later.
- [ ] **Webhook endpoint** `{APP_URL}/api/billing/webhook` (`https://radar.thally.io/api/billing/webhook`) with exactly these seven events: `payment_intent.succeeded`, `payment_intent.payment_failed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Its signing secret → `STRIPE_WEBHOOK_SECRET` (unset = every delivery refused with 400). No `customer.subscription.trial_will_end` event is needed: Radar queues its own trial-reminder email (§13). Deliveries are deduplicated by event id (`billing_events`); a handler failure answers 500 so Stripe retries, and `billing_events.last_error` keeps the message (never the payload).
- [ ] **Failed payments:** in the Stripe Dashboard's subscription retry settings (Billing → Revenue recovery → Retries; the menu path may move), set "If all retries for a payment fail" to **Cancel the subscription** (owner decision). Either way the account loses access while `past_due` and the app shows "Restart your subscription"; paying the open invoice restores it.
- [ ] **The $1** is charged once per account to confirm the card, then credited back to the customer balance ("Card confirmation credit", −$1.00), so the first $50 invoice is **$49**. Nothing to configure.
- [ ] **Test-mode run** (each needs real Stripe; the stub can't prove them):
  - `4242 4242 4242 4242` → trial page success. In the Dashboard: a $1.00 payment succeeded, the customer has a −$1.00 balance, a `trialing` subscription whose trial end matches the date the page showed, and seven webhook deliveries answered 200.
  - `4000 0000 0000 0002` → the decline copy, no subscription. `4000 0027 6000 3184` → Stripe's 3-D Secure modal; Complete → success, Fail → the decline copy.
  - The same card on a second account → "This card has already been used for a free trial. Try a different card."
  - Close the tab right after paying: the webhook alone starts the trial and commits the Business Profile.
  - Advance a test clock past the trial end: the $49 invoice is paid → `active`. With `4000 0000 0000 0341` as the default card instead → `past_due` → "Restart your subscription" → paying restores access. (A first charge that fails at the end of a trial gets no grace.)
  - A later renewal that fails (`active` → `past_due`) keeps full access for `RADAR_PAST_DUE_GRACE_HOURS` (default 48) with an in-app banner and an "Update card" button that opens the billing portal; after that the account locks as above. Keep Stripe's retry schedule at least that long, or the subscription is cancelled and grace ends early.
  - Cancel the subscription in the Dashboard → `canceled` → the restart charges today, with no trial: $50, or $49 if it was canceled during the trial (the unused −$1 credit applies to the new invoice). The page's "Today" amount must equal the charge.
  - Settings → Billing → Manage billing: only the signed-in customer's Stripe account opens; invoices and card updates work. Cancel at period end → webhook updates the cancellation date and access continues until that end; at final cancellation access is removed. Verify the restart screen can still open management. Turning the billing gate off or granting complimentary access must not hide management or cancel an existing Stripe subscription.
- [ ] **Go live:** replace the secret key, publishable key, price id and webhook secret with live-mode values (the live endpoint has its own `whsec_…`), then redeploy web and worker.
- [ ] **Decide who joined in between — required before `RADAR_BILLING=on`.** `0008` comps only owners who had an active business when the migration ran (the merge deploy). Owners who finish onboarding after that, while the flag is still off, use Radar free and have no comp row, so at the flip they would be sent to `/start-trial`. Choose one and record it:
  - **(a) Recommended, matches the owner decision to grandfather existing accounts:** set `RADAR_BILLING_GRANDFATHER_BEFORE` to the flip time (ISO, e.g. `2026-11-02T09:00:00Z`) on web and worker. Owners of active businesses created before it get a comp row on first use (`[billing] grandfathered N account(s)` is logged); everyone who starts after the flip gets the trial.
  - **(b)** Leave it unset: only the migration's rows are comp, and the in-between owners are asked to start a trial (the $1 card check, then $50/month).
- [ ] **Flip `RADAR_BILLING`** (read at call time; same value on web and worker; restart both):
  1. Your own account first: `RADAR_BILLING=you@yourdomain.com`. Only listed accounts are gated.
  2. Everyone: `RADAR_BILLING=on`, only after the step above. With `on` but no `STRIPE_SECRET_KEY`, billing stays off and `[billing] RADAR_BILLING is on but no payment provider is configured` is logged.
  3. Rollback: `RADAR_BILLING=off`. Stripe keeps billing existing subscribers; everyone gets in again.
- [ ] **Lapsed accounts do no background work** (owner decision): queued jobs for an active business whose owner has no access finish as `{skipped: 'no_access'}` (crawls, AI-visibility queries, drafts, syncs); posts the user already scheduled still go out. No effect while the flag is off.
- [ ] **Abuse limits** on anonymous onboarding (Postgres, no extra infrastructure): analyses by guests and accounts without access, 5 per IP per hour, 20 per IP per day, 10 per domain per day; new guests 10 per IP per hour; billing calls 5 per account and 10 per IP per hour; `RADAR_ANALYSIS_GLOBAL_PER_HOUR` (default 300) answers "Radar is busy right now" past it. `TURNSTILE_SECRET_KEY` is a seam only (no widget ships): leave it unset.
- [ ] **Verify `X-Forwarded-For` on Railway** at the first deploy. The first proxied request in production logs `[abuse] x-forwarded-for has N entries; using 1 from the right` (counts only, never addresses). Behind Railway's edge alone `RADAR_TRUSTED_PROXY_HOPS=1` is right; with a CDN such as Cloudflare in front, the CDN adds an entry: set `2`. Too few hops makes every visitor share one limit; too many lets clients choose their own IP.
- [ ] **Guest cleanup** runs in the worker hourly (minute 17): guests older than 24 h with no live session are deleted with their drafts (Search Console tokens revoked), rate-limit windows older than two days and processed webhook events older than 30 days are pruned. Known gap: a deleted draft's uploaded logo stays in storage.

## 7d. Deleting a business and the 7-day wipe

Design: `.factory/delete-business/architecture.md`. Migration `0019_delete_business` is additive (two nullable columns, a check,
a small index); the worker waits for `businesses.purge_at` before it claims jobs.

- [ ] **Do not delete a business until web and worker both run the new build.** During the overlap of a deploy an old instance
  treats a deleted business as active.
- [ ] **After the deploy, check the migration**: columns `deleted_at` and `purge_at`, constraint `businesses_deleted_check`, index
  `businesses_purge_idx`.
- [ ] **Before the first real wipe, prove that storage can list and delete.** The bucket credentials have only ever needed
  `PutObject`. With the worker's environment run `npx tsx scripts/check-storage-delete.ts`; it writes two objects under a random
  id that belongs to no business, deletes one while keeping the other, and cleans up. It must print `OK`. Without list and delete
  permission every wipe fails closed and alerts each hour. Also confirm by hand whether the bucket keeps old versions (a delete
  would then leave them) and what the CDN in front of it caches.
- [ ] **Delete and restore a throwaway business end to end**, with a second member's tab open on it: the tab leaves within a few
  seconds, the owner gets one email, Restore brings everything back.
- [ ] **The first real wipe** can happen no sooner than 7 days after the first real delete. On that day check the worker's line
  `[purge] due N, wiped N, failed 0, files deleted N, kept N`, that no row holds the business id, that the storage prefix holds
  only as many files as the line counts as kept, and that one published article of that business still shows its images.
- **Stop the wipe without a deploy**: `RADAR_PURGE=off` on the worker. Deleted businesses stay hidden and stay restorable only
  until their own `purgeAt`; they are simply not wiped until the flag is removed.
- **What a wipe keeps** (the full list is §4.7 of the design): the image files inside articles Radar already wrote to the
  business's site, with no database record (an operator can only find them from an image address on that site); the owner's
  account and billing; anonymous event counters and model-call costs; another account's decided link proposals and live links.
  Blog platform credentials are deleted but nothing is revoked at the platform; Google is revoked only when the owner has no
  other business connected to Search Console, because Google's revoke removes the grant for all of them.
- **Alerts**: a business that cannot be wiped (storage refused, or a published article Radar cannot read) alerts every hour
  with `operation: business.purge` and that business's id, and nothing of it is removed until a person looks. More than 50
  businesses due in one run wipes none (`code: too_many_due`): check the database clock and the `purge_at` values before
  anything else.
- **Rollback** = redeploy the previous build and leave the migration. Deleted businesses stay out of every `status = 'active'`
  reader and nothing wipes them, but under old code a member can open one by direct URL and the daily Search Console sync runs
  for it. If the rollback will last: `UPDATE businesses SET status = 'active', deleted_at = NULL, purge_at = NULL WHERE status = 'deleted'`.

## 8. Email

- [ ] **Resend** account, verify your sending domain (SPF/DKIM) → `RESEND_API_KEY`, `MAIL_FROM`
- [ ] Support inbox for feature requests → `SUPPORT_INBOX`
- Without Resend, legacy invites/partner notices are logged and do not arrive. Lifecycle mail stays durably queued with a visible missing-key error; dev-stub mode records lifecycle metadata without sending. See §13 for the lifecycle templates, recovery flow and rollout.

## 9. Legal and policy (before real users)

- Radar is a product of Fairspleet LLC. `/privacy` and `/terms` reuse the shared Thally company policies while documenting Radar's specific data use and billing. Support/billing: `support@thally.io`; legal/privacy: `team@thally.io`. Keep the public pages and runtime `SUPPORT_INBOX` aligned.
- [ ] Privacy policy and terms (Google verification needs them).
- [ ] A public "Radar bot" page (crawler identity + opt-out via robots.txt).
- [ ] Backlink network terms (disclosure, `rel="sponsored"`, removal process).
- [ ] Data-use agreements: Reddit, X, DataForSEO terms for commercial use.

## 10. Product decisions to make (from DIVERGENCES.md)

- [ ] Approve or change the 82 "Needs approval" items — especially: LinkedIn/Quora via web search, no sign-out button, invite-link policy, Next.js "published = PR opened", source-removal styling.
- [ ] Brand assets: replace platform logos with each brand's official kit if required.
- [ ] Billing: the $1-then-trial flow is built behind `RADAR_BILLING` (§7c). Usage credits are not designed (AI costs are logged per business in `ai_calls`).

## 11. Go-live checks

- [ ] Sign up, onboard your own site, connect real Search Console, wait for the 16-month sync.
- [ ] Generate a calendar, draft one article, publish to a test blog on each connector you offer.
- [ ] Run a Daily Brief scan, generate a social pack, collect one AI-visibility cell.
- [ ] Invite a teammate (email arrives, link works).
- [ ] Enable built-in failure emails on web + worker, run the marked smoke test and confirm receipt at `kenny@thally.io` ([operations guide](OBSERVABILITY.md)). Configure external uptime/worker heartbeat checks and Postgres backups separately.

## 12. November 2026 launch verification

See `.factory/production-launch/verification.md`, `qa.md`, `providers.md`, and `rollout.md` for current evidence and outstanding checks. Historical feature records that say real Stripe testing was unavailable are superseded by this launch record where explicitly tested.

- Account endpoints use shared Postgres throttles: signup 10/IP/hour, signin 30/IP/15 minutes and 10/normalized account/15 minutes, Google start 30/IP/15 minutes. Authentication bodies are capped at 8KB; new passwords are capped at bcrypt's 72 UTF-8 byte boundary. Verify trusted proxy hops so unrelated users do not share limits.
- Google sign-in state is bound to its initiating browser and expires after ten minutes. Production ignores `RADAR_DEV_STUBS=1`; it cannot enable development auth/payment/provider shortcuts.
- Event streams coalesce authorized per-business reads, poll at 1.5 seconds during jobs and five seconds when idle, and recheck access every minute. Scaling web replicas does not require sticky sessions; shared Postgres and S3 remain the source of truth.
- The local production build passed 200 authenticated sessions plus 200 event streams and mixed reads. This is a measured local envelope, not proof of 200 concurrent paid analyses, provider quota, signup CPU or Railway capacity. Run staging checks at realistic data sizes before claiming more.
- Actual sandbox checks now cover a $1 confirmation, one $1 balance credit, a paid $49 first monthly invoice and a $50 renewal with Stripe-signed delivered events. Keep real browser 3-D Secure, hosted portal and cancellation evidence separate from server/stub tests.
- OpenRouter's per-key remaining allowance is not the account's available balance. Actual launch probes found the account out of credit even though the key had allowance remaining; controlled writing/research requests succeeded through Anthropic fallback. Refill and recheck providers before relying on the primary route for launch traffic.

## 13. Lifecycle emails and account recovery

The current launch checkpoint is `.factory/lifecycle-emails/launch-readiness.md`. Its live billing/deployment observations supersede older pre-deployment notes. Reviewed sample copy is in `.factory/lifecycle-emails/previews/README.md`; regenerate with `node --import tsx scripts/preview-lifecycle-emails.ts` (no sending).

| Event | Trigger |
| --- | --- |
| Welcome and next steps | New password or Google account, once; continues from the authenticated guest's analyzed Business Profile, with a neutral direct-signup fallback |
| Founder note | 24 hours after new account creation; the founder's reason for building Radar and an offer to help, with optional-email opt-out |
| Password reset | Explicit recovery request for a password account; one-hour single-use link |
| Trial started | Confirmed activation, actual trial end and confirmation-credit terms |
| Trial ending | Scheduled 24 hours before the actual trial end; suppressed after cancellation, expiry or changed state |
| Payment received | Verified fetched invoice, actual paid amount, once per nonzero paid invoice |
| Payment failed | Verified fetched outstanding invoice for the current subscription; suppressed after recovery |
| Cancellation scheduled | Genuine cancellation transition; obsolete queued notice suppressed on resuming |
| Subscription ended | Current subscription becomes canceled or incomplete-expired; no claim that an unpaid account voluntarily canceled |
| Optional work update | At most three still-actionable sections: brief with no copied/posted reply after 1h; plan with no approval/scheduling after 24h; generated article without social content after 2h; social pack without copy/schedule/post after 24h |

After deployed main `0010_autopilot`, deployment requires additive migrations `0011_lifecycle_emails`, `0012_engagement_updates`, `0013_weekly_education`, `0014_lifecycle_guides`, `0015_mail_sender_identity`, `0016_autopilot_intro` and `0017_ai_weekly_report`, then both web and worker from the same source. Preserve canonical main 0000–0010 SQL/checksums and append journal times strictly after 1794254096992; do not reuse the unpublished PR25 migration numbers or timestamps. Use the existing `RESEND_API_KEY`, `MAIL_FROM=Radar <radar@thally.io>`, `RADAR_SECRET_KEY` and `APP_URL`; keep the configured MAIL_FROM value unchanged for historical retries. New customer messages use the display name Ekene from Radar and reply to `team@thally.io`, with From/Reply-To frozen in new sender_meta snapshots. No hosted-template or Stripe webhook-event changes are required. Trial-ending reminder #5 is retired at collection, direct queue and dispatch, including pending messages. Legacy invitations/partner notices use the existing transport with durable new sender metadata; old NULL rows retain legacy identity and are not automatically replayed.

The existing worker process runs a separate mail dispatcher loop, independent of long analysis slots and cron. It drains batches of ten with a shared Postgres lock, prioritizes password recovery, and conservatively spaces provider requests. Frozen encrypted payloads, atomic claims, stable Resend idempotency keys, at most eight attempts and a 23-hour retry window protect against duplicate sends. Observe `lifecycle_emails` status/attempt/provider-id counts and `[lifecycle]` failures; `sent` means provider accepted, not inbox receipt. Permanent provider errors require attention. No welcome/founder backfill or announcement campaign runs on deployment.

New work updates are enabled by default, with separate per-account opt-outs in Settings → Emails. Migration0012 changes defaults only; every existing stored false remains off. No historical source events are backfilled. The collector groups current work into one email across businesses, sends in daytime09:00–18:00 in the owner's first active business timezone, and shares a rolling24h optional-mail cap with the founder note. Source events are captured transactionally; stale/deleted/acted-on/inaccessible work and opt-outs suppress delivery. The provider payload is refreshed before attempt1, then remains immutable for retries. One-click signed work opt-out changes no billing/security/founder preference. Public links authenticate, authorize the named business and open only a fixed feature destination. There is no35%growth promise; it is an internal target, not a measured outcome. Rollout and fresh verification are recorded under `.factory/lifecycle-emails/engagement/`.

`/signin` links to `/forgot-password`. Recovery requests give the same response for unknown and Google-only accounts; requests are rate limited. Reset URLs use a fragment, which is removed after the form reads it. Password changes revoke all sessions and other reset links, and do not sign the account in automatically. Optional setup-email opt-out does not suppress security or billing notices.

After authorized deployment, check health, worker startup, recovery page headers and one owner-controlled signup/reset inbox receipt. Never perform a live charge merely to test email. On rollback, stop the new worker dispatcher before reverting web/worker source; retain the additive tables and queued rows for diagnosis and a later safe retry. Do not disable billing, remove customer data or replay all queued messages manually.
## 14. Signup security rollout (November 2026)

See `.factory/signup-security/architecture.md` and `verification.md` for the tested revision and migration evidence. Password signup now requires email confirmation before app access; the mailbox holder chooses the password. Existing password-only accounts confirm their inbox and choose a password once; businesses, team access and billing records are retained. Existing Google accounts sign in with Google again; legacy attached password credentials are intentionally removed. Migration 0009 ends non-guest sessions and does not mark password-only accounts verified.

Active protection defaults to shared rate limits:10/IP/hour across signup and resend,3/address/hour and300global/hour, plus route IP limits. Keep `RESEND_API_KEY` and a valid `MAIL_FROM` configured; missing mail configuration fails closed. Optional `RADAR_SIGNUP_TURNSTILE=1` requires web `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` for a managed widget whose allowlist covers `APP_URL`. Enabled server validation requires exact hostname and action `turnstile-spin-v2` and fails closed on absent keys or failed challenges, without falling back. Existing Thally keys can be reused after hostname acceptance is verified; this does not block rate-only operation. Do not use Cloudflare test keys or `RADAR_DEV_STUBS=1` in production. `GUEST_TURNSTILE_SECRET_KEY` is a separate legacy seam with no guest widget: leave it unset.

Use a short authentication maintenance window: drain/stop old web instances while applying the credential-reset migration, then start the hardened revision. An old binary issuing sessions after the migration would otherwise bypass the one-time reset. If the platform cannot drain cleanly, perform a guarded final non-guest-session revocation after all old instances have exited and before reopening authentication. Keep worker business/billing/publishing jobs running; email verification does not change subscription state. Do not restore revoked passwords/sessions or roll back to the vulnerable authentication binary; use a forward fix or maintenance mode.

Check a real confirmation email, explicit activation, ordinary password/Google sign-in, anonymous onboarding, expired/reused link recovery and rate-limit enforcement against the final running containers. If optional Turnstile is enabled, verify missing/rejected challenges too. Confirmation pages and auth endpoints must be no-store/no-referrer; no tokens should appear in access logs, production outbox content or provider error logs. Real email receipt and live widget completion require external verification, separately from deterministic local tests.


## 15. Weekly feature education

Apply `0013_weekly_education`, `0014_lifecycle_guides`, `0015_mail_sender_identity`, `0016_autopilot_intro` and `0017_ai_weekly_report` after canonical main `0009_signup_security`, `0010_autopilot`, `0011_lifecycle_emails` and `0012_engagement_updates`. The unpublished PR25 migrations were renumbered/re-timestamped during current-main integration; shipped signup-security and Autopilot SQL remain unchanged. Web migration owns the additive upgrade; the matching worker checks education, lifecycle and mailbox-verification fields before starting jobs.

Weekly lessons are enabled for verified registered accounts by default at the preference level, across existing/new pretrial, trial, paid, complimentary and lapsed access. The separate operational flag `RADAR_EDUCATION_EMAILS=1` starts collection/delivery after release review; it defaults off. Legacy setup opt-out is inherited until an explicit education choice. There are five lessons total, one account-wide sequence and one pending step, advancing only on provider acceptance with the next due at least seven days later. No old signup-week catch-up runs. New work source events are default-on unless a recorded category is off; no historical source backfill runs.

All lifecycle mail includes an Email preferences button. Founder, work and education links remain scoped to their own optional categories. Education includes RFC8058 one-click unsubscribe. Billing/security delivery is unaffected. The three optional categories share daytime and a rolling24-hour cap; due education is queued for the next eligible slot ahead of work/founder. Education checks Resend suppressions using the existing key. A matching suppression stops the enrollment and404 permits sending. Only a bounded valid HTTP401 response with exact error name `restricted_api_key` uses Resend’s native delivery suppression with the existing sending-only key; no broader key or new secret is required. Unknown/invalid-key401, malformed/oversized responses and other lookup uncertainty still defer without a send. No suppression is removed; provider acceptance does not establish inbox delivery.

Operational details and local migration/behavior evidence: `.factory/weekly-education/runtime.md`. To pause or roll back education set `RADAR_EDUCATION_EMAILS=0` on the worker, retaining additive tables, preferences and pending outbox history. Never delete completed/blocked enrollment or outbox keys to restart the sequence. Ambiguous or expired attempts require inspection; do not replay outside the provider's dedupe window. Preserve signup verification and existing billing/security processing during rollback.


Current-main integration evidence is `.factory/lifecycle-refinement/main-integration-runtime.md`. Canonical deployed Autopilot adds operational owner handoffs requested by the per-business master switch. These reports use their existing idempotent outbox and are outside optional lesson/work preferences, their24h cap and daytime policy. Turning on master Autopilot suppresses parallel optional work reminders for that business at capture and send time; course/guides continue. The owner must be verified. Unsent same-key retries refuse a changed mailbox or an age of23 hours, preserve the original body/key and become controlled permanent handoff errors; sent/logged rows never generate another POST. Roll out matching web/worker after all appended migrations, preserving Autopilot activation/provenance and current billing/authorization guards.

Founder-voice correction evidence: `.factory/lifecycle-refinement/founder-release-verification.md` and `qa/founder-voice/main-observability/report.md`. New customer copy is signed Ekene / Founder, Radar; subscription notices omit routine prices, while receipts retain actual amounts where useful. The trial-start email is useful onboarding with end-date/continuation/credit facts, and no cancellation prompt. Catalogue #5 stays retired; remaining references stay fixed. Internal support/feature/operator alerts keep their service/user-reply semantics. Keep the mail-dispatch version that understands both sender_meta and lifecycle_guide, or stop/drain mail dispatch before using older binaries. Never rewrite old NULL sender metadata, change MAIL_FROM to force a new identity on historical retries, or replay a message to deliver revised copy.


Autopilot introduction (#30) extends the guide-ID CHECK with additive `0016_autopilot_intro`; column-only readiness on 0015 is insufficient. Apply 0016 before the matching worker; its startup checks the validated guide allowlist. The introduction is once per eligible verified owner, first observation +48 hours, under the education flag/preferences/daytime/cap. Any current/past Autopilot use in a currently owned business skips it. It does not enable Autopilot or reset the five-lesson course. For rollback, retain the new guide-ID-aware worker paused or stop/drain dispatch before older code; preserve guide/outbox history, opt-outs, keys and immutable attempted payloads. Source/tests and clean/0015-upgrade proof are recorded in `.factory/lifecycle-refinement/autopilot-intro-verification.md`. No hosted migration, activation or inbox send is implied by local acceptance.


Weekly AI report #28 is now a canonical lifecycle type, with additive0017 observation history, weekly-only business preference and missed-topic mapping. Apply0017 before the matching worker; readiness probes required report columns. The existing worker `RADAR_EDUCATION_EMAILS=1` enables report discovery/delivery as well as course/guides, while the weekly report user opt-out remains independent. First report needs real completed-week observations; no fake data/backfill or forced Monday tick is part of rollout. Course/report share the optional cap and daytime. Use matching report-aware dispatch during pause/rollback, or stop/drain before older code that cannot understand ai_weekly_report. Preserve observations, preferences, immutable attempted envelopes and event keys. See `.factory/lifecycle-refinement/shipping/architecture.md` and final verification.
