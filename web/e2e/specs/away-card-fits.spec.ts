import { test, expect } from "../fixtures";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { launchApp } from "../pages/launch";

// The Away card's two buttons stay inside the card on narrow phones (#1460): side by side where their labels fit,
// stacked where they do not, and the page never scrolls sideways.

const PERIODS = {
  upcoming: { startsOn: "2100-01-10", endsOn: "2100-01-20" },
  current: { startsOn: "2000-01-10", endsOn: "2100-01-20" },
};

const LOCALES = [
  { locale: "pt-BR", me: "Eu", away: "Ausência", upcoming: ["Mudar as datas", "Remover ausência"], current: ["Mudar o fim", "Encerrar ausência"] },
  { locale: "en-US", me: "Me", away: "Away", upcoming: ["Change dates", "Remove away"], current: ["Change the end", "End away"] },
] as const;

for (const l of LOCALES) {
  for (const period of ["upcoming", "current"] as const) {
    const state = signedInResident();
    state.profile.away = PERIODS[period];

    test.describe(`${l.locale}, away ${period}`, () => {
      test.use({ locale: l.locale, fakeState: state });

      for (const width of [320, 360, 390]) {
        test(`at ${width}px both actions sit inside the card`, async ({ page, baseURL, fakeApi }) => {
          await page.setViewportSize({ width, height: 844 });
          fakeApi.use(signedInHandlers);
          await seedSession(page, { email: RESIDENT_EMAIL });
          await launchApp(page, baseURL!);
          await page.getByRole("navigation").getByRole("link", { name: l.me, exact: true }).click();
          const card = page.getByRole("region", { name: l.away, exact: true });
          await expect(card.getByRole("button")).toHaveText([...l[period]]);

          const { inside, buttons, scrollWidth } = await card.evaluate((el) => {
            const box = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return {
              inside: {
                left: box.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth),
                right: box.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth),
              },
              buttons: [...el.querySelectorAll("button")].map((button) => {
                const rect = button.getBoundingClientRect();
                const text = document.createRange();
                text.selectNodeContents(button);
                const pad = getComputedStyle(button);
                const natural =
                  text.getBoundingClientRect().width +
                  ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce((sum, side) => sum + parseFloat(pad[side as "paddingLeft"]), 0);
                return { left: rect.left, right: rect.right, top: rect.top, natural, cut: button.scrollWidth > button.clientWidth };
              }),
              scrollWidth: document.documentElement.scrollWidth,
            };
          });

          expect(buttons).toHaveLength(2);
          for (const button of buttons) {
            expect(button.left).toBeGreaterThanOrEqual(inside.left - 0.5);
            expect(button.right).toBeLessThanOrEqual(inside.right + 0.5);
            expect(button.cut).toBe(false);
          }
          const [main, quiet] = buttons;
          const fit = main.natural + quiet.natural + 8 <= inside.right - inside.left;
          expect(main.top === quiet.top, "side by side only where both fit").toBe(fit);
          // Me.dc.html draws them side by side at 390px.
          if (width === 390) expect(fit).toBe(true);
          // Side by side, the main action takes the spare width, as Me.dc.html draws it.
          if (fit) expect(quiet.right - quiet.left - quiet.natural).toBeLessThan(1);
          // Stacked, each takes the card's width.
          if (!fit) for (const button of buttons) expect(button.right - button.left).toBeCloseTo(inside.right - inside.left, 0);
          expect(scrollWidth).toBeLessThanOrEqual(width);
          await card.screenshot({ path: test.info().outputPath(`away-${l.locale}-${period}-${width}.png`) });
        });
      }
    });
  }
}
