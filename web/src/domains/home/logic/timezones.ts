import { normalizeText } from "../../chores/logic/filter";

// shortcut: a fixed list, as `Intl` has no country data. Update it if IANA adds a Brazilian zone.
const BRAZIL_ZONES = [
  "America/Sao_Paulo",
  "America/Araguaina",
  "America/Bahia",
  "America/Belem",
  "America/Boa_Vista",
  "America/Campo_Grande",
  "America/Cuiaba",
  "America/Eirunepe",
  "America/Fortaleza",
  "America/Maceio",
  "America/Manaus",
  "America/Noronha",
  "America/Porto_Velho",
  "America/Recife",
  "America/Rio_Branco",
  "America/Santarem",
];

/**
 * The zones to choose from: the Home's current zone, the device's zone and Brazil's zones first, then the rest of the
 * browser's list. The current zone is there even when the browser does not list it (for example an older alias), so
 * the select can always show what is saved.
 */
export function timezoneOptions(supported: readonly string[], current?: string, device?: string): string[] {
  const listed = [device, ...BRAZIL_ZONES].filter((zone): zone is string => !!zone && supported.includes(zone));
  return [...new Set([...(current ? [current] : []), ...listed, ...supported])];
}

/** A new Home starts in the browser's own zone when listed, else the first one. Empty when there are none. */
export function defaultTimezone(supported: readonly string[], browserZone: string | undefined): string {
  if (browserZone && supported.includes(browserZone)) return browserZone;
  return supported[0] ?? "";
}

/** Brazil's cities whose name the IANA id cuts or strips of its accent; `Intl` has no city names. shortcut: Brazil only, add rows as zones are reported. */
const CITY_NAMES: Record<string, string> = {
  "America/Sao_Paulo": "São Paulo",
  "America/Araguaina": "Araguaína",
  "America/Belem": "Belém",
  "America/Cuiaba": "Cuiabá",
  "America/Eirunepe": "Eirunepé",
  "America/Maceio": "Maceió",
  "America/Noronha": "Fernando de Noronha",
  "America/Santarem": "Santarém",
};

/** The city of a zone id, as it reads in a sentence: the last segment, "America/Argentina/Buenos_Aires" -> "Buenos Aires". */
export const cityOfZone = (zone: string): string => CITY_NAMES[zone] ?? (zone.split("/").pop() ?? zone).replaceAll("_", " ");

/** "São Paulo (GMT-3)": the city and its offset now, or at `at`. Only the city when the browser does not know the zone. */
export function zoneLabel(zone: string, locale: string, at?: Date): string {
  try {
    const parts = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: "shortOffset" }).formatToParts(at);
    // Engines write zero as "GMT" or "GMT+0".
    return `${cityOfZone(zone)} (${parts.find((part) => part.type === "timeZoneName")!.value.replace(/\+0$/, "")})`;
  } catch {
    return cityOfZone(zone);
  }
}

/** The zones whose label or id holds the search text, any case and any accent: "belem", "america", "gmt-3". */
export function searchZones(zones: readonly { value: string; label: string }[], query: string) {
  const needle = normalizeText(query.trim());
  return zones.filter(({ value, label }) => normalizeText(`${label} ${value.replaceAll("_", " ")}`).includes(needle));
}
