/*
 * Zufallspartien Shithead mit allem, was am Tisch dazwischenkommt: 2 bis 8 Leute, alle Schalter, ein und zwei Decks,
 * Gehen, Übernehmen, Zurückkommen, neuer Gastgeber, Uhr abgelaufen, „Überspringen“, Reinwerfen und Bomben außer der
 * Reihe, Tipps, mehrere Partien am selben Tisch. shithead.test.ts spielt nur 2 bis 4 Leute ohne Wechsel mitten im
 * Fenster, geheim-wache.test.ts und kaputte-zuege.test.ts prüfen Geheimnisse und krumme Werte ohne Kommen und Gehen.
 * Nach jedem Zug gilt:
 * 1. Jede Karte ist genau einmal da, Stapel, Verbranntes und Fenster stimmen mit dem Verlauf überein.
 * 2. Dran ist, wer nach einem zweiten, einfachen Modell (`turnAfter`) dran sein muss, nie jemand Fertiges.
 * 3. Die Person am Zug hat einen Zug, die Uhr läuft genau für sie, wenn sie ein Mensch ist.
 * 4. Die Ansicht zeigt nur, was offen liegt oder dem Platz gehört, und sagt über Ziehen, Reinwerfen und Bombe dasselbe
 *    wie der Gastgeber, auch mit demselben Grund.
 * 5. Die Partie endet mit genau einem Shithead, Plätze, Siege und Tipps stimmen.
 */
import { expect, it } from 'vitest';
import { botBet } from '../../src/bots/bets';
import { botDecide } from '../../src/bots/index';
import { act, fallbackMove } from '../../src/game/actions';
import { rankOf } from '../../src/game/cards';
import { clockTurn, countTimeout, noteTimeout } from '../../src/game/clock';
import { dropOf, dropsFor, type DragKey } from '../../src/game/drop';
import { quitPlayer } from '../../src/game/flow';
import { resultOf } from '../../src/game/result';
import { openSeats, seatGuest, setHost } from '../../src/game/seats';
import { shCanBomb, shCanPlay, shCanThrow, shTryWhy } from '../../src/game/shithead';
import { addBot, newState } from '../../src/game/state';
import type { Action, Card, LogEntry, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF, shCardsOk } from './helpers';

const CARD = /^[SHDC](?:\d+|[ABDK])(?::2)?$/;
const cardsIn = (x: unknown): Card[] => (JSON.stringify(x) ?? '').match(/[SHDC](?:\d+|[ABDK])(?::2)?(?=")/g) ?? [];
const names = ['Ada', 'Bo', 'Cem', 'Dana', 'Eli', 'Fine', 'Gus', 'Hedi', 'Ivo', 'Jule'];

const count: Record<string, number> = {};
const tick = (k: string): void => void (count[k] = (count[k] ?? 0) + 1);

/** Was vor dem Zug galt, für das zweite Modell */
interface Snap {
  ids: string[];
  turn: string;
  fin: string[];
  pile: Card[];
  burned: number;
  win: number | null;
  n: number;
  own: Record<string, string>;
  rev: boolean;
}
const own = (st: State, id: string): string => JSON.stringify(st.sh!.P[id]);
const snap = (st: State): Snap => ({
  ids: st.players.map((p) => p.id),
  turn: st.players[st.turn]?.id ?? '',
  fin: st.sh!.finished.slice(),
  pile: st.sh!.pile.slice(),
  burned: st.sh!.burned.length,
  win: st.sh!.win?.id ?? null,
  n: st.n,
  own: Object.fromEntries(st.players.map((p) => [p.id, own(st, p.id)])),
  rev: !!st.sh!.rev,
});

/** „9 dreht die Richtung“: Geht es nach diesen Einträgen rückwärts? Unabhängig von shAfterPlay gerechnet */
function revAfter(st: State, b: Snap, fresh: LogEntry[]): boolean {
  const play = fresh.find((e) => e.k === 'shplay') as Extract<LogEntry, { k: 'shplay' }> | undefined;
  const three = b.ids.length - b.fin.length > 2;
  const turns = play && st.rules.sh.nine && three && !fresh.some((e) => e.k === 'shburn');
  return b.rev !== !!(turns && play.cards.filter((c) => rankOf(c) === '9').length % 2);
}

/** Wer nach diesen Einträgen dran ist, unabhängig von shAdvance gerechnet: ein Ring der Leute mit Karten nach `by` */
function turnAfter(st: State, b: Snap, by: string, fresh: LogEntry[]): string {
  const fin = st.sh!.finished;
  const ids = revAfter(st, b, fresh) ? b.ids.slice().reverse() : b.ids;
  const ring = (from: string): string[] => {
    const i = ids.indexOf(from);
    return [...ids.slice(i + 1), ...ids.slice(0, i)].filter((id) => !fin.includes(id));
  };
  const has = (k: LogEntry['k']) => fresh.find((e) => e.k === k);
  const stays = (id: string): string => (fin.includes(id) ? ring(id)[0] : id);
  if (has('shburn')) return stays(by);
  if (has('shthrow')) return stays(b.turn);
  const play = has('shplay') as Extract<LogEntry, { k: 'shplay' }> | undefined;
  const others = ring(by);
  const skip = play && rankOf(play.cards[0]) === '8' && st.rules.sh.eight ? play.cards.length : 0;
  if (!skip) return others[0];
  // Reihum über die anderen setzen so viele aus, dran ist, wer danach sitzt (auch `by` selbst, wenn noch Karten da sind)
  const last = others[(skip - 1) % others.length];
  return ring(last)[0];
}

/** Ein Zug über act mit allen Prüfungen danach */
function move(st: State, by: string, a: Action, rng: () => number, auto = false): void {
  const b = snap(st);
  const at = `${JSON.stringify(a)} von ${by}`;
  const err = act(st, by, a, rng, auto);
  expect(err, `${at} abgelehnt`).toBeNull();
  after(st, b, by, at);
}

function after(st: State, b: Snap, by: string, at: string): void {
  const S = st.sh!;
  // Ein Tipp oder „wieder da“ ist kein Zug: Fenster und Reihenfolge bleiben
  const fresh = st.log.filter((e) => e.n > b.n && e.k.startsWith('sh') && e.k !== 'shbet');
  shCardsOk(st);
  for (const id of b.ids) {
    const P = S.P[id];
    const left = P.hand.length + P.up.length + P.down.length;
    if (S.finished.includes(id)) expect(left, `${at}: fertig mit Karten`).toBe(0);
    else expect(left, `${at}: ${id} ohne Karten, aber nicht fertig`).toBeGreaterThan(0);
    // Ein Zug fasst nur eigene Karten an
    if (id !== by) expect(own(st, id), `${at}: fremde Karten geändert`).toBe(b.own[id]);
    if (S.deck.length && !S.finished.includes(id)) expect(P.hand.length, `${at}: nicht nachgezogen`).toBeGreaterThan(2);
  }
  expect(S.finished.slice(0, b.fin.length)).toEqual(b.fin);
  expect(new Set(S.finished).size).toBe(S.finished.length);
  S.finished.forEach((id, i) => expect(st.players.find((p) => p.id === id)!.place).toBe(i + 1));

  // Stapel und Verbranntes aus dem Verlauf nachgerechnet
  let pile = b.pile;
  let burned = b.burned;
  for (const e of fresh) {
    if (e.k === 'shplay' || e.k === 'shthrow' || e.k === 'shbomb') pile = [...pile, ...e.cards];
    if (e.k === 'shpickup' || e.k === 'shblindfail') {
      expect(e.cnt, at).toBe(pile.length + (e.k === 'shblindfail' ? 1 : 0));
      pile = [];
    }
    if (e.k !== 'shburn') continue;
    expect(e.cnt, at).toBe(pile.length);
    const four = pile.slice(-4).map(rankOf);
    expect(e.four ? four.length === 4 && new Set(four).size === 1 : four.at(-1) === '10', `${at}: Verbrennen`).toBe(
      true,
    );
    burned += pile.length;
    pile = [];
  }
  // Was wirklich vorkam, zählt am Ende mit: Ohne die Lage wäre der Test nur zufällig grün
  const did = (k: LogEntry['k']): boolean => fresh.some((e) => e.k === k);
  const done = did('shdone');
  if (did('shthrow') && did('shburn')) tick(by === b.turn ? 'vierte 4 am Zug' : 'vierte 4 außer der Reihe');
  if (did('shthrow') && done) tick(by === b.turn ? 'letzte Karte im Fenster am Zug' : 'letzte Karte im Fenster');
  if (did('shbomb') && done) tick('fertig mit Bombe');
  if (did('shplay') && did('shburn') && done) tick('fertig mit Verbrennen');
  if (S.decks === 2 && did('shburn')) tick('Verbrennen mit zwei Decks');
  if (did('shblindfail')) tick('blind daneben');
  const rev = revAfter(st, b, fresh);
  expect(!!S.rev, `${at}: Richtung`).toBe(rev);
  expect(did('shturn'), `${at}: Meldung zur Richtung`).toBe(rev !== b.rev);
  if (did('shturn')) tick(done ? 'fertig mit 9 dreht' : rev ? 'dreht' : 'dreht zurück');
  if (rev && did('shplay') && fresh.some((e) => e.k === 'shplay' && rankOf(e.cards[0]) === '8')) tick('8 rückwärts');
  for (const e of fresh) {
    if (e.k === 'shplay' && e.src === 'deck') tick(did('shburn') ? 'probiert und verbrannt' : 'probiert, passt');
    if (e.k === 'shblindfail' && e.src) tick('probiert, passt nicht');
  }
  for (const e of fresh)
    if (e.k === 'shplay' && rankOf(e.cards[0]) === '8' && st.rules.sh.eight)
      tick(done ? 'fertig mit 8' : e.cards.length > 1 ? 'mehrere 8er' : 'eine 8');
  expect(S.pile, `${at}: Stapel`).toEqual(pile);
  expect(S.burned.length, `${at}: Verbranntes`).toBe(burned);

  if (st.phase === 'over') return;
  // Fenster: offen genau bei leerem Stapel und solange nur geworfene 4er darauf liegen
  if (!st.rules.sh.four) expect(S.win ?? null, at).toBeNull();
  else if (!S.pile.length) {
    expect(S.win, `${at}: Fenster fehlt`).toBeTruthy();
    if (fresh.length) expect(S.win, `${at}: Fenster nicht neu`).toMatchObject({ lock: true, by: [] });
  } else if (fresh.some((e) => e.k === 'shthrow')) expect(S.win?.id, `${at}: Fenster gewechselt`).toBe(b.win);
  else if (fresh.length) expect(S.win ?? null, `${at}: Fenster bleibt offen`).toBeNull();
  if (S.win) expect(S.pile.every((c) => rankOf(c) === '4') && S.pile.length < 4, at).toBe(true);
  expect(st.players[st.turn]?.id, `${at}: falsche Person dran`).toBe(
    fresh.length ? turnAfter(st, b, by, fresh) : b.turn,
  );
  calm(st, at);
}

/** Was in jeder ruhigen Lage einer laufenden Partie gilt */
function calm(st: State, at: string): void {
  const S = st.sh!;
  const tp = st.players[st.turn];
  expect(tp && !S.finished.includes(tp.id), `${at}: dran ist jemand Fertiges`).toBe(true);
  const c = clockTurn(st);
  expect(c.ids, `${at}: Uhr`).toEqual(tp.bot ? [] : [tp.id]);
  if (S.win?.lock) return;
  const P = S.P[tp.id];
  const row = P.hand.length ? P.hand : P.up;
  expect(!row.length || S.pile.length > 0 || row.some((x) => shCanPlay(st, rankOf(x))), `${at}: kein Zug`).toBe(true);
}

/** Ansicht: nur Offenes und Eigenes, und sie sagt dasselbe wie der Gastgeber */
function look(st: State, pid: string, at: string): void {
  tick('Ansichten');
  const v = viewFor(st, pid);
  const S = st.sh!;
  const may = new Set([...S.pile, ...Object.values(S.P).flatMap((P) => P.up), ...S.P[pid].hand]);
  const seen = cardsIn({ ...v, log: 0, last: 0 });
  expect(
    seen.filter((c) => !may.has(c) || !CARD.test(c)),
    `${at}: ${pid} sieht zu viel`,
  ).toEqual([]);
  const same = (a: Action): string | null => act(structuredClone(st), pid, a, () => 0.5)?.e ?? null;
  expect(!shCanThrow(v, pid), `${at}: Reinwerfen`).toBe(!!same({ type: 'shthrow' }));
  expect(!shCanBomb(v, pid), `${at}: Bombe`).toBe(!!same({ type: 'shbomb' }));
  expect(shTryWhy(v, pid)?.e ?? null, `${at}: Probieren`).toBe(same({ type: 'shtry' }));
  const P = S.P[pid];
  const srcs: DragKey[] = [];
  for (const from of ['hand', 'up'] as const) {
    for (const c of P[from]) {
      srcs.push({ g: 'shithead', from, cards: [c] });
      const all = P[from].filter((x) => rankOf(x) === rankOf(c));
      if (all.length > 1) srcs.push({ g: 'shithead', from, cards: all });
    }
  }
  for (let i = 0; i <= P.down.length; i++) srcs.push({ g: 'shithead', from: 'down', i });
  for (const src of srcs) {
    const s = src as Extract<DragKey, { g: 'shithead' }>;
    if (st.phase === 'swap') {
      for (const dst of dropsFor(v, pid, src)) {
        const r = dropOf(v, pid, src, dst);
        expect(r.ok && same(r.a), `${at}: Tausch ${JSON.stringify([src, dst])}`).toBeNull();
      }
      continue;
    }
    const r = dropOf(v, pid, src, { z: 'pile' });
    const a: Action =
      s.from === 'down'
        ? { type: 'shblind', i: s.i }
        : { type: 'shplay', from: s.from, idx: s.cards.map((c) => P[s.from as 'hand' | 'up'].indexOf(c)) };
    tick('Abwürfe');
    if (r.ok) expect(r.a).toEqual(a);
    expect(r.ok ? null : r.r.e, `${at}: Ziehen ${JSON.stringify(src)} von ${pid}`).toBe(same(a));
  }
}

/** Wie der Gastgeber beim Ablauf der Uhr (src/net/clock.ts) */
function timeUp(st: State, rng: () => number): void {
  const t = clockTurn(st);
  for (const id of t.ids) {
    if (!clockTurn(st).ids.includes(id)) continue;
    tick('Uhr abgelaufen');
    const from = st.n;
    noteTimeout(st, id);
    for (let i = 0; i < 12; i++) {
      const a = botDecide(viewFor(st, id, true), rng, 'normal');
      expect(a, 'KI weiß beim Ablauf nichts').not.toBeNull();
      if (st.phase === 'swap') expect(act(st, id, a!, rng, true)).toBeNull();
      else move(st, id, a!, rng, true);
      if (!t.swap || a!.type === 'shready') break;
    }
    countTimeout(st, id, from, t.swap);
  }
}

function table(g: number, rng: () => number): State {
  const n = 2 + (g % 7);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'shithead' }, rng);
  const on = (p = 0.5): boolean => rng() < p;
  const sh = { two: on(), three: on(), seven: on(), ten: on(), eight: on(), four: on(0.75), cut: on(0.7), deck5: on() };
  const neu = { nine: g % 2 === 1, luck: g % 3 === 1 };
  act(st, 'h', { type: 'rules', rules: { seats: 8, fill: false, turnSecs: 20, sh: { ...sh, ...neu } } }, rng);
  while (st.players.length < n) {
    if (on(0.6)) seatGuest(st, `g${st.players.length}`, names[st.players.length]);
    else addBot(st, rng);
  }
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return st;
}

/** Kommen, Gehen, Wechsel. Am Spiel darf sich dadurch nichts ändern, außer dass die Tauschrunde zu Ende geht */
function people(st: State, rng: () => number, fresh: () => string): void {
  const swap = st.phase === 'swap';
  const b = snap(st);
  const cards = JSON.stringify([st.sh!.deck, st.sh!.pile, st.sh!.P, st.sh!.finished, st.sh!.win, st.turn]);
  const humans = st.players.filter((p) => !p.bot);
  const guests = humans.filter((p) => p.id !== st.host);
  const r = rng();
  const who = guests[Math.floor(rng() * guests.length)];
  if (r < 0.35 && who) {
    tick(st.sh!.win ? 'gehen im Fenster' : `gehen ${st.phase}`);
    if (who.id === b.turn) tick('gehen am Zug');
    quitPlayer(st, who.id, rng);
  } else if (r < 0.8 && openSeats(st)) {
    const left = st.players.find((p) => p.bot && p.left);
    const back = left && rng() < 0.5;
    const res = seatGuest(st, fresh(), back ? left.name : names[Math.floor(rng() * names.length)]);
    expect(res).toHaveProperty('id');
    tick(`${back ? 'zurück' : 'übernehmen'} ${st.sh!.win ? 'im Fenster' : st.phase}`);
  } else if (r < 0.9 && who) {
    tick('Gastgeber geht');
    const old = st.host;
    setHost(st, who.id, 'leave');
    quitPlayer(st, old, rng);
  } else if (who) who.online = !who.online;
  if (swap && st.phase === 'play') return calm(st, 'nach der Tauschrunde');
  const now = JSON.stringify([st.sh!.deck, st.sh!.pile, st.sh!.P, st.sh!.finished, st.sh!.win, st.turn]);
  expect(now, 'Kommen oder Gehen ändert das Spiel').toBe(cards);
  if (st.phase === 'play') calm(st, 'nach Kommen oder Gehen');
}

/** Tauschrunde: alle tauschen und melden sich, dazwischen kommt und geht jemand. */
function swapRound(st: State, rng: () => number, fresh: () => string): void {
  for (let i = 0; st.phase === 'swap'; i++) {
    expect(i, 'Tauschrunde hängt').toBeLessThan(400);
    if (rng() < 0.08) people(st, rng, fresh);
    if (st.phase !== 'swap') break;
    if (rng() < 0.05) look(st, st.players[Math.floor(rng() * st.players.length)].id, 'Tauschrunde');
    const r = rng();
    if (r < 0.02) act(st, st.host, { type: 'force' }, rng);
    else if (r < 0.04) timeUp(st, rng);
    else {
      const p = st.players[Math.floor(rng() * st.players.length)];
      const a = botDecide(viewFor(st, p.id), rng, 'normal');
      const wild: Action = { type: 'shswap', h: Math.floor(rng() * 3), u: Math.floor(rng() * 3) };
      const wait = st.players.filter((x) => !x.ready).length;
      if (a) expect(act(st, p.id, !p.bot && rng() < 0.3 ? wild : a, rng)).toBeNull();
      if (wait === 1 && a?.type === 'shready' && st.players.every((x) => x.ready)) expect(st.phase).toBe('play');
    }
    shCardsOk(st);
  }
  calm(st, 'Beginn');
}

/** Eine Partie bis zum Ende */
function game(st: State, rng: () => number, fresh: () => string, at: string): boolean {
  swapRound(st, rng, fresh);
  for (let step = 0; st.phase === 'play'; step++) {
    if (step > 1500) return false;
    // Kurzer Verlauf, damit die Ansichten schnell bleiben
    st.log = st.log.slice(-25);
    const S = st.sh!;
    const pick = (): string => st.players[Math.floor(rng() * st.players.length)].id;
    if (rng() < 0.03) people(st, rng, fresh);
    if (rng() < 0.04) look(st, rng() < 0.4 ? st.players[st.turn].id : pick(), `${at}/${step}`);
    // Außer der Reihe: im Fenster mehrere nacheinander, sonst eine Bombe
    for (const p of st.players.slice().sort(() => rng() - 0.5)) {
      if (st.phase !== 'play') break;
      const a: Action | null = shCanThrow(st, p.id)
        ? { type: 'shthrow' }
        : shCanBomb(st, p.id)
          ? { type: 'shbomb' }
          : null;
      if (!a || rng() < 0.4) continue;
      move(st, p.id, a, rng);
      tick(a.type);
    }
    if (st.phase !== 'play') break;
    const done = st.players.find((p) => S.finished.includes(p.id) && !S.bets?.[p.id]);
    if (done && rng() < 0.3) {
      const a = botBet(viewFor(st, done.id), rng);
      if (a) move(st, done.id, a, rng);
    }
    const tp = st.players[st.turn];
    if (S.win?.lock) {
      if (rng() < 0.1) look(st, pick(), `${at}/${step} Sperre`);
      expect(act(structuredClone(st), tp.id, { type: 'shplay', from: 'hand', idx: [0] }, rng)?.e).toBeTruthy();
      move(st, st.host, { type: 'shunlock', id: S.win.id }, rng, true);
      continue;
    }
    const P = S.P[tp.id];
    if (!P.hand.length && !P.up.length) tick('blind');
    const r = rng();
    if (!tp.bot && r < 0.1) timeUp(st, rng);
    else if (!tp.bot && tp.id !== st.host && r < 0.2) {
      // Der Gastgeber überspringt, wer offline ist
      const b = snap(st);
      const was = tp.online;
      tp.online = false;
      expect(act(st, st.host, { type: 'skip' }, rng)).toBeNull();
      tp.online = was;
      after(st, b, tp.id, 'skip');
    } else if (tp.bot && r < 0.02) {
      const b = snap(st);
      fallbackMove(st, tp.id, rng);
      after(st, b, tp.id, 'Ersatzzug');
    } else {
      let a = botDecide(viewFor(st, tp.id), rng, 'normal')!;
      // Wer nur noch die Hand hat, hebt 4er bis zuletzt auf, sonst kommt die letzte Karte im Fenster nie vor
      const rest = P.up.length || P.down.length ? [] : P.hand.flatMap((c, i) => (rankOf(c) === '4' ? [] : [i]));
      const keep = rest.filter((i) => shCanPlay(st, rankOf(P.hand[i])));
      if (rest.length < P.hand.length && keep.length) {
        const top = rankOf(P.hand[keep[0]]);
        a = { type: 'shplay', from: 'hand', idx: keep.filter((i) => rankOf(P.hand[i]) === top) };
      }
      // Menschen spielen auch mal irgendetwas Erlaubtes oder nehmen freiwillig auf
      if (!tp.bot && r > 0.85) {
        const from = P.hand.length ? 'hand' : 'up';
        const ok = P[from].flatMap((c, i) => (shCanPlay(st, rankOf(c)) ? [i] : []));
        if (S.pile.length && r > 0.98) a = { type: 'shpickup' };
        else if (ok.length) a = { type: 'shplay', from, idx: [ok[Math.floor(rng() * ok.length)]] };
      }
      move(st, tp.id, a, rng);
    }
  }
  return true;
}

function ending(st: State, before: State['players'], at: string): void {
  const S = st.sh!;
  const n = st.players.length;
  expect(st.phase, at).toBe('over');
  expect(S.finished.length, at).toBe(n - 1);
  const loser = st.players.find((p) => !S.finished.includes(p.id))!;
  expect(S.shithead).toBe(loser.id);
  // Frage 110: Wer sich auf den Platz einer fertigen KI setzt, erbt ihren Sieg nicht
  const erster = st.players.find((p) => p.id === S.finished[0])!;
  expect(st.winner).toBe(erster.late ? null : erster.id);
  expect(st.result).toMatchObject({ ranking: S.finished, shithead: loser.id });
  expect(st.players.map((p) => p.place).sort((a, b) => a! - b!)).toEqual(st.players.map((_, i) => i + 1));
  expect(st.reigns?.shithead).toMatchObject({ win: st.winner, lose: loser.id });
  expect(st.sh!.win ?? null).toBeNull();
  expect(st.turn).toBe(-1);
  for (const p of st.players) {
    const res = resultOf(viewFor(st, p.id), 'ABCD')!;
    expect(res.place, at).toBe(p.late ? 0 : p.place);
    expect(res.of).toBe(n);
  }
  expect(before.length).toBe(n);
  const kinds = st.log.map((e) => e.k);
  expect(kinds[kinds.lastIndexOf('shend') - 1]).toBe('shdone');
}

it('Zufallspartien mit Kommen und Gehen: Karten, Reihenfolge, Fenster, Ansicht und Ende stimmen', () => {
  let long = 0;
  let games = 0;
  // Mehr Tische für eine gründliche Suche: SH_TISCHE=400
  const tables = Number(process.env.SH_TISCHE ?? 42);
  for (let g = 0; g < tables; g++) {
    const rng = rngF(31000 + g * 13);
    const st = table(g, rng);
    let id = 0;
    const fresh = (): string => `n${g}-${id++}`;
    for (let k = 0; k < 1 + (g % 2); k++) {
      const at = `Tisch ${g}, Partie ${k}`;
      const before = st.players.slice();
      let ok: boolean;
      try {
        ok = game(st, rng, fresh, at);
        if (ok) ending(st, before, at);
      } catch (e) {
        (e as Error).message = `${at}: ${(e as Error).message}\n${JSON.stringify(st.rules.sh)}`;
        throw e;
      }
      if (!ok) {
        long++;
        break;
      }
      games++;
      // Weiter zur nächsten Partie, manchmal mit Revanche
      if (rng() < 0.3) act(st, st.sh!.shithead!, { type: 'rematch', bot: true }, rng);
      st.players.forEach((p) => (p.online = true));
      for (const p of st.players) if ((st.phase as string) === 'over') act(st, p.id, { type: 'ready' }, rng);
      expect(st.phase, `${at}: nächste Partie beginnt nicht`).toBe('swap');
    }
  }
  console.log('Shithead mit Kommen und Gehen', { games, long, ...count });
  expect(long).toBeLessThan(tables / 10);
  const neu = ['dreht', 'dreht zurück', '8 rückwärts', 'probiert, passt', 'probiert, passt nicht'];
  expect(neu.filter((k) => !count[k])).toEqual([]);
});
