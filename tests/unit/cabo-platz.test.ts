/*
 * W119: Verlauf und Meldung in Spicker nennen, welche Karte getauscht oder angesehen wurde. Wer den Tisch nicht sieht,
 * erfährt es sonst nie. Die Zahl steht im Eintrag, denn Reihen werden später kürzer.
 */
import { expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { Card, CbRules, LogEntry, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { logLine } from '../../src/ui/render/log';
import { App } from '../../src/ui/app';
import { sanitizeView } from '../../src/net/sanitize-view';
import { rngF } from './helpers';

function table(n = 2, cb: Partial<CbRules> = {}): State {
  const rng = rngF(7);
  const st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'cabo' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, cb: { king: true, ...cb } } }, rng);
  addPlayer(st, 'a', 'Tom');
  if (n > 2) addPlayer(st, 'b', 'Lena');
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
function satz(st: State, k: LogEntry['k'], me = 'x'): string {
  const v = viewFor(st, 'h');
  sanitizeView(v);
  App.me = me;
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

  p = draw(st, 'CB');
  act(st, p, { type: 'cbdiscard' });
  expect(act(st, p, { type: 'cbblind', id: C.P[p][0].id, to: other(p), oid: C.P[other(p)][2].id })).toBeNull();
  expect(satz(st, 'cbblind')).toContain('(1. gegen 3.).');

  p = draw(st, 'SK');
  act(st, p, { type: 'cbdiscard' });
  expect(act(st, p, { type: 'cbking', id: C.P[p][1].id, to: other(p), oid: C.P[other(p)][3].id })).toBeNull();
  expect(satz(st, 'cbking')).toContain('an (2. und 4.).');
});

it('nennt beim Tausch zweier fremder Karten beide Leute mit Platz, und wer mit fünf Karten beginnt', () => {
  const st = table(3, { among: true });
  const C = st.cb!;
  const p = draw(st, 'CB');
  act(st, p, { type: 'cbdiscard' });
  const [von, zu] = st.players.map((x) => x.id).filter((id) => id !== p);
  const name = (id: string): string => st.players.find((x) => x.id === id)!.name;
  expect(act(st, p, { type: 'cbblind', from: von, id: C.P[von][0].id, to: zu, oid: C.P[zu][2].id })).toBeNull();
  expect(satz(st, 'cbblind')).toBe(
    `${name(p)} tauscht blind eine Karte von ${name(von)} gegen eine von ${name(zu)} (1. gegen 3.).`,
  );
  // Betroffen sind beide, wer tauscht, liest die eigene Fassung
  expect(satz(st, 'cbblind', von)).toContain(
    `eine Karte von dir gegen eine von ${name(zu)} (1. gegen 3.). Hoffentlich`,
  );
  expect(satz(st, 'cbblind', zu)).toContain(
    `eine Karte von ${name(von)} gegen eine von dir (1. gegen 3.). Hoffentlich`,
  );
  expect(satz(st, 'cbblind', p)).toMatch(/^Du tauschst blind eine Karte von .+\(1\. gegen 3\.\)\.$/);
  // Ein Gastgeber schleust auch über die neuen Felder nichts ein
  for (const x of [{ from: '<img src=x>' }, { fn: '<img src=x>' }]) {
    const v = structuredClone(viewFor(st, 'h'));
    Object.assign(v.log.at(-1)!, x);
    const ok = sanitizeView(v);
    expect(ok, JSON.stringify(x)).toBe(!('from' in x));
    if (ok) expect(String(logLine(v, v.log.at(-1)!)?.[1])).not.toContain('<img');
  }

  st.log.push({ k: 'cbdeal', r: 2, start: p, five: von, n: ++st.n } as LogEntry);
  expect(satz(st, 'cbdeal')).toBe(`Runde 2 · ${name(p)} fängt an, ${name(von)} startet mit fünf Karten`);
  expect(satz(st, 'cbdeal', von)).toBe(`Runde 2 · ${name(p)} fängt an, du startest mit fünf Karten`);
  Object.assign(st.log.at(-1)!, { five: '<img src=x>' });
  expect(sanitizeView(structuredClone(viewFor(st, 'h')))).toBe(false);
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
