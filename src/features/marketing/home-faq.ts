import { PRICING } from '@/lib/seo';

export const HOME_FAQS = [
  {
    question: 'What happens when I enter my website?',
    answer: 'Radar reads your website and builds a business profile. Review what you offer and who you serve before you sign up.',
  },
  {
    question: 'Can I see which AI assistants mention me?',
    answer: 'Radar checks your prompts every week across ChatGPT, Perplexity, Gemini, Claude and Grok. Read the answers, see where you appear and follow the sources each assistant cites. If a check fails, Radar keeps the last result. Questions with no results yet show “Not collected”.',
  },
  {
    question: 'Can I use Radar before I have customers?',
    answer: 'Yes. Start with your website. Radar finds search terms a new site can compete for, drafts articles around them and points you to people already looking for a solution like yours. Rankings and AI recommendations take time and aren’t guaranteed.',
  },
  {
    question: 'Do I need Google Search Console?',
    answer: 'No. Connect it to see which searches bring people to your site and which pages could use an update. Radar uses read-only access and imports up to 16 months of available history.',
  },
  {
    question: 'Does Radar post community replies for me?',
    answer: 'You review and post each reply yourself. Copy a draft into the conversation, or use Reply now on X to open the reply box there.',
  },
  {
    question: 'Will replies mention my product?',
    answer: 'By default, personal replies mention your product when someone asks for a recommendation and disclose that you work on it. You can change this setting or choose a reply that leaves your product out. Reddit drafts never include links.',
  },
  {
    question: 'Can Radar write and publish articles automatically?',
    answer: 'Yes. Radar researches and drafts articles for your content calendar. By default, you approve each one before it goes live. To publish automatically, connect your blog, set a schedule and confirm Daily autopilot.',
  },
  {
    question: 'Where can Radar publish articles?',
    answer: 'Connect Framer, Ghost, GitHub, Notion, Shopify, Webflow, Wix, WordPress or WordPress.com. You can also use a signed webhook. On GitHub, Radar opens a pull request for you to review and merge.',
  },
  {
    question: 'Can Radar create social posts automatically?',
    answer: 'Yes. In Social Marketing, turn on Automatic generation and choose your days. Radar creates posts and visuals from your articles and business profile. Save them for review or, where available, schedule them for the next day.',
  },
  {
    question: 'Which social platforms can I publish to?',
    answer: 'Check Settings to see whether your workspace supports publishing to X and LinkedIn. You can copy drafts for Facebook, Reddit and Quora and post them yourself.',
  },
  {
    question: 'Can I pause automatic publishing?',
    answer: 'Yes. Pause blog publishing to hold articles while drafting continues. For social posts, turn off Automatic generation and unschedule any queued posts you want to stop.',
  },
  {
    question: 'How does the backlinks network work?',
    answer: 'Joining is optional. You can review each proposed link or approve matches automatically using your own rules. Links are disclosed, marked as sponsored or nofollow, and checked weekly. You can leave anytime. Links don’t guarantee higher rankings.',
  },
  {
    question: 'How much does Radar cost?',
    answer: `Radar Free includes every feature with your own OpenRouter key. You pay your AI providers directly. With AI included, Radar costs $${PRICING.monthly} a month after a ${PRICING.trialDays}-day trial. Both plans cover every business you own and the teammates you invite.`,
  },
  {
    question: 'How does bringing my own key work?',
    answer: 'Choose Free and connect an OpenRouter API key. Add an ElevenLabs key if you want narrated videos. Your team and scheduled tasks use your keys, so consider setting spending limits. Manage or disconnect keys in Settings → Billing. If you already subscribe, you can switch after your subscription ends.',
  },
  {
    question: `Why do I pay $${PRICING.confirmation} to start the trial?`,
    answer: `The payment confirms your card and starts your trial. We credit it toward your first month, so your first invoice is $${PRICING.firstInvoice}. After that you pay $${PRICING.monthly} a month.`,
  },
  {
    question: 'How do I manage or cancel my subscription?',
    answer: 'Open Billing in Settings to update your card, download invoices or cancel through Stripe. Cancel before the trial ends to avoid the monthly charge.',
  },
];
