/*
 * W78 und W79: Durak als Szene der Tischsprache v1 (src/native/tisch). Szenen aus echten Spielständen, Klartext ohne
 * HTML, Kennungen und die Tabelle, über die Tipps aus der App wieder zu Zügen werden. Mit TISCH_OUT=<ordner> schreibt
 * der Test die Szenen als Dateien, `python3 werkzeuge/pruefe.py <ordner>` aus dem Swift-Repo prüft sie.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { Card, DkState, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { BAR } from '../../src/ui/table/bar';
import { buildDurak, dropKey, plain, type J } from '../../src/native/tisch/durak';
import { command, flush, start, TISCH_STATE } from '../../src/native/tisch/index';
import { rngF } from './helpers';

const NAMES = ['Mia', 'Lena', 'Kalle', 'Tom'];
const IDS = ['h', 'a', 'b', 'c'];

/** Durak zu `n`, feste Hände, Trumpf Karo, h greift a an (wie status-dk.test.ts) */
function table(n = 2, names = NAMES): { st: State; D: DkState } {
  const rng = rngF(3);
  const st = newState('h', names[0]);
  act(st, 'h', { type: 'game', game: 'durak' }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: Math.max(4, n), dk: { transfer: true } } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], names[i]);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  const D = st.dk!;
  D.trump = 'D6';
  // Zwölf Karten im Stapel, die unterste ist der Trumpf
  D.deck = ['C6', 'C10', 'S6', 'S8', 'SB', 'SD', 'H6', 'H7', 'HB', 'HD', 'D8', 'D6'];
  const hands: Record<string, Card[]> = {
    h: ['C9', 'S9', 'H8', 'DK', 'CB'],
    a: ['C8', 'H10', 'HK', 'SA', 'D7'],
    b: ['S7', 'C7', 'HA'],
    c: ['DB', 'CD', 'S10'],
  };
  D.P = Object.fromEntries(IDS.slice(0, n).map((id) => [id, hands[id]]));
  Object.assign(D, { att: 'h', def: 'a', table: [], take: false, done: [], limit: 4, finished: [], discard: 6 });
  return { st, D };
}

function sceneFor(st: State, me: string, role: 'host' | 'guest', sel: number[] = []): { v: View; s: J } {
  App.me = me;
  App.role = role;
  App.zerHide = '';
  App.ds = { idx: sel, pair: null };
  const v = viewFor(st, me);
  return { v, s: buildDurak(v).szene };
}

const OUT = process.env.TISCH_OUT;
let seq = 0;
/** Szene als Datei für pruefe.py, wie sie auf der Leitung käme (seq gesetzt) */
function save(name: string, s: J): void {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ e: 'szene', szene: { ...s, seq: ++seq } }, null, 1));
}

const zone = (s: J, pid: string, id: string): J =>
  ((s.plaetze as J[]).find((p) => p.id === pid)!.zonen as J[]).find((z) => z.id === id)!;
const mitte = (s: J, id: string): J => ((s.mitte as J).zonen as J[]).find((z) => z.id === id)!;

afterEach(() => {
  App.me = '';
  App.role = null;
  App.zerHide = '';
  App.code = '';
  App.view = null;
  App.ds = { idx: [], pair: null };
});

describe('Szene Durak', () => {
  it('Angriff am Zug beim Gastgeber: eigene Hand zuerst, Karten mit Grund, Knopf Angreifen', () => {
    const { st } = table(2);
    const { s } = sceneFor(st, 'h', 'host', [1]);
    save('durak-angriff-host', s);
    expect(s.ich).toBe('h');
    expect((s.plaetze as J[]).map((p) => p.id)).toEqual(['h', 'a']);
    const hand = zone(s, 'h', 'h:hand');
    expect((hand.teile as J[]).map((t) => t.id)).toEqual(['hand:C9', 'hand:S9', 'hand:H8', 'hand:DK', 'hand:CB']);
    expect((hand.teile as J[])[1]).toMatchObject({
      wahl: true,
      tap: { ok: true },
      ziehen: { ziele: [{ id: 'table' }] },
    });
    const knoepfe = ((s.leiste as J).knoepfe as J[]).map((k) => k.id);
    expect(knoepfe).toEqual(['dkgo']);
    expect(s.status).toMatchObject({ ton: 'dran' });
    expect(s.richtung).toEqual({ von: 'h', an: 'a' });
  });

  it('Abwehr beim Gast: Paare als Felder, Ziele zum Schlagen, Trumpf am Stapel', () => {
    const { st, D } = table(2);
    D.table = [
      { a: 'H9', by: 'h' },
      { a: 'S9', by: 'h' },
    ];
    D.P.h = ['C9', 'H8', 'DK'];
    const { s } = sceneFor(st, 'a', 'guest', [1]);
    save('durak-abwehr-gast', s);
    const felder = mitte(s, 'table').felder as J[];
    expect(felder.map((f) => f.id)).toEqual(['pair:H9', 'pair:S9']);
    expect(felder[0]).toMatchObject({ tap: { ok: true, leuchten: true }, ziel: true });
    const h10 = (zone(s, 'a', 'a:hand').teile as J[]).find((t) => t.id === 'hand:H10')!;
    expect(h10).toMatchObject({ wahl: true, ziehen: { ziele: [{ id: 'pair:H9' }] } });
    const c8 = (zone(s, 'a', 'a:hand').teile as J[]).find((t) => t.id === 'hand:C8')!;
    expect(c8).toMatchObject({ blass: true, tap: { ok: false } });
    expect((c8.tap as J).grund).toBeTruthy();
    expect(mitte(s, 'deck')).toMatchObject({ anzahl: 12, unten: { bild: 'D6', trumpf: true } });
    expect(((s.leiste as J).knoepfe as J[]).map((k) => k.id)).toEqual(['dktake', 'dktransfer', 'dkbeat']);
  });

  it('Aufnehmen: der Verteidiger nimmt, der Angreifer darf nachlegen oder passen', () => {
    const { st, D } = table(3);
    D.table = [
      { a: 'H9', d: 'HK', by: 'h' },
      { a: 'S9', by: 'h' },
    ];
    D.take = true;
    D.P.a = ['C8', 'H10', 'SA', 'D7'];
    const { s } = sceneFor(st, 'h', 'host');
    save('durak-aufnehmen-host', s);
    expect((s.plaetze as J[]).find((p) => p.id === 'a')!.etikett).toMatchObject({ art: 'nimmt' });
    expect(((s.leiste as J).knoepfe as J[]).map((k) => k.id)).toEqual(['dkgo', 'dkpass']);
    expect(s.richtung).toBeUndefined();
    const g = sceneFor(st, 'b', 'guest').s;
    save('durak-aufnehmen-gast', g);
    expect((g.plaetze as J[]).map((p) => p.id)).toEqual(['b', 'h', 'a']);
  });

  it('Partieende: Durak als Schlüssel mit Restkarten, Blatt mit Knöpfen, keine Leiste am Platz', () => {
    const { st, D } = table(4);
    st.phase = 'over';
    D.durak = 'b';
    D.P = { h: [], a: [], b: ['SK', 'D9'], c: [] };
    D.table = [];
    D.deck = [];
    D.finished = ['a', 'h', 'c'];
    for (const [id, place] of [
      ['a', 1],
      ['h', 2],
      ['c', 3],
    ] as const)
      st.players.find((p) => p.id === id)!.place = place;
    st.players.find((p) => p.id === 'b')!.bot = true;
    st.winner = 'a';
    st.result = { reason: 'durak', ranking: ['a', 'h', 'c'], durak: 'b', names: {} };
    const { s } = sceneFor(st, 'h', 'host');
    save('durak-ende-host', s);
    const e = s.ergebnis as J;
    expect(e.schluessel).toBe('b');
    expect((e.zeilen as J[]).find((z) => z.platz === 'b')).toMatchObject({ karten: ['SK', 'D9'], ton: 'schlecht' });
    expect(((e.leiste as J).knoepfe as J[]).map((k) => k.id)).toContain('lobbynow');
    expect(s.leiste).toBeUndefined();
    expect(zone(s, 'b', 'b:hand').teile).toHaveLength(2);
    save('durak-ende-gast', sceneFor(st, 'c', 'guest').s);
  });

  it('Klartext: Namen bleiben wörtlich, kein HTML, nichts doppelt maskiert', () => {
    const { st } = table(2, ['Tom & <b>', 'Lena']);
    // Lena verteidigt gegen Tom: Status und Richtung nennen den Namen
    const { s } = sceneFor(st, 'a', 'guest');
    const text = JSON.stringify(s);
    expect((s.plaetze as J[]).find((p) => p.id === 'h')!.name).toBe('Tom & <b>');
    expect((s.status as J).text).toContain('Tom & <b>');
    expect(text).not.toContain('&amp;');
    expect(text).not.toContain('&lt;');
    expect(text).not.toMatch(/<(em|span|b class|small)\b/);
  });

  it('plain: Auszeichnung weg, Entities zurück', () => {
    expect(plain('<em>Du greifst</em> <b>Tom &amp; &lt;b&gt;</b> an.')).toBe('Du greifst Tom & <b> an.');
    expect(plain('A&nbsp;B &#x2192; C')).toBe('A B → C');
  });
});

describe('Kennungstabelle', () => {
  const post = vi.fn();
  const mine = vi.fn();
  let st: State;

  beforeEach(() => {
    post.mockReset();
    mine.mockReset();
    ({ st } = table(2));
    App.me = 'h';
    App.role = 'host';
    App.code = 'AB12C';
    App.ds = { idx: [], pair: null };
    App.view = viewFor(st, 'h');
    start({ post, mine, v: 1 });
    command({ t: 'tisch', an: true, v: 1 });
    flush();
  });
  afterEach(() => command({ t: 'tisch', an: false }));

  it('tisch an schickt eine Szene als Text, gleicher Stand nicht noch einmal', () => {
    expect(post).toHaveBeenCalledTimes(1);
    const msg = JSON.parse(post.mock.calls[0][0] as string) as { e: string; szene: J };
    expect(msg.e).toBe('szene');
    expect(msg.szene.seq).toBe(1);
    flush();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('unbekannte Kennung fällt still weg, auch __proto__ und zu lange', () => {
    for (const id of ['hand:XX', '__proto__', 'constructor', 'x'.repeat(65), '']) command({ t: 'antippen', id });
    command({ t: 'knopf', id: 'dkpass' });
    command({ t: 'antippen' });
    expect(post).toHaveBeenCalledTimes(1);
    expect(mine).not.toHaveBeenCalled();
  });

  it('Kennung aus einer alten Szene gilt nicht mehr', () => {
    expect(TISCH_STATE.hits.has('hand:C9')).toBe(true);
    // Die Karte ist gespielt: neue Szene ohne sie
    st.dk!.P.h = ['S9', 'H8', 'DK', 'CB'];
    App.view = viewFor(st, 'h');
    flush();
    expect(TISCH_STATE.hits.has('hand:C9')).toBe(false);
    command({ t: 'antippen', id: 'hand:C9' });
    expect(post).toHaveBeenCalledTimes(2);
    expect(mine).not.toHaveBeenCalled();
  });

  it('ablegen: nur Paare aus der Tabelle, keine erfundenen Ziele', () => {
    expect(TISCH_STATE.drops.has(dropKey('hand:C9', 'table'))).toBe(true);
    command({ t: 'ablegen', von: 'hand:C9', nach: 'pair:H9' });
    command({ t: 'ablegen', von: 'hand:XX', nach: 'table' });
    command({ t: 'ablegen', von: 'hand:C9' });
    expect(post).toHaveBeenCalledTimes(1);
    expect(mine).not.toHaveBeenCalled();
  });

  it('anderes Spiel: an:false mit grund spiel einmal je Partie, in der Lobby nichts', () => {
    App.view = { ...viewFor(st, 'h'), game: 'schnautz' } as View;
    flush();
    flush();
    expect(post).toHaveBeenLastCalledWith({ e: 'tisch', an: false, grund: 'spiel' });
    expect(post).toHaveBeenCalledTimes(2);
    App.view = { ...viewFor(st, 'h'), phase: 'lobby' } as View;
    flush();
    expect(post).toHaveBeenCalledTimes(2);
    // Nächste Partie am selben Tisch: wieder einmal
    App.view = { ...viewFor(st, 'h'), game: 'schnautz' } as View;
    flush();
    expect(post).toHaveBeenCalledTimes(3);
    // Danach Durak: sofort eine volle Szene, ohne neues tisch an
    App.view = viewFor(st, 'h');
    flush();
    expect(post).toHaveBeenCalledTimes(4);
    expect(String(post.mock.calls[3][0])).toMatch(/^\{"e":"szene"/);
  });

  it('Sperren wie beim Finger: gesperrte Eingabe kommt als Fehler zurück, nie still', () => {
    vi.stubGlobal('document', { querySelector: () => null });
    const errs = (): { code: string }[] =>
      post.mock.calls
        .map((c) => c[0])
        .filter((m): m is { e: string; code: string } => typeof m === 'object' && m.e === 'error');
    try {
      // Antwort auf den letzten Zug steht aus
      App.busy = true;
      command({ t: 'antippen', id: 'hand:C9' });
      command({ t: 'ablegen', von: 'hand:C9', nach: 'table' });
      App.busy = false;
      expect(errs().map((e) => e.code)).toEqual(['tisch.busy', 'tisch.busy']);
      // Die Knopfzeile hat gerade gewechselt
      Object.assign(BAR, { sig: 'dkgo', prev: '', at: Date.now() });
      command({ t: 'knopf', id: 'dkgo' });
      expect(errs().at(-1)?.code).toBe('tisch.guard');
      Object.assign(BAR, { at: 0 });
      // Ablegen mit einer Karte, die es nicht mehr gibt: Fehler statt nichts
      st.dk!.P.h = ['S9', 'H8', 'DK', 'CB'];
      App.view = viewFor(st, 'h');
      command({ t: 'ablegen', von: 'hand:C9', nach: 'table' });
      expect(errs()).toHaveLength(4);
      expect(mine).not.toHaveBeenCalled();
    } finally {
      App.busy = false;
      vi.unstubAllGlobals();
    }
  });

  it('falsche Version: an:false mit grund fehler, keine Szene', () => {
    command({ t: 'tisch', an: false });
    post.mockReset();
    command({ t: 'tisch', an: true, v: 2 });
    expect(post).toHaveBeenCalledWith({ e: 'tisch', an: false, grund: 'fehler' });
  });
});
