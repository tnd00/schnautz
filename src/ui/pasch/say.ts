/*
 * Pasch: Ansagen, Hinweise und Sprüche am Tisch, gleiche Stellen und Stufen wie bei den Kartenspielen (Abgleich mit
 * Cabo und Shithead). Alles läuft über emit, die Stufe sagt cueOf (src/ui/levels.ts) oder PA_MOMENT_CUE
 * (./moments.ts). `paSays` übernimmt Wurf, Eintragen und Stechen aus dem Effekt (./index.ts), `paTurnHint` sagt
 * nach dem Zeichnen am eigenen Zugbeginn, wie man würfelt, `paMotionEarly` holt die Erlaubnis für Bewegungsdaten
 * beim ersten Tipp, sobald Pasch gewählt ist. Texte in src/content/texts/pasch-say.ts, Töpfe in taunts/pasch.json.
 */
import { PA_BONUS } from '../../game/constants';
import type { LogEntry, View } from '../../game/types';
import { PA_FIELD_NAME } from '../../content/texts/common';
import {
  PA_SAY,
  paBonusSay,
  paNothingSay,
  paHalf,
  paJokerSay,
  paLeadLine,
  paLeadSay,
  paRollHint,
  paScored,
  paStichGo,
  paStichRoll,
  paStrike,
  paTinySay,
} from '../../content/texts/pasch-say';
import type { Msg } from '../feedback';
import { confetti } from '../animations';
import { App } from '../app';
import { esc, listJoin, reduceMotion } from '../dom';
import { annLeft, emit, toast } from '../feedback';
import { nameOf, turnId } from '../helpers';
import { cueOf, paRollKind, type LevelCtx, type PaPech } from '../levels';
import { prefs } from '../prefs';
import { taunt } from '../taunts';
import { flightMs } from './dice3d';
import { PA_MOMENT_CUE, PA_PECH_CUE, paMoment, paPech, paPechJingle, type PaLead } from './moments';
import { askOnFirstTap, motionAvail, motionAsks } from './shake';

type Roll = Extract<LogEntry, { k: 'paroll' }>;
type Score = Extract<LogEntry, { k: 'pascore' }>;

/** Eine Meldung erst, wenn die Würfel liegen: so lange wie der längste Flug */
const afterLanding = (e: Roll, f: () => void): void => {
  if (reduceMotion()) return f();
  setTimeout(f, flightMs(e.fl?.v ?? 50, 4));
};

/** „Lena führt mit 180, 23 vor Tahna.“ für Halbzeit und letzte Runde, `html` maskiert die Namen */
function leadLine(v: View, L: PaLead, html: boolean): string {
  const nm = (id: string): string => (html ? esc(nameOf(v, id)) : nameOf(v, id));
  const ids = [...L.ids.filter((id) => id === App.me), ...L.ids.filter((id) => id !== App.me)];
  return paLeadLine(
    listJoin(ids.map((id) => (id === App.me ? 'Du' : nm(id)))),
    ids.length === 1 && ids[0] === App.me,
    L.pts,
    L.gap,
    L.next ? (L.next === App.me ? 'dir' : nm(L.next)) : '',
  );
}

/** Wurf: Pasch groß mit Konfetti und Jingle (auch im Stechen), große Straße mittel, Full House und Stechwurf klein,
 * nach dem dritten Wurf ohne Gescheites Spott. Alles erst, wenn die Würfel liegen. */
function rollSay(c: LevelCtx, e: Roll): void {
  const pech = paPech(e, App.me, c.v, c.fresh);
  if (pech) return afterLanding(e, () => emit(PA_PECH_CUE, pechMsg(c, e, pech, paNothingSay)));
  const cue = cueOf(e, c);
  if (!cue) return;
  const mine = e.p === App.me;
  const name = nameOf(c.v, e.p);
  const kind = paRollKind(e.d);
  const pasch = e.d.every((x) => x === e.d[0]);
  const msg: Msg = pasch
    ? {
        pid: e.p,
        ...PA_SAY.pasch,
        icon: '🎲',
        tone: 'gold',
        ms: 1800,
        sfx: 'jpasch',
        taunt: mine ? taunt('paPaschSelf', null, e.n) : taunt('paPaschOther', { name }, e.n),
      }
    : e.s
      ? { pid: e.p, ...paStichRoll(e.d.reduce((a, b) => a + b, 0)) }
      : { pid: e.p, ...(kind === 'large' ? PA_SAY.large : PA_SAY.full) };
  afterLanding(e, () => {
    emit(cue, msg);
    // Konfetti wie bei der Pasch-Krönung (Partyfarben, keine Limette), dazu ein paar Würfel
    if (pasch && cue.level === 'big') confetti({ n: 70, extra: [{ ch: '🎲', n: 6 }] });
  });
}

/** Spott-Töpfe je Pech-Moment */
const PECH_POT: Readonly<Record<PaPech, string>> = {
  strike: 'paStrike',
  paschgone: 'paPaschGone',
  tiny: 'paTiny',
  nothing: 'paNothing',
};

/** Letzter Pech-Jingle: Zug und Zeitpunkt */
let PECH = { turn: '', at: 0 };

/** Pech-Meldung mit Spott, dazu der Pech-Jingle, wenn er gerade nicht schon lief (paPechJingle) */
function pechMsg(c: LevelCtx, e: LogEntry, k: PaPech, say: { text: string; mine?: string }): Msg {
  const pot = PECH_POT[k];
  const next = paPechJingle(`${c.v.games}:${c.v.pa?.t ?? ''}:${e.p ?? ''}`, Date.now(), PECH);
  if (next) PECH = next;
  return {
    pid: e.p,
    ...say,
    taunt: e.p === App.me ? taunt(`${pot}Self`, null, e.n) : taunt(`${pot}Other`, { name: nameOf(c.v, e.p) }, e.n),
    ...(next ? { sfx: 'jfail_pa' as const } : {}),
  };
}

/** Eintragen: Joker, Bonus, Streichen mit Spruch, sonst der Eintrag. Dazu höchstens ein Moment der Lage. */
function scoreSay(c: LevelCtx, e: Score): void {
  const { prev, v, fresh } = c;
  const cue = cueOf(e, c);
  const f = PA_FIELD_NAME[e.f] ?? 'ein Feld';
  const mine = e.p === App.me;
  const name = nameOf(v, e.p);
  const m = paMoment(prev, v, e, fresh);
  const pech = paPech(e, App.me, v, fresh);
  if (pech) emit(PA_PECH_CUE, pechMsg(c, e, pech, pech === 'tiny' ? paTinySay(e.pts, f) : paStrike(f)));
  else if (e.x)
    emit(cue, {
      pid: e.p,
      ...paJokerSay(e.x),
      taunt: mine ? taunt('paJokerSelf', null, e.n) : taunt('paJokerOther', { name }, e.n),
    });
  else if (e.pts <= 0)
    emit(cue, {
      pid: e.p,
      ...paStrike(f),
      taunt: mine ? taunt('paStrikeSelf', null, e.n) : taunt('paStrikeOther', { name }, e.n),
    });
  else if (cue?.level === 'mid')
    emit(cue, {
      pid: e.p,
      ...paBonusSay(PA_BONUS),
      taunt: mine ? taunt('paBonusSelf', null, e.n) : taunt('paBonusOther', { name }, e.n),
    });
  else if (m?.k === 'lead') {
    // Führungswechsel und Eintrag in einer Pille, sonst fiele die zweite in die Pause danach
    const s = paScored(e.pts, f);
    const l = paLeadSay(m.pts, m.chase);
    emit(PA_MOMENT_CUE.lead, {
      pid: e.p,
      // „trägt 29 bei Dreierpasch ein, holt auf und führt jetzt mit 32“, ohne Aufholen mit „und“
      text: `${s.text}${m.chase ? ',' : ' und'} ${l.text}`,
      mine: `${s.mine}${m.chase ? ',' : ' und'} ${l.mine}`,
      taunt: mine ? taunt('paLeadSelf', null, e.n) : taunt('paLeadOther', { name }, e.n),
    });
    return;
  } else emit(cue, { pid: e.p, ...paScored(e.pts, f) });
  if (!m || m.k === 'lead') return;
  switch (m.k) {
    case 'stich': {
      const ids = [...m.ids.filter((id) => id === App.me), ...m.ids.filter((id) => id !== App.me)];
      emit(PA_MOMENT_CUE.stich, {
        text: PA_SAY.stich,
        icon: '🎲',
        tone: 'gold',
        sub: esc(paStichGo(listJoin(ids.map((id) => (id === App.me ? 'Du' : nameOf(v, id)))), m.pts)),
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
    default:
      return false;
  }
}

/** Wie würfelt man hier: Touch mit Bewegungsdaten und eingeschaltetem Schütteln, Touch ohne, Maus */
function howRoll(): 'shake' | 'touch' | 'mouse' {
  if (!window.matchMedia?.('(pointer: coarse)').matches) return 'mouse';
  return motionAvail() && prefs().shake ? 'shake' : 'touch';
}

const HINT = { key: '', shown: false, text: '' };

/**
 * Nach dem Zeichnen (GameUI.flights): Am Anfang jedes eigenen Zugs, auch im Stechen, ein Hinweis zum Würfeln in der
 * Spielfläche. Beim ersten Mal je Seitenaufruf ausführlich und mit Meldeton, danach kurz und still.
 */
export function paTurnHint(v: View): void {
  const P = v.pa;
  const key = P && v.phase === 'play' && turnId(v) === App.me && P.roll === 0 && P.P[App.me] ? `${v.games}:${P.t}` : '';
  if (key === HINT.key) return;
  HINT.key = key;
  // Gewürfelt oder der Zug ist vorbei: Ein Hinweis, der noch steht, geht mit
  for (const el of document.querySelectorAll<HTMLElement>('#fly .fieldlbl:not(.out)'))
    if (HINT.text && el.textContent === HINT.text) el.classList.add('out');
  if (!key) return;
  // Nach der Pille der Person davor und nach großen Ansagen (Letzte Runde, Stechen). Wer bis dahin schon gewürfelt
  // hat, braucht keinen Hinweis mehr, der ausführliche kommt dann beim nächsten Zug
  setTimeout(() => {
    if (HINT.key !== key) return;
    const first = !HINT.shown;
    HINT.shown = true;
    HINT.text = paRollHint(howRoll(), first, !!P?.s);
    emit(first ? { level: 'mid' } : { level: 'small' }, { text: HINT.text });
  }, 1200 + annLeft());
}

/** Neuer Tisch oder Zeremonie vorbei: Der nächste Zugbeginn meldet sich wieder */
export function paSayReset(): void {
  HINT.key = '';
}

/**
 * Bewegungsdaten früh (Wunsch des Users): iOS fragt nur aus einem Tipp heraus. Beim ersten Tipp irgendwo, sobald
 * Pasch gewählt ist (Lobby oder Tisch, Gastgeber und Gast) und Schütteln an ist, mit kurzer Erklärung.
 */
export function paMotionEarly(): void {
  askOnFirstTap(
    () => App.view?.game === 'pasch' && prefs().shake,
    () => {
      if (motionAsks()) toast(PA_SAY.motion, 3600);
    },
  );
}
