// CM-8: overdue articles take the next open cadence slots from tomorrow, oldest first, never onto an occupied date.
import { describe, expect, it } from 'vitest';
import { rollForward } from './rollForward';
import { weekday } from '@/lib/format';

const daily = { cadence: 'daily' as const, perWeek: 3 };
const od = (...dates: string[]) => dates.map((date, i) => ({ id: 'e' + i, date }));

describe('rollForward', () => {
  it('nothing overdue: no moves', () => {
    expect(rollForward([], ['2026-12-06'], daily, '2026-12-06')).toEqual([]);
  });
  it('daily: consecutive days from tomorrow, oldest overdue first, ties by id', () => {
    const r = rollForward([{ id: 'b', date: '2026-11-02' }, { id: 'c', date: '2026-10-20' }, { id: 'a', date: '2026-11-02' }], [], daily, '2026-12-06');
    expect(r).toEqual([{ id: 'c', from: '2026-10-20', to: '2026-12-06' }, { id: 'a', from: '2026-11-02', to: '2026-12-07' }, { id: 'b', from: '2026-11-02', to: '2026-12-08' }]);
  });
  it('skips every date that already has an entry, and ignores occupied dates before tomorrow', () => {
    const r = rollForward(od('2026-11-01', '2026-11-02', '2026-11-03'), ['2026-12-06', '2026-12-08', '2026-12-09', '2026-11-01', '2026-12-05'], daily, '2026-12-06');
    expect(r.map(m => m.to)).toEqual(['2026-12-07', '2026-12-10', '2026-12-11']);
  });
  it('weekdays: from a Saturday tomorrow the first slot is Monday, and weekends are never used', () => {
    const r = rollForward(od('2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06'), ['2026-12-08'], { cadence: 'weekdays', perWeek: 3 }, '2026-12-05');
    expect(r.map(m => m.to)).toEqual(['2026-12-07', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15']);
    for (const m of r) expect([0, 6]).not.toContain(weekday(m.to));
  });
  it('custom: N per week spread from tomorrow (3/week → days 0, 2, 5 of each week)', () => {
    const r = rollForward(od('2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'), ['2026-12-08'], { cadence: 'custom', perWeek: 3 }, '2026-12-06');
    // Slots: Dec 6, 8, 11, 13, 15, 18 … Dec 8 is taken.
    expect(r.map(m => m.to)).toEqual(['2026-12-06', '2026-12-11', '2026-12-13', '2026-12-15']);
  });
  it('overflows into next month when the month runs out of open days', () => {
    const taken = Array.from({ length: 5 }, (_, i) => `2026-12-${String(27 + i).padStart(2, '0')}`); // Dec 27–31 full
    const r = rollForward(od('2026-11-01', '2026-11-02', '2026-11-03'), taken, daily, '2026-12-26');
    expect(r.map(m => m.to)).toEqual(['2026-12-26', '2027-01-01', '2027-01-02']);
  });
  it('always has enough slots, however crowded, and gives every entry a distinct free date', () => {
    const taken = Array.from({ length: 40 }, (_, i) => `2026-12-${String(6 + (i % 26)).padStart(2, '0')}`);
    const overdue = od(...Array.from({ length: 30 }, (_, i) => `2026-11-${String(1 + i).padStart(2, '0')}`));
    for (const s of [daily, { cadence: 'weekdays' as const, perWeek: 3 }, { cadence: 'custom' as const, perWeek: 1 }, { cadence: 'custom' as const, perWeek: 7 }]) {
      const r = rollForward(overdue, taken, s, '2026-12-06');
      expect(r).toHaveLength(30); expect(r.every(m => !!m.to && m.to >= '2026-12-06' && !taken.includes(m.to))).toBe(true);
      expect(new Set(r.map(m => m.to)).size).toBe(30);
    }
  });
});
