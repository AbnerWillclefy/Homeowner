import { afterEach, expect, it, vi } from "vitest";
import { createCognito } from "../../../../../shared/auth/cognito";

const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
afterEach(() => fetchMock.mockReset());

// The app test configs both use eu-west-1 and testclientid, so only two instances with different values can tell the apps apart.
it("sends each instance's own region and client id", async () => {
  const first = createCognito({ region: "sa-east-1", clientId: "a" });
  const second = createCognito({ region: "us-east-1", clientId: "b" });
  fetchMock.mockImplementation(async () => Response.json({}));

  await first.resendCode("x@example.com");
  await second.resendCode("x@example.com");

  const posted = fetchMock.mock.calls.map(([url, init]) => [url, JSON.parse(String(init!.body)).ClientId]);
  expect(posted).toEqual([
    ["https://cognito-idp.sa-east-1.amazonaws.com/", "a"],
    ["https://cognito-idp.us-east-1.amazonaws.com/", "b"],
  ]);
});
