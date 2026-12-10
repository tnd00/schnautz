import { describe, expect, it } from 'vitest';
import { EMOTES_ALL, SOUNDS_ALL, TOSS_ALL } from '../../src/game/constants';
import { COSM_SAY, emoteSay, tossHitOn } from '../../src/ui/a11y/cosm-say';
import { SOUND_META } from '../../src/ui/soundboard';
import { emoteName, TOSS_TEXT } from '../../src/ui/toss';

describe('Kosmetik am Tisch für VoiceOver', () => {
  it('jedes Emote hat für die Ansage einen sprechenden Namen, auf dem Knopf das Feuerwerk (ein Bild) auch', () => {
    for (const e of EMOTES_ALL) expect(emoteSay(e), e).toMatch(/^[A-ZÄÖÜ][a-zäöüß ]+$/i);
    expect(new Set(EMOTES_ALL.map(emoteSay)).size).toBe(EMOTES_ALL.length);
    expect(emoteName('feuerwerk')).toBe('Feuerwerk');
  });

  it('jeder Wurf hat einen Satz für Treffer bei anderen', () => {
    for (const item of TOSS_ALL) {
      const s = tossHitOn(item, 'Kalle');
      expect(s, item).toContain('Kalle');
      expect(s, item).not.toMatch(/\b(dich|dir)\b/);
      expect(TOSS_TEXT[item].btn, item).toBeTruthy();
    }
    expect(tossHitOn('crown', 'Kalle')).toBe('krönt Kalle');
    expect(tossHitOn('heart', 'Kalle')).toBe('wirft Kalle ein Herz zu');
    // Namen dürfen $ enthalten (cleanName), das ist kein Ersatzmuster
    expect(tossHitOn('crown', "Max$&$'")).toBe("krönt Max$&$'");
  });

  it('jeder Klang hat einen Namen, die Ansagen halten die Textregeln', () => {
    for (const s of SOUNDS_ALL) expect(SOUND_META[s]?.label, s).toBeTruthy();
    const all = [
      COSM_SAY.emote('Lena', emoteSay('🥳')),
      COSM_SAY.firework('Lena'),
      COSM_SAY.sound('Lena', SOUND_META.tusch.label),
    ];
    expect(all).toEqual(['Lena reagiert mit Party', 'Lena zündet ein Feuerwerk', 'Lena spielt Tusch']);
    for (const t of all) expect(t).not.toMatch(/[–—]|,\s+und\b/);
  });
});
