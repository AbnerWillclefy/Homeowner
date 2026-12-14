import { NavBadge, NavLink, type NavItem } from "./nav-link";

type Props = {
  /** The nav landmark's accessible name. Unique on the page. */
  label: string;
  /** Four destinations. */
  items: NavItem[];
  onNavigate?: (href: string) => void;
};

// The app positions the bar (fixed bars use z-(--z-sticky)). Padding is 8px top and sides, and 24px at the bottom or 16px plus the safe area, whichever is larger. env() is 0 unless the viewport meta has viewport-fit=cover.
export function BottomBar({ label, items, onNavigate }: Props) {
  return (
    <nav
      data-slot="bottom-bar"
      aria-label={label}
      className="border-t border-border bg-surface px-2 pt-2 pb-[max(var(--space-24),calc(var(--space-16)+env(safe-area-inset-bottom)))]"
    >
      <ul className="grid grid-flow-col auto-cols-fr">
        {items.map((item) => (
          <li key={item.href} className="min-w-0">
            <NavLink
              item={item}
              onNavigate={onNavigate}
              className="relative flex min-h-control-lg flex-col items-center justify-center gap-1 px-1"
            >
              <item.icon aria-hidden className="size-5" />
              {/* 11/16 weight 500 is the spec's bottom-bar label size, which has no token. */}
              <span className="max-w-full whitespace-nowrap text-[11px]/4 font-medium">{item.label}</span>
              <NavBadge badge={item.badge} className="absolute top-1 right-1/4 h-4 px-1" />
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
