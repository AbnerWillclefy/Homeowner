# Energy

A Resident's energy for the day: the chip that shows the level, and the level choice. **Home** layer. The Homeowner PWA no longer uses it (ADR 0040: Energy is learned, and Today has no chip or check-in, #1188); it stays here for other consumers.

- **Chip** (`.br-energy`): in Today's header and on the `hero` card. Four bars (lit in `brand`, or `hero-line` inside the hero) and the name. Tapping opens the consumer's level choice.
- **Choice** (`.br-choice` in a `radiogroup`): the four levels, where a consumer asks for one. Each has a short hint of what changes: Esgotado "Sem tarefas hoje", Baixa, Normal, Energizado.
- Levels: Esgotado (0 bars), Baixa (2), Normal (3), Energizado (4). The name is always written; the bars only reinforce it.
- Esgotado is never red or `danger`: resting is not an error.
- Accessibility: the chip is a button "Energia: normal. Mudar"; the choice is a `radiogroup` with arrow keys.

The consumer provides the level and what to do on a choice.
