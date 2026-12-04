// The calendar's view, filter, month and open entry live in the URL (first-five RL-2, calendar-current-month CM-3):
// /calendar?view=list&filter=review&month=2026-11&open=<id>. React-free. Defaults (calendar view, all, the current month,
// nothing open) are left out, so a plain /calendar is the default state.
import { MONTH_RE } from './month';
export type CalView = 'calendar' | 'list';
export const CAL_FILTERS = ['all', 'proposed', 'review', 'approved'] as const;
export type CalFilter = typeof CAL_FILTERS[number];
/** `month` (YYYY-MM) is absent for the current month. */
export interface CalState { view: CalView; filter: CalFilter; open: string | null; month?: string }

/** Read the state from route params or a query string. Unknown values fall back to the defaults. */
export function calendarState(params: Record<string, unknown> | URLSearchParams | null | undefined): CalState {
  const get = (k: string): unknown => (params instanceof URLSearchParams ? params.get(k) : params?.[k]);
  const filter = CAL_FILTERS.find(f => f === get('filter')) || 'all'; const open = get('open'); const month = get('month');
  return { view: get('view') === 'list' ? 'list' : 'calendar', filter, open: typeof open === 'string' && open ? open : null, ...(typeof month === 'string' && MONTH_RE.test(month) ? { month } : {}) };
}

/** The params that go in the URL for `s`, in a fixed order; defaults are omitted. `current` (YYYY-MM or a YYYY-MM-DD
 *  date in it) is this month: a `month` equal to it is left out. */
export function calendarParams(s: Partial<CalState>, current?: string): { view?: 'list'; filter?: CalFilter; month?: string; open?: string } {
  const month = s.month && MONTH_RE.test(s.month) && s.month !== current?.slice(0, 7) ? s.month : null;
  return { ...(s.view === 'list' ? { view: 'list' as const } : {}), ...(s.filter && s.filter !== 'all' ? { filter: s.filter } : {}), ...(month ? { month } : {}), ...(s.open ? { open: s.open } : {}) };
}

export function calendarUrl(s: Partial<CalState>, current?: string): string {
  const q = new URLSearchParams(calendarParams(s, current)).toString();
  return '/calendar' + (q ? '?' + q : '');
}
