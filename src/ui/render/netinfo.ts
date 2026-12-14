/*
 * Fenster hinter dem Punkt oben: Tischcode mit Link zum Einladen, darunter die Verbindung zum Aufklappen (Rolle,
 * Antwortzeit und wer gerade da ist). Punkt und Code waren früher zwei Knöpfe, jetzt ist es einer.
 */
import { APP_VERSION } from '../../content/version';
import { G } from '../../net/guest';
import { App } from '../app';
import { sheetHTML } from '../dialog';
import { esc } from '../dom';
import { inviteBody } from './invite';
import { NETINFO as T } from '../../content/texts/ui-docs';

const STATE = T.state;

function ago(t: number): string {
  if (!t) return T.never;
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 2 ? T.justNow : T.ago(s);
}

const quality = T.quality;

const row = (k: string, v: string): string => `<div class="nrow"><span>${k}</span><b>${v}</b></div>`;

export function netInfoHTML(): string {
  const v = App.view;
  const host = v?.players.find((p) => p.id === v.host);
  const rows: string[] = [];
  if (App.role === 'host') rows.push(row(T.role, T.roleHost));
  else if (App.role === 'guest') {
    rows.push(row(T.role, T.roleGuest(esc(host?.name ?? T.theHost))));
    if (G.rtt) rows.push(row(T.rtt, `${G.rtt} ms, ${quality(G.rtt)}`));
    rows.push(row(T.pong, ago(G.lastPong)));
  }
  const people = (v?.players ?? []).filter((p) => !p.bot || p.left);
  const bots = (v?.players ?? []).filter((p) => p.bot && !p.left).length;
  const list = people
    .map((p) => {
      const on = p.online && !p.bot;
      const what = p.bot ? T.left : on ? T.online : T.offline;
      return `<li><i class="dot ${on ? 'online' : 'off'}"></i>${esc(p.id === App.me ? T.me : p.name)}<span>${what}</span></li>`;
    })
    .join('');
  return sheetHTML({
    kind: 'netinfo invite',
    title: T.title,
    body:
      (App.code && App.view ? inviteBody() : '') +
      // Zugeklappt steht nur der Status da, damit der Bogen am Handy nicht scrollt
      `<details><summary class="nrow"><h3>${T.conn}</h3><b><i class="dot ${App.net}"></i>${STATE[App.net] ?? App.net}</b></summary>` +
      `<p class="lead">${T.lead}</p>` +
      `<div class="nrows">${rows.join('')}</div>` +
      (list ? `<h3>${T.atTable}</h3><ul class="npeople">${list}</ul>` : '') +
      (bots ? `<p class="nnote">${T.bots(bots)}</p>` : '') +
      '</details>' +
      // Kurzform wie im Changelog (2.7.0 heißt 2.7), ohne ihn ins Startpaket zu holen (src/ui/lazy.ts)
      `<p class="nnote">${T.version} ${esc(APP_VERSION.replace(/\.0$/, ''))}</p>`,
  });
}
