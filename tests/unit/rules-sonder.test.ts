/** Regelfenster: Karte „Sonderregeln“ unter dem ersten Text, nur wenn etwas vom Standard abweicht (Punkt 80). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../../src/game/constants';
import type { Rules } from '../../src/game/types';
import { sonderHTML } from '../../src/ui/render/rules';

const rules = (patch: Partial<Rules>): Rules => ({ ...structuredClone(DEFAULT_RULES), ...patch });

describe('sonderHTML', () => {
  it('ist leer, wenn nach Standard gespielt wird', () => {
    for (const g of ['schnautz', 'shithead', 'durak', 'cabo'] as const) expect(sonderHTML(DEFAULT_RULES, g)).toBe('');
  });

  it('listet Abweichungen des gezeigten Spiels mit kurzem Satz', () => {
    const r = rules({ turnSecs: 45, sh: { ...DEFAULT_RULES.sh, ten: !DEFAULT_RULES.sh.ten } });
    const h = sonderHTML(r, 'shithead');
    expect(h).toContain('<section class="rsec rsonder g-shithead"><h3>Sonderregeln</h3>');
    expect(h).toContain('<li><b>45 s pro Zug</b> Läuft die Zeit ab, zieht die KI einmal für dich.</li>');
    expect(h).toMatch(
      DEFAULT_RULES.sh.ten
        ? /<li><b>Ohne „10 verbrennt“<\/b> Gilt an diesem Tisch nicht\. Im Standard heißt es „.+\.“<\/li>/
        : /<li><b>10 verbrennt<\/b> .+\.<\/li>/,
    );
    // Die Shithead-Regel gehört nicht in die Karte von Durak, das Zeitlimit gilt für alle
    expect(sonderHTML(r, 'durak')).not.toContain('verbrennt');
    expect(sonderHTML(r, 'durak')).toContain('<b>45 s pro Zug</b>');
  });

  it('nennt Leben bei Schnautz und Zielpunkte bei Cabo', () => {
    expect(sonderHTML(rules({ lives: DEFAULT_RULES.lives + 2 }), 'schnautz')).toContain(
      `<li><b>${DEFAULT_RULES.lives + 2} Leben</b> Alle starten mit ${DEFAULT_RULES.lives + 2} statt ${DEFAULT_RULES.lives} Leben.</li>`,
    );
    expect(sonderHTML(rules({ turnSecs: 0 }), 'cabo')).toContain('<li><b>Ohne Zeitlimit</b> Niemand wird gehetzt');
    // Nennt der Untertitel beide Fälle, steht für „aus“ ein eigener Satz
    expect(sonderHTML(rules({ cb: { ...DEFAULT_RULES.cb, open: false } }), 'cabo')).toContain(
      '<li><b>Ohne „Offen liegen“</b> Karten von der Ablage bleiben verdeckt, alle müssen sie sich merken.</li>',
    );
  });

  it('erklärt die Cabo-Hausregeln und sagt, wenn fremd schnappen erst mit Schnappen wirkt', () => {
    const h = sonderHTML(rules({ cb: { ...DEFAULT_RULES.cb, minus: true, steal: true, kami: false } }), 'cabo');
    expect(h).toContain('<b>Roter König −1</b> Zählt −1 wie bei Cambio, wer richtig ruft, behält Minuspunkte.');
    expect(h).toContain('wirkt nur mit Schnappen.');
    expect(h).toContain('<b>Ohne „Kamikaze“</b> Zwei Damen und beide schwarzen Könige zählen hier ganz normal.');
    const on = sonderHTML(rules({ cb: { ...DEFAULT_RULES.cb, snap: true, steal: true } }), 'cabo');
    expect(on).not.toContain('wirkt nur');
  });
});
