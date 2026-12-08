/*
 * Namensfilter für offene Tische (2.16), ohne DOM. Die Normalform muss mit der SQL-Funktion in Supabase übereinstimmen:
 * klein schreiben, Akzente weg, Leetspeak auflösen, alles außer a bis z entfernen.
 */
import names from '../content/blocked-names.json' with { type: 'json' };

const MAP: Record<string, string> = {
  ä: 'a',
  ö: 'o',
  ü: 'u',
  ß: 'ss',
  é: 'e',
  è: 'e',
  ê: 'e',
  á: 'a',
  à: 'a',
  â: 'a',
  í: 'i',
  ì: 'i',
  ó: 'o',
  ò: 'o',
  ú: 'u',
  ù: 'u',
  č: 'c',
  ř: 'r',
  š: 's',
  ž: 'z',
  ý: 'y',
  ě: 'e',
  ů: 'u',
  0: 'o',
  1: 'i',
  3: 'e',
  4: 'a',
  5: 's',
  7: 't',
  '@': 'a',
  $: 's',
};

export const normalizeName = (s: string): string =>
  [...s.toLowerCase()]
    .map((c) => MAP[c] ?? c)
    .join('')
    .replace(/[^a-z]/g, '');

/** Gesperrt, wenn die Normalform einen Stamm enthält. extra für Tests und spätere Zusätze. */
export function nameOk(s: string, extra: readonly string[] = []): boolean {
  const n = normalizeName(s);
  return ![...names.stems, ...extra].some((x) => n.includes(x));
}
