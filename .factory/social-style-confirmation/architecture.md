# Architecture and interaction decision

Use existing platform tabs and action styling: each Text/Image section offers the current platform and all-platform actions; custom image generation offers equivalent scope. Keep a wrapping action layout for mobile. A style selection remains local and applies only when the user explicitly requests image generation.

Extend `social.regeneratePack` with optional `platforms` enum array, min 1/max 8. Deduplicate/canonicalize using the fixed platform order before payload persistence and intent comparison. Omitted scope retains all behavior; explicit X differs from all. Filter authoritative eligible targets and skip records in both reservation and final CAS, and generate only selected variants. Zero eligible remains 409. A scoped image request derives context only from scoped captions; all keeps existing context. Preserve saved custom directions and untouched-default detection.

Retain conservative whole-pack content/account CAS and transactional claim/publication/deletion guards. Only scoped replacements commit; siblings retain text/style/media/options/copy tracking. Missing variants are added only when selected and connected. No migration, dependency or infrastructure changes. Web and worker must deploy the same revision. Existing legacy actions stay compatible.

Factory architect reviewed and approved this bounded design; engineer owns implementation, independent QA owns browser and job evidence.
