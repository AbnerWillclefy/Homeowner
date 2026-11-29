/** The greeting's message for the hour it is in the Home's zone: 05:00 to 11:59 morning, 12:00 to 17:59 afternoon, the rest evening. */
export function greetingKey(now: Date, timeZone: string) {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now));
  if (hour >= 5 && hour < 12) return "today.greeting.morning" as const;
  if (hour >= 12 && hour < 18) return "today.greeting.afternoon" as const;
  return "today.greeting.evening" as const;
}
