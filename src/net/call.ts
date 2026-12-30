/*
 * W100: „Bereit oder raus“ an Tischen mit Einsatz. Zwischen zwei Partien läuft beim Gastgeber eine Uhr, sobald jemand
 * wartet: Wer fehlt (lacking in seats.ts), verliert danach seinen Platz, ohne Sperre. Fehlt der Gastgeber selbst, geht
 * der Tisch geordnet an den ersten Bereiten. Sind alle bereit, beginnt die Partie hier und nur hier (potStake, gegeben
 * wird dann in unpaid.ts), sobald
 * das Verzeichnis die Konten am Tisch bestätigt hat, denn sonst könnte niemand setzen. Alles steht nur im Speicher,
 * nach einem Wechsel fangen die Uhren neu an. 2.30: Solange der Server noch nicht gesagt hat, ob das Konto eines Gasts
 * stimmt, läuft für ihn keine Frist, er kann ja nichts tun. Lädt nach (hostCommit), nie statisch importieren
 * (einstieg.test.ts).
 */
import { goStake, potStake } from '../game/actions';
import { toLobby } from '../game/flow';
import { forgetRematch } from '../game/rematch';
import { rj } from '../game/reject';
import { MIN_SEATS } from '../game/constants';
import { between, lacking, outSeat, startPlan } from '../game/seats';
import { pIdx } from '../game/state';
import type { ActResult, LogEntry, Player, State } from '../game/types';
import { App } from '../ui/app';
import { revealDelayOf, ZER_REVEAL_MS } from '../ui/ceremony-plan';
import { dlog } from '../ui/devlog';
import { leaveTable } from '../ui/events';
import { showReject } from '../ui/feedback';
import { seqMsOf } from '../ui/shithead/sequence';
import { accSaid } from './beleg';
import { dirAllowed, dirEarly, dirLost, dirNext, dirSure, dirTick, testMs } from './directory';
import { H, hostCommit } from './host';
import { noLive } from './nolive';
import { ffwdInLog } from './pace';
import { paySync } from './unpaid';

/** Fristen in ms (Annahmen von a0, web-wuensche.md W100) */
export const CALL = {
  /** Je Gast, ab dem Tipp des Gastgebers oder der Antwort zu seinem Konto (2.30) */
  guest: 20_000,
  /** 2.30: So lange wartet die Frist eines Gasts höchstens auf diese Antwort */
  proof: 15_000,
  /** Alle Gäste zusammen, danach geht es mit den Bereiten los */
  guests: 60_000,
  /** Gastgeber nach der Partie und in der Lobby */
  over: 30_000,
  lobby: 60_000,
  /** Nach einem Rauswurf bleibt der Tisch so lange offen (Countdown in der Lobby) */
  open: 10_000,
  /** So lange darf das Verzeichnis die Konten höchstens nicht bestätigen */
  confirm: 20_000,
  /** 2.30: Sagt der Server so lange nichts zu diesem Gastgeber, erfahren es alle (`hold`), danach auch, dass es dauert */
  hold: 3000,
  long: 90_000,
  /** Neue Leute verlängern die Uhr des Gastgebers höchstens so lange nach seinem letzten Tipp */
  hostMax: 180_000,
  /**
   * So viel Zeit bis zum Ende für alle Gäste braucht „Bereit“ samt Beweis fürs Konto (2.30): per Code von Hand, aus der
   * Liste schickt es die App
   */
  byCode: 15_000,
  byList: 8000,
};
const STEP_MS = 500;
/** Kam so lange kein Schritt, stand das Gerät still (gesperrt, Anruf) */
const STILL_MS = 5000;
/** So oft fangen laufende Uhren deshalb bis zur nächsten Partie neu an, sonst hielte ein Gastgeber den Tisch endlos fest */
const STILL_MAX = 2;

const C = {
  st: null as State | null,
  iv: null as ReturnType<typeof setInterval> | null,
  /** Letzter Schritt */
  at: 0,
  /** Wie oft das Gerät bei laufender Uhr stillstand, seit der letzten Partie */
  naps: 0,
  /** Seit wann der Tisch auf den Server wartet */
  mute: 0,
  /** Bis dahin läuft die Zeremonie, vorher beginnt keine Uhr */
  quiet: 0,
  /** Ende je Platz, der fehlt. Wer nicht darin steht, dessen Frist läuft noch nicht */
  due: {} as Record<string, number>,
  /** Bis wann die Frist je Platz höchstens auf die Antwort zum Konto wartet */
  hold: {} as Record<string, number>,
  /** Nach einem Wechsel noch auf dem Weg zum neuen Gastgeber (`rejoin`) */
  back: new Set<string>(),
  /** Ende für alle Gäste zusammen */
  end: 0,
  /** Was der Gastgeber zuletzt getan hat, jede Änderung stellt seine Uhr in der Lobby zurück */
  tap: '',
  /** Seit wann (Beginn seiner Uhr oder letzter Tipp), und wer da saß */
  since: 0,
  who: null as string | null,
  kis: '',
  /** Bis dahin ist der Tisch nach einem Rauswurf offen */
  open: 0,
  /** Seit wann alle bereit sind und nur noch die Bestätigung fehlt */
  ask: 0,
  /** Der Gastgeber ist bereit, sitzt aber ganz allein da */
  lone: false,
};

function clear(): void {
  // Nur den eigenen Countdown anhalten, den von autostart.ts nicht
  if (C.open && H.goAt === C.open) H.goAt = 0;
  Object.assign(C, { due: {}, hold: {}, back: new Set(), end: 0, tap: '', since: 0, who: null, open: 0, ask: 0 });
  H.call = null;
  H.lastIn = null;
}

function stop(): void {
  if (C.iv) clearInterval(C.iv);
  Object.assign(C, { iv: null, st: null, quiet: 0, at: 0, naps: 0, mute: 0, lone: false });
  H.hold = null;
  dirNext(false);
  clear();
}

/** Nach jedem hostCommit an einem Tisch mit Einsatz, `fresh` sind die neuen Einträge */
export function callSync(fresh: readonly LogEntry[]): void {
  const st = H.st;
  if (st && C.st !== st) {
    stop();
    C.st = st;
  }
  // 2.30: Diese Konten hat ein anderer Gastgeber geprüft oder keiner, etwa sein eigenes. Während der Partie bleiben sie
  // für die Wertung stehen, danach beweist jeder seines hier neu. „Bereit“ gilt weiter, los geht es erst mit Konto
  // Am Platz einer KI bleibt das Konto stehen, bis jemand zurückkommt, sonst wäre er für Fremde frei. Hat dort niemand
  // gesetzt (unpaid.ts), ist er frei: Die Wertung mit dem Konto hat jeder schon in derselben Ansicht wie das Ende (`prev`)
  if (st && between(st)) {
    const todo = st.players.filter((p) => (p.bot ? !p.left && p.acc : H.recheck.delete(p.id)));
    todo.forEach((p) => {
      delete p.acc;
      // Ab jetzt eine gewöhnliche KI, aber Revanche fordert sie nicht für die Person, die hier verloren hat
      if (p.bot) forgetRematch(st, p.id);
    });
    if (todo.length) hostCommit();
  }
  if (st?.phase === 'over') {
    const ms = revealDelayOf(st.game, fresh, seqMsOf([...fresh]), { ffwd: ffwdInLog(st.log), result: st.result });
    if (ms) C.quiet = Date.now() + ms + ZER_REVEAL_MS;
  }
  tick();
  paySync();
}

function tick(): void {
  const st = H.st;
  if (App.role !== 'host' || !st || st !== C.st || !H.live || !st.rules.stake || !between(st) || st.host !== App.me)
    return stop();
  C.iv ??= setInterval(tick, STEP_MS);
  const was = JSON.stringify([H.call, H.goAt, H.hold]);
  const now = Date.now();
  // In der Zeit kam bei niemandem etwas an, auch kein „Bereit“: Die Uhren fangen neu an, die Suchfrist rückt mit
  const on = !!C.end || C.who !== null || !!C.ask;
  if (C.at && now - C.at > STILL_MS && (!on || C.naps++ < STILL_MAX)) {
    clear();
    st.players.forEach((p) => p.rejoin && (p.rejoin += now - C.at));
  }
  C.at = now;
  // Allein wartet niemand, gleich nach dem Aufmachen käme sonst kurz der Hinweis
  C.mute = dirEarly(st) && st.players.some((p) => !p.bot && p.id !== st.host) ? C.mute || now : 0;
  const mute = C.mute ? now - C.mute : 0;
  H.hold = mute < testMs(CALL.hold) ? null : mute < testMs(CALL.long) ? 'wait' : 'long';
  const changed = step(st, now);
  // W114: Beginnt sie doch nicht, gilt wieder die alte Nummer, sonst ließe sich die nächste Partie vorab bezahlen.
  // directory.ts meldet sie, sobald der Server sie annimmt
  if (!C.ask) dirNext(false);
  if (changed || JSON.stringify([H.call, H.goAt, H.hold]) !== was) hostCommit();
}

const idsOf = (st: State, bot: boolean): string => String(st.players.flatMap((p) => (!!p.bot === bot ? [p.id] : [])));

/** Was jeder Tipp des Gastgebers in der Lobby ändert: Spiel, Regeln, Stimme, eigene Einträge im Verlauf (KIs in step) */
const tapOf = (st: State): string =>
  JSON.stringify([st.game, st.rules, st.votes?.[st.host], [...st.log].reverse().find((e) => e.p === st.host)?.n]);

/** Zurück in die Lobby, wer bereit ist, bleibt es. KIs nicht, sonst erbte es, wer sich dort auf ihren Platz setzt */
function lobbyReady(st: State): void {
  const ready = st.players.filter((p) => p.ready && !p.bot);
  toLobby(st, true);
  ready.forEach((p) => (p.ready = true));
}

/**
 * Frist eines Gasts. Wer nach einem Wechsel den neuen Gastgeber noch sucht, war vielleicht längst bereit: Seine Frist
 * beginnt erst mit der Rückkehr. Kommt er nicht, ist mit `rejoin` Schluss (REJOIN_MS in host.ts). 2.30: null heißt, sie
 * läuft noch nicht, weil der Server zu seinem Konto (oder nach einem Wechsel zum Tisch, `early`) noch nichts gesagt hat
 */
function dueOf(p: Player, from: number, now: number, early: boolean): number | null {
  if (!p.online && p.rejoin) {
    C.back.add(p.id);
    return p.rejoin;
  }
  if (C.back.delete(p.id) && p.online) delete C.due[p.id];
  // Wer nach der Suchfrist fehlt, räumt den Platz trotzdem
  if (early) return p.online ? null : (C.due[p.id] ?? null);
  if (C.due[p.id]) return C.due[p.id];
  if (!p.acc && !accSaid(p.id) && now < (C.hold[p.id] ??= Math.min(from + testMs(CALL.proof), C.end))) return null;
  return Math.min(from + testMs(CALL.guest), C.end);
}

/** Ein Schritt der Uhren. true, wenn sich der Stand geändert hat */
function step(st: State, now: number): boolean {
  const miss = lacking(st);
  const from = Math.max(now, C.quiet);
  const lobby = st.phase === 'lobby';
  const humans = st.players.filter((p) => !p.bot);
  // Hat der Server diesen Gastgeber noch nicht angenommen, kann um Coins nichts beginnen und niemand sein Konto beweisen
  const early = dirEarly(st);
  // Der Server hat den Tisch abgelehnt: Das liegt an niemandem hier, also sofort und mit dem wahren Grund
  // Allein mit KIs geht es trotzdem, dort setzt niemand
  const guests = humans.filter((p) => p.id !== st.host);
  if (dirLost(st) && guests.length) {
    clear();
    if (now < C.quiet) return false;
    if (!lobby) return (lobbyReady(st), true);
    for (const p of guests) outSeat(st, st.host, pIdx(st, p.id), 'table');
    // Den Toast aus directory.ts verdeckt in der App die Lobby, die Absage geht über die Brücke
    showReject(rj('stake.dir'), 'start');
    // Ob er ohne sie weiterspielt, entscheidet der Gastgeber
    C.lone = true;
    return true;
  }
  if (miss.length) C.lone = false;
  if (miss.some((p) => p.id === st.host)) {
    // Auf den Gastgeber wartet erst jemand, wenn ein Gast bereit ist
    if (early || miss.length === humans.length) return (clear(), false);
    const tap = lobby ? tapOf(st) : 'over';
    const who = lobby ? idsOf(st, false) : '';
    const kis = lobby ? idsOf(st, true) : '';
    // KIs setzt und entfernt nur er. Verschwindet eine, weil sich jemand auf ihren Platz setzt, war er es nicht
    if (C.tap !== tap || (C.who === who && C.kis !== kis)) {
      clear();
      Object.assign(C, { tap, since: from });
    }
    C.kis = kis;
    // Auch neue Leute stellen sie zurück, aber nicht endlos, sonst hielte jemand den Tisch mit Kommen und Gehen fest
    if (C.who !== who) {
      const end = Math.min(from + testMs(lobby ? CALL.lobby : CALL.over), C.since + testMs(CALL.hostMax));
      Object.assign(C, { who, due: { [st.host]: end } });
    }
    show(now);
    if (now < C.due[st.host]) return false;
    dlog('net', 'Gastgeber nicht rechtzeitig bereit, der Tisch geht weiter');
    // Raus geht es wie beim Verlassen: Platz in der Lobby frei, der erste Bereite übernimmt
    if (!lobby) lobbyReady(st);
    stop();
    leaveTable('slow');
    return false;
  }
  C.tap = '';
  if (miss.length) {
    C.ask = 0;
    if (!C.end && !early) {
      C.end = from + testMs(CALL.guests);
      H.lastIn = [C.end - testMs(CALL.byCode), C.end - testMs(CALL.byList)];
    }
    C.due = Object.fromEntries(
      miss.flatMap((p) => {
        const due = dueOf(p, from, now, early);
        return due === null ? [] : [[p.id, due]];
      }),
    );
    show(now);
    const late = miss.filter((p) => now >= C.due[p.id]);
    if (!late.length) return false;
    // Erst die Lobby zeigen, im nächsten Schritt wird dort der Platz frei (Meldung wie beim Rauswurf)
    if (!lobby) return (lobbyReady(st), true);
    for (const p of late) {
      dlog('net', `${p.name} nicht rechtzeitig bereit, Platz frei`);
      outSeat(st, st.host, pIdx(st, p.id), true);
    }
    // Vorher könnte ohnehin nichts beginnen
    if (early) return true;
    C.open = Math.max(now, Math.min(now + testMs(CALL.open), C.end));
    H.goAt = C.open;
    return true;
  }
  C.due = {};
  H.call = null;
  // Allein mit KIs geht es los wie ohne Einsatz, gesetzt wird dann nicht (`solo`). Reichen die Leute nicht, wartet der
  // Tisch auf den Nächsten und das „Bereit“ des Gastgebers bleibt. Holt er sich stattdessen KIs, startet er selbst,
  // sonst ginge es schon mit der ersten los
  const solo = !guests.length;
  if (startPlan(st).n < MIN_SEATS) return (clear(), (C.lone = true), false);
  if (C.lone) {
    C.lone = false;
    if (solo) return ((humans[0].ready = false), true);
  }
  if (now < C.open) return false;
  C.ask ||= now;
  // R1: Allein setzt niemand, die Nummer geht erst nach dem Start hinaus und dann ohne Konten
  dirNext(!solo);
  if (!solo) dirTick(st, App.code);
  const err = beginNow(st, now, solo);
  if (err === 'wait') {
    // Bis zu 6 Sekunden (directory.ts): Alle sind bereit, gleich geht es los
    H.call = {};
    return false;
  }
  if (!err) return (clear(), true);
  dlog('net', `Start mit Einsatz geht nicht: ${err.e}`);
  clear();
  humans.forEach((p) => p.id === st.host && (p.ready = false));
  showReject(err, 'start');
  return true;
}

/**
 * Partie beginnen, sobald das Verzeichnis die Konten und die Nummer (W114) kennt (`solo` setzt nicht). `wait`: gleich
 * noch einmal
 */
function beginNow(st: State, now: number, solo: boolean): ActResult | 'wait' {
  const inTime = now - C.ask < testMs(CALL.confirm);
  const sure = solo ? 'ok' : dirSure(st, App.code, C.ask);
  if (sure !== 'ok') return sure === 'wait' && inTime ? 'wait' : rj('stake.dir');
  // W124: Fragt niemand den Server nach den Einsätzen, geht es sofort los
  const err = solo || !dirAllowed() || noLive() ? goStake(st) : potStake(st);
  // Pasch lädt nach
  return err?.e === 'net.loading' && inTime ? 'wait' : err;
}

/** Die Uhr für alle, erst nach der Zeremonie. Läuft noch keine Frist, steht dort nichts, leer hieße „gleich geht es los“ */
function show(now: number): void {
  H.call = now >= C.quiet && Object.keys(C.due).length ? C.due : null;
}
