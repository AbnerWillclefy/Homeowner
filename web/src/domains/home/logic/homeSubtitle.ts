/** The zone's city for the Home's subtitle: its last segment, with underscores as spaces ("Sao Paulo"; `Intl` has no exemplar city names). */
export function zoneCity(timezone: string): string {
  return (timezone.split("/").at(-1) ?? timezone).replaceAll("_", " ");
}
