/*
 * Gemeinsames Ergebnisblatt aller Spiele (`renderSheet`) mit Knöpfen, Wartetext und Tippzeile, dazu „Tisch ansehen“
 * und die Leiste, wenn nur noch KIs spielen.
 */
import { betPart, hasBets, shCanBet } from '../../game/bets';
import { onlyBotsPlaying, reignOf, unreachable } from '../../game/games';
import { freeGame } from '../../game/seats';
import type { Card, Player, ShBetResult, View } from '../../game/types';
import { ffwdInLog } from '../../net/pace';
import { App } from '../app';
import { cardHTML } from '../cards';
import { seatDeckAttrs } from '../look';
import { holdFocus, restoreFocus } from '../a11y/focus';
import { $, $opt, esc, isMobile, num } from '../dom';
import { holdOverlay } from '../feedback';
import { aimAttrs } from './marks';
import { premHTML } from '../table/seat';
import { AUTO_NEXT_MS } from '../../game/constants';
import { nextIn, WAIT_GO, WAIT_MARK, waitFor, waitForms } from '../../content/texts/status';
import { nameOf } from '../helpers';
import { callSecs, nextSecs } from '../nextround';
import { closePick } from '../toss';
import { canChallenge, rematchLine, rematchMark } from './rematch';
import { ZER_TEXT } from '../../content/texts/ceremony';
import { BETS, listAnd, RESULT } from '../../content/texts/ui-docs';
import { UI_TEXT } from '../../content/texts/ui-sheets';
import { renderEmotes } from './emotes';
import { sign } from '../sign';

/** W100: Meine Frist am Knopf, solange die Uhr um Coins gegen mich läuft */
function callLeft(v: View): string {
  const secs = v.call?.wait.includes(App.me) ? callSecs() : 0;
  return secs ? ` (<b class="callcd">${secs}</b> s)` : '';
}

/** Nach der Partie kommt die nächste, in der Spielshow erst die Siegertreppe */
export const newGame = (v: View): string => (v.eve?.[3] ? RESULT.goOn : RESULT.newGame);

/**
 * „Tisch ansehen“ am Ende einer Runde: unten eine Leiste mit Ergebnis, nächster Runde und für den Host am Ende
 * der Partie „Zur Lobby“. Das Reaktionsfenster am Tisch ist dann weg, reagieren geht in der Übersicht.
 */
export function peekHTML(v: View, me: Player | null): string {
  const next = v.phase === 'over' ? newGame(v) : RESULT.nextRound;
  return (
    '<div class="peek">' +
    `<button class="btn ghost" data-act="unpeek"><span class="blong">${RESULT.showResult}</span><span class="bshort">${RESULT.showResultShort}</span></button>` +
    (App.role === 'host' && v.phase === 'over' && !v.eve?.[3]
      ? `<button class="btn ghost" data-act="lobbynow"><span class="blong">${RESULT.toLobby}</span><span class="bshort">${RESULT.toLobbyShort}</span></button>`
      : '') +
    (me && !me.ready
      ? `<button class="btn primary" data-act="ready"><span>${next}${callLeft(v)}</span></button>`
      : '') +
    '</div>'
  );
}

/** Läuft gerade eine Partie, die ein Abbruch ohne Ergebnis beenden würde? */
export const running = (v: View): boolean => v.phase !== 'lobby' && v.phase !== 'over';

/**
 * Q36: Wie viele in dieser Partie gesetzt haben, auch wer seitdem ging, und 0, wenn niemand mehr dagegen spielt. Bei 2
 * gewinnt nach einem Abbruch die andere Person, sonst bekommt den Einsatz zurück, wer noch mitspielt. Fremde kommen
 * mitten in einer Partie um Coins an keinen Platz. Wer ohne Einsatz ging, hat kein `left` mehr (unpaidSeat)
 */
export function stakersOf(v: View): number {
  const paid = v.players.filter((p) => (!p.bot || (p.gone && p.left)) && !p.late);
  return paid.some((p) => !p.gone && p.id !== v.me) ? paid.length : 0;
}

/** Rückfrage vor „Neue Partie“ oder „Zur Lobby“ mitten in der Partie. Tipps erwähnt sie nur, wenn welche liegen, mit Einsatz den Verlust */
export function abortQuestion(v: View): string {
  const A = UI_TEXT.ask;
  const bets = hasBets(v.game) && Object.keys(betPart(v)?.bets ?? {}).length > 0 ? ` ${A.bets}` : '';
  // Mit Einsatz verliert ihn, wer abbricht (Q36), vor dem Geben bekommen alle zurück (W124)
  if (v.rules.stake && !freeGame(v))
    return v.phase === 'pot' ? A.stakeBack : `${stakersOf(v) === 2 ? A.stakeTwo : A.stake}${bets}`;
  switch (v.game) {
    case 'shithead':
      return `${A.noShithead}${bets}`;
    case 'durak':
      return `${A.noDurak}${bets}`;
    case 'schnautz':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
    case 'pasch':
      return A.noWinner;
    case 'cabo':
      return A.noKing;
    default:
      return unreachable(v.game);
  }
}

/** Statt des Knopfs, sobald vorgespult wird */
export const FFWD_ON_HTML = `<span class="botsonly">${RESULT.ffwdOn}</span>`;

/**
 * Ich bin raus oder fertig und nur noch KIs spielen: Der Gastgeber spult vor oder beendet die Partie, Gäste sehen
 * einen Hinweis. Ob schon vorgespult wird, steht im Verlauf (`ffwd` seit Partiebeginn und seit der letzten Übernahme).
 */
export function botsOnlyHTML(v: View, small = false): string {
  if (!onlyBotsPlaying(v)) return '';
  const fast = ffwdInLog(v.log);
  if (App.role !== 'host') return `<span class="botsonly">${RESULT.botsOnly(fast)}</span>`;
  const sz = small ? ' small' : '';
  // Wer fertig ist und noch tippen kann, soll es vor dem Vorspulen wissen. Gesperrt wird nicht, sonst hält ein
  // Gast, der nicht mehr hinschaut, den ganzen Tisch auf
  const bettors = v.players.filter((p) => !p.bot && p.online && shCanBet(v, p.id));
  const meBets = bettors.some((p) => p.id === App.me);
  const names = [...(meBets ? [RESULT.me] : []), ...bettors.filter((p) => p.id !== App.me).map((p) => esc(p.name))];
  const hint = names.length
    ? `<span class="botsonly" style="flex-basis:100%;text-align:center">${RESULT.canBet(names, meBets)}</span>`
    : '';
  return (
    hint +
    (fast ? FFWD_ON_HTML : `<button class="btn primary${sz}" data-act="ffwd">${RESULT.ffwd}</button>`) +
    // In der Spielshow brächen beide das laufende Spiel ab, dabei will man nur weiter
    (v.eve?.[3]
      ? ''
      : `<button class="btn ghost${sz}" data-act="restart">${RESULT.newGame}</button>` +
        `<button class="btn ghost${sz}" data-act="lobbynow">${RESULT.toLobby}</button>`)
  );
}

/**
 * Eine Zeile im Blatt: Wer hat richtig getippt? Für Shithead und Durak. Höchstens ein Name, sonst nur die Zahl, sonst
 * wird die Zeile mit langen Namen drei Zeilen hoch und das Blatt scrollt am Handy. Alle Namen stehen im Tooltip.
 */
export function betResultHTML(v: View, raw: ShBetResult[] | undefined, loser: string | null, what: string): string {
  const bets = Array.isArray(raw) ? raw : [];
  if (!bets.length) return '';
  if (!loser) return `<p class="betres">🔮 ${BETS.none(what)}</p>`;
  const r = { bets, names: v.result && 'names' in v.result ? v.result.names : {} };
  const mine = bets.find((b) => b.p === App.me);
  const others = bets.filter((b) => b.ok && b.p !== App.me);
  const names = r.names ?? {};
  const list = others.map((b) => `${nameOf(v, b.p, names[b.p])} (+${num(b.q)})`);
  const n = list.length;
  let text: string;
  if (mine?.ok) text = BETS.mineOk(num(mine.q), n);
  else if (mine) text = BETS.mineMiss(n);
  else if (n === 1) text = BETS.one(esc(list[0]));
  else if (n > 1) text = BETS.many(n);
  else text = BETS.nobody;
  const tip = n > 1 || (mine && n) ? ` title="${esc(listAnd(list))}"` : '';
  return `<p class="betres"${tip}>🔮 ${text}</p>`;
}

/**
 * Kopf am Partieende, wo es ums Gewinnen geht (User, 28.12.2026): groß, wer gewinnt, klein der Letzte mit seinem Titel.
 * `last` ist leer, wenn hinten mehrere gleichauf liegen
 */
export const winHead = (v: View, win: string | null, last: string): Pick<Sheet, 'icon' | 'title' | 'lead' | 'key'> => ({
  icon: sign(win ? '👑' : '🤝'),
  title: win ? ZER_TEXT.won(win === App.me ? '' : esc(nameOf(v, win))) : RESULT.tieTop,
  lead: last || (win ? '' : RESULT.crownStays),
  key: win,
});

/** Eine Zeile im Ergebnisblatt. */
export interface SheetRow {
  /** Platz-ID: data-pid, Wurfziel, Wurfmarken */
  id: string;
  /** null, wenn es keinen Platz gibt (Schnautz-Rundenende) */
  place: number | null;
  /** HTML, maskiert, „Du“ für mich */
  name: string;
  /** Zeichen vor dem Namen (💩 🤡 👑 📣) */
  hat?: string;
  /** Kernzahl oder Folge, HTML */
  core: string;
  /**
   * Kürzere Kernzahl, HTML, darf leer sein, wenn das Zeichen vor dem Namen es schon sagt. Passt ein Name neben
   * `core` nicht ganz, nimmt das Blatt in allen Zeilen die Kurzform (fitRows). Nicht für die Schlüsselzeile, deren
   * Kernzahl steht ohnehin unter dem Namen.
   */
  short?: string;
  /** Noch kürzer, nur fürs Web-Blatt auf den schmalsten Handys. Die App bekommt `short` */
  tiny?: string;
  /** Rechte Spalte, Handwert oder Gesamtpunkte */
  val?: string;
  /** Minikarten, gekappt auf 8 plus „+n“ */
  cards?: readonly Card[];
  tone?: 'win' | 'lose' | 'swim';
}

/** Ergebnisblatt als Daten. Jedes Spiel baut nur sein Blatt, `renderResult` zeichnet es. */
export interface Sheet {
  icon: string;
  /** HTML, enthält das Wort für die E2E-Prüfung (Shithead, Durak, Cabo-König, Unentschieden) */
  title: string;
  /** HTML, darf leer sein */
  lead: string;
  /** ID der Schlüsselzeile (Verlierer, König, Sieger), sie steht direkt unter dem Kopf */
  key: string | null;
  /** Urteil zur Schlüsselzeile, HTML */
  keyNote?: string;
  /** Spruch, rematchLine ersetzt ihn */
  taunt: { text: string; good: boolean } | null;
  /** Fertige Tippzeile aus betResultHTML, sonst leer */
  bets: string;
  /** Alle Zeilen in Platzreihenfolge, auch Schlüssel und ich, renderSheet ordnet um */
  rows: SheetRow[];
  /** Zusatz unter den Zeilen, etwa „Schon raus“-Chips */
  extra?: string;
  next: 'round' | 'game';
  cls?: string;
  /** Minikarten in jeder Zeile statt nur in der Schlüsselzeile (Schnautz am Rundenende an kleinen Tischen) */
  rowCards?: boolean;
}

const MAX_CARDS = 8;

/**
 * Auf wen das Blatt wartet: Menschen, die online und noch nicht bereit sind, nie ich selbst. Am Rundenende nur, wer
 * noch im Spiel ist. Gilt für „Nicht warten“, den Wartetext und ⏳ an den Zeilen.
 */
export function waitsFor(v: View, p: Player): boolean {
  return p.online && !p.ready && !p.bot && p.id !== App.me && (v.phase === 'over' || !p.out);
}

/**
 * Zeilen mit ⏳: alle, auf die das Blatt wartet. Zu sehen ist es erst, wenn ich selbst bereit bin (`shown`), dann
 * nennt die Knopfreihe oft nur noch die Zahl. Verborgen steht es trotzdem da, damit fitRows den Platz einplant und
 * das Blatt beim Bereitmelden nicht umspringt.
 */
export function sheetWaits(v: View): { ids: string[]; shown: boolean } {
  const me = v.players.find((p) => p.id === App.me);
  return { ids: v.players.filter((p) => waitsFor(v, p)).map((p) => p.id), shown: !!me?.ready };
}

/** 0: kein ⏳, 1: verborgen, 2: zu sehen */
type WaitMark = 0 | 1 | 2;

function sheetRowHTML(v: View, r: SheetRow, key: boolean, withCards = key, wait: WaitMark = 0): string {
  const p = v.players.find((x) => x.id === r.id);
  const mine = r.id === App.me;
  const cls = ['row', 'rr', r.tone, key && 'key', mine && 'mine'].filter(Boolean).join(' ');
  const cards = r.cards ?? [];
  const mini =
    withCards && cards.length
      ? `<span class="rcards mini"${mine ? '' : seatDeckAttrs(p?.cosm?.karten)}>${cards
          .slice(0, MAX_CARDS)
          .map((c) => cardHTML(c))
          .join('')}${cards.length > MAX_CARDS ? `<span class="more">+${cards.length - MAX_CARDS}</span>` : ''}</span>`
      : '';
  // ⏳ steht wie die Zeichen vor dem Namen, fitRows rechnet es immer mit ein
  const mark = wait
    ? `<span class="hat rwait" title="${WAIT_MARK}" aria-label="${WAIT_MARK}"${wait === 1 ? ' hidden' : ''}>⏳</span>`
    : '';
  // Lang, kurz und bei manchen ganz kurz, fitRows zeigt eine davon. Die Schlüsselzeile bricht um und braucht keine Kurzform
  const core =
    !key && r.short != null && (r.short !== r.core || r.tiny)
      ? `<span class="cf">${r.core}</span><span class="cf" hidden>${r.short}</span>${r.tiny ? `<span class="cf" hidden>${r.tiny}</span>` : ''}`
      : r.core;
  return (
    `<div class="${cls}" data-pid="${esc(r.id)}"${aimAttrs(p, true)}>` +
    `<span class="rpl">${r.place != null ? `${num(r.place)}.` : ''}</span>` +
    `<span class="rnm">${r.hat ? `<span class="hat">${r.hat}</span>` : ''}${mark}<b>${r.name}</b>${premHTML(p)}${rematchMark(v, r.id)}</span>` +
    `<span class="rcore">${core}</span>` +
    (r.val != null ? `<span class="rval">${r.val}</span>` : '') +
    mini +
    '</div>'
  );
}

/** Fordern heißt: Duell gegen den Sieger, die nächste Partie entscheidet. Der Name sagt, gegen wen es geht. */
function rematchBtn(v: View): string {
  const w = v.players.find((p) => p.id === reignOf(v)?.win);
  const vs = w ? esc(nameOf(v, w.id)) : '';
  return `<button class="btn primary rv" data-act="rematch" title="${RESULT.rematchTip(vs)}"><span class="blong">${RESULT.rematchVs(vs)}</span><span class="bshort">${RESULT.rematch}</span></button>`;
}

/** Knöpfe des Blatts, in allen Spielen gleich: Zur Lobby, Tisch ansehen, Neue Partie oder Nächste Runde, Revanche. */
function sheetBtns(v: View, me: Player | null, s: Sheet): string {
  const ready = !!me?.ready;
  const host = App.role === 'host';
  const secs = v.phase === 'end' ? nextSecs() : 0;
  const next = s.next === 'game' ? newGame(v) : RESULT.nextRound;
  const left = secs ? ` (<b class="nextcd">${secs}</b> s)` : callLeft(v);
  const label = next + left;
  let h = '';
  // Mit Frist und Revanche reicht die Reihe bei 360 px nicht für vier Knöpfe. „Zur Lobby“ steht auch im Menü ⋯
  // In der Spielshow wählt das Rad, dorthin führt schon „Weiter“
  if (host && v.phase === 'over' && !v.eve?.[3] && !(callLeft(v) && canChallenge(v)))
    h += `<button class="btn ghost" data-act="lobbynow"><span class="blong">${RESULT.toLobby}</span><span class="bshort">${RESULT.toLobbyShort}</span></button>`;
  h += `<button class="btn ghost" data-act="peek"><span class="blong">${RESULT.peek}</span><span class="bshort">${RESULT.peekShort}</span></button>`;
  if (!me) return h;
  if (ready) {
    // W100: Um Coins wartet die Uhr, „Nicht warten“ gibt es dort nicht
    if (host && !(v.rules.stake && v.phase === 'over') && v.players.some((p) => waitsFor(v, p)))
      h += `<button class="btn ghost" data-act="force"><span class="blong">${RESULT.force}</span><span class="bshort">${RESULT.forceShort}</span></button>`;
    return h;
  }
  if (canChallenge(v))
    return (
      h +
      `<button class="btn ghost" data-act="ready"><span class="blong">${label}</span><span class="bshort">${RESULT.again}${left}</span></button>` +
      rematchBtn(v)
    );
  // Ein Span hält Text und Zahl zusammen, sonst setzt das gap von .btn Lücken: „Nächste Runde ( 9 s)“
  return h + `<button class="btn primary" data-act="ready"><span>${label}</span></button>`;
}

/**
 * Wartetext nach dem Bereitmelden, sonst nichts. Er steht in der Knopfreihe an der Stelle des Knopfs, der mit dem
 * Bereitmelden wegfällt, einzeilig. So wird das Blatt dadurch nicht höher. Neben drei Knöpfen bleiben am Handy nur
 * rund 100 px, deshalb stehen alle Fassungen vom längsten zur kürzesten da und `fitWait` zeigt die erste, die ganz
 * passt. Der Countdown zur nächsten Runde geht vor, reicht der Platz für nichts sonst, bleibt nur er. Wer fehlt,
 * steht dann trotzdem da: ⏳ an der eigenen Zeile im Blatt.
 */
function sheetWait(v: View, me: Player | null): string {
  if (!me?.ready) return '';
  const secs = v.phase === 'end' ? nextSecs() : 0;
  const waiting = v.players.filter((p) => waitsFor(v, p)).map((p) => p.name);
  const cd = secs ? nextIn(`<b class="nextcd">${secs}</b>`) : '';
  const forms = waitForms(waiting).map((t) => (cd ? `${cd} · ${esc(t)}` : esc(t)));
  if (cd && waiting.length) forms.push(cd);
  const title = waiting.length ? waitFor(listAnd(waiting)) : WAIT_GO;
  return (
    `<span class="waittxt" title="${esc(title)}">` +
    forms.map((f, i) => `<span${i ? ' hidden' : ''}>${f}</span>`).join('') +
    '</span>'
  );
}

/**
 * Ragt der Inhalt über das Element hinaus? Mit Bruchteilen gemessen: `scrollWidth` ist gerundet und gleicht
 * `clientWidth` auch dann, wenn schon Auslassungspunkte stehen.
 */
function overflows(el: HTMLElement): boolean {
  const r = document.createRange();
  r.selectNodeContents(el);
  return r.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.01;
}

/** Zeigt von mehreren Fassungen die erste, bei der `ok` gilt, sonst die letzte. */
function pickForm(forms: readonly HTMLElement[], ok: () => boolean): void {
  forms.forEach((f, i) => (f.hidden = i > 0));
  for (let i = 0; i < forms.length - 1 && !ok(); i++) {
    forms[i].hidden = true;
    forms[i + 1].hidden = false;
  }
}

/**
 * Zeigt im Wartetext die erste Fassung, die ohne Kürzen in die Knopfreihe passt (siehe sheetWait). Der Countdown
 * zählt danach jede Sekunde herunter und Ziffern sind verschieden breit, deshalb muss die Fassung mit jeder Zahl
 * passen, die noch kommen kann. Sonst kippt sie eine Sekunde später in die Auslassungspunkte. Geprüft wird bis zum
 * Höchstwert, denn der Host kann die Restzeit auch nach oben nachstellen (syncNext).
 */
function fitWait(): void {
  const box = document.querySelector<HTMLElement>('#overlay .waittxt');
  if (!box) return;
  const cds = [...box.querySelectorAll<HTMLElement>('.nextcd')];
  const now = cds[0]?.textContent ?? '';
  const max = Math.max(Math.ceil(AUTO_NEXT_MS / 1000), num(now));
  const all = now ? Array.from({ length: max + 1 }, (_, k) => String(k)) : [''];
  pickForm([...box.children] as HTMLElement[], () =>
    all.every((n) => {
      if (n) cds.forEach((c) => (c.textContent = n));
      return !overflows(box);
    }),
  );
  cds.forEach((c) => (c.textContent = now));
}

/**
 * Namen im Blatt werden nie gekürzt. Passt einer neben seiner Kernzahl nicht ganz, nehmen erst alle Zeilen die
 * Kurzform (ein Wortlaut im ganzen Blatt), dann werden alle Namen etwas kleiner (`snug`, result.css), zuletzt rückt
 * die Kernzahl unter den Namen (`under`). ⏳ zählt dabei immer mit, auch solange es verborgen ist, so sieht das Blatt
 * nach dem eigenen Bereitmelden aus wie davor. Nur ein Name aus 16 mal W passt auch dann nicht ganz (Auslassungspunkte),
 * Umbrechen ließe das Blatt am Handy scrollen.
 */
function fitRows(): void {
  const sheet = document.querySelector<HTMLElement>('#overlay .paper.result');
  if (!sheet) return;
  const rows = [...sheet.querySelectorAll<HTMLElement>('.row.rr')];
  const held = [...sheet.querySelectorAll<HTMLElement>('.rwait[hidden]')];
  held.forEach((w) => (w.hidden = false));
  // Auch der Name selbst: Steht ein Siegel dahinter, endet der Inhalt der Zelle dort und verdeckt seine Kürzung
  const tight = (row: HTMLElement): boolean =>
    [':scope > .rnm', ':scope > .rnm > b'].some((q) => {
      const el = row.querySelector<HTMLElement>(q);
      return !!el && overflows(el);
    });
  const key = (row: HTMLElement): boolean => row.classList.contains('key');
  const form = (row: HTMLElement, i: number): void =>
    row.querySelectorAll<HTMLElement>(':scope > .rcore > .cf').forEach((f, k) => (f.hidden = k !== i));
  const one = rows.filter((r) => !key(r));
  for (const row of rows) {
    row.classList.remove('snug', 'under');
    form(row, 0);
  }
  if (one.some(tight)) rows.forEach((r) => form(r, 1));
  // Eine Namensgröße für alle Einzeiler: Wird einer kleiner, werden es alle
  const snug = (): void => {
    rows.forEach((r) => r.classList.remove('snug'));
    const all = one.some(tight);
    for (const row of rows) if ((all && !key(row)) || tight(row)) row.classList.add('snug');
  };
  snug();
  // Auf den schmalsten Handys die kürzeste Fassung, sonst rutscht der Wert unter den Namen und die letzte Zeile aus dem Blatt
  if (one.some(tight) && one.some((r) => r.querySelector(':scope > .rcore > .cf:nth-child(3)'))) {
    one.forEach((r) => form(r, 2));
    snug();
  }
  for (const row of rows) if (!key(row) && tight(row)) row.classList.add('under');
  held.forEach((w) => (w.hidden = true));
}

function fitSheet(): void {
  const sheet = document.querySelector<HTMLElement>('#overlay .paper.result');
  const lead = sheet?.querySelector<HTMLElement>('.lead');
  const over = (): boolean => !!sheet && sheet.scrollHeight > sheet.clientHeight + 1;
  sheet?.classList.remove('dense');
  if (lead) lead.hidden = false;
  fitRows();
  // Zu acht mit langen Namen reicht die Höhe am Handy nicht: dann die flachen Maße (`dense`, result.css)
  if (over()) {
    sheet!.classList.add('dense');
    fitRows();
  }
  // Reicht auch das nicht, geht die Zeile unter dem Titel: Wer gewonnen hat und wer Letzter ist, sagt auch die Liste
  if (lead && over()) lead.hidden = true;
  fitWait();
}

let fitHooked = false;
/** Neue Breite oder nachgeladene Schrift: die Fassungen neu wählen */
function hookFitSheet(): void {
  if (fitHooked) return;
  fitHooked = true;
  window.addEventListener('resize', fitSheet);
  void document.fonts?.ready.then(fitSheet);
}

/**
 * Inhalt des Ergebnisblatts: Kopf, Schlüsselzeile, Duell oder Spruch, Tipps, alle übrigen als Einzeiler in der
 * Reihenfolge der Plätze, die eigene darunter an ihrem Platz und mit Rahmen (User 28.11.2026), Fuß mit Reaktionen
 * und Knöpfen. Jede Platz-ID steht genau einmal als `.row[data-pid]` da.
 */
export function renderSheet(v: View, s: Sheet): string {
  const me = v.players.find((p) => p.id === App.me) ?? null;
  const key = s.key ? s.rows.find((r) => r.id === s.key) : undefined;
  const rest = s.rows.filter((r) => r !== key);
  const waits = sheetWaits(v);
  const mark = (id: string): WaitMark => (waits.ids.includes(id) ? (waits.shown ? 2 : 1) : 0);
  const row = (r: SheetRow, isKey: boolean, cards: boolean): string => sheetRowHTML(v, r, isKey, cards, mark(r.id));
  // Ohne Plätze (Schnautz am Rundenende) fällt die leere Platzspalte weg, die Namen bekommen ihre Breite
  const noPlace = s.rows.every((r) => r.place == null);
  const rline = rematchLine(v);
  const say = rline
    ? `<p class="taunt rv">${rline}</p>`
    : s.taunt
      ? `<p class="taunt${s.taunt.good ? ' good' : ''}">${esc(s.taunt.text)}</p>`
      : '';
  return (
    `<div class="rhead"><span class="trophy">${s.icon}</span><h2>${s.title}</h2></div>` +
    (s.lead ? `<p class="lead">${s.lead}</p>` : '') +
    `<div class="rows${noPlace ? ' noplace' : ''}">` +
    (key ? row(key, true, true) : '') +
    (s.keyNote ? `<p class="rnote">${s.keyNote}</p>` : '') +
    say +
    s.bets +
    rest.map((r) => row(r, false, !!s.rowCards)).join('') +
    (s.extra ?? '') +
    '</div>' +
    '<div class="rfoot">' +
    (me ? '<div class="emotes oemotes"></div>' : '') +
    `<div class="foot rbtns${me?.ready ? ' waiting' : ''}">${sheetWait(v, me)}${sheetBtns(v, me, s)}</div>` +
    '</div>'
  );
}

/** Steht das Blatt als Dialog? Dann ist #table inert und der Fokus gehört ins Blatt. */
let sheetOpen = false;

/** Wer gerade tippt (Chat, Name), behält den Fokus, wenn das Blatt aufgeht */
const typing = (a: Element | null): boolean =>
  !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || (a as HTMLElement).isContentEditable);

/** Blatt zu (nächste Runde, „Tisch ansehen“): Tisch wieder bedienbar, ein verlorener Fokus geht auf den eigenen Platz. */
function closeSheet(): void {
  if (!sheetOpen) return;
  sheetOpen = false;
  $('#table').inert = false;
  // Die Wurfleiste hing an einer Zeile des Blatts, sonst spränge sie samt Fokus auf die Kachel am Tisch (placePick)
  closePick();
  const a = document.activeElement;
  const st = $opt('#me');
  if (st && (!a || a === document.body)) {
    st.tabIndex = -1;
    st.focus({ preventScroll: true });
  }
}

let watched = false;
/** Andere leeren #overlay auch direkt (Bildschirmwechsel, Verlassen): dann darf #table nicht inert bleiben */
function watchOverlay(): void {
  if (watched) return;
  watched = true;
  new MutationObserver(() => {
    if (!$opt('#overlay .paper.result')) closeSheet();
  }).observe($('#overlay'), { childList: true });
}

/**
 * Das Blatt als Dialog (Plan 4.14): am Handy modal mit Tab-Falle (dialog.ts), am PC ohne aria-modal, damit Verlauf
 * und Chat bedienbar bleiben. inert liegt nur auf #table. Beim Aufgehen wandert der Fokus auf den Titel, ohne Ring.
 */
function openSheet(mark: ReturnType<typeof holdFocus>): void {
  const paper = $opt('#overlay .paper.result');
  const h = paper?.querySelector<HTMLElement>('.rhead h2');
  if (!paper || !h) return;
  paper.setAttribute('role', 'dialog');
  if (isMobile()) paper.setAttribute('aria-modal', 'true');
  h.id = 'rs-t';
  h.tabIndex = -1;
  paper.setAttribute('aria-labelledby', 'rs-t');
  $('#table').inert = true;
  watchOverlay();
  if (sheetOpen) {
    restoreFocus(mark);
    return;
  }
  sheetOpen = true;
  if (!typing(document.activeElement)) h.focus({ preventScroll: true });
}

/** Schreibt #overlay: wartet auf Meldungen und Zeremonie, zeigt bei „Tisch ansehen“ die Leiste, sonst das Blatt. */
export function renderResult(v: View, s: Sheet | null): void {
  const ov = $('#overlay');
  // Beim Vorspulen kein Blatt zwischen den Runden, nur am Partieende (User 28.11.2026)
  if (!s || (v.phase === 'end' && ffwdInLog(v.log))) {
    ov.innerHTML = '';
    closeSheet();
    return;
  }
  if (holdOverlay()) return;
  const me = v.players.find((p) => p.id === App.me) ?? null;
  if (App.peek) {
    ov.innerHTML = peekHTML(v, me);
    closeSheet();
    return;
  }
  const mark = sheetOpen ? holdFocus() : null;
  ov.innerHTML = `<div class="modal"><div class="paper sheet result rs${s.cls ? ` ${s.cls}` : ''}">${renderSheet(v, s)}</div></div>`;
  openSheet(mark);
  // Die Reaktionsleiste im Fuß zählt zur Höhe, fitSheet misst erst danach
  renderEmotes();
  hookFitSheet();
  fitSheet();
}
