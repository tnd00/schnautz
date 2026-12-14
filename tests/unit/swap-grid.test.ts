/*
 * Tauschrunde am Handy (swapGrid in src/ui/render/shithead.ts): Kacheln nur, wenn die Karten die Mindestbreite aus
 * fit-shithead.css (clamp 26 px) erreichen. Sonst zeichnet das CSS größer als geplant, die Pille rückt an Name und
 * Etikett der nächsten Reihe (Englisch 430x740 mit sieben Gegnern), dann bleibt das Karussell.
 */
import { describe, expect, it } from 'vitest';
import { swapGrid } from '../../src/ui/render/shithead';

describe('swapGrid', () => {
  it('lässt sieben Gegner in vier Spalten mit zu kleinen Karten beim Karussell', () => {
    expect(swapGrid(414, 230, 7)).toBeNull();
  });

  it('teilt drei Gegner auf einem langen Handy in Kacheln', () => {
    expect(swapGrid(374, 420, 3)).toMatchObject({ cols: 2 });
  });

  it('lässt bei laufendem Zeitlimit 11 px für den Uhrbalken frei (Uhr und Pille rückten bei 375x548 zusammen)', () => {
    for (const [w0, h0, n] of [
      [335, 150, 3],
      [374, 420, 3],
      [414, 300, 5],
    ]) {
      const a = swapGrid(w0, h0, n)!;
      const b = swapGrid(w0, h0, n, 11)!;
      expect(b.rowh, `${w0}x${h0} n=${n}`).toBeLessThanOrEqual(h0);
      // Karten so groß, dass Karten, Name, Pille und Balken in die Reihe passen
      expect(b.tw * 1.5 + 54 + 11, `${w0}x${h0} n=${n}`).toBeLessThanOrEqual(b.rowh + 0.01);
      expect(b.tw).toBeLessThanOrEqual(a.tw);
    }
  });

  it('wählt nie Karten unter 26 px', () => {
    for (let w0 = 300; w0 <= 440; w0 += 7)
      for (let h0 = 80; h0 <= 520; h0 += 11)
        for (let n = 1; n <= 7; n++) {
          for (const clk of [0, 11]) {
            const g = swapGrid(w0, h0, n, clk);
            if (g) expect(g.tw, `${w0}x${h0} n=${n} clk=${clk}`).toBeGreaterThanOrEqual(26);
          }
        }
  });
});
