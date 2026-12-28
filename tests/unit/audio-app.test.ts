/*
 * Hänger in der App (14.12.2026, bau): Ein Befehl aus der App ist kein Tipp, der Audio-Kontext läuft dann nicht an.
 * revive schloss ihn nach 300 ms, und close() blockiert in WKWebView den Hauptthread (AudioSession::tryToSetActive
 * wartet auf den GPU-Prozess), bis WebKit den Web-Teil beendet. In der App bleibt der Kontext deshalb offen.
 * Dazu W95: Mit ausgeschaltetem Ton fasst die App die Tonsitzung nicht an, damit fremde Musik weiterläuft.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/samples', () => ({ loadSamples: vi.fn(), startSample: vi.fn() }));
vi.mock('../../src/ui/music', () => ({ sync: vi.fn(), duck: vi.fn() }));

const close = vi.fn(() => Promise.resolve());

class StuckCtx {
  state = 'suspended';
  currentTime = 0;
  onstatechange: (() => void) | null = null;
  destination = {};
  resume = () => Promise.resolve();
  close = close;
  createBuffer = () => ({});
  createBufferSource = () => ({ connect: () => undefined, start: () => undefined, buffer: null });
  createGain = () => ({ connect: () => undefined, gain: { value: 1 }, context: this });
}

describe('Audio-Kontext, der nicht anläuft', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    close.mockClear();
    vi.stubGlobal('window', { AudioContext: StuckCtx });
    vi.stubGlobal('document', { hidden: false, addEventListener: () => undefined });
    vi.stubGlobal('addEventListener', () => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('bleibt in der App offen (kein close)', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    const { unlockAudio } = await import('../../src/ui/sound');
    unlockAudio();
    vi.advanceTimersByTime(400);
    expect(close).not.toHaveBeenCalled();
  });

  it('wird im Browser nach 300 ms geschlossen und beim nächsten Tipp neu angelegt', async () => {
    const { unlockAudio } = await import('../../src/ui/sound');
    unlockAudio();
    vi.advanceTimersByTime(400);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

/* N1 (28.12.2026): WebKit meldet nach einer Unterbrechung manchmal running, die Uhr steht aber (WebKit 263627) */
describe('Kontext läuft angeblich, seine Uhr steht', () => {
  const suspend = vi.fn(() => Promise.resolve());
  const resume = vi.fn(() => Promise.resolve());
  const doc = { hidden: false, addEventListener: () => undefined };
  const made: FrozenCtx[] = [];
  class FrozenCtx extends StuckCtx {
    override state = 'running';
    suspend = suspend;
    override resume = resume;
    constructor() {
      super();
      made.push(this);
    }
  }
  /** Ein Tipp kommt als pointerup, touchend und click an */
  const tap = async (): Promise<void> => {
    const { unlockAudio } = await import('../../src/ui/sound');
    for (let i = 0; i < 3; i++) unlockAudio();
    resume.mockClear();
  };

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    suspend.mockClear();
    close.mockClear();
    doc.hidden = false;
    vi.stubGlobal('window', { AudioContext: FrozenCtx });
    vi.stubGlobal('document', doc);
    vi.stubGlobal('addEventListener', () => undefined);
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('hält ihn in der App je Anstoß einmal an und wirft ihn wieder an', async () => {
    for (const n of [1, 2]) {
      await tap();
      vi.advanceTimersByTime(310);
      expect(suspend).toHaveBeenCalledTimes(n);
      expect(resume).not.toHaveBeenCalled();
      vi.advanceTimersByTime(2000);
      expect(suspend).toHaveBeenCalledTimes(n);
      expect(resume).toHaveBeenCalledTimes(1);
    }
    expect(close).not.toHaveBeenCalled();
  });

  it('lässt ihn in Ruhe, wenn die Uhr läuft', async () => {
    await tap();
    made.at(-1)!.currentTime = 0.2;
    vi.advanceTimersByTime(2000);
    expect(suspend).not.toHaveBeenCalled();
  });

  it('wirft ihn nicht an, wenn die Seite inzwischen verdeckt ist', async () => {
    await tap();
    vi.advanceTimersByTime(310);
    doc.hidden = true;
    vi.advanceTimersByTime(2000);
    expect(suspend).toHaveBeenCalledTimes(1);
    expect(resume).not.toHaveBeenCalled();
  });

  it('ändert im Browser nichts', async () => {
    vi.stubGlobal('Capacitor', undefined);
    await tap();
    vi.advanceTimersByTime(2000);
    expect(suspend).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });
});

/* N1 (28.12.2026): iPhone stumm und wieder laut, der Ton blieb weg, auch „Ton“ aus und an brachte nichts */
describe('Ton oder Musik einschalten fängt in der App neu an', () => {
  const log: string[] = [];
  const doc = { hidden: false, addEventListener: () => undefined };
  const made: Ctx[] = [];
  class Ctx extends StuckCtx {
    override state = 'running';
    suspend = (): Promise<void> => (log.push('suspend'), Promise.resolve());
    override resume = (): Promise<void> => (log.push('resume'), Promise.resolve());
    constructor() {
      super();
      made.push(this);
    }
  }
  let type = '';
  const session = {
    get type() {
      return type;
    },
    set type(x: string) {
      log.push((type = x));
    },
  };

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    type = 'auto';
    doc.hidden = false;
    close.mockClear();
    vi.stubGlobal('window', { AudioContext: Ctx });
    vi.stubGlobal('navigator', { audioSession: session });
    vi.stubGlobal('document', doc);
    vi.stubGlobal('addEventListener', () => undefined);
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Ton läuft seit einer Weile, die Sitzung heißt schon playback */
  const running = async () => {
    const m = await import('../../src/ui/sound');
    m.unlockAudio();
    made.at(-1)!.currentTime = 5;
    vi.advanceTimersByTime(2000);
    log.length = 0;
    return m;
  };

  it('setzt die Sitzung neu und hält den Kontext einmal an, auch wenn seine Uhr läuft', async () => {
    const { restartAudio } = await running();
    restartAudio();
    expect(log).toEqual(['auto', 'suspend']);
    vi.advanceTimersByTime(5000);
    expect(log).toEqual(['auto', 'suspend', 'playback', 'resume']);
    expect(close).not.toHaveBeenCalled();
  });

  it('zweimal kurz hintereinander wirft ihn nur einmal wieder an', async () => {
    const { restartAudio } = await running();
    restartAudio();
    vi.advanceTimersByTime(100);
    restartAudio();
    vi.advanceTimersByTime(5000);
    expect(log.filter((x) => x === 'resume')).toHaveLength(1);
  });

  it('rührt nichts an, solange der Ton aus ist, auch wenn er währenddessen ausgeht (W95)', async () => {
    const { App } = await import('../../src/ui/app');
    const { restartAudio } = await running();
    App.muted = true;
    restartAudio();
    vi.advanceTimersByTime(5000);
    expect(log).toEqual([]);
    App.muted = false;
    restartAudio();
    App.muted = true;
    vi.advanceTimersByTime(5000);
    expect(log).toEqual(['auto', 'suspend']);
    App.muted = false;
  });

  it('ändert im Browser nichts', async () => {
    vi.stubGlobal('Capacitor', undefined);
    const { restartAudio } = await running();
    restartAudio();
    vi.advanceTimersByTime(5000);
    expect(log).toEqual([]);
  });
});

describe('Ton aus lässt fremde Musik laufen (W95)', () => {
  const session = { type: 'auto' };
  const made = vi.fn();
  const resume = vi.fn(() => Promise.resolve());
  /** Hörer an document und window, damit der Test die Seite verdecken und zurückholen kann */
  let on: Record<string, (() => void)[]> = {};
  const doc = {
    hidden: false,
    addEventListener: (k: string, fn: () => void) => void (on[k] ??= []).push(fn),
    querySelector: () => null,
    querySelectorAll: () => [],
    body: { classList: { contains: () => false } },
  };
  const app = (): void => void vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  /** Alles, was die Tonsitzung holt: Art der Sitzung, neuer Kontext, resume */
  const touched = () => ({ type: session.type, made: made.mock.calls.length, resume: resume.mock.calls.length });

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    session.type = 'auto';
    made.mockClear();
    resume.mockClear();
    on = {};
    doc.hidden = false;
    vi.stubGlobal('window', {
      AudioContext: class extends StuckCtx {
        constructor() {
          super();
          made();
        }
        override resume = resume;
      },
    });
    vi.stubGlobal('navigator', { audioSession: session });
    vi.stubGlobal('document', doc);
    vi.stubGlobal('addEventListener', (k: string, fn: () => void) => void (on[k] ??= []).push(fn));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('App: unlockAudio rührt die Sitzung nicht an, toggleSound holt es beim Einschalten nach', async () => {
    app();
    // Bögen und Knöpfe zeichnet toggleSound mit, hier zählt nur der Ton
    vi.doMock('../../src/ui/render/emotes', async (orig) => ({ ...(await orig<object>()), renderEmotes: vi.fn() }));
    vi.doMock('../../src/ui/dom', async (orig) => ({ ...(await orig<object>()), $: () => ({ hidden: true }) }));
    const { App } = await import('../../src/ui/app');
    const { unlockAudio } = await import('../../src/ui/sound');
    const { toggleSound } = await import('../../src/ui/events');
    App.muted = true;
    unlockAudio();
    expect(touched()).toEqual({ type: 'auto', made: 0, resume: 0 });
    toggleSound();
    expect(App.muted).toBe(false);
    expect(touched()).toEqual({ type: 'playback', made: 1, resume: 1 });
    vi.doUnmock('../../src/ui/render/emotes');
    vi.doUnmock('../../src/ui/dom');
  });

  it('App: Ton erst später aus, dann bleibt der Kontext nach dem Zurückkommen liegen', async () => {
    app();
    const { App } = await import('../../src/ui/app');
    const { unlockAudio } = await import('../../src/ui/sound');
    App.muted = false;
    unlockAudio();
    expect(resume).toHaveBeenCalledTimes(1);
    App.muted = true;
    const back = (): void => [...on.visibilitychange, ...on.focus].forEach((fn) => fn());
    back();
    expect(resume).toHaveBeenCalledTimes(1);
    App.muted = false;
    back();
    expect(resume).toHaveBeenCalledTimes(3);
  });

  it('Browser: auch mit ausgeschaltetem Ton wie bisher', async () => {
    const { App } = await import('../../src/ui/app');
    const { unlockAudio } = await import('../../src/ui/sound');
    App.muted = true;
    unlockAudio();
    expect(touched()).toEqual({ type: 'playback', made: 1, resume: 1 });
    App.muted = false;
  });
});
