/*
 * Brücke zur Swift-Hülle, Stufe 2 (web-wuensche.md W5, W9, W12 bis W17): Stand mit Tisch, Gerät, Blockierten,
 * Einstellungen und Spielen, Aufmachen mit Spiel, offen, KI und Countdown, Rückfragen nativ, Melden, Blockieren,
 * Einstellungen und Sprache. Befehle prüft asCommand, Kaputtes bleibt liegen.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const startHost = vi.hoisted(() => vi.fn());
const toggleSound = vi.hoisted(() => vi.fn());
const restartAudio = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<object>()),
  restartAudio,
  musicSync: vi.fn(),
  renderSoundBtn: vi.fn(),
}));
const toggleSb = vi.hoisted(() => vi.fn());
const hostCommit = vi.hoisted(() => vi.fn());
const report = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => true));
const setLook = vi.hoisted(() => vi.fn(async (_d: string) => true));
/** Wächter wie in src/open/guard.ts, `ok` steuert die Namensprüfung */
const guard = vi.hoisted(() => ({ ok: true }));
const els = vi.hoisted(() => new Map<string, { value: string }>());

vi.mock('../../src/ui/events', async (orig) => ({ ...(await orig<object>()), startHost, toggleSound, toggleSb }));
vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit }));
vi.mock('../../src/net/directory', () => ({ report, dirListing: () => undefined }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8) }));
// Ablehnungen zeigt der Tisch als Toast, hier ohne DOM
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/ui/look', async (orig) => ({ ...(await orig<object>()), setLook }));
vi.mock('../../src/ui/open', () => ({
  loadGuard: async () => {
    const { setOpenGuard } = await import('../../src/game/open-guard');
    setOpenGuard({ chat: () => true, phrase: () => undefined, names: () => guard.ok, hello: () => null });
    return true;
  },
}));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $: (sel: string) => {
    if (!els.has(sel)) els.set(sel, { value: '' });
    return els.get(sel);
  },
}));

/** Speicher wie im Browser, nur im Arbeitsspeicher */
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
let LS: typeof import('../../src/ui/storage').LS;
let posted: unknown[];
/** Was vor dem ersten Test ankam: ready und der Stand mit der Gerätekennung */
let early: unknown[];

/** Mikroaufgaben und die Promise-Ketten der Brücke abarbeiten */
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};
const errors = () => posted.filter((m) => (m as { e: string }).e === 'error');

beforeEach(async () => {
  els.clear();
  [startHost, toggleSound, toggleSb, hostCommit, report, setLook].forEach((f) => f.mockClear());
  guard.ok = true;
  posted = [];
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: unknown) => posted.push(m) } } });
  vi.resetModules();
  br = await import('../../src/native/bridge');
  ({ LS } = await import('../../src/ui/storage'));
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  br.initBridge();
  await flush();
  early = posted;
  posted = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Stand Stufe 2', () => {
  it('nennt Tisch, Gerät, Blockierte, letztes Spiel, Einstellungen und Spiele', async () => {
    await flush();
    const s = br.bridgeState();
    expect(s).toMatchObject({ open: false, fixedGame: false, blocked: [], lastGame: 'shithead' });
    expect(s.device).toBe('ab'.repeat(8));
    expect(s.prefs).toMatchObject({ look: 'sticker', sound: true, haptic: true, soundboard: true });
    expect(s.games.map((g) => g.id)).toEqual([
      'schnautz',
      'shithead',
      'durak',
      'cabo',
      'pasch',
      'schocken',
      'romme',
      'maumau',
      'gier',
      'glocke',
      'raus',
      'bunt',
    ]);
    expect(s.games[4]).toMatchObject({ id: 'pasch', category: 'wuerfel', mark: '🎲', min: 2, max: 8 });
    expect(s.games[1]).toEqual({
      id: 'shithead',
      name: 'Shithead',
      aka: 'Auch Palace oder Karma',
      tag: expect.any(String),
      mark: '💩',
      category: 'karten',
      color: '#ff7eb6',
      min: 2,
      max: 8,
    });
    // Die Gerätekennung kommt nach, Swift bekommt sie als Änderung
    expect(early).toContainEqual({ e: 'state', state: br.bridgeState() });
  });

  it('meldet offen und festes Spiel aus der Ansicht', async () => {
    const { App } = await import('../../src/ui/app');
    const { newState } = await import('../../src/game/state');
    const { viewFor } = await import('../../src/game/view');
    const st = newState('h', 'Tina');
    st.rules.open = true;
    st.rules.fixed = true;
    App.view = viewFor(st, 'h');
    expect(br.bridgeState()).toMatchObject({ open: true, fixedGame: true, game: 'schnautz' });
    expect(br.bridgeSig(br.bridgeState())).not.toBe(br.bridgeSig({ ...br.bridgeState(), open: false }));
    App.view = null;
  });
});

describe('Aufmachen mit Spiel, offen, KI und Countdown (W13, W14, W16)', () => {
  /** Tut so, als wäre der neue Tisch beim Gastgeber offen (Peer offen, Lobby) */
  async function live() {
    const { App, watch } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const { newState } = await import('../../src/game/state');
    App.role = 'host';
    App.me = 'h';
    H.st = newState('h', 'Tina');
    H.st.rules.fill = true;
    H.live = true;
    watch.fn?.();
    await flush();
    return { App, H, st: H.st };
  }

  /** Nächster Stand am selben Tisch */
  async function nudge() {
    (await import('../../src/ui/app')).watch.fn?.();
    await flush();
  }

  afterEach(async () => {
    const { App } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    (await import('../../src/net/autostart')).stopAutoStart();
    App.role = null;
    App.code = '';
    H.st = null;
    H.live = false;
  });

  it('lädt erst den Wächter, macht auf und richtet dann den Tisch ein', async () => {
    br.frame.send({ t: 'host', name: 'Tina', game: 'durak', open: true, bots: true, autostart: 10 });
    expect(posted[0]).toEqual({ e: 'busy', op: 'host' });
    await flush();
    expect(startHost).toHaveBeenCalledTimes(1);
    const { st, H } = await live();
    // Der Durak-Tisch lädt nach, danach richtet die Brücke von selbst ein
    await vi.waitFor(() => expect(st.game).toBe('durak'), 20_000);
    expect(st.players.filter((p) => p.bot)).toHaveLength(3);
    expect(st.rules).toMatchObject({ open: true, fixed: true, fill: true, seats: 4 });
    expect(H.goAt).toBeGreaterThan(Date.now() + 9000);
    expect(hostCommit).toHaveBeenCalled();
    // Nur einmal: der nächste Stand richtet nichts mehr ein
    await nudge();
    expect(st.players.filter((p) => p.bot)).toHaveLength(3);
    expect(errors()).toEqual([]);
  });

  it('Pasch: lädt erst das Stück des Spiels, dann Spiel, KI und offen wie bei den Kartenspielen', async () => {
    // Das Stück hängt beim Laden Zeiger- und Bewegungshörer an window (hier globalThis)
    vi.stubGlobal('addEventListener', () => {});
    br.frame.send({ t: 'host', name: 'Tina', game: 'pasch', open: true, bots: true });
    await flush();
    const { st } = await live();
    // Das Stück lädt nach, bis dahin richtet die Brücke nichts ein (sonst lehnt act() mit net.loading ab)
    await vi.waitFor(async () => {
      await nudge();
      expect(st.game).toBe('pasch');
    }, 20_000);
    expect(st.players.filter((p) => p.bot)).toHaveLength(3);
    expect(st.rules).toMatchObject({ open: true, fixed: true, fill: true, seats: 4 });
    expect(errors()).toEqual([]);
  });

  it('die Party (ohne Spiel) bleibt frei wählbar, auch offen', async () => {
    br.frame.send({ t: 'host', name: 'Tina', open: true });
    await flush();
    const { st } = await live();
    expect(st.rules).toMatchObject({ open: true, fixed: false });
  });

  it('ohne Felder bleibt alles wie beim Knopf', async () => {
    br.frame.send({ t: 'host', name: 'Tina' });
    await flush();
    const { st, H } = await live();
    expect(st.players).toHaveLength(1);
    expect(st.rules.open).toBe(false);
    expect(H.goAt).toBe(0);
  });

  it('meldet eine Ablehnung beim Einrichten mit Code', async () => {
    guard.ok = false;
    br.frame.send({ t: 'host', name: 'Tina', open: true });
    await flush();
    await live();
    expect(errors()).toEqual([
      { e: 'error', op: 'host', code: 'open.names', text: 'Ein Name am Tisch passt nicht zu offenen Tischen.' },
    ]);
  });

  describe('steht noch ein alter Tisch, bleibt er, wie er ist', () => {
    const ALL = { t: 'host', name: 'Tina', game: 'durak', open: true, bots: true, autostart: 10 };

    /** Eigene private Lobby ALT22, in der schon Bo sitzt */
    async function old() {
      const { App } = await import('../../src/ui/app');
      const { addPlayer } = await import('../../src/game/state');
      App.code = 'ALT22';
      const { st, H } = await live();
      addPlayer(st, 'b', 'Bo');
      const same = (): void => {
        expect(st).toMatchObject({ game: 'schnautz', rules: { open: false } });
        expect(st.players.map((p) => p.name)).toEqual(['Tina', 'Bo']);
        expect(H.goAt).toBe(0);
        expect(errors()).toEqual([]);
      };
      return { App, same };
    }

    /** Der neue Tisch steht unter eigenem Code und bekommt die Einrichtung */
    async function next(App: { code: string }) {
      App.code = 'NEU22';
      const { st, H } = await live();
      expect(st).toMatchObject({ game: 'durak', rules: { open: true, fixed: true } });
      expect(st.players.filter((p) => p.bot)).toHaveLength(3);
      expect(H.goAt).toBeGreaterThan(0);
    }

    it('während der Wächter noch lädt', async () => {
      const { App, same } = await old();
      br.frame.send(ALL);
      expect(startHost).not.toHaveBeenCalled();
      await nudge();
      same();
      await next(App);
    });

    it('während die Rückfrage offen ist und nach Nein', async () => {
      const { App, same } = await old();
      const { watch } = await import('../../src/ui/app');
      const go = vi.fn();
      // Ohne offen: Der Wächter spielt keine Rolle, gewartet wird nur auf die Antwort
      br.frame.send({ ...ALL, open: false });
      watch.ask?.('Frage', 'Ja', go);
      await nudge();
      same();
      br.frame.send({ t: 'answer', yes: false });
      await nudge();
      same();
      // Zweiter Versuch mit Ja: Erst der neue Tisch bekommt alles
      br.frame.send(ALL);
      await flush();
      watch.ask?.('Frage', 'Ja', go);
      await nudge();
      same();
      br.frame.send({ t: 'answer', yes: true });
      await nudge();
      same();
      await next(App);
    });
  });

  it('hält einen Countdown an, sobald die Partie läuft', async () => {
    br.frame.send({ t: 'host', name: 'Tina', bots: true, autostart: 10 });
    await flush();
    const { st, H } = await live();
    expect(H.goAt).toBeGreaterThan(0);
    st.phase = 'play';
    await nudge();
    expect(H.goAt).toBe(0);
  });
});

describe('Rückfragen nativ (W12)', () => {
  it('fragt die App statt confirmBox, wenn der Befehl aus der App kam', async () => {
    const { watch } = await import('../../src/ui/app');
    const go = vi.fn();
    br.frame.send({ t: 'host', name: 'Tina' });
    expect(
      watch.ask?.('Dein laufender Tisch ABCDE geht dann verloren. Trotzdem neu anfangen?', 'Neu anfangen', go),
    ).toBe(true);
    expect(posted).toContainEqual({
      e: 'ask',
      op: 'host',
      text: 'Dein laufender Tisch ABCDE geht dann verloren. Trotzdem neu anfangen?',
      yes: 'Neu anfangen',
      no: 'Abbrechen',
    });
    br.frame.send({ t: 'answer', yes: true });
    expect(go).toHaveBeenCalledTimes(1);
    // Ein zweites answer tut nichts, eine Frage ohne Befehl aus der App geht an confirmBox
    br.frame.send({ t: 'answer', yes: true });
    expect(go).toHaveBeenCalledTimes(1);
    expect(watch.ask?.('Frage', 'Ja', go)).toBe(false);
  });

  it('nein bricht ab', async () => {
    const { watch } = await import('../../src/ui/app');
    const go = vi.fn();
    br.frame.send({ t: 'host', name: 'Tina' });
    watch.ask?.('Frage', 'Ja', go);
    br.frame.send({ t: 'answer', yes: false });
    expect(go).not.toHaveBeenCalled();
  });
});

describe('Melden und Blockieren (W9)', () => {
  it('meldet über das Verzeichnis und sagt Bescheid, wenn es nicht ankommt', async () => {
    br.frame.send({ t: 'report', code: 'ABCDE', name: 'Rüpel', grund: 'name', gemeldet: 'cd'.repeat(8) });
    expect(report).toHaveBeenCalledWith('ABCDE', 'Rüpel', 'name', 'cd'.repeat(8), undefined);
    await flush();
    expect(errors()).toEqual([]);
    report.mockResolvedValueOnce(false);
    br.frame.send({ t: 'report', code: 'ABCDE', name: 'Rüpel', grund: 'spam' });
    await flush();
    expect(errors()).toEqual([
      {
        e: 'error',
        op: 'report',
        code: 'net.unavailable',
        text: 'Das hat gerade nicht geklappt. Versuch es gleich nochmal.',
      },
    ]);
  });

  it('sagt es, wenn dieses Gerät gerade schon zu viel gemeldet hat (W88)', async () => {
    report.mockResolvedValueOnce(null as never);
    br.frame.send({ t: 'report', code: 'ABCDE', name: 'Rüpel', grund: 'spam' });
    await flush();
    expect(errors()).toEqual([
      {
        e: 'error',
        op: 'report',
        code: 'report.many',
        text: 'Du hast gerade schon viel gemeldet. Versuch es in einer Stunde nochmal.',
      },
    ]);
  });

  it('meldet im Testmodus nichts und sagt das mit eigenem Code (W19)', async () => {
    vi.stubEnv('VITE_NO_LIVE', '1');
    br.frame.send({ t: 'report', code: 'ABCDE', name: 'Rüpel', grund: 'spam' });
    await flush();
    vi.unstubAllEnvs();
    expect(report).not.toHaveBeenCalled();
    expect(errors()).toEqual([
      { e: 'error', op: 'report', code: 'test.nolive', text: 'Im Testmodus geht keine Meldung raus.' },
    ]);
  });

  it('blockiert und gibt frei, dieselbe Liste wie Tisch und Bogen', async () => {
    const { isBlocked } = await import('../../src/open/blocked');
    br.frame.send({ t: 'block', dh: 'cd'.repeat(8) });
    expect(isBlocked('cd'.repeat(8))).toBe(true);
    expect(br.bridgeState().blocked).toEqual([{ dh: 'cd'.repeat(8), name: '' }]);
    await flush();
    expect(posted.at(-1)).toMatchObject({ e: 'state', state: { blocked: [{ dh: 'cd'.repeat(8), name: '' }] } });
    br.frame.send({ t: 'unblock', dh: 'cd'.repeat(8) });
    expect(isBlocked('cd'.repeat(8))).toBe(false);
    expect(LS.get('blocked', null)).toEqual([]);
  });
});

describe('Zur Spielhalle (W20)', () => {
  it('steht im Browser versteckt über „Tisch verlassen“', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const item = /<button[^>]*id="menu-halle"[^>]*>/.exec(html)?.[0] ?? '';
    expect(item).toMatch(/\shidden[\s>]/);
    expect(item).not.toMatch(/data-act/);
    expect(html.indexOf('id="menu-halle"')).toBeLessThan(html.indexOf('id="menu-leave"'));
    expect(html.slice(html.indexOf('id="menu-halle"'), html.indexOf('id="menu-leave"'))).toContain('Zur Spielhalle');
  });

  it('zeigt den Eintrag in der App, schickt halle und schließt das Menü, der Tisch bleibt', async () => {
    const { App } = await import('../../src/ui/app');
    App.role = 'host';
    const item = els.get('#menu-halle') as unknown as { hidden: boolean; onclick: () => void };
    expect(item.hidden).toBe(false);
    item.onclick();
    expect(posted).toEqual([{ e: 'halle' }]);
    expect(els.get('#menu')).toMatchObject({ hidden: true });
    expect(App.role).toBe('host');
    App.role = null;
  });
});

describe('Spielzug durchreichen (W21)', () => {
  /** Gastgeber in der Lobby einer Party (oder eines offenen Tisches, der bei Schnautz bleibt) */
  async function lobby(fixed = false) {
    const { App, watch } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const { newState } = await import('../../src/game/state');
    const { viewFor } = await import('../../src/game/view');
    App.role = 'host';
    App.me = 'h';
    const st = newState('h', 'Tina');
    Object.assign(st.rules, { open: fixed, fixed });
    H.st = st;
    H.live = true;
    // hostCommit ist hier nur ein Platzhalter: die neue Ansicht zeigen wie applyView
    hostCommit.mockImplementation(() => {
      App.view = viewFor(st, 'h');
      watch.fn?.();
    });
    hostCommit();
    await flush();
    posted = [];
    return st;
  }

  afterEach(async () => {
    const { App } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    hostCommit.mockReset();
    App.role = null;
    App.view = null;
    H.st = null;
    H.live = false;
  });

  it('der Gastgeber wählt das nächste Spiel, der Stand meldet es', async () => {
    const st = await lobby();
    br.frame.send({ t: 'act', a: { type: 'game', game: 'durak' } });
    await flush();
    expect(st.game).toBe('durak');
    expect(posted).toEqual([{ e: 'state', state: expect.objectContaining({ game: 'durak', phase: 'lobby' }) }]);
  });

  it('Pasch wählen lädt erst das Stück, dann geht der Zug durch wie bei den Kartenspielen', async () => {
    // Das Stück hängt beim Laden Zeiger- und Bewegungshörer an window (hier globalThis)
    vi.stubGlobal('addEventListener', () => {});
    const { gameMissing } = await import('../../src/ui/game-ui');
    const st = await lobby();
    expect(gameMissing('pasch')).toBe(true);
    br.frame.send({ t: 'act', a: { type: 'game', game: 'pasch' } });
    await vi.waitFor(() => expect(st.game).toBe('pasch'));
    expect(posted).toContainEqual({ e: 'state', state: expect.objectContaining({ game: 'pasch', phase: 'lobby' }) });
    expect(errors()).toEqual([]);
  });

  it('eine Ablehnung kommt wie am Tisch und dazu als error an Swift', async () => {
    const { toast } = await import('../../src/ui/feedback');
    const st = await lobby(true);
    br.frame.send({ t: 'act', a: { type: 'game', game: 'durak' } });
    await vi.waitFor(() => expect(errors()).toHaveLength(1));
    const text = 'Dieser offene Tisch bleibt bei Schnautz.';
    expect(errors()).toEqual([{ e: 'error', op: 'act', code: 'open.game', text }]);
    expect(toast).toHaveBeenCalledWith(text);
    expect(st.game).toBe('schnautz');
  });

  it('Ablehnungen von Zügen am Tisch bleiben am Tisch', async () => {
    const { showReject } = await import('../../src/ui/feedback');
    await lobby(true);
    showReject({ e: 'open.game', a: { g: 'schnautz' } }, 'game');
    await flush();
    await new Promise((r) => setTimeout(r, 50));
    expect(errors()).toEqual([]);
  });
});

describe('Einstellungen und Sprache (W15, W17)', () => {
  it('schaltet nur, was sich ändert', async () => {
    const { prefs } = await import('../../src/ui/prefs');
    br.frame.send({ t: 'prefs', sound: true, soundboard: false, haptic: false, look: 'dark' });
    expect(toggleSound).not.toHaveBeenCalled();
    expect(toggleSb).toHaveBeenCalledTimes(1);
    expect(prefs().haptic).toBe(false);
    expect(setLook).toHaveBeenCalledWith('dark');
    br.frame.send({ t: 'prefs', sound: false, look: 'sticker' });
    expect(toggleSound).toHaveBeenCalledTimes(1);
    expect(setLook).toHaveBeenCalledTimes(1);
  });

  it('Musik einschalten fängt den Ton neu an, ausschalten oder dasselbe nochmal nicht (N1)', () => {
    const zahl = (c: object): number => {
      restartAudio.mockClear();
      br.frame.send({ t: 'prefs', ...c } as Parameters<typeof br.frame.send>[0]);
      return restartAudio.mock.calls.length;
    };
    expect(zahl({ music: false, musicTable: false })).toBe(0);
    expect(zahl({ music: true })).toBe(1);
    expect(zahl({ music: true, musicTable: true })).toBe(1);
    expect(zahl({ music: true, musicTable: true })).toBe(0);
  });

  it('merkt die Sprache', () => {
    br.frame.send({ t: 'lang', lang: 'en' });
    expect(LS.get('lang', '')).toBe('en');
  });
});

describe('Befehle prüfen', () => {
  it('lässt kaputte Befehle liegen', () => {
    for (const c of [
      null,
      'host',
      { t: 'nope' },
      { t: 'host' },
      { t: 'join', code: 5, name: 'Tina' },
      { t: 'answer' },
      { t: 'report', code: 'ABCDE', name: 'X', grund: 'doof' },
      { t: 'block', dh: 'nicht hex' },
      { t: 'prefs', look: 'neon' },
      { t: 'lang', lang: '<script>' },
      { t: 'act' },
      { t: 'act', a: { type: 5 } },
      { t: 'act', a: 'game' },
    ])
      br.frame.send(c as never);
    expect(posted).toEqual([]);
    expect(startHost).not.toHaveBeenCalled();
  });

  it('lässt ungültige Felder weg und begrenzt den Countdown', () => {
    expect(br.asCommand({ t: 'host', name: 'Tina', game: 'poker', open: 'ja', autostart: 99 })).toEqual({
      t: 'host',
      name: 'Tina',
      autostart: 10,
    });
  });
});
