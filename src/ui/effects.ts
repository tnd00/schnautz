import { raShowMs } from '../game/clock';
import { unreachable } from '../game/games';
import { chatText } from '../content/chat-text';
import { phraseTier } from '../game/cosmetics';
import type { LogEntry, View } from '../game/types';
import { emojiFly } from './animations';
import { haptic } from './a11y/haptic';
import { cosmSay, say } from './a11y/say';
import { App } from './app';
import { muted } from './blocked';
import { $opt, listJoin } from './dom';
import { RA_MAX_MS, REMATCH_ANN_MS } from '../game/constants';
import { ffwdInLog } from '../net/pace';
import { beginBatch, chatBubble, emit, fixedLabel, noteBig, tellSmall, toast } from './feedback';
import { cueOf, type LevelCtx } from './levels';
import { seatVia } from './band';
import { SEAT } from '../content/texts/seat';
import { TABLE } from '../content/texts/table';
import { RM_UI } from '../content/texts/ui-sz-sh';
import { myMoveNow, myTurn, nameOf, pById } from './helpers';
import { betEffect, BETUI } from './render/bets';
import { duelResult, duelRunning, rematchAnn } from './render/rematch';
import { updateTitle } from './screens';
import { sfx, sfxCalm } from './sound';
import { shitheadEffect } from './shithead/effects';
import { shKino } from './table/hand';
import { schnautzEffect } from './schnautz/effects';
import { needUI } from './game-ui';
import { fireworks } from './toss';

/** Ton „du bist dran“, der noch auf Würfel und Figuren wartet */
let turnT: ReturnType<typeof setTimeout> | undefined;

/**
 * Reagiert auf neue Log-Einträge: Töne, große Meldungen, Sprechblasen, Emojis.
 * Hier steht nur, was alle Spiele teilen (Zeit um, Chat, Reaktionen, Revanche, Tipps, Zug-Ton, Lobby).
 * Was nur ein Spiel kennt, liegt in `src/ui/<spiel>/effects.ts`.
 * `seqd` heißt: Die Shithead-Sequenz hat Karten, Verbrennen und Aufnehmen schon gezeigt.
 */
export function effects(prev: View, v: View, seqd = false): void {
  const fresh = v.log.filter((e) => e.n > App.seenN);
  // Der Shithead-Ablauf hat seinen Schub schon begonnen (src/ui/apply.ts), dort zählt sein Großes mit
  if (!seqd) beginBatch(fresh);
  const c: LevelCtx = { prev, v, fresh, me: App.me, seqd };
  // Der Ablauf zeigt Verbrennen und Bombe selbst, ein großes davon belegt das Große dieses Zugs
  if (seqd && fresh.some((e) => e.k === 'shburn' && cueOf(e, c)?.level === 'big')) noteBig();
  // Vom Tisch in die Lobby: Chat und Reaktionen gehören noch zum Tisch und erscheinen nicht über der Lobby (Punkt 82)
  const lobby = v.phase === 'lobby';
  const fromTable = lobby && prev.phase !== 'lobby';
  fresh.forEach((e) => {
    if (muted(v, e)) return;
    if (e.k === 'emote' && !fromTable) {
      if (e.e === 'feuerwerk') fireworks(e.p);
      else emojiFly(e.p, e.e);
      // Reaktionen anderer leise ansagen wie den Chat, mit sprechendem Namen statt Zeichen
      cosmSay((m) => m.sayEmote(e));
    }
    if (e.k === 'timeout') timeoutEffect(c, e);
    seatEffect(c, e);
    // In der Lobby (W28) gibt es keinen Verlauf, dort bekommt auch die eigene Nachricht ihre Blase
    if (e.k === 'chat' && !fromTable && (e.p !== App.me || lobby)) {
      // Fremde Nachricht: kurzer Klang, mehrere KI-Sprüche hintereinander nur einmal
      if (e.p !== App.me) sfxCalm('chat', 400);
      // Wechselt der Bildschirm in der Zwischenzeit (Tisch und Lobby), bleibt die Blase weg
      setTimeout(() => {
        if ((App.view?.phase === 'lobby') === lobby) chatBubble(e.p, chatText(e), lobby ? undefined : phraseTier(e.ph));
      }, 30);
      if (e.p !== App.me && !e.bot && !document.body.classList.contains('logopen')) App.unread++;
    }
    gameEffect(c, e);
    if (e.k === 'rematch') {
      const a = rematchAnn(v, e);
      emit(cueOf(e, c), {
        text: RM_UI.ann.label,
        icon: '⚔️',
        tone: 'red',
        title: a.title,
        sub: a.sub,
        ms: REMATCH_ANN_MS,
        sfx: 'duel',
      });
    }
    if (e.k === 'rematchend') {
      const full = duelResult(v, { by: e.p ?? '', vs: e.to, res: e.res }, e.name, e.tn);
      const cut = full.indexOf('! ');
      emit(cueOf(e, c), {
        text: full,
        icon: '⚔️',
        tone: e.res === 'won' ? 'gold' : e.res === 'lost' ? 'red' : '',
        title: full.slice(0, cut + 1),
        sub: full.slice(cut + 2),
        ms: 2200,
        hold: 300,
      });
    }
    if (e.k === 'shbet') betEffect(c, e);
  });
  // Neue Partie: kurzer Startjingle für alle (bei der Revanche klingt schon das Duell)
  if (fresh.some((e) => e.k === 'game') && !fresh.some((e) => e.k === 'rematch')) sfx('jstart');
  // Finale-Band bei Shithead und Durak (src/ui/shithead/kino.ts, lädt nach)
  if (fresh.some((e) => e.k === 'shdone' || e.k === 'dkout'))
    shKino().then(
      (m) => m.finale(prev, v),
      () => undefined,
    );
  if (prev.phase === 'lobby' && v.phase === 'lobby') lobbyPeople(prev, v, fresh);
  // Zu Beginn der Revanche-Partie ein kurzer Hinweis am Tisch
  const started = fresh.some(
    (e) => e.k === 'shdeal' || e.k === 'dkdeal' || ((e.k === 'round' || e.k === 'cbdeal') && e.r === 1),
  );
  const duel = started ? duelRunning(v) : '';
  if (duel) {
    const wait = fresh.some((e) => e.k === 'rematch') ? REMATCH_ANN_MS + 300 : 600;
    setTimeout(() => tellSmall(duel, (t) => fixedLabel('duellbl', t, $opt('#center'), 3200)), wait);
  }
  // Ein Spruch zum ersten Tipp auf mich wartet, bis ich nicht mehr dran bin
  if (BETUI.pend && (BETUI.pend.games !== v.games || v.phase !== 'play')) BETUI.pend = null;
  if (BETUI.pend && !myTurn(v)) {
    sfxCalm('msg', 500, 0.7);
    tellSmall(BETUI.pend.text);
    BETUI.pend = null;
  }
  const was = myMoveNow(prev) && !prev.sh?.win?.lock;
  if (myMoveNow(v) && !v.sh?.win?.lock && !was) {
    // Bei Durak ist man sehr oft dran: dort ein leiser, kurzer Blasen-Ton statt der Marimba (User 03.12.2026)
    const ring = (): void => {
      sfx(v.game === 'durak' ? 'turnsoft' : 'turn');
      haptic('big');
    };
    // Rausschmiss: Käme er vor dem Ende des Wurfs, verriete er den Ausgang. Schocken und Gier haben ihren Ablauf hier
    // schon hinter sich (startShow in apply.ts)
    const ms = ffwdInLog(v.log) ? 0 : raShowMs(fresh);
    clearTimeout(turnT);
    if (!ms || ms > RA_MAX_MS) ring();
    else
      turnT = setTimeout(() => {
        if (App.view?.games === v.games && myMoveNow(App.view)) ring();
      }, ms);
  }
  updateTitle();
}

/** Weiche nach Spiel: Jedes Spiel reagiert auf seine eigenen Logarten. */
function gameEffect(c: LevelCtx, e: LogEntry): void {
  switch (c.v.game) {
    case 'shithead':
      shitheadEffect(c, e);
      return;
    case 'schnautz':
      schnautzEffect(c, e);
      return;
    case 'durak':
    case 'cabo':
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      needUI(c.v.game).effect(c, e);
      return;
    default:
      return unreachable(c.v.game);
  }
}

/**
 * Zeit um: Die eigene ist ein Takt mit Ton und Vibration (Durak nach reinem Passen klein), fremde klein mit leisem
 * Ton, weil die KI automatisch gezogen hat.
 */
function timeoutEffect(c: LevelCtx, e: Extract<LogEntry, { k: 'timeout' }>): void {
  const cue = cueOf(e, c);
  if (e.p !== App.me) {
    emit(cue, { text: SEAT.timeout(nameOf(c.v, e.p, e.name)) });
    return;
  }
  // Zu lange gebraucht: Damit klar ist, warum plötzlich etwas passiert ist
  haptic('big');
  // Klein und ohne Namen davor sagt emit nichts vor, groß schon
  if (cue?.level !== 'big') say(SEAT.timeoutPassSelf, 'mine');
  emit(cue, {
    text: cue?.level === 'big' ? SEAT.timeoutTitle : SEAT.timeoutPassSelf,
    icon: '⏰',
    tone: 'red',
    // Ein Satz für alle Spiele, nur beim Ansehen zu Beginn einer Cabo-Runde zeigt die KI zwei Karten
    sub: c.prev.phase === 'peek' ? SEAT.timeoutPeekSub : SEAT.timeoutSub,
    ms: 2000,
    sfx: 'timeout',
    me: true,
  });
}

/**
 * Kommen, Gehen, Zurück und Übernahme am Tisch: klein in der Spielfläche, Automatisches mit leisem Ton. Bei offenem
 * Ergebnisblatt (Rundenende, Partieende) als Toast wie in der Lobby, sonst stünden sie unter dem Blatt.
 */
function seatEffect(c: LevelCtx, e: LogEntry): void {
  const nm = () => nameOf(c.v, e.p, e.name);
  const asToast = seatVia({ phase: c.v.phase, sheet: !!$opt('#overlay .modal') }) === 'toast';
  switch (e.k) {
    case 'takeover':
      emit(cueOf(e, c), { text: SEAT.takeover(e.name ?? nm(), e.from), toast: asToast, sfx: 'sit' });
      return;
    case 'tobot':
      emit(cueOf(e, c), { text: SEAT.tobot(nm(), e.pay), toast: asToast, sfx: 'bot' });
      return;
    case 'back':
      emit(cueOf(e, c), { text: SEAT.back(nm()), toast: asToast, sfx: 'sit' });
      return;
    // AFK (2.9): Wer dreimal nicht da war, bekommt es groß mit Ton, alle anderen klein
    case 'away':
      if (e.p === App.me) {
        haptic('big');
        emit(cueOf(e, c), {
          text: TABLE.away.selfTitle,
          icon: '💤',
          sub: TABLE.away.selfSub,
          ms: 2400,
          sfx: 'timeout',
          me: true,
        });
      } else emit(cueOf(e, c), { text: TABLE.away.note(nm()), toast: asToast });
      return;
    case 'here':
      emit(cueOf(e, c), { text: TABLE.away.back(nm()), toast: asToast });
      return;
    case 'join':
      emit(cueOf(e, c), { text: SEAT.join(nm()), toast: asToast, ...(e.bot ? {} : { sfx: 'sit' as const }) });
      return;
    // W27: neuer Gastgeber, bei allen, in der Lobby als Toast (dort gibt es keine Spielfläche)
    case 'host': {
      const toast = asToast || c.v.phase === 'lobby';
      // Nach einem Absturz mitten in der Partie geht es in der Lobby weiter, das gehört in die Meldung
      const lost = e.why === 'lost' && c.prev.phase !== 'lobby';
      if (e.p === App.me) {
        const text = lost ? SEAT.hostLostSelf : SEAT.hostSelf;
        // Als Toast liest ihn die Region #toasts vor, am Tisch sagt emit Sätze ohne Namen nicht
        if (!toast) say(text, 'mine');
        emit(cueOf(e, c), { text, toast });
      } else emit(cueOf(e, c), { text: lost ? SEAT.hostLost(nm()) : SEAT.host(nm()), toast });
      return;
    }
    default:
      return;
  }
}

/**
 * W27: Meldung zum Gastgeber-Wechsel außerhalb des Verlaufs, mittel mit Klang: Rückkehr nach einem Absturz ohne vorige
 * Ansicht und eine gescheiterte Übergabe von Hand. In der Lobby und bei offenem Blatt als Toast wie seatEffect.
 */
export function hostNote(text: string): void {
  const v = App.view;
  const toast = !v || v.phase === 'lobby' || seatVia({ phase: v.phase, sheet: !!$opt('#overlay .modal') }) === 'toast';
  emit({ level: 'mid' }, { text, toast });
}

/**
 * Lobby: Wer kommt oder geht, bekommt eine kurze Meldung und einen leisen Ton. KIs kommen und gehen still,
 * mehrere auf einmal stehen in einer Meldung.
 */
function lobbyPeople(prev: View, v: View, fresh: LogEntry[]): void {
  const came: string[] = [];
  const went: string[] = [];
  /** Übernahmen nennen den Platz, in der Lobby ohne „samt Karten“ */
  const taken: string[] = [];
  fresh.forEach((e) => {
    if (!e.p || e.p === App.me) return;
    if (e.k === 'takeover') taken.push(SEAT.takeover(nameOf(v, e.p, e.name), e.from));
    else if ((e.k === 'join' && !e.bot) || e.k === 'back') came.push(nameOf(v, e.p, e.name));
    const was = pById(prev, e.p);
    if (e.k === 'leave' && was && !was.bot) went.push(e.name ?? was.name);
    // Die anderen sehen, warum der Platz verschwindet (wer rausfliegt, landet ohnehin auf der Startseite)
    if (e.k === 'kick' && e.to !== App.me) {
      sfxCalm('leave', 400);
      toast(
        e.slow === 'table'
          ? SEAT.table(e.out)
          : e.slow
            ? SEAT.slow(e.out)
            : SEAT.kick(nameOf(v, e.p, e.name), e.p === App.me, e.out),
      );
    }
  });
  if (came.length || taken.length) sfxCalm('sit', 400);
  for (const t of taken) toast(t);
  if (came.length) {
    toast(SEAT.joined(listJoin(came), came.length));
  }
  if (went.length) {
    sfxCalm('leave', 400, 0.8);
    toast(SEAT.left(listJoin(went), went.length));
  }
}
