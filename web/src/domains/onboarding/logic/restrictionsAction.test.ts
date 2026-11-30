import { describe, expect, it } from "vitest";
import { restrictionsActionKey } from "./restrictionsAction";

describe("restrictionsActionKey", () => {
  it("reads 'None, continue' with nothing checked and 'Continue' once something is", () => {
    expect(restrictionsActionKey(0)).toBe("onboarding.restrictions.none");
    expect(restrictionsActionKey(1)).toBe("onboarding.next");
    expect(restrictionsActionKey(4)).toBe("onboarding.next");
  });
});
