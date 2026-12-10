/*
 * W38 Kosmetik: Katalog (src/content/cosmetics.json, gleiche Kennungen wie docs/kosmetik-katalog.json der App), Prüfen
 * der Aktion `cosm` und was andere davon sehen. Kennungen haben die Form `<art>.<name>`. Am Platz stehen einzelne
 * Teile als Name, Listen als Stellen im Katalog, deshalb neue Einträge nur hinten anhängen und nie umstellen
 * (tests/unit/cosmetics.test.ts hält die Reihenfolge fest).
 */
import CATALOG from '../content/cosmetics.json' with { type: 'json' };
import type { Cosm, Player } from './types';

export const COSM_ARTS = ['design', 'karten', 'wuerfel', 'wurf', 'emote', 'klang'] as const;
export type CosmArt = (typeof COSM_ARTS)[number];
/** Arten mit einem Teil, die übrigen sind Listen für die eigenen Menüs */
const ONE = ['design', 'karten', 'wuerfel'] as const;
const LIST = ['wurf', 'emote', 'klang'] as const;
export type CosmListArt = (typeof LIST)[number];

const CAT = CATALOG as Record<CosmArt, { standard: string[]; items: string[] }>;

/** Alle Kennungen einer Art, Standard zuerst. Die Stelle ist die Kennung in den Listen am Platz */
export const cosmIds = (art: CosmArt): string[] => [...CAT[art].standard, ...CAT[art].items];

const nameAt = (art: CosmArt, i: number): string | undefined => cosmIds(art)[i]?.slice(art.length + 1);

/**
 * Aus dem Netz: nur bekannte Kennungen der Art, jede einmal, Listen also höchstens so lang wie der Katalog der Art.
 * Unbekanntes fällt still weg. Ohne ein einziges Teil bleibt nichts am Platz (undefined).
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
  if (!Object.keys(out).length) return undefined;
  if (vis === true) out.vis = true;
  return out;
}

/**
 * W38: Ausrüstung in kurzer Form aus Speicher oder Ansicht prüfen (migrate, Gast): einzelne Teile nur mit Namen aus
 * dem Katalog, Listen nur aus Stellen der Art (jede einmal), Fremdes fällt weg. Bleibt nichts, verschwindet `cosm`.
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
  if (!Object.keys(out).length) {
    delete p.cosm;
    return;
  }
  if (o?.vis === true) out.vis = true;
  p.cosm = out;
}

/**
 * Was ein Platz in der Ansicht von `pid` trägt (an Ort und Stelle, nur auf der Kopie in viewFor): die eigene
 * Ausrüstung ganz, fremde nur am Tisch und mit `vis`, dann ohne die Listen der Menüs. In der Lobby zeichnet niemand
 * fremde Kosmetik, dort braucht der volle Abend den Platz.
 */
export function cosmView(p: Player, pid: string, lobby: boolean): void {
  if (!p.cosm || p.id === pid) return;
  if (lobby || !p.cosm.vis) {
    delete p.cosm;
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
