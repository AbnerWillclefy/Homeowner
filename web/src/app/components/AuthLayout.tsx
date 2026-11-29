import { Outlet } from "react-router";
import { PageFrame } from "./PageFrame";

/**
 * The signed-out screens: full screen, no nav, one centred column (the design's `hm-auth`): top-aligned, 16px at
 * the sides, 24px between blocks, and the foot pushed to the bottom by the screen's own `mt-auto`. Each screen
 * draws its own top, the brand mark or a back link, and its own `h1`: the screen's question. `min-h-dvh` (not a
 * fixed height) lets the page scroll at the largest text size and with the soft keyboard open. There is no
 * language or appearance control here: the language comes from the device (or what was stored) and the theme from
 * what was stored, else dark; Me › Aparência e idioma changes both after sign-in.
 */
export function AuthLayout() {
  return (
    <PageFrame top={null} className="flex min-h-dvh flex-col">
      <div className="flex flex-1 flex-col gap-6 pt-4 pb-8">
        <Outlet />
      </div>
    </PageFrame>
  );
}
