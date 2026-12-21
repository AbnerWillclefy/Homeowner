import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// What this covers, in pt-BR: on the rating page after a join, a long Chore name shares its row with the preference
// control on a common phone, and at 320px, where it would be left a word per line, the control goes below it.

const NAME = "Limpar o banheiro e esfregar o rejunte das paredes";
const state = signedInResident();
state.chores[0] = { ...state.chores[0]!, name: NAME, category: "bathroom", baseEffort: 5 };

test.use({ locale: "pt-BR", fakeState: state });

for (const { width, below } of [
  { width: 390, below: false },
  { width: 320, below: true },
]) {
  test(`${width}px: the preference control is ${below ? "below" : "beside"} a long name`, async ({ page, baseURL, fakeApi }) => {
    fakeApi.use(signedInHandlers);
    fakeApi.on("GET /home/chores/settings", () => json(200, { residents: [{ you: true, chores: {} }] }));
    fakeApi.on("POST /invites/abc123/accept", (_, s) => json(200, s.home));
    await page.setViewportSize({ width, height: 812 });
    await seedSession(page, { email: RESIDENT_EMAIL });
    await launchApp(page, baseURL!);
    await page.evaluate(() => {
      location.hash = "#invite=abc123";
    });
    await page.getByRole("dialog").getByRole("button", { name: "Sair do meu lar e entrar neste" }).click();

    const card = page.getByRole("group", { name: NAME });
    const name = (await card.getByText(NAME, { exact: true }).boundingBox())!;
    const control = (await card.getByRole("radiogroup").boundingBox())!;
    expect(control.y >= name.y + name.height).toBe(below);
    expect(control.x + control.width).toBeLessThanOrEqual(width - 16);
  });
}
