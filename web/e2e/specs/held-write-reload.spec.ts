import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
// The plain test, not ../fixtures: page.route would answer in the server's place, and does not see a request that outlives its page.
import { expect, test } from "@playwright/test";

// What this covers: a write sent as the page goes reaches the server with the app's real worker in control (ADR 0029).

test.use({ serviceWorkers: "allow" });

/** Long enough for the page to be gone before the browser may send the write itself. */
const PREFLIGHT_MS = 150;

let server: Server;
let api: string;
const received: string[] = [];

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const preflight = request.method === "OPTIONS";
    if (!preflight) received.push(`${request.method} ${request.url}`);
    setTimeout(
      () => {
        response.writeHead(preflight ? 204 : 200, {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "authorization",
          "access-control-allow-methods": "POST, DELETE",
        });
        response.end();
      },
      preflight ? PREFLIGHT_MS : 0,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(() => {
  server.closeAllConnections();
  server.close();
});

for (const method of ["POST", "DELETE"]) {
  test(`a keepalive ${method} sent on page hide reaches the server after a reload`, async ({ page }, info) => {
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    // Without the worker in control this test proves nothing.
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? "")).toMatch(/\/sw\.js$/);

    // Leave a settled page: one still loading often gets the request out even without the fix.
    await page.waitForLoadState("networkidle");
    const path = `/${method}-${info.repeatEachIndex}-${info.retry}`;
    await page.evaluate(
      ({ url, method }) =>
        addEventListener("pagehide", () => void fetch(url, { method, keepalive: true, headers: { Authorization: "Bearer e2e" } })),
      { url: api + path, method },
    );
    await page.reload();

    await expect.poll(() => received).toContain(`${method} ${path}`);
  });
}
