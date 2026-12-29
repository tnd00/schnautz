/*
 * W38 Kosmetik: Katalog (src/content/cosmetics.json, gleiche Kennungen wie docs/kosmetik-katalog.json der App), Prüfen
 * der Aktion `cosm` und was andere davon sehen. Kennungen haben die Form `<art>.<name>`. Am Platz stehen einzelne
 * Teile als Name, Listen als Stellen im Katalog, deshalb neue Einträge nur hinten anhängen und nie umstellen
 * (tests/unit/cosmetics.test.ts hält die Reihenfolge fest).
 */
import CATALOG from '../content/cosmetics.json' with { type: 'json' };
import { PHRASE_ID } from './chat-ids';
import { TOSS_ITEMS } from './constants';
import type { Cosm, Player } from './types';

export const COSM_ARTS = ['design', 'karten', 'wuerfel', 'wurf', 'emote', 'klang', 'avatar', 'phrase'] as const;
export type CosmArt = (typeof COSM_ARTS)[number];
/** Arten mit einem Teil, die übrigen sind Listen für die eigenen Menüs */
const ONE = ['design', 'karten', 'wuerfel', 'avatar'] as const;
// shortcut: Listen kodieren je Katalogstelle ein Zeichen zur Basis 36, eine Art hat also höchstens 36 Teile (phrase hat
// genau 36). Wächst eine darüber, die Kodierung erweitern (cosmetics.test.ts schlägt dann an)
const LIST = ['wurf', 'emote', 'klang', 'phrase'] as const;
export type CosmListArt = (typeof LIST)[number];

/** Seltenheit eines Teils wie im Katalog der App (`r`), der Standard zählt als gewöhnlich */
export type Rarity = 'gewoehnlich' | 'selten' | 'episch' | 'legendaer';
/** `gewoehnlich` (KW3): steht in standard an seiner Stelle, ist in der App aber nicht mehr frei */
const CAT = CATALOG as Record<
  CosmArt,
  { standard: string[]; gewoehnlich?: string[]; items: { id: string; r: Rarity }[] }
>;

/** Alle Kennungen einer Art, Standard zuerst. Die Stelle ist die Kennung in den Listen am Platz */
export const cosmIds = (art: CosmArt): string[] => [...CAT[art].standard, ...CAT[art].items.map((x) => x.id)];

/** Seltenheit einer Kennung (`wuerfel.eis`), Unbekanntes und Standard sind gewöhnlich */
export const rarityOf = (id: string): Rarity => {
  const art = id.split('.')[0] as CosmArt;
  return (COSM_ARTS.includes(art) && CAT[art].items.find((x) => x.id === id)?.r) || 'gewoehnlich';
};

const nameAt = (art: CosmArt, i: number): string | undefined => cosmIds(art)[i]?.slice(art.length + 1);

/**
 * Aus dem Netz: nur bekannte Kennungen der Art, jede einmal, Listen also höchstens so lang wie der Katalog der Art.
 * Unbekanntes fällt still weg. Eine Liste, auch eine leere, bleibt als '' stehen (W75: bewusst nichts im Menü), nur eine
 * fehlende Art heißt Standard. Ohne ein einziges Teil und ohne vis bleibt nichts am Platz (undefined).
 */
export function cosmOf(c: unknown, vis: unknown): Cosm | undefined {
  if (!c || typeof c !== 'object') return undefined;
  const o = c as Record<string, unknown>;
  const out: Cosm = {};
  for (const art of ONE) {
    const i = cosmIds(art).indexOf(o[art] as string);
    if (i >= 0) out[art] = nameAt(art, i);
  }
  for (const art of LIST) {
    const raw = o[art];
    if (!Array.isArray(raw)) continue;
    const ids = cosmIds(art);
    const at = [...new Set(raw.map((x) => ids.indexOf(x as string)))].filter((i) => i >= 0);
    // Unbekanntes heißt leer und nie Standard (a0, 14.12.2026)
    out[art] = at.map((i) => i.toString(36)).join('');
  }
  // vis (Premium) zählt auch ohne ein einziges Teil: daran hängen Tischdesign und Sonderregeln an offenen Tischen (W62)
  if (vis === true) out.vis = true;
  // W69: das Abzeichen zählt ohne vis, nicht fälschungssicher (Entscheidung a0)
  if (o.badge === true) out.badge = true;
  return Object.keys(out).length ? out : undefined;
}

/**
 * W38: Ausrüstung in kurzer Form aus Speicher oder Ansicht prüfen (migrate, Gast): einzelne Teile nur mit Namen aus
 * dem Katalog, Listen nur aus Stellen der Art (jede einmal, leer bleibt leer, W75), Fremdes fällt weg. Bleibt nichts (auch kein vis), verschwindet `cosm`.
 */
export function cosmFix(p: Player): void {
  if (!('cosm' in p)) return;
  const o = p.cosm as unknown as Record<string, unknown> | null;
  const out: Cosm = {};
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    for (const art of ONE) {
      const n = o[art];
      if (typeof n === 'string' && cosmIds(art).includes(`${art}.${n}`)) out[art] = n;
    }
    for (const art of LIST) {
      const s = o[art];
      if (typeof s !== 'string') continue;
      const max = cosmIds(art).length;
      const at = [...new Set(s)].filter((ch) => /^[0-9a-z]$/.test(ch) && parseInt(ch, 36) < max);
      out[art] = at.join('');
    }
  }
  if (o?.vis === true) out.vis = true;
  if (o?.badge === true) out.badge = true;
  if (!Object.keys(out).length) {
    delete p.cosm;
    return;
  }
  p.cosm = out;
}

/**
 * Was ein Platz in der Ansicht von `pid` trägt (an Ort und Stelle, nur auf der Kopie in viewFor). W59 (Entscheidung
 * des Users 14.12.2026): Die eigene Ausrüstung ganz, fremde sehen alle ohne `vis`, am Tisch ohne die Listen der Menüs,
 * in der Lobby nur den Avatar (dort braucht der volle Abend den Platz). Das Design geht nur vom Gastgeber mit `vis`
 * weiter (Premium „Tischdesign teilen“), `vis` selbst sieht niemand sonst.
 */
export function cosmView(p: Player, pid: string, lobby: boolean, host: string): void {
  const c = p.cosm;
  if (!c || p.id === pid) return;
  // Geteilt wird nur das Tischdesign des Gastgebers mit Premium (W59), wer Premium hat, sieht sonst niemand
  const share = c.vis && p.id === host;
  for (const k of Object.keys(c) as (keyof Cosm)[])
    // Lobby: nur Avatar und Abzeichen (W69), der Kreis am Platz ist die Stelle des Avatars (Entscheidung web-main 10.12.2026)
    if (
      lobby
        ? k !== 'avatar' && k !== 'badge'
        : k === 'vis' || (k === 'design' && !share) || LIST.includes(k as CosmListArt)
    )
      delete c[k];
  if (!Object.keys(c).length) delete p.cosm;
}

/**
 * Was das eigene Menü einer Art zeigt: die eigene Liste in ihrer Reihenfolge, soweit es die Teile schon gibt
 * (`built`), auch leer (W75). Nur ohne Liste alles Gebaute (Standard).
 */
export function menuOf<T extends string>(c: Cosm | undefined, art: CosmListArt, built: readonly T[]): readonly T[] {
  // Nie werfen, auch wenn die Ansicht etwas Krummes trägt: dann gilt der Standard
  const raw: unknown = c && typeof c === 'object' ? c[art] : undefined;
  const mine = [...(typeof raw === 'string' ? raw : '')]
    .map((ch) => nameAt(art, parseInt(ch, 36)))
    .filter((x): x is T => (built as readonly (string | undefined)[]).includes(x));
  return typeof raw === 'string' ? mine : built;
}

/** Kennung eines Teils einer Liste aus seinem Namen (`wurf` und `tomato` gibt `wurf.tomato`) */
const idOf = (art: CosmListArt, name: string): string => `${art}.${name}`;

/** In der App frei (Standard des Katalogs ohne `gewoehnlich`, KW3). Den hat jeder Platz, auch KIs */
export const isStd = (art: CosmListArt, name: string): boolean =>
  CAT[art].standard.includes(idOf(art, name)) && !CAT[art].gewoehnlich?.includes(idOf(art, name));

/**
 * Auf der Webseite frei (Entscheidung des Users 10.12.2026): die sechs bisherigen Standard-Wurfdinge, von jedem Platz,
 * auch wenn der Katalog sie für die App zu Kosmetik macht. Der Gastgeber nimmt sie immer an, andere sehen sie immer,
 * KIs werfen sie zurück. Die Menüs der App folgen dem Katalog (isStd, myMenu in src/ui/toss.ts).
 */
export const TOSS_FREE: readonly string[] = TOSS_ITEMS;
/**
 * W63: die zwölf Kurzsprüche von 2.16 (Namen der Phrasen). Auf der Webseite frei wie die freien Würfe, in der App gilt
 * der Katalog. Die Texte stehen in src/content/texts/quick.ts (nachgeladen)
 */
export const PHRASE_FREE: readonly string[] = [
  'hallo',
  'gutgespielt',
  'glueck',
  'nawarte',
  'knapp',
  'autsch',
  'respekt',
  'hae',
  'schneller',
  'nichtsgesehen',
  'revanche',
  'tschuess',
];
/** Gibt es diese Phrase (Name ohne `phrase.`)? Frei oder im Katalog */
export const isPhrase = (name: string): boolean =>
  PHRASE_ID.test(name) && (PHRASE_FREE.includes(name) || cosmIds('phrase').includes(`phrase.${name}`));

/**
 * Farbe eines Kurzspruchs am Tisch (Blase und Verlauf): die Seltenheit aus dem Katalog, auch gewöhnlich. Neutral
 * (undefined) bleiben nur die freien der Webseite (PHRASE_FREE), Unbekanntes und Chat ohne Kurzspruch (Wahl des Users)
 */
export const phraseTier = (ph: string | undefined): Rarity | undefined =>
  ph && !PHRASE_FREE.includes(ph) && isPhrase(ph) ? rarityOf(`phrase.${ph}`) : undefined;

/**
 * Standard oder auf der Webseite frei: darf jeder schicken, sehen alle so, wie es ist. Was KW3 in der App gewöhnlich
 * macht, bleibt hier frei wie TOSS_FREE (Entscheidung a0 14.12.2026), nur die Menüs der App folgen dem Katalog
 */
export const freeOf = (art: CosmListArt, name: string): boolean =>
  CAT[art].standard.includes(idOf(art, name)) ||
  (art === 'wurf' && TOSS_FREE.includes(name)) ||
  (art === 'phrase' && PHRASE_FREE.includes(name));

/**
 * Darf dieser Platz das Teil schicken (Host in act)? Standard immer, Kosmetik nur aus der eigenen Liste der Art.
 * KIs haben keine Ausrüstung und schicken deshalb nur den Standard.
 */
export function ownsCosm(p: Player, art: CosmListArt, name: string): boolean {
  if (freeOf(art, name)) return true;
  const i = cosmIds(art).indexOf(idOf(art, name));
  const raw: unknown = p.cosm && typeof p.cosm === 'object' ? p.cosm[art] : undefined;
  return i >= 0 && typeof raw === 'string' && raw.includes(i.toString(36));
}

/**
 * Das passende Standardteil zu einem Teil (KI-Antworten, Klang bis die Aufnahme geladen ist). Positives bleibt
 * positiv (Pokal wird Krone, Konfetti ein Herz), Spott bleibt Spott. Fehlt ein Eintrag, gilt das erste Standardteil.
 */
export const COSM_STD: Readonly<Record<CosmListArt, Readonly<Record<string, string>>>> = {
  wurf: {
    gummihuhn: 'tomato',
    konfetti: 'heart',
    wasserbombe: 'tomato',
    torte: 'egg',
    schneeball: 'egg',
    pokal: 'crown',
    melone: 'tomato',
    sternschnuppe: 'crown',
    kuerbis: 'tomato',
    bombe: 'tomato',
    eselsmuetze: 'tomato',
    becher: 'tomato',
    wolle: 'tomato',
    koffer: 'tomato',
  },
  emote: {
    '🥳': '👏',
    '😎': '🔥',
    '🫠': '😭',
    '🤯': '🙈',
    '🦄': '🤡',
    feuerwerk: '👏',
    '😱': '😭',
    '👻': '🙈',
    '🍿': '😂',
    '😈': '🔥',
    '🐐': '👏',
    '🫢': '🙈',
    asse: '🔥',
    joker: '🤡',
  },
  klang: {
    tusch: 'horn',
    kuhglocke: 'horn',
    trommelwirbel: 'horn',
    trompete: 'horn',
    buh: 'sad',
    chor: 'ooh',
    gong: 'horn',
  },
  // Phrasen reisen als Text im Chat, ein Ersatz ist nie nötig
  phrase: {},
};

/** Das Standardteil zu einem Teil (Standard bleibt, wie er ist) */
export function stdOf(art: CosmListArt, name: string): string {
  if (freeOf(art, name)) return name;
  // Nur eigene Einträge: ein geerbter Name (constructor, __proto__) gäbe sonst eine Funktion statt eines Namens zurück
  return (
    (Object.hasOwn(COSM_STD[art], name) ? COSM_STD[art][name] : undefined) ?? CAT[art].standard[0].slice(art.length + 1)
  );
}
