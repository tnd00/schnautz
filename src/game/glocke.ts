/*
 * Glocke: Spiellogik ohne DOM, Netz, KI und Uhr. Regeln und Rechnungen: docs/spiele/glocke-recherche.md im Swift-Repo.
 *
 * VERTRAG
 *
 * Reihum dreht jemand eine Karte um (glFlip), sie deckt die eigene vorige zu. Liegen offen genau fünf gleiche Motive,
 *   hauen alle. Wer zuerst war, entscheidet nicht diese Datei: Das Urteil (GlVerdict) kommt aus glocke-zeit.ts und wird
 *   hier nur vollzogen (glJudge). Falsch gehauen heißt glFalse.
 *
 * Nichts Geheimes: Verdeckte Karten sind nur gezählt. Welche als Nächstes kommt, entscheidet der Zufall beim Umdrehen aus
 *   allen, die nicht offen liegen. Der ganze Stand darf deshalb zu allen. Geheim bleibt nur, dass schon jemand gehauen
 *   hat, und das steht nicht hier (GlRace).
 *
 * Bilder: `t` steigt mit jeder Änderung an den offenen Karten. Ein Schlag gilt für das Bild am eigenen Handy
 *   (glCheck). Eine Fünf, die mehrere Karten übersteht, zählt ab ihrem ersten Bild.
 *
 * Gleichzeitig: Alle offenen Stapel wandern in die Mitte (`pot`), dabei scheidet niemand aus. Der nächste Haufen holt sie
 *   mit.
 *
 * Raus ist, wer ohne verdeckte und offene Karten dasteht, wenn jemand anders den Haufen bekommt, oder wer ohne verdeckte
 *   Karte falsch haut. Was so jemand offen liegen hat, bleibt liegen und zählt weiter.
 *
 * Schluss: nach `hauls` Haufen. Sind bei mehr als zweien am Start nur noch zwei dabei, kommt ein letzter Haufen, haut dort
 *   jemand falsch, bekommt ihn das Gegenüber. Es gewinnt, wer die meisten Karten hat (glPlaces).
 */
import { rnd } from './cards';
import type { GlClaim, GlCode, GlLog, GlRules, GlState, GlVerdict } from './glocke-typen';
import type { Rng } from './types';

export const GL_FIVE = 5;
/** Vier Motive, welche das sind, entscheidet die Oberfläche */
export const GL_SORTS = ['a', 'b', 'c', 'd'] as const;
/** Je Motiv vier Einer, vier Zweier, drei Dreier, zwei Vierer und ein Fünfer */
const EACH = [4, 4, 3, 2, 1];
/** Karte `a31`: Motiv a, drei Stück, die erste davon */
export const GL_ALL: readonly string[] = GL_SORTS.flatMap((s) =>
  EACH.flatMap((k, i) => Array.from({ length: k }, (_, j) => `${s}${i + 1}${j + 1}`)),
);
/** Notbremse: So viele Karten, dann endet die Partie nach Stand */
export const GL_BRAKE = 900;
export const GL_RULES: GlRules = { hauls: 10 };

export const glKind = (c: string): { s: string; n: number } => ({ s: c[0], n: Number(c[1]) });

/** Wie viele von jedem Motiv offen zu sehen sind */
export function glSum(S: Pick<GlState, 'P'>): Record<string, number> {
  const sum: Record<string, number> = {};
  for (const { o } of Object.values(S.P)) {
    const c = o.at(-1);
    if (c) sum[c[0]] = (sum[c[0]] ?? 0) + glKind(c).n;
  }
  return sum;
}

export const glFive = (S: Pick<GlState, 'P'>): boolean => Object.values(glSum(S)).includes(GL_FIVE);
export const glIn = (S: GlState): string[] => S.ids.filter((id) => !S.P[id].out);

/** Der nächste Haufen ist der letzte */
export const glLast = (S: GlState, R: GlRules): boolean =>
  S.won >= R.hauls - 1 || (S.ids.length > 2 && glIn(S).length === 2);

/** Die offenen Karten haben sich geändert */
function show(S: GlState): void {
  S.t++;
  S.bad = [];
  if (glFive(S)) S.five ??= S.t;
  else if (S.five) {
    S.was = S.five;
    delete S.five;
  }
}

export function glStart(ids: readonly string[], start: string): GlState {
  const i = Math.max(0, ids.indexOf(start));
  // Die Karten, die beim Teilen übrig bleiben, bekommen die Letzten am Zug
  const zug = [...ids.slice(i), ...ids.slice(0, i)].reverse();
  const n = Math.floor(GL_ALL.length / ids.length);
  const P = Object.fromEntries(zug.map((id, k) => [id, { n: n + (k < GL_ALL.length % ids.length ? 1 : 0), o: [] }]));
  return { t: 1, ab: 1, ids: [...ids], turn: ids[i], P, pot: [], won: 0, bad: [], cnt: 0 };
}

/** Nach `id` ist dran, wer noch verdeckte Karten hat. Hat niemand welche, einfach die nächste Person */
function pass(S: GlState, id: string): void {
  const i = S.ids.indexOf(id);
  const kreis = [...S.ids.slice(i + 1), ...S.ids.slice(0, i + 1)].filter((x) => !S.P[x].out);
  S.turn = kreis.find((x) => S.P[x].n) ?? kreis[0];
}

/** Niemand hat mehr verdeckte Karten: offene Stapel umdrehen. Liegt alles in der Mitte, wird das neu verteilt */
function again(S: GlState, log: GlLog[]): void {
  const da = glIn(S);
  for (const id of S.ids) {
    const P = S.P[id];
    if (P.out) S.pot.push(...P.o);
    else P.n = P.o.length;
    P.o = [];
  }
  if (da.every((id) => !S.P[id].n)) {
    S.pot.forEach((_, k) => S.P[da[k % da.length]].n++);
    S.pot = [];
  }
  log.push({ k: 'glre' });
  show(S);
}

/** Eine Karte umdrehen */
export function glFlip(S: GlState, id: string, rng?: Rng): GlLog[] | GlCode {
  if (S.over) return 'gl.over';
  if (S.P[id]?.out) return 'gl.out';
  if (S.turn !== id) return 'gl.notYourTurn';
  const log: GlLog[] = [];
  const P = S.P[id];
  if (!P.n) again(S, log);
  if (P.n) {
    const offen = new Set([...S.pot, ...Object.values(S.P).flatMap((x) => x.o)]);
    const rest = GL_ALL.filter((c) => !offen.has(c));
    const c = rest[Math.floor(rnd(rng) * rest.length)];
    P.n--;
    P.o.push(c);
    S.cnt++;
    show(S);
    log.push({ k: 'glcard', p: id, c, t: S.t });
  }
  pass(S, id);
  if (S.cnt >= GL_BRAKE) S.over = true;
  return log;
}

/** Was ein Schlag auf dieses Bild wert ist. `late` kostet nichts: Das Rennen war schon entschieden */
export function glCheck(S: GlState, id: string, h: Pick<GlClaim, 'bild'>): 'five' | 'false' | 'late' {
  if (S.over || !S.P[id] || S.P[id].out || h.bild < S.ab) return 'late';
  if (h.bild === S.five || h.bild === S.was) return 'five';
  return S.bad.includes(id) ? 'late' : 'false';
}

/** Der ganze Haufen: alle offenen Stapel und die Mitte */
function sweep(S: GlState): number {
  const cnt = S.pot.length + Object.values(S.P).reduce((s, P) => s + P.o.length, 0);
  for (const P of Object.values(S.P)) P.o = [];
  S.pot = [];
  return cnt;
}

function out(S: GlState, id: string, log: GlLog[]): void {
  S.P[id].out = 1 + S.ids.filter((x) => S.P[x].out).length;
  log.push({ k: 'glout', p: id });
}

/** Nach einem Urteil: neues Bild, alte Schläge gelten nicht mehr */
function fresh(S: GlState): void {
  delete S.five;
  delete S.was;
  show(S);
  S.ab = S.t;
}

function haul(S: GlState, R: GlRules, id: string, log: GlLog[]): void {
  const vorher = glLast(S, R);
  S.P[id].n += sweep(S);
  S.won++;
  for (const x of glIn(S)) if (!S.P[x].n) out(S, x, log);
  fresh(S);
  S.turn = id;
  if (vorher || glIn(S).length < 2) S.over = true;
  else if (glLast(S, R)) log.push({ k: 'gllast' });
}

/** Das Urteil über die liegende oder gerade zugedeckte Fünf vollziehen */
export function glJudge(S: GlState, R: GlRules, v: GlVerdict): GlLog[] {
  const log: GlLog[] = [];
  if ('tie' in v) {
    const von = S.turn;
    for (const P of Object.values(S.P)) {
      S.pot.push(...P.o);
      P.o = [];
    }
    log.push({ k: 'gltie', ps: v.tie, cnt: S.pot.length, ms: v.ms });
    fresh(S);
    // Wer an der Reihe war, bleibt es, solange noch verdeckte Karten da sind
    if (!S.P[von].n) pass(S, von);
    return log;
  }
  const pot = S.pot.length;
  const cnt = pot + Object.values(S.P).reduce((s, P) => s + P.o.length, 0);
  log.push({
    ...{ k: 'glwin', p: v.win, cnt, ms: v.ms },
    ...(v.lead === undefined ? {} : { lead: v.lead }),
    ...(pot ? { pot } : {}),
  });
  haul(S, R, v.win, log);
  return log;
}

/** Falsch gehauen: allen anderen eine verdeckte Karte, solange welche da sind */
export function glFalse(S: GlState, R: GlRules, id: string): GlLog[] {
  const P = S.P[id];
  const da = glIn(S);
  const log: GlLog[] = [];
  S.bad.push(id);
  if (da.length === 2 && glLast(S, R)) {
    const to = da.find((x) => x !== id)!;
    const cnt = sweep(S);
    S.P[to].n += cnt;
    S.won++;
    log.push({ k: 'glfalse', p: id, to: [to], all: cnt });
    if (!P.n) out(S, id, log);
    fresh(S);
    S.over = true;
    return log;
  }
  const i = S.ids.indexOf(id);
  const to = [...S.ids.slice(i + 1), ...S.ids.slice(0, i)].filter((x) => !S.P[x].out).slice(0, P.n);
  for (const x of to) S.P[x].n++;
  log.push({ k: 'glfalse', p: id, to });
  const leer = !P.n;
  P.n -= to.length;
  if (leer || (!P.n && !P.o.length && !S.pot.length)) {
    out(S, id, log);
    if (glIn(S).length < 2) S.over = true;
    else if (glLast(S, R)) log.push({ k: 'gllast' });
  }
  if (P.out || !P.n) if (S.turn === id) pass(S, id);
  return log;
}

/** Karten einer Person, verdeckt und offen */
export const glCards = (S: GlState, id: string): number => S.P[id].n + S.P[id].o.length;

/** Platz je Person: Wer noch dabei ist, nach Karten, dahinter die Ausgeschiedenen, zuletzt Gegangene zuerst */
export function glPlaces(S: GlState): Record<string, number> {
  const wert = (id: string): number => (S.P[id].out ? S.P[id].out! - 100 : glCards(S, id));
  return Object.fromEntries(S.ids.map((id) => [id, 1 + S.ids.filter((x) => wert(x) > wert(id)).length]));
}
