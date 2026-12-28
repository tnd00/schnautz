/* Bildschirme umschalten, Verbindungsanzeige, Einladungslink. */
import { G } from '../net/guest';
import { App, watch, type NetState } from './app';
import { $, $opt } from './dom';
import { toast } from './feedback';
import { UI_TEXT } from '../content/texts/ui-sheets';
import { dealerId, myMoveNow, pById } from './helpers';
import { dlog } from './devlog';
import { bootFor } from './loading';
import { LS } from './storage';
import { hostLook, lookNow, themeColorOf } from './look';
import { GAME_NAME, ruleTags } from '../game/games';
import { musicSync } from './sound';
import { inviteUrl, isApp } from './native';
import { loadGame } from './game-ui';

export type Screen = 'start' | 'wait' | 'lobby' | 'game';

let wake: typeof import('./wake') | undefined;

/** Der Bildschirm, den showScreen zuletzt gezeigt hat */
export let screenNow: Screen = 'start';

export function showScreen(name: Screen): void {
  screenNow = name;
  watch.fn?.();
  // Wer verbindet oder spielt, kommt als Nächstes in die Lobby: Ihr Stück lädt daneben statt erst dann
  if (name === 'wait' || name === 'game') loadGame('lobby', true).catch(() => {});
  // Bildschirm bleibt an: beim Gastgeber ab der Lobby, sonst während der Partie (src/ui/wake.ts lädt nach)
  const awake = name === 'game' || (name === 'lobby' && App.role === 'host');
  if ('wakeLock' in navigator && (awake || wake))
    import('./wake').then(
      (m) => (wake = m).sync(awake),
      () => {},
    );
  (['start', 'wait', 'lobby', 'game'] as const).forEach((s) => {
    $(`#scr-${s}`).hidden = s !== name;
  });
  // Am Tisch passt mobil alles auf einen Bildschirm, ohne Scrollen
  document.body.classList.toggle('ingame', name === 'game');
  musicSync();
  // Ladebildschirm: nur die Rückkehr an den eigenen Platz oder Tisch zeigt ihn über dem Warten (src/ui/loading.ts)
  bootFor(
    name,
    name === 'wait' &&
      (App.role === 'guest' ? G.resume : LS.get<{ code?: unknown } | null>('host', null)?.code === App.code),
  );
  // W59: am Tisch das geteilte Design des Gastgebers, sonst die eigene Wahl
  const v = App.view;
  hostLook(name === 'game' && v && v.host !== App.me ? pById(v, v.host)?.cosm?.design : null);
  // Browserleiste in der Farbe des Grundes (look.ts)
  const h = document.documentElement.dataset;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', themeColorOf(lookNow(), name, h.theme === 'dark', h.kd));
  document.body.classList.toggle('inlobby', name === 'lobby');
  document.body.classList.toggle('onstart', name === 'start');
  if (name !== 'start') document.body.classList.remove('startform');
  // Bestenliste oben in Lobby und am Tisch, zusätzlich im Menü ⋯ wie die Regeln (User 27.11.2026)
  $('#btn-board').hidden = name !== 'lobby' && name !== 'game';
  document.body.classList.toggle('intable', name === 'lobby' || name === 'game');
  const inTable = name === 'lobby' || name === 'game';
  // Das Menü gibt es ab der Lobby, die Startseite hat keine Kopfzeile
  $('#btn-menu').hidden = name === 'wait';
  $('#netchip').hidden = name === 'start';
  // Sonderregeln an: Punkt in der Spielfarbe am Regel-Knopf wie an der Spielkarte (.lgc-dot), das Regelfenster zeigt sie
  const special = inTable && !!v && ruleTags(v.rules, v.game).length > 0;
  const rb = $('#btn-rules');
  rb.className = `iconbtn rulesbtn${special ? ` special g-${v.game}` : ''}`;
  rb.setAttribute('aria-label', special ? UI_TEXT.frame.rulesSpecial : UI_TEXT.frame.rules);
  if (!inTable) {
    $('#brand-name').textContent = 'Schnautz';
    // Das Abzeichen 31 gibt es nur noch am Schnautz-Tisch
    $('#brand-badge').hidden = true;
    $('#menu').hidden = true;
    document.body.classList.remove('logopen', 'emoopen');
    $('#overlay').innerHTML = '';
    App.unread = 0;
  }
}

/** Name des Knopfs oben für Screenreader: Tisch und Stand der Verbindung, sichtbar sind nur Punkt und Code. */
export function labelNet(): void {
  const s = App.net;
  const F = UI_TEXT.frame;
  const state = s === 'online' ? F.online : s === 'off' ? F.off : F.wait;
  $('#netchip').setAttribute('aria-label', F.net(App.code, state));
}

export function setNet(s: NetState): void {
  if (App.net !== s) dlog('net', `Netz ${s}`);
  App.net = s;
  watch.fn?.();
  $('#netdot').className = `dot ${s}`;
  $('#nettext').textContent =
    s === 'online' ? UI_TEXT.frame.online : s === 'off' ? UI_TEXT.frame.off : UI_TEXT.frame.waitDots;
  labelNet();
  if (s === 'online') G.downSince = 0;
  else if (!G.downSince) G.downSince = Date.now();
  $('#netbar').hidden = !(App.role === 'guest' && App.view && s !== 'online');
}

export function setWait(text: string, sub = ''): void {
  $('#wait-text').textContent = text;
  $('#wait-sub').textContent = sub;
}

export const shareLink = (): string => inviteUrl(App.code, location.href, isApp());

export function copyLink(): void {
  const link = shareLink();
  const done = () => {
    toast(UI_TEXT.frame.copied);
    const b = $opt('#btn-copy');
    const l = b?.querySelector('.lc-l');
    if (b && l) {
      b.classList.add('done');
      l.textContent = UI_TEXT.frame.copiedBtn;
      setTimeout(() => {
        b.classList.remove('done');
        l.textContent = UI_TEXT.frame.copyBtn;
      }, 1800);
    }
  };
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(link).then(done, () => {
      fallbackCopy(link);
      done();
    });
  } else {
    fallbackCopy(link);
    done();
  }
}

/** Für ältere Browser und unsichere Kontexte ohne Clipboard-API. */
function fallbackCopy(text: string): void {
  const t = document.createElement('textarea');
  t.value = text;
  document.body.appendChild(t);
  t.select();
  try {
    document.execCommand('copy');
  } catch {
    /* dann eben nicht */
  }
  t.remove();
}

/** Im Tab-Titel anzeigen, wenn man dran ist und gerade woanders ist. */
export function updateTitle(): void {
  const v = App.view;
  const yourTurn = v && (myMoveNow(v) || (v.phase === 'choose' && dealerId(v) === App.me)) && document.hidden;
  document.title = `${yourTurn ? `${UI_TEXT.frame.turn} · ` : ''}${GAME_NAME[v?.game ?? 'schnautz']} · ${UI_TEXT.frame.tabEnd}`;
}
