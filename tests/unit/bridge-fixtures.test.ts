/*
 * Gemeinsame JSON-Beispiele der Brücke (tests/fixtures/bridge, Vertrag „Schnittstelle Stufe 2“ im Plan des
 * Swift-Projekts). SchnautzKit prüft das Dekodieren an Kopien derselben Dateien, hier prüft der Web-Teil: Jeder Befehl
 * kommt unverändert durch asCommand, jede Nachricht hat dieselben Felder und Arten wie das, was die Brücke schickt.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const startHost = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/events', async (orig) => ({ ...(await orig<object>()), startHost }));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
// Ohne Tisch käme zu jedem Zug sofort net.noConn (W93), hier antwortet der Test selbst
vi.mock('../../src/net/dispatch', async (orig) => ({ ...(await orig<object>()), doAct: vi.fn() }));
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), toast: vi.fn(), shakeEl: vi.fn() }));
vi.mock('../../src/ui/dom', async (orig) => {
  const els = new Map<string, object>();
  const classList = { add: () => {}, remove: () => {} };
  return {
    ...(await orig<object>()),
    $: (sel: string) => {
      if (!els.has(sel)) els.set(sel, { value: '', focus: () => {}, classList });
      return els.get(sel);
    },
  };
});

const DIR = new URL('../fixtures/bridge/', import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith('.json'));
const load = (f: string): Record<string, unknown> => JSON.parse(readFileSync(new URL(f, DIR), 'utf8'));

/** Felder und Arten, Listen nach ihrem ersten Eintrag */
const shape = (x: unknown): unknown =>
  Array.isArray(x)
    ? x.slice(0, 1).map(shape)
    : x && typeof x === 'object'
      ? Object.fromEntries(
          Object.entries(x)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => [k, shape(v)]),
        )
      : x === null
        ? 'null'
        : typeof x;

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

type Bridge = typeof import('../../src/native/bridge');
let br: Bridge;
let posted: Record<string, unknown>[];

beforeEach(async () => {
  posted = [];
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  br = await import('../../src/native/bridge');
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  br.initBridge();
  return () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  };
});

describe('JSON-Beispiele der Brücke', () => {
  it('gibt es für jeden Befehl und jede Nachricht', () => {
    const kinds = files.map((f) => load(f).t ?? load(f).e);
    for (const k of [
      'host',
      'join',
      'resume',
      'answer',
      'report',
      'block',
      'unblock',
      'prefs',
      'lang',
      'act',
      'leave',
      'open',
      'sheet',
      'hallMusic',
      'musicPause',
      'get',
      'shake',
      'chat',
      'vote',
      'emote',
      'heart',
      'show',
      'spin',
      'finale',
      'showset',
      'frame',
      'account',
      'cosmetics',
      'knock',
      'update',
    ])
      expect(kinds, k).toContain(k);
    for (const k of [
      'ready',
      'state',
      'busy',
      'error',
      'ask',
      'halle',
      'sheet',
      'data',
      'host',
      'emote',
      'cue',
      'result',
      'knock',
      'knocking',
      'knockEnd',
      'left',
      'ohne',
      'klemmt',
      'update',
    ])
      expect(kinds, k).toContain(k);
  });

  it.each(files.filter((f) => f.startsWith('befehl-')))('%s kommt unverändert durch asCommand', (f) => {
    const c = load(f);
    expect(br.asCommand(c)).toEqual(c);
  });

  it('ready und state haben die Felder des Stands, die Spiele stimmen genau', () => {
    const ready = load('nachricht-ready.json');
    expect(shape(posted[0])).toEqual(shape(ready));
    const live = br.bridgeState();
    const state = load('nachricht-state.json').state as Record<string, unknown>;
    expect(Object.keys(state).sort()).toEqual(Object.keys(live).sort());
    expect(shape(state.prefs)).toEqual(shape(live.prefs));
    expect(state.games).toEqual(live.games);
    expect((ready.state as Record<string, unknown>).games).toEqual(live.games);
  });

  it('state mit Pasch passt zum Stand an einem offenen Pasch-Tisch', async () => {
    const { App } = await import('../../src/ui/app');
    const { newState } = await import('../../src/game/state');
    const { viewFor } = await import('../../src/game/view');
    const { LS } = await import('../../src/ui/storage');
    const st = newState('h', 'Tina');
    st.game = 'pasch';
    Object.assign(st.rules, { open: true, fixed: true });
    App.view = viewFor(st, 'h');
    LS.set('lastGame', 'pasch');
    const live = br.bridgeState();
    const msg = load('nachricht-state-pasch.json');
    const state = msg.state as Record<string, unknown>;
    expect(msg.e).toBe('state');
    expect(Object.keys(state).sort()).toEqual(Object.keys(live).sort());
    const { game, phase, open, fixedGame, lastGame, games } = live;
    expect(state).toMatchObject({ game, phase, open, fixedGame, lastGame, games });
    expect(games.find((g) => g.id === 'pasch')).toMatchObject({ category: 'wuerfel' });
    App.view = null;
  });

  it('busy und error kommen so, wie die Beispiele sie zeigen', async () => {
    const { watch } = await import('../../src/ui/app');
    br.frame.send(load('befehl-host.json'));
    expect(posted.at(-1)).toEqual(load('nachricht-busy.json'));
    // Wie startToast in src/ui/start.ts, wenn der Name fehlt (der Weg selbst steht in bridge.test.ts)
    watch.err?.('Sag kurz, wie du heißt.', 'start.name');
    expect(posted.at(-1)).toEqual(load('nachricht-error.json'));
    expect(shape(load('nachricht-error-ablehnung.json'))).toEqual(shape(posted.at(-1)));
  });

  it('ask kommt so, wie das Beispiel es zeigt', async () => {
    const { watch } = await import('../../src/ui/app');
    const ask = load('nachricht-ask.json');
    br.frame.send(load('befehl-host.json'));
    expect(startHost).toHaveBeenCalled();
    expect(watch.ask?.(ask.text as string, ask.yes as string, () => {})).toBe(true);
    expect(posted.at(-1)).toEqual(ask);
  });

  it('halle kommt so, wie das Beispiel es zeigt', async () => {
    const { $ } = await import('../../src/ui/dom');
    ($('#menu-halle') as unknown as { onclick: () => void }).onclick();
    expect(posted.at(-1)).toEqual(load('nachricht-halle.json'));
  });

  it('error zum Zug aus der App kommt so, wie das Beispiel es zeigt', async () => {
    const { watch } = await import('../../src/ui/app');
    // Fehlt das Stück des Spiels noch, lädt die Brücke es erst (bridge-218.test.ts)
    (await import('../../src/ui/game-ui')).registerUI('durak', {} as never);
    const err = load('nachricht-error-act.json');
    br.frame.send(load('befehl-act-game.json'));
    // Wie showReject in src/ui/reject-show.ts (der Weg selbst steht in bridge-stufe2.test.ts)
    watch.rej?.(err.code as string, 'game', err.text as string);
    expect(posted.at(-1)).toEqual(err);
  });

  it('update: meldet den geladenen Stand und ob das Umschalten scheiterte (W102)', async () => {
    const { watch } = await import('../../src/ui/app');
    watch.update?.('2.29.0-my0hijfk');
    expect(posted.at(-1)).toEqual(load('nachricht-update.json'));
    watch.update?.(null);
    expect(posted.at(-1)).toEqual(load('nachricht-error-update.json'));
  });

  it('knock: Ereignisse über die Haken, Befehl ohne Anfrage meldet knock.gone', async () => {
    const { watch } = await import('../../src/ui/app');
    watch.knock?.({ id: 'k-0123456789ab', name: 'Mia', secs: 30 });
    expect(posted.at(-1)).toEqual(load('nachricht-knock.json'));
    watch.knockEnd?.('k-0123456789ab', 'late');
    expect(posted.at(-1)).toEqual(load('nachricht-knock-end.json'));
    br.frame.send(load('befehl-knock.json'));
    await vi.waitFor(() => expect(posted.at(-1)).toEqual(load('nachricht-error-knock.json')));
  });
});
