/*
 * Wächter für den Gier-Tisch der App: ganze Partien mit 2 bis 8 Leuten. Jede Eingabe der Szene (src/native/tisch/gier.ts)
 * führt zu genau einem Zug, den der Gastgeber annimmt, und jeder Zug der KI geht über die Szene. Reihen, Punkte und Summen
 * stimmen mit dem Stand überein. Mit TISCH_OUT=<ordner> legt er Szenen für den Prüfer ab.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { botGier } from '../../src/bots/gier';
import { giLogic, giPts } from '../../src/game/gier';
import { giKey } from '../../src/game/gier-karten';
import { giFrames } from '../../src/game/gier-show';
import type { GiAction } from '../../src/game/gier-typen';
import { GI_LINE } from '../../src/content/texts/gier-say';
import type { State, View } from '../../src/game/types';
import type { Built, J, Tools } from '../../src/native/tisch/base';
import { gier } from '../../src/native/tisch/gier';
import { App } from '../../src/ui/app';
import { giAuto } from '../../src/ui/gier/input';
import { GI, giReset, late, preStep } from '../../src/ui/gier/logic';
import './helpers';
import { dran, frisch, gi, gib, nimm, stopp, tisch, wuerfel, zug } from './gier-tisch';

const net = vi.hoisted(() => ({ doAct: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: net.doAct }));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<object>()),
  unlockAudio: () => undefined,
  sfx: () => () => undefined,
}));
// Abend und Rahmen kennen das Spiel erst mit dem Gerüst, dann fallen die beiden hier weg
vi.mock('../../src/game/games', async (orig) => ({
  ...(await orig<object>()),
  unreachable: () => undefined,
  livePlayers: (t: View) => t.players,
  onlyBotsPlaying: (t: View) => t.players.every((p) => p.bot),
}));
vi.mock('../../src/game/evening', async (orig) => ({ ...(await orig<object>()), countEvening: vi.fn() }));

const OUT = process.env.TISCH_OUT;
let sent: GiAction[] = [];
let nr = 0;
beforeEach(() => {
  giReset();
  sent = [];
  net.doAct.mockReset();
  net.doAct.mockImplementation((a: GiAction) => void sent.push(a));
});
afterAll(() => void Object.assign(App, { me: '', role: null, view: null, zerHide: '', busy: false }));

const sicht = (st: State): View => JSON.parse(JSON.stringify(st)) as View;
function bild(st: State, ich: string, name = ''): { b: Built; s: J; v: View } {
  const v = { ...sicht(st), me: ich };
  Object.assign(App, { me: ich, role: ich === 'h' ? 'host' : 'guest', view: v, zerHide: '', busy: false });
  const b = gier.build(v);
  const s = JSON.parse(JSON.stringify(b.szene)) as J;
  if (OUT && (name || nr++ % 60 === 0)) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `gier-${name || nr}.json`), JSON.stringify({ e: 'szene', szene: s }));
  }
  return { b, s, v };
}
type Teil = { id: string; bild: string; sag: string };
type Zone = J & {
  id: string;
  felder?: { id: string; teile: Teil[] }[];
  teile?: Teil[];
  wert?: { zahl: number };
  tap?: Tap;
};
type Tap = { ok: boolean; grund?: string };
type Platz = J & { id: string; zonen: Zone[]; tap?: Tap; wert?: { zahl: number }; zustaende: string[] };
type Knopf = J & {
  id: string;
  ok: boolean;
  grund?: string;
  unter?: string;
  an?: boolean;
  auswahl?: { optionen: { id: string }[] };
};
const plaetze = (s: J): Platz[] => s.plaetze as Platz[];
const platz = (s: J, id: string): Platz => plaetze(s).find((p) => p.id === id)!;
const knoepfe = (s: J): Knopf[] => ((s.leiste as J | undefined)?.knoepfe as Knopf[] | undefined) ?? [];
const knopf = (s: J, id: string): Knopf | undefined => knoepfe(s).find((k) => k.id === id);
const text = (s: J): string | undefined => (s.hinweis as J | undefined)?.text as string | undefined;
const unter = (s: J): string => (s.status as J).unter as string;
const bilder = (z: Zone): string[] => z.felder!.map((f) => f.teile[0].bild);

/** Tipp über die Szene. Gibt den Zug zurück, `nein` sammelt Ablehnungen */
function tipp({ b, v }: { b: Built; v: View }, id: string, wahl?: string): { a?: GiAction; fail: number } {
  sent = [];
  let fail = 0;
  const t: Tools = { fail: () => void fail++, mine: () => undefined, wahl };
  b.hits.get(id)!(v, t);
  App.busy = false;
  return { a: sent[0], fail };
}

function stimmt(st: State, s: J): void {
  for (const p of plaetze(s)) {
    const P = gi(st).P[p.id];
    const alle = [...P.c, ...(P.bad ? [P.bad] : []), ...(P.pig ? [P.pig] : [])];
    const z = p.zonen[0];
    expect(z).toMatchObject({ art: 'auslage', zeile: true });
    expect(z.felder!.map((f) => f.teile[0].id).sort()).toEqual(alle.sort());
    for (const f of z.felder!) expect(f.teile[0].bild).toBe(giKey(f.teile[0].id));
    expect(z.wert!.zahl).toBe(giPts(P));
    expect(p.wert!.zahl).toBe(gi(st).sum[p.id]);
    if (P.bad) {
      const b = bilder(z);
      expect(b.indexOf(giKey(P.bad)) + 1).toBe(b.lastIndexOf(giKey(P.bad)));
    }
    if (st.phase === 'play') {
      expect(p.zustaende.includes('raus')).toBe(P.s === 'bust');
      expect(p.zustaende.includes('fertig')).toBe(P.s === 'done');
    }
  }
  const ids = JSON.stringify(s).match(/"id":"[^"]*"/g) ?? [];
  const teile = plaetze(s).flatMap((p) => p.zonen[0].felder!.map((f) => f.teile[0].id));
  expect(new Set(teile).size).toBe(teile.length);
  expect(ids.length).toBeGreaterThan(0);
}

describe('Ganze Partien über die Szene', () => {
  it('jeder angebotene Zug wird angenommen, jeder Zug der KI ist angeboten', () => {
    let wahlen = 0;
    let gesperrt = 0;
    for (let seed = 1; seed <= 21; seed++) {
      const n = 2 + (seed % 7);
      const st = frisch(n, seed, { goal: 100, plain: seed % 5 === 0 });
      const rng = wuerfel(seed);
      for (let i = 0; st.phase !== 'over'; i++) {
        if (st.phase === 'end') {
          const { s } = bild(st, 'h');
          stimmt(st, s);
          expect((s.ergebnis as J).zeilen).toHaveLength(n);
          giLogic.nextRound(st, rng);
          continue;
        }
        const id = dran(st);
        const da = bild(st, id);
        stimmt(st, da.s);
        // Jeder Tipp, den die Szene erlaubt, gilt auch beim Gastgeber, jeder andere nennt einen Grund
        const tipps: { id: string; wahl?: string; ok: boolean }[] = [
          ...knoepfe(da.s).flatMap((k) =>
            k.auswahl ? k.auswahl.optionen.map((o) => ({ id: k.id, wahl: o.id, ok: k.ok })) : [{ id: k.id, ok: k.ok }],
          ),
          ...plaetze(da.s).flatMap((p) => (p.tap ? [{ id: p.id, ok: p.tap.ok }] : [])),
          ...((da.s.mitte as J).zonen as Zone[]).flatMap((z) => (z.tap ? [{ id: z.id, ok: z.tap.ok }] : [])),
        ];
        expect(tipps.length).toBeGreaterThan(0);
        const zuege = new Set<string>();
        for (const x of tipps) {
          const { a, fail } = tipp(da, x.id, x.wahl);
          if (!x.ok) {
            gesperrt++;
            expect(a).toBeUndefined();
            expect(fail).toBe(1);
            continue;
          }
          expect(a, x.id).toBeTruthy();
          expect(a!.t).toBe(gi(st).t);
          expect(zug(JSON.parse(JSON.stringify(st)) as State, id, a!, wuerfel(1))).toBeNull();
          zuege.add(`${a!.type}:${'to' in a! ? a!.to : ''}`);
        }
        const a = botGier({ ...sicht(st), me: id }, rng, 'normal')!;
        expect(zuege).toContain(`${a.type}:${'to' in a ? a.to : ''}`);
        if (a.type === 'gipick') wahlen++;
        // Alle anderen bekommen keinen Zug angeboten, nur die Vorwahl
        const other = st.players.find((p) => p.id !== id)!.id;
        const fremd = bild(st, other);
        expect(plaetze(fremd.s).some((p) => p.tap)).toBe(false);
        for (const k of knoepfe(fremd.s)) {
          expect(['gipredraw', 'giprestop']).toContain(k.id);
          expect(tipp(fremd, k.id).a).toBeUndefined();
        }
        giReset();
        expect(zug(st, id, a, rng)).toBeNull();
        if (i > 3000) throw new Error('endet nicht');
      }
      stimmt(st, bild(st, 'h', seed <= 3 ? `ende-${n}` : '').s);
    }
    expect(wahlen).toBeGreaterThan(30);
    expect(gesperrt).toBeGreaterThan(10);
  });
});

describe('Zwischenbilder in der Szene', () => {
  it('die doppelte Karte liegt neben ihrem Zwilling, ohne dass etwas den Ausgang nennt', () => {
    const st = tisch(3, 'z5 z6 z7');
    nimm(st, 'z8');
    nimm(st, 'z9');
    nimm(st, 'z10');
    const prev = sicht(st);
    nimm(st, 'z8');
    const v = sicht(st);
    const frames = giFrames(
      prev,
      v,
      v.log.filter((e) => e.n > prev.n),
    );
    GI.show = { frames, i: 0, prev };
    const { s } = bild(st, 'h', 'doppelt-liegt');
    expect(bilder(platz(s, 'h').zonen[0])).toEqual(['z5', 'z8', 'z8']);
    expect(platz(s, 'h').zonen[0].wert!.zahl).toBe(13);
    expect(platz(s, 'h').zustaende).toEqual([]);
    expect(JSON.stringify(s)).not.toContain('blass');
    expect(JSON.stringify(s)).not.toContain('futsch');
    expect(s.fokus).toBeUndefined();
    expect(knoepfe(s)).toEqual([]);
    GI.show = null;
    const nach = bild(st, 'h', 'futsch').s;
    expect(platz(nach, 'h').zustaende).toContain('raus');
    // Das Paar bleibt kräftig (GZ2)
    const teile = platz(nach, 'h').zonen[0].felder!.map((f) => f.teile[0] as Teil & { blass?: true });
    expect(teile.map((x) => [x.bild, !!x.blass])).toEqual([
      ['z5', true],
      ['z8', false],
      ['z8', false],
    ]);
    expect(platz(nach, 'h').etikett).toMatchObject({ text: 'futsch' });
  });

  it('Sieben auf einen Streich: Im ersten Bild steht weder Ergebnis noch neue Summe', () => {
    const st = tisch(2, 'z0 z12');
    stopp(st, 'h');
    for (const k of ['z1', 'z2', 'z3', 'z4', 'z5']) nimm(st, k);
    const prev = sicht(st);
    nimm(st, 'z6');
    const v = sicht(st);
    GI.show = {
      frames: giFrames(
        prev,
        v,
        v.log.filter((e) => e.n > prev.n),
      ),
      i: 0,
      prev,
    };
    const { s } = bild(st, 'h');
    expect(s.ergebnis).toBeUndefined();
    expect(platz(s, 'p1').wert!.zahl).toBe(0);
    expect(platz(s, 'p1').zonen[0].felder).toHaveLength(7);
  });
});

describe('Zielwahl', () => {
  it('Plätze und Knopf führen zum selben Zug, wer nicht darf, nennt den Grund', () => {
    const st = tisch(4, 'z5 z6 z7 z8');
    nimm(st, 'z1');
    stopp(st);
    nimm(st, 'heim');
    const da = bild(st, 'p2', 'zielwahl');
    expect(plaetze(da.s).map((p) => [p.id, p.tap?.ok])).toEqual([
      ['p2', true],
      ['p3', true],
      ['h', true],
      ['p1', false],
    ]);
    expect(platz(da.s, 'p1').tap!.grund).toBeTruthy();
    expect(plaetze(da.s).map((p) => p.zustaende.includes('ziel'))).toEqual([true, true, true, false]);
    expect(
      knopf(da.s, 'gipick')!
        .auswahl!.optionen.map((o) => o.id)
        .sort(),
    ).toEqual(['h', 'p2', 'p3']);
    expect(tipp(da, 'h').a).toMatchObject({ type: 'gipick', to: 'h' });
    expect(tipp(da, 'gipick', 'h').a).toMatchObject({ type: 'gipick', to: 'h' });
    expect(tipp(da, 'gipick').a).toBeUndefined();
    expect(tipp(da, 'gipick', 'fremd')).toMatchObject({ a: undefined, fail: 1 });
    // Inzwischen verteilt: Der zweite Tipp bleibt ohne Folge und ohne Fehler (T5, T7)
    gib(st, 'h');
    expect(tipp({ b: da.b, v: sicht(st) }, 'h')).toEqual({ a: undefined, fail: 0 });
  });
});

describe('Zurückgelegte Sonderkarten (GZ3)', () => {
  it('liegen sichtbar in der Mitte, bis sie verteilt sind, auch während die doppelte Karte liegt', () => {
    const st = tisch(3, 'z5 z6 z7');
    nimm(st, 'drei');
    gib(st, 'p1');
    nimm(st, 'heim');
    const danach = (s: J): Zone | undefined => ((s.mitte as J).zonen as Zone[]).find((z) => z.id === 'danach');
    let s = bild(st, 'h', 'danach').s;
    expect(danach(s)!.teile!.map((x) => x.bild)).toEqual(['heim']);
    expect((s.mitte as J).sag).toContain('danach: Feierabend');
    nimm(st, 'z2');
    const prev = sicht(st);
    nimm(st, 'z6');
    const v = sicht(st);
    GI.show = {
      frames: giFrames(
        prev,
        v,
        v.log.filter((e) => e.n > prev.n),
      ),
      i: 0,
      prev,
    };
    expect(danach(bild(st, 'h').s)!.teile!.map((x) => x.bild)).toEqual(['heim']);
    GI.show = null;
    s = bild(st, 'h').s;
    expect(danach(s)).toBeUndefined();
  });
});

describe('Vorwahl', () => {
  const warte = (): State => tisch(3, 'z5 z6 z7');
  const seh = (st: State, ich = 'p1') => bild(st, ich);

  it('geht genau einmal hinaus, sobald ich dran bin', () => {
    const st = warte();
    const da = seh(st);
    expect(knoepfe(da.s).map((k) => k.id)).toEqual(['giprestop', 'gipredraw']);
    expect(tipp(da, 'gipredraw').a).toBeUndefined();
    const an = seh(st).s;
    expect(knopf(an, 'gipredraw')).toMatchObject({ an: true, unter: 'vorgemerkt' });
    // Kein anderes Gerät erfährt sie
    expect(net.doAct).not.toHaveBeenCalled();
    stopp(st);
    seh(st);
    giAuto();
    expect(sent).toEqual([{ type: 'gidraw', t: gi(st).t }]);
    giAuto();
    expect(sent).toHaveLength(1);
    expect(GI.pre).toBeNull();
  });

  it('ein zweiter Tipp nimmt sie zurück', () => {
    const st = warte();
    tipp(seh(st), 'giprestop');
    tipp(seh(st), 'giprestop');
    stopp(st);
    seh(st);
    giAuto();
    expect(net.doAct).not.toHaveBeenCalled();
  });

  it('fällt weg, wenn sich vor mir etwas ändert, bei Pflichtkarten und mit der neuen Runde', () => {
    const st = warte();
    tipp(seh(st), 'gipredraw');
    nimm(st, 'drei');
    gib(st, 'p1');
    // Ich bin dran, aber nicht frei
    seh(st);
    giAuto();
    expect(net.doAct).not.toHaveBeenCalled();
    expect(GI.pre).toBeNull();

    // Z5: p2 bekommt das zweite Schwein von h geschenkt, bevor p2 dran ist
    const zwei = warte();
    for (const k of ['schwein', 'z8', 'z9', 'schwein']) nimm(zwei, k);
    tipp(seh(zwei, 'p2'), 'giprestop');
    expect(GI.pre).not.toBeNull();
    gib(zwei, 'p2');
    preStep(seh(zwei, 'p2').v);
    expect(GI.pre).toBeNull();
    expect(text(seh(zwei, 'p2').s)).toBe(GI_LINE.cleared);
    // GZ4: Schickt mich danach jemand heim, gibt es nichts mehr zu wählen
    nimm(zwei, 'heim');
    gib(zwei, 'p2');
    preStep(seh(zwei, 'p2').v);
    expect(text(seh(zwei, 'p2').s)).not.toBe(GI_LINE.cleared);

    const drei = warte();
    tipp(seh(drei, 'p2'), 'gipredraw');
    stopp(drei);
    stopp(drei);
    stopp(drei);
    preStep(seh(drei, 'p2').v);
    expect(GI.pre).toBeNull();
  });

  it('Aufhören ohne Zahl oder Beilage geht auch vorgemerkt nicht', () => {
    const st = tisch(3, 'z5 schwein z7');
    const k = knopf(seh(st).s, 'giprestop')!;
    expect(k.ok).toBe(false);
    expect(k.grund).toBeTruthy();
    expect(tipp(seh(st), 'giprestop').fail).toBe(1);
  });

  it('ein später Tipp auf die Vorwahl nimmt keine Karte, wenn ich schon dran bin (Z4)', () => {
    const st = warte();
    const da = seh(st);
    stopp(st);
    expect(tipp({ b: da.b, v: seh(st).v }, 'gipredraw')).toEqual({ a: undefined, fail: 0 });
  });
});

describe('Zeile an meinem Platz', () => {
  it('Besonderes steht immer da, die übliche Erklärung nur in status.unter', () => {
    const st = tisch(3, 'z5 z6 z7');
    let s = bild(st, 'h').s;
    expect(unter(s)).toBe('5 Punkte. Nehmen oder aufhören?');
    expect(text(s)).toBeUndefined();
    nimm(st, 'drei');
    s = bild(st, 'h').s;
    expect(text(s)).toBe('Nachschlag! Tipp auf jemanden mit Hunger.');
    gib(st, 'h');
    s = bild(st, 'h').s;
    expect(text(s)).toBe('Nachschlag, noch 3.');
    expect(knopf(s, 'gidraw')).toMatchObject({ unter: 'noch 3' });
    expect(knopf(s, 'gistop')).toMatchObject({ ok: false });
    expect(text(bild(st, 'p1').s)).not.toBe('Nachschlag für Mia, noch 3.');
    expect(unter(bild(st, 'p1').s)).toBe('Nachschlag für Mia, noch 3.');
    for (const k of ['z1', 'z2', 'z3']) nimm(st, k);
    stopp(st);
    stopp(st);
    nimm(st, 'z4');
    nimm(st, 'z8');
    s = bild(st, 'h', 'randvoll').s;
    expect(text(s)).toBe('Randvoll! Eine neue Zahl fehlt noch zu 15 Extrapunkten.');
    expect(platz(s, 'h').etikett).toMatchObject({ text: 'randvoll' });
  });
});

describe('Zuschauen', () => {
  it('wer später dazukommt, hat eine leere Reihe und kein Ziel, denn `zeile` steht an allen Plätzen', () => {
    const st = tisch(2, 'z5 z6');
    // Wie der Gastgeber ihn setzt: ein Platz ohne Reihe in dieser Partie
    st.players.push({ ...st.players[1], id: 'neu', name: 'Neu', bot: false });
    nimm(st, 'heim');
    const s = bild(st, 'h', 'zuschauer').s;
    expect(platz(s, 'neu').zonen).toMatchObject([{ zeile: true, felder: [] }]);
    expect(platz(s, 'neu').tap).toBeUndefined();
    expect(platz(s, 'neu').wert).toBeUndefined();
    expect(platz(s, 'neu').zustaende).toEqual(['zuschauer']);
    // Ein fremder Gastgeber nennt ihn trotzdem als Ziel: Der Tisch zeichnet weiter
    const frech = JSON.parse(JSON.stringify(st)) as State;
    gi(frech).ask!.to.push('neu');
    expect(
      knopf(bild(frech, 'h').s, 'gipick')!
        .auswahl!.optionen.map((o) => o.id)
        .sort(),
    ).toEqual(['h', 'p1']);
    const eigen = bild(st, 'neu', 'zuschauer-eigen').s;
    expect(knoepfe(eigen)).toEqual([]);
    expect(platz(eigen, 'neu').hinweis).toBe('Du spielst diese Partie nicht mit.');
  });
});

describe('Partieende', () => {
  it('bis zur Enthüllung stehen nur die Summen von davor da und kein Ergebnis', () => {
    const st = tisch(3, 'z5 z6 z7', { goal: 100 });
    Object.assign(gi(st).sum, { h: 97, p1: 60, p2: 10 });
    for (let i = 0; i < 3; i++) stopp(st);
    const v = { ...sicht(st), me: 'h' };
    Object.assign(App, { me: 'h', role: 'host', view: v, zerHide: 'p2' });
    expect(late(v)).toBe(true);
    const s = JSON.parse(JSON.stringify(gier.build(v).szene)) as J;
    expect(plaetze(s).map((p) => p.wert!.zahl)).toEqual([97, 60, 10]);
    expect(s.ergebnis).toBeUndefined();
    expect(JSON.stringify(s)).not.toContain('kruemel');
    const e = bild(st, 'h', 'partieende').s.ergebnis as J & { zeilen: J[] };
    expect(e.zeilen.map((z) => [z.platz, z.rang, z.symbol])).toEqual([
      ['h', 1, 'krone'],
      ['p1', 2, undefined],
      ['p2', 3, 'kruemel'],
    ]);
  });
});
