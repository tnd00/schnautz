/*
 * W61 (Pasch-Uhr), W62 (offene Tische: Zeit in Stufen, Sonderregeln nur mit Premium) und W66, W70 (offen bleibt nur,
 * solange ein Fremder aus der Liste sitzt). Gezählt wird wie konto.regeln_ok des Servers.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { buLogic } from '../../src/game/bunt';
import { turnSecsOf } from '../../src/game/clock';
import { cloneRules, DEFAULT_RULES } from '../../src/game/constants';
import { openRulesReject, resetRulesFor, ruleTags } from '../../src/game/games';
import { registerLogic } from '../../src/game/lazy-games';
import { setOpenGuard } from '../../src/game/open-guard';
import { paLogic } from '../../src/game/pasch';
import { markStranger, reclaimSeat, seatGuest, takeSeat } from '../../src/game/seats';
import {
  addBot,
  addPlayer,
  migrate,
  newState,
  removePlayer,
  sanitizeRules,
  seatLimit,
  tableMax,
} from '../../src/game/state';
import type { PaState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { gameSettingsDoc } from '../../src/ui/render/gamesettings-doc';
import { lobbyFromView, toBot } from '../../src/game/flow';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { codeOf, rngF } from './helpers';

registerLogic('pasch', paLogic);
registerLogic('bunt', buLogic);

const guard = { chat: () => true, phrase: () => undefined, names: () => true, hello: () => null };
afterEach(() => setOpenGuard(null));

function lobby(game: 'durak' | 'pasch' | 'bunt' = 'durak', vis = false): State {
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

  it('Wild allein ist für alle frei, neben anderen Regeln zählt es mit wie am Server (User, 30.12.2026)', () => {
    const st = lobby('bunt');
    expect(codeOf(open(st, { bu: { wild: true, swap: true } }))).toBe('open.rules');
    expect(st.rules.open).toBe(false);
    expect(open(st, { bu: { wild: true } })).toBeNull();
    expect(st.rules).toMatchObject({ open: true, bu: { wild: true, swap: false } });
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { bu: { swap: true } } }))).toBe('open.rules');
    expect(st.rules.bu.swap).toBe(false);
    // Auch am schon offenen Tisch geht es ohne Premium an und aus
    for (const wild of [false, true]) {
      expect(act(st, 'h', { type: 'rules', rules: { bu: { wild } } })).toBeNull();
      expect(st.rules.bu.wild).toBe(wild);
    }
    // Mit Premium sind es mit Wild zusammen höchstens drei
    const prem = lobby('bunt', true);
    expect(open(prem, { bu: { wild: true, swap: true, draw: true, rounds: 3 } })).toEqual({
      e: 'open.rules',
      a: { max: 3 },
    });
    expect(prem.rules.open).toBe(false);
    expect(open(prem, { bu: { wild: true, swap: true, draw: true, rounds: DEFAULT_RULES.bu.rounds } })).toBeNull();
    expect(prem.rules).toMatchObject({ open: true, bu: { wild: true, swap: true, draw: true } });
    expect(codeOf(act(prem, 'h', { type: 'rules', rules: { bu: { rounds: 3 } } }))).toBe('open.rules');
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

describe('Offen höchstens 6, Party bis 8 (Entscheidung des Users, 26.12.2026)', () => {
  /** Tisch mit n Leuten samt Gastgeber */
  const mit = (n: number, game?: 'bunt') => {
    const st = lobby(game);
    act(st, 'h', { type: 'rules', rules: { seats: 8 } });
    for (let i = 2; i < n; i++) expect(addPlayer(st, `p${i}`, `Gast ${i}`)).toBeNull();
    expect(st.players).toHaveLength(n);
    return st;
  };

  it('ein offener Tisch hat höchstens 6 Plätze, nach dem Zumachen gelten wieder die eingestellten', () => {
    const st = mit(5);
    expect(seatLimit(st)).toBe(8);
    expect(open(st)).toBeNull();
    expect([seatLimit(st), tableMax(st)]).toEqual([6, 6]);
    expect(addPlayer(st, 'p5', 'Sechs')).toBeNull();
    expect(codeOf(addPlayer(st, 'p6', 'Sieben'))).toBe('seat.full');
    expect(act(st, 'h', { type: 'rules', rules: { seats: 8 } })).toBeNull();
    expect(seatLimit(st)).toBe(6);
    expect(act(st, 'h', { type: 'rules', rules: { open: false } })).toBeNull();
    expect(seatLimit(st)).toBe(8);
  });

  it('KIs über der Grenze gehen beim Aufmachen, mit Auffüllen spielen 6', () => {
    const st = mit(2);
    for (let i = 0; i < 6; i++) expect(addBot(st)).toBeNull();
    expect(st.players).toHaveLength(8);
    expect(open(st, { fill: true })).toBeNull();
    expect(st.players).toHaveLength(6);
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    expect(st.players).toHaveLength(6);
  });

  it('mit mehr als 6 Leuten geht das Aufmachen nicht, niemand verliert den Platz', () => {
    const st = mit(7);
    expect(open(st)).toEqual({ e: 'open.seats', a: { max: 6 } });
    expect(st.rules.open).toBe(false);
    expect(st.players).toHaveLength(7);
    expect(open(mit(6))).toBeNull();
  });

  it('bei Bunt sitzen an offenen Tischen höchstens 5, privat weiter 8', () => {
    expect(open(mit(6, 'bunt'))).toEqual({ e: 'open.seats', a: { max: 5 } });
    const st = mit(5, 'bunt');
    expect(seatLimit(st)).toBe(8);
    expect(open(st, { fill: true })).toBeNull();
    expect([seatLimit(st), tableMax(st)]).toEqual([5, 5]);
    expect(codeOf(addPlayer(st, 'p5', 'Sechs'))).toBe('seat.full');
    expect(act(st, 'h', { type: 'rules', rules: { seats: 8 } })).toBeNull();
    expect(seatLimit(st)).toBe(5);
    expect(codeOf(addBot(st))).toBe('seat.full');
    // Zu zweit, Rest KI: Auch das Auffüllen beim Start hört bei 5 auf
    const zwei = mit(2, 'bunt');
    expect(open(zwei, { fill: true })).toBeNull();
    expect(act(zwei, 'h', { type: 'start' }, rngF(1))).toBeNull();
    expect(zwei.players).toHaveLength(5);
  });

  it('ein schon offener Tisch mit 8 Leuten spielt weiter und wird nur kleiner', () => {
    const st = mit(8);
    st.rules.open = true;
    expect([seatLimit(st), tableMax(st)]).toEqual([8, 8]);
    expect(act(st, 'h', { type: 'rules', rules: { turnSecs: 30 } })).toBeNull();
    expect(st.players).toHaveLength(8);
    removePlayer(st, 'p7');
    expect(seatLimit(st)).toBe(7);
    expect(codeOf(addPlayer(st, 'neu', 'Neu'))).toBe('seat.full');
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    expect(st.players).toHaveLength(7);
  });
});

describe('W66, W70 offen bleibt nur, solange ein Fremder aus der Liste sitzt', () => {
  const zu = (st: State) => act(st, 'h', { type: 'rules', rules: { open: false } });
  // Wie hostHello: Platz vergeben, dann markiert `ot` den Platz als fremd
  const fromList = (st: State, pid: string, name: string) => {
    const r = seatGuest(st, pid, name);
    if ('err' in r) throw new Error(r.err.e);
    markStranger(
      st,
      st.players.find((p) => p.id === r.id)!,
    );
    return r.id;
  };

  it('ohne Fremde geht zumachen, auch mit Leuten aus der Party am Tisch', () => {
    const st = lobby();
    expect(open(st)).toBeNull();
    expect(zu(st)).toBeNull();
    expect(st.rules.open).toBe(false);
  });

  it('Fall des Users: Party-Mitglied mit Code verliert in der Lobby die Verbindung, kommt neu, zumachen geht', () => {
    const st = lobby();
    expect(open(st)).toBeNull();
    expect('err' in seatGuest(st, 'p-0123456789ab', 'Ben')).toBe(false);
    expect(viewFor(st, 'h').rules.locked).toBeUndefined();
    // Abgeräumt nach LOBBY_DROP_MS (hostHeartbeat), die Rückkehr ist ein neuer Platz
    st.players[2].online = false;
    removePlayer(st, 'p-0123456789ab');
    expect('err' in seatGuest(st, 'p-ba9876543210', 'Ben')).toBe(false);
    expect(st.players.some((p) => p.stranger)).toBe(false);
    expect(viewFor(st, 'h').rules.locked).toBeUndefined();
    expect(zu(st)).toBeNull();
    expect(st.rules.open).toBe(false);
  });

  it('Gegenprobe: Beitritt aus der Liste sperrt, nach seinem Gehen aus der Lobby geht zumachen wieder', () => {
    const st = lobby();
    expect(open(st)).toBeNull();
    const id = fromList(st, 'p-0123456789ab', 'Fremd');
    expect(viewFor(st, 'p1').rules.locked).toBe(true);
    expect(codeOf(zu(st))).toBe('open.locked');
    expect(st.rules.open).toBe(true);
    removePlayer(st, id);
    expect(viewFor(st, 'p1').rules.locked).toBeUndefined();
    expect(zu(st)).toBeNull();
  });

  it('als KI zählt der Fremde nicht, zurückgeholt wieder, ein Freund auf seinem KI-Platz nicht', () => {
    const st = lobby();
    expect(open(st)).toBeNull();
    const id = fromList(st, 'p-0123456789ab', 'Fremd');
    addBot(st, rngF(1));
    expect(act(st, 'h', { type: 'start' }, rngF(2))).toBeNull();
    toBot(st, id);
    expect(viewFor(st, 'h').rules.locked).toBeUndefined();
    reclaimSeat(st, id);
    expect(viewFor(st, 'h').rules.locked).toBe(true);
    toBot(st, id);
    takeSeat(st, id, 'Freund');
    expect(st.players.find((p) => p.id === id)!.stranger).toBeUndefined();
    expect(viewFor(st, 'h').rules.locked).toBeUndefined();
  });

  it('privat markiert niemanden', () => {
    const st = lobby();
    fromList(st, 'p-0123456789ab', 'Neu');
    expect(st.players.some((p) => p.stranger)).toBe(false);
  });

  it('Merker übersteht Ansicht, Übergabe und lobbyFromView, locked steht nie im Stand', () => {
    const st = lobby();
    expect(open(st)).toBeNull();
    fromList(st, 'p-0123456789ab', 'Fremd');
    expect(st.rules.locked).toBeUndefined();
    expect(sanitizeRules({ ...structuredClone(st.rules), locked: true }).locked).toBeUndefined();
    const v = viewFor(st, 'p1');
    expect(v.rules.locked).toBe(true);
    expect(sanitizeView(structuredClone(v))).toBe(true);
    const next = lobbyFromView(v, 'p1');
    expect(next.rules.locked).toBeUndefined();
    expect(viewFor(next, 'p1').rules.locked).toBe(true);
    // Party-Mitglieder werden beim Absturz des Gastgebers nicht zu Fremden
    expect(next.players.filter((p) => p.stranger).map((p) => p.name)).toEqual(['Fremd']);
    const handed = structuredClone(st);
    expect(sanitizeState(handed)).toBe(true);
    expect(viewFor(handed, 'h').rules.locked).toBe(true);
    const bad = structuredClone(v);
    (bad.rules as unknown as Record<string, unknown>).locked = 'ja';
    (bad.players[2] as unknown as Record<string, unknown>).stranger = 1;
    expect(sanitizeView(bad)).toBe(true);
    expect(bad.rules.locked).toBeUndefined();
    expect(bad.players[2].stranger).toBeUndefined();
  });

  it('alter Stand von 2.24 mit rules.locked: alle Menschen außer dem Gastgeber gelten einmal als fremd', () => {
    const st = lobby();
    expect(open(st)).toBeNull();
    seatGuest(st, 'p-0123456789ab', 'Ben');
    const old = structuredClone(st);
    (old.rules as { locked?: true }).locked = true;
    migrate(old);
    expect(old.rules.locked).toBeUndefined();
    expect(old.players.filter((p) => p.stranger).map((p) => p.id)).toEqual(['p1', 'p-0123456789ab']);
    expect(codeOf(zu(old))).toBe('open.locked');
    removePlayer(old, 'p1');
    removePlayer(old, 'p-0123456789ab');
    expect(zu(old)).toBeNull();
    // Privat sperrt nie, auch mit altem Merker nicht
    const priv = structuredClone(st);
    priv.rules.open = false;
    (priv.rules as { locked?: true }).locked = true;
    migrate(priv);
    expect(viewFor(priv, 'h').rules.locked).toBeUndefined();
    expect(zu(priv)).toBeNull();
  });
});
