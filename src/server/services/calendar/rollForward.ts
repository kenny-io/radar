// "Move to <Month>" (calendar-current-month CM-7/CM-8): new dates for overdue unpublished articles. Pure: the action
// reads and locks the rows, this decides where each one goes.
import type { CalendarSettings } from '@/lib/types';
import { slotDates } from './schedule';

export interface RollMove { id: string; from: string; to: string }

/** Oldest overdue entry first (ties by id), each onto the next cadence slot from `tomorrow` that no other entry occupies.
 *  Every occupied date can push the schedule back by at most one slot, so overdue + occupied slots always suffice. */
export function rollForward(overdue: { id: string; date: string }[], occupied: Iterable<string>, s: Pick<CalendarSettings, 'cadence' | 'perWeek'>, tomorrow: string): RollMove[] {
  if (!overdue.length) return [];
  const taken = new Set([...occupied].filter(d => d >= tomorrow));
  const open = slotDates({ cadence: s.cadence, perWeek: s.perWeek, start: tomorrow }, overdue.length + taken.size).filter(d => !taken.has(d));
  const order = [...overdue].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return order.map((e, i) => ({ id: e.id, from: e.date, to: open[i] }));
}
