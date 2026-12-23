import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../../testing";
import * as goals from "../goals/api";
import type { Savings } from "../goals/api";
import * as api from "./api";
import { browserRemindersDeps } from "./logic/browserDeps";
import type { ReminderAvailability } from "@homeowner/bedrock";
import type { RemindersDeps } from "./logic/reminders";
import { SettingsPage } from "./SettingsPage";

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  getMonthlyIncome: vi.fn(), getCredentialsSaved: vi.fn(), putIncome: vi.fn(), putCredentials: vi.fn(), deleteCredentials: vi.fn(), deleteFinanceData: vi.fn(),
}));
vi.mock("../goals/api", async (original) => ({ ...(await original<typeof import("../goals/api")>()), getSavings: vi.fn(), putContribution: vi.fn(), putReserve: vi.fn() }));
vi.mock("./logic/browserDeps", () => ({ browserRemindersDeps: vi.fn() }));
let availability: ReminderAvailability = { kind: "available" };
vi.mock("@homeowner/bedrock", async (original) => ({ ...(await original<typeof import("@homeowner/bedrock")>()), reminderAvailability: () => availability }));

// jsdom has no layout, so it cannot check contrast (Bedrock's tokens.test.ts does); the page is not a whole document, so no landmarks.
const AXE = { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } };
const ok = { kind: "ok" } as const;
const SAVINGS: Savings = {
  reserveTargetCents: 3000000, contributionBaseCents: 120000, reserveSharePercent: 50,
  reserve: { targetCents: 3000000, savedCents: 0, monthCents: null, expectedMonth: null }, goals: [], investments: [], unassignedCents: 0,
};

let subscription: { endpoint: string; unsubscribe: ReturnType<typeof vi.fn> } | null;
let permission: NotificationPermission;
let requestPermission: ReturnType<typeof vi.fn>;
let deps: RemindersDeps;
const deleteSubscription = vi.fn(async () => ok);

const width = (desktop: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: desktop, addEventListener() {}, removeEventListener() {} }));

beforeEach(() => {
  width(false);
  localStorage.clear();
  availability = { kind: "available" };
  vi.mocked(api.getMonthlyIncome).mockResolvedValue(null);
  vi.mocked(api.getCredentialsSaved).mockResolvedValue(false);
  vi.mocked(api.putIncome).mockResolvedValue(ok);
  vi.mocked(goals.getSavings).mockResolvedValue(SAVINGS);
  vi.mocked(goals.putContribution).mockResolvedValue(ok);
  vi.mocked(goals.putReserve).mockResolvedValue(ok);
  vi.mocked(api.deleteFinanceData).mockResolvedValue(ok);
  subscription = null;
  permission = "default";
  requestPermission = vi.fn(async () => "granted" as NotificationPermission);
  deleteSubscription.mockClear();
  const created = { endpoint: "https://push.example/new", options: { applicationServerKey: null }, toJSON: () => ({ endpoint: "https://push.example/new", keys: { p256dh: "p", auth: "a" } }), unsubscribe: vi.fn(async () => true) };
  deps = {
    getPermission: () => permission,
    requestPermission: requestPermission as RemindersDeps["requestPermission"],
    getRegistration: async () => ({
      pushManager: {
        getSubscription: async () => (subscription ? ({ ...subscription, options: { applicationServerKey: null }, toJSON: created.toJSON } as never) : null),
        subscribe: vi.fn(async () => {
          subscription = created;
          return created;
        }),
      },
    }),
    getVapidPublicKey: async () => ({ kind: "ok", key: "AQID" }),
    saveSubscription: vi.fn(async () => ok),
    deleteSubscription,
    userAgent: "UA",
  };
  vi.mocked(browserRemindersDeps).mockImplementation(() => deps);
});

const open = (options: Parameters<typeof renderApp>[1] = {}) =>
  renderApp(
    <Routes>
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="/more" element={<p>more screen</p>} />
      <Route path="/onboarding" element={<p>first run</p>} />
    </Routes>,
    { path: "/settings", locale: "en", ...options },
  );

describe("monthly income", () => {
  it("shows the saved income and sends a new one", async () => {
    vi.mocked(api.getMonthlyIncome).mockResolvedValue(500000);
    open();
    const field = await screen.findByLabelText("How much comes in each month");
    expect((field as HTMLInputElement).value).toBe("5,000.00");
    await userEvent.clear(field);
    await userEvent.type(field, "6000");
    await userEvent.click(screen.getAllByRole("button", { name: "Save" })[0]!);
    await waitFor(() => expect(api.putIncome).toHaveBeenCalledWith(600000));
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });

  it("refuses an empty field and zero without calling the API", async () => {
    open({ locale: "pt-BR" });
    const save = (await screen.findAllByRole("button", { name: "Salvar" }))[0]!;
    await userEvent.click(save);
    expect(await screen.findByText("Digite sua renda mensal, por exemplo 5.000,00.")).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Quanto entra por mês"), "0");
    await userEvent.click(save);
    expect(await screen.findByText("A renda mensal precisa ser maior que zero.")).toBeTruthy();
    expect(api.putIncome).not.toHaveBeenCalled();
  });

  it("keeps the typed amount when saving fails", async () => {
    vi.mocked(api.putIncome).mockResolvedValue({ kind: "error" } as never);
    open();
    const field = await screen.findByLabelText("How much comes in each month");
    await userEvent.type(field, "6000");
    await userEvent.click(screen.getAllByRole("button", { name: "Save" })[0]!);
    expect((await screen.findAllByText("We could not save. Try again in a moment.")).length).toBe(1);
    expect((screen.getByLabelText("How much comes in each month") as HTMLInputElement).value).toBe("6,000.00");
  });

  it("sends the income once for Enter pressed twice", async () => {
    vi.mocked(api.getMonthlyIncome).mockResolvedValue(500000);
    vi.mocked(api.putIncome).mockReturnValue(new Promise(() => {}));
    open();
    await userEvent.type(await screen.findByLabelText("How much comes in each month"), "{Enter}{Enter}");
    expect(api.putIncome).toHaveBeenCalledTimes(1);
  });

  it("clears the income", async () => {
    vi.mocked(api.getMonthlyIncome).mockResolvedValue(500000);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Clear" }));
    await waitFor(() => expect(api.putIncome).toHaveBeenCalledWith(null));
  });
});

describe("planning", () => {
  it("renders the cards in the artboard's order", async () => {
    open({ locale: "pt-BR" });
    await screen.findByLabelText("Quanto entra por mês");
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Planejamento", "Aparência", "Avisos", "Conexão com o Pluggy", "Apagar dados"]);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Configurações");
  });

  it("puts every direct child of the grid in a desktop span", async () => {
    open({ locale: "pt-BR" });
    await screen.findByLabelText("Quanto entra por mês");
    const cells = Array.from(screen.getByTestId("settings-grid").children);
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) expect(cell.className).toMatch(/desktop:col-span-\d+/);
  });

  it("saves the contribution and the reserve target through the Goals writes", async () => {
    open();
    const contribution = await screen.findByLabelText("How much to save each month");
    await userEvent.clear(contribution);
    await userEvent.type(contribution, "1500");
    await userEvent.click(screen.getAllByRole("button", { name: "Save" })[1]!);
    await waitFor(() => expect(goals.putContribution).toHaveBeenCalledWith({ baseCents: 150000, reserveSharePercent: 50 }));
    const target = screen.getByLabelText("Emergency reserve target");
    await userEvent.clear(target);
    await userEvent.type(target, "40000");
    await userEvent.click(screen.getAllByRole("button", { name: "Save" })[2]!);
    await waitFor(() => expect(goals.putReserve).toHaveBeenCalledWith(4000000));
  });

  it("asks for the contribution first, then saves it with the default share", async () => {
    vi.mocked(goals.getSavings).mockResolvedValue({ ...SAVINGS, contributionBaseCents: null, reserveSharePercent: null });
    open();
    await userEvent.click(await screen.findByRole("radio", { name: "70%" }));
    expect(await screen.findByText("Set the monthly contribution first.")).toBeTruthy();
    expect(goals.putContribution).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("How much to save each month"), "1500");
    await userEvent.click(screen.getAllByRole("button", { name: "Save" })[1]!);
    await waitFor(() => expect(goals.putContribution).toHaveBeenCalledWith({ baseCents: 150000, reserveSharePercent: 50 }));
  });

  it("saves a preset share, and Other takes 0 and 100 but not 101", async () => {
    open();
    await userEvent.click(await screen.findByRole("radio", { name: "70%" }));
    await waitFor(() => expect(goals.putContribution).toHaveBeenCalledWith({ baseCents: 120000, reserveSharePercent: 70 }));
    await userEvent.click(screen.getByRole("radio", { name: "Other" }));
    const field = screen.getByRole("textbox", { name: "Share for the reserve (%)" });
    const save = () => screen.getAllByRole("button", { name: "Save" }).at(-1)!;
    for (const [text, called] of [["101", false], ["0", true], ["100", true]] as const) {
      vi.mocked(goals.putContribution).mockClear();
      await userEvent.clear(field);
      await userEvent.type(field, text);
      await userEvent.click(save());
      if (called) await waitFor(() => expect(goals.putContribution).toHaveBeenCalledWith({ baseCents: 120000, reserveSharePercent: Number(text) }));
      else {
        expect(await screen.findByText("Use a whole number from 0 to 100.")).toBeTruthy();
        expect(goals.putContribution).not.toHaveBeenCalled();
      }
    }
  });

  it("keeps the typed value and says so when the contribution fails", async () => {
    vi.mocked(goals.putContribution).mockResolvedValue({ kind: "error" } as never);
    open();
    const field = await screen.findByLabelText("How much to save each month");
    await userEvent.clear(field);
    await userEvent.type(field, "1500");
    await userEvent.click(screen.getAllByRole("button", { name: "Save" })[1]!);
    expect(await screen.findByText("We could not save. Try again in a moment.")).toBeTruthy();
    expect((screen.getByLabelText("How much to save each month") as HTMLInputElement).value).toBe("1,500.00");
  });
});

describe("back button", () => {
  it("is a link to Mais on the phone and goes there", async () => {
    open();
    const back = await screen.findByRole("link", { name: "Back" });
    expect(back.getAttribute("href")).toBe("/more");
    await userEvent.click(back);
    expect(await screen.findByText("more screen")).toBeTruthy();
  });

  it("is not there on desktop", async () => {
    width(true);
    open();
    await screen.findByLabelText("How much comes in each month");
    expect(screen.queryByRole("link", { name: "Back" })).toBeNull();
  });
});

describe("delete my data", () => {
  it("lists what goes, deletes after the confirmation and goes to onboarding", async () => {
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Delete everything" }));
    expect(screen.getByText(/Transactions, Sources, Bills to pay, Goals, Investments, balances, value history/)).toBeTruthy();
    expect(api.deleteFinanceData).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete my data" }));
    expect(await screen.findByText("first run")).toBeTruthy();
    expect(api.deleteFinanceData).toHaveBeenCalledOnce();
  });

  it("returns focus to the opener when Cancel is pressed", async () => {
    open();
    const opener = await screen.findByRole("button", { name: "Delete everything" });
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(api.deleteFinanceData).not.toHaveBeenCalled();
  });

  it("says so when it fails and stays here", async () => {
    vi.mocked(api.deleteFinanceData).mockResolvedValue({ kind: "error" });
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Delete everything" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete my data" }));
    expect(await screen.findByText("We could not delete. Nothing was removed; try again.")).toBeTruthy();
  });
});

describe("credentials", () => {
  it("asks for them when none are saved, and saves", async () => {
    vi.mocked(api.putCredentials).mockResolvedValue(ok);
    open();
    await userEvent.type(await screen.findByLabelText("Client ID"), "id");
    await userEvent.type(screen.getByLabelText("Client Secret"), "secret");
    await userEvent.click(screen.getByRole("button", { name: "Save credentials" }));
    await waitFor(() => expect(api.putCredentials).toHaveBeenCalledWith("id", "secret"));
  });

  it("says so when reading them fails, not that none are saved", async () => {
    vi.mocked(api.getCredentialsSaved).mockRejectedValue(new Error("503"));
    open();
    expect(await screen.findByText("Could not read your credentials. Reload the page.")).toBeTruthy();
    expect(screen.queryByText(/None saved/)).toBeNull();
  });

  it("shows saved credentials without any part of the Client ID, and Replace opens the form", async () => {
    vi.mocked(api.getCredentialsSaved).mockResolvedValue(true);
    width(true);
    open();
    expect(await screen.findByText("Credentials saved")).toBeTruthy();
    expect(screen.queryByLabelText("Client ID")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Replace" }));
    expect(await screen.findByLabelText("Client ID")).toBeTruthy();
  });

  it("says when Pluggy refuses them", async () => {
    vi.mocked(api.putCredentials).mockResolvedValue({ kind: "rejected" });
    open();
    await userEvent.type(await screen.findByLabelText("Client ID"), "id");
    await userEvent.type(screen.getByLabelText("Client Secret"), "secret");
    await userEvent.click(screen.getByRole("button", { name: "Save credentials" }));
    expect(await screen.findByText("Pluggy refused these credentials. Check them and try again.")).toBeTruthy();
  });

  it("shows a refusal inside the open sheet when replacing", async () => {
    vi.mocked(api.getCredentialsSaved).mockResolvedValue(true);
    vi.mocked(api.putCredentials).mockResolvedValue({ kind: "rejected" });
    width(true);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Replace" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Client ID"), "id");
    await userEvent.type(within(dialog).getByLabelText("Client Secret"), "secret");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save credentials" }));
    expect(await within(screen.getByRole("dialog")).findByText("Pluggy refused these credentials. Check them and try again.")).toBeTruthy();
  });

  it("names the phone button for both things it opens", async () => {
    vi.mocked(api.getCredentialsSaved).mockResolvedValue(true);
    open({ locale: "pt-BR" });
    await userEvent.click(await screen.findByRole("button", { name: "Trocar ou remover as credenciais" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Remover" })).toBeTruthy();
  });

  it("on desktop shows only Replace, and Remove lives in the sheet it opens", async () => {
    vi.mocked(api.getCredentialsSaved).mockResolvedValue(true);
    vi.mocked(api.deleteCredentials).mockResolvedValue(ok);
    width(true);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Replace" }));
    expect(screen.queryByRole("button", { name: "Replace or remove the credentials" })).toBeNull();
    const dialog = await screen.findByRole("dialog");
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(1);
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    expect(api.deleteCredentials).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Remove credentials" }));
    await waitFor(() => expect(api.deleteCredentials).toHaveBeenCalledOnce());
  });

  it("has no Remove outside the sheet on desktop", async () => {
    vi.mocked(api.getCredentialsSaved).mockResolvedValue(true);
    width(true);
    open();
    await screen.findByRole("button", { name: "Replace" });
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("on the phone shows the menu button and no Replace", async () => {
    vi.mocked(api.getCredentialsSaved).mockResolvedValue(true);
    open();
    await screen.findByRole("button", { name: "Replace or remove the credentials" });
    expect(screen.queryByRole("button", { name: "Replace" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("keeps the sheet open and shows a failed removal inside it", async () => {
    vi.mocked(api.getCredentialsSaved).mockResolvedValue(true);
    vi.mocked(api.deleteCredentials).mockResolvedValue({ kind: "error" } as never);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Replace or remove the credentials" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove credentials" }));
    expect(await within(await screen.findByRole("dialog")).findByText("We could not do that now. Try again in a moment.")).toBeTruthy();
    expect(screen.getAllByText("We could not do that now. Try again in a moment.")).toHaveLength(1);
  });

  it("clears the typed Client Secret from the page once saved", async () => {
    vi.mocked(api.putCredentials).mockResolvedValue(ok);
    open();
    const secret = await screen.findByLabelText("Client Secret");
    expect((secret as HTMLInputElement).type).toBe("password");
    await userEvent.type(await screen.findByLabelText("Client ID"), "id");
    await userEvent.type(secret, "s3cr3t-value");
    expect((secret as HTMLInputElement).value).toBe("s3cr3t-value");
    await userEvent.click(screen.getByRole("button", { name: "Save credentials" }));
    await waitFor(() => expect(api.putCredentials).toHaveBeenCalledWith("id", "s3cr3t-value"));
    await waitFor(() => expect((secret as HTMLInputElement).value).toBe(""));
    expect(Array.from(document.querySelectorAll("input")).some((i) => i.value.includes("s3cr3t-value"))).toBe(false);
    expect(document.body.textContent).not.toContain("s3cr3t-value");
  });

  it("closes the phone sheet after removing, leaving no stray Cancel", async () => {
    vi.mocked(api.getCredentialsSaved).mockResolvedValueOnce(true).mockResolvedValue(false);
    vi.mocked(api.deleteCredentials).mockResolvedValue(ok);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Replace or remove the credentials" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove credentials" }));
    expect(await screen.findByLabelText("Client ID")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });
});

describe("notifications", () => {
  it("is off by default and does not ask for permission on its own", async () => {
    open();
    const toggle = await screen.findByRole("switch", { name: "Bill reminders" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(requestPermission).not.toHaveBeenCalled();
    expect(screen.getByText(/Homeowner will stop sending them/)).toBeTruthy();
    expect(screen.getAllByRole("switch")).toHaveLength(1);
  });

  it("asks only when turned on, then registers; turning it off unsubscribes and deletes", async () => {
    open();
    const toggle = await screen.findByRole("switch", { name: "Bill reminders" });
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"));
    expect(requestPermission).toHaveBeenCalledOnce();
    expect(deps.saveSubscription).toHaveBeenCalledOnce();
    permission = "granted";
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("false"));
    expect(deleteSubscription).toHaveBeenCalledWith("https://push.example/new");
  });

  it("shows the switch on when this device is already registered", async () => {
    permission = "granted";
    subscription = { endpoint: "https://push.example/old", unsubscribe: vi.fn(async () => true) };
    open();
    const toggle = await screen.findByRole("switch", { name: "Bill reminders" });
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"));
  });

  it("explains calmly, in pt-BR, how to allow a blocked browser", async () => {
    permission = "denied";
    open({ locale: "pt-BR" });
    await userEvent.click(await screen.findByRole("switch", { name: "Lembretes de contas" }));
    expect(await screen.findByText(/As notificações estão bloqueadas para o Revenue\. Para ativar, permita Notificações/)).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Lembretes de contas" }).getAttribute("aria-checked")).toBe("false");
  });

  it("says notifications are unavailable on a 503", async () => {
    deps.getVapidPublicKey = async () => ({ kind: "not-configured" });
    open();
    await userEvent.click(await screen.findByRole("switch", { name: "Bill reminders" }));
    expect(await screen.findByText("Notifications are unavailable right now. Try again later.")).toBeTruthy();
  });

  it("shows the install steps on an iPhone that has not installed the app", async () => {
    availability = { kind: "needs-install" };
    open({ locale: "pt-BR" });
    expect(await screen.findByText(/as notificações só funcionam com o Revenue na Tela de Início/)).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

describe("accessibility", () => {
  it.each([["pt-BR"], ["en"]] as const)("has no violations in %s, in both themes", async (locale) => {
    for (const theme of ["light", "dark"] as const) {
      vi.mocked(api.getMonthlyIncome).mockResolvedValue(500000);
      vi.mocked(api.getCredentialsSaved).mockResolvedValue(true);
      const { container, unmount } = open({ locale, theme });
      await screen.findByRole("switch");
      await screen.findByDisplayValue(/5[.,]000,00|5,000\.00/);
      expect((await axe.run(container, AXE)).violations).toEqual([]);
      unmount();
    }
  });
});

describe("Bedrock lists", () => {
  it.each([[false, 1], [true, 0]])("draws the saved credentials' row as one Bedrock List on a phone, none on desktop (desktop %s)", async (desktop, count) => {
    vi.mocked(api.getCredentialsSaved).mockResolvedValue(true);
    width(desktop);
    open();
    await screen.findByText("Credentials saved");
    expect(document.querySelectorAll("[data-slot=\"list\"]").length).toBe(count);
  });
});
