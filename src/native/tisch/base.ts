/*
 * Gemeinsame Teile der Szenen für den nativen Tisch (Tischsprache v1, ~/Developer/schnautz-swift/docs/tischsprache/
 * v1.md): Typen, Klartext, Übersetzungstabellen und alles, was an Platz, Leiste, Ergebnis und Rahmen in jedem Spiel
 * gleich ist. Je Spiel gibt es daneben eine Datei mit einem `TischGame`, eingetragen in ./index.ts. Gebaut wird aus der
 * View und den Modellen der Spec, nie aus dem DOM. Was dort HTML ist, wird hier zu Klartext.
 */
import type { DragKey, DropKey } from '../../game/drop';
import { rankOf, suitOf } from '../../game/cards';
import { betPart, shBetCandidates, shBetQuote, shBetsOn, shCanBet } from '../../game/bets';
import { LOSER_NAME, reignOf } from '../../game/games';
import type { Reject } from '../../game/reject';
import type { Action, Card, GameKind, LogEntry, Player, View } from '../../game/types';
import { ctxOfView, rejectText } from '../../content/texts';
import { offlineWait, STATUS } from '../../content/texts/status';
import { TABLE } from '../../content/texts/table';
import { TISCH } from '../../content/texts/tisch';
import { UI_TEXT } from '../../content/texts/ui-sheets';
import { BET_UI } from '../../content/texts/ui-sz-sh';
import { RESULT } from '../../content/texts/ui-docs';
import { fastForward } from '../../net/bots';
import { doAct } from '../../net/dispatch';
import { ffwdInLog } from '../../net/pace';
import { App } from '../../ui/app';
import { cardName } from '../../ui/cards';
import { esc, num } from '../../ui/dom';
import type { CueEvent, Msg } from '../../ui/feedback';
import { nameOf, nextIsMe, pById, seatOrder } from '../../ui/helpers';
import { nextMs } from '../../ui/nextround';
import { cardsLeft } from '../../ui/render/bets';
import { labeled, lateOut, loserCount } from '../../ui/render/marks';
import { canChallenge, rematchLine } from '../../ui/render/rematch';
import { abortQuestion, newGame, sheetWaits, waitsFor, type Sheet, type SheetRow } from '../../ui/render/result';
import type { Status, StatusTone } from '../../ui/status';
import type { NewTable } from '../../ui/table/spec';
import type { BarButton, SeatModel, TagKind } from '../../ui/table/types';
import type { TischCmd } from '../bridge';
import type { Meldung } from './meldung';

/** Ein Objekt der Szene. Felder mit undefined fallen beim JSON-Text weg (fehlt heißt null, v1.md Schema) */
export type J = { [k: string]: unknown };

/** Was ein Tipp aus der App braucht, kommt aus ./index.ts */
export interface Tools {
  /** Geht nicht: Grund als `error` an die App, nie still */
  fail(v: View, r: Reject | null): void;
  /** Direkt vor jedem Zug: Typ merken, damit eine Ablehnung des Gastgebers als `error` zurückgeht */
  mine(type: string): void;
  /** W92: Die Ansicht hinter der Szene, die die App beim Tipp zeigte (`seq` im Befehl), fehlt ohne `seq` */
  seen?: View;
  /** Gewählte Option eines Knopfs mit `auswahl`, ungeprüft aus der App, also immer selbst vergleichen */
  wahl?: string;
}

/**
 * Was eine Kennung der letzten Szene beim Tipp auslöst. `v` ist die Ansicht beim Tipp, nicht die beim Bauen: Karten und
 * Platz-IDs merken, nie Indizes, denn Hand und Tisch können sich inzwischen verschoben haben.
 */
export type Hit = (v: View, t: Tools) => void;
/** Wurf per Wischen auf eine Zone mit `gesten`, Winkel und Schwung schon geklemmt (-180 bis 180, 0 bis 100) */
export type Geste = (v: View, t: Tools, a: number, schwung: number) => void;

/** Ein erlaubtes Paar fürs Ablegen, Quelle und Ziel wie beim Ziehen im Web (src/game/drop.ts) */
export interface Drop {
  key: DragKey;
  dst: DropKey;
}

export interface Built {
  szene: J;
  hits: Map<string, Hit>;
  /** Schlüssel aus dropKey */
  drops: Map<string, Drop>;
  /** Was in meiner Hand liegt, auch ohne ein Ziel, damit ein Fehlwurf seinen Grund bekommt (`miss`) */
  quellen: Map<string, DragKey>;
  gesten: Map<string, Geste>;
}

/** Übergang zur neuen Szene (v1.md, Kino): höchstens 12000 ms, Schritte nach `beiMs`, keiner endet nach dem Kino */
export interface Kino {
  dauerMs: number;
  schritte: ({ art: string; beiMs: number; dauerMs?: number } & J)[];
}

/** Was die App über v1 hinaus zeigen kann (`kann` in `tisch an`) */
export const KANN = new Set<unknown>();

/** Ein Spiel der Tischsprache */
export interface TischGame {
  build(v: View): Built;
  /**
   * Kino von der Ansicht der letzten Szene zu dieser, `fresh` sind die Logeinträge dazwischen. Nur wo Reihenfolge,
   * Zeitlupe oder ein Effekt zählt. Nie nach Laden, neuem Tisch oder `tisch an`. Die Enthüllung am Partieende gehört
   * nicht hierher, die hängt ./index.ts für jedes Spiel an
   */
  kino?(prev: View, v: View, fresh: readonly LogEntry[]): Kino | undefined;
  /** Kino zu einer Meldung (`emit`), für Schritte mitten in einem Ablauf, die keine neue Ansicht bringen */
  moment?(c: CueEvent, m: Msg): Kino | undefined;
  /** Gültiger Abwurf, schon geprüft mit dropOf: über die send() des Spiels schicken */
  commit(v: View, a: Action, seen?: View): void;
  /** Q15: Ziel zu einer Kennung der Szene, auch wenn die gezogene Karte dort nicht hindarf. Nur für den Grund */
  ort?(v: View, nach: string): DropKey | undefined;
  /** Q27: Ein Knopf wird gehalten (`an`) oder losgelassen, nur für den Klang dazu */
  halten?(v: View, id: string, an: boolean): void;
  /** Klingelstreich: Zeitpunkte aus der App (`gesehen`, `gelesen`, `klingeln`, `still`), ungeprüft */
  zeit?(v: View, x: TischCmd): void;
  /** Tipp daneben: Auswahl loslassen. true, wenn es eine gab, dann zeichnet ./index.ts neu */
  away(): boolean;
}

export const newBuilt = (): Built => ({
  szene: {},
  hits: new Map(),
  drops: new Map(),
  quellen: new Map(),
  gesten: new Map(),
});

export const dropKey = (von: string, nach: string): string => `${von}\u0000${nach}`;

/** W127: Eintrag in `hits` für ein Feld mit `halten` */
export const holdKey = (id: string): string => dropKey(id, 'halten');

/**
 * HTML aus eigenem Code (Status, Blatt) als Klartext: Auszeichnung weg, Entities zurück, nur die aus `esc` und nbsp. Namen
 * kommen nicht überall maskiert herein, einer wie „&#9999999;“ ließe sonst die ganze Szene scheitern
 */
export function plain(h: string): string {
  return h
    .replace(/<[^>]*>/g, '')
    .replace(/&(#39|amp|lt|gt|quot|nbsp);/gi, (_, e: string) => {
      const k = e.toLowerCase();
      if (k === 'amp') return '&';
      if (k === 'lt') return '<';
      if (k === 'gt') return '>';
      if (k === 'quot') return '"';
      if (k === 'nbsp') return ' ';
      return "'";
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** Eigene Beschriftungen ohne Zeichen („gepasst ✓“, „⚔️ Revanche“): Symbole kommen in der Szene getrennt vom Text */
export const own = (s: string): string =>
  plain(s)
    .replace(/[\u{1F000}-\u{1FAFF}☀-➿]|️|‍/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Grund als Klartext */
export const why = (v: View, r: Reject | null | undefined): string | undefined =>
  r ? rejectText(r, ctxOfView(v)) : undefined;

const TAG_ART: Readonly<Record<TagKind, string>> = {
  plain: 'schlicht',
  turn: 'dran',
  done: 'fertig',
  role: 'rolle',
  take: 'nimmt',
  knock: 'klopft',
  call: 'ruft',
  king: 'koenig',
  loser: 'verlierer',
  four: 'rein',
  bet: 'tipp',
};
/** Zeichen des Web (Emoji, sign) als Symbolname der Tischsprache */
const SYMBOL: Readonly<Record<string, string>> = {
  '👑': 'krone',
  '💩': 'haufen',
  '🤡': 'clown',
  '🏆': 'pokal',
  '🤝': 'handschlag',
  '👋': 'winken',
  '🏅': 'medaille',
  // Große Meldungen (Wahl des Users 27.12.2026)
  '🥇': 'gold',
  '✅': 'fertig',
  '🏁': 'flagge',
  '⚔️': 'schwerter',
  '🛡️': 'schild',
  '💤': 'schlaf',
  '💔': 'herzbruch',
  '🛟': 'boje',
  '🫧': 'blasen',
  '💥': 'knall',
  '💣': 'bombe',
  '🔥': 'flamme',
  '📣': 'megafon',
  '🎲': 'becher',
  '🃏': 'karten',
  '✊': 'klopfen',
  '⏰': 'warten',
  '⭐': 'stern',
  '🎯': 'treffer',
  '🙈': 'niete',
  '🎩': 'zylinder',
  '🫏': 'esel',
  '🐹': 'hamster',
  '🍪': 'kruemel',
  '🚪': 'fussmatte',
  '🛋️': 'sofa',
  // Bunt, Platzhalter bis zur Wahl des Users
  '🔦': 'schlusslicht',
  // Mau-Mau: vergessen und losgeworden
  '🙀': 'karten',
  '🐱': 'fertig',
  // Fähigkeiten in Spicker (Q22)
  '👁️': 'auge',
  '🔍': 'lupe',
  '🔀': 'tausch',
};
/** Was eine App ohne `knall` in `kann` hier zeigt (bis 0.21), sie ließe das neue Zeichen weg */
const ALT: Readonly<Record<string, string>> = { '🥇': 'medaille', '💥': 'bombe' };
export const symOf = (ch: string | undefined): string | undefined =>
  ch && Object.hasOwn(SYMBOL, ch) ? (!KANN.has('knall') && ALT[ch]) || SYMBOL[ch] : undefined;
const TONE: Readonly<Record<StatusTone, string>> = {
  calm: 'ruhig',
  turn: 'dran',
  alert: 'alarm',
  knock: 'klopfen',
  over: 'ende',
};
export const STATE: Readonly<Record<string, string>> = {
  turn: 'dran',
  think: 'denkt',
  done: 'fertig',
  out: 'raus',
  offline: 'offline',
  target: 'ziel',
  win: 'vorn',
  lose: 'getroffen',
  called: 'gerufen',
};
const INTENT: Readonly<Record<BarButton['intent'], string>> = {
  go: 'los',
  alt: 'neben',
  take: 'nehmen',
  call: 'ruf',
  toggle: 'schalter',
};

/** Bild ohne Decknummer: `HA:2` aus dem zweiten Deck sieht aus wie `HA`. Die Kennung behält den vollen Code */
export const faceOf = (c: Card): string => suitOf(c) + rankOf(c);

/** Eine Karte als Teil, `more` für alles, was nur dieses Spiel braucht (tap, wahl, blass, ziehen, marke, uhr) */
export const card = (id: string, c: Card, trump: boolean, more: J = {}): J => ({
  id,
  art: 'karte',
  bild: faceOf(c),
  sag: cardName(c),
  ...(trump ? { trumpf: true } : {}),
  ...more,
});

/** Uhr ab jetzt, Swift zählt selbst weiter (v1.md, Uhr) */
function clockOf(v: View, ids: readonly string[]): J | undefined {
  const c = v.clock;
  if (!c || !c.ids.length) return undefined;
  const voll = Math.max(0, Math.min(600000, Math.round(c.total)));
  const end = c.at ? c.at : Date.now() + c.left;
  const rest = Math.max(0, Math.min(voll, Math.round(end - Date.now())));
  const in_ = c.ids.filter((id) => ids.includes(id));
  return in_.length ? { ids: in_, restMs: rest, vollMs: voll } : undefined;
}

/** Was nur dieses Spiel über einen Platz weiß */
export interface SeatBits {
  zonen: J[];
  /** Satz für den Vorleser, HTML erlaubt */
  sag: string;
  /** Zeichen des letzten Verlierers (Symbolname), ohne gibt es keins */
  lose?: string;
  wert?: J | false;
  /** Wie oft schon Verlierer (loserCount) als Satz, ohne gibt es keinen Zähler */
  wieOft?: (n: number) => string;
  /** Zustände, die das Modell der Spec nicht kennt */
  st?: readonly string[];
  kurz?: string | false;
  hinweis?: string | false;
  /** Der Platz selbst ist Ziel einer Fähigkeit */
  tap?: J;
  /** Eine Show deckt das Partieende noch auf: keine Krone und kein `vorn`, auch wenn App.zerHide schon leer ist */
  late?: boolean;
}

/** Ein Platz, `m` das Modell der Spec, null ohne (der eigene Platz oder wer nicht mitspielt) */
export function seatOf(v: View, p: Player, m: SeatModel | null, x: SeatBits): J {
  const mine = p.id === App.me;
  const meIn = !!pById(v, App.me);
  const hide = App.zerHide === p.id;
  const rg = reignOf(v);
  const zeichen =
    // Am Partieende trägt das Etikett dasselbe Zeichen, dann kein zweites (wie reignHTML). Der Stand davor (Schocken
    // beim Lüften) behält seins, sonst stünde vor dem ersten Becher fest, wer verliert
    x.late || lateOut(v, p.id) || (v.phase === 'over' && (hide || labeled(v, p.id)))
      ? []
      : [rg?.win === p.id && 'krone', rg?.lose === p.id && x.lose].filter(Boolean);
  const st = new Set((m?.st ?? []).map((s) => STATE[s]).filter(Boolean));
  // Am Ende spielt niemand mehr: Mit der Enthüllung ist der Sieger vorn und wer fertig ist nicht mehr blass
  if (v.phase === 'over') {
    st.delete('vorn');
    if (!App.zerHide && !x.late) {
      if (v.winner === p.id) st.add('vorn');
      if (st.has('fertig')) st.delete('raus');
    }
  }
  const tag = m?.tag;
  // Im Web steht 🔮 vor der Zahl der Tipps, ohne das Zeichen bliebe nur die Zahl
  const tips = tag?.kind === 'bet' ? TISCH.tips(Number(own(tag.text))) : '';
  // Das neue Mal zählt erst nach der Enthüllung (dkcHTML), ein ganz fehlender Zähler verriete den Verlierer. Der ist
  // nicht immer die Person, auf die alle warten (heroOf)
  const neu = v.phase === 'over' ? !!App.zerHide && labeled(v, p.id) : hide;
  const mal = x.wieOft ? loserCount(v.game, p) - (neu ? 1 : 0) : 0;
  if (tag?.think) st.add('denkt');
  if (p.away && !p.bot) st.add('weg');
  for (const s of x.st ?? []) st.add(s);
  const c = p.cosm;
  const kosmetik = {
    // Vinyl dunkel gibt es seit 2.26.6 nur noch als Alias von Vinyl (folgt dem Thema des Betrachters)
    ...(c?.karten ? { karten: `karten.${c.karten === 'vinyl-dark' ? 'vinyl' : c.karten}` } : {}),
    ...(c?.wuerfel && (v.game === 'pasch' || v.game === 'schocken') ? { wuerfel: `wuerfel.${c.wuerfel}` } : {}),
  };
  return {
    id: p.id,
    name: p.name,
    ...(mine ? { ich: true } : {}),
    ...(p.bot ? { ki: true } : {}),
    // W86: zum Melden und Blockieren wie im Bogen am Web-Tisch (others in src/open/report.ts). Wer ging, behält dh
    ...(mine ? {} : { dev: p.bot && !p.left ? '' : (p.dh ?? '') }),
    ...(c?.avatar ? { figur: `avatar.${c.avatar}` } : {}),
    ...(c?.badge ? { abzeichen: true } : {}),
    ...(Object.keys(kosmetik).length ? { kosmetik } : {}),
    ...(zeichen.length ? { zeichen } : {}),
    ...(x.wert ? { wert: x.wert } : {}),
    ...(mal > 0 && x.wieOft ? { marken: [{ symbol: x.lose, zahl: mal, text: own(x.wieOft(mal)) }] } : {}),
    ...(tag
      ? {
          etikett: {
            text: tips || own(tag.text) || own(tag.title ?? ''),
            art: TAG_ART[tag.kind],
            ...(tag.think ? { denkt: true } : {}),
            ...(symOf(tag.sign) ? { symbol: symOf(tag.sign) } : {}),
          },
        }
      : {}),
    zustaende: [...st],
    wurfziel: meIn && !mine,
    ...(!meIn || mine ? { wurfgrund: mine ? TISCH.aimSelf : TISCH.aimNoSeat } : {}),
    zonen: x.zonen,
    ...(x.kurz ? { kurz: x.kurz } : {}),
    ...(x.hinweis ? { hinweis: x.hinweis } : {}),
    ...(x.tap ? { tap: x.tap } : {}),
    sag: own(tag && tips ? x.sag.replace(tag.text, tips) : x.sag) || p.name,
  };
}

/** Alle Plätze in Sitzreihenfolge, der eigene zuerst */
export function seatsOf(v: View): Player[] {
  const me = pById(v, App.me);
  return me ? [me, ...seatOrder(v)] : v.players;
}

/** Zug ohne weitere Angaben als Tipp (ready, force, rematch, tolobby) */
export const actHit =
  (type: Action['type']): Hit =>
  (_v, t) => {
    t.mine(type);
    doAct({ type } as Action);
  };

/** Knopf mit Rückfrage: Swift zeigt die Auswahl, der Zug geht erst mit der bestätigten Option */
const ask = (titel: string, ja: string): J => ({ auswahl: { titel, optionen: [{ id: 'ja', text: ja }] } });
const askHit =
  (type: Action['type']): Hit =>
  (v, t) => {
    if (t.wahl === 'ja') actHit(type)(v, t);
  };

/**
 * Knöpfe außer der Reihe aus `Status.quick` (barHTML setzt sie im Web hinter die festen): „Für X spielen“ und, wenn nur
 * noch KIs spielen, Vorspulen, Neue Partie und Zur Lobby. Knöpfe, die hier niemand kennt (4er, Bombe), baut das Spiel.
 */
function quickOf(v: View, b: Built, quick: string): J[] {
  const known: Readonly<Record<string, { hit: Hit; more?: J }>> = {
    skip: { hit: actHit('skip'), more: { kurz: v.rules.turnSecs ? RESULT.forceShort : TISCH.goOn } },
    ffwd: { hit: () => fastForward() },
    restart: { hit: askHit('restart'), more: ask(abortQuestion(v), UI_TEXT.ask.restartOk) },
    lobbynow: { hit: askHit('tolobby'), more: ask(abortQuestion(v), UI_TEXT.ask.toLobbyOk) },
  };
  return [...quick.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].flatMap(([, attrs, label]) => {
    const id = /\bdata-act="([a-z]+)"/.exec(attrs)?.[1] ?? '';
    if (!Object.hasOwn(known, id)) return [];
    const { hit, more } = known[id];
    const ok = !attrs.includes('aria-disabled="true"');
    const grund = plain(/\baria-description="([^"]*)"/.exec(attrs)?.[1] ?? '');
    b.hits.set(id, hit);
    return [
      {
        id,
        text: own(label),
        art: id === 'ffwd' ? 'los' : 'neben',
        ok,
        ...(ok || !grund ? {} : { grund }),
        ausserReihe: true,
        ...more,
      },
    ];
  });
}

/** Was neben den Knöpfen in `quick` steht („Die KIs spielen es aus“, wer noch tippen kann), als Zeile am eigenen Platz */
function quickNote(quick = ''): J | undefined {
  const text = own(quick.replace(/<button\b.*?<\/button>/gs, ''));
  return text ? { text } : undefined;
}

/** Der Tisch wartet auf jemanden, der offline ist */
function offNote(v: View, st: Status): J | undefined {
  const p = pById(v, st.off);
  return p ? { text: offlineWait(p.name, v.rules.turnSecs) } : undefined;
}

/** Q10: Ich bin als Nächstes dran. Zu zweit ist das immer so, dann sagt es nichts */
function soonNote(v: View): J | undefined {
  const da = v.players.filter((p) => !p.out && !v.sh?.finished.includes(p.id));
  return da.length > 2 && nextIsMe(v) ? { text: STATUS.soon } : undefined;
}

/** Shithead und Durak: Ich bin fertig und kann noch tippen, wer verliert */
function doneNote(v: View, st: Status): J | undefined {
  if (st.main !== STATUS.done) return undefined;
  const place = num(pById(v, App.me)?.place);
  return { text: shCanBet(v, App.me) ? TISCH.doneBet(place, LOSER_NAME[v.game]) : TISCH.done(place) };
}

/** „Tippen, wer Durak wird“ für alle, die fertig sind (betActionHTML). Der Gastgeber prüft, ob die Person noch spielt */
function betOf(v: View, b: Built): J[] {
  if (!shCanBet(v, App.me)) return [];
  b.hits.set('betopen', (_v, t) => {
    if (!t.wahl) return;
    t.mine('shbet');
    doAct({ type: 'shbet', on: t.wahl });
  });
  const cands = new Set(shBetCandidates(v).map((p) => p.id));
  const optionen = seatOrder(v)
    .filter((p) => cands.has(p.id))
    .map((p) => ({
      id: p.id,
      text: p.name,
      zusatz: BET_UI.cards(cardsLeft(v, p.id)),
      tipps: shBetsOn(v, p.id).length,
    }));
  // Q17: Was ein Treffer jetzt bringt, wie im Fenster am Web-Tisch
  const q = shBetQuote(v);
  const unter = `${BET_UI.quote(q)} ${q > 1 ? BET_UI.more : BET_UI.moreLast}`;
  const auswahl = { titel: plain(BET_UI.head(LOSER_NAME[v.game])), unter, optionen };
  return [
    { id: 'betopen', text: own(BET_UI.btn(LOSER_NAME[v.game])), art: 'los', ok: true, ausserReihe: true, auswahl },
  ];
}

/** Mein abgegebener Tipp als Zeile am eigenen Platz */
function betNote(v: View): J | undefined {
  const mine = betPart(v)?.bets?.[App.me];
  if (v.phase !== 'play' || !mine || typeof mine.on !== 'string') return undefined;
  return { text: own(BET_UI.note(esc(nameOf(v, mine.on)), num(mine.q), mine.q === 1)) };
}

/** Dreimal Zeit um: Die KI spielt für mich, bis ich mich melde (meHTML in src/ui/table/me.ts) */
const amAway = (v: View): boolean => {
  const p = pById(v, App.me);
  return !!p?.away && !p.bot;
};

/** Beschriftung mit zwei Fassungen (twoLabel): die lange als Text, die kurze für schmale Knöpfe, dazu der Vorlesename */
function labelOf(k: BarButton): J {
  const [, long, short] = /class="blong">(.*?)<\/span><span class="bshort">(.*?)<\/span>/s.exec(k.label) ?? [];
  return {
    text: own(long ?? k.label),
    ...(short ? { kurz: own(short) } : {}),
    ...(k.aria ? { sag: own(k.aria) } : {}),
  };
}

/**
 * Leiste des eigenen Platzes: Knöpfe aus dem Modell, Gründe als Klartext, dahinter das Tippen für Fertige und die
 * Knöpfe außer der Reihe aus `quick` (`Status.quick`). `press` liefert den Tipp zur Kennung (`act`), `more` weitere Felder je Knopf (an, symbol, zaehler,
 * unter, auswahl).
 */
export function barOf(
  v: View,
  b: Built,
  btns: readonly BarButton[],
  press: (act: string) => Hit,
  { quick = '', more }: { quick?: string; more?: (k: BarButton) => J } = {},
): J | undefined {
  // Wer weg ist, bekommt wie am Web-Tisch nur den Knopf zurück an den Tisch
  if (amAway(v)) {
    b.hits.set('here', actHit('here'));
    return { knoepfe: [{ id: 'here', text: TABLE.away.btn, art: 'los', ok: true, ausserReihe: true }] };
  }
  const knoepfe = [
    ...btns.map((k) => {
      b.hits.set(k.act, press(k.act));
      return {
        id: k.act,
        ...labelOf(k),
        art: INTENT[k.intent],
        ok: k.ok,
        ...(k.ok ? {} : { grund: why(v, k.why) }),
        ...(k.pulse ? { puls: true } : {}),
        ...more?.(k),
      };
    }),
    ...betOf(v, b),
    ...quickOf(v, b, quick),
  ];
  return knoepfe.length ? { knoepfe } : undefined;
}

/**
 * Blatt mit dem Zähler des Verlierers als Wort: Die Kurzform im Web ist sein Zeichen mit Zahl („💩 2“), als Text bliebe
 * davon nur die Zahl.
 */
export function countWords(
  v: View,
  s: Sheet | null,
  T: { count: (n: number) => string; countShort: (n: number) => string },
): Sheet | null {
  const short = (r: SheetRow): string | undefined => {
    const p = pById(v, r.id);
    const n = p ? loserCount(v.game, p) : 0;
    return n && r.short === T.countShort(n) ? T.count(n) : r.short;
  };
  return s && { ...s, rows: s.rows.map((r) => ({ ...r, short: short(r) })) };
}

/** `kurz` um Coins, wo jemand verliert: wie es ausging, beim Verlierer seine übrigen Karten */
export const endWord =
  (T: { first: string; firstShort: string; tie?: string; tieShort?: string }) =>
  (r: SheetRow): string => {
    const what = r.core.split(' · ')[0];
    if (r.cards?.length) return TABLE.cards(r.cards.length);
    return what === T.first ? T.firstShort : (what === T.tie && T.tieShort) || what;
  };

/** Zeichen im Ergebnis als Symbolnamen: im Kopf und vor dem Namen einer Zeile */
export interface SheetSigns {
  kopf?: string;
  zeile(r: SheetRow): string | undefined;
  /** `kurz` am Ende einer Partie um Coins: Daneben steht der Betrag, mehr als etwa acht Zeichen passen nicht */
  kurz?(r: SheetRow): string | undefined;
}

/**
 * Die App zeigt Meldungen nacheinander: eine große ganz, jede andere macht nach 0,9 s Platz, wenn die nächste wartet
 * (zeige und bleibt in App/Tisch/TischEreignisse.swift). `ab` dann ist Platz, `bis` dann ist die letzte weg, `blatt` dann
 * darf das Rundenblatt kommen
 */
const REIHE = { ab: 0, bis: 0, blatt: 0 };
export function reihe(m: Meldung): void {
  const an = Math.max(Date.now(), REIHE.ab);
  const ms = m.dauerMs ?? 1800;
  REIHE.ab = an + (m.stufe === 'gross' ? ms : Math.min(ms, m.art === 'timeout' ? 1800 : 900));
  REIHE.bis = an + ms;
  // Kommt sie erst nach der Zählshow, stand der Wecker fürs Blatt schon
  halteBlatt();
}
export const reiheLeer = (): void => void Object.assign(REIHE, { ab: 0, bis: 0, blatt: 0 });
/** Ein Tipp hat die Zählshow übersprungen (Spicker, Schnautz), das Blatt kommt sofort */
export const blattFrei = (): void => void (REIHE.blatt = 0);

/** Nur solange es ohnehin wartet, sonst nähme jede spätere Meldung („ist bereit“) es wieder weg. Höchstens 4 s mehr */
function halteBlatt(): void {
  const hold = App.holdUntil;
  if (hold > Date.now()) REIHE.blatt = Math.max(hold, Math.min(REIHE.bis + 150, hold + 4000));
}

/**
 * So lange wartet das Blatt nach der Runde noch auf die Meldungen (App.holdUntil, say.ts), wie am Web-Tisch in
 * holdOverlay. Danach schickt flush die Szene noch einmal. Gilt für jedes Spiel, das zwischen zwei Runden anhält.
 */
export function sheetWaitMs(v: View): number {
  if (v.phase !== 'end' || ffwdInLog(v.log)) return 0;
  halteBlatt();
  return Math.max(0, REIHE.blatt - Date.now());
}

/**
 * Ergebnisblatt aus dem Sheet der Spec, Knöpfe wie sheetBtns ohne „Tisch ansehen“ (den Tisch zeigt die App selbst).
 * Bis zur Enthüllung gibt es keins, beim Vorspulen wie am Web-Tisch keins zwischen den Runden (renderResult). Wer es
 * länger zurückhält (Zählshow), ruft es bis dahin nicht auf.
 */
export function sheetOf(v: View, b: Built, s: Sheet | null, sign: SheetSigns): J | undefined {
  if (!s || App.zerHide || (v.phase === 'end' && ffwdInLog(v.log)) || sheetWaitMs(v)) return undefined;
  const me = pById(v, App.me);
  const host = App.role === 'host';
  const knoepfe: J[] = [];
  const btn = (id: string, type: Action['type'], text: string, art: string, kurz?: string): void => {
    b.hits.set(id, actHit(type));
    knoepfe.push({ id, text: own(text), ...(kurz ? { kurz } : {}), art, ok: true });
  };
  // In der Spielshow wählt das Rad, dorthin führt schon „Weiter“
  if (host && v.phase === 'over' && !v.eve?.[3])
    btn('lobbynow', 'tolobby', RESULT.toLobby, 'neben', RESULT.toLobbyShort);
  if (me?.ready) {
    // W100: Um Coins wartet die Uhr
    if (host && !(v.rules.stake && v.phase === 'over') && v.players.some((p) => waitsFor(v, p)))
      btn('force', 'force', RESULT.force, 'neben', RESULT.forceShort);
  } else if (me) {
    if (canChallenge(v)) {
      btn('ready', 'ready', RESULT.newGame, 'neben', RESULT.again);
      btn('rematch', 'rematch', RESULT.rematch, 'los');
    } else btn('ready', 'ready', s.next === 'game' ? newGame(v) : RESULT.nextRound, 'los');
  }
  const wartet = sheetWaits(v).ids;
  const kurz = (r: SheetRow): string | undefined =>
    (v.phase === 'over' && v.rules.stake && (sign.kurz ? sign.kurz(r) : r.tiny)) || r.short;
  // Wer Revanche fordert und wie das Duell ausging, steht im Web an der Stelle des Spruchs (renderSheet)
  const duel = own(rematchLine(v));
  const spruch = duel ? { text: duel, gut: false } : s.taunt?.text && { text: s.taunt.text, gut: s.taunt.good };
  return {
    titel: plain(s.title),
    ...(sign.kopf ? { symbol: sign.kopf } : {}),
    ...(plain(s.lead) ? { text: plain(s.lead) } : {}),
    ...(s.key ? { schluessel: s.key } : {}),
    ...(s.keyNote && plain(s.keyNote) ? { urteil: plain(s.keyNote) } : {}),
    ...(spruch ? { spruch } : {}),
    ...(own(s.bets) ? { tipps: own(s.bets) } : {}),
    zeilen: s.rows.map((r) => {
      const symbol = sign.zeile(r);
      return {
        platz: r.id,
        ...(r.place != null ? { rang: r.place } : {}),
        name: plain(r.name),
        ...(symbol ? { symbol } : {}),
        kern: plain(r.core),
        ...(kurz(r) ? { kurz: plain(kurz(r)!) } : {}),
        ...(r.val ? { wert: plain(r.val) } : {}),
        ...(r.cards?.length ? { karten: r.cards.map(faceOf) } : {}),
        ...(r.tone ? { ton: r.tone === 'win' ? 'gut' : r.tone === 'lose' ? 'schlecht' : 'schwimmt' } : {}),
      };
    }),
    weiter: s.next === 'game' ? 'partie' : 'runde',
    leiste: { knoepfe },
    ...(wartet.length ? { wartet } : {}),
  };
}

/** Was nur dieses Spiel über die ganze Szene weiß */
export interface SceneBits {
  mitte: J;
  richtung?: J | false;
  leiste?: J;
  /**
   * Was am eigenen Platz gerade besonders ist (W128, die App zeigt es immer, `status` nur am Anfang). Ohne steht dort
   * der abgegebene Tipp, dass nur noch KIs spielen oder dass ich fertig bin
   */
  hinweis?: J;
  ergebnis?: J;
  /** false: Uhr weglassen, etwa solange ein Ablauf noch den alten Stand zeigt */
  uhr?: false;
}

/** Die ganze Szene ohne `seq`, die setzt der Absender */
export function sceneOf(v: View, spec: NewTable, plaetze: J[], x: SceneBits): J {
  const ids = plaetze.map((p) => p.id as string);
  const actor = spec.actor(v);
  const st = spec.status(v);
  const uhr = x.uhr === false ? undefined : clockOf(v, ids);
  const hinweis = amAway(v)
    ? { text: TABLE.away.me }
    : (offNote(v, st) ?? x.hinweis ?? betNote(v) ?? quickNote(st.quick) ?? doneNote(v, st) ?? soonNote(v));
  return {
    v: 1,
    seq: 0,
    spiel: v.game satisfies GameKind,
    ich: App.me,
    plaetze,
    ...(actor && ids.includes(actor) ? { fokus: actor } : {}),
    ...(x.richtung ? { richtung: x.richtung } : {}),
    mitte: x.mitte,
    ...(x.leiste ? { leiste: x.leiste } : {}),
    ...(hinweis ? { hinweis } : {}),
    status: { text: plain(st.main), ...(plain(st.sub) ? { unter: plain(st.sub) } : {}), ton: TONE[st.tone] },
    ...(uhr ? { uhr } : {}),
    ...(v.phase === 'end' && nextMs() ? { weiterMs: Math.round(nextMs()) } : {}),
    ...(x.ergebnis ? { ergebnis: x.ergebnis } : {}),
  };
}
