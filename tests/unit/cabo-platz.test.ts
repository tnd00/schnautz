/*
 * W119: Verlauf und Meldung in Spicker nennen, welche Karte getauscht oder angesehen wurde. Wer den Tisch nicht sieht,
 * erfährt es sonst nie. Die Zahl steht im Eintrag, denn Reihen werden später kürzer.
 */
import { expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { Card, LogEntry, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { logLine } from '../../src/ui/render/log';
import { App } from '../../src/ui/app';
import { sanitizeView } from '../../src/net/sanitize-view';
import { rngF } from './helpers';

function table(): State {
  const rng = rngF(7);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'cabo' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, cb: { king: true } } }, rng);
  addPlayer(st, 'a', 'Tom');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  for (const p of st.players) act(st, p.id, { type: 'cblook', ids: st.cb!.P[p.id].slice(0, 2).map((s) => s.id) });
  return st;
}

/** Zieht genau diese Karte vom Stapel (nötigenfalls gegen die aus einer Reihe getauscht) */
function draw(st: State, c: Card): string {
  const C = st.cb!;
  const pid = st.players[st.turn].id;
  const slot = Object.values(C.P)
    .flat()
    .find((s) => s.c === c);
  if (slot) slot.c = C.deck.shift()!;
  C.deck = [...C.deck.filter((x) => x !== c), c];
  expect(act(st, pid, { type: 'cbdraw', from: 'deck' })).toBeNull();
  return pid;
}

/** Der Satz bei einer dritten Person, wie er aus dem Netz ankommt */
function satz(st: State, k: LogEntry['k']): string {
  const v = viewFor(st, 'h');
  sanitizeView(v);
  App.me = 'x';
  const e = v.log.filter((x) => x.k === k).at(-1)!;
  return String(logLine(v, e)?.[1] ?? '').replace(/<[^>]*>/g, '');
}

const other = (pid: string): string => (pid === 'h' ? 'a' : 'h');

it('nennt die Karte beim Tauschen, Ansehen, Ausspionieren, Blindtausch und mit dem König', () => {
  const st = table();
  const C = st.cb!;
  let p = draw(st, 'C2');
  expect(act(st, p, { type: 'cbswap', ids: [C.P[p][2].id] })).toBeNull();
  expect(satz(st, 'cbswap')).toMatch(/tauscht die 3\. Karte ein und wirft .+ ab\./);

  p = draw(st, 'C7');
  act(st, p, { type: 'cbdiscard' });
  expect(act(st, p, { type: 'cbpeek', id: C.P[p][3].id })).toBeNull();
  expect(satz(st, 'cbpeek')).toContain('schaut sich die 4. eigene Karte an.');

  p = draw(st, 'C9');
  act(st, p, { type: 'cbdiscard' });
  expect(act(st, p, { type: 'cbspy', to: other(p), id: C.P[other(p)][1].id })).toBeNull();
  expect(satz(st, 'cbspy')).toContain('aus (2. Karte).');

  p = draw(st, 'CQ');
  act(st, p, { type: 'cbdiscard' });
  expect(act(st, p, { type: 'cbblind', id: C.P[p][0].id, to: other(p), oid: C.P[other(p)][2].id })).toBeNull();
  expect(satz(st, 'cbblind')).toContain('(1. gegen 3.).');

  p = draw(st, 'SK');
  act(st, p, { type: 'cbdiscard' });
  expect(act(st, p, { type: 'cbking', id: C.P[p][1].id, to: other(p), oid: C.P[other(p)][3].id })).toBeNull();
  expect(satz(st, 'cbking')).toContain('an (2. und 4.).');
});

it('ein Gastgeber kann über die Zahl keinen Text einschleusen', () => {
  const st = table();
  const p = draw(st, 'C2');
  act(st, p, { type: 'cbswap', ids: [st.cb!.P[p][2].id] });
  Object.assign(st.log.at(-1)!.k === 'cbswap' ? st.log.at(-1)! : st.log.find((e) => e.k === 'cbswap')!, {
    at: '<img src=x>',
  });
  expect(satz(st, 'cbswap')).not.toContain('img');
});
