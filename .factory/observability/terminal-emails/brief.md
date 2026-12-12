# Terminal failure emails

A production database connection refusal sent the operator a failure email while the worker was polling again. A diagnostic should reach the inbox only when a person must intervene.

- AC1. Polling, scheduled recovery, retryable attempts, successful fallbacks and unconfirmed outcomes produce no operational email.
- AC2. A confirmed terminal operation can send one email. Durable workflows must first record the terminal outcome against the state they own.
- AC3. Preserve diagnostic logs, work retries and delivery retries for eligible mail.
- AC4. Previously queued mail without proof of a terminal outcome is skipped at delivery.

Deliver through main to the production services. No database migration.
