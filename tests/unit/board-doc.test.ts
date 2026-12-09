/*
 * Bestenliste als Daten für die Swift-App (W25, src/ui/render/board-doc.ts): Spalten, Reihenfolge und Werte wie im
 * Bogen (boardHTML). Das Beispiel tests/fixtures/bridge/data-board.json entsteht aus demselben Aufbau.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAMES } from '../../src/game/games';
import { addPlayer, newState } from '../../src/game/state';
import type { GameKind, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { boardHTML } from '../../src/ui/render/board';
import { boardDoc } from '../../src/ui/render/board-doc';
import './helpers';

/** Mia (Gastgeber), Ben (Gast) und die KI Kalle, `g` gewählt, drei fertige Partien mit Bilanz */
function table(g: GameKind, played = true): State {
  const st = newState('h', 'Mia');
  addPlayer(st, 'a', 'Ben');
  addPlayer(st, 'b', 'Kalle');
  st.players[2]!.bot = true;
  st.game = g;
  if (!played) return st;
  const [mia, ben, kalle] = st.players;
  mia!.stats = { [g]: { games: 3, wins: 1, places: 6, coasters: 5, hot: 1, cabos: 2, cabosOk: 1, bets: 2, betPts: 4 } };
  ben!.stats = { [g]: { games: 3, wins: 2, places: 4, coasters: 2, hot: 2, cabos: 1, cabosOk: 1 } };
  kalle!.stats = { [g]: { games: 3, wins: 0, places: 8, coasters: 7, hot: 0 } };
  ben!.shc = 1;
  kalle!.shc = 2;
  kalle!.dkc = 1;
  return st;
}

/** Erster Abschnitt des Bogens (das gewählte Spiel): Spaltenköpfe und je Zeile Name und Werte */
function sheet(html: string): { heads: string[]; rows: { name: string; vals: string[] }[] } {
  const sec = html.split('</section>')[0]!;
  return {
    heads: [...sec.matchAll(/class="lbc"[^>]*>([^<]*)/g)].map((m) => m[1]!),
    rows: sec
      .split('role="row">')
      .slice(2)
      .map((r) => ({
        name: /class="lbname">([^<]*)/.exec(r)![1]!,
        vals: [...r.matchAll(/class="lbv"[^>]*>([^<]*)/g)].map((m) => m[1]!),
      })),
  };
}

describe('boardDoc', () => {
  describe.each(GAMES)('%s', (g) => {
    it.each(['h', 'a'])('aus Sicht von %s: Spalten, Reihenfolge und Werte wie im Bogen', (me) => {
      const v = viewFor(table(g), me);
      App.me = me;
      const doc = boardDoc(v);
      const html = sheet(boardHTML(v));
      expect(doc.game).toBe(g);
      expect(doc.played).toBe(3);
      expect(doc.columns.map((c) => c.title)).toEqual(html.heads.map((h) => h.replace('&amp;', '&')));
      expect(new Set(doc.columns.map((c) => c.key)).size).toBe(doc.columns.length);
      expect(doc.rows.map((r) => r.values)).toEqual(html.rows.map((r) => r.vals));
      expect(doc.rows.map((r) => (r.me ? 'Du' : r.name))).toEqual(html.rows.map((r) => r.name));
      expect(doc.rows.filter((r) => r.me).map((r) => r.name)).toEqual([me === 'h' ? 'Mia' : 'Ben']);
      expect(doc.rows.find((r) => r.name === 'Kalle')?.bot).toBe(true);
      // Ben hat die meisten Siege und steht oben
      expect(doc.rows[0]!.name).toBe('Ben');
    });

    it('ohne fertige Partie gibt es keine Zeilen', () => {
      const doc = boardDoc(viewFor(table(g, false), 'h'));
      expect(doc).toMatchObject({ game: g, played: 0, rows: [] });
    });
  });

  it('Shithead zeigt Tipp-Punkte, sobald jemand getippt hat', () => {
    const doc = boardDoc(viewFor(table('shithead'), 'h'));
    expect(doc.columns).toEqual([
      { key: 'wins', title: 'Siege' },
      { key: 'loser', title: 'Shithead' },
      { key: 'place', title: 'Ø Platz' },
      { key: 'tips', title: 'Tipps' },
      { key: 'games', title: 'Partien' },
    ]);
    expect(doc.rows.find((r) => r.name === 'Mia')?.values).toEqual(['1', '0', '2,0', '4', '3']);
  });

  it('das Beispiel der Brücke entsteht aus demselben Aufbau', () => {
    const fx = JSON.parse(readFileSync(new URL('../fixtures/bridge/data-board.json', import.meta.url), 'utf8'));
    expect(fx).toEqual({ e: 'data', what: 'board', game: 'cabo', data: boardDoc(viewFor(table('cabo'), 'h')) });
  });
});
