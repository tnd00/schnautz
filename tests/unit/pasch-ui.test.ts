import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { registerLogic } from '../../src/game/lazy-games';
import { paLogic } from '../../src/game/pasch';
import { addPlayer, newState } from '../../src/game/state';
import type { LogEntry, PaState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { bankOrder, paDone, paMax, paPicks, paStich, stichTimes } from '../../src/ui/pasch/logic';
import { PA_FIELDS } from '../../src/game/constants';
import { PA, paSpecBase } from '../../src/ui/pasch/table';
import { rngF, paSkipOpen } from './helpers';

registerLogic('pasch', paLogic);

function table(n: number, short = false, force = false): State {
  const rng = rngF(3);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, seats: 4, fill: false, pa: { short, force } } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  paSkipOpen(st, rng);
  return st;
}
const pa = (st: State) => st.pa as PaState;

describe('Pasch am Tisch: Vorschläge', () => {
  it('sind leer, bevor gewürfelt ist und wenn ich nicht dran bin', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    const other = st.players.find((p) => p.id !== me)!.id;
    expect(paPicks(st, me)).toEqual([]);
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    expect(paPicks(st, other)).toEqual([]);
  });

  it('nennen die drei erlaubten Felder mit den meisten Punkten, bei Gleichstand in Blockreihenfolge', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    expect(paPicks(st, me)).toEqual([
      { f: 'k3', pts: 23 },
      { f: 'chance', pts: 23 },
      { f: 'n6', pts: 18 },
    ]);
    pa(st).P[me].k3 = 23;
    expect(paPicks(st, me).map((p) => p.f)).toEqual(['chance', 'n6', 'n3']);
  });

  it('lassen beim Joker nur das erzwungene obere Feld zu', () => {
    const st = table(2, false, true);
    const me = st.players[st.turn].id;
    pa(st).P[me].pasch = 50;
    pa(st).dice = [4, 4, 4, 4, 4];
    pa(st).roll = 1;
    expect(paPicks(st, me)).toEqual([{ f: 'n4', pts: 20 }]);
  });

  it('zählen in der kurzen Partie nur sieben Felder', () => {
    const st = table(2, true);
    const me = st.players[st.turn].id;
    pa(st).P[me].n1 = 3;
    expect(paDone(st, me)).toEqual({ done: 1, all: 7 });
  });
});

describe('Pasch am Tisch: Stechen', () => {
  it('liest nur die Stechrunden der laufenden Partie', () => {
    const log = [
      { n: 1, k: 'pastich', d: { a: [1, 1, 1, 1, 1] } },
      { n: 2, k: 'game', g: 2, game: 'pasch' },
      { n: 3, k: 'pastich', d: { a: [6, 6, 6, 6, 6], b: [6, 6, 6, 6, 6] } },
      { n: 4, k: 'pastich', d: { a: [1, 2, 3, 4, 5], b: [2, 2, 2, 2, 2] } },
      { n: 5, k: 'paend', p: 'a' },
    ] as LogEntry[];
    expect(paStich(log).map((e) => e.n)).toEqual([3, 4]);
  });

  it('verteilt die Zeilen in der Zeit, die die Zeremonie wartet', () => {
    expect(stichTimes(2, 1800)).toEqual([500, 1400]);
    expect(stichTimes(1, 1800)).toEqual([500]);
    const t = stichTimes(4, 3600);
    expect(t[0]).toBe(500);
    expect(t[3]).toBeLessThanOrEqual(3600 - 400);
  });
});

describe('Pasch am Tisch: Bank', () => {
  it('sortiert hohe Augen nach links, gleiche nach Index, und behält die echten Indizes', () => {
    expect(bankOrder([2, 6, 4, 6, 1], [0, 1, 2, 3, 4])).toEqual([1, 3, 2, 0, 4]);
    expect(bankOrder([2, 6, 4, 6, 1], [4, 0])).toEqual([0, 4]);
    expect(bankOrder([3, 3, 3, 3, 3], [3, 1])).toEqual([1, 3]);
  });

  const bankIdx = (html: string): number[] =>
    [...(html.split('class="pbank"')[1] ?? '').matchAll(/data-i="(\d)"/g)].map((m) => Number(m[1]));
  const trayIdx = (html: string): number[] =>
    [...(html.split('class="ptray"')[1]?.split('class="pbank"')[0] ?? '').matchAll(/data-i="(\d)"/g)].map((m) =>
      Number(m[1]),
    );
  const center = (st: State, me: string): string => {
    App.me = me;
    return paSpecBase.center(viewFor(st, me))!.stacks[0].body;
  };

  it('zeigt gehaltene nach Augen sortiert, ein Tipp nennt weiter den echten Würfel', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    Object.assign(pa(st), { dice: [2, 5, 6, 1, 5], held: [true, true, true, false, false], roll: 1 });
    const html = center(st, me);
    expect(bankIdx(html)).toEqual([2, 1, 0]);
    expect(html).toContain('data-act="padie" data-i="2" data-drag="bank"');
    expect(trayIdx(html)).toEqual([3, 4]);
  });

  it('nach dem dritten Wurf liegen alle in der Bank, erst wenn sie gelandet sind, ohne Ring', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    Object.assign(pa(st), { dice: [2, 5, 6, 1, 5], held: [false, true, false, false, false], roll: 3 });
    PA.land = true;
    expect(bankIdx(center(st, me))).toEqual([1]);
    PA.land = false;
    const html = center(st, me);
    expect(bankIdx(html)).toEqual([2, 1, 4, 0, 3]);
    expect(trayIdx(html)).toEqual([]);
    expect(html).not.toContain(' held');
    // Auch wer zusieht, sieht dieselbe Bank
    const other = st.players.find((p) => p.id !== me)!.id;
    expect(bankIdx(center(st, other))).toEqual([2, 1, 4, 0, 3]);
  });

  it('vor dem ersten Wurf liegen fünf Würfel ruhig da, beim Schütteln rutschen sie weg', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    expect((center(st, me).match(/class="pdie prest"/g) ?? []).length).toBe(5);
    pa(st).shk = true;
    expect((center(st, me).match(/class="pdie prest gone me"/g) ?? []).length).toBe(5);
  });
});

describe('Pasch am Tisch: Becher', () => {
  it('zeigt bei Leuten, die nicht dran sind, wer würfelt, nicht den fremden Wurfstand', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    const other = st.players.find((p) => p.id !== me)!;
    pa(st).roll = 1;
    App.me = other.id;
    const cup = paSpecBase.me(viewFor(st, other.id));
    const label = cup && 'bar' in cup ? (cup.bar?.btns[1].label ?? '') : '';
    expect(label).toContain(`<small class="pwho"><span>${st.players[st.turn].name}</span> würfelt</small>`);
    expect(label).not.toContain('Wurf 2 von 3');
    App.me = me;
    const mine = paSpecBase.me(viewFor(st, me));
    expect(mine && 'bar' in mine ? mine.bar?.btns[1].label : '').toContain('Wurf 2 von 3');
  });
});

describe('Pasch am Tisch: offener Block', () => {
  /** Offener Block von `me` als Markup, je Feld die Kachel */
  function block(st: State, me: string): { html: string; tile: (f: string) => string } {
    App.me = me;
    PA.open = true;
    const m = paSpecBase.me(viewFor(st, me));
    PA.open = false;
    if (!m || !('rows' in m)) throw new Error('kein Platz');
    const html = m.rows;
    return { html, tile: (f) => html.match(new RegExp(`<button[^>]*data-f="${f}"[\\s\\S]*?</button>`))?.[0] ?? '' };
  }

  it('kennt den Höchstwert je Feld, zusammen mit Bonus 375', () => {
    expect(paMax('n4')).toBe(20);
    expect(paMax('large')).toBe(40);
    expect(paMax('chance')).toBe(30);
    expect(PA_FIELDS.reduce((a, f) => a + paMax(f), 0) + 35).toBe(375);
  });

  it('zeigt vor dem ersten Wurf keine möglichen Punkte, nur Eingetragenes und Höchstwerte', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    pa(st).P[me].n3 = 9;
    const { html, tile } = block(st, me);
    expect(tile('n3')).toContain('class="pf set"');
    expect(tile('n3')).toContain('<span>9</span><small>/15</small>');
    expect(tile('chance')).toContain('class="pf free"');
    expect(tile('chance')).toContain('<span>–</span><small>/30</small>');
    expect(tile('chance')).toMatch(/aria-disabled="true" aria-description="Erst würfeln\."/);
    expect(tile('chance')).toContain('data-fk="zone:pa-chance"');
    expect(html).not.toMatch(/pf (can|lock)|best/);
    // Bonus unter Oben, keine Summenzeile (die Summe steht in der Pille)
    expect(html).toContain('Bonus <small>9/63</small></span><b>–<small>/35</small></b>');
    expect(html).not.toContain('Summe');
  });

  it('füllt wählbare Felder mit den möglichen Punkten und markiert das beste', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    const { tile } = block(st, me);
    expect(tile('k3')).toContain('class="pf can best"');
    expect(tile('k3')).toContain('<span>23</span><small>/30</small>');
    expect(tile('k3')).toContain('bestes Feld');
    expect(tile('k3')).not.toContain('aria-disabled');
    expect(tile('n1')).toContain('class="pf can zero"');
    expect(tile('chance')).toContain('class="pf can"');
  });

  it('wartet mit den Punkten, bis die Würfel liegen', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    PA.land = true;
    const flying = block(st, me).html;
    PA.land = false;
    expect(flying).toContain('class="pblock pawait"');
    expect(block(st, me).html).toContain('class="pblock"');
  });

  it('sperrt beim Joker mit Schloss und Grund, unten gilt der Festwert', () => {
    const st = table(2, false, true);
    const me = st.players[st.turn].id;
    Object.assign(pa(st).P[me], { pasch: 50, n4: 12 });
    pa(st).x[me] = 50;
    pa(st).dice = [4, 4, 4, 4, 4];
    pa(st).roll = 2;
    const { tile } = block(st, me);
    expect(tile('n6')).toContain('class="pf lock"');
    expect(tile('n6')).toContain('class="plk"');
    expect(tile('n6')).toMatch(/aria-disabled="true" aria-description="Solange unten/);
    expect(tile('large')).toContain('class="pf can best"');
    expect(tile('large')).toContain('<span>40</span><small>/40</small>');
    // Weitere Pasche klein am Feld Pasch
    expect(tile('pasch')).toContain('Pasch <small>+50</small>');
    expect(tile('pasch')).toContain('weitere Pasche 50');
  });

  it('zeigt im fremden Zug keine Punkte aus dessen Wurf', () => {
    const st = table(2);
    const other = st.players.find((p) => p.id !== st.players[st.turn].id)!.id;
    pa(st).dice = [6, 6, 6, 6, 6];
    pa(st).roll = 1;
    const { html } = block(st, other);
    expect(html).not.toMatch(/pf (can|lock)|best/);
  });
});
