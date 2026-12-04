// Month math for the Content Calendar's month view (calendar-current-month CM-1..CM-6). Pure and React-free: months are
// "YYYY-MM", days are "YYYY-MM-DD", and all arithmetic is in UTC so the local timezone never shifts a date.
import type { CalendarEntry, EntryStatus } from '@/lib/types';

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Unpublished statuses that "Move to <Month>" carries forward. Never drafting (a job is running), scheduled, publishing or
 *  published. `pr_closed` is carried (its pull request closed unmerged, so nothing went live); `pr_open` is not (a pull
 *  request is waiting to be merged, so the post isn't late). The server's `calendar.rollForward` uses this same list. */
export const OVERDUE: readonly EntryStatus[] = ['proposed', 'approved', 'draft', 'review', 'failed', 'pr_closed'];

const parts = (m: string) => [Number(m.slice(0, 4)), Number(m.slice(5, 7))] as const;
const isoUTC = (d: Date) => d.toISOString().slice(0, 10);

/** The month a date falls in. */
export const monthOf = (d: string) => d.slice(0, 7);
/** `m` moved by `n` months (negative goes back). */
export function shiftMonth(m: string, n: number): string {
  const [y, mo] = parts(m); const t = y * 12 + (mo - 1) + n;
  return Math.floor(t / 12) + '-' + String((t % 12 + 12) % 12 + 1).padStart(2, '0');
}
/** "December" */
export const monthName = (m: string) => NAMES[parts(m)[1] - 1];
/** "December 2026" */
export const monthLabel = (m: string) => monthName(m) + ' ' + parts(m)[0];
/** Full Monday-to-Sunday weeks covering the 1st through the last day of `m`. */
export function monthDays(m: string): string[] {
  const [y, mo] = parts(m);
  const first = new Date(Date.UTC(y, mo - 1, 1)); const last = new Date(Date.UTC(y, mo, 0));
  const start = new Date(first); start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  const end = new Date(last); end.setUTCDate(last.getUTCDate() + ((7 - last.getUTCDay()) % 7));
  const out: string[] = [];
  for (const d = start; d <= end; d.setUTCDate(d.getUTCDate() + 1)) out.push(isoUTC(d));
  return out;
}
/** Unpublished articles left on dates before today, oldest first. */
export const overdueOf = <E extends Pick<CalendarEntry, 'date' | 'status'>>(entries: E[], today: string): E[] =>
  entries.filter(e => e.date < today && OVERDUE.includes(e.status)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
/** "1 article" / "3 articles" */
export const nArticles = (n: number) => n + (n === 1 ? ' article' : ' articles');
const shortDay = (d: string) => NAMES[Number(d.slice(5, 7)) - 1].slice(0, 3) + ' ' + Number(d.slice(8, 10));
/** The toast after "Move to <Month>" (CM-7): where the moved articles landed, and how many spill past `month`. */
export function moveSummary(moves: { to: string }[], month: string): string {
  if (!moves.length) return 'Nothing left to move. Those articles already have new dates.';
  const to = moves.map(m => m.to).sort(); const a = to[0], b = to[to.length - 1];
  const later = to.filter(d => monthOf(d) > month); const nextM = later.length ? monthName(monthOf(later[0])) : '';
  return `Moved ${nArticles(moves.length)} to ${a === b ? shortDay(a) : shortDay(a) + ' – ' + shortDay(b)}.`
    + (!later.length ? '' : ` ${later.length === moves.length ? (later.length === 1 ? 'It goes' : 'They all go') : later.length === 1 ? '1 of them goes' : later.length + ' of them go'} into ${monthOf(b) === monthOf(later[0]) ? nextM : 'later months'}.`);
}
