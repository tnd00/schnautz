/*
 * Klingelstreich als Szene für die App (src/native/tisch/glocke.ts) samt dem Weg eines Klingelns vom Gerät bis zum Urteil
 * beim Gastgeber (src/net/glocke.ts). Mit TISCH_OUT=<ordner> legt er Beispielszenen ab.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abortRanking } from '../../src/game/abort';
import { act } from '../../src/game/actions';
import { GL_ALL, glFive } from '../../src/game/glocke';
import type { GlState } from '../../src/game/glocke-typen';
import { GL_FLIP_MS, GL_READ_MS, GL_WAIT_MS } from '../../src/game/glocke-zeit';
import { addPlayer, newState } from '../../src/game/state';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { TischT } from '../../src/native/bridge';
import type { J } from '../../src/native/tisch/base';
import { glocke } from '../../src/native/tisch/glocke';
import { GL_FLY_MS, glClock, glSeen } from '../../src/net/glocke';
import { G } from '../../src/net/guest';
import { newRateBook } from '../../src/net/rate';
import { App } from '../../src/ui/app';
import { glTap } from '../../src/ui/glocke/input';
import { GL, glLook, glReset, nearFive } from '../../src/ui/glocke/logic';
import { glSays } from '../../src/ui/glocke/say';
import { openHTML } from '../../src/ui/glocke/table';
import './helpers';

const host = vi.hoisted(() => ({
  H: { st: null as unknown, live: true, memoUntil: 0, rate: {} as unknown, gl: null as unknown },
  commit: vi.fn(),
  no: vi.fn(),
  emit: vi.fn(),
}));
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<object>()),
  noteTap: () => undefined,
  showReject: host.no,
  emit: host.emit,
}));
vi.mock('../../src/net/host', () => ({ H: host.H, hostCommit: host.commit }));
vi.mock('../../src/net/dispatch', () => ({ doAct: vi.fn() }));
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<object>()),
  unlockAudio: () => undefined,
  sfx: () => () => undefined,
}));

type Gl = { sync(st: State): void; msg(id: string, m: object): void; hot(): boolean };
const net = (): Gl => host.H.gl as Gl;
const OUT = process.env.TISCH_OUT;
const NAMES = ['Mia', 'Kofi', 'Ida', 'Tom', 'Lena', 'Ben', 'Aylin', 'Jo'];
const T0 = 1_798_390_000_000;

let st: State;
const gl = (): GlState => st.gl!;
const arten = (): string[] => st.log.map((e) => e.k).filter((k) => k.startsWith('gl'));

/** Tisch mit `n` Menschen, `h` ist Gastgeber */
function tisch(n: number): void {
  st = newState('h', NAMES[0]);
  const rng = (): number => 0;
  act(st, 'h', { type: 'game', game: 'glocke' }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: 8, turnSecs: 0 } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, NAMES[i]);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  st.players.forEach((p) => (p.online = true));
  host.H.st = st;
  Object.assign(App, { me: 'h', role: 'host', code: 'TEST1', zerHide: '', busy: false });
  zeig();
}

/** Wie hostCommit: Rennen abgleichen, eigene Ansicht zeigen */
function zeig(): void {
  net().sync(st);
  App.view = JSON.parse(JSON.stringify(viewFor(st, App.me))) as View;
  glLook(App.view);
}

/** Offene Karten festlegen, der Rest bleibt verdeckt verteilt. `neu` dreht sich gerade um */
function leg(o: Record<string, string[]>, neu?: string): void {
  const S = gl();
  const alle = Object.values(o).flat();
  const rest = GL_ALL.length - alle.length;
  S.ids.forEach((id, i) => {
    S.P[id].o = [...(o[id] ?? [])];
    S.P[id].n = Math.floor(rest / S.ids.length) + (i < rest % S.ids.length ? 1 : 0);
  });
  S.t++;
  delete S.was;
  if (glFive(S)) S.five ??= S.t;
  else if (S.five) {
    S.was = S.five;
    delete S.five;
  }
  if (neu) {
    st.log.push({ k: 'glcard', p: neu, c: S.P[neu].o.at(-1)!, t: S.t, n: ++st.n } as never);
    S.turn = S.ids[(S.ids.indexOf(neu) + 1) % S.ids.length];
    st.turn = st.players.findIndex((p) => p.id === S.turn);
  }
  zeig();
}

function bild(ich = App.me, name = ''): J & { klingel: J; plaetze: (J & { id: string; zonen: J[] })[] } {
  const v = JSON.parse(JSON.stringify(viewFor(st, ich))) as View;
  const { me, view } = App;
  Object.assign(App, { me: ich, view: v });
  const s = JSON.parse(JSON.stringify(glocke.build(v).szene)) as J;
  Object.assign(App, { me, view });
  if (OUT && name) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(
      join(OUT, `glocke-${name}.json`),
      JSON.stringify({ e: 'szene', szene: { v: 1, seq: 1, ...s } }, null, 2),
    );
  }
  return s as never;
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  glReset();
  Object.assign(host.H, { st: null, live: true, memoUntil: 0, rate: newRateBook() });
  host.commit.mockReset();
  host.no.mockReset();
  host.commit.mockImplementation(() => zeig());
});
afterEach(() => {
  // Rennen und Pläne des Tisches vergessen
  if (host.H.st) net().sync({ ...(host.H.st as State), game: 'pasch' });
  vi.useRealTimers();
  Object.assign(App, { me: '', role: null, view: null });
});

describe('Szene', () => {
  const FUENF = { h: ['a21'], p1: ['b31', 'a31'], p2: ['c41'], p3: ['d11'] };

  it('verrät die neue Karte erst, wenn sie liegt, und die Fünf nur der App', () => {
    tisch(4);
    leg({ h: ['a21'], p1: ['b31'], p2: ['c41'], p3: ['d11'] }, 'p3');
    const vor = bild('h', '1-karte-dreht-sich');
    expect(vor.klingel).toMatchObject({ neu: 'gl:d11', aufUm: T0 + GL_FLIP_MS, still: false, offen: true, haufen: 0 });
    leg(FUENF, 'p1');
    const s = bild('h', '2-fuenf-liegt');
    const zone = s.plaetze.find((p) => p.id === 'p1')!.zonen[0];
    expect(s.klingel).toMatchObject({ neu: 'gl:a31', still: true, sag: 'drei Pizzen' });
    expect(zone).toMatchObject({ id: 'offen:p1', anzahl: 2 });
    expect((zone.teile as J[]).map((t) => t.bild)).toEqual(['b3', 'a3']);
    const ohne = JSON.stringify({ ...s, klingel: undefined });
    expect(ohne).not.toContain('Pizzen“');
    expect(zone.sag as string).toContain('drei Pakete');
    expect(JSON.stringify(s.status)).not.toMatch(/fünf|Fünf liegt/);
    GL.open = true;
    expect(bild().plaetze.find((p) => p.id === 'p1')!.zonen[0].sag as string).toContain('drei Pizzen');
  });

  it('nennt Urteil, Haufen in der Mitte und den eigenen Stapel mit Tipp', () => {
    tisch(4);
    leg(FUENF, 'p1');
    vi.advanceTimersByTime(GL_FLIP_MS + 700);
    act(st, 'h', { type: 'gljudge', v: { win: 'p2', ms: 684, lead: 120 } }, undefined, true);
    zeig();
    const s = bild('h', '3-geholt');
    expect(s.klingel).toMatchObject({ urteil: { art: 'geholt', ids: ['p2'], karten: 5, ms: 684 }, still: false });
    expect(s.klingel).not.toHaveProperty('neu');
    leg(FUENF, 'p1');
    act(st, 'h', { type: 'gljudge', v: { tie: ['h', 'p3'], ms: 702 } }, undefined, true);
    zeig();
    expect(bild('h', '5-gleichzeitig').klingel).toMatchObject({
      haufen: 5,
      urteil: { art: 'gleich', ids: ['h', 'p3'], karten: 5 },
    });
    leg({ h: ['a21'], p1: ['b31'], p2: ['c41'], p3: ['d11'] }, 'p3');
    act(st, 'p1', { type: 'glhit', bild: gl().t });
    zeig();
    const f = bild('h', '4-falsch');
    expect(f.klingel).toMatchObject({
      neu: 'gl:d11',
      urteil: { art: 'falsch', ids: ['p1'], an: ['p2', 'p3', 'h'], karten: 3 },
    });
    vi.advanceTimersByTime(GL_FLY_MS + 50);
    const deck = bild().plaetze[0].zonen[1];
    expect(deck).toMatchObject({ id: 'deck:h', verdeckt: true, tap: { ok: true } });
  });

  it('acht Leute, jemand ist raus', () => {
    tisch(8);
    leg({ h: ['a21'], p1: ['b31'], p2: ['c41'], p3: ['d11'], p4: ['a12'], p5: ['b12'], p7: ['c12'] }, 'p7');
    Object.assign(gl().P.p6, { n: 0, o: [], out: 1 });
    zeig();
    const s = bild('p6', '6-acht-einer-raus');
    expect(s.klingel).toMatchObject({ offen: false });
    expect(s.klingel.grund).toBeTruthy();
    expect(s.plaetze[0].zonen).toEqual([]);
  });
});

describe('Zweite Partie am selben Tisch (Fehlerbericht vom 29.12.2026)', () => {
  /** In der ersten Partie dreht p1 bei Bild 2 und 3 um. Danach zählt die zweite wieder ab 1, der Verlauf bleibt stehen */
  function zweite(): void {
    tisch(2);
    leg({ h: [], p1: ['b31'] }, 'p1');
    leg({ h: [], p1: ['b31', 'c41'] }, 'p1');
    st.phase = 'lobby';
    zeig();
    expect(act(st, 'h', { type: 'start' }, () => 0)).toBeNull();
    zeig();
    expect(gl().t).toBe(1);
    expect(st.log.filter((e) => e.k === 'glcard')).toHaveLength(2);
  }

  it('es dreht sich die Karte dieser Partie um, nicht die gleich nummerierte der vorigen', () => {
    zweite();
    leg({ h: ['a21'], p1: [] }, 'h');
    expect(gl().t).toBe(2);
    expect(GL.neu).toEqual({ p: 'h', c: 'a21' });
    expect(openHTML(App.view!, 'h')).toContain('class="glc zu"');
    expect(bild().klingel).toMatchObject({ neu: 'gl:a21' });
  });

  it('die erste Karte der zweiten Partie: Der Haufen der anderen Person ist leer, der Tisch zeichnet trotzdem', () => {
    zweite();
    leg({ h: ['a21'], p1: [] }, 'h');
    expect(() => bild()).not.toThrow();
    expect(openHTML(App.view!, 'p1')).not.toContain('data-say');
  });

  it('nach einem Urteil liegt nichts offen: Der Tisch zeichnet, nichts dreht sich um, der leere Tisch gilt sofort', () => {
    zweite();
    leg({ h: ['a21'], p1: ['a31'] }, 'h');
    vi.advanceTimersByTime(GL_FLIP_MS + 700);
    act(st, 'h', { type: 'gljudge', v: { win: 'h', ms: 684 } }, undefined, true);
    zeig();
    expect(gl().t).toBe(3);
    // Die Szene der App baut das Web-HTML des Platzes mit. Brach das ab, blieb die App bis zum nächsten Tisch am Web-Tisch
    expect(() => bild()).not.toThrow();
    expect(openHTML(App.view!, 'p1')).not.toContain('data-say');
    expect(GL.neu).toBeNull();
    expect(gl().at).toBe(Date.now());
    expect(bild().klingel).not.toHaveProperty('neu');
  });
});

describe('Klingeln über das Netz', () => {
  const start = (): void => {
    tisch(3);
    leg({ h: ['a21'], p1: ['a31'], p2: ['c41'] }, 'p1');
  };
  /** Gerät `h` misst wie die App, die anderen melden fertige Abstände */
  const zeit = (t: TischT, um: number, mehr: object = {}): void =>
    glocke.zeit!(App.view!, { t, um, bild: gl().t, ...mehr });

  it('wer gerade beigetreten ist und die Uhr des Gastgebers nicht kennt, sieht die Karte nicht vor allen anderen', () => {
    tisch(3);
    const da = Date.now();
    App.role = 'guest';
    // Beide Male steht im Stand, wann die Karte beim Gastgeber aufgedeckt ist, 7 s nach der eigenen Uhr
    const kommt = (): number => {
      const S = gl();
      S.t++;
      S.at = da + 7000 + 250;
      st.log.push({ k: 'glcard', p: 'p1', c: 'a11', t: S.t, n: ++st.n } as never);
      glLook((App.view = JSON.parse(JSON.stringify(viewFor(st, 'h'))) as View));
      return GL.at - da;
    };
    G.pings = [];
    expect(kommt()).toBe(GL_FLIP_MS);
    G.pings = [{ sent: da - 40, host: da + 7000 - 20, back: da }];
    expect(kommt()).toBe(250);
    G.pings = [];
  });

  it('die kürzere Zeit gewinnt, auch wenn sie später ankommt', () => {
    start();
    const b = gl().t;
    zeit('gesehen', T0 + GL_FLIP_MS);
    vi.advanceTimersByTime(GL_FLIP_MS + 900);
    zeit('klingeln', T0 + GL_FLIP_MS + 900);
    expect(net().hot()).toBe(true);
    // Wer noch schneller gewesen sein kann, hält das Urteil auf, umdrehen geht solange nicht
    expect(arten()).not.toContain('glwin');
    expect(act(st, st.gl!.turn, { type: 'glflip' })).toMatchObject({ e: 'gl.stale' });
    net().msg('p1', { b, ms: 1200, s: 1 });
    expect(arten()).not.toContain('glwin');
    net().msg('p2', { b, ms: 640 });
    expect(st.log.find((e) => e.k === 'glwin')).toMatchObject({ p: 'p2', ms: 640, lead: 260 });
    expect(net().hot()).toBe(false);
  });

  // Fällt die App auf den Web-Tisch zurück, stehen die Bilder in ihrer Uhr, getippt wird in der des Browsers
  it('Rückfall auf den Web-Tisch: Der Schlag auf die Fünf, die schon dalag, zählt mit der ganzen Zeit', () => {
    vi.stubGlobal('document', { querySelector: () => null });
    start();
    vi.advanceTimersByTime(GL_FLIP_MS);
    zeit('gesehen', Date.now());
    vi.advanceTimersByTime(300);
    zeit('still', Date.now());
    vi.advanceTimersByTime(600);
    expect(glTap('glring')).toBe(true);
    expect(host.no).not.toHaveBeenCalled();
    for (const id of ['p1', 'p2']) net().msg(id, { b: gl().t, ms: 1200 });
    expect(st.log.find((e) => e.k === 'glwin')).toMatchObject({ p: 'h', ms: 900 });
    vi.unstubAllGlobals();
  });

  it('und umgekehrt: Zeichnet wieder die App, zählt ein Bild vom Web-Tisch mit der ganzen Zeit', () => {
    start();
    vi.advanceTimersByTime(GL_FLIP_MS);
    glClock(false);
    glSeen(gl(), performance.now());
    vi.advanceTimersByTime(300);
    zeit('still', Date.now());
    vi.advanceTimersByTime(600);
    zeit('klingeln', Date.now());
    for (const id of ['p1', 'p2']) net().msg(id, { b: gl().t, ms: 1200 });
    expect(st.log.find((e) => e.k === 'glwin')).toMatchObject({ p: 'h', ms: 900 });
  });

  it('ein stummes Gerät hält das Urteil nur bis zur Frist auf', () => {
    start();
    const b = gl().t;
    vi.advanceTimersByTime(GL_FLIP_MS + 700);
    net().msg('p1', { b, ms: 700 });
    vi.advanceTimersByTime(GL_WAIT_MS - 10);
    expect(arten()).not.toContain('glwin');
    vi.advanceTimersByTime(20);
    expect(st.log.find((e) => e.k === 'glwin')).toMatchObject({ p: 'p1', ms: 700 });
  });

  it('falsch geklingelt kostet eine Karte je Person, ein zweites Mal nichts mehr', () => {
    tisch(3);
    leg({ h: ['a21'], p1: ['a11'], p2: ['c41'] }, 'p1');
    const n = gl().P.p1.n;
    vi.advanceTimersByTime(GL_FLIP_MS + 500);
    net().msg('p1', { b: gl().t, ms: 500 });
    net().msg('p1', { b: gl().t, ms: 620 });
    expect(gl().P.p1.n).toBe(n - 2);
    expect(arten().filter((k) => k === 'glfalse')).toHaveLength(1);
  });

  it('nimmt Unsinn aus dem Netz nicht an', () => {
    start();
    const vor = JSON.stringify(st);
    for (const m of [
      {},
      { b: 'x', ms: 1 },
      { b: gl().t, ms: -5 },
      { b: gl().t, ms: NaN },
      { b: 1.5, ms: 3 },
      { b: 1e9 },
    ])
      net().msg('p1', m);
    net().msg('fremd', { b: gl().t, ms: 400 });
    expect(JSON.stringify(st)).toBe(vor);
    expect(net().hot()).toBe(false);
  });

  it('dreht erst um, wenn die Karten nach dem Urteil liegen', () => {
    start();
    vi.advanceTimersByTime(GL_FLIP_MS + 700);
    const b = gl().t;
    for (const id of ['h', 'p2']) net().msg(id, { b, ms: 2000, s: 1 });
    net().msg('p1', { b, ms: 700 });
    expect(gl().turn).toBe('p1');
    expect(act(st, 'p1', { type: 'glflip' })).toMatchObject({ e: 'gl.stale' });
    vi.advanceTimersByTime(GL_FLY_MS + 10);
    expect(act(st, 'p1', { type: 'glflip' })).toBeNull();
  });

  describe('jeder Schlag bekommt eine Antwort (User, 28.12.2026)', () => {
    const antwort = (): unknown => host.no.mock.calls.at(-1)?.[0];

    it('bevor eine Karte offen liegt: zu früh, und es kostet nichts', () => {
      tisch(3);
      const vor = JSON.stringify(gl());
      zeit('gesehen', T0);
      vi.advanceTimersByTime(300);
      zeit('klingeln', T0 + 300);
      expect(antwort()).toEqual({ e: 'gl.none' });
      expect(JSON.stringify(gl())).toBe(vor);
    });

    it('jemand war schneller: zu spät, mit Name und Abstand, ohne Strafe', () => {
      start();
      const b = gl().t;
      zeit('gesehen', T0 + GL_FLIP_MS);
      vi.advanceTimersByTime(GL_FLIP_MS + 700);
      net().msg('p2', { b, ms: 3000, s: 1 });
      zeit('still', T0 + GL_FLIP_MS + 700);
      net().msg('p1', { b, ms: 640 });
      expect(arten()).toContain('glwin');
      const vor = gl().P.h.n;
      vi.advanceTimersByTime(180);
      zeit('klingeln', T0 + GL_FLIP_MS + 880);
      expect(antwort()).toEqual({ e: 'gl.late', a: { p: 'p1', n: 240 } });
      expect(gl().P.h.n).toBe(vor);
      expect(arten()).not.toContain('glfalse');
    });

    it('ein zweites Mal beim selben Bild: schon geklingelt', () => {
      start();
      zeit('gesehen', T0 + GL_FLIP_MS);
      vi.advanceTimersByTime(GL_FLIP_MS + 600);
      zeit('klingeln', T0 + GL_FLIP_MS + 600);
      expect(host.no).not.toHaveBeenCalled();
      zeit('klingeln', T0 + GL_FLIP_MS + 650);
      expect(antwort()).toEqual({ e: 'gl.again' });
    });

    const satz = (): string => {
      const e = st.log.filter((x) => x.k === 'glwin' || x.k === 'glfalse').at(-1)!;
      glSays({ v: App.view!, prev: App.view!, me: 'h', fresh: [e] } as never, e);
      const m = host.emit.mock.lastCall![1];
      return m.pid === 'h' ? m.mine : m.text;
    };

    it('daneben: Die Meldung sagt, was dalag', () => {
      tisch(3);
      leg({ h: ['a21'], p1: ['a21'], p2: ['c11'] }, 'p1');
      zeit('gesehen', T0 + GL_FLIP_MS);
      vi.advanceTimersByTime(GL_FLIP_MS + 600);
      // Das setzt sonst der Zeitgeber in fx.ts
      GL.open = true;
      zeit('klingeln', T0 + GL_FLIP_MS + 600);
      expect(satz()).toBe('klingelst bei vier Pizzen, nötig sind fünf');
      expect([nearFive({ a: 3, b: 6 }), nearFive({ a: 2 }), nearFive({})]).toEqual(['6 Paketen', 'zwei Pizzen', '']);
    });

    it('nach „bei“ stimmt der Fall bei jedem Motiv, auch bei einem und ab zehn', () => {
      const alle = Object.fromEntries(
        ['a', 'b', 'c', 'd'].map((s) => [s, [1, 2, 4, 12].map((n) => nearFive({ [s]: n }))]),
      );
      expect(alle).toEqual({
        a: ['einer Pizza', 'zwei Pizzen', 'vier Pizzen', '12 Pizzen'],
        b: ['einem Paket', 'zwei Paketen', 'vier Paketen', '12 Paketen'],
        c: ['einer Katze', 'zwei Katzen', 'vier Katzen', '12 Katzen'],
        d: ['einem Stiefel', 'zwei Stiefeln', 'vier Stiefeln', '12 Stiefeln'],
      });
    });

    it('knapp verloren: Die Meldung sagt, um wie viel', () => {
      start();
      zeit('gesehen', T0 + GL_FLIP_MS);
      vi.advanceTimersByTime(GL_FLIP_MS + 900);
      net().msg('p2', { b: gl().t, ms: 3000, s: 1 });
      zeit('klingeln', T0 + GL_FLIP_MS + 900);
      net().msg('p1', { b: gl().t, ms: 640 });
      expect(satz()).toMatch(/^war 0,26\ss schneller und holt /);
    });

    it('die nächste Karte liegt schon, der Schlag galt noch dem leeren Tisch: keine Strafe', () => {
      start();
      const b = gl().t;
      zeit('gesehen', T0 + GL_FLIP_MS);
      vi.advanceTimersByTime(GL_FLIP_MS + 700);
      for (const id of ['h', 'p2']) net().msg(id, { b, ms: 2000, s: 1 });
      net().msg('p1', { b, ms: 640 });
      zeit('gesehen', Date.now());
      vi.advanceTimersByTime(GL_FLY_MS + 10);
      leg({ p1: ['a11'] }, 'p1');
      vi.advanceTimersByTime(100);
      glocke.zeit!(App.view!, { t: 'klingeln', um: Date.now() });
      expect(arten()).not.toContain('glfalse');
      expect(antwort()).toMatchObject({ e: 'gl.late', a: { p: 'p1' } });
    });
  });

  describe('vorgelesene Karten', () => {
    it('vor dem Satzende geklingelt gilt der neuen Karte und nie unter der Untergrenze', () => {
      start();
      zeit('gesehen', T0 + GL_FLIP_MS, { vorgelesen: true });
      vi.advanceTimersByTime(GL_FLIP_MS + 120);
      for (const id of ['p1', 'p2']) net().msg(id, { b: gl().t, ms: 3000, s: 1 });
      zeit('klingeln', T0 + GL_FLIP_MS + 120);
      expect(st.log.find((e) => e.k === 'glwin')).toMatchObject({ p: 'h', ms: GL_READ_MS });
      expect(arten()).not.toContain('glfalse');
    });

    it('nach dem Satzende zählt die Zeit ab dort', () => {
      start();
      zeit('gesehen', T0 + GL_FLIP_MS, { vorgelesen: true });
      vi.advanceTimersByTime(GL_FLIP_MS + 1100);
      zeit('gelesen', T0 + GL_FLIP_MS + 1100);
      vi.advanceTimersByTime(1300);
      for (const id of ['p1', 'p2']) net().msg(id, { b: gl().t, ms: 3000, s: 1 });
      zeit('klingeln', T0 + GL_FLIP_MS + 2400);
      expect(st.log.find((e) => e.k === 'glwin')).toMatchObject({ p: 'h', ms: 1300 });
    });
  });
});

describe('Um Coins', () => {
  it('Abbruch: Wer mehr Karten hat, liegt vorn, wer raus ist, hinten, der Gastgeber wird Letzter', () => {
    tisch(4);
    leg({ h: ['a21'], p1: ['b31'], p2: ['c41'], p3: ['d11'] });
    gl().P.p1.n = 5;
    gl().P.p2.n = 20;
    Object.assign(gl().P.p3, { n: 0, o: [], out: 1 });
    st.rules = { ...st.rules, open: true, stake: 100 };
    expect(abortRanking(st, 'h').map(([id, place]) => [id, place])).toEqual([
      ['p2', 1],
      ['p1', 2],
      ['p3', 3],
      ['h', 4],
    ]);
  });
});

describe('KI', () => {
  it('spielt allein eine ganze Partie bis zum Ende', () => {
    tisch(1 + 3);
    for (const p of st.players) p.bot = true;
    zeig();
    let n = 0;
    while (st.phase === 'play' && n++ < 5000) {
      vi.advanceTimersByTime(1500);
      if (st.phase === 'play' && !act(st, gl().turn, { type: 'glflip' })) zeig();
    }
    expect(st.phase).toBe('over');
    expect(arten()).toContain('glwin');
    expect(arten().at(-1)).toBe('glend');
  });
});
