import type { VideoStyleId } from './videoStyles';
export type { VideoStyleId } from './videoStyles';
// Shared types — the contract between server and client.
// Shapes mirror 02-system.md §1 and the prototype's per-business state ("B").

export type Role = 'Owner' | 'Admin' | 'Editor' | 'Viewer';

export type Appearance = 'system' | 'light' | 'dark';
export interface User { id: string; name: string; email: string; appearance?: Appearance }

export type Intent = 'Commercial' | 'Informational';
export type KwSource = 'site' | 'gsc' | 'competitor' | 'user';
export interface Keyword { kw: string; intent: Intent; vol: number | null; kd: number | null; src: KwSource; priority: boolean }
export interface KeywordSuggestion { kw: string; intent: Intent; vol: number | null; kd: number | null; src: KwSource; why: string }

export interface Brand {
  /** url (uploaded / detected file) | 'detected' (brand-colored tile) | null (not found) */
  logo: string | null;
  /** true when the user uploaded the logo themselves (Re-analyze never replaces it) */
  logoUploaded?: boolean;
  primary: string; secondary: string; voice: string; language: string; markets: string[];
}
export interface Profile {
  domain: string;
  business: { name: string; description: string; offerings: string[]; industry: string; positioning: string; differentiators: string[] };
  audience: { segments: string[]; buyers: string[]; needs: string[]; competitors: string[] };
  keywords: { list: Keyword[] };
  brand: Brand;
}
export type Edited = Record<string, true>;

export type GscStatus = 'none' | 'skipped' | 'syncing' | 'connected' | 'error';
export interface GscState { status: GscStatus; property: string | null; progress: number; lastSyncedThrough: string | null; error: string | null }

export type Cadence = 'daily' | 'weekdays' | 'custom';
export interface CalendarSettings { market: string; language: string; start: string; cadence: Cadence; perWeek: number }
export type EntryType = 'How-to' | 'Guide' | 'Comparison' | 'Listicle' | 'Explainer' | 'Template';
/** Safe, bounded local publishing diagnostics; never contains article/source payloads. */
export interface PublishDiagnosticReason {
  code: string; stage: 'discovery' | 'plan' | 'validation' | 'review' | 'repair'; reason: string;
  path?: string; size?: number; limit?: number; actual?: number; issues?: string[];
}
export interface PublishDiagnostic extends PublishDiagnosticReason { origin?: PublishDiagnosticReason }
export interface ArticlePublishError {
  http: number; message: string; platform?: string; hint?: string; source?: 'radar'; diagnostic?: PublishDiagnostic;
}

/** `pr_open`: a GitHub site pull request is open and Radar is waiting for it to be merged (nothing is live yet).
 *  `pr_closed`: that pull request was closed without merging (nothing was published); the user can reopen it or publish
 *  again. Only a confirmed merge makes a GitHub entry `published`. Other platforms go `publishing` → `published`. */
export type EntryStatus = 'proposed' | 'approved' | 'drafting' | 'draft' | 'review' | 'scheduled' | 'publishing' | 'pr_open' | 'pr_closed' | 'published' | 'failed';
/** The site pull request a GitHub publish opened (client view of `calendar_entries.publish_review`). */
export interface PublishReview {
  /** owner/repo, recorded when the pull request opened */
  repo: string; number: number; url: string;
  openedAt: string; checkedAt: string | null; mergedAt: string | null; closedAt: string | null;
  /** Plain sentence when the last check could not read the pull request (e.g. the GitHub connection needs reconnecting). */
  checkError: string | null;
}
export interface Measured { impr: number; clicks: number; pos: number }
export interface CalendarEntry {
  id: string; title: string; kw: string; type: EntryType; vol: number | null; kd: number | null; date: string;
  mode: 'new' | 'refresh'; url: string | null; measured: Measured | null;
  audience: string; relevance: string; dest: string | null; status: EntryStatus;
  publishError: ArticlePublishError | null; publishedUrl: string | null;
  /** Set for GitHub publishes once a pull request opened; null for every other platform. */
  publishReview: PublishReview | null;
}
export interface CalendarState { entries: CalendarEntry[]; settings: CalendarSettings; generatedAt: string | null }

export type Block = ['p' | 'h2' | 'h3', string] | ['ul', string[]];
export type ImageStyle = 'branded' | 'illustration' | 'photography' | 'infographic';
export interface VideoRef { id: string; title: string; channel: string; dur: string; views: string; why: string }
export interface Source { title: string; url: string; use: string; removed?: boolean; /** research notes (facts quoted from the source) — statistics in the draft must appear here */ notes?: string[] }
export interface ArticleBodyImage {
  id: string;
  /** Stable section identity plus the original heading index as a rename fallback. Empty heading = a headingless body. */
  after: { heading: string; occurrence: number; block: number };
  url: string; alt: string; prompt: string; seed: number;
}
/** unavailable: no image model can be used right now. failed: one was asked and did not deliver. */
export type ImageIssueReason = 'unavailable' | 'failed';
export interface ImageDirection { prompt: string; alt: string }
/** What the cover and each planned body image should literally show, derived from the written article. */
export interface ArticleImageDirections {
  /** Hash of the title, body and length these were derived from. A different key means they are stale. */
  key: string;
  /** 'ai': the direction step answered. 'fallback': built from the title, headings and section text; never reused. */
  source: 'ai' | 'fallback';
  /** The one named real-world thing the article is about, as the article writes it. null for a general topic. */
  subject: { name: string; kind: 'building' | 'place' | 'product' | 'organisation' | 'other' } | null;
  cover: ImageDirection;
  /** One per planned body image, in the order of planArticleBodyImages(body, brief.words). */
  sections: ImageDirection[];
  at: string;
}
/** A real picture from the business's own site is the cover. It applies only while `url` equals `img.url` (realCoverOf). */
export interface RealCover {
  /** 'radar': found during a draft. 'owner': a person gave the address. */
  by: 'radar' | 'owner';
  /** The stored 1200×628 file this record describes. */
  url: string;
  /** The page the picture was found on. null when the address given was the picture itself. */
  page: string | null;
  /** The picture's address on the business's site, after redirects. */
  src: string;
  at: string;
  /** Pixel size of the source picture. */
  w: number; h: number;
  /** 'crop': centre-cropped. 'backdrop': shown whole on a blurred copy of itself. */
  fit: 'crop' | 'backdrop';
  /** by 'radar': the subject it was matched to. */
  subject?: string;
}
export interface Article {
  entryId: string; generated: boolean; body: Block[];
  brief: { angle: string; outline: string[]; words: 900 | 1400 | 2200 };
  seo: { title: string; meta: string; slug: string };
  img: { style: ImageStyle; seed: number; prompt: string; /** Explicit custom requests require a model on later regenerations. */ modelRequired?: boolean; alt: string; url: string | null; /** `${style}:${seed}` the stored url was rendered for (stale url → render the template live) */ urlKey?: string | null;
    /** Who wrote `prompt`. 'radar': the direction step; it may be replaced. 'owner': a person; never rewritten. Absent: see coverDirectionIsOwners. */
    promptBy?: 'radar' | 'owner';
    /** Set when a person edited the alt text; Radar then leaves it alone. */
    altBy?: 'owner';
    /** The stored cover is the brand template because a model style could not be generated. Absent: not a placeholder. */
    placeholder?: { reason: ImageIssueReason; at: string } | null;
    /** The cover is a real picture from the business's own site. Read it through realCoverOf, never directly. */
    real?: RealCover | null;
    /** A person replaced a real picture with a generated cover. Radar no longer looks for a picture for this article. */
    noReal?: true };
  videos: string[]; videoMeta: VideoRef[]; sources: Source[];
  /** claim spans tied to sources: [blockIndex, text, sourceIndex] — used to flag claims when a source is removed */
  claims: { block: number; text: string; source: number }[];
  /** ISO time the last draft job finished (content area) */
  draftedAt?: string | null;
  /** Optional for articles created before inline illustrations were supported. */
  bodyImages?: ArticleBodyImage[];
  bodyImagesGeneratedAt?: string;
  /** Cached directions for the cover and body images (see ArticleImageDirections.key). */
  imageDirections?: ArticleImageDirections;
  /** The last draft could not make body images and left them out. Removed when a set is stored. */
  bodyImagesIssue?: { reason: ImageIssueReason; at: string } | null;
  /** Radar looked for a picture of this subject on the business's site and found none it was sure of. */
  realCoverMiss?: { key: string; at: string } | null;
  /** when videoMeta (YouTube suggestions) was fetched */
  videoFetchedAt?: string | null;
}
/** What the workspace carries per article once bodies load on demand (first-five architecture §3.2). */
export interface ArticleSummary { generated: boolean; outline: string[]; /** articles.updated_at, epoch ms */ v: number }

export type ConnType = 'wordpress' | 'ghost' | 'webflow' | 'notion' | 'wix' | 'shopify' | 'wpcom' | 'webhook' | 'framer' | 'nextjs';
/** Connection as the client sees it — never contains secrets. */
export interface ConnectionPublic { id: string; type: ConnType; url: string; target: string | null; targetId?: string | null; f: Record<string, string>; secretHint?: string | null; status: 'ok' | 'error'; lastError?: string | null }
export interface BlogState { conns: ConnectionPublic[]; defaultId: string | null; mode: 'review' | 'autopilot'; autopilotAckAt: string | null; paused: boolean; tz: string; time: string; /** platforms this deployment can connect (OAuth apps configured) */ available?: string[] }

export type Platform = 'linkedin' | 'x' | 'facebook' | 'reddit' | 'quora' | 'instagram' | 'tiktok' | 'youtube';
export type PackStyle = ImageStyle | 'custom';
export type ExplainerFormat = 'video' | 'carousel';
export type ExplainerPlatform = 'instagram' | 'tiktok' | 'youtube';
export interface SocialSlide { url: string; meta: MediaMeta; alt: string }
export interface SocialMediaGeneration {
  id: string; requestId: string; format: ExplainerFormat;
  videoStyle?: VideoStyleId; styleVersion?: number; requestedFormat?: ExplainerFormat | 'recommended';
  status: 'preparing' | 'queued' | 'narrating' | 'rendering' | 'ready' | 'failed' | 'needs_attention' | 'cancelled';
  stage?: string; reason: string; overridden: boolean; errorCode?: string;
  progress?: { done: number; total: number };
}
export interface MediaRecommendation { format: ExplainerFormat; reason: string; estimatedSeconds: number; sourceHash: string; requestId: string }
export interface SocialVideo { url: string; meta: MediaMeta; durationSec?: number; width?: number; height?: number; fps?: number }
export interface TikTokCreatorInfo {
  username: string; nickname: string; avatarUrl: string; privacyLevels: string[];
  commentDisabled: boolean; duetDisabled: boolean; stitchDisabled: boolean; maxVideoDurationSec: number;
}
export interface SocialPublishOptions {
  title?: string; privacy?: 'public' | 'private' | 'unlisted'; madeForKids?: boolean;
  tiktok?: {
    privacyLevel?: 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'FOLLOWER_OF_CREATOR' | 'SELF_ONLY';
    allowComment?: boolean; allowDuet?: boolean; allowStitch?: boolean;
    commercialContent?: boolean; brandOrganic?: boolean; brandedContent?: boolean; consent?: boolean;
  };
}
export interface SocialPost {
  /** 'user': the text and media were written or uploaded by a person (custom pack). Radar never writes, renders,
   *  regenerates or labels this post's media as AI. Set once by social.createCustom; never changed. Absent: Radar's. */
  author?: 'user';
  /** Persisted desired visual style for the next generation; does not relabel the saved attachment. */
  videoStyle?: VideoStyleId;
  slides?: SocialSlide[] | null;
  mediaGeneration?: SocialMediaGeneration | null;
  mediaRecommendation?: MediaRecommendation | null;
  mediaRevision?: number;
  generatedMedia?: { id: string; format: ExplainerFormat; sourceHash: string; aiGenerated: true; videoStyle?: VideoStyleId; styleVersion?: number };
  /** Uploaded video replaces the generated visual for Instagram, TikTok and YouTube publishing. */
  video?: SocialVideo | null;
  publishOptions?: SocialPublishOptions;
  publishOptionsRevision?: number;
  youtubeGeneratedTitle?: string;
  youtubeAutomation?: { defaultsVersion: string; acctId: string };
  text: string; style: PackStyle; seed: number; imageUrl: string | null; copiedAt: number | null; v: number;
  /** Size and type of the file at `imageUrl`, recorded when Radar renders it (social channels). Absent on older posts: the server checks the real file. */
  imageMeta?: MediaMeta | null;
  /** User direction for this platform, reused by Regenerate. */
  imagePrompt?: string;
  /** Latest in-flight image request; prevents stale renders replacing a newer image. */
  imageRequest?: string;
  /** Radar re-encoded the image to fit the platform's limits (Compress images). */
  compressed?: boolean;
  /** Publishing state from Radar (projected from `social_pubs` when `social.publishing`). Absent/null = never scheduled or posted by Radar. */
  pub?: Pub | null;
}
export interface SocialPack {
  /** One queued pack-wide regeneration; content is replaced only after every target succeeds. */
  regeneration?: { requestId: string; jobId: string; kind: 'text' | 'image'; startedAt: string };
  id: string; name: string; source: { kind: 'idea' | 'url' | 'article' | 'suggest' | 'custom'; label: string; ref?: string | null };
  created: string; style: PackStyle; custom?: string; voice?: string; auto: boolean; posts: Partial<Record<Platform, SocialPost>>;
}
export interface YouTubeAutoDefaults { acctId: string; privacy: 'private' | 'unlisted' | 'public'; madeForKids: boolean; version: string }
export interface SocialAuto {
  /** Built-in illustrations cost no model credits. */
  localIllustration?: boolean;
  videoStyle?: VideoStyleId;
  youtubeDefaults?: YouTubeAutoDefaults | null;
  youtubeDefaultsVersion?: string;
  generateMedia?: boolean;
  on: boolean; freq: 'daily' | 'custom'; days: string[]; platforms: Platform[]; style: ImageStyle; time: string;
  /** When a pack is ready: 'library' (default, also when absent) or 'schedule' (X and LinkedIn posts for the next day at `time`). Omitted from the workspace while publishing is off (absent = 'library'), and never acted on. */
  post?: 'library' | 'schedule';
}

/* ── Social channels (UPDATE-2026-10-23-social-channels; .factory/social-channels/architecture.md) ── */
/** A connectable account slot. One account per channel per business. */
export type SocialChannel = 'x' | 'li_profile' | 'li_page' | 'instagram' | 'tiktok' | 'youtube';
/** Connected account as the client sees it. Tokens never leave the server. */
export interface SocialAccount {
  id: string; ch: SocialChannel;
  /** X: display name. LinkedIn profile: member name. LinkedIn page: page name. */
  name: string;
  /** '@handle' (X only). */
  handle?: string | null;
  /** Token refresh failed, or (LinkedIn profile: no refresh token) the 60-day token reached its expiry: posts are held until the user reconnects. */
  expired?: boolean;
  /** When access ends without a reconnect (ISO). Set for LinkedIn profiles (60-day token, no refresh) and pages (365-day refresh token); absent for X (auto-refreshed). */
  expiresAt?: string | null;
  /** YouTube operator/configuration verification pause; grant was not classified as revoked. */
  verificationHold?: boolean;
}
/** Size and MIME type of an image file Radar would upload. */
export interface MediaMeta { bytes: number; type: string }
export type PubStatus = 'scheduled' | 'sending' | 'posted' | 'failed';
/** Why a pub failed (drives copy; `unknown` must not say "Nothing was published"). */
export type PubErrCode = 'rejected' | 'duplicate' | 'too_long' | 'media' | 'rate_limit' | 'unavailable' | 'auth' | 'quota' | 'unknown' | 'stale';
/** A post Radar scheduled or sent (handoff §1 `Pub`, plus server-computed fields). */
export interface Pub {
  status: PubStatus;
  /** Where it goes. Packs: the post's platform key. Brief: the item's platform when it was scheduled/posted (pinned; `pl` can't change while scheduled). */
  platform: 'x' | 'linkedin' | 'instagram' | 'tiktok' | 'youtube';
  /** YYYY-MM-DD and HH:MM in the business time zone (B.tz). Scheduled/sending: when it goes out. Posted: when it went out. Failed: when it was meant to go out. */
  date: string; time: string;
  /** The absolute instant of date+time in B.tz (ISO). Lock and past checks use this, never local clocks. */
  dueAt: string;
  /** SocialAccount.id; null after that account was disconnected (history only). */
  acct: string | null;
  /** Account label at send/schedule time ("@fieldnote", "Maya Chen", "Fieldnote · Page"), for history after a disconnect. */
  acctLabel?: string;
  /** User-facing error (failed only). One sentence, no trailing "Nothing was published." */
  err?: string | null;
  code?: PubErrCode | null;
  /** Posted: epoch ms. */
  at?: number | null;
  /** Posted: the live post URL (View on {Platform}). */
  url?: string | null;
  /** Daily Brief items only: posted or scheduled by Radar (not "I posted it"). */
  direct?: boolean;
  /** Server-computed: scheduled and its account is expired, so it is on hold. Never locked while held. */
  held?: boolean;
  /** API receipt removed; an accepted/uncertain upload must never be initialized again for this sid. */
  noResend?: boolean;
  needsApproval?: boolean;
  historyExpired?: boolean;
}
export interface SocialPage { id: string; name: string; followers: number | null }

export type BriefPlatform = 'reddit' | 'x' | 'linkedin' | 'hn' | 'quora';
/** Who a brief item is drafted for: the founder's personal account, or the company account (shown by business name). */
export type BriefAccount = 'founder' | 'company';
export interface BriefSettings { platforms: BriefPlatform[]; time: string; mention: 'asked' | 'relevant' | 'never'; /** Default both. */ accounts?: BriefAccount[] }
/** 'scheduled' is projected on read (never stored): the item has a scheduled or sending `pub`. It leaves the to-do list and counts.briefOpen. */
export type BriefItemState = 'open' | 'copied' | 'posted' | 'skipped' | 'expired' | 'scheduled';
export interface BriefItem {
  id: string; kind: 'reply' | 'post';
  /** Missing = 'founder' (items from before company drafting). */
  acct?: BriefAccount;
  plat?: BriefPlatform; where?: string; who?: string; url?: string; eng?: string; postedAt?: string; title: string; body?: string;
  replyTo?: { who: string; text: string } | null; asks?: boolean; fresh?: boolean;
  /** The community's rules forbid self-promotion: Radar drafted no mention variant (mention === help). */
  noMention?: boolean;
  /** The community's rules couldn't be read (found by search) */
  rulesUnknown?: boolean;
  plats?: BriefPlatform[]; pl?: BriefPlatform | null;
  tag: string; why: string;
  drafts: Record<string, string>; edits: Record<string, string>; mention: boolean; st: BriefItemState;
  /** Posts only: images Radar made for the post (Add visuals). null/absent = text only. */
  img?: BriefImages | null;
  /** Posted/scheduled by Radar (projected from `social_pubs` when `social.publishing`; always `direct: true`). */
  pub?: Pub | null;
}
export interface BriefImages {
  style: import('./imageOptions').StyleKey; seed: number;
  /** How many images (1–4; posts from before exact counts may have up to 5). */
  n: number;
  /** One per image, filled in as each one finishes; null while generating or if it failed. */
  urls: (string | null)[]; status: 'generating' | 'ready' | 'failed';
  /** Request identity survives remove/re-add races; jobId lets the UI recover from expired jobs. */
  request?: string; jobId?: string;
  /** Custom direction, retained for retries. */
  prompt?: string;
  /** User-safe failure detail for unavailable generation or a failed custom set. */
  error?: string;
  /** Custom image sets replace the current complete set only after every new image is stored. */
  pending?: { style: import('./imageOptions').StyleKey; seed: number; n: number; prompt: string };
  /** Parallel to `urls`: size/type recorded when each image is rendered (absent on older items). */
  meta?: (MediaMeta | null)[];
}
export interface BriefDay { date: string; scannedAt: string; items: BriefItem[]; stats?: Partial<Record<BriefPlatform, { read: number }>> }
export interface BriefState { setup: boolean; settings: BriefSettings; days: Record<string, BriefDay> }

export type AiEngine = 'ChatGPT' | 'Perplexity' | 'Gemini' | 'Claude' | 'Grok';
export interface AiPrompt { id: string; prompt: string; source: 'keyword' | 'user' }
export interface AiResult { id: string; promptId: string; prompt: string; engine: AiEngine; date: string | null; status: 'mentioned' | 'not-mentioned' | 'not-collected'; pos: number | null; cites: string[]; resp: string | null; collecting?: boolean }

export interface BacklinkPrefs { topics: string[]; max: 2 | 4 | 8; excludeCompetitors: boolean; outbound: boolean; qualify: boolean; autoApprove: boolean; minAuth: 30 | 50 | 70 }
export interface Proposal {
  id: string; direction: 'in' | 'out'; partnerBusinessId: string | null; partner: string; domain: string; about: string; fit: string; auth: number | null;
  page: string; pageTitle?: string; before: string; anchor: string; after: string; target: string; rel: string; disclosure: string;
  /** outbound only: the user's page (path) the sentence lives on */
  yourPage?: string; sentence?: string;
  decision: 'approved' | 'rejected' | 'auto' | null; note?: string | null;
}
export interface LiveLink { id: string; from: string; to: string; anchor: string; rel: string; since: string; status: 'live' | 'lost' | 'removal' | 'removed'; lastCheckedAt: string | null }
export interface BacklinksState { joined: boolean; prefs: Partial<BacklinkPrefs>; inbound: Proposal[]; outbound: Proposal[]; live: LiveLink[] }

export interface AiPrefs { writing: string; research: string }
export type InstructionKey = 'all' | 'articles' | 'social' | 'community' | 'linkedin' | 'x' | 'reddit' | 'facebook' | 'quora' | 'hn';
/** Standing writing instructions per set (Settings → Writing instructions). Sparse: absent = none. */
export type WritingInstructions = Partial<Record<InstructionKey, string>>;
export interface Member { id: string; userId: string | null; name: string | null; email: string; role: Role; status: 'active' | 'invited'; you: boolean }

export interface JobSummary { id: string; kind: string; status: 'queued' | 'running' | 'done' | 'failed'; progress: any; error: string | null; createdAt: string; ref: string | null }

/* ── First five optimizations (.factory/first-five-optimizations/architecture.md §1, §4) ── */
/** The three jobs Radar starts by itself when a business is committed. */
export type FirstRunKey = 'calendar' | 'brief' | 'visibility';
export interface FirstRunItem { key: FirstRunKey; jobId: string | null; status: 'queued' | 'running' | 'done' | 'failed'; progress: any; error: string | null }
/** The newest job for an item when it failed. `at` is ISO; `keep` is the calendar run's keep flag. Lives as long as the job row. */
export interface FailedJob { jobId: string; error: string | null; at: string; keep?: boolean }
/** One row of the Activity panel (a stored notification). `at` is ISO. */
export interface ActivityItem { id: string; msg: string; tone?: 'ok' | 'warn' | 'bad' | 'signal'; action?: { label: string; href: string }; at: string }

export interface SiteStats { pages: number | null; articles: number | null; ranking: number | null; analyzedAt: string | null }

export interface AutopilotState {
  enabled: boolean;
  enabledAt: string | null;
  lastRunAt: string | null;
  lastError: string | null;
  summary?: string;
}

/** Per-business workspace — the client's "B". Loaded by GET /api/b/:bid/workspace. */
export interface Workspace {
  id: string; rev: number; role: Role; status: 'onboarding' | 'active';
  /** "today" in the business timezone, YYYY-MM-DD */
  today: string; tz: string;
  /** Server time when this workspace was built (ISO). Clients may use it to correct clock skew for lock/past checks. */
  now?: string;
  autopilot?: AutopilotState;
  profile: Profile; edited: Edited;
  gsc: GscState;
  calendar: CalendarState;
  articles: Record<string, ArticleSummary>;
  blog: BlogState;
  social: {
    mediaGeneration?: boolean;
    packs: SocialPack[]; auto: SocialAuto; /** Last image setting used for social posts (Daily Brief included); the next default. */ img: import('./imageOptions').ImageSettings | null;
    /** Feature flag RADAR_SOCIAL_PUBLISHING for this business. Absent/false: no accounts, no pubs, and the UI is exactly as before this update. */
    publishing?: boolean;
    /** Connected accounts, at most one per channel (publishing only). */
    accounts?: SocialAccount[];
    /** Channels this deployment can connect: its OAuth app is configured (all three with RADAR_DEV_STUBS=1). */
    channels?: SocialChannel[];
  };
  brief: BriefState;
  backlinks: BacklinksState;
  ai: AiPrefs;
  /** Saved writing instructions. Always present ({} when none); visible to every role. */
  instructions: WritingInstructions;
  team: Member[];
  site: SiteStats;
  jobs: JobSummary[];
  /** Search Console query rows (last 28 days with data) for each profile keyword — exact, then normalized match. Empty when not connected. */
  measured: Record<string, { q: string; clicks: number; impr: number; ctr: number; pos: number } | null>;
  /** Suggested keywords (competitor gaps, GSC positions 20–40, profile needs) */
  kwSuggestions: KeywordSuggestion[];
  /** Server-computed counts for the sidebar and dashboard. `activityUnread`: notifications newer than this member's read cursor. */
  counts: { briefOpen: number; review: number; backlinksPending: number; highSuggestions: number; activityUnread: number };
  /** Onboarding draft state (step, saved). Present on every workspace; meaningful while status = 'onboarding'. */
  onboarding?: OnboardingState;
  /** First-week run, present only while one of its jobs is queued, running or failed (under 7 days, not dismissed). Absence is "done". */
  firstRun?: { at: string; items: FirstRunItem[] };
  /** Newest failed job per item: the calendar run, and drafts by entry id. */
  failed: { calendar: FailedJob | null; drafts: Record<string, FailedJob> };
  /** The owner's billing notice for the grace banner and trial chip. Absent when billing is not enforced for the owner or the owner is comp. */
  billing?: { payer: boolean; graceEndsAt?: string; trialEndsAt?: string };
}

/** `access: false` = the owner has no trialing/active subscription (billing on): hidden from the switcher, never current. Absent = true. */
export interface BusinessSummary { id: string; name: string; domain: string; brand: Pick<Brand, 'logo' | 'primary' | 'secondary'>; status: 'onboarding' | 'active'; role: Role; access?: boolean }

/** A business the signed-in user owns, deleted and still inside its restore window. Owner only. */
export interface DeletedBusiness { id: string; name: string; domain: string; brand: Pick<Brand, 'logo' | 'primary' | 'secondary'>; deletedAt: string; purgeAt: string }
export interface Me { user: User; businesses: BusinessSummary[]; currentId: string | null; deleted: DeletedBusiness[] }
export interface DeleteBusinessResult { id: string; name: string; domain: string; deletedAt: string; purgeAt: string; nextId: string | null }
export interface RestoreBusinessResult { id: string; name: string; /** false: restored but locked (no subscription) */ open: boolean }

/** RPC */
export interface ActResponse<T = any> { ok: boolean; data?: T; rev?: number; workspace?: Workspace; error?: string; code?: string }

// ── Gating, anonymous onboarding, trial billing (.factory/marketing-trial-gating/architecture.md §5) ──
export type SubStatus = 'none' | 'incomplete' | 'incomplete_expired' | 'trialing' | 'active' | 'past_due' | 'unpaid' | 'canceled' | 'paused';
/** 'domain' / 'analyzing' are derived from jobs, as before. */
export type DraftStep = 'review' | 'gsc' | 'save';
export interface OnboardingState {
  step?: DraftStep; savedAt?: string; tz?: string; committedAt?: string;
  /** Written by the commit that made the business active; `jobs` holds the tracked job id per row (first-five architecture §1). */
  firstRun?: { at: string; jobs?: Partial<Record<FirstRunKey, string | null>>; dismissedAt?: string };
}
export interface DraftSummary {
  id: string; domain: string; name: string;
  brand: Pick<Brand, 'logo' | 'primary' | 'secondary'>;
  step: DraftStep | null; savedAt: string | null; analyzed: boolean;
}
/** Signup pending variant (AC-S2). */
export type PendingProfile = Pick<DraftSummary, 'name' | 'domain' | 'brand'>;
/**
 * Account-wide AI credentials are write-only. No token, ciphertext or provider account details leave the server.
 */
export interface ByokStatus {
  available: boolean;
  connected: boolean;
  elevenlabs: boolean;
  blocked: 'subscription' | 'pending' | 'comp' | null;
}
/** The signed-in user's persisted billing account, independent of the selected business or billing gate. */
export interface BillingOverview {
  byok?: ByokStatus;
  provider: 'stripe' | 'stub' | 'none';
  enforced: boolean;
  status: SubStatus | 'comp';
  priceCents: number;
  currency: 'usd';
  interval: 'month';
  trialEnd: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  canManage: boolean;
  everSubscribed: boolean;
  /** ISO end of the past-due grace period, while in grace. */
  graceEndsAt?: string | null;
}
export interface BillingState {
  byok?: ByokStatus;
  /** false → billing off for this user; /start-trial redirects */
  enforced: boolean;
  provider: 'stripe' | 'stub' | 'none';
  /** ownAccess */
  access: boolean;
  status: SubStatus | 'comp';
  /** 'none' when access */
  mode: 'trial' | 'restart' | 'none';
  needsRestart: boolean;
  /** ISO: the subscription's trial_end, else the pending one, else a server preview (now + 3 days) */
  trialEnd: string | null;
  trialEndIsPreview: boolean;
  /** ISO, for the restart success copy */
  currentPeriodEnd: string | null;
  /** 100 for a trial; an open invoice's amount_due or PRICE_CENTS for a restart */
  dueTodayCents: number;
  priceCents: number; trialDays: number;
  /** drives "Back to your profile" (AC-G8) */
  hasDraft: boolean;
  draft: DraftSummary | null;
}
/** The publishable key is read on the server and passed as a prop (not NEXT_PUBLIC_*). */
export interface TrialPageProps { state: BillingState; publishableKey: string | null; /** Signed-in user's email, for the "Signed in as" footer. */ email?: string }
export interface OnboardingStageProps {
  byok?: ByokStatus;
  /** 'none' = /start before the first POST /api/b */
  actor: 'guest' | 'user' | 'none';
  user: { name: string; email?: string } | null;
  draft: DraftSummary | null;
  /** SaveStep label: true → "Save profile & open dashboard" */
  saveCommits: boolean;
  /** cleaned and validated ?domain= */
  autoDomain: string | null;
  /** The owner's deleted businesses still inside their restore window; [] for a guest and for /start. */
  deleted: DeletedBusiness[];
}
export type AuthResult = { ok: true; next: string; verificationRequired?: never } | { ok: true; verificationRequired: true; next?: never };

/** Server-only publication snapshot and identifier-free lifecycle tombstone; never API identifiers in retention state. */
export interface SocialPubPayload {
  youtubeAutomation?: { defaultsVersion: string; acctId: string; mode: 'master' | 'standalone' };
  text?: string; media?: { url: string; bytes: number | null; type: string | null }[]; video?: SocialVideo | null; options?: SocialPublishOptions; manual?: boolean; providerRef?: string; processingStartedAt?: number;
  youtubeRetention?: { scrubbedAt: number; reason: 'disconnect' | 'revoked' | 'delete' | 'cache_expired'; noResend: boolean; needsApproval: boolean };
}
