/* Bunt: „Erwischen“ (User, 31.12.2026). Ohne die Regel straft die Uhr, das prüfen bunt.test.ts und bunt-frist.test.ts */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { botBunt } from '../../src/bots/bunt';
import { BU_CATCH_MS, BU_QUICK_MS, BU_RUF_MS } from '../../src/game/constants';
import type { BuRules } from '../../src/game/bunt-typen';
import type { State } from '../../src/game/types';
import { BOTS } from '../../src/net/bots';
import { BU_GRACE_MS, buSync } from '../../src/net/bunt';
import { H } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { arten, bu, dran, eintrag, lage as leer, leg, nein, ok, sicht, zahl } from './bunt-tisch';

const versand = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: versand,
}));

const lage = (hands: string[], l: Parameters<typeof leer>[1] = {}, R: Partial<BuRules> = {}): State =>
  leer(hands, l, { catch: true, ...R });
const spaet = (st: State, p: string): void => ok(st, { type: 'bulate', p }, 'h');
const erwisch = (st: State, p: string, wer: string): void => ok(st, { type: 'bucatch', p }, wer);

describe('Regeln', () => {
  it('erst die Zeit zum Rufen, dann darf jeder außer der Person selbst tippen, auch außer der Reihe', () => {
    const st = lage(['16 21', '17 22', '36 37 38']);
    leg(st, '16');
    expect(bu(st)).toMatchObject({ late: ['h'], eins: [] });
    expect(nein(st, { type: 'bucatch', p: 'h' }, 'p2')).toBe('bu.noCatch');
    spaet(st, 'h');
    expect(zahl(st, 'h')).toBe(1);
    expect(bu(st)).toMatchObject({ late: ['h'], eins: ['h'] });
    expect(nein(st, { type: 'bucatch', p: 'h' }, 'h')).toBe('bu.noCatch');
    expect(nein(st, { type: 'bucatch', p: 'p1' }, 'p2')).toBe('bu.noCatch');
    const { t } = bu(st);
    erwisch(st, 'h', 'p2');
    expect(zahl(st, 'h')).toBe(3);
    expect(eintrag(st, 'buforgot')).toMatchObject({ p: 'h', by: 'p2', cnt: 2 });
    expect(bu(st)).toMatchObject({ late: [], eins: [], t });
    expect(dran(st)).toBe('p1');
    // Wer eine Sekunde später tippt, geht leer aus
    expect(nein(st, { type: 'bucatch', p: 'h' }, 'p1')).toBe('bu.noCatch');
  });

  it('wer gerufen hat, lässt sich nicht erwischen und steht auch nicht zur Auswahl', () => {
    const st = lage(['16 21', '17 22', '36 37 38']);
    ok(st, { type: 'buruf' });
    leg(st, '16');
    expect(bu(st)).toMatchObject({ late: [], eins: [] });
    expect(nein(st, { type: 'bulate', p: 'h' }, 'h')).toBe('any.hostOnly');
    expect(nein(st, { type: 'bucatch', p: 'h' }, 'p1')).toBe('bu.noCatch');
  });

  it('rufen geht, bis jemand tippt, und nach dem Ende kostet es nichts mehr', () => {
    const st = lage(['16 21', '17 22', '36 37 38']);
    leg(st, '16');
    spaet(st, 'h');
    ok(st, { type: 'buruf' }, 'h');
    expect(bu(st)).toMatchObject({ late: [], eins: [], ruf: ['h'] });
    expect(nein(st, { type: 'bucatch', p: 'h' }, 'p1')).toBe('bu.noCatch');
    expect(zahl(st, 'h')).toBe(1);
    const st2 = lage(['16 11', '18 22', '19 37 38']);
    leg(st2, '16');
    spaet(st2, 'h');
    leg(st2, '18');
    leg(st2, '19');
    spaet(st2, 'h');
    expect(bu(st2).late).toEqual(['p1']);
    expect(nein(st2, { type: 'bucatch', p: 'h' }, 'p1')).toBe('bu.noCatch');
    leg(st2, '11');
    expect(eintrag(st2, 'buplay')).toMatchObject({ last: true });
    expect(st2.winner).toBe('h');
  });

  it('die letzte Karte ohne Ruf kostet weiter sofort zwei Karten', () => {
    const st = lage(['1s 16', '28 29'], { pile: '19' });
    leg(st, '1s');
    spaet(st, 'h');
    leg(st, '16');
    expect(st.phase).toBe('play');
    expect(zahl(st, 'h')).toBe(2);
    expect(eintrag(st, 'buforgot')).not.toHaveProperty('by');
    expect(bu(st)).toMatchObject({ late: [], eins: [] });
  });

  it('wächst oder wechselt die Hand, gibt es nichts mehr zu erwischen', () => {
    const st = lage(['16 21', '17 22', '36 37 38'], { pile: '15' }, { swap: true });
    leg(st, '16');
    spaet(st, 'h');
    leg(st, '17');
    expect(bu(st).seat).toBe(true);
    ok(st, { type: 'buswap', p: 'h' });
    expect(bu(st)).toMatchObject({ late: [], eins: [] });
    expect(arten(st)).not.toContain('buforgot');
  });

  it('um Coins gilt es immer, auch wenn im Stand etwas anderes steht', () => {
    const st = lage(['16 21', '17 22', '36 37 38'], {}, { catch: false });
    Object.assign(st.rules, { open: true, stake: 100 });
    leg(st, '16');
    spaet(st, 'h');
    expect(zahl(st, 'h')).toBe(1);
    expect(bu(st).eins).toEqual(['h']);
  });

  it('die KI holt einen vergessenen Ruf nicht nach', () => {
    const st = lage(['1s 16', '28 29'], { pile: '19' });
    leg(st, '1s');
    expect(bu(st).late).toEqual(['h']);
    for (const lvl of ['weak', 'normal', 'strong'] as const)
      expect(botBunt(sicht(st, 'h'), undefined, lvl)?.type).toBe('buplay');
  });
});

describe('Uhr beim Gastgeber', () => {
  const RUF = BU_QUICK_MS + BU_GRACE_MS;
  const FANG = BU_CATCH_MS + BU_GRACE_MS;
  function gastgeber(st: State): State {
    App.role = 'host';
    H.st = st;
    H.live = true;
    buSync(st);
    return st;
  }
  const zug = (st: State, c: string): void => {
    leg(st, c);
    buSync(st);
  };
  const warte = (ms: number): void => void vi.advanceTimersByTime(ms);
  let zufall: { mockReturnValue(n: number): unknown };

  beforeEach(() => {
    vi.useFakeTimers();
    zufall = vi.spyOn(Math, 'random');
    zufall.mockReturnValue(0.99);
    versand.mockReset();
    versand.mockImplementation(() => H.st && buSync(H.st));
  });
  afterEach(() => {
    buSync(leer(['16 21', '17 22']));
    Object.assign(App, { role: null });
    Object.assign(H, { st: null, live: false });
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('ohne Einsatz eine Sekunde zum Rufen, um Coins vier, beides mit einer Sekunde für den Weg', () => {
    for (const [stake, ms] of [
      [0, RUF],
      [100, BU_RUF_MS + BU_GRACE_MS],
    ]) {
      const st = lage(['16 21', '17 22 23', '36 37 38']);
      if (stake) Object.assign(st.rules, { open: true, stake });
      gastgeber(st);
      zug(st, '16');
      warte(ms - 1);
      expect(bu(st).eins, String(stake)).toEqual([]);
      warte(1);
      expect(bu(st).eins, String(stake)).toEqual(['h']);
    }
  });

  it('endet nach drei Sekunden und dem Weg, wenn die nächste Person schon fertig ist, und kostet nichts', () => {
    const st = gastgeber(lage(['16 21', '17 22 23', '36 37 38']));
    zug(st, '16');
    warte(500);
    zug(st, '17');
    warte(RUF - 500 + FANG - 1);
    expect(bu(st)).toMatchObject({ eins: ['h'], late: ['h'] });
    warte(1);
    expect(bu(st)).toMatchObject({ eins: [], late: [] });
    expect(zahl(st, 'h')).toBe(1);
    expect(arten(st)).not.toContain('buforgot');
  });

  it('wartet auf die nächste Person und endet dann mit ihrem Zug', () => {
    const st = gastgeber(lage(['16 21', '17 22 23', '36 37 38']));
    zug(st, '16');
    warte(60_000);
    expect(bu(st)).toMatchObject({ eins: ['h'], late: ['h'] });
    zug(st, '17');
    expect(bu(st)).toMatchObject({ eins: [], late: [] });
  });

  it('eine KI merkt es in sechs von zehn Fällen nach 1,5 bis 3,5 Sekunden', () => {
    for (const [wert, ab] of [
      [0, 1500],
      [0.59, 1500 + 0.59 * 2000],
      [0.61, 0],
    ]) {
      const st = lage(['16 21', '17 22 23', '36 37 38']);
      st.players[1].bot = st.players[2].bot = true;
      gastgeber(st);
      zufall.mockReturnValue(wert);
      zug(st, '16');
      warte(RUF);
      if (!ab) {
        warte(60_000);
        expect(arten(st)).not.toContain('buforgot');
        continue;
      }
      warte(ab - 1);
      expect(arten(st)).not.toContain('buforgot');
      warte(1);
      expect(eintrag(st, 'buforgot')).toMatchObject({ p: 'h', by: wert ? 'p2' : 'p1' });
      warte(60_000);
      expect(arten(st).filter((x) => x === 'buforgot')).toHaveLength(1);
    }
  });

  it('eine angehaltene KI (Zeitraffer) erwischt niemanden', () => {
    const st = lage(['16 21', '17 22 23', '36 37 38']);
    st.players[1].bot = true;
    gastgeber(st);
    zufall.mockReturnValue(0);
    BOTS.hold = true;
    zug(st, '16');
    warte(60_000);
    BOTS.hold = false;
    expect(bu(st).eins).toEqual(['h']);
  });

  it('wer rechtzeitig ruft oder erwischt wird, hört von keiner KI mehr', () => {
    for (const wie of ['ruf', 'mensch'] as const) {
      const st = lage(['16 21', '17 22 23', '36 37 38']);
      st.players[2].bot = true;
      gastgeber(st);
      zufall.mockReturnValue(0);
      zug(st, '16');
      warte(RUF + 1000);
      if (wie === 'ruf') ok(st, { type: 'buruf' }, 'h');
      else erwisch(st, 'h', 'p1');
      buSync(st);
      warte(60_000);
      expect(arten(st).filter((x) => x === 'buforgot')).toHaveLength(wie === 'ruf' ? 0 : 1);
      expect(zahl(st, 'h')).toBe(wie === 'ruf' ? 1 : 3);
    }
  });

  it('ein neuer Stand fängt neu an, als Gast passiert nichts', () => {
    const alt = gastgeber(lage(['16 21', '17 22 23', '36 37 38']));
    zug(alt, '16');
    warte(RUF);
    const st = gastgeber(structuredClone(alt));
    warte(FANG - 1);
    expect(bu(st).eins).toEqual(['h']);
    App.role = 'guest';
    warte(60_000);
    leg(st, '17');
    expect(bu(st).eins).toEqual(['h']);
    expect(bu(alt).eins).toEqual(['h']);
  });
});
