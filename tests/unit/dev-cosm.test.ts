/*
 * Dev-Menü „Kosmetik an“ (src/dev/cosm-all.ts): der ganze Katalog jeder Liste, und der Gastgeber nimmt danach jeden
 * Wurf und jede Phrase an (ownsCosm), auch die, die auf der Webseite nicht frei sind.
 */
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { TOSS_ALL } from '../../src/game/constants';
import { cosmIds, ownsCosm, TOSS_FREE } from '../../src/game/cosmetics';
import { addPlayer, newState } from '../../src/game/state';
import { cosmAll } from '../../src/dev/cosm-all';

const ARTS = ['wurf', 'emote', 'klang', 'phrase'] as const;

describe('Dev-Menü Kosmetik an', () => {
  it('schickt jede Liste mit dem ganzen Katalog', () => {
    const c = cosmAll();
    for (const art of ARTS) expect([...(c[art] ?? [])].sort()).toEqual([...cosmIds(art)].sort());
  });

  it('der Gastgeber nimmt danach jeden Wurf und jede Phrase an', () => {
    const st = newState('h', 'Host');
    addPlayer(st, 'p1', 'Paul');
    const paul = () => st.players.find((p) => p.id === 'p1')!;
    const extra = TOSS_ALL.filter((t) => !TOSS_FREE.includes(t));
    expect(extra.length).toBeGreaterThan(0);
    // Ohne Kosmetik lehnt er still ab (kein Logeintrag)
    for (const item of extra) act(st, 'p1', { type: 'toss', item, to: 'h' });
    expect(st.log.filter((e) => e.k === 'toss')).toHaveLength(0);

    expect(act(st, 'p1', { type: 'cosm', c: cosmAll(), vis: true })).toBeNull();
    // Der Verlauf hält nur die letzten Würfe, deshalb jeden einzeln am Ende nachsehen
    for (const item of TOSS_ALL) {
      expect(act(st, 'p1', { type: 'toss', item, to: 'h' })).toBeNull();
      expect(st.log.at(-1)).toMatchObject({ k: 'toss', item });
    }
    for (const id of cosmIds('phrase')) expect(ownsCosm(paul(), 'phrase', id.slice('phrase.'.length))).toBe(true);
  });
});
