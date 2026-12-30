/*
 * „Nicht warten“ beim Gastgeber (mit Zugzeit): Wer offline ist, bekommt durch den Tipp genau den Zug, den die KI nach
 * Ablauf der Uhr gemacht hätte. Vorher war es in sieben Spielen ein einfacherer, auch um Coins. Beide Wege laufen hier
 * durch den echten Eingang (doAct, Uhr) auf derselben Lage mit demselben Zufall. Verschickt wird nichts (H.live ist aus),
 * die Uhr stellt der Test deshalb selbst.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/reject-show', () => ({ showReject: vi.fn() }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn(), unlockAudio: vi.fn() }));

import { act } from '../../src/game/actions';
import { clockTurn } from '../../src/game/clock';
import { addPlayer, newState } from '../../src/game/state';
import type { GameKind, LogEntry, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { CLOCK, expireClock, hostClock, resetClock } from '../../src/net/clock';
import { doAct } from '../../src/net/dispatch';
import { H } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { showReject } from '../../src/ui/reject-show';
import { statusOf } from '../../src/ui/status';
import { playOut, PLAYABLE, rngF } from './helpers';

let tag = 1_820_000_000_000;
beforeEach(() => {
  vi.useFakeTimers({ now: (tag += 1e7) });
  vi.stubGlobal('document', { hidden: false, querySelector: () => null, querySelectorAll: () => [] });
  resetClock();
});
afterEach(() => {
  resetClock();
  H.st = null;
  Object.assign(App, { role: null, me: '', view: null, busy: false });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllTimers();
  vi.useRealTimers();
});

function tisch(game: GameKind, seed: number, secs = 20): State {
  const rng = rngF(seed);
  const st = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: 4, turnSecs: secs } }, rng);
  ['Ben', 'Mia', 'Lena'].forEach((n, i) => addPlayer(st, `p${i}`, n));
  expect(act(st, 'h', { type: 'start' }, rng), game).toBeNull();
  return st;
}
const kopie = (st: State): State => structuredClone(st);
/** Alle, auf die der Tisch gerade wartet, sind weg. Leer, wenn auch der Gastgeber aufhält */
function weg(st: State): string[] {
  const { ids } = clockTurn(st);
  if (ids.includes('h')) return [];
  st.players.forEach((p) => (p.online = !ids.includes(p.id)));
  return ids;
}
/** Am Gerät des Gastgebers mit laufender Uhr, der Zufall beginnt für beide Wege gleich */
function auf(st: State, seed: number): void {
  resetClock();
  H.st = st;
  Object.assign(App, { role: 'host', me: 'h', view: viewFor(st, 'h') });
  const rng = rngF(seed);
  vi.spyOn(Math, 'random').mockImplementation(rng);
  // Karten und Würfel im Kern (src/game/cards.ts)
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((x) => {
    (x as Uint32Array)[0] = Math.floor(rng() * 4294967296);
    return x;
  });
  hostClock(st, 0);
}
const tipp = (): void => doAct({ type: 'skip' });

/** Lognummern verschiebt der Eintrag „Zeit um“, den es nur beim Ablauf gibt, `at` und `until` sind Uhrzeiten */
const OHNE = new Set(['n', 'at', 'until', 'afk', 'away', 'log', 'seen']);
const stand = (st: State): unknown =>
  JSON.parse(JSON.stringify(st, (k, x: unknown) => (OHNE.has(k) ? undefined : x))) as unknown;
const eintraege = (st: State, ab: number): unknown[] =>
  st.log
    .filter((e) => e.n > ab && e.k !== 'timeout' && e.k !== 'away')
    .map((e) => ({ ...(e as LogEntry & { at?: number }), n: 0, at: 0 }));

/** Eine Partie, bei jedem dritten Stand mit jemandem ohne Netz `probe` auf einer Kopie */
function lagen(game: GameKind, seed: number, probe: (st: State, ids: string[]) => void): number {
  const st = tisch(game, seed);
  let seen = -1;
  let n = 0;
  playOut(st, rngF(seed + 50), () => {
    if (n >= 40 || st.n === seen || (st.phase === 'play' && st.n % 3)) return n >= 40;
    seen = st.n;
    if (st.sh?.win?.lock) return false;
    const k = kopie(st);
    const ids = weg(k);
    if (!ids.length) return false;
    n++;
    probe(k, ids);
    return false;
  });
  return n;
}

describe('mit Zugzeit', () => {
  it.each(PLAYABLE)('%s: Tipp und Ablauf der Uhr ergeben denselben Zug', (game) => {
    let n = 0;
    for (let seed = 1; seed <= 4; seed++)
      n += lagen(game, seed, (st, ids) => {
        const [a, b] = [kopie(st), kopie(st)];
        auf(a, seed);
        expect(expireClock()).toBe(true);
        auf(b, seed);
        tipp();
        const wo = `${game} ${st.phase} ${ids.join()} nach ${st.n}`;
        // Passen nach dem Ziehen steht nicht im Verlauf, deshalb zählt der Stand
        expect(stand(b), `${wo}: es ist etwas passiert`).not.toEqual(stand(st));
        expect(eintraege(b, st.n), wo).toEqual(eintraege(a, st.n));
        expect(stand(b), wo).toEqual(stand(a));
        // Die Zeit war nicht um: keine Meldung, kein Schritt zu „weg“
        expect(b.log.filter((e) => e.n > st.n && ['timeout', 'away'].includes(e.k))).toEqual([]);
        expect(b.players.every((p) => !p.afk)).toBe(true);
      });
    expect(n, 'Lagen mit jemandem ohne Netz').toBeGreaterThan(20);
  });

  it.each(PLAYABLE)('%s: Der Knopf heißt „Nicht warten“, ohne Zugzeit nennt er den Namen', (game) => {
    const texte = { 20: new Set<string>(), 0: new Set<string>() };
    lagen(game, 2, (st, ids) => {
      for (const secs of [20, 0] as const) {
        st.rules.turnSecs = secs;
        Object.assign(App, { role: 'host', me: 'h', view: viewFor(st, 'h') });
        const s = statusOf(App.view!);
        if (s.quick?.includes('data-act="skip"')) {
          texte[secs].add(s.quick.replace(/<[^>]+>/g, ''));
          expect(ids).toContain(s.off);
        }
      }
    });
    expect([...texte[20]]).toEqual(['Nicht warten']);
    expect(texte[0].size).toBeGreaterThan(0);
    for (const t of texte[0]) expect(t).toMatch(/^Für (Ben|Mia|Lena) (spielen|schieben|behalten)$/);
  });

  // Von der Anzeige her, nicht von der Uhr: Sonst fehlte hier genau die Lage, in der die beiden sich uneinig sind
  it.each(PLAYABLE)('%s: Wo der Knopf steht, tut der Tipp auch etwas', (game) => {
    let n = 0;
    let seen = -1;
    const st = tisch(game, 6);
    playOut(st, rngF(66), () => {
      if (n >= 60 || st.n === seen) return n >= 60;
      seen = st.n;
      for (const p of ['p0', 'p1', 'p2']) {
        const k = kopie(st);
        k.players.forEach((q) => (q.online = q.id !== p));
        auf(k, 6);
        if (!statusOf(App.view!).quick?.includes('data-act="skip"') || k.sh?.win?.lock) continue;
        n++;
        const vor = stand(k);
        tipp();
        expect(stand(k), `${game} ${k.phase} ${p} nach ${st.n}`).not.toEqual(vor);
      }
      return false;
    });
    expect(n, 'Lagen mit dem Knopf').toBeGreaterThan(10);
  });

  it('Zwei Tipps kurz hintereinander sind ein Zug, auch solange die Karten noch fliegen', () => {
    const st = tisch('maumau', 3);
    // Nach Ben kommt gleich die Nächste ohne Netz
    st.turn = 1;
    st.players.forEach((p) => (p.online = p.id === 'h'));
    auf(st, 1);
    tipp();
    const n = st.n;
    // Der Gastgeber zeigt den Zug noch zwei Sekunden lang
    hostClock(st, 2000);
    expect(CLOCK.ids).not.toContain('h');
    for (const ms of [0, 300, 500, 1000]) {
      vi.advanceTimersByTime(ms);
      tipp();
      expect(st.n, `nach ${ms} ms mehr`).toBe(n);
    }
    vi.advanceTimersByTime(300);
    tipp();
    expect(st.n).toBeGreaterThan(n);
  });

  it('Shithead: Während der 4er-Sperre zählt kein Tipp, danach kommt der Zug der KI', () => {
    const st = tisch('shithead', 4);
    act(st, 'h', { type: 'force' });
    st.turn = 1;
    st.players[1].online = false;
    const S = st.sh!;
    S.win = { ...(S.win ?? {}), id: 7, lock: true } as NonNullable<typeof S.win>;
    auf(st, 1);
    const vor = JSON.stringify(st);
    tipp();
    expect(JSON.stringify(st)).toBe(vor);
    // Gleich nach der Sperre zählt der nächste Tipp
    S.win.lock = false;
    const nach = kopie(st);
    tipp();
    const a = kopie(nach);
    auf(a, 1);
    expireClock();
    expect(stand(st)).not.toEqual(stand(nach));
    auf(nach, 1);
    tipp();
    expect(stand(nach)).toEqual(stand(a));
  });

  it('Klingelstreich: Solange geurteilt wird oder Karten fliegen, zählt kein Tipp', () => {
    const st = tisch('glocke', 2);
    st.players.forEach((p) => (p.online = p.id === 'h'));
    st.turn = 1;
    st.gl!.turn = 'p0';
    auf(st, 1);
    const echt = H.gl;
    let zu = true;
    H.gl = { sync: () => {}, msg: () => {}, hot: () => false, shut: () => zu };
    const n = st.n;
    tipp();
    expect(st.n).toBe(n);
    zu = false;
    tipp();
    expect(st.n).toBeGreaterThan(n);
    H.gl = echt;
  });

  it('Ein Tipp genau beim Ablauf der Uhr trifft nicht die Nächste', () => {
    const st = tisch('maumau', 3);
    st.turn = 1;
    st.players.forEach((p) => (p.online = p.id === 'h'));
    auf(st, 1);
    vi.advanceTimersByTime(20_000);
    const n = st.n;
    expect(st.log.some((e) => e.k === 'timeout')).toBe(true);
    expect(clockTurn(st).ids).not.toContain('h');
    tipp();
    expect(st.n).toBe(n);
  });

  it('Tauschrunde: Nur wer offline ist, wird fertig, die anderen tauschen weiter', () => {
    const st = tisch('shithead', 5);
    expect(st.phase).toBe('swap');
    expect(clockTurn(st).ids).toEqual(['h', 'p0', 'p1', 'p2']);
    st.players.forEach((p) => (p.online = p.id !== 'p1'));
    const hand = kopie(st);
    auf(st, 1);
    tipp();
    expect(st.players.filter((p) => p.ready).map((p) => p.id)).toEqual(['p1']);
    for (const id of ['h', 'p0', 'p2']) expect(st.sh!.P[id]).toEqual(hand.sh!.P[id]);
  });

  it('Sind alle da, zieht niemand, und der Tipp nennt den Grund', async () => {
    const st = tisch('durak', 2);
    st.players.forEach((p) => (p.online = true));
    auf(st, 1);
    const vor = JSON.stringify(st);
    vi.mocked(showReject).mockClear();
    tipp();
    expect(JSON.stringify(st)).toBe(vor);
    await vi.waitFor(() => expect(vi.mocked(showReject).mock.calls[0]?.[0]).toMatchObject({ e: 'any.allHere' }));
  });
});

it('Ohne Zugzeit bleibt es beim einfachen Zug: Schnautz schiebt', () => {
  const st = tisch('schnautz', 1, 0);
  if (st.phase === 'choose') act(st, st.players[st.dealer].id, { type: 'keep' });
  st.turn = 1;
  st.players[1].online = false;
  auf(st, 1);
  const ab = st.n;
  tipp();
  expect(eintraege(st, ab)).toMatchObject([{ k: 'pass', p: 'p0' }]);
});
