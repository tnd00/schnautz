// Englischer Zwilling: gamesettings-sheet.en.ts, Logik dort gleich halten
/*
 * Einstellungen eines Spiels als Bogen in #modal: Regeln als Schalter, Leben oder Zielpunkte und die Zeit pro Zug.
 * Der Gastgeber kann alles ändern, Gäste sehen dieselben Zeilen gesperrt, Abweichungen vom Standard markiert.
 * Nachgeladen über gamesettings.ts, das die Lobby bei jeder neuen Ansicht aufruft. Geht die Partie los oder schließt
 * der Tisch, verschwindet der Bogen von selbst. Die Listener für change und input hängen in events.ts am document.
 */
import { openTurnSecs, TURN_SECS, turnDefault } from '../../game/constants';
import type { GameKind, Rules, View } from '../../game/types';
import { GAME_NAME } from '../../game/games';
import { App } from '../app';
import { sheetHTML } from '../dialog';
import { $opt, esc, num } from '../dom';
import { pById } from '../helpers';
import { MARK } from '../gamestickers';
import { sym } from '../symbols';
import {
  deckLabel,
  deviations,
  ICON_MINUS,
  ICON_PLUS,
  ruleDefs,
  ruleNote,
  svg,
  turnLabel,
  turnText,
  type RuleDef,
} from './gamesettings';
import { extraDef, timeTitle, turnSub } from './gamesettings-doc';

const ICON_LOCK = svg(
  '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
  2,
);

/* ---------- Zeilen im Bogen ---------- */

/** Kleiner Aufkleber an Zeilen, die vom Standard abweichen. Nur bei Gästen, der Gastgeber sieht es am Schalter. */
const DEV_TAG = '<span class="rdev">anders</span>';
const dis = (edit: boolean): string => (edit ? '' : ' disabled');

function switchRow(d: RuleDef, edit: boolean): string {
  const dev = d.on !== d.def;
  return (
    `<label class="rrow${dev ? ' dev' : ''}"><span class="rl"><span class="rt">${d.label}${dev && !edit ? DEV_TAG : ''}</span>` +
    `<small>${d.sub}</small></span>` +
    `<input type="checkbox" class="switch" data-${d.attr}="${d.key}"${d.on ? ' checked' : ''}${dis(edit && !d.lock)}></label>`
  );
}

/** Zahlen und Auswahl, die es nur in einem Spiel gibt (extraDef): Leben bei Schnautz, Zielpunkte bei Cabo. */
function extraRow(r: Rules, g: GameKind, edit: boolean, flip: boolean): string {
  const d = extraDef(r, g);
  if (!d) return '';
  const dev = d.value !== d.def;
  const head =
    `<div class="rrow${dev ? ' dev' : ''}"><span class="rl"><span class="rt">${d.title}${dev && !edit ? DEV_TAG : ''}</span>` +
    `<small>${d.sub}</small></span>`;
  if (d.key === 'lives')
    return (
      head +
      `<div class="stepper" role="group" aria-label="${d.title}">` +
      `<button class="stp" data-act="lives" data-d="-1" aria-label="ein Leben weniger"${dis(edit)}>${ICON_MINUS}</button>` +
      `<b class="st-num snum${flip ? ' st-flip' : ''}">${num(d.value)}</b>` +
      `<button class="stp" data-act="lives" data-d="1" aria-label="ein Leben mehr"${dis(edit)}>${ICON_PLUS}</button></div></div>`
    );
  const act = {
    'dk.deck': 'dkdeck',
    'cb.target': 'cbtarget',
    'sc.halves': 'schalves',
    'ro.rounds': 'rorounds',
    'mm.rounds': 'mmrounds',
    'gi.goal': 'gigoal',
    'gl.hauls': 'glhauls',
    'ra.figs': 'rafigs',
    'bu.rounds': 'burounds',
  }[d.key];
  const btn = (n: number) =>
    `<button class="st-num seg${d.value === n ? ' on' : ''}" data-act="${act}" data-v="${n}" aria-pressed="${d.value === n}"${dis(edit && !d.lock)}>${d.key === 'cb.target' ? num(n) : deckLabel(n)}</button>`;
  return head + `<div class="segs" role="group" aria-label="${d.title}">${d.options.map(btn).join('')}</div></div>`;
}

function timeRow(r: Rules, g: GameKind, edit: boolean): string {
  const s = r.turnSecs;
  const i = Math.max(0, TURN_SECS.indexOf(s));
  const dev = s !== turnDefault(g);
  // W62: am offenen Tisch nur die drei Stufen, sie liegen in TURN_SECS hintereinander
  const steps = r.open ? openTurnSecs(g) : TURN_SECS;
  const [lo, hi] = [TURN_SECS.indexOf(steps[0]), TURN_SECS.indexOf(steps[steps.length - 1])];
  return (
    `<div class="rrow rtime${dev ? ' dev' : ''}"><span class="rt">${timeTitle(g)}${dev && !edit ? DEV_TAG : ''}</span>` +
    `<input type="range" class="range" min="${lo}" max="${hi}" step="1" value="${i}" data-range="turnSecs" ` +
    `aria-label="${timeTitle(g)}" aria-valuetext="${turnText(s, g)}"${dis(edit)}>` +
    `<b class="st-num tval" id="tval">${turnLabel(s, g)}</b><small id="tsub">${turnSub(s, g)}</small></div>`
  );
}

export function bodyHTML(r: Rules, g: GameKind, edit: boolean, flip: boolean): string {
  const note = ruleNote(g);
  return (
    `<div class="rlist">${extraRow(r, g, edit, flip)}${ruleDefs(r, g)
      .map((d) => switchRow(d, edit))
      .join('')}${timeRow(r, g, edit)}</div>` +
    (note
      ? `<div class="rgame"><h3 class="rs-h">Bei ${GAME_NAME[g]} gilt immer</h3><p class="rnote">${note}</p></div>`
      : '')
  );
}

/* ---------- Bogen öffnen und mitziehen ---------- */

/** Was zuletzt im Bogen stand: Neu gezeichnet wird nur, wenn sich etwas geändert hat. */
const GS = { g: '' as GameKind | '', html: '', lives: 0 };

// Nur der Spiel-Bogen trägt data-g, „Bedienung“ und „Design“ nutzen dieselben Zeilen (.gset) und bleiben unberührt
const paper = (): HTMLElement | null => $opt('#modal .paper.gset[data-g]');

/** Kopfzeile unter dem Titel: Gäste erfahren, warum sie nichts schalten können. */
function headHTML(v: View, edit: boolean): string {
  if (edit) return '';
  const host = pById(v, v.host)?.name ?? 'Der Gastgeber';
  return `<p class="gset-note">${ICON_LOCK}Nur ${esc(host)} kann das ändern.</p>`;
}

const ICON_RESET = svg('<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4.5h4.5"/>', 2.4);

/** Zurücksetzen links neben dem Kreuz, nur für den Gastgeber. Gesperrt, solange alles nach Standard ist. */
function resetHTML(r: Rules, g: GameKind, edit: boolean): string {
  if (!edit) return '';
  const same = !deviations(r, g).length;
  return (
    `<button type="button" class="dlg-tool gsreset" data-act="gsreset" data-g="${esc(g)}" ` +
    `aria-label="Auf Standard zurücksetzen" title="Auf Standard zurücksetzen"${same ? ' disabled' : ''}>${ICON_RESET}</button>`
  );
}

/** Öffnet den Bogen für ein Spiel. Gäste sehen immer das gewählte Spiel. */
export function openGameSettings(v: View, g: GameKind): void {
  const edit = App.role === 'host';
  const game = edit ? g : v.game;
  const html = bodyHTML(v.rules, game, edit, false);
  GS.g = game;
  GS.html = html;
  GS.lives = v.rules.lives;
  const box = $opt('#modal');
  if (!box) return;
  box.innerHTML = sheetHTML({
    kind: `gset g-${esc(game)}${edit ? '' : ' ro'}`,
    title: GAME_NAME[game],
    badge: `<span class="gset-mark" aria-hidden="true">${sym(MARK[game])}</span>`,
    tools: resetHTML(v.rules, game, edit),
    head: headHTML(v, edit),
    body: html,
  });
  box.querySelector('.paper')?.setAttribute('data-g', game);
}

/** Welches Bedienelement den Fokus hat, als Selektor, damit es nach dem Neuzeichnen wieder gefunden wird. */
function focusKey(el: Element | null): string {
  if (!(el instanceof HTMLElement)) return '';
  for (const a of [
    'shrule',
    'dkrule',
    'cbrule',
    'parule',
    'scrule',
    'rorule',
    'mmrule',
    'girule',
    'rarule',
    'burule',
    'rule',
    'range',
  ]) {
    const val = el.dataset[a];
    if (val) return `[data-${a}="${val}"]`;
  }
  const act = el.dataset.act;
  if (!act) return '';
  const extra = el.dataset.d ? `[data-d="${el.dataset.d}"]` : el.dataset.v ? `[data-v="${el.dataset.v}"]` : '';
  return `[data-act="${act}"]${extra}`;
}

/**
 * Bei jeder neuen Ansicht in der Lobby: offenen Bogen auf den neuen Stand bringen. Nur der Inhalt wird neu
 * geschrieben, damit Kopf, Fokus und Scrollstand bleiben. Hat der Gastgeber das Spiel gewechselt, kommt der Bogen
 * des neuen Spiels.
 */
export function syncGameSettings(v: View): void {
  const p = paper();
  if (!p) return;
  if (p.dataset.g !== v.game) {
    // Der Gastgeber öffnet den Bogen erst nach dem Wechsel, Gäste folgen immer dem gewählten Spiel
    openGameSettings(v, v.game);
    return;
  }
  const edit = App.role === 'host';
  // Zurücksetzen gibt es nur, solange etwas vom Standard abweicht. Hatte der Knopf den Fokus, geht er ans Kreuz
  const reset = p.querySelector<HTMLButtonElement>('.gsreset');
  if (reset) {
    const same = !deviations(v.rules, v.game).length;
    if (same && document.activeElement === reset)
      p.querySelector<HTMLElement>('.dlg-x')?.focus({ preventScroll: true });
    reset.toggleAttribute('disabled', same);
  }
  const flip = !!GS.lives && GS.lives !== v.rules.lives;
  const html = bodyHTML(v.rules, v.game, edit, false);
  if (html === GS.html) return;
  const body = p.querySelector<HTMLElement>('.dlg-body');
  if (!body) return;
  const key = body.contains(document.activeElement) ? focusKey(document.activeElement) : '';
  const top = body.scrollTop;
  body.innerHTML = bodyHTML(v.rules, v.game, edit, flip);
  GS.html = html;
  GS.lives = v.rules.lives;
  body.scrollTop = top;
  if (key) body.querySelector<HTMLElement>(key)?.focus({ preventScroll: true });
}

/** Geht die Partie los oder schließt der Tisch, ist die Lobby weg und mit ihr der Bogen. */
function watchLobby(): void {
  const lob = $opt('#scr-lobby');
  if (!lob) return;
  new MutationObserver(() => {
    if (!lob.hidden) return;
    const p = paper();
    const box = $opt('#modal');
    if (p && box) box.innerHTML = '';
  }).observe(lob, { attributes: true, attributeFilter: ['hidden'] });
}

if (typeof document !== 'undefined') watchLobby();
