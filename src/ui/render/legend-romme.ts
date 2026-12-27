// Englischer Zwilling: legend-romme.en.ts
import { DEFAULT_RULES } from '../../game/constants';
import type { Rules } from '../../game/types';
import { addLegendRomme, type LegendItem } from './legend';

export function legendRomme(rules: Rules): LegendItem[] {
  const R = rules.ro ?? DEFAULT_RULES.ro;
  const m = R.first40 ? 40 : 30;
  return [
    ['3+', 'Reihe', 'Mindestens drei Karten einer Farbe hintereinander.'],
    ['3×', 'Satz', 'Drei oder vier gleiche Werte in verschiedenen Farben.'],
    [String(m), 'Zum ersten Mal auslegen', `Zusammen mindestens ${m} Punkte in einem Zug.`],
    ['+', 'Anlegen', 'Hast du ausgelegt, darfst du an alle Figuren anlegen, auch an fremde.'],
    ['🃏', 'Joker', 'Steht für jede Karte. Wer die echte hat, tauscht ihn und legt ihn gleich wieder aus.', 'e'],
    ['A', '11 Punkte', 'Vor der 2 zählt das Ass nur 1.'],
    ['K', '10 Punkte', 'König, Dame, Bube und Zehn zählen je 10.'],
    ['20', 'Joker auf der Hand', 'Bleibt er am Ende übrig, kostet er 20 Punkte.', 'e'],
    ...(R.rounds > 1
      ? [
          [
            '🟤',
            'Eselsbollen',
            'Einer für jede Runde, in der du die meisten Punkte hattest. Nur Schmuck.',
            'e',
          ] as LegendItem,
        ]
      : []),
    ...(R.klopfen
      ? [
          [
            '✊',
            'Klopfen',
            'Außer der Reihe die Ablage nehmen, dazu eine Strafkarte. Wer dran ist, hat Vorrang.',
            'e',
          ] as LegendItem,
        ]
      : []),
  ];
}

addLegendRomme(legendRomme);
