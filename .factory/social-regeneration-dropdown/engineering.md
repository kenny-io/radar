# Dropdown engineering handoff

Workspace: `/Users/ekene/.codex/worktrees/radar-social-regeneration-dropdown/radar-push`, branch `kenny/social-regeneration-dropdown`, base `df8f9f227ab0b917431d74847159f7693616c3fe`. Initial tree clean. Dependencies reused through an ignored symlink after an exact lockfile comparison; no install, package, schema, renderer, provider or backend changes.

PackView now has one Regenerate dropdown per Text/Image row and one Generate image dropdown below the prompt. Opening/navigation/cancellation performs no write. All platforms omits `platforms`; each eligible planner target submits only that platform, including a different platform than the current preview. Existing explicit-generation style staging, authoritative backend summary context, untouched-default detection and sibling draft preservation remain intact.

`RegenerationMenu.tsx` reuses the existing Btn, Popover, platform logos and `.pop-i`/`.tap` tokens. A body portal avoids parent clipping; fixed positioning flips above and clamps to the viewport with scrollable 44px options. It supports first/last keyboard opening, arrow wrapping, Home/End, Escape with trigger restoration, Tab progression, outside-pointer dismissal without focus stealing, and contained blur for assistive/programmatic focus. Context/targets/busy changes invalidate the open menu. Empty, Viewer and busy triggers are disabled.

Validation (Node22.18.0): baseline 42 regeneration/action tests passed. Focused run of menu + existing regeneration/action + summary tests passed 58 (8 + 28 + 14 + 8). TypeScript passed after the final contained-blur change. Impeccable context/distill/craft-floor loaded before UI edits; the mechanical detector returned no findings on both changed TSX files before the final blur-only behavior addition. Independent QA owns browser/API/job verification separately.

Commands:

```sh
PATH=/Users/ekene/.nvm/versions/node/v22.18.0/bin:$PATH npx vitest run src/features/social/RegenerationMenu.test.ts src/server/actions/social.styleConfirmation.test.ts src/server/services/social/regenerate.test.ts src/lib/socialImagePrompt.test.ts
PATH=/Users/ekene/.nvm/versions/node/v22.18.0/bin:$PATH npm run typecheck
/Users/ekene/.agents/skills/impeccable/scripts/impeccable detect --json src/features/social/PackView.tsx src/features/social/RegenerationMenu.tsx
```

Production build uses separate `.next-social-regeneration-dropdown-build` with an allowlisted environment, only local synthetic QA PostgreSQL55493 and no external provider credentials. No cron/full worker, live content regeneration, publishing, commit, push or deployment performed by engineering. Backend contracts and migrations are unchanged.

Final exact-source production build passed (41 static pages). The eight menu geometry/rest-state tests were repeated successfully after the contained-blur addition; TypeScript and `git diff --check` passed on that final source. No product source edits followed the QA freeze.

Independent QA reported 16/16 real-browser/API/persisted-job groups and eight independently rerun menu tests passed, including opposite-tab scope/default context, keyboard/contained focus, viewport flips, style staging and queued disabled states. Product hashes matched their frozen source. After their owned services stopped, only generated tsconfig includes were restored to exact HEAD; no product source was changed. Ready for PM release.
