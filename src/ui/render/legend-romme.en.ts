// English twin of legend-romme.ts
import { DEFAULT_RULES } from '../../game/constants';
import type { Rules } from '../../game/types';
import { addLegendRomme, type LegendItem } from './legend';

export function legendRomme(rules: Rules): LegendItem[] {
  const R = rules.ro ?? DEFAULT_RULES.ro;
  const m = R.first40 ? 40 : 30;
  return [
    ['3+', 'Run', 'At least three cards of one suit in a row.'],
    ['3×', 'Set', 'Three or four of the same rank in different suits.'],
    [String(m), 'First meld', `At least ${m} points together in one turn.`],
    ['+', 'Add', "Once you've laid down, you may add to any meld, even other people's."],
    [
      '🃏',
      'Joker',
      'Stands for any card. If you have the real one, swap it and lay the joker back down right away.',
      'e',
    ],
    ['A', '11 points', 'Before a 2 the Ace is only worth 1.'],
    ['K', '10 points', 'King, Queen, Jack and Ten are worth 10 each.'],
    ['20', 'Joker in hand', "If you're stuck with it at the end, it costs 20 points.", 'e'],
    ...(R.rounds > 1
      ? [['🟤', 'Droppings', 'One for every round you had the most points in. Just for show.', 'e'] as LegendItem]
      : []),
    ...(R.klopfen
      ? [
          [
            '✊',
            'Knock',
            "Take the discard out of turn, plus a penalty card. Whoever's turn it is goes first.",
            'e',
          ] as LegendItem,
        ]
      : []),
  ];
}

addLegendRomme(legendRomme);
