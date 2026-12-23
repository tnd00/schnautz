/*
 * Namen kürzen (W98) und Namensfilter für offene Tische (2.16), ohne DOM. Die Funktion public.name_ok in Supabase
 * filtert genauso (supabase/migrations): klein schreiben, Unicode zerlegen und Akzente weg, Leetspeak auflösen, alles
 * außer a bis z wird Wortgrenze. Einzelne Buchstaben hintereinander („H u r e“) zählen als ein Wort. Gesperrt ist ein
 * Name, wenn eines seiner Wörter einen Stamm enthält. So bleibt „Anna Zimmer“ erlaubt, „Hïtler“ und „H3ilhitler“
 * nicht.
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

/**
 * W98: höchstens n Zeichen, nie ein halbes Emoji. slice zählt in UTF-16 und trennt ein Emoji an der Grenze, und
 * fremde Clients schicken Hälften auch mitten im Text. Postgres lehnt sie ab, ältere Apps die ganze Nachricht.
 */
export const cut = (s: string, n: number): string =>
  s
    .slice(0, n)
    .replace(/\p{Cs}/gu, '')
    .trim();

/** Anfangsbuchstabe für den Kreis, bei einem Emoji das ganze */
export const initial = (name: string): string => ([...name][0] ?? '').toUpperCase();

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

/**
 * Harmlose Wörter, in denen ein gesperrter Stamm steckt, in Normalform. Nur für den Chat: Bei Namen rechnet
 * public.name_ok in Supabase gleich, dort gibt es keine Ausnahmen (tests/unit/names-sql.test.ts).
 */
const FINE =
  /(?:an|ver|ent|lok|zug|reise|spiel|tabellen|geschafts)fuhrer|fuhrerschein|schinken|(?:kon|dis)kreten|ladebild|etwat|twatch|therapist|schlamperei|verschlampe/g;

/** Chat durch denselben Filter wie Namen (W28, W88), nur ohne die harmlosen Wörter. Der Rest rückt zusammen */
export const chatOk = (s: string): boolean => nameOk(nameWords(s).join(' ').replace(FINE, ''));

/** Gesperrt, wenn ein Wort einen Stamm enthält. extra für Tests und spätere Zusätze. */
export function nameOk(s: string, extra: readonly string[] = []): boolean {
  const stems = [...names.stems, ...extra];
  return !nameWords(s).some((w) => stems.some((x) => w.includes(x)));
}
