/*
 * Namen kürzen (W98) und Namensfilter für offene Tische (2.16), ohne DOM. Die Funktion public.name_ok in Supabase
 * filtert genauso (supabase/migrations): klein schreiben, Unicode zerlegen und Akzente weg, Leetspeak auflösen, alles
 * außer a bis z wird Wortgrenze. Einzelne Buchstaben hintereinander („H u r e“) zählen als ein Wort. So bleibt „Anna
 * Zimmer“ erlaubt, „Hïtler“ und „H3ilhitler“ nicht. Die Liste kommt aus dem Swift-Repo (supabase/web/namen): `stems`
 * gelten auch mitten im Wort, `words` nur als ganze Wörter, `raw` für andere Schriften so, wie es dasteht.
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

/** Lesarten, die alle sauber sein müssen: ! und | mitten im Wort auch als i („n!gger“), Zahl am Wortrand weg („Nazi1“) */
const forms = (s: string): string[] =>
  [s, s.replace(/(\S)[!|](?=\S)/g, '$1i')].flatMap((q) => [
    q,
    q.replace(/(?<![\p{L}\p{N}_])\d+|\d+(?![\p{L}\p{N}_])/gu, ''),
  ]);

/**
 * Was man beim Lesen sieht: Unsichtbare Zeichen mitten im Wort fallen weg („Hit\u200bler“), alle, die Unicode so führt,
 * auch Variantenwähler. Dreht eins die Schrift um, ist der Text gesperrt (null). Wie public.name_ok
 */
const seen = (s: string): string | null =>
  /[\u202a-\u202e\u2066-\u2069]/.test(s) ? null : s.replace(/\p{Default_Ignorable_Code_Point}/gu, '');

const rawOk = (s: string): boolean => {
  const t = s.toLowerCase().normalize('NFC');
  return !names.raw.some((x) => t.includes(x));
};

/**
 * Chat durch denselben Filter wie Namen (W28, W88), nur ohne die harmlosen Wörter. Der Rest rückt zusammen. Das
 * tschechische „hůře“ (schlechter) sieht ohne Akzente aus wie „Hure“ und fällt deshalb vorher heraus, ebenso „kyš“ (husch)
 * und „špic“ (Spitz)
 */
export function chatOk(text: string): boolean {
  const t = seen(text)
    ?.normalize('NFC')
    .replace(/hůře|kyš|špic/gi, ' ');
  return t !== undefined && rawOk(t) && forms(t).every((q) => nameOk(nameWords(q).join(' ').replace(FINE, '')));
}

/**
 * Gesperrt nach der Liste, auch mit gedehnten Buchstaben („fuuuck“): drei und mehr gleiche zählen als einer und als
 * zwei. extra für Tests und spätere Zusätze
 */
export function nameOk(name: string, extra: readonly string[] = []): boolean {
  const s = seen(name);
  if (s === null) return false;
  const stems = [...names.stems, ...extra];
  const bad = (t: string): boolean =>
    stems.some((x) => t.includes(x)) || names.words.some((x) => ` ${t} `.includes(` ${x} `));
  return (
    rawOk(s) &&
    forms(s).every((q) => {
      const t = nameWords(q).join(' ');
      return ![t, t.replace(/(.)\1{2,}/g, '$1'), t.replace(/(.)\1{2,}/g, '$1$1')].some(bad);
    })
  );
}
