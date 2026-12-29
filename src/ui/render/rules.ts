import '../../styles/rules.css';
import { DEFAULT_RULES } from '../../game/constants';
import type { GameKind, Rules } from '../../game/types';
import { App } from '../app';
import { esc } from '../dom';
import { CABO_KING_HTML } from '../helpers';
import { legendGrid } from './legend';
import { deviationNotes } from './gamesettings';
import { sheetHTML } from '../dialog';
import { GAME_NAME, GAMES } from '../../game/games';
import { rulesDocOf } from './rules-doc';
import { ZER_UI } from '../../content/texts/ui-core';
import { RULES_UI } from '../../content/texts/rules-board';

/* ---------- Regeln ---------- */
/** Markdown der Regeltexte (nur **fett** und *kursiv*) als HTML. „Spicker-König“ bricht nicht am Bindestrich um. */
const md = (s: string): string =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.+?)\*/g, '<i>$1</i>')
    .replaceAll(ZER_UI.what.cabo, CABO_KING_HTML);
const p = (t: string) => `<p>${md(t)}</p>`;

/** Feste Neigung pro Spiel-Sticker, nie zufällig. */
const TILT: Record<GameKind, string> = {
  schnautz: 'st-l3',
  shithead: 'st-r2',
  durak: 'st-l2',
  cabo: 'st-r3',
  pasch: 'st-l2',
  schocken: 'st-r2',
  romme: 'st-l3',
  maumau: 'st-r2',
  gier: 'st-l3',
  glocke: 'st-r2',
  raus: 'st-l1',
  bunt: 'st-r2',
};

/** Längstes Wort im Spielnamen, danach richtet sich die Schrift am Handy (rules.css). Mehrere Wörter brechen um */
const longest = (name: string): number => Math.max(...name.split(/[ -]/).map((w) => w.length));

/**
 * Regelfenster: Reiter für alle Spiele (auch am Tisch), oben die Kurzübersicht der Karten.
 * Ohne Angabe zeigt es das Spiel am Tisch. Am Tisch gelten für jedes Spiel die Regeln aus der Lobby.
 * Die Texte kommen aus rules-doc.ts, dieselben Daten bekommt die native App.
 */
export function rulesHTML(game?: GameKind): string {
  const v = App.view;
  const g = game ?? v?.game ?? 'schnautz';
  const r: Rules = v ? v.rules : DEFAULT_RULES;
  const doc = rulesDocOf(g, r, v?.game === g);
  const tabs =
    `<div class="rtabs" role="group" aria-label="${RULES_UI.tabs}">` +
    GAMES.map(
      (x) =>
        `<button type="button" class="rtab g-${x} ${TILT[x]}" data-act="rulestab" data-g="${x}" aria-pressed="${g === x}" ` +
        `style="--nl:${longest(GAME_NAME[x])}">` +
        `<span class="rtn">${GAME_NAME[x]}</span>${v?.game === x ? `<span class="rtag">${RULES_UI.here}</span>` : ''}</button>`,
    ).join('') +
    '</div>';
  const jumps: { id: string; label: string }[] = [];
  // Jeder Abschnitt ist ein Sprungziel, für die Leiste oben und für die Sonderregeln (W30)
  const ids = new Map<string, string>();
  // Der erste Absatz ist der Einstieg, darunter Sonderregeln und Übersicht, dann die Abschnitte
  const [first, ...rest] = doc.sections;
  const lead = first?.paragraphs[0];
  const secs = (first ? [{ ...first, paragraphs: first.paragraphs.slice(1) }, ...rest] : []).map((s, i) => {
    const id = `rs-${i}`;
    ids.set(s.title, id);
    if (s.jump) jumps.push({ id, label: s.jump });
    return `<section class="rsec" id="${id}"><h3 tabindex="-1">${esc(s.title)}</h3>${s.paragraphs.map(p).join('')}</section>`;
  });
  const body =
    (lead ? `<p class="lead">${md(lead)}</p>` : '') +
    sonderOf(doc.sonder, g, ids) +
    (doc.glance
      ? `<section class="rsec glance g-${esc(g)}"><h3>${esc(doc.glance.title)}</h3>${legendGrid(g, r)}</section>`
      : '') +
    secs.join('');
  const nav = jumps.length
    ? `<nav class="rjump" aria-label="${RULES_UI.jump}">` +
      jumps.map((j) => `<button type="button" class="rj" data-jump="${j.id}">${esc(j.label)}</button>`).join('') +
      '</nav>'
    : '';
  return sheetHTML({ kind: `rules g-${esc(g)}`, title: RULES_UI.title, head: tabs + nav, body });
}

/** Karte „Sonderregeln“: was am Tisch vom Standard abweicht, je mit kurzem Satz. Leer, wenn nach Standard gespielt wird. */
export function sonderHTML(r: Rules, g: GameKind): string {
  return sonderOf(deviationNotes(r, g), g);
}

/** Mit Sprungzielen ist jede Sonderregel ein Knopf, der zum erklärenden Abschnitt springt (src/ui/dialog.ts) */
function sonderOf(
  notes: { title: string; text: string; section?: string }[],
  g: GameKind,
  ids?: Map<string, string>,
): string {
  const li = (n: (typeof notes)[number]): string => {
    const t = `<b>${md(n.title)}</b> ${md(n.text)}`;
    const id = n.section && ids?.get(n.section);
    return id
      ? `<li><button type="button" class="rsj" data-jump="${id}">${t}<span class="sr">, ${RULES_UI.more(esc(n.section!))}</span></button></li>`
      : `<li>${t}</li>`;
  };
  return notes.length
    ? `<section class="rsec rsonder g-${esc(g)}"><h3>${RULES_UI.house}</h3><ul>${notes.map(li).join('')}</ul></section>`
    : '';
}
