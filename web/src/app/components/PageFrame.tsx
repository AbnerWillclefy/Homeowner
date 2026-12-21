import type { ReactNode } from "react";
import { Logo } from "../../shared/ui/Logo";
import { HealthBanner } from "./HealthBanner";

/**
 * The one centred column every screen sits in: the top of the page, the health banner, then the screen. The banner
 * can be turned off with `banner={false}`; only the Guard's retry screen does, because its own alert and Retry
 * already say the service cannot be reached. The top is
 * the logo alone, as the page's `h1`, unless the caller passes its own, or `null` for none, as the Shell does: each
 * screen then opens with its own page header, which holds the `h1`. There is exactly one `h1` per screen.
 * With no top the frame is a tab's: it adds no block padding, because `TabHeader` and `TabBody` set the page spacing once.
 */
export function PageFrame({
  children,
  className = "",
  top = (
    <h1 className="m-0">
      <Logo />
    </h1>
  ),
  banner = true,
}: {
  children: ReactNode;
  className?: string;
  top?: ReactNode | null;
  banner?: boolean;
}) {
  return (
    <main
      tabIndex={-1}
      className={`${top === null ? "tab-page" : "page"} w-full focus:outline-none ${className}`}
    >
      {top !== null && <div className="mb-6">{top}</div>}
      {banner && <HealthBanner />}
      {children}
    </main>
  );
}
