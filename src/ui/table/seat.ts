/*
 * Baustein Platz (Plan 2.8 Abschnitt 8, geruest.md 3.4 und 3.6): eine Gegnerkachel aus einem SeatModel. Zustände stehen
 * in `data-st`, daneben bleiben die alten Klassen als Haken (turn, out, offline). Slots sind fertiges HTML, ihre Hüllen
 * `tb-body` und `tb-count` stehen mit `display: contents` (table.css), damit Legacy gleich bleibt.
 */
import { TABLE } from '../../content/texts/table';
import { UI_TEXT } from '../../content/texts/ui-sheets';
import { App } from '../app';
import { avatarImg } from '../pics';
import { cardHTML } from '../cards';
import { esc } from '../dom';
import { ink } from '../ink';
import { seatDeckAttrs } from '../look';
import type { Player } from '../../game/types';
import type { SeatModel, TagModel } from './types';

/** Denkpünktchen hinter einem Etikett */
export const THINKING = '<span class="thinking"><i></i><i></i><i></i></span>';

/** Zustände, die zusätzlich als alte Klasse an der Kachel stehen */
const OLD_ST = new Set(['turn', 'out', 'offline']);

/** Etikett am Platz. Ohne Etikett ein unsichtbarer Platzhalter, damit die Kachel ihre Höhe behält. */
export function tagHTML(t: TagModel | null): string {
  if (!t) return '<span class="tag" style="visibility:hidden" aria-hidden="true">.</span>';
  return (
    `<span class="tag${t.cls ? ` ${t.cls}` : ''}" data-k="${t.kind}"${t.title ? ` title="${esc(t.title)}"` : ''}>` +
    `${[t.sign ?? []]
      .flat()
      .map((i) => ink(i))
      .join('')}${esc(t.text)}${t.think ? THINKING : ''}</span>`
  );
}

/** KI-Zeichen vor dem Namen */
const BOT = `<i class="botb" title="${TABLE.bot}">${UI_TEXT.bot}</i>`;
/** KI-Zeichen als kleines Quadrat, so groß wie Krone oder 💩, wenn beide sich ein Feld teilen */
const BOT_SQ = `<i class="botb sq" title="${TABLE.bot}">${UI_TEXT.bot}</i>`;
/**
 * W69: Premium-Abzeichen hinter dem Namen (Siegel mit Krone, Form in feedback.css), sehen alle. Der Vorleser liest es als
 * Bild „Premium“, an der Gegnerkachel (`label` falsch) nennt es stattdessen der Satz am Platz, damit es nur einmal kommt.
 */
export const premHTML = (p: Player | null | undefined, label = true): string =>
  p?.cosm?.badge ? `<i class="prem"${label ? ` role="img" aria-label="${TABLE.prem}"` : ''}></i>` : '';
/** AFK (2.9): Die KI spielt für diesen Menschen, bis er wieder da ist. Steht wie das KI-Zeichen vor dem Namen */
const AWAY = `<i class="zz" title="${TABLE.away.seat}">💤</i>`;

/**
 * Eine Gegnerkachel: Etikett oben, Karten, Namenszeile, Wert auf der Unterkante. Krone, 💩 oder 🤡 stehen vor dem
 * Namen und wechseln sich am Handy mit dem KI-Schild ab (User 28.11.2026, spart am meisten Platz). Ist sie Wurfziel,
 * öffnet ein Tipp die Wurfleiste wie heute über data-act="aim". Zeichen und Wert nennt der Satz `say`.
 */
/** Feld vor dem Namen: Zeichen und KI-Schild (oder 💤) teilen es sich, zwei wechseln sich ab (fit.css .marks.two) */
function lead(marks: string, bot: boolean, away: boolean): string {
  if (!marks) return bot ? BOT : away ? AWAY : '';
  const second = bot ? BOT_SQ : away ? AWAY : '';
  return `<span class="marks${second ? ' two' : ''}" aria-hidden="true">${marks}${second}</span>`;
}

export function seatHTML(m: SeatModel): string {
  const cls = ['opp', ...m.cls, ...m.st.filter((s) => OLD_ST.has(s))].join(' ');
  const pl = App.view?.players.find((p) => p.id === m.id);
  const away = !m.bot && !!pl?.away;
  const say = [away ? TABLE.away.seat : '', pl?.cosm?.badge ? TABLE.prem : '', m.say].filter(Boolean).join(', ');
  const aim = m.aim && !m.st.includes('target') ? ` data-act="aim" title="${esc(TABLE.aim(m.name))}"` : '';
  return (
    // W59: Hand und gelegte Karten im Deck dieses Platzes
    `<div data-pid="${esc(m.id)}" class="${cls}" data-st="${m.st.join(' ')}"${m.role ? ` data-role="${m.role}"` : ''}` +
    seatDeckAttrs(pl?.cosm?.karten) +
    ` role="listitem" aria-label="${esc(TABLE.seat(m.name, say))}"${aim}>` +
    `<div class="tb-body">${m.body}</div>` +
    `<div class="ometa">${lead(m.marks, !!m.bot, away)}${avatarImg(App.view, m.id, 'avi')}<span class="nm">${esc(m.name)}</span>` +
    premHTML(pl, false) +
    `<span class="tb-count">${m.count}</span></div>` +
    `${m.value}${tagHTML(m.tag)}${m.badges ?? ''}</div>`
  );
}

/**
 * Wert einer Person als Tinten-Sticker (`SeatModel.value`, auch am eigenen Platz): Zahl und Zeichen oder Wort als
 * fertiges HTML, `title` als Klartext. `k` sagt der Haut, was es ist (cards, points, lives). Die Pille trägt der
 * Baustein selbst (Klasse hcount, gleich in allen vier Spielen), `cls` nur für Zustände wie zero oder hold.
 */
export function valueHTML(o: { k: 'cards' | 'points' | 'lives'; html: string; title: string; cls?: string }): string {
  return `<span class="val hcount${o.cls ? ` ${o.cls}` : ''}" data-k="${o.k}" title="${esc(o.title)}">${o.html}</span>`;
}

/**
 * Gehaltener Fächer mit Zahl in der Mitte (Shithead ohne Tischkarten, Durak). Die Rücken sind aria-hidden, die Zahl
 * nennt der Satz am Platz.
 */
export function fanHTML(
  n: number,
  o: { max: number; deg: number; word: string; title: string; deal: boolean },
): string {
  const shown = Math.min(n, o.max);
  let fan = '';
  for (let i = 0; i < shown; i++) {
    const rot = (i - (shown - 1) / 2) * o.deg;
    fan += cardHTML(null, { key: '', cls: o.deal ? 'deal' : '', style: `--rot:${rot}deg; --d:${i * 0.05}s` });
  }
  return (
    `<div class="bighand" title="${esc(o.title)}"><span class="ohand bigfan">${fan}</span>` +
    `<span class="bhn"><b>${n}</b><span class="bht">${esc(o.word)}</span></span></div>`
  );
}

/** Zahl als Objekt (.pcount, .cbp). `data-n` erlaubt später das Hochzählen (Kino). */
export function numHTML(n: number, o: { cls: string; title?: string }): string {
  return `<span class="${o.cls}" data-n="${n}"${o.title ? ` title="${esc(o.title)}"` : ''}>${n}</span>`;
}
