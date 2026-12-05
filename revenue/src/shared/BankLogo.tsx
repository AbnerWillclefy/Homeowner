// shortcut: the banks the artboards draw, brand hex not tokens; add a bank when a Resident's bank renders the fallback.
const WHITE = "#ffffff";
const BANKS: Record<string, { mark: string; bg: string; fg: string }> = {
  nubank: { mark: "Nu", bg: "#820ad1", fg: WHITE },
  itau: { mark: "Itaú", bg: "#ec7000", fg: WHITE },
  inter: { mark: "In", bg: "#ec7000", fg: WHITE },
  xp: { mark: "XP", bg: "#f4f6f5", fg: "#121715" },
  santander: { mark: "Sa", bg: "#1c3f94", fg: WHITE },
  tesouro: { mark: "TD", bg: "#1c3f94", fg: WHITE },
};

// Lower-case, accents stripped, first word: "Itaú Unibanco" and "Nubank Ultravioleta" match.
const keyOf = (name: string) => name.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/\s+/)[0] ?? "";

/** A bank's monogram on its brand colour, or its initial on a neutral tile when the bank is not one the artboards draw. Decorative: the row's title names the bank. */
export function BankLogo({ name }: { name: string }) {
  const bank = BANKS[keyOf(name)];
  return (
    <span
      aria-hidden
      className={`inline-flex size-8 shrink-0 items-center justify-center rounded-md text-xs font-semibold ${bank ? "" : "bg-surface-sunken text-text-muted"}`}
      style={bank && { backgroundColor: bank.bg, color: bank.fg }}
    >
      {bank?.mark ?? (name.trim().charAt(0).toUpperCase() || "?")}
    </span>
  );
}
