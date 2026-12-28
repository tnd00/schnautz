/*
 * KI für Gier. Alles liegt offen, also kennt sie wie jeder Mensch am Tisch den Rest des Stapels (giDeck), aber nie die
 * nächste Karte. Sie vergleicht die Punkte, die sie sicher hat, mit dem, was nach der nächsten Karte im Schnitt daliegt.
 * Steht schon jemand über dem Ziel, zählt nur noch, ob es zum Sieg reicht.
 *
 * Bei der Zielwahl trifft es die Person, der es am meisten schadet, gleich ob Mensch oder KI, sie fragt nie danach.
 * Stufen wie überall: weak und normal verschätzen sich, strong nie.
 */
import { GI_ALL, GI_THREE, giAll, giKey, giKind } from '../game/gier-karten';
import { giDeck, giMust, giNums, giOf, giPts, giRules, giSeen } from '../game/gier';
import type { GiAction, GiSeat, GiState } from '../game/gier-typen';
import type { Rng, View } from '../game/types';
import { type BotLevel, botRand } from './config';

/** So viel ist eine Reihe im Schnitt noch wert, wenn jemand gerade erst anfängt (Simulation, vernünftige Leute) */
const USUAL = 22;
/** Wie weit sich die Stufen verschätzen, in Punkten */
const OFF: Readonly<Record<BotLevel, number>> = { weak: 10, normal: 3, strong: 0 };

/** Woraus die nächste Karte kommt: der Stapel, ist er leer, alles Gespielte */
function pool(v: View, S: GiState): string[] {
  const R = giRules(v);
  const D = giDeck(S, R);
  if (D.length) return D;
  const da = new Set(giSeen(S));
  return giAll(R.plain).filter((c) => !da.has(c));
}

const plus = (P: GiSeat, c: string): GiSeat => ({ ...P, c: [...P.c, c] });

/** Chance, dass die nächste Karte diese Person hinauswirft, ohne das Schwein */
export function giRisk(D: readonly string[], P: GiSeat): number {
  const nums = new Set(giNums(P).map(giKey));
  return D.length ? D.filter((c) => nums.has(giKey(c))).length / D.length : 0;
}

/** Punkte im Schnitt nach genau einer weiteren Karte */
function nextPts(D: readonly string[], P: GiSeat): number {
  const now = giPts(P);
  const nums = new Set(giNums(P).map(giKey));
  let e = 0;
  for (const c of D) {
    const { art } = giKind(c);
    // Ein verbrauchtes Schwein ist auch etwas wert, deshalb ein kleiner Abzug
    if (art === 'zahl' && nums.has(giKey(c))) e += P.pig ? now * 0.9 : 0;
    else e += art === 'aktion' ? now : giPts(plus(P, c));
  }
  return D.length ? e / D.length : now;
}

/** Punkte im Schnitt nach `n` Karten, die man nehmen muss. Grob: Jede bringt gleich viel und ist gleich gefährlich */
function forced(D: readonly string[], P: GiSeat, n: number): number {
  let q = 1;
  let gain = giPts(P);
  let nums = giNums(P).length;
  let pig = !!P.pig;
  const risk = giRisk(D, P);
  const per = nums ? risk / nums : 0.075;
  const avg = D.reduce((s, c) => s + (giKind(c).art === 'zahl' ? (giKind(c).v ?? 0) : 0), 0) / (D.length || 1);
  for (let i = 0; i < n && nums < GI_ALL; i++) {
    const r = i ? Math.min(0.9, per * nums) : risk;
    if (pig && r > 0.15) pig = false;
    else q *= 1 - r;
    gain += avg * (1 - r);
    nums += 0.8;
  }
  return q * gain;
}

/** Summe samt den Karten, die gerade daliegen */
const total = (S: GiState, id: string): number => S.sum[id] + giPts(S.P[id]);

/**
 * Hätte `id` mit dem Aufhören die Partie sicher? Wer noch drin ist, holt mit einer Karte selten mehr als 12 Punkte. Am
 * Stück hat, wer noch drin ist, den ganzen Zug vor sich
 */
function wins(v: View, S: GiState, id: string): boolean {
  const mine = total(S, id);
  const rest = Object.keys(S.sum).filter((x) => x !== id);
  const { goal, reihum } = giRules(v);
  return mine >= goal && rest.every((x) => mine >= total(S, x) + (S.P[x].s !== 'in' ? 1 : reihum ? 12 : 35));
}

function goOn(v: View, S: GiState, rng: Rng | undefined, lvl: BotLevel): boolean {
  const me = v.me;
  const P = S.P[me];
  const D = pool(v, S);
  const now = giPts(P);
  // Was die anderen sicher haben: Wer noch drin ist, kann alles verlieren
  const sure = Math.max(
    ...Object.keys(S.sum)
      .filter((id) => id !== me)
      .map((id) => (S.P[id].s === 'in' ? S.sum[id] : total(S, id))),
  );
  // Jemand hat die Partie sicher und ich liege dahinter: Aufhören hieße verlieren. Gleichauf gäbe es noch eine Runde
  if (sure >= giRules(v).goal && total(S, me) < sure) return true;
  if (wins(v, S, me)) return false;
  const off = (botRand(rng) * 2 - 1) * OFF[lvl];
  return nextPts(D, P) + off > now;
}

function pick(v: View, S: GiState, rng: Rng | undefined, lvl: BotLevel): string {
  const { c } = S.ask!;
  const D = pool(v, S);
  const me = v.me;
  const lead = Math.max(1, ...Object.keys(S.sum).map((id) => total(S, id)));
  const tut = giKind(c).tut;
  let { to } = S.ask!;
  if (tut === 'heim') {
    if (to.includes(me) && wins(v, S, me)) return me;
    // Solange es anders geht: niemandem den Sieg schenken (GK1), niemanden ohne Karte heimschicken (O10)
    const { goal } = giRules(v);
    const vorn = (id: string): boolean => total(S, id) >= goal && total(S, id) === lead;
    for (const ok of [(id: string) => !vorn(id) || id === me, (id: string) => S.P[id].c.length > 0]) {
      const rest = to.filter(ok);
      if (rest.length) to = rest;
    }
  }
  /** Je höher, desto lieber */
  const wert = (id: string): number => {
    const P = S.P[id];
    const now = giPts(P);
    // Wer vorn liegt, wird eher getroffen
    const front = 0.6 + (0.8 * total(S, id)) / lead;
    const mine = id === me;
    switch (tut) {
      case 'schwein':
        // Ein Geschenk geht an die Person, die am wenigsten damit anfängt
        return -total(S, id);
      case 'heim': {
        // Heimschicken nimmt allen, die noch wenig haben, die Runde. Selbst nur, wenn ich ohnehin genug habe
        const lost = Math.max(0, USUAL - now);
        return mine ? -lost - (nextPts(D, P) > now ? 1 : 0) : lost * front - Math.max(0, now - USUAL) * 0.5;
      }
      default: {
        const diff = forced(D, P, GI_THREE) - now;
        return mine ? diff : -diff * front;
      }
    }
  };
  const off = OFF[lvl];
  // Rauschen auch bei strong, aber winzig: So entscheidet bei Gleichstand der Zufall und nicht der Sitzplatz
  const list = to.map((id) => ({ id, w: wert(id) + botRand(rng) * (off || 0.01) }));
  return list.reduce((a, b) => (b.w > a.w ? b : a)).id;
}

export function botGier(v: View, rng: Rng | undefined, lvl: BotLevel): GiAction | null {
  const S = giOf(v);
  if (!S || v.phase !== 'play' || v.players[v.turn]?.id !== v.me) return null;
  const { t } = S;
  if (S.ask) return { type: 'gipick', to: pick(v, S, rng, lvl), t };
  const P = S.P[v.me];
  // Ohne Zahl kann nichts passieren
  if (giMust(S) || !giNums(P).length) return { type: 'gidraw', t };
  return { type: goOn(v, S, rng, lvl) ? 'gidraw' : 'gistop', t };
}
