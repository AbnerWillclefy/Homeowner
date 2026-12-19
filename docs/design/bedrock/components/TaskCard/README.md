# TaskCard

One Task of the Day Plan, with the actions that apply in its state. **Home** layer.

- **When to use**: on Today, for the Resident's tasks, other Residents' tasks and the leftovers. **When not**: in the Chores list (use a list row with the bare `ChoreIcon`, under a heading that names the Category).
- **Anatomy**: `ChoreTag` 40px · the chore's name (16/24, one line) · caption (category, `Effort`, due) · ⋯ (`Menu` with Trocar and Ver detalhes) · one line of the why, truncated · actions. Under 12rem wide (320px at 200% text) the name drops to its own line below the `ChoreTag` and the ⋯, so it keeps its width.
- **States**:
  - **Proposed**: Recusar (`secondary`) and Concluir (`primary`), side by side, 48px.
  - **Late** (`late`): a `warning` `Badge` with a clock under the caption, "Atrasada há 12 dias", for a Task that waited long (a rescue day's). The one-line why stays one line; the full sentence is in the `Sheet`.
  - **Done**: dashed border, name struck through in `text-muted`, "Concluída às 9:02", Desfazer for a while.
  - **Another Resident's**: no actions, with the `Avatar` sm in place of the ⋯.
  - **Leftover**: Pegar (`secondary`).
- Tapping the card (outside the buttons) opens the `Sheet` with the whole why, the facts and the actions.
- Recusar and Concluir happen at once, with "Desfazer" in the `Toast`.
- Accessibility: the card is an `<article>` with a heading; each button carries the task's name ("Concluir Lavar a louça").

The consumer provides the task, its state and the actions.
