import { vi } from "vitest";

/** Stubs the global `fetch` the way cognito.test.ts does: tests answer by Cognito's target, never by mocking the module. */
export function stubCognito(answers: Record<string, { status?: number; type?: string } | undefined>) {
  const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
    const target = String((init!.headers as Record<string, string>)["X-Amz-Target"]).replace("AWSCognitoIdentityProviderService.", "");
    const answer = answers[target] ?? {};
    return new Response(JSON.stringify(answer.type ? { __type: answer.type, message: "raw Cognito text" } : {}), { status: answer.type ? 400 : (answer.status ?? 200) });
  });
  vi.stubGlobal("fetch", fetchMock);
  /** The bodies sent for one target, in order. */
  const sent = (target: string) =>
    fetchMock.mock.calls
      .filter(([, init]) => (init!.headers as Record<string, string>)["X-Amz-Target"] === `AWSCognitoIdentityProviderService.${target}`)
      .map(([, init]) => JSON.parse(String(init!.body)) as Record<string, unknown>);
  return { fetchMock, sent };
}
