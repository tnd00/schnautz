// Englischer Zwilling: gamesettings.en.ts, Logik dort gleich halten
/*
 * Einstellungen eines Spiels: Regeln, Abweichungen und Kurzzeilen für die Lobby. Den Bogen in #modal zeichnet
 * gamesettings-sheet.ts, das nachgeladen wird. Die Lobby (render/lobby.ts) ruft syncGameSettings bei jeder neuen
 * Ansicht auf und stößt damit das Laden an, damit der Bogen beim ersten Tipp schon da ist.
 */
import { SC_NAME } from '../../content/texts/common';
import { CB_SNAP_SLOW_MS } from '../../game/cabo';
import {
  BU_WILD_COINS,
  CB_KAMI,
  CB_ROUNDS,
  CB_TWO_DECKS,
  DEFAULT_RULES,
  DK_FIRST_MAX,
  DK_FULL_DECK,
  GI_BRAKE,
  MM_TWO_DECKS,
  PA_EXTRA,
  PA_EXTRA_BIG,
  PA_FIXED,
  PA_SERVED,
  SH_TWO_DECKS,
  SH_WIN_MS,
  SH_WIN_SLOW_MS,
  shWinMs,
  turnDefault,
} from '../../game/constants';
import type { CbRules, DkRules, GameKind, PaRules, ScRules, Rules, ShRules, View } from '../../game/types';
import { LOSER_MARK, LOSER_NAME, unreachable } from '../../game/games';
export { resetRulesFor } from '../../game/games';
import { num } from '../dom';
// Nicht aus helpers.ts: Das zöge den Textkatalog in das Stück dieses Moduls und machte den Einstieg größer
import { zuWord } from '../lineup';

const CABO_KING_HTML = '<span style="white-space:nowrap">Spicker-König</span>';

export const svg = (d: string, w = 2.5): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON_MINUS = svg('<path d="M6 12h12"/>');
export const ICON_PLUS = svg('<path d="M6 12h12M12 6v12"/>');
export const ICON_CHECK = svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 3);
const ICON_OFF = svg('<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>', 2.2);
const ICON_CLOCK = svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/>', 2);

/** Kartenzahl bei Durak, 0 heißt automatisch */
export const deckLabel = (n: number): string => (n ? String(n) : 'Auto');
/** Hälften bei Schocken */
const halvesText = (n: number): string => `${num(n)} ${n === 1 ? 'Hälfte' : 'Hälften'}`;
/** Runden bei Rommé */
const roundsText = (n: number): string => `${num(n)} ${n === 1 ? 'Runde' : 'Runden'}`;
/** Rommé und Mau-Mau: gewählte Runden, 0 bei der Vorgabe und in Spielen ohne Runden */
const roundsDev = (r: Rules, g: GameKind): number => {
  const k = g === 'romme' ? 'ro' : g === 'maumau' ? 'mm' : g === 'bunt' ? 'bu' : null;
  if (!k) return 0;
  const n = (r[k] ?? DEFAULT_RULES[k]).rounds;
  return n === DEFAULT_RULES[k].rounds ? 0 : n;
};
/** Spicker und Gier: gewählte Zielpunkte, 0 bei der Vorgabe und in Spielen ohne Ziel */
const targetDev = (r: Rules, g: GameKind): number => {
  const [n, def] =
    g === 'cabo'
      ? [(r.cb ?? DEFAULT_RULES.cb).target, DEFAULT_RULES.cb.target]
      : g === 'gier'
        ? [(r.gi ?? DEFAULT_RULES.gi).goal, DEFAULT_RULES.gi.goal]
        : [0, 0];
  return n === def ? 0 : n;
};
/** Klingelstreich: gewählte Haufen, 0 bei der Vorgabe und in anderen Spielen */
const haulsDev = (r: Rules, g: GameKind): number => {
  const n = g === 'glocke' ? (r.gl ?? DEFAULT_RULES.gl).hauls : 0;
  return n === DEFAULT_RULES.gl.hauls ? 0 : n;
};
/** Rausschmiss: gewählte Figuren, 0 bei der Vorgabe und in anderen Spielen */
const figsDev = (r: Rules, g: GameKind): number => {
  const n = g === 'raus' ? (r.ra ?? DEFAULT_RULES.ra).figs : 0;
  return n === DEFAULT_RULES.ra.figs ? 0 : n;
};
/** Bei Pasch ist es in der ersten Runde kürzer und beim Eintragen länger (src/game/clock.ts) */
const about = (g: GameKind): string => (g === 'pasch' ? 'etwa ' : '');
/** Zeit pro Zug als Wort: „20 s“ oder „aus“. */
export const turnLabel = (s: number, g: GameKind): string => (s ? `${about(g)}${s} s` : 'aus');
/** Bei Pasch läuft die Uhr je Wurf (src/game/clock.ts) */
export const perTurn = (g: GameKind): string => (g === 'pasch' || g === 'schocken' ? 'pro Wurf' : 'pro Zug');
/** Dasselbe zum Vorlesen am Regler */
export const turnText = (s: number, g: GameKind): string =>
  s ? `${about(g)}${s} Sekunden ${perTurn(g)}` : 'ohne Zeitlimit';

/** Eine Regel als Schalter. Gesperrt bei Gästen. */
export type RuleDef = {
  attr:
    | 'rule'
    | 'shrule'
    | 'dkrule'
    | 'cbrule'
    | 'parule'
    | 'scrule'
    | 'rorule'
    | 'mmrule'
    | 'girule'
    | 'rarule'
    | 'burule';
  key: string;
  on: boolean;
  def: boolean;
  label: string;
  sub: string;
  /** Satz für die Karte „Sonderregeln“, wenn die Regel abgeschaltet ist und der Untertitel beide Fälle nennt */
  off?: string;
  /** Fest an diesem Tisch, mit dem Grund */
  lock?: string;
};

export function ruleDefs(r: Rules, g: GameKind): RuleDef[] {
  switch (g) {
    case 'shithead': {
      const sr: ShRules = r.sh ?? DEFAULT_RULES.sh;
      const t = (key: keyof ShRules, label: string, sub: string): RuleDef => ({
        attr: 'shrule',
        key,
        on: sr[key],
        def: DEFAULT_RULES.sh[key],
        label,
        sub,
      });
      return [
        t('two', '2 setzt zurück', 'Geht immer, danach ist wieder alles erlaubt'),
        t('ten', '10 verbrennt', 'Geht immer, der Stapel ist weg und du legst gleich nochmal'),
        t('seven', '7 heißt drunter', 'Der Nächste muss 7 oder niedriger legen'),
        t('three', '3 ist durchsichtig', 'Geht immer, es zählt die Karte darunter'),
        t('eight', '8 lässt aussetzen', 'Jede 8 lässt eine andere Person aussetzen'),
        t(
          'four',
          '4er reinwerfen',
          `Bei jedem neuen Stapel dürfen alle, auch wer dran ist. Gespielt wird nach bis zu ${Math.round(shWinMs(r) / 1000)} Sekunden`,
        ),
        ...(sr.four
          ? [
              t(
                'slow',
                'Mehr Zeit zum Reinwerfen',
                `${SH_WIN_SLOW_MS / 1000} statt ${SH_WIN_MS / 1000} Sekunden, gut mit VoiceOver oder Schaltersteuerung`,
              ),
            ]
          : []),
        t(
          'cut',
          'Bombe einwerfen',
          'Wer die fehlenden Karten zu vier gleichen hat, darf sie jederzeit als Bombe einwerfen',
        ),
        t(
          'deck5',
          `Zwei Decks schon ab ${SH_TWO_DECKS - 1}`,
          `Ab ${SH_TWO_DECKS} Leuten wird immer mit zwei Decks gespielt`,
        ),
        t('nine', '9 dreht die Richtung', 'Jede 9 dreht um, wer als Nächstes dran ist. Zu zweit passiert nichts'),
        t(
          'luck',
          'Vom Stapel probieren',
          'Statt einer Handkarte spielst du blind die oberste vom Nachziehstapel. Passt sie nicht, nimmst du alles auf',
        ),
      ];
    }
    case 'durak': {
      const dr: DkRules = r.dk ?? DEFAULT_RULES.dk;
      const d = (key: 'near' | 'five' | 'show' | 'six' | 'cheat', label: string, sub: string): RuleDef => ({
        attr: 'dkrule',
        key,
        on: dr[key],
        def: DEFAULT_RULES.dk[key],
        label,
        sub,
      });
      return [
        {
          attr: 'dkrule',
          key: 'transfer',
          on: dr.transfer,
          def: DEFAULT_RULES.dk.transfer,
          label: 'Weiterschieben',
          sub: 'Vor dem ersten Schlag legt der Verteidiger den gleichen Wert dazu, dann muss der Nächste ran',
        },
        ...(dr.transfer
          ? [
              d(
                'show',
                'Trumpf zeigen',
                'Zum Weiterschieben reicht es, den Trumpf vom gleichen Wert zu zeigen, er bleibt auf der Hand',
              ),
            ]
          : []),
        d('near', 'Nur Nachbarn legen nach', 'Nachlegen dürfen nur die beiden, die neben dem Verteidiger sitzen'),
        d(
          'five',
          `Erster Angriff höchstens ${DK_FIRST_MAX}`,
          `Bis der erste Angriff abgewehrt ist, passen nur ${DK_FIRST_MAX} Karten auf den Tisch`,
        ),
        d(
          'six',
          'Trumpfsechs tauschen',
          'Wer den kleinsten Trumpf hat, tauscht ihn jederzeit gegen die offene Karte unter dem Stapel',
        ),
        // Um Coins wird nicht geschummelt (dkCheats)
        ...(r.stake
          ? []
          : [d('cheat', 'Schummeln', 'Leg, was nicht passt. Erwischt dich jemand, nimmst du die Karte zurück')]),
      ];
    }
    case 'cabo': {
      const cr: CbRules = r.cb ?? DEFAULT_RULES.cb;
      const c = (
        key: 'minus' | 'king' | 'steal' | 'guard' | 'slow' | 'rounds' | 'among' | 'fifth',
        label: string,
        sub: string,
      ): RuleDef => ({
        attr: 'cbrule',
        key,
        on: cr[key],
        def: DEFAULT_RULES.cb[key],
        label,
        sub,
      });
      return [
        {
          attr: 'cbrule',
          key: 'open',
          on: cr.open,
          def: DEFAULT_RULES.cb.open,
          label: 'Offen liegen',
          sub: 'Karten von der Ablage liegen offen vor dir, aus bleiben sie verdeckt und alle müssen sie sich merken',
          off: 'Karten von der Ablage bleiben verdeckt, alle müssen sie sich merken.',
        },
        {
          attr: 'cbrule',
          key: 'snap',
          on: cr.snap,
          def: DEFAULT_RULES.cb.snap,
          label: 'Schnappen',
          sub: 'Gleichen Wert wie oben auf der Ablage jederzeit draufwerfen, daneben kostet eine Strafkarte',
        },
        ...(cr.snap
          ? [
              c(
                'slow',
                'Mehr Zeit zum Schnappen',
                `Überdeckt jemand die Karte, kannst du sie noch ${CB_SNAP_SLOW_MS / 1000} Sekunden lang schnappen statt nur eine`,
              ),
            ]
          : []),
        {
          attr: 'cbrule',
          key: 'kami',
          on: cr.kami,
          def: DEFAULT_RULES.cb.kami,
          label: 'Kamikaze',
          sub: `Genau zwei Damen und zwei schwarze Könige, alle anderen bekommen ${CB_KAMI}`,
          off: 'Zwei Damen und zwei schwarze Könige zählen hier ganz normal.',
        },
        c('minus', 'Roter König −1', 'Aus Cambio, wer richtig ruft, behält das Minus'),
        c('king', 'Schwarzer König spähen', 'Aus Cambio, ansehen und dann tauschen'),
        c(
          'steal',
          'Fremde Karten schnappen',
          cr.snap ? 'Aus Cambio, dafür gibst du eine eigene ab' : 'Aus Cambio, wirkt nur mit Schnappen',
        ),
        c(
          'guard',
          'Rufer geschützt',
          'Aus Cambio, nach dem Ruf sicher vor Tausch und Schnappen, schnappt aber auch selbst nicht mehr',
        ),
        c('rounds', 'Vier Runden', `Nach ${CB_ROUNDS} Runden ist Schluss, Zielpunkte gibt es dann nicht`),
        c('among', 'Fremde Karten tauschen', 'Beim Blindtausch darfst du auch die Karten von zwei anderen vertauschen'),
        c('fifth', 'Falsch gerufen, fünf Karten', 'Wer falsch ruft, beginnt die nächste Runde mit einer Karte mehr'),
      ];
    }
    case 'schnautz': {
      const t = (
        key: 'feuer' | 'dealerChoice' | 'knockFirst' | 'knockDouble' | 'oneSwim' | 'low21' | 'noPass',
        label: string,
        sub: string,
      ): RuleDef => ({
        attr: 'rule',
        key,
        on: r[key],
        def: DEFAULT_RULES[key],
        label,
        sub,
      });
      return [
        t('feuer', 'Drei Asse sind Feuer', 'Zählt 33, alle anderen verlieren ein Leben'),
        t('dealerChoice', 'Geber bekommt ein zweites Blatt', 'Behalten oder blind tauschen'),
        t('knockFirst', 'Klopfen sofort erlaubt', 'Sonst erst, wenn jeder einmal dran war'),
        t('knockDouble', 'Klopfer verliert doppelt', 'Wer klopft und am wenigsten hat, verliert zwei Leben'),
        t(
          'oneSwim',
          'Nur einer schwimmt',
          'Nur wer als Erstes kein Leben mehr hat, schwimmt. Alle anderen sind mit dem letzten Leben raus',
        ),
        t(
          'low21',
          'Unter 21 zahlt mit',
          'Wer höchstens 20 hat, verliert ein Leben, dazu der Schlechteste darüber. Das beste Blatt zahlt nie',
        ),
        t('noPass', 'Ohne Schieben', 'Wer dran ist, tauscht oder klopft'),
      ];
    }
    case 'pasch': {
      const pr: PaRules = r.pa ?? DEFAULT_RULES.pa;
      const t = (key: keyof PaRules, label: string, sub: string, off?: string): RuleDef => ({
        attr: 'parule',
        key,
        on: pr[key],
        def: DEFAULT_RULES.pa[key],
        label,
        sub,
        ...(off ? { off } : {}),
      });
      // Ohne Pasch-Feld (Kurze Partie) gibt es keine weiteren Pasche, ohne weitere Pasche keinen Joker und keine 100.
      // Die Schalter hätten dann keinen Zweck
      const extra = pr.hundred ? PA_EXTRA_BIG : PA_EXTRA;
      const more = t(
        'more',
        'Weitere Pasche',
        `Steht bei Pasch schon ${PA_FIXED.pasch}, gibt jeder weitere ${extra} obendrauf und ist ein Joker`,
        'Ein weiterer Pasch zählt wie jeder andere Wurf, ohne Zusatzpunkte und ohne Joker.',
      );
      const joker =
        pr.short || !pr.more
          ? []
          : [
              t('force', 'Joker-Pflicht', 'Ein weiterer Pasch muss zuerst in sein oberes Feld, erst dann nach unten'),
              t(
                'hundred',
                `Weitere Pasche ${PA_EXTRA_BIG}`,
                `Jeder weitere Pasch gibt ${PA_EXTRA_BIG} statt ${PA_EXTRA} obendrauf`,
              ),
            ];
      return [
        ...(pr.short ? [] : [more]),
        ...joker,
        t(
          'call',
          'Mit Ansage',
          'Vor dem zweiten Wurf sagst du dein Feld an, alle sehen es und nur dort darfst du dann eintragen',
        ),
        t('order', 'Von oben nach unten', 'Eingetragen wird der Reihe nach, immer ins oberste freie Feld'),
        t('short', 'Kurze Partie', 'Nur Einer bis Sechser und Chance, gut für große Runden'),
        t(
          'drop',
          'Würfel fällt vom Tisch',
          'Ab und zu kullert ein Würfel über die Kante und wird neu geworfen, nur fürs Auge',
          'Kein Würfel fällt vom Tisch, alle bleiben brav liegen.',
        ),
        t('save', 'Würfe aufsparen', 'Nicht gebrauchte Würfe bleiben dir für später'),
        ...(pr.short
          ? []
          : [
              t(
                'served',
                'Serviert',
                `Full House, Straße, Viererpasch oder Pasch gleich im ersten Wurf gibt ${PA_SERVED} Punkte extra`,
              ),
            ]),
        t('low', 'Wenigste Punkte gewinnen', 'Alles verkehrt herum, wer am Ende am wenigsten hat, gewinnt'),
      ];
    }
    case 'schocken': {
      const sr: ScRules = r.sc ?? DEFAULT_RULES.sc;
      const t = (key: Exclude<keyof ScRules, 'halves'>, label: string, sub: string, off?: string): RuleDef => ({
        attr: 'scrule',
        key,
        on: sr[key],
        def: DEFAULT_RULES.sc[key],
        label,
        sub,
        ...(off ? { off } : {}),
      });
      return [
        t(
          'jule',
          'Jule',
          `1-2-4 aus einem Wurf kostet 7 Deckel, nur ${SC_NAME.aus}${sr.nine ? ' und der Neuner sind' : ' ist'} höher`,
          '1-2-4 zählt wie jeder andere Wurf, also einen Deckel.',
        ),
        t('doof', `${SC_NAME.doof} schlägt General`, '1-1-2 ist höher als drei Gleiche von 2-2-2 bis 6-6-6'),
        t('ones', 'Nur Einsen rauslegen', 'Alles andere muss zurück in den Becher'),
        t('nine', SC_NAME.nine, `1-2-2 aus einem Wurf kostet 9 Deckel, nur ${SC_NAME.aus} ist höher`),
        t('three', 'Drei Sechsen drehen', 'Drei Sechsen aus einem Wurf werden zu zwei Einsen statt zu einer'),
        t(
          'hand',
          `${SC_NAME.aus} auf einen Schlag`,
          'Drei Einsen aus einem Wurf schlagen gesammelte, egal nach wie vielen Versuchen',
        ),
      ];
    }
    case 'romme': {
      const R = r.ro ?? DEFAULT_RULES.ro;
      const t = (key: Exclude<keyof typeof R, 'rounds'>, label: string, sub: string): RuleDef => ({
        attr: 'rorule',
        key,
        on: R[key],
        def: DEFAULT_RULES.ro[key],
        label,
        sub,
      });
      return [
        t('first40', '40 zum ersten Auslegen', 'Die ersten Figuren brauchen zusammen 40 statt 30 Punkte'),
        t('klopfen', 'Klopfen', 'Auch außer der Reihe darfst du die Ablage nehmen, das kostet eine Strafkarte'),
        t('late', 'Ablage erst nach dem Auslegen', 'Vorher ziehst du nur vom Stapel'),
        t('around', 'Reihe über das Ass', 'König, Ass und 2 dürfen in einer Reihe liegen'),
        t('pure', 'Ohne Joker auslegen', 'Beim ersten Mal zählen nur echte Karten, danach sind Joker erlaubt'),
      ];
    }
    case 'gier':
      return [
        {
          attr: 'girule',
          key: 'plain',
          on: (r.gi ?? DEFAULT_RULES.gi).plain,
          def: DEFAULT_RULES.gi.plain,
          label: 'Ohne Sonderkarten',
          sub: 'Feierabend, Nachschlag und Schwein gehabt bleiben in der Schachtel',
        },
        {
          attr: 'girule',
          key: 'reihum',
          on: (r.gi ?? DEFAULT_RULES.gi).reihum,
          def: DEFAULT_RULES.gi.reihum,
          label: 'Reihum',
          sub: 'Nach jeder Karte ist die nächste Person dran, statt am Stück zu ziehen',
        },
      ];
    case 'maumau': {
      const R = r.mm ?? DEFAULT_RULES.mm;
      const t = (key: Exclude<keyof typeof R, 'rounds'>, label: string, sub: string, off?: string): RuleDef => ({
        attr: 'mmrule',
        key,
        on: R[key],
        def: DEFAULT_RULES.mm[key],
        label,
        sub,
        ...(off ? { off } : {}),
      });
      return [
        t(
          'stack',
          'Sieben weitergeben',
          'Mit einer eigenen 7 wandert die Strafe weiter und wächst um zwei. Aus heißt, wer dran ist, zieht immer zwei',
          'Nach einer 7 zieht die nächste Person immer zwei Karten, weitergeben geht nicht',
        ),
        t('jack', 'Bube auf Bube', 'Ein Bube darf auf einen Buben und wünscht neu'),
        t(
          'ace',
          'Noch mal nach dem Ass',
          'Nach einem Ass legst du gleich noch eine Karte. Passt keine, ziehst du eine',
        ),
        t('nine', '9 dreht die Richtung', 'Nach einer 9 geht es andersherum weiter. Zu zweit passiert nichts'),
        t('eight', 'Acht weitergeben', 'Mit einer eigenen 8 setzt nicht du aus, sondern die Person nach dir'),
        t('noplay', 'Ziehen beendet den Zug', 'Was du ziehst, bleibt erst mal auf der Hand, auch wenn es passt'),
        t('noend', 'Keine Sonderkarte zum Schluss', '7, 8 und Bube dürfen nicht deine letzte Karte sein'),
      ];
    }
    case 'glocke':
      return [];
    case 'bunt': {
      const R = r.bu ?? DEFAULT_RULES.bu;
      const t = (key: Exclude<keyof typeof R, 'rounds'>, label: string, sub: string, off?: string): RuleDef => ({
        attr: 'burule',
        key,
        on: R[key],
        def: DEFAULT_RULES.bu[key],
        label,
        sub,
        ...(off ? { off } : {}),
        ...(r.stake && !(key === 'wild' && BU_WILD_COINS)
          ? {
              lock:
                key === 'stack'
                  ? 'Um Coins wird immer gestapelt.'
                  : key === 'catch'
                    ? 'Um Coins gilt das immer.'
                    : 'Um Coins gibt es das nicht.',
            }
          : key === 'stack' && R.wild
            ? { lock: 'Mit „Wild“ wird immer gestapelt.' }
            : {}),
      });
      return [
        t('wild', 'Wild', 'Doppelt so viele Karten, dazu „Alles weg“, die alle deine Karten einer Farbe mitnimmt'),
        t(
          'stack',
          'Ziehkarten stapeln',
          'Mit einer eigenen +2 oder +4 wandert die Strafe weiter und wächst. Aus heißt, wer dran ist, zieht',
          'Nach +2 und +4 zieht immer die nächste Person, weitergeben geht nicht',
        ),
        t(
          'swap',
          'Hände tauschen',
          'Nach einer 7 tauschst du die Hand mit jemandem, nach einer 0 geben alle ihre weiter',
        ),
        t('draw', 'Ziehen, bis es passt', 'Statt einer Karte ziehst du so lange, bis eine passt'),
        t(
          'catch',
          'Erwischen',
          'Wer vor der letzten Karte nicht ruft, bekommt nur Strafkarten, wenn es jemand merkt. Aus heißt, sie kommen von selbst',
          'Wer vor der letzten Karte nicht ruft, bekommt die Strafkarten von selbst',
        ),
      ];
    }
    case 'raus': {
      const R = r.ra ?? DEFAULT_RULES.ra;
      const t = (key: Exclude<keyof typeof R, 'figs'>, label: string, sub: string): RuleDef => ({
        attr: 'rarule',
        key,
        on: R[key],
        def: DEFAULT_RULES.ra[key],
        label,
        sub,
        ...(key === 'zwang' && r.stake ? { lock: 'Um Coins ist Rauswerfen immer Pflicht.' } : {}),
      });
      return [
        t('zwang', 'Rauswerfen ist Pflicht', 'Wer jemanden rauswerfen kann, muss. Um Coins gilt das immer'),
        // An offenen Tischen nicht (sanitizeRules)
        ...(r.open
          ? []
          : [
              t(
                'haus',
                'Im Ziel nicht drängeln',
                'Im Ziel überholt niemand. Wer zu früh stehen bleibt, versperrt den anderen den Weg',
              ),
              t(
                'tor',
                'Nur bis zum letzten Tor',
                'Wer fliegt, landet auf dem letzten freien Tor hinter sich statt ganz zu Hause',
              ),
              t('sechs', 'Erst mit einer Sechs', 'Am Anfang steht noch niemand draußen. Ohne Sechs geht nichts'),
            ]),
      ];
    }
    default:
      return unreachable(g);
  }
}

/** Was zum Spiel selbst gehört und sich nicht schalten lässt. Leer, wenn es nichts zu sagen gibt. */
export function ruleNote(g: GameKind): string {
  switch (g) {
    case 'shithead':
      return 'Vier gleiche Karten hintereinander sind immer eine Bombe und verbrennen den Stapel. Wer die vierte legt, ist gleich nochmal dran.';
    case 'durak':
      return `Ohne feste Kartenzahl spielt ihr bis ${zuWord(DK_FULL_DECK - 1)} mit 36 Karten von der 6 bis zum Ass, ab ${DK_FULL_DECK} Leuten mit allen 52. Wer als Letzter Karten hat, ist der Durak und trägt den ${LOSER_MARK.durak}.`;
    case 'cabo':
      return `Ab ${CB_TWO_DECKS} Leuten wird mit zwei Decks gespielt. Wer am Ende die wenigsten Punkte hat, wird ${CABO_KING_HTML} und behält die Krone, bis jemand anderes gewinnt.`;
    case 'pasch':
      return 'Zu Beginn werfen alle einmal mit allen fünf Würfeln an, die meisten Augen fangen an. Liegen am Ende mehrere vorn gleichauf, wird gestochen.';
    case 'schocken':
      return 'Zu Beginn werfen alle einmal an, der niedrigste Wurf beginnt. Der letzte erlaubte Wurf bleibt unter dem Becher, bis alle fertig sind.';
    case 'romme':
      return `Gespielt wird mit zwei Decks und sechs Jokern, alle bekommen 13 Karten. Wer am Ende die meisten Punkte hat, ist der ${LOSER_NAME.romme} und trägt den ${LOSER_MARK.romme}.`;
    case 'maumau':
      return `Bis ${num(MM_TWO_DECKS - 1)} Leute spielt ihr mit 32 Karten von der 7 bis zum Ass, ab ${num(MM_TWO_DECKS)} mit doppelt so vielen. Wer am Ende die meisten Punkte hat, ist der ${LOSER_NAME.maumau} und trägt den ${LOSER_MARK.maumau}.`;
    case 'gier':
      return `Bei Gleichstand an der Spitze spielt ihr weiter, höchstens ${num(GI_BRAKE)} Runden. Wer am Ende die wenigsten Punkte hat, ist der ${LOSER_NAME.gier} und trägt den ${LOSER_MARK.gier}.`;
    case 'glocke':
      return `Gespielt wird mit 56 Karten, die reihum verteilt werden. Wer am Ende die wenigsten hat, ist der ${LOSER_NAME.glocke} und trägt die ${LOSER_MARK.glocke}.`;
    case 'bunt':
      return `Wer am Ende die meisten Punkte hat, ist das ${LOSER_NAME.bunt} und trägt die ${LOSER_MARK.bunt}.`;
    case 'raus':
      return `Wer am Ende ganz hinten liegt, ist der ${LOSER_NAME.raus} und trägt das ${LOSER_MARK.raus}.`;
    case 'schnautz':
      return '';
    default:
      return unreachable(g);
  }
}

/**
 * Was vom Üblichen abweicht, als Chips: Zahlen (Zeit, Leben, Zielpunkte) genauso wie die Schalter.
 * Leer heißt, es wird nach Standard gespielt.
 */
export function deviations(r: Rules, g: GameKind): string[] {
  const out: string[] = [];
  const s = r.turnSecs;
  if (g === 'schnautz' && r.lives !== DEFAULT_RULES.lives)
    out.push(`<li class="rc on num">${num(r.lives)} Leben pro Person</li>`);
  if (g === 'durak' && r.dk?.deck) out.push(`<li class="rc on num">${num(r.dk.deck)} Karten</li>`);
  if (g === 'schocken' && r.sc?.halves) out.push(`<li class="rc on num">${halvesText(r.sc.halves)}</li>`);
  const rounds = roundsDev(r, g);
  if (rounds) out.push(`<li class="rc on num">${roundsText(rounds)}</li>`);
  const hauls = haulsDev(r, g);
  if (hauls) out.push(`<li class="rc on num">${num(hauls)} Haufen</li>`);
  const figs = figsDev(r, g);
  if (figs) out.push(`<li class="rc on num">${num(figs)} Figuren</li>`);
  const target = targetDev(r, g);
  if (target) out.push(`<li class="rc on num">Bis ${num(target)} Punkte</li>`);
  if (s !== turnDefault(g))
    out.push(
      `<li class="rc on num">${ICON_CLOCK}${s ? `${about(g)}${num(s)} s ${perTurn(g)}` : 'Ohne Zeitlimit'}</li>`,
    );
  ruleDefs(r, g)
    .filter((d) => d.on !== d.def)
    .forEach((d) =>
      out.push(
        `<li class="rc${d.on ? ' on' : ' off'}">${d.on ? ICON_CHECK : ICON_OFF}${d.label}` +
          (d.on ? '<span class="sr"> an</span>' : '<span class="rc-off">aus</span>') +
          '</li>',
      ),
    );
  return out;
}

/** Dieselben Abweichungen als kurze Wörter für eine einzige Zeile, etwa „8 lässt aussetzen aus“. */
export function deviationWords(r: Rules, g: GameKind): string[] {
  const out: string[] = [];
  if (g === 'schnautz' && r.lives !== DEFAULT_RULES.lives) out.push(`${num(r.lives)} Leben`);
  if (g === 'durak' && r.dk?.deck) out.push(`${num(r.dk.deck)} Karten`);
  if (g === 'schocken' && r.sc?.halves) out.push(halvesText(r.sc.halves));
  const rounds = roundsDev(r, g);
  if (rounds) out.push(roundsText(rounds));
  const hauls = haulsDev(r, g);
  if (hauls) out.push(`${num(hauls)} Haufen`);
  const figs = figsDev(r, g);
  if (figs) out.push(`${num(figs)} Figuren`);
  const target = targetDev(r, g);
  if (target) out.push(`bis ${num(target)} Punkte`);
  if (r.turnSecs !== turnDefault(g))
    out.push(r.turnSecs ? `${about(g)}${num(r.turnSecs)} s ${perTurn(g)}` : 'ohne Zeitlimit');
  ruleDefs(r, g)
    .filter((d) => d.on !== d.def)
    .forEach((d) => out.push(`${d.label} ${d.on ? 'an' : 'aus'}`));
  return out;
}

/**
 * Dieselben Abweichungen für die Karte „Sonderregeln“ im Regelfenster: kurzer Titel und ein erklärender Satz
 * (User 28.11.2026). Ausgeschaltete Regeln sagen, dass sie hier nicht gelten, und nennen, was sie sonst täten.
 */
/** Satzende für Untertitel, die im Bogen ohne Punkt stehen */
const dot = (s: string): string => (/[.!?]$/.test(s) ? s : `${s}.`);

/** `rule` ist der Schlüssel der Regel (Feld in Rules oder RuleDef.key), rules-doc.ts sucht damit das Sprungziel (W30) */
export type DeviationNote = { title: string; text: string; rule: string };

export function deviationNotes(r: Rules, g: GameKind): DeviationNote[] {
  const out: DeviationNote[] = [];
  if (g === 'schnautz' && r.lives !== DEFAULT_RULES.lives)
    out.push({
      title: `${num(r.lives)} Leben`,
      text: `Alle starten mit ${num(r.lives)} statt ${DEFAULT_RULES.lives} Leben.`,
      rule: 'lives',
    });
  if (g === 'durak' && r.dk?.deck)
    out.push({
      title: `${num(r.dk.deck)} Karten`,
      text: `Gespielt wird mit ${num(r.dk.deck)} Karten. Reichen sie nicht für alle, kommt das nächstgrößere Deck.`,
      rule: 'deck',
    });
  if (g === 'schocken' && r.sc?.halves)
    out.push({
      title: halvesText(r.sc.halves),
      text:
        r.sc.halves === 1
          ? 'Gespielt wird nur eine Hälfte. Wer sie verliert, verliert die Partie.'
          : 'Gespielt werden immer zwei Hälften, egal wie viele ihr seid.',
      rule: 'halves',
    });
  const rounds = roundsDev(r, g);
  if (rounds)
    out.push({
      title: roundsText(rounds),
      text:
        rounds === 1
          ? 'Gespielt wird nur eine Runde.'
          : `Gespielt werden ${num(rounds)} Runden, die Punkte zählen zusammen.`,
      rule: 'rounds',
    });
  const hauls = haulsDev(r, g);
  if (hauls)
    out.push({
      title: `${num(hauls)} Haufen`,
      text: `Schluss ist, wenn ${num(hauls)} Haufen gewonnen sind.`,
      rule: 'hauls',
    });
  const figs = figsDev(r, g);
  if (figs)
    out.push({
      title: `${num(figs)} Figuren`,
      text: `Alle spielen mit ${num(figs)} statt ${DEFAULT_RULES.ra.figs} Figuren.`,
      rule: 'figs',
    });
  const target = targetDev(r, g);
  if (target)
    out.push({
      title: `Bis ${num(target)} Punkte`,
      text:
        g === 'gier'
          ? `Sind am Rundenende ${num(target)} Punkte geknackt, gewinnt, wer am meisten hat.`
          : `Wer zuerst über ${num(target)} Punkte kommt, beendet die Partie.`,
      rule: g === 'gier' ? 'goal' : 'target',
    });
  if (r.turnSecs !== turnDefault(g))
    out.push(
      r.turnSecs
        ? {
            title: `${about(g)}${num(r.turnSecs)} s ${perTurn(g)}`,
            text:
              g === 'maumau' || g === 'bunt'
                ? 'Läuft die Zeit ab, ziehst du von selbst.'
                : g === 'gier'
                  ? 'Läuft die Zeit ab, bist du satt.'
                  : 'Läuft die Zeit ab, zieht die KI einmal für dich.',
            rule: 'turnSecs',
          }
        : { title: 'Ohne Zeitlimit', text: 'Niemand wird gehetzt, es läuft keine Uhr.', rule: 'turnSecs' },
    );
  ruleDefs(r, g)
    .filter((d) => d.on !== d.def)
    .forEach((d) =>
      out.push(
        d.on
          ? { title: d.label, text: dot(d.sub), rule: d.key }
          : {
              title: `Ohne „${d.label}“`,
              text: d.off ?? `Gilt an diesem Tisch nicht. Im Standard heißt es „${dot(d.sub)}“`,
              rule: d.key,
            },
      ),
    );
  return out;
}

/* ---------- Bogen, nachgeladen ---------- */

type Sheet = typeof import('./gamesettings-sheet');
let SHEET: Sheet | null = null;
let loading: Promise<Sheet> | null = null;

/** Lädt den Bogen einmal. Scheitert es, versucht es der nächste Aufruf neu. */
function loadSheet(): Promise<Sheet> {
  loading ??= import('./gamesettings-sheet').then(
    (m) => (SHEET = m),
    (er: unknown) => {
      loading = null;
      throw er;
    },
  );
  return loading;
}

/** Öffnet den Bogen für ein Spiel. Gäste sehen immer das gewählte Spiel. */
export function openGameSettings(v: View, g: GameKind): void {
  if (SHEET) SHEET.openGameSettings(v, g);
  else
    loadSheet().then(
      (m) => m.openGameSettings(v, g),
      () => undefined,
    );
}

/** Bei jeder neuen Ansicht in der Lobby: offenen Bogen mitziehen. Ohne geladenen Bogen ist keiner offen. */
export function syncGameSettings(v: View): void {
  if (SHEET) SHEET.syncGameSettings(v);
  else loadSheet().catch(() => undefined);
}
