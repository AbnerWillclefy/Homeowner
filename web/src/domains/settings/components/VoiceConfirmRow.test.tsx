// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { mountWithI18n } from "../../../shared/ui/testing";
import { hideMic } from "../../voice/hooks/useMicHidden";
import { VoiceConfirmRow } from "./VoiceConfirmRow";

const row = () => createElement("ul", null, createElement(VoiceConfirmRow));

describe("VoiceConfirmRow", () => {
  const { render, container } = mountWithI18n();
  const switchEl = () => container().querySelector<HTMLButtonElement>('[role="switch"]');

  beforeEach(() => {
    localStorage.clear();
    Object.assign(window, { SpeechRecognition: class {} });
  });
  afterEach(() => {
    Reflect.deleteProperty(window, "SpeechRecognition");
  });

  it("starts off, and switching it on is kept across a remount, with focus staying on it", () => {
    render(row());
    expect(switchEl()!.getAttribute("aria-checked")).toBe("false");
    expect(container().textContent).toContain("No countdown: nothing changes until you tap Apply.");

    act(() => switchEl()!.focus());
    act(() => switchEl()!.click());
    expect(switchEl()!.getAttribute("aria-checked")).toBe("true");
    expect(localStorage.getItem("homeowner.voiceConfirm")).toBe("on");
    expect(document.activeElement).toBe(switchEl());

    render(createElement("div"));
    render(row());
    expect(switchEl()!.getAttribute("aria-checked")).toBe("true");

    act(() => switchEl()!.click());
    expect(localStorage.getItem("homeowner.voiceConfirm")).toBeNull();
  });

  it.each([
    ["en-US", enUS],
    ["pt-BR", ptBR],
  ])("names the voice Sheet's own button in its caption, in %s", (_locale, catalog) => {
    const button = catalog["voice.confirm"].replace(" · {count}", "");
    expect(catalog["settings.voiceConfirm.caption"]).toContain(button);
  });

  it("is named by its label", () => {
    render(row());
    expect(container().querySelector("label")!.textContent).toBe("Confirm voice actions");
    expect(switchEl()!.labels?.[0]).toBe(container().querySelector("label"));
  });

  it("is hidden where the browser has no speech recognition", () => {
    Reflect.deleteProperty(window, "SpeechRecognition");
    render(row());
    expect(switchEl()).toBeNull();
  });

  it("is hidden once the microphone is", () => {
    act(() => hideMic());
    render(row());
    expect(switchEl()).toBeNull();
  });
});
