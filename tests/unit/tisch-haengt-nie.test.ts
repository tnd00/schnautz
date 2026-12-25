/*
 * Kein Tisch bleibt stehen: Der echte Gastgeber (host.ts) mit Uhr, KI, 4er-Sperre und Rundenwechsel spielt ganze Partien,
 * in denen Leute schweigen, zwischendurch ziehen, wegbrechen, gehen und wiederkommen. Nach jeder Lage muss es in einer
 * Frist von selbst weitergehen. Zufall und Uhr sind fest, jede Partie lässt sich mit ihrem Startwert wiederholen.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flush, Leitung, speicher, uhren } from './draht-hilfe';

vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
vi.mock('../../src/ui/feedback', () => ({
  showReject: vi.fn(),
  toast: vi.fn(),
  annLeft: () => 0,
  ANN: { busy: false },
}));
/** Was die nachgeladene KI (Spicker, Pasch) liefert: ihren Zug, nichts (Stück fehlt noch) oder Unsinn */
const ki = vi.hoisted(() => ({ art: 'echt' as 'echt' | 'fehlt' | 'unsinn' }));
vi.mock('../../src/bots/lazy', async (orig) => {
  const m = await orig<typeof import('../../src/bots/lazy')>();
  const botOf: typeof m.botOf = (g) =>
    ki.art === 'echt' ? m.botOf(g) : ki.art === 'fehlt' ? null : () => ({ type: 'quatsch' }) as never;
  return { ...m, botOf };
});

import { botDecide } from '../../src/bots/index';
import { APP_VERSION } from '../../src/content/version';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { GameKind, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { stopAutoNext } from '../../src/net/autonext';
import { resetBots } from '../../src/net/bots';
import { resetClock } from '../../src/net/clock';
import { H, hostCommit, hostMsg, resetHostTimers } from '../../src/net/host';
import { newRateBook } from '../../src/net/rate';
import { App } from '../../src/ui/app';
import { PLAYABLE, rngF } from './helpers';

const HOST = 'h-00000000000a';
const GAST = ['p-00000000000b', 'p-00000000000c'];
let st: State;
let rnd: () => number;
let leitung: Record<string, Leitung>;
const seat = (id: string) => st.players.find((p) => p.id === id)!;

/** Neue Leitung zum eigenen Platz, wie nach einem Abriss oder nach dem Gehen */
function verbinde(id: string): void {
  const l = new Leitung();
  leitung[id] = l;
  H.info.set(l as unknown as DataConnection, { seen: Date.now(), chat: 0, replaced: false });
  l.on('data', (m) => hostMsg(l as unknown as DataConnection, m));
  l.hoert({ t: 'hello', pid: id, key: `k-${id}`, name: seat(id).name, v: APP_VERSION });
  expect(l.von('welcome')).toMatchObject([{ pid: id }]);
}

async function partie(game: GameKind, seed: number, ki = 1): Promise<void> {
  rnd = rngF(seed);
  vi.spyOn(Math, 'random').mockImplementation(rngF(seed + 1000));
  st = newState(HOST, 'Lena');
  GAST.forEach((id, i) => addPlayer(st, id, ['Ben', 'Mia'][i]));
  st.players.forEach((p) => (p.online = true));
  Object.assign(App, { role: 'host', me: HOST, code: 'ABCDE', holdUntil: 0 });
  Object.assign(H, { st, live: true, keys: {}, alias: {}, conns: new Map(), commitN: st.n, call: null, goAt: 0 });
  Object.assign(H, { memoUntil: 0, showUntil: 0, rate: newRateBook() });
  GAST.forEach((id) => (H.keys[id] = `k-${id}`));
  GAST.forEach(verbinde);
  expect(act(st, HOST, { type: 'rules', rules: { fill: false, seats: 3 + ki, sh: { four: true } } })).toBeNull();
  expect(act(st, HOST, { type: 'game', game })).toBeNull();
  for (let i = 0; i < ki; i++) expect(act(st, HOST, { type: 'addbot' })).toBeNull();
  expect(act(st, HOST, { type: 'start' })).toBeNull();
  hostCommit();
  await flush();
}

/** Was sich bei jedem Fortschritt ändert. Chat, Würfe und Kommen und Gehen zählen nicht */
const STILL = new Set(['chat', 'emote', 'toss', 'sound', 'back', 'tobot', 'here', 'away', 'timeout', 'pashake']);
const lage = () =>
  [
    st.phase,
    st.games,
    st.round,
    st.turn,
    st.log.filter((e) => !STILL.has(e.k)).at(-1)?.n,
    st.players.map((p) => !!p.ready),
  ].join('|');
/**
 * Länger darf nichts stehen: höchste Frist im Spiel ist die Tauschrunde (doppelte Zuguhr, 60 s bei Pasch mit Zusatzzeit
 * weniger), dazu Abläufe und die Show am Rundenende
 */
const FRIST = 75_000;

/** Spielt bis zum Ende, `tut` darf bei jeder Sekunde etwas anstellen */
async function bisZumEnde(tut: () => void = () => undefined): Promise<number> {
  const t0 = Date.now();
  let vorher = lage();
  let seit = Date.now();
  while (st.phase !== 'over') {
    tut();
    await vi.advanceTimersByTimeAsync(1000);
    const jetzt = lage();
    if (jetzt !== vorher) [vorher, seit] = [jetzt, Date.now()];
    if (Date.now() - seit > FRIST)
      throw new Error(
        `Der Tisch steht seit ${Date.now() - seit} ms: ${jetzt}, zuletzt ${JSON.stringify(st.log.slice(-4))}`,
      );
    // Eine Partie dauert nie einen Tag
    if (Date.now() - t0 > 86_400_000) throw new Error('Die Partie nimmt kein Ende');
  }
  return Date.now() - t0;
}
/** Alle bekommen dieselbe Lage zu sehen */
function alleGleich(): void {
  for (const id of GAST) {
    const l = leitung[id];
    if (!l.open || seat(id).bot) continue;
    const v = l.von('state').at(-1)!.s as { phase: string; n?: number };
    expect(v.phase).toBe(st.phase);
  }
}

beforeEach(() => {
  uhren();
  speicher();
  leitung = {};
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
});
afterEach(() => {
  ki.art = 'echt';
  H.st = null;
  H.live = false;
  App.role = null;
  resetClock();
  resetBots();
  resetHostTimers();
  stopAutoNext();
  vi.clearAllTimers();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each(PLAYABLE)('%s', (game) => {
  it('niemand tippt: Uhr und KI spielen die Partie zu Ende', async () => {
    for (const seed of [1, 2]) {
      await partie(game, seed);
      await bisZumEnde();
      alleGleich();
      // Weg heißt weg, aber nie ersetzt: Die Plätze gehören weiter den Menschen
      expect(st.players.map((p) => !!p.bot)).toEqual([false, false, false, true]);
    }
  });

  it('nur Menschen, und niemand tippt: Auch ohne KI am Tisch geht es weiter', async () => {
    await partie(game, 5, 0);
    await bisZumEnde();
  });

  it('Leute ziehen mal selbst, brechen weg, gehen und kommen wieder', async () => {
    for (const seed of [11, 12, 13]) {
      await partie(game, seed);
      await bisZumEnde(() => {
        const id = GAST[rnd() < 0.5 ? 0 : 1];
        const l = leitung[id];
        const w = rnd();
        if (seat(id).bot || !l.open) {
          if (w < 0.1) verbinde(id);
        } else if (w < 0.01) l.hoert({ t: 'bye' });
        else if (w < 0.03) {
          // Abriss: Die Leitung ist weg, der Gastgeber merkt es
          l.open = false;
          H.conns.delete(id);
          Object.assign(seat(id), { online: false, offSince: Date.now() });
          hostCommit();
        } else if (w < 0.2) {
          const a = botDecide(viewFor(st, id), rnd, 'normal');
          if (a) l.hoert({ t: 'act', a });
        }
      });
      alleGleich();
    }
  });
});

describe.each(['cabo', 'pasch'] as const)('%s ohne brauchbare KI', (game) => {
  it.each(['fehlt', 'unsinn'] as const)('Uhr und Ersatzzüge spielen allein zu Ende (%s)', async (art) => {
    ki.art = art;
    await partie(game, 9, art === 'fehlt' ? 0 : 1);
    await bisZumEnde();
  });
});

describe('Uhr', () => {
  it('wer dreimal nicht zieht, hält den Tisch danach kaum noch auf, ein Tipp holt ihn mit voller Zeit zurück', async () => {
    await partie('pasch', 3, 0);
    const bis = async (ms: number, fertig: () => boolean) => {
      const t0 = Date.now();
      while (!fertig() && Date.now() - t0 < ms) await vi.advanceTimersByTimeAsync(250);
      expect(fertig()).toBe(true);
      return Date.now() - t0;
    };
    await bis(900_000, () => st.players.every((p) => p.away));
    const zug = st.pa!.t;
    // Sechs ganze Züge
    expect(await bis(120_000, () => st.pa!.t >= zug + 6)).toBeLessThan(45_000);
    leitung[GAST[0]].hoert({ t: 'act', a: { type: 'here' } });
    expect(seat(GAST[0]).away).toBeFalsy();
    await bis(60_000, () => st.players[st.turn].id === GAST[0]);
    const dran = st.pa!.t;
    await vi.advanceTimersByTimeAsync(st.rules.turnSecs * 1000 - 1000);
    expect(st.pa!.t).toBe(dran);
  });

  it('nach dem Neuladen des Gastgebers läuft sie neu an, auch mitten in der 4er-Sperre', async () => {
    await partie('shithead', 7);
    for (let i = 0; i < 3000 && !st.sh?.win?.lock; i++) await vi.advanceTimersByTimeAsync(200);
    expect(st.sh!.win!.lock).toBe(true);
    // Alle Zeitgeber sind weg, nur der Stand bleibt
    resetClock();
    resetBots();
    resetHostTimers();
    vi.clearAllTimers();
    st = H.st = JSON.parse(JSON.stringify(st)) as State;
    hostCommit();
    await bisZumEnde();
  });
});
