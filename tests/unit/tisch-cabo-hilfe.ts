/*
 * Gemeinsame Prüfungen für die Spicker-Szene (tisch-cabo.test.ts, tisch-cabo-wache.test.ts): Was darf der Leser sehen,
 * gerechnet aus dem vollen Stand des Gastgebers statt aus Ansicht oder App.cbShow, und stimmt die Szene mit dem Tisch
 * überein, den das Web für dieselbe Lage zeichnet?
 */
import type { Card, State, View } from '../../src/game/types';
import { TISCH_CB } from '../../src/content/texts/tisch-cb';
import { faceOf, type J, type Kino } from '../../src/native/tisch/base';
import { cardName } from '../../src/ui/cards';
import { seatOrder } from '../../src/ui/helpers';
import { cbSpec } from '../../src/ui/render/cabo';
import { meClass, meHTML } from '../../src/ui/table/me';
import { centerHTML } from '../../src/ui/table/pile';
import { seatHTML } from '../../src/ui/table/seat';
import { type El, parseHTML, qsa } from './helpers';

export type Tap = { ok: boolean; grund?: string; leuchten?: boolean };
export type Teil = {
  id: string;
  bild: Card | null;
  sag: string;
  wert?: number;
  marke?: string;
  uhr?: { restMs: number; vollMs: number };
  ziehen?: { ziele: { id: string; text: string }[] };
};
export type Feld = {
  id: string;
  teile: Teil[];
  tap?: Tap;
  wahl?: boolean;
  ziel?: boolean;
  halten?: true;
  sag?: string;
};
export type Zone = {
  id: string;
  art: string;
  sag: string;
  felder?: Feld[];
  teile?: Teil[];
  tap?: Tap;
  anzahl?: number;
};
export type Knopf = {
  id: string;
  text: string;
  kurz?: string;
  ok: boolean;
  grund?: string;
  ausserReihe?: boolean;
  auswahl?: J;
};
export type Platz = J & { id: string; zustaende: string[]; zonen: Zone[]; sag: string };

export const plaetze = (s: J): Platz[] => s.plaetze as Platz[];
export const felder = (s: J, pid: string): Feld[] =>
  plaetze(s)
    .find((p) => p.id === pid)
    ?.zonen.find((z) => z.id === `${pid}:auslage`)?.felder ?? [];
export const mitte = (s: J, id: string): Zone => ((s.mitte as J).zonen as Zone[]).find((z) => z.id === id)!;
export const knoepfe = (s: J): Knopf[] => ((s.leiste as J | undefined)?.knoepfe as Knopf[] | undefined) ?? [];

/** Alle Texte eines Teils der Szene */
export function texte(x: unknown): string[] {
  if (typeof x === 'string') return [x];
  // Die Gerätekennung (W86) ist kein Text und bei der KI leer
  if (x && typeof x === 'object') return Object.entries(x).flatMap(([k, y]) => (k === 'dev' ? [] : texte(y)));
  return [];
}

/**
 * Verrät die Szene eine verdeckte Karte, oder fehlt eine, die der Leser gerade sehen darf? `seen` sind die Plätze
 * (`Besitzer:Platz`), die er in diesem Moment ansehen darf, das weiß der Test aus dem Zug und der gestellten Uhr.
 * `hidden` sind Plätze, die die Zählshow noch zuhält. `ganz` sucht jede verdeckte Karte auch in allen übrigen Texten.
 */
export function lecks(
  st: State,
  pid: string,
  s: J,
  seen = new Set<string>(),
  hidden = new Set<string>(),
  ganz = true,
): string[] {
  const C = st.cb!;
  const all = st.phase === 'end' || st.phase === 'over';
  const out: string[] = [];
  const zu: Card[] = [];
  for (const [owner, row] of Object.entries(C.P)) {
    const fs = felder(s, owner);
    if (fs.map((f) => f.id).join() !== row.map((x) => `cb:${owner}:${x.id}`).join())
      out.push(`Plätze von ${owner} stimmen nicht: ${fs.map((f) => f.id).join()}`);
    row.forEach((x, i) => {
      const key = `${owner}:${x.id}`;
      const darf = !hidden.has(key) && (all || !!x.up || seen.has(key));
      const t = fs[i]?.teile[0];
      if (!t) return;
      if (darf) {
        if (t.bild !== faceOf(x.c)) out.push(`${key} müsste ${x.c} zeigen, zeigt ${t.bild}`);
        return;
      }
      zu.push(x.c);
      if (t.bild !== null) out.push(`${key} ist verdeckt und zeigt ${t.bild}`);
      if (t.wert !== undefined || t.marke !== undefined || t.uhr)
        out.push(`${key} ist verdeckt und trägt Wert oder Marke`);
      const sagt = texte(fs[i]).filter((x2) => x2.includes(cardName(x.c)));
      if (sagt.length) out.push(`${key} ist verdeckt und heißt „${sagt[0]}“`);
    });
  }
  const h = C.hold;
  if (h && h.by !== pid) {
    const t = plaetze(s)
      .find((p) => p.id === h.by)
      ?.zonen.find((z) => z.id === `${h.by}:hold`)?.teile?.[0];
    if (!t) out.push(`gezogene Karte von ${h.by} fehlt`);
    else if (h.from === 'pile' ? t.bild !== faceOf(h.c) : t.bild !== null) out.push(`gezogene Karte zeigt ${t.bild}`);
    if (h.from === 'deck') zu.push(h.c);
  }
  // Mit einem Deck gibt es jede Karte einmal: Dann steht eine verdeckte in keinem Text und keinem Bild der Szene
  if (ganz && C.decks === 1) {
    const alle = texte(s);
    for (const c of [...zu, ...C.deck]) {
      const wo = alle.find((x) => x === c || x.endsWith(`:${c}`) || x.includes(cardName(c)));
      if (wo) out.push(`${c} ist verdeckt und steht in „${wo}“`);
    }
  }
  return out;
}

/** Alle Kennungen einer Szene */
export function kennungen(x: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(x)) x.forEach((y) => kennungen(y, out));
  else if (x && typeof x === 'object')
    for (const [k, y] of Object.entries(x))
      if (k === 'id' && typeof y === 'string') out.add(y);
      else if (k !== 'kino') kennungen(y, out);
  return out;
}

/** Würfel mit dieser Kennung irgendwo in der Szene */
function wuerfelMit(x: unknown, id: string): J | undefined {
  if (!x || typeof x !== 'object') return undefined;
  if ((x as J).id === id && (x as J).art === 'wuerfel') return x as J;
  for (const y of Object.values(x)) {
    const w = wuerfelMit(y, id);
    if (w) return w;
  }
  return undefined;
}

export const kinoOf = (s: J): Kino['schritte'] => (s.kino as Kino | undefined)?.schritte ?? [];

/** Hält das Kino die Regeln der Tischsprache (v1.md, Kino)? `alt` sind die Kennungen der vorigen Szene */
export function kinoFunde(s: J, alt: ReadonlySet<string>): string[] {
  const k = s.kino as Kino | undefined;
  if (!k) return [];
  const out: string[] = [];
  const neu = kennungen(s);
  const da = (x: unknown): boolean => neu.has(x as string) || alt.has(x as string);
  if (k.dauerMs > 12000 || k.schritte.length > 64 || !k.schritte.length) out.push('Kino zu lang oder leer');
  k.schritte.forEach((st, i) => {
    if (i && st.beiMs < k.schritte[i - 1].beiMs) out.push('Schritte nicht geordnet');
    if (st.beiMs + (st.dauerMs ?? 0) > k.dauerMs) out.push(`${st.art} endet nach dem Kino`);
    for (const x of [...((st.teile as string[] | undefined) ?? []), st.von, st.nach])
      if (typeof x === 'string' && !da(x)) out.push(`${st.art} nennt ${x}, das gibt es nicht`);
    for (const x of [st.ziel, st.ort, st.zone, st.platz])
      if (x !== undefined && !neu.has(x as string)) out.push(`${st.art} zielt auf ${String(x)}, das gibt es nicht`);
    // v1.md, Kino Regel 7: Das Bild einer nur kurz angesehenen Karte käme am Zudecken der App vorbei, Spicker schickt keins
    if (st.art === 'bewegen' && st.bild) out.push('bewegen nennt ein Bild');
    if (st.art === 'wuerfeln') {
      const teile = (st.teile ?? []) as string[];
      const augen = st.augen as number[];
      if (teile.length !== augen.length || new Set(teile).size !== teile.length)
        out.push('teile passen nicht zu augen');
      teile.forEach((id, j) => {
        const w = wuerfelMit(s, id);
        // Beginnt schon die nächste Stechrunde, liegen die Würfel wieder im Becher (0)
        if (!w || w.gehalten || (w.augen !== augen[j] && w.augen !== 0))
          out.push(`${id} ist nicht der geworfene Würfel`);
      });
    }
  });
  return out;
}

/** Der Tisch, den das Web für dieselbe Ansicht und Auswahl zeichnet */
export function webTisch(v: View): El {
  const c = cbSpec.center(v)!;
  const m = cbSpec.me(v)!;
  const opps = seatOrder(v).flatMap((p) => cbSpec.seat(v, p) ?? []);
  return parseHTML(
    `<div id="opps">${opps.map(seatHTML).join('')}</div><div id="center">${centerHTML(c)}</div>` +
      `<div id="me" class="${meClass(m)}">${meHTML(m)}</div>`,
  );
}

const unesc = (x: string): string =>
  x
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const has = (el: El, c: string): boolean => (el.attrs.class ?? '').split(/\s+/).includes(c);

/** Unterschiede zwischen Szene und gezeichnetem Web-Tisch: Kennungen, Namen, wählbar, gesperrt mit Grund, gewählt */
export function abweichungen(v: View, s: J): string[] {
  const root = webTisch(v);
  const out: string[] = [];
  const gleich = (was: string, a: unknown, b: unknown): void => {
    if (a !== b) out.push(`${was}: Szene ${JSON.stringify(a)}, Web ${JSON.stringify(b)}`);
  };
  const alle = plaetze(s).flatMap((p) => felder(s, p.id));
  const slots = qsa(root, '.cbslot');
  gleich(
    'Plätze',
    alle
      .map((f) => f.id)
      .sort()
      .join(),
    slots
      .map((e) => `cb:${e.attrs['data-o']}:${e.attrs['data-sid']}`)
      .sort()
      .join(),
  );
  for (const e of slots) {
    const id = `cb:${e.attrs['data-o']}:${e.attrs['data-sid']}`;
    const f = alle.find((x) => x.id === id);
    if (!f) continue;
    const pick = has(e, 'pick');
    const grund = e.attrs['aria-description'];
    if (e.attrs['data-act']) {
      gleich(`${id} Fokus-Schlüssel`, f.id, e.attrs['data-fk']);
      gleich(`${id} Name`, f.sag, unesc(e.attrs['aria-label']));
      gleich(`${id} gewählt`, !!f.wahl, e.attrs['aria-pressed'] === 'true');
    }
    gleich(`${id} antippbar`, !!f.tap, !!e.attrs['data-act'] && (pick || !!grund));
    gleich(`${id} wählbar`, !!f.tap?.leuchten, pick);
    if (f.tap && !f.tap.ok && f.tap.grund !== TISCH_CB.snapHow) gleich(`${id} Grund`, f.tap.grund, unesc(grund ?? ''));
    if (e.attrs['data-o'] === v.me && !e.attrs['data-drag'] && f.teile[0].ziehen)
      out.push(`${id} lässt sich im Web nicht ziehen`);
  }
  for (const k of ['deck', 'pile']) {
    const e = qsa(root, `#center .cb${k}`)[0];
    const z = mitte(s, k);
    gleich(`${k} antippbar`, !!z.tap, !!e?.attrs['data-act']);
    gleich(`${k} leuchtet`, !!z.tap?.leuchten, !!e && has(e, 'can'));
  }
  const btns = qsa(root, '#me .actions button');
  const ks = knoepfe(s).filter((k) => !k.ausserReihe);
  gleich('Knöpfe', ks.map((k) => k.id).join(), btns.map((e) => e.attrs['data-act']).join());
  btns.forEach((e, i) => {
    gleich(`${ks[i]?.id} geht`, ks[i]?.ok, e.attrs['aria-disabled'] !== 'true');
    gleich(`${ks[i]?.id} Grund`, ks[i]?.grund ?? '', unesc(e.attrs['aria-description'] ?? ''));
  });
  const dran = qsa(root, '.opp[data-pid]').filter((e) => (e.attrs['data-st'] ?? '').split(' ').includes('turn'));
  gleich(
    'dran',
    plaetze(s)
      .filter((p) => p.id !== v.me && p.zustaende.includes('dran'))
      .map((p) => p.id)
      .sort()
      .join(),
    dran
      .map((e) => e.attrs['data-pid'])
      .sort()
      .join(),
  );
  return out;
}

/** Gerade so viel Dokument, wie Bedienung, Zählshow und Sperre ohne Browser brauchen */
export const DOKUMENT = {
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  querySelector: (q: string) => (q === '#opps' ? { classList: { contains: () => false } } : null),
  querySelectorAll: () => [],
  getElementById: () => null,
  documentElement: { classList: { contains: () => false }, dataset: {} },
  body: { classList: { contains: () => false } },
};
