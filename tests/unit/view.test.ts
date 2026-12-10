import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { LOG_LIMIT } from '../../src/game/constants';
import { addLog, addPlayer, newState } from '../../src/game/state';
import type { EveningCount, GameKind, State } from '../../src/game/types';
import { EVENING_ROWS } from '../../src/game/evening';
import { GAMES } from '../../src/game/games';
import { dropLog, fitView, VIEW_MAX_BYTES, viewFor } from '../../src/game/view';
import { ffwdInLog } from '../../src/net/pace';
import { botDecide } from '../../src/bots/index';
import { PA_FIELDS } from '../../src/game/constants';
import { registerLogic } from '../../src/game/lazy-games';
import { paLogic } from '../../src/game/pasch';
import { rngF, paSkipOpen } from './helpers';

/** Grenze von PeerJS für eine Nachricht im JSON-Kanal */
const PEER_LIMIT = 16_300;
registerLogic('pasch', paLogic);
const bytes = (x: unknown): number => new TextEncoder().encode(JSON.stringify(x)).byteLength;

/** Voller Tisch mit 16 Zeichen langen Namen voller Umlaute und vollem Abend */
function fullTable(game: GameKind, n: number): State {
  const rng = rngF(7);
  const st = newState('h', 'Hostmensch Langer');
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: n } }, rng);
  for (let i = 1; i < n; i++)
    expect(addPlayer(st, 'g-' + String(i).padStart(10, 'x'), `Spielerin Nr ${i} äöü`.slice(0, 16))).toBeNull();
  fullEvening(st);
  return st;
}

/**
 * W33 und W40: Der Abend mit 16 Zeilen, alle unter abgelösten IDs (`~10`) mit 16 Zeichen voller Umlaute, jedes Spiel
 * mit dreistelligen Zahlen und Tipps, dazu ein Herz je Platz.
 */
function fullEvening(st: State): void {
  const ev = st.evening!;
  ev.since = Date.now();
  ev.games = 999;
  const c: EveningCount = [999, 999, 999, 999, 999, 999];
  ev.rows = Array.from({ length: EVENING_ROWS }, (_, i) => ({
    id: `g-${String(i).padStart(10, 'x')}~10`,
    name: `Gegangene ${i} äöüß`.slice(0, 16),
    g: Object.fromEntries(GAMES.map((g) => [g, [...c]])),
  }));
  ev.hearts = Object.fromEntries(st.players.map((p, i) => [p.id, ev.rows[i].id]));
}

/** Spielt zwei Partien und chattet dabei ständig mit der längsten erlaubten Emoji-Nachricht. Prüft jede Ansicht. */
function stress(game: GameKind, n: number): { raw: number; sent: number; rest: number } {
  const rng = rngF(3);
  const st = fullTable(game, n);
  const spam = '😂'.repeat(120);
  let raw = 0,
    sent = 0,
    rest = 0;
  act(st, 'h', { type: 'start' }, rng);
  paSkipOpen(st, rng);
  for (let g = 0; g < 2; g++) {
    for (let step = 0; step < 20000 && st.phase !== 'over'; step++) {
      if (st.sh?.win?.lock) act(st, st.host, { type: 'shunlock', id: st.sh.win.id }, rng);
      if (step % 5 === 0) act(st, st.players[step % n].id, { type: 'chat', text: spam }, rng);
      for (const p of st.players) {
        const v = viewFor(st, p.id);
        v.clock = { ids: [p.id], left: 12345, total: 20000 };
        raw = Math.max(raw, bytes({ t: 'state', s: v }));
        const fit = fitView(v);
        const b = bytes({ t: 'state', s: fit });
        sent = Math.max(sent, b);
        rest = Math.max(rest, bytes({ ...fit, log: [] }));
        // Das Neueste bleibt immer drin
        expect(fit.log[fit.log.length - 1]?.n).toBe(st.n);
      }
      let moved = false;
      for (const p of st.players) {
        const a = botDecide(viewFor(st, p.id), rng, 'normal');
        if (a && !act(st, p.id, a, rng)) moved = true;
        if (moved && a?.type !== 'ready') break;
      }
      if (!moved) break;
    }
    if (g === 0) st.players.forEach((p) => act(st, p.id, { type: 'ready' }, rng));
  }
  expect(st.games).toBeGreaterThanOrEqual(2);
  return { raw, sent, rest };
}

describe('Nachrichtengröße', () => {
  it('der volle Abend kommt nur in der Lobby mit und lässt dort Platz für den Verlauf', () => {
    for (const game of ['schnautz', 'shithead', 'durak', 'cabo'] as const) {
      const st = fullTable(game, 8);
      const v = viewFor(st, 'h');
      expect(v.evening?.rows).toHaveLength(EVENING_ROWS);
      expect(Object.keys(v.evening?.hearts ?? {})).toHaveLength(8);
      expect(bytes({ ...v, log: [] })).toBeLessThan(6000);
      act(st, 'h', { type: 'start' }, rngF(1));
      expect(viewFor(st, 'h').evening).toBeUndefined();
    }
  });

  it('lässt kleine Ansichten unverändert', () => {
    const st = fullTable('shithead', 3);
    const v = viewFor(st, 'h');
    const before = v.log.length;
    expect(fitView(v).log).toHaveLength(before);
  });

  it('kürzt den Verlauf von vorn, bis die Ansicht passt', () => {
    const st = fullTable('schnautz', 4);
    for (let i = 0; i < 80; i++) act(st, 'h', { type: 'chat', text: '🎉'.repeat(120) });
    const v = fitView(viewFor(st, 'h'), 6000);
    expect(bytes(v)).toBeLessThanOrEqual(6000);
    expect(v.log[v.log.length - 1].n).toBe(st.n);
    expect(v.log.length).toBeLessThan(80);
  });

  it('W37 Fall 12: Abbruch mit Einsatz am vollsten Tisch, der abort-Eintrag bleibt klein und kommt mit', () => {
    const st = fullTable('shithead', 8);
    Object.assign(st.rules, { open: true, stake: 3200 });
    expect(act(st, 'h', { type: 'start' }, rngF(2))).toBeNull();
    expect(act(st, 'h', { type: 'restart' }, rngF(2))).toBeNull();
    const e = [...st.log].reverse().find((x) => x.k === 'abort')!;
    expect(e).toMatchObject({ rk: expect.any(Array) });
    expect(bytes(e)).toBeLessThan(300);
    const v = fitView(viewFor(st, 'g-xxxxxxxxx1'));
    expect(bytes({ t: 'state', s: v })).toBeLessThanOrEqual(VIEW_MAX_BYTES + 20);
    expect(v.log.some((x) => x.k === 'abort' && x.n === e.n)).toBe(true);
  });

  it('Schnautz-Zähler pro Partie passen am vollsten Tisch in die Ansicht', () => {
    const st = fullTable('schnautz', 8);
    act(st, 'h', { type: 'start' }, rngF(1));
    paSkipOpen(st, rngF(1));
    st.round = 99;
    st.players.forEach((p) => Object.assign(p, { szLost: 99, sz31: 99, szFire: 99, outRound: 99 }));
    const v = viewFor(st, 'h');
    expect(v.players.every((p) => p.szLost === 99 && p.sz31 === 99 && p.szFire === 99)).toBe(true);
    expect(bytes({ ...v, log: [] })).toBeLessThan(6000);
    expect(bytes({ t: 'state', s: fitView(v) })).toBeLessThanOrEqual(VIEW_MAX_BYTES + 20);
  });

  it('Gerätekennungen am vollsten Tisch passen in die Ansicht, auch an privaten Tischen (W34)', () => {
    const st = fullTable('cabo', 8);
    act(st, 'h', { type: 'start' }, rngF(1));
    paSkipOpen(st, rngF(1));
    st.players.forEach((p, i) => (p.dh = String(i).repeat(16)));
    const v = viewFor(st, 'h');
    expect(v.players.every((p) => p.dh?.length === 16)).toBe(true);
    expect(bytes({ ...v, log: [] })).toBeLessThan(6000);
    expect(bytes({ t: 'state', s: fitView(v) })).toBeLessThanOrEqual(VIEW_MAX_BYTES + 20);
  });

  it('Konto-Kennungen aller 8 Plätze am Partieende passen dazu (W37)', () => {
    const st = fullTable('cabo', 8);
    act(st, 'h', { type: 'start' }, rngF(1));
    st.players.forEach((p, i) => {
      p.dh = String(i).repeat(16);
      p.acc = `${String(i).repeat(8)}-0000-4000-8000-000000000000`;
    });
    st.phase = 'over';
    const v = viewFor(st, st.players[1].id);
    expect(v.players.every((p) => p.acc?.length === 36)).toBe(true);
    expect(bytes({ ...v, log: [] })).toBeLessThan(6500);
    expect(bytes({ t: 'state', s: fitView(v) })).toBeLessThanOrEqual(VIEW_MAX_BYTES + 20);
  });

  it.each([
    ['schnautz', 8],
    ['shithead', 8],
    ['durak', 8],
    ['cabo', 8],
  ] as const)('%s zu %i bleibt mit Emoji-Chat unter der Grenze von PeerJS', (game, n) => {
    const { raw, sent, rest } = stress(game, n);
    // Ohne Kürzen wäre die Grenze gerissen, der Test prüft also den Ernstfall
    expect(raw).toBeGreaterThan(PEER_LIMIT);
    expect(sent).toBeLessThanOrEqual(VIEW_MAX_BYTES + 20);
    expect(sent).toBeLessThan(PEER_LIMIT);
    // Ohne Verlauf bleibt die Ansicht klein, damit für den Verlauf immer genug Platz ist
    expect(rest).toBeLessThan(6000);
  });
});

describe('Vorspulen bleibt im gekürzten Verlauf', () => {
  /** Laufende Schnautz-Partie, die vorgespult wird, danach `n` Chatzeilen mit Emojis */
  function spooled(n: number): State {
    const st = fullTable('schnautz', 8);
    act(st, 'h', { type: 'start' }, rngF(1));
    paSkipOpen(st, rngF(1));
    addLog(st, { k: 'ffwd', p: 'h' });
    for (let i = 0; i < n; i++) act(st, st.players[i % 8].id, { type: 'chat', text: '🎲'.repeat(60) });
    return st;
  }

  it('viewFor behält das geltende ffwd vorn, auch wenn der Verlauf es längst abgeschnitten hätte', () => {
    const st = spooled(120);
    const v = viewFor(st, 'g-xxxxxxxxx1');
    expect(v.log[0].k).toBe('ffwd');
    expect(v.log.at(-1)!.n).toBe(st.n);
    expect(v.log.length).toBe(91);
    expect(ffwdInLog(v.log)).toBe(true);
  });

  it('auch der Verlauf im Spielstand hält das ffwd über LOG_LIMIT hinaus', () => {
    const st = spooled(200);
    expect(st.log[0].k).toBe('ffwd');
    expect(st.log.length).toBe(LOG_LIMIT + 1);
    expect(ffwdInLog(fitView(viewFor(st, 'g-xxxxxxxxx1')).log)).toBe(true);
  });

  it('fitView kürzt bis zur Grenze, nur das ffwd kommt dazu', () => {
    const v = fitView(viewFor(spooled(120), 'h'), 6000);
    expect(bytes(v)).toBeLessThanOrEqual(6000 + bytes(v.log[0]) + 1);
    expect(v.log[0].k).toBe('ffwd');
    expect(ffwdInLog(v.log)).toBe(true);
  });

  it('ein ffwd aus einer früheren Partie fällt normal heraus', () => {
    const st = spooled(0);
    addLog(st, { k: 'lobby' });
    for (let i = 0; i < 120; i++) act(st, 'h', { type: 'chat', text: 'hallo' });
    const v = viewFor(st, 'h');
    expect(v.log.some((e) => e.k === 'ffwd')).toBe(false);
    expect(v.log.length).toBe(90);
  });

  it('dropLog streicht an Ort und Stelle und hält das ffwd', () => {
    const st = spooled(10);
    const log = st.log;
    const last = log.at(-1);
    expect(dropLog(log, log.length - 3)).toBe(log);
    expect(log.map((e) => e.k)).toEqual(['ffwd', 'chat', 'chat', 'chat']);
    expect(log.at(-1)).toBe(last);
  });
});

describe('Pasch am vollsten Tisch', () => {
  it('8 Leute mit vollen Blöcken bleiben klein, mit Emoji-Chat unter der Grenze', () => {
    const rng = rngF(5);
    const st = fullTable('pasch', 8);
    expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
    paSkipOpen(st, rng);
    const spam = '😂'.repeat(120);
    let sent = 0;
    // Bis kurz vor Schluss: alle Blöcke fast voll, jeder Wurf im Verlauf, dazu ständig Chat
    for (let i = 0; st.phase === 'play'; i++) {
      const id = st.players[st.turn].id;
      act(st, st.players[i % 8].id, { type: 'chat', text: spam }, rng);
      act(st, id, { type: 'paroll' }, rng);
      act(st, id, { type: 'paroll', keep: [0] }, rng);
      expect(paLogic.auto(st, id, rng)).toBeNull();
      const v = viewFor(st, st.players[i % 8].id);
      v.clock = { ids: [id], left: 12345, total: 20000 };
      sent = Math.max(sent, bytes({ t: 'state', s: fitView(v) }));
    }
    expect(st.log.some((e) => e.k === 'paend')).toBe(true);
    expect(sent).toBeLessThanOrEqual(VIEW_MAX_BYTES + 20);
    // Der vollste Block: alle Felder dreistellig, Zusatzbonus bei allen
    const P = st.pa!;
    st.players.forEach((p) => {
      P.P[p.id] = Object.fromEntries(PA_FIELDS.map((f) => [f, 100]));
      P.x[p.id] = 650;
    });
    const v = viewFor(st, 'h');
    expect(v.pa).toEqual(st.pa);
    expect(bytes({ ...v, log: [] })).toBeLessThan(6000);
    expect(bytes({ t: 'state', s: fitView(v) })).toBeLessThanOrEqual(VIEW_MAX_BYTES + 20);
  });
});
