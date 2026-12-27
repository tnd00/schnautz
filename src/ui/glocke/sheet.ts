/* Klingelstreich: Ergebnisblatt für renderSheet (src/ui/render/result.ts), nur am Ende der Partie, Runden gibt es keine */
import { glPlaces } from '../../game/glocke';
import type { View } from '../../game/types';
import { GL_SHEET, GL_UI } from '../../content/texts/glocke-say';
import { App } from '../app';
import { esc, num } from '../dom';
import { nameOf, pById } from '../helpers';
import type { Sheet, SheetRow } from '../render/result';
import { sign } from '../sign';
import { taunt } from '../taunts';
import { cardsOf, endOf, glOf, isOut } from './logic';

const mark = (): string => sign('🚪', GL_UI.loser);

export function glSheet(v: View): Sheet | null {
  const S = glOf(v);
  if (!S || v.phase !== 'over') return null;
  const place = glPlaces(S);
  const ids = v.players.map((p) => p.id).filter((id) => id in place);
  const nm = (id: string): string => esc(nameOf(v, id));
  const end = endOf(v);
  const lose = end?.p && end.p in place ? end.p : null;
  const win = v.winner && v.winner in place ? v.winner : null;
  const rows = [...ids]
    .sort((a, b) => place[a] - place[b])
    .map((id): SheetRow => ({
      id,
      place: place[id],
      name: nm(id),
      hat: id === lose ? mark() : id === win ? sign('👑') : undefined,
      core: isOut(v, id) ? GL_SHEET.out : GL_SHEET.core(cardsOf(v, id)),
      short: isOut(v, id) ? GL_SHEET.out : GL_SHEET.short(cardsOf(v, id)),
      tone: id === lose ? 'lose' : id === win ? 'win' : undefined,
    }));
  const seed = `gl${v.games}|${S.t}`;
  const times = num(pById(v, lose ?? '')?.stats?.glocke?.lost);
  const name = lose ? nameOf(v, lose) : '';
  const pot = lose === App.me ? 'glLoserSelf' : times >= 2 ? 'glLoserAgain' : 'glLoserOther';
  return {
    ...{ bets: '', rows, cls: 'glsheet' },
    icon: lose === App.me ? mark() : win ? sign('🏆') : sign('🤝'),
    title: lose ? GL_SHEET.loser(esc(name), lose === App.me) : GL_SHEET.noLoser,
    lead: win ? GL_SHEET.wins(nm(win), win === App.me, cardsOf(v, win)) : GL_SHEET.tie,
    key: lose,
    taunt:
      win === App.me
        ? { text: taunt('glWinSelf', null, seed), good: true }
        : lose
          ? { text: taunt(pot, { name, n: times }, seed), good: false }
          : win
            ? { text: taunt('glWinOther', { name: nameOf(v, win) }, seed), good: false }
            : null,
    next: 'game',
  };
}
