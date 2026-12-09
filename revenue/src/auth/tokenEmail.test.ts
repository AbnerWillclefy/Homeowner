import { describe, expect, it } from "vitest";
import { emailOfToken, initialsOfEmail } from "./tokenEmail";

const token = (claims: unknown) => `h.${btoa(JSON.stringify(claims)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.s`;

describe("emailOfToken", () => {
  it("reads the email claim", () => expect(emailOfToken(token({ email: "ana@exemplo.com" }))).toBe("ana@exemplo.com"));
  it.each([["no claim", token({})], ["a number", token({ email: 3 })], ["not a token", "nope"], ["bad JSON", "h.e30x.s"]])("gives null for %s", (_, value) =>
    expect(emailOfToken(value)).toBeNull(),
  );
});

describe("initialsOfEmail", () => {
  it.each([
    ["ana.silva@exemplo.com", "AS"],
    ["joao_p@exemplo.com", "JP"],
    ["ana@exemplo.com", "AN"],
    ["a@exemplo.com", "A"],
    ["_ana@exemplo.com", "AN"],
  ])("gives %s → %s", (email, initials) => expect(initialsOfEmail(email)).toBe(initials));
});
