/*
 * Rausschmiss: Ansagen und Sprüche am Tisch über emit, die Stufe sagt cueOf (src/ui/levels.ts), und die Klänge dazu.
 * Würfel und Figuren sieht man. Gemeldet wird, wer rausfliegt, wer heimkommt und wer beginnt, und immer erst, wenn die
 * Figur dort steht: Die Zeiten kommen aus RA_SHOW wie beim Gastgeber.
 */
import { raShowMs } from '../../game/clock';
import { RA_SHOW } from '../../game/constants';
import type { LogEntry, View } from '../../game/types';
import { raOf } from '../../game/raus';
import { RA_LINE, RA_SAY } from '../../content/texts/raus-say';
import { ffwdInLog } from '../../net/pace';
import { App, watch } from '../app';
import { esc } from '../dom';
import { annLeft, emit, type Msg } from '../feedback';
import { frameOpen } from '../frame-pause';
import { outWait } from '../ceremony';
import { STOP_MS } from '../ceremony-plan';
import { nameOf, turnId } from '../helpers';
import { cueOf, type LevelCtx } from '../levels';
import { sfx } from '../sound';
import { taunt } from '../taunts';
import { raWackeln } from './fx';
import { KLANG, raAnkunft, raHeim } from './klang';
import { RA_MAX_MS, raLeft } from './logic';

const ich = (id: string): boolean => id === App.me;

/** Vorgespult oder nach einem Funkloch zu viel auf einmal: Nichts wartet und nichts klingt, der Stand ist schon da */
const sofort = (c: LevelCtx): boolean => ffwdInLog(c.v.log) || raShowMs(c.fresh) > RA_MAX_MS;
/** Wann im Schub dieser Eintrag beginnt: Davor rollen noch Würfel und laufen Figuren */
const start = (c: LevelCtx, e: LogEntry): number => (sofort(c) ? 0 : raShowMs(c.fresh.filter((x) => x.n < e.n)));
/** So lange läuft die Figur, bis sie jemanden rauswirft oder im Ziel steht */
const lauf = (e: Extract<LogEntry, { k: 'ramove' }>): number => raShowMs([e]) - (e.to ? RA_SHOW.kick : 0);

/** Ein Takt (gewürfelt, weitergezogen, der letzte Zug vor der Krone) ist zu sehen und wird nicht gemeldet */
const meldet = (c: LevelCtx, e: LogEntry): boolean => !!cueOf(e, c) && !cueOf(e, c)!.beat;

/** Klein und mittel warten über `delay`. Groß kennt das nicht, also kommt die ganze Meldung später */
function melde(c: LevelCtx, e: LogEntry, ms: number, m: Msg): void {
  const cue = cueOf(e, c);
  if (!cue || !meldet(c, e)) return;
  if (cue.level !== 'big') return emit(cue, { ...m, delay: 60 + ms, ...(m.sfx ? { sfxIn: ms } : {}) });
  spaeter(c, ms, () => emit(cue, m));
}
/** Nur, wenn dann noch dieselbe Partie läuft */
function spaeter(c: LevelCtx, ms: number, los: () => void): void {
  if (!ms) return los();
  const { code } = App;
  setTimeout(() => App.code === code && App.view?.games === c.v.games && los(), ms);
}

function wurfspruch(v: View, e: Extract<LogEntry, { k: 'ramove' }>): string {
  const to = e.to!;
  // Der zweite in einem Zug zählt mehr als alles andere, dann die Tür, dann die Rache
  if (e.cnt === 2 && !ich(to))
    return ich(e.p) ? taunt('raDoppelSelf', null, e.n) : taunt('raDoppelOther', { name: nameOf(v, e.p) }, e.n);
  const topf = e.rest! <= 6 ? 'raTuer' : e.rache ? 'raRache' : 'raWurf';
  if (ich(to)) return taunt(`${topf}Me`, { name: nameOf(v, e.p) }, e.n);
  return taunt(`${topf}${ich(e.p) ? 'Self' : 'Other'}`, { name: nameOf(v, to) }, e.n);
}

/** Partie, in der die Notbremse schon angekündigt ist */
let warned = '';

/** Notbremse: einmal ansagen, bevor Schluss ist. Danach zählt der Hinweis in der App mit */
function warn(c: LevelCtx): void {
  const { prev, v } = c;
  const left = raLeft(v);
  const key = `${App.code}|${v.games}`;
  if (!left || warned === key || ffwdInLog(v.log)) return;
  warned = key;
  // Nach dem Neuladen mittendrin steht es schon im Hinweis
  if (raLeft(prev)) return;
  spaeter(c, sofort(c) ? 0 : raShowMs(c.fresh), () =>
    emit(
      { level: 'big', beat: true },
      { text: RA_LINE.last(left), title: RA_SAY.soon, sub: esc(RA_SAY.soonSub(left)), ms: 2000 },
    ),
  );
}

/** Der Schluss kommt, wenn die letzte Figur steht, und vor der Krone. Die steht am Web-Tisch gleich danach in der Reihe */
function schluss(c: LevelCtx, e: LogEntry, ms: number): void {
  const los = (): void =>
    emit(cueOf(e, c), { text: RA_SAY.brake, title: RA_SAY.stop, sub: esc(RA_SAY.stopSub), ms: STOP_MS });
  if (watch.scene?.('raus')) return spaeter(c, ms, los);
  if (ms) outWait(ms);
  los();
}

export function raSays(c: LevelCtx, e: LogEntry): void {
  warn(c);
  const { v } = c;
  const ab = start(c, e);
  switch (e.k) {
    case 'raopen':
      return melde(c, e, ab, e.first ? { pid: e.first, ...RA_SAY.begins } : { text: RA_SAY.tied });
    case 'raroll':
      return melde(c, e, sofort(c) ? 0 : ab + RA_SHOW.roll, { pid: e.p, ...RA_SAY.nothing });
    case 'ramove': {
      const ms = sofort(c) ? 0 : ab + lauf(e);
      // Der Klang geht mit der Meldung, sonst spielte sie ihren eigenen Ton dazu
      const klang = sofort(c) ? {} : { sfx: raAnkunft(e) };
      if (!e.to) return melde(c, e, ms, { pid: e.p, ...RA_SAY.home, taunt: heim(v, e.p, e.n), ...klang });
      const text = RA_SAY.kicks(ich(e.p) ? null : nameOf(v, e.p), ich(e.to) ? null : nameOf(v, e.to));
      return melde(c, e, ms, {
        ...{ text, to: e.to, title: RA_SAY.out, sub: esc(text), icon: '🥾', ms: 1500 },
        tone: ich(e.to) ? ('red' as const) : ('gold' as const),
        ...(ich(e.to) ? { me: true as const } : {}),
        taunt: wurfspruch(v, e),
        ...klang,
      });
    }
    case 'rastop':
      return schluss(c, e, ab);
  }
}
const heim = (v: View, id: string, n: number): string =>
  ich(id) ? taunt('raHeimSelf', null, n) : taunt('raHeimOther', { name: nameOf(v, id) }, n);

/** Klänge, am Web-Tisch und in der App dieselben. Rauswurf und Ankunft im Ziel klingen mit ihrer Meldung (raSays) */
export function raKlang(c: LevelCtx, e: LogEntry): void {
  if (sofort(c)) return;
  if (e.k === 'rashake' && !ich(e.p)) {
    raWackeln();
    sfx(KLANG.becher);
  } else if (e.k === 'raroll') spaeter(c, start(c, e), () => sfx(KLANG.wuerfel));
  else if (e.k === 'ramove') {
    const ab = start(c, e);
    const felder = lauf(e) / RA_SHOW.step;
    const ankunft = raAnkunft(e);
    for (let i = 1; i <= felder; i++) {
      const da = i === felder && ankunft;
      if (!da) spaeter(c, ab + i * RA_SHOW.step, () => sfx(KLANG.schritt, KLANG.leise));
      else if (!meldet(c, e))
        spaeter(c, ab + i * RA_SHOW.step, () => {
          sfx(da);
          if (da === KLANG.heim) raHeim();
        });
    }
  }
}

const TIPP = { key: '', text: '', da: new Set<string>() };

/** Nach dem Zeichnen: Je Seitenaufruf ein Satz am Anfang der ersten eigenen Züge, einzeln, denn er steht nur kurz */
export function raTipp(v: View, fresh: readonly LogEntry[]): void {
  const S = raOf(v);
  const key = S && !S.s && v.phase === 'play' && turnId(v) === App.me ? `${v.games}:${S.z}` : '';
  // Wer würfelt, braucht ihn nicht mehr, er läge auf dem Würfel
  if (TIPP.text && (key !== TIPP.key || S?.mid)) {
    for (const el of document.querySelectorAll('#fly .fieldlbl:not(.out)'))
      if (el.textContent === TIPP.text) el.classList.add('out');
    TIPP.text = '';
  }
  if (key === TIPP.key) return;
  TIPP.key = key;
  if (!S || !key) return;
  const text = [...RA_SAY.tips, ...(S.ids.length > 4 ? [RA_SAY.across] : [])].find((t) => !TIPP.da.has(t));
  if (!text) return;
  const ms = raShowMs(fresh);
  setTimeout(
    () => {
      // Schon gewürfelt oder ein Rahmen der App offen: Er kommt beim nächsten Zug
      if (TIPP.key !== key || !App.view || raOf(App.view)?.mid || frameOpen()) return;
      TIPP.da.add(text);
      TIPP.text = text;
      emit({ level: 'mid' }, { text, now: true });
    },
    1200 + annLeft() + (ms > RA_MAX_MS ? 0 : ms),
  );
}
export const raTippReset = (): void => void Object.assign(TIPP, { key: '', text: '' });
