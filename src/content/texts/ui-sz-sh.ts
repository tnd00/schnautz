/*
 * Texte, die bis zum englischen Bau direkt in der Oberfläche von Schnautz und Shithead standen (Knöpfe, Titel,
 * Meldungen, Tipps, Revanche). Wortlaut unverändert, damit der deutsche Bau gleich bleibt. Englischer Zwilling:
 * ui-sz-sh.en.ts.
 */
import { listJoin, listOr } from './list';

const karten = (n: number): string => `${n} ${n === 1 ? 'Karte' : 'Karten'}`;
const punkte = (n: number): string => (n === 1 ? 'Punkt' : 'Punkte');

/** Schnautz am Tisch (src/ui/render/schnautz.ts, src/ui/schnautz/kino.ts) */
export const SZ_UI = {
  take: 'Zweites Blatt nehmen',
  keep: 'Blatt behalten',
  swapAll: (val: string): string => `Alle drei → ${val}`,
  swapAllTitle: 'Alle drei Karten mit der Mitte tauschen',
  swap: 'Tauschen',
  knock: 'Klopfen',
  knockTitle: 'Alle anderen haben noch einen Zug',
  pass: 'Schieben',
} as const;

/** Schnautz-Meldungen (src/ui/schnautz/effects.ts), `mine` ist die Form für einen selbst */
export const SZ_FX = {
  knock: 'klopft',
  knockMine: 'klopfst',
  knockTitle: 'Klopf, klopf!',
  knockTitleMine: 'Du klopfst!',
  knockSub: (name: string): string => `${name} klopft. Alle anderen haben noch einen Zug.`,
  knockSubMine: 'Alle anderen haben noch einen Zug.',
  swapAll: 'tauscht alle drei',
  swapAllMine: 'tauscht alle drei',
  renew: 'Neue Mitte',
  pass: 'schiebt',
  passMine: 'schiebt',
  keep: 'behält',
  keepMine: 'behält',
  take: 'nimmt blind',
  takeMine: 'nimmt blind',
} as const;

/** Shithead am Tisch (src/ui/render/shithead.ts) */
export const SH_UI = {
  shcTitle: 'So oft Shithead gewesen',
  rank: { B: 'Bube', D: 'Dame', K: 'König', A: 'Ass' } as Record<string, string>,
  pile: {
    empty: 'Leer, alles geht',
    threes: 'Nur Dreier, alles geht',
    two: 'Nach der 2 geht alles',
    max: '7 oder niedriger',
    min: (rank: string): string => `${rank} oder höher`,
    /** Über dem Ass kommt nichts, nur was nach den Regeln am Tisch immer geht (`free`, etwa „2, 3“ und „10“) */
    ace: (free: readonly string[]): string => (free.length ? listOr(['Ass', ...free]) : 'Nur ein Ass'),
    through: '(durch die 3)',
  },
  noTable: 'keine Tischkarten',
  fanWord: 'auf der Hand',
  handOnly: (cards: string): string => `Keine Tischkarten mehr, nur noch ${cards}`,
  ohand: 'Karten auf der Hand',
  pileEmpty: 'leer',
  cap: 'Stapel',
  deck: 'Nachziehstapel',
  deckCount: 'Karten zum Nachziehen',
  burned: 'Verbrannte Karten',
  burnedCnt: 'verbrannt',
  throwIn: (n: number, up: boolean): string => `${n > 1 ? `${n} Vieren` : '4'}${up ? ' vom Tisch' : ''} reinwerfen`,
  bombThrow: (label: string): string => `💣 Bombe! ${label}`,
  bombIn: (what: string): string => `💣 Bombe! ${what} einwerfen`,
  swapTitle: 'Tauschrunde',
  /** `free`: was nach den Regeln am Tisch immer geht */
  swapTip: (free: readonly string[]): string =>
    `Tippe eine Hand- und eine Tischkarte an. Auf den Tisch gehören ${listJoin([...free, 'hohe Karten'])}.`,
  ready: 'Bereit',
  readyBang: 'Bereit!',
  waitFor: (who: string): string => `Warte auf ${who}`,
  soon: 'Gleich geht es los.',
  force: 'Nicht warten, jetzt starten',
  onTable: 'Auf dem Tisch',
  inHand: 'Auf der Hand',
  play: (n: number, rank: string): string => `${n > 1 ? `${n}× ` : ''}${rank} ausspielen`,
  playBare: 'Ausspielen',
  pickup: 'Aufnehmen',
  pickupN: (n: number): string => `Aufnehmen (${n})`,
  moment: 'Moment…',
  /** „Vom Stapel probieren“: Knopf, sein ganzer Name und der Nachziehstapel zum Antippen */
  tryLuck: 'Probieren',
  tryLuckTitle: 'Oberste Karte vom Nachziehstapel blind spielen',
  deckTry: (n: number): string => `Nachziehstapel, ${karten(n)}. Oberste Karte blind spielen`,
  selAll: (n: number): string => `Alle ${n} wählen`,
  selAllShort: (n: number): string => `Alle ${n}`,
  notIn: 'Du spielst diese Partie nicht mit.',
  handEmpty: 'Hand leer',
  titleMe: 'Du bist der <span class="r">Shithead!</span>',
  titleOther: (name: string): string => `${name} ist der <span class="r">Shithead!</span>`,
  over: 'Partie vorbei',
} as const;

/** Shithead-Meldungen (src/ui/shithead/effects.ts und sequence.ts), `mine` ist die Form für einen selbst */
export const SH_FX = {
  throw: 'wirft 4er rein',
  throwMine: 'wirfst 4er rein',
  bomb: 'wirft eine Bombe ein',
  bombMine: 'wirfst eine Bombe ein',
  blindOk: 'legt blind, passt!',
  blindOkMine: 'legst blind, passt!',
  blindFail: 'legt blind, passt nicht!',
  blindFailMine: 'legst blind, passt nicht!',
  tryOk: 'zieht blind, passt!',
  tryOkMine: 'ziehst blind, passt!',
  tryFail: 'zieht blind, passt nicht!',
  tryFailMine: 'ziehst blind, passt nicht!',
  turn: 'dreht die Richtung um',
  turnMine: 'drehst die Richtung um',
  pickup: (n: number): string => `nimmt ${karten(n)}`,
  pickupMine: (n: number): string => `nimmst ${karten(n)}`,
  done: (place: number): string => `ist fertig auf Platz ${place}`,
  doneMine: (place: number): string => `bist fertig auf Platz ${place}`,
  doneTitle: 'ist fertig!',
  doneTitleMine: 'bist fertig!',
  place: (place: number): string => `Platz ${place}.`,
  bombTitle: 'Bombe!',
  burnTitle: 'Verbrannt!',
  again: 'Noch mal du!',
  /** „Lena macht die vier voll.“, Name schon maskiert */
  fourFull: (name: string, mine: boolean): string => `${name}${mine ? ' machst' : ' macht'} die vier voll.`,
  four: 'macht die vier voll',
  fourMine: 'machst die vier voll',
} as const;

/** Tipps (src/ui/render/bets.ts), `loser` ist der Titel des Verlierers */
export const BET_UI = {
  sub: (place: number, loser: string): string => `Platz ${place}. Tipp jetzt, wer ${loser} wird.`,
  subSet: (place: number): string => `Platz ${place}. Dein Tipp steht, jetzt heißt es mitfiebern.`,
  onMe: (name: string): string => `🔮 <b>${name}</b> tippt auf dich.`,
  onMeN: (n: number): string => `🔮 ${n} tippen auf dich.`,
  btn: (loser: string): string => `🔮 Tippen, wer ${loser} wird`,
  note: (name: string, q: number, one: boolean): string =>
    `🔮 Du tippst auf ${name} · ${q} ${one ? 'Punkt' : 'Punkte'}`,
  close: 'Schließen',
  head: (loser: string): string => `Wer wird <span class="r">${loser}</span>?`,
  quote: (q: number): string => `Ein Treffer bringt dir jetzt ${q} ${punkte(q)}.`,
  more: 'Wer später tippt, bekommt weniger. Dein Tipp gilt bis zum Schluss.',
  moreLast: 'Dein Tipp gilt bis zum Schluss.',
  bot: 'KI',
  cards: karten,
  ok: (name: string): string => `Auf ${name} tippen`,
  pick: 'Erst jemanden wählen',
  first: (by: string): string => `${by} tippt auf dich 🔮`,
  many: (n: number): string => `Schon ${n} tippen auf dich 🔮`,
  on: (name: string): string => `tippt auf ${name}`,
  onMine: (name: string): string => `tippst auf ${name}`,
} as const;

/** Revanche (src/ui/render/rematch.ts), Namen schon maskiert */
export const RM_UI = {
  someone: 'Jemand',
  mark: 'fordert Revanche',
  line: {
    wantMe: '⚔️ Du willst Revanche.',
    want: (by: string): string => `⚔️ ${by} will Revanche.`,
    challengeMe: (vs: string): string => `⚔️ Du forderst ${vs} heraus.`,
    dare: (by: string): string => `⚔️ ${by} will Revanche. Traust du dich?`,
    challenge: (by: string, vs: string): string => `⚔️ ${by} fordert ${vs} zur Revanche.`,
    explain: (win: string): string => `⚔️ Revanche heißt Duell gegen ${win}, die nächste Partie entscheidet.`,
  },
  ann: {
    /** Kleines Schild am Platz, wenn gerade etwas anderes groß läuft (src/ui/effects.ts) */
    label: 'Revanche!',
    wantMe: 'Du willst Revanche!',
    want: (by: string): string => `${by} will Revanche!`,
    allSub: 'Alle nochmal an den Tisch.',
    nth: (c: number): string => `Revanche Nummer ${c}!`,
    againMe: (vs: string): string => `Du forderst ${vs} erneut heraus.`,
    againVsMe: (by: string): string => `${by} fordert dich erneut heraus. Zeig, dass es kein Glück war.`,
    popcorn: (by: string, vs: string): string => `${by} gegen ${vs}. Popcorn bereit?`,
    meTitle: 'Du forderst Revanche!',
    meSub: (vs: string): string => `Gegen ${vs}. Diesmal zählt es.`,
    vsMeTitle: (by: string): string => `${by} fordert dich heraus!`,
    vsMeSub: 'Zeig, dass es kein Glück war.',
    otherSub: (vs: string): string => `Gegen ${vs}. Popcorn bereit?`,
  },
  running: {
    me: (vs: string): string => `⚔️ Revanche läuft. Du gegen ${vs}.`,
    vsMe: (by: string): string => `⚔️ Revanche läuft. ${by} gegen dich.`,
    other: (by: string, vs: string): string => `⚔️ Revanche läuft. ${by} gegen ${vs}.`,
  },
} as const;
