import { describe, expect, it } from "vitest";
import { inviteExpiryDay } from "./expiry";

describe("inviteExpiryDay", () => {
  it("words the day in the language", () => {
    expect(inviteExpiryDay("2030-01-22T03:00:00Z", "pt-BR", "America/Sao_Paulo")).toBe("22 de janeiro");
    expect(inviteExpiryDay("2030-01-22T03:00:00Z", "en-US", "America/Sao_Paulo")).toBe("January 22");
  });

  it("takes the day in the zone given, which is the device's when none is", () => {
    expect(inviteExpiryDay("2030-01-22T03:00:00Z", "pt-BR", "America/Los_Angeles")).toBe("21 de janeiro");
    expect(inviteExpiryDay("2030-01-22T03:00:00Z", "pt-BR", "Pacific/Auckland")).toBe("22 de janeiro");
  });
});
