/*
 * Schummeln am Tisch (2.35), im Web und in der Szene der App: Der erste Tipp auf eine unpassende Karte warnt, der zweite
 * legt sie. Ein Tipp auf eine Karte am Tisch beschuldigt, solange keine Handkarte gewählt ist. Regeln: schummeln.test.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { dkCanDrag, dkDropOf, dkDropsFor } from '../../src/game/drop/durak';
import type { Reject } from '../../src/game/reject';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, DkState, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { J, Tools } from '../../src/native/tisch/base';
import { durak } from '../../src/native/tisch/durak';
import { App } from '../../src/ui/app';
import { trumpOwner } from '../../src/ui/durak/kino';
import { dkSyncSelection, dkTapCatch, dkTapHand, dkTapTable } from '../../src/ui/durak/input';
import { dkSpec } from '../../src/ui/render/durak';
import { centerHTML } from '../../src/ui/table/pile';
import { parseHTML, qsa, rngF } from './helpers';

const zuege = vi.hoisted(() => [] as unknown[]);
const gruende = vi.hoisted(() => [] as string[]);
vi.mock('../../src/net/dispatch', () => ({ doAct: (a: unknown) => void zuege.push(a) }));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<object>()),
  noteTap: () => undefined,
  showReject: (r: Reject) => void gruende.push(r.e),
}));

/** Trumpf Herz, h hat a mit Kreuz 7 angegriffen, b darf nachlegen. Nichts bei b und nur Kreuz 8 bei a passt */
function lage(): { st: State; D: DkState } {
  const rng = rngF(3);
  const st = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game: 'durak' }, rng);
  act(st, 'h', { type: 'rules', rules: { dk: { cheat: true } } }, rng);
  addPlayer(st, 'a', 'Lena');
  addPlayer(st, 'b', 'Tom');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  const D = st.dk!;
  D.trump = 'H6';
  D.P = { h: ['CK', 'S7'], a: ['C8', 'S9', 'DA'], b: ['S10', 'D8', 'DD'] };
  Object.assign(D, { att: 'h', def: 'a', table: [{ a: 'C7', by: 'h' }], take: false, done: [], limit: 4 });
  return { st, D };
}

function sicht(st: State, me: string, idx: number[] = []): View {
  const v = viewFor(st, me);
  Object.assign(App, { me, view: v, role: 'guest', ds: { idx, pair: null }, anim: {}, busy: false, zerHide: '' });
  return v;
}
const mitte = (v: View) => {
  const root = parseHTML(centerHTML(dkSpec.center(v)!));
  return (s: string) => qsa(root, s);
};
const warte = (ms: number): void => void vi.advanceTimersByTime(ms);

let uhr = 1_800_000_000_000;
beforeEach(() => {
  // Je Fall später, die Eingabe merkt sich Zeiten
  vi.useFakeTimers({ now: (uhr += 60_000) });
  vi.stubGlobal('document', { querySelector: () => null, querySelectorAll: () => [] });
});
afterEach(() => {
  zuege.length = gruende.length = 0;
  Object.assign(App, { me: '', view: null, role: null, ds: { idx: [], pair: null }, anim: {}, busy: false });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Legen', () => {
  it('erst warnt der Tipp, der zweite legt, ein Doppeltipp und ein später Tipp nicht', () => {
    const { st } = lage();
    sicht(st, 'b');
    dkTapHand(1);
    warte(100);
    dkTapHand(1);
    expect([gruende, zuege]).toEqual([['dk.cheat'], []]);
    warte(9000);
    dkTapHand(1);
    expect([gruende, zuege]).toEqual([['dk.cheat', 'dk.cheat'], []]);
    warte(500);
    dkTapHand(1);
    expect(zuege).toEqual([{ type: 'dkattack', idx: [1], cards: ['D8'], f: true }]);
    expect(act(st, 'b', zuege[0] as Action)).toBeNull();
  });

  it('eine andere Karte fängt mit der Warnung neu an, eine Änderung am Tisch auch', () => {
    const { st, D } = lage();
    const v = sicht(st, 'b');
    dkTapHand(1);
    warte(500);
    dkTapHand(2);
    warte(500);
    D.table[0].d = 'C8';
    dkSyncSelection(v, sicht(st, 'b'));
    dkTapHand(2);
    expect([gruende, zuege]).toEqual([['dk.cheat', 'dk.cheat', 'dk.cheat'], []]);
  });

  it('wer verteidigt, schlägt den offenen Angriff, auch mit einer Karte, die woanders passen würde', () => {
    const { st, D } = lage();
    sicht(st, 'a');
    dkTapHand(1);
    warte(500);
    dkTapHand(1);
    expect(zuege).toEqual([{ type: 'dkdefend', a: 0, i: 1, ac: 'C7', c: 'S9', f: true }]);
    // Kreuz 8 passt auf Kreuz 7, liegt aber auf Pik 7 falsch
    zuege.length = gruende.length = 0;
    D.table.push({ a: 'S7', by: 'h' });
    sicht(st, 'a', [0]);
    dkTapTable(1);
    warte(500);
    dkTapTable(1);
    expect([gruende, zuege]).toEqual([['dk.cheat'], [{ type: 'dkdefend', a: 1, i: 0, ac: 'S7', c: 'C8', f: true }]]);
  });

  it('ohne die Regel bleibt es beim Grund', () => {
    const { st } = lage();
    st.rules.dk.cheat = false;
    sicht(st, 'b');
    dkTapHand(1);
    warte(500);
    dkTapHand(1);
    expect([gruende, zuege]).toEqual([['dk.rankNotOnTable', 'dk.rankNotOnTable'], []]);
  });

  it('Ziehen legt direkt, aber nur mit einer Karte, die nirgends passt', () => {
    const { st, D } = lage();
    const key = (c: Card) => ({ g: 'durak' as const, cards: [c] });
    const b = viewFor(st, 'b');
    expect(dkCanDrag(b, 'b', key('D8'))).toBe(true);
    expect(dkDropOf(b, 'b', key('D8'), { z: 'table' })).toMatchObject({ ok: true, a: { type: 'dkattack', f: true } });
    D.table.push({ a: 'S7', by: 'h' });
    const a = viewFor(st, 'a');
    expect(dkDropsFor(a, 'a', key('C8'))).toEqual([{ z: 'pair', i: 0 }]);
    expect(dkDropsFor(a, 'a', key('DA'))).toEqual([
      { z: 'pair', i: 0 },
      { z: 'pair', i: 1 },
    ]);
    st.rules.dk.cheat = false;
    expect(dkCanDrag(viewFor(st, 'b'), 'b', key('D8'))).toBe(false);
  });
});

describe('Beschuldigen', () => {
  it('jede fremde Karte am Tisch ist ein Knopf und sagt, wen der Tipp trifft', () => {
    const { st, D } = lage();
    D.table[0].d = 'C8';
    const $ = mitte(sicht(st, 'b'));
    expect($('[data-act=dkcatch]').map((e) => [e.attrs['data-i'], e.attrs['aria-label']])).toEqual([
      ['0', 'Kreuz 7, ein Tipp beschuldigt Tina'],
      ['1', 'Kreuz 8, ein Tipp beschuldigt Lena'],
    ]);
    warte(1000);
    dkTapCatch(1);
    expect(zuege).toEqual([{ type: 'dkcatch', c: 'C8' }]);
    // Eigene Karte und nach einem Irrtum gar keine mehr
    expect(mitte(sicht(st, 'h'))('[data-act=dkcatch]')).toHaveLength(1);
    D.hush = ['b'];
    expect(mitte(sicht(st, 'b'))('[data-act=dkcatch]')).toHaveLength(0);
  });

  it('wer verteidigt und eine Karte gewählt hat, schlägt mit demselben Tipp', () => {
    const { st } = lage();
    expect(mitte(sicht(st, 'a'))('.dkpair[data-act]')).toHaveLength(0);
    const $ = mitte(sicht(st, 'a', [0]));
    expect($('.dkpair[data-act=dkt]')).toHaveLength(1);
    expect($('[data-act=dkcatch]')).toHaveLength(0);
    warte(1000);
    dkTapCatch(0);
    expect(zuege).toEqual([]);
  });

  it('M1: Wer nachlegen darf und eine Karte gewählt hat, lässt sie mit dem Tipp erst los, der nächste beschuldigt', () => {
    const { st, D } = lage();
    D.table[0].d = 'C8';
    D.P.b = ['S8', 'D8'];
    const $ = mitte(sicht(st, 'b', [0]));
    expect($('[data-act=dkcatch]').map((e) => e.attrs['aria-label'])).toEqual([
      'Kreuz 7, ein Tipp lässt die gewählte Karte los',
      'Kreuz 8, ein Tipp lässt die gewählte Karte los',
    ]);
    warte(1000);
    dkTapCatch(1);
    expect([zuege, App.ds.idx]).toEqual([[], []]);
    dkTapCatch(1);
    expect(zuege).toEqual([{ type: 'dkcatch', c: 'C8' }]);
  });

  it('M1: Beginnt gerade der letzte Blick, galt der Tipp noch dem Loslassen', () => {
    const { st, D } = lage();
    D.table[0].d = 'C8';
    const v = sicht(st, 'b', [0]);
    D.end = { id: 1, until: 5 };
    dkSyncSelection(v, sicht(st, 'b', [0]));
    dkTapCatch(1);
    expect(zuege).toEqual([]);
    warte(500);
    dkTapCatch(1);
    expect(zuege).toHaveLength(1);
  });

  it('kurz nach einer Änderung am Tisch zählt der Tipp nicht, er galt der Karte davor', () => {
    const { st, D } = lage();
    const v = sicht(st, 'b');
    D.table[0].d = 'C8';
    dkSyncSelection(v, sicht(st, 'b'));
    dkTapCatch(1);
    expect(zuege).toEqual([]);
    warte(500);
    dkTapCatch(1);
    expect(zuege).toHaveLength(1);
  });

  it('beim Hinsehen steht der Hinweis in der Mitte, beschuldigen geht noch', () => {
    const { st, D } = lage();
    D.table[0].d = 'C8';
    D.end = { id: 1, until: 5 };
    const $ = mitte(sicht(st, 'b'));
    expect($('.dktable .cnt')).toHaveLength(1);
    expect(centerHTML(dkSpec.center(sicht(st, 'b'))!)).toContain('Letzter Blick. War da was faul?');
    expect($('[data-act=dkcatch]')).toHaveLength(2);
  });
});

describe('Szene der App', () => {
  const OUT = process.env.TISCH_OUT;
  const baue = (name: string, v: View) => {
    const b = durak.build(v);
    if (OUT) {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ e: 'szene', szene: { ...b.szene, seq: 1 } }, null, 1));
    }
    return b;
  };
  const hand = (s: J): J[] => ((s.plaetze as J[])[0].zonen as J[])[0].teile as J[];
  const felder = (s: J): J[] => ((s.mitte as J).zonen as J[]).find((z) => z.id === 'table')!.felder as J[];
  const fehler: string[] = [];
  const t: Tools = { fail: (_v, r) => void fehler.push(r?.e ?? ''), mine: () => undefined };

  it('unpassende Karte trägt trotzdem und ihre Ziele, schon der erste gemeldete Tipp legt sie', () => {
    const { st } = lage();
    const v = sicht(st, 'b');
    const b = baue('durak-schummeln-nachlegen', v);
    expect(hand(b.szene)[1]).toMatchObject({
      id: 'hand:D8',
      blass: true,
      tap: { ok: false, trotzdem: true, grund: 'Passt nicht. Noch ein Tipp und du schummelst.' },
      ziehen: { ziele: [{ id: 'table' }] },
    });
    b.hits.get('hand:D8')!(v, t);
    expect(zuege).toEqual([{ type: 'dkattack', idx: [1], cards: ['D8'], f: true }]);
  });

  it('Karten am Tisch tragen ihr eigenes tap, das Feld keins, mit gewählter Handkarte wieder das Feld', () => {
    const { st } = lage();
    let v = sicht(st, 'a');
    let b = baue('durak-schummeln-abwehr', v);
    expect(felder(b.szene)[0]).toMatchObject({
      ziel: true,
      sag: 'Angriff Kreuz 7, offen, ein Tipp beschuldigt Tina',
      teile: [{ id: 'tisch:C7', tap: { ok: true }, sag: 'Kreuz 7, ein Tipp beschuldigt Tina' }],
    });
    expect(felder(b.szene)[0].tap).toBeUndefined();
    b.hits.get('tisch:C7')!(v, t);
    expect(zuege).toEqual([{ type: 'dkcatch', c: 'C7' }]);
    v = sicht(st, 'a', [0]);
    b = baue('durak-schummeln-gewaehlt', v);
    expect(felder(b.szene)[0]).toMatchObject({ tap: { ok: true, leuchten: true } });
    expect((felder(b.szene)[0].teile as J[])[0].tap).toBeUndefined();
  });

  it('M1: Wer nachlegen darf und eine Karte gewählt hat, lässt sie los, auch wenn inzwischen der letzte Blick läuft', () => {
    const { st, D } = lage();
    D.table[0].d = 'C8';
    const b = baue('durak-schummeln-loslassen', sicht(st, 'b', [0]));
    expect((felder(b.szene)[0].teile as J[])[1]).toMatchObject({
      tap: { ok: true },
      sag: 'Kreuz 8, ein Tipp lässt die gewählte Karte los',
    });
    D.end = { id: 1, until: 5 };
    b.hits.get('tisch:C8')!(sicht(st, 'b', [0]), t);
    expect([zuege, App.ds.idx]).toEqual([[], []]);
  });

  it('D4: Ist im geschlagenen Paar nur eine Karte antippbar, sagt das Feld, wen der Tipp trifft', () => {
    const { st, D } = lage();
    D.table[0].d = 'C8';
    const sag = (me: string): unknown => felder(baue('durak-schummeln-paar', sicht(st, me)).szene)[0].sag;
    expect(sag('h')).toMatch(/, ein Tipp beschuldigt Lena$/);
    expect(sag('a')).toMatch(/, ein Tipp beschuldigt Tina$/);
    // Hier sind es zwei verschiedene, das sagt jede Karte für sich
    expect(sag('b')).not.toContain('beschuldigt');
  });

  it('nach einem Irrtum trägt keine Karte am Tisch mehr ein tap', () => {
    const { st, D } = lage();
    D.table[0].d = 'C8';
    expect(act(st, 'b', { type: 'dkcatch', c: 'C8' })).toBeNull();
    const b = baue('durak-schummeln-nichts', sicht(st, 'b'));
    expect((felder(b.szene)[0].teile as J[]).map((t) => t.tap)).toEqual([undefined, undefined]);
    expect(JSON.stringify(b.szene)).not.toContain('beschuldigt');
  });

  it('eine ertappte Karte fliegt vom Tisch auf die Hand, die geschlagene Karte mit', () => {
    const { st, D } = lage();
    Object.assign(D.P, { a: ['C8', 'S9'], b: ['S10', 'DD'] });
    D.table.push({ a: 'D8', by: 'b', d: 'DA' });
    D.fake = ['D8'];
    const prev = sicht(st, 'h');
    expect(act(st, 'h', { type: 'dkcatch', c: 'D8' })).toBeNull();
    const v = sicht(st, 'h');
    const fresh = v.log.filter((e) => !prev.log.some((o) => o.n === e.n));
    expect(durak.kino!(prev, v, fresh)?.schritte).toMatchObject([
      { art: 'bewegen', teile: ['tisch:D8'], von: 'table', nach: 'b:hand' },
      { art: 'bewegen', teile: ['tisch:DA'], von: 'table', nach: 'a:hand' },
    ]);
    const b = baue('durak-schummeln-ertappt', v);
    expect(JSON.stringify(b.szene)).toContain('"text":"gesperrt"');
    // Dieselbe Lage aus der Sicht von Tom, dem Ertappten
    const tom = JSON.stringify(baue('durak-schummeln-beschuldigt', sicht(st, 'b')).szene);
    expect(tom).toContain('"text":"gesperrt"');
  });

  it('wer eine ertappte Karte zurückbekommt, gilt nicht als der mit dem letzten Trumpf vom Stapel', () => {
    const { st, D } = lage();
    D.deck = ['H6'];
    D.P.b = ['S10', 'DD'];
    D.table.push({ a: 'D8', by: 'b' });
    D.fake = ['D8'];
    const prev = sicht(st, 'a');
    expect(act(st, 'a', { type: 'dkcatch', c: 'D8' })).toBeNull();
    expect(act(st, 'a', { type: 'dkdefend', a: 0, i: D.P.a.indexOf('C8') })).toBeNull();
    expect(act(st, 'h', { type: 'dkpass' })).toBeNull();
    expect(act(st, 'h', { type: 'dkunlock', id: D.end!.id })).toBeNull();
    const v = sicht(st, 'a');
    expect(v.dk?.deck).toBe(0);
    const fresh = v.log.filter((e) => !prev.log.some((o) => o.n === e.n));
    expect(trumpOwner(prev, v, fresh)).toBe('h');
  });
});
