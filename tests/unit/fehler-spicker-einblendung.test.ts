/*
 * Frühere Fehler bei Spicker (66ec0f6): Eine Einblendung blieb am Platz stehen, obwohl dort schon eine andere Karte lag,
 * und eine Auswahl zeigte auf eine Karte, die es nicht mehr gab. Gespielt wird die echte Partie, geprüft wird, was das
 * eigene Gerät danach zeigt. Den eigenen Tausch und das Neuladen prüft tisch-cabo.test.ts.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, CbRules, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { cbSyncReveal, cbSyncSelection, resetCaboUI } from '../../src/ui/cabo/input';
import { setFrameOpen } from '../../src/ui/frame-pause';
import { cbSeen } from '../../src/ui/render/cabo';
import { rngF } from './helpers';

const zug = (st: State, pid: string, a: Action): void => expect(act(st, pid, a, rngF(5))).toBeNull();

/** Spicker mit h, a und b, h fängt an, angesehen hat noch niemand */
function tisch(namen: string[], cb: Partial<CbRules> = {}): State {
  const st = newState('h', 'Mia');
  zug(st, 'h', { type: 'game', game: 'cabo' });
  zug(st, 'h', { type: 'rules', rules: { cb } });
  for (const id of namen) addPlayer(st, id, id.toUpperCase());
  zug(st, 'h', { type: 'start' });
  st.cb!.start = 'h';
  return st;
}
const ansehen = (st: State, pid: string): void =>
  zug(st, pid, { type: 'cblook', ids: st.cb!.P[pid].slice(0, 2).map((s) => s.id) });

/** Zwei Karten im ganzen Spiel tauschen, so bleibt jede einmalig */
function tausche(st: State, a: Card, b: Card): void {
  const C = st.cb!;
  const um = (c: Card): Card => (c === a ? b : c === b ? a : c);
  C.deck = C.deck.map(um);
  C.pile = C.pile.map(um);
  for (const row of Object.values(C.P)) for (const x of row) x.c = um(x.c);
}
/** Vom Stapel `c` ziehen und gleich ablegen */
function ablegen(st: State, pid: string, c: Card): void {
  tausche(st, c, st.cb!.deck.at(-1)!);
  zug(st, pid, { type: 'cbdraw', from: 'deck' });
  zug(st, pid, { type: 'cbdiscard' });
}

/** Neue Ansicht am Gerät von App.me, wie applyView */
function neu(st: State): void {
  const prev = App.view;
  const v = viewFor(st, App.me);
  App.view = v;
  cbSyncSelection(prev, v);
  cbSyncReveal(prev, v, prev ? v.log.filter((e) => !prev.log.some((x) => x.n === e.n)) : []);
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  // Offener Rahmen: Der Hinweis zur Merkpause braucht den Bildschirm und bleibt so weg
  setFrameOpen(true);
  resetCaboUI();
  Object.assign(App, { view: null, zerHide: '', busy: false });
});
afterEach(() => {
  resetCaboUI();
  setFrameOpen(false);
  Object.assign(App, { me: '', view: null });
  vi.useRealTimers();
});

it('Tauscht jemand anderes meine eben angesehene Karte blind weg, zeigt mein Platz sie nicht mehr', () => {
  const st = tisch(['a', 'b']);
  App.me = 'a';
  neu(st);
  const [weg, bleibt] = st.cb!.P.a;
  ansehen(st, 'a');
  const alt = weg.c;
  neu(st);
  expect([cbSeen('a', weg.id), cbSeen('a', bleibt.id)]).toEqual([alt, bleibt.c]);
  ansehen(st, 'h');
  ansehen(st, 'b');
  // Den Buben erst jetzt aus dem Stapel holen, damit er keine gezeigte Karte war
  const bube = st.cb!.deck.find((c) => /^.B$/.test(c))!;
  ablegen(st, 'h', bube);
  neu(st);
  zug(st, 'h', { type: 'cbblind', id: st.cb!.P.h[0].id, to: 'a', oid: weg.id });
  neu(st);
  expect(weg.c).not.toBe(alt);
  expect(cbSeen('a', weg.id)).toBeNull();
  // Was nicht getauscht wurde, bleibt bis zum Ablauf sichtbar
  expect(cbSeen('a', bleibt.id)).toBe(bleibt.c);
});

it('In der nächsten Runde zeigt ein Platz mit gleicher Nummer keine Karte der alten Runde', () => {
  const st = tisch(['a']);
  App.me = 'h';
  neu(st);
  ansehen(st, 'h');
  ansehen(st, 'a');
  neu(st);
  const sid = st.cb!.P.h[3].id;
  const alt = st.cb!.P.h[3].c;
  // Mit der Sieben eine eigene Karte ansehen, dann ist die Runde ganz schnell vorbei
  ablegen(
    st,
    'h',
    st.cb!.deck.find((c) => /^.7$/.test(c))!,
  );
  zug(st, 'h', { type: 'cbpeek', id: sid });
  neu(st);
  zug(st, 'a', { type: 'cbcabo' });
  ablegen(
    st,
    'h',
    st.cb!.deck.find((c) => /^.[2-6]$/.test(c))!,
  );
  expect(st.phase).toBe('end');
  neu(st);
  expect(cbSeen('h', sid)).toBe(alt);
  zug(st, 'h', { type: 'force' });
  neu(st);
  expect([st.phase, st.round]).toEqual(['peek', 2]);
  expect(st.cb!.P.h.map((s) => s.id)).toContain(sid);
  expect(cbSeen('h', sid)).toBeNull();
});

it('Wird die gewählte fremde Karte weggeschnappt, ist sie nicht mehr gewählt, meine eigene schon', () => {
  const st = tisch(['a', 'b'], { snap: true, steal: true });
  for (const p of st.players) ansehen(st, p.id);
  // Gleicher Wert wie der Bube, den h gleich ablegt
  tausche(st, 'HB', st.cb!.P.b[0].c);
  ablegen(st, 'h', 'SB');
  expect(st.cb!.power?.kind).toBe('swap');
  App.me = 'h';
  neu(st);
  const [mein, seine, andere] = [st.cb!.P.h[0].id, st.cb!.P.b[0].id, st.cb!.P.b[1].id];
  const vorher = App.view;
  zug(st, 'a', { type: 'cbsnap', id: seine, to: 'b', give: st.cb!.P.a[0].id });
  for (const [id, bleibt] of [
    [seine, false],
    [andere, true],
  ] as const) {
    App.view = vorher;
    App.cs = { ids: [mein], opp: { to: 'b', id }, snap: false };
    neu(st);
    expect(App.cs).toEqual({ ids: [mein], opp: bleibt ? { to: 'b', id } : null, snap: false });
  }
});
