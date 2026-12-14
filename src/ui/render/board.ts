/* Bestenliste: Bilanz am Tisch, das gewählte Spiel zuerst, danach jedes Spiel, das hier schon lief. */
import '../../styles/board.css';
import type { GameKind, View } from '../../game/types';
import { App } from '../app';
import { esc } from '../dom';
import { sheetHTML } from '../dialog';
import { reignHTML } from './marks';
import { GAME_NAME, GAMES } from '../../game/games';
import { playedOf, table } from './board-doc';
import { BOARD_UI } from '../../content/texts/rules-board';
import { TABLE } from '../../content/texts/table';

const MEDALS = ['🥇', '🥈', '🥉'];

/** Ein Spiel als eigener Abschnitt in seiner Farbe. Die Krone gibt es nur beim Spiel, das gerade gewählt ist. */
function section(v: View, g: GameKind, played: number): string {
  const name = `<span class="lbg st-display g-${g}">${GAME_NAME[g]}</span>`;
  const count = played
    ? `<span class="lbn"><span class="st-num">${played}</span> ${BOARD_UI.games(played)}</span>`
    : '';
  const head = `<div class="lbh">${name}${count}</div>`;
  if (!played)
    return `<section class="lbs g-${g}">${head}<p class="lbnone">${BOARD_UI.none(GAME_NAME[g])}</p></section>`;
  const { rows, cols } = table(v, g);
  const ths = cols
    .map((c) => `<span class="lbc" role="columnheader" title="${esc(c.full)}">${esc(c.h)}</span>`)
    .join('');
  const body = rows
    .map((r, i) => {
      const me = r.p.id === App.me;
      const rank =
        i < 3 && r.s.games
          ? `<span class="sr">${i + 1}.</span><span class="lbm" aria-hidden="true">${MEDALS[i]}</span>`
          : `${i + 1}.`;
      const mark = g === v.game ? reignHTML(v, r.p.id) : '';
      const who = `${mark}<span class="lbname">${esc(me ? TABLE.meTile.me : r.p.name)}</span>${r.p.bot ? `<i class="botb">${TABLE.botTag}</i>` : ''}`;
      const cells = cols.map((c) => `<span class="lbv" role="cell" title="${esc(c.full)}">${c.val(r)}</span>`).join('');
      return (
        `<div class="lbr${me ? ' mine' : ''}${i === 0 && r.s.wins ? ' top' : ''}" role="row">` +
        `<span class="lbp" role="cell">${rank}</span><span class="lbw" role="rowheader">${who}</span>${cells}</div>`
      );
    })
    .join('');
  return (
    `<section class="lbs g-${g}">${head}` +
    `<div class="lbt c${cols.length}" role="table" aria-label="${BOARD_UI.table(GAME_NAME[g])}">` +
    `<div class="lbr lbhead" role="row"><span class="lbp" role="columnheader"><span class="sr">${BOARD_UI.place}</span></span>` +
    `<span class="lbw" role="columnheader"><span class="sr">${BOARD_UI.name}</span></span>${ths}</div>${body}</div></section>`
  );
}

export function boardHTML(v: View): string {
  const order = [v.game, ...GAMES.filter((g) => g !== v.game && playedOf(v, g) > 0)];
  const any = order.some((g) => playedOf(v, g) > 0);
  const body = any
    ? `<p class="lead">${BOARD_UI.lead}</p>` + order.map((g) => section(v, g, playedOf(v, g))).join('')
    : '<div class="lbempty"><span class="lbcup st-r4" aria-hidden="true">🏆</span>' +
      `<p class="lbbig st-display">${BOARD_UI.emptyBig}</p>` +
      `<p>${BOARD_UI.empty}</p></div>`;
  return sheetHTML({ kind: `board g-${esc(v.game)}`, title: BOARD_UI.title, body });
}
