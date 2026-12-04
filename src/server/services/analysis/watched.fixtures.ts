// For the tests of what reads through the page reader from outside site analysis (real covers, a pack's source, link
// verification): one call, timed, with a 10 ms timer of this process watched meanwhile. The same helper and the same
// tripwire as pageReader.test.ts has for the reader itself.

/** How late this process's 10 ms timer may be while a call runs before a test fails. A tripwire with room for a
 *  crowded machine (see pageReader.test.ts): the 100 ms of the acceptance criteria is held by the probes, which run alone. */
export const LATE_MS = 500;
/** The limit a test gives a document that has to be read, or that has to fail by itself (it runs the reader out of
 *  memory, or cheerio throws on it): six times a document's five seconds. Alone such a document takes a fraction of a
 *  second, or about one for each of the two readers it ends. On a crowded machine (load average 80 to 150 on ten
 *  cores) it took longer than the one, two or five seconds the tests gave it, and was ended for its time: 'timed_out'
 *  where a test waits for 'read', 'crashed' or 'failed'. Only a document that has to run out of time is given a
 *  test's short limit. */
export const ROOMY_MS = 30_000;
/** How long past the limit of the document it stalls on a call may take to settle before a test fails. One second is
 *  the acceptance criterion, held by the probes, which run alone. In these tests the same call also starts the next
 *  reader and reads what comes after, and on a crowded machine that came to 1.1 to 2.6 s. A tripwire, as LATE_MS is:
 *  the documents these tests stall on need 7 to 30 s when nothing ends them. */
export const SETTLE_MS = 4000;
/** "Well inside the limit" for a large ordinary document, of a document's five seconds: such a document is read in
 *  0.1 to 0.4 s alone, and took 2.0 s on a crowded machine. */
export const WELL_INSIDE_MS = 4000;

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
