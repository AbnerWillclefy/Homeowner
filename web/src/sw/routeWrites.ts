// The install event with the Service Worker Static Routing API, which TypeScript does not type yet. Spelled out, not
// built on `ExtendableEvent`: the app's tsconfig also checks this folder, with no `webworker` lib.
export interface RoutingInstallEvent {
  waitUntil(promise: Promise<unknown>): void;
  addRoutes?: (rules: { condition: { requestMethod: string }; source: "network" }[]) => Promise<void>;
}

/**
 * Keeps the worker out of the way of writes. A `keepalive` request that passes through a worker's `fetch` listener is
 * dropped when the page reloads or navigates, so a held write sent on page hide never arrived (ADR 0029). The worker
 * handles neither method. A browser without static routing, or one that rejects the rules, installs as before.
 */
export function routeWritesToNetwork(event: RoutingInstallEvent): void {
  if (!event.addRoutes) return;
  const rules = ["POST", "DELETE"].map((requestMethod) => ({ condition: { requestMethod }, source: "network" as const }));
  event.waitUntil(event.addRoutes(rules).catch(() => undefined));
}
