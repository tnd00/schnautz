/*
 * Texte der Cabo-Statuszeile (cbStatus in src/ui/render/cabo.ts). Die gemeinsamen Formen („Du bist dran.“,
 * „Lena ist dran.“, „Warte auf …“) stehen in status.ts. Namen und Karten kommen schon maskiert aus der Oberfläche.
 */

export const CB_STATUS = {
  peek: 'Karten ansehen',
  peekSub: 'Tippe zwei deiner Karten an. Sie sind nur kurz zu sehen, merk sie dir gut.',
  peekOne: 'Noch eine. Sie ist nur kurz zu sehen, merk sie dir gut.',
  peekGo: 'Gleich geht es los.',
  draw: 'Zieh vom Stapel, nimm die Ablage oder ruf Spick, wenn du glaubst, du hast am wenigsten.',
  drawNoCards: 'Du hast keine Karten mehr. Zieh vom Stapel und leg ab oder ruf Spick.',
  last: 'Dein letzter Zug!',
  holdMany: (n: number): string =>
    `Du tauschst ${n} Karten auf einmal ein. Sind sie nicht alle gleich, gibt es eine Strafkarte.`,
  holdPile: 'Tausch sie gegen eine deiner Karten oder mehrere gleiche ein. Sie liegt danach offen.',
  /** Dasselbe mit dem Schalter „offen liegen“ aus */
  holdPileHidden: 'Tausch sie gegen eine deiner Karten oder mehrere gleiche ein. Sie liegt danach verdeckt.',
  holdPower: (what: string): string =>
    `Tausch sie gegen eine deiner Karten ein oder leg sie ab, dann darfst du ${what}.`,
  holdPlain: 'Tausch sie gegen eine oder mehrere gleiche Karten ein oder leg sie ab.',
  ownpeek: 'Ansehen!',
  ownpeekSub: 'Tippe eine deiner Karten an. Nur du siehst sie.',
  spy: 'Spionieren!',
  spySub: 'Tippe eine Karte von jemand anderem an. Nur du siehst sie.',
  blind: 'Blindtausch!',
  blindSub: 'Wähle eine eigene und eine fremde Karte. Was du bekommst, siehst du nicht.',
  /** Dasselbe mit der Zusatzregel „Fremde Karten tauschen“ */
  blindAmong: 'Wähle zwei Karten von zwei Leuten, deine zählen mit. Angesehen wird keine.',
  blindReady: 'Alles gewählt. Tippe auf Blind tauschen.',
  /** Schwarzer König (Hausregel): erst zwei Karten wählen und ansehen, dann tauschen oder behalten */
  king: 'Königstausch!',
  kingSub: 'Wähle eine eigene und eine fremde Karte. Du siehst dir beide an und entscheidest dann.',
  kingReady: 'Alles gewählt. Tippe auf Ansehen.',
  kingDo: 'Tauschen?',
  kingDoSub: 'Tausch die beiden markierten Karten oder behalte deine.',
  /** Fremde Karte zum Schnappen gewählt (Hausregel), jetzt die eigene dafür */
  give: 'Welche Karte gibst du dafür ab?',
  again: 'Du bist danach noch einmal dran.',
  noMore: 'Du hast keinen Zug mehr in dieser Runde.',
  snap: 'Tippe die Karte an, die zur Ablage passt. Daneben gibt es eine Strafkarte.',
  nextRound: 'Du spielst ab der nächsten Runde mit.',
  overSub: 'Gleich kommt das Ergebnis.',
} as const;

/** „Du hast eine Dame gezogen.“, der Wert steht an der Karte */
export const cbHeld = (card: string, fromPile: boolean): string =>
  `Du hast ${card} ${fromPile ? 'genommen' : 'gezogen'}.`;

/** Nach dem Cabo-Ruf: Wie viele kommen nach mir noch dran? */
export function cbLastSub(after: number, pile: boolean): string {
  const how = pile ? 'Zieh vom Stapel oder nimm die Ablage' : 'Zieh vom Stapel';
  if (!after) return `${how}, dann wird aufgedeckt.`;
  return `${how}. Danach ${after === 1 ? 'ist noch eine Person' : `sind noch ${after}`} dran.`;
}

/** „Lena darf spionieren.“ */
export const cbOtherPower = (name: string, what: string): string => `${name} darf ${what}.`;
/** „Lena hat die Dame von der Ablage genommen (12 Punkte).“ */
export const cbOtherPile = (name: string, card: string, val: string): string =>
  `${name} hat ${card} von der Ablage genommen${val}.`;
export const cbOtherDeck = (name: string): string => `${name} hat vom Stapel gezogen und überlegt.`;

/**
 * Texte, die vorher direkt in src/ui/render/cabo.ts und src/ui/cabo/effects.ts standen (Englisch am Tisch, Weg A).
 * Sie stehen hier statt in ui-dk-cb-pa.ts, weil der Spicker-Tisch nachlädt und Durak im Einstiegsstück liegt.
 * Namen kommen schon maskiert.
 */
export const CB_UI = {
  /** Eine Karte im Satz, bestimmt (`def`) oder unbestimmt. `face`: Bild oder Ass, dann folgt der Wert dahinter */
  card: (r: string, red: boolean, def: boolean): { name: string; face: boolean } => {
    const w: Readonly<Record<string, readonly [string, string]>> = {
      A: ['ein Ass', 'das Ass'],
      B: ['einen Buben', 'den Buben'],
      D: ['eine Dame', 'die Dame'],
      K: red ? ['einen roten König', 'den roten König'] : ['einen schwarzen König', 'den schwarzen König'],
    };
    const f = w[r];
    return f ? { name: f[def ? 1 : 0], face: true } : { name: `${def ? 'die' : 'eine'} ${r}`, face: false };
  },
  /** Leerer Platz für die gezogene Karte */
  drawn: 'gezogen',
  yourCard: 'Deine Karte',
  /** Am Handy bleibt nur das Zeichen der Fähigkeit */
  yourCardPow: (sign: string, name: string): string =>
    `<span class="cnl">Deine Karte · </span>${sign}<span class="cnl"> ${name}</span>`,
  capRound: (round: number, target: number): string => `Runde ${round} · bis ${target} Punkte`,
  capCalled: (n: number): string => `📣 Spick gerufen · noch ${n} ${n === 1 ? 'Zug' : 'Züge'}`,
  capDeck: (n: number): string => (n ? `Nur noch ${n} ${n === 1 ? 'Karte' : 'Karten'} im Stapel` : 'Stapel leer'),
  capPeek: (round: number, of?: number): string =>
    of ? `${CB_UI.round(round, of)} · zwei Karten ansehen` : `Runde ${round} · alle sehen sich zwei Karten an`,
  deck: 'Stapel',
  pile: 'Ablage',
  /** Knöpfe, `long` und `short` wie in twoLabel */
  btn: {
    call: '📣 Spick!',
    pile: { long: 'Ablage nehmen', short: 'Ablage' },
    deck: { long: 'Vom Stapel', short: 'Ziehen' },
    discard: 'Ablegen',
    discardPow: (name: string, sign: string): { long: string; short: string } => ({
      long: `Ablegen + ${name}`,
      short: `Ablegen ${sign}`,
    }),
    skip: 'Auslassen',
    look: 'Ansehen',
    blind: 'Blind tauschen',
    keep: 'Behalten',
    trade: 'Tauschen',
    unsnap: 'Doch nicht',
    snap: '⚡ Schnappen',
  },
  /** Knopf Eintauschen mit reservierter Breite für die längste Form */
  swap: (n: number): string =>
    `<span>${n > 1 ? `${n} eintauschen` : 'Eintauschen'}</span><span aria-hidden="true">9 eintauschen</span>`,
  /** Rückfall auf 50 in der Zeile des Ergebnisblatts */
  resetTo: (to: number): string => `auf ${to}`,
  exactReset: (to: number): string => `genau 100 · auf ${to}`,
  kami: 'Kamikaze',
  callFail: 'Spick daneben',
  kingTitle: (name: string, me: boolean): string =>
    `${name} ${me ? 'bist' : 'ist'} <span class="g" style="white-space:nowrap">Spicker-König!</span>`,
  tie: 'Unentschieden!',
  tieLead: 'Vorne liegen mehrere gleichauf, diesmal gibt es keinen neuen König.',
  tieSub: 'Vorne liegen mehrere gleichauf. Diesmal gibt es keinen neuen Spicker-König.',
  /** `of`: So viele Runden hat die Partie (Zusatzregel „Vier Runden“) */
  round: (n: number, of?: number): string => (of ? `Runde ${n} von ${of}` : `Runde ${n}`),
  kamiTitle: 'Kamikaze!',
  kamiLead: (n: number): string => `Alle anderen bekommen ${n} Punkte.`,
  kamiSub: (name: string, me: boolean, n: number): string =>
    `${name} ${me ? 'hast' : 'hat'} zwei Damen und zwei schwarze Könige. Alle anderen bekommen ${n}.`,
  callOk: 'Spick geschafft!',
  callFailTitle: 'Spick daneben!',
  okLead: (name: string, me: boolean): string => `${name} ${me ? 'hattest' : 'hatte'} am wenigsten.`,
  failLead: (name: string, me: boolean, n: number): string =>
    `${name} ${me ? 'bekommst' : 'bekommt'} ${n} Strafpunkte obendrauf.`,
  deckEmpty: 'Stapel leer!',
  deckEmptyLead: 'Keine Karten mehr, die Runde ist vorbei.',
  deckEmptySub: 'Alle Karten auf den Tisch.',
  /** Ich als Ziel nach „bei“ oder „mit“ */
  toMe: 'dir',
  dealTitle: 'Spicker!',
  dealSub: (first: boolean, name: string, me: boolean): string =>
    (first ? 'Wenig Punkte gewinnen. ' : '') +
    'Sieh dir zwei deiner Karten an und merk sie dir gut. ' +
    `${name} ${me ? 'fängst' : 'fängt'} an.`,
  /** Wer nach falschem Ruf eine Karte mehr hat (Zusatzregel „Falsch gerufen, fünf Karten“) */
  five: (name: string, me: boolean): string => `${name} ${me ? 'startest' : 'startet'} mit fünf Karten.`,
  takesPile: 'nimmt von der Ablage',
  swapFail: { text: 'greift daneben, Strafkarte!', mine: 'greifst daneben, Strafkarte!' },
  swapMany: (n: number): { text: string; mine: string } => ({
    text: `wirft ${n} gleiche ab`,
    mine: `wirfst ${n} gleiche ab`,
  }),
  /** Fähigkeit nach dem Ablegen, `may` aus CB_POWER */
  may: (may: string): { text: string; mine: string } => ({ text: `darf ${may}`, mine: `darfst ${may}` }),
  /** Welche Karte in der Reihe, ab 1, oder 0, wenn unbekannt (W119) */
  peeks: (i: number): string => (i ? `schaut sich die ${i}. eigene Karte an` : 'schaut sich eine Karte an'),
  spies: (to: string, i: number): string => `spioniert bei ${to}${i ? ` (${i}. Karte)` : ''}`,
  kingLooks: (to: string, i: number, j: number): string =>
    `sieht sich je eine Karte bei sich und ${to} an${i && j ? ` (${i}. und ${j}.)` : ''}`,
  /** Blindtausch oder Königstausch, `i` und `j` ab 1 oder 0, wenn unbekannt */
  swaps: (blind: boolean, to: string, i: number, j: number): { text: string; mine: string } => {
    const how = blind ? ' blind' : '';
    const pos = i && j ? ` (${i}. gegen ${j}.)` : '';
    return { text: `tauscht${how} mit ${to}${pos}`, mine: `tauschst${how} mit ${to}${pos}` };
  },
  /** Blindtausch zwischen zwei anderen (Zusatzregel „Fremde Karten tauschen“), `i` gehört zu `from`, `j` zu `to` */
  swapsAmong: (from: string, i: number, to: string, j: number): { text: string; mine: string } => {
    const at = (n: number): string => (n ? ` (${n}.)` : '');
    const what = `Karten von ${from}${at(i)} und ${to}${at(j)}`;
    return { text: `vertauscht ${what}`, mine: `vertauschst ${what}` };
  },
  calls: { text: 'ruft Spick!', mine: 'rufst Spick!' },
  callSub: 'Alle anderen haben noch einen Zug.',
  /** Schnappen, `to` leer bei der Ablage, sonst bei wem (Hausregel) */
  snap: (to: string): { text: string; mine: string } => {
    const at = to ? ` bei ${to}` : '';
    return { text: `schnappt${at}!`, mine: `schnappst${at}!` };
  },
  snapFail: (to: string): { text: string; mine: string } => {
    const at = to ? ` bei ${to}` : '';
    return { text: `schnappt${at} daneben, Strafkarte!`, mine: `schnappst${at} daneben, Strafkarte!` };
  },
  reset: (at: number, to: number): { text: string; mine: string } => ({
    text: `landet genau auf ${at} und fällt auf ${to}`,
    mine: `landest genau auf ${at} und fällst auf ${to}`,
  }),
} as const;
