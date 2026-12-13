// Central env access. Every external integration reads its credentials here.
// RADAR_DEV_STUBS=1 swaps external providers for deterministic local stubs (development and automated tests only).
const e = process.env;
export const env = {
  appUrl: (e.APP_URL || 'http://localhost:3000').replace(/\/$/, ''),
  secretKey: e.RADAR_SECRET_KEY || '',
  devStubs: e.RADAR_DEV_STUBS === '1' && e.NODE_ENV !== 'production',
  /** DEV ONLY, with RADAR_DEV_STUBS=1: blog connector types that skip their stub and call the real platform, e.g.
   * "wordpress,ghost,webhook" (local Docker instances, see scripts/connectors/). Ignored without dev stubs. */
  realConnectors: (e.RADAR_REAL_CONNECTORS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  isProd: e.NODE_ENV === 'production',
  // Auth
  googleClientId: e.GOOGLE_CLIENT_ID || '',
  googleClientSecret: e.GOOGLE_CLIENT_SECRET || '',
  // Narrated explainers: worker-only credential; never projected into client state.
  elevenlabsKey: e.ELEVENLABS_API_KEY || '',
  elevenlabsModel: e.ELEVENLABS_MODEL_ID || 'eleven_v4',
  // AI providers (Radar's own models)
  anthropicKey: e.ANTHROPIC_API_KEY || '',
  openaiKey: e.OPENAI_API_KEY || '',
  xaiKey: e.XAI_API_KEY || '',
  // OpenRouter: when the key is set it is the first route for every AI call (text, images, AI Visibility);
  // the direct provider keys above stay as automatic fallback. Unset → behaviour is exactly as without OpenRouter.
  /** Also accepts OPEN_ROUTER_API_KEY (the spelling first used in Railway). */
  openrouterKey: e.OPENROUTER_API_KEY || e.OPEN_ROUTER_API_KEY || '',
  /** JSON: catalogue id → OpenRouter model id, merged over the built-in map ("" disables OpenRouter for that model). */
  openrouterModelMap: e.OPENROUTER_MODEL_MAP || '',
  /** OpenRouter image model for Photography / Illustration (default in ai/adapters/openrouter.ts). */
  openrouterImageModel: e.OPENROUTER_IMAGE_MODEL || '',
  /** JSON: AI Visibility engine → OpenRouter model id, e.g. {"Gemini":"google/gemini-4-argon"} ("" = direct API only). */
  openrouterVisModels: e.OPENROUTER_VIS_MODELS || '',
  // AI visibility engines (measurement targets)
  perplexityKey: e.PERPLEXITY_API_KEY || '',
  geminiKey: e.GEMINI_API_KEY || '',
  // AI visibility engine model ids (official APIs; override per deployment)
  visChatgptModel: e.VIS_CHATGPT_MODEL || 'gpt-6-sol',
  visPerplexityModel: e.VIS_PERPLEXITY_MODEL || 'sonar-pro',
  visGeminiModel: e.VIS_GEMINI_MODEL || 'gemini-flash-latest',
  visClaudeModel: e.VIS_CLAUDE_MODEL || 'claude-sonnet-5-5',
  visGrokModel: e.VIS_GROK_MODEL || 'grok-4.7',
  // Data providers
  dataforseoLogin: e.DATAFORSEO_LOGIN || '',
  dataforseoPassword: e.DATAFORSEO_PASSWORD || '',
  youtubeKey: e.YOUTUBE_API_KEY || '',
  openPageRankKey: e.OPENPAGERANK_API_KEY || '',
  // Social sources (Daily Brief)
  redditClientId: e.REDDIT_CLIENT_ID || '',
  redditClientSecret: e.REDDIT_CLIENT_SECRET || '',
  redditUserAgent: e.REDDIT_USER_AGENT || 'web:radar:1.0 (by /u/radar)',
  xBearer: e.X_BEARER_TOKEN || '',
  // Blog connectors (OAuth apps)
  webflowClientId: e.WEBFLOW_CLIENT_ID || '', webflowClientSecret: e.WEBFLOW_CLIENT_SECRET || '',
  notionClientId: e.NOTION_CLIENT_ID || '', notionClientSecret: e.NOTION_CLIENT_SECRET || '',
  wixClientId: e.WIX_CLIENT_ID || '', wixClientSecret: e.WIX_CLIENT_SECRET || '', wixShareUrlId: e.WIX_SHARE_URL_ID || '',
  shopifyClientId: e.SHOPIFY_CLIENT_ID || '', shopifyClientSecret: e.SHOPIFY_CLIENT_SECRET || '',
  wpcomClientId: e.WPCOM_CLIENT_ID || '', wpcomClientSecret: e.WPCOM_CLIENT_SECRET || '',
  githubClientId: e.GITHUB_CLIENT_ID || '', githubClientSecret: e.GITHUB_CLIENT_SECRET || '',
  shopifyApiVersion: e.SHOPIFY_API_VERSION || '2026-10',
  // Sandbox publisher for GitHub connections (.factory/sandbox-publisher/architecture.md §9). The switch RADAR_PUBLISH_SANDBOX
  // and its model, cap and transcript options are read at call time (services/publishing/sandbox/config.ts), not frozen here.
  /** Daytona API key. Worker only: never set it on web or model-proxy. */
  daytonaKey: e.DAYTONA_API_KEY || '',
  /** Runner snapshot, as its immutable UUID (never a snapshot name). Worker only. */
  publishSandboxSnapshotId: e.RADAR_PUBLISH_SANDBOX_SNAPSHOT_ID || '',
  /** https://<model-proxy host>/model: the only host a publishing sandbox may reach. Worker only. */
  publishModelProxyUrl: e.RADAR_PUBLISH_MODEL_PROXY_URL || '',
  /** HMAC secret for per-run model capabilities, 32 characters or more. Worker and model-proxy only; not derived from RADAR_SECRET_KEY. */
  publishCapabilitySecret: e.RADAR_PUBLISH_CAPABILITY_SECRET || '',
  // Social channels (connected X / LinkedIn accounts). Two LinkedIn apps: profile (Share on LinkedIn + OpenID Connect) and
  // page (Community Management only) — no fallback between them. X_BEARER_TOKEN above stays the Brief's search token.
  /** Also accepts XAPP_CLIENT_ID / XAPP_CLIENT_SECRET (the names used in Railway). */
  xClientId: e.X_CLIENT_ID || e.XAPP_CLIENT_ID || '', xClientSecret: e.X_CLIENT_SECRET || e.XAPP_CLIENT_SECRET || '',
  /** LinkedIn profile app. Also accepts LINKEDINAPP_CLIENT_ID / LINKEDINAPP_CLIENT_SECRET (the names used in Railway). */
  linkedinClientId: e.LINKEDIN_CLIENT_ID || e.LINKEDINAPP_CLIENT_ID || '', linkedinClientSecret: e.LINKEDIN_CLIENT_SECRET || e.LINKEDINAPP_CLIENT_SECRET || '',
  linkedinPageClientId: e.LINKEDIN_PAGE_CLIENT_ID || '', linkedinPageClientSecret: e.LINKEDIN_PAGE_CLIENT_SECRET || '',
  linkedinApiVersion: e.LINKEDIN_API_VERSION || '202610',
  instagramClientId: e.INSTAGRAM_CLIENT_ID || '', instagramClientSecret: e.INSTAGRAM_CLIENT_SECRET || '',
  instagramApiVersion: e.INSTAGRAM_API_VERSION || 'v24.0',
  /** New Instagram apps use a Facebook Login for Business Unified Login configuration. */
  metaAppId: e.META_APP_ID || '', metaAppSecret: e.META_APP_SECRET || '',
  instagramConfigId: e.INSTAGRAM_CONFIG_ID || '',
  metaGraphApiVersion: e.META_GRAPH_API_VERSION || 'v27.0',
  tiktokClientKey: e.TIKTOK_CLIENT_KEY || '', tiktokClientSecret: e.TIKTOK_CLIENT_SECRET || '',
  youtubeClientId: e.YOUTUBE_CLIENT_ID || '', youtubeClientSecret: e.YOUTUBE_CLIENT_SECRET || '',
  /** Allow blog connectors to reach private/internal hosts (self-hosted setups). Off by default (SSRF guard). */
  allowPrivateHosts: e.RADAR_ALLOW_PRIVATE_HOSTS === '1',
  // Email
  resendKey: e.RESEND_API_KEY || '',
  mailFrom: e.MAIL_FROM || 'Radar <hello@radar.local>',
  supportInbox: e.SUPPORT_INBOX || '',
  /** Comma-separated emails allowed to read /api/admin/metrics. Empty → the endpoint is off. */
  adminEmails: (e.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  // Storage
  storageDir: e.STORAGE_DIR || '.data/uploads',
  s3Bucket: e.S3_BUCKET || '', s3Region: e.S3_REGION || 'us-east-1', s3Endpoint: e.S3_ENDPOINT || '', s3PublicUrl: e.S3_PUBLIC_URL || '',
  crawlerUserAgent: e.CRAWLER_USER_AGENT || `RadarBot/1.0 (+${(e.APP_URL || 'https://radar.thally.io').replace(/\/$/, '')}/bot)`,
  // Trial billing (Stripe over REST, .factory/marketing-trial-gating/architecture.md §7, §11). RADAR_BILLING and
  // RADAR_BILLING_GRANDFATHER_BEFORE are read at call time (src/server/flags.ts), not frozen here.
  stripeSecretKey: e.STRIPE_SECRET_KEY || '',
  /** Read on the server and passed to /start-trial as a prop (not NEXT_PUBLIC_*, which would be inlined at build time). */
  stripePublishableKey: e.STRIPE_PUBLISHABLE_KEY || '',
  stripeWebhookSecret: e.STRIPE_WEBHOOK_SECRET || '',
  // Dedicated Radar customer portal configuration; empty uses the account default.
  stripePortalConfigurationId: e.STRIPE_PORTAL_CONFIGURATION_ID || '',
  /** The $50/month recurring USD price. */
  stripePriceId: e.STRIPE_PRICE_ID || '',
  /** Pinned Stripe-Version header. Code reads items.data[0].current_period_end, which needs Basil (2025-03-31) or later. */
  stripeApiVersion: e.STRIPE_API_VERSION || '2026-05-27.dahlia',
  // Abuse limits for anonymous onboarding (§8). RADAR_ANALYSIS_GLOBAL_PER_HOUR is read at call time (abuse/rateLimit.ts).
  /** X-Forwarded-For entries added by trusted proxies; the client IP is this many entries from the right. */
  trustedProxyHops: Math.max(1, Number(e.RADAR_TRUSTED_PROXY_HOPS) || 1),
  /** Opt-in challenge. Shared IP/address/global budgets always protect signup/security mail. */
  signupTurnstileRequired: e.RADAR_SIGNUP_TURNSTILE === '1',
  turnstileSecretKey: e.TURNSTILE_SECRET_KEY || '',
  guestTurnstileSecretKey: e.GUEST_TURNSTILE_SECRET_KEY || '',
  turnstileSiteKey: e.TURNSTILE_SITE_KEY || '',
};
// The OAuth callback needs both credentials. Only the explicit development stub can run without a client.
export const googleSignInAvailable = env.googleClientId ? !!env.googleClientSecret : env.devStubs;
export const oauthRedirect = (provider: string) => `${env.appUrl}/api/oauth/${provider}/callback`;
