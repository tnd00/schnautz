/*
 * Bunt: Ergebnisblatt für renderSheet (src/ui/render/result.ts), nach jeder Runde und am Ende der Partie. Alles steht
 * in `v.bu`, ein eigenes Ergebnis (`v.result`) gibt es nicht. Oben steht nach einer Runde, wer fertig war, am Ende das
 * Schlusslicht.
 */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { buRules } from '../../game/bunt';
import type { View } from '../../game/types';
import { BU_SHEET } from '../../content/texts/bunt-say';
import { App } from '../app';
import { esc, num } from '../dom';
import { nameOf, pById } from '../helpers';
import { type Sheet, type SheetRow, winHead } from '../render/result';
import { buPerHead } from './logic';
import { sign } from '../sign';
import { taunt } from '../taunts';

const mark = (): string => sign(LOSER_MARK.bunt, LOSER_NAME.bunt);

export function buSheet(v: View): Sheet | null {
  const S = v.bu;
  if (!S?.res || (v.phase !== 'over' && v.phase !== 'end')) return null;
  const { res, sum } = S;
  const nm = (id: string): string => esc(nameOf(v, id));
  const ids = v.players.map((p) => p.id).filter((id) => id in sum);
  const rounds = buRules(v).rounds;
  const over = v.phase === 'over';
  // Der Eintrag am Ende nennt beide, bei geteiltem Platz fehlt er
  const end = over ? v.log.filter((e) => e.k === 'buend').pop() : undefined;
  const lose = end?.k === 'buend' && end.p && end.p in sum ? end.p : null;
  const win = over && v.winner && v.winner in sum ? v.winner : null;
  // Am Ende gilt der Platz des Gastgebers: Bei einer Runde trennt auch die Zahl der Karten
  const place = (id: string): number =>
    (over && num(pById(v, id)?.place)) || 1 + ids.filter((x) => num(sum[x]) < num(sum[id])).length;
  const by = res.by && res.by in sum ? res.by : null;
  const rows = [...ids]
    .sort((a, b) => place(a) - place(b))
    .map((id): SheetRow => ({
      id,
      place: place(id),
      name: nm(id),
      hat: id === lose ? mark() : id === win ? sign('👑') : undefined,
      core: BU_SHEET.core(num(res.pts[id]), num(sum[id]), rounds > 1),
      short: BU_SHEET.short(num(sum[id])),
      tiny: BU_SHEET.tiny(num(sum[id])),
      tone: id === lose ? 'lose' : id === win || (!over && id === by) ? 'win' : undefined,
    }));
  const seed = `bu${v.games}|${S.r}`;
  const shared = { bets: '', rows, cls: 'busheet' };
  // Niemand wurde fertig: Der Grund steht dabei, die Meldung am Tisch ist dann schon weg
  const stop = by ? undefined : v.log.filter((e) => e.k === 'bustop').pop();
  const why = stop?.k === 'bustop' ? BU_SHEET.why(stop.how === 'brake' ? buPerHead(v) : null) : '';
  const withWhy = (lead: string): string => [why, lead].filter(Boolean).join(' ');
  if (!over) {
    const mine = by === App.me;
    const out = v.log.filter((e) => e.k === 'buout').pop();
    const pot = out?.k === 'buout' && out.p === by && out.four ? 'buOutFour' : 'buOut';
    return {
      ...shared,
      icon: by ? sign('🏆') : sign('🤝'),
      title: BU_SHEET.out(by && nm(by), mine),
      lead: withWhy(BU_SHEET.next(Math.max(1, rounds - S.r))),
      key: by,
      taunt: by
        ? {
            text: mine ? taunt(`${pot}Self`, null, seed) : taunt(`${pot}Other`, { name: nameOf(v, by) }, seed),
            good: mine,
          }
        : null,
      next: 'round',
    };
  }
  const times = num(pById(v, lose ?? '')?.stats?.bunt?.lost);
  const name = lose ? nameOf(v, lose) : '';
  const pot = lose === App.me ? 'buLoserSelf' : times >= 2 ? 'buLoserAgain' : 'buLoserOther';
  const head = winHead(v, win, lose ? BU_SHEET.loser(esc(name), lose === App.me) : '');
  return {
    ...shared,
    ...head,
    lead: withWhy(head.lead),
    taunt:
      win === App.me
        ? { text: taunt('buWinSelf', null, seed), good: true }
        : lose
          ? { text: taunt(pot, { name, n: times }, seed), good: false }
          : win
            ? { text: taunt('buWinOther', { name: nameOf(v, win) }, seed), good: false }
            : null,
    next: 'game',
  };
}
