# Free Radar with customer AI

A1, based on 425cdae791c6dd5def5d561467ee1999738cccc0. See [the brief](brief.md) for AC1–6. E2 owns billing, storage and enrollment, E1 owns provider routing. PM owns UI, publishing, deployment and integration.

## Account and enrollment (AC1–3, AC5)

Use `billing_accounts.user_id`, matching the existing account-wide ownership and access model. Migration 0022 adds nullable `byok_mode` and `byok_keys_enc` with a consistency check. Existing accounts keep null for both. The modes are independent of Stripe status, trial history and complimentary access.

| Mode | Access | Funding |
| --- | --- | --- |
| null | Existing billing rules | Radar-managed |
| connected | Owner and active members, existing roles | Owner's encrypted keys |
| disconnected | No BYOK grant | Refuse new AI calls, including in-flight jobs that look up credentials again |

The direct free signup keeps an exact allowlisted return destination through email verification or Google login, and connects before analysis. A guest preview can still precede selection. Under `withBillingLock` and `lockAccount`, check eligibility again, write the encrypted credentials and call `commitDraft(d.id, tx, later)` on a saved draft. This starts the three existing first-run jobs after commit. Otherwise resume onboarding or open the existing business. Activating BYOK creates no Stripe customer, subscription, trial, credit or fingerprint. Decline conflicting live subscriptions and indeterminate payments. An abandoned, unconfirmed trial intent must be canceled successfully before switching. Preserve prior Stripe history. An explicit paid activation after disconnect restores managed routing.

Authenticated, verified sessions only. `/api/billing/byok` always addresses the signed-in account, never a business or owner ID from the body.

- GET returns `{available, connected, elevenlabs, blocked}` with a nullable reason of `subscription`, `pending` or `comp`.
- POST accepts `{openrouter?: string, elevenlabs?: string | null}`. OpenRouter is required for initial connection. Omitting a stored key keeps it and null removes optional narration. Validate changed values before replacing the saved credentials.
- DELETE erases the ciphertext and retains the disconnected marker. POST and DELETE return `{ok: true, next, byok}` without credentials.
- Apply origin checks, a bounded JSON body, rate limiting and no-store responses. Use existing AES-256-GCM encryption in `src/server/crypto.ts`, with the account ID bound in the encrypted value. No key in the workspace, URL, job payload, analytics, browser storage, event, alert, AI-call row or response. Limit secret inputs to the current edit.

Validate using [OpenRouter current-key metadata](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-api-key) with Bearer authentication and optional [ElevenLabs subscription metadata](https://elevenlabs.io/docs/api-reference/user/subscription/get) with `xi-api-key`. Request fixed HTTPS hosts, refuse redirects, set a short timeout and discard response bodies on errors. The ElevenLabs key needs user read access for the check and text-to-speech permission for narration. Metadata checks cannot guarantee access to every model or future credit balance. Surface [quota and account errors](https://openrouter.ai/docs/api/reference/limits) to the owner without a managed fallback.

## Access audit (AC2–3)

`src/server/billing/access.ts` contains the shared predicate `accountGrants`. It feeds `ownAccess`, `accessSummary`, `bizAccess`, request and page gates, restore, the job queue, Autopilot, daily social, explainer media, YouTube automation, education and engagement reminders. No new feature entitlement is needed. Keep the existing deletion, approval, feature rollout and rate limits. The queue permits already scheduled `social.send` deliveries independent of subscription access. No opt-in or schedule changes are implied by enrollment. Check stale subscription-ended mail on a move to Free. A normal paid trial or restart can proceed after disconnect and must leave no stale customer-funded marker.

## Provider audit (AC3–5)

Use `getBusinessByok(businessId: string): Promise<null | {openrouter: string, elevenlabs?: string}>` from `src/server/billing/byokKeys.ts`. Resolve from the stored business owner at execution. Null identifies managed accounts. A missing or deleted business, unreadable credentials, disconnected plan or database failure cannot select a house key. Never mutate process credentials or send customer keys to a sandbox. Resolve anew on subsequent calls. A request already sent to a provider may finish after disconnection.

A TypeScript syntax scan of the base revision found **38** production calls to `ai.run`, all with a business ID. These cover analysis, backlinks, Daily Brief drafts, ranking and web research, calendar research, drafting, Search Console, keyword classification and suggestions, GitHub planning, social generation and media planning, support and visibility prompts/extraction. Outside that entry point the following paths need explicit handling.

| Boundary | Customer-funded behavior |
| --- | --- |
| `ai/index.ts` and `ai/adapters/openrouter.ts` | Only mapped OpenRouter models on this account's key. Keep search, streaming, structured passes and retries on that credential. Isolate managed cooldowns, effort cache and circuit breakers. |
| `services/images.ts` | OpenRouter images only. Preserve safe decoding and existing non-AI rendering options. |
| `services/visibility/engines.ts` | All five assistant families via this key. A failed measurement stays uncollected. |
| `services/brief/sources/search.ts` | Use existing `webSource` with owner-funded research instead of the direct Perplexity search account. Non-AI source APIs stay unchanged. |
| `services/social/media/narration.ts` | Use owner ElevenLabs for narration. Prompt for setup if missing and preserve previous media. Keep existing per-business safeguards. |
| `services/publishing/connectors/nextjs.ts` | Select `planRepositoryPost` for BYOK even when the managed sandbox is enabled. It uses `ai.run` and the existing branch and pull request workflow. No additional key, proxy secret, or sandbox grant. |
| `services/backlinks/matching.ts` | Charge the initiating business. Only send partner data appropriate for sharing, never a different owner's full private profile to a customer-controlled AI account. |

Customer attempts must produce fixed diagnostics before logging or persistence, including HTTP and streamed errors. Mark provider usage separately from Radar spend. Keep existing managed-account fallback and unrelated integrations unchanged.

## Rollout and recovery (AC6)

1. Test migration and a second application on disposable Postgres. Web predeploy runs `npm run db:migrate` and the worker waits for both columns using `src/server/db/workerReady.ts`.
2. Deploy with production enrollment off. Confirm the web, worker and proxy revisions, migration state, web `/api/health`, worker startup and proxy `/model/health`. Wait for old workers to drain. Confirm the same encryption configuration on web and worker without displaying values.
3. Enable `RADAR_BYOK=on` for enrollment only after the worker understands BYOK. Independently test direct and saved-draft signup, no-card access, owner/member separation, key rotation, invalid keys, automation, activation conflicts, disconnect/reconnect and paid regressions. Verify actual request destinations and authentication with synthetic keys and mocked provider responses. Smoke test live with a scoped test account and clean up only its data.
4. To pause new enrollment, disable the flag and keep the BYOK-aware release processing existing accounts. Preserve access to key management. If routing is suspect, pause affected work and repair forward. Do not roll workers or web back to code that ignores BYOK while any customer-funded or disconnected markers exist. Keep the additive migration in place.
