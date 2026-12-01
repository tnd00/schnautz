/*
 * Stapelhand (src/ui/shithead/kino.ts, Großes Kino Punkt 1): gleiche Werte liegen aufeinander, Durak-Trümpfe für sich.
 * Oben liegt die nächste ungewählte Karte nach der zuletzt gewählten, spielbare zuerst, damit jeder Tipp auf den
 * Stapel die nächste Karte dieses Werts wählt.
 */
import { describe, expect, it } from 'vitest';
import { stacks } from '../../src/ui/shithead/kino';
import type { HandCard } from '../../src/ui/table/types';

const hand = (cs: string[], o: Partial<Record<number, Partial<HandCard>>> = {}): HandCard[] =>
  cs.map((c, i) => ({ c, i, act: 'shh', ...o[i] }));
const tops = (g: HandCard[][]) => g.map((x) => x[x.length - 1].i);

describe('stacks', () => {
  it('stapelt gleiche Werte und lässt einzelne Karten allein', () => {
    const g = stacks(hand(['C2', 'H2', 'S5', 'C7', 'D7:2', 'H7']));
    // Die oberste Karte steht zuletzt, ohne Auswahl ist es die erste des Werts
    expect(g.map((x) => x.map((y) => y.c))).toEqual([['H2', 'C2'], ['S5'], ['D7:2', 'H7', 'C7']]);
  });

  it('Trümpfe bilden eigene Stapel', () => {
    const g = stacks(hand(['C6', 'H6', 'S6'], { 2: { trump: true } }));
    expect(g.map((x) => x.length)).toEqual([2, 1]);
  });

  it('oben liegt die nächste ungewählte nach der zuletzt gewählten', () => {
    expect(tops(stacks(hand(['C7', 'D7', 'H7'])))).toEqual([0]);
    expect(tops(stacks(hand(['C7', 'D7', 'H7'], { 0: { sel: true } })))).toEqual([1]);
    expect(tops(stacks(hand(['C7', 'D7', 'H7'], { 1: { sel: true } })))).toEqual([2]);
    // Am Ende geht es von vorn los, sind alle gewählt, liegt die zuletzt gewählte oben (Tipp wählt sie ab)
    expect(tops(stacks(hand(['C7', 'D7', 'H7'], { 2: { sel: true } })))).toEqual([0]);
    expect(tops(stacks(hand(['C7', 'D7'], { 0: { sel: true }, 1: { sel: true } })))).toEqual([1]);
  });

  it('spielbare Karten kommen zuerst nach oben', () => {
    expect(tops(stacks(hand(['C7', 'D7', 'H7'], { 0: { dim: true }, 1: { dim: true } })))).toEqual([2]);
  });

  it('verliert keine Karte', () => {
    const cs = ['C2', 'H2', 'S2', 'D2', 'C3', 'H4', 'S4'];
    const g = stacks(hand(cs, { 1: { sel: true }, 6: { dim: true } }));
    expect(
      g
        .flat()
        .map((x) => x.i)
        .sort(),
    ).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});
