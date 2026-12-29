import { describe, expect, it } from 'vitest';
import { cbShowPlan } from '../../src/game/cabo-show';
import { PLAYABLE } from './helpers';
import { raShowMs } from '../../src/game/clock';
import { SZ_SHOW, szShowPlan } from '../../src/game/schnautz-show';
import type { CaboResult, Card, GameKind, LogEntry, SchnautzResult } from '../../src/game/types';
import { TAUNTS } from '../../src/content/taunts';
import tauntsPasch from '../../src/content/taunts/pasch.json' with { type: 'json' };
import tauntsSchocken from '../../src/content/taunts/schocken.json' with { type: 'json' };
import {
  CB_RUN_MS,
  decisivePlay,
  dkSlowMs,
  PA_STICH_MS,
  paStichMs,
  planOf,
  revealDelayOf,
  slowExtraMs,
  SZ_SINK_MS,
  szSinkMs,
  ZER_SHDONE_MS,
  ZER_SLOW_FLIGHT_MS,
} from '../../src/ui/ceremony-plan';
import { registerUI, uiOf } from '../../src/ui/game-ui';
import { paPlan } from '../../src/ui/pasch/ceremony';
import tauntsRomme from '../../src/content/taunts/romme.json' with { type: 'json' };
import tauntsMaumau from '../../src/content/taunts/maumau.json' with { type: 'json' };
import tauntsGier from '../../src/content/taunts/gier.json' with { type: 'json' };
import { giPlan } from '../../src/ui/gier/ceremony';
import { glPlan } from '../../src/ui/glocke/ceremony';
import { raPlan } from '../../src/ui/raus/ceremony';
import { roPlan } from '../../src/ui/romme/ceremony';
import { mmPlan } from '../../src/ui/maumau/ceremony';
import { buPlan } from '../../src/ui/bunt/ceremony';
import { scPlan } from '../../src/ui/schocken/ceremony';

// Das Drehbuch von Pasch steht in src/ui/pasch/ceremony.ts, das Stück trägt es beim Laden ein
registerUI('pasch', { ...uiOf('pasch')!, plan: paPlan });

const e = (x: Partial<LogEntry> & { k: string }, n: number): LogEntry => ({ n, ...x }) as LogEntry;

describe('Zeitplan der Zeremonie', () => {
  it('findet den Zug, mit dem die vorletzte Person fertig wurde', () => {
    const fresh = [
      e({ k: 'shplay', p: 'a', cards: ['HA'], src: 'hand' }, 1),
      e({ k: 'shplay', p: 'b', cards: ['H5', 'D5'], src: 'down' }, 2),
      e({ k: 'shburn', p: 'b', four: false, cut: false, cnt: 5 }, 3),
      e({ k: 'shdone', p: 'b', place: 2 }, 4),
      e({ k: 'shend', p: 'c' }, 5),
    ];
    expect(decisivePlay(fresh)?.n).toBe(2);
    expect(slowExtraMs({ cards: ['H5', 'D5'] })).toBe(ZER_SLOW_FLIGHT_MS + 110);
    expect(revealDelayOf('shithead', fresh, 1000)).toBe(1000 + ZER_SLOW_FLIGHT_MS + 110 + ZER_SHDONE_MS + 840);
    // Ohne Sequenz gibt es keine Zeitlupe
    expect(revealDelayOf('shithead', fresh, 0)).toBe(ZER_SHDONE_MS + 840);
  });

  it('liefert nichts ohne Shithead oder wenn shdone nicht direkt davor steht', () => {
    expect(decisivePlay([e({ k: 'shplay', p: 'b', cards: ['H5'], src: 'hand' }, 1), e({ k: 'shend' }, 2)])).toBeNull();
    expect(
      decisivePlay([
        e({ k: 'shplay', p: 'b', cards: ['H5'], src: 'hand' }, 1),
        e({ k: 'chat', p: 'x', text: 'hi' }, 2),
        e({ k: 'shend', p: 'c' }, 3),
      ]),
    ).toBeNull();
  });
});

describe('Drehbuch je Spiel (planOf)', () => {
  it('deckt alle Spiele ab, Schnautz seit 2.11 mit Krönung', () => {
    const kinds = PLAYABLE.map((g) => [g, planOf(g).kind] as const);
    expect(Object.fromEntries(kinds)).toEqual({
      schnautz: 'crown',
      shithead: 'shame',
      durak: 'shame',
      cabo: 'crown',
      pasch: 'crown',
      schocken: 'shame',
      romme: 'crown',
      maumau: 'crown',
      bunt: 'crown',
      gier: 'crown',
      glocke: 'crown',
      raus: 'crown',
    });
  });

  it('hat je Spiel das eigene Zeichen und die eigene Endart', () => {
    const look = (g: GameKind) => {
      const p = planOf(g);
      return p.kind === 'none' ? null : [p.mark, p.endKind, p.doneKind, p.sfx, p.what];
    };
    expect(look('shithead')).toEqual(['💩', 'shend', 'shdone', 'jlose_sh', 'Shithead']);
    expect(look('durak')).toEqual(['🤡', 'dkend', 'dkout', 'jlose_dk', 'Durak']);
    expect(look('cabo')).toEqual(['👑', 'cbend', null, 'jwin_cb', 'Spicker-König']);
    expect(look('schnautz')).toEqual(['👑', 'szend', null, 'jwin_sz', 'Sieger']);
    expect(look('pasch')).toEqual(['👑', 'paend', null, 'jwin_pa', 'Sieger']);
    expect(look('schocken')).toEqual(['🎩', 'scend', null, 'jwin_sc', 'Deckelkopf']);
    expect(look('romme')).toEqual(['👑', 'roend', 'roscore', 'jwin_rm', 'Sieger']);
    expect(look('maumau')).toEqual(['👑', 'mmend', 'mmscore', 'jwin_mm', 'Sieger']);
    expect(look('bunt')).toEqual(['👑', 'buend', 'buscore', 'jwin_rm', 'Sieger']);
    expect(look('gier')).toEqual(['👑', 'giend', 'giscore', 'jwin_gi', 'Sieger']);
    // Krönung ohne Limette (gehört Cabo), die Sprüche gibt es (Pasch-Töpfe laden mit dem Stück)
    expect(planOf('pasch')).toMatchObject({ tone: 'gold', palette: 'party' });
    const p = planOf('pasch');
    const pots: Record<string, readonly string[]> = { ...TAUNTS.screen, ...tauntsPasch.screen };
    if (p.kind !== 'none')
      for (const k of [p.taunts.self, p.taunts.other, p.taunts.stays ?? ''])
        expect(pots[k]?.length, k).toBeGreaterThan(3);
  });

  it('Rausschmiss krönt erst, wenn die letzte Figur steht und die rausgeworfene zu Hause ist', () => {
    const fresh = (x: object): LogEntry[] =>
      [
        { k: 'ramove', p: 'a', i: 0, v: 30, z: 36, ...x },
        { k: 'raend', p: 'a' },
      ].map((y, i) => ({ ...y, n: i + 1 })) as LogEntry[];
    // Sechs Felder dauern 900 ms, das deckt der Anlauf
    expect(revealDelayOf('raus', fresh({}), 0)).toBe(raPlan.leadMs);
    // Mit einem Rauswurf im letzten Zug vor der Notbremse sind es 1800 ms, das ist mehr als der Anlauf
    const wurf = fresh({ to: 'b', j: 0 });
    expect(raShowMs(wurf)).toBeGreaterThan(raPlan.leadMs);
    expect(revealDelayOf('raus', wurf, 0)).toBeGreaterThan(raShowMs(wurf));
    expect(revealDelayOf('raus', wurf, 0, { ffwd: true })).toBe(raPlan.leadMs);
  });

  it('nimmt ab dem zweiten Titel den Wiederholungsspruch, die Töpfe gibt es mit {name} und {n}', () => {
    const again = Object.fromEntries(
      PLAYABLE.map((g) => [g, (planOf(g) as { taunts?: { again?: string } }).taunts?.again]),
    );
    expect(again).toEqual({
      schnautz: undefined,
      shithead: 'shAgain',
      durak: 'dkDurakAgain',
      cabo: 'cbKingAgain',
      pasch: undefined,
      schocken: 'scLoserAgain',
      romme: undefined,
      maumau: undefined,
      bunt: undefined,
      gier: undefined,
      glocke: undefined,
      raus: undefined,
    });
    const pots: Record<string, readonly string[]> = {
      ...TAUNTS.screen,
      ...tauntsSchocken.screen,
      ...tauntsRomme.screen,
      ...tauntsMaumau.screen,
      ...tauntsGier.screen,
    };
    for (const k of [
      'shAgain',
      'dkDurakAgain',
      'cbKingAgain',
      'scLoserAgain',
      'roLoserAgain',
      'mmLoserAgain',
      'giLoserAgain',
    ]) {
      expect(pots[k]?.length, k).toBeGreaterThan(3);
      for (const line of pots[k]!) expect(line, k).toMatch(/\{name\}[^]*\{n\}|\{n\}[^]*\{name\}/);
    }
  });
});

describe('Wartezeit bis zur Enthüllung (revealDelayOf)', () => {
  const sh = [
    e({ k: 'shplay', p: 'b', cards: ['H5', 'D5'], src: 'down' }, 1),
    e({ k: 'shdone', p: 'b', place: 2 }, 2),
    e({ k: 'shend', p: 'c' }, 3),
  ];

  it('behält bei Shithead die Zeiten aus 2.6 samt Zeitlupe und Zeit um', () => {
    const slow = ZER_SLOW_FLIGHT_MS + 110;
    expect(ZER_SHDONE_MS).toBe(1100);
    expect(revealDelayOf('shithead', sh, 0)).toBe(1940);
    expect(revealDelayOf('shithead', sh, 1000)).toBe(1000 + slow + 1940);
    expect(revealDelayOf('shithead', sh, 2500)).toBe(2500 + slow + 1940);
    const late = [e({ k: 'timeout', p: 'b' }, 0), ...sh];
    expect(revealDelayOf('shithead', late, 0)).toBe(1940 + 2240);
    expect(revealDelayOf('shithead', late, 1000)).toBe(1000 + slow + 2240 + 1940);
  });

  it('rechnet bei Durak und Cabo ohne Zeitlupe und ohne Zählshow mit denselben Zeiten', () => {
    const dk = [e({ k: 'dkout', p: 'b', place: 2 }, 1), e({ k: 'dkend', p: 'c' }, 2)];
    const cb = [e({ k: 'cbround', scores: {}, caller: null, ok: null, kami: null }, 1), e({ k: 'cbend', p: 'c' }, 2)];
    expect(revealDelayOf('durak', dk, 0)).toBe(ZER_SHDONE_MS + 840);
    expect(revealDelayOf('cabo', cb, 0)).toBe(ZER_SHDONE_MS + 840);
    expect(revealDelayOf('durak', [e({ k: 'timeout', p: 'b' }, 0), ...dk], 0)).toBe(ZER_SHDONE_MS + 840 + 2240);
    expect(revealDelayOf('cabo', [e({ k: 'timeout', p: 'b' }, 0), ...cb], 0)).toBe(ZER_SHDONE_MS + 840 + 2240);
    // Ein Shithead-Ablauf zählt mit, eine Zeitlupe gibt es dort aber nie
    expect(revealDelayOf('durak', dk, 900)).toBe(900 + ZER_SHDONE_MS + 840);
    expect(revealDelayOf('cabo', cb, 900)).toBe(900 + ZER_SHDONE_MS + 840);
  });

  it('wartet bei jedem Spiel mit Zeremonie spieleigen', () => {
    for (const g of PLAYABLE) {
      const p = planOf(g);
      if (p.kind === 'none') continue;
      // Schnautz: Ohne Aufdecken (Vorspulen) steht vorher das Banner der letzten Runde
      const eigen: Partial<Record<GameKind, number>> = {
        schnautz: SZ_SHOW.banner + 540,
        pasch: 1200,
        schocken: scPlan.leadMs,
        romme: roPlan.leadMs,
        maumau: mmPlan.leadMs,
        bunt: buPlan.leadMs,
        gier: giPlan.leadMs,
        glocke: glPlan.leadMs,
        raus: raPlan.leadMs,
      };
      expect(p.leadMs, g).toBe(eigen[g] ?? ZER_SHDONE_MS + 840);
      expect(revealDelayOf(g, [e({ k: p.endKind, p: 'c' } as Partial<LogEntry> & { k: string }, 1)], 0), g).toBe(
        p.leadMs,
      );
    }
  });

  it('fällt bei Schnautz nicht auf Shithead zurück', () => {
    // Ein alter Shithead-Eintrag im Verlauf löst an einem Schnautz-Tisch keine Wartezeit aus
    expect(revealDelayOf('schnautz', sh, 2500)).toBe(0);
    expect(revealDelayOf('shithead', [e({ k: 'szend', p: 'a', down: ['b'] }, 1)], 0)).toBe(0);
  });

  it('ist 0 ohne Partieende des eigenen Spiels', () => {
    expect(revealDelayOf('shithead', [e({ k: 'shplay', p: 'b', cards: ['H5'], src: 'hand' }, 1)], 800)).toBe(0);
    expect(revealDelayOf('durak', sh, 0)).toBe(0);
    expect(revealDelayOf('cabo', sh, 0)).toBe(0);
    expect(revealDelayOf('schnautz', sh, 0)).toBe(0);
    expect(revealDelayOf('pasch', sh, 0)).toBe(0);
    expect(revealDelayOf('shithead', [e({ k: 'paend', p: 'a' }, 1)], 0)).toBe(0);
  });
});

describe('Pasch: Stechen vor der Krone (Hub Stufe 3)', () => {
  const stich = (n: number) => e({ k: 'pastich', d: { a: [6, 6, 5, 1, 2], b: [3, 3, 3, 2, 1] } }, n);
  const end = [e({ k: 'pascore', p: 'b', f: 'chance', pts: 20 }, 1), stich(2), stich(3), e({ k: 'paend', p: 'a' }, 4)];

  it('wartet je Runde Stechen PA_STICH_MS, beim Vorspulen nicht', () => {
    expect(paStichMs(end)).toBe(2 * PA_STICH_MS);
    expect(revealDelayOf('pasch', end, 0)).toBe(2 * PA_STICH_MS + paPlan.leadMs);
    expect(revealDelayOf('pasch', end, 0, { ffwd: true })).toBe(paPlan.leadMs);
    // Ohne Gleichstand kein Stechen, „Zeit um!“ steht davor
    const plain = [e({ k: 'timeout', p: 'b' }, 0), e({ k: 'paend', p: 'a' }, 1)];
    expect(revealDelayOf('pasch', plain, 0)).toBe(2240 + paPlan.leadMs);
    // Ohne paend im Schub keine Wartezeit
    expect(revealDelayOf('pasch', end.slice(0, 3), 0)).toBe(0);
  });

  it('zählt Siege bei Pasch als Titel', () => {
    const v = { players: [{ id: 'a', stats: { pasch: { games: 3, wins: 2 } } }] } as unknown as Parameters<
      typeof paPlan.count
    >[0];
    expect(paPlan.count(v, 'a')).toBe(2);
    expect(paPlan.count(v, 'x')).toBe(0);
  });
});

describe('Zeitlupe und Zählshow vor der Enthüllung (2.10)', () => {
  const dkEnd = (k: 'dkbito' | 'dkpickup', cnt: number, durak: string | null = 'c') => [
    e({ k: 'dkdefend', p: 'b', a: 'S9', d: 'SK' }, 1),
    e({ k, p: 'b', cnt }, 2),
    e({ k: 'dkout', p: 'b', place: 2 }, 3),
    e({ k: 'dkend', p: durak ?? undefined }, 4),
  ];

  it('Durak: Die Karten des letzten Angriffs fliegen in Zeitlupe, die Enthüllung wartet darauf', () => {
    const lead = ZER_SHDONE_MS + 840;
    // Vier Karten zum Bito-Stapel: 80 ms Vorlauf, 40 ms Abstand, 520 ms Flug, dazu die Zeitlupe
    const slow = 80 + 3 * 40 + 520 + ZER_SLOW_FLIGHT_MS;
    expect(dkSlowMs(dkEnd('dkbito', 4), false)).toBe(slow);
    expect(revealDelayOf('durak', dkEnd('dkbito', 4), 0)).toBe(slow + lead);
    // Ab sechs Karten fliegt das Aufnehmen als ein Packen mit 6 ms Abstand
    expect(dkSlowMs(dkEnd('dkpickup', 8), false)).toBe(80 + 7 * 6 + 520 + ZER_SLOW_FLIGHT_MS);
    // „Zeit um!“ läuft neben der Zeitlupe, gewartet wird auf das Längere
    const late = [e({ k: 'timeout', p: 'b' }, 0), ...dkEnd('dkbito', 4)];
    expect(revealDelayOf('durak', late, 0)).toBe(Math.max(slow, 2240) + lead);
  });

  it('Durak: keine Zeitlupe beim Vorspulen und beim Unentschieden', () => {
    expect(dkSlowMs(dkEnd('dkbito', 4), true)).toBe(0);
    expect(revealDelayOf('durak', dkEnd('dkbito', 4), 0, { ffwd: true })).toBe(ZER_SHDONE_MS + 840);
    expect(dkSlowMs(dkEnd('dkbito', 4, null), false)).toBe(0);
    // Ohne Ende im Schub gibt es auch keine Zeitlupe
    expect(dkSlowMs(dkEnd('dkbito', 4).slice(0, 3), false)).toBe(0);
  });

  const result = (o: Partial<CaboResult> = {}): CaboResult => ({
    reason: 'cabo',
    sums: { a: 3, b: 12, c: 20, d: 30 },
    scores: { a: 0, b: 12, c: 20, d: 30 },
    totals: { a: 40, b: 70, c: 90, d: 104 },
    caller: 'a',
    ok: true,
    kami: null,
    resets: [],
    hands: Object.fromEntries(['a', 'b', 'c', 'd'].map((id) => [id, Array<Card>(4).fill('H5')])),
    names: {},
    ...o,
  });
  const cb = [e({ k: 'cbround', scores: {}, caller: 'a', ok: true, kami: null }, 1), e({ k: 'cbend', p: 'a' }, 2)];

  it('Cabo: Die Krone fällt nach Zählshow und Anlauf, Gast und Gastgeber rechnen dieselbe Show', () => {
    const r = result();
    const show = cbShowPlan(r, false).ms;
    expect(show).toBeGreaterThan(0);
    expect(revealDelayOf('cabo', cb, 0, { result: r })).toBe(show + CB_RUN_MS + 300);
    // Nach JSON (wie beim Gast) dieselbe Zahl
    const json = JSON.parse(JSON.stringify(r)) as CaboResult;
    expect(revealDelayOf('cabo', cb, 0, { result: json })).toBe(revealDelayOf('cabo', cb, 0, { result: r }));
    // Läuft „Zeit um!“ länger als die Show, zählt das Längere
    const late = [e({ k: 'timeout', p: 'b' }, 0), ...cb];
    expect(revealDelayOf('cabo', late, 0, { result: r })).toBe(show + CB_RUN_MS + 300);
  });

  it('Cabo: Beim Vorspulen gibt es weder Show noch Anlauf, ohne Ende im Schub keine Wartezeit', () => {
    const r = result();
    expect(revealDelayOf('cabo', cb, 0, { result: r, ffwd: true })).toBe(ZER_SHDONE_MS + 840);
    expect(revealDelayOf('cabo', cb, 0)).toBe(ZER_SHDONE_MS + 840);
    expect(revealDelayOf('cabo', cb.slice(0, 1), 0, { result: r })).toBe(0);
  });
});

describe('Schnautz: Aufdecken, Versinken, Krone (2.11, Punkt 27)', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const r: SchnautzResult = {
    reason: 'knock',
    by: null,
    knocker: 'a',
    hands: Object.fromEntries(ids.map((id) => [id, ['H7', 'S8', 'C9'] as Card[]])),
    vals: Object.fromEntries(ids.map((id, i) => [id, { v: 20 + i, kind: 'normal' as const, suit: 'H' as const }])),
    losers: ['a'],
    changes: { a: { n: 1, to: 'out' } },
    round: 12,
  };
  const result = r;
  const res = e({ k: 'result', reason: 'knock', by: 'a', changes: r.changes, tie: false, names: {} }, 1);
  const end = (down: string[]) => [res, e({ k: 'szend', p: 'd', down }, 2)];

  it('wartet auf das Aufdecken der letzten Runde und das Versinken, Gast und Gastgeber rechnen gleich', () => {
    const show = szShowPlan(r, false).ms;
    expect(show).toBeGreaterThan(0);
    expect(szSinkMs(end(['a']))).toBe(SZ_SINK_MS);
    expect(revealDelayOf('schnautz', end(['a']), 0, { result })).toBe(show + SZ_SINK_MS + 300);
    const json = JSON.parse(JSON.stringify(result)) as SchnautzResult;
    expect(revealDelayOf('schnautz', end(['a']), 0, { result: json })).toBe(show + SZ_SINK_MS + 300);
    // Ging niemand unter (alle anderen gegangen), versinkt auch niemand
    expect(revealDelayOf('schnautz', end([]), 0, { result })).toBe(show + 300);
    // „Zeit um!“ läuft neben der Show, gewartet wird auf das Längere
    expect(revealDelayOf('schnautz', [e({ k: 'timeout', p: 'a' }, 0), ...end(['a'])], 0, { result })).toBe(
      show + SZ_SINK_MS + 300,
    );
  });

  it('zählt die Show am Rundenende nicht doppelt und spielt beim Vorspulen nichts', () => {
    // Am Rundenende ohne szend rechnet nur autonext mit der Show, revealDelayOf ist 0
    expect(revealDelayOf('schnautz', [res], 0, { result })).toBe(0);
    expect(revealDelayOf('schnautz', end(['a']), 0, { result, ffwd: true })).toBe(SZ_SHOW.banner + 540);
    // Ohne Sieger keine Krone und kein Versinken
    expect(szSinkMs([res, e({ k: 'szend', down: ['a'] }, 2)])).toBe(0);
  });
});
