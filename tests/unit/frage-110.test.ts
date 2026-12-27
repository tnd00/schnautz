/* Frage 110 (Ja des Users, 25.12.2026): vier kleine Regeln, die am Tisch auffielen. Die Farben prüft tisch-kontrast.test.ts. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DK_SHEET } from '../../src/content/texts/status-dk';
import { abortRanking } from '../../src/game/abort';
import { act } from '../../src/game/actions';
import { reignOf } from '../../src/game/games';
import { resultOf } from '../../src/game/result';
import { checkInstant } from '../../src/game/schnautz';
import { takeSeat } from '../../src/game/seats';
import { shEnd } from '../../src/game/shithead';
import { addPlayer, newState } from '../../src/game/state';
import type { Card, GameKind, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { dkSheet } from '../../src/ui/render/durak';
import { szSpec } from '../../src/ui/render/schnautz';
import { shSheet } from '../../src/ui/render/shithead';
import { rngF } from './helpers';

const P = (st: State, id: string) => st.players.find((p) => p.id === id)!;

/** Gastgeber h, Gast p1 und p2, die laufende Partie ohne Uhr. `ki` macht p2 zur KI */
function table(game: GameKind, ki = true): State {
  const rng = rngF(7);
  const st = newState('h', 'Mia');
  addPlayer(st, 'p1', 'Ben');
  addPlayer(st, 'p2', 'Robo');
  if (game !== 'schnautz') act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0 } }, rng);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  if (ki) P(st, 'p2').bot = true;
  return st;
}

describe('Platz einer KI, die schon als Erste fertig war', () => {
  /** p2 ist fertig, `vorher` läuft davor oder danach, dann verliert p1 */
  function shithead(wann: 'nie' | 'vorher' | 'nachher'): State {
    const st = table('shithead');
    st.players.forEach((p) => act(st, p.id, { type: 'shready' }));
    expect(st.phase).toBe('play');
    if (wann === 'vorher') takeSeat(st, 'p2', 'Lena');
    st.sh!.finished = ['p2'];
    P(st, 'p2').place = 1;
    if (wann === 'nachher') takeSeat(st, 'p2', 'Lena');
    st.sh!.finished.push('h');
    P(st, 'h').place = 2;
    shEnd(st, 'p1');
    return st;
  }

  it('Shithead: Wer sich danach hinsetzt, bekommt weder Sieg noch Krone und keine Partie in die Bilanz', () => {
    const st = shithead('nachher');
    expect(st.winner).toBeNull();
    expect(reignOf(st)).toMatchObject({ win: null, lose: 'p1' });
    expect(P(st, 'p2').wins).toBe(0);
    expect(P(st, 'p2').stats?.shithead).toBeUndefined();
    expect(st.evening!.rows.find((r) => r.id === 'p2')?.g.shithead).toBeUndefined();
    // Für alle anderen zählt die Partie, der Platz bleibt in der Rangliste
    expect(P(st, 'h').stats?.shithead).toMatchObject({ games: 1, places: 2 });
    expect(st.result).toMatchObject({ ranking: ['p2', 'h'], shithead: 'p1' });
    // Die App bekommt „nicht mitgespielt“ (place 0)
    expect(resultOf(viewFor(st, 'p2'), 'ABCD')?.place).toBe(0);
    expect(resultOf(viewFor(st, 'h'), 'ABCD')?.place).toBe(2);
    // Auf dem Blatt steht der Platz ohne Krone und ohne „zuerst fertig“
    expect(shSheet(viewFor(st, 'h'))!.rows[0]).toMatchObject({ id: 'p2', place: 1, hat: undefined, tone: undefined });
    // Ab der nächsten Partie zählt alles
    expect(act(st, 'h', { type: 'tolobby' })).toBeNull();
    expect(act(st, 'h', { type: 'start' }, rngF(3))).toBeNull();
    expect(P(st, 'p2').late).toBeUndefined();
    // Wer das Ende verpasst hat und erst jetzt wiederkommt, bekommt den Sieg der KI auch nicht nachgereicht
    expect(viewFor(st, 'p2').prev).toBeUndefined();
    expect(viewFor(st, 'h').prev?.rk.map((x) => x.slice(0, 2))).toEqual([
      ['p2', 1],
      ['h', 2],
      ['p1', 3],
    ]);
  });

  it('Shithead: Die KI selbst und wer noch mitgespielt hat, bekommen Sieg und Krone', () => {
    for (const wann of ['nie', 'vorher'] as const) {
      const st = shithead(wann);
      expect(st.winner, wann).toBe('p2');
      expect(reignOf(st)?.win, wann).toBe('p2');
      expect(P(st, 'p2').stats?.shithead, wann).toMatchObject({ games: 1, wins: 1 });
      expect(shSheet(viewFor(st, 'h'))!.rows[0], wann).toMatchObject({ id: 'p2', tone: 'win' });
    }
  });

  it.each([true, false])('Durak: ebenso, erst danach hingesetzt: %s', (nachher) => {
    const st = table('durak');
    const D = st.dk!;
    Object.assign(D, { trump: 'H6', deck: [], att: 'h', def: 'p1', limit: 6, finished: ['p2'], done: [] });
    D.P = { h: ['SA'], p1: ['D7', 'C8'], p2: [] };
    P(st, 'p2').place = 1;
    if (nachher) takeSeat(st, 'p2', 'Lena');
    expect(act(st, 'h', { type: 'dkattack', idx: [0] })).toBeNull();
    expect(act(st, 'p1', { type: 'dktake' })).toBeNull();
    expect(st.phase).toBe('over');
    expect(D.durak).toBe('p1');
    expect(st.winner).toBe(nachher ? null : 'p2');
    expect(reignOf(st)).toMatchObject({ win: nachher ? null : 'p2', lose: 'p1' });
    expect(P(st, 'p2').stats?.durak?.games).toBe(nachher ? undefined : 1);
    const { core } = dkSheet(viewFor(st, 'h'))!.rows.find((r) => r.id === 'p2')!;
    expect(core).toBe(nachher ? DK_SHEET.done : DK_SHEET.first);
  });
});

describe('Spicker, Abbruch um Coins', () => {
  const plaetze = (st: State) => Object.fromEntries(abortRanking(st, 'h').map(([id, place]) => [id, place]));

  it('Punkte der Partie und offene Karten der laufenden Runde zählen zusammen', () => {
    const st = table('cabo', false);
    st.phase = 'play';
    const karten = (...c: Card[]) => c.map((x, i) => ({ id: i, c: x, up: true })) as never;
    Object.assign(st.cb!.P, { h: karten('S7'), p1: karten('S8', 'S9'), p2: karten('S7') });
    // p2 liegt mit weniger offen da, p1 liegt über die ganze Partie vorn
    P(st, 'p1').cbp = 10;
    P(st, 'p2').cbp = 60;
    expect(plaetze(st)).toMatchObject({ p1: 1, p2: 2, h: 3 });
    // Ohne Punkte entscheidet, was offen liegt
    P(st, 'p1').cbp = P(st, 'p2').cbp = 0;
    expect(plaetze(st)).toMatchObject({ p2: 1, p1: 2 });
    // Am Rundenende stecken die Karten schon in den Punkten
    P(st, 'p1').cbp = 17;
    P(st, 'p2').cbp = 20;
    st.phase = 'end';
    expect(plaetze(st)).toMatchObject({ p1: 1, p2: 2 });
  });
});

describe('Schnautz', () => {
  it.each([
    ['31', ['HA', 'HK', 'H10'], ['SA', 'SK', 'S10'], 'sz31'],
    ['Feuer', ['HA', 'SA', 'CA'], null, 'szFire'],
  ] as [string, Card[], Card[] | null, 'sz31' | 'szFire'][])(
    'Beim Austeilen %s: zählt für alle, die es haben',
    (_, h, p1, feld) => {
      const st = table('schnautz', false);
      st.rules.feuer = true;
      st.phase = 'play';
      st.hands = { h, p1: p1 ?? ['HA', 'HK', 'H10'], p2: ['D7', 'S8', 'C9'] };
      st.players.forEach((p) => {
        delete p.stats;
      });
      expect(checkInstant(st)).toBe(true);
      expect(st.players.map((p) => p[feld] ?? 0)).toEqual([1, p1 ? 1 : 0, 0]);
      expect(st.players.map((p) => p.stats?.schnautz?.hot ?? 0)).toEqual([1, p1 ? 1 : 0, 0]);
      // Neben Feuer zählt eine 31 nicht
      if (!p1) expect(P(st, 'p1').sz31).toBeUndefined();
    },
  );

  describe('Stiller Ring', () => {
    beforeEach(() => {
      vi.stubGlobal('document', {
        documentElement: { classList: { contains: () => true } },
        body: { classList: { contains: () => false } },
      });
      Object.assign(App, { me: 'h', sel: { h: null, m: null }, anim: {} });
    });
    const ringe = (st: State): number[] => {
      const html = JSON.stringify(szSpec.center(viewFor(st, 'h')));
      return [...html.matchAll(/class=\\"card([^"\\]*)\\"/g)].flatMap((m, i) =>
        m[1].split(' ').includes('fresh') ? [i] : [],
      );
    };

    it('steht um die getauschte Karte, bei „alle drei“ um alle, bis zum nächsten Zug', () => {
      const st = table('schnautz', false);
      expect(act(st, st.players[st.dealer].id, { type: 'keep' })).toBeNull();
      expect(st.phase).toBe('play');
      const dran = () => st.players[st.turn].id;
      st.hands = { h: ['H7', 'S8', 'C9'], p1: ['D7', 'S9', 'C10'], p2: ['D8', 'S7', 'C8'] };
      st.middle = ['HD', 'D9', 'SB'] as Card[];
      expect(ringe(st)).toEqual([]);
      expect(act(st, dran(), { type: 'swap', h: 0, m: 1 })).toBeNull();
      const eine = ringe(st);
      expect(eine).toHaveLength(1);
      expect(act(st, dran(), { type: 'swapAll' })).toBeNull();
      const alle = ringe(st);
      expect(alle).toHaveLength(3);
      expect(eine[0]).toBe(alle[1]);
      expect(act(st, dran(), { type: 'pass' })).toBeNull();
      expect(ringe(st)).toEqual([]);
    });
  });
});
