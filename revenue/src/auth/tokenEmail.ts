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

/** Up to two initials from an email's local part, for the avatar beside it: "ana.silva@x" is "AS", "ana@x" is "AN". */
export function initialsOfEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  const parts = local.split(/[._+-]+/).filter(Boolean);
  return (parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : (parts[0] ?? "").slice(0, 2)).toUpperCase();
}
