// Englischer Zwilling: legend.en.ts, Logik dort gleich halten
/* Übersicht, was die Karten können. Am Desktop an der Seite, außerdem oben im Regelfenster. */
import { CB_SNAP_SLOW_MS } from '../../game/cabo';
import { SC_NAME } from '../../content/texts/common';
import {
  CB_KAMI,
  CB_PENALTY,
  CB_RESET_AT,
  CB_RESET_TO,
  CB_ROUNDS,
  DEFAULT_RULES,
  GI_ALL_PTS,
  DK_FIRST_MAX,
  DK_FULL_DECK,
  DK_MAX_ATTACK,
  PA_BONUS,
  PA_BONUS_AT,
  PA_EXTRA,
  PA_EXTRA_BIG,
  PA_FIXED,
  PA_SERVED,
  SC_CAPS,
  shWinMs,
} from '../../game/constants';
import type { GameKind, Rules, View } from '../../game/types';
import { esc } from '../dom';
import { unreachable } from '../../game/games';

export type LegendItem = [badge: string, title: string, text: string, style?: 'e' | 'r'];

/** Legende von Rommé, trägt sich aus legend-romme.ts ein: mit dem Tisch und mit den Regeln */
let legendRomme: ((rules: Rules) => LegendItem[]) | null = null;
export function addLegendRomme(f: (rules: Rules) => LegendItem[]): void {
  legendRomme = f;
}

export function legendItems(game: GameKind, rules: Rules): LegendItem[] {
  // AFK (2.9) gilt in allen Spielen, aber nur mit Zeitlimit
  const afk: LegendItem[] = rules.turnSecs
    ? [['💤', 'Dreimal Zeit um', 'Dann spielt die KI für dich, bis du wieder selbst spielst.']]
    : [];
  return [...gameItems(game, rules), ...afk];
}

function gameItems(game: GameKind, rules: Rules): LegendItem[] {
  switch (game) {
    case 'shithead':
      return legendSh(rules);
    case 'durak':
      return legendDurak(rules);
    case 'schnautz':
      return legendSchnautz(rules);
    case 'cabo':
      return legendCabo(rules);
    case 'pasch':
      return legendPasch(rules);
    case 'schocken':
      return legendSchocken(rules);
    case 'romme':
      return legendRomme?.(rules) ?? [];
    case 'maumau':
      return legendMaumau(rules);
    case 'bunt':
      return legendBunt(rules);
    case 'gier':
      return legendGier(rules);
    case 'glocke':
      return LEGEND_GLOCKE;
    case 'raus':
      return LEGEND_RAUS;
    default:
      return unreachable(game);
  }
}

function legendSh(rules: Rules): LegendItem[] {
  const R = rules.sh ?? DEFAULT_RULES.sh;
  const it: LegendItem[] = [];
  if (R.two) it.push(['2', 'Neustart', 'Geht immer. Danach ist wieder alles erlaubt.']);
  if (R.three) it.push(['3', 'Durchsichtig', 'Geht immer. Es zählt die Karte darunter.']);
  if (R.seven) it.push(['7', 'Drunter', 'Der Nächste muss 7 oder niedriger legen.']);
  if (R.eight) it.push(['8', 'Aussetzen', 'Jede 8 lässt eine andere Person aussetzen.']);
  if (R.nine) it.push(['9', 'Andersherum', 'Jede 9 dreht die Richtung. Zu zweit passiert nichts.']);
  if (R.ten) it.push(['10', 'Verbrennt', 'Geht immer. Der Stapel ist weg und du legst nochmal.']);
  it.push([
    '4×',
    'Bombe',
    'Vier gleiche hintereinander sind eine Bombe und verbrennen den Stapel. Du legst nochmal.',
    'e',
  ]);
  if (R.cut) {
    it.push([
      '💣',
      'Einwerfen',
      'Hast du die fehlenden Karten zu vier gleichen, wirf sie jederzeit als Bombe ein. Auch wenn du nicht dran bist.',
      'e',
    ]);
  }
  if (R.four) {
    it.push([
      '4',
      '4er reinwerfen',
      `Bei jedem neuen Stapel per Knopf, alle dürfen. Wer dran ist, wirft auch rein und spielt nach bis zu ${Math.round(shWinMs({ sh: R }) / 1000)} Sekunden normal.`,
    ]);
  }
  if (R.four && R.slow)
    it.push(['⏱️', 'Mehr Zeit', `Zum Reinwerfen bleiben ${shWinMs({ sh: R }) / 1000} Sekunden.`, 'e']);
  if (R.luck)
    it.push([
      '?',
      'Vom Stapel probieren',
      'Blind die oberste Karte vom Nachziehstapel spielen. Passt sie nicht, nimmst du alles auf.',
      'e',
    ]);
  it.push(['A', 'Reihenfolge', '2 bis 10, dann Bube, Dame, König und Ass.']);
  return it;
}

function legendDurak(rules: Rules): LegendItem[] {
  const R = rules.dk ?? DEFAULT_RULES.dk;
  const it: LegendItem[] = [
    [
      'T',
      'Trumpf',
      'Die Farbe der Karte unter dem Stapel sticht alles. Gegen Trumpf hilft nur ein höherer Trumpf.',
      'e',
    ],
    ['K', 'Schlagen', 'Mit einer höheren Karte derselben Farbe oder mit Trumpf. Sonst nimmst du alles auf.'],
    [
      '+',
      'Nachlegen',
      (R.near ? 'Die Nachbarn des Verteidigers' : 'Alle außer dem Verteidiger') +
        ' dürfen Werte nachlegen, die schon auf dem Tisch liegen. Wer gepasst hat, wartet auf einen neuen Wert oder aufs Aufnehmen.',
    ],
    [
      `${DK_MAX_ATTACK}×`,
      `Höchstens ${DK_MAX_ATTACK}`,
      'Nie mehr Angriffskarten, als der Verteidiger zu Beginn auf der Hand hatte.',
      'e',
    ],
  ];
  if (R.transfer) {
    it.push([
      '↪',
      'Weiterschieben',
      'Solange nichts geschlagen ist, gleichen Wert dazulegen. Dann muss der Nächste alles abwehren.',
      'e',
    ]);
  }
  if (R.transfer && R.show)
    it.push(['👀', 'Trumpf zeigen', 'Den Trumpf vom gleichen Wert nur zeigen und behalten, einmal pro Angriff.', 'e']);
  if (R.near) it.push(['↔', 'Nur Nachbarn', 'Nachlegen dürfen nur die beiden neben dem Verteidiger.', 'e']);
  if (R.five)
    it.push([`≤${DK_FIRST_MAX}`, 'Erster Angriff', `Bis zum ersten Bito höchstens ${DK_FIRST_MAX} Karten.`, 'e']);
  if (R.six)
    it.push(['⇅', 'Trumpf tauschen', 'Den kleinsten Trumpf jederzeit gegen die Karte unter dem Stapel tauschen.', 'e']);
  if (R.cheat)
    it.push(['🤥', 'Schummeln', 'Legen, was nicht passt. Wer eine faule Karte antippt, schickt sie zurück.', 'e']);
  it.push([
    '✓',
    'Bito',
    'Alles geschlagen und niemand legt mehr nach. Die Karten gehen auf den Bito-Stapel, der Verteidiger greift als Nächstes an.',
    'e',
  ]);
  it.push([
    'A',
    'Reihenfolge',
    `${R.deck === 24 ? '9 und 10' : R.deck === 52 ? '2 bis 10' : '6 bis 10'}, dann Bube, Dame, König und Ass.` +
      (R.deck ? '' : ` Ab ${DK_FULL_DECK} Leuten geht es schon bei der 2 los.`),
  ]);
  return it;
}

function legendSchnautz(rules: Rules): LegendItem[] {
  const it: LegendItem[] = [
    ['A', '11 Punkte', 'Das Ass ist die stärkste Karte.'],
    ['K', '10 Punkte', 'König, Dame, Bube und Zehn zählen je 10.'],
    ['9', 'Augenzahl', 'Neun, Acht und Sieben zählen, was draufsteht.'],
    ['♥', 'Eine Farbe', 'Gezählt werden nur Karten derselben Farbe.', 'r'],
    ['3×', '30,5', 'Drei gleiche Werte, etwa drei Buben.', 'e'],
    ['31', 'Schnautz', 'Sofort aufdecken, die Runde ist vorbei.', 'e'],
  ];
  if (rules.feuer) it.push(['🔥', 'Feuer', 'Drei Asse zählen 33. Alle anderen verlieren ein Leben.', 'e']);
  if (rules.oneSwim)
    it.push(['🛟', 'Nur einer schwimmt', 'Wer als Erstes kein Leben mehr hat. Danach ist man sofort raus.', 'e']);
  if (rules.low21)
    it.push(['<21', 'Unter 21 zahlt mit', 'Wer höchstens 20 hat, verliert auch ein Leben. Das beste Blatt nie.', 'e']);
  if (rules.noPass) it.push(['✋', 'Ohne Schieben', 'Wer dran ist, tauscht oder klopft.', 'e']);
  return it;
}

function legendCabo(rules: Rules): LegendItem[] {
  const R = rules.cb ?? DEFAULT_RULES.cb;
  const it: LegendItem[] = [
    ['A', 'Wenig ist gut', 'Ass 1, 2 bis 10 wie draufsteht, Bube 11, Dame 12.'],
    R.minus
      ? ['K', 'König 13 oder −1', 'Schwarz zählt 13, Rot zählt −1 und ist Gold wert.', 'r']
      : ['K', 'König 13 oder 0', 'Schwarz zählt 13, Rot zählt 0 und ist Gold wert.', 'r'],
    ['7/8', 'Ansehen', 'Vom Stapel ziehen, ablegen und eine eigene Karte ansehen.'],
    ['9/10', 'Spionieren', 'Ablegen und eine Karte von jemand anderem ansehen.'],
    ['B/D', 'Blindtausch', 'Ablegen und eine eigene Karte ungesehen gegen eine fremde tauschen.'],
    ['2×', 'Gleiche eintauschen', 'Gleiche Werte auf einmal eintauschen. Daneben kostet eine Strafkarte.', 'e'],
    [
      '📣',
      'Spick rufen',
      `Statt zu ziehen. Alle anderen sind noch einmal dran. Hast du nicht am wenigsten, gibt es ${CB_PENALTY} Strafpunkte obendrauf.`,
      'e',
    ],
  ];
  if (R.among)
    it.push(['⇄', 'Fremde Karten tauschen', 'Blindtausch auch mit zwei Karten von zwei anderen, ohne deine.', 'e']);
  if (R.fifth) it.push(['5', 'Falsch gerufen', 'Wer falsch ruft, beginnt die nächste Runde mit fünf Karten.', 'e']);
  if (R.rounds)
    it.push([
      `${CB_ROUNDS}×`,
      'Vier Runden',
      `Nach Runde ${CB_ROUNDS} ist Schluss, die wenigsten Punkte gewinnen.`,
      'e',
    ]);
  else if (R.target >= CB_RESET_AT)
    it.push([
      `${CB_RESET_AT}`,
      `Zurück auf ${CB_RESET_TO}`,
      `Wer genau ${CB_RESET_AT} Punkte hat, fällt einmal pro Partie auf ${CB_RESET_TO}.`,
      'e',
    ]);
  if (R.kami)
    it.push(['💥', 'Kamikaze', `Zwei Damen und zwei schwarze Könige geben allen anderen ${CB_KAMI}, dir 0.`, 'e']);
  if (R.king)
    it.push([
      '👑',
      'Schwarzer König',
      'Abgelegt vom Stapel eine eigene und eine fremde Karte ansehen, dann tauschen oder behalten.',
      'e',
    ]);
  if (R.guard)
    it.push([
      '🛡️',
      'Rufer geschützt',
      'Nach dem Ruf tauscht und schnappt niemand mehr mit der Person. Spionieren mit 9 oder 10 geht.',
      'e',
    ]);
  it.push(
    R.open
      ? ['👀', 'Offen liegen', 'Karten von der Ablage liegen offen vor dir, alle sehen sie.', 'e']
      : ['🙈', 'Verdeckt', 'Auch Karten von der Ablage liegen verdeckt vor dir. Merken!', 'e'],
  );
  if (R.snap)
    it.push([
      '⚡',
      'Schnappen',
      'Gleichen Wert auf die Ablage werfen, auch außer der Reihe. Daneben kostet eine Strafkarte.',
      'e',
    ]);
  if (R.snap && R.slow)
    it.push([
      '⏱️',
      'Mehr Zeit',
      `Eine überdeckte Karte kannst du noch ${CB_SNAP_SLOW_MS / 1000} Sekunden lang schnappen.`,
      'e',
    ]);
  if (R.snap && R.steal)
    it.push(['🤏', 'Fremde schnappen', 'Auch fremde Karten schnappen, dafür gibst du eine eigene ab.', 'e']);
  return it;
}

/** Die Würfe von oben nach unten, vorn die Deckel */
function legendSchocken(rules: Rules): LegendItem[] {
  const R = rules.sc ?? DEFAULT_RULES.sc;
  const N = SC_NAME;
  const general: LegendItem = ['3', N.general, '6-6-6 bis 2-2-2, aus einem Wurf.'];
  const doof: LegendItem = ['2', N.doof, '1-1-2.'];
  return [
    [String(SC_CAPS), N.aus, '1-1-1, alle Deckel auf einmal.', 'e'],
    ...(R.nine ? [['9', N.nine, '1-2-2, aus einem Wurf.'] as LegendItem] : []),
    ...(R.jule ? [['7', N.jule, '1-2-4, aus einem Wurf.'] as LegendItem] : []),
    ['6-3', `${N.schock(6)} bis ${N.schock(3)}`, 'Zwei Einsen, die Zahl daneben sind die Deckel.'],
    ...(R.doof ? [doof, general] : [general, doof]),
    ['2', N.street, '4-5-6 bis 1-2-3, aus einem Wurf.'],
    ['1', N.plain, 'Der höchste Würfel zählt zuerst.'],
    [
      '6 6',
      'Sechsen drehen',
      R.three
        ? 'Zwei Sechsen aus einem Wurf werden eine Eins, drei werden zwei. Danach musst du weiterwerfen.'
        : 'Zwei Sechsen aus einem Wurf werden eine Eins. Danach musst du weiterwerfen.',
      'e',
    ],
  ];
}

function legendPasch(rules: Rules): LegendItem[] {
  const R = rules.pa ?? DEFAULT_RULES.pa;
  const it: LegendItem[] = [
    ['6', 'Einer bis Sechser', 'Oben zählt die Summe der passenden Augen.'],
    ['+', `Bonus ${PA_BONUS}`, `Ab ${PA_BONUS_AT} Punkten oben.`, 'e'],
  ];
  if (R.short) it.push(['7', 'Kurze Partie', 'Nur Einer bis Sechser und Chance.', 'e']);
  else
    it.push(
      ['3×', 'Dreierpasch', 'Drei gleiche, zählt alle Augen.'],
      ['4×', 'Viererpasch', 'Vier gleiche, zählt alle Augen.'],
      ['FH', `Full House ${PA_FIXED.full}`, 'Drei gleiche und zwei andere gleiche.'],
      ['4↗', `Kleine Straße ${PA_FIXED.small}`, 'Vier Augen in Folge.'],
      ['5↗', `Große Straße ${PA_FIXED.large}`, 'Fünf Augen in Folge.'],
      ['5×', `Pasch ${PA_FIXED.pasch}`, 'Fünf gleiche Augen.', 'e'],
    );
  it.push(['Σ', 'Chance', 'Zählt immer alle Augen.']);
  if (!R.short && R.more)
    it.push([
      '🎲',
      `Weitere Pasche +${R.hundred ? PA_EXTRA_BIG : PA_EXTRA}`,
      `Nur wenn bei Pasch schon ${PA_FIXED.pasch}${R.served ? ` oder ${PA_FIXED.pasch! + PA_SERVED}` : ''} steht.` +
        (R.order
          ? ''
          : R.force
            ? ' Dann Joker, zuerst ins passende obere Feld.'
            : ' Dann Joker, oben ins passende oder unten frei.'),
      'e',
    ]);
  if (R.call) it.push(['📢', 'Mit Ansage', 'Vor dem zweiten Wurf Feld ansagen, nur dort eintragen.', 'e']);
  if (R.order) it.push(['↓', 'Von oben nach unten', 'Immer das oberste freie Feld.', 'e']);
  if (R.save) it.push(['📥', 'Würfe aufsparen', 'Was du nicht würfelst, hast du beim nächsten Mal mehr.', 'e']);
  if (R.served && !R.short)
    it.push([`+${PA_SERVED}`, 'Serviert', 'Viererpasch, Full House, Straße oder Pasch im ersten Wurf.', 'e']);
  if (R.low) it.push(['min', 'Wenigste Punkte gewinnen', 'Nullen sind gut, Bonus und weitere Pasche schaden.', 'e']);
  it.push([
    '🤝',
    'Anwürfeln und Stechen',
    R.low
      ? 'Die meisten Augen fangen an, bei Gleichstand vorn gewinnen die wenigsten.'
      : 'Die meisten Augen fangen an, bei Gleichstand vorn wird gestochen.',
    'e',
  ]);
  return it;
}

/** Raster mit Kartensymbol und Erklärung, für Seitenleiste und Regelfenster. */
export function legendGrid(game: GameKind, rules: Rules): string {
  const rows = legendItems(game, rules).map(
    ([badge, title, text, style]) =>
      `<span class="rk${style ? ` ${style}` : ''}">${esc(badge)}</span><span class="t"><b>${esc(title)}</b><span>${esc(text)}</span></span>`,
  );
  return `<div class="lg">${rows.join('')}</div>`;
}

function legendMaumau(rules: Rules): LegendItem[] {
  const R = rules.mm ?? DEFAULT_RULES.mm;
  const it: LegendItem[] = [
    [
      '7',
      'Zwei ziehen',
      R.stack
        ? 'Die nächste Person zieht zwei Karten oder legt selbst eine 7 drauf. Dann werden es vier, sechs und mehr.'
        : 'Die nächste Person zieht zwei Karten.',
    ],
    [
      '8',
      'Aussetzen',
      R.eight
        ? 'Die nächste Person setzt aus oder gibt es mit einer eigenen 8 weiter.'
        : 'Die nächste Person setzt einmal aus.',
    ],
    [
      'B',
      'Farbe wünschen',
      R.jack
        ? 'Passt auf alles, auch auf einen Buben. Du wünschst dir eine Farbe.'
        : 'Passt auf alles außer auf einen Buben. Du wünschst dir eine Farbe.',
    ],
  ];
  if (R.nine) it.push(['9', 'Richtung drehen', 'Ab jetzt geht es andersherum. Zu zweit passiert nichts.']);
  if (R.ace) it.push(['A', 'Noch mal', 'Leg gleich noch eine Karte. Passt keine, zieh eine.']);
  it.push(
    ['!', 'Mau', 'Vor deiner letzten Karte rufst du „Mau“. Vergessen kostet zwei Karten.'],
    ['20', 'Bube auf der Hand', 'Bleibt er am Ende übrig, kostet er 20 Punkte.'],
  );
  return it;
}

function legendBunt(rules: Rules): LegendItem[] {
  const R = rules.bu ?? DEFAULT_RULES.bu;
  const it: LegendItem[] = [
    ['⊘', 'Aussetzen', 'Die nächste Person setzt einmal aus.'],
    ['⇄', 'Richtung drehen', 'Ab jetzt geht es andersherum. Zu zweit bist du gleich noch mal dran.'],
    [
      '+2',
      'Zwei ziehen',
      R.stack
        ? 'Die nächste Person zieht zwei Karten oder legt selbst eine +2 oder +4 drauf. Dann wird es mehr.'
        : 'Die nächste Person zieht zwei Karten und setzt aus.',
    ],
    ['?', 'Farbe wünschen', 'Passt auf fast alles. Du wünschst dir eine Farbe.'],
    [
      '+4',
      'Wünschen und vier ziehen',
      'Du wünschst dir eine Farbe und die nächste Person zieht vier Karten.' +
        (R.stack ? ' Dagegen hilft nur noch eine +4.' : ''),
    ],
  ];
  if (R.wild)
    it.push(['↡', 'Alles weg', 'Nimmt alle deine Karten derselben Farbe mit auf die Ablage. Schwarze bleiben.']);
  if (R.swap)
    it.push(
      ['7', 'Hand tauschen', 'Du tauschst deine Hand mit jemandem deiner Wahl.'],
      ['0', 'Alle geben weiter', 'Alle geben ihre Hand in Spielrichtung weiter.'],
    );
  it.push([
    '!',
    'Letzte Karte',
    R.catch
      ? 'Vor deiner letzten Karte rufst du. Erwischt dich jemand ohne Ruf, kostet es zwei Karten.'
      : 'Vor deiner letzten Karte rufst du. Vergessen kostet zwei Karten.',
  ]);
  return it;
}

function legendGier(rules: Rules): LegendItem[] {
  const R = rules.gi ?? DEFAULT_RULES.gi;
  const it: LegendItem[] = [
    ['9', 'Zahlen', 'Die Zahl ist Punktwert und Stückzahl zugleich. Die 9 bringt neun und steckt neunmal drin.'],
    ['0', 'Null', 'Zählt null, füllt aber einen der sieben Plätze.'],
    ['9 9', 'Doppelte Zahl', 'Kommt eine Zahl zum zweiten Mal, bist du futsch und bekommst in dieser Runde nichts.'],
    [
      '7',
      'Sieben verschiedene',
      `Damit räumst du ab. ${R.reihum ? 'Alle hören auf' : 'Dein Zug ist vorbei'} und du kassierst ${GI_ALL_PTS} Punkte Zugabe.`,
    ],
    ['+4', 'Sahnehäubchen', 'Punkte obendrauf, von 2 bis 10. Doppelt kommen sie nie.'],
    ['×2', 'Doppelt gemoppelt', 'Verdoppelt deine Zahlen, die Sahnehäubchen nicht.'],
  ];
  if (!R.plain)
    it.push(
      ['🐷', 'Schwein gehabt', 'Rettet dich einmal vor der doppelten Zahl. Mehr als ein Schwein passt nicht vor dich.'],
      ['🪑', 'Feierabend', 'Schickt jemanden mit allen Punkten heim. Du darfst auch selbst gehen.'],
      ['🍿', 'Nachschlag', 'Jemand muss drei Karten nehmen.'],
    );
  return it;
}

const LEGEND_GLOCKE: LegendItem[] = [
  ['🔔', 'Genau fünf', 'Liegen offen genau fünf gleiche Motive, klingle. Auf einer Karte oder auf mehreren zusammen.'],
  ['6', 'Sechs sind zu viel', 'Dann ist es wieder falsch. Es zählt immer nur die oberste Karte vor jedem.'],
  ['⚡', 'Zu zweit zugleich', 'Der Haufen wandert in die Mitte. Wer als Nächstes gewinnt, bekommt ihn dazu.'],
  ['✋', 'Falsch geklingelt', 'Alle anderen bekommen eine Karte von dir.'],
];

const LEGEND_RAUS: LegendItem[] = [
  ['🎲', 'Sechs', 'Eine neue Figur kommt raus und du würfelst noch mal.'],
  ['👣', 'Weiter', 'Eine deiner Figuren läuft so viele Felder, wie der Würfel zeigt.'],
  ['🥾', 'Rauswurf', 'Steht dort jemand anderes, fliegt die Figur nach Hause.'],
  ['🏠', 'Ziel', 'Rein geht es nur mit der genauen Zahl.'],
];

export function legendTitle(game: GameKind): string {
  switch (game) {
    case 'shithead':
      return 'Sonderkarten';
    case 'durak':
      return 'Das Wichtigste';
    case 'schnautz':
      return 'Kartenwerte';
    case 'cabo':
      return 'Werte und Fähigkeiten';
    case 'pasch':
      return 'Der Block';
    case 'schocken':
      return 'Würfe und Deckel';
    case 'romme':
      return 'Figuren und Punkte';
    case 'maumau':
    case 'bunt':
      return 'Sonderkarten';
    case 'gier':
      return 'Die Karten';
    case 'glocke':
      return 'Wann klingeln?';
    case 'raus':
      return 'Auf dem Brett';
    default:
      return unreachable(game);
  }
}

export function legendHTML(v: View, mobile: boolean, on: boolean): string {
  let h =
    `<div class="legend-h"><span>${legendTitle(v.game)}</span>` +
    `<button type="button" data-act="legend" data-m="${mobile ? 1 : 0}">${on ? 'ausblenden' : 'einblenden'}</button></div>`;
  if (on) h += legendGrid(v.game, v.rules);
  return h;
}
