// Englischer Zwilling: rules-doc.en.ts, Logik dort gleich halten
/*
 * Regeln als Daten (W25): Jeder Regeltext steht nur hier. Das Regelfenster (render/rules.ts) zeichnet daraus sein HTML,
 * die native App holt dieselben Daten über die Brücke (Typ RulesDoc in SchnautzKit/BridgeData.swift). Nie statisch ins
 * Einstiegsstück importieren, die Brücke lädt das Modul per import().
 */
import { SC_NAME } from '../../content/texts/common';
import {
  AUTO_NEXT_MS,
  BU_HAND,
  BU_PICK_SECS,
  BU_RUF_MS,
  buTurns,
  CB_HAND,
  CB_KAMI,
  CB_PENALTY,
  CB_RESET_AT,
  CB_RESET_TO,
  CB_ROUNDS,
  CB_TARGETS,
  CB_TWO_DECKS,
  DEFAULT_RULES,
  DK_FIRST_MAX,
  DK_FULL_DECK,
  DK_HAND,
  DK_MAX_ATTACK,
  GI_ALL_PTS,
  GI_BRAKE,
  MAX_SEATS,
  MIN_SEATS,
  MM_BRAKE,
  MM_BRAKE_FEW,
  MM_BRAKE_TWO,
  MM_HAND,
  MM_MAU_MS,
  MM_TWO_DECKS,
  MM_WISH_SECS,
  OPEN_SEATS_MAX,
  openSeats,
  PA_BONUS,
  PA_BONUS_AT,
  PA_DICE,
  PA_EXTRA,
  PA_EXTRA_BIG,
  PA_FIELDS,
  PA_FIXED,
  PA_ROLLS,
  PA_SERVED,
  PA_SHORT,
  RA_BRAKE,
  SC_AUTO_ONE,
  SC_CAPS,
  SH_TWO_DECKS,
  shWinMs,
  turnDefault,
} from '../../game/constants';
import type { CbRules, DkRules, GameKind, PaRules, Rules, ShRules, View } from '../../game/types';
import { CB_SNAP_GRACE_MS, CB_SNAP_SLOW_MS } from '../../game/cabo';
import { CB_POWER_SECS, paFirstSecs } from '../../game/clock';
import { GL_TIE_MS } from '../../game/glocke-zeit';
import { LOSER_MARK, LOSER_NAME, ruleTags, unreachable } from '../../game/games';
import { listJoin, num } from '../dom';
import { zuWord } from '../helpers';
import { legendItems, legendTitle } from './legend';
import './legend-romme';
import { deviationNotes } from './gamesettings';

/**
 * Absätze sind Markdown ohne HTML, nur `**fett**` und `*kursiv*`. Der erste Absatz des ersten Abschnitts ist der
 * Einstieg, das Regelfenster zeigt ihn groß über Sonderregeln und Übersicht.
 */
export interface RulesDoc {
  game: GameKind;
  /** Regeln kommen vom Tisch (gleiches Spiel), sonst Standardregeln */
  atTable: boolean;
  /** Abweichungen vom Standard am Tisch, leer bei Standard. `section` ist der Titel des Abschnitts, der die Regel erklärt (W30) */
  /** `key` ist ihr Kürzel wie im Verzeichnis (ruleTags, `cb.target=50`), daraus wählt die App das Zeichen (W71) */
  sonder: { title: string; text: string; section: string; key?: string }[];
  glance?: { title: string; rows: { label: string; text: string }[] };
  sections: RulesSection[];
}
export interface RulesSection {
  title: string;
  /** Kurzes Wort für die Sprungleiste, fehlt bei Abschnitten ohne Sprungmarke */
  jump?: string;
  paragraphs: string[];
}

const sec = (title: string, ...paragraphs: string[]): RulesSection => ({ title, paragraphs });
/** Abschnitt mit Sprungmarke. `jump` ist kurz, die Marken müssen am Handy in eine Zeile passen. */
const jsec = (jump: string, title: string, ...paragraphs: string[]): RulesSection => ({ title, jump, paragraphs });

/** Regeln für die Brücke: am Tisch die des Tisches, für andere Spiele und ohne Tisch der Standard. */
export function rulesDoc(game: GameKind, v: View | null): RulesDoc {
  const at = v?.game === game;
  return rulesDocOf(game, at && v ? v.rules : { ...DEFAULT_RULES, turnSecs: turnDefault(game) }, at);
}

export function rulesDocOf(g: GameKind, r: Rules, atTable: boolean): RulesDoc {
  const sections = sectionsOf(g, r).filter((s): s is RulesSection => !!s);
  const like = LIKE[g];
  if (like) sections[0].paragraphs.unshift(like);
  if (r.turnSecs) sections.push(sec('Zeitlimit', timeText(g, r)));
  // Auch ohne Uhr, die Sonderregel „Ohne Zeitlimit“ springt hierher
  else
    sections.push(
      sec(
        'Zeitlimit',
        'An diesem Tisch läuft keine Uhr. Niemand wird gehetzt, alle haben so lange Zeit, wie sie brauchen.',
      ),
    );
  // 2.30: src/net/unpaid.ts
  if (r.stake)
    sections.push(
      sec(
        'Einsatz',
        'Hier geht es um Coins, gesetzt wird beim Start jeder Partie. Losgelegt wird erst, wenn alle Einsätze im Topf sind. Kommt deiner nicht an, etwa weil dein Netz weg war, spielt nach rund 45 Sekunden die KI für dich. Abgebucht wird dann nichts und zur nächsten Partie bist du wieder willkommen. Aus einem anderen Grund fliegt aus einer laufenden Partie niemand raus.',
        'Bricht jemand die Partie für alle ab, ist der eigene Einsatz weg. Wer noch mitspielt, bekommt den vollen Einsatz zurück, Gewinne gibt es dann keine. Zu zweit gewinnt dann die andere Person. Ist das Handy des Gastgebers mitten in der Partie rund eine Minute weg, zählt das auch als Abbruch.',
      ),
    );
  const titles = new Set(sections.map((s) => s.title));
  // `sh.four=0` → `four`
  const tags = new Map(ruleTags(r, g).map((t) => [t.replace(/^\w+\.|=.*$/g, ''), t]));
  return {
    game: g,
    atTable,
    sonder: deviationNotes(r, g).map(({ rule, ...n }) => ({
      ...n,
      // Rückfall auf den Einstieg nur zur Sicherheit, der Unit-Test verlangt für jede Regel einen eigenen Abschnitt
      section: (HOME[rule] ?? []).find((t) => titles.has(t)) ?? sections[0]!.title,
      key: tags.get(rule),
    })),
    glance: { title: `${legendTitle(g)} auf einen Blick`, rows: glanceRows(g, r) },
    sections,
  };
}

/**
 * Abschnitte, die eine Sonderregel erklären, je Schlüssel aus deviationNotes. Der erste, den es mit diesen Regeln
 * gibt, ist das Sprungziel (W30). Die Schlüssel sind über alle Spiele eindeutig.
 */
const HOME: Record<string, string[]> = {
  turnSecs: ['Zeitlimit'],
  // Schnautz
  lives: ['Leben und Schwimmen'],
  feuer: ['Schnautz und Feuer', 'Schnautz'],
  dealerChoice: ['Ablauf'],
  knockFirst: ['Klopfen'],
  knockDouble: ['Klopfen'],
  oneSwim: ['Leben und Schwimmen'],
  low21: ['Leben und Schwimmen'],
  noPass: ['Ablauf'],
  // Shithead, ohne eigenen Abschnitt erklärt Sonderkarten die Bombe
  two: ['Sonderkarten'],
  three: ['Sonderkarten', 'Sechsen drehen'],
  seven: ['Sonderkarten'],
  ten: ['Sonderkarten'],
  eight: ['Sonderkarten', 'Die 8'],
  nine: ['Sonderkarten', 'Was ein Wurf wert ist', 'Die 9'],
  luck: ['Ablauf'],
  four: ['4er reinwerfen', 'Sonderkarten'],
  // „Mehr Zeit“ heißt in Shithead und Spicker gleich
  slow: ['4er reinwerfen', 'Schnappen'],
  cut: ['Einwerfen', 'Sonderkarten'],
  deck5: ['Worum es geht'],
  // Durak
  transfer: ['Weiterschieben'],
  show: ['Weiterschieben'],
  near: ['Angreifen und nachlegen'],
  five: ['Angreifen und nachlegen'],
  deck: ['Geben und Trumpf'],
  six: ['Geben und Trumpf'],
  cheat: ['Schummeln'],
  // Spicker
  target: ['Ende'],
  open: ['Dein Zug'],
  snap: ['Schnappen'],
  kami: ['Wertung'],
  minus: ['Hausregeln aus Cambio', 'Kartenwerte'],
  king: ['Hausregeln aus Cambio', 'Fähigkeiten'],
  steal: ['Hausregeln aus Cambio', 'Schnappen'],
  guard: ['Hausregeln aus Cambio', 'Spick rufen'],
  rounds: ['Ende', 'Wertung und Ende', 'Ende und Wertung'],
  among: ['Fähigkeiten'],
  fifth: ['Wertung'],
  // Pasch
  more: ['Weitere Pasche'],
  force: ['Weitere Pasche'],
  hundred: ['Weitere Pasche'],
  call: ['Hausregeln an diesem Tisch', 'Hausregeln'],
  order: ['Hausregeln an diesem Tisch', 'Hausregeln'],
  short: ['Kurze Partie'],
  drop: ['Würfel vom Tisch'],
  save: ['Hausregeln an diesem Tisch', 'Hausregeln'],
  served: ['Hausregeln an diesem Tisch', 'Hausregeln'],
  low: ['Hausregeln an diesem Tisch', 'Hausregeln'],
  // Schocken, three und nine stehen bei Shithead
  halves: ['Worum es geht'],
  jule: ['Was ein Wurf wert ist'],
  doof: ['Was ein Wurf wert ist'],
  hand: ['Was ein Wurf wert ist'],
  ones: ['Dein Zug'],
  // Rommé, rounds steht bei Spicker
  first40: ['Zum ersten Mal auslegen'],
  pure: ['Zum ersten Mal auslegen'],
  klopfen: ['Klopfen'],
  late: ['Dein Zug'],
  around: ['Reihen und Sätze'],
  // Mau-Mau, eight und nine stehen bei Shithead, rounds bei Spicker
  stack: ['Die 7', 'Ziehkarten'],
  jack: ['Der Bube'],
  ace: ['Das Ass'],
  noplay: ['Dein Zug'],
  noend: ['Ende und Wertung'],
  // Gier
  goal: ['Wer gewinnt'],
  plain: ['Die Karten'],
  reihum: ['Eine Runde'],
  // Bunt
  swap: ['Die 7 und die 0'],
  draw: ['Dein Zug'],
  wild: ['Alles weg'],
  // Klingelstreich
  hauls: ['Wer gewinnt'],
  // Rausschmiss
  figs: ['Das Brett'],
  zwang: ['Rauswerfen'],
  haus: ['Ab nach Hause'],
  tor: ['Rauswerfen'],
  sechs: ['Raus aufs Feld'],
};

/** Zeilen der Übersicht aus den Einträgen der Legende, damit ihre Texte nur in legend.ts stehen */
function glanceRows(g: GameKind, r: Rules): { label: string; text: string }[] {
  return legendItems(g, r).map(([label, title, text]) => ({ label, text: `**${title}** ${text}` }));
}

/**
 * Zeitlimit je Spiel. Doppelte Zeit gibt es nur in der Shithead-Tauschrunde und beim Ansehen zu Beginn jeder
 * Spicker-Runde (src/game/clock.ts), Schnautz und Durak haben nichts davon.
 */
function timeText(g: GameKind, r: Rules): string {
  const s = r.turnSecs;
  // Spicker und Pasch: Die KI spielt den ganzen Rest des Zugs (playFor in src/net/clock.ts)
  const was = g === 'cabo' || g === 'pasch' || g === 'schocken' ? 'deinen Zug zu Ende' : 'einmal für dich';
  const weiter =
    'danach spielst du ganz normal weiter. Läuft sie dreimal hintereinander ab, spielt die KI so lange für dich, bis du wieder selbst spielst, dich bereit meldest oder „Ich bin wieder da“ tippst.';
  const ki = `Läuft die Zeit ab, spielt die KI ${was}, ${weiter}`;
  switch (g) {
    case 'durak':
    case 'schnautz':
      return `Jeder Zug hat ${s} Sekunden. ${ki} Solange Karten fliegen, steht die Uhr.`;
    case 'pasch':
      return `Jeder Wurf hat ${s} Sekunden, in der ersten Runde ${paFirstSecs(s)}. Nach jedem Wurf beginnt die Uhr von vorn, nach dem ${(r.pa ?? DEFAULT_RULES.pa).save ? 'letzten' : 'dritten'} bleibt die Hälfte mehr zum Eintragen. ${ki}`;
    case 'schocken':
      return `Jeder Wurf hat ${s} Sekunden, danach beginnt die Uhr von vorn. ${ki} Nach dem Lüften wartet sie, bis die Deckel verteilt sind.`;
    case 'romme':
      return `Jeder Zug hat ${s} Sekunden. Läuft die Zeit ab, kommen unfertige Figuren zurück auf deine Hand. Die KI zieht dann für dich und legt eine Karte ab, ${weiter}`;
    case 'maumau':
      return `Jeder Zug hat ${s} Sekunden, fürs Aussuchen einer Farbe gibt es ${MM_WISH_SECS} dazu. Läuft die Zeit ab, ziehst du von selbst eine Karte oder die ganze Strafe. ${(r.mm ?? DEFAULT_RULES.mm).noplay ? '' : 'Hast du schon gezogen, behältst du die Karte. '}Gelegt wird nie für dich. Hast du nach einem Buben keine Farbe gewählt, gilt die, von der du am meisten hast. ${weiter[0].toUpperCase()}${weiter.slice(1)}`;
    case 'bunt':
      return `Jeder Zug hat ${s} Sekunden, fürs Aussuchen gibt es ${BU_PICK_SECS} dazu. Läuft die Zeit ab, ziehst du von selbst${(r.bu ?? DEFAULT_RULES.bu).draw ? ', bis eine Karte passt,' : ' eine Karte'} oder die ganze Strafe. Gelegt wird für dich nur um Coins. Hast du keine Farbe gewählt, gilt die, von der du am meisten hast. ${weiter[0].toUpperCase()}${weiter.slice(1)}`;
    case 'gier':
      return `${(r.gi ?? DEFAULT_RULES.gi).reihum ? `Jeder Zug hat ${s} Sekunden` : `Für jede Karte hast du ${s} Sekunden`}. Läuft die Zeit ab, bist du satt. Liegt noch keine Zahl vor dir, bekommst du stattdessen eine Karte. ${(r.gi ?? DEFAULT_RULES.gi).plain ? '' : 'Ein angefangener Nachschlag läuft von selbst zu Ende. Hast du kein Opfer gewählt, trifft es per Zufall jemand anderen. '}${weiter[0].toUpperCase()}${weiter.slice(1)}`;
    case 'glocke':
      return `Jeder Zug hat ${s} Sekunden. Läuft die Zeit ab, dreht sich deine Karte von selbst um. Geklingelt wird nie für dich. ${weiter[0].toUpperCase()}${weiter.slice(1)} Um eine Klingel läuft keine Uhr.`;
    case 'raus':
      return `Jeder Wurf und jeder Zug hat ${s} Sekunden. Läuft die Zeit ab, würfelt oder zieht die KI einmal für dich. Passiert das dreimal hintereinander schon beim ersten Wurf, spielt sie weiter, bis du wieder selbst spielst, dich bereit meldest oder „Ich bin wieder da“ tippst.`;
    case 'cabo':
      return `Jeder Zug hat ${s} Sekunden, das Ansehen zu Beginn jeder Runde ${s * 2}. Legst du eine Karte mit Fähigkeit ab, bekommst du ${CB_POWER_SECS} Sekunden dazu. ${ki} Die Uhr beginnt erst, wenn die Karten vom Zug davor liegen.`;
    case 'shithead':
      return `Jeder Zug hat ${s} Sekunden, die Tauschrunde ${s * 2}. ${ki} Solange Karten fliegen${(r.sh ?? DEFAULT_RULES.sh).four ? ' oder 4er reinkommen' : ''}, steht die Uhr.`;
    default:
      return unreachable(g);
  }
}

/** Abschnitte je Spiel, `null` für Abschnitte, die es mit diesen Regeln nicht gibt. */
type Secs = (RulesSection | null)[];

/**
 * Erster Satz der Anleitung: womit man das Spiel vergleichen kann. Ohne die Namen der Vorbilder (User, 28.12.2026), die
 * stehen nur auf den Spielkarten (`aka` in games.json)
 */
const LIKE: Partial<Record<GameKind, string>> = {
  gier: 'Wer 17 und 4 kennt, ist sofort drin.',
  glocke: 'Augen auf, Finger an die Klingel.',
  raus: 'Würfeln, laufen und alle nerven, die im Weg stehen.',
};

function sectionsOf(g: GameKind, r: Rules): Secs {
  switch (g) {
    case 'shithead':
      return rulesSh(r.sh || DEFAULT_RULES.sh);
    case 'durak':
      return rulesDurak(r.dk ?? DEFAULT_RULES.dk);
    case 'schnautz':
      return rulesSchnautz(r);
    case 'cabo':
      return rulesCabo(r.cb ?? DEFAULT_RULES.cb);
    case 'pasch':
      return rulesPasch(r.pa ?? DEFAULT_RULES.pa);
    case 'schocken':
      return rulesSchocken(r);
    case 'romme':
      return rulesRomme(r);
    case 'maumau':
      return rulesMaumau(r);
    case 'bunt':
      return rulesBunt(r);
    case 'gier':
      return rulesGier(r);
    case 'glocke':
      return rulesGlocke(r);
    case 'raus':
      return rulesRaus(r);
    default:
      return unreachable(g);
  }
}

function rulesSh(R: ShRules): Secs {
  const sp: string[] = [];
  if (R.two) sp.push('Die 2 geht immer. Danach ist wieder alles erlaubt.');
  if (R.three) sp.push('Die 3 ist durchsichtig. Sie geht immer und für den Nächsten zählt die Karte darunter.');
  if (R.seven) sp.push('Nach einer 7 muss der Nächste 7 oder niedriger legen.');
  if (R.eight) sp.push('Jede 8 lässt eine andere Person aussetzen, gezählt wird reihum ohne dich.');
  if (R.nine)
    sp.push(
      'Jede 9 dreht die Richtung, danach geht es andersherum weiter. Zwei auf einmal heben sich auf, zu zweit passiert nichts. Verbrennt der Stapel dabei, dreht sich auch nichts.',
    );
  if (R.ten) sp.push('Die 10 geht immer und verbrennt den Stapel. Wer sie legt, ist gleich nochmal dran.');
  sp.push(
    'Vier gleiche Karten hintereinander sind eine Bombe und verbrennen den Stapel ebenfalls. Wer die vierte legt, ist gleich nochmal dran.' +
      (R.three ? ' Eine 3 dazwischen unterbricht die Reihe.' : ''),
  );
  // Nur diese drei zählen beim Anfangen nicht, 7 und 8 schon (shAlways in src/game/shithead.ts)
  const free = [R.two && '2', R.three && '3', R.ten && '10'].filter((x): x is string => !!x);
  const two = R.deck5 ? SH_TWO_DECKS - 1 : SH_TWO_DECKS;
  return [
    sec(
      'Worum es geht',
      `Auch bekannt als Palace oder Karma. Gespielt wird mit 52 Karten, ab ${two} Leuten mit zwei Decks. Das Ass ist am höchsten.`,
      'Werde alle deine Karten los. Wer am Ende als Letzter noch Karten hat, ist der Shithead und trägt den ' +
        LOSER_MARK.shithead +
        ', bis die nächste Partie Shithead vorbei ist.',
    ),
    jsec(
      'Aufbau',
      'Aufbau',
      'Jeder bekommt drei verdeckte Karten, darauf drei offene und dazu drei auf die Hand. Vor dem Start darfst du Handkarten mit deinen offenen Tischkarten tauschen.',
    ),
    jsec(
      'Ablauf',
      'Ablauf',
      'Wer die niedrigste Handkarte hat, fängt an. ' +
        (free.length ? `${listJoin(free)} ${free.length > 1 ? 'zählen' : 'zählt'} dabei nicht. ` : '') +
        'Bei gleicher Karte rückt der Vorrang mit jeder Partie einen Platz weiter.',
      'Du legst eine oder mehrere Karten mit gleichem Wert auf den Stapel. Sie müssen gleich hoch oder höher sein als die oberste Karte. Danach ziehst du wieder auf drei Handkarten nach, solange der Nachziehstapel reicht.',
      'Kannst oder willst du nicht legen, nimmst du den ganzen Stapel auf und dein Zug ist vorbei.',
      ...(R.luck
        ? [
            'Oder du probierst dein Glück. Solange der Nachziehstapel liegt, darfst du statt einer Handkarte blind seine oberste Karte spielen. Passt sie, gilt sie wie gelegt. Passt sie nicht, nimmst du den Stapel samt dieser Karte auf.',
          ]
        : []),
    ),
    sec(
      'Tischkarten',
      'Sind Nachziehstapel und Hand leer, spielst du deine offenen Tischkarten. Danach kommen die verdeckten, blind und eine nach der anderen. Passt die aufgedeckte Karte nicht, nimmst du den Stapel samt dieser Karte auf.',
    ),
    jsec('Sonderkarten', 'Sonderkarten', ...sp),
    R.four
      ? jsec(
          '4er',
          '4er reinwerfen',
          `Immer wenn ein neuer Stapel beginnt, also am Anfang, ${R.ten ? 'nach einer 10, ' : ''}nach einer Bombe und nach dem Aufnehmen, dürfen alle ihre 4er von der Hand per Knopf reinwerfen (bei leerer Hand die offenen vom Tisch), auch die Person am Zug. An der Reihenfolge ändert das nichts.`,
          'Wer dran ist, wartet höchstens ' +
            Math.round(shWinMs({ sh: R }) / 1000) +
            ' Sekunden und darf in der Zeit selbst schon reinwerfen. Danach spielt sie ganz normal, mit ihrer ersten Karte ist das Fenster zu. Reinwerfen ist freiwillig, du kannst deine 4 auch einfach im eigenen Zug legen. Wer die vierte 4 reinwirft, macht eine Bombe und ist dran.',
        )
      : null,
    R.cut
      ? sec(
          'Einwerfen',
          'Hast du die Karten, die oben auf dem Stapel zu vier gleichen fehlen, darfst du sie jederzeit als Bombe einwerfen, auch wenn du nicht dran bist. Offene Tischkarten zählen erst, wenn deine Hand leer ist. Der Stapel verbrennt und du bist als Nächstes dran. Wer zuerst drückt, gewinnt das Rennen.',
        )
      : null,
    sec(
      'Tippen',
      'Wer fertig ist, tippt einmal pro Partie, wer Shithead wird. Ein Treffer bringt so viele Punkte, wie beim Tippen noch Leute im Rennen sind, weniger einen. Früh lohnt sich also. Die Punkte stehen in der Bestenliste.',
    ),
    sec(
      'Revanche',
      'Der Shithead kann im Ergebnisfenster Revanche gegen den Sieger fordern. Das zählt als bereit, der Sieger ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer den besseren Platz holt.',
    ),
  ];
}

/** Kleinste Karte je Deck bei Durak */
const DK_FROM: Readonly<Record<number, number>> = { 24: 9, 36: 6, 52: 2 };

function rulesDurak(R: DkRules): Secs {
  const small = DK_FULL_DECK - 1;
  return [
    sec(
      'Worum es geht',
      'Durak ist Russisch für Narr. Den Titel will keiner haben. ' +
        (R.deck
          ? ''
          : `Bis ${zuWord(small)} spielt ihr mit 36 Karten von der 6 bis zum Ass, ab ${DK_FULL_DECK} Leuten mit allen 52. `) +
        'Das Ass ist am höchsten.',
      'Werde alle deine Karten los. Wer zuerst keine mehr hat, holt die Krone. Werden zwei zugleich als Erste fertig, gibt es keine Krone und auch die alte ist weg. Wer am Ende als Letzter noch Karten hat, ist der Durak.',
    ),
    jsec(
      'Aufbau',
      'Geben und Trumpf',
      `Jeder bekommt ${DK_HAND} Karten. Die unterste Karte des Stapels liegt offen darunter. Ihre Farbe ist Trumpf für die ganze Partie, gezogen wird sie als letzte.`,
      `Spielen ${R.deck === 24 ? 4 : small} Leute mit ${R.deck === 24 ? 24 : 36} Karten, bleibt kein Stapel übrig. Dann zeigt die zuletzt gegebene Karte den Trumpf und bleibt auf der Hand.`,
      ...(R.deck
        ? [
            `An diesem Tisch gilt das Deck mit ${R.deck} Karten von der ${DK_FROM[R.deck]} bis zum Ass. Reicht es nicht für ${DK_HAND} Karten je Person, nehmt ihr das nächstgrößere.`,
          ]
        : []),
      ...(R.six
        ? [
            'Wer den kleinsten Trumpf des Decks hat, darf ihn jederzeit gegen die offene Karte unter dem Stapel tauschen, auch wenn gerade andere dran sind. Tippe dafür auf den Stapel. Ist er leer, geht das nicht mehr.',
          ]
        : []),
    ),
    jsec(
      'Angriff',
      'Angreifen und nachlegen',
      'Wer angreift, legt eine Karte oder mehrere mit gleichem Wert vor den Verteidiger. Solange der Angriff läuft, dürfen ' +
        (R.near ? 'die beiden Nachbarn des Verteidigers' : 'alle außer dem Verteidiger') +
        ' nachlegen. Erlaubt sind nur Werte, die schon auf dem Tisch liegen, egal ob angegriffen oder geschlagen.',
      'Wer nichts mehr nachlegen will, passt. Wer gepasst hat, darf erst wieder nachlegen, wenn durch Schlagen ein neuer Wert auf den Tisch kommt oder der Verteidiger aufnimmt. Schlägt er mit einem Wert, der schon liegt, bleibt es beim Passen.',
      `In einen Angriff passen höchstens ${DK_MAX_ATTACK} Karten und nie mehr, als der Verteidiger ${R.transfer ? 'auf der Hand hatte, als der Angriff bei ihm ankam' : 'zu Beginn auf der Hand hatte'}.`,
      ...(R.five ? [`Bis zum ersten Bito der Partie passen sogar nur ${DK_FIRST_MAX} Karten hinein.`] : []),
      ...(R.near && R.transfer ? ['Wird weitergeschoben, zählen die Nachbarn der Person, die dann verteidigt.'] : []),
    ),
    jsec(
      'Abwehr',
      'Verteidigen und aufnehmen',
      'Der Verteidiger schlägt jede Angriffskarte einzeln, mit einer höheren Karte derselben Farbe oder mit einem Trumpf. Gegen einen Trumpf hilft nur ein höherer Trumpf.',
      'Kannst oder willst du nicht schlagen, nimmst du alles auf. Die anderen dürfen dir dann noch Karten dazulegen, die du gleich mit einsammelst.',
    ),
    sec(
      'Bito und nachziehen',
      'Ist alles geschlagen, ist der Angriff abgewehrt, sobald alle anderen passen oder keine Karte mehr hineinpasst. Das heißt Bito. Die Karten kommen auf den Bito-Stapel und sind aus dem Spiel, der Verteidiger greift als Nächstes an. Wer aufgenommen hat, setzt aus, dann greift die Person nach ihm an.',
      `Danach ziehen alle wieder auf ${DK_HAND} Karten nach, solange der Stapel reicht. Zuerst der Angreifer, dann die anderen reihum, der Verteidiger zuletzt.`,
    ),
    R.transfer
      ? sec(
          'Weiterschieben',
          'Solange noch nichts geschlagen ist, darf der Verteidiger eine oder mehrere Karten mit demselben Wert dazulegen. Dann muss die nächste Person alles abwehren. Sie braucht dafür mindestens so viele Karten, wie dann auf dem Tisch liegen.',
          'Auch sie darf wieder weiterschieben. Nachgezogen wird wie immer ab dem Angreifer, wer am Ende verteidigt, kommt zuletzt.',
          ...(R.show
            ? [
                'Hast du den Trumpf vom gleichen Wert, reicht es, ihn zu zeigen. Er bleibt auf deiner Hand und der Angriff wandert weiter. Jeder Trumpf darf das nur einmal pro Angriff. Legen darfst du ihn trotzdem, etwa um fertig zu werden.',
              ]
            : []),
        )
      : sec(
          'Weiterschieben',
          'Weiterschieben ist ein Schalter in den Einstellungen und normalerweise aus. Ist es an, darf der Verteidiger vor dem ersten Schlag den gleichen Wert dazulegen. Dann muss die nächste Person alles abwehren.',
        ),
    ...(R.cheat
      ? [
          sec(
            'Schummeln',
            'Beim Nachlegen und beim Schlagen geht auch eine Karte, die nicht passt. Tippe sie zweimal an oder zieh sie auf den Tisch. Beim Eröffnen und Weiterschieben bleibt ihr ehrlich.',
            'Kommt dir eine Karte faul vor, tippe sie auf dem Tisch an. Stimmt es, geht sie zurück auf die Hand. Wer sie nachgelegt hat, legt in diesem Angriff nichts mehr nach. Wer damit geschlagen hat, nimmt auf.',
            'Liegst du daneben, glaubt dir in diesem Angriff niemand mehr und nachlegen darfst du auch nicht mehr. Bevor ein Angriff vom Tisch geht, bleibt er immer kurz liegen, damit alle noch einmal hinsehen können.',
            'Die KI schummelt nie, aber sie passt auf.',
            'Um Coins wird nie geschummelt.',
          ),
        ]
      : []),
    sec(
      'Wer anfängt',
      'In der ersten Partie greift an, wer den niedrigsten Trumpf hat. Hat niemand einen, entscheidet der Zufall. Danach wird der Durak der letzten Partie zuerst angegriffen, von der Person rechts von ihm. Strafe muss sein.',
    ),
    jsec(
      'Ende',
      'Ende',
      'Ist der Stapel leer, ist fertig, wer keine Karten mehr hat. Wer als Letzter Karten hält, ist der Durak und trägt den ' +
        LOSER_MARK.durak +
        ', bis die nächste Partie Durak vorbei ist. Nimmt er im letzten Angriff eine ungeschlagene 6 auf, kommt eine Krawatte dazu, bei mehreren gibt es Schulterklappen (nur mit 36 Karten).',
      'Werden die Letzten ihre Karten gleichzeitig los, ist es unentschieden. Dann gibt es keinen Durak und in der nächsten Partie fängt wieder der niedrigste Trumpf an.',
    ),
    sec(
      'Tippen',
      'Wer fertig ist, tippt einmal pro Partie, wer Durak wird. Ein Treffer bringt so viele Punkte, wie beim Tippen noch Leute im Rennen sind, weniger einen. Früh lohnt sich also. Die Punkte stehen in der Bestenliste.',
    ),
    sec(
      'Revanche',
      'Der Durak kann im Ergebnisfenster Revanche gegen den Sieger fordern. Das zählt als bereit, der Sieger ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer den besseren Platz holt.',
    ),
  ];
}

/** Hausregeln aus Cambio (2.13), nur die eingeschalteten */
function cambio(R: CbRules): RulesSection | null {
  const ps = [
    R.minus && 'Der rote König zählt −1 statt 0. Wer richtig Spick ruft und unter 0 liegt, behält die Minuspunkte.',
    R.king &&
      'Legst du einen schwarzen König vom Stapel ab, darfst du 👑 eine eigene und eine fremde Karte ansehen. Danach tauschst du die beiden oder behältst sie.',
    R.steal &&
      (R.snap
        ? 'Du darfst auch fremde Karten schnappen. Passt sie, gibst du dafür eine eigene Karte an ihren Platz. Liegst du daneben, kennen alle die fremde Karte und du bekommst eine Strafkarte.'
        : 'Fremde Karten schnappen ist an, wirkt aber erst, wenn auch Schnappen an ist.'),
    R.guard &&
      'Hat jemand Spick gerufen, tauscht und schnappt niemand mehr mit dieser Person.' +
        (R.snap ? ' Sie selbst schnappt dann auch nicht mehr.' : '') +
        ` Spionieren mit 9 oder 10 geht weiter${R.king ? ', der schwarze König nicht' : ''}.`,
  ].filter((x): x is string => !!x);
  return ps.length ? jsec('Cambio', 'Hausregeln aus Cambio', ...ps) : null;
}

function rulesCabo(R: CbRules): Secs {
  const targets = CB_TARGETS.join(' oder ');
  return [
    sec(
      'Worum es geht',
      `Ein Spiel fürs Gedächtnis und für Pokerfaces. Gespielt wird mit 52 Karten, ab ${CB_TWO_DECKS} Leuten mit zwei Decks.`,
      'Sammle so wenig Punkte wie möglich. Deine Karten liegen verdeckt vor dir und du siehst sie fast nie. Wer sich merkt, was wo liegt, wird die teuren Karten los.',
    ),
    sec(
      'Kartenwerte',
      'Das Ass zählt 1, die 2 bis 10 zählen, was draufsteht. Der Bube zählt 11, die Dame 12, der schwarze König 13.',
      R.minus
        ? 'Der rote König zählt an diesem Tisch −1 und ist die beste Karte im Spiel. Wer einen hat, sollte ihn nicht hergeben.'
        : 'Der rote König zählt 0 und ist die beste Karte im Spiel. Wer einen hat, sollte ihn nicht hergeben.',
    ),
    jsec(
      'Aufbau',
      'Aufbau',
      `Jeder bekommt ${CB_HAND} verdeckte Karten in einer Reihe, eine Karte liegt offen auf der Ablage. Zu Beginn jeder Runde suchst du dir zwei deiner Karten aus und siehst sie dir an.`,
      'Gezeigt werden sie nur ein paar Sekunden, danach musst du sie dir merken. Mitschreiben gilt nicht.',
    ),
    jsec(
      'Zug',
      'Dein Zug',
      'Du ziehst vom Stapel oder nimmst die oberste Karte der Ablage. Die Karte tauschst du gegen eine deiner Karten ein, die alte kommt offen auf die Ablage. Eine Karte von der Ablage musst du eintauschen, ' +
        (R.open
          ? 'sie liegt danach offen vor dir.'
          : 'sie liegt an diesem Tisch danach verdeckt vor dir. Gesehen haben sie trotzdem alle.'),
      'Du darfst auch mehrere Karten mit gleichem Wert auf einmal gegen die neue eintauschen. Dann liegen weniger Karten vor dir. Haben sie nicht alle den gleichen Wert, bleiben sie offen liegen, die neue geht auf die Ablage und du bekommst eine Strafkarte.',
      'Eine Karte vom Stapel darfst du auch gleich wieder ablegen. Hat sie eine Fähigkeit, darfst du sie nutzen.',
    ),
    jsec(
      'Fähigkeiten',
      'Fähigkeiten',
      'Mit einer 7 oder 8 darfst du 👁️ ansehen. Du schaust dir eine eigene Karte an.',
      'Mit einer 9 oder 10 darfst du 🔍 spionieren. Du schaust dir eine Karte von jemand anderem an.',
      'Mit Bube oder Dame gibt es einen 🔀 Blindtausch. Du tauschst eine deiner Karten gegen eine fremde, angesehen wird dabei keine der beiden. Kanntest du deine Karte, weißt du danach, was jetzt drüben liegt. ' +
        (R.open ? 'Eine offene Karte bleibt dabei offen.' : 'Auch eine offene Karte kommt dabei verdeckt an.'),
      ...(R.among
        ? [
            'An diesem Tisch darfst du beim Blindtausch auch die Karten von zwei anderen vertauschen und deine liegen lassen. Zwei Karten derselben Person tauschst du nie.',
          ]
        : []),
      'Das geht nur mit Karten, die du vom Stapel ziehst und gleich ablegst. Du darfst die Fähigkeit auch verfallen lassen.',
    ),
    sec(
      'Spick rufen',
      'Glaubst du, dass du am wenigsten hast, rufst du statt zu ziehen Spick. Alle anderen sind dann noch genau einmal dran, danach wird aufgedeckt.',
      'Ist der Stapel vorher leer, ist die Runde sofort vorbei, mit oder ohne Spick.',
    ),
    jsec(
      'Wertung',
      'Wertung',
      `Am Ende zählt die Summe deiner Karten. Wer Spick ruft und am wenigsten hat, bekommt 0 Punkte${R.minus ? ', eine Summe unter 0 bleibt stehen' : ''}. Gleichstand reicht dafür. Hat jemand weniger, gibt es die eigene Summe und ${CB_PENALTY} Strafpunkte obendrauf. Großes Maul, große Strafe.`,
      R.kami
        ? `Liegen bei jemandem genau zwei Damen und zwei schwarze Könige und sonst nichts, ist das Kamikaze. Alle anderen bekommen ${CB_KAMI} Punkte, die Person selbst 0. Das schlägt jeden Spick-Ruf.`
        : 'Kamikaze ist an diesem Tisch aus, zwei Damen und zwei schwarze Könige zählen ganz normal.',
      ...(R.fifth
        ? [
            `Wer falsch ruft, beginnt die nächste Runde mit ${CB_HAND + 1} statt ${CB_HAND} Karten. Ansehen darf man trotzdem nur zwei. Hat jemand anderes Kamikaze, gibt es keine Karte extra.`,
          ]
        : []),
      ...(R.target >= CB_RESET_AT && !R.rounds
        ? [
            `Wer genau auf ${CB_RESET_AT} Punkte kommt, fällt auf ${CB_RESET_TO} zurück. Das klappt bei jedem einmal pro Partie.`,
          ]
        : []),
    ),
    sec(
      'Nächste Runde',
      `Sind alle bereit oder sind ${Math.round(AUTO_NEXT_MS / 1000)} Sekunden um, geht es von selbst weiter. In der ersten Runde entscheidet der Zufall, wer anfängt. Danach fängt an, wer in der letzten Runde die wenigsten Punkte bekommen hat.`,
    ),
    sec(
      'Ende',
      (R.rounds
        ? `Nach ${CB_ROUNDS} Runden ist die Partie vorbei, Zielpunkte gibt es an diesem Tisch nicht.`
        : `Kommt jemand über ${R.target} Punkte, ist die Partie vorbei.`) +
        ` Wer dann die wenigsten Punkte hat, gewinnt und wird Spicker-König. Die Krone bleibt, bis jemand anderes eine Partie Spicker gewinnt.`,
      `Bei Gleichstand entscheidet die letzte Runde. Ist auch die gleich, gibt es keinen Sieger und die Krone bleibt, wo sie ist.${R.rounds ? '' : ` Die Zielpunkte (${targets}) stellt der Gastgeber vor dem Start ein.`}`,
    ),
    R.snap
      ? sec(
          'Schnappen',
          'Liegt oben auf der Ablage eine Karte und du hast eine mit dem gleichen Wert, darfst du sie draufwerfen, auch wenn du nicht dran bist. Dann liegt eine Karte weniger vor dir. Hast du gerade selbst gezogen, beende erst deinen Zug.',
          'Zieh deine Karte auf die Ablage oder tippe erst auf ⚡ Schnappen und dann auf die Karte. Bist du nicht dran, kannst du sie im Browser auch gedrückt halten, bis der Ring voll ist. Ein kurzer Tipp allein schnappt nie.',
          R.slow
            ? `Hat jemand die Karte überdeckt, zählt dein Schnapp noch ${CB_SNAP_SLOW_MS / 1000} Sekunden lang. Deine Karte kommt dann direkt auf die, zu der sie passt.`
            : `Hat jemand die Karte gerade erst überdeckt, zählt dein Schnapp noch ${CB_SNAP_GRACE_MS === 1000 ? 'eine Sekunde' : `${CB_SNAP_GRACE_MS / 1000} Sekunden`} lang. Deine Karte kommt dann direkt auf die gesehene.`,
          'Liegst du daneben, bleibt deine Karte offen liegen und du bekommst eine Strafkarte. Also erst denken, dann schnappen.',
        )
      : sec(
          'Schnappen',
          'Schnappen ist ein Schalter in den Einstellungen und normalerweise aus. Ist es an, darf jeder eine Karte mit dem gleichen Wert wie oben auf der Ablage jederzeit draufwerfen, auch außer der Reihe. Daneben kostet eine Strafkarte.',
        ),
    cambio(R),
    sec(
      'Die KI',
      'Die KI schummelt nicht und vergisst auch mal was. Je länger sie eine Karte nicht gesehen hat, desto eher ist die Karte vergessen. Manchmal merkt sie sich sogar einen falschen Wert. Genau wie ihr nach Mitternacht.' +
        (R.snap ? ' Beim Schnappen braucht sie einen Moment und übersieht auch mal eine Karte.' : ''),
    ),
    sec(
      'Revanche',
      'Wer am Ende die meisten Punkte hat, kann im Ergebnisfenster Revanche gegen den Spicker-König fordern. Das zählt als bereit, der König ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer den besseren Platz holt.',
    ),
  ];
}

function rulesSchnautz(r: Rules): Secs {
  return [
    sec(
      'Worum es geht',
      'Auch bekannt als Schwimmen, 31 oder Knack.',
      'Jeder hat drei Karten. Gezählt werden nur Karten derselben Farbe, in einer Farbe ist 31 das Höchste. Wer am Ende einer Runde am wenigsten hat, verliert ein Leben.',
    ),
    jsec(
      'Werte',
      'Kartenwerte',
      'Das Ass zählt 11. König, Dame, Bube und Zehn zählen 10. Neun, Acht und Sieben zählen so viel, wie draufsteht.',
      'Drei gleiche Karten (etwa drei Buben) zählen 30,5.' + (r.feuer ? ' Drei Asse sind Feuer und zählen 33.' : ''),
    ),
    jsec(
      'Ablauf',
      'Ablauf',
      r.dealerChoice
        ? 'Wer gibt, bekommt ein zweites Blatt. Nach einem Blick auf das erste Blatt entscheidet der Geber, ob er es behält oder blind das zweite nimmt. Das übrige Blatt kommt offen in die Mitte.'
        : 'Jeder bekommt drei Karten, drei weitere liegen offen in der Mitte.',
      'Wer die letzte Runde verloren hat, fängt an, auch in der nächsten Partie. Ganz am Anfang entscheidet der Zufall. Gegeben wird immer vom Platz davor.',
      r.noPass
        ? 'Wer dran ist, tauscht eine Karte mit der Mitte, tauscht alle drei oder klopft. Schieben gibt es an diesem Tisch nicht, auch nach dem Klopfen tauscht also jeder noch einmal.'
        : 'Wer dran ist, tauscht eine Karte mit der Mitte, tauscht alle drei, schiebt oder klopft. Schieben alle nacheinander, kommen drei neue Karten in die Mitte.',
    ),
    jsec(
      'Klopfen',
      'Klopfen',
      'Wer mit dem eigenen Blatt zufrieden ist, klopft. Alle anderen haben danach noch genau einen Zug. Dann wird aufgedeckt.' +
        (r.knockFirst ? '' : ' Klopfen geht erst, wenn jeder einmal dran war.') +
        (r.knockDouble
          ? ` Wer klopft und ${r.low21 ? 'selbst zahlen muss' : 'am Ende am wenigsten hat'}, verliert zwei Leben. Mit nur einem Leben heißt das sofort raus.` +
            (r.feuer ? ' Bei Feuer ist es nur eins.' : '')
          : ''),
    ),
    sec(
      'Schnautz' + (r.feuer ? ' und Feuer' : ''),
      'Wer 31 auf der Hand hat, deckt sofort auf und die Runde ist vorbei. Das Spiel merkt das automatisch.' +
        (r.dealerChoice ? ' Bekommt der Geber ein zweites Blatt, wird erst nach seiner Wahl aufgedeckt.' : '') +
        (r.feuer ? ' Bei Feuer verlieren alle anderen ein Leben.' : ''),
    ),
    jsec(
      'Ende',
      'Leben und Schwimmen',
      'Jeder startet mit ' +
        num(r.lives) +
        ' Leben. ' +
        (r.oneSwim
          ? 'Nur wer als Erstes keins mehr hat, schwimmt und darf weiterspielen. Trifft es mehrere in derselben Runde, schwimmen alle zusammen. Danach ist mit dem letzten Leben sofort Schluss.'
          : 'Wer das letzte verliert, schwimmt und darf weiterspielen.') +
        ' Wer schwimmend noch einmal verliert, ist raus. Wer als Letzter übrig bleibt, gewinnt.',
      r.low21
        ? 'Alle mit höchstens 20 verlieren ein Leben, dazu alle mit dem kleinsten Wert darüber. Das beste Blatt am Tisch zahlt nie und haben alle gleich viel, verliert niemand.' +
            (r.feuer ? ' Bei Feuer zählt nur das Feuer.' : '')
        : 'Haben alle gleich viel, verliert niemand. Bei Gleichstand am unteren Ende verlieren alle mit dem niedrigsten Wert.',
    ),
    sec(
      'Revanche',
      'Wer in der letzten Runde rausgeflogen ist, kann im Ergebnisfenster Revanche gegen den Sieger fordern. Das zählt als bereit, der Sieger ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer länger durchhält.',
    ),
  ];
}

/** Kleine Zahlen als Wort, „bis zu dreimal“ statt „bis zu 3-mal“ */
const word = (n: number): string => ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs'][n] ?? String(n);

function rulesPasch(R: PaRules): Secs {
  const fx = (f: keyof typeof PA_FIXED): number => PA_FIXED[f] ?? 0;
  const fields = R.short ? PA_SHORT.length : PA_FIELDS.length;
  const more = !R.short && R.more;
  const extra = R.hundred ? PA_EXTRA_BIG : PA_EXTRA;
  // Hausregeln, die an diesem Tisch gelten
  const house: string[] = [];
  if (R.call)
    house.push(
      'Mit Ansage sagst du nach dem ersten Wurf ein Feld an, bevor du weiterwürfelst. Alle sehen die Ansage und eingetragen wird dann nur dort. Wer gleich nach dem ersten Wurf einträgt, muss nichts ansagen. Ein Tipp auf ein Feld trägt ein, angesagt wird über den Knopf „Ansagen“.',
    );
  if (R.order)
    house.push(
      'Von oben nach unten heißt, die Felder kommen der Reihe nach dran, erst Einer, dann Zweier und so weiter. Du trägst immer ins oberste freie Feld ein.',
    );
  if (more && R.hundred) house.push(`Jeder weitere Pasch gibt ${PA_EXTRA_BIG} statt ${PA_EXTRA} Punkte obendrauf.`);
  if (more && R.force)
    house.push(
      'Mit Joker-Pflicht muss ein weiterer Pasch zuerst in sein passendes oberes Feld. Erst wenn das voll ist, darf er nach unten.' +
        (R.call ? ' Auch ansagen darfst du dann nur, was du eintragen dürftest.' : ''),
    );
  if (R.save)
    house.push(
      `Mit „Würfe aufsparen“ bleibt dir jeder Wurf, den du nicht brauchst. Trägst du gleich nach dem ersten ein, hast du beim nächsten Mal ${PA_ROLLS - 1} mehr. Du darfst sammeln, so viel du willst, nach der Partie verfällt der Rest.`,
    );
  if (R.served && !R.short)
    house.push(
      `Serviert heißt, die Kombination liegt schon nach dem ersten Wurf da. Viererpasch, Full House, Straßen und Pasch geben dann ${PA_SERVED} Punkte mehr, direkt im Feld. Ein Joker, der als Full House oder Straße zählt, bekommt nichts extra.`,
    );
  if (R.low)
    house.push(
      'Hier ist alles verkehrt herum, die wenigsten Punkte gewinnen. Bonus und weitere Pasche zählen wie immer und tun dann weh. Auch im Stechen gewinnt die kleinste Summe, nur beim Anwürfeln fangen weiter die meisten Augen an.',
    );
  return [
    sec(
      'Worum es geht',
      `${word(PA_DICE)[0].toUpperCase()}${word(PA_DICE).slice(1)} Würfel, ${word(PA_ROLLS)} Würfe, ein Block.`,
      `Jeder hat einen Block mit ${fields} Feldern. Wer dran ist, würfelt und trägt danach genau ein freies Feld ein. Nach ${fields} Runden sind alle Blöcke voll, dann gewinnt, wer die ${R.low ? 'wenigsten' : 'meisten'} Punkte hat.`,
    ),
    jsec(
      'Anwürfeln',
      'Anwürfeln',
      `Bevor es losgeht, wirft jede Person einmal alle ${word(PA_DICE)} Würfel. Wer die meisten Augen hat, fängt an, danach geht es reihum weiter. Liegen vorn mehrere gleichauf, werfen nur die nochmal.`,
    ),
    jsec(
      'Zug',
      'Dein Zug',
      `Du würfelst mit ${word(PA_DICE)} Würfeln, bis zu ${word(PA_ROLLS)}mal${R.save ? ', mit gesparten Würfen öfter' : ''}. Nach jedem Wurf tippst du die Würfel an, die du behalten willst. Der Rest rollt beim nächsten Wurf neu. Gehaltene Würfel lassen sich vorher wieder freigeben.`,
      'Eintragen darfst du nach jedem Wurf, du musst nicht alle Würfe nutzen. Passt der Wurf nirgends, streichst du ein Feld mit 0 Punkten. ' +
        (R.low ? 'Genau das willst du an diesem Tisch.' : 'Das tut weh, gehört aber dazu.'),
    ),
    jsec(
      'Felder',
      'Die Felder',
      'Oben stehen Einer bis Sechser. Dort zählt die Summe der passenden Augen, drei Vierer geben also 12.',
      R.short
        ? 'An diesem Tisch läuft die kurze Partie. Unten gibt es deshalb nur die Chance, sie zählt immer die Summe aller Augen.'
        : `Unten zählen Dreierpasch und Viererpasch die Summe aller Augen, wenn mindestens drei oder vier gleich sind. Full House (drei gleiche und zwei andere gleiche) gibt ${fx('full')}, die kleine Straße (vier in Folge) ${fx('small')} und die große Straße (fünf in Folge) ${fx('large')}. Fünf Gleiche sind ein Pasch und geben ${fx('pasch')}. Die Chance zählt immer die Summe aller Augen.`,
    ),
    sec(
      'Bonus',
      `Kommst du oben auf mindestens ${PA_BONUS_AT} Punkte, gibt es ${PA_BONUS} Bonus obendrauf. ${R.low ? 'An diesem Tisch willst du ihn lieber nicht.' : 'Dafür reichen drei von jeder Sorte.'}`,
    ),
    R.short
      ? null
      : more
        ? sec(
            'Weitere Pasche',
            `Steht bei Pasch schon ${fx('pasch')}${R.served ? ` oder ${fx('pasch') + PA_SERVED}` : ''}, gibt jeder weitere Pasch ${extra} Punkte obendrauf. ` +
              // Von oben nach unten: Nach dem Feld Pasch ist nur noch die Chance frei
              (R.order
                ? 'Weil ihr von oben nach unten eintragt, ist dann nur noch die Chance frei, dort zählt er mit allen Augen.'
                : R.force
                  ? 'Außerdem ist er ein Joker. Er muss zuerst in sein passendes oberes Feld, fünf Sechser also zu den Sechsern. Ist das voll, darf er in jedes freie untere Feld und zählt dort voll, auch als Full House oder Straße.'
                  : 'Außerdem ist er ein Joker. Du trägst ihn frei ein, entweder in sein passendes oberes Feld (fünf Sechser zu den Sechsern) oder in jedes freie untere Feld. Dort zählt er voll, auch als Full House oder Straße.') +
              (R.order ? '' : ' Ist beides voll, streichst du ein oberes Feld.'),
            'Steht bei Pasch eine 0, gibt es weder Zusatzpunkte noch Joker.',
          )
        : sec(
            'Weitere Pasche',
            'Weitere Pasche sind an diesem Tisch aus. Ein zweiter Pasch zählt wie jeder andere Wurf, ohne Zusatzpunkte und ohne Joker.',
          ),
    house.length
      ? sec('Hausregeln an diesem Tisch', ...house)
      : sec(
          'Hausregeln',
          'Der Gastgeber kann vor dem Start Hausregeln einschalten, etwa „Mit Ansage“ oder „Von oben nach unten“. Was davon gilt, steht dann hier.',
        ),
    sec(
      'Kurze Partie',
      R.short
        ? `Gespielt werden nur Einer bis Sechser und die Chance, also ${PA_SHORT.length} Runden statt ${PA_FIELDS.length}. Der Bonus oben gilt trotzdem, weitere Pasche gibt es nicht.`
        : `Für große Runden kann der Gastgeber vor dem Start die kurze Partie einschalten. Dann gibt es nur Einer bis Sechser und die Chance, also ${PA_SHORT.length} statt ${PA_FIELDS.length} Runden.`,
    ),
    R.drop
      ? sec(
          'Würfel vom Tisch',
          'Ab und zu kullert ein Würfel über die Kante und wird neu geworfen, wie am echten Tisch. Das ist nur fürs Auge, die Augen bestimmt wie immer der Gastgeber.',
        )
      : sec('Würfel vom Tisch', 'An diesem Tisch fällt kein Würfel vom Tisch, alle bleiben brav liegen.'),
    jsec(
      'Ende',
      'Ende und Stechen',
      `Sind alle Blöcke voll, zählen die Felder samt Bonus. Wer die ${R.low ? 'wenigsten' : 'meisten'} Punkte hat, gewinnt die Partie und bekommt die Krone 👑.`,
      `Liegen vorn mehrere gleichauf, gibt es ein Stechen. Alle mit der ${R.low ? 'kleinsten Zahl' : 'Höchstzahl'} werfen nacheinander selbst ${word(PA_DICE)} Würfel, die ${R.low ? 'kleinere' : 'höhere'} Summe gewinnt. Ist auch die gleich, sticht nur noch, wer wieder vorn gleichauf liegt. Wer früher ausscheidet, steht in der Wertung weiter hinten.`,
    ),
    sec(
      'Die KI',
      'Die KI schummelt nicht. Sie sieht dieselben Würfel und Blöcke wie du und hat auch nicht mehr Glück.',
    ),
    sec(
      'Revanche',
      `Wer am Ende die ${R.low ? 'meisten' : 'wenigsten'} Punkte hat, kann im Ergebnisfenster Revanche gegen den Sieger fordern. Das zählt als bereit, der Sieger ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer den besseren Platz holt.`,
    ),
  ];
}

/** Würfe von oben nach unten mit ihren Deckeln, dieselben Zeilen für Regeln und Legende stehen in legend.ts */
function rulesSchocken(r: Rules): Secs {
  const R = r.sc ?? DEFAULT_RULES.sc;
  const N = SC_NAME;
  const title = LOSER_NAME.schocken;
  const one = R.halves === 1 && !r.stake;
  const alle = `alle ${SC_CAPS}`;
  const general = `**${N.general}** 6-6-6 bis 2-2-2, aus einem Wurf, 3 Deckel.`;
  const doof = `**${N.doof}** 1-1-2, 2 Deckel.`;
  const werte = [
    `**${N.aus}** 1-1-1, ${alle} Deckel.`,
    R.nine && `**${N.nine}** 1-2-2, aus einem Wurf, 9 Deckel.`,
    R.jule && `**${N.jule}** 1-2-4, aus einem Wurf, 7 Deckel.`,
    `**${N.schock(6)} bis ${N.schock(3)}**, zwei Einsen und die Zahl, 6 bis 3 Deckel.`,
    ...(R.doof ? [doof, general] : [general, doof]),
    `**${N.street}** 4-5-6 bis 1-2-3, aus einem Wurf, 2 Deckel.`,
    `**${N.plain}**, der höchste Würfel zählt zuerst, 1 Deckel.`,
  ].filter((x): x is string => !!x);
  return [
    sec(
      'Worum es geht',
      `Drei Würfel, ein Becher, ${SC_CAPS} Deckel. Die Deckel will niemand haben. Wer ${alle} hat, verliert die Hälfte.`,
      one
        ? 'Gespielt wird eine Hälfte. Wer sie verliert, hat die Partie verloren.'
        : 'Gespielt werden zwei Hälften, jede wieder mit allen. Verlieren zwei Verschiedene je eine, spielen nur sie das Finale. Wer beide verliert, hat gleich die ganze Partie verloren.' +
            (R.halves || r.stake ? '' : ` Ab ${SC_AUTO_ONE} Leuten ist es nur eine Hälfte.`),
    ),
    jsec(
      'Anwürfeln',
      'Anwürfeln',
      'Alle werfen einmal, der niedrigste Wurf beginnt. Liegen unten mehrere gleichauf, werfen nur sie nochmal. Deckel gibt es dafür noch nicht.',
    ),
    jsec(
      'Zug',
      'Dein Zug',
      'Wer die Runde beginnt, wirft ein- bis dreimal. So oft dürfen danach auch alle anderen höchstens werfen.',
      (R.ones
        ? 'Nach jedem Wurf darfst du Einsen rauslegen, alles andere kommt zurück in den Becher. '
        : 'Nach jedem Wurf darfst du Würfel rauslegen. ') +
        'Mit dem nächsten Wurf liegen sie fest, bis dahin kannst du sie zurücknehmen. Reicht dir dein Wurf, lass ihn stehen.',
      'Dein letzter erlaubter Wurf bleibt unter dem Becher, auch für dich. Hörst du früher auf, liegen deine Würfel offen.',
    ),
    sec(
      'Sechsen drehen',
      'Zwei Sechsen aus einem Wurf darfst du zu einer Eins machen. Die andere Sechs kommt zurück in den Becher und du musst weiterwerfen. Nach deinem letzten Wurf geht das nicht mehr. ' +
        (R.three
          ? 'Aus drei Sechsen werden zwei Einsen.'
          : 'Auch aus drei Sechsen wird nur eine Eins, ' +
            (R.ones ? 'die anderen kommen zurück in den Becher.' : 'die dritte darf liegen bleiben.')),
    ),
    jsec(
      'Werte',
      'Was ein Wurf wert ist',
      'Von oben nach unten, dahinter die Deckel.',
      ...werte,
      `„Aus einem Wurf“ heißt, alle drei Würfel fallen zusammen und keiner liegt fest. Das geht auch noch im zweiten oder dritten Versuch. Sonst zählt derselbe Wurf nur als „${N.plain}“.`,
      'Bei gleichem Wurf ist der mit weniger Versuchen höher, danach der frühere.' +
        (R.hand ? ` ${N.aus} aus einem Wurf ist immer höher als ein gesammelter.` : ''),
    ),
    jsec(
      'Deckel',
      'Lüften und Deckel',
      'Haben alle geworfen, gehen die Becher reihum hoch. Der niedrigste Wurf bekommt so viele Deckel, wie der höchste wert ist. Sie kommen aus der Mitte. Reicht es dort nicht, gibt es nur den Rest. Ist die Mitte leer, gibt der höchste Wurf eigene Deckel ab, höchstens alle, die er hat.',
      'Sobald die Mitte leer ist, bist du ohne Deckel fein raus und schaust den anderen zu. Die nächste Runde beginnt, wer zuletzt Deckel bekommen hat' +
        (one ? '.' : ', die nächste Hälfte, wer die letzte verloren hat.'),
      `Bei ${N.aus} bekommt der niedrigste Wurf sofort ${alle} Deckel, auch die schon verteilten. Damit ist die Hälfte vorbei.`,
    ),
    jsec(
      'Ende',
      'Ende',
      `Wer verloren hat, ist der ${title}. ` +
        (one
          ? 'Von allen anderen gewinnt, wer die wenigsten Deckel kassiert hat. Wieder abgegebene zählen mit.'
          : 'Direkt davor landet, wer die andere Hälfte verloren hat. Von allen übrigen gewinnt, wer in der Partie die wenigsten Deckel kassiert hat. Wieder abgegebene zählen mit.'),
      'Bei Gleichstand zählt, wer öfter den höchsten Wurf hatte, danach der beste einzelne Wurf. Ist auch der gleich, teilen sie sich den Platz und die Krone bleibt, wo sie ist.',
    ),
    sec('Die KI', 'Die KI schummelt nicht. Was unter einem Becher liegt, weiß sie genauso wenig wie du.'),
    sec(
      'Revanche',
      'Wer verliert, kann im Ergebnisfenster Revanche gegen den Sieger fordern. Das zählt als bereit, der Sieger ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer den besseren Platz holt.',
    ),
  ];
}

/** Rommé: Wo eine Einstellung etwas ändert, steht die andere Fassung im selben Absatz */
function rulesRomme(r: Rules): Secs {
  const R = r.ro ?? DEFAULT_RULES.ro;
  const title = LOSER_NAME.romme;
  const m = R.first40 ? 40 : 30;
  return [
    sec(
      'Worum es geht',
      'Werd deine Karten los, bevor es jemand anderes schafft. Dafür legst du sie als Reihen und Sätze auf den Tisch. Was am Ende noch auf deiner Hand ist, zählt gegen dich. Die wenigsten Punkte gewinnen.',
      'Gespielt wird mit zwei Decks und 6 Jokern, zusammen 110 Karten.',
    ),
    sec(
      'Aufbau',
      'Alle bekommen 13 Karten. Eine Karte liegt offen auf der Ablage, der Rest ist der Stapel.',
      'Deine Hand ordnest du, wie du magst. Zwei Knöpfe sortieren sie nach Reihen oder nach Sätzen. Davon sieht niemand etwas.',
    ),
    jsec(
      'Zug',
      'Dein Zug',
      'Zuerst ziehst du eine Karte, vom Stapel oder die oberste von der Ablage. Danach darfst du auslegen und anlegen, so viel du willst. Am Ende legst du eine Karte ab. Was du gerade von der Ablage genommen hast, darfst du nicht gleich wieder ablegen, außer es ist deine letzte Karte.',
      ...(R.late ? ['Von der Ablage darfst du erst nehmen, wenn du ausgelegt hast.'] : []),
      'Bis zum Ablegen kannst du alles aus diesem Zug zurücknehmen und umbauen. Danach bleibt es liegen.',
    ),
    jsec(
      'Figuren',
      'Reihen und Sätze',
      'Eine Reihe sind mindestens drei Karten einer Farbe hintereinander, etwa 5, 6 und 7 in Herz. Das Ass steht vor der 2 oder nach dem König. ' +
        (R.around
          ? 'An diesem Tisch darf die Reihe über das Ass weitergehen, also auch König, Ass und 2.'
          : 'König, Ass und 2 in einer Reihe gehen nicht.'),
      'Ein Satz sind drei oder vier gleiche Werte, jede Farbe höchstens einmal.',
    ),
    jsec(
      'Auslegen',
      'Zum ersten Mal auslegen',
      `Deine ersten Figuren müssen zusammen mindestens ${m} Punkte wert sein, alle im selben Zug. Bube, Dame, König und 10 zählen je 10, die anderen Zahlen ihren Wert. Das Ass zählt 11, in einer Reihe vor der 2 nur 1. ` +
        (R.pure
          ? 'Joker sind beim ersten Mal nicht erlaubt.'
          : 'Ein Joker zählt so viel wie die Karte, für die er steht.'),
    ),
    sec(
      'Anlegen',
      'Sobald du ausgelegt hast, darfst du Karten an alle Figuren auf dem Tisch anlegen, auch an fremde. Das geht schon im selben Zug.',
    ),
    jsec(
      'Joker',
      'Joker',
      'Ein Joker steht für jede Karte. In jeder Figur sind Joker in der Unterzahl und liegen nie nebeneinander.',
      'Hast du ausgelegt und die Karte, für die ein Joker steht, tauschst du sie gegen ihn. Den Joker musst du noch im selben Zug wieder auslegen. Aus einem Satz geht das nur, wenn danach alle vier Farben liegen.',
    ),
    sec(
      'Ausmachen',
      'Wer alle Karten los ist, macht aus und beendet die Runde. Die letzte Karte wird immer abgelegt. Nur dann darf es auch ein Joker sein.',
      `Wer vorher nichts ausgelegt hat und alles in einem einzigen Zug loswird, hat ein Hand-Rommé. Dafür brauchst du keine ${m} Punkte. Extra Punkte gibt es auch keine, nur sehr lange Gesichter.`,
      'Ist der Stapel leer, wird die Ablage einmal neu gemischt. Ist er wieder leer, endet die Runde auch ohne Ausmachen.',
    ),
    jsec(
      'Ende',
      'Wertung und Ende',
      'Gezählt wird, was auf der Hand bleibt. Joker kosten 20, Asse 11, Bilder und die 10 je 10, die anderen Zahlen ihren Wert. Wer ausmacht, bekommt 0.',
      (R.rounds > 1 ? `Nach ${num(R.rounds)} Runden ist die Partie vorbei. Wer zusammen` : 'Wer') +
        ` die wenigsten Punkte hat, gewinnt und bekommt die Krone 👑. Wer die meisten hat, ist der ${title}.`,
      ...(R.rounds > 1
        ? [
            'Wer in einer Runde die meisten Punkte hat, bekommt einen Eselsbollen 🟤 an den Platz, bei Gleichstand alle davon. Haben alle gleich viele, gibt es keinen. Das kostet keine Punkte, nur Würde.',
          ]
        : []),
      'Bei Gleichstand teilen sie sich den Platz. Liegen vorn mehrere gleichauf, bleibt die Krone, wo sie ist.',
    ),
    R.klopfen
      ? jsec(
          'Klopfen',
          'Klopfen',
          'Willst du die oberste Karte der Ablage, obwohl du nicht dran bist, klopf. Wer dran ist, hat Vorrang. Zieht die Person lieber vom Stapel, bekommst du die Karte und dazu eine Strafkarte. Klopfen mehrere, bekommt sie, wer zuerst geklopft hat.',
        )
      : null,
    sec('Die KI', 'Die KI schummelt nicht. Sie sieht nur ihre eigenen Karten und das, was offen auf dem Tisch liegt.'),
    sec(
      'Revanche',
      'Wer am Ende die meisten Punkte hat, kann im Ergebnisfenster Revanche gegen den Sieger fordern. Das zählt als bereit, der Sieger ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer den besseren Platz holt.',
    ),
  ];
}

/** Mau-Mau: Wo eine Einstellung etwas ändert, steht die andere Fassung im selben Absatz */
function rulesMaumau(r: Rules): Secs {
  const R = r.mm ?? DEFAULT_RULES.mm;
  const title = LOSER_NAME.maumau;
  return [
    sec(
      'Worum es geht',
      'Werd deine Karten los, bevor es jemand anderes schafft. Du legst eine Karte nach der anderen auf die Ablage, immer passend zur obersten. Und wenn nur noch eine übrig ist, ruf „Mau“!',
      `Bis ${zuWord(MM_TWO_DECKS - 1)} wird mit 32 Karten gespielt, von der 7 bis zum Ass. Ab ${num(MM_TWO_DECKS)} Leuten sind es doppelt so viele, dann gibt es jede Karte zweimal.`,
    ),
    sec(
      'Aufbau',
      `Alle bekommen ${num(MM_HAND)} Karten. Eine Karte liegt offen auf der Ablage, der Rest ist der Stapel. ` +
        (R.nine || R.ace
          ? 'Zum Start liegt dort nie eine Karte, die etwas auslöst.'
          : 'Zum Start liegt dort nie eine 7, eine 8 oder ein Bube.'),
      'Wer anfängt, entscheidet der Zufall' + (R.rounds > 1 ? ', in den Runden danach geht es reihum.' : '.'),
    ),
    jsec(
      'Zug',
      'Dein Zug',
      'Leg eine Karte, die in Farbe oder Wert zur obersten passt. Auf die Herz-9 geht also jedes Herz und jede 9.',
      'Kannst oder willst du nicht, zieh eine Karte vom Stapel. ' +
        (R.noplay
          ? 'Damit ist dein Zug vorbei, auch wenn sie passt.'
          : 'Passt sie, darfst du sie sofort legen. Sonst ist dein Zug vorbei.'),
    ),
    jsec(
      '7',
      'Die 7',
      ...(R.stack
        ? [
            'Nach einer 7 zieht die nächste Person zwei Karten. Hat sie selbst eine 7, darf sie die drauflegen und die Strafe wandert weiter, dann sind es vier, sechs oder noch mehr. Etwas anderes geht nicht, auch kein Bube.',
            'Wer zieht, legt in diesem Zug nichts mehr. Danach ist die Strafe weg.',
          ]
        : [
            'Nach einer 7 zieht die nächste Person zwei Karten und legt in diesem Zug nichts mehr. Weitergeben geht an diesem Tisch nicht.',
          ]),
    ),
    jsec(
      '8',
      'Die 8',
      R.eight
        ? 'Nach einer 8 setzt die nächste Person einmal aus. Wer selbst eine 8 hat, darf sie drauflegen. Dann setzt die Person danach aus.'
        : 'Nach einer 8 setzt die nächste Person einmal aus. Zu zweit bist du gleich noch mal dran.',
    ),
    jsec(
      'Bube',
      'Der Bube',
      (R.jack
        ? 'Ein Bube passt auf alles, auch auf einen anderen Buben.'
        : 'Ein Bube passt auf alles außer auf einen Buben.') +
        ' Du wünschst dir eine Farbe, auch die alte ist erlaubt. Der Wunsch gilt, bis ihn jemand bedient.',
    ),
    R.nine ? sec('Die 9', 'Eine 9 dreht die Richtung um. Zu zweit passiert nichts.') : null,
    R.ace
      ? sec(
          'Das Ass',
          'Nach einem Ass legst du gleich noch eine Karte. ' +
            (R.noplay
              ? 'Passt keine, ziehst du eine und dein Zug ist vorbei.'
              : 'Passt keine, ziehst du eine und darfst sie legen, wenn sie passt.') +
            ' Ist das Ass deine letzte Karte, ziehst du eine nach. So einfach kommst du nicht davon.',
        )
      : null,
    jsec(
      'Mau',
      '„Mau“ rufen',
      `Legst du deine vorletzte Karte, ruf „Mau“. Das geht in deinem Zug schon vorher, sobald du nur noch zwei Karten hast. Danach bleiben dir noch ${num(MM_MAU_MS / 1000)} Sekunden.`,
      'Wer es vergisst, bekommt zwei Strafkarten. Legst du deine letzte Karte, ohne vorher gerufen zu haben, gilt das auch als vergessen. Dann geht die Runde weiter, leider mit dir.',
      'Das „Mau-Mau“ mit der letzten Karte ruft das Spiel für dich.',
    ),
    jsec(
      'Ende',
      'Ende und Wertung',
      'Wer keine Karte mehr hat, gewinnt die Runde sofort. ' +
        (R.noend
          ? '7, 8 und Bube dürfen nicht die letzte Karte sein.'
          : `Jede Karte${R.ace ? ' außer dem Ass' : ''} darf die letzte sein, ihre Wirkung verfällt.`),
      'Bei allen anderen zählt, was auf der Hand bleibt. Ein Bube kostet 20 Punkte, ein Ass 11, König, Dame und 10 je 10, die anderen Zahlen ihren Wert.',
      R.rounds > 1
        ? `Nach ${num(R.rounds)} Runden ist die Partie vorbei. Wer zusammen die wenigsten Punkte hat, gewinnt und bekommt die Krone 👑. Wer die meisten hat, ist der ${title}.`
        : `Wer gewinnt, bekommt die Krone 👑. Dahinter geht es nach Punkten, je weniger, desto besser. Wer die meisten hat, ist der ${title}.`,
      (R.rounds > 1
        ? 'Bei gleich vielen Punkten teilen sie sich den Platz. Liegen vorn mehrere gleichauf, bleibt die Krone, wo sie ist.'
        : 'Bei gleich vielen Punkten ist besser dran, wer weniger Karten hat. Ist auch das gleich, teilen sie sich den Platz.') +
        ` Teilen sich mehrere den letzten Platz, gibt es keinen ${title}.`,
    ),
    sec(
      'Wenn der Stapel leer ist',
      'Die oberste Karte der Ablage bleibt liegen, der Rest wird neu gemischt. Das geht beliebig oft.',
      `Kann niemand mehr legen oder ziehen, endet die Runde und es wird gezählt. Dasselbe passiert nach ${num(MM_BRAKE)} Zügen für jeden, bis ${zuWord(MM_TWO_DECKS - 1)} nach ${num(MM_BRAKE_FEW)} und zu zweit nach ${num(MM_BRAKE_TWO)}. Damit zieht niemand bis zum Frühstück.`,
    ),
    sec(
      'Die KI',
      'Die KI schummelt nicht. Sie sieht nur ihre eigenen Karten und das, was offen auf dem Tisch liegt. Und ja, auch sie verpennt manchmal ihr „Mau“.',
    ),
    sec(
      'Revanche',
      'Wer am Ende die meisten Punkte hat, kann im Ergebnisfenster Revanche gegen den Sieger fordern. Das zählt als bereit, der Sieger ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer den besseren Platz holt.',
    ),
  ];
}

/** Zieh Vier (Kennung bunt) */
function rulesBunt(r: Rules): Secs {
  const R = r.bu ?? DEFAULT_RULES.bu;
  const title = LOSER_NAME.bunt;
  return [
    sec(
      'Worum es geht',
      'Werd deine Karten los, bevor es jemand anderes schafft. Du legst eine nach der anderen ab, immer passend zur obersten. Und wenn nur noch eine übrig ist, sag es laut!',
      `Gespielt wird mit ${R.wild ? '232 Karten, also zwei Sätzen,' : '108 Karten'} in vier Farben. Dabei sind ${MIN_SEATS} bis ${MAX_SEATS.bunt} Leute, an offenen Tischen höchstens ${openSeats('bunt')}.`,
    ),
    sec(
      'Aufbau',
      `Alle bekommen ${num(BU_HAND)} Karten${R.wild ? ', darunter mindestens eine „Alles weg“' : ''}. Eine Zahl liegt offen auf der Ablage, der Rest ist der Stapel.`,
      'Wer anfängt, entscheidet der Zufall' + (R.rounds > 1 ? ', in den Runden danach geht es reihum.' : '.'),
    ),
    jsec(
      'Zug',
      'Dein Zug',
      'Leg eine Karte mit derselben Farbe, derselben Zahl oder demselben Zeichen wie die oberste.',
      'Kannst oder willst du nicht, zieh ' +
        (R.draw ? 'so lange, bis eine Karte passt. Diese' : 'eine Karte. Passt sie,') +
        ' darfst du sofort legen oder behalten.',
      'Um Coins musst du legen, wenn du kannst, auch die gezogene Karte.',
    ),
    jsec(
      'Zeichen',
      'Aussetzen, Richtung und Farbe',
      'Nach dem Aussetzen ist die nächste Person einmal nicht dran. Nach der Richtung geht es andersherum weiter. Zu zweit bist du nach beiden gleich noch mal dran.',
      'Die Farbwahl passt auf alles, außer jemand muss gerade ziehen. Du wünschst dir eine Farbe, auch die alte ist erlaubt.',
    ),
    jsec(
      '+2',
      'Ziehkarten',
      'Nach einer +2 zieht die nächste Person zwei Karten und setzt aus. Die +4 passt auf alles, dazu wünschst du dir eine Farbe.',
      R.stack
        ? 'Wer ziehen müsste, darf selbst eine Ziehkarte drauflegen. Dann wandert die Strafe weiter und wächst. Auf eine +2 passt jede +2 und jede +4, auf eine +4 nur noch eine +4.'
        : 'Weitergeben geht an diesem Tisch nicht.',
      'Um Coins geht das Weitergeben immer und gespielt wird nur eine Runde.',
    ),
    R.wild
      ? jsec(
          'Alles weg',
          'Alles weg',
          'Die Karte nimmt alle deine Karten derselben Farbe mit auf die Ablage, schwarze bleiben auf der Hand. Was mitgeht, wirkt nicht mehr, auch keine +2.',
          'Sie passt auf ihre Farbe und auf jede andere „Alles weg“. Musst du gerade ziehen, hilft sie nicht.',
          'Bleibt dir danach nichts mehr, hast du die Runde gewonnen.',
        )
      : null,
    R.swap
      ? jsec(
          'Tauschen',
          'Die 7 und die 0',
          'Nach einer 7 tauschst du deine Hand mit jemandem deiner Wahl, das ist Pflicht. Nach einer 0 geben alle ihre Hand in Spielrichtung weiter.',
          'Mit einer 7 oder 0 als letzter Karte hast du gewonnen, getauscht wird dann nicht.',
        )
      : null,
    jsec(
      'Rufen',
      'Letzte Karte',
      `Legst du deine vorletzte Karte, ruf. Das geht in deinem Zug schon vorher, sobald du nur noch zwei Karten hast${R.wild ? ' oder mit „Alles weg“ auf eine kommst' : ''}.${R.catch ? '' : ` Danach bleiben dir noch ${num(BU_RUF_MS / 1000)} Sekunden.`}`,
      ...(R.catch
        ? [
            `Danach hast du noch einen Moment für dich, um Coins ${num(BU_RUF_MS / 1000)} Sekunden. Dann sehen die anderen bei dir „Erwischen!“, ob du gerufen hast oder nicht.`,
            'Wer dich beim Vergessen erwischt, gibt dir zwei Strafkarten. Das geht mindestens drei Sekunden lang und bis die nächste Person fertig ist, solange kannst auch du noch rufen. Merkt es niemand, hast du Glück.',
            'Legst du in der Zeit ohne Ruf deine letzte Karte, bekommst du die Strafkarten sofort. Wer dich zu Unrecht verdächtigt, dem passiert nichts.',
          ]
        : ['Wer es vergisst, bekommt zwei Strafkarten.']),
    ),
    jsec(
      'Ende',
      'Ende und Wertung',
      'Wer keine Karte mehr hat, gewinnt die Runde sofort. War es eine Ziehkarte, zieht die nächste Person noch, bevor gezählt wird.',
      'Bei allen anderen zählt, was auf der Hand bleibt. Zahlen kosten ihren Wert, Aussetzen, Richtung' +
        (R.wild ? ', +2 und „Alles weg“' : ' und +2') +
        ' je 20 Punkte, Farbwahl und +4 je 50.',
      R.rounds > 1
        ? `Nach ${num(R.rounds)} Runden ist die Partie vorbei. Wer zusammen die wenigsten Punkte hat, gewinnt und bekommt die Krone 👑. Wer die meisten hat, ist das ${title}.`
        : `Wer gewinnt, bekommt die Krone 👑. Dahinter geht es nach Punkten, je weniger, desto besser. Wer die meisten hat, ist das ${title}.`,
      (R.rounds > 1
        ? 'Bei gleich vielen Punkten teilen sie sich den Platz.'
        : 'Bei gleich vielen Punkten ist besser dran, wer weniger Karten hat. Ist auch das gleich, teilen sie sich den Platz.') +
        ` Teilen sich mehrere den letzten Platz, gibt es kein ${title}.`,
    ),
    sec(
      'Wenn der Stapel leer ist',
      'Die oberste Karte der Ablage bleibt liegen, der Rest wird neu gemischt.',
      `Kann niemand mehr legen oder ziehen, endet die Runde und es wird gezählt. Dasselbe passiert, wenn es zu lange dauert: zu zweit nach ${num(buTurns(2, R.draw))} Zügen für jeden, zu dritt nach ${num(buTurns(3, R.draw))}, zu viert nach ${num(buTurns(4, R.draw))}, sonst nach ${num(buTurns(5, R.draw))}.`,
    ),
    sec('Die KI', 'Die KI schummelt nicht. Sie sieht nur ihre eigenen Karten und das, was offen auf dem Tisch liegt.'),
    sec(
      'Revanche',
      'Wer am Ende die meisten Punkte hat, kann im Ergebnisfenster Revanche gegen den Sieger fordern. Das zählt als bereit, der Sieger ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer den besseren Platz holt.',
    ),
  ];
}

/** Gier: Wo eine Einstellung etwas ändert, steht die andere Fassung im selben Absatz */
function rulesGier(r: Rules): Secs {
  const R = r.gi ?? DEFAULT_RULES.gi;
  const goal = num(R.goal);
  return [
    sec(
      'Worum es geht',
      'Vor dir wächst eine Reihe aus Karten und mit jeder neuen Zahl wächst deine Beute. Nur doppelt darf keine kommen, sonst ist alles futsch. Hör auf, solange es noch schmeckt, oder riskier einen Happen mehr.',
      `Wer zuerst ${goal} Punkte zusammenhat, ist nah am Sieg. Alle ziehen vom selben Stapel, mit ${MIN_SEATS} bis ${MAX_SEATS.gier} Leuten, an offenen Tischen mit höchstens ${OPEN_SEATS_MAX}.`,
    ),
    jsec(
      'Karten',
      'Die Karten',
      'Jede Zahl sagt dir, wie oft du mit ihr rechnen musst: Die 9 steckt neunmal im Stapel, die 3 dreimal, die 1 einmal. Fette Beute ist also auch die gefährlichste. Die 0 ist ein Einzelstück.',
      `Dazwischen stecken sechs Beilagen${R.plain ? '' : ' und neun Sonderkarten'}. Die sind harmlos, futsch macht dich nur eine doppelte Zahl.`,
    ),
    jsec(
      'Runde',
      'Eine Runde',
      'Wer die erste Runde beginnt, entscheidet der Zufall, danach geht es reihum. Zum Start bekommen alle eine Karte. ' +
        (R.plain
          ? ''
          : 'Wer dabei eine Sonderkarte verteilt, steht erst mal ohne da und muss im ersten Zug zugreifen. ') +
        (R.reihum
          ? 'Danach geht es im Kreis: Bist du dran, nimmst du eine Karte oder du bist satt.'
          : 'Danach isst einer nach dem anderen: Bist du dran, nimmst du Karte um Karte, bis du satt oder futsch bist. Erst dann kommt die nächste Person.'),
      'Bist du satt, sind deine Punkte sicher und du schaust den anderen zu. Mit leerem Teller geht das nicht' +
        (R.plain ? '.' : ' und vom Schwein allein wirst du auch nicht satt.') +
        ' Eine Beilage allein reicht dafür schon.',
      'Kommt eine Zahl, die du schon hast, bist du futsch. Dann gibt es für diese Runde null Punkte, auch für die Beilagen.',
      'Während du wartest, darfst du schon tippen, was du als Nächstes tun willst. Ändert sich bis dahin etwas vor dir, gilt der Tipp nicht mehr.',
    ),
    jsec(
      'Sieben',
      'Sieben auf einen Streich',
      R.reihum
        ? `Mit der siebten neuen Zahl räumst du ab. Alle hören auf und du kassierst ${GI_ALL_PTS} Punkte Zugabe. Sogar die 0 hilft dir dabei. Die anderen gehen nicht leer aus: Was sie bis dahin haben, wird gezählt, außer sie sind futsch.`
        : `Mit der siebten neuen Zahl räumst du ab und kassierst ${GI_ALL_PTS} Punkte Zugabe. Sogar die 0 hilft dir dabei. Dein Zug ist damit vorbei, die anderen kommen ganz normal noch dran.`,
    ),
    sec(
      'Beilagen',
      'Sahnehäubchen bringen dir 2, 4, 6, 8 oder 10 Punkte obendrauf.',
      `Doppelt gemoppelt verdoppelt deine Zahlen. Die Sahnehäubchen und die ${GI_ALL_PTS} Extrapunkte bleiben, wie sie sind.`,
    ),
    R.plain
      ? null
      : jsec(
          'Sonderkarten',
          'Sonderkarten',
          'Mehr als ein **Schwein gehabt** hat niemand. Es wartet vor dir, bis eine Zahl doppelt kommt. Dann opfert es sich, nimmt die Zahl mit und du bleibst drin. ' +
            (R.reihum
              ? 'Für diesen Zug bist du damit durch, nur ein angefangener Nachschlag geht weiter und die doppelte Zahl zählt dabei mit. '
              : 'Danach entscheidest du neu, nehmen oder aufhören. In einem Nachschlag zählt die doppelte Zahl als eine der drei Karten. ') +
            'Ziehst du noch ein Schwein, verschenk es sofort. Findest du niemanden ohne, läuft es weg. Aufheben für die nächste Runde geht nicht.',
          'Ziehst du Feierabend oder Nachschlag, such dir ein Opfer unter allen, die noch nehmen. Du zählst mit. Ist sonst niemand da, bleibt die Karte an dir hängen.',
          '**Feierabend** heißt ab nach Hause, mit allen Punkten im Gepäck. Dagegen hilft auch kein Schwein. Wer noch keine Punkte hat, geht mit null. Das kann dich auch treffen, bevor du in der Runde überhaupt dran warst.',
          'Bei **Nachschlag** kommen drei Karten auf den Teller und aufhören gilt nicht. Vorzeitig Schluss ist nur, wenn das Opfer futsch ist oder die siebte neue Zahl findet. Liegt dabei noch ein Feierabend oder Nachschlag, wird er zurückgelegt und erst nach der dritten Karte verteilt. Ist das Opfer futsch, verfällt er. ' +
            (R.reihum
              ? 'Danach geht es bei der Person weiter, die nach dir dran ist.'
              : 'Danach geht dein Zug weiter, falls du noch drin bist.'),
        ),
    jsec(
      'Zählen',
      'Zählen',
      `Zuerst kommen deine Zahlen zusammen. Mit Doppelt gemoppelt zählen sie zweimal. Dann kommen die Sahnehäubchen dazu und ganz am Schluss die ${GI_ALL_PTS} für sieben verschiedene.`,
      '10, 3 und ×2 sind zum Beispiel 26 Punkte. Mit einem +8 wären es 34.',
    ),
    jsec(
      'Ende',
      'Wer gewinnt',
      `Ist am Rundenende die ${goal} geknackt, gewinnt, wer am meisten hat. Dafür gibt es die Krone 👑. Wer am wenigsten abbekommen hat, ist der ${LOSER_NAME.gier}. Teilen sich mehrere den letzten Platz, gibt es keinen.`,
      `Liegen vorn mehrere gleichauf, spielen alle weiter, bis eine Person allein vorn ist. Nach ${num(GI_BRAKE)} Runden ist auf jeden Fall Schluss. Dann gewinnt, wer am meisten hat. Bei Gleichstand teilt ihr euch den Platz.`,
    ),
    sec(
      'Wenn der Stapel leer ist',
      'Der Stapel reicht über mehrere Runden. Ist er leer, werden die gespielten Karten gemischt. Was noch vor jemandem liegt, bleibt dort. Wer sich merkt, was schon weg ist, hat also etwas davon.',
    ),
    sec(
      'Die KI',
      'Die KI schummelt nicht. Welche Karte als Nächstes kommt, weiß sie nicht. Sie merkt sich nur gut, was schon weg ist.',
    ),
    sec(
      'Revanche',
      'Wer am Ende die wenigsten Punkte hat, kann im Ergebnisfenster Revanche gegen den Sieger fordern. Das zählt als bereit, der Sieger ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer den besseren Platz holt.',
    ),
  ];
}

function rulesRaus(r: Rules): Secs {
  const R = r.ra ?? DEFAULT_RULES.ra;
  const zwang = R.zwang || !!r.stake;
  return [
    sec(
      'Worum es geht',
      'Bring alle deine Figuren ums Brett herum nach Hause. Wer unterwegs auf deinem Feld landet, wirft dich raus. Du darfst das natürlich auch.',
      `Gespielt wird mit ${MIN_SEATS} bis ${MAX_SEATS.raus} Leuten, an offenen Tischen mit höchstens ${OPEN_SEATS_MAX}.`,
    ),
    jsec(
      'Brett',
      'Das Brett',
      `Alle haben ${num(R.figs)} Figuren, ein eigenes Tor und ein eigenes Ziel. Je mehr Leute mitspielen, desto mehr Tore hat der Ring.`,
      'Wer anfängt, wird ausgewürfelt. Bei Gleichstand werfen die Besten noch mal.',
    ),
    jsec(
      'Start',
      'Raus aufs Feld',
      R.sechs
        ? 'Am Anfang warten alle Figuren zu Hause. Erst mit einer Sechs kommt eine raus auf dein Tor.'
        : 'Eine Figur steht zu Beginn schon auf deinem Tor, die anderen warten. Mit einer Sechs kommt die nächste raus.',
      'Würfelst du eine Sechs und wartet noch eine Figur, muss sie raus. Solange noch eine wartet, musst du dein Tor räumen, sobald es geht.',
      'Steht keine Figur auf der Bahn und geht im Ziel nichts mehr, hast du drei Würfe.',
    ),
    jsec(
      'Zug',
      'Dein Zug',
      'Du würfelst und ziehst eine Figur so viele Felder, wie der Würfel zeigt. Auf ein Feld passt nur eine Figur, über andere darfst du drüber.',
      'Nach einer Sechs würfelst du noch mal. Gibt es nur einen Zug, läuft die Figur nach drei Sekunden von selbst los.',
    ),
    jsec(
      'Rauswurf',
      'Rauswerfen',
      R.tor
        ? 'Landest du genau auf einer fremden Figur, fliegt sie raus. Sie landet auf dem letzten freien Tor hinter sich, sonst zu Hause.'
        : 'Landest du genau auf einer fremden Figur, fliegt sie raus und fängt zu Hause wieder von vorn an.',
      zwang
        ? 'Rauswerfen ist Pflicht. Wer jemanden rauswerfen kann, muss es tun. Nur eine Figur, die raus oder vom Tor weg muss, geht vor.'
        : 'Du darfst rauswerfen, musst aber nicht.',
    ),
    jsec(
      'Ziel',
      'Ab nach Hause',
      'Bis zu viert läufst du einmal ganz herum, ab fünf Leuten liegt dein Ziel gegenüber von deinem Tor. Rein geht es nur mit der genauen Zahl, dort bist du sicher.',
      R.haus
        ? 'Im Ziel überholt niemand. Stell deine Figuren also möglichst weit nach hinten.'
        : 'Im Ziel darfst du deine eigenen Figuren überholen und noch nachrücken.',
    ),
    jsec(
      'Ende',
      'Wer gewinnt',
      'Wer zuerst alle Figuren im Ziel hat, gewinnt und bekommt die Krone 👑. Damit ist die Partie vorbei.',
      `Nach ${RA_BRAKE} Runden ist auf jeden Fall Schluss. Dann gewinnt, wer die meisten Figuren im Ziel hat, bei Gleichstand zählen die gelaufenen Felder.`,
      `Auch bei den anderen zählen zuerst die Figuren im Ziel, dann die gelaufenen Felder. Wer ganz hinten liegt, ist der ${LOSER_NAME.raus}. Teilen sich mehrere den letzten Platz, gibt es keinen.`,
    ),
    sec('Die KI', 'Die KI schummelt nicht. Den nächsten Wurf kennt auch sie nicht.'),
    sec(
      'Revanche',
      'Wer am Ende hinten liegt, kann im Ergebnisfenster Revanche gegen den Sieger fordern. Das zählt als bereit, der Sieger ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer den besseren Platz holt.',
    ),
  ];
}

function rulesGlocke(r: Rules): Secs {
  const R = r.gl ?? DEFAULT_RULES.gl;
  return [
    sec(
      'Worum es geht',
      'Vor jedem liegt ein Stapel, in der Mitte steht eine Klingel. Liegen irgendwo genau fünf gleiche Motive offen, klingelst du so schnell du kannst. Die schnellste Person räumt alle offenen Karten ab.',
      `Gespielt wird mit ${MIN_SEATS} bis ${MAX_SEATS.glocke} Leuten, an offenen Tischen mit höchstens ${OPEN_SEATS_MAX}.`,
    ),
    jsec(
      'Karten',
      'Die Karten',
      'Auf jeder der 56 Karten sind ein bis fünf Pizzen, Pakete, Katzen oder Stiefel. Alle Karten werden gleichmäßig verteilt und liegen verdeckt vor euch.',
    ),
    jsec(
      'Zug',
      'Eine Karte umdrehen',
      'Bist du dran, drehst du deine oberste Karte um. Sie deckt deine vorige zu. Es zählt also immer nur, was bei jedem ganz oben liegt.',
      'Hat niemand mehr verdeckte Karten, drehen alle ihren offenen Stapel um und es geht weiter.',
    ),
    jsec(
      'Klingeln',
      'Klingeln',
      'Zwei Pizzen bei dir und drei bei Lena sind fünf. Klingeln! Fünf auf einer einzigen Karte gelten auch. Sechs sind zu viel, vier zu wenig.',
      'Klingeln darf jeder, egal wer dran ist. Gemessen wird ab dem Moment, in dem die Karte auf deinem Gerät zu sehen ist. Eine lahme Leitung kostet dich also nichts.',
      'Wer den Haufen bekommt, legt ihn unter seine verdeckten Karten und dreht als Nächstes um.',
    ),
    sec(
      'Gleichzeitig',
      `Liegen zwei Leute höchstens ${GL_TIE_MS} Tausendstel auseinander, bekommt den Haufen erst mal niemand. Er wandert in die Mitte und gehört dem, der die nächste Fünf holt.`,
    ),
    jsec(
      'Falsch',
      'Falsch geklingelt',
      'Waren es keine fünf, bekommen alle anderen eine Karte von dir. Bei derselben Karte zahlst du nur einmal, auch wenn der Finger nervös ist.',
      'Klingelst du kurz nach dem Zudecken einer Fünf oder solange nichts offen liegt, kostet das nichts.',
    ),
    jsec(
      'Raus',
      'Wer keine Karten mehr hat',
      'Mit leerem Stapel bist du noch dabei, solange offene Karten vor dir liegen. Mit einer schnellen Klingel holst du dir alles zurück. Holt den Haufen jemand anders, bist du raus. Klingelst du ohne verdeckte Karte falsch, auch.',
    ),
    jsec(
      'Ende',
      'Wer gewinnt',
      `Nach ${num(R.hauls)} Haufen ist Schluss. Sind vorher nur noch zwei übrig, spielen sie um einen letzten Haufen. Wer dabei falsch klingelt, schenkt ihn der anderen Person.`,
      `Es gewinnt, wer die meisten Karten hat. Dafür gibt es die Krone 👑. Wer am wenigsten hat, ist der ${LOSER_NAME.glocke}. Teilen sich mehrere den letzten Platz, gibt es keinen.`,
    ),
    sec('Die KI', 'Die KI schummelt nicht. Auch sie muss erst zählen und verzählt sich dabei mal.'),
    sec(
      'Revanche',
      'Wer am Ende die wenigsten Karten hat, kann im Ergebnisfenster Revanche gegen den Sieger fordern. Das zählt als bereit, der Sieger ist dann herausgefordert. In der nächsten Partie gewinnt das Duell, wer den besseren Platz holt.',
    ),
  ];
}
