/* Englischer Zwilling von quick.ts (Weg A): gleiche Kennungen in derselben Reihenfolge, nur der Text ist englisch. */
import { PHRASE_FREE } from '../../game/cosmetics';

export { PHRASE_FREE };

export const PHRASES: Readonly<Record<string, string>> = {
  hallo: 'Hi everyone!',
  gutgespielt: 'Well played!',
  glueck: 'Lucky you.',
  nawarte: 'Just you wait…',
  knapp: 'That was close!',
  respekt: 'Respect.',
  revanche: 'Rematch?',
  tschuess: 'Bye!',
  autsch: 'Ouch.',
  hae: 'Huh?',
  schneller: 'Faster please 😴',
  nichtsgesehen: "I didn't see a thing.",
  oha: 'Whoa!',
  laeuft: "I'm on a roll.",
  nichtschonwieder: 'Not again…',
  pokerface: 'Poker face 😐',
  gewusst: 'Knew it.',
  mutig: 'Bold!',
  spannend: 'Exciting!',
  gleichknallts: "It's about to blow.",
  zufall: 'Luck? Nope.',
  kaffee: 'Grabbing a coffee ☕',
  absicht: 'Totally on purpose.',
  lehrstunde: 'Need a lesson?',
  plan: 'I have a plan.',
  keinegnade: 'No mercy!',
  zuleicht: 'Too easy.',
  gemischt: 'Who shuffled?!',
  taschentuch: 'Tissue?',
  bluff: 'Bluff or not?',
  verbeugen: 'Bow down.',
  chronik: 'This goes in the history books.',
  applaus: 'Applause, please!',
  unaufhaltsam: "I'm unstoppable.",
  ehrfurcht: 'Awe will do.',
  krone: "Throne's taken, thanks.",
};

export const phraseOf = (text: string): string | undefined => Object.keys(PHRASES).find((n) => PHRASES[n] === text);

export const QUICK: readonly string[] = PHRASE_FREE.map((n) => PHRASES[n]);

/** Titel des Bogens (src/open/quick.ts) */
export const QUICK_TITLE = 'Quick phrases';
