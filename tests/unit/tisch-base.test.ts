/*
 * Gemeinsame Teile der Szenen (src/native/tisch/base.ts) und der Weg einer Eingabe bis zum Spiel (./index.ts), soweit
 * sie für jedes Spiel gelten: Bild ohne Decknummer, Zähler bis zur Enthüllung, zwei Beschriftungen, Knöpfe außer der
 * Reihe samt Rückfrage, Wurf per Wischen und, seit W81, Meldungen, Chat, Emotes und Würfe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { toBot } from '../../src/game/flow';
import { addBot, addPlayer, newState } from '../../src/game/state';
import type { Card, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { TISCH } from '../../src/content/texts/tisch';
import { RESULT } from '../../src/content/texts/ui-docs';
import { barOf, card, type Geste, type J, KANN, newBuilt, own, seatOf, symOf } from '../../src/native/tisch/base';
import { durak } from '../../src/native/tisch/durak';
import { command, flush, start, TISCH_STATE } from '../../src/native/tisch/index';
import { meldungOf } from '../../src/native/tisch/meldung';
import { App, watch } from '../../src/ui/app';
import { emit } from '../../src/ui/feedback';
import { liveFx } from '../../src/ui/livefx';
import { rematchLine } from '../../src/ui/render/rematch';
import { botsOnlyHTML } from '../../src/ui/render/result';
import { hostLook } from '../../src/ui/look';
import { setPref } from '../../src/ui/prefs';
import { turnToneNow } from '../../src/ui/sound';
import { twoLabel } from '../../src/ui/table/bar';
import { rngF } from './helpers';

/** Name eines Zeichens, wie ihn eine App mit diesen Fähigkeiten bekommt */
const mitKann = (kann: string[], ch: string): string | undefined => {
  KANN.clear();
  kann.forEach((k) => KANN.add(k));
  const name = symOf(ch);
  KANN.clear();
  return name;
};

it('Zeichen großer Meldungen: neue Namen, ältere Apps behalten Medaille und Bombe', () => {
  const neu = {
    '🥇': 'gold',
    '💥': 'knall',
    '✅': 'fertig',
    '🏁': 'flagge',
    '⚔️': 'schwerter',
    '🛡️': 'schild',
    '💤': 'schlaf',
  };
  for (const [ch, name] of Object.entries(neu)) expect(mitKann(['vomTisch', 'knall'], ch), ch).toBe(name);
  expect(mitKann(['vomTisch'], '🥇')).toBe('medaille');
  expect(mitKann(['vomTisch'], '💥')).toBe('bombe');
  // Die beste Hand bei Schnautz und die Bombe bleiben, was sie sind
  expect(mitKann(['knall'], '🏅')).toBe('medaille');
  expect(mitKann(['knall'], '💣')).toBe('bombe');
});

const doAct = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/dispatch', () => ({ doAct }));

let st: State;
const view = (): View => viewFor(st, 'h');

beforeEach(() => {
  const rng = rngF(7);
  st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'durak' }, rng);
  addPlayer(st, 'a', 'Ben');
  addPlayer(st, 'b', 'Lena');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  Object.assign(App, { me: 'h', role: 'host', zerHide: '', busy: false });
  doAct.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  command({ t: 'tisch', an: false });
  TISCH_STATE.gesten.clear();
  Object.assign(App, { me: '', role: null, zerHide: '', view: null, busy: false });
});

const tools = (wahl?: string) => ({ fail: vi.fn(), mine: vi.fn(), wahl });

describe('Gemeinsame Teile der Szenen', () => {
  it('nennt das Bild einer Karte aus dem zweiten Deck ohne Decknummer, die Kennung behält sie', () => {
    const c = card('up:H9:2', 'H9:2' as Card, false);
    expect(c).toMatchObject({ id: 'up:H9:2', bild: 'H9' });
    expect(card('hand:S10', 'S10', false).bild).toBe('S10');
  });

  it('zieht bis zur Enthüllung nur das neue Mal ab, statt den Zähler ganz wegzulassen', () => {
    const p = st.players[1];
    const marken = (dkc: number, hide: boolean): unknown => {
      p.dkc = dkc;
      App.zerHide = hide ? p.id : '';
      return seatOf(view(), p, null, { zonen: [], sag: '', lose: 'clown', wieOft: (n) => `${n}-mal` }).marken;
    };
    expect(marken(3, false)).toEqual([{ symbol: 'clown', zahl: 3, text: '3-mal' }]);
    expect(marken(3, true)).toEqual([{ symbol: 'clown', zahl: 2, text: '2-mal' }]);
    expect(marken(1, true)).toBeUndefined();
  });

  it('nennt an jedem fremden Platz die Gerätekennung zum Melden und Blockieren (W86)', () => {
    const [ME, BEN, LENA] = ['aa', 'bb', 'cc'].map((x) => x.repeat(8));
    act(st, 'h', { type: 'tolobby' }, rngF(3));
    addBot(st, rngF(3));
    expect(act(st, 'h', { type: 'start' }, rngF(3))).toBeNull();
    const [mia, ben, lena, ki] = st.players;
    const dev = (): unknown[] => {
      const v = view();
      return v.players.map((p) => seatOf(v, p, null, { zonen: [], sag: '', lose: 'clown' }).dev);
    };
    // Ohne bekanntes Gerät leer: Melden geht trotzdem, Blockieren nicht. Bei der KI immer leer, am eigenen Platz nie
    expect(dev()).toEqual([undefined, '', '', '']);
    Object.assign(mia, { dh: ME });
    Object.assign(ben, { dh: BEN });
    Object.assign(lena, { dh: LENA });
    expect(dev()).toEqual([undefined, BEN, LENA, '']);
    // Wer gegangen ist, bleibt meldbar, obwohl die KI für ihn spielt
    toBot(st, lena.id, rngF(1));
    expect(lena).toMatchObject({ bot: true, left: true });
    expect(dev()).toEqual([undefined, BEN, LENA, '']);
    // Eine Kennung an einer echten KI (gibt es nicht, der Gastgeber könnte sie schicken) zählt nicht
    ki.dh = BEN;
    expect(dev()[3]).toBe('');
    // An offenen Tischen genauso
    st.rules.open = true;
    expect(dev()).toEqual([undefined, BEN, LENA, '']);
  });

  it('trennt lange und kurze Beschriftung', () => {
    const b = newBuilt();
    const btn = { act: 'x', label: twoLabel('Alle 3 wählen', 'Alle 3'), intent: 'alt', ok: true, cls: '' } as const;
    const l = barOf(view(), b, [btn], () => () => {});
    expect((l?.knoepfe as J[])[0]).toMatchObject({ id: 'x', text: 'Alle 3 wählen', kurz: 'Alle 3' });
    // Der Vorlesename ist kein sichtbarer Text
    const to = barOf(view(), b, [{ ...btn, label: '→ Ben', aria: 'Schieben an Ben' }], () => () => {});
    expect((to?.knoepfe as J[])[0]).toMatchObject({ text: '→ Ben', sag: 'Schieben an Ben' });
  });

  it('nennt die Zahl der Tipps mit Wort, im Etikett und vorgelesen', () => {
    Object.assign(st.dk!, { finished: ['h'], att: 'b', def: 'b' });
    st.dk!.P.h = [];
    expect(act(st, 'h', { type: 'shbet', on: 'a' })).toBeNull();
    const ben = (durak.build(view()).szene.plaetze as J[]).find((p) => p.id === 'a')!;
    expect(ben.etikett).toEqual({ text: TISCH.tips(1), art: 'tipp' });
    expect(ben.sag).toContain(TISCH.tips(1));
    // Einzahl und Mehrzahl unterscheiden sich in beiden Sprachen
    for (const f of [TISCH.tips, TISCH.bito, (n: number) => TISCH.deck(n, '')])
      expect(f(1)).not.toBe(f(2).replace('2', '1'));
  });

  it('Blatt: kurze Knopftexte, die Revanche steht an der Stelle des Spruchs', () => {
    st.phase = 'over';
    Object.assign(st.dk!, { durak: 'h', finished: ['a', 'b'], table: [], P: { h: ['SK'], a: [], b: [] } });
    st.winner = 'a';
    st.reigns = { ...st.reigns, durak: { win: 'a', lose: 'h' } } as State['reigns'];
    st.result = { reason: 'durak', ranking: ['a', 'b'], durak: 'h', names: {} } as State['result'];
    st.rematch = { game: st.games, can: ['h'], by: null } as unknown as State['rematch'];
    const blatt = (): J => durak.build(view()).szene.ergebnis as J;
    const knoepfe = (): [unknown, unknown][] => ((blatt().leiste as J).knoepfe as J[]).map((k) => [k.id, k.kurz]);
    expect(knoepfe()).toEqual([
      ['lobbynow', RESULT.toLobbyShort],
      ['ready', RESULT.again],
      ['rematch', undefined],
    ]);
    expect(blatt().spruch).toEqual({ text: own(rematchLine(view())), gut: false });
    st.rematch!.by = 'h';
    st.players[0].ready = true;
    expect((blatt().spruch as J).text).toBe(own(rematchLine(view())));
    expect(knoepfe()).toEqual([
      ['lobbynow', RESULT.toLobbyShort],
      ['force', RESULT.forceShort],
    ]);
    // W100: Um Coins wartet die Uhr, nicht der Gastgeber
    st.rules.stake = 100;
    expect(knoepfe()).toEqual([['lobbynow', RESULT.toLobbyShort]]);
  });

  it('bringt „Für X spielen“ in die Leiste, auch ohne eigene Knöpfe, gesperrt mit Grund', () => {
    const b = newBuilt();
    const quick = (lock: string): string =>
      `<button class="btn ghost small" data-act="skip"${lock}><span class="qlbl">Für Ben &amp; Co spielen</span></button>`;
    const l = barOf(view(), b, [], () => () => {}, { quick: quick('') });
    expect(l?.knoepfe).toEqual([
      { id: 'skip', text: 'Für Ben & Co spielen', kurz: 'Los', art: 'neben', ok: true, ausserReihe: true },
    ]);
    // Ohne Zugzeit steht dort der Name, die Kurzform sagt dann, was der Knopf tut
    st.rules.turnSecs = 0;
    const ohne = barOf(view(), newBuilt(), [], () => () => {}, { quick: quick('') });
    expect((ohne?.knoepfe as J[])[0]).toMatchObject({ kurz: 'Weiterspielen' });
    b.hits.get('skip')?.(view(), tools());
    expect(doAct).toHaveBeenCalledWith({ type: 'skip' });
    const zu = barOf(view(), b, [], () => () => {}, {
      quick: quick(' aria-disabled="true" aria-description="Gleich."'),
    });
    expect((zu?.knoepfe as J[])[0]).toMatchObject({ ok: false, grund: 'Gleich.' });
    expect(barOf(view(), b, [], () => () => {})).toBeUndefined();
  });

  it('bietet dem Gastgeber Vorspulen, Neue Partie und Zur Lobby, wenn nur noch KIs spielen, die letzten zwei mit Rückfrage', () => {
    for (const p of st.players.slice(1)) p.bot = true;
    st.dk!.finished = ['h'];
    const v = view();
    const b = newBuilt();
    const l = barOf(v, b, [], () => () => {}, { quick: botsOnlyHTML(v, true) });
    expect((l?.knoepfe as J[]).map((k) => k.id)).toEqual(['betopen', 'ffwd', 'restart', 'lobbynow']);
    // In der Spielshow brächen die letzten zwei das laufende Spiel ab
    const show = { ...v, eve: [0, 1, 1, 1] } as View;
    const s = barOf(show, newBuilt(), [], () => () => {}, { quick: botsOnlyHTML(show, true) });
    expect((s?.knoepfe as J[]).map((k) => k.id)).toEqual(['betopen', 'ffwd']);
    // Die Zeile neben den Knöpfen steht am eigenen Platz
    const zeile = (durak.build(v).szene.hinweis as J).text;
    expect(zeile).toBeTruthy();
    expect(own(botsOnlyHTML(v, true))).toContain(zeile);
    const zurLobby = (l?.knoepfe as { auswahl?: { titel: string; optionen: { id: string }[] } }[])[3];
    expect(zurLobby.auswahl?.titel).toBeTruthy();
    const ja = zurLobby.auswahl?.optionen[0].id;
    // Ohne bestätigte Option passiert nichts, auch nicht mit einer erfundenen
    b.hits.get('lobbynow')?.(v, tools());
    b.hits.get('lobbynow')?.(v, tools('nein'));
    expect(doAct).not.toHaveBeenCalled();
    b.hits.get('lobbynow')?.(v, tools(ja));
    expect(doAct).toHaveBeenCalledWith({ type: 'tolobby' });
  });
});

describe('Dreimal Zeit um', () => {
  it('Wer weg ist, bekommt statt der Knöpfe nur „Ich bin wieder da“, auch während sperre', () => {
    st.players[0].away = true;
    const b = durak.build(view());
    expect((b.szene.leiste as J).knoepfe).toEqual([
      { id: 'here', text: 'Ich bin wieder da', art: 'los', ok: true, ausserReihe: true },
    ]);
    expect(b.szene.hinweis).toEqual({ text: 'Die KI spielt für dich.' });
    const t = tools();
    b.hits.get('here')?.(view(), t);
    expect(t.mine).toHaveBeenCalledWith('here');
    expect(doAct).toHaveBeenCalledWith({ type: 'here' });
    // Für alle anderen ändert sich nichts
    st.players[0].away = undefined;
    st.players[1].away = true;
    expect(JSON.stringify(durak.build(view()).szene)).not.toContain('"here"');
  });
});

describe('Tippen, wer Durak wird', () => {
  const scene = (): { s: J; b: ReturnType<typeof durak.build> } => {
    const b = durak.build(view());
    return { s: b.szene, b };
  };

  it('steht bei allen, die fertig sind, mit den Leuten, die noch spielen, und schickt den Tipp', () => {
    expect(JSON.stringify(scene().s)).not.toContain('betopen');
    st.dk!.finished = ['h'];
    st.dk!.P.h = [];
    const { s, b } = scene();
    const k = ((s.leiste as J).knoepfe as J[]).find((x) => x.id === 'betopen');
    expect(k).toMatchObject({ art: 'los', ok: true, ausserReihe: true });
    expect(k?.text).toContain('Durak');
    const { titel, optionen } = k?.auswahl as {
      titel: string;
      optionen: { id: string; text: string; zusatz: string }[];
    };
    expect(titel).toBe('Wer wird Durak?');
    expect(optionen.map((o) => [o.id, o.text])).toEqual([
      ['a', 'Ben'],
      ['b', 'Lena'],
    ]);
    expect(optionen[0].zusatz).toMatch(/\d/);
    b.hits.get('betopen')?.(view(), tools());
    expect(doAct).not.toHaveBeenCalled();
    const t = tools('b');
    b.hits.get('betopen')?.(view(), t);
    expect(t.mine).toHaveBeenCalledWith('shbet');
    expect(doAct).toHaveBeenCalledWith({ type: 'shbet', on: 'b' });
  });

  it('zeigt nach dem Tipp die Zeile statt des Knopfs', () => {
    st.dk!.finished = ['h'];
    st.dk!.P.h = [];
    expect(act(st, 'h', { type: 'shbet', on: 'b' })).toBeNull();
    const { s } = scene();
    expect(JSON.stringify(s)).not.toContain('betopen');
    expect((s.hinweis as J).text).toContain('Lena');
    expect(JSON.stringify(s)).not.toMatch(/<\/?[a-z]/);
  });
});

describe('W81: Meldungen', () => {
  const cue = (level: 'small' | 'mid' | 'big') => ({ level, kind: 'dkpickup' });

  it('nennt den Namen im Satz, für mich in der Du-Form', () => {
    App.view = view();
    const m = { text: 'nimmt 7 Karten 💥', mine: 'nimmst 7 Karten' };
    expect(meldungOf(cue('mid'), { ...m, pid: 'a', taunt: 'Guten Appetit.' })).toEqual({
      e: 'meldung',
      stufe: 'mittel',
      art: 'dkpickup',
      platz: 'a',
      text: 'Ben nimmt 7 Karten',
      spruch: 'Guten Appetit.',
    });
    expect(meldungOf(cue('small'), { ...m, pid: 'h' }).text).toBe('Du nimmst 7 Karten');
    // W131: Danebengegriffen, der Platz wackelt
    expect(meldungOf(cue('small'), { ...m, pid: 'a', miss: true })).toMatchObject({ platz: 'a', daneben: true });
  });

  it('gibt nur großen Meldungen Titel, Unterzeile, Zeichen und Farbe, als Klartext und geklemmt', () => {
    App.view = view();
    const m = {
      text: 'Bombe!',
      icon: '💣',
      tone: 'red' as const,
      title: 'Bombe von <b>Ben &amp; Co</b>!',
      sub: '<span>Vier Zehner.</span><span class="tt">Autsch.</span>',
      ms: 99999,
    };
    expect(meldungOf(cue('big'), m)).toEqual({
      e: 'meldung',
      stufe: 'gross',
      art: 'dkpickup',
      text: 'Bombe!',
      titel: 'Bombe von Ben & Co!',
      unter: 'Vier Zehner. Autsch.',
      symbol: 'bombe',
      ton: 'red',
      dauerMs: 8000,
    });
    expect(Object.keys(meldungOf(cue('small'), m)).sort()).toEqual(['art', 'dauerMs', 'e', 'stufe', 'text']);
    expect(meldungOf(cue('big'), { text: 'Fertig' }).titel).toBe('Fertig');
    expect(['⭐', '🎯', '🙈'].map((icon) => meldungOf(cue('big'), { text: 'x', icon }).symbol)).toEqual([
      'stern',
      'treffer',
      'niete',
    ]);
  });

  it('sagt, was der Vorleser zu Ende sagen muss', () => {
    App.view = view();
    const w = (kind: string): unknown => meldungOf({ level: 'big', kind }, { text: 'Geklopft!' }).wichtig;
    expect(['knock', 'cbcabo', 'result'].map(w)).toEqual([true, true, true]);
    expect(w('shbomb')).toBeUndefined();
  });

  it('klebt keine Sätze zusammen, auch nicht Satz und Plakette (Schnautz am Rundenende)', () => {
    const sub = 'Tom klopft mit 11 ♠️.<span class="szcqs"><span class="szcq">🛟 Du schwimmst jetzt</span></span>';
    expect(meldungOf(cue('big'), { text: 'Aufgedeckt!', sub }).unter).toBe(
      'Tom klopft mit 11 ♠️. 🛟 Du schwimmst jetzt',
    );
  });
});

describe('Eingaben aus der App', () => {
  const post = vi.fn();
  const emote = vi.fn();
  let chat: object[] = [];
  /** Die App zeigt diese Partie als Szene */
  function on(): void {
    vi.stubGlobal('document', { querySelector: () => null, hidden: false });
    vi.useFakeTimers();
    post.mockReset();
    emote.mockReset();
    chat = [];
    App.view = view();
    App.code = `BASE${Math.random()}`;
    start({ post, mine: vi.fn(), v: 1, chat: () => chat, emote });
    command({ t: 'tisch', an: true, v: 1 });
    flush();
  }
  const last = (): J => (JSON.parse(String(post.mock.calls.at(-1)?.[0])) as { szene: J }).szene;

  it('lässt Knöpfe außer der Reihe auch während der Sperre durch, alles andere nicht', () => {
    st.dk!.att = 'a';
    st.dk!.def = 'b';
    st.players[1].online = false;
    on();
    const ids = ((last().leiste as J).knoepfe as J[]).map((k) => k.id);
    expect(ids).toContain('skip');
    App.busy = true;
    const sent = post.mock.calls.length;
    command({ t: 'knopf', id: 'skip' });
    expect(doAct).toHaveBeenCalledWith({ type: 'skip' });
    expect(post).toHaveBeenCalledTimes(sent);
    TISCH_STATE.hits.set('normal', () => expect.unreachable());
    command({ t: 'knopf', id: 'normal' });
    expect(post).toHaveBeenLastCalledWith(expect.objectContaining({ code: 'tisch.busy' }));
  });

  it('scheitert das Kino, geht die Szene trotzdem hinaus', () => {
    on();
    const kino = vi.spyOn(durak, 'kino').mockImplementation(() => {
      throw new Error('kaputt');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const n = post.mock.calls.length;
    st.players[1].online = false;
    App.view = view();
    flush();
    expect(kino).toHaveBeenCalled();
    expect(post).toHaveBeenCalledTimes(n + 1);
    expect(last().kino).toBeUndefined();
    kino.mockRestore();
    warn.mockRestore();
  });

  it('trägt den Chat in der Szene und schickt neue Zeilen als neue Szene', () => {
    on();
    expect(last().chat).toBeUndefined();
    chat = [{ id: 4, name: 'Ben', text: 'Na warte…', at: 1, me: false, dev: '', platz: 'a' }];
    flush();
    expect(last().chat).toEqual(chat);
    const n = post.mock.calls.length;
    flush();
    expect(post).toHaveBeenCalledTimes(n);
  });

  it('W103: Der Zug-Ton „Wenn weg“ zählt Eingaben aus der App als Tipp, tisch an nicht', () => {
    on();
    setPref('turnTone', 'away');
    vi.advanceTimersByTime(60_000);
    command({ t: 'tisch', an: true, v: 1 });
    expect(turnToneNow()).toBe(true);
    for (const x of [
      { t: 'antippen', id: 'hand:XX' },
      { t: 'ablegen', von: 'a', nach: 'b' },
      { t: 'knopf', id: 'nix' },
      { t: 'geste', art: 'wurf', id: 'nix', a: 0, v: 0 },
      { t: 'daneben' },
    ] as const) {
      command(x);
      expect(turnToneNow(), x.t).toBe(false);
      vi.advanceTimersByTime(3001);
      expect(turnToneNow(), x.t).toBe(true);
    }
  });

  it('W106: trägt das Design des Tisches, ein Wechsel bringt eine neue Szene', () => {
    on();
    expect(last().design).toBe('design.sticker');
    const n = post.mock.calls.length;
    const h = { dataset: {}, classList: { add: vi.fn(), remove: vi.fn() } };
    vi.stubGlobal('document', { querySelector: () => null, hidden: false, documentElement: h });
    hostLook('neon');
    flush();
    expect(post).toHaveBeenCalledTimes(n + 1);
    expect(last().design).toBe('design.neon');
    hostLook(null);
  });

  it('meldet Emotes, Würfe und Meldungen nur, solange die App Szenen zeigt', () => {
    on();
    const add = (e: object): View => {
      st.log.push({ n: ++st.n, ...e } as never);
      return view();
    };
    App.fxN = st.n;
    App.fxSync = false;
    App.fxQuietUntil = 0;
    liveFx(add({ k: 'emote', p: 'a', e: '😂' }));
    expect(emote).toHaveBeenCalledTimes(1);
    expect(emote.mock.calls[0][1]).toMatchObject({ k: 'emote', p: 'a', e: '😂' });
    emit({ level: 'small', kind: 'dktake' }, { pid: 'a', text: 'nimmt auf' });
    expect(post).toHaveBeenLastCalledWith(expect.objectContaining({ e: 'meldung', text: 'Ben nimmt auf' }));
    command({ t: 'tisch', an: false });
    const n = post.mock.calls.length;
    emit({ level: 'small', kind: 'dktake' }, { pid: 'a', text: 'nimmt auf' });
    liveFx(add({ k: 'emote', p: 'a', e: '😂' }));
    expect(emote).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(n);
    expect(watch.fx).toBeUndefined();
  });

  it('Meldungen zum Start aus der Lobby kommen erst nach der ersten Szene, davor verwirft die App sie', () => {
    on();
    App.view = { ...view(), phase: 'lobby' };
    flush();
    const n = post.mock.calls.length;
    st.players[1].online = false;
    App.view = view();
    const start = (): void => emit({ level: 'small', kind: 'dkdeal' }, { text: 'Trumpf ist Karo' });
    const texts = (): unknown[] => post.mock.calls.slice(n).map(([m]) => (typeof m === 'string' ? 'szene' : m));
    start();
    expect(texts()).toEqual([]);
    flush();
    expect(texts()).toEqual(['szene', expect.objectContaining({ e: 'meldung', text: 'Trumpf ist Karo' })]);
    // Zurück in der Lobby, bevor es eine Szene gab: nichts kommt nach
    App.view = { ...view(), phase: 'lobby' };
    flush();
    App.view = view();
    start();
    App.view = { ...view(), phase: 'lobby' };
    flush();
    st.players[1].online = true;
    App.view = view();
    flush();
    expect(texts()).toHaveLength(3);
  });

  it('klemmt Winkel und Schwung eines Wurfs und lässt Krummes still weg', () => {
    on();
    const go = vi.fn<Geste>();
    TISCH_STATE.gesten.set('schale', go);
    command({ t: 'geste', art: 'wurf', id: 'schale', a: 400, v: -3 });
    expect(go.mock.calls[0].slice(2)).toEqual([180, 0]);
    command({ t: 'geste', art: 'wurf', id: 'schale', a: '9', v: 3 });
    command({ t: 'geste', art: 'wurf', id: 'schale', a: 9, v: Number.NaN });
    command({ t: 'geste', art: 'wurf', id: 'anders', a: 9, v: 3 });
    command({ t: 'geste', art: 'drehen', id: 'schale', a: 9, v: 3 });
    expect(go).toHaveBeenCalledTimes(1);
    App.busy = true;
    command({ t: 'geste', art: 'wurf', id: 'schale', a: 9, v: 3 });
    expect(go).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenLastCalledWith(expect.objectContaining({ e: 'error', op: 'tisch', code: 'tisch.busy' }));
  });
});
