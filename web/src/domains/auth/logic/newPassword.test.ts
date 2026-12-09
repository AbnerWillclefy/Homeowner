import { describe, expect, it } from "vitest";
import { enUS } from "../../../shared/i18n/catalogs/en-US";
import { ptBR } from "../../../shared/i18n/catalogs/pt-BR";
import { createTranslate } from "../../../shared/i18n/translate";
import type { Translate } from "../../../shared/i18n";
import { weakPasswordMessage } from "./newPassword";
import { parsePolicy } from "../../../../../shared/auth/passwordPolicy";

const translate = createTranslate({ "en-US": enUS, "pt-BR": ptBR });
const en: Translate = (key, params) => translate("en-US", key, params);
const pt: Translate = (key, params) => translate("pt-BR", key, params);
const policy = parsePolicy(
  JSON.stringify({ minimum_length: 8, require_lowercase: true, require_uppercase: true, require_numbers: true, require_symbols: true }),
);

describe("weakPasswordMessage", () => {
  it.each(["", "casa", "casalimpa", "Casalimpa", "Casalimpa1", "Ab1!"])("states the policy for a weak password (%j)", (password) => {
    expect(weakPasswordMessage(en, policy, password)).toBe(
      "Use at least 8 characters, with an upper case letter, a lower case letter, a number and a symbol.",
    );
  });

  it("says nothing about a password that meets every rule", () => {
    expect(weakPasswordMessage(en, policy, "Casalimpa1!")).toBeNull();
  });

  it("is worded in Portuguese too", () => {
    expect(weakPasswordMessage(pt, policy, "casa")).toMatch(/^Use pelo menos 8 caracteres, com /);
  });

  it("follows a policy that asks for less", () => {
    const lengthOnly = parsePolicy(
      JSON.stringify({ minimum_length: 6, require_lowercase: false, require_uppercase: false, require_numbers: false, require_symbols: false }),
    );
    expect(weakPasswordMessage(en, lengthOnly, "abc")).toBe("Use at least 6 characters.");
    expect(weakPasswordMessage(en, lengthOnly, "abcdef")).toBeNull();
  });
});
