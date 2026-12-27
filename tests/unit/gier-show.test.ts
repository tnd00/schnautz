/* Zwischenbilder für den Tisch (src/game/gier-show.ts) */
import { describe, expect, it, vi } from 'vitest';
import { botGier } from '../../src/bots/gier';
import { giDeck, giHeld, giLogic, giPts, giRules } from '../../src/game/gier';
import { GI_CARD_MS, GI_GONE_MS, GI_HOLD_MS, giFrames, giShowMs, type GiFrame } from '../../src/game/gier-show';
import type { State, View } from '../../src/game/types';
import './helpers';
import { dran, frisch, gi, kommt, log, nimm, stopp, tisch, wuerfel, zug } from './gier-tisch';

// Der Abend kennt das Spiel erst mit dem Gerüst, dann fällt das hier weg
vi.mock('../../src/game/evening', async (orig) => ({ ...(await orig<object>()), countEvening: vi.fn() }));

const kopie = (st: State): State => JSON.parse(JSON.stringify(st)) as State;
const bilder = (vor: State, st: State): GiFrame[] =>
  giFrames(
    vor,
    st,
    st.log.filter((e) => e.n > vor.n),
  );

describe('Zwischenbilder', () => {
  it('doppelt: erst liegt die Karte da, noch drin und mit den alten Punkten', () => {
    const st = tisch(2, 'z5 z6');
    const vor = kopie(st);
    nimm(st, 'z5');
    const [b, ...rest] = bilder(vor, st);
    expect(rest).toEqual([]);
    expect(b.ms).toBe(GI_HOLD_MS);
    expect(b.gi.P.h).toMatchObject({ s: 'in', bad: expect.stringMatching(/^z5/) });
    expect(giPts(b.gi.P.h)).toBe(5);
    expect(gi(st).P.h.s).toBe('bust');
  });

  it('das Schwein rettet: erst liegen Zahl und Schwein da, dann sind beide weg', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'schwein');
    stopp(st);
    const vor = kopie(st);
    nimm(st, 'z5');
    const all = bilder(vor, st);
    expect(all).toHaveLength(1);
    expect(all[0].gi.P.h).toMatchObject({ s: 'in', pig: expect.any(String), bad: expect.any(String) });
    expect(gi(st).P.h).not.toHaveProperty('bad');
  });

  it('die siebte: erst liegt sie da, ohne neue Summe', () => {
    const st = tisch(2, 'z0 z6');
    stopp(st, 'h');
    for (const k of ['z1', 'z2', 'z3', 'z4', 'z5']) nimm(st, k);
    const vor = kopie(st);
    nimm(st, 'z7');
    const [b] = bilder(vor, st);
    expect(b.gi.P.p1.c).toHaveLength(7);
    expect(b.gi.sum).toEqual({ h: 0, p1: 0 });
    expect(b.ms).toBe(GI_HOLD_MS);
  });

  it('neue Runde: Zwischen alten und neuen Karten liegt ein leeres Bild', () => {
    const st = tisch(2, 'z5 z6');
    stopp(st);
    stopp(st);
    const vor = kopie(st);
    giLogic.nextRound(st, kommt(st, 'z5 z6'));
    const [b, ...rest] = bilder(vor, st);
    expect(rest).toEqual([]);
    expect(b.ms).toBe(GI_GONE_MS);
    expect(Object.values(b.gi.P).every((P) => !P.c.length)).toBe(true);
  });

  it('ohne Entscheidung kein Bild, und wer etwas verpasst hat, sieht gleich den neuen Stand', () => {
    const st = tisch(2, 'z5 z6');
    const vor = kopie(st);
    nimm(st, 'z7');
    expect(bilder(vor, st)).toEqual([]);
    nimm(st, 'z6');
    expect(bilder(vor, st)).toHaveLength(1);
    // Ein Eintrag fehlt
    expect(
      giFrames(
        vor,
        st,
        st.log.filter((e) => e.n > vor.n + 1),
      ),
    ).toEqual([]);
  });

  it('allein übrig: Der Feierabend liegt erst offen in der Mitte, dann ist die Person satt', () => {
    const st = tisch(2, 'z5 z6');
    stopp(st);
    const vor = kopie(st);
    nimm(st, 'heim');
    const [b, ...rest] = bilder(vor, st);
    expect(rest).toEqual([]);
    expect(b.gi.ask).toEqual({ c: expect.stringMatching(/^heim/), to: [] });
    expect(b.gi.P.p1.s).toBe('in');
    expect(b.ms).toBe(GI_CARD_MS);
    expect(giShowMs(st.log.filter((e) => e.n > vor.n))).toBe(GI_CARD_MS);
  });

  it('eine zurückgelegte Karte ohne Wahl liegt nur offen da und wartet nicht zugleich (GZ5)', () => {
    const st = tisch(2, 'z5 z6');
    stopp(st);
    nimm(st, 'drei');
    nimm(st, 'heim');
    nimm(st, 'z7');
    const vor = kopie(st);
    nimm(st, 'z8');
    const [b, ...rest] = bilder(vor, st);
    expect(rest).toEqual([]);
    expect(b.gi.ask?.c).toMatch(/^heim/);
    expect(b.gi.todo.flatMap(giHeld)).toEqual([]);
  });

  it('ganze Partien: Der Verlauf ergibt immer den neuen Stand, und keine Karte tauscht die Reihe', () => {
    let gezeigt = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const st = frisch(2 + (seed % 7), seed, { goal: 100 });
      const rng = wuerfel(seed);
      while (st.phase !== 'over') {
        const vor = kopie(st);
        if (st.phase === 'end') giLogic.nextRound(st, rng);
        else zug(st, dran(st), botGier({ ...st, me: dran(st) } as unknown as View, rng, 'normal')!, rng);
        const all = bilder(vor, st);
        const wichtig = log(st, vor.n).filter((e) => ['gibust', 'gisave', 'giall'].includes(e.k)).length;
        // Hier fehlt nie ein Eintrag, also gibt es zu jeder Entscheidung ihr Bild
        if (wichtig + (vor.phase === 'end' ? 1 : 0) <= 2) expect(all.length).toBeGreaterThanOrEqual(wichtig);
        gezeigt += wichtig;
        // Die Zeit des Gastgebers reicht für alles, was die Tische zeigen
        expect(giShowMs(st.log.filter((e) => e.n > vor.n))).toBeGreaterThanOrEqual(
          all.reduce((ms, b) => ms + (b.ms === GI_GONE_MS && vor.phase !== 'end' ? 0 : b.ms), 0),
        );
        // Karten kommen nur aus dem Stapel heraus, zurück geht es allein beim Mischen (GZ1)
        const stapel = [gi(vor), ...all.map((b) => b.gi), gi(st)].map((S) => giDeck(S, giRules(st)).length);
        if (!log(st, vor.n).some((e) => e.k === 'gimix'))
          stapel.slice(1).forEach((x, i) => expect(x, `Seed ${seed}`).toBeLessThanOrEqual(stapel[i]));
        // Wartende Sonderkarten bleiben auch im ersten Zwischenbild liegen (GZ3)
        if (all[0]?.ms === GI_HOLD_MS && vor.phase === 'play')
          expect(all[0].gi.todo.flatMap(giHeld)).toEqual(expect.arrayContaining(gi(vor).todo.flatMap(giHeld)));
        for (const { gi: B } of all) if (B.ask) expect(B.todo.flatMap(giHeld)).not.toContain(B.ask.c);
        const reihen = [gi(vor), ...all.map((b) => b.gi), gi(st)].map((S) =>
          Object.entries(S.P).flatMap(([id, P]) =>
            [...P.c, ...(P.pig ? [P.pig] : []), ...(P.bad ? [P.bad] : [])].map((c) => ({ id, c })),
          ),
        );
        reihen.slice(1).forEach((neu, i) => {
          const alt = reihen[i];
          const weg = alt.filter((x) => !neu.some((y) => y.c === x.c && y.id === x.id));
          const da = neu.filter((x) => !alt.some((y) => y.c === x.c && y.id === x.id));
          for (const x of weg)
            for (const y of da) expect(x.c.split(':')[0], `Seed ${seed}`).not.toBe(y.c.split(':')[0]);
        });
      }
    }
    expect(gezeigt).toBeGreaterThan(100);
  });
});
