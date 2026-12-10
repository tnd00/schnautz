/* Bestenliste: Bilanz am Tisch, das gewählte Spiel zuerst, danach jedes Spiel, das hier schon lief. */
import '../../styles/board.css';
import type { GameKind, View } from '../../game/types';
import { App } from '../app';
import { esc } from '../dom';
import { sheetHTML } from '../dialog';
import { reignHTML } from './marks';
import { GAME_NAME, GAMES } from '../../game/games';
import { playedOf, table } from './board-doc';

const MEDALS = ['🥇', '🥈', '🥉'];

/** Ein Spiel als eigener Abschnitt in seiner Farbe. Die Krone gibt es nur beim Spiel, das gerade gewählt ist. */
function section(v: View, g: GameKind, played: number): string {
  const name = `<span class="lbg st-display g-${g}">${GAME_NAME[g]}</span>`;
  const count = played
    ? `<span class="lbn"><span class="st-num">${played}</span> ${played === 1 ? 'Partie' : 'Partien'}</span>`
    : '';
  const head = `<div class="lbh">${name}${count}</div>`;
  if (!played)
    return `<section class="lbs g-${g}">${head}<p class="lbnone">Noch keine Partie ${GAME_NAME[g]} fertig.</p></section>`;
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
      const who = `${mark}<span class="lbname">${esc(me ? 'Du' : r.p.name)}</span>${r.p.bot ? '<i class="botb">KI</i>' : ''}`;
      const cells = cols.map((c) => `<span class="lbv" role="cell" title="${esc(c.full)}">${c.val(r)}</span>`).join('');
      return (
        `<div class="lbr${me ? ' mine' : ''}${i === 0 && r.s.wins ? ' top' : ''}" role="row">` +
        `<span class="lbp" role="cell">${rank}</span><span class="lbw" role="rowheader">${who}</span>${cells}</div>`
      );
    })
    .join('');
  return (
    `<section class="lbs g-${g}">${head}` +
    `<div class="lbt c${cols.length}" role="table" aria-label="Bestenliste ${GAME_NAME[g]}">` +
    `<div class="lbr lbhead" role="row"><span class="lbp" role="columnheader"><span class="sr">Platz</span></span>` +
    `<span class="lbw" role="columnheader"><span class="sr">Name</span></span>${ths}</div>${body}</div></section>`
  );
}

export function boardHTML(v: View): string {
  const order = [v.game, ...GAMES.filter((g) => g !== v.game && playedOf(v, g) > 0)];
  const any = order.some((g) => playedOf(v, g) > 0);
  const body = any
    ? '<p class="lead">Zählt alle fertigen Partien, seit dieser Tisch offen ist.</p>' +
      order.map((g) => section(v, g, playedOf(v, g))).join('')
    : '<div class="lbempty"><span class="lbcup st-r4" aria-hidden="true">🏆</span>' +
      '<p class="lbbig st-display">Noch blitzeblank.</p>' +
      '<p>Noch keine Partie fertig, also darf hier noch keiner angeben. Nach der ersten steht fest, wer prahlen darf und wer sich was anhören muss.</p></div>';
  return sheetHTML({ kind: `board g-${esc(v.game)}`, title: 'Bestenliste', body });
}
