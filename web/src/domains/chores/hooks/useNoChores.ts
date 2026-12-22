import { useQuery } from "@tanstack/react-query";
import { choresQuery } from "../api/queries";

/**
 * Whether the Home has no Chores, read only when `asked`, so a normal launch sends no read for it. Null while the
 * first read is out. A failed read answers no, so the screen stays as it was, also while it is read again.
 */
export function useNoChores(asked: boolean): boolean | null {
  const { data, isFetched } = useQuery({ ...choresQuery, enabled: asked });
  if (!asked) return false;
  if (data !== undefined) return data.length === 0;
  return isFetched ? false : null;
}
