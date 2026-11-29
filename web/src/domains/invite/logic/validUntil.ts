/** "Vale até": the Invite's last instant as a date in the Home's zone ("2 de dezembro"), not the device's. */
export function formatValidUntil(expiresAt: string, locale: string, timeZone: string): string {
  const at = Date.parse(expiresAt);
  if (Number.isNaN(at)) return expiresAt;
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone }).format(at);
}
