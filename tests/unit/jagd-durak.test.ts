/*
 * Durak über echte Aktionen mit allem, was am Tisch dazwischenkommt: Leute gehen, kommen zurück, übernehmen eine KI,
 * die Uhr läuft ab, jemand ist offline, der Gastgeber wechselt, der Stand wird gespeichert und geladen. Nach jedem
 * Zug gelten feste Aussagen. Was durak.test.ts, tisch-durak-wache.test.ts und kaputte-zuege.test.ts schon prüfen
 * (Partien ohne Kommen und Gehen, angebotene Knöpfe, kaputte Werte), steht hier nicht noch einmal.
 */
import { strict as assert } from 'node:assert';
import { afterEach, describe, expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { abortRanking } from '../../src/game/abort';
import { act, fallbackMove } from '../../src/game/actions';
import { rankOf } from '../../src/game/cards';
import { clockTurn, countTimeout, noteTimeout } from '../../src/game/clock';
import { dropOf, type DropKey } from '../../src/game/drop';
import { dkLive, dkWaiting, dkWhyNot } from '../../src/game/durak';
import { quitPlayer } from '../../src/game/flow';
import { handHost, seatGuest } from '../../src/game/seats';
import { addPlayer, newState, pIdx } from '../../src/game/state';
import type { Action, Card, DkState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { dkBtnState, type DkBtn } from '../../src/ui/render/durak';
import { rngF } from './helpers';

const IDS = ['h', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];
const clone = <T>(x: T): T => structuredClone(x);
/** Stand zum Ausprobieren, ohne Verlauf (der macht das Kopieren teuer und zählt für keinen Zug) */
const spare = (st: State): State => clone({ ...st, log: [] });
const seat = (st: State, id: string) => st.players[pIdx(st, id)];

function start(n: number, seed: number, transfer: boolean, bots = 0): { st: State; rng: () => number } {
  const rng = rngF(seed);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'durak' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 20, seats: Math.max(2, n), fill: false, dk: { transfer } } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], `P${i}`);
  assert.equal(act(st, 'h', { type: 'start' }, rng), null);
  st.players.slice(n - bots).forEach((p) => p.id !== 'h' && (p.bot = true));
  return { st, rng };
}

/** Jede Karte genau einmal: Stapel, Tisch und Hände, der Rest liegt als Zahl auf dem Bito */
function cardsOk(st: State): void {
  const D = st.dk!;
  const all = [...D.deck, ...D.table.flatMap((p) => (p.d ? [p.a, p.d] : [p.a])), ...Object.values(D.P).flat()];
  assert.equal(all.length + D.discard, D.size, 'Kartenzahl');
  assert.equal(new Set(all).size, all.length, 'doppelte Karten');
}

/** Alles, was jemand an seinen Karten versuchen kann: einzeln und als Bündel gleicher Werte */
function tries(st: State, pid: string): { a: Action; cards: Card[]; btn: DkBtn; pair?: number }[] {
  const D = st.dk!;
  const hand = D.P[pid];
  const sets: Card[][] = hand.map((c) => [c]);
  const by = new Map<string, Card[]>();
  hand.forEach((c) => by.set(rankOf(c), [...(by.get(rankOf(c)) ?? []), c]));
  by.forEach((cs) => {
    for (let k = 2; k <= cs.length; k++) sets.push(cs.slice(0, k));
  });
  return sets.flatMap((cards) => {
    const idx = cards.map((c) => hand.indexOf(c));
    return [
      { a: { type: 'dkattack', idx, cards }, cards, btn: 'dkgo' },
      { a: { type: 'dktransfer', idx, cards }, cards, btn: 'dktransfer' },
      ...(cards.length > 1
        ? []
        : D.table.map((p, i) => ({
            a: { type: 'dkdefend', a: i, i: idx[0], ac: p.a, c: cards[0] } as Action,
            cards,
            btn: 'dkbeat' as const,
            pair: i,
          }))),
    ] as ReturnType<typeof tries>;
  });
}

/** Karte am Tisch, Knopf, Abwurf und Gastgeber sagen dasselbe, auch bei dem, was nicht geht */
function sameAnswer(st: State, pid: string): void {
  const v = viewFor(st, pid);
  const D = st.dk!;
  App.me = pid;
  const goes = new Set<Card>();
  for (const { a, cards, btn, pair } of tries(st, pid)) {
    const r = act(spare(st), pid, a, rngF(1));
    const at = `${pid} ${JSON.stringify(a)} -> ${JSON.stringify(r)}`;
    if (!r && cards.length === 1) goes.add(cards[0]);
    App.ds = { idx: cards.map((c) => D.P[pid].indexOf(c)), pair: pair ?? null };
    const b = dkBtnState(v, btn);
    // Ohne gewählten Angriff darf „Schlagen“ mehr verlangen, mit einem falschen den richtigen nehmen
    if (btn !== 'dkbeat') assert.deepEqual(b.why, r, `Knopf ${btn}: ${at}`);
    else if (!r) assert.ok(b.ok, `Knopf ${btn}: ${at}`);
    const dst: DropKey = pair != null ? { z: 'pair', i: pair } : { z: btn === 'dkgo' ? 'table' : 'transfer' };
    const drop = dropOf(v, pid, { g: 'durak', cards }, dst);
    assert.equal(drop.ok, !r, `Abwurf ${JSON.stringify(dst)}: ${at} gegen ${JSON.stringify(drop)}`);
  }
  for (const c of D.P[pid]) assert.equal(!dkWhyNot(v, pid, c), goes.has(c), `dkWhyNot ${c} von ${pid}`);
  App.ds = { idx: [], pair: null };
  const pass = act(spare(st), pid, { type: 'dkpass' }, rngF(1));
  if (!D.done.includes(pid) && D.P[pid].length) assert.deepEqual(dkBtnState(v, 'dkpass').why, pass, `Passen ${pid}`);
}

/** Wer wartet, hat einen erlaubten Zug, KI und Ersatzzug bringen die Partie weiter */
function waitOk(st: State): void {
  const ids = dkWaiting(st);
  assert.ok(ids.length, 'die Partie wartet auf niemanden');
  assert.ok(ids.includes(st.players[st.turn]?.id), 'st.turn zeigt auf jemanden, auf den niemand wartet');
  const people = ids.filter((id) => !seat(st, id).bot);
  assert.deepEqual([...clockTurn(st).ids].sort(), [...people].sort(), 'Uhr');
  for (const id of ids) {
    assert.ok(dkLive(st, id) && st.dk!.P[id].length, `${id} hat keine Karten`);
    const w = spare(st);
    fallbackMove(w, id);
    assert.notDeepEqual(w.last, st.last, `Ersatzzug von ${id} ändert nichts`);
    const a = botDecide(viewFor(st, id, true), rngF(st.n), 'normal');
    assert.ok(a, `KI für ${id} weiß nichts`);
    assert.equal(act(spare(st), id, a, rngF(1)), null, `KI-Zug ${JSON.stringify(a)}`);
  }
}

/** Außerhalb des Verlaufs stehen nur eigene und offene Karten in der Ansicht, im Verlauf nur, was offen lag */
function secretOk(st: State, open: Set<string>): void {
  const D = st.dk!;
  for (const p of st.players) {
    const { log, last, ...rest } = viewFor(st, p.id);
    const mine = new Set<string>([...D.P[p.id], D.trump, ...D.table.flatMap((x) => (x.d ? [x.a, x.d] : [x.a]))]);
    const seen = (x: unknown): string[] => JSON.stringify(x).match(/(?<=")[SHDC](?:\d+|[ABDK])(?=")/g) ?? [];
    seen({ ...rest, me: '', name: '' }).forEach((c) => assert.ok(mine.has(c), `${p.id} sieht ${c}`));
    seen([log, last]).forEach((c) => assert.ok(open.has(c) || c === D.trump, `Verlauf zeigt ${c}`));
  }
}

/** Nach dem Ende eines Angriffs: Nachziehen, Fertige und der nächste Angriff, unabhängig nachgerechnet */
function nextBoutOk(was: State, now: State, a: Action, pid: string): void {
  const D0 = was.dk!;
  const D1 = now.dk!;
  const ids = was.players.map((p) => p.id);
  const live = ids.filter((id) => !D0.finished.includes(id));
  const after = (id: string, among: string[]): string => {
    const i = ids.indexOf(id);
    return [...ids.slice(i + 1), ...ids.slice(0, i)].find((x) => among.includes(x)) ?? id;
  };
  const hands: Record<string, Card[]> = clone(D0.P);
  const played: Card[] =
    a.type === 'dkattack' ? (a.cards ?? a.idx.map((i) => D0.P[pid][i])) : a.type === 'dkdefend' ? [D0.P[pid][a.i]] : [];
  if (a.type === 'dkdefend' && a.c) played.splice(0, 1, a.c);
  hands[pid] = hands[pid].filter((c) => !played.includes(c));
  const taken = now.log.filter((e) => e.n > was.n).some((e) => e.k === 'dkpickup');
  if (taken) hands[D0.def].push(...D0.table.flatMap((p) => (p.d ? [p.a, p.d] : [p.a])), ...played);
  const deck = [...D0.deck];
  const first = ids.indexOf(D0.att);
  const order = [...ids.slice(first), ...ids.slice(0, first)].filter((id) => live.includes(id) && id !== D0.def);
  for (const id of [...order, D0.def]) while (hands[id].length < 6 && deck.length) hands[id].push(deck.pop()!);
  for (const id of ids) assert.deepEqual([...D1.P[id]].sort(), [...hands[id]].sort(), `Hand von ${id}`);
  const out = deck.length ? [] : live.filter((id) => !hands[id].length);
  assert.deepEqual(D1.finished, [...D0.finished, ...out], 'fertig');
  out.forEach((id) => assert.equal(seat(now, id).place, D0.finished.length + 1, `Platz von ${id}`));
  const left = live.filter((id) => !out.includes(id));
  if (left.length < 2) {
    assert.equal(now.phase, 'over');
    assert.equal(D1.durak, left[0] ?? null, 'Durak');
    return;
  }
  const att = !taken && left.includes(D0.def) ? D0.def : after(D0.def, left);
  assert.deepEqual([D1.att, D1.def], [att, after(att, left)], 'nächster Angriff');
  assert.equal(D1.limit, Math.min(6, hands[D1.def].length), 'Grenze');
}

/** Ende: genau ein Durak oder keiner, Plätze lückenlos, Krone und Bilanz nur für einen alleinigen Ersten */
function endOk(st: State): void {
  const D = st.dk!;
  const n = st.players.length;
  assert.equal(D.finished.length, D.durak ? n - 1 : n);
  st.players.forEach((p) => assert.ok(p.place >= 1 && p.place <= n, `Platz ${p.place}`));
  const first = st.players.filter((p) => p.place === 1);
  assert.equal(st.winner, first.length === 1 ? first[0].id : null);
  if (D.durak) assert.equal(seat(st, D.durak).place, n);
  const ks = st.log.map((e) => e.k);
  assert.ok(ks.lastIndexOf('dkend') > ks.lastIndexOf('dkout'), 'dkend vor dkout');
}

/** Wie timeUp in src/net/clock.ts */
function timeUp(st: State, rng: () => number): void {
  const bout = st.dk!.bout;
  for (const id of clockTurn(st).ids) {
    if (st.dk!.bout !== bout || !clockTurn(st).ids.includes(id)) continue;
    const from = st.n;
    const afk = seat(st, id).afk ?? 0;
    noteTimeout(st, id);
    const a = botDecide(viewFor(st, id, true), rng, 'normal')!;
    assert.equal(act(st, id, a, rng, true), null);
    countTimeout(st, id, from, false);
    if (a.type === 'dkpass') assert.equal(seat(st, id).afk ?? 0, afk, 'nur gepasst zählt als Ablauf');
  }
}

describe('Durak mit Kommen und Gehen', () => {
  afterEach(() => {
    App.me = '';
    App.ds = { idx: [], pair: null };
  });

  it('Zufallspartien: Karten, Warten, Geheimnis, Nachziehen, nächster Angriff und Ende stimmen immer', () => {
    const seen: Record<string, number> = {};
    const count = (k: string): void => void (seen[k] = (seen[k] ?? 0) + 1);
    for (let g = 0; g < Number(process.env.JAGD_N ?? 40); g++) {
      const n = 2 + (g % 7);
      const made = start(n, 4000 + g, g % 3 !== 0, g % 4);
      const rng = made.rng;
      let st = made.st;
      let names = 0;
      const open = new Set<string>();
      const log: string[] = [];
      try {
        for (let games = 0; games < 2; games++) {
          open.clear();
          let guard = 0;
          while (st.phase === 'play' && guard++ < 3000) {
            const D = st.dk!;
            const r = rng();
            const any = st.players[Math.floor(rng() * st.players.length)];
            const guests = st.players.filter((p) => !p.bot && p.id !== st.host);
            const role = any.id === D.def ? 'def' : any.id === D.att ? 'att' : 'mit';
            if (r < 0.03 && guests.length) {
              const p = guests[Math.floor(rng() * guests.length)];
              log.push(`geht ${p.id}`);
              count(`geht ${p.id === D.def ? 'def' : dkWaiting(st).includes(p.id) ? 'wartend' : 'sonst'}`);
              quitPlayer(st, p.id, rng);
            } else if (r < 0.06) {
              const back = st.players.find((p) => p.bot && p.left);
              const name = back && rng() < 0.5 ? back.name : `Neu${++names}`;
              const s = seatGuest(st, `p-neu${names}`, name);
              log.push(`kommt ${name} ${JSON.stringify(s)}`);
              count('id' in s ? `kommt ${dkWaiting(st).includes(s.id) ? 'wartend' : 'sonst'}` : 'voll');
            } else if (r < 0.09) {
              log.push('Uhr');
              count('Uhr');
              D.table.forEach((p) => [p.a, p.d].forEach((c) => c && open.add(c)));
              timeUp(st, rng);
            } else if (r < 0.11 && any.id !== st.host && !any.bot) {
              any.online = !any.online;
              if (!any.online) act(st, st.host, { type: 'skip' }, rng);
              log.push(`offline ${any.id}`);
              count(`offline ${role}`);
            } else if (r < 0.12) {
              const old = st.host;
              const to = guests.find((p) => p.online);
              if (to && !handHost(st, old, to.id)) {
                quitPlayer(st, old, rng);
                log.push(`Gastgeber ${to.id}`);
                count('Gastgeber');
              }
            } else if (r < 0.14) st = JSON.parse(JSON.stringify(st)) as State;
            else if (r < 0.16 && D.finished.length) {
              const by = D.finished[Math.floor(rng() * D.finished.length)];
              if (!act(st, by, { type: 'shbet', on: any.id }, rng)) count('Tipp');
            } else {
              // Wer dran ist, meist wie die KI, sonst irgendein erlaubter Zug von irgendwem
              const ids = dkWaiting(st);
              let pid = ids[Math.floor(rng() * ids.length)];
              let a = botDecide(viewFor(st, pid, true), rng, 'normal')!;
              if (rng() < 0.35) {
                const live = st.players.filter((p) => dkLive(st, p.id));
                const who = rng() < 0.5 ? pid : live[Math.floor(rng() * live.length)].id;
                const all = tries(st, who);
                const from = Math.floor(rng() * all.length);
                const t = [...all.slice(from), ...all.slice(0, from)].find((x) => !act(spare(st), who, x.a, rngF(1)));
                if (t) [pid, a] = [who, t.a];
              }
              const was = clone(st);
              log.push(`${pid} ${JSON.stringify(a)}`);
              assert.equal(act(st, pid, a, rng), null, 'erlaubter Zug abgelehnt');
              if (a.type === 'dktransfer') {
                count('geschoben');
                if (st.dk!.def === st.dk!.att) count('zurück zum Angreifer');
              }
              if (st.dk!.bout !== was.dk!.bout || st.phase === 'over') nextBoutOk(was, st, a, pid);
            }
            // Offen lag, was der Verlauf an Karten nennt, solange jede davon wirklich vom Zug kam
            st.log.forEach((e) => {
              if (e.k === 'dkattack' || e.k === 'dktransfer') e.cards.forEach((c) => open.add(c));
              if (e.k === 'dkdefend') [e.a, e.d].forEach((c) => open.add(c));
            });
            cardsOk(st);
            if (st.phase !== 'play') break;
            waitOk(st);
            if (guard % 4 === 0) secretOk(st, open);
            if (guard % 5 === 0 && dkLive(st, any.id)) sameAnswer(st, any.id);
            // Abbruch um Coins: Wer zusammen fertig wurde, teilt sich den Platz auch hier
            const rk = abortRanking(st, st.host).filter(([id]) => id !== st.host && D.finished.includes(id));
            for (const [x, px] of rk)
              for (const [y, py] of rk)
                if (seat(st, x).place === seat(st, y).place && px !== py) count(`ABBRUCH teilt nicht`);
          }
          assert.equal(st.phase, 'over', 'die Partie endet nicht');
          endOk(st);
          count(st.dk!.durak ? 'Durak' : 'unentschieden');
          if (games) break;
          // Nächste Partie, manchmal als Revanche. Der Durak wird zuerst angegriffen, wenn er noch da ist
          const lose = st.dk!.durak;
          if (lose && rng() < 0.7) act(st, lose, { type: 'rematch', bot: true }, rng);
          st.players.forEach((p) => (p.online = true));
          for (let k = 0; k < 2 && st.phase === 'over'; k++) st.players.forEach((p) => act(st, p.id, { type: 'ready' }, rng));
          assert.equal(st.phase, 'play', 'nächste Partie beginnt nicht');
          if (lose) assert.equal(st.dk!.def, lose, 'der Durak wird zuerst angegriffen');
          cardsOk(st);
        }
      } catch (e) {
        const D = st.dk as DkState;
        console.log(`Partie ${g}, n=${n}\n${log.slice(-14).join('\n')}\n${JSON.stringify({ ...D, deck: D.deck.length })}`);
        throw e;
      }
    }
    console.log('jagd-durak', JSON.stringify(seen));
    expect(seen['ABBRUCH teilt nicht'] ?? 0).toBe(0);
  }, 90_000);
});
