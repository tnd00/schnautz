/*
 * W78: Spicker als Szene der Tischsprache v1 (src/native/tisch/cabo.ts). Szenen aus echten Spielständen, verglichen mit
 * dem vollen Stand (nichts Verdecktes verrät sich) und mit dem Tisch, den das Web zeichnet. Mit TISCH_OUT=<ordner>
 * schreibt der Test die Szenen als Dateien, `python3 werkzeuge/pruefe.py <ordner>` aus dem Swift-Repo prüft sie.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { CB_SNAP_GRACE_MS } from '../../src/game/cabo';
import { cbShowPlan } from '../../src/game/cabo-show';
import { CB_REVEAL_MS } from '../../src/game/constants';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, CaboResult, Card, CbRules, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { CB_STATUS } from '../../src/content/texts/status-cb';
import { TISCH_CB } from '../../src/content/texts/tisch-cb';
import type { J } from '../../src/native/tisch/base';
import { command, flush, start, TISCH_STATE } from '../../src/native/tisch/index';
import { App } from '../../src/ui/app';
import { cbSyncReveal, cbSyncSelection, resetCaboUI } from '../../src/ui/cabo/input';
import { CBK } from '../../src/ui/render/cabo';
import { endFindings, rngF } from './helpers';
import {
  abweichungen,
  DOKUMENT,
  felder,
  kennungen,
  kinoFunde,
  kinoOf,
  knoepfe,
  lecks,
  mitte,
  plaetze,
  texte,
} from './tisch-cabo-hilfe';
import '../../src/ui/cabo/kino';

const net = vi.hoisted(() => ({ doAct: vi.fn(), render: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: net.doAct }));
// Die Finger am Web-Tisch hängen sich an window, das gibt es hier nicht
vi.mock('../../src/ui/cabo/hold', async (orig) => ({ ...(await orig<object>()), initHold: () => undefined }));
vi.mock('../../src/ui/render/index', async (orig) => ({
  ...(await orig<typeof import('../../src/ui/render/index')>()),
  render: net.render,
}));
vi.mock('../../src/ui/render/log', async (orig) => ({ ...(await orig<object>()), renderLog: () => undefined }));

const IDS = ['h', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];
const NAMES = ['Mia', 'Lena & Co', 'Kalle', 'Tom', 'Sophie', 'Ada', 'Ben', 'Hotte'];
const OUT = process.env.TISCH_OUT;

const posts: (string | J)[] = [];
beforeAll(async () => {
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', DOKUMENT);
  start({ post: (m) => void posts.push(m as string | J), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
  command({ t: 'tisch', an: true, v: 1 });
  // Das Stück lädt nach, die erste Szene kommt erst danach
  sit(spiel(2).st, 'h');
  flush();
  await vi.waitFor(() => expect(posts.length).toBeGreaterThan(0), 30_000);
}, 60_000);
afterAll(() => {
  command({ t: 'tisch', an: false });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  resetCaboUI();
  CBK.glimpse = undefined;
  posts.length = 0;
  TISCH_STATE.sig = '';
  net.doAct.mockReset();
  net.render.mockReset();
});

/** Spicker zu `n`, alle haben schon angesehen, h ist dran */
function spiel(n: number, cb: Partial<CbRules> = {}, look = true): { st: State } {
  const rng = rngF(11);
  const st = newState('h', NAMES[0]);
  act(st, 'h', { type: 'game', game: 'cabo' }, rng);
  act(st, 'h', { type: 'rules', rules: { seats: Math.max(4, n), cb } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, IDS[i], NAMES[i]);
  if (n > 2) st.players[n - 1].bot = true;
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  st.cb!.start = 'h';
  if (look)
    for (const p of st.players) zug(st, p.id, { type: 'cblook', ids: st.cb!.P[p.id].slice(0, 2).map((s) => s.id) });
  return { st };
}

/** Zwei Karten im ganzen Spiel tauschen, so bleibt jede einmalig */
function tausche(st: State, a: Card, b: Card): void {
  const C = st.cb!;
  const um = (c: Card): Card => (c === a ? b : c === b ? a : c);
  C.deck = C.deck.map(um);
  C.pile = C.pile.map(um);
  for (const row of Object.values(C.P)) for (const x of row) x.c = um(x.c);
}

/** Legt `c` oben auf den Stapel */
const oben = (st: State, c: Card): void => tausche(st, c, st.cb!.deck.at(-1)!);

const zug = (st: State, pid: string, a: Action): void => expect(act(st, pid, a, rngF(5))).toBeNull();

function sit(st: State, me: string, cs: Partial<typeof App.cs> = {}): View {
  Object.assign(App, { me, role: me === 'h' ? 'host' : 'guest', zerHide: '', busy: false, code: 'TEST' });
  App.cs = { ids: [], opp: null, snap: false, ...cs };
  App.view = viewFor(st, me);
  // Wer frisch dazukommt, sieht kein Kino
  TISCH_STATE.prev = null;
  alt = new Set();
  return App.view;
}

/** Neue Ansicht wie applyView: Auswahl und Einblendung nachziehen */
function next(st: State, prev: View | null): View {
  const v = viewFor(st, App.me);
  App.view = v;
  App.busy = false;
  const fresh = v.log.filter((e) => !prev || !prev.log.some((x) => x.n === e.n));
  cbSyncSelection(prev, v);
  cbSyncReveal(prev, v, prev ? fresh : []);
  return v;
}

/** Szene, wie sie über die Leitung geht. null, wenn sich nichts geändert hat */
function szene(): J | null {
  posts.length = 0;
  flush();
  const m = posts.find((x) => typeof x === 'string') as string | undefined;
  return m ? (JSON.parse(m) as { szene: J }).szene : null;
}

const EMOJI = /[\u2600-\u27BF]|\p{Extended_Pictographic}|\uFE0F/u;
let nr = 0;
/** Kennungen der letzten Szene, das Kino darf sie noch nennen */
let alt = new Set<string>();
/** Szene samt aller Prüfungen, die für jede Lage gelten */
function pruefe(name: string, st: State, seen?: Set<string>, hidden?: Set<string>): J {
  TISCH_STATE.sig = '';
  const s = szene()!;
  expect(s, name).toBeTruthy();
  expect(lecks(st, App.me, s, seen, hidden), name).toEqual([]);
  expect(abweichungen(App.view!, s), name).toEqual([]);
  expect(kinoFunde(s, alt), name).toEqual([]);
  alt = kennungen(s);
  for (const x of texte({ ...s, ergebnis: { ...(s.ergebnis as J | undefined), spruch: null } })) {
    expect(x, name).not.toBe('');
    expect(x, name).not.toMatch(EMOJI);
    expect(x, name).not.toMatch(/undefined|<\w|&amp;/);
  }
  if (OUT) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `cabo-${name}.json`), JSON.stringify({ e: 'szene', szene: { ...s, seq: ++nr } }, null, 1));
  }
  return s;
}

const key = (st: State, pid: string, i: number): string => `${pid}:${st.cb!.P[pid][i].id}`;

describe('Szene Spicker je Lage', () => {
  it('Ansehen: eigene Karten wählbar, Hinweis sagt was zu tun ist, danach warten', () => {
    const { st } = spiel(3, {}, false);
    sit(st, 'h');
    const s = pruefe('ansehen', st);
    expect(felder(s, 'h').every((f) => f.tap?.ok && f.tap.leuchten)).toBe(true);
    expect(s.hinweis).toBeTruthy();
    command({ t: 'antippen', id: felder(s, 'h')[0].id });
    expect(felder(pruefe('ansehen-eine', st), 'h').map((f) => !!f.wahl)).toEqual([true, false, false, false]);
    zug(st, 'h', { type: 'cblook', ids: st.cb!.P.h.slice(0, 2).map((x) => x.id) });
    sit(st, 'h');
    const w = pruefe('ansehen-warten', st);
    expect(felder(w, 'h').some((f) => f.tap)).toBe(false);
  });

  it('Eigener Zug: Stapel und Ablage leuchten, Ruf fragt nach, Ablage lässt sich auf Karten ziehen', () => {
    const { st } = spiel(3, { snap: true });
    sit(st, 'h');
    const s = pruefe('zug', st);
    expect(knoepfe(s).map((k) => k.id)).toEqual(['cbsnapmode', 'cbcabo', 'cbpile', 'cbdeck']);
    expect(knoepfe(s)[0]).toMatchObject({ text: 'Schnappen', an: false });
    expect(knoepfe(s)[0]).not.toHaveProperty('kurz');
    expect(knoepfe(s)[1]).toMatchObject({ text: 'Spick!', symbol: 'megafon', auswahl: { optionen: [{ id: 'ja' }] } });
    expect(mitte(s, 'deck').tap).toEqual({ ok: true, leuchten: true });
    const ziele = mitte(s, 'pile')
      .teile!.at(-1)!
      .ziehen!.ziele.map((z) => z.id);
    expect(ziele).toEqual(expect.arrayContaining(['hold', ...felder(s, 'h').map((f) => f.id)]));
    // Ohne Bestätigung ruft niemand
    command({ t: 'knopf', id: 'cbcabo' });
    command({ t: 'knopf', id: 'cbcabo', wahl: 'nein' });
    expect(net.doAct).not.toHaveBeenCalled();
    command({ t: 'knopf', id: 'cbcabo', wahl: 'ja' });
    expect(net.doAct).toHaveBeenCalledWith({ type: 'cbcabo' });
  });

  it('Gezogen: Knopf ohne den unsichtbaren Zweittext, Ziele sind Reihe und Ablage, andere sehen nur den Rücken', () => {
    const { st } = spiel(3);
    oben(st, 'S9');
    zug(st, 'h', { type: 'cbdraw', from: 'deck' });
    sit(st, 'h');
    const s = pruefe('gezogen', st);
    expect(knoepfe(s).map((k) => [k.id, k.text, k.ok])).toEqual([
      ['cbdiscard', 'Ablegen + Spionieren', true],
      ['cbswap', 'Eintauschen', false],
    ]);
    const hold = mitte(s, 'hold').felder![0].teile[0];
    expect(hold).toMatchObject({ id: 'hold:S9', bild: 'S9', wert: 9 });
    expect(hold.ziehen!.ziele.find((z) => z.id === 'pile')!.text).toBe('Ablegen + Spionieren');
    const [x, y] = st.cb!.P.h;
    sit(st, 'h', { ids: [x.id, y.id] });
    expect(knoepfe(pruefe('gezogen-zwei', st))[1]).toMatchObject({ text: '2 eintauschen', ok: true });
    command({ t: 'ablegen', von: 'hold:S9', nach: `cb:h:${x.id}` });
    expect(net.doAct).toHaveBeenCalledWith({ type: 'cbswap', ids: [x.id, y.id] });
    sit(st, 'a');
    const g = pruefe('gezogen-gast', st);
    expect(plaetze(g).find((p) => p.id === 'h')!.zonen[1]).toMatchObject({ id: 'h:hold', teile: [{ bild: null }] });
    sit(st, 'b');
    pruefe('gezogen-ki', st);
  });

  it('Von der Ablage genommen: alle sehen die Karte, danach liegt sie offen in der Reihe', () => {
    const { st } = spiel(2);
    zug(st, 'h', { type: 'cbdraw', from: 'pile' });
    sit(st, 'a');
    const c = st.cb!.hold!.c;
    expect(plaetze(pruefe('genommen-gast', st))[1].zonen[1].teile![0].bild).toBe(c);
    sit(st, 'h');
    pruefe('genommen', st);
    zug(st, 'h', { type: 'cbswap', ids: [st.cb!.P.h[1].id] });
    sit(st, 'a');
    expect(felder(pruefe('offen', st), 'h')[1].teile[0]).toMatchObject({ bild: c, marke: 'offen' });
  });

  it('Fähigkeiten: Spionieren, Blindtausch und schwarzer König mit ihren Zielen, Rufer geschützt', () => {
    for (const [c, kind] of [
      ['S7', 'peek'],
      ['S9', 'spy'],
      ['SB', 'swap'],
      ['SK', 'king'],
    ] as const) {
      const { st } = spiel(4, { king: true, guard: true });
      st.cb!.cabo = 'b';
      st.cb!.left = ['c', 'h', 'a'];
      oben(st, c);
      zug(st, 'h', { type: 'cbdraw', from: 'deck' });
      zug(st, 'h', { type: 'cbdiscard' });
      const mine = st.cb!.P.h[2].id;
      const v = sit(st, 'h');
      const s = pruefe(`faehigkeit-${kind}`, st);
      expect(s.hinweis).toBeTruthy();
      expect(mitte(s, 'hold').sag).toMatch(/^Fähigkeit /);
      const lena = felder(s, 'a');
      expect(!!lena[0].tap?.ok).toBe(kind !== 'peek');
      if (kind === 'swap' || kind === 'king') {
        expect(felder(s, 'b')[0].tap).toMatchObject({ ok: false });
        command({ t: 'antippen', id: `cb:h:${mine}` });
        szene();
        command({ t: 'antippen', id: lena[0].id });
        const g = pruefe(`faehigkeit-${kind}-gewaehlt`, st);
        expect(knoepfe(g)[1]).toMatchObject({ ok: true });
        command({ t: 'knopf', id: knoepfe(g)[1].id });
        const a = net.doAct.mock.lastCall![0] as Action;
        expect(a).toEqual({ type: kind === 'swap' ? 'cbblind' : 'cbking', id: mine, to: 'a', oid: st.cb!.P.a[0].id });
        if (kind === 'king') {
          zug(st, 'h', a);
          next(st, v);
          const seen = new Set([key(st, 'h', 2), key(st, 'a', 0)]);
          const k = pruefe('koenig-entscheiden', st, seen);
          expect(knoepfe(k).map((x) => x.id)).toEqual(['cbskip', 'cbtrade']);
          resetCaboUI();
          sit(st, 'a');
          pruefe('koenig-gast', st);
        }
      }
    }
  });

  it('Fremde Karten tauschen: zwei Tipps bei zwei Leuten, eine eigene geht wie bisher, der Rufer bleibt zu', () => {
    const { st } = spiel(5, { among: true, guard: true });
    st.cb!.cabo = 'd';
    st.cb!.left = ['h', 'a', 'b', 'c'];
    oben(st, 'SB');
    zug(st, 'h', { type: 'cbdraw', from: 'deck' });
    zug(st, 'h', { type: 'cbdiscard' });
    sit(st, 'h');
    const an = (s: J): string[] =>
      plaetze(s)
        .flatMap((p) => felder(s, p.id))
        .filter((f) => f.wahl)
        .map((f) => f.id);
    const tipp = (pid: string, i: number, name = 'tausch'): J => {
      command({ t: 'antippen', id: `cb:${pid}:${st.cb!.P[pid][i].id}` });
      return pruefe(`fremde-${name}`, st);
    };
    const id = (pid: string, i: number): string => `cb:${pid}:${st.cb!.P[pid][i].id}`;
    const s = pruefe('fremde-wahl', st);
    expect(s.hinweis).toMatchObject({ text: CB_STATUS.blindAmong });
    expect(felder(s, 'd')[0].tap).toMatchObject({ ok: false });
    expect(knoepfe(tipp('a', 0, 'eine'))[1]).toMatchObject({ ok: false });
    // Eine zweite derselben Person ersetzt die erste, die dritte Person ersetzt die ältere Wahl
    expect(an(tipp('a', 2))).toEqual([id('a', 2)]);
    expect(an(tipp('b', 1, 'zwei')).sort()).toEqual([id('a', 2), id('b', 1)].sort());
    expect(an(tipp('c', 3)).sort()).toEqual([id('b', 1), id('c', 3)].sort());
    // Noch einmal tippen nimmt zurück, eine eigene dazu lässt nur eine fremde stehen
    expect(an(tipp('b', 1))).toEqual([id('c', 3)]);
    tipp('b', 0);
    expect(an(tipp('h', 1)).sort()).toEqual([id('b', 0), id('h', 1)].sort());
    expect(an(tipp('a', 3)).sort()).toEqual([id('a', 3), id('h', 1)].sort());
    tipp('h', 1);
    const g = tipp('b', 1, 'fertig');
    expect(an(g).sort()).toEqual([id('a', 3), id('b', 1)].sort());
    expect(knoepfe(g)[1]).toMatchObject({ ok: true });
    command({ t: 'knopf', id: knoepfe(g)[1].id });
    const a = net.doAct.mock.lastCall![0] as Action;
    expect(a).toEqual({ type: 'cbblind', from: 'a', id: st.cb!.P.a[3].id, to: 'b', oid: st.cb!.P.b[1].id });
    // Danach bleibt nichts gewählt stehen
    const v = App.view;
    zug(st, 'h', a);
    next(st, v);
    expect(App.cs).toEqual({ ids: [], opp: null, snap: false });
    // Ohne die Regel ersetzt die zweite fremde die erste
    const aus = spiel(4).st;
    aus.cb!.power = { by: 'h', kind: 'swap', c: 'SB' };
    sit(aus, 'h');
    szene();
    for (const pid of ['a', 'b']) {
      command({ t: 'antippen', id: `cb:${pid}:${aus.cb!.P[pid][0].id}` });
      szene();
    }
    expect(App.cs).toEqual({ ids: [], opp: { to: 'b', id: aus.cb!.P.b[0].id }, snap: false });
  });

  it('Vier Runden: „Runde 2 von 4“ statt Zielpunkten, kein `max` und kein „noch 5“', () => {
    for (const rounds of [false, true]) {
      const { st } = spiel(8, { rounds });
      st.round = 2;
      st.players[1].cbp = 95;
      sit(st, 'h');
      const s = pruefe(`runden-${rounds}`, st);
      const wert = plaetze(s).find((p) => p.id === 'a')!.wert as { text: string; max?: number };
      expect(wert.max).toBe(rounds ? undefined : 100);
      expect(/noch/.test(wert.text)).toBe(!rounds);
      expect((s.mitte as J).titel).toBe(rounds ? 'Runde 2 von 4' : 'Runde 2 · bis 100 Punkte');
      st.phase = 'peek';
      st.players.forEach((p) => (p.ready = false));
      sit(st, 'h');
      const titel = (pruefe(`runden-ansehen-${rounds}`, st).mitte as J).titel;
      expect(titel).toBe(rounds ? 'Runde 2 von 4 · zwei Karten ansehen' : 'Runde 2 · alle sehen sich zwei Karten an');
    }
  });

  it('Falsch gerufen: Fünf Karten liegen bei allen in der Reihe, auch an acht Plätzen', () => {
    const { st } = spiel(8, { fifth: true });
    st.cb!.five = 'c';
    st.phase = 'end';
    for (const p of st.players) act(st, p.id, { type: 'ready' }, rngF(9));
    expect(st.phase).toBe('peek');
    for (const p of st.players) {
      sit(st, p.id);
      const s = pruefe(`fuenf-${p.id}`, st);
      expect(st.players.map((x) => felder(s, x.id).length)).toEqual([4, 4, 4, 5, 4, 4, 4, 4]);
    }
  });

  it('Schnappen: Schalter, eigene Karte auf die Ablage ziehen, fremde erst mit eigener Gegenkarte', () => {
    const { st } = spiel(3, { snap: true, steal: true });
    sit(st, 'a');
    const s = pruefe('schnappen-warten', st);
    const mein = felder(s, 'a')[0];
    expect(mein.tap).toEqual({ ok: false, grund: TISCH_CB.snapHow });
    expect(mein.teile[0].ziehen!.ziele).toEqual([{ id: 'pile', text: 'Schnappen' }]);
    command({ t: 'ablegen', von: mein.teile[0].id, nach: 'pile' });
    const top = st.cb!.pile.at(-1);
    const sid = st.cb!.P.a[0].id;
    expect(net.doAct).toHaveBeenLastCalledWith({ type: 'cbsnap', id: sid, top });
    sit(st, 'a');
    szene();
    command({ t: 'knopf', id: 'cbsnapmode' });
    const an = pruefe('schnappen-an', st);
    expect(knoepfe(an)[0]).toMatchObject({ text: 'Doch nicht', an: true });
    command({ t: 'antippen', id: felder(an, 'b')[1].id });
    pruefe('schnappen-fremd', st);
    command({ t: 'daneben' });
    expect(App.cs).toMatchObject({ opp: null, snap: true });
    szene();
    command({ t: 'antippen', id: felder(an, 'b')[1].id });
    szene();
    command({ t: 'antippen', id: mein.id });
    expect(net.doAct).toHaveBeenLastCalledWith({ type: 'cbsnap', id: st.cb!.P.b[1].id, to: 'b', top, give: sid });
  });

  it('W127: Halten schnappt eigene Karten, fremde nur mit der Hausregel, und nur, solange es geht', () => {
    for (const steal of [true, false]) {
      const { st } = spiel(3, { snap: true, steal });
      sit(st, 'a');
      const s = pruefe('halten', st);
      expect(felder(s, 'a')[0].halten).toBe(true);
      expect(felder(s, 'b')[1].halten).toBe(steal ? true : undefined);
      const top = st.cb!.pile.at(-1);
      // Gehalten trifft nie den Tipp darunter und umgekehrt
      command({ t: 'antippen', id: felder(s, 'b')[1].id });
      expect(App.cs.opp).toBeNull();
      command({ t: 'antippen', id: felder(s, 'b')[1].id, halten: true });
      expect(App.cs.opp).toEqual(steal ? { to: 'b', id: st.cb!.P.b[1].id } : null);
      sit(st, 'a');
      szene();
      command({ t: 'antippen', id: felder(s, 'a')[0].id, halten: true });
      expect(net.doAct).toHaveBeenLastCalledWith({ type: 'cbsnap', id: st.cb!.P.a[0].id, top });
      // Am eigenen Zug schnappt niemand per Halten
      sit(st, 'h');
      expect(felder(pruefe('halten-dran', st), 'h')[0].halten).toBeUndefined();
    }
  });

  it('W92: Der Schnapp gilt der Karte, die die App beim Tipp zeigte, auch wenn schon eine neue oben liegt', () => {
    const { st } = spiel(3, { snap: true, steal: true });
    const v0 = sit(st, 'a', { snap: true });
    const s = szene()!;
    const alt = st.cb!.pile.at(-1)!;
    const mein = felder(s, 'a')[0];
    const sid = st.cb!.P.a[0].id;
    // Mia legt eine neue Karte ab, die Szene dazu ist unterwegs, die App zeigt noch die alte
    zug(st, 'h', { type: 'cbdraw', from: 'deck' });
    zug(st, 'h', { type: 'cbdiscard' });
    const los = (): void => {
      next(st, v0);
      App.cs = { ids: [], opp: null, snap: true };
      net.doAct.mockClear();
    };
    los();
    const neu = szene()!;
    const jetzt = st.cb!.pile.at(-1)!;
    expect(jetzt).not.toBe(alt);
    expect(neu.seq).toBe((s.seq as number) + 1);
    const top = (x: object, id = mein.id): unknown => {
      los();
      command({ t: 'antippen', id, ...x });
      return net.doAct.mock.lastCall?.[0];
    };
    expect(top({ seq: s.seq })).toEqual({ type: 'cbsnap', id: sid, top: alt });
    expect(top({ seq: neu.seq })).toEqual({ type: 'cbsnap', id: sid, top: jetzt });
    // Ältere Apps schicken keine Nummer, Unbekanntes zählt genauso
    for (const x of [{}, { seq: 'x' }, { seq: 1e9 }]) expect(top(x)).toEqual({ type: 'cbsnap', id: sid, top: jetzt });
    // Ziehen auf die Ablage ebenso
    los();
    command({ t: 'ablegen', von: mein.teile[0].id, nach: 'pile', seq: s.seq });
    expect(net.doAct).toHaveBeenLastCalledWith({ type: 'cbsnap', id: sid, top: alt });
    // Fremd schnappen beginnt mit einer überholten Karte gar nicht erst
    posts.length = 0;
    expect(top({ seq: s.seq }, felder(s, 'b')[1].id)).toBeUndefined();
    expect(posts).toContainEqual(expect.objectContaining({ e: 'error', op: 'tisch', code: 'cb.snapLate' }));
    expect(App.cs.opp).toBeNull();
    // Beim Gastgeber: ohne Strafkarte abgelehnt, sobald die Karenz vorbei ist
    const n = st.cb!.P.a.length;
    vi.advanceTimersByTime(CB_SNAP_GRACE_MS + 1);
    expect(act(st, 'a', { type: 'cbsnap', id: sid, top: alt }, rngF(5))).toEqual({ e: 'cb.snapLate' });
    expect(st.cb!.P.a).toHaveLength(n);
  });

  it('Acht Leute mit zwei Decks, und wer erst ab der nächsten Runde mitspielt', () => {
    const { st } = spiel(8, { snap: true });
    expect(st.cb!.decks).toBe(2);
    for (const p of st.players) {
      sit(st, p.id);
      pruefe(`acht-${p.id}`, st);
    }
    const z = spiel(2).st;
    z.players.push({ ...z.players[1], id: 'z', name: 'Zoe' });
    sit(z, 'h');
    expect(plaetze(pruefe('spaeter', z)).find((p) => p.id === 'z')).toMatchObject({
      id: 'z',
      zonen: [],
      zustaende: ['zuschauer'],
    });
    sit(z, 'z');
    // Ohne eigene Reihe zeichnet das Web keinen eigenen Platz mit Karten
    expect(plaetze(szene()!)[0]).toMatchObject({ id: 'z', hinweis: 'Du spielst diese Runde nicht mit.' });
  });
});

describe('Szene Spicker: kurzes Ansehen', () => {
  /** Eigene Karte ansehen, danach trägt die Ansicht die Einblendung noch einen Zug lang mit */
  function peek(): { st: State; v: View } {
    const { st } = spiel(3);
    oben(st, 'S7');
    zug(st, 'h', { type: 'cbdraw', from: 'deck' });
    zug(st, 'h', { type: 'cbdiscard' });
    const v = sit(st, 'h');
    zug(st, 'h', { type: 'cbpeek', id: st.cb!.P.h[3].id });
    return { st, v };
  }

  it('zeigt die eigene Karte genau so lange wie der Web-Tisch und schickt danach von selbst eine Szene ohne Bild', () => {
    const { st, v } = peek();
    next(st, v);
    const seen = new Set([key(st, 'h', 3)]);
    const s = pruefe('gesehen', st, seen);
    expect(felder(s, 'h')[3].teile[0]).toMatchObject({
      marke: 'gesehen',
      uhr: { restMs: CB_REVEAL_MS, vollMs: CB_REVEAL_MS },
    });
    vi.advanceTimersByTime(CB_REVEAL_MS - 1);
    pruefe('gesehen-ende', st, seen);
    net.render.mockReset();
    vi.advanceTimersByTime(1);
    // Die Ansicht trägt die Karte weiter mit, die Szene nicht mehr
    expect(App.view!.cb!.reveal!.items[0].c).toBe(st.cb!.P.h[3].c);
    const zu = szene();
    expect(zu, 'nach Ablauf muss eine neue Szene hinausgehen').toBeTruthy();
    expect(lecks(st, 'h', zu!)).toEqual([]);
    vi.advanceTimersByTime(60);
    expect(net.render, 'das Web zeichnet nach Ablauf neu und stößt damit die Szene an').toHaveBeenCalled();
  });

  it('zeigt nach dem Neuladen nichts nach, auch wenn die Ansicht die Karte noch trägt', () => {
    const { st } = peek();
    next(st, null);
    expect(App.view!.cb!.reveal).toBeTruthy();
    pruefe('neu-geladen', st);
  });

  it('fremde Karte beim Spionieren sieht nur, wer spioniert', () => {
    const { st } = spiel(3);
    oben(st, 'S9');
    zug(st, 'h', { type: 'cbdraw', from: 'deck' });
    zug(st, 'h', { type: 'cbdiscard' });
    const v = sit(st, 'h');
    const va = viewFor(st, 'a');
    zug(st, 'h', { type: 'cbspy', to: 'a', id: st.cb!.P.a[1].id });
    next(st, v);
    pruefe('spioniert', st, new Set([key(st, 'a', 1)]));
    resetCaboUI();
    sit(st, 'a');
    // Das Gerät von a kennt seine eigene Einblendung vom Anfang der Runde schon
    cbSyncReveal(null, va);
    next(st, va);
    pruefe('spioniert-opfer', st);
  });

  it('nach dem Tausch der angesehenen Karte bleibt nichts Falsches stehen', () => {
    const { st } = spiel(2);
    const v0 = sit(st, 'h');
    // Beide Einblendungen aus dem Ansehen zu Beginn sind neu für dieses Gerät
    st.cb!.reveal.h = { id: 99, t: st.cb!.t, items: [{ owner: 'h', slot: st.cb!.P.h[0].id, c: st.cb!.P.h[0].c }] };
    const v1 = next(st, v0);
    pruefe('tausch-vorher', st, new Set([key(st, 'h', 0)]));
    zug(st, 'h', { type: 'cbdraw', from: 'deck' });
    zug(st, 'h', { type: 'cbswap', ids: [st.cb!.P.h[0].id] });
    next(st, v1);
    pruefe('tausch-nachher', st);
  });

  it('KI-Platz: ihr Wissen in der Ansicht kommt in keine Szene', () => {
    const { st } = spiel(3);
    sit(st, 'b');
    expect(Object.keys(App.view!.cb!.know!).length).toBeGreaterThan(0);
    pruefe('ki', st);
  });

  it('daneben fremd geschnappt: alle sehen die Karte kurz, danach ist sie wieder zu', () => {
    const { st } = spiel(3, { snap: true, steal: true });
    sit(st, 'a');
    const x = st.cb!.P.b[2];
    CBK.glimpse = { owner: 'b', id: x.id, c: x.c, at: Date.now(), until: Date.now() + 1600 };
    const s = pruefe('daneben', st, new Set([`b:${x.id}`]));
    expect(felder(s, 'b')[2].teile[0]).toMatchObject({ marke: 'gesehen', uhr: { restMs: 1600, vollMs: 1600 } });
    vi.advanceTimersByTime(1600);
    pruefe('daneben-zu', st);
  });
});

describe('Szene Spicker: Kino', () => {
  /** Zug von `pid`, gesehen von `me`: Schritte des Übergangs */
  function sicht(st: State, me: string, pid: string, a: Action): Record<string, unknown>[] {
    const v = sit(st, me);
    // Was dieses Gerät schon einmal ansehen durfte, ist lange her
    cbSyncReveal(null, v);
    pruefe(`kino-${a.type}-${me}-vorher`, st);
    zug(st, pid, a);
    next(st, v);
    App.cbShow = { items: [], until: 0 } as unknown as typeof App.cbShow;
    return kinoOf(pruefe(`kino-${a.type}-${me}`, st));
  }

  it('Ziehen und Ablegen: Karte vom Stapel in die Mitte, bei Fremden über ihre Reihe, dann auf die Ablage', () => {
    for (const me of ['h', 'a']) {
      const { st } = spiel(2);
      oben(st, 'S2');
      const teil = me === 'h' ? 'hold:S2' : 'h:hold:karte';
      const wo = me === 'h' ? 'hold' : 'h:hold';
      expect(sicht(st, me, 'h', { type: 'cbdraw', from: 'deck' })).toEqual([
        { art: 'bewegen', beiMs: 0, dauerMs: 420, teile: [teil], von: 'deck', nach: wo },
      ]);
      expect(sicht(st, me, 'h', { type: 'cbdiscard' })).toEqual([
        { art: 'bewegen', beiMs: 0, dauerMs: 420, teile: ['pile:S2'], von: wo, nach: 'pile' },
      ]);
    }
  });

  it('Eintauschen: alte Karte auf die Ablage, neue an ihren Platz, daneben kommt eine Strafkarte', () => {
    const { st } = spiel(2);
    const [x, y] = st.cb!.P.h;
    zug(st, 'h', { type: 'cbdraw', from: 'deck' });
    const c = x.c;
    expect(sicht(st, 'a', 'h', { type: 'cbswap', ids: [x.id] })).toMatchObject([
      { teile: [`pile:${c}`], von: `cb:h:${x.id}`, nach: 'pile' },
      { teile: [`karte:h:${x.id}`], von: 'h:hold', nach: `cb:h:${x.id}` },
    ]);
    st.turn = 0;
    const { st: s2 } = spiel(2);
    const [p, q] = s2.cb!.P.h;
    tausche(s2, p.c, 'S4');
    tausche(s2, q.c, 'S5');
    zug(s2, 'h', { type: 'cbdraw', from: 'deck' });
    const k = sicht(s2, 'a', 'h', { type: 'cbswap', ids: [p.id, q.id] });
    const last = s2.cb!.P.h.at(-1)!.id;
    expect(k.at(-1)).toMatchObject({ teile: [`karte:h:${last}`], von: 'deck', nach: `cb:h:${last}` });
    expect(y.id).not.toBe(x.id);
  });

  it('Blindtausch: zwei Rücken kreuzen sich, sonst sähe ihn niemand', () => {
    const { st } = spiel(3);
    oben(st, 'SB');
    zug(st, 'h', { type: 'cbdraw', from: 'deck' });
    zug(st, 'h', { type: 'cbdiscard' });
    const id = st.cb!.P.h[0].id;
    const oid = st.cb!.P.a[1].id;
    expect(sicht(st, 'b', 'h', { type: 'cbblind', id, to: 'a', oid })).toEqual([
      { art: 'bewegen', beiMs: 0, dauerMs: 640, teile: [`karte:h:${id}`], von: `cb:a:${oid}`, nach: `cb:h:${id}` },
      { art: 'bewegen', beiMs: 0, dauerMs: 640, teile: [`karte:a:${oid}`], von: `cb:h:${id}`, nach: `cb:a:${oid}` },
    ]);
    // W129: Nach dem Flug tragen beide eine Weile eine Spur, sonst niemand
    const spur = (): string[] =>
      plaetze(pruefe('blindtausch-spur', st)).flatMap((p) =>
        (p.zonen as J[]).flatMap((z) =>
          ((z.felder as J[]) ?? []).flatMap((f) => (f.teile as J[]).filter((t) => t.spur).map((t) => String(t.id))),
        ),
      );
    expect(spur().sort()).toEqual([`karte:a:${oid}`, `karte:h:${id}`]);
    vi.advanceTimersByTime(5700);
    expect(spur()).toEqual([]);
  });

  it('Fremde Karten tauschen: die Rücken kreuzen sich zwischen den beiden, nicht bei der Person am Zug', () => {
    for (const me of ['h', 'a', 'c']) {
      const { st } = spiel(4, { among: true });
      oben(st, 'SB');
      zug(st, 'h', { type: 'cbdraw', from: 'deck' });
      zug(st, 'h', { type: 'cbdiscard' });
      const id = st.cb!.P.a[0].id;
      const oid = st.cb!.P.b[1].id;
      expect(sicht(st, me, 'h', { type: 'cbblind', from: 'a', id, to: 'b', oid })).toEqual([
        { art: 'bewegen', beiMs: 0, dauerMs: 640, teile: [`karte:a:${id}`], von: `cb:b:${oid}`, nach: `cb:a:${id}` },
        { art: 'bewegen', beiMs: 0, dauerMs: 640, teile: [`karte:b:${oid}`], von: `cb:a:${id}`, nach: `cb:b:${oid}` },
      ]);
    }
  });

  it('Ansehen: Alle anderen sehen, welche Karte es ist, wer schaut, bekommt das Blinken nicht', () => {
    for (const me of ['h', 'a']) {
      const { st } = spiel(3);
      oben(st, 'S9');
      zug(st, 'h', { type: 'cbdraw', from: 'deck' });
      zug(st, 'h', { type: 'cbdiscard' });
      const id = st.cb!.P.b[1].id;
      resetCaboUI();
      const v = sit(st, me);
      cbSyncReveal(null, v);
      zug(st, 'h', { type: 'cbspy', to: 'b', id });
      next(st, v);
      TISCH_STATE.prev = v;
      TISCH_STATE.logN = v.log.at(-1)!.n;
      const k = kinoOf(pruefe(`kino-spion-${me}`, st, me === 'h' ? new Set([`b:${id}`]) : undefined));
      expect(k).toEqual(
        me === 'h'
          ? []
          : [{ art: 'markieren', beiMs: 0, dauerMs: 700, ziel: `karte:b:${id}`, ton: 'ruhig', blinken: 1 }],
      );
    }
  });
});

describe('Szene Spicker: Zählshow und Ende', () => {
  /** Runde zu Ende spielen, `ende` schreibt vorher Hände und Punkte fest */
  function ende(n: number, over: boolean): { st: State; v: View; r: CaboResult } {
    const { st } = spiel(n);
    const hands: Card[][] = [
      ['HA', 'H2', 'H3', 'H4'],
      ['S5', 'S6', 'S7', 'S8'],
      ['C5', 'C6', 'C7', 'CD'],
    ];
    hands.slice(0, n).forEach((h, i) => h.forEach((c, k) => tausche(st, c, st.cb!.P[IDS[i]][k].c)));
    if (over) st.players.forEach((p, i) => (p.cbp = [40, 90, 60][i]));
    // Der bisherige König verliert seine Krone, das darf vor der Pointe niemand sehen
    st.reigns = { cabo: { win: 'a', lose: null } } as unknown as State['reigns'];
    zug(st, 'h', { type: 'cbcabo' });
    const v = sit(st, 'h');
    for (const p of st.players.slice(1)) {
      zug(st, p.id, { type: 'cbdraw', from: 'deck' });
      zug(st, p.id, { type: 'cbdiscard' });
      if (st.cb!.power) zug(st, p.id, { type: 'cbskip' });
    }
    expect(st.phase).toBe(over ? 'over' : 'end');
    return { st, v, r: st.result as CaboResult };
  }

  for (const over of [false, true])
    it(`Kino der Zählshow am ${over ? 'Partieende' : 'Rundenende'}: jede Karte dreht einmal, Punkte zählen hoch`, () => {
      const { st, v, r } = ende(3, over);
      App.view = v;
      TISCH_STATE.prev = null;
      flush();
      const n = viewFor(st, 'h');
      App.view = n;
      expect(CBK.show!(n, n.log.find((x) => x.k === 'cbround') as never, () => undefined)).toBe(true);
      if (over) App.zerHide = st.winner!;
      const plan = cbShowPlan(r, false);
      const t0 = Date.now();
      const gedreht: string[] = [];
      const gezaehlt: Record<string, unknown>[] = [];
      const stempel: Record<string, unknown>[] = [];
      let frei = 0;
      for (let t = 0; t < plan.ms; t += 20) {
        vi.setSystemTime(t0 + t);
        TISCH_STATE.sig = '';
        posts.length = 0;
        flush();
        const s = (JSON.parse(posts.at(-1) as string) as { szene: J }).szene;
        expect(kinoFunde(s, alt)).toEqual([]);
        alt = kennungen(s);
        const k = kinoOf(s);
        if (!k.length) continue;
        // Kein Schritt der Show schneidet dem vorigen das Ende ab. Der letzte Flug der Runde (t = 0) darf es, wie im Web
        if (t) {
          expect(t, JSON.stringify(k)).toBeGreaterThanOrEqual(frei);
          frei = t + (s.kino as { dauerMs: number }).dauerMs;
        }
        for (const x of k) {
          if (x.art === 'umdrehen') gedreht.push(...(x.teile as string[]));
          if (x.art === 'zaehlen') gezaehlt.push(x);
          if (x.art === 'markieren') stempel.push(x);
        }
      }
      expect(gedreht).toEqual(plan.seats.flatMap((x) => st.cb!.P[x.id].map((y) => `karte:${x.id}:${y.id}`)));
      expect(stempel).toMatchObject([{ ziel: 'h', dauerMs: 900, ton: r.ok ? 'gut' : 'schlecht' }]);
      // Am Partieende bleiben die neuen Stände bis zur Enthüllung geheim
      const andere = st.players.filter((p) => p.id !== 'h' && r.scores[p.id]);
      expect(gezaehlt.map((x) => [x.platz, x.nach]).sort()).toEqual(
        over ? [] : andere.map((p) => [p.id, p.cbp]).sort(),
      );
    });

  for (const over of [false, true])
    it(`${over ? 'Partieende' : 'Rundenende'}: Karten, Punkte, Krone und Blatt erst mit der Zählshow`, () => {
      const { st, v, r } = ende(3, over);
      const before = Object.fromEntries(st.players.map((p) => [p.id, p.cbp! - r.scores[p.id]]));
      const n = viewFor(st, 'h');
      App.view = n;
      const e = n.log.find((x) => x.k === 'cbround')!;
      expect(v.phase).toBe('play');
      expect(CBK.show!(n, e as never, () => undefined)).toBe(true);
      // Wie hideShithead: Den neuen König hält das Web bis nach Zählshow und Anlauf zurück
      if (over) App.zerHide = st.winner!;
      const plan = cbShowPlan(r, false);
      const t0 = Date.now();
      const zuBei = (t: number): Set<string> =>
        new Set(plan.seats.flatMap((x) => x.cards.flatMap((at, k) => (at > t ? [key(st, x.id, k)] : []))));
      const punkte = (s: J): Record<string, unknown> =>
        Object.fromEntries(plaetze(s).map((p) => [p.id, (p.wert as J).zahl]));
      const name = over ? 'zaehlen-ende' : 'zaehlen';
      const s0 = pruefe(`${name}-0`, st, undefined, zuBei(0));
      expect(punkte(s0)).toEqual(before);
      // Mitten in der Show ist nur der erste Platz offen, die Punkte des Rufers stehen noch auf dem alten Stand
      const mid = plan.seats[1].at + 10;
      vi.setSystemTime(t0 + mid);
      const s1 = pruefe(`${name}-1`, st, undefined, zuBei(mid));
      expect(punkte(s1).h).toBe(before.h);
      // Am offenen Platz steht die Kartensumme, auch am Partieende
      expect(plaetze(s1).find((p) => p.id === plan.seats[0].id)!.etikett).toMatchObject({
        text: expect.stringMatching(/\d/),
      });
      for (const s of [s0, s1]) {
        expect(s.ergebnis).toBeUndefined();
        expect(s.status).toEqual({ text: 'Aufdecken …', ton: 'ende' });
        // Am Rundenende bleibt der König König, am Partieende hat er sie schon verloren und niemand sieht es
        expect(plaetze(s).flatMap((p) => (p.zeichen ? p.id : []))).toEqual(over ? [] : ['a']);
        expect(
          plaetze(s)
            .map((p) => p.sag)
            .join(),
        ).not.toMatch(over ? /Krone|König/ : /König/);
        expect(plaetze(s).find((p) => p.id === 'h')!.sag).toContain(`${before.h} Punkte`);
      }
      // Am Rundenende hält das Blatt wie am Web-Tisch 250 ms Abstand zur Show (App.holdUntil)
      vi.setSystemTime(t0 + plan.ms + (over ? 0 : 250));
      if (over) {
        // Q6: Alle Karten liegen, die Stände steigen zugleich auf den neuen, die Krone wartet noch
        TISCH_STATE.prev = n;
        const s = pruefe('ende-verborgen', st);
        expect(punkte(s)).toEqual(Object.fromEntries(st.players.map((p) => [p.id, p.cbp])));
        expect(kinoOf(s).filter((k) => k.art === 'zaehlen')).toEqual(
          st.players.flatMap((p) =>
            before[p.id] === p.cbp
              ? []
              : [{ art: 'zaehlen', beiMs: 0, dauerMs: 900, platz: p.id, von: before[p.id], nach: p.cbp }],
          ),
        );
        // a landet bei 116 und trägt „über 100!“
        expect(kinoOf(s).filter((k) => k.art === 'markieren')).toMatchObject([{ ziel: 'a', text: 'über 100!' }]);
        expect(plaetze(s).some((p) => p.zeichen || p.etikett)).toBe(false);
        expect(s.ergebnis).toBeUndefined();
        // Nur einmal
        expect(kinoOf(pruefe('ende-verborgen', st))).toEqual([]);
        App.zerHide = '';
      }
      const s2 = pruefe(`${name}-blatt`, st);
      expect(punkte(s2)).toEqual(Object.fromEntries(st.players.map((p) => [p.id, p.cbp])));
      const blatt = s2.ergebnis as J;
      expect(blatt).toMatchObject(
        over
          ? { symbol: 'krone', weiter: 'partie', schluessel: 'h' }
          : { symbol: 'treffer', titel: 'Spick geschafft!', weiter: 'runde', schluessel: 'h' },
      );
      // Am Partieende trägt das Etikett die Krone, dann kein zweites Zeichen daneben
      if (over) expect(plaetze(s2)[0]).toMatchObject({ etikett: { symbol: 'krone' } });
      if (over) expect(plaetze(s2)[0].zeichen).toBeUndefined();
      else
        expect((blatt.zeilen as J[])[0]).toMatchObject({
          platz: 'h',
          symbol: 'megafon',
          kern: '1 · 2 · 3 · 4 = 10 · +0',
        });
      expect(((blatt.leiste as J).knoepfe as J[]).some((k) => k.id === 'ready' && k.ok)).toBe(true);
    });

  it('Partieende ohne Zeremonie: Krone und vorn warten trotzdem auf die Zählshow', () => {
    const { st } = ende(3, true);
    const n = viewFor(st, 'a');
    const alle = st.players.map((p) => p.id);
    Object.assign(App, { me: 'a', role: 'guest', view: n });
    CBK.show!(n, n.log.find((x) => x.k === 'cbround') as never, () => undefined);
    // Lädt ihr Stück nicht, verbirgt App.zerHide niemanden
    expect(App.zerHide).toBe('');
    const zu = szene()!;
    expect(endFindings(zu, st.winner, true, alle)).toEqual([]);
    expect(plaetze(zu).flatMap((p) => p.zeichen ?? [])).toEqual([]);
    command({ t: 'daneben' });
    const s = szene()!;
    expect(endFindings(s, st.winner, false)).toEqual([]);
    expect(plaetze(s).find((p) => p.id === st.winner)).toMatchObject({ etikett: { symbol: 'krone' } });
  });

  it('Tipp daneben überspringt die Zählshow, dann steht das Blatt mit Urteil da', () => {
    const { st } = ende(3, false);
    const n = viewFor(st, 'h');
    App.view = n;
    CBK.show!(n, n.log.find((x) => x.k === 'cbround') as never, () => undefined);
    expect(szene()!.ergebnis).toBeUndefined();
    command({ t: 'daneben' });
    expect(CBK.left!()).toBe(0);
    expect(szene()!.ergebnis).toMatchObject({ titel: 'Spick geschafft!' });
  });
});
