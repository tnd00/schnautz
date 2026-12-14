/*
 * W61 (Pasch-Uhr), W62 (offene Tische: Zeit in Stufen, Sonderregeln nur mit Premium) und W66 (einmal ein Fremder,
 * für immer offen). Gezählt wird wie konto.regeln_ok des Servers.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { turnSecsOf } from '../../src/game/clock';
import { cloneRules, DEFAULT_RULES } from '../../src/game/constants';
import { openRulesReject, resetRulesFor, ruleTags } from '../../src/game/games';
import { registerLogic } from '../../src/game/lazy-games';
import { setOpenGuard } from '../../src/game/open-guard';
import { paLogic } from '../../src/game/pasch';
import { seatGuest, takeSeat } from '../../src/game/seats';
import { addBot, addPlayer, migrate, newState, sanitizeRules } from '../../src/game/state';
import type { PaState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { gameSettingsDoc } from '../../src/ui/render/gamesettings-doc';
import { lobbyFromView } from '../../src/game/flow';
import { sanitizeView } from '../../src/net/sanitize-view';
import { codeOf, rngF } from './helpers';

registerLogic('pasch', paLogic);

const guard = { chat: () => true, names: () => true, hello: () => null };
afterEach(() => setOpenGuard(null));

function lobby(game: 'durak' | 'pasch' = 'durak', vis = false): State {
  const st = newState('h', 'Host');
  setOpenGuard(guard);
  expect(act(st, 'h', { type: 'game', game })).toBeNull();
  addPlayer(st, 'p1', 'Freundin');
  if (vis) st.players[0].cosm = { design: 'sticker', vis: true };
  return st;
}
const open = (st: State, rules = {}) => act(st, 'h', { type: 'rules', rules: { open: true, ...rules } });

describe('W61 Pasch-Uhr', () => {
  it('Pasch hat 30 s als Standard, der Wechsel nimmt ihn nur mit, solange die Zeit nicht verstellt ist', () => {
    expect(resetRulesFor('pasch').turnSecs).toBe(30);
    expect(resetRulesFor('durak').turnSecs).toBe(DEFAULT_RULES.turnSecs);
    const st = newState('h', 'Host');
    expect(act(st, 'h', { type: 'game', game: 'pasch' })).toBeNull();
    expect(st.rules.turnSecs).toBe(30);
    expect(act(st, 'h', { type: 'game', game: 'cabo' })).toBeNull();
    expect(st.rules.turnSecs).toBe(20);
    act(st, 'h', { type: 'rules', rules: { turnSecs: 45 } });
    expect(act(st, 'h', { type: 'game', game: 'pasch' })).toBeNull();
    expect(st.rules.turnSecs).toBe(45);
  });

  it('erste Runde eine Stufe kürzer, danach die volle Zeit, andere Spiele unverändert', () => {
    const st = newState('h', 'Host');
    st.game = 'pasch';
    st.rules.turnSecs = 30;
    st.pa = { r: 1 } as PaState;
    expect(turnSecsOf(st)).toBe(20);
    st.pa.r = 2;
    expect(turnSecsOf(st)).toBe(30);
    st.pa.r = 1;
    st.rules.turnSecs = 10;
    expect(turnSecsOf(st)).toBe(10);
    st.game = 'durak';
    st.rules.turnSecs = 30;
    expect(turnSecsOf(st)).toBe(30);
  });
});

describe('W62 offene Tische: Zeit und Sonderregeln', () => {
  it('ruleTags meldet open, stake, fill und fixed nie', () => {
    const r = { ...cloneRules(DEFAULT_RULES), open: true, stake: 400, fill: true, fixed: true, locked: true as const };
    expect(ruleTags(r, 'schnautz')).toEqual([]);
  });

  it('Zeit nur in drei Stufen je Spiel, ohne Zeitlimit geht nicht, Stufen zählen nicht als Sonderregel', () => {
    const r = cloneRules(DEFAULT_RULES);
    for (const s of [15, 20, 30]) expect(openRulesReject({ ...r, turnSecs: s }, 'durak', 0)).toBeNull();
    for (const s of [0, 10, 45, 60])
      expect(openRulesReject({ ...r, turnSecs: s }, 'durak', 3)).toEqual({ e: 'open.turn', a: { min: 15, max: 30 } });
    for (const s of [20, 30, 45]) expect(openRulesReject({ ...r, turnSecs: s }, 'pasch', 0)).toBeNull();
    expect(codeOf(openRulesReject({ ...r, turnSecs: 15 }, 'pasch', 3))).toBe('open.turn');
  });

  it('zählt je Schlüssel, höchstens max', () => {
    const r = cloneRules(DEFAULT_RULES);
    r.sh = { ...r.sh, two: false, three: false, four: true };
    expect(openRulesReject(r, 'shithead', 3)).toBeNull();
    expect(openRulesReject(r, 'shithead', 2)).toEqual({ e: 'open.rules', a: { max: 2 } });
    r.sh.cut = false;
    expect(codeOf(openRulesReject(r, 'shithead', 3))).toBe('open.rules');
  });

  it('ohne Premium des Gastgebers keine Sonderregeln, auch nicht beim Aufmachen, nichts wird gekürzt', () => {
    const st = lobby();
    act(st, 'h', { type: 'rules', rules: { dk: { transfer: true } } });
    expect(open(st)).toEqual({ e: 'open.rules', a: { max: 0 } });
    expect(st.rules.open).toBe(false);
    expect(st.rules.dk.transfer).toBe(true);
    // Party und KI bleiben frei
    expect(act(st, 'h', { type: 'rules', rules: { turnSecs: 0, lives: 6 } })).toBeNull();
  });

  it('mit Premium bis zu drei, mehr lehnt ab, die Zeit nur in Stufen', () => {
    const st = lobby('pasch', true);
    expect(open(st, { pa: { short: true, force: true, call: true } })).toBeNull();
    expect(st.rules.open).toBe(true);
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { pa: { order: true } } }))).toBe('open.rules');
    expect(st.rules.pa.order).toBe(false);
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { turnSecs: 0 } }))).toBe('open.turn');
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { turnSecs: 60 } }))).toBe('open.turn');
    expect(act(st, 'h', { type: 'rules', rules: { turnSecs: 45 } })).toBeNull();
    expect(st.rules.turnSecs).toBe(45);
  });

  it('ein schon offener Tisch über der Grenze bleibt bedienbar, nur Verschlechtern lehnt ab', () => {
    const st = lobby('pasch', true);
    expect(open(st, { pa: { short: true, force: true, call: true } })).toBeNull();
    // Nachfolger ohne Premium (Übergabe) oder ein alter Stand mit Uhr aus
    delete st.players[0].cosm;
    st.rules.turnSecs = 0;
    expect(act(st, 'h', { type: 'rules', rules: { seats: 5 } })).toBeNull();
    expect(act(st, 'h', { type: 'rules', rules: { pa: { short: false } } })).toBeNull();
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { pa: { order: true } } }))).toBe('open.rules');
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { turnSecs: 60 } }))).toBe('open.turn');
    expect(act(st, 'h', { type: 'rules', rules: { turnSecs: 30 } })).toBeNull();
  });

  it('Einstellungen bieten am offenen Tisch nur die Stufen an', () => {
    const time = (g: 'durak' | 'pasch', isOpen: boolean) => {
      const st = lobby(g);
      if (isOpen) expect(open(st)).toBeNull();
      const it = gameSettingsDoc(viewFor(st, 'h')).items.find((i) => i.key === 'turnSecs');
      return it?.options?.map((o) => o.value) ?? null;
    };
    expect(time('durak', true)).toEqual([15, 20, 30]);
    expect(time('pasch', true)).toEqual([20, 30, 45]);
    expect(time('durak', false)).toHaveLength(8);
  });

  it('Aufmachen ohne Zeitlimit lehnt ab', () => {
    const st = lobby();
    act(st, 'h', { type: 'rules', rules: { turnSecs: 0 } });
    expect(codeOf(open(st))).toBe('open.turn');
    expect(st.rules.open).toBe(false);
  });
});

describe('W66 einmal ein Fremder, für immer offen', () => {
  it('ohne Fremde geht zumachen, auch mit Leuten aus der Party am Tisch', () => {
    const st = lobby();
    expect(open(st)).toBeNull();
    expect(act(st, 'h', { type: 'rules', rules: { open: false } })).toBeNull();
    expect(st.rules.open).toBe(false);
  });

  it('wer einen Platz nimmt oder einen KI-Platz übernimmt, ist fremd', () => {
    const st = lobby();
    expect(open(st)).toBeNull();
    addBot(st, rngF(1));
    takeSeat(st, st.players.find((p) => p.bot)!.id, 'Fremd');
    expect(st.rules.locked).toBe(true);
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { open: false } }))).toBe('open.locked');
    // Der Merker geht über die Regeln nie weg
    expect(act(st, 'h', { type: 'rules', rules: { locked: false } as never })).toBeNull();
    expect(st.rules.locked).toBe(true);
  });

  it('privat setzt den Merker nie, der eigene Platz zurück auch nicht', () => {
    const st = lobby();
    seatGuest(st, 'p-0123456789ab', 'Neu');
    expect(st.rules.locked).toBeUndefined();
    expect(open(st)).toBeNull();
    st.players[1].online = false;
    st.players[1].dh = 'a'.repeat(16);
    seatGuest(st, 'p-ba9876543210', 'Freundin', 'a'.repeat(16));
    expect(st.rules.locked).toBeUndefined();
  });

  it('übersteht Übergabe, lobbyFromView und Ansicht, wahr oder weg', () => {
    const st = lobby();
    expect(open(st)).toBeNull();
    seatGuest(st, 'p-0123456789ab', 'Fremd');
    expect(st.rules.locked).toBe(true);
    expect(sanitizeRules(structuredClone(st.rules)).locked).toBe(true);
    const v = viewFor(st, 'p1');
    expect(v.rules.locked).toBe(true);
    expect(sanitizeView(structuredClone(v))).toBe(true);
    expect(lobbyFromView(v, 'p1').rules.locked).toBe(true);
    const bad = structuredClone(v);
    (bad.rules as unknown as Record<string, unknown>).locked = 'ja';
    expect(sanitizeView(bad)).toBe(true);
    expect(bad.rules.locked).toBeUndefined();
    expect(sanitizeRules({ locked: true }).locked).toBeUndefined();
    const old = structuredClone(st);
    old.rules.open = false;
    migrate(old);
    expect(old.rules.locked).toBeUndefined();
  });
});
