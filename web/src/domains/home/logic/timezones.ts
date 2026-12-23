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

/** Cities whose Portuguese name carries an accent the IANA id drops; `Intl` has no exemplar city names. shortcut: only this one, add rows as zones are reported. */
const ACCENTED_CITIES: Record<string, string> = { "America/Sao_Paulo": "São Paulo" };

/** The city of a zone id, as it reads in a sentence: the last segment, "America/Argentina/Buenos_Aires" -> "Buenos Aires". */
export const cityOfZone = (zone: string): string => ACCENTED_CITIES[zone] ?? (zone.split("/").pop() ?? zone).replaceAll("_", " ");
