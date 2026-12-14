import { Lock } from "lucide-react";

/** The small reassurance under a primary button (the artboards' `en-trust`). */
export function EntryTrust({ children }: { children: string }) {
  return (
    <p className="caption m-0 flex items-center justify-center gap-1 text-text-muted">
      <Lock aria-hidden="true" size={12} className="shrink-0" />
      {children}
    </p>
  );
}
