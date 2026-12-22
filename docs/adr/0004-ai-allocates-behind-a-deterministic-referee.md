# AI allocates behind a deterministic referee

> Superseded in part by [ADR 0040](0040-plan-from-what-residents-do-with-the-baseline-as-the-only-allocator.md): the baseline is the only allocator, so the LLM no longer proposes the Day Plan and the evals go. The deterministic referee and the baseline allocator stay, with one exception for rescue days.

An LLM proposes the Day Plan, because judging Preferences, turns on disliked Chores and how a Resident's week has gone is fuzzy work it does well. But some rules must hold on every Day Plan: never exceed a Resident's Energy, never break a Restriction, give two-person Tasks only when both Residents have Energy left, and respect weekday limits. A deterministic constraint checker validates every proposal, and a deterministic baseline allocator takes over when a proposal fails or the LLM is unavailable, so the app never depends on the model behaving. Evals compare both allocators on recorded days.

## Consequences

The baseline allocator and checker ship first; the LLM allocator is the first AI milestone, plugged in behind the same interface.
