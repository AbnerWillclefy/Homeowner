// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from "react-router";
import { describe, expect, it } from "vitest";
import { UpLink, VisitedEntries } from "./GoUp";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let navigate: NavigateFunction;
let path = "";

function Screen() {
  navigate = useNavigate();
  path = useLocation().pathname;
  return <UpLink to="/ranking">Ranking</UpLink>;
}

/** Opens `/me`, then `/ranking`, then the nickname form, and returns the up link. */
function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  act(() =>
    createRoot(host).render(
      <MemoryRouter initialEntries={["/me"]}>
        <VisitedEntries>
          <Screen />
        </VisitedEntries>
      </MemoryRouter>,
    ),
  );
  act(() => void navigate("/ranking"));
  act(() => void navigate("/ranking/nickname"));
  return host.querySelector("a")!;
}

const click = (link: HTMLAnchorElement, init?: MouseEventInit) => link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));

// jsdom cannot follow a link: stop the browser default once React has had the click.
document.addEventListener("click", (event) => event.preventDefault());

describe("UpLink", () => {
  it("goes one step back however many times it is tapped before the screen changes", () => {
    const link = mount();
    act(() => {
      click(link);
      click(link);
    });
    expect(path).toBe("/ranking");
  });

  it("leaves a modified click to the browser", () => {
    const link = mount();
    expect(link.getAttribute("href")).toBe("/ranking");
    for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      act(() => void click(link, init));
      expect(path).toBe("/ranking/nickname");
    }
  });
});
