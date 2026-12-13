# Delivery state

Integrated on `kenny/free-byok`, base `425cdae7`. Runtime SHA-256 `5985e0c7b34fd19ae15dc56b89d86edf1e714a7a9e96ba5992ed8413cd902d29` as defined in [QA](qa/report.md).

- A1 architecture, complete. Account, provider and rollout design for AC1–6.
- E1 AI engineer, complete after A1. Model adapters, media, visibility, Brief and tests for AC3–5. Both disconnect race conditions fixed and independently retested.
- E2 billing engineer, complete after A1. Account access, secret storage, migration, API, guards and tests for AC1–5.
- P1 PM, integrated after A1, E1 and E2. Public pricing, signup, billing experience, publishing boundary, migration readiness, documentation and integration for AC1–6.
- Q1 independent QA, passed after integration. Browser and access checks for AC1–5.
- R1 PM, rollout after Q1. Follow the [deployment sequence](architecture.md#rollout-and-recovery-ac6) and confirm the live release on Railway. The merge and deployment history identify the production Git revision.
