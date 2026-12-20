import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CookingPot } from "lucide-react";
import { expect, it, vi } from "vitest";
import { ChoreTag } from "./chore-tag";
import { Effort } from "./effort";
import { Energy } from "./energy";
import { Streak } from "./streak";
import { TaskCard } from "./task-card";
import { TierChip } from "./tier-chip";
import { TierEmblem, type Tier } from "./tier-emblem";
import { TierFrame } from "./tier-frame";

const kitchen = { tone: "kitchen", icon: CookingPot } as const;

it("ChoreTag writes the Category name and hides the icon", () => {
  const { container } = render(<ChoreTag category={kitchen} label="Cozinha" />);
  expect(container.querySelector("svg")?.parentElement?.getAttribute("aria-hidden")).toBe("true");
  expect(container.querySelector("svg")?.closest("[aria-hidden]")).toBeTruthy();
});

it("Effort, Energy and Streak are named by their label prop", () => {
  render(
    <>
      <Effort level={3} name="Médio" label="Esforço: médio" />
      <Energy level={3} name="Normal" label="Energia: normal. Mudar" />
      <Streak days={6} paused label="Sequência pausada: 6 dias" />
    </>,
  );
  expect(screen.getByText("Esforço: médio")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Energia: normal. Mudar" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Sequência pausada: 6 dias" }).textContent).toBe("6");
});

it("TaskCard keeps its open button and its actions separate, and runs each", async () => {
  const open = vi.fn();
  const accept = vi.fn();
  render(
    <TaskCard
      category={kitchen} categoryLabel="Cozinha" name="Lavar a louça" why="Leve."
      effort={{ level: 2, name: "Leve", label: "Esforço: leve" }}
      onOpen={open}
      actions={[{ label: "Recusar Lavar a louça", onClick: vi.fn(), variant: "secondary" }, { label: "Aceitar Lavar a louça", onClick: accept }]}
    />,
  );
  expect(screen.getByRole("heading", { name: "Lavar a louça" })).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Aceitar Lavar a louça" }));
  await userEvent.click(screen.getByRole("button", { name: "Lavar a louça" }));
  expect(accept).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Lavar a louça" }).closest("article")?.querySelectorAll("article button button")).toHaveLength(0);
});

it("TaskCard gives an action an accessible name that starts with its label, and can disable it", () => {
  render(
    <TaskCard
      category={kitchen} categoryLabel="Cozinha" name="Lavar a louça" why="Leve."
      effort={{ level: 2, name: "Leve", label: "Esforço: leve" }}
      actions={[{ label: "Aceitar", ariaLabel: "Aceitar Lavar a louça", onClick: vi.fn(), disabled: true }]}
    />,
  );
  const button = screen.getByRole("button", { name: "Aceitar Lavar a louça" }) as HTMLButtonElement;
  expect(button.textContent).toBe("Aceitar");
  expect(button.disabled).toBe(true);
});

it("TaskCard writes its late badge under the meta row, with a clock, and not on a done card", () => {
  const { container, rerender } = render(
    <TaskCard
      category={kitchen} categoryLabel="Cozinha" name="Limpar a geladeira" why="Hoje ela vem sozinha." late="Atrasada há 12 dias"
      effort={{ level: 4, name: "Pesado", label: "Esforço: pesado" }}
      actions={[{ label: "Concluir", onClick: vi.fn() }]}
    />,
  );
  const badge = screen.getByText("Atrasada há 12 dias");
  expect(badge.querySelector("svg.lucide-clock")).not.toBeNull();
  expect(badge.closest("p")).toBeNull();
  expect(badge.previousElementSibling?.textContent).toMatch(/^Cozinha/);
  rerender(<TaskCard category={kitchen} categoryLabel="Cozinha" name="Limpar a geladeira" caption="Concluída às 9:02" late="Atrasada há 12 dias" done />);
  expect(container.textContent).not.toContain("Atrasada");
});

it("TaskCard without a why draws no why row, and writes its note under the actions", () => {
  const { container, rerender } = render(
    <TaskCard category={kitchen} categoryLabel="Cozinha" name="Lavar a louça" caption="Concluída às 9:02" done />,
  );
  expect(container.querySelector("article svg.lucide-sparkles")).toBeNull();
  // A done card's meta is the check and the caption alone.
  expect(container.querySelector("article p")?.textContent).toBe("Concluída às 9:02");
  rerender(
    <TaskCard
      category={kitchen} categoryLabel="Cozinha" name="Lavar a louça" why="Leve." note="Sem conexão."
      effort={{ level: 2, name: "Leve", label: "Esforço: leve" }}
      actions={[{ label: "Aceitar", onClick: vi.fn(), disabled: true }]}
    />,
  );
  expect(container.querySelector("article svg.lucide-sparkles")).toBeTruthy();
  const note = screen.getByText("Sem conexão.");
  expect(note.previousElementSibling?.querySelector("button")?.textContent).toBe("Aceitar");
});

const CORNERS: [Tier, number][] = [["bronze", 3], ["silver", 4], ["gold", 5], ["platinum", 6], ["diamond", 7]];

it.each(CORNERS)("TierEmblem %s has %i corners and is named by its label", (tier, corners) => {
  render(<TierEmblem tier={tier} label={`Nível ${tier}`} />);
  const emblem = screen.getByRole("img", { name: `Nível ${tier}` });
  expect(emblem.querySelector("polygon")!.getAttribute("points")!.split(" ")).toHaveLength(corners);
  expect(emblem.querySelector("polygon")!.getAttribute("class")).toContain("fill-tier-" + tier);
});

it.each(CORNERS)("a shaded TierEmblem %s has one facet per corner and no flat inner outline", (tier, corners) => {
  const { container } = render(<TierEmblem tier={tier} decorative shaded />);
  expect(container.querySelectorAll("[data-facet]")).toHaveLength(corners);
  expect(container.querySelectorAll("polygon")).toHaveLength(corners + 1);
});

it("a flat TierEmblem draws no facets", () => {
  const { container } = render(<TierEmblem tier="gold" decorative />);
  expect(container.querySelectorAll("[data-facet]")).toHaveLength(0);
});

it("a decorative TierEmblem is hidden and carries no name", () => {
  const { container } = render(<TierEmblem tier="gold" decorative />);
  const svg = container.querySelector("svg")!;
  expect(svg.getAttribute("aria-hidden")).toBe("true");
  expect(svg.getAttribute("aria-label")).toBeNull();
  expect(screen.queryByRole("img")).toBeNull();
});

it("TierFrame rings its photo in the tier colour and hides itself from readers", () => {
  const { container } = render(<TierFrame tier="platinum" size="lg"><span>photo</span></TierFrame>);
  const frame = container.firstElementChild!;
  expect(frame.getAttribute("aria-hidden")).toBe("true");
  expect(frame.className).toContain("border-tier-platinum");
  expect(frame.textContent).toBe("photo");
  expect(frame.querySelectorAll("polygon").length).toBeGreaterThan(0);
});

it("TierChip is a button named by its label, with the name and second line shown, and a shield when shielded", async () => {
  const open = vi.fn();
  const { container, rerender } = render(<TierChip tier="gold" name="Ouro" sub="até 28/11" label="Nível Ouro: até 28/11, protegido" onClick={open} />);
  const chip = screen.getByRole("button", { name: "Nível Ouro: até 28/11, protegido" });
  expect(chip.textContent).toBe("Ouro até 28/11");
  expect(container.querySelector("svg.lucide-shield")).toBeNull();
  await userEvent.click(chip);
  expect(open).toHaveBeenCalledOnce();
  rerender(<TierChip tier="gold" name="Ouro" sub="até 28/11" shielded label="x" />);
  expect(container.querySelector("svg.lucide-shield")).not.toBeNull();
});
