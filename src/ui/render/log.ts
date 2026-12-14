import type { LogEntry, View } from '../../game/types';
import { LOG_EMPTY, logText, persp, type LogLine } from '../../content/texts/log';
import { App } from '../app';
import { muted } from '../blocked';
import { cardChip } from '../cards';
import { $, esc } from '../dom';
import { pById } from '../helpers';
import { SEQ } from '../shithead/sequence';
import { ZER } from '../ceremony';
import { LOG_UI } from '../../content/texts/ui-docs';
import { onChatTexts } from '../../content/chat-text';

/** Eine Zeile im Verlauf: CSS-Klasse und HTML (Namen und Texte sind escaped). Die Sätze stehen im Textkatalog. */
export function logLine(v: View, e: LogEntry): LogLine {
  const t = persp({
    me: App.me,
    game: v.game,
    name: (id, fb) => pById(v, id)?.name ?? fb ?? LOG_UI.someone,
    wrap: (s) => '<b>' + esc(s) + '</b>',
    esc,
    card: cardChip,
  });
  return logText(t, e);
}

let lastLogKey = '';
let scrolledOnce = false;

export function resetLog(): void {
  lastLogKey = '';
  scrolledOnce = false;
}

// Chattexte dieses Baus kommen nach (Kurzsprüche, KI-Sprüche): einmal neu zeichnen, sonst bleibt der Text des Absenders
onChatTexts(() => {
  lastLogKey = '';
  if (App.view) renderLog(App.view);
});

/** Verlauf und Chat. Während einer Shithead-Sequenz erscheinen Züge erst, wenn sie zu sehen waren. */
export function renderLog(v: View): void {
  const list = (
    SEQ.busy
      ? v.log.filter((e) => {
          return e.n <= App.seenN || e.k === 'chat';
        })
      : v.log
  ).filter((e) => (!ZER.logN || e.n < ZER.logN || e.k === 'chat') && !muted(v, e));
  const key = (list.length ? list[list.length - 1].n : 0) + ':' + list.length + ':' + App.me;
  const u = $('#unread');
  u.hidden = !App.unread;
  u.textContent = App.unread > 9 ? '9+' : String(App.unread);
  // Die Zahl am Knopf ist für Vorleser versteckt (aria-hidden) und steht stattdessen im Namen
  $('#logfab').setAttribute('aria-label', App.unread ? LOG_UI.fabNew(App.unread) : LOG_UI.fab);
  if (key === lastLogKey) return;
  lastLogKey = key;
  const el = $('#log'),
    near = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  el.innerHTML =
    list
      .map((e) => {
        const l = logLine(v, e);
        return l ? '<div class="e ' + l[0] + '">' + l[1] + '</div>' : '';
      })
      .join('') || '<div class="e sys">' + LOG_EMPTY + '</div>';
  if (near || !scrolledOnce) {
    el.scrollTop = el.scrollHeight;
    scrolledOnce = true;
  }
}
