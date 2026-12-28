/*
 * Gier am Stück, die Zugfolge seit 2.39 (User, 28.12.2026): Wer dran ist, nimmt Karte um Karte, bis er aufhört, futsch ist
 * oder alle sieben hat. Die alte Zugfolge ist die Sonderregel „Reihum“, ihre Fälle stehen in gier.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { GI_SAY } from '../../src/content/texts/gier-say';
import { GI_ALL_PTS } from '../../src/game/gier-karten';
import { giFrames } from '../../src/game/gier-show';
import { giLogic, giPts } from '../../src/game/gier';
import { DEFAULT_RULES } from '../../src/game/constants';
import { sanitizeRules } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeView } from '../../src/net/sanitize-view';
import './helpers';
import {
  arten,
  dran,
  gi,
  gib,
  kommt,
  lage,
  liegt,
  log,
  nimm,
  pruef,
  stopp,
  tisch as reihumTisch,
  zug,
} from './gier-tisch';

const tisch = (n: number, start: string): State => reihumTisch(n, start, { reihum: false });

describe('Zugfolge', () => {
  it('ist die Voreinstellung, reihum ist eine Sonderregel', () => {
    expect(DEFAULT_RULES.gi.reihum).toBe(false);
    expect(sanitizeRules({ gi: { reihum: true } as never }).gi.reihum).toBe(true);
    expect(sanitizeRules({ gi: { goal: 200, plain: false } as never }).gi.reihum).toBe(false);
  });

  it('wer nimmt, bleibt dran, bis er aufhört, dann kommt die nächste Person', () => {
    const st = tisch(3, 'z7 z8 z9');
    expect(dran(st)).toBe('h');
    nimm(st, 'z5');
    nimm(st, 'z4');
    nimm(st, 'p4');
    expect(dran(st)).toBe('h');
    expect(liegt(st, 'h')).toBe('z7 z5 z4 p4');
    stopp(st);
    expect(dran(st)).toBe('p1');
    nimm(st, 'z3');
    expect(dran(st)).toBe('p1');
    pruef(st);
  });

  it('futsch beendet den eigenen Zug, nach der letzten Person wird gezählt und die nächste Runde beginnt nebenan', () => {
    const st = tisch(3, 'z7 z8 z9');
    nimm(st, 'z7');
    expect(lage(st, 'h')).toBe('bust');
    expect(dran(st)).toBe('p1');
    stopp(st);
    expect(dran(st)).toBe('p2');
    stopp(st);
    expect(st.phase).toBe('end');
    expect(gi(st).res?.pts).toEqual({ h: 0, p1: 8, p2: 9 });
    giLogic.nextRound(st, kommt(st, 'z4 z5 z6'));
    expect([gi(st).start, dran(st)]).toEqual(['p1', 'p1']);
  });

  it('das Schwein rettet und der Zug geht weiter', () => {
    const st = tisch(2, 'z7 z8');
    nimm(st, 'schwein');
    nimm(st, 'z7');
    expect(lage(st, 'h')).toBe('in');
    expect(dran(st)).toBe('h');
    pruef(st);
  });
});

describe('Sieben verschiedene', () => {
  it('beenden nur den eigenen Zug, die Zugabe steckt in den Punkten', () => {
    const st = tisch(2, 'z7 z8');
    for (const z of ['z1', 'z2', 'z3', 'z4', 'z5', 'z6']) nimm(st, z);
    expect(st.phase).toBe('play');
    expect(lage(st, 'h')).toBe('done');
    expect(giPts(gi(st).P.h)).toBe(28 + GI_ALL_PTS);
    expect(dran(st)).toBe('p1');
    const e = log(st).find((x) => x.k === 'giall')!;
    expect(e).not.toHaveProperty('end');
    stopp(st);
    expect(gi(st).res).toEqual({ pts: { h: 28 + GI_ALL_PTS, p1: 8 }, all: 'h' });
    expect(gi(st).all).toBeUndefined();
    pruef(st);
  });

  it('mitten im Nachschlag: Der Rest entfällt, Zurückgelegtes wird noch verteilt', () => {
    const st = tisch(3, 'z7 z8 z9');
    for (const z of ['z1', 'z2', 'z3', 'z4']) nimm(st, z);
    nimm(st, 'drei');
    gib(st, 'h');
    nimm(st, 'heim');
    nimm(st, 'z5');
    const prev = structuredClone(st);
    const n = st.n;
    nimm(st, 'z6');
    // h ist fertig und verteilt den zurückgelegten Feierabend
    expect(lage(st, 'h')).toBe('done');
    expect(gi(st).ask).toEqual({ c: expect.stringMatching(/^heim/), to: ['p1', 'p2'] });
    expect(dran(st)).toBe('h');
    pruef(st);
    // Am Tisch liegt die siebte Zahl erst offen da
    const frames = giFrames(
      prev,
      st,
      st.log.filter((x) => x.n > n),
    );
    expect(frames).toHaveLength(1);
    expect(frames[0].gi.P.h.s).toBe('in');
    gib(st, 'p1');
    expect(dran(st)).toBe('p2');
    pruef(st);
  });
});

describe('Sonderkarten', () => {
  it('Nachschlag für andere: Danach geht der eigene Zug weiter', () => {
    const st = tisch(3, 'z7 z8 z9');
    nimm(st, 'drei');
    gib(st, 'p2');
    for (const z of ['z1', 'z2', 'z3']) {
      expect(dran(st)).toBe('p2');
      nimm(st, z);
    }
    expect(dran(st)).toBe('h');
    stopp(st);
    expect(dran(st)).toBe('p1');
  });

  it('Feierabend vor dem ersten Zug steht so im Verlauf und in der Meldung, sonst nicht', () => {
    const st = tisch(3, 'z7 z8 z9');
    nimm(st, 'heim');
    gib(st, 'p1');
    stopp(st);
    expect(dran(st)).toBe('p2');
    nimm(st, 'heim');
    // Nur p2 ist noch drin
    const [vor, selbst] = log(st).filter((e) => e.k === 'gigive');
    expect(vor).toMatchObject({ p: 'h', to: 'p1', vor: true });
    expect(selbst).toMatchObject({ p: 'p2', to: 'p2', only: true });
    expect(selbst).not.toHaveProperty('vor');
    expect(st.phase).toBe('end');
    expect(gi(st).res?.pts).toEqual({ h: 7, p1: 8, p2: 9 });
    expect(GI_SAY.early('Mia', null)).toBe('Mia schickt dich heim, bevor du dran warst. Frechheit!');
    expect(GI_SAY.early(null, 'Jo')).toBe('Du schickst Jo heim, noch vor dem ersten Zug.');
  });

  it('wer schon dran war und durch einen fremden Nachschlag heim muss, wurde nicht übergangen', () => {
    const st = tisch(3, 'z7 z8 z9');
    nimm(st, 'z1');
    nimm(st, 'drei');
    gib(st, 'p1');
    for (const c of ['heim', 'z2', 'z3']) nimm(st, c);
    gib(st, 'h');
    expect(
      log(st)
        .filter((e) => e.k === 'gigive')
        .at(-1),
    ).toEqual(expect.not.objectContaining({ vor: true }));
    expect(dran(st)).toBe('p1');
  });
});

it('die Prüfung der Ansicht lässt die neuen Felder durch', () => {
  const st = tisch(3, 'z7 z8 z9');
  nimm(st, 'heim');
  gib(st, 'p1');
  const v = JSON.parse(JSON.stringify(viewFor(st, 'p1')));
  const w = structuredClone(v);
  expect(sanitizeView(w)).toBe(true);
  expect(w.gi).toEqual(v.gi);
  expect(w.gi.dran).toEqual(['h']);
  expect(w.log).toEqual(v.log);
  expect(arten(st)).toContain('gigive');
  expect(zug(st, 'p1', { type: 'gidraw' })?.e).toBe('gi.full');
});
