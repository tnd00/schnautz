/*
 * W38 Kosmetik: Katalog (src/content/cosmetics.json, gleiche Kennungen wie docs/kosmetik-katalog.json der App), Prüfen
 * der Aktion `cosm` und was andere davon sehen. Kennungen haben die Form `<art>.<name>`. Am Platz stehen einzelne
 * Teile als Name, Listen als Stellen im Katalog, deshalb neue Einträge nur hinten anhängen und nie umstellen
 * (tests/unit/cosmetics.test.ts hält die Reihenfolge fest).
 */
import CATALOG from '../content/cosmetics.json' with { type: 'json' };
import { PHRASE_FREE } from '../content/texts/quick';
import { TOSS_ITEMS } from './constants';
import type { Cosm, LogEntry, Player, TossItem } from './types';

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
const CAT = CATALOG as Record<CosmArt, { standard: string[]; items: { id: string; r: Rarity }[] }>;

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
 * Unbekanntes fällt still weg. Ohne ein einziges Teil und ohne vis bleibt nichts am Platz (undefined).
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
    if (at.length) out[art] = at.map((i) => i.toString(36)).join('');
  }
  // vis (Premium) zählt auch ohne ein einziges Teil: daran hängen Tischdesign und Sonderregeln an offenen Tischen (W62)
  if (vis === true) out.vis = true;
  return Object.keys(out).length ? out : undefined;
}

/**
 * W38: Ausrüstung in kurzer Form aus Speicher oder Ansicht prüfen (migrate, Gast): einzelne Teile nur mit Namen aus
 * dem Katalog, Listen nur aus Stellen der Art (jede einmal), Fremdes fällt weg. Bleibt nichts (auch kein vis), verschwindet `cosm`.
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
      if (at.length) out[art] = at.join('');
    }
  }
  if (o?.vis === true) out.vis = true;
  if (!Object.keys(out).length) {
    delete p.cosm;
    return;
  }
  p.cosm = out;
}

/**
 * Was ein Platz in der Ansicht von `pid` trägt (an Ort und Stelle, nur auf der Kopie in viewFor): die eigene
 * Ausrüstung ganz, fremde nur mit `vis`: am Tisch ohne die Listen der Menüs, in der Lobby nur den Avatar (dort braucht
 * der volle Abend den Platz).
 */
export function cosmView(p: Player, pid: string, lobby: boolean): void {
  if (!p.cosm || p.id === pid) return;
  if (!p.cosm.vis) {
    delete p.cosm;
    return;
  }
  // Lobby: nur der Avatar, denn der Kreis am Platz ist genau seine Stelle (Entscheidung web-main 10.12.2026)
  if (lobby) {
    const avatar = p.cosm.avatar;
    if (avatar) p.cosm = { avatar };
    else delete p.cosm;
    return;
  }
  for (const art of LIST) delete p.cosm[art];
}

/**
 * Was das eigene Menü einer Art zeigt: die eigene Liste in ihrer Reihenfolge, soweit es die Teile schon gibt
 * (`built`). Kam keine oder bleibt nichts übrig, alles Gebaute (Standard).
 */
export function menuOf<T extends string>(c: Cosm | undefined, art: CosmListArt, built: readonly T[]): readonly T[] {
  // Nie werfen, auch wenn die Ansicht etwas Krummes trägt: dann gilt der Standard
  const raw: unknown = c && typeof c === 'object' ? c[art] : undefined;
  const mine = [...(typeof raw === 'string' ? raw : '')]
    .map((ch) => nameAt(art, parseInt(ch, 36)))
    .filter((x): x is T => (built as readonly (string | undefined)[]).includes(x));
  return mine.length ? mine : built;
}

/** Kennung eines Teils einer Liste aus seinem Namen (`wurf` und `tomato` gibt `wurf.tomato`) */
const idOf = (art: CosmListArt, name: string): string => `${art}.${name}`;

/** Gehört das Teil zum Standard der Art? Den hat jeder Platz, auch KIs und Plätze ohne App */
export const isStd = (art: CosmListArt, name: string): boolean => CAT[art].standard.includes(idOf(art, name));

/**
 * Auf der Webseite frei (Entscheidung des Users 10.12.2026): die sechs bisherigen Standard-Wurfdinge, von jedem Platz,
 * auch wenn der Katalog sie für die App zu Kosmetik macht. Der Gastgeber nimmt sie immer an, andere sehen sie immer,
 * KIs werfen sie zurück. Die Menüs der App folgen dem Katalog (isStd, myMenu in src/ui/toss.ts).
 */
export const TOSS_FREE: readonly string[] = TOSS_ITEMS;
/** Standard oder auf der Webseite frei: darf jeder schicken, sehen alle so, wie es ist */
const freeOf = (art: CosmListArt, name: string): boolean =>
  isStd(art, name) || (art === 'wurf' && TOSS_FREE.includes(name)) || (art === 'phrase' && PHRASE_FREE.includes(name));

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
 * Was andere statt eines Teils sehen, wenn der Absender kein `vis` hat: das passende Standardteil. Positives bleibt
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
  },
  emote: { '🥳': '👏', '😎': '🔥', '🫠': '😭', '🤯': '🙈', '🦄': '🤡', feuerwerk: '👏' },
  klang: { tusch: 'horn', kuhglocke: 'horn', trommelwirbel: 'roll', trompete: 'horn', buh: 'sad', chor: 'ooh' },
  // Phrasen reisen als Text im Chat, ein Ersatz ist nie nötig
  phrase: {},
};

/** Das Standardteil zu einem Teil (Standard bleibt, wie er ist) */
export function stdOf(art: CosmListArt, name: string): string {
  if (freeOf(art, name)) return name;
  return COSM_STD[art][name] ?? CAT[art].standard[0].slice(art.length + 1);
}

/**
 * W38 (Konzept): Würfe, Emotes und Klänge aus dem Katalog sieht und hört man nur, wenn der Absender `vis` hat, sonst
 * das passende Standardteil. Der Absender sieht immer sein eigenes Teil. Läuft in viewFor auf der Kopie des Verlaufs
 * (an Ort und Stelle), so verlässt ein fremdes Teil ohne `vis` den Gastgeber nie, und auch die KI antwortet auf das,
 * was ein Mensch an ihrem Platz sähe.
 */
export function cosmLogView(log: LogEntry[], players: readonly Player[], pid: string): void {
  const vis = (id: string | undefined): boolean => !!players.find((p) => p.id === id)?.cosm?.vis;
  for (const e of log) {
    if (e.p === pid) continue;
    if (e.k === 'toss' && !freeOf('wurf', e.item) && !vis(e.p)) e.item = stdOf('wurf', e.item) as TossItem;
    else if (e.k === 'emote' && !freeOf('emote', e.e) && !vis(e.p)) e.e = stdOf('emote', e.e);
    else if (e.k === 'sound' && !freeOf('klang', e.s) && !vis(e.p)) e.s = stdOf('klang', e.s);
  }
}
