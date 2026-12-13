// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
    expect(container().textContent).toContain("No countdown: nothing changes until you tap Confirm.");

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
