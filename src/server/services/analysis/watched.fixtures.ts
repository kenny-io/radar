// For the tests of what reads through the page reader from outside site analysis (real covers, a pack's source, link
// verification): one call, timed, with a 10 ms timer of this process watched meanwhile. The same helper and the same
// tripwire as pageReader.test.ts has for the reader itself.

/** How late this process's 10 ms timer may be while a call runs before a test fails. A tripwire with room for a
 *  crowded machine (see pageReader.test.ts): the 100 ms of the acceptance criteria is held by the probes, which run alone. */
export const LATE_MS = 500;

const realTimeout = setTimeout;
/** A real wait, also while a test has replaced the clock. */
export const pause = (ms: number) => new Promise<void>(resolve => { realTimeout(resolve, ms); });

export type Watched<T> = { value: T | null; error: any; ms: number; late: number };
/** Runs one call. `ms`: how long it took to settle. `late`: the longest a 10 ms timer in this process was kept waiting meanwhile. */
export async function watched<T>(work: () => Promise<T>): Promise<Watched<T>> {
  let late = 0, last = performance.now();
  const tick = setInterval(() => { const now = performance.now(); late = Math.max(late, now - last - 10); last = now; }, 10);
  const began = performance.now(); let value: T | null = null, error: any = null;
  try { value = await work(); } catch (e) { error = e; }
  const ms = performance.now() - began;
  await pause(15); clearInterval(tick);
  return { value, error, ms, late };
}
