// CM-1: the month grid is full Mon–Sun weeks around the shown month; CM-6: what counts as overdue.
import { describe, expect, it } from 'vitest';
import { MONTH_RE, moveSummary, monthDays, monthLabel, monthName, monthOf, nArticles, overdueOf, shiftMonth } from './month';
import type { EntryStatus } from '@/lib/types';

const weekdayOf = (d: string) => new Date(d + 'T00:00Z').getUTCDay();

describe('month grid days', () => {
  it('December 2026 runs Mon Nov 30 to Sun Jan 3: five full weeks', () => {
    const d = monthDays('2026-12');
    expect(d[0]).toBe('2026-11-30'); expect(d[d.length - 1]).toBe('2027-01-03'); expect(d).toHaveLength(35);
    expect(d).toContain('2026-12-01'); expect(d).toContain('2026-12-31');
  });
  it('a month starting on Monday has no leading days, and one ending on Sunday no trailing days', () => {
    expect(monthDays('2027-02')).toHaveLength(28); // Feb 2027: Mon 1st to Sun 28th
    expect(monthDays('2027-02')[0]).toBe('2027-02-01'); expect(monthDays('2027-02')[27]).toBe('2027-02-28');
    expect(monthDays('2026-06')[0]).toBe('2026-06-01'); // Mon
    expect(monthDays('2026-05').slice(-1)[0]).toBe('2026-05-31'); // Sun
  });
  it('covers six weeks when the month needs them, and handles leap years', () => {
    expect(monthDays('2026-08')).toHaveLength(42); // Sat 1st, Mon 31st
    expect(monthDays('2028-02')).toContain('2028-02-29');
  });
  it('every month of a few years is whole weeks from a Monday, with each day once, in order', () => {
    for (let y = 2025; y <= 2028; y++) for (let m = 1; m <= 12; m++) {
      const mo = `${y}-${String(m).padStart(2, '0')}`; const d = monthDays(mo);
      expect(d.length % 7).toBe(0); expect(weekdayOf(d[0])).toBe(1); expect(weekdayOf(d[d.length - 1])).toBe(0);
      expect(d.filter(x => monthOf(x) === mo).length).toBe(new Date(Date.UTC(y, m, 0)).getUTCDate());
      expect([...d].sort()).toEqual(d); expect(new Set(d).size).toBe(d.length);
    }
  });
});

describe('month math', () => {
  it('moves across year boundaries both ways', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01'); expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-03', -15)).toBe('2024-12'); expect(shiftMonth('2026-12', 0)).toBe('2026-12'); expect(shiftMonth('2026-01', 24)).toBe('2028-01');
  });
  it('names months and reads the month of a date', () => {
    expect(monthLabel('2026-12')).toBe('December 2026'); expect(monthName('2027-01')).toBe('January');
    expect(monthOf('2026-12-05')).toBe('2026-12');
  });
  it('accepts only real YYYY-MM months', () => {
    for (const ok of ['2026-01', '2026-12', '1999-09']) expect(MONTH_RE.test(ok)).toBe(true);
    for (const bad of ['2026-13', '2026-00', '2026-1', '2026-12-01', 'december', '', ' 2026-12']) expect(MONTH_RE.test(bad)).toBe(false);
  });
});

describe('overdue articles', () => {
  const e = (date: string, status: EntryStatus) => ({ id: date + status, date, status });
  it('are unpublished articles on dates before today, oldest first', () => {
    const today = '2026-12-05';
    const all = [e('2026-11-20', 'approved'), e('2026-10-21', 'proposed'), e('2026-11-01', 'draft'), e('2026-11-02', 'review'), e('2026-11-03', 'failed'),
      e('2026-11-04', 'drafting'), e('2026-11-05', 'scheduled'), e('2026-11-06', 'publishing'), e('2026-11-07', 'published'),
      e('2026-11-08', 'pr_open'), e('2026-11-09', 'pr_closed'), e('2026-12-05', 'proposed'), e('2026-12-06', 'approved'), e('2026-12-07', 'pr_closed')];
    expect(overdueOf(all, today).map(x => x.date)).toEqual(['2026-10-21', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-09', '2026-11-20']);
    expect(overdueOf([e('2026-12-05', 'proposed')], today)).toEqual([]);
  });
  it('carry a closed pull request (nothing went live) but not an open one (it is waiting to be merged)', () => {
    const today = '2026-12-05';
    expect(overdueOf([e('2026-11-10', 'pr_closed')], today).map(x => x.status)).toEqual(['pr_closed']);
    expect(overdueOf([e('2026-11-10', 'pr_open')], today)).toEqual([]);
  });
});

describe('the toast after moving overdue articles', () => {
  const m = (...to: string[]) => to.map(t => ({ to: t }));
  it('states the range of new dates', () => {
    expect(moveSummary(m('2026-12-06'), '2026-12')).toBe('Moved 1 article to Dec 6.');
    expect(moveSummary(m('2026-12-08', '2026-12-06', '2026-12-10'), '2026-12')).toBe('Moved 3 articles to Dec 6 – Dec 10.');
  });
  it('says when some spill into next month', () => {
    expect(moveSummary(m('2026-12-30', '2026-12-31', '2027-01-01'), '2026-12')).toBe('Moved 3 articles to Dec 30 – Jan 1. 1 of them goes into January.');
    expect(moveSummary(m('2026-12-31', '2027-01-01', '2027-01-02'), '2026-12')).toBe('Moved 3 articles to Dec 31 – Jan 2. 2 of them go into January.');
    expect(moveSummary(m('2026-12-31', '2027-01-30', '2027-02-02'), '2026-12')).toBe('Moved 3 articles to Dec 31 – Feb 2. 2 of them go into later months.');
  });
  it('says nothing extra when every move is in the month it names, and says so when none are', () => {
    expect(moveSummary(m('2027-01-01', '2027-01-02'), '2027-01')).toBe('Moved 2 articles to Jan 1 – Jan 2.');
    expect(moveSummary(m('2027-01-01', '2027-01-02'), '2026-12')).toBe('Moved 2 articles to Jan 1 – Jan 2. They all go into January.');
    expect(moveSummary(m('2027-01-01'), '2026-12')).toBe('Moved 1 article to Jan 1. It goes into January.');
  });
  it('handles nothing moved (someone else moved them first)', () => {
    expect(moveSummary([], '2026-12')).toBe('Nothing left to move. Those articles already have new dates.');
  });
  it('counts articles in words', () => { expect(nArticles(0)).toBe('0 articles'); expect(nArticles(1)).toBe('1 article'); expect(nArticles(12)).toBe('12 articles'); });
});
