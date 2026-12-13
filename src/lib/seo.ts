import type { Metadata } from 'next';
import { FEE_CENTS, PRICE_CENTS, TRIAL_DAYS } from './billing';
import { BLOG_POSTS, getPost, type BlogPostMeta, type BlogSlug } from './marketing-posts';

/** Public, fixed-origin facts only. Never derive crawler content from sessions, request hosts or customer data. */
export const SITE_ORIGIN = 'https://radar.thally.io';
export const SITE_NAME = 'Radar by Fairspleet';
export const PRICING = {
  currency: 'USD', monthly: PRICE_CENTS / 100, confirmation: FEE_CENTS / 100,
  firstInvoice: (PRICE_CENTS - FEE_CENTS) / 100, trialDays: TRIAL_DAYS,
} as const;
export const FREE_SUMMARY = 'Radar Free costs $0/month with your own OpenRouter API key. No card is required. All features and automation are included. You pay your providers for AI usage, including ElevenLabs for narrated videos.';
export const PRICING_SUMMARY = `$${PRICING.confirmation} card-confirmation payment, credited toward the first month; ${PRICING.trialDays}-day trial; $${PRICING.firstInvoice} first monthly invoice after the credit, then $${PRICING.monthly}/month. Cancel before the trial ends to avoid the monthly subscription charge.`;

const CORE_SEO_PAGES = [
  { path: '/', slug: 'home', index: true, title: 'Radar — Search, AI visibility and social marketing', description: 'Get researched articles, AI visibility checks and social drafts for your business. Free with your own AI key, or $50/month with AI included.', cardTitle: ['Get found by people.', 'And AI.'], cardDescription: 'Search, AI visibility and social marketing for your business.', label: 'Search · AI answers · Social' },
  { path: '/features/organic-search', slug: 'organic-search', index: true, title: 'Organic search and content marketing · Radar', description: 'Plan, research and publish articles for keywords your site can realistically win. Review every draft or enable blog autopilot in Radar by Fairspleet.', cardTitle: ['Articles built', 'to be discovered.'], cardDescription: 'Research, plan and publish where your website already lives.', label: 'Organic search' },
  { path: '/features/ai-visibility', slug: 'ai-visibility', index: true, title: 'AI visibility tracking across five assistants · Radar', description: 'Track whether ChatGPT, Perplexity, Gemini, Claude and Grok mention your business. See cited sites and turn missing answers into content with Radar.', cardTitle: ['Know what AI says', 'about your business.'], cardDescription: 'Five assistants. Weekly checks. Clear next steps.', label: 'AI visibility' },
  { path: '/features/backlinks', slug: 'backlinks', index: true, title: 'Optional, approved backlinks network · Radar', description: 'Join Radar’s optional backlinks network. Review relevant matches, approve placements and keep links disclosed. Joining is free; rankings are never guaranteed.', cardTitle: ['Relevant connections.', 'Approved by you.'], cardDescription: 'An optional backlinks network with disclosed, reviewed links.', label: 'Backlinks network' },
  { path: '/privacy', slug: 'privacy', index: true, title: 'Privacy Policy — Radar by Fairspleet', description: 'How Radar, a product of Fairspleet LLC, collects and uses account, business, billing and connected-service data, and your privacy choices.', cardTitle: ['Your data.', 'Your choices.'], cardDescription: 'How Radar collects, uses and protects your information.', label: 'Privacy policy' },
  { path: '/terms', slug: 'terms', index: true, title: 'Terms of Service — Radar by Fairspleet', description: 'Read Radar’s terms for accounts, the three-day trial, card confirmation, subscriptions, publishing and cancellation. Operated by Fairspleet LLC.', cardTitle: ['Clear terms.', 'Before you begin.'], cardDescription: 'Accounts, subscriptions, publishing and your responsibilities.', label: 'Terms of service' },
  { path: '/bot', slug: 'bot', index: true, title: 'RadarBot crawler information — Radar by Fairspleet', description: 'Learn why RadarBot visits customer websites, how it identifies itself, respects robots.txt and crawl delays, and how to control or report its access.', cardTitle: ['Meet RadarBot.'], cardDescription: 'What our crawler reads, why it visits and how to control access.', label: 'Crawler information' },
  { path: '/signup', slug: 'signup', index: false, title: 'Create your account · Radar', description: 'Create your Radar account to plan content, track AI visibility and manage search and social marketing. Review the trial and pricing terms before subscribing.', cardTitle: ['Your next customers', 'are looking.'], cardDescription: 'Create your Radar account and start with your website.', label: 'Create an account' },
  { path: '/signin', slug: 'signin', index: false, title: 'Sign in · Radar', description: 'Sign in to Radar by Fairspleet to manage your business profile, content calendar, search performance, AI visibility, social posts and subscription.', cardTitle: ['Welcome back', 'to Radar.'], cardDescription: 'Your content, visibility and next steps in one place.', label: 'Sign in' },
] as const;
const MARKETING_SEO_PAGES = [
  { path: '/features/daily-brief', slug: 'daily-brief', index: true, title: 'Daily Brief: conversations worth joining · Radar', description: 'Find relevant conversations on Reddit, X, LinkedIn, Hacker News and Quora. Review helpful replies drafted in your voice with Radar’s Daily Brief.', cardTitle: ['Conversations worth', 'joining. Every morning.'], cardDescription: 'Relevant threads and helpful replies in your voice.', label: 'Daily Brief' },
  { path: '/features/social-marketing', slug: 'social-marketing', index: true, title: 'Social content and marketing for your business · Radar', description: 'Create on-brand social posts and visuals with Radar. Review your library or enable separate generation and scheduling controls where publishing is available.', cardTitle: ['Your brand.', 'Across the conversation.'], cardDescription: 'Social posts and visuals, with control over what gets published.', label: 'Social marketing' },
  { path: '/features/performance', slug: 'performance', index: true, title: 'Search Console performance and next steps · Radar', description: 'Turn Google Search Console metrics into practical next steps. Track clicks, impressions and queries, then plan content refreshes for review in Radar.', cardTitle: ['Search performance.', 'With a next step.'], cardDescription: 'Measured Search Console data and useful content opportunities.', label: 'Performance' },
  { path: '/blog', slug: 'blog', index: true, title: 'Notes on getting found · Radar blog', description: 'Practical Radar guides for founders: organic search, AI visibility, useful community replies, Search Console refreshes and responsible backlinks.', cardTitle: ['Notes on', 'getting found.'], cardDescription: 'Practical guides for founders building visibility from zero.', label: 'Radar blog' },
] as const;
const BLOG_CARD_TITLES: Record<BlogSlug, readonly string[]> = {
  'does-chatgpt-recommend-you': ['Does ChatGPT', 'recommend your product?'],
  'rank-a-new-website': ['A new website.', 'A realistic search plan.'],
  'reddit-without-getting-banned': ['Be useful on Reddit.', 'Before you promote.'],
  'page-two-refresh': ['Refresh the pages', 'already getting seen.'],
  'safe-backlinks-new-sites': ['Earn relevant links.', 'Skip the shortcuts.'],
};
const BLOG_SEO_PAGES = BLOG_POSTS.map(post => ({ path: `/blog/${post.slug}` as const, slug: `blog-${post.slug}`, index: true, title: `${post.title} · Radar`, description: post.description, cardTitle: BLOG_CARD_TITLES[post.slug], cardDescription: post.dek, label: `${post.category} · Guide` }));
export const SEO_PAGES = [...CORE_SEO_PAGES, ...MARKETING_SEO_PAGES, ...BLOG_SEO_PAGES] as const;
export type SeoPath = typeof SEO_PAGES[number]['path'];
export const INDEXABLE_PAGES = SEO_PAGES.filter(page => page.index);
export function absoluteUrl(path: string): string { return new URL(path, SITE_ORIGIN).href; }
export function metadataFor(path: SeoPath): Metadata {
  const page = SEO_PAGES.find(p => p.path === path)!;
  const url = absoluteUrl(page.path);
  const post = page.path.startsWith('/blog/') ? getPost(page.path.slice(6)) : undefined;
  const image = { url: absoluteUrl(`/social/${page.slug}.png`), width: 1200, height: 630, type: 'image/png', alt: `${SITE_NAME}: ${page.cardTitle.join(' ')} ${page.cardDescription}` };
  return {
    title: page.title, description: page.description,
    alternates: { canonical: url, ...(post || page.path === '/blog' ? { types: { 'application/rss+xml': absoluteUrl('/blog/rss.xml') } } : {}) }, robots: { index: page.index, follow: true },
    openGraph: { locale: 'en_US', siteName: SITE_NAME, url, title: page.title, description: page.description, images: [image], ...(post ? { type: 'article' as const, publishedTime: post.date, modifiedTime: post.dateModified, authors: ['Radar team'], section: post.category } : { type: 'website' as const }) },
    twitter: { card: 'summary_large_image', title: page.title, description: page.description, images: [{ url: image.url, alt: image.alt }] },
  };
}

export const ROOT_METADATA: Metadata = {
  metadataBase: new URL(SITE_ORIGIN), title: SITE_NAME,
  verification: { other: { 'msvalidate.01': 'D4A4779CD5B1653E37E2C6038ABA2F5E' } },
  description: 'Search, AI visibility and social marketing for your business, from Radar by Fairspleet.',
  // Public routes explicitly opt in. New account/workspace routes remain non-indexable by default.
  robots: { index: false, follow: true },
};

export function publicStructuredData() {
  const organization = `${SITE_ORIGIN}/#organization`;
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', '@id': organization, name: 'Fairspleet', legalName: 'Fairspleet LLC', contactPoint: [
      { '@type': 'ContactPoint', contactType: 'customer support', email: 'support@thally.io' },
      { '@type': 'ContactPoint', contactType: 'legal and privacy', email: 'team@thally.io' },
    ] },
    { '@type': 'WebSite', '@id': `${SITE_ORIGIN}/#website`, name: SITE_NAME, url: absoluteUrl('/'), inLanguage: 'en', publisher: { '@id': organization } },
    { '@type': 'SoftwareApplication', '@id': `${SITE_ORIGIN}/#software`, name: 'Radar', url: absoluteUrl('/'), applicationCategory: 'BusinessApplication', operatingSystem: 'Web', publisher: { '@id': organization }, description: 'Search and social marketing software for small businesses: researched articles, AI visibility tracking, social content and relevant conversations.', offers: [
      { '@type': 'Offer', name: 'Radar Free', url: absoluteUrl('/#pricing'), priceCurrency: PRICING.currency, price: 0, description: FREE_SUMMARY },
      { '@type': 'Offer', name: 'Radar with AI included', url: absoluteUrl('/#pricing'), priceCurrency: PRICING.currency, price: PRICING.monthly, description: PRICING_SUMMARY },
    ] },
  ] };
}
/** Escape script-breaking input even though the current graph contains only static public facts. */
export function jsonLd(value: unknown): string { return JSON.stringify(value).replace(/</g, '\\u003c'); }

export function llmsText(): string {
  return `# Radar by Fairspleet\n\n> Radar is search, AI visibility and social marketing software for small businesses. It is a product of Fairspleet LLC.\n\nRadar learns from a business website, researches and drafts articles, tracks mentions across five AI assistants, prepares social posts and finds relevant conversations. Review-first is the default; automatic publishing requires separate opt-ins. Rankings and AI recommendations are not guaranteed.\n\n## Product and features\n\n${INDEXABLE_PAGES.filter(p => p.path === '/' || p.path.startsWith('/features/')).map(p => `- [${p.title}](${absoluteUrl(p.path)}): ${p.description}`).join('\n')}\n\n## Guides\n\n- [Radar blog](${absoluteUrl('/blog')})\n${BLOG_POSTS.map(post => `- [${post.title}](${absoluteUrl(`/blog/${post.slug}`)}): ${post.description}`).join('\n')}\n\n## Pricing\n\n${FREE_SUMMARY}\n\nWith AI included, the terms are a ${PRICING_SUMMARY} Both plans cover all businesses the account owns. Joining the optional backlinks network is free.\n\n- [Pricing and trial details](${absoluteUrl('/pricing.md')})\n- [Visible pricing](${absoluteUrl('/#pricing')})\n\n## Policies and contact\n\n- [Privacy policy](${absoluteUrl('/privacy')})\n- [Terms of service](${absoluteUrl('/terms')})\n- [RadarBot crawler information](${absoluteUrl('/bot')})\n\nSupport and billing: support@thally.io. Legal and privacy: team@thally.io.\n\n## Optional\n\n- [Expanded product context](${absoluteUrl('/llms-full.txt')})\n- [Public page sitemap](${absoluteUrl('/sitemap.xml')})\n- [Blog RSS feed](${absoluteUrl('/blog/rss.xml')})\n`;
}
export function pricingMarkdown(): string {
  return `# Radar pricing\n\nRadar is a product of Fairspleet LLC. Currency: ${PRICING.currency} (US dollars).\n\n## Free with your own AI key\n\n${FREE_SUMMARY} Manage your keys in Settings → Billing.\n\n## Radar with AI included\n\n- Subscription: $${PRICING.monthly} per month.\n- Card confirmation: a $${PRICING.confirmation} payment to begin the trial; this is credited toward the first month.\n- Trial: ${PRICING.trialDays} days after the card-confirmation payment succeeds.\n- First monthly invoice: $${PRICING.firstInvoice} after applying the $${PRICING.confirmation} credit to the $${PRICING.monthly} subscription price.\n- Subsequent monthly invoices: $${PRICING.monthly}.\n- Cancel before the trial ends to avoid the monthly subscription charge. The confirmation payment is a payment, not an authorization hold; refund terms are in the Terms of Service.\n- One account subscription covers all businesses you own. A business joined as a teammate can be covered by its owner.\n\n## Included\n\nContent Calendar and researched articles; AI visibility checks; Daily Brief conversations and draft replies; social posts and visuals; Search Console performance; supported blog publishing; team invitations; and the optional backlinks network. Joining the backlinks network is free.\n\nReview-first is the default. Blog autopilot and social automatic scheduling are separate opt-ins. Social publishing to X and LinkedIn is available where enabled in the workspace; other community replies are reviewed and posted by the user. No rankings or AI citations are guaranteed.\n\n## Manage billing\n\nUse Settings → Billing in your signed-in account for the Stripe billing portal, invoices, payment methods and cancellation.\n\n- [Visible pricing](${absoluteUrl('/#pricing')})\n- [Terms and refund policy](${absoluteUrl('/terms')})\n- [Privacy policy](${absoluteUrl('/privacy')})\n- [Product overview](${absoluteUrl('/')})\n\nSupport and billing: support@thally.io. Legal and privacy: team@thally.io.\n`;
}
export function llmsFullText(): string {
  return `${llmsText()}\n# Product details\n\n## Organic search and articles\n\nRadar reads the public website supplied by a customer and creates an editable Business Profile. It researches topics and drafts articles for a Content Calendar. Articles wait for approval by default. Blog autopilot requires an explicit opt-in, a connected publishing destination and a schedule. Supported destinations include Framer, Ghost, GitHub, Notion, Shopify, Webflow, Wix, WordPress, WordPress.com and signed webhooks. The GitHub connector opens a pull request; the customer merges it to publish.\n\n## AI visibility\n\nRadar checks prompts across ChatGPT, Perplexity, Gemini, Claude and Grok with web search enabled. It reports mentions, position and cited sites. A missing or failed collection is not proof of zero visibility. No one can guarantee an assistant will recommend a product.\n\n## Social and conversations\n\nDaily Brief finds relevant conversations and drafts replies for human review and posting. It does not automatically post community replies. Social Marketing prepares posts and visuals; automatic generation and scheduling are separate opt-ins. Publishing to connected X and LinkedIn accounts is available where enabled. Facebook, Reddit and Quora content remains copy-and-paste.\n\n## Search performance and links\n\nAn optional read-only Google Search Console connection supplies actual search performance. The optional backlinks network uses approved, disclosed links with sponsored or nofollow attributes; it does not promise higher rankings.\n\n${pricingMarkdown()}\n## Scope of this document\n\nThis file contains public product facts only. Account data, customer websites, drafts, tokens and billing records are private and are not included. The linked public product pages and policies remain authoritative.\n`;
}
export function textResponse(body: string, markdown = false): Response {
  return new Response(body, { headers: { 'Content-Type': `${markdown ? 'text/markdown' : 'text/plain'}; charset=utf-8`, 'X-Robots-Tag': 'noindex, follow', 'Cache-Control': 'public, max-age=3600' } });
}

/** Public editorial article data only; this never reads customer article records. */
export function blogStructuredData(post: BlogPostMeta) {
  const url = absoluteUrl(`/blog/${post.slug}`);
  return { '@context': 'https://schema.org', '@type': 'BlogPosting', '@id': `${url}#article`, headline: post.title, description: post.description, mainEntityOfPage: { '@type': 'WebPage', '@id': url }, datePublished: post.date, dateModified: post.dateModified,
    image: { '@type': 'ImageObject', url: absoluteUrl(`/social/blog-${post.slug}.png`), width: 1200, height: 630 },
    author: { '@type': 'Organization', name: 'Radar team', url: absoluteUrl('/blog') },
    publisher: { '@type': 'Organization', '@id': `${SITE_ORIGIN}/#organization`, name: 'Fairspleet', legalName: 'Fairspleet LLC' }, inLanguage: 'en' };
}
function xml(value: string): string { return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;'); }
export function blogRssXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Radar blog — Notes on getting found</title><link>${SITE_ORIGIN}/blog</link><description>Practical guides to search, AI visibility and responsible marketing.</description><language>en</language><atom:link href="${SITE_ORIGIN}/blog/rss.xml" rel="self" type="application/rss+xml"/>${BLOG_POSTS.map(post => { const url = absoluteUrl(`/blog/${post.slug}`); return `<item><title>${xml(post.title)}</title><link>${url}</link><guid isPermaLink="true">${url}</guid><description>${xml(post.description)}</description><category>${xml(post.category)}</category><pubDate>${new Date(post.date + 'T00:00:00Z').toUTCString()}</pubDate></item>`; }).join('')}</channel></rss>\n`;
}
