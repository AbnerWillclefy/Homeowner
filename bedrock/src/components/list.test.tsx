import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { List, Row } from "./list";

const longTitle = "Transferência recebida de Maria Aparecida dos Santos Oliveira";
const longCaption = "Itaú · 23/11 · conta corrente compartilhada com a família";

// jsdom lays nothing out: what each variant does at large text is measured in web's e2e/specs/me-large-text.spec.ts.
it("keeps a long title and caption on one line, wrapping only at large text", () => {
  render(
    <List>
      <Row title={longTitle} caption={longCaption} />
    </List>,
  );
  for (const text of [longTitle, longCaption]) {
    const el = screen.getByText(text);
    expect(el.className).toContain("truncate");
    const wraps = el.className.split(" ").filter((name) => /whitespace-normal|wrap-/.test(name));
    expect(wraps).toHaveLength(4);
    for (const name of wraps) expect(name).toMatch(/^(max-\[20em\]|@max-\[12rem\]):/);
  }
});

it("is 64px tall with a leading element and 56px tall without, on the 8px grid", () => {
  render(
    <List>
      <Row leading={<span>L</span>} title="With" />
      <Row title="Plain" />
    </List>,
  );
  const [withLead, plain] = screen.getAllByRole("listitem");
  const classes = (el: Element) => el.className.split(" ");
  expect(classes(withLead)).toEqual(expect.arrayContaining(["min-h-16", "py-2", "px-4"]));
  expect(classes(withLead)).not.toContain("min-h-14");
  expect(classes(plain)).toEqual(expect.arrayContaining(["min-h-14", "py-2", "px-4"]));
  expect(classes(plain)).not.toContain("min-h-16");
});

it.each([
  ["button", <button key="b" type="button" />],
  ["link", <a key="a" href="#x" />],
] as const)("asChild makes the %s the row, with no wrapper", (role, child) => {
  render(
    <List>
      <Row asChild title="Title" caption="Caption" leading={<span>L</span>}>
        {child}
      </Row>
    </List>,
  );
  const el = screen.getByRole(role, { name: /Title/ });
  expect(screen.getAllByRole(role)).toHaveLength(1);
  expect(el.parentElement).toBe(screen.getByRole("listitem"));
  expect(el.className).toContain("grid-cols-");
  expect(el.className).toContain("min-h-16");
});

it("draws the badge after a title that truncates, and a node as the caption", () => {
  render(
    <List>
      <Row title={longTitle} badge={<b>Você</b>} caption={<i>6 dias</i>} />
    </List>,
  );
  expect(screen.getByText(longTitle).className).toContain("truncate");
  expect(screen.getByText(longTitle).nextElementSibling?.textContent).toBe("Você");
  expect(screen.getByText("6 dias")).toBeTruthy();
});

it("below sits on its own line under the caption, and the row stays at least as tall", () => {
  render(
    <List>
      <Row leading={<span>L</span>} title="Title" caption="Caption" below={<span>Aguarda dia melhor</span>} />
    </List>,
  );
  const below = screen.getByText("Aguarda dia melhor");
  expect(below.parentElement?.previousElementSibling?.textContent).toBe("Caption");
  expect(screen.getByRole("listitem").className).toContain("min-h-16");
});
