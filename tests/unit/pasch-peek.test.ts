/*
 * Pasch: Block eines Gegners (src/ui/pasch/peek.ts). Inhalt nur lesbar und nur Eingetragenes, und wohin der Zettel
 * kommt, ohne Wurfleiste, Becher oder eigene Knöpfe zu verdecken.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { PEEK, peekGaps, peekHTML, peekSlot } from '../../src/ui/pasch/peek';
import { rngF } from './helpers';

function table(): State {
  const rng = rngF(3);
  const st = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  addPlayer(st, 'a', 'Lena');
  addPlayer(st, 'b', 'Tom');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  st.pa!.P.a = { n1: 3, n3: 9, n6: 24, k3: 22, full: 25, pasch: 0 };
  st.pa!.dice = [6, 6, 6, 6, 6];
  st.pa!.roll = 1;
  return st;
}

afterEach(() => {
  PEEK.pid = null;
  App.me = '';
});

describe('peekHTML', () => {
  it('zeigt den Block der gewählten Person mit Kopf, Bonus und Summe, nur lesbar', () => {
    const st = table();
    App.me = 'h';
    PEEK.pid = 'a';
    const html = peekHTML(viewFor(st, 'h'))!;
    expect(html).toContain('Block von <b>Lena</b>');
    expect(html).toContain('>L</span>');
    expect(html).toContain('Bonus <small>36 von 63</small>');
    // 3 + 9 + 24 + 22 + 25 + 0, ohne Bonus
    expect(html).toContain('<b class="pksum" aria-label="83 Punkte">83</b>');
    expect(html).toContain('<span>Sechser</span><b>24</b>');
    expect(html).toMatch(/pkrow zero"><span>Pasch<\/span><b>0<\/b>/);
    // Frei bleibt leer: keine möglichen Punkte aus meinem Wurf, nichts zum Antippen
    expect(html).toMatch(/pkrow free"><span>Chance<\/span><b><span class="sr">frei<\/span><\/b>/);
    expect(html).not.toMatch(/data-act|<button|tabindex/);
  });

  it('null ohne Wahl, für mich selbst, für Fremde ohne Block und außerhalb der Partie', () => {
    const st = table();
    App.me = 'h';
    const v = viewFor(st, 'h');
    expect(peekHTML(v)).toBeNull();
    PEEK.pid = 'h';
    expect(peekHTML(v)).toBeNull();
    PEEK.pid = 'zz';
    expect(peekHTML(v)).toBeNull();
    PEEK.pid = 'a';
    expect(peekHTML({ ...v, phase: 'over' })).toBeNull();
  });

  it('maskiert Namen', () => {
    const st = table();
    st.players[1].name = '<b>x';
    App.me = 'h';
    PEEK.pid = 'a';
    expect(peekHTML(viewFor(st, 'h'))).toContain('Block von <b>&lt;b&gt;x</b>');
  });
});

describe('Lage des Zettels', () => {
  it('ohne Hindernis eine Lücke über die ganze Höhe', () => {
    expect(peekGaps(50, 800, [])).toEqual([[50, 800]]);
  });

  it('Wurfleiste oben und eigene Knöpfe unten: Lücke dazwischen, mit Abstand', () => {
    const gaps = peekGaps(50, 800, [
      { top: 120, bottom: 170 },
      { top: 740, bottom: 790 },
    ]);
    expect(gaps).toEqual([
      [798, 800],
      [178, 732],
      [50, 112],
    ]);
  });

  it('unterste passende Lücke, sonst knapp, sonst skaliert, zu eng: null', () => {
    const gaps: [number, number][] = [
      [600, 700],
      [100, 400],
    ];
    expect(peekSlot(gaps, 90, 70)).toEqual({ bottom: 700, tight: false, scale: 1 });
    expect(peekSlot(gaps, 250, 200)).toEqual({ bottom: 400, tight: false, scale: 1 });
    expect(peekSlot(gaps, 400, 280)).toEqual({ bottom: 400, tight: true, scale: 1 });
    expect(peekSlot(gaps, 500, 400)).toEqual({ bottom: 400, tight: true, scale: 0.75 });
    expect(peekSlot(gaps, 500, 400, false)).toBeNull();
    expect(peekSlot(gaps, 900, 800)).toBeNull();
    expect(peekSlot([], 10, 10)).toBeNull();
  });
});
