import { describe, expect, it } from 'vitest';
import {
  GL_TIE_MS,
  GL_WAIT_MS,
  type GlRace,
  glClaim,
  glDeadline,
  glHit,
  glHot,
  glOffset,
  glRace,
  glStill,
  glVerdict,
} from '../../src/game/glocke-zeit';
import { glAim, glForget, glSeen } from '../../src/net/glocke';

const B = (bild: number, five: boolean, at: number): { bild: number; five: boolean; at: number } => ({
  bild,
  five,
  at,
});

describe('Am Gerät', () => {
  it('zählt ab dem Bild, das zu sehen war', () => {
    expect(glClaim([B(1, false, 0), B(2, true, 1000)], 1700)).toEqual({ bild: 2, ms: 700 });
    expect(glClaim([], 5)).toBeNull();
    expect(glClaim([B(1, true, 100)], 50)).toBeNull();
  });

  it('kurz nach einem neuen Bild gilt der Schlag noch dem vorigen', () => {
    const seen = [B(1, true, 0), B(2, false, 900)];
    expect(glClaim(seen, 1100)).toEqual({ bild: 1, ms: 1100 });
    expect(glClaim(seen, 1160)).toEqual({ bild: 2, ms: 260 });
    // Auch wenn das neue Bild die Fünf bringt: So schnell hat sie niemand erkannt
    expect(glClaim([B(1, false, 0), B(2, true, 900)], 1100)).toEqual({ bild: 1, ms: 1100 });
  });

  it('eine Fünf, die liegen bleibt, zählt ab ihrem ersten Bild', () => {
    glForget();
    glSeen({ t: 3 }, 0);
    for (const [t, at] of [
      [4, 500],
      [5, 1500],
      [6, 2500],
    ])
      glSeen({ t, five: 4 }, at);
    expect(glAim(2900)).toMatchObject({ bild: 4, ms: 2400 });
  });

  it('nach einer zugedeckten Fünf meint der Schlag die neue, auch wenn das Gerät das Bild dazwischen nie zeigte', () => {
    // Dreht jemand sofort weiter, kommt die nächste Karte, bevor die letzte ganz umgedreht ist
    glForget();
    glSeen({ t: 13, five: 13 }, 0);
    glSeen({ t: 15, five: 15 }, 800);
    expect(glAim(1700)).toMatchObject({ bild: 15, ms: 900 });
    // Kurz danach gilt er weiter noch der vorigen
    expect(glAim(1000)).toMatchObject({ bild: 13, ms: 1000 });
  });

  it('ein Bild, das noch gar nicht da ist, zählt nicht', () => {
    expect(glClaim([B(1, true, 0), B(2, false, 900)], 700)).toEqual({ bild: 1, ms: 700 });
  });

  it('stellt die Uhr nach dem schnellsten Ping', () => {
    expect(glOffset([])).toBeNull();
    const p = [
      { sent: 0, host: 5300, back: 400 },
      { sent: 1000, host: 6020, back: 1040 },
    ];
    expect(glOffset(p)).toBe(5000);
  });
});

describe('Beim Gastgeber', () => {
  const neu = (): GlRace[] => [glRace(7, 1000, ['a', 'b', 'c'])];

  it('wartet, bis niemand mehr schneller sein kann', () => {
    const R = neu();
    expect(glVerdict(R, 1500)).toBeNull();
    expect(glHit(R, 'a', { bild: 7, ms: 800 }, 1850)).toBe(true);
    expect(glHot(R)).toBe(true);
    glStill(R, 'b', { bild: 7, ms: 800 });
    glStill(R, 'c', { bild: 7, ms: 900 });
    expect(glVerdict(R, 1900)).toBeNull(); // b könnte noch gleichzeitig sein
    glStill(R, 'b', { bild: 7, ms: 800 + GL_TIE_MS });
    expect(glVerdict(R, 1950)).toEqual({ win: 'a', ms: 800 });
  });

  it('die spätere Ankunft gewinnt, wenn die Hand schneller war', () => {
    const R = neu();
    glHit(R, 'a', { bild: 7, ms: 800 }, 1800);
    glHit(R, 'b', { bild: 7, ms: 700 }, 2000);
    glStill(R, 'c', { bild: 7, ms: 900 });
    expect(glVerdict(R, 2000)).toEqual({ win: 'b', ms: 700, lead: 100 });
  });

  it('unter 20 ms ist es gleichzeitig, auch zu dritt', () => {
    const R = neu();
    glHit(R, 'a', { bild: 7, ms: 700 }, 1800);
    glHit(R, 'b', { bild: 7, ms: 719 }, 1800);
    glHit(R, 'c', { bild: 7, ms: 720 }, 1800);
    expect(glVerdict(R, 1800)).toEqual({ tie: ['a', 'b'], ms: 700 });
  });

  it('entscheidet ohne ein stummes Gerät', () => {
    const R = neu();
    expect(glDeadline(R)).toBeNull();
    glHit(R, 'a', { bild: 7, ms: 800 }, 1800);
    expect(glDeadline(R)).toBe(1800 + GL_WAIT_MS);
    expect(glVerdict(R, 1799 + GL_WAIT_MS)).toBeNull();
    expect(glVerdict(R, 1800 + GL_WAIT_MS)).toEqual({ win: 'a', ms: 800 });
  });

  it('je Person zählt der erste Schlag, fremde und kaputte gar nicht', () => {
    const R = neu();
    glHit(R, 'a', { bild: 7, ms: 800 }, 1800);
    glHit(R, 'a', { bild: 7, ms: 300 }, 1900);
    expect(R[0].hit.a).toBe(800);
    expect(glHit(R, 'x', { bild: 7, ms: 1 }, 1900)).toBe(false);
    expect(glHit(R, 'b', { bild: 7, ms: NaN }, 1900)).toBe(false);
    expect(glHit(R, 'b', { bild: 7, ms: -5 }, 1900)).toBe(false);
    expect(glHit(R, 'b', { bild: 6, ms: 5 }, 1900)).toBe(false);
  });

  it('eine gelogene Zeit widerspricht der eigenen Meldung oder ist zu alt', () => {
    const R = neu();
    glStill(R, 'a', { bild: 7, ms: 900 });
    glHit(R, 'a', { bild: 7, ms: 300 }, 1950);
    expect(R[0].hit.a).toBe(900);
    glHit(R, 'b', { bild: 7, ms: 300 }, 1000 + GL_WAIT_MS + 650);
    expect(R[0].hit.b).toBe(650);
    glStill(R, 'c', { bild: 8, ms: 0 });
    expect(glHit(R, 'c', { bild: 7, ms: 300 }, 1950)).toBe(false);
  });

  it('lange zugedeckt gilt die Fünf nicht mehr', () => {
    const R = neu();
    R[0].end = 3000;
    expect(glHit(R, 'a', { bild: 7, ms: 2000 }, 3400)).toBe(true);
    expect(glHit(R, 'b', { bild: 7, ms: 2000 }, 3000 + GL_WAIT_MS + 251)).toBe(false);
  });

  it('die frühere Fünf geht vor, wer schon das spätere Bild meldet, hat auf sie nicht gehauen', () => {
    const R = [glRace(7, 1000, ['a', 'b', 'c']), glRace(9, 3000, ['a', 'b', 'c'])];
    glHit(R, 'b', { bild: 9, ms: 500 }, 3550);
    glHit(R, 'a', { bild: 7, ms: 2100 }, 3600);
    expect(glVerdict(R, 3600)).toBeNull();
    glStill(R, 'c', { bild: 9, ms: 100 });
    expect(glVerdict(R, 3600)).toEqual({ win: 'a', ms: 2100 });
  });
});
