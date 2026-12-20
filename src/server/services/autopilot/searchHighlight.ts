import { addDays } from '@/lib/format';
import { loadTokens } from '../gsc/client';
import { series, type DayPoint } from '../gsc/metrics';
import { getConn } from '../gsc/sync';

// Use consecutive, non-overlapping seven-day windows. Missing days are not zeroes.
export function searchHighlight(days: Pick<DayPoint, 'd' | 'clicks'>[], friday: string): string | undefined {
  const through = days.at(-1)?.d;
  if (!through || through >= friday || through < addDays(friday, -7)) return;
  const weeks: number[] = [];
  for (let i = days.length; i >= 7 && weeks.length < 4; i -= 7) {
    const week = days.slice(i - 7, i);
    if (!week.every(({ d, clicks }, j) => d === addDays(through, j - 6 - weeks.length * 7) && Number.isSafeInteger(clicks) && clicks >= 0)) break;
    weeks.push(week.reduce((n, row) => n + row.clicks, 0));
  }
  const [current, previous] = weeks;
  if (!current) return;
  const date = new Date(through + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const fact = `Your site received ${current.toLocaleString('en-US')} Google Search ${current === 1 ? 'click' : 'clicks'} in the seven days ending ${date}`;
  // A comparison with an observed high, never a promise that taking an action drives a specific lift.
  if (weeks.length === 4 && current >= 20) {
    const best = Math.max(...weeks.slice(1));
    const lift = Math.round((best - current) * 100 / current);
    if (lift >= 1 && lift <= 100) return `${fact}. Matching your best week of the previous three (${best.toLocaleString('en-US')} clicks) would mean about ${lift}% more clicks.`;
  }
  if (previous >= 20 && current > previous && current <= 2 * previous) {
    const growth = Math.round((current - previous) * 100 / previous);
    if (growth) return `${fact}, up ${growth}% from the previous seven days.`;
  }
  return fact + '.';
}

export async function fridayPerformance(bid: string, friday: string) {
  try {
    const conn = await getConn(bid);
    if (conn?.status !== 'connected' || !conn.property || !conn.lastSyncedThrough) return;
    const tokens = await loadTokens(bid);
    if (!tokens || tokens.stub) return;
    const days = await series(bid, 28);
    if (days.at(-1)?.d !== conn.lastSyncedThrough) return;
    return searchHighlight(days, friday);
  } catch {
    // An unavailable optional report must not prevent delivery of the owner's action summary.
    return;
  }
}
