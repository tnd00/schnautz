import { CB_POWER } from '../../content/texts/common';
import { CB_UI } from '../../content/texts/status-cb';
import { CB_KAMI, CB_PENALTY, CB_RESET_AT, CB_RESET_TO, CB_ROUNDS } from '../../game/constants';
import type { LogEntry } from '../../game/types';
import { haptic } from '../a11y/haptic';
import { ffwdInLog } from '../../net/pace';
import { App } from '../app';
import { esc, num } from '../dom';
import { type Announcement, emit, shakePanel } from '../feedback';
import { cueOf, type LevelCtx } from '../levels';
import { nameOf } from '../helpers';
import { sfx } from '../sound';
import { shitheadCeremony, zerPointe } from '../ceremony';
import { taunt } from '../taunts';
import { CBK } from '../render/cabo';

type CbEntry = Extract<LogEntry, { k: `cb${string}` }>;

const isCb = (e: LogEntry): e is CbEntry => e.k.startsWith('cb');

/** Cabo: Rundenbeginn, Klänge am Tisch, Cabo-Ruf, Spionieren und Blindtausch, Schnappen, Abrechnung, Krönung. */
export function caboEffect(c: LevelCtx, e0: LogEntry): void {
  const { prev, v, fresh } = c;
  if (!isCb(e0)) return;
  const e = e0;
  const cue = cueOf(e, c);
  const mine = e.p === App.me;
  const N = (id: string | null | undefined, fb?: string) => esc(nameOf(v, id, fb));
  /** Name nach „bei“ oder „mit“ als reiner Text, nur für floatLabel (setzt textContent, maskiert selbst) */
  const toWhom = (id: string | null | undefined, fb?: string) => (id === App.me ? CB_UI.toMe : nameOf(v, id, fb));
  // Endet die Partie im selben Schub, wartet alles Kleine bis nach der Krönung
  const ending = fresh.some((x) => x.k === 'cbend');
  switch (e.k) {
    case 'cbdeal': {
      // Den Austeilklang spielt schon das Austeilen selbst (src/ui/apply.ts)
      const first = e.r === 1;
      emit(cue, {
        text: first ? CB_UI.dealTitle : CB_UI.round(num(e.r), v.rules.cb?.rounds ? CB_ROUNDS : undefined),
        icon: '🃏',
        tone: 'gold',
        sub:
          CB_UI.dealSub(first, N(e.start), e.start === App.me) +
          (e.five ? ` ${CB_UI.five(N(e.five), e.five === App.me)}` : ''),
        ms: first || e.five ? 2600 : 1800,
      });
      return;
    }
    case 'cblook':
      if (mine) sfx('peek');
      return;
    case 'cbdraw':
      if (!mine) sfx('draw');
      if (!mine && e.from === 'pile') emit(cue, { pid: e.p, text: CB_UI.takesPile });
      return;
    case 'cbswap': {
      if (!mine) sfx('swap');
      if (!e.ok) {
        shakePanel(e.p);
        emit(cue, { pid: e.p, ...CB_UI.swapFail, sfx: 'nope' });
      } else if (e.slots > 1) emit(cue, { pid: e.p, ...CB_UI.swapMany(e.slots) });
      return;
    }
    case 'cbdiscard':
      if (!mine) sfx('card');
      if (e.power) {
        emit(cue, { pid: e.p, ...CB_UI.may(CB_POWER[e.power].may) });
      }
      return;
    case 'cbpeek':
      if (mine) sfx('peek');
      else {
        sfx('flip', 0.6);
        emit(cue, { pid: e.p, text: CB_UI.peeks(e.at ?? 0) });
      }
      return;
    case 'cbspy':
      if (mine) return;
      // Gilt es mir, klopft es (sfx unten), sonst nur ein leises Umdrehen
      if (e.to !== App.me) sfx('flip', 0.6);
      emit(cue, {
        pid: e.p,
        to: e.to,
        text: CB_UI.spies(toWhom(e.to, e.tn), e.at ?? 0),
        sfx: e.to === App.me ? 'knock' : undefined,
        taunt: taunt('cbSpyOnMe', { name: nameOf(v, e.p, e.name) }, e.n),
      });
      return;
    case 'cbking':
      if (mine) return;
      if (e.to !== App.me) sfx('flip', 0.6);
      emit(cue, {
        pid: e.p,
        to: e.to,
        text: CB_UI.kingLooks(toWhom(e.to, e.tn), e.at ?? 0, e.oat ?? 0),
        sfx: e.to === App.me ? 'knock' : undefined,
        taunt: taunt('cbSpyOnMe', { name: nameOf(v, e.p, e.name) }, e.n),
      });
      return;
    case 'cbblind': {
      // Welche Plätze, ist öffentlich (die Rücken fliegen sichtbar), die Karten selbst bleiben verdeckt
      const at = (o: string, id: number) => (v.cb?.P[o]?.findIndex((s) => s.id === id) ?? -1) + 1;
      const [i, j] = [at(e.from ?? e.p ?? '', e.id), at(e.to, e.oid)];
      CBK.trail?.(v, e);
      // Mit dem König (Hausregel) nach dem Ansehen, also nicht blind. Die große Einblendung hat ihren Zweck erfüllt
      if (mine) document.querySelector('#fly .cbspy')?.remove();
      emit(cue, {
        pid: e.p,
        to: e.from === App.me ? e.from : e.to,
        ...(e.from
          ? CB_UI.swapsAmong(toWhom(e.from, e.fn), i, toWhom(e.to, e.tn), j)
          : CB_UI.swaps(!e.king, toWhom(e.to, e.tn), i, j)),
        sfx: 'swap',
        // Die Sprüche sagen teils „blind“ und „mit dir getauscht“
        taunt: e.king || e.from ? undefined : taunt('cbBlindOnMe', { name: nameOf(v, e.p, e.name) }, e.n),
      });
      if ((e.to === App.me || e.from === App.me) && !mine) {
        shakePanel(App.me);
        haptic('mid');
      }
      return;
    }
    case 'cbcabo': {
      sfx('cabo');
      if (!mine) shakePanel(e.p);
      const t = mine ? taunt('cbCaboSelf', null, e.n) : taunt('cbCaboOther', { name: nameOf(v, e.p, e.name) }, e.n);
      emit(cue, {
        pid: e.p,
        ...CB_UI.calls,
        icon: '📣',
        tone: 'red',
        sub: CB_UI.callSub,
        taunt: t,
        ms: 2400,
      });
      return;
    }
    case 'cbsnap': {
      // Fremd geschnappt (Hausregel): bei wem
      const to = e.to ? toWhom(e.to, e.tn) : '';
      if (e.ok) {
        emit(cue, { pid: e.p, to: e.to, ...CB_UI.snap(to), sfx: 'snap' });
        if (e.to === App.me && !mine) {
          shakePanel(App.me);
          haptic('mid');
        }
      } else {
        shakePanel(e.p);
        emit(cue, {
          pid: e.p,
          ...CB_UI.snapFail(to),
          miss: true,
          sfx: 'nope',
          taunt: e.to ? undefined : taunt('cbSnapFailSelf', null, e.n),
        });
      }
      return;
    }
    case 'cbround': {
      // Kurz vorab, das Ergebnisfenster danach zeigt alles genau
      let icon = '🃏';
      let title: string = CB_UI.deckEmpty;
      let tone: Announcement['tone'] = '';
      let sub: string = CB_UI.deckEmptySub;
      if (e.kami) {
        icon = '💥';
        title = CB_UI.kamiTitle;
        tone = 'red';
        sub = CB_UI.kamiSub(N(e.kami), e.kami === App.me, CB_KAMI);
      } else if (e.caller) {
        icon = e.ok ? '🎯' : '🙈';
        title = e.ok ? CB_UI.callOk : CB_UI.callFailTitle;
        tone = e.ok ? 'gold' : 'red';
        sub = e.ok
          ? CB_UI.okLead(N(e.caller), e.caller === App.me)
          : CB_UI.failLead(N(e.caller), e.caller === App.me, CB_PENALTY);
      }
      // Stapel leer ohne Rufer: einmal für alle, noch vor der Zählshow
      if (!e.kami && !e.caller) sfx('deckempty');
      const kami = (): void => {
        sfx('bomb');
        // Letzte Runde: im Platzhalter der Krönung, damit die Pointe vor Krone und Revanche steht
        if (ending && zerPointe({ icon, tone, title, sub })) return;
        emit(cue, { text: title, icon, tone, sub, ms: ending ? 1600 : 2200, hold: 300 });
      };
      // Live zu Ende gespielt: die Zählshow deckt auf, Stempel oder Kamikaze ist ihre Pointe (src/ui/cabo/kino.ts)
      if (prev.phase === 'play' && prev.games === v.games && CBK.show?.(v, e, kami)) return;
      if (e.kami) kami();
      else {
        if (e.caller) setTimeout(() => sfx(e.ok === (e.caller === App.me) ? 'jround_w' : 'jround_l'), 250);
        emit(cue, { text: title, icon, tone, sub, ms: ending ? 1600 : 2200, hold: 300 });
      }
      return;
    }
    case 'cbreset': {
      // Nach der Zählshow, sonst nähme es ihre Pointe vorweg. emit spielt sfx sofort, der Klang wartet deshalb selbst
      const delay = 400 + (CBK.left?.() ?? 0);
      if (cue) setTimeout(() => sfx('reset'), delay);
      emit(cue, {
        pid: e.p,
        ...CB_UI.reset(CB_RESET_AT, CB_RESET_TO),
        delay,
      });
      // Das Blatt wartet auf sie wie auf jede andere kleine Meldung am Rundenende (holdForSmall)
      if (cue && v.phase === 'end' && !ffwdInLog(v.log))
        App.holdUntil = Math.max(App.holdUntil, Date.now() + delay + 1900);
      return;
    }
    case 'cbend': {
      if (prev.phase === 'over' || v.phase !== 'over') return;
      const crown = (): void => {
        if (e.p) shitheadCeremony(v, e);
        else {
          emit(cue, {
            text: CB_UI.tie,
            icon: '🤝',
            tone: 'gold',
            sub: CB_UI.tieSub,
            ms: 2600,
            hold: 250,
            sfx: 'jtie',
          });
        }
      };
      // Erst nach der Zählshow der letzten Runde. Die Krönung wartet selbst (src/ui/ceremony.ts, revealDelayOf),
      // damit sie vor der Revanche-Ansage in der Warteschlange steht
      const wait = e.p ? 0 : (CBK.left?.() ?? 0);
      if (!wait) crown();
      else
        setTimeout(() => {
          const now = App.view;
          if (now?.game === 'cabo' && now.games === v.games && now.phase === 'over') crown();
        }, wait);
      return;
    }
    default:
      return;
  }
}
