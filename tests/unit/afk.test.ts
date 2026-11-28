import { describe, expect, it } from 'vitest';
import { act, fallbackMove } from '../../src/game/actions';
import { AFK_LIMIT, clockTurn, countTimeout, noteTimeout } from '../../src/game/clock';
import { toBot } from '../../src/game/flow';
import { onlyBotsPlaying } from '../../src/game/games';
import { reclaimSeat, seatGuest, takeSeat } from '../../src/game/seats';
import { addBot, addPlayer, migrate, newState, pIdx } from '../../src/game/state';
import type { GameKind, Player, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { fastOk } from '../../src/net/pace';
import { asSavedHost, isView } from '../../src/net/protocol';
import { rngF } from './helpers';

const P = (st: State, id: string): Player => st.players[pIdx(st, id)];
const kinds = (st: State, from = 0): string[] => st.log.filter((e) => e.n > from).map((e) => e.k);

/** Wie src/net/clock.ts beim Ablauf: Meldung, Ersatzzug der KI, zählen */
function timeout(st: State, id: string, swap = false): void {
  const from = st.n;
  noteTimeout(st, id);
  fallbackMove(st, id);
  countTimeout(st, id, from, swap);
}

/** Zwei Menschen am Tisch, h ist Gastgeber, p1 der Gast. Schnautz ohne Wahl des Gebers, damit sofort gespielt wird */
function table(game: GameKind = 'schnautz', seed = 3, bots = 0): State {
  const rng = rngF(seed);
  const st = newState('h', 'Host');
  addPlayer(st, 'p1', 'Paul');
  for (let i = 0; i < bots; i++) addBot(st, rng);
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { dealerChoice: false, turnSecs: 10 } }, rng);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return st;
}

/** Schnautz: p1 an den Zug bringen, der Gastgeber passt dafür selbst */
function toP1(st: State): void {
  for (let i = 0; i < 4 && clockTurn(st).ids[0] !== 'p1'; i++) act(st, 'h', { type: 'pass' });
  expect(clockTurn(st).ids).toEqual(['p1']);
}

describe('AFK', () => {
  it('nach drei Abläufen hintereinander ist jemand weg, die dritte Meldung heißt dann „weg“', () => {
    const st = table();
    for (let i = 1; i < AFK_LIMIT; i++) {
      toP1(st);
      timeout(st, 'p1');
      expect(P(st, 'p1')).toMatchObject({ afk: i });
      expect(P(st, 'p1').away).toBeUndefined();
    }
    toP1(st);
    const n0 = st.n;
    timeout(st, 'p1');
    expect(P(st, 'p1')).toMatchObject({ away: true, afk: AFK_LIMIT });
    // Eine Meldung statt „Zeit um“ und „weg“ nacheinander, und sie steht vor dem Zug der KI
    expect(kinds(st, n0)[0]).toBe('away');
    expect(kinds(st, n0)).not.toContain('timeout');
    // Weg heißt: keine weiteren Meldungen „Zeit um“, die Uhr wartet nur noch auf die KI
    toP1(st);
    const n1 = st.n;
    const t = clockTurn(st);
    expect(t).toMatchObject({ ids: ['p1'], away: true });
    expect(t.key.endsWith('|away')).toBe(true);
    timeout(st, 'p1');
    expect(kinds(st, n1)).not.toContain('timeout');
    expect(kinds(st, n1)).not.toContain('away');
  });

  it('ein eigener Zug setzt den Zähler zurück, die KI-Züge beim Ablauf nicht', () => {
    const st = table();
    toP1(st);
    timeout(st, 'p1');
    toP1(st);
    timeout(st, 'p1');
    expect(P(st, 'p1').afk).toBe(2);
    toP1(st);
    expect(act(st, 'p1', { type: 'pass' })).toBeNull();
    expect(P(st, 'p1').afk).toBe(0);
    // Ein Zug mit auto (die KI für einen Menschen) zählt nicht als eigener
    P(st, 'p1').afk = 2;
    toP1(st);
    expect(act(st, 'p1', { type: 'pass' }, undefined, true)).toBeNull();
    expect(P(st, 'p1').afk).toBe(2);
  });

  it('„Ich bin wieder da“ oder ein eigener Zug holt den Platz zurück, gemeldet nur, wenn jemand weg war', () => {
    const st = table();
    const n0 = st.n;
    expect(act(st, 'p1', { type: 'here' })).toBeNull();
    expect(kinds(st, n0)).toEqual([]);
    toP1(st);
    Object.assign(P(st, 'p1'), { afk: 3, away: true });
    const key = clockTurn(st).key;
    expect(act(st, 'p1', { type: 'here' })).toBeNull();
    expect(P(st, 'p1').away).toBeUndefined();
    expect(P(st, 'p1').afk).toBe(0);
    expect(st.log.at(-1)).toMatchObject({ k: 'here', p: 'p1' });
    // Neue Uhr mit voller Zeit, auch wenn noch derselbe Zug läuft
    expect(clockTurn(st)).toMatchObject({ ids: ['p1'], away: false });
    expect(clockTurn(st).key).not.toBe(key);
    Object.assign(P(st, 'p1'), { afk: 3, away: true });
    toP1(st);
    const n1 = st.n;
    expect(act(st, 'p1', { type: 'pass' })).toBeNull();
    expect(P(st, 'p1').away).toBeUndefined();
    expect(kinds(st, n1)).toEqual(['pass', 'here']);
  });

  it('die Tauschrunde zählt nicht mit, die Uhr wartet erst dann kurz, wenn nur noch Abwesende tauschen', () => {
    const st = table('shithead');
    expect(clockTurn(st)).toMatchObject({ swap: true, away: false });
    timeout(st, 'p1', true);
    expect(P(st, 'p1').afk).toBeUndefined();
    // Gemischt: volle Zeit für alle. Nur noch Abwesende: KI-Taktung
    const st2 = table('shithead');
    P(st2, 'p1').away = true;
    expect(clockTurn(st2).away).toBe(false);
    expect(act(st2, 'h', { type: 'shready' })).toBeNull();
    expect(clockTurn(st2)).toMatchObject({ ids: ['p1'], away: true });
  });

  it('Durak: Hat die KI beim Ablauf nur gepasst, zählt es nicht, ein echter Zug zählt', () => {
    const st = table('durak');
    const D = st.dk!;
    const att = D.att;
    const def = D.def;
    // Ein echter Zug der KI (Anspielen) zählt
    const n0 = st.n;
    noteTimeout(st, att);
    fallbackMove(st, att);
    countTimeout(st, att, n0, false);
    expect(P(st, att).afk).toBe(1);
    // Verteidigen oder aufnehmen per Tipp, danach darf der Angreifer passen
    fallbackMove(st, def);
    const n1 = st.n;
    noteTimeout(st, att);
    expect(act(st, att, { type: 'dkpass' }, undefined, true)).toBeNull();
    countTimeout(st, att, n1, false);
    expect(kinds(st, n1)).toContain('dkpass');
    expect(P(st, att).afk).toBe(1);
  });

  it('wer weg ist, bleibt ein Mensch: kein KI-Platz zum Übernehmen, kein Vorspulen, kein KI-Wissen bei Cabo', () => {
    const st = table('cabo');
    P(st, 'p1').away = true;
    expect(P(st, 'p1').bot).toBeUndefined();
    expect(onlyBotsPlaying(st)).toBe(false);
    expect(fastOk(st, st.games)).toBe(false);
    expect(viewFor(st, 'p1').cb?.know).toBeUndefined();
    // Ein neuer Gast bekommt den Platz nicht, auch nicht, wenn die Person offline ist
    P(st, 'p1').online = false;
    expect('err' in seatGuest(st, 'g2', 'Neu')).toBe(true);
    expect(P(st, 'p1').name).toBe('Paul');
    // Ein KI-Platz daneben wird übernommen wie immer
    const st2 = table('schnautz', 3, 1);
    P(st2, 'p1').away = true;
    const bot = st2.players.find((p) => p.bot)!.id;
    expect(seatGuest(st2, 'g2', 'Neu')).toEqual({ id: bot });
    expect(P(st2, 'p1').away).toBe(true);
  });

  it('weg und dann Verbindung weg: Die Uhr läuft weiter in KI-Taktung, zurück mit gleichem Namen bleibt es weg', () => {
    const st = table();
    Object.assign(P(st, 'p1'), { afk: 3, away: true, online: false, offSince: 1 });
    toP1(st);
    expect(clockTurn(st)).toMatchObject({ ids: ['p1'], away: true });
    const r = seatGuest(st, 'p9', 'Paul');
    expect(r).toEqual({ id: 'p1' });
    expect(P(st, 'p1')).toMatchObject({ online: true, away: true });
  });

  it('weg und dann lädt der Gastgeber neu: Der gespeicherte Stand behält es, Gast und Gastgeber sehen es', () => {
    const st = table();
    Object.assign(P(st, 'p1'), { afk: 3, away: true });
    const saved = asSavedHost(JSON.parse(JSON.stringify({ code: 'ABCDE', me: 'h', name: 'Host', st, ts: 1 })));
    expect(saved).not.toBeNull();
    const st2 = saved!.st;
    migrate(st2);
    expect(P(st2, 'p1')).toMatchObject({ afk: 3, away: true });
    toP1(st2);
    expect(clockTurn(st2).away).toBe(true);
    // Die Ansicht des Gasts trägt das Feld, sonst sähe er den Knopf nie
    const v = JSON.parse(JSON.stringify(viewFor(st2, 'p1'))) as unknown;
    expect(isView(v)).toBe(true);
    expect((v as { players: Player[] }).players.find((p) => p.id === 'p1')?.away).toBe(true);
  });

  it('geht jemand, der weg war, wird er zur KI ohne Uhr, wer zurückkommt oder übernimmt, ist wieder da', () => {
    const st = table();
    Object.assign(P(st, 'p1'), { afk: 3, away: true });
    toP1(st);
    toBot(st, 'p1');
    expect(clockTurn(st).ids).toEqual([]);
    reclaimSeat(st, 'p1');
    expect(P(st, 'p1').away).toBeUndefined();
    expect(P(st, 'p1').afk).toBeUndefined();
    expect(clockTurn(st)).toMatchObject({ ids: ['p1'], away: false });
    // Übernimmt ein anderer Mensch den KI-Platz, fängt seine Zählung bei null an
    Object.assign(P(st, 'p1'), { afk: 3, away: true });
    toBot(st, 'p1');
    takeSeat(st, 'p1', 'Lena');
    expect(P(st, 'p1')).toMatchObject({ name: 'Lena' });
    expect(P(st, 'p1').away).toBeUndefined();
  });

  it('ohne Zeitlimit gibt es kein AFK, eine KI wird nie weg', () => {
    const st = newState('h', 'Host');
    addPlayer(st, 'p1', 'Paul');
    Object.assign(P(st, 'p1'), { afk: 3, away: true });
    act(st, 'h', { type: 'rules', rules: { turnSecs: 0 } });
    expect(P(st, 'p1').away).toBeUndefined();
    expect(P(st, 'p1').afk).toBeUndefined();
    const st2 = table('schnautz', 3, 1);
    const bot = st2.players.find((p) => p.bot)!;
    countTimeout(st2, bot.id, st2.n, false);
    expect(bot.afk).toBeUndefined();
  });
});
