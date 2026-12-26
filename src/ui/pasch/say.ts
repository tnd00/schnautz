/*
 * Pasch: Ansagen, Hinweise und Sprüche am Tisch, gleiche Stellen und Stufen wie bei den Kartenspielen (Abgleich mit
 * Cabo und Shithead). Alles läuft über emit, die Stufe sagt cueOf (src/ui/levels.ts) oder PA_MOMENT_CUE
 * (./moments.ts). `paSays` übernimmt Wurf, Eintragen und Stechen aus dem Effekt (./index.ts), `paTurnHint` sagt
 * nach dem Zeichnen am eigenen Zugbeginn, wie man würfelt, `paMotionEarly` holt die Erlaubnis für Bewegungsdaten
 * beim ersten Tipp, sobald Pasch gewählt ist. Texte in src/content/texts/pasch-say.ts, Töpfe in taunts/pasch.json.
 */
import { PA_BONUS, PA_FIELDS, PA_SHORT } from '../../game/constants';
import type { LogEntry, View } from '../../game/types';
import { ffwdAt } from '../../game/view';
import { PA_FIELD_NAME } from '../../content/texts/common';
import {
  PA_SAY,
  PA_UI,
  paBonusSay,
  paCallMiss,
  paCallSay,
  paNothingSay,
  paOpenFirst,
  paOpenRoll,
  paOpenTie,
  paHalf,
  paJokerSay,
  paLeadLine,
  paLeadSay,
  paRollHint,
  paScored,
  paScoredLead,
  paServedSay,
  paStichGo,
  paStichRoll,
  paStrike,
  paTinySay,
} from '../../content/texts/pasch-say';
import type { Msg } from '../feedback';
import { confetti } from '../animations';
import { App, watch } from '../app';
import { esc, listJoin, reduceMotion } from '../dom';
import { annLeft, emit, toast } from '../feedback';
import { frameOpen } from '../frame-pause';
import { nameOf, turnId } from '../helpers';
import { cueOf, paCalledOf, paDropOf, paRollKind, type LevelCtx, type PaPech } from '../levels';
import { isApp } from '../native';
import { prefs } from '../prefs';
import { taunt } from '../taunts';
import { flightMs } from './dice3d';
import { paRules, paSpent } from './logic';
import { PA_DROP_CUE, PA_MOMENT_CUE, PA_PECH_CUE, paMoment, paPech, paPechJingle, type PaLead } from './moments';
import { askOnFirstTap, motionAvail, motionAsks } from './shake';
import { appFlight } from './throw';

type Roll = Extract<LogEntry, { k: 'paroll' }>;
type Score = Extract<LogEntry, { k: 'pascore' }>;
type Open = Extract<LogEntry, { k: 'paopen' }>;

const dsum = (d: readonly number[]): number => d.reduce((a, b) => a + b, 0);

/** Eine Meldung erst, wenn die Würfel liegen: so lange wie der längste Flug, in der App so lange wie ihr Kino */
const afterLanding = (e: Roll, f: () => void): void => {
  const ms = reduceMotion() ? appFlight(e) : flightMs(e.fl?.v ?? 50, 4);
  if (!ms) return f();
  setTimeout(f, ms);
};

/** „Lena führt mit 180, 23 vor Tahna.“ für Halbzeit und letzte Runde, `html` maskiert die Namen */
function leadLine(v: View, L: PaLead, html: boolean): string {
  const nm = (id: string): string => (html ? esc(nameOf(v, id)) : nameOf(v, id));
  const ids = [...L.ids.filter((id) => id === App.me), ...L.ids.filter((id) => id !== App.me)];
  return paLeadLine(
    listJoin(ids.map((id) => (id === App.me ? PA_UI.me : nm(id)))),
    ids[0] === App.me,
    L.pts,
    L.gap,
    L.next ? (L.next === App.me ? PA_UI.toMe : nm(L.next)) : '',
  );
}

/** Wurf: Pasch groß mit Konfetti und Jingle (auch im Stechen), große Straße mittel, Full House und Stechwurf klein,
 * nach dem dritten und letzten Wurf ohne Gescheites Spott. Alles erst, wenn die Würfel liegen. */
function rollSay(c: LevelCtx, e: Roll): void {
  const pech = paPech(e, App.me, c.v, c.fresh);
  if (pech) return afterLanding(e, () => emit(PA_PECH_CUE, pechMsg(c, e, pech, paNothingSay)));
  const cue = cueOf(e, c);
  // Würfel vom Tisch: frecher Spruch, aber nur wenn der Wurf sonst nichts Mittleres oder Großes zu sagen hat
  // (nie beim Vorspulen oder in Schüben mit mehreren Würfen, etwa nach dem Laden)
  const one =
    c.v.phase === 'play' &&
    // Am Tisch der App landen alle Würfel normal, dann sagt dazu auch niemand etwas
    !watch.scene?.('pasch') &&
    c.fresh.filter((x) => x.k === 'paroll' || x.k === 'pascore').length === 1 &&
    ffwdAt(c.v.log) < 0;
  if (one && paDropOf(e, c.v.rules.pa) !== null && (!cue || cue.level === 'small'))
    afterLanding(e, () => emit(PA_DROP_CUE, dropMsg(c, e, cue ? 1300 : 0)));
  if (!cue) return;
  const mine = e.p === App.me;
  const name = nameOf(c.v, e.p);
  const kind = paRollKind(e.d);
  const pasch = e.d.every((x) => x === e.d[0]);
  // Mit „Wenigste Punkte gewinnen“ ist ein Pasch nichts zum Feiern: nur die Meldung, ohne Lob und Konfetti
  const { low } = paRules(c.v);
  const msg: Msg = pasch
    ? {
        pid: e.p,
        ...PA_SAY.pasch,
        icon: '🎲',
        tone: 'gold',
        ms: 1800,
        sfx: 'jpasch',
        ...(low ? {} : { taunt: mine ? taunt('paPaschSelf', null, e.n) : taunt('paPaschOther', { name }, e.n) }),
      }
    : e.s
      ? { pid: e.p, ...paStichRoll(dsum(e.d)) }
      : e.o
        ? { pid: e.p, ...paOpenRoll(dsum(e.d)) }
        : { pid: e.p, ...(kind === 'large' ? PA_SAY.large : PA_SAY.full) };
  afterLanding(e, () => {
    emit(cue, msg);
    // Konfetti wie bei der Pasch-Krönung (Partyfarben, keine Limette), dazu ein paar Würfel
    if (pasch && !low && cue.level === 'big') confetti({ n: 70, extra: [{ ch: '🎲', n: 6 }] });
  });
}

/** Würfel vom Tisch: kleine Pille mit Spruch, bei mir immer, bei anderen jedes zweite Mal */
function dropMsg(c: LevelCtx, e: Roll, delay: number): Msg {
  const name = nameOf(c.v, e.p);
  const tease = e.p === App.me || e.n % 2 === 0;
  return {
    pid: e.p,
    ...PA_SAY.drop,
    ...(tease ? { taunt: e.p === App.me ? taunt('paDropSelf', null, e.n) : taunt('paDropOther', { name }, e.n) } : {}),
    ...(delay ? { delay } : {}),
  };
}

/** Anwürfeln entschieden: wer anfängt (mittel mit Spruch), sonst wer nochmal wirft. Erst, wenn der letzte Wurf liegt */
function openSay(c: LevelCtx, e: Open): void {
  const cue = cueOf(e, c);
  if (!cue) return;
  const { v } = c;
  const roll = [...c.fresh].reverse().find((x): x is Roll => x.k === 'paroll' && !!x.o);
  const sums = Object.values(e.d).map((d) => (Array.isArray(d) ? dsum(d) : 0));
  const best = Math.max(0, ...sums);
  let msg: Msg;
  if (e.first) {
    const name = nameOf(v, e.first);
    msg = {
      pid: e.first,
      ...paOpenFirst(best),
      taunt: e.first === App.me ? taunt('paOpenSelf', null, e.n) : taunt('paOpenOther', { name }, e.n),
      delay: 1100,
    };
  } else {
    const tie = Object.keys(e.d).filter((id) => Array.isArray(e.d[id]) && dsum(e.d[id]) === best);
    const ids = [...tie.filter((id) => id === App.me), ...tie.filter((id) => id !== App.me)];
    const names = listJoin(ids.map((id) => (id === App.me ? PA_UI.me : nameOf(v, id))));
    msg = { text: paOpenTie(names, best, ids[0] === App.me), delay: 1100 };
  }
  if (roll) afterLanding(roll, () => emit(cue, msg));
  else emit(cue, msg);
}

/** Spott-Töpfe je Pech-Moment */
const PECH_POT: Readonly<Record<PaPech, string>> = {
  strike: 'paStrike',
  paschgone: 'paPaschGone',
  tiny: 'paTiny',
  nothing: 'paNothing',
  much: 'paMuch',
};

/** Letzter Pech-Jingle: Zug und Zeitpunkt */
let PECH = { turn: '', at: 0 };

/** Pech-Meldung mit Spott, dazu der Pech-Jingle, wenn er gerade nicht schon lief (paPechJingle) */
function pechMsg(c: LevelCtx, e: LogEntry, k: PaPech, say: { text: string; mine?: string }, own?: string): Msg {
  const pot = own ?? PECH_POT[k];
  const next = paPechJingle(`${c.v.games}:${c.v.pa?.t ?? ''}:${e.p ?? ''}`, Date.now(), PECH);
  if (next) PECH = next;
  return {
    pid: e.p,
    ...say,
    taunt: e.p === App.me ? taunt(`${pot}Self`, null, e.n) : taunt(`${pot}Other`, { name: nameOf(c.v, e.p) }, e.n),
    ...(next ? { sfx: 'jfail_pa' as const } : {}),
  };
}

/**
 * Eintragen: Joker, Serviertes, Bonus, Streichen mit Spruch, sonst der Eintrag. Dazu höchstens ein Moment der Lage. Mit
 * „Wenigste Punkte gewinnen“ loben die Sprüche die Null und spotten über Punkte.
 */
function scoreSay(c: LevelCtx, e: Score): void {
  const { prev, v, fresh } = c;
  const cue = cueOf(e, c);
  const f = PA_FIELD_NAME[e.f] ?? PA_UI.aField;
  const mine = e.p === App.me;
  const name = nameOf(v, e.p);
  const m = paMoment(prev, v, e, fresh);
  const pech = paPech(e, App.me, v, fresh);
  // Mit Ansage daneben: angesagt und gestrichen, eigener Spott
  const { low } = paRules(v);
  const miss = !low && e.pts <= 0 && !e.x && paCalledOf(v.log, e) === e.f;
  const was = e.x
    ? paJokerSay(e.x)
    : e.srv
      ? paServedSay(e.pts, f)
      : miss
        ? paCallMiss(f)
        : e.pts <= 0
          ? paStrike(f)
          : paScored(e.pts, f);
  const spruch = (pot: string): string => (mine ? taunt(`${pot}Self`, null, e.n) : taunt(`${pot}Other`, { name }, e.n));
  if (pech)
    emit(
      PA_PECH_CUE,
      pechMsg(c, e, pech, pech === 'tiny' ? paTinySay(e.pts, f) : was, miss ? 'paCallMiss' : undefined),
    );
  else if (e.x) emit(cue, { pid: e.p, ...was, taunt: spruch(low ? 'paMuch' : 'paJoker') });
  else if (e.srv) emit(cue, { pid: e.p, ...was, taunt: spruch(low ? 'paMuch' : 'paServed') });
  else if (e.pts <= 0) emit(cue, { pid: e.p, ...was, taunt: spruch(low ? 'paZero' : 'paStrike') });
  else if (cue?.level === 'mid')
    emit(cue, { pid: e.p, ...paBonusSay(PA_BONUS), taunt: spruch(low ? 'paMuch' : 'paBonus') });
  else if (m?.k === 'lead') {
    // Führungswechsel und Eintrag in einer Pille, sonst fiele die zweite in die Pause danach
    const s = paScored(e.pts, f);
    const l = paLeadSay(m.pts, m.chase);
    emit(PA_MOMENT_CUE.lead, {
      pid: e.p,
      // „trägt 29 bei Dreierpasch ein, holt auf und führt jetzt mit 32“, ohne Aufholen mit „und“
      text: paScoredLead(s.text, l.text, m.chase),
      mine: paScoredLead(s.mine, l.mine, m.chase),
      taunt: spruch('paLead'),
    });
    return;
  } else emit(cue, { pid: e.p, ...was });
  if (!m || m.k === 'lead') return;
  switch (m.k) {
    case 'stich': {
      const ids = [...m.ids.filter((id) => id === App.me), ...m.ids.filter((id) => id !== App.me)];
      emit(PA_MOMENT_CUE.stich, {
        text: PA_SAY.stich,
        icon: '🎲',
        tone: 'gold',
        sub: esc(
          paStichGo(
            listJoin(ids.map((id) => (id === App.me ? PA_UI.me : nameOf(v, id)))),
            m.pts,
            ids[0] === App.me,
            low,
          ),
        ),
        ms: 2600,
        sfx: 'duel',
      });
      return;
    }
    case 'last':
      emit(PA_MOMENT_CUE.last, {
        text: PA_SAY.last,
        icon: '🏁',
        tone: 'gold',
        sub: leadLine(v, m.lead, true),
        ms: 2400,
      });
      return;
    case 'half':
      // Nach der Pille zum Eintrag, damit beide zu lesen sind
      emit(PA_MOMENT_CUE.half, { text: paHalf(leadLine(v, m.lead, false)), delay: 1900 });
      return;
    default:
      return;
  }
}

/**
 * Wurf, Eintragen und Stechen am Pasch-Tisch (Effekt aus ./index.ts). true: erledigt, der Effekt in ./fx.ts bleibt
 * für diese Arten außen vor, damit nichts doppelt kommt.
 */
export function paSays(c: LevelCtx, e: LogEntry): boolean {
  switch (e.k) {
    case 'paroll':
      rollSay(c, e);
      return true;
    case 'pascore':
      scoreSay(c, e);
      return true;
    case 'pastich':
      // Nur einmal je Schub, und nur wenn noch eine Runde Stechen folgt (cueOf)
      if (c.fresh.find((x) => x.k === 'pastich') === e) emit(cueOf(e, c), { text: PA_SAY.again, delay: 400 });
      return true;
    // Anwürfeln und Ansage: die Meldung kommt von hier, Bild und Klang darf ./fx.ts dazu spielen (false)
    case 'paopen':
      // Nach dem Laden oder in langen Schüben nur das Letzte
      if ([...c.fresh].reverse().find((x) => x.k === 'paopen') === e) openSay(c, e);
      return false;
    case 'pacall': {
      // Die eigene Ansage zeigt der Block, bei anderen eine kleine Pille
      const cue = cueOf(e, c);
      if (cue) emit(cue, { pid: e.p, ...paCallSay(PA_FIELD_NAME[e.f] ?? PA_UI.aField) });
      return false;
    }
    default:
      return false;
  }
}

/** Wie würfelt man hier: Touch mit Bewegungsdaten und eingeschaltetem Schütteln, Touch ohne, Maus */
function howRoll(): 'shake' | 'touch' | 'mouse' {
  if (!window.matchMedia?.('(pointer: coarse)').matches) return 'mouse';
  // In der App erkennt sie selbst das Schütteln (W26)
  return (isApp() || motionAvail()) && prefs().shake ? 'shake' : 'touch';
}

const HINT = { key: '', shown: false, text: '', call: false };

/** Von oben nach unten: das Feld, das diesmal dran ist, sonst leer */
function orderNow(v: View): string {
  const P = v.pa;
  if (!v.rules.pa?.order || !P || P.s) return '';
  const card = P.P[App.me] ?? {};
  const f = (v.rules.pa.short ? PA_SHORT : PA_FIELDS).find((x) => card[x] === undefined);
  return f ? (PA_FIELD_NAME[f] ?? '') : '';
}

/**
 * Mit Ansage: Nach dem ersten eigenen Wurf ohne Ansage einmal je Seitenaufruf erklären, dass erst angesagt wird.
 * Danach sagt es die Ablehnung pa.callFirst, falls jemand trotzdem würfelt.
 */
function callHint(v: View): void {
  const P = v.pa;
  if (HINT.call || !v.rules.pa?.call || !P || P.s || v.phase !== 'play' || turnId(v) !== App.me) return;
  if (P.roll < 1 || paSpent(v, App.me) || P.c) return;
  HINT.call = true;
  const t = P.t;
  setTimeout(() => {
    const w = App.view?.pa;
    if (!w || w.t !== t || w.c || paSpent(App.view!, App.me) || frameOpen()) return;
    emit({ level: 'mid' }, { text: PA_SAY.callFirst });
  }, 1400 + annLeft());
}

/**
 * Nach dem Zeichnen (GameUI.flights): Am Anfang jedes eigenen Zugs, auch beim Anwürfeln und im Stechen, ein Hinweis
 * zum Würfeln in der Spielfläche. Beim ersten Mal je Seitenaufruf ausführlich und mit Meldeton, danach kurz und still.
 */
export function paTurnHint(v: View): void {
  const P = v.pa;
  callHint(v);
  // Das Anwürfeln zählt pa.t mit und setzt es danach auf 0 zurück, deshalb gehört die Art in den Schlüssel
  const key =
    P && v.phase === 'play' && turnId(v) === App.me && P.roll === 0 && P.P[App.me]
      ? `${v.games}:${P.t}:${P.s ? (P.s.k ?? 's') : ''}`
      : '';
  if (key === HINT.key) return;
  HINT.key = key;
  // Gewürfelt oder der Zug ist vorbei: Ein Hinweis, der noch steht, geht mit
  for (const el of document.querySelectorAll<HTMLElement>('#fly .fieldlbl:not(.out)'))
    if (HINT.text && el.textContent === HINT.text) el.classList.add('out');
  if (!key) return;
  // Nach der Pille der Person davor und nach großen Ansagen (Letzte Runde, Stechen). Wer bis dahin schon gewürfelt
  // hat, braucht keinen Hinweis mehr, der ausführliche kommt dann beim nächsten Zug
  setTimeout(() => {
    // Rahmen der App offen (W11): kein Hinweis, auch nicht nachgeholt
    if (HINT.key !== key || frameOpen()) return;
    const first = !HINT.shown;
    HINT.shown = true;
    HINT.text = paRollHint(howRoll(), first, P?.s ? (P.s.k === 'open' ? 'open' : 'stich') : null, orderNow(v));
    emit(first ? { level: 'mid' } : { level: 'small' }, { text: HINT.text, now: true });
  }, 1200 + annLeft());
}

/** Neuer Tisch oder Zeremonie vorbei: Der nächste Zugbeginn meldet sich wieder */
export function paSayReset(): void {
  HINT.key = '';
}

/**
 * Bewegungsdaten früh (Wunsch des Users, W26): iOS fragt nur aus einem Tipp heraus. Beim ersten Tipp irgendwo, auch
 * in der Lobby, sobald Pasch gewählt und Schütteln an ist, mit kurzer Erklärung. In der App nie (./shake.ts).
 */
export function paMotionEarly(): void {
  askOnFirstTap(
    () => App.view?.game === 'pasch' && prefs().shake,
    () => {
      if (motionAsks()) toast(PA_SAY.motion, 3600);
    },
  );
}
