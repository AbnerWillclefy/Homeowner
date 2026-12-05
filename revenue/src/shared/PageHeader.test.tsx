import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../testing";
import { PageHeader } from "./PageHeader";

const width = (desktop: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: desktop, addEventListener() {}, removeEventListener() {} }));
const back = { to: "/more", label: "Voltar" };

afterEach(() => vi.unstubAllGlobals());

describe("PageHeader back", () => {
  it("links to its parent before the title on a phone", () => {
    width(false);
    renderApp(<PageHeader title="Configurações" back={back} />);
    const link = screen.getByRole("link", { name: "Voltar" });
    expect(link.getAttribute("href")).toBe("/more");
    expect(link.className).toContain("size-control-lg");
    expect(link.className).toContain("shrink-0");
    expect(link.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is not there on desktop", () => {
    width(true);
    renderApp(<PageHeader title="Configurações" back={back} />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("is not there without back", () => {
    width(false);
    renderApp(<PageHeader title="Configurações" />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
