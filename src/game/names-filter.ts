/*
 * Namensfilter für offene Tische (2.16), ohne DOM. Die Funktion public.name_ok in Supabase rechnet genauso
 * (supabase/migrations): klein schreiben, Unicode zerlegen und Akzente weg, Leetspeak auflösen, alles außer a bis z
 * wird Wortgrenze. Einzelne Buchstaben hintereinander („H u r e“) zählen als ein Wort. Gesperrt ist ein Name, wenn
 * eines seiner Wörter einen Stamm enthält. So bleibt „Anna Zimmer“ erlaubt, „Hïtler“ und „H3ilhitler“ nicht.
 */
import names from '../content/blocked-names.json' with { type: 'json' };

const MAP: Record<string, string> = {
  ı: 'i',
  ł: 'l',
  ø: 'o',
  đ: 'd',
  0: 'o',
  1: 'i',
  3: 'e',
  4: 'a',
  5: 's',
  7: 't',
  '@': 'a',
  $: 's',
};

/** Wörter der Normalform, einzelne Buchstaben hintereinander zusammengezogen */
export function nameWords(s: string): string[] {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[ıłøđ013457@$]/g, (c) => MAP[c])
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .replace(/\b([a-z]) (?=[a-z]\b)/g, '$1')
    .split(' ')
    .filter(Boolean);
}

/** Normalform am Stück, etwa für Tests */
export const normalizeName = (s: string): string => nameWords(s).join('');

/** Gesperrt, wenn ein Wort einen Stamm enthält. extra für Tests und spätere Zusätze. */
export function nameOk(s: string, extra: readonly string[] = []): boolean {
  const stems = [...names.stems, ...extra];
  return !nameWords(s).some((w) => stems.some((x) => w.includes(x)));
}
