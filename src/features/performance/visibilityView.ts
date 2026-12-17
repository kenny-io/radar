// AI Visibility, the React-free part: what the report says, worked out from the rows `visibility.list` returns.
// One row is one assistant's answer to one question. A row that is `not-collected` has no answer, so it is never a
// miss: every count of answers here leaves it out. A row that is `collecting` keeps the result of its last answer.
import type { AiResult } from '@/lib/types';

type Row = Pick<AiResult, 'engine' | 'status' | 'pos' | 'cites'> & { collecting?: boolean };

/** Host of a link, lower case and without `www.`; '' when the text is not a link. */
export const hostOf = (u: string) => { try { return new URL(/^https?:/i.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
/** The link points at the business's own domain or one of its subdomains. */
export const ownCite = (u: string, domain: string) => { const h = hostOf(u); const d = domain.replace(/^www\./, '').toLowerCase(); return !!h && (h === d || h.endsWith('.' + d)); };

const answered = (r: Row) => r.status !== 'not-collected';
const linksOwn = (r: Row, domain: string) => r.cites.some(c => ownCite(c, domain));

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st, 22nd, 23rd. */
export function ordinal(n: number): string {
  const tens = n % 100;
  return n + (tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
}
/** "1 answer", "3 answers". */
export const countOf = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export interface Totals {
  /** Answers Radar has collected. */
  collected: number;
  /** Collected answers that mention the business. */
  mentioned: number;
  /** Collected answers with at least one link to the business's domain: answers, not links. */
  linked: number;
  /** Rows with no answer yet. */
  uncollected: number;
}
export function totalsOf(rows: Row[], domain: string): Totals {
  const got = rows.filter(answered);
  return { collected: got.length, mentioned: got.filter(r => r.status === 'mentioned').length, linked: got.filter(r => linksOwn(r, domain)).length, uncollected: rows.length - got.length };
}

export type Headline = 'collecting' | 'none' | 'some';
export const headlineOf = (t: Totals): Headline => (!t.collected ? 'collecting' : t.mentioned ? 'some' : 'none');
export function headlineText(t: Totals, business: string): string {
  const h = headlineOf(t);
  if (h === 'collecting') return `Radar is collecting answers about ${business}.`;
  if (h === 'none') return `AI assistants aren’t mentioning ${business} yet.`;
  return `AI assistants mention ${business} in ${t.mentioned} of ${countOf(t.collected, 'answer')}.`;
}

export interface AssistantTally<E extends string = string> { engine: E; mentioned: number; collected: number }
/** One tally per assistant, in the order given, including assistants with no rows at all. */
export function byAssistant<E extends string>(rows: Row[], engines: readonly E[]): AssistantTally<E>[] {
  return engines.map(engine => {
    const got = rows.filter(r => r.engine === engine && answered(r));
    return { engine, collected: got.length, mentioned: got.filter(r => r.status === 'mentioned').length };
  });
}
/** Meter width, 0–100: the share of an assistant's collected answers that mention the business. */
export const shareOf = (part: number, whole: number) => (whole > 0 ? Math.round(Math.min(1, Math.max(0, part / whole)) * 100) : 0);

/** The line under a question, from that question's rows only. */
export function questionVerdict(rows: Row[]): { mentioned: number; collected: number; text: string } {
  const got = rows.filter(answered); const mentioned = got.filter(r => r.status === 'mentioned').length;
  return { mentioned, collected: got.length, text: got.length ? `Mentioned by ${mentioned} of ${countOf(got.length, 'assistant')}` : 'Waiting for answers' };
}

export type ResultKind = 'checking' | 'mentioned' | 'missed' | 'waiting';
/** One result in words: `words` is what the button shows, `label` is its accessible name. */
export function resultOf(r: Row): { kind: ResultKind; words: string; label: string } {
  if (r.collecting) return { kind: 'checking', words: 'Checking…', label: `${r.engine}: checking now` };
  if (r.status === 'mentioned') {
    return r.pos && r.pos > 0
      ? { kind: 'mentioned', words: 'Mentioned ' + ordinal(r.pos), label: `${r.engine}: mentioned, ${ordinal(r.pos)} among the products named` }
      : { kind: 'mentioned', words: 'Mentioned', label: `${r.engine}: mentioned` };
  }
  if (r.status === 'not-mentioned') return { kind: 'missed', words: 'Not mentioned', label: `${r.engine}: not mentioned` };
  return { kind: 'waiting', words: 'No answer yet', label: `${r.engine}: no answer yet` };
}
/** The answer sheet's one-line result for a collected answer. */
export function answerSentence(r: Row, business: string): string {
  if (r.status !== 'mentioned') return `${r.engine} didn’t mention ${business} in this answer.`;
  return r.pos && r.pos > 0 ? `${r.engine} mentioned ${business}, ${ordinal(r.pos)} among the products it named.` : `${r.engine} mentioned ${business} in this answer.`;
}

export interface Sources {
  /** Answers that link to the business's own domain or a subdomain of it. This row is always there. */
  own: number;
  /** The most-linked other sites, most answers first; equal counts in alphabetical order. */
  others: { host: string; answers: number }[];
}
/** Where the collected answers link to, counted in answers (a site linked three times in one answer counts once).
 *  `null` when no collected answer has a link. */
export function sourcesOf(rows: Row[], domain: string, top = 5): Sources | null {
  let own = 0; const others = new Map<string, number>();
  for (const r of rows) {
    if (!answered(r)) continue;
    const hosts = new Set<string>();
    for (const c of r.cites) { const h = hostOf(c); if (h.includes('.') && !ownCite(c, domain)) hosts.add(h); }
    if (linksOwn(r, domain)) own++;
    for (const h of hosts) others.set(h, (others.get(h) || 0) + 1);
  }
  if (!own && !others.size) return null;
  const list = [...others].map(([host, answers]) => ({ host, answers })).sort((a, b) => b.answers - a.answers || (a.host < b.host ? -1 : a.host > b.host ? 1 : 0));
  return { own, others: list.slice(0, top) };
}
