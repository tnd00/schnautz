import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { shCanBet } from '../../src/game/bets';
import { addBot, newState } from '../../src/game/state';
import type { GameKind, State } from '../../src/game/types';
import { finish, spool, spoolCheck, type Spooled } from '../../src/dev/spool';
import { rngF } from './helpers';

/** Host mit KIs in der Lobby. */
function table(game: GameKind, bots: number): State {
  const rng = rngF(5);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0 } }, rng);
  for (let i = 0; i < bots; i++) addBot(st, rng);
  return st;
}

function ok(r: Spooled | null): Spooled {
  if (!r) throw new Error('nichts gefunden');
  return r;
}

describe('Zeitraffer im Dev-Menü', () => {
  it('Shithead: Stand direkt vor dem letzten Zug, ich werde Shithead', () => {
    const st0 = table('shithead', 3);
    const before = st0.log.length;
    const r = ok(spool(st0, 'h', 'end', 'lose', 11));
    expect(st0.phase).toBe('lobby');
    expect(r.st.phase).toBe('play');
    // Verlauf von vorher plus ein Hinweis, die Zählung läuft weiter
    expect(r.st.log).toHaveLength(before + 1);
    expect(r.st.log.at(-1)).toMatchObject({ k: 'chat', p: 'h' });
    expect(r.st.log.at(-1)!.n).toBe(r.st.n);
    expect(r.last).not.toBeNull();
    expect(finish(r.st, r.last!)).toBeNull();
    expect(r.st.phase).toBe('over');
    expect(r.st.result).toMatchObject({ reason: 'shithead', shithead: 'h' });
    expect(r.st.log.map((e) => e.k).slice(-2)).toEqual(['shdone', 'shend']);
  });

  it('Shithead: ich gewinne, auch aus einer laufenden Partie', () => {
    const st0 = table('shithead', 3);
    const r0 = ok(spool(st0, 'h', 'end', 'any', 3));
    finish(r0.st, r0.last!);
    const r = ok(spool(r0.st, 'h', 'end', 'win', 21));
    finish(r.st, r.last!);
    expect(r.st.phase).toBe('over');
    expect(r.st.sh!.finished[0]).toBe('h');
    expect(r.st.games).toBe(r0.st.games + 1);
  });

  it('Shithead: ich bin fertig und darf tippen, auch direkt nach einer Partie', () => {
    const r = ok(spool(table('shithead', 3), 'h', 'done', 'any', 4));
    expect(r.last).toBeNull();
    expect(r.st.phase).toBe('play');
    expect(shCanBet(r.st, 'h')).toBe(true);
    const over = ok(spool(table('shithead', 3), 'h', 'end', 'any', 6));
    finish(over.st, over.last!);
    expect(over.st.phase).toBe('over');
    const next = ok(spool(over.st, 'h', 'done', 'any', 7));
    expect(next.st.games).toBe(over.st.games + 1);
    expect(shCanBet(next.st, 'h')).toBe(true);
  });

  it('Schnautz: Runde und Partie', () => {
    for (const game of ['schnautz', 'cabo', 'romme', 'maumau', 'gier', 'bunt'] as const) {
      const round = ok(spool(table(game, 2), 'h', 'round', 'any', 8));
      expect(['choose', 'play'], game).toContain(round.st.phase);
      finish(round.st, round.last!);
      expect(['end', 'over'], game).toContain(round.st.phase);
    }
    for (const want of ['win', 'lose'] as const) {
      const g = ok(spool(table('glocke', 3), 'h', 'end', want, 9));
      expect(finish(g.st, g.last!)).toBeNull();
      expect(g.st.phase).toBe('over');
      expect(want === 'win' ? g.st.winner : g.st.reigns?.glocke?.lose).toBe('h');
    }
    for (const want of ['win', 'lose'] as const) {
      const r = ok(spool(table('raus', 3), 'h', 'end', want, 9));
      expect(finish(r.st, r.last!)).toBeNull();
      expect(r.st.phase).toBe('over');
      expect(want === 'win' ? r.st.winner : r.st.reigns?.raus?.lose).toBe('h');
    }
    const end = ok(spool(table('schnautz', 2), 'h', 'end', 'win', 9));
    finish(end.st, end.last!);
    expect(end.st.phase).toBe('over');
    expect(end.st.winner).toBe('h');
  });

  it.each(['schocken', 'gier'] as const)('%s: Der letzte Zug geht am Tisch aus wie in der Suche', (game) => {
    // Hier entscheiden erst die Würfel oder die Karte des letzten Zugs. Am 29.12.2026 ging die Partie danach oft weiter
    let sonst = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const r = ok(spool(table(game, 3), 'h', 'end', 'win', seed * 1000, 60_000));
      const anders = structuredClone(r.st);
      expect(finish(r.st, r.last!), `${seed}`).toBeNull();
      expect([r.st.phase, r.st.winner], `${seed}`).toEqual(['over', 'h']);
      // Gegenprobe: Mit anderem Zufall ginge manche dieser Partien anders aus, sonst prüfte die Zeile darüber nichts
      act(anders, r.last!.pid, r.last!.a, rngF(seed));
      if (anders.phase !== 'over' || anders.winner !== 'h') sonst++;
    }
    expect(sonst).toBeGreaterThan(0);
  });

  it('sagt, wenn etwas nicht geht', () => {
    expect(spoolCheck(table('schnautz', 2), 'done', 'h')).toMatch(/nur bei Shithead/);
    expect(spoolCheck(table('shithead', 2), 'round', 'h')).toMatch(/in diesem Spiel nicht/);
    expect(spoolCheck(table('shithead', 1), 'done', 'h')).toMatch(/drei Plätzen/);
    expect(spoolCheck(table('shithead', 0), 'end', 'h')).toMatch(/zwei Plätze/);
    expect(spoolCheck(table('shithead', 2), 'end', 'h')).toBeNull();
    expect(spool(table('shithead', 0), 'h', 'end', 'any', 1)).toBeNull();
  });
});

describe('Zeitraffer bei Durak', () => {
  it('spult bis vor das Ende, ich werde Durak oder gewinne, oder bis ich tippen darf', () => {
    const lose = ok(spool(table('durak', 3), 'h', 'end', 'lose', 41));
    expect(finish(lose.st, lose.last!)).toBeNull();
    expect(lose.st.result).toMatchObject({ reason: 'durak', durak: 'h' });
    expect(lose.st.log.at(-1)).toMatchObject({ k: 'dkend', p: 'h' });
    const win = ok(spool(table('durak', 3), 'h', 'end', 'win', 42));
    finish(win.st, win.last!);
    expect(win.st.dk!.finished[0]).toBe('h');
    const done = ok(spool(table('durak', 4), 'h', 'done', 'any', 43));
    expect(shCanBet(done.st, 'h')).toBe(true);
    expect(spoolCheck(table('durak', 2), 'round', 'h')).toMatch(/in diesem Spiel nicht/);
  });
});
