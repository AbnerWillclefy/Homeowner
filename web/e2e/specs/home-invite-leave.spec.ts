import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { json } from "../mocks/api";
import { signedInHandlers } from "../mocks/handlers/signedIn";
import { RESIDENT_EMAIL, signedInResident } from "../mocks/sampleHome";
import { seedSession } from "../mocks/session";
import { visit } from "../pages/launch";

// What this covers, in both locales: the Afazeres row of the Lar list (its count, and the link to Chores); the Invite
// Sheet (an Invite made when it opens, "Vale até" and "Usos", the link in a read-only field, the same Invite when it
// is opened again, a new one from "Criar um link novo" that names the old token, says the old link no longer works and
// goes back to its first label when the Sheet closes, and the share button that says the link was copied or shared, with
// no Toast over it); and the Leave Dialog (its
// text names the one other Resident, a failure shows inside it and it stays open for another try). The Invite Sheet also
// says when the Residents list failed, with a Retry that reads it again, and keeps saying it is creating while it loads.

const LOCALES = [
  {
    locale: "pt-BR",
    chores: "Afazeres",
    count: (n: number) => `${n} afazeres`,
    invite: "Convidar um morador",
    validUntil: "Vale até",
    until: "22 de janeiro",
    uses: "Usos",
    usesValue: "1 pessoa",
    link: "Link do convite",
    share: "Compartilhar link do convite",
    copied: "Link copiado",
    copiedStatus: "O link do convite foi copiado. Cole em uma mensagem para enviar.",
    shared: "Link compartilhado",
    sharedStatus: "Seu convite está pronto e foi passado ao app que você escolheu.",
    shareFailed: "Não foi possível compartilhar nem copiar o link do convite. Tente de novo.",
    renew: "Criar um link novo",
    noInvite: "Algo deu errado e nenhum convite foi criado. Tente de novo em instantes.",
    creating: "Criando o link do convite...",
    retry: "Tentar novamente",
    renewed: "Novo link criado. O anterior não vale mais.",
    leave: "Sair deste lar",
    leaveConfirm: "Sair do lar",
    cancel: "Cancelar",
    named: "Para voltar, Bruna Souza precisa te convidar de novo.",
    last: "Você é o último morador deste lar. Ao sair, o lar, os afazeres e o histórico são apagados de vez.",
    failed: "Algo deu errado e você ainda não saiu. Tente novamente em instantes.",
  },
  {
    locale: "en-US",
    chores: "Chores",
    count: (n: number) => `${n} Chores`,
    invite: "Invite a Resident",
    validUntil: "Valid until",
    until: "January 22",
    uses: "Uses",
    usesValue: "1 person",
    link: "Invite link",
    share: "Share an Invite link",
    copied: "Link copied",
    copiedStatus: "Your Invite link is copied. Paste it into a message to send it.",
    shared: "Link shared",
    sharedStatus: "Your Invite is ready and was handed to the app you chose.",
    shareFailed: "The Invite link could not be shared or copied. Try again.",
    renew: "Create a new link",
    noInvite: "Something went wrong and no Invite was made. Try again in a moment.",
    creating: "Creating the Invite link...",
    retry: "Try again",
    renewed: "New link created. The old one no longer works.",
    leave: "Leave this Home",
    leaveConfirm: "Leave Home",
    cancel: "Cancel",
    named: "To come back, Bruna Souza has to invite you again.",
    last: "You are the last Resident. Leaving deletes this Home, its Chores and its history for good.",
    failed: "Something went wrong and you have not left. Try again in a moment.",
  },
] as const;

const posts = (requests: { method: string; path: string }[]) => requests.filter((r) => r.method === "POST" && r.path === "/home/invites").length;
/** Replaces the browser's share sheet and clipboard; `share: false` is a browser with no share sheet. */
const stubSharing = (page: Page, { share }: { share: boolean }) =>
  page.addInitScript((hasShare) => {
    Object.defineProperty(navigator, "share", { configurable: true, value: hasShare ? async () => {} : undefined });
    const w = window as unknown as { refuseCopy?: boolean; copies: number };
    w.copies = 0;
    const clipboard = {
      writeText: async () => {
        w.copies++;
        // Long enough to see the button between two copies.
        await new Promise((resolve) => setTimeout(resolve, 500));
        if (w.refuseCopy) throw new Error("refused");
      },
    };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: clipboard });
  }, share);
const open = async (page: Page, name: string) => {
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  return page.getByRole("dialog").or(page.getByRole("alertdialog"));
};

for (const l of LOCALES) {
  test.describe(l.locale, () => {
    test.use({ locale: l.locale, viewport: { width: 390, height: 844 }, fakeState: signedInResident() });

    test.beforeEach(async ({ page, fakeApi }) => {
      fakeApi.use(signedInHandlers);
      await seedSession(page, { email: RESIDENT_EMAIL });
    });

    test("the Afazeres row says how many Chores there are and opens Chores", async ({ page, fakeApi }) => {
      await visit(page, "/home");
      const row = page.getByRole("link", { name: new RegExp(`^${l.chores}`) }).filter({ hasText: l.count(fakeApi.state.chores.length) });
      await expect(row).toBeVisible();
      await row.click();
      await expect(page).toHaveURL((url) => url.pathname === "/chores");
    });

    test("the Invite Sheet makes an Invite when it opens and shows when it ends, who can use it and the link", async ({ page, fakeApi }) => {
      await visit(page, "/home");
      expect(posts(fakeApi.requests)).toBe(0);
      const sheet = await open(page, l.invite);
      await expect(sheet.getByText(l.validUntil, { exact: true })).toBeVisible();
      await expect(sheet.getByText(l.until, { exact: true })).toBeVisible();
      await expect(sheet.getByText(l.uses, { exact: true })).toBeVisible();
      await expect(sheet.getByText(l.usesValue, { exact: true })).toBeVisible();
      const field = sheet.getByRole("textbox", { name: l.link });
      await expect(field).toHaveValue(/\/#invite=k7Q2-1$/);
      await expect(field).toHaveJSProperty("readOnly", true);
      expect(posts(fakeApi.requests)).toBe(1);
    });

    test("opening it again reuses the Invite, and the new-link button replaces it", async ({ page, fakeApi }) => {
      await visit(page, "/home");
      let sheet = await open(page, l.invite);
      await expect(sheet.getByRole("textbox", { name: l.link })).toHaveValue(/k7Q2-1$/);
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);

      sheet = await open(page, l.invite);
      await expect(sheet.getByRole("textbox", { name: l.link })).toHaveValue(/k7Q2-1$/);
      expect(posts(fakeApi.requests)).toBe(1);

      await sheet.getByRole("button", { name: l.renew }).click();
      await expect(sheet.getByRole("textbox", { name: l.link })).toHaveValue(/k7Q2-2$/);
      expect(posts(fakeApi.requests)).toBe(2);
    });

    test("renewing says the old link no longer works, sends the old token, and the label resets when the Sheet closes", async ({ page, fakeApi }) => {
      await visit(page, "/home");
      let sheet = await open(page, l.invite);
      await expect(sheet.getByRole("textbox", { name: l.link })).toHaveValue(/k7Q2-1$/);
      const renew = sheet.getByRole("button", { name: l.renew });
      await renew.click();

      await expect(sheet.getByRole("textbox", { name: l.link })).toHaveValue(/k7Q2-2$/);
      await expect(sheet.getByRole("button", { name: l.renewed })).toBeVisible();
      await expect(sheet.getByRole("status")).toHaveText(l.renewed);
      const posted = fakeApi.requests.filter((r) => r.method === "POST" && r.path === "/home/invites");
      expect(posted).toHaveLength(2);
      expect(posted[1]!.body).toEqual({ replaces: "k7Q2-1" });

      await page.keyboard.press("Escape");
      sheet = await open(page, l.invite);
      await expect(sheet.getByRole("button", { name: l.renew })).toBeVisible();
      await expect(sheet.getByRole("button", { name: l.renewed })).toHaveCount(0);
    });

    for (const viewport of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      test(`at ${viewport.width}px a copy is said by the share button, with no Toast over the Sheet`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await stubSharing(page, { share: false });
        await visit(page, "/home");
        let sheet = await open(page, l.invite);
        await sheet.getByRole("button", { name: l.share, exact: true }).click();
        const copied = sheet.getByRole("button", { name: l.copied, exact: true });
        await expect(copied).toBeInViewport({ ratio: 1 });
        await expect(sheet.getByRole("status")).toHaveText(l.copiedStatus);
        await expect(page.locator('[data-slot="toast"]')).toHaveCount(0);
        // Still live: a second tap copies again, and the message goes and comes back, so it is announced again.
        await copied.click();
        await expect(sheet.getByRole("status")).toHaveText("");
        await expect(sheet.getByRole("status")).toHaveText(l.copiedStatus);
        await expect(copied).toBeEnabled();
        expect(await page.evaluate(() => (window as unknown as { copies: number }).copies)).toBe(2);

        await sheet.getByRole("button", { name: l.renew, exact: true }).click();
        await expect(sheet.getByRole("button", { name: l.share, exact: true })).toBeVisible();
        await expect(sheet.getByRole("status")).toHaveText(l.renewed);

        // Sharing the new link does not announce the renewal a second time.
        await sheet.getByRole("button", { name: l.share, exact: true }).click();
        await expect(sheet.getByRole("status")).toHaveText("");
        await expect(copied).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(sheet).toHaveCount(0);
        sheet = await open(page, l.invite);
        await expect(sheet.getByRole("button", { name: l.share, exact: true })).toBeVisible();
      });
    }

    test("the phone's share sheet is said by the share button too, and a cancel or a failure later takes that back", async ({ page }) => {
      await stubSharing(page, { share: true });
      await visit(page, "/home");
      const sheet = await open(page, l.invite);
      await sheet.getByRole("button", { name: l.share, exact: true }).click();
      await expect(sheet.getByRole("button", { name: l.shared, exact: true })).toBeVisible();
      await expect(sheet.getByRole("status")).toHaveText(l.sharedStatus);
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0);

      // Closing the phone's share sheet says nothing.
      await page.evaluate(() =>
        Object.defineProperty(navigator, "share", { configurable: true, value: () => Promise.reject(new DOMException("", "AbortError")) }),
      );
      await sheet.getByRole("button", { name: l.shared, exact: true }).click();
      await expect(sheet.getByRole("button", { name: l.share, exact: true })).toBeEnabled();
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0);

      await page.evaluate(() => {
        (window as unknown as { refuseCopy: boolean }).refuseCopy = true;
        Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
      });
      await sheet.getByRole("button", { name: l.share, exact: true }).click();
      await expect(page.locator('[data-slot="toast"]')).toContainText(l.shareFailed);
      await expect(sheet.getByRole("button", { name: l.share, exact: true })).toBeVisible();
    });

    test("a failed Residents list shows an alert with Retry in the Sheet, and makes no Invite until a Retry reads it", async ({ page, fakeApi }) => {
      // Once for the launch read, so the tap on the Sheet's Retry gets the real list.
      fakeApi.override("GET /home/residents", json(500, { error: "internal error" }), { once: true });
      await visit(page, "/home");
      const sheet = await open(page, l.invite);
      await expect(sheet.getByRole("alert")).toContainText(l.noInvite);
      await expect(sheet.getByText(l.creating)).toHaveCount(0);
      await expect(sheet.getByRole("button", { name: l.share, exact: true })).toBeDisabled();
      await expect(sheet.getByRole("button", { name: l.renew, exact: true })).toBeDisabled();
      expect(posts(fakeApi.requests)).toBe(0);

      await sheet.getByRole("button", { name: l.retry }).click();
      await expect(sheet.getByRole("textbox", { name: l.link })).toHaveValue(/k7Q2-1$/);
      await expect(sheet.getByRole("alert")).toHaveCount(0);
      expect(posts(fakeApi.requests)).toBe(1);
    });

    test("a Retry that fails again brings the alert back in the Sheet", async ({ page, fakeApi }) => {
      fakeApi.override("GET /home/residents", json(500, { error: "internal error" }));
      await visit(page, "/home");
      const sheet = await open(page, l.invite);
      const reads = () => fakeApi.requests.filter((r) => r.method === "GET" && r.path === "/home/residents").length;
      await expect(sheet.getByRole("alert")).toBeVisible();
      const before = reads();

      await sheet.getByRole("button", { name: l.retry }).click();
      await expect.poll(reads).toBe(before + 1);
      await expect(sheet.getByRole("alert")).toContainText(l.noInvite);
      await expect(sheet.getByText(l.creating)).toHaveCount(0);
      expect(posts(fakeApi.requests)).toBe(0);
    });

    test("while the Residents list is held the Sheet says it is creating, with no alert", async ({ page, fakeApi }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(/\/home\/residents$/, async (route) => {
        await held;
        await route.fallback();
      });
      await visit(page, "/home");
      const sheet = await open(page, l.invite);
      await expect(sheet.getByText(l.creating)).toBeVisible();
      await expect(sheet.getByRole("alert")).toHaveCount(0);
      expect(posts(fakeApi.requests)).toBe(0);

      release();
      await expect(sheet.getByRole("textbox", { name: l.link })).toHaveValue(/k7Q2-1$/);
    });

    test("Leave names the one other Resident, and a failure shows inside the Dialog, which stays open", async ({ page, fakeApi }) => {
      fakeApi.on("DELETE /home/residents/me", () => json(500, { error: "internal error" }));
      await visit(page, "/home");
      const dialog = await open(page, l.leave);
      await expect(dialog.getByText(l.named)).toBeVisible();
      await expect(dialog.getByText(l.last)).toHaveCount(0);
      await expect(dialog.getByRole("button", { name: l.cancel })).toBeFocused();

      await dialog.getByRole("button", { name: l.leaveConfirm }).click();
      await expect(dialog.getByRole("alert")).toHaveText(l.failed);
      await expect(dialog).toBeVisible();
      expect(fakeApi.requests.filter((r) => r.method === "DELETE" && r.path === "/home/residents/me")).toHaveLength(1);

      await dialog.getByRole("button", { name: l.cancel }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole("button", { name: new RegExp(`^${l.leave}`) })).toBeFocused();
    });

    test("the last Resident is warned that the Home goes too, and nobody is named", async ({ page, fakeApi }) => {
      fakeApi.state.residents = [fakeApi.state.residents![0]!];
      await visit(page, "/home");
      const dialog = await open(page, l.leave);
      await expect(dialog.getByText(l.last)).toBeVisible();
      await expect(dialog.getByText(l.named)).toHaveCount(0);
    });
  });
}
