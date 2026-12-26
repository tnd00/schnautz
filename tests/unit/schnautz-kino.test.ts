/*
 * Schnautz-Rundenende (2.11) ohne DOM: Handwert kurz, Banner mit einer Zeile und zusammengefassten Folgen,
 * Wertplakette am Platz, Vorrunde aus dem Verlauf und welcher Spruchtopf zur Lage passt.
 */
import { describe, expect, it } from 'vitest';
import type { HandValue, LifeChange, LogEntry, SchnautzResult } from '../../src/game/types';
import { TAUNTS } from '../../src/content/taunts';
import kinoTaunts from '../../src/content/taunts/schnautz-kino.json' with { type: 'json' };
import { bannerOf, fmtHand, plaqueText, prevLosers, tauntOf } from '../../src/ui/schnautz/lines';

const hv = (v: number, suit: HandValue['suit'] = 'D', kind: HandValue['kind'] = 'normal'): HandValue => ({
  v,
  kind,
  suit,
});

const NAMES: Record<string, string> = { u: 'Uschi', k: 'Kalle', h: 'Hotte', t: 'Trudi', me: 'Ich' };
const nm = (id: string) => (id === 'me' ? 'du' : NAMES[id]);

function res(o: Partial<SchnautzResult> & { vals: SchnautzResult['vals'] }): SchnautzResult {
  return { reason: 'knock', by: null, knocker: null, hands: {}, losers: [], changes: {}, round: 2, ...o };
}

const life = (n = 1): LifeChange => ({ n, to: 'life' });

describe('Handwert kurz', () => {
  it('Zahl mit Farbe, halbe Punkte, 31 und Feuer', () => {
    expect(fmtHand(hv(29))).toBe('29 ♦');
    expect(fmtHand(hv(19, 'C'), false)).toBe('19');
    expect(fmtHand(hv(30.5, null, 'drei'))).toBe('30½');
    expect(fmtHand(hv(31, 'H', 'schnautz'))).toBe('31');
    expect(fmtHand(hv(33, null, 'feuer'))).toBe('33');
    expect(fmtHand(undefined)).toBe('');
  });
});

describe('Banner am Rundenende', () => {
  it('Klopfen: Zeichen gehört dem Ereignis, eine Zeile, die Folge als Plakette', () => {
    const r = res({
      knocker: 'u',
      vals: { u: hv(29), k: hv(19, 'C'), me: hv(28, 'H') },
      losers: ['k'],
      changes: { k: life() },
    });
    const b = bannerOf(r, nm, 'me');
    expect(b).toMatchObject({ icon: '🃏', title: 'Aufgedeckt!', tone: '' });
    expect(b.line).toBe('Uschi klopft mit 29 ♦, Kalle hat nur 19 ♣.');
    expect(b.plaques).toEqual(['💔 Kalle verliert ein Leben']);
  });

  it('eigene Folge zuerst und persönlich, „du“ klein in der Zeile', () => {
    const r = res({
      knocker: 'u',
      vals: { u: hv(29), me: hv(19, 'C') },
      losers: ['me'],
      changes: { me: { n: 1, to: 'swim' } },
    });
    const b = bannerOf(r, nm, 'me');
    expect(b.line).toBe('Uschi klopft mit 29 ♦, du hast nur 19 ♣.');
    expect(b.plaques).toEqual(['🛟 Du schwimmst jetzt']);
    expect(bannerOf({ ...r, changes: { me: life() } }, nm, 'me').plaques).toEqual(['💔 Ein Leben weg']);
  });

  it('erwischter Klopfer und mehrere Verlierer mit gleicher Folge stehen zusammen', () => {
    const r = res({
      knocker: 'me',
      vals: { me: hv(19, 'C'), h: hv(19, 'S'), t: hv(19, 'H'), u: hv(25) },
      losers: ['me', 'h', 't'],
      changes: { me: life(2), h: life(), t: life() },
    });
    const b = bannerOf(r, nm, 'me');
    expect(b.line).toBe('Du klopfst mit 19 ♣ und hast am wenigsten, Hotte und Trudi haben genauso wenig.');
    expect(b.plaques).toEqual(['💔 Zwei Leben weg', '💔 Hotte und Trudi verlieren je ein Leben']);
    const other = bannerOf(
      res({ ...r, knocker: 'u', losers: ['h', 't'], changes: { h: life(), t: life() } }),
      nm,
      'me',
    );
    expect(other.line).toBe('Uschi klopft mit 25 ♦, Hotte und Trudi haben nur 19.');
  });

  it('Unter 21 zahlt mit: Verlieren verschiedene Werte, nennt die Zeile keinen als kleinsten', () => {
    const r = res({
      knocker: 'u',
      vals: { u: hv(29), h: hv(19, 'S'), t: hv(12, 'H') },
      losers: ['h', 't'],
      changes: { h: life(), t: life() },
    });
    const b = bannerOf(r, nm, 'me');
    expect(b.line).toBe('Uschi klopft mit 29 ♦.');
    expect(b.plaques).toEqual(['💔 Hotte und Trudi verlieren je ein Leben']);
  });

  it('Feuer: Zeile ohne festen Satz, Folgen aus changes, Untergang immer genannt', () => {
    const r = res({
      reason: 'feuer',
      by: 'u',
      vals: { u: hv(33, null, 'feuer'), k: hv(20), h: hv(21), t: hv(22), me: hv(23) },
      losers: ['k', 'h', 't', 'me'],
      changes: { k: { n: 1, to: 'out' }, h: { n: 1, to: 'swim' }, t: life(), me: life() },
    });
    const b = bannerOf(r, nm, 'me');
    expect(b).toMatchObject({ icon: '🔥', title: 'Feuer!', tone: 'red', line: 'Uschi hat drei Asse.' });
    // Mehr als zwei Plaketten: wer untergeht, mit Namen, Schwimmen und Leben weg zusammen
    expect(b.plaques).toEqual(['💔 Ein Leben weg', '🫧 Kalle geht unter', '💔 Hotte und Trudi verlieren je ein Leben']);
    const other = bannerOf({ ...r, changes: { k: { n: 1, to: 'out' }, h: { n: 1, to: 'swim' }, t: life() } }, nm, 'me');
    expect(other.plaques).toEqual(['🫧 Kalle geht unter', '💔 Hotte und Trudi verlieren je ein Leben']);
    // Zwei Folgen bleiben getrennt
    const two = bannerOf({ ...r, changes: { h: { n: 1, to: 'swim' }, t: life() } }, nm, 'me');
    expect(two.plaques).toEqual(['🛟 Hotte schwimmt jetzt', '💔 Trudi verliert ein Leben']);
    // Lange Namen oder mehr als zwei: die Zahl, auch beim Untergang
    const long = (id: string) => (id === 'me' ? 'du' : `Wolfgang-Amadeus-${id}`);
    const out = bannerOf({ ...r, changes: { k: { n: 1, to: 'out' }, h: { n: 1, to: 'out' } } }, long, 'me');
    expect(out.plaques).toEqual(['🫧 2 Leute gehen unter']);
    // Selbst mit anderen untergegangen: eine Plakette, damit das Banner bei Feuer höchstens zwei Zeilen hat
    const withMe = { me: { n: 1, to: 'out' as const }, k: { n: 1, to: 'out' as const } };
    expect(bannerOf({ ...r, changes: withMe }, nm, 'me').plaques).toEqual(['🫧 Du und Kalle gehen unter']);
    const many = { ...withMe, h: { n: 1, to: 'out' as const }, t: life() };
    expect(bannerOf({ ...r, changes: many }, nm, 'me').plaques).toEqual([
      '🫧 Du und 2 andere gehen unter',
      '💔 Trudi verliert ein Leben',
    ]);
  });

  it('31 mit Stern in Gold, Gleichstand ohne Plakette', () => {
    const r = res({
      reason: 'schnautz',
      by: 'k',
      vals: { k: hv(31, 'H', 'schnautz'), u: hv(22) },
      losers: ['u'],
      changes: { u: life() },
    });
    expect(bannerOf(r, nm, 'me')).toMatchObject({
      icon: '⭐',
      tone: 'gold',
      line: 'Kalle hat 31, Uschi hat nur 22 ♦.',
    });
    const tie = bannerOf(res({ knocker: 'u', vals: { u: hv(25), k: hv(25, 'C') } }), nm, 'me');
    expect(tie.line).toBe('Uschi klopft mit 25 ♦. Gleichstand, niemand verliert ein Leben.');
    expect(tie.plaques).toEqual([]);
  });

  it('zusammengefasste Folgen sagen nur „je ein Leben“, wenn es für alle stimmt', () => {
    const r = res({
      knocker: 'k',
      vals: { k: hv(19), h: hv(19, 'C'), t: hv(19, 'S'), me: hv(19, 'H'), u: hv(25) },
      losers: ['k', 'h', 't', 'me'],
      changes: { me: life(), k: life(2), h: { n: 1, to: 'swim' } },
    });
    expect(bannerOf(r, nm, 'me').plaques).toEqual(['💔 Ein Leben weg', '💔 Hotte und Kalle verlieren Leben']);
    // Der Klopfer schwimmt nach zwei Leben
    const swim2 = { ...r, changes: { me: life(), k: { n: 2, to: 'swim' as const }, h: life() } };
    expect(bannerOf(swim2, nm, 'me').plaques).toEqual(['💔 Ein Leben weg', '💔 Kalle und Hotte verlieren Leben']);
    const two = { ...r, changes: { me: { n: 1, to: 'out' as const }, k: life(2), h: { n: 1, to: 'out' as const } } };
    expect(bannerOf(two, nm, 'me').plaques).toEqual(['🫧 Du und Hotte gehen unter', '💔 Kalle verliert zwei Leben']);
  });

  it('viele gleiche Folgen nennen die Zahl statt aller Namen', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const r = res({
      reason: 'feuer',
      by: 'u',
      vals: Object.fromEntries([['u', hv(33, null, 'feuer')], ...ids.map((id) => [id, hv(20)])]),
      losers: ids,
      changes: Object.fromEntries(ids.map((id) => [id, life()])),
    });
    expect(bannerOf(r, (id) => id, 'me').plaques).toEqual(['💔 4 Leute verlieren je ein Leben']);
  });
});

describe('Wertplakette am Platz', () => {
  it('✊ bleibt am Klopfer, das Zeichen der Folge erst ab dem Blinken', () => {
    const r = res({ knocker: 'u', vals: { u: hv(19), k: hv(25) }, losers: ['u'], changes: { u: life(2) } });
    expect(plaqueText(r, 'u', false)).toBe('✊ 19 ♦');
    expect(plaqueText(r, 'u', true)).toBe('✊💔 19 ♦');
    expect(plaqueText(r, 'k', true)).toBe('25 ♦');
    expect(plaqueText({ ...r, changes: { u: { n: 1, to: 'out' } } }, 'u', true)).toBe('✊🫧 19 ♦');
    // Bis das Leben weggeflogen ist, steht 💔, erst danach die Folge
    expect(plaqueText({ ...r, changes: { u: { n: 1, to: 'swim' } } }, 'u', true, true)).toBe('✊💔 19 ♦');
  });
});

describe('Sprüche zur Lage', () => {
  const log = (...e: LogEntry[]): LogEntry[] => e;
  const result = (n: number, changes: Record<string, LifeChange>): LogEntry =>
    ({ k: 'result', n, reason: 'knock', by: null, changes, tie: false, names: {} }) as LogEntry;

  it('Vorrunde aus dem Verlauf, nur in derselben Partie', () => {
    expect(prevLosers(log(result(1, { k: life() }), result(2, { me: life() })))).toEqual(['k']);
    expect(prevLosers(log(result(1, { k: life() }), { k: 'game', n: 2, g: 2 } as LogEntry, result(3, {})))).toEqual([]);
    expect(prevLosers(log(result(1, { k: life() })))).toEqual([]);
  });

  it('Wiederholungstäter nur nach verlorener Vorrunde, mehrere gemeinsam', () => {
    const r = res({ knocker: 'u', vals: { u: hv(29), k: hv(19) }, losers: ['k'], changes: { k: life() } });
    expect(tauntOf(r, 'me', [])).toEqual({ cat: 'scLoseOther', ids: ['k'], good: true });
    expect(tauntOf(r, 'me', ['k'])?.cat).toBe('scAgainOther');
    expect(tauntOf(r, 'me', ['h'])?.cat).toBe('scLoseOther');
    const mine = { ...r, losers: ['me'], changes: { me: life() } };
    expect(tauntOf(mine, 'me', ['me'])).toEqual({ cat: 'scAgainSelf', ids: [], good: false });
    const two = { ...r, losers: ['k', 'h'], changes: { k: life(), h: life() } };
    expect(tauntOf(two, 'me', [])).toEqual({ cat: 'scLoseMany', ids: ['k', 'h'], good: true });
  });

  it('erwischter Klopfer, fremde 31 und Feuer haben eigene Töpfe, eigene Folge geht vor', () => {
    const caught = res({ knocker: 'u', vals: { u: hv(19), k: hv(25) }, losers: ['u'], changes: { u: life(2) } });
    expect(tauntOf(caught, 'me', [])?.cat).toBe('scKnockOther');
    expect(tauntOf(caught, 'u', [])?.cat).toBe('scKnockSelf');
    const s31 = res({ reason: 'schnautz', by: 'k', vals: {}, losers: ['me'], changes: { me: life() } });
    expect(tauntOf(s31, 'me', [])).toEqual({ cat: 'scSchnautzOther', ids: ['k'], good: false });
    const fire = res({ reason: 'feuer', by: 'k', vals: {}, losers: ['me'], changes: { me: { n: 1, to: 'swim' } } });
    expect(tauntOf(fire, 'me', [])?.cat).toBe('scSwimSelf');
    expect(tauntOf({ ...fire, changes: { me: life() } }, 'me', [])?.cat).toBe('scFeuerOther');
  });

  it('jeder Topf, den tauntOf nennen kann, hat Sprüche', () => {
    const cats = [
      'scLoseSelf',
      'scAgainSelf',
      'scKnockSelf',
      'scLoseOther',
      'scAgainOther',
      'scLoseMany',
      'scKnockOther',
      'scSchnautzOther',
      'scFeuerOther',
      'scSwimSelf',
      'scSwimOther',
      'scOutSelf',
      'scOutOther',
    ];
    const pots: Record<string, readonly string[]> = { ...TAUNTS.screen, ...kinoTaunts.screen };
    for (const c of cats) expect(pots[c]?.length, c).toBeGreaterThan(3);
  });

  it('nachgeladene Töpfe halten die Regeln der übrigen ein (texts.test.ts liest nur die Spieldateien)', () => {
    const hits = Object.entries(kinoTaunts.screen).flatMap(([key, lines]) =>
      lines
        .filter(
          (s) =>
            /[–—]/.test(s) ||
            /, und\b/.test(s) ||
            /^[^.!?]{1,30}:\s/.test(s) ||
            /[{}]/.test(s.replace(/\{(?:name|n|what)\}/g, '')) ||
            /deckel/i.test(s) ||
            (/schon wieder/i.test(s) && !/Again/.test(key)),
        )
        .map((s) => `${key}: ${s}`),
    );
    expect(hits).toEqual([]);
    // Kein Topf doppelt: was nachlädt, steht nicht auch im Einstieg
    expect(Object.keys(kinoTaunts.screen).filter((k) => k in TAUNTS.screen)).toEqual([]);
  });
});
