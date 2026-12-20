import { expect, it } from 'vitest';
import { addDays } from '@/lib/format';
import { searchHighlight } from './searchHighlight';

const friday = '2026-12-25';
const days = Array.from({ length: 28 }, (_, i) => ({ d: addDays(friday, i - 30), clicks: i < 7 ? 11 : 10 }));
it('quantifies a historical scenario from four consecutive weeks', () => {
  const line = searchHighlight(days, friday);
  expect(line).toContain('70 Google Search clicks');
  expect(line).toContain('77 clicks');
  expect(line).toContain('would mean about 10% more clicks');
});
it('reports actual recent growth separately from a scenario', () => {
  expect(searchHighlight(days.map((p, i) => i >= 21 ? { ...p, clicks: 12 } : p), friday)).toContain('up 20%');
});
it('omits unsafe percentages and stale or incomplete metrics', () => {
  for (const rows of [days.slice(1), days.filter((_, i) => i !== 12), days.map((p,i) => i < 7 ? {...p,clicks:50} : p), days.map(p => ({...p,clicks:1}))]) {
    expect(searchHighlight(rows, friday)).toContain('Google Search');
    expect(searchHighlight(rows, friday)).not.toContain('%');
  }
  for (const rows of [[], days.slice(0, 20), days.slice(-6), days.filter((_,i) => i !== 25), days.map(p => ({...p,clicks:0}))])
    expect(searchHighlight(rows, friday)).toBeUndefined();
  expect(searchHighlight(days, days.at(-1)!.d)).toBeUndefined();
});
