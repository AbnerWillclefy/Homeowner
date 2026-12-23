import { authedRequest } from "../../domains/auth/api/client";
import type { BootSections } from "../logic/boot";

/**
 * `GET /boot`: the launch reads in one answer, `{ sections: { "<path>": { status, body } } }`. Null when the
 * boot failed in any way (no session, not 200, offline, a body of another shape); every read then goes to its own
 * endpoint. For a User on the finance allowlist the server adds Revenue's sections; no read here asks for them.
 */
export async function getBoot(): Promise<BootSections | null> {
  try {
    const result = await authedRequest({ url: "/boot" });
    if (result.kind !== "response" || result.response.status !== 200) return null;
    return parseBoot(result.response.data);
  } catch {
    return null;
  }
}

function parseBoot(data: unknown): BootSections | null {
  const raw = typeof data === "object" && data !== null ? (data as { sections?: unknown }).sections : null;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const sections: BootSections = {};
  for (const [key, section] of Object.entries(raw)) {
    const { status, body } = (section ?? {}) as { status?: unknown; body?: unknown };
    if (typeof status !== "number" || !Number.isInteger(status)) return null;
    sections[key] = { status, body };
  }
  return sections;
}
