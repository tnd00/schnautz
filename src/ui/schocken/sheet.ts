/*
 * Schocken: Ergebnisblatt für renderSheet (src/ui/render/result.ts), am Ende einer Hälfte und der Partie. Alles steht
 * offen in `v.sc`, ein eigenes Ergebnis (`v.result`) gibt es nicht. Am Partieende steht oben, wer verloren hat, wie bei
 * Shithead und Durak, die Krone hat ihre eigene Zeile.
 */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import type { View } from '../../game/types';
import { SC_SHEET } from '../../content/texts/schocken-say';
import schockTaunts from '../../content/taunts/schocken.json' with { type: 'json' };
import { App } from '../app';
import { esc, listJoin, num } from '../dom';
import { nameOf } from '../helpers';
import type { Sheet, SheetRow } from '../render/result';
import { rival, SC } from './logic';
import { sign } from '../sign';
import { LAZY_SCREEN, taunt } from '../taunts';

// Töpfe für Blatt, Zeremonie und Meldungen: kommen mit diesem Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, schockTaunts.screen);

const hat = (): string => sign(LOSER_MARK.schocken, LOSER_NAME.schocken);

export function scSheet(v: View): Sheet | null {
  const S = v.sc;
  // Erst gehen die Becher hoch, dann steht da, wer verloren hat
  if (!S || SC.show || (v.phase !== 'over' && v.phase !== 'end')) return null;
  const nm = (id: string): string => esc(nameOf(v, id));
  const ids = v.players.map((p) => p.id).filter((id) => id in S.P);
  const over = v.phase === 'over';
  if (!over) {
    // Die Hälfte ist verloren, wo alle Deckel liegen
    const lo = S.lost.at(-1) ?? null;
    const same = S.half === 2;
    const rows = [...ids]
      .sort((a, b) => num(S.P[b]) - num(S.P[a]) || num(S.got[b]) - num(S.got[a]))
      .map((id): SheetRow => ({
        id,
        place: null,
        name: nm(id),
        hat: id === lo ? hat() : undefined,
        core: SC_SHEET.got(num(S.got[id])),
        short: SC_SHEET.gotShort(num(S.got[id])),
        tone: id === lo ? 'lose' : undefined,
      }));
    const mine = lo === App.me;
    return {
      icon: hat(),
      title: lo ? SC_SHEET.half(nm(lo), mine, S.half) : '',
      lead: same ? SC_SHEET.toFinal(listJoin(S.lost.map(nm)), rival(S.lost, nm), ids.length > 2) : SC_SHEET.nextHalf,
      key: lo,
      taunt: lo
        ? {
            text: mine
              ? taunt('scHalfSelf', null, `sh${v.games}${S.half}`)
              : taunt('scHalfOther', { name: nameOf(v, lo) }, `sh${v.games}${S.half}`),
            good: false,
          }
        : null,
      bets: '',
      rows,
      next: 'round',
      cls: 'scsheet',
    };
  }
  const place = (id: string): number => num(v.players.find((p) => p.id === id)?.place) || ids.length;
  const order = [...ids].sort((a, b) => place(a) - place(b));
  const loser = order.at(-1) ?? null;
  const win = v.winner && ids.includes(v.winner) ? v.winner : null;
  const lost = new Set(S.lost);
  const rows = order.map((id): SheetRow => {
    const got = num(S.got[id]);
    return {
      id,
      place: place(id),
      name: nm(id),
      hat: id === loser ? hat() : id === win ? sign('👑') : undefined,
      core: [SC_SHEET.got(got), id === loser ? SC_SHEET.lost : lost.has(id) ? SC_SHEET.lostHalf : '']
        .filter(Boolean)
        .join(' · '),
      short: SC_SHEET.gotShort(got),
      tone: id === loser ? 'lose' : id === win ? 'win' : undefined,
    };
  });
  const seed = `sc${v.games}`;
  const times = num(v.players.find((p) => p.id === loser)?.stats?.schocken?.lost);
  const name = loser ? nameOf(v, loser) : '';
  return {
    icon: loser === App.me ? hat() : sign('🏆'),
    title: loser ? SC_SHEET.loser(esc(name), loser === App.me) : '',
    lead: win ? SC_SHEET.wins(nm(win), win === App.me, num(S.got[win])) : SC_SHEET.tie,
    key: loser,
    taunt: !loser
      ? null
      : win === App.me
        ? { text: taunt('scWinSelf', null, seed), good: true }
        : {
            text:
              loser === App.me
                ? taunt('scLoserSelf', null, seed)
                : times >= 2
                  ? taunt('scLoserAgain', { name, n: times }, seed)
                  : taunt('scLoserOther', { name }, seed),
            good: false,
          },
    bets: '',
    rows,
    next: 'game',
    cls: 'scsheet',
  };
}
