import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';

export interface FailureContext {
  source: 'action' | 'http' | 'job' | 'cron' | 'ai' | 'image' | 'visibility' | 'publishing' | 'social' | 'brief' | 'autopilot' | 'system';
  operation: string;
  businessId?: string | null; userId?: string | null; ref?: string | null;
  provider?: string; model?: string; attempt?: number; maxAttempts?: number;
  retrying?: boolean; degraded?: boolean; incidentKey?: string;
  jobId?: string; requestId?: string; status?: number; code?: string;
}
export interface FailureEvent {
  id: string; timestamp: string; environment: string; service: string;
  context: FailureContext; rootOperation: string; error: { name: string; message: string; status?: number; code?: string; cause?: string };
  hint: string;
  /** Absent from diagnostic events and older persisted envelopes. */
  disposition?: 'manual-intervention' | 'operator-test';
}
interface Scope {
  context: FailureContext; rootOperation: string;
  diagnostics: WeakMap<object, FailureEvent>; alerted: WeakSet<object>;
}
const scope = new AsyncLocalStorage<Scope>();
let deliveryModule: Promise<typeof import('./delivery')> | undefined;
const defined = (context: Partial<FailureContext>) => Object.fromEntries(Object.entries(context).filter(([, value]) => value !== undefined));
const fields = ['source', 'operation', 'businessId', 'userId', 'ref', 'provider', 'model', 'attempt', 'maxAttempts', 'retrying', 'degraded', 'incidentKey', 'jobId', 'requestId', 'status', 'code'] as const;

/** Deliberately excludes payloads, prompts, generated content, headers and request URLs. */
function safeContext(context: FailureContext): FailureContext {
  const out: Record<string, unknown> = {};
  for (const key of fields) {
    const value = context[key];
    if (typeof value === 'string') out[key] = sanitizeDiagnostic(value).slice(0, 200);
    else if (typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value) || value === null) out[key] = value;
  }
  return out as unknown as FailureContext;
}

/** `limit` is the longest text returned, 1,600 characters unless a caller asks for another length. Every redaction runs
 *  on the whole text before the cut, so nothing past the limit is skipped. */
export function sanitizeDiagnostic(value: unknown, options?: { limit?: number }): string {
  const limit = typeof options?.limit === 'number' && options.limit > 0 ? Math.floor(options.limit) : 1600;
  let text = typeof value === 'string' ? value : 'Unknown error';
  for (const [key, secret] of Object.entries(process.env)) {
    if (secret && secret.length >= 5 && /KEY|SECRET|TOKEN|PASSWORD|DATABASE_URL|AUTHORIZATION/i.test(key)) for (const representation of [secret, encodeURIComponent(secret)]) text = text.split(representation).join('[redacted]');
  }
  text = text.replace(/\b(?:https?|postgres(?:ql)?):\/\/[^\s<>"']+/gi, raw => {
    try { const u = new URL(raw); return `${u.protocol}//${u.hostname}${u.port ? ':' + u.port : ''}${u.pathname.replace(/(\/api\/invites\/)[^/]+/i, '$1[token]').replace(/(\/api\/files\/).*/i, '$1[key]')}${u.search || u.hash || u.username || u.password ? '[redacted]' : ''}`; } catch { return '[redacted URL]'; }
  });
  return text
    .replace(/\b(Bearer|Basic)\s+[^\s,;"']+/gi, '$1 [redacted]')
    .replace(/\b(?:set-cookie|cookie)\s*[:=][^\n]+/gi, 'Cookie: [redacted]')
    .replace(/\b(?:sk|rk|re|whsec)[-_][a-zA-Z0-9_-]{8,}/g, '[redacted]')
    .replace(/(["']?(?:authorization|api[_-]?key|access[_-]?token|refresh[_-]?token|session(?:[_-]?token)?|password|secret)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}]+)/gi, '$1[redacted]')
    .replace(/(["']?(?:prompt|messages|input|output|content|b64_json|document)["']?\s*[:=]\s*)[^\n]+/gi, '$1[omitted]')
    .replace(/Structured output failed validation:[\s\S]*/i, 'Structured output failed validation')
    .replace(/data:[^\s,]+;base64,[a-zA-Z0-9+/=]+/g, '[omitted data]')
    .slice(0, limit);
}
export function failureAlertsEnabled(): boolean {
  if (process.env.RADAR_DEV_STUBS === '1' && process.env.NODE_ENV !== 'production') return false;
  const flag = process.env.RADAR_FAILURE_ALERTS?.trim().toLowerCase();
  if (flag === 'off' || flag === '0') return false;
  return flag === 'on' || flag === '1' || process.env.NODE_ENV === 'production';
}
export function shouldReportFailure(error: unknown): boolean {
  const e = error as any;
  if (e?.name === 'ZodError') return false;
  // Expected user/access denials aren't service incidents. Provider errors call reportFailure directly.
  return !(typeof e?.userMessage === 'string' && e.status >= 400 && e.status < 500);
}
export function withFailureContext<T>(context: FailureContext, run: () => Promise<T>): Promise<T> {
  const parent = scope.getStore();
  return scope.run({
    context: { ...parent?.context, ...defined(context) } as FailureContext,
    rootOperation: context.source === 'action' || context.source === 'job' ? context.operation : parent?.rootOperation || context.operation,
    diagnostics: parent?.diagnostics || new WeakMap(), alerted: parent?.alerted || new WeakSet(),
  }, run);
}
function statusOf(error: any): number | undefined {
  const value = Number(error?.status || error?.http || error?.statusCode || String(error?.message || '').match(/(?:HTTP\s*|image\s+|Resend\s+)([45]\d\d)/i)?.[1]);
  return value >= 400 && value <= 599 ? value : undefined;
}
function hint(status: number | undefined, message: string, context: FailureContext): string {
  if (context.operation === 'social.publish') {
    if (context.code === 'unknown') return 'Check the connected account for the post before attempting another send. A previous send may have reached the platform.';
    if (context.code === 'auth') return 'Reconnect the affected social account and check the publication in Radar.';
    if (context.code === 'stale') return 'Review the overdue post in Radar and choose a new time if it should still be published.';
  }
  if (context.operation === 'gsc.sync') return 'Open Search Console settings for this business. Reconnect Google if prompted, then resume the paused sync.';
  if (status === 402 || /credit|billing|insufficient_quota|spend.*limit|payment required/i.test(message)) return 'Check the provider account balance, billing and spending limits; replenish credits or use a healthy configured fallback.';
  if (status === 401 || status === 403) return 'Check the provider credentials and permissions; rotate or reconnect the affected integration if needed.';
  if (status === 429) return 'Check provider quota and rate limits; reduce concurrency or request more capacity.';
  if (status && status >= 500 || /timeout|timed out|fetch failed|ECONN|ENOTFOUND|overload|unavailable/i.test(message)) return 'Check the service logs for this operation and confirm its dependency is reachable before retrying.';
  return 'Inspect the correlated operation and service logs. Check integration configuration and retry the failed action when safe.';
}

/** Only the component that knows the final outcome can authorize an operational email. */
export function reportTerminalFailure(error: unknown, context: FailureContext): Promise<void> {
  return recordFailure(error, context, true);
}
export function reportFailure(error: unknown, context: FailureContext): Promise<void> {
  return recordFailure(error, context, false);
}

export function eligibleForFailureEmail(event: FailureEvent | undefined): boolean {
  if (event?.context?.retrying === true) return false;
  return event?.disposition === 'manual-intervention' ||
    (event?.disposition === 'operator-test' && event.context?.operation === 'observability.smoke' && event.error?.name === 'SyntheticTest');
}

async function recordFailure(error: unknown, context: FailureContext, terminal: boolean): Promise<void> {
  try {
    const current = scope.getStore();
    const causes: object[] = [];
    let prior: FailureEvent | undefined;
    for (let e = error; e && typeof e === 'object' && causes.length < 8; e = (e as Error).cause) {
      if (current?.alerted.has(e)) return;
      causes.push(e);
      prior ??= current?.diagnostics.get(e);
    }
    if (prior && !terminal && !prior.context.retrying) return;
    const e = error as any;
    const merged = safeContext({ ...current?.context, ...defined(context) } as FailureContext);
    const description = typeof error === 'string' ? error : e?.message;
    const detail = typeof description === 'string' && description.trim() ? description : e?.code || e?.name || 'Unknown error';
    const message = e?.name === 'SyntaxError' ? 'Invalid JSON response' : sanitizeDiagnostic(detail);
    const status = context.status || statusOf(e);
    const event: FailureEvent = {
      id: randomUUID(), timestamp: new Date().toISOString(),
      environment: sanitizeDiagnostic(process.env.RAILWAY_ENVIRONMENT_NAME || process.env.NODE_ENV || 'development'),
      service: sanitizeDiagnostic(process.env.RAILWAY_SERVICE_NAME || (process.argv.some(v => v.includes('worker')) ? 'worker' : 'web')),
      context: merged, rootOperation: sanitizeDiagnostic(current?.rootOperation || context.operation),
      error: { name: sanitizeDiagnostic(e?.name || 'Error'), message, ...(status ? { status } : {}), ...(e?.code || context.code ? { code: sanitizeDiagnostic(String(e?.code || context.code)).slice(0, 120) } : {}), ...(e?.cause ? { cause: e.cause?.name === 'SyntaxError' ? 'Invalid JSON response' : sanitizeDiagnostic(e.cause?.message || String(e.cause)) } : {}) },
      hint: hint(status, message, merged),
    };
    // Keep the provider detail tied to the thrown error when its owner commits the terminal outcome.
    if (prior && terminal) {
      event.error = prior.error;
      event.hint = prior.hint;
      event.rootOperation = prior.rootOperation;
      event.context = { ...merged, ...prior.context,
        ...defined({ jobId: merged.jobId, requestId: merged.requestId, attempt: merged.attempt, maxAttempts: merged.maxAttempts }),
      };
    }
    if (terminal && merged.retrying !== true) {
      event.disposition = 'manual-intervention';
      event.context.retrying = false;
    }
    for (const cause of causes) current?.diagnostics.set(cause, event);
    try { console.error('[radar.failure]', JSON.stringify(event)); } catch { /* Logging failure must not block email. */ }
    if (!eligibleForFailureEmail(event) || !failureAlertsEnabled()) return;
    for (const cause of causes) current?.alerted.add(cause);
    let identity = event.id;
    if (context.source === 'job' && merged.jobId) identity = `job:${merged.jobId}:attempt:${merged.attempt}`;
    else if (merged.incidentKey) identity = `${event.environment}:${event.service}:${merged.incidentKey}:${Math.floor(Date.now() / 300_000)}`;
    const key = `radar-failure/${createHash('sha256').update(identity).digest('hex')}`;
    const { persistAndDeliverAlert } = await (deliveryModule ??= import('./delivery'));
    await persistAndDeliverAlert(event, key);
  } catch (deliveryError) {
    try { console.error('[radar.alert.delivery_failed]', sanitizeDiagnostic((deliveryError as any)?.message)); } catch { /* Reporting must never replace the original failure. */ }
  }
}
