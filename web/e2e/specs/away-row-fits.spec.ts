import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// Me's Ausência row keeps its whole caption, dates included, at 390px (#1490), and the page never scrolls sideways.

const PERIODS = {
  upcoming: { startsOn: "2100-01-10", endsOn: "2100-01-20" },
  current: { startsOn: "2000-01-10", endsOn: "2100-01-20" },
};

const LOCALES = [
  { locale: "pt-BR", me: "Eu", away: "Ausência", caption: { upcoming: "De 10/01 até 20/01", current: "Você está ausente até 20/01" } },
  { locale: "en-US", me: "Me", away: "Away", caption: { upcoming: "From 01/10 to 01/20", current: "You are away until 01/20" } },
] as const;

for (const l of LOCALES) {
  for (const period of ["upcoming", "current"] as const) {
    const state = signedInResident();
    state.profile.away = PERIODS[period];

    test.describe(`${l.locale}, away ${period}`, () => {
      test.use({ locale: l.locale, fakeState: state });

      for (const width of [320, 360, 390]) {
        test(`at ${width}px the page does not scroll sideways, and at 390px the caption is whole`, async ({ page, baseURL, fakeApi }) => {
          await page.setViewportSize({ width, height: 844 });
          fakeApi.use(signedInHandlers);
          await seedSession(page, { email: RESIDENT_EMAIL });
          await launchApp(page, baseURL!);
          await page.getByRole("navigation").getByRole("link", { name: l.me, exact: true }).click();
          const row = page.getByRole("button", { name: new RegExp(`^${l.away}\\b`) });
          await expect(row).toContainText(l.caption[period]);

          const { scrollWidth, cut } = await row.evaluate((el) => ({
            scrollWidth: document.documentElement.scrollWidth,
            // The caption wraps or fits; an ellipsis would hide the end of a date.
            cut: [...el.querySelectorAll("*")].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflow !== "visible").length,
          }));
          expect(scrollWidth).toBeLessThanOrEqual(width);
          // Bedrock's Row truncates a caption on one line, so only 390px (the artboards' width) must show it whole.
          if (width === 390) expect(cut, "no ellipsis hides a date").toBe(0);
          await row.screenshot({ path: test.info().outputPath(`away-${l.locale}-${period}-${width}.png`) });
        });
      }
    });
  }
}
