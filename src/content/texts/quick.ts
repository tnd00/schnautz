/**
 * Phrasen (W63): Texte zu den Kennungen `phrase.<name>` aus dem Katalog (src/content/cosmetics.json), in derselben
 * Reihenfolge. Am Tisch reist der deutsche Text, die App zeigt die Phrase über ihre Kennung in ihrer Sprache.
 */
export const PHRASES: Readonly<Record<string, string>> = {
  hallo: 'Hallo zusammen!',
  gutgespielt: 'Gut gespielt!',
  glueck: 'Glück gehabt.',
  nawarte: 'Na warte…',
  knapp: 'Das war knapp!',
  respekt: 'Respekt.',
  revanche: 'Revanche?',
  tschuess: 'Tschüss!',
  autsch: 'Autsch.',
  hae: 'Hä?',
  schneller: 'Schneller bitte 😴',
  nichtsgesehen: 'Ich hab nichts gesehen.',
  oha: 'Oha!',
  laeuft: 'Läuft bei mir.',
  nichtschonwieder: 'Nicht schon wieder…',
  pokerface: 'Pokerface 😐',
  gewusst: 'Hab ich gewusst.',
  mutig: 'Mutig!',
  spannend: 'Spannend!',
  gleichknallts: "Gleich knallt's.",
  zufall: 'Zufall? Nein.',
  kaffee: 'Kurz Kaffee holen ☕',
  absicht: 'Das war Absicht.',
  lehrstunde: 'Lehrstunde gefällig?',
  plan: 'Ich hab einen Plan.',
  keinegnade: 'Keine Gnade!',
  zuleicht: 'Zu leicht.',
  gemischt: 'Wer hat gemischt?!',
  taschentuch: 'Taschentuch?',
  bluff: 'Bluff oder nicht?',
  verbeugen: 'Verbeugt euch.',
  chronik: 'Das kommt in die Chronik.',
  applaus: 'Applaus, bitte!',
  unaufhaltsam: 'Ich bin unaufhaltsam.',
  ehrfurcht: 'Ehrfurcht genügt.',
  krone: 'Die Krone sitzt. 👑',
};

/** Kennung zum Text (der Gastgeber prüft den Besitz über die Kennung), sonst undefined */
export const phraseOf = (text: string): string | undefined => Object.keys(PHRASES).find((n) => PHRASES[n] === text);

/**
 * Die zwölf Kurzsprüche von 2.16 in ihrer Reihenfolge. Auf der Webseite bleiben sie frei (wie die freien Würfe), in
 * der App gilt der Katalog: dort zeigt das Menü nur die eigene Liste.
 */
export const PHRASE_FREE: readonly string[] = [
  'hallo',
  'gutgespielt',
  'glueck',
  'nawarte',
  'knapp',
  'autsch',
  'respekt',
  'hae',
  'schneller',
  'nichtsgesehen',
  'revanche',
  'tschuess',
];

/** Kurzsprüche an offenen Tischen (2.16) ohne eigene Liste, als Text */
export const QUICK: readonly string[] = PHRASE_FREE.map((n) => PHRASES[n]);
