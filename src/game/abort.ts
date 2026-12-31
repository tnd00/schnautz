/*
 * W37 Fall 12: Abbruch-Wertung einer Partie mit Einsatz. Eigenes kleines Stück neben result.ts, weil actions.ts und
 * flow.ts es brauchen und result.ts sonst ins Einstiegsstück wandert (die Brücke lädt nach).
 */
import { cbValAt } from './cabo';
import { unreachable } from './games';
import { logicOf } from './lazy-games';
import { isAcc } from './state';
import type { AbortSeat, Card, Player, Table } from './types';

/** Eine Zahl aus der Ansicht (kommt vom Gastgeber, ungeprüft), sonst 0 */
const int = (x: unknown): number => (Number.isSafeInteger(x) && (x as number) > 0 ? (x as number) : 0);

/** Karten eines Platzes, fremde stehen in der Ansicht nur als Anzahl */
const cnt = (x: readonly Card[] | number | undefined): number => (Array.isArray(x) ? x.length : int(x));

/** W37 Fall 12: Wer in der abgebrochenen Partie sitzt, mit seinem Stand, kleiner ist besser */
function standOf(t: Table): [Player, number][] {
  const keys = (o: object | null | undefined): Player[] => t.players.filter((p) => !!o && p.id in o);
  switch (t.game) {
    case 'schnautz':
      // Mehr Leben besser, Ausgeschiedene dahinter, wer später rausflog, weiter vorn
      return t.players.map((p) => [p, p.out ? 1e6 - (p.outRound ?? 0) : -p.lives]);
    case 'shithead':
    case 'durak': {
      // Die Fertigen (Raus) in ihrer Reihenfolge, dann weniger Karten insgesamt
      const S = t.game === 'shithead' ? t.sh : t.dk;
      const done = S?.finished ?? [];
      return keys(S?.P).map((p) => {
        // Durak: Wer im selben Angriff fertig wird, teilt den Platz (finish), die Reihenfolge in finished ist nur die am Tisch
        if (done.includes(p.id)) return [p, ((t.game === 'durak' && p.place) || done.indexOf(p.id) + 1) - 1e6];
        if (t.game === 'durak') return [p, cnt(t.dk?.P[p.id])];
        const P = t.sh!.P[p.id];
        return [p, cnt(P.hand) + P.up.length + cnt(P.down)];
      });
    }
    case 'cabo':
      // Punkte der Partie, dazu die offenen Karten der laufenden Runde. Verdecktes zählt für alle 0, auch beim Gastgeber:
      // Er wertete sonst anders als ein Nachfolger. Am Rundenende stecken sie schon in den Punkten
      return keys(t.cb?.P).map((p) => {
        const cards = t.phase === 'end' ? [] : (t.cb!.P[p.id] as { c?: Card; up?: boolean }[]);
        return [p, (p.cbp ?? 0) + cards.reduce((a, s) => a + (s.up && s.c ? cbValAt(t, s.c) : 0), 0)];
      });
    case 'pasch':
      return keys(t.pa?.P).map((p) => [p, -(logicOf('pasch')?.pts(t, p.id) ?? 0)]);
    case 'schocken':
      return keys(t.sc?.P).map((p) => [p, -(logicOf('schocken')?.pts(t, p.id) ?? 0)]);
    case 'romme':
      return keys(t.ro?.P).map((p) => [p, -(logicOf('romme')?.pts(t, p.id) ?? 0)]);
    case 'maumau':
      return keys(t.mm?.P).map((p) => [p, -(logicOf('maumau')?.pts(t, p.id) ?? 0)]);
    case 'gier':
      return keys(t.gi?.sum).map((p) => [p, -(logicOf('gier')?.pts(t, p.id) ?? 0)]);
    case 'glocke':
      return keys(t.gl?.P).map((p) => [p, -(logicOf('glocke')?.pts(t, p.id) ?? 0)]);
    case 'bunt':
      return keys(t.bu?.P).map((p) => [p, -(logicOf('bunt')?.pts(t, p.id) ?? 0)]);
    case 'raus':
      return keys(t.ra?.P).map((p) => [p, -(logicOf('raus')?.pts(t, p.id) ?? 0)]);
    default:
      return unreachable(t.game);
  }
}

/** Konto-Kennung steht mit in der Wertung, damit auch Plätze zählen, die nach dem Abbruch nicht mehr am Tisch sind */
const seat = (p: Player | undefined, id: string, place: number, f: number): AbortSeat =>
  isAcc(p?.acc) ? [id, place, f, p.acc.toLowerCase()] : f ? [id, place, f] : [id, place];

/**
 * W37 Fall 12: Abbruch-Wertung einer laufenden Partie mit Einsatz. `by` bricht ab (der Gastgeber, nach einem Absturz
 * der alte) und wird Letzter mit `left`, die anderen nach Stand, Gleiche teilen den Platz wie in placesOf
 */
export function abortRanking(t: Table, by: string): AbortSeat[] {
  // W124: Vor dem Geben gibt es nichts zu werten. Sind alle gegangen, zahlt der Server jeden Einsatz voll zurück, bei
  // lauter ersten Plätzen behielte er das Tischgeld
  if (t.phase === 'pot') return t.players.map((p) => seat(p, p.id, 1, p.bot ? 3 : 1));
  const rest = standOf(t).filter(([p]) => p.id !== by);
  const place = (k: number): number => 1 + rest.filter(([, x]) => x < k).length;
  const flags = (p: Player | undefined, left: boolean): number =>
    (left || p?.gone ? 1 : 0) | (p?.bot || p?.joined ? 2 : 0) | (p?.joined ? 4 : 0);
  const out = rest.map(([p, k]) => seat(p, p.id, place(k), flags(p, false))).sort((a, b) => a[1] - b[1]);
  const host = t.players.find((p) => p.id === by);
  return [...out, seat(host, by, rest.length + 1, flags(host, true))];
}

/** Läuft eine Partie, die man abbrechen kann? Nach dem Ende (`over`) ist nichts mehr abzubrechen */
export const abortable = (t: Pick<Table, 'phase'>): boolean =>
  t.phase === 'play' ||
  t.phase === 'choose' ||
  t.phase === 'swap' ||
  t.phase === 'peek' ||
  t.phase === 'end' ||
  t.phase === 'pot';

/**
 * Q36: Wie viele in dieser Partie gesetzt haben, auch wer seitdem ging, und 0, wenn niemand mehr dagegen spielt. Bei 2
 * gewinnt nach einem Abbruch die andere Person, sonst bekommt den Einsatz zurück, wer noch mitspielt. Fremde kommen
 * mitten in einer Partie um Coins an keinen Platz. Wer ohne Einsatz ging, hat kein `left` mehr (unpaidSeat)
 */
export function stakersOf(t: Pick<Table, 'players'>, me: string): number {
  const paid = t.players.filter((p) => (!p.bot || (p.gone && p.left)) && !p.late);
  return paid.some((p) => !p.gone && p.id !== me) ? paid.length : 0;
}

/** W37 Fall 12: Nummer `m` der Partie und Wertung für den abort-Eintrag, nur an Tischen mit Einsatz */
export const abortStake = (t: Table, by: string, m: number): { m?: number; rk?: AbortSeat[] } =>
  t.rules.stake ? { m, rk: abortRanking(t, by) } : {};
