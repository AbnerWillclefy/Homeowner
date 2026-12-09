/** The `email` claim of an ID token, for "Conectado como". Display only: the API checks the token, this never decides access. */
export function emailOfToken(idToken: string): string | null {
  try {
    const payload = idToken.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const claims: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload), (c) => c.charCodeAt(0))));
    const email = (claims as { email?: unknown }).email;
    return typeof email === "string" ? email : null;
  } catch {
    return null;
  }
}
