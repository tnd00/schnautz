/*
 * Bunt: das Gerüst, ohne Kern und Tisch. Kartensatz und Prüfregel, Einstellungen, was eine Ansicht verrät und was der
 * Gast annimmt.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { buCards, buKind, isBuCard } from '../../src/game/bunt-karten';
import type { BuState } from '../../src/game/bunt-typen';
import { clockTurn } from '../../src/game/clock';
import { BU_CARD, BU_PICK_SECS, DEFAULT_RULES } from '../../src/game/constants';
import { addPlayer, migrate, newState, sanitizeRules } from '../../src/game/state';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { asReject } from '../../src/net/protocol';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { CARD_RE, cardHTML, cardName, OWN } from '../../src/ui/cards';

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
  it('sind 108 verschiedene und die Prüfregel kennt genau diese', () => {
    const c = buCards();
    expect(new Set(c).size).toBe(108);
    expect(c.every(isBuCard)).toBe(true);
    // Alles, was so ähnlich aussieht, gibt es nicht
    const chars = [...'0123456789srpwu:'];
    const alle = chars.flatMap((f) =>
      chars.flatMap((z) => [0, 1, 2, 3, 4, 5].flatMap((i) => [`u${f}${z}:${i}`, `u${f}:${i}`])),
    );
    expect([...new Set(alle)].filter((x) => BU_CARD.test(x)).sort()).toEqual(c.sort());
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
  const alles = { rounds: 3, stack: false, swap: true, draw: true };

  it('gehen durch, Unbekanntes und Krummes nicht, die Vorgabe bleibt heil', () => {
    expect(sanitizeRules({ bu: alles }, undefined, 'bunt').bu).toEqual(alles);
    expect(sanitizeRules({ bu: { rounds: 2, boese: 1 } }, undefined, 'bunt').bu).toEqual(DEFAULT_RULES.bu);
    expect(DEFAULT_RULES.bu).toEqual({ rounds: 1, stack: true, swap: false, draw: false });
  });

  it('um Coins gibt es eine Runde und weder Tausch noch „Ziehen, bis es passt“, auch wenn der Einsatz später kommt', () => {
    const um = { rounds: 1, stack: false, swap: false, draw: false };
    expect(sanitizeRules({ open: true, stake: 100, bu: alles }, undefined, 'bunt').bu).toEqual(um);
    const vorher = sanitizeRules({ open: true, bu: alles }, undefined, 'bunt');
    expect(vorher.bu).toEqual(alles);
    expect(sanitizeRules({ stake: 100 }, vorher, 'bunt').bu).toEqual(um);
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
      { P: { h: 3, g: ['u10:1'] } },
      { drew: 'HA' },
      { wish: 5 },
      { wish: '1' },
      // Ein Stapel mit Karten statt einer Zahl
      { deck: c.slice(0, 3) },
    ])
      expect(sanitizeView(view(bu)), JSON.stringify(bu)).toBe(false);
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
