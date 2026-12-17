// PC-4 QA: the synthetic dataset. Everything here is invented; hosts use the reserved .test / .example names.
// One answer = one row of ai_results. `null` for an assistant = no row at all for that question.
// Shorthand per assistant: ['m', pos, cites] mentioned · ['x', cites] not mentioned · ['-', cites?] not collected.
export const ENGINES = ['ChatGPT', 'Perplexity', 'Gemini', 'Claude', 'Grok'];
const D1 = '2026-12-14', D2 = '2026-12-15';

const LONG_NAME = 'The Extraordinarily Long-Named International Consortium of Independent Artisanal Typeface Foundries & Letterpress Studios Ltd';
const LONG_DOMAIN = 'the-extraordinarily-long-named-international-consortium-of-typeface-foundries.letterpress-studios.test';
const Q200 = 'Which independent typeface foundry should a mid-sized publishing house choose when it needs a complete serif and sans family with variable axes, broad language coverage, flexible licences and support?';
const TOKEN100 = 'Supercalifragilisticexpialidocious'.repeat(3).slice(0, 100);
if (Q200.length !== 200) throw new Error('Q200 is ' + Q200.length + ' characters');
if (TOKEN100.length !== 100) throw new Error('TOKEN100 is ' + TOKEN100.length);

export const businesses = {
  // 1. No questions at all, no keywords: the first-question state. visibility.list has nothing to create.
  empty: { name: 'Quiet Harbor Books', domain: 'quietharbor.test', keywords: [], questions: [] },

  // 2. Questions, nothing collected, no job queued.
  waiting: { name: 'Lantern Tea Co', domain: 'lanterntea.test', keywords: [], questions: [
    { q: 'Where can I buy loose leaf tea online?', a: [['-'], ['-'], ['-'], ['-'], ['-']] },
    { q: 'What is the best tea subscription box?', a: [['-'], ['-'], ['-'], ['-'], ['-']] },
    { q: 'Which tea shops ship oolong overnight?', a: [['-'], ['-'], ['-'], ['-'], ['-']] },
  ] },

  // 3. All collected, none mentioned, some third-party links: the "0 everywhere" case.
  none: { name: 'Northfield Bikes', domain: 'northfieldbikes.test', keywords: [], questions: [
    { q: 'What is the best commuter bike under $900?', a: [
      ['x', ['https://bikeradar.example/best', 'https://rei.example/bikes']], ['x', ['https://www.bikeradar.example/a', 'https://reddit.example/r/bikes']], ['x', []], ['x', []], ['x', ['https://bikeradar.example/b']]] },
    { q: 'Which bike shops offer free tune-ups?', a: [['x', ['https://rei.example/x']], ['x', []], ['x', []], ['x', []], ['x', []]] },
    { q: 'How do I choose a gravel bike frame size?', a: [['x', []], ['x', []], ['x', []], ['x', []], ['x', []]] },
    { q: 'Where can I rent an e-bike for a weekend?', a: [['x', []], ['x', ['https://cyclingweekly.example/a']], ['x', []], ['x', []], ['x', []]] },
  ] },

  // 4. Mixed. Search Console connected with data, keywords set (Q1 is a keyword question, so nothing is auto-created).
  mixed: { name: 'Paper & Pixel', domain: 'paperpixel.test', gsc: 'connected', keywords: [
    { kw: 'design tool for small studios', priority: true, vol: 1900 }, { kw: 'design handoff', priority: false, vol: 880 }, { kw: 'brand guidelines software', priority: false, vol: 320 }],
  questions: [
    { q: 'What is the best design tool for a small studio?', source: 'keyword', a: [
      ['m', 1, ['https://paperpixel.test/pricing', 'https://www.g2.example/categories/design', 'https://capterra.example/design']],
      ['m', 2, ['https://www.paperpixel.test/blog/studio-tools', 'https://www.paperpixel.test/', 'https://paperpixel.test/pricing', 'https://g2.example/x']],
      ['m', 3, ['https://docs.paperpixel.test/start', 'https://reddit.example/r/design']],
      ['m', 11, []],
      ['m', 22, ['https://g2.example/a', 'https://g2.example/b', 'https://www.g2.example/c', 'https://techradar.example/best']]] },
    { q: 'How do I hand off designs to developers?', a: [
      ['m', null, ['https://notpaperpixel.test/a', 'https://capterra.example/handoff']],
      ['x', ['https://g2.example/handoff', 'https://capterra.example/b', 'https://reddit.example/r/web', 'https://wikipedia.example/wiki/Handoff']],
      ['x', []],
      ['-'],
      ['-', ['https://stale.example/x']]] },
    { q: 'Which tools help a freelance designer send proposals?', a: [
      ['x', ['https://zeta.example/p', 'https://alpha.example/p', 'https://beta.example/p']],
      ['x', ['https://alpha.example/q', 'https://delta.example/q', 'https://paperpixel.test.evil.example/x']],
      ['m', 2, ['https://app.paperpixel.test/login']],
      ['x', ['not a link', '']],
      ['-']] },
    { q: 'Is there an affordable alternative to the big design suites?', a: [['-'], ['-'], ['-'], ['-'], ['-']] },
    { q: 'What do agencies use for brand guidelines?', a: [
      ['x', ['https://g2.example/brand']],
      ['x', ['https://beta.example/y']],
      ['x', ['https://techradar.example/brand', 'https://gamma.example/x']],
      ['x', ['https://capterra.example/brand']],
      ['x', ['https://reddit.example/r/brand']]], date: D2 },
  ] },

  // 5. Stress: long name, long domain, a 200-character question, a 100-character unbreakable token, a missing row.
  stress: { name: LONG_NAME, domain: LONG_DOMAIN, keywords: [], questions: [
    { q: Q200, a: [
      ['m', 104, ['https://' + LONG_DOMAIN + '/catalogue/families/serif-and-sans/variable-axes/licensing-and-language-coverage?ref=answer', 'https://a-very-long-third-party-directory-of-independent-type-foundries.example/listing']],
      ['x', ['https://a-very-long-third-party-directory-of-independent-type-foundries.example/x']], ['-'], ['m', null, []], ['x', []]] },
    { q: 'Compare ' + TOKEN100 + ' foundries', a: [['x', []], ['m', 1, []], ['x', []], ['-'], ['x', []]] },
    { q: 'Who sells letterpress type by the pound?', a: [['m', 3, []], ['x', []], ['x', []], ['x', []], null] },
  ] },

  // 6. One question, collected, one mention, no links at all: Sources must be absent; singular wording.
  nolinks: { name: 'Solo Kiln Pottery', domain: 'solokiln.test', keywords: [], questions: [
    { q: 'Where can I take a pottery class this weekend?', a: [['m', 1, []], ['x', []], ['x', []], ['x', []], ['x', []]] },
  ] },

  // 7. Keywords and no questions: the first view by a non-Viewer creates keyword questions (dev stub) and queues a run.
  auto: { name: 'Maple Ledger', domain: 'mapleledger.test', keywords: [
    { kw: 'bookkeeping software', priority: true, vol: 5400 }, { kw: 'invoice template', priority: false, vol: 2900 }, { kw: 'expense tracker', priority: false, vol: 1300 }], questions: [] },
};
export const DATES = { D1, D2 };
export const STRESS = { LONG_NAME, LONG_DOMAIN, Q200, TOKEN100 };

/** A plausible answer body for a collected row, naming the business only when it is a mention. */
export function answerText(biz, engine, kind) {
  return kind === 'm'
    ? `For this, a few options stand out.\n\n1. Northwind Suite: broad, but heavy.\n2. ${biz.name}: a focused choice that small teams pick for its pricing and templates (${biz.domain}).\n3. Fieldnote: lighter, fewer integrations.\n\n${engine} synthetic answer, QA fixture.`
    : `For this, the usual recommendations are Northwind Suite, Fieldnote and Harbor Kit. Each covers the basics; compare pricing and support before choosing.\n\n${engine} synthetic answer, QA fixture.`;
}
