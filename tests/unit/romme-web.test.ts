/* Rommé am Web-Tisch: Figuren passen ins Feld, jede Karte steht einmal offen da, Tipps werden zu Zügen */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoAction } from '../../src/game/romme-typen';
import type { State } from '../../src/game/types';
import { App } from '../../src/ui/app';
import { fitFigs, GAP_X, GAP_Y, STEP } from '../../src/ui/romme/cards';
import { roAway, roTap } from '../../src/ui/romme/input';
import { RO, roReset } from '../../src/ui/romme/logic';
import { roSheet } from '../../src/ui/romme/sheet';
import { roStatus } from '../../src/ui/romme/status';
import { roCenter, roMe, roSeatSay, roSpecBase } from '../../src/ui/romme/table';
import { BAR } from '../../src/ui/table/bar';
import { meHTML } from '../../src/ui/table/me';
import { opponentsHTML } from '../../src/ui/table/opponents';
import { centerHTML } from '../../src/ui/table/pile';
import { type El, parseHTML, qsa, rngF } from './helpers';
import { act, lage, sicht, zieh } from './romme-tisch';

const net = vi.hoisted(() => ({ doAct: vi.fn(), showReject: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: net.doAct }));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/sound')>()),
  unlockAudio: () => undefined,
  sfx: () => () => undefined,
}));
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/feedback')>()),
  noteTap: () => undefined,
  showReject: net.showReject,
}));

const setze = (st: State, ich = 'h'): void =>
  void Object.assign(App, {
    me: ich,
    role: ich === 'h' ? 'host' : 'guest',
    view: sicht(st, ich),
    zerHide: '',
    busy: false,
  });
const zeichne = (): El => {
  App.busy = false;
  return parseHTML(
    `<div id="center">${centerHTML(roCenter(App.view!)!)}</div><div id="me">${meHTML(roMe(App.view!)!)}</div>`,
  );
};
const tipp = (act: string, dataset: Record<string, string> = {}): RoAction | undefined => {
  net.doAct.mockClear();
  net.showReject.mockClear();
  App.busy = false;
  // Die Sperre gleich nach einem Wechsel der Knöpfe ist vorbei
  BAR.at = 0;
  expect(roTap(act, { dataset } as unknown as HTMLElement)).toBe(true);
  return net.doAct.mock.calls[0]?.[0] as RoAction | undefined;
};
beforeEach(roReset);
afterAll(() => void Object.assign(App, { me: '', role: null, view: null, busy: false }));

describe('fitFigs', () => {
  it('jede Figur steht einmal in einer Zeile, nichts ragt heraus, und größer ginge es nicht', () => {
    const rng = rngF(5);
    for (let i = 0; i < 300; i++) {
      const ns = Array.from({ length: 1 + Math.floor(rng() * 36) }, () => 3 + Math.floor(rng() ** 4 * 11));
      const [W, H] = [
        [342, 267],
        [326, 150],
        [860, 300],
      ][i % 3];
      const { w, rows } = fitFigs(ns, W, H, 46);
      expect(rows.flat().sort((a, b) => a - b)).toEqual(ns.map((_, k) => k));
      if (w === 12) continue;
      const breit = (r: number[]): number =>
        r.reduce((s, k) => s + w * (1 + STEP * (ns[k] - 1)), 0) + GAP_X * w * (r.length - 1);
      for (const r of rows) expect(breit(r)).toBeLessThanOrEqual(W + 1);
      expect(rows.length * w * 1.4 + (rows.length - 1) * GAP_Y * w).toBeLessThanOrEqual(H);
    }
  });

  it('am Handy bleiben Karten lesbar: 15 Figuren zu viert mindestens 26 px breit', () => {
    expect(fitFigs(Array<number>(15).fill(4), 342, 267, 46).w).toBeGreaterThanOrEqual(26);
  });
});

describe('Web-Tisch', () => {
  const tischMit = (): State => {
    const st = lage({
      h: 'S9 S6 HD HK HA C5',
      figs: [{ by: 'p1', k: 'run', c: ['S5', 'X1', 'S7', 'S8'], at: 5 }],
      open: ['h', 'p1'],
    });
    zieh(st, 'X4');
    return st;
  };

  it('zeigt jede Karte einmal und offen, auch die Joker', () => {
    setze(tischMit());
    const t = zeichne();
    const fk = qsa(t, '[data-fk]').map((e) => e.attrs['data-fk']);
    for (const c of ['fig:S5', 'fig:X1', 'fig:S7', 'fig:S8', 'hand:S9', 'hand:X4', 'pile:D2'])
      expect(
        fk.filter((x) => x === c),
        c,
      ).toHaveLength(1);
    expect(qsa(t, '.card.joker')).toHaveLength(2);
    // Rücken gibt es nur am Stapel
    expect(qsa(t, '.card.back').length).toBe(3);
    expect(qsa(t, '[data-fk="fig:X1"]')[0].attrs['aria-label']).toBe('Joker als Pik 6');
    expect(qsa(t, '.actions .btn').map((b) => b.attrs['data-act'])).toEqual(['rosort', 'roback', 'rolay', 'rodrop']);
  });

  it('Tipps: wählen, anlegen, zurücknehmen, ablegen, daneben', () => {
    const st = tischMit();
    setze(st);
    tipp('rocard', { fk: 'hand:S9' });
    expect(RO.sel).toEqual(['S9']);
    const a = tipp('rofig', { f: '1' });
    expect(a).toEqual({ type: 'roadd', f: 1, cards: ['S9'] });
    expect(act(st, 'h', a!)).toBeNull();
    setze(st);
    expect(qsa(zeichne(), '.rofig .card.neu')).toHaveLength(1);
    expect(tipp('rotile', { fk: 'fig:S9', i: '1' })).toEqual({ type: 'roback', card: 'S9' });
    tipp('rocard', { fk: 'hand:C5' });
    expect(tipp('ropile')).toEqual({ type: 'rodrop', card: 'C5' });
    App.busy = false;
    roAway();
    expect(RO.sel).toEqual([]);
    expect(tipp('rodrop')).toBeUndefined();
    expect(net.showReject).toHaveBeenCalledWith({ e: 'any.pickCard' }, 'rodrop');
  });

  it('vor der Enthüllung verrät nichts fremde Karten, Punkte oder den Packesel', () => {
    const st = lage({ h: 'S9', p1: 'H4 H5 D9', p2: 'CK SK', open: ['h'] }, { rounds: 1 });
    zieh(st, 'D3');
    st.ro!.P.h = ['S9'];
    expect(act(st, 'h', { type: 'rodrop', card: 'S9' })).toBeNull();
    expect(st.phase).toBe('over');
    setze(st);
    const html = (): string => {
      const v = App.view!;
      const spec = { ...roSpecBase, status: roStatus, sheet: roSheet };
      return opponentsHTML(v, spec) + centerHTML(roCenter(v)!) + meHTML(roMe(v)!);
    };
    const verraten = (s: string): string[] =>
      ['roshow', 'Herz 4', 'Herz 5', 'Kreuz K', 'Punkt', 'Packesel', '👑', ' · '].filter((x) => s.includes(x));
    App.zerHide = 'h';
    expect(verraten(html())).toEqual([]);
    // Gegenprobe: Danach liegen die Karten offen da
    App.zerHide = '';
    expect(verraten(html())).toEqual(
      expect.arrayContaining(['roshow', 'Herz 4', 'Kreuz K', 'Punkt', 'Packesel', '👑']),
    );
  });

  it('offene Resthände: bis sieben Karten ganz, darüber sechs und eine Zahl', () => {
    const sieben = 'C2 C3 C4 C5 C6 C7 C8';
    const zwoelf = 'D3 D4 D5 D6 D7 D8 D9 D10 DB DD DK DA';
    const st = lage({ h: 'S9', p1: sieben, p2: zwoelf, open: ['h'] }, { rounds: 1 });
    zieh(st, 'H3');
    st.ro!.P.h = ['S9'];
    expect(act(st, 'h', { type: 'rodrop', card: 'S9' })).toBeNull();
    setze(st);
    const t = parseHTML(opponentsHTML(App.view!, { ...roSpecBase, status: roStatus, sheet: roSheet }));
    expect(qsa(t, '.roshow').map((e) => [qsa(e, '.card').length, qsa(e, '.more').length])).toEqual([
      [7, 0],
      [6, 1],
    ]);
  });

  it('letzte Karte: Der Vorleser sagt es am fremden und am eigenen Platz gleich', () => {
    const st = lage({ h: 'H5 H6', p1: 'C2', p2: 'S9', open: ['p1'] });
    const v = sicht(st, 'p2');
    App.me = 'p2';
    const [, p1, p2] = v.players;
    expect(roSeatSay(v, p1)).toBe('1 Karte, hat ausgelegt, letzte Karte');
    expect(roSeatSay(v, p2)).toBe('1 Karte, letzte Karte');
  });

  it('Kopf am Feld: bei einer Runde nichts, sonst die Runde', () => {
    const kopf = (rounds: number): string => {
      const st = lage({ h: 'S9 S6' }, { rounds });
      setze(st);
      return roCenter(App.view!)!.cap;
    };
    expect([kopf(1), kopf(3)]).toEqual(['', 'Runde 1 von 3']);
  });

  it('Klopfen steht bei der Ablage und nur, wenn es geht', () => {
    const st = lage({ h: 'S9 S6', p1: 'C3 C4', p2: 'D3 D4' }, { klopfen: true });
    setze(st);
    expect(qsa(zeichne(), '.roknock')).toHaveLength(0);
    setze(st, 'p1');
    expect(qsa(zeichne(), '.ropile .roknock')).toHaveLength(1);
    expect(tipp('roknock')).toEqual({ type: 'roknock', card: 'D2' });
  });
});
