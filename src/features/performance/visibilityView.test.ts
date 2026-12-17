// PC-AC5 / PC-AC6 / PC-AC7, the React-free part: what the AI Visibility report says for the rows it is given.
// The rows are shaped like `visibility.list` returns them: one per question and assistant.
import { describe, expect, it } from 'vitest';
import { AI_ENGINES } from '@/lib/constants';
import type { AiEngine, AiResult } from '@/lib/types';
import { answerSentence, byAssistant, headlineOf, headlineText, hostOf, ordinal, ownCite, questionVerdict, resultOf, shareOf, sourcesOf, totalsOf } from './visibilityView';

const DOMAIN = 'paperpixel.co';
let n = 0;
const row = (engine: AiEngine, status: AiResult['status'], over: Partial<AiResult> = {}): AiResult =>
  ({ id: 'r' + ++n, promptId: 'q1', prompt: 'best design tools for small studios', engine, date: status === 'not-collected' ? null : '2026-12-14', status, pos: null, cites: [], resp: status === 'not-collected' ? null : 'An answer.', ...over });
const blank = (promptId = 'q1') => AI_ENGINES.map(e => row(e, 'not-collected', { promptId }));

// Two questions, five assistants. Six answers are in, three mention the business, two link to it, four are still out.
const mixed = (): AiResult[] => [
  row('ChatGPT', 'mentioned', { pos: 2, cites: ['https://paperpixel.co/pricing', 'https://www.paperpixel.co/blog/a', 'https://www.g2.com/categories/design'] }),
  row('Perplexity', 'mentioned', { pos: 1, cites: ['https://docs.paperpixel.co/start', 'https://g2.com/products/x', 'https://en.wikipedia.org/wiki/Design'] }),
  row('Gemini', 'not-mentioned', { cites: ['https://www.g2.com/a', 'https://www.capterra.com/b'] }),
  row('Claude', 'not-collected'),
  row('Grok', 'not-collected', { collecting: true }),
  row('ChatGPT', 'not-mentioned', { promptId: 'q2', cites: ['https://capterra.com/c'] }),
  row('Perplexity', 'mentioned', { promptId: 'q2', pos: null }),
  row('Gemini', 'not-mentioned', { promptId: 'q2' }),
  row('Claude', 'not-collected', { promptId: 'q2' }),
  row('Grok', 'not-collected', { promptId: 'q2' }),
];

describe('the verdict', () => {
  it('nothing collected: Radar is collecting, and nothing is reported as a miss', () => {
    const t = totalsOf([...blank('q1'), ...blank('q2')], DOMAIN);
    expect(t).toEqual({ collected: 0, mentioned: 0, linked: 0, uncollected: 10 });
    expect(headlineOf(t)).toBe('collecting');
    expect(headlineText(t, 'Paper & Pixel')).toBe('Radar is collecting answers about Paper & Pixel.');
  });

  it('collected with no mention: says so, out of the answers that came in only', () => {
    const rows = [row('ChatGPT', 'not-mentioned'), row('Perplexity', 'not-mentioned'), row('Gemini', 'not-collected'), row('Claude', 'not-collected'), row('Grok', 'not-collected')];
    const t = totalsOf(rows, DOMAIN);
    expect(t).toEqual({ collected: 2, mentioned: 0, linked: 0, uncollected: 3 });
    expect(headlineOf(t)).toBe('none');
    expect(headlineText(t, 'Paper & Pixel')).toBe('AI assistants aren’t mentioning Paper & Pixel yet.');
  });

  it('some mentions: m of n counts collected answers, never the ones still out', () => {
    const t = totalsOf(mixed(), DOMAIN);
    expect(t).toEqual({ collected: 6, mentioned: 3, linked: 2, uncollected: 4 });
    expect(headlineOf(t)).toBe('some');
    expect(headlineText(t, 'Paper & Pixel')).toBe('AI assistants mention Paper & Pixel in 3 of 6 answers.');
  });

  it('one answer in total reads as one answer', () => {
    expect(headlineText(totalsOf([row('ChatGPT', 'mentioned', { pos: 1 })], DOMAIN), 'Paper & Pixel')).toBe('AI assistants mention Paper & Pixel in 1 of 1 answer.');
  });

  it('links to your site are counted per answer, not per link', () => {
    const three = row('ChatGPT', 'not-mentioned', { cites: ['https://paperpixel.co/', 'https://paperpixel.co/pricing', 'https://blog.paperpixel.co/post'] });
    expect(totalsOf([three], DOMAIN).linked).toBe(1);
    expect(totalsOf([three, row('Gemini', 'mentioned', { cites: ['https://g2.com/x'] })], DOMAIN).linked).toBe(1);
  });

  it('an answer still being collected keeps counting as what it last was', () => {
    const before = totalsOf([row('ChatGPT', 'mentioned', { pos: 1 }), row('Grok', 'not-collected')], DOMAIN);
    const during = totalsOf([row('ChatGPT', 'mentioned', { pos: 1, collecting: true }), row('Grok', 'not-collected', { collecting: true })], DOMAIN);
    expect(during).toEqual(before);
    expect(during).toEqual({ collected: 1, mentioned: 1, linked: 0, uncollected: 1 });
  });
});

describe('by assistant', () => {
  it('each assistant gets its own m of n, in the order of the list', () => {
    expect(byAssistant(mixed(), AI_ENGINES)).toEqual([
      { engine: 'ChatGPT', mentioned: 1, collected: 2 },
      { engine: 'Perplexity', mentioned: 2, collected: 2 },
      { engine: 'Gemini', mentioned: 0, collected: 2 },
      { engine: 'Claude', mentioned: 0, collected: 0 },
      { engine: 'Grok', mentioned: 0, collected: 0 },
    ]);
  });

  it('an assistant with no rows at all is still listed, with nothing collected', () => {
    const tallies = byAssistant([row('ChatGPT', 'mentioned')], AI_ENGINES);
    expect(tallies.map(t => t.engine)).toEqual(AI_ENGINES);
    expect(tallies[4]).toEqual({ engine: 'Grok', mentioned: 0, collected: 0 });
  });

  it('the per-assistant tallies add up to the overall ones', () => {
    const rows = mixed(); const t = totalsOf(rows, DOMAIN); const tallies = byAssistant(rows, AI_ENGINES);
    expect(tallies.reduce((s, x) => s + x.collected, 0)).toBe(t.collected);
    expect(tallies.reduce((s, x) => s + x.mentioned, 0)).toBe(t.mentioned);
  });

  it('the meter is the share of collected answers, and empty when there are none', () => {
    expect(shareOf(1, 2)).toBe(50);
    expect(shareOf(2, 3)).toBe(67);
    expect(shareOf(3, 3)).toBe(100);
    expect(shareOf(0, 4)).toBe(0);
    expect(shareOf(0, 0)).toBe(0);
  });
});

describe('a question', () => {
  const q = (id: string) => mixed().filter(r => r.promptId === id);
  it('says how many of the assistants that answered mentioned the business', () => {
    expect(questionVerdict(q('q1'))).toEqual({ mentioned: 2, collected: 3, text: 'Mentioned by 2 of 3 assistants' });
    expect(questionVerdict(q('q2'))).toEqual({ mentioned: 1, collected: 3, text: 'Mentioned by 1 of 3 assistants' });
  });
  it('is waiting, not missed, while no assistant has answered', () => {
    expect(questionVerdict(blank())).toEqual({ mentioned: 0, collected: 0, text: 'Waiting for answers' });
  });
  it('a miss is only ever an answer that came in', () => {
    expect(questionVerdict([row('ChatGPT', 'not-mentioned'), ...blank().slice(1)]).text).toBe('Mentioned by 0 of 1 assistant');
  });
});

describe('a result, in words', () => {
  it('a mention gives its place among the products named', () => {
    expect(resultOf(row('ChatGPT', 'mentioned', { pos: 2 }))).toEqual({ kind: 'mentioned', words: 'Mentioned 2nd', label: 'ChatGPT: mentioned, 2nd among the products named' });
    expect(resultOf(row('Grok', 'mentioned', { pos: 11 })).words).toBe('Mentioned 11th');
  });
  it('a mention without a place is just a mention', () => {
    expect(resultOf(row('Claude', 'mentioned', { pos: null }))).toEqual({ kind: 'mentioned', words: 'Mentioned', label: 'Claude: mentioned' });
    expect(resultOf(row('Claude', 'mentioned', { pos: 0 })).words).toBe('Mentioned');
  });
  it('a miss and a missing answer are told apart', () => {
    expect(resultOf(row('Gemini', 'not-mentioned'))).toEqual({ kind: 'missed', words: 'Not mentioned', label: 'Gemini: not mentioned' });
    expect(resultOf(row('Gemini', 'not-collected'))).toEqual({ kind: 'waiting', words: 'No answer yet', label: 'Gemini: no answer yet' });
  });
  it('a result being collected says so, whatever it was before', () => {
    expect(resultOf(row('Perplexity', 'not-collected', { collecting: true }))).toEqual({ kind: 'checking', words: 'Checking…', label: 'Perplexity: checking now' });
    expect(resultOf(row('Perplexity', 'mentioned', { pos: 3, collecting: true })).kind).toBe('checking');
  });
  it('no result is a bare number or a #n', () => {
    for (const r of mixed()) expect(resultOf(r).words).toMatch(/^(Mentioned( \d+(st|nd|rd|th))?|Not mentioned|No answer yet|Checking…)$/);
  });
  it('the answer sheet states the result as a sentence', () => {
    expect(answerSentence(row('ChatGPT', 'mentioned', { pos: 2 }), 'Paper & Pixel')).toBe('ChatGPT mentioned Paper & Pixel, 2nd among the products it named.');
    expect(answerSentence(row('ChatGPT', 'mentioned', { pos: null }), 'Paper & Pixel')).toBe('ChatGPT mentioned Paper & Pixel in this answer.');
    expect(answerSentence(row('Gemini', 'not-mentioned'), 'Paper & Pixel')).toBe('Gemini didn’t mention Paper & Pixel in this answer.');
  });
});

describe('ordinal', () => {
  it('first to fourth, the teens, and the twenties', () => {
    expect([1, 2, 3, 4, 9, 10].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '9th', '10th']);
    expect([11, 12, 13, 14].map(ordinal)).toEqual(['11th', '12th', '13th', '14th']);
    expect([20, 21, 22, 23, 24].map(ordinal)).toEqual(['20th', '21st', '22nd', '23rd', '24th']);
    expect([101, 111, 112, 113, 122].map(ordinal)).toEqual(['101st', '111th', '112th', '113th', '122nd']);
  });
});

describe('where the answers come from', () => {
  it('nothing to show when no collected answer has a link', () => {
    expect(sourcesOf(blank(), DOMAIN)).toBeNull();
    expect(sourcesOf([row('ChatGPT', 'mentioned', { pos: 1 }), row('Gemini', 'not-mentioned')], DOMAIN)).toBeNull();
  });

  it('counts answers per site, with www. ignored and the business and its subdomains as one row', () => {
    // g2.com: ChatGPT q1, Perplexity q1, Gemini q1. capterra.com: Gemini q1, ChatGPT q2. Own: ChatGPT q1 (two links), Perplexity q1 (docs.).
    expect(sourcesOf(mixed(), DOMAIN)).toEqual({ own: 2, others: [{ host: 'g2.com', answers: 3 }, { host: 'capterra.com', answers: 2 }, { host: 'en.wikipedia.org', answers: 1 }] });
  });

  it('the business row is there even when only other sites are linked', () => {
    expect(sourcesOf([row('ChatGPT', 'not-mentioned', { cites: ['https://g2.com/x'] })], DOMAIN)).toEqual({ own: 0, others: [{ host: 'g2.com', answers: 1 }] });
  });

  it('and when only the business is linked there are no other rows', () => {
    expect(sourcesOf([row('ChatGPT', 'mentioned', { cites: ['paperpixel.co/pricing'] })], DOMAIN)).toEqual({ own: 1, others: [] });
  });

  it('the same site linked several times in one answer counts once', () => {
    const r = row('Perplexity', 'not-mentioned', { cites: ['https://g2.com/a', 'https://www.g2.com/b', 'http://G2.com/c'] });
    expect(sourcesOf([r], DOMAIN)!.others).toEqual([{ host: 'g2.com', answers: 1 }]);
  });

  it('keeps the five most-linked other sites; equal counts go in alphabetical order, whatever order the rows arrive in', () => {
    const sites = ['zeta.com', 'alpha.com', 'mid.com', 'beta.com', 'omega.com', 'gamma.com', 'delta.com'];
    const rows = [
      row('ChatGPT', 'not-mentioned', { cites: sites.map(s => 'https://' + s + '/p') }),
      row('Gemini', 'not-mentioned', { cites: ['https://omega.com/1', 'https://mid.com/1'] }),
      row('Claude', 'not-mentioned', { cites: ['https://omega.com/2'] }),
    ];
    const want = [{ host: 'omega.com', answers: 3 }, { host: 'mid.com', answers: 2 }, { host: 'alpha.com', answers: 1 }, { host: 'beta.com', answers: 1 }, { host: 'delta.com', answers: 1 }];
    expect(sourcesOf(rows, DOMAIN)!.others).toEqual(want);
    expect(sourcesOf([...rows].reverse().map(r => ({ ...r, cites: [...r.cites].reverse() })), DOMAIN)!.others).toEqual(want);
  });

  it('ignores text that is not a link, and links on rows with no answer', () => {
    const rows = [
      row('ChatGPT', 'not-mentioned', { cites: ['', 'not a link', 'Wikipedia', 'https://', 'https://g2.com/x'] }),
      row('Grok', 'not-collected', { cites: ['https://capterra.com/stale'] }),
    ];
    expect(sourcesOf(rows, DOMAIN)).toEqual({ own: 0, others: [{ host: 'g2.com', answers: 1 }] });
    expect(sourcesOf([row('ChatGPT', 'not-mentioned', { cites: ['not a link', ''] })], DOMAIN)).toBeNull();
  });

  it('a lookalike domain is not the business', () => {
    expect(ownCite('https://notpaperpixel.co/a', DOMAIN)).toBe(false);
    expect(ownCite('https://paperpixel.co.evil.com/a', DOMAIN)).toBe(false);
    expect(ownCite('https://WWW.PaperPixel.co/a', 'www.paperpixel.co')).toBe(true);
    expect(ownCite('app.paperpixel.co/login', DOMAIN)).toBe(true);
    const s = sourcesOf([row('ChatGPT', 'not-mentioned', { cites: ['https://notpaperpixel.co/a'] })], DOMAIN)!;
    expect(s).toEqual({ own: 0, others: [{ host: 'notpaperpixel.co', answers: 1 }] });
  });

  it('hostOf reads a link with or without a scheme', () => {
    expect(hostOf('https://www.Example.com/a?b=1')).toBe('example.com');
    expect(hostOf('example.com/a')).toBe('example.com');
    expect(hostOf('not a link')).toBe('');
  });
});
