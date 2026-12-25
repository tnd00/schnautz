/*
 * Angriffs-Durchsicht 2.31: gespeicherte Daten und Brücke. Krumme Einträge im Speicher, Ergebnis und Zusage nach einer
 * Funkpause, und ein fremder Fehler, während ein Tisch aus der App noch aufgebaut wird.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameKind, State, View } from '../../src/game/types';

const scr = vi.hoisted(() => ({ now: 'game' as string }));
const startHost = vi.hoisted(() => vi.fn());
const report = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/ui/events', async (orig) => ({ ...(await orig<object>()), startHost }));
vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit: vi.fn() }));
vi.mock('../../src/net/directory', async (orig) => ({ ...(await orig<object>()), report }));
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $: () => ({ value: '', style: {}, classList: { add() {}, remove() {}, toggle() {} } }),
}));

function memStore(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
}
const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
};
const ACC = (i: number): string => `3f2b8c1e-6a4d-4e2b-9c1a-7d5e8f0a1b2${i}`;

let posted: Record<string, unknown>[] = [];
const of = (e: string) => posted.filter((m) => m.e === e);

beforeEach(() => {
  posted = [];
  scr.now = 'game';
  startHost.mockClear();
  report.mockReset();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  vi.stubGlobal('history', { replaceState: () => undefined });
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Tisch mit Gastgeber h und den Gästen g und k, wie in spaet-ergebnis.test.ts */
async function tableOf(game: GameKind, seed = 5) {
  const { newState, addPlayer } = await import('../../src/game/state');
  const { act } = await import('../../src/game/actions');
  const { viewFor } = await import('../../src/game/view');
  const { begin, playOut, rngF } = await import('./helpers');
  const rng = rngF(seed);
  const st: State = newState('h', 'Tina');
  addPlayer(st, 'g', 'Ben');
  addPlayer(st, 'k', 'Kim');
  st.evening!.since = 1765289000000;
  if (game !== 'schnautz') expect(act(st, 'h', { type: 'game', game }, rng)).toBeNull();
  return {
    st,
    rng,
    act,
    view: (me = 'g') => viewFor(st, me),
    start: () => expect(begin(st, rng)).toBeNull(),
    coins: () => {
      Object.assign(st.rules, { open: true, stake: 400 });
      st.players.forEach((p, i) => (p.acc = ACC(i)));
    },
    end: () => {
      playOut(st, rng);
      expect(st.phase).toBe('over');
    },
    next: () => {
      for (const p of st.players) if (!p.bot) act(st, p.id, { type: 'ready' }, rng);
      expect(st.phase).not.toBe('over');
    },
  };
}

/** Brücke am Gastplatz g. Liefert, wie die Oberfläche eine neue Ansicht (oder keine) bekommt */
async function guest() {
  const { App, watch } = await import('../../src/ui/app');
  const br = await import('../../src/native/bridge');
  Object.assign(App, { role: 'guest', me: 'g', code: 'ABCDE' });
  br.initBridge();
  return async (v: View | null) => {
    App.view = v;
    watch.fn?.();
    await flush();
  };
}

describe('Ergebnis nach einer Funkpause', () => {
  it.each(['lobby', 'over'] as const)(
    'eine ganze Partie verpasst, zuletzt %s gesehen: ihr Ergebnis kommt einmal',
    async (from) => {
      const t = await tableOf('durak');
      const show = await guest();
      await show(t.view());
      if (from === 'over') {
        t.start();
        await show(t.view());
        t.end();
        await show(t.view());
        expect(of('result')).toMatchObject([{ n: 1 }]);
        posted = [];
      }
      await show(null);
      if (from === 'over') t.next();
      else t.start();
      t.end();
      await show(t.view());
      await show(t.view());
      expect(of('result').map((r) => r.n)).toEqual([from === 'over' ? 2 : 1]);
    },
  );

  it('der Gastgeber kommt spät zurück, während das Ergebnis noch steht: kein zweites Ergebnis', async () => {
    const { lateReturn } = await import('../../src/game/flow');
    const t = await tableOf('durak');
    const show = await guest();
    t.start();
    await show(t.view());
    t.end();
    await show(t.view());
    await show(null);
    // Die Zählung der Partien springt (W94), die beendete Partie ist dieselbe
    lateReturn(t.st, 'h');
    await show(t.view());
    expect(of('result').map((r) => r.n)).toEqual([1]);
  });

  it('Abbruch um Coins und Tisch danach privat: Die App erfährt, dass es noch um Coins ging', async () => {
    const t = await tableOf('durak');
    t.start();
    t.coins();
    const show = await guest();
    await show(t.view());
    expect(of('state').some((m) => (m.state as { stake?: number }).stake === 400)).toBe(true);
    await show(null);
    expect(t.act(t.st, 'h', { type: 'tolobby' }, t.rng)).toBeNull();
    expect(t.act(t.st, 'h', { type: 'rules', rules: { open: false } }, t.rng)).toBeNull();
    await show(t.view());
    expect(of('result')).toMatchObject([{ n: 1, abort: true }]);
    // AppModel meldet dem Server nur, wenn der letzte Stand einen Einsatz nennt oder das Ergebnis late ist
    const state = of('state').at(-1)!.state as { stake?: number };
    expect({ stake: state.stake, late: of('result')[0].late }).toEqual({ stake: undefined, late: true });
  });
});

describe('Absturz des Gastgebers, der Nachfolger kennt weniger als dieser Gast', () => {
  it.each(['Ende gesehen', 'Abbruch gesehen', 'nichts gesehen'])('%s: genau ein Ergebnis je Partie', async (how) => {
    const { lobbyFromView } = await import('../../src/game/flow');
    const t = await tableOf('durak');
    t.start();
    t.coins();
    const show = await guest();
    await show(t.view());
    // Kim hat den Stand kurz vor dem Ende, daraus baut sie nach dem Absturz die Lobby samt Abbruch-Wertung
    const old = structuredClone(t.view('k'));
    if (how === 'Ende gesehen') t.end();
    if (how === 'Abbruch gesehen') expect(t.act(t.st, 'h', { type: 'tolobby' }, t.rng)).toBeNull();
    if (how !== 'nichts gesehen') await show(t.view());
    await show(null);
    const { viewFor } = await import('../../src/game/view');
    const st = lobbyFromView(old, 'k');
    expect(st.log.filter((e) => e.k === 'abort')).toMatchObject([{ m: 1 }]);
    await show(viewFor(st, 'g'));
    await show(viewFor(st, 'g'));
    expect(of('result').map((r) => r.n)).toEqual([1]);
  });
});

describe('Tisch aus der App, während etwas anderes scheitert', () => {
  const CMD = { t: 'host', name: 'Tina', game: 'shithead', open: true, stake: 400 };

  /** Tisch bestellen, `between` läuft, solange er noch aufgebaut wird, danach ist er offen */
  async function opening(between: (br: typeof import('../../src/native/bridge')) => Promise<void> | void) {
    const br = await import('../../src/native/bridge');
    const { App, watch } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const { newState } = await import('../../src/game/state');
    vi.spyOn(await import('../../src/ui/open'), 'loadGuard').mockResolvedValue(true);
    (await import('../../src/game/open-guard')).setOpenGuard({
      chat: () => true,
      phrase: () => undefined,
      names: () => true,
      hello: () => null,
    });
    scr.now = 'start';
    br.initBridge();
    br.frame.send(CMD);
    await flush();
    expect(startHost).toHaveBeenCalledOnce();
    await between(br);
    await flush();
    // Wie hostNew und das open des Peers
    const st = newState('h', 'Tina');
    Object.assign(App, { role: 'host', me: 'h', code: 'NEU22', net: 'online' });
    Object.assign(H, { st, live: true });
    watch.fn?.();
    await flush();
    Object.assign(App, { role: null, code: '', me: '' });
    Object.assign(H, { st: null, live: false });
    return st;
  }
  /** Die Meldung ging noch vom alten Tisch aus los, das Netz antwortet erst jetzt */
  const lateReport = async (br: typeof import('../../src/native/bridge')) => {
    report.mockResolvedValue(false);
    br.frame.send({ t: 'report', code: 'ABCDE', name: 'Kim', grund: 'spam' });
    await flush();
    expect(of('error')).toMatchObject([{ op: 'report' }]);
  };

  it('ohne Störung steht der Tisch offen mit Einsatz', async () => {
    expect(await opening(() => undefined)).toMatchObject({ game: 'shithead', rules: { open: true, stake: 400 } });
  });

  it('eine Meldung über jemanden scheitert: Der neue Tisch bekommt trotzdem Spiel, offen und Einsatz', async () => {
    expect(await opening(lateReport)).toMatchObject({ game: 'shithead', rules: { open: true, stake: 400 } });
  });

  it('eine Meldung scheitert: Die Rückfrage zum alten Tisch geht weiter an die App', async () => {
    let asked: boolean | undefined;
    await opening(async (br) => {
      await lateReport(br);
      asked = (await import('../../src/ui/app')).watch.ask?.('Tisch aufgeben?', 'Ja', () => undefined);
    });
    expect(asked).toBe(true);
    expect(of('ask')).toMatchObject([{ op: 'host' }]);
  });
});

describe('Krumme Einträge im Speicher', () => {
  const BAD = ['null', '7', '"x"', '{}', '[null]', '{"code":"ABCDE"}', '{'];
  const KEYS = ['host', 'guest', 'beat', 'blocked', 'blockednames', 'played', 'zusage', 'lastGame', 'kd', 'kk'];

  it('die App bekommt trotzdem ready', async () => {
    const out: string[] = [];
    scr.now = 'start';
    for (const key of KEYS)
      for (const raw of BAD) {
        vi.resetModules();
        localStorage.clear();
        posted = [];
        localStorage.setItem(`schnautz:${key}`, raw);
        try {
          (await import('../../src/native/bridge')).initBridge();
          if (of('ready').length !== 1) out.push(`${key} ${raw}: kein ready`);
        } catch (e) {
          out.push(`${key} ${raw}: ${String(e)}`);
        }
      }
    expect(out).toEqual([]);
  }, 30_000);
});
