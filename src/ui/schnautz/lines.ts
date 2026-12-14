/*
 * Schnautz-Rundenende (2.11) ohne DOM, damit Vitest es prüfen kann: Handwert kurz, Banner (Zeichen gehört dem
 * Ereignis, eine Zeile, Folgen als Plaketten), Wertplakette am Platz und welcher Spruchtopf zur Lage passt.
 * src/ui/schnautz/kino.ts zeichnet daraus.
 */
import { SUIT_SYM } from '../../game/constants';
import type { HandValue, LifeChange, LogEntry, SchnautzResult } from '../../game/types';
import { SZ_KINO } from '../../content/texts/table-sz-kino';
import { listJoin } from '../dom';
import type { Ink } from '../ink';

/** Handwert kurz: „29 ♦“, „30½“, „31“, Feuer als „33“ wie Pille und Blatt. Ohne `suit` nur die Zahl. */
export function fmtHand(hv: HandValue | undefined, suit = true): string {
  if (!hv || hv.kind === 'none') return '';
  if (hv.kind === 'feuer') return '33';
  const n = Number.isInteger(hv.v) ? String(hv.v) : `${Math.floor(hv.v)}½`;
  return suit && hv.kind === 'normal' && hv.suit ? `${n} ${SUIT_SYM[hv.suit]}` : n;
}

/** Zeichen der Folge: Leben weg, schwimmt, raus */
export const lossIcon = (c: LifeChange | undefined): string =>
  !c ? '' : c.to === 'out' ? '🫧' : c.to === 'swim' ? '🛟' : '💔';

/** Zeichen der Wertplakette in Tinte, in derselben Folge wie plaqueText (dessen Text bleibt für Vorleser und Hinweis) */
export function plaqueSigns(r: SchnautzResult, id: string, loss: boolean, heart = false): Ink[] {
  const c = r.changes[id];
  const lossInk: Ink | null =
    !loss || !c ? null : heart || c.to === 'life' ? 'broken' : c.to === 'out' ? 'bubbles' : 'buoy';
  return [...(r.reason === 'knock' && r.knocker === id ? (['knock'] as const) : []), ...(lossInk ? [lossInk] : [])];
}

/** Wertplakette am Platz: ✊ am Klopfer, ab `loss` das Zeichen der Folge (bis das Leben weg ist, `heart`, 💔), dann der Wert. */
export function plaqueText(r: SchnautzResult, id: string, loss: boolean, heart = false): string {
  const icons =
    (r.reason === 'knock' && r.knocker === id ? '✊' : '') + (loss ? (heart ? '💔' : lossIcon(r.changes[id])) : '');
  const val = fmtHand(r.vals[id]);
  return icons ? `${icons} ${val}` : val;
}

export interface SzBanner {
  icon: string;
  title: string;
  tone: '' | 'gold' | 'red';
  /** Eine Zeile, HTML mit maskierten Namen */
  line: string;
  /** Folgen als Plaketten, die eigene zuerst, höchstens drei (eigene, Untergang, alle übrigen) */
  plaques: string[];
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Banner zum Rundenende. `nm` liefert den maskierten Namen, für mich „du“. Gleiche Folgen stehen zusammen
 * („Hotte und Trudi verlieren je ein Leben“), wer untergeht, steht immer da.
 */
export function bannerOf(r: SchnautzResult, nm: (id: string) => string, me: string): SzBanner {
  const K = SZ_KINO;
  const lo = r.losers;
  const names = (ids: string[]) =>
    listJoin([...ids.filter((id) => id === me), ...ids.filter((id) => id !== me)].map(nm));
  const val = (id: string | null) => (id ? fmtHand(r.vals[id]) : '');
  // Mehrere mit verschiedenen Farben: nur die Zahl
  const s0 = lo[0] ? r.vals[lo[0]]?.suit : null;
  const lowVal = lo[0]
    ? fmtHand(
        r.vals[lo[0]],
        lo.every((id) => r.vals[id]?.suit === s0),
      )
    : '';
  const low = (ids: string[]) => K.low(names(ids), ids.length > 1, ids.includes(me), lowVal);
  const by = r.reason === 'knock' ? r.knocker : r.by;
  const mine = by === me;
  const who = by ? nm(by) : '';
  let line: string;
  if (r.reason === 'feuer') line = `${K.hasFire(who, mine)}.`;
  else {
    const head = r.reason === 'knock' ? K.knockWith(who, mine, val(by)) : K.has31(who, mine);
    if (!lo.length) line = `${head}. ${K.tie}`;
    else if (by && lo.includes(by)) {
      const rest = lo.filter((id) => id !== by);
      line = `${head}${K.lowSelf(mine)}${rest.length ? `, ${K.same(names(rest), rest.length > 1, rest.includes(me))}` : ''}.`;
    } else line = `${head}, ${low(lo)}.`;
  }
  const plaques: string[] = [];
  const own = r.changes[me];
  const others = Object.keys(r.changes).filter((id) => id !== me);
  const outs = others.filter((id) => r.changes[id].to === 'out');
  // Selbst mit anderen untergegangen: eine Plakette, sonst passt das Banner bei Feuer in 360x640 nicht
  if (own?.to === 'out' && outs.length) {
    const n = names(outs);
    plaques.push(K.mine.outWith(outs.length > 1 || n.length > 22 ? K.othersN(outs.length) : n));
  } else if (own) plaques.push(own.to === 'life' ? K.mine.life(own.n) : K.mine[own.to]);
  // Namen nur, solange die Plakette eine Zeile bleibt (höchstens zwei, kurz), sonst die Zahl
  const group = (ids: string[], fn: (n: string, many: boolean) => string) => {
    const n = names(ids);
    if (ids.length) plaques.push(fn(ids.length > 2 || n.length > 28 ? K.people(ids.length) : n, ids.length > 1));
  };
  const to = (t: LifeChange['to'], n?: number) =>
    others.filter((id) => r.changes[id].to === t && (n == null || r.changes[id].n === n));
  // Wer untergeht, steht immer mit Namen da (oder schon in der eigenen Plakette)
  if (own?.to !== 'out') group(outs, K.others.out);
  const swim = to('swim');
  const lives = [to('life', 1), to('life', 2)];
  const kinds = [swim, ...lives].filter((g) => g.length).length;
  // Mehr als zwei Plaketten (Feuer, mehrere Folgen): Schwimmen und Leben weg in einer Plakette, damit das Banner
  // auch in 360x640 in die Spielfläche passt
  // „je ein Leben“ nur, wenn es für alle stimmt (der erwischte Klopfer verliert zwei, auch beim Schwimmen)
  if (plaques.length + kinds > 2) {
    const all = [...swim, ...lives[0], ...lives[1]];
    const ns = new Set(all.map((id) => r.changes[id].n));
    group(all, K.others.life(ns.size > 1 ? 0 : [...ns][0]));
  } else {
    group(swim, K.others.swim);
    lives.forEach((g, i) => group(g, K.others.life(i + 1)));
  }
  const ev = r.reason;
  return {
    icon: K.icon[ev],
    title: K.title[ev],
    tone: ev === 'schnautz' ? 'gold' : ev === 'feuer' ? 'red' : '',
    line: cap(line),
    plaques,
  };
}

/** Wer hat die Runde vor dieser verloren? Aus dem Verlauf der laufenden Partie, leer ohne Vorrunde. */
export function prevLosers(log: readonly LogEntry[]): string[] {
  let seen = false;
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (e.k === 'game') break;
    if (e.k !== 'result') continue;
    if (seen) return Object.keys(e.changes ?? {});
    seen = true;
  }
  return [];
}

/** Spruchtopf für das Blatt am Rundenende und wen er meint. `good`: Mich hat es nicht erwischt. */
export interface SzTaunt {
  cat: string;
  ids: string[];
  good: boolean;
}

/**
 * Welcher Topf zur Lage passt: eigene Folge vor fremder 31 oder Feuer, dann der erwischte Klopfer, dann einfache
 * Verluste. Wiederholungstäter nur, wenn sie auch die Vorrunde verloren haben, mehrere Verlierer gemeinsam.
 */
export function tauntOf(r: SchnautzResult, me: string, prev: readonly string[]): SzTaunt | null {
  const c = r.changes;
  const ids = Object.keys(c);
  const mine = c[me];
  const t = (cat: string, who: string[] = []): SzTaunt => ({ cat, ids: who, good: !mine });
  if (mine?.to === 'out') return t('scOutSelf');
  if (mine?.to === 'swim') return t('scSwimSelf');
  if (r.by && r.by !== me && (r.reason === 'schnautz' || r.reason === 'feuer'))
    return t(r.reason === 'feuer' ? 'scFeuerOther' : 'scSchnautzOther', [r.by]);
  const k = r.reason === 'knock' ? r.knocker : null;
  if (k && c[k]) return k === me ? t('scKnockSelf') : t('scKnockOther', [k]);
  if (mine) return t(prev.includes(me) ? 'scAgainSelf' : 'scLoseSelf');
  if (!ids.length) return null;
  if (ids.length > 1) return t('scLoseMany', ids);
  const to = c[ids[0]].to;
  const cat =
    to === 'out'
      ? 'scOutOther'
      : to === 'swim'
        ? 'scSwimOther'
        : prev.includes(ids[0])
          ? 'scAgainOther'
          : 'scLoseOther';
  return t(cat, ids);
}
