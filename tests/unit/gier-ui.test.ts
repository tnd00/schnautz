/*
 * Gier am Web-Tisch ohne Browser: Ziehregeln, Meldungen, Tipps und der Ablauf, der eine doppelte Karte erst liegen lässt
 * (src/ui/gier). Die Szene für die App prüft tisch-gier-wache.test.ts.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DropKey } from '../../src/game/drop';
import { GI_SHOW } from '../../src/game/constants';
import { giShowMs } from '../../src/game/clock';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import type { Msg } from '../../src/ui/feedback';
import { uiOf } from '../../src/ui/game-ui';
import { giAuto } from '../../src/ui/gier/input';
import { GI, giReset } from '../../src/ui/gier/logic';
import { giStatus } from '../../src/ui/gier/status';
import { giBar, giBtns, giCenter, giMe, giSeat } from '../../src/ui/gier/table';
import type { Cue } from '../../src/ui/levels';
import { dropCandidates, dropHostProblems, dropSecretProblems, dropSetProblems, dropStates } from './helpers';
import { dropOf, dropsFor } from '../../src/game/drop';
import { gi, gib, nimm, stopp, tisch } from './gier-tisch';
import { RUHIG } from './tisch-pasch-hilfe';

const net = vi.hoisted(() => ({ doAct: vi.fn(), emit: vi.fn(), render: vi.fn(), reject: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: net.doAct }));
vi.mock('../../src/ui/render/index', () => ({ render: net.render }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<object>()),
  unlockAudio: () => undefined,
  sfx: () => () => undefined,
  sfxCalm: () => undefined,
}));
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<object>()),
  emit: net.emit,
  noteTap: () => undefined,
  showReject: net.reject,
}));

beforeEach(() => {
  vi.stubGlobal('document', { ...RUHIG, hidden: false });
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  giReset();
  Object.values(net).forEach((f) => f.mockReset());
  Object.assign(App, { busy: false, zerHide: '' });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Object.assign(App, { me: '', role: null, view: null });
});

const seh = (st: State, ich = 'h'): View => {
  const v = viewFor(JSON.parse(JSON.stringify(st)) as State, ich);
  Object.assign(App, { me: ich, role: ich === 'h' ? 'host' : 'guest', view: v });
  return v;
};
/** Meldungen zu allem, was seit `prev` geschah */
function meldet(prev: View, v: View): { cue: Cue; m: Msg }[] {
  net.emit.mockClear();
  const fresh = v.log.filter((e) => e.n > prev.n);
  for (const e of fresh) uiOf('gier')!.effect({ prev, v, fresh, me: App.me, seqd: false }, e);
  return net.emit.mock.calls.map(([cue, m]) => ({ cue: cue as Cue, m: m as Msg }));
}

describe('Ziehen', () => {
  const srcs = (['deck', 'card'] as const).map((from) => ({ g: 'gier' as const, from }));

  it('hält in ganzen Partien die gemeinsamen Regeln, und Stapel wie Sonderkarte finden Ziele', () => {
    const cases = [1, 2, 3].flatMap((seed) =>
      dropStates('gier', seed, { players: 2 + seed, every: 1, max: 200, rules: { seats: 8 } }).map(({ st, me }) => ({
        st,
        me,
        srcs,
      })),
    );
    expect([...dropSetProblems(cases), ...dropHostProblems(cases), ...dropSecretProblems(cases)]).toEqual([]);
    const ziele = cases.flatMap(({ st, me }) => srcs.flatMap((s) => dropsFor(viewFor(st, me), me, s).map((d) => d.z)));
    expect(ziele).toEqual(expect.arrayContaining(['hand', 'seat']));
  });

  it('auf jemanden, der nicht mehr drin ist, nennt es den Grund', () => {
    const st = tisch(3, 'z5 z6 z7');
    nimm(st, 'z1');
    stopp(st);
    nimm(st, 'heim');
    const v = seh(st, 'p2');
    const auf = (dst: DropKey) => dropOf(v, 'p2', { g: 'gier', from: 'card' }, dst);
    expect(auf({ z: 'seat', id: 'h' })).toMatchObject({
      ok: true,
      a: { type: 'gipick', to: 'h' },
      say: { k: 'gi.give' },
    });
    expect(auf({ z: 'seat', id: 'p1' })).toMatchObject({ ok: false, r: { e: 'gi.notIn' } });
    expect(auf({ z: 'hand', i: 0 })).toMatchObject({ ok: false, r: { e: 'any.noDrop' } });
    expect(dropCandidates(v)).toContainEqual({ z: 'seat', id: 'p1' });
  });
});

describe('Meldungen', () => {
  it('futsch: bei mir groß mit Spruch, bei anderen mit ihrem Namen, immer mit der richtigen Zahl', () => {
    const st = tisch(3, 'z5 z6 z7');
    let prev = seh(st);
    nimm(st, 'z5');
    let m = meldet(prev, seh(st));
    expect(m).toHaveLength(1);
    expect(m[0].cue.level).toBe('big');
    expect(m[0].m).toMatchObject({ text: 'Die 5 doppelt, du bist futsch.', me: true });
    expect(m[0].m.taunt).toBeTruthy();
    prev = seh(st);
    nimm(st, 'z6');
    m = meldet(prev, seh(st));
    expect(m[0].m.text).toBe('Die 6 doppelt, P1 ist futsch.');
    expect(m[0].m.me).toBeUndefined();
  });

  it('Sonderkarten nennen, wen es trifft, auch mich selbst', () => {
    const st = tisch(3, 'z5 z6 z7');
    nimm(st, 'heim');
    let prev = seh(st, 'p1');
    gib(st, 'p1');
    let m = meldet(prev, seh(st, 'p1'));
    // P1 war in der Runde noch nicht dran, das sagt die Meldung
    expect(m.map((x) => x.m.text)).toEqual(['Mia schickt dich heim, bevor du dran warst. Frechheit!']);
    expect(m[0].m.to).toBe('p1');
    nimm(st, 'drei');
    prev = seh(st, 'p1');
    gib(st, 'p2');
    m = meldet(prev, seh(st, 'p1'));
    expect(m.map((x) => x.m.text)).toEqual(['P2 nimmt sich selbst Nachschlag.']);
  });

  it('kein Satz bleibt mit einem Platzhalter stehen, in keiner Lage ganzer Partien', () => {
    let gesagt = 0;
    for (const seed of [1, 2, 3, 4]) {
      const all = dropStates('gier', seed, { players: 2 + seed, every: 1, max: 400, rules: { seats: 8 } });
      for (let i = 0; i + 1 < all.length; i++) {
        if (all[i].me !== all[i + 1].me && all[i].st.n === all[i + 1].st.n) continue;
        const prev = seh(all[i].st);
        for (const { m } of meldet(prev, seh(all[i + 1].st))) {
          gesagt++;
          for (const x of Object.values(m)) expect(String(x)).not.toMatch(/[{}]|undefined|NaN|\bnull\b(?! Punkte)/);
        }
      }
    }
    expect(gesagt).toBeGreaterThan(50);
  });
});

describe('Ablauf mit der doppelten Karte (GameUI.show)', () => {
  it('erst liegt sie nur da, danach steht futsch am Platz, und so lange wartet auch der Gastgeber', () => {
    vi.useFakeTimers();
    const st = tisch(3, 'z5 z6 z7');
    const prev = seh(st);
    nimm(st, 'z5');
    const v = seh(st);
    const fresh = v.log.filter((e) => e.n > prev.n);
    const ab = uiOf('gier')!.show!(prev, v, fresh)!;
    expect(ab.ms).toBe(GI_SHOW.hold);
    expect(giShowMs(fresh)).toBeGreaterThanOrEqual(ab.ms);
    ab.start();
    const me = giMe(v) as unknown as { rows: string; st: string[] };
    expect(me.rows).toContain('bad');
    expect(me.rows).not.toContain('data-s="bust"');
    expect(giStatus(v)).toMatchObject({ main: '', sub: '' });
    expect(giBtns(v)).toEqual([]);
    vi.advanceTimersByTime(ab.ms);
    ab.end();
    vi.runAllTimers();
    expect(GI.show).toBeNull();
    expect((giMe(v) as unknown as { rows: string }).rows).toContain('data-s="bust"');
    vi.useRealTimers();
  });

  /** Zwei fliegen in einem Schub raus, also zwei Zwischenbilder */
  const zweiBilder = () => {
    const st = tisch(3, 'z5 z6 z7');
    const prev = seh(st, 'p2');
    nimm(st, 'z5');
    nimm(st, 'z6');
    const v = seh(st, 'p2');
    return {
      v,
      ab: uiOf('gier')!.show!(
        prev,
        v,
        v.log.filter((e) => e.n > prev.n),
      )!,
    };
  };

  it.each([false, true])(
    'zwei Bilder nacheinander, verlässt man den Tisch vorher (%s), zeichnet nichts nach',
    (weg) => {
      vi.useFakeTimers();
      const { ab } = zweiBilder();
      expect(ab.ms).toBe(2 * GI_SHOW.hold);
      ab.start();
      if (weg) uiOf('gier')!.reset!();
      vi.advanceTimersByTime(ab.ms);
      expect(net.render).toHaveBeenCalledTimes(weg ? 0 : 1);
      ab.end();
      vi.runAllTimers();
      expect(GI.show).toBeNull();
      vi.useRealTimers();
    },
  );

  it('die Vorwahl geht erst hinaus, wenn die doppelte Karte vor mir zu sehen war, und nur einmal', () => {
    vi.useFakeTimers();
    const st = tisch(3, 'z5 z6 z7');
    const prev = seh(st, 'p1');
    expect(uiOf('gier')!.tap!('gipredraw', { dataset: {} } as unknown as HTMLElement, false)).toBe(true);
    expect(GI.pre?.a).toBe('gidraw');
    nimm(st, 'z5');
    const v = seh(st, 'p1');
    const ab = uiOf('gier')!.show!(
      prev,
      v,
      v.log.filter((e) => e.n > prev.n),
    )!;
    ab.start();
    giAuto();
    vi.advanceTimersByTime(ab.ms);
    expect(net.doAct).not.toHaveBeenCalled();
    ab.end();
    vi.runAllTimers();
    giAuto();
    expect(net.doAct.mock.calls).toEqual([[{ type: 'gidraw', t: gi(st).t }]]);
    vi.useRealTimers();
  });
});

describe('Zielwahl', () => {
  it('steht in der Knopfzeile, solange ich wähle, sonst nie', () => {
    const st = tisch(3, 'z5 z6 z7');
    expect(giBar(seh(st))?.extra).toBeUndefined();
    nimm(st, 'heim');
    expect(gi(st).ask).toBeTruthy();
    expect(giBar(seh(st))?.extra).toContain('Tipp auf jemanden');
    expect(giBar(seh(st, st.players[1].id))?.extra).toBeUndefined();
  });
});

describe('Tippen', () => {
  const tap = (act: string, to?: string): boolean =>
    uiOf('gier')!.tap!(act, { dataset: to ? { to } : {} } as unknown as HTMLElement, false);

  it.each(['gidraw', 'gideck'])('am Stück: Ein Doppeltipp auf %s zieht eine Karte, danach geht es weiter', (act) => {
    vi.useFakeTimers({ now: Date.now() + 60_000 });
    const st = tisch(3, 'z5 z6 z7', { reihum: false });
    const prev = seh(st);
    tap(act);
    nimm(st, 'z9');
    App.busy = false;
    uiOf('gier')!.sync!(prev, seh(st), []);
    vi.advanceTimersByTime(250);
    tap(act);
    expect(net.doAct).toHaveBeenCalledTimes(1);
    expect(net.reject).not.toHaveBeenCalled();
    // Ein neuer Stand ohne eigene Karte sperrt nicht weiter
    vi.advanceTimersByTime(200);
    uiOf('gier')!.sync!(App.view!, seh(st), []);
    tap(act);
    expect(net.doAct).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('gleich nach der eigenen Karte aufhören geht', () => {
    const st = tisch(3, 'z5 z6 z7', { reihum: false });
    const prev = seh(st);
    nimm(st, 'z9');
    uiOf('gier')!.sync!(prev, seh(st), []);
    tap('gistop');
    expect(net.doAct).toHaveBeenCalledWith({ type: 'gistop', t: gi(st).t });
  });

  it('jeder Zug, den man ziehen kann, geht auch mit einem Tipp', () => {
    const st = tisch(3, 'z5 z6 z7');
    seh(st);
    expect(tap('gideck')).toBe(true);
    expect(net.doAct).toHaveBeenLastCalledWith({ type: 'gidraw', t: gi(st).t });
    nimm(st, 'heim');
    const v = seh(st);
    App.busy = false;
    expect(giSeat(v, v.players[1])!.body).toContain('data-to="p1"');
    expect(giCenter(v)!.stacks[1].body).toContain('data-drag="pile"');
    expect(tap('gipick', 'p1')).toBe(true);
    expect(net.doAct).toHaveBeenLastCalledWith({ type: 'gipick', to: 'p1', t: gi(st).t });
    expect(net.reject).not.toHaveBeenCalled();
  });

  it('was nicht geht, nennt den Grund und schickt nichts', () => {
    seh(tisch(3, 'z5 z6 z7'), 'p2');
    tap('gideck');
    expect(net.doAct).not.toHaveBeenCalled();
    expect(net.reject).toHaveBeenCalledTimes(1);
  });
});
