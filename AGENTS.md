# Radar verification

- Start with the changed module and its direct callers. Search `src`, `scripts` and `docs` first. Read the relevant feature folder under `.factory` for decisions and evidence. Broad searches there can return large generated reports.
- For parallel work, run focused checks in each worktree, for example `npm run test:agent -- src/server/jobs/observability.test.ts`. This limits each run to two Vitest workers. Without a filter it runs the whole suite at that limit. Keep memory-intensive image, video and crawler stress checks separate from other heavy jobs.
- Coordinate one full run on the integrated revision. Share the revision, environment, command, exit status and failing test names. Reproduce failures by file before repeating a full run. Recheck after changes. Independent QA should still verify the behavior directly.
- Use `npm run typecheck` once per revision. `npm run lint` currently invokes the same compiler command. Serialize production builds and avoid concurrent writes to one checkout's Next output.
- Use a disposable test database for database coverage. Report skipped database and live-provider checks explicitly.
- Before a long agent handoff, record the base revision, owned files, next check and any completed evidence in the existing feature state. If an agent hits a usage limit, inspect its worktree and resume only unfinished work. Avoid relaunching the same assignment while capacity is unavailable.
