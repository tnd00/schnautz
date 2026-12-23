/*
 * Pasch: Block eines Gegners (src/ui/pasch/peek.ts). Inhalt nur lesbar und nur Eingetragenes, und er steht im eigenen
 * Platz an der Stelle des eigenen Blocks, die Knopfleiste bleibt.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { PEEK, peekHTML } from '../../src/ui/pasch/peek';
import { paSpecBase } from '../../src/ui/pasch/table';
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
    expect(html).toContain('Bonus <small>36/63</small></span><b>–<small>/35</small></b>');
    // 3 + 9 + 24 + 22 + 25 + 0, ohne Bonus
    expect(html).toContain('<b class="pksum" aria-label="83 Punkte">83</b>');
    // Eingetragenes in Handschrift, eine Null mit Stiftstrich
    expect(html).toContain('<span>Sechser</span><b><span class="phand">24</span><small>/30</small></b>');
    expect(html).toMatch(
      /pkrow zero"><span>Pasch<\/span><b><span class="phand">0<\/span><small>\/50<\/small><\/b><svg class="pstrike"/,
    );
    expect(html.match(/class="pstrike"/g)).toHaveLength(1);
    // Frei bleibt leer: keine möglichen Punkte aus meinem Wurf, nichts zum Antippen
    expect(html).toMatch(
      /pkrow free"><span>Chance<\/span><b><span aria-hidden="true">&ndash;<\/span><span class="sr">frei, bis <\/span><small>\/30<\/small>/,
    );
    // Kein Feld zeigt mögliche Punkte aus meinem Wurf (fünf Sechsen gäben 30 bei Chance)
    expect(html).not.toMatch(/>30<small>/);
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

  it('zeigt weitere Pasche klein am Feld Pasch', () => {
    const st = table();
    st.pa!.P.a.pasch = 50;
    st.pa!.x.a = 100;
    App.me = 'h';
    PEEK.pid = 'a';
    expect(peekHTML(viewFor(st, 'h'))).toContain(
      '<span>Pasch <small><span class="sr">weitere Pasche </span>+100</small></span><b><span class="phand">50</span><small>/50</small></b>',
    );
  });

  it('markiert das angesagte Feld der Person am Zug', () => {
    const st = table();
    st.rules.pa = { ...st.rules.pa!, call: true };
    delete st.pa!.s;
    st.turn = st.players.findIndex((p) => p.id === 'a');
    st.pa!.c = 'large';
    App.me = 'h';
    PEEK.pid = 'a';
    const html = peekHTML(viewFor(st, 'h'))!;
    expect(html).toMatch(
      /pkrow free called"><span><i class="pcallmk" aria-hidden="true">📣<\/i><span class="sr">angesagt: <\/span>Große Straße/,
    );
    // Bei jemand anderem, der nicht dran ist, gibt es keine Marke
    PEEK.pid = 'b';
    st.pa!.P.b = {};
    expect(peekHTML(viewFor(st, 'h'))).not.toContain('called');
  });

  it('zeigt im Kreis ein ganzes Emoji (W98)', () => {
    const st = table();
    st.players[1].name = '😀 Lena';
    App.me = 'h';
    PEEK.pid = 'a';
    expect(peekHTML(viewFor(st, 'h'))).toContain('>😀</span>');
  });

  it('maskiert Namen', () => {
    const st = table();
    st.players[1].name = '<b>x';
    App.me = 'h';
    PEEK.pid = 'a';
    expect(peekHTML(viewFor(st, 'h'))).toContain('Block von <b>&lt;b&gt;x</b>');
  });
});

describe('Lage im eigenen Platz', () => {
  it('ersetzt Vorschläge und eigenen Block, mit derselben Lage wie der offene Block, Knöpfe bleiben', () => {
    const st = table();
    App.me = 'h';
    const v = viewFor(st, 'h');
    const closed = paSpecBase.me(v);
    expect(closed && 'rows' in closed ? closed.cls : []).not.toContain('paopen');
    PEEK.pid = 'a';
    const m = paSpecBase.me(v);
    if (!m || !('rows' in m)) throw new Error('kein Platz');
    expect(m.rows).toContain('id="papeek"');
    expect(m.rows).not.toContain('data-act="pafield"');
    expect(m.cls).toEqual(expect.arrayContaining(['paopen', 'papeeking']));
    expect(m.bar?.btns.map((b) => b.act)).toEqual(['pablock', 'paroll']);
  });
});
