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
import { mmLogic } from '../../src/game/maumau';
import { giLogic } from '../../src/game/gier';
import { roLogic } from '../../src/game/romme';
import { paLogic } from '../../src/game/pasch';
import { begin, rngF, paSkipOpen, seal } from './helpers';
import { MAX_SEATS } from '../../src/game/constants';
import { COSM_ARTS, cosmIds, cosmOf } from '../../src/game/cosmetics';

/** Grenze von PeerJS für eine Nachricht im JSON-Kanal */
const PEER_LIMIT = 16_300;
registerLogic('pasch', paLogic);
registerLogic('romme', roLogic);
registerLogic('maumau', mmLogic);
registerLogic('gier', giLogic);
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
      // Seit 2.33 stehen 16 Zusatzregeln mehr in den Regeln (rund 200 Bytes), seit 2.34 Regeln und Bilanz von Schocken,
      // seit 2.35 die von Rommé, danach die von Mau-Mau, Gier, Klingelstreich, Rausschmiss und Bunt (je rund 500 Bytes). Für den Verlauf bleibt ein Drittel
      expect(bytes({ ...v, log: [] })).toBeLessThan(10_500);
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
    const v = fitView(viewFor(st, 'h'), 11_000);
    expect(bytes(v)).toBeLessThanOrEqual(11_000);
    expect(v.log[v.log.length - 1].n).toBe(st.n);
    expect(v.log.length).toBeLessThan(80);
  });

  it('W37 Fall 12: Abbruch mit Einsatz am vollsten Tisch, der abort-Eintrag bleibt klein und kommt mit', () => {
    const st = fullTable('shithead', 8);
    Object.assign(seal(st).rules, { open: true, stake: 3200 });
    expect(begin(st, rngF(2))).toBeNull();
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
    Object.assign(st.rules, { open: true, stake: 3200 });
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
    // Ohne Verlauf bleibt die Ansicht klein, damit für den Verlauf immer genug Platz ist (Mau-Mau: 100 Bytes Regeln, Gier: 30, Rausschmiss: 70, Bunt: 60)
    expect(rest).toBeLessThan(6300);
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

/*
 * W58: volle Kosmetik an allen 8 Plätzen samt vis, je Einzelteil die in Bytes längste Kennung (Avatar mit
 * Variantenzeichen), die Listen voll. Fremde zeigt cosmView am Tisch ohne Listen und in der Lobby nur mit Avatar, die
 * eigene Ausrüstung ganz. Gemessen wird die Ansicht ohne Verlauf (der Platz, der dem Verlauf bleibt) und nach fitView.
 */
describe('Kosmetik am vollsten Tisch (W58)', () => {
  const longest = (ids: string[]): string =>
    ids.reduce((m, x) => (new TextEncoder().encode(x).length > new TextEncoder().encode(m).length ? x : m), '');
  const FULL = Object.fromEntries(
    COSM_ARTS.map((art) => [
      art,
      ['wurf', 'emote', 'klang', 'phrase'].includes(art) ? cosmIds(art) : longest(cosmIds(art)),
    ]),
  );
  const dress = (st: State): void => {
    // W69: mit Abzeichen an jedem Platz
    for (const p of st.players) p.cosm = cosmOf({ ...FULL, badge: true }, true);
  };
  /** Verlauf voll mit der längsten erlaubten Emoji-Nachricht, damit fitView wirklich kürzen muss */
  const chatty = (st: State): void => {
    for (let i = 0; i < LOG_LIMIT; i++)
      addLog(st, { k: 'chat', p: st.players[i % st.players.length].id, text: '😂'.repeat(120) });
  };
  const measure = (st: State, where: string): number => {
    let worst = 0;
    for (const id of ['h', st.players[1].id]) {
      const v = viewFor(st, id);
      const rest = bytes({ t: 'state', s: { ...v, log: [] } });
      const sent = bytes({ t: 'state', s: fitView(v) });
      expect(sent, `${where} ${id}`).toBeLessThanOrEqual(VIEW_MAX_BYTES + 20);
      expect(sent, `${where} ${id}`).toBeLessThan(PEER_LIMIT);
      worst = Math.max(worst, rest);
    }
    console.log(`W58 ${where}: ohne Verlauf ${worst} Bytes, Luft bis VIEW_MAX_BYTES ${VIEW_MAX_BYTES - worst}`);
    return worst;
  };

  it('jede Art steckt am eigenen Platz, mit vis', () => {
    const st = fullTable('shithead', 8);
    dress(st);
    const c = st.players[0].cosm!;
    for (const art of COSM_ARTS) expect(c[art], art).toBeTruthy();
    expect(c.vis).toBe(true);
    expect(c.avatar).toMatch(/\uFE0F/u);
  });

  it.each(GAMES)('%s: Lobby mit vollem Abend und am Tisch bleiben mit Abstand unter der Grenze', (game) => {
    const n = MAX_SEATS[game];
    const lobby = fullTable(game, n);
    dress(lobby);
    chatty(lobby);
    const v = viewFor(lobby, lobby.players[1].id);
    // Fremde zeigen in der Lobby nur Avatar und Abzeichen (W69)
    expect(
      v.players.filter((p) => p.id !== v.me).every((p) => Object.keys(p.cosm ?? {}).join() === 'avatar,badge'),
    ).toBe(true);
    expect(measure(lobby, `${game} Lobby`)).toBeLessThan(VIEW_MAX_BYTES - 1000);

    const rng = rngF(1);
    const st = fullTable(game, n);
    dress(st);
    act(st, 'h', { type: 'start' }, rng);
    paSkipOpen(st, rng);
    chatty(st);
    const t = viewFor(st, st.players[1].id);
    // Am Tisch zeigen Fremde mit vis alles außer den Listen der Menüs
    expect(t.players.filter((p) => p.id !== t.me).every((p) => p.cosm?.avatar && p.cosm.badge && !p.cosm.wurf)).toBe(
      true,
    );
    expect(measure(st, `${game} Tisch`)).toBeLessThan(VIEW_MAX_BYTES - 1000);
  });
});
