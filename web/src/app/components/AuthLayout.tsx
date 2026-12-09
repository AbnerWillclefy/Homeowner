import { Outlet } from "react-router";
import { HealthBanner } from "./HealthBanner";

/**
 * The signed-out screens: full screen, no nav. The route frame only: each screen draws the whole page itself on
 * Bedrock's `EntryLayout` (hero block, then the form, in two columns on desktop), so there is no padding or gap
 * here that would double the layout's own, and the page is no `PageFrame` column. Each screen has its own `h1`,
 * which the layout focuses on every step. The language comes from the device (or what was stored) and the theme from
 * what was stored, else the system (dark when it states none); sign-in and sign-up fold both controls under "Configurações" (`EntrySettings`), and
 * Me › Aparência e idioma changes them after sign-in.
 */
export function AuthLayout() {
  return (
    <main tabIndex={-1} className="w-full focus:outline-none">
      <div className="px-4 empty:hidden">
        <HealthBanner />
      </div>
      <Outlet />
    </main>
  );
}
