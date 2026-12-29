/*
 * Wächter für den Rausschmiss-Tisch der App: ganze Partien mit 2 bis 8 Leuten. Jede Eingabe der Szene
 * (src/native/tisch/raus.ts) führt zu genau einem Zug, den der Gastgeber annimmt, jeder Zug der KI ist angeboten, und
 * jede Figur steht auf einem Feld, das es gibt. Mit TISCH_OUT=<ordner> legt er Szenen für den Prüfer ab.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { botRaus } from '../../src/bots/raus';
import { dropOf } from '../../src/game/drop';
import { raShowMs } from '../../src/game/clock';
import { RA_SHOW } from '../../src/game/constants';
import { raLogic } from '../../src/game/raus';
import type { RaAction, RaRules } from '../../src/game/raus-typen';
import type { State, View } from '../../src/game/types';
import { type Built, dropKey, type J, type Kino, type Tools } from '../../src/native/tisch/base';
import { raus } from '../../src/native/tisch/raus';
import { App } from '../../src/ui/app';
import '../../src/ui/raus/index';
import './helpers';
import { wuerfel } from './gier-tisch';
import { dran, frisch, ra, stell, tisch, wirf, zieh, zug } from './raus-tisch';

const net = vi.hoisted(() => ({ doAct: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: net.doAct }));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), unlockAudio: () => undefined }));

const OUT = process.env.TISCH_OUT;
let sent: RaAction[] = [];
let nr = 0;
beforeEach(() => {
  sent = [];
  net.doAct.mockReset();
  net.doAct.mockImplementation((a: RaAction) => void sent.push(a));
});
afterAll(() => void Object.assign(App, { me: '', role: null, view: null, zerHide: '', busy: false }));

const sicht = (st: State, me: string): View => ({ ...JSON.parse(JSON.stringify(st)), me }) as View;
type Tap = { ok: boolean; grund?: string };
type Figur = J & {
  id: string;
  platz: string;
  ort: string;
  tap?: Tap;
  zug?: { nach: string; weg: string[]; raus?: string };
};
type Zone = J & {
  id: string;
  tap?: Tap;
  teile: Figur[];
  ring: number;
  leute: { platz: string; tor: number; ein: number }[];
};
interface Bild {
  b: Built;
  s: J;
  v: View;
}
function bild(st: State, ich: string, name = ''): Bild {
  const v = sicht(st, ich);
  Object.assign(App, { me: ich, role: ich === 'h' ? 'host' : 'guest', view: v, zerHide: '', busy: false });
  const b = raus.build(v);
  const s = JSON.parse(JSON.stringify(b.szene)) as J;
  if (OUT && (name || nr++ % 400 === 0)) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `raus-${name || nr}.json`), JSON.stringify({ e: 'szene', szene: s }));
  }
  return { b, s, v };
}
const zone = (s: J, id: string): Zone => ((s.mitte as J).zonen as Zone[]).find((z) => z.id === id)!;
const figuren = (s: J): Figur[] => zone(s, 'brett').teile;
const fig = (s: J, id: string): Figur => figuren(s).find((f) => f.id === id)!;
const hinweis = (s: J): string | undefined => (s.hinweis as { text: string } | undefined)?.text;

/** Tipp über die Szene, gibt den Zug zurück und zählt Ablehnungen */
function tipp({ b, v }: Bild, id: string): { a?: RaAction; fail: number } {
  sent = [];
  let fail = 0;
  const t: Tools = { fail: () => void fail++, mine: () => undefined };
  b.hits.get(id)!(v, t);
  App.busy = false;
  return { a: sent[0], fail };
}

/** Jeder Ort gehört zum Brett, auf keinem stehen zwei, und mein Tor ist unten */
function stimmt(st: State, ich: string, s: J): void {
  const B = zone(s, 'brett');
  const S = ra(st);
  const orte = B.teile.map((f) => f.ort);
  expect(new Set(orte).size).toBe(orte.length);
  expect(B.teile).toHaveLength(S.ids.length * S.P.h.length);
  if (S.ids.includes(ich)) expect(B.leute.find((l) => l.platz === ich)!.tor).toBe(0);
  for (const f of B.teile) {
    const i = Number(f.id.split(':f')[1]);
    const x = S.P[f.platz][i];
    const L = B.leute.find((l) => l.platz === f.platz)!;
    if (x < 0) expect(f.ort).toBe(`${f.platz}:warte:${i}`);
    else if (x >= S.W) expect(f.ort).toBe(`${f.platz}:ziel:${x - S.W}`);
    else expect(f.ort).toBe(`ring:${(L.tor + x) % B.ring}`);
    expect(f.sag).toBeTruthy();
    if (!f.zug) continue;
    expect(f.zug.weg.at(-1)).toBe(f.zug.nach);
    const da = B.teile.find((g) => g.ort === f.zug!.nach);
    expect(da?.id).toBe(f.zug.raus);
  }
}

const ARTEN: Partial<RaRules>[] = [{}, { zwang: true }, { haus: true, tor: true, sechs: true, figs: 4 }, { figs: 2 }];

describe('Ganze Partien über die Szene', () => {
  it.each([2, 3, 4, 5, 6, 7, 8])('zu %i: jeder angebotene Zug gilt, jeder Zug der KI ist angeboten', (n) => {
    ARTEN.forEach((R, k) => {
      const rng = wuerfel(100 * n + k);
      const st = frisch(n, rng, R);
      for (let i = 0; st.phase === 'play'; i++) {
        if (i > 5000) throw new Error('endet nicht');
        const id = dran(st);
        const da = bild(st, id);
        stimmt(st, id, da.s);
        const tipps = [
          { id: 'schale', ok: zone(da.s, 'schale').tap!.ok },
          ...figuren(da.s).flatMap((f) => (f.tap ? [{ id: f.id, ok: f.tap.ok }] : [])),
          ...figuren(da.s).flatMap((f) => (f.zug ? [{ id: f.zug.nach, ok: true }] : [])),
        ];
        const zuege = new Set<string>();
        for (const x of tipps) {
          const { a, fail } = tipp(da, x.id);
          expect([!!a, fail], x.id).toEqual(x.ok ? [true, 0] : [false, 1]);
          if (!a) continue;
          expect(zug(structuredClone(st), id, a, wuerfel(1))).toBeNull();
          zuege.add(a.type === 'ramove' ? `f${a.i}` : a.type);
        }
        // Ziehen führt zum selben Zug wie der Tipp
        for (const f of figuren(da.s)) {
          expect(da.b.quellen.has(f.id)).toBe(!!f.tap);
          if (!f.zug) continue;
          const d = da.b.drops.get(dropKey(f.id, f.zug.nach))!;
          expect(dropOf(da.v, id, d.key, d.dst)).toMatchObject({ ok: true, a: tipp(da, f.id).a });
        }
        for (const f of figuren(da.s)) if (f.tap && !f.tap.ok) expect(f.tap.grund).toBeTruthy();
        const a = botRaus(da.v, rng, 'normal')!;
        expect(zuege).toContain(a.type === 'ramove' ? `f${a.i}` : a.type);
        // Wer nicht dran ist, bekommt nichts zum Antippen
        const wer = st.players.find((p) => p.id !== id)!.id;
        const fremd = bild(st, wer);
        stimmt(st, wer, fremd.s);
        expect(fremd.b.hits.size + fremd.b.gesten.size).toBe(0);

        const vor = fremd.v;
        expect(zug(st, id, a, rng)).toBeNull();
        const nach = bild(st, wer);
        const neu = nach.v.log.filter((e) => e.n > vor.n);
        const film = raus.kino!(vor, nach.v, neu) as Kino;
        const pause = neu.reduce((ms, e) => ms + (e.k === 'raroll' && e.o ? RA_SHOW.open : 0), 0);
        // Uhr und Bild laufen gleich lang
        expect(film.dauerMs + pause).toBe(raShowMs(neu));
        for (const x of film.schritte) {
          expect(x.beiMs + x.dauerMs!).toBeLessThanOrEqual(film.dauerMs);
          if (x.art !== 'laufen') continue;
          expect(x.proFeldMs).toBe(RA_SHOW.step);
          expect((x.weg as string[]).at(-1)).toBe(fig(nach.s, x.teil as string).ort);
          expect(x.von).toBe(figuren(fremd.s).find((f) => f.id === x.teil)!.ort);
        }
        const flug = film.schritte.find((x) => x.art === 'rauswurf');
        if (flug) expect(fig(nach.s, flug.teil as string).ort).toBe(flug.nach);
      }
      const { s } = bild(st, 'h', k ? '' : `ende-${n}`);
      stimmt(st, 'h', s);
      expect((s.ergebnis as J).zeilen).toHaveLength(n);
      // Der Stubenhocker: das Sofa im Ergebnis und am Etikett, in der nächsten Partie am Platz
      const hockt = [st.reigns?.raus?.lose].filter(Boolean);
      const plaetze = (x: J): (J & { id: string })[] => x.plaetze as (J & { id: string })[];
      const zeilen = (s.ergebnis as J).zeilen as { platz: string; symbol?: string }[];
      expect(zeilen.filter((z) => z.symbol === 'sofa').map((z) => z.platz)).toEqual(hockt);
      const amEtikett = plaetze(s).filter((p) => (p.etikett as J | undefined)?.symbol === 'sofa');
      expect(amEtikett.map((p) => p.id)).toEqual(hockt);
      expect(raLogic.begin(st, rng, true)).toBeNull();
      const neu = plaetze(bild(st, 'h').s).filter((p) => (p.zeichen as string[] | undefined)?.includes('sofa'));
      expect(neu.map((p) => p.id)).toEqual(hockt);
    });
  });
});

describe('Einzelne Lagen', () => {
  // Wurf und Zug in einem Kino, wie nach einer kurzen Lücke im Netz. Zugleich die Beispiele für die App
  it.each([
    ['laufen', [3, -1, -1], [9, -1, -1], 4, {}, ['wuerfeln', 'laufen']],
    ['rauswurf', [17, -1, -1], [4, -1, -1], 3, {}, ['wuerfeln', 'laufen', 'rauswurf']],
    ['rauswurf-tor-gross', [12, -1, -1], [30, -1, -1], 2, { tor: true }, ['wuerfeln', 'laufen', 'rauswurf']],
    ['start', [-1, -1, -1], [9, -1, -1], 6, {}, ['wuerfeln', 'laufen']],
    ['ins-ziel', [30, -1, -1], [9, -1, -1], 3, {}, ['wuerfeln', 'laufen']],
  ] as [string, number[], number[], number, Partial<RaRules>, string[]][])(
    'Kino %s: jeder Schritt beginnt, wo der vorige aufhört',
    (name, h, p1, wurf, regeln, arten) => {
      const st = tisch(2, regeln);
      stell(st, { h, p1 });
      const vor = bild(st, 'h');
      wirf(st, wurf);
      zieh(st, 0);
      const nach = bild(st, 'h');
      const film = raus.kino!(
        vor.v,
        nach.v,
        nach.v.log.filter((e) => e.n > vor.v.n),
      )!;
      expect(film.schritte.map((x) => x.art)).toEqual(arten);
      expect(film.schritte[1]).toMatchObject({ teil: 'h:f0', von: fig(vor.s, 'h:f0').ort });
      const flug = film.schritte[2];
      if (flug) {
        expect(flug).toMatchObject({ teil: 'p1:f0', von: fig(vor.s, 'p1:f0').ort, nach: fig(nach.s, 'p1:f0').ort });
        expect(!!flug.gross).toBe(name.endsWith('gross'));
        expect(/^ring:/.test(flug.nach as string)).toBe(!!regeln.tor);
      }
      if (OUT)
        writeFileSync(
          join(OUT, `raus-kino-${name}.json`),
          JSON.stringify({ e: 'szene', szene: { ...nach.s, kino: film } }),
        );
    },
  );

  it('Rauswurf: Die Figur nennt ihren Weg und wen sie trifft, das Kino läuft erst und wirft dann', () => {
    const st = tisch(2);
    stell(st, { h: [17, 10, -1], p1: [4, -1, -1] });
    wirf(st, 3);
    const da = bild(st, 'h', 'wahl-rauswurf');
    expect(fig(da.s, 'h:f0').zug).toEqual({ nach: 'ring:20', weg: ['ring:18', 'ring:19', 'ring:20'], raus: 'p1:f0' });
    expect(fig(da.s, 'h:f0').sag).toContain('raus');
    expect(fig(da.s, 'h:f2').tap!.ok).toBe(false);
    expect(fig(da.s, 'h:f0').allein).toBeUndefined();
    zieh(st, 0);
    const nach = bild(st, 'h');
    const film = raus.kino!(
      da.v,
      nach.v,
      nach.v.log.filter((e) => e.n > da.v.n),
    )!;
    expect(film.schritte.map((x) => [x.art, x.beiMs])).toEqual([
      ['laufen', 0],
      ['rauswurf', 3 * RA_SHOW.step],
    ]);
    expect(film.schritte[1]).toMatchObject({ von: 'ring:20', nach: 'p1:warte:0', durch: 'h' });
    expect(film.schritte[1]).not.toHaveProperty('gross');
  });

  // Dieselbe Lage wie „wahl“ in tests/e2e/raus.spec.ts (VOLL), zum Vergleich mit dem Bild vom Web-Tisch
  it.each([
    ['acht', 3],
    ['vier8', 4],
  ])('volles Brett %s: die Eins trifft die Figur direkt vor meiner', (name, figs) => {
    const st = tisch(8, { figs });
    const { ids, W } = ra(st);
    const voll = [[2, 8], [3, W + 2], [4, W + 1, W + 2], [1], [2, W], [5], [3, W + 1], [4, -1, W + 2]];
    stell(st, Object.fromEntries(ids.map((id, q) => [id, Array.from({ length: figs }, (_, k) => voll[q][k] ?? -1)])));
    wirf(st, 1);
    const { s } = bild(st, 'h', `${name}-kreuz`);
    expect(fig(s, 'h:f1').zug).toEqual({ nach: 'ring:9', weg: ['ring:9'], raus: 'p1:f0' });
    expect(fig(s, 'p1:f0').ort).toBe('ring:9');
  });

  it('gedreht: Für p1 liegt dessen Tor unten, wer zuschaut, sieht es wie die erste Person', () => {
    const st = tisch(4);
    stell(st, { h: [3, -1, -1], p1: [0, -1, -1] });
    expect(fig(bild(st, 'p1').s, 'h:f0').ort).toBe('ring:33');
    expect(fig(bild(st, 'p1').s, 'p1:f0').ort).toBe('ring:0');
    expect(fig(bild(st, 'h').s, 'p1:f0').ort).toBe('ring:10');
    st.players.push({ ...st.players[1], id: 'neu', name: 'Neu' });
    const s = bild(st, 'neu', 'zuschauer').s;
    expect(fig(s, 'h:f0').ort).toBe('ring:3');
    expect(figuren(s)).toHaveLength(12);
  });

  it('nur ein Zug: `allein` und der Hinweis, mit einer Sechs ist jede wartende recht', () => {
    const st = tisch(2);
    stell(st, { h: [4, -1, -1] });
    wirf(st, 3);
    let da = bild(st, 'h', 'nur-einer');
    expect(
      figuren(da.s)
        .filter((f) => f.allein)
        .map((f) => f.id),
    ).toEqual(['h:f0']);
    expect(hinweis(da.s)).toBeTruthy();
    stell(st, { h: [4, -1, -1] });
    wirf(st, 6);
    da = bild(st, 'h', 'sechs');
    expect(
      figuren(da.s)
        .filter((f) => f.zug)
        .map((f) => [f.id, f.zug!.weg]),
    ).toEqual([
      ['h:f1', ['ring:0']],
      ['h:f2', ['ring:0']],
    ]);
    expect(tipp(da, 'h:f2').a).toMatchObject({ type: 'ramove', i: 2 });
  });

  it('Becher: Wischen wirft mit Richtung, drei Versuche zählen mit, danach nennt er den Grund', () => {
    const st = tisch(2);
    stell(st, { h: [-1, -1, -1] });
    let da = bild(st, 'h', 'drei-wuerfe');
    expect(zone(da.s, 'schale').wurf).toEqual({ nr: 0, max: 3 });
    da.b.gesten.get('schale')!(da.v, { fail: () => undefined, mine: () => undefined }, 40, 70);
    App.busy = false;
    expect(sent).toEqual([{ type: 'raroll', t: ra(st).t, fl: { a: 40, v: 70 } }]);
    wirf(st, 2);
    da = bild(st, 'h');
    expect(zone(da.s, 'schale').wurf).toEqual({ nr: 1, max: 3 });
    wirf(st, 6);
    da = bild(st, 'h');
    expect(zone(da.s, 'schale')).toMatchObject({ wurf: { nr: 2, max: 3 }, tap: { ok: false } });
    expect(tipp(da, 'schale').fail).toBe(1);
  });

  it('Anwürfeln: Am Platz steht, was dort gefallen ist', () => {
    const st = frisch(3, () => 0);
    wirf(st, 4, 'h');
    const s = bild(st, 'p1', 'anwuerfeln').s;
    const platz = (s.plaetze as (J & { id: string })[]).find((p) => p.id === 'h')!;
    expect(platz.etikett).toMatchObject({ text: '4' });
    expect(zone(s, 'schale').tap).toMatchObject({ ok: true });
  });
});
