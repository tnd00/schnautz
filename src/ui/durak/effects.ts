import { suitOf } from '../../game/cards';
import { SUIT_SYM } from '../../game/constants';
import type { LogEntry } from '../../game/types';
import { App } from '../app';
import { cardWord } from '../cards';
import { DK_TABLE } from '../../content/texts/table-dk';
import { DK_UI } from '../../content/texts/ui-dk-cb-pa';
import { esc, listJoin, num } from '../dom';
import { boomFx, emit, panelFor, shakePanel } from '../feedback';
import { cueOf, type Cue, type LevelCtx } from '../levels';
import { nameOf } from '../helpers';
import { sfx } from '../sound';
import { shitheadCeremony, zerHold } from '../ceremony';
import { ZER_SHDONE_MS } from '../ceremony-plan';
import { taunt } from '../taunts';

type DkEntry = Extract<LogEntry, { k: `dk${string}` }>;

const isDk = (e: LogEntry): e is DkEntry => e.k.startsWith('dk');

/** Durak: Trumpf am Anfang, Klänge am Tisch, Aufnehmen, Weiterschieben, Fertig und das Ende. */
export function durakEffect(c: LevelCtx, e0: LogEntry): void {
  const { prev, v, seqd } = c;
  if (seqd || !isDk(e0)) return;
  const e = e0;
  const cue = cueOf(e, c);
  const mine = e.p === App.me;
  const N = (id: string | null | undefined, fb?: string) => esc(nameOf(v, id, fb));
  /** Wen etwas trifft, aus Sicht dieses Browsers: dich statt Du. Für Ansagen (HTML, maskiert) */
  const whom = (id: string | null | undefined, fb?: string) => (id === App.me ? DK_UI.whom : N(id, fb));
  /** Dasselbe als reiner Text für floatLabel, das selbst nur textContent setzt */
  const whomText = (id: string | null | undefined, fb?: string) => (id === App.me ? DK_UI.whom : nameOf(v, id, fb));
  const fresh = c.fresh;
  switch (e.k) {
    case 'dkdeal': {
      const s = suitOf(e.trump);
      let sub: string;
      if (e.prev) {
        sub = e.def === App.me ? DK_UI.dealPrevMe : DK_UI.dealPrev(N(e.def));
      } else if (e.rnd) sub = DK_UI.dealRandom(N(e.att), e.att === App.me, whom(e.def));
      else sub = DK_UI.dealLow(N(e.att), e.att === App.me, whom(e.def));
      emit(cue, { text: DK_UI.dealTitle(DK_UI.suit[s]), icon: SUIT_SYM[s], tone: 'gold', sub, sfx: 'trump', ms: 2400 });
      return;
    }
    case 'dkattack':
    case 'dkdefend':
      if (!mine) sfx('card');
      return;
    case 'dktransfer': {
      const to = whomText(e.to, e.tn ?? DK_UI.nextOne);
      emit(cue, {
        pid: e.p,
        ...DK_UI.pushes(to, e.show && cardWord(e.show)),
        icon: '↪️',
        tone: 'red',
        title: DK_TABLE.pushedTitle,
        sub: DK_TABLE.pushedSub(N(e.p, e.name), e.show && cardWord(e.show)),
        sfx: 'transfer',
        taunt: taunt('dkTransferOnMe', { name: nameOf(v, e.p, e.name) }, e.n),
        ms: 1800,
      });
      return;
    }
    case 'dkcatch': {
      const to = whomText(e.to, e.tn);
      shakePanel(e.ok ? e.to : e.p);
      emit(cue, {
        pid: e.p,
        to: e.to,
        ...(e.ok ? DK_UI.caught(to, cardWord(e.c)) : DK_UI.accused(to)),
        icon: '🤥',
        tone: 'red',
        title: DK_UI.caughtTitle,
        sub: DK_UI.caughtSub(N(e.p, e.name), mine, whom(e.to, e.tn), cardWord(e.c)),
        ...(e.ok ? {} : { miss: true }),
        sfx: e.ok ? 'snap' : 'nope',
        ms: 1800,
      });
      return;
    }
    case 'dksix':
      emit(cue, { pid: e.p, ...DK_UI.swapped(cardWord(e.give), cardWord(e.got)), sfx: 'trump' });
      return;
    case 'dktake':
      // Ist der Tisch schon voll, folgt das Aufnehmen sofort, dann sprechen Hinweis und Spruch dort
      emit(cue, {
        pid: e.p,
        text: DK_TABLE.tag.take,
        mine: DK_TABLE.meTag.take,
        taunt: mine ? taunt('dkTakeSelf', null, e.n) : taunt('dkTakeOther', { name: nameOf(v, e.p, e.name) }, e.n),
      });
      return;
    case 'dkpickup': {
      const n = num(e.cnt);
      emit(cue, {
        pid: e.p,
        ...DK_UI.pickup(n),
        sfx: 'take',
        taunt: mine
          ? taunt('dkBigPickupSelf', { n }, e.n)
          : taunt('dkBigPickupOther', { name: nameOf(v, e.p, e.name), n }, e.n),
      });
      deckEmpty(c, e);
      return;
    }
    case 'dkbito':
      emit(cue, {
        pid: e.p,
        ...DK_UI.bito,
        icon: '🛡️',
        tone: 'gold',
        title: DK_UI.bitoBig(N(e.p, e.name), mine),
        sub: DK_UI.bitoSub(num(e.cnt)),
        sfx: 'bito',
        taunt: taunt('dkBitoSelf', null, e.n),
        ms: 1600,
      });
      deckEmpty(c, e);
      return;
    case 'dkout': {
      // Unentschieden: eine Meldung beim Ende statt einer je Platz
      if (fresh.some((x) => x.k === 'dkend' && !x.p)) return;
      // Direkt vor der Zeremonie nur kurz. Teilt sich jemand den Platz, gibt es keinen Siegerjubel
      const toEnd = fresh.some((x) => x.k === 'dkend' && x.p);
      const mates = fresh.flatMap((x) => (x.k === 'dkout' && x.place === e.place && x.p !== e.p ? [x.p] : []));
      const shared = mates.length > 0;
      const solo = e.place === 1 && !shared;
      // Erst die Zeitlupe des letzten Angriffs, dann „… ist fertig!“ und die Enthüllung (src/ui/ceremony.ts)
      if (toEnd) zerHold(v, fresh);
      emit(cue, {
        pid: e.p,
        ...DK_UI.out(num(e.place)),
        icon: solo ? '🥇' : '✅',
        tone: 'gold',
        title: DK_UI.outTitle(N(e.p, e.name), mine),
        sub: shared
          ? DK_TABLE.sharedPlace(num(e.place), listJoin(mates.map((id) => (id === App.me ? DK_UI.withMe : N(id)))))
          : DK_UI.place(num(e.place)),
        taunt: taunt('dkWinSelf', null, e.n),
        ms: toEnd ? ZER_SHDONE_MS : mine ? 2200 : 1600,
      });
      // Allein als Erster raus: eigener Jingle; sonst ein kurzes Fertig (nicht beim Letzten, da folgt die Zeremonie)
      if (mine && solo) setTimeout(() => sfx('jwin_dk'), 200);
      else if (!toEnd) setTimeout(() => sfx('done'), 200);
      return;
    }
    case 'dkend':
      if (prev.phase === 'over' || v.phase !== 'over') return;
      if (e.p) shitheadCeremony(v, e);
      else {
        // Eine Meldung mit den Namen der Letzten, die gleichzeitig fertig wurden, 🤝 an ihren Plätzen
        const outs = fresh.flatMap((x) => (x.k === 'dkout' ? [x] : []));
        const last = Math.max(0, ...outs.map((x) => num(x.place)));
        const ids = outs.filter((x) => x.place === last).flatMap((x) => (x.p ? [x.p] : []));
        const me = ids.includes(App.me);
        const names = [...(me ? [DK_UI.me] : []), ...ids.filter((id) => id !== App.me).map((id) => N(id))];
        ids.forEach((id) => boomFx('🤝', panelFor(id)));
        // Das Ergebnisfenster wartet, bis die Meldungen durch sind
        emit(cue, {
          text: DK_TABLE.tie.title,
          icon: '🤝',
          tone: 'gold',
          sub: names.length > 1 ? DK_TABLE.tie.sub(listJoin(names), me) : DK_UI.noDurak,
          sfx: 'jtie',
          ms: 2600,
          hold: 250,
        });
      }
      return;
  }
}

const MID: Cue = { level: 'mid' };

/**
 * Einmal pro Partie: Der Stapel ist mit diesem Angriff leer geworden. Nur am letzten Ende des Schubs und nicht, wenn
 * die Partie im selben Schub vorbei ist. Mittel, nach dem Hinweis zum Angriff (eine kleine Meldung zugleich).
 */
function deckEmpty(c: LevelCtx, e: LogEntry): void {
  const { prev, v, fresh } = c;
  if (v.phase !== 'play' || !num(prev.dk?.deck) || num(v.dk?.deck)) return;
  if (fresh.filter((x) => x.k === 'dkbito' || x.k === 'dkpickup').at(-1) !== e) return;
  emit(MID, { text: DK_TABLE.deckEmpty, sfx: 'deckempty' });
}
