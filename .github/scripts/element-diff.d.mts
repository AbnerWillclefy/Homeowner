// Types for element-diff.mjs, so the web app's Playwright code (TypeScript) uses the same functions as the scripts.
export interface Element {
  key: string;
  text: string;
  x: number;
  top: number;
  width: number;
  height: number;
  gap: number | null;
}
export interface ElementDiff {
  changed: { before: Element; after: Element }[];
  added: Element[];
  removed: Element[];
}
/** Runs in the page, so it is passed to `page.evaluate` and uses nothing outside itself. */
export function measureElements(): Element[];
export function diffElements(before: Element[], after: Element[]): ElementDiff;
