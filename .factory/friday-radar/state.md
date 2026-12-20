# Friday Radar summary
Base 4ecf4df5 on kenny/friday-radar. Integrated src diff SHA-1 7bcc4a6c34543e61914e57c97ab9a8746aade396.
- A1 architect verified latest upstream, Activity and worker contracts.
- E1 engineer verified AC1–3 in Autopilot services and maintenance.
- E2 engineer verified AC1–2 with 42 Autopilot database tests.
- PM verified AC1,3,4 in Activity, Brief, Settings, shared events, template and docs.
- Q1 independent QA verified AC1–4 after retention and conversation selection fixes.
- Production release authorized. Shared stream guard ships separately in #92. No migration. Deploy web first so private rows are excluded from shared events. Drain older workers before activating the new worker to avoid sending old daily mail. On rollback stop new workers before reverting the web and retain private event filtering while private notifications remain. Older workers would resume daily mail.
- A2, E3, PM and Q2 verified AC5 copy rotation, business-specific Search Console comparisons and sparse fallback. Production verification pending.
