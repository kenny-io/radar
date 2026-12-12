// Job + cron definitions for "social". Imported by src/server/jobs/all.ts.
import { defineJob, PermanentJobError } from '../../jobs/queue';
import { defineCron } from '../../jobs/cron';
import { RadarError } from '../../errors';
import { createPack, type PackInput } from './generate';
import { autoRun, autoTick } from './auto';
import { runPackRegeneration, type RegenerationPayload } from './regenerate';
import { createHash } from 'node:crypto';

/** social.generate (ref = client token) — progress { done }, result { packId }. */
defineJob<PackInput>({
  kind: 'social.generate', terminalFailureEmail: true, maxAttempts: 2, timeoutMs: 10 * 60e3,
  run: async ctx => {
    await ctx.progress({ done: 0 });
    try {
      const id = ctx.payload.platforms.some(platform => ['instagram', 'tiktok', 'youtube'].includes(platform)) ? 'media-' + createHash('sha256').update(`${ctx.businessId}:${ctx.job.ref || ctx.job.id}`).digest('hex').slice(0, 32) : undefined;
      const packId = await createPack(ctx.businessId!, ctx.payload, done => ctx.progress({ done }), id ? { id } : undefined);
      await ctx.touch();
      return { packId };
    } catch (e: any) {
      // A page Radar can't read won't succeed on retry.
      // Carrying the original keeps a failure that was already reported from alerting a second time as the job's.
      if (e instanceof RadarError && e.code !== 'ai_failed') throw Object.defineProperty(new PermanentJobError(e.userMessage), 'cause', { value: e, enumerable: false });
      throw e;
    }
  },
});

/** Automatic generation for one business (enqueued by the cron, once per day). Never posts. */
defineJob<{ date: string; autopilotActivationId?: string }>({
  kind: 'social.autoRun', maxAttempts: 3, timeoutMs: 10 * 60e3,
  run: async ctx => { const packId = await autoRun(ctx.businessId!, ctx.payload.date, ctx.payload.autopilotActivationId); if (packId) await ctx.touch(); return { packId }; },
});

defineCron('social.auto', autoTick);

/** No partial success or automatic retry: a failed request keeps all previous content and can be retried explicitly. */
defineJob<RegenerationPayload>({
  kind: 'social.regeneratePack', terminalFailureEmail: true, maxAttempts: 1, timeoutMs: 10 * 60_000,
  run: async ctx => {
    const { kind, plan } = ctx.payload;
    const result = await runPackRegeneration(ctx.businessId!, ctx.payload, ctx.job.id,
      done => ctx.progress({ kind, done, total: plan.targets.length, platforms: plan.targets, skipped: plan.skipped }), ctx.job);
    await ctx.touch();
    return result;
  },
});
