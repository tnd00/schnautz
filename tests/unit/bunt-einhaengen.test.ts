/*
 * Bunt: das Gerüst, ohne Kern und Tisch. Kartensatz und Prüfregel, Einstellungen, was eine Ansicht verrät und was der
 * Gast annimmt.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { buCards, buKind, isBuCard } from '../../src/game/bunt-karten';
import type { BuState } from '../../src/game/bunt-typen';
import { clockTurn } from '../../src/game/clock';
import { BU_CARD, BU_PICK_SECS, DEFAULT_RULES } from '../../src/game/constants';
import { asEvening } from '../../src/game/evening';
import { ruleTags } from '../../src/game/games';
import { registerLogic, type GameLogic } from '../../src/game/lazy-games';
import { newMomente } from '../../src/game/lazy-games';
import { countMomente } from '../../src/game/momente';
import { wheelOf } from '../../src/game/show';
import { addLog, addPlayer, migrate, newState, sanitizeRules } from '../../src/game/state';
import type { LogInput, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { asReject } from '../../src/net/protocol';
import { BU_KINDS, sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { CARD_RE, cardHTML, cardName, OWN } from '../../src/ui/cards';
import { ruleDefs } from '../../src/ui/render/gamesettings';

// Bunt gibt es erst ab 2.44.0, sonst stünde es nicht auf dem Rad
vi.mock('../../src/content/version', async (orig) => ({ ...(await orig<object>()), APP_VERSION: '9.9.9' }));

function tisch(): State {
  const st = newState('h', 'Tina');
  addPlayer(st, 'g', 'Ben');
  const c = buCards();
  st.game = 'bunt';
  st.phase = 'play';
  st.turn = 0;
  st.bu = {
    deck: c.slice(20),
    pile: c.slice(14, 20),
    P: { h: c.slice(0, 7), g: c.slice(7, 14) },
    ...{ r: 1, t: 3, n: 3, stuck: 0, start: 'h', pen: 0, ruf: [], late: [], sum: { h: 0, g: 0 } },
  };
  return st;
}

describe('Karten', () => {
  it('sind 108 verschiedene, und die Prüfregel kennt genau die 232 von „Wild“', () => {
    const c = buCards();
    expect(new Set(c).size).toBe(108);
    expect(c.every(isBuCard)).toBe(true);
    // Alles, was so ähnlich aussieht, gibt es nicht
    const chars = [...'0123456789srpawu:'];
    const alle = chars.flatMap((f) =>
      chars.flatMap((z) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((i) => [`u${f}${z}:${i}`, `u${f}:${i}`])),
    );
    expect([...new Set(alle)].filter((x) => BU_CARD.test(x)).sort()).toEqual(buCards(true).sort());
    expect(c.some((x) => CARD_RE.test(x))).toBe(false);
  });

  it('kosten auf der Hand, was der Vertrag sagt', () => {
    const c = buCards().map(buKind);
    // Zahlen 4 × 90, Zeichen und +2 24 × 20, Farbwahl und +4 8 × 50
    expect(c.reduce((n, x) => n + x.pts, 0)).toBe(360 + 480 + 400);
    expect(c.filter((x) => x.pen === 2)).toHaveLength(8);
    expect(c.filter((x) => x.pen === 4)).toHaveLength(4);
    expect(buKind('u17:1')).toEqual({ k: 'u17', f: 1, art: 'zahl', pts: 7, pen: 0 });
    expect(buKind('u4p:0')).toEqual({ k: 'u4p', f: 4, art: 'zieh', pts: 20, pen: 2 });
    expect(buKind('uw4:3')).toEqual({ k: 'uw4', art: 'wahl', pts: 50, pen: 4 });
  });
});

describe('Einstellungen', () => {
  const alles = { rounds: 3, stack: true, swap: true, draw: true, catch: false, wild: true };

  it('gehen durch, Unbekanntes und Krummes nicht, die Vorgabe bleibt heil', () => {
    expect(sanitizeRules({ bu: alles }, undefined, 'bunt').bu).toEqual(alles);
    expect(sanitizeRules({ bu: { rounds: 2, boese: 1 } }, undefined, 'bunt').bu).toEqual(DEFAULT_RULES.bu);
    expect(DEFAULT_RULES.bu).toEqual({ rounds: 1, stack: true, swap: false, draw: false, catch: true, wild: false });
  });

  it('um Coins gibt es eine Runde mit Stapeln und weder Tausch noch „Ziehen, bis es passt“, auch wenn der Einsatz später kommt', () => {
    const um = { rounds: 1, stack: true, swap: false, draw: false, catch: true, wild: false };
    expect(sanitizeRules({ open: true, stake: 100, bu: alles }, undefined, 'bunt').bu).toEqual(um);
    const vorher = sanitizeRules({ open: true, bu: alles }, undefined, 'bunt');
    expect(vorher.bu).toEqual(alles);
    const jetzt = sanitizeRules({ stake: 100 }, vorher, 'bunt');
    expect(jetzt.bu).toEqual(um);
    // Am Tisch um Coins lässt sich das Stapeln auch nicht mehr ausschalten
    expect(sanitizeRules({ bu: { stack: false } }, jetzt, 'bunt').bu).toEqual(um);
    const punkte = (r: State['rules']) => ruleDefs(r, 'bunt').map((d) => [d.key, d.on, !!d.lock]);
    expect(punkte(jetzt)).toEqual([
      ['wild', false, true],
      ['stack', true, true],
      ['swap', false, true],
      ['draw', false, true],
      ['catch', true, true],
    ]);
    // Mit „Wild“ wird immer gestapelt
    expect(punkte(vorher).filter(([, , fest]) => fest)).toEqual([['stack', true, true]]);
  });

  it('„Erwischen“ ist zuerst an, das Ausschalten heißt fürs Verzeichnis genau `bu.catch=0`', () => {
    const tags = (bu: object): string[] => ruleTags(sanitizeRules({ bu }, undefined, 'bunt'), 'bunt');
    expect(tags({})).toEqual([]);
    expect(tags({ catch: false })).toEqual(['bu.catch=0']);
    expect(tags({ catch: false, stack: false })).toEqual(['bu.stack=0', 'bu.catch=0']);
  });

  it('fehlen in älteren Ständen und kommen dann aus der Vorgabe', () => {
    const st = newState('h', 'Tina');
    delete (st.rules as Partial<State['rules']>).bu;
    migrate(st);
    expect(st.rules.bu).toEqual(DEFAULT_RULES.bu);
  });
});

describe('Ansicht', () => {
  it('trägt ohne das Stück des Spiels keine einzige Karte hinaus', () => {
    const v = viewFor(tisch(), 'g');
    expect(v.bu).toBeUndefined();
    expect(JSON.stringify(v)).not.toMatch(/u[1-4w]/);
  });

  it('nimmt der Gast mit bis zu 107 Karten auf einer Hand an, fremde Karten und Farben nicht', () => {
    const c = buCards();
    const view = (bu: object): View => ({
      ...JSON.parse(JSON.stringify(viewFor(tisch(), 'g'))),
      bu: { ...tisch().bu, deck: 0, pile: [c[107]], piles: 1, P: { h: 3, g: c.slice(0, 107) }, ...bu },
    });
    expect(sanitizeView(view({}))).toBe(true);
    expect(sanitizeView(view({ wish: 4, drew: true, pick: true }))).toBe(true);
    for (const bu of [
      { pile: ['C7'] },
      { pile: ['u57:0'] },
      { P: { h: 3, g: ['u10:2'] } },
      { drew: 'HA' },
      { wish: 5 },
      { wish: '1' },
      // Ein Stapel mit Karten statt einer Zahl
      { deck: c.slice(0, 3) },
    ])
      expect(sanitizeView(view(bu)), JSON.stringify(bu)).toBe(false);
  });

  it('nimmt der Gast mit jeder Logart unverändert an, krumme Werte darin nicht', () => {
    const v = (...log: object[]): View => ({
      ...JSON.parse(JSON.stringify(viewFor(tisch(), 'g'))),
      log: log.map((e, i) => ({ n: i + 1, ...e })),
    });
    const alle = [
      { k: 'budeal', r: 1, start: 'h', top: 'u15:0' },
      { k: 'buplay', p: 'h', c: 'u1r:0', rev: true },
      { k: 'buplay', p: 'h', c: 'uw4:3', pen: 6, last: true, auto: true },
      ...[1, 2, 3, 4].map((f) => ({ k: 'buwish', p: 'g', f, auto: true })),
      { k: 'budraw', p: 'g', cnt: 6, must: true },
      { k: 'busit', p: 'g' },
      { k: 'bupass', p: 'g' },
      { k: 'bumix', cnt: 60 },
      { k: 'buruf', p: 'h' },
      { k: 'buforgot', p: 'h', cnt: 2 },
      { k: 'buswap', p: 'h', to: 'g', auto: true },
      { k: 'bugive', p: 'h' },
      { k: 'buout', p: 'h', four: true },
      { k: 'bustop', how: 'stuck' },
      { k: 'buscore', r: 1, by: 'h', pts: { h: 0, g: 70 }, sum: { h: 0, g: 70 } },
      { k: 'buend', p: 'g', w: 'h', again: true },
    ];
    expect([...new Set(alle.map((e) => e.k))].sort()).toEqual([...BU_KINDS].sort());
    const s = v(...alle);
    expect(sanitizeView(s)).toBe(true);
    expect(s.log).toEqual(v(...alle).log);
    for (const e of [
      { k: 'buwish', p: 'g', f: 5 },
      { k: 'buwish', p: 'g', f: 'n1' },
      { k: 'buplay', p: 'g', c: 'H7' },
      { k: 'budeal', r: 1, start: 'h', top: '<b>' },
      { k: 'bustop', how: 'boese' },
    ])
      expect(sanitizeView(v(e)), JSON.stringify(e)).toBe(false);
  });

  it('gibt bei der Übergabe den ganzen Stand weiter', () => {
    const st = JSON.parse(JSON.stringify(tisch())) as State;
    expect(sanitizeState(st)).toBe(true);
    expect(st.bu).toEqual(tisch().bu);
  });
});

it('Ein Grund darf eigene Karten und eine Farbe nennen, aber keine erfundenen', () => {
  expect(asReject({ e: 'bu.noMatch', a: { top: 'u17:0', f: 2 } })).toEqual({
    e: 'bu.noMatch',
    a: { top: 'u17:0', f: 2 },
  });
  expect(asReject({ e: 'bu.noMatch', a: { top: 'u97:0' } })).toBeNull();
  expect(asReject({ e: 'bu.wish', a: { f: 5 } })).toBeNull();
});

it('Fürs Aussuchen von Farbe und Person gibt es Zeit dazu, die Uhr beginnt nicht neu', () => {
  const uhr = (more: Partial<BuState>) => {
    const st = tisch();
    Object.assign(st.bu!, more);
    const { key, extra } = clockTurn(st)!;
    return { key, extra };
  };
  const { key } = uhr({});
  expect(uhr({})).toEqual({ key, extra: 0 });
  expect(uhr({ pick: true })).toEqual({ key, extra: BU_PICK_SECS * 1000 });
  expect(uhr({ seat: true })).toEqual({ key, extra: BU_PICK_SECS * 1000 });
});

describe('Vorderseite auf der Hand', () => {
  const leer = OWN.face;
  afterEach(() => void (OWN.face = leer));

  it('ist bis zum Laden des Stücks der Rücken, danach das Bild des Spiels, normale Karten bleiben gleich', () => {
    const herz = cardHTML('H7', { key: 'hand:H7' });
    expect(cardHTML('u17:0', { key: '' })).toContain('card back');
    expect(cardHTML('u17:0')).not.toContain('u17');
    OWN.face = (c) => (isBuCard(c) ? { cls: 'bu f1', html: '<b>7</b>', name: 'Farbe 1, 7' } : null);
    const eigen = cardHTML('u17:0', { key: 'hand:u17:0', act: 'bucard', i: 0, sel: true });
    expect(eigen).toContain('class="card bu f1 sel"');
    expect(eigen).toContain('aria-label="Farbe 1, 7"');
    expect(eigen).toContain('<b>7</b>');
    expect(eigen).not.toMatch(/data-[rs]="/);
    expect(cardHTML('u17:0', 'gb')).toContain('class="card bu f1 gb"');
    expect(cardName('u17:0')).toBe('Farbe 1, 7');
    expect(cardHTML('u97:0', { key: '' })).toContain('card back');
    expect(cardHTML('H7', { key: 'hand:H7' })).toBe(herz);
  });
});

describe('Spielshow', () => {
  const eigene = { rounds: 3, stack: true, swap: true, draw: true, catch: false, wild: true };

  it('spielt Bunt mit der Vorgabe, danach gelten wieder die Regeln des Tisches', () => {
    registerLogic('bunt', {} as GameLogic);
    const st = newState('h', 'Tina');
    addPlayer(st, 'g', 'Ben');
    st.rules.bu = { ...eigene };
    expect(act(st, 'h', { type: 'show', of: 3 })).toBeNull();
    const w = wheelOf(st);
    const sum = w.reduce((n, f) => n + f[1], 0);
    const vor = w
      .slice(
        0,
        w.findIndex(([g]) => g === 'bunt'),
      )
      .reduce((n, f) => n + f[1], 0);
    expect(act(st, 'h', { type: 'spin' }, () => (vor + 0.5) / sum)).toBeNull();
    expect(st.evening!.show!.next).toBe('bunt');
    expect(st.rules.bu).toEqual(DEFAULT_RULES.bu);
    // Der Stand übersteht Speichern und Übergabe
    migrate(st);
    expect(st.evening!.show!.keep).toEqual(eigene);
    expect(act(st, 'h', { type: 'show', of: 0 })).toBeNull();
    expect(st.rules.bu).toEqual(eigene);
  });

  it('nimmt krumme gemerkte Regeln nicht an', () => {
    const show = {
      of: 3,
      at: 'rad',
      done: [],
      dreh: 1,
      next: 'bunt',
      keep: { rounds: 9, stack: 'ja', swap: true, x: 1 },
    };
    const ev = asEvening({ since: 0, games: 0, starts: 0, rows: [], show });
    expect(ev!.show!.keep).toEqual({ ...DEFAULT_RULES.bu, swap: true });
  });
});

describe('Momente', () => {
  /** Ein Zug: `p` hat ihn geschickt (null für KI und Uhr), danach hält `voll` so viele Karten */
  const lauf = (rules: Partial<State['rules']['bu']>, zuege: [string | null, LogInput[], number?][]) => {
    const st = tisch();
    st.rules.bu = { ...DEFAULT_RULES.bu, ...rules };
    st.mo = newMomente(st.n);
    for (const [p, log, voll] of zuege) {
      if (voll) st.bu!.P.h = buCards().slice(0, voll);
      log.forEach((e) => addLog(st, e));
      countMomente(st, p, 0);
    }
    return st.mo.n;
  };
  const leg = (p: string, pen?: number): LogInput => ({ k: 'buplay', p, c: 'u1p:0', ...(pen ? { pen } : {}) });
  const nimm = (p: string, cnt: number): LogInput => ({ k: 'budraw', p, cnt, must: true });

  it('kette: Jemand zieht mindestens acht auf meine eigene Ziehkarte', () => {
    expect(
      lauf({}, [
        ['g', [leg('g', 6)]],
        ['h', [leg('h', 8)]],
        ['g', [nimm('g', 8)]],
      ]),
    ).toEqual({ h: { kette: 1 } });
    expect(
      lauf({}, [
        ['h', [leg('h', 6)]],
        ['g', [nimm('g', 6)]],
      ]),
    ).toEqual({});
    // Legt die Uhr oder die KI, gehört sie niemandem, auch nicht der Person davor
    expect(
      lauf({}, [
        ['h', [leg('h', 6)]],
        [null, [leg('g', 8)]],
        ['h', [nimm('h', 8)]],
      ]),
    ).toEqual({});
  });

  it('vier und umgedreht: mit einer +4 gewonnen, und mit 10 Karten auf der Hand noch gewonnen', () => {
    const aus: LogInput = { k: 'buout', p: 'h' };
    const voll: [string | null, LogInput[], number?] = ['h', [{ k: 'budraw', p: 'h', cnt: 1 }], 10];
    expect(lauf({}, [['h', [leg('h', 4), nimm('g', 4), { ...aus, four: true } as LogInput]]])).toEqual({
      h: { vier: 1 },
    });
    expect(lauf({}, [voll, ['h', [aus]]])).toEqual({ h: { umgedreht: 1 } });
    expect(
      lauf({}, [
        ['h', [{ k: 'budraw', p: 'h', cnt: 1 }], 9],
        ['h', [aus]],
      ]),
    ).toEqual({});
    // Mit Händetausch wäre es geschenkt, eine neue Runde beginnt von vorn, und die KI gewinnt nichts für mich
    expect(lauf({ swap: true }, [voll, ['h', [aus]]])).toEqual({});
    expect(lauf({ wild: true }, [voll, ['h', [aus]]])).toEqual({});
    expect(lauf({}, [voll, ['h', [{ k: 'budeal', r: 2, start: 'g', top: 'u15:0' }], 7], ['h', [aus]]])).toEqual({});
    expect(lauf({}, [voll, [null, [aus]]])).toEqual({});
  });
});
