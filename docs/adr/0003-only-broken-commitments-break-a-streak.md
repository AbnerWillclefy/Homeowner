# Only broken commitments break a Streak

> Superseded by [ADR 0038](0038-points-follow-the-day-plan-and-settle-after-the-correction-window.md): ranks replace the Streak.

> Amended by [ADR 0040](0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md): the Commitment is removed, so nothing breaks a Streak until ranks replace it.

> Amended by [ADR 0014](0014-a-day-with-any-completion-keeps-the-streak.md): a single Completion now keeps the day, so a Committed Task left undone breaks the Streak only on a day with no Completion.

A Streak breaks only when a Resident leaves a Committed Task undone. Ignoring or refusing a proposed Task, or having a day with nothing to do, pauses the Streak instead. The system is an advisor: it proposes and the Resident commits, so punishing people for proposals they never accepted would make them distrust the Day Plan. Growth still requires at least one Completion, so refusing everything never builds a Streak.
