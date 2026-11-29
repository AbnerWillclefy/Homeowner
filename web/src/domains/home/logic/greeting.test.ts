import { describe, expect, it } from "vitest";
import { greetingKey } from "./greeting";

// 2026-10-11 in Sao Paulo (UTC-3): the machine running the test is not in that zone.
const at = (utc: string) => new Date(`2026-10-11T${utc}:00Z`);
const ZONE = "America/Sao_Paulo";

describe("greetingKey", () => {
  it.each([
    ["07:59", "today.greeting.evening"], // 04:59 there
    ["08:00", "today.greeting.morning"], // 05:00
    ["14:59", "today.greeting.morning"], // 11:59
    ["15:00", "today.greeting.afternoon"], // 12:00
    ["20:59", "today.greeting.afternoon"], // 17:59
    ["21:00", "today.greeting.evening"], // 18:00
  ] as const)("%s UTC in the Home's zone is %s", (utc, key) => {
    expect(greetingKey(at(utc), ZONE)).toBe(key);
  });

  it("reads the Home's zone, not the device's", () => {
    expect(greetingKey(at("08:00"), "Asia/Tokyo")).toBe("today.greeting.afternoon"); // 17:00 there
  });
});
