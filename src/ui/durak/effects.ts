import { suitOf } from '../../game/cards';
import { SUIT_SYM } from '../../game/constants';
import type { LogEntry } from '../../game/types';
import { App } from '../app';
import { DK_TABLE } from '../../content/texts/table-dk';
import { esc, listJoin, num } from '../dom';
import { boomFx, emit, panelFor } from '../feedback';
import { cueOf, type Cue, type LevelCtx } from '../levels';
import { nameOf, vb } from '../helpers';
import { sfx } from '../sound';
import { shitheadCeremony, zerHold } from '../ceremony';
import { ZER_SHDONE_MS } from '../ceremony-plan';
import { taunt } from '../taunts';

type DkEntry = Extract<LogEntry, { k: `dk${string}` }>;

const isDk = (e: LogEntry): e is DkEntry => e.k.startsWith('dk');

const SUIT_NAME: Readonly<Record<string, string>> = { C: 'Kreuz', S: 'Pik', H: 'Herz', D: 'Karo' };

/** Durak: Trumpf am Anfang, Klänge am Tisch, Aufnehmen, Weiterschieben, Fertig und das Ende. */
export function durakEffect(c: LevelCtx, e0: LogEntry): void {
  const { prev, v, seqd } = c;
  if (seqd || !isDk(e0)) return;
  const e = e0;
  const cue = cueOf(e, c);
  const mine = e.p === App.me;
  const N = (id: string | null | undefined, fb?: string) => esc(nameOf(v, id, fb));
  /** Wen etwas trifft, aus Sicht dieses Browsers: dich statt Du. Für Ansagen (HTML, maskiert) */
  const whom = (id: string | null | undefined, fb?: string) => (id === App.me ? 'dich' : N(id, fb));
  /** Dasselbe als reiner Text für floatLabel, das selbst nur textContent setzt */
  const whomText = (id: string | null | undefined, fb?: string) => (id === App.me ? 'dich' : nameOf(v, id, fb));
  const cards = (n: number) => `${n} ${n === 1 ? 'Karte' : 'Karten'}`;
  const fresh = c.fresh;
  switch (e.k) {
    case 'dkdeal': {
      const s = suitOf(e.trump);
      let sub: string;
      if (e.prev) {
        sub =
          e.def === App.me
            ? 'Du warst zuletzt Durak. Rate mal, wer zuerst angegriffen wird.'
            : `${N(e.def)} war zuletzt Durak und wird zuerst angegriffen.`;
      } else if (e.rnd)
        sub = `Niemand hat Trumpf, das Los entscheidet: ${N(e.att)}${vb(e.att, ' greifst', ' greift')} ${whom(e.def)} an.`;
      else
        sub = `${N(e.att)}${vb(e.att, ' hast', ' hat')} den kleinsten Trumpf und${vb(e.att, ' greifst', ' greift')} ${whom(e.def)} an.`;
      emit(cue, { text: `Trumpf ist ${SUIT_NAME[s]}`, icon: SUIT_SYM[s], tone: 'gold', sub, sfx: 'trump', ms: 2400 });
      return;
    }
    case 'dkattack':
    case 'dkdefend':
      if (!mine) sfx('card');
      return;
    case 'dktransfer': {
      const to = whomText(e.to, e.tn ?? 'den Nächsten');
      emit(cue, {
        pid: e.p,
        text: `schiebt weiter an ${to}`,
        mine: `schiebst weiter an ${to}`,
        icon: '↪️',
        tone: 'red',
        title: DK_TABLE.pushedTitle,
        sub: DK_TABLE.pushedSub(N(e.p, e.name)),
        sfx: 'transfer',
        taunt: taunt('dkTransferOnMe', { name: nameOf(v, e.p, e.name) }, e.n),
        ms: 1800,
      });
      return;
    }
    case 'dktake':
      // Ist der Tisch schon voll, folgt das Aufnehmen sofort, dann sprechen Hinweis und Spruch dort
      emit(cue, {
        pid: e.p,
        text: 'nimmt auf',
        mine: 'nimmst auf',
        taunt: mine ? taunt('dkTakeSelf', null, e.n) : taunt('dkTakeOther', { name: nameOf(v, e.p, e.name) }, e.n),
      });
      return;
    case 'dkpickup': {
      const n = num(e.cnt);
      emit(cue, {
        pid: e.p,
        text: `nimmt ${cards(n)}`,
        mine: `nimmst ${cards(n)}`,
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
        text: 'wehrt alles ab',
        mine: 'wehrst alles ab',
        icon: '🛡️',
        tone: 'gold',
        title: `Bito! ${N(e.p, e.name)}${vb(e.p, ' wehrst', ' wehrt')} alles ab.`,
        sub: `${num(e.cnt)} Karten gehen auf den Bito-Stapel.`,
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
        text: `ist fertig auf Platz ${num(e.place)}`,
        mine: `bist fertig auf Platz ${num(e.place)}`,
        icon: solo ? '🥇' : '✅',
        tone: 'gold',
        title: N(e.p, e.name) + vb(e.p, ' bist fertig!', ' ist fertig!'),
        sub: shared
          ? DK_TABLE.sharedPlace(num(e.place), listJoin(mates.map((id) => (id === App.me ? 'dir' : N(id)))))
          : `Platz ${num(e.place)}.`,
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
        const names = [...(me ? ['Du'] : []), ...ids.filter((id) => id !== App.me).map((id) => N(id))];
        ids.forEach((id) => boomFx('🤝', panelFor(id)));
        // Das Ergebnisfenster wartet, bis die Meldungen durch sind
        emit(cue, {
          text: DK_TABLE.tie.title,
          icon: '🤝',
          tone: 'gold',
          sub: names.length > 1 ? DK_TABLE.tie.sub(listJoin(names), me) : 'Diesmal gibt es keinen Durak.',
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
