# Style selection requires explicit generation

Bug: choosing Photography immediately calls legacy `social.style` and renders an image before the user clicks Generate/Regenerate.

Fix: stage one local image-style choice per pack, preserve it across tabs, and apply it to all eligible image variants only through an explicit queued image-generation action. Keep actual image/style unchanged until successful atomic completion. Add a concise 'applies when you generate' hint. Preserve legacy API behavior for older clients.

Acceptance: (STYLE-1) changing style makes no write API/job/provider call or saved-media change; (STYLE-2) explicit Image Generate/Regenerate submits and applies the selected style across X/LinkedIn together; (STYLE-3) failure preserves saved media/style and staged retry intent; Text regeneration neither applies nor clears the choice; (STYLE-4) invalid styles/text-style payloads and differing concurrent image intent are rejected, with existing permission/media safeguards preserved.

Current production base `0d4a7b06cecc129bd732a946323d606d49c0ea26`. This regression fix continues the authorized feature delivery through verification and production deployment; no customer regeneration/publishing during release checks.

## Per-platform generation

User extension: retain Regenerate all and provide a current-platform Generate/Regenerate action for Text and Image. X-only work must leave LinkedIn untouched and vice versa. Use the existing queued action with an optional validated, canonical platform scope; omitted scope retains all behavior. The staged style applies only to explicitly targeted image variants. Existing permissions, protected media, deduplication and atomic commit guards remain.

Acceptance: (SCOPE-1) explicit current-tab actions target X or LinkedIn only, leaving sibling text/media/style/version/options unchanged; (SCOPE-2) all actions retain existing eligible-platform behavior; (SCOPE-3) scope validation, normalized intent dedup and final commit guards prevent unexpected writes; (SCOPE-4) scoped default prompts use the selected post context, loading/failure feedback stays clear and action groups fit mobile.
