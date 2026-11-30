/**
 * The day an Invite stops working, as "2 de dezembro" / "December 2": the day in the device's time zone, because a
 * signed-out visitor has no Home to take a zone from. `timeZone` is for tests; the screen leaves it out.
 */
export function inviteExpiryDay(expiresAt: string, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone }).format(new Date(expiresAt));
}
