import { CB_POWER } from '../../content/texts/common';
import { CB_KAMI, CB_PENALTY, CB_RESET_AT, CB_RESET_TO } from '../../game/constants';
import type { LogEntry } from '../../game/types';
import { haptic } from '../a11y/haptic';
import { App } from '../app';
import { esc, num } from '../dom';
import { type Announcement, emit, shakePanel } from '../feedback';
import { cueOf, type LevelCtx } from '../levels';
import { nameOf, vb } from '../helpers';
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
  const toWhom = (id: string | null | undefined, fb?: string) => (id === App.me ? 'dir' : nameOf(v, id, fb));
  // Endet die Partie im selben Schub, wartet alles Kleine bis nach der Krönung
  const ending = fresh.some((x) => x.k === 'cbend');
  switch (e.k) {
    case 'cbdeal': {
      // Den Austeilklang spielt schon das Austeilen selbst (src/ui/apply.ts)
      const first = e.r === 1;
      emit(cue, {
        text: first ? 'Cabo!' : `Runde ${num(e.r)}`,
        icon: '🃏',
        tone: 'gold',
        sub:
          (first ? 'Wenig Punkte gewinnen. ' : '') +
          'Sieh dir zwei deiner Karten an und merk sie dir gut. ' +
          `${N(e.start)}${vb(e.start, ' fängst', ' fängt')} an.`,
        ms: first ? 2600 : 1800,
      });
      return;
    }
    case 'cblook':
      if (mine) sfx('peek');
      return;
    case 'cbdraw':
      if (!mine) sfx('draw');
      if (!mine && e.from === 'pile') emit(cue, { pid: e.p, text: 'nimmt von der Ablage' });
      return;
    case 'cbswap': {
      if (!mine) sfx('swap');
      if (!e.ok) {
        shakePanel(e.p);
        emit(cue, { pid: e.p, text: 'greift daneben, Strafkarte!', mine: 'greifst daneben, Strafkarte!', sfx: 'nope' });
      } else if (e.slots > 1)
        emit(cue, { pid: e.p, text: `wirft ${e.slots} gleiche ab`, mine: `wirfst ${e.slots} gleiche ab` });
      return;
    }
    case 'cbdiscard':
      if (!mine) sfx('card');
      if (e.power) {
        const may = CB_POWER[e.power].may;
        emit(cue, { pid: e.p, text: `darf ${may}`, mine: `darfst ${may}` });
      }
      return;
    case 'cbpeek':
      if (mine) sfx('peek');
      else {
        sfx('flip', 0.6);
        emit(cue, { pid: e.p, text: 'schaut sich eine Karte an' });
      }
      return;
    case 'cbspy':
      if (mine) return;
      // Gilt es mir, klopft es (sfx unten), sonst nur ein leises Umdrehen
      if (e.to !== App.me) sfx('flip', 0.6);
      emit(cue, {
        pid: e.p,
        text: `spioniert bei ${toWhom(e.to, e.tn)}`,
        sfx: e.to === App.me ? 'knock' : undefined,
        taunt: taunt('cbSpyOnMe', { name: nameOf(v, e.p, e.name) }, e.n),
      });
      return;
    case 'cbking':
      if (mine) return;
      if (e.to !== App.me) sfx('flip', 0.6);
      emit(cue, {
        pid: e.p,
        text: `sieht sich je eine Karte bei sich und ${toWhom(e.to, e.tn)} an`,
        sfx: e.to === App.me ? 'knock' : undefined,
        taunt: taunt('cbSpyOnMe', { name: nameOf(v, e.p, e.name) }, e.n),
      });
      return;
    case 'cbblind': {
      // Welche Plätze, ist öffentlich (die Rücken fliegen sichtbar), die Karten selbst bleiben verdeckt
      const at = (o: string, id: number) => (v.cb?.P[o]?.findIndex((s) => s.id === id) ?? -1) + 1;
      const [i, j] = [at(e.p ?? '', e.id), at(e.to, e.oid)];
      const pos = i && j ? ` (${i}. gegen ${j}.)` : '';
      CBK.trail?.(v, e);
      // Mit dem König (Hausregel) nach dem Ansehen, also nicht blind. Die große Einblendung hat ihren Zweck erfüllt
      const how = e.king ? '' : ' blind';
      if (mine) document.querySelector('#fly .cbspy')?.remove();
      emit(cue, {
        pid: e.p,
        text: `tauscht${how} mit ${toWhom(e.to, e.tn)}${pos}`,
        mine: `tauschst${how} mit ${toWhom(e.to, e.tn)}${pos}`,
        sfx: 'swap',
        // Die Sprüche sagen teils „blind“
        taunt: e.king ? undefined : taunt('cbBlindOnMe', { name: nameOf(v, e.p, e.name) }, e.n),
      });
      if (e.to === App.me && !mine) {
        shakePanel(App.me);
        haptic('mid');
      }
      return;
    }
    case 'cbcabo': {
      sfx('knock');
      setTimeout(() => sfx('duel'), 250);
      if (!mine) shakePanel(e.p);
      const t = mine ? taunt('cbCaboSelf', null, e.n) : taunt('cbCaboOther', { name: nameOf(v, e.p, e.name) }, e.n);
      emit(cue, {
        pid: e.p,
        text: 'ruft Cabo!',
        mine: 'rufst Cabo!',
        icon: '📣',
        tone: 'red',
        sub: 'Alle anderen haben noch einen Zug.',
        taunt: t,
        ms: 2400,
      });
      return;
    }
    case 'cbsnap': {
      // Fremd geschnappt (Hausregel): bei wem
      const at = e.to ? ` bei ${toWhom(e.to, e.tn)}` : '';
      if (e.ok) {
        emit(cue, { pid: e.p, text: `schnappt${at}!`, mine: `schnappst${at}!`, sfx: 'snap' });
        if (e.to === App.me && !mine) {
          shakePanel(App.me);
          haptic('mid');
        }
      } else {
        shakePanel(e.p);
        emit(cue, {
          pid: e.p,
          text: `schnappt${at} daneben, Strafkarte!`,
          mine: `schnappst${at} daneben, Strafkarte!`,
          sfx: 'nope',
          taunt: e.to ? undefined : taunt('cbSnapFailSelf', null, e.n),
        });
      }
      return;
    }
    case 'cbround': {
      // Kurz vorab, das Ergebnisfenster danach zeigt alles genau
      let icon = '🃏';
      let title = 'Stapel leer!';
      let tone: Announcement['tone'] = '';
      let sub = 'Alle Karten auf den Tisch.';
      if (e.kami) {
        icon = '💥';
        title = 'Kamikaze!';
        tone = 'red';
        sub = `${N(e.kami)}${vb(e.kami, ' hast', ' hat')} zwei Damen und zwei schwarze Könige. Alle anderen bekommen ${CB_KAMI}.`;
      } else if (e.caller) {
        icon = e.ok ? '🎯' : '🙈';
        title = e.ok ? 'Cabo geschafft!' : 'Cabo daneben!';
        tone = e.ok ? 'gold' : 'red';
        sub = e.ok
          ? `${N(e.caller)}${vb(e.caller, ' hattest', ' hatte')} am wenigsten.`
          : `${N(e.caller)}${vb(e.caller, ' bekommst', ' bekommt')} ${CB_PENALTY} Strafpunkte obendrauf.`;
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
        text: `landet genau auf ${CB_RESET_AT} und fällt auf ${CB_RESET_TO}`,
        mine: `landest genau auf ${CB_RESET_AT} und fällst auf ${CB_RESET_TO}`,
        delay,
      });
      return;
    }
    case 'cbend': {
      if (prev.phase === 'over' || v.phase !== 'over') return;
      const crown = (): void => {
        if (e.p) shitheadCeremony(v, e);
        else {
          emit(cue, {
            text: 'Unentschieden!',
            icon: '🤝',
            tone: 'gold',
            sub: 'Vorne liegen mehrere gleichauf. Diesmal gibt es keinen neuen Cabo-König.',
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
