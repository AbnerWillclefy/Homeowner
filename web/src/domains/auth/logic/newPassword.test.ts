import { describe, expect, it } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { createTranslate } from "../../../shared/i18n/translate";
import type { Translate } from "../../../shared/i18n";
import { newPasswordMessage } from "./newPassword";
import { parsePolicy } from "../../../../../shared/auth/passwordPolicy";

const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR });
const en: Translate = (key, params) => translate("en-US", key, params);
const pt: Translate = (key, params) => translate("pt-BR", key, params);
const policy = parsePolicy(
  JSON.stringify({ minimum_length: 8, require_lowercase: true, require_uppercase: true, require_numbers: true, require_symbols: true }),
);

describe("newPasswordMessage", () => {
  it.each(["", "casa", "casalimpa", "Casalimpa", "Casalimpa1", "Ab1!"])("states the policy for a weak password (%j)", (password) => {
    expect(newPasswordMessage(en, policy, password)).toBe(
      "Use at least 8 characters, with an upper case letter, a lower case letter, a number and a symbol.",
    );
  });

  it("says nothing about a password that meets every rule", () => {
    expect(newPasswordMessage(en, policy, "Casalimpa1!")).toBeNull();
  });

  it("is worded in Portuguese too", () => {
    expect(newPasswordMessage(pt, policy, "casa")).toMatch(/^Use pelo menos 8 caracteres, com /);
  });

  it("follows a policy that asks for less", () => {
    const lengthOnly = parsePolicy(
      JSON.stringify({ minimum_length: 6, require_lowercase: false, require_uppercase: false, require_numbers: false, require_symbols: false }),
    );
    expect(newPasswordMessage(en, lengthOnly, "abc")).toBe("Use at least 6 characters.");
    expect(newPasswordMessage(en, lengthOnly, "abcdef")).toBeNull();
  });
});

describe("newPasswordMessage with a space at an end", () => {
  it.each([" Casalimpa1!", "Casalimpa1! ", "\tCasalimpa1!", "   "])("names the space at either end (%j)", (password) => {
    expect(newPasswordMessage(en, policy, password)).toBe("Remove the space at the start or end.");
    expect(newPasswordMessage(pt, policy, password)).toBe("Tire o espaço no começo ou no fim.");
  });

  it("accepts a space in the middle", () => {
    expect(newPasswordMessage(en, policy, "Casa limpa 1!")).toBeNull();
  });
});
