/*
 * Baustein eigener Platz (Plan 2.8 Abschnitt 8, geruest.md 3.4): Kopf, Reihen und Knopfleiste. Klasse, Zustand und
 * Name des Containers #me setzt renderTable über meClass und meLabel.
 */
import { TABLE } from '../../content/texts/table';
import { App } from '../app';
import { avatarImg } from '../pics';
import { esc } from '../dom';
import { barHTML } from './bar';
import { premHTML } from './seat';
import { pById } from '../helpers';
import type { BarModel, MeModel, MeOut } from './types';

export const isOut = (m: MeModel | MeOut): m is MeOut => 'out' in m;

/**
 * AFK (2.9): Statt der Knöpfe des Spiels der Satz und darunter „Ich bin wieder da“ als Hauptknopf, in allen vier Spielen
 * gleich und wie beim Zuschauen (.outmsg über der Knopfleiste)
 */
const AWAY_BAR: BarModel = { btns: [{ act: 'here', label: TABLE.away.btn, intent: 'go', cls: 'primary', ok: true }] };

/**
 * Inhalt von #me. `quick`: Knöpfe außer der Reihe aus dem Status, sie stehen hinten in der Knopfleiste. `away`: Die
 * KI spielt für mich (AFK), die Karten bleiben zu sehen.
 */
export function meHTML(m: MeModel | MeOut, quick = '', away = false): string {
  if (isOut(m)) return `<div class="outmsg">${esc(m.out)}</div>${barHTML(m.bar ?? null, quick)}`;
  const h = m.head;
  const head = h
    ? `<div class="mehead">${h.marks}${avatarImg(App.view, App.me, 'avi')}<span class="nm">${esc(TABLE.meTile.me)}</span>${premHTML(App.view && pById(App.view, App.me))}${h.count ?? ''}${h.tags ?? ''}${h.pill ?? ''}</div>`
    : '';
  const bar = away ? `<div class="outmsg away">${esc(TABLE.away.me)}</div>${barHTML(AWAY_BAR)}` : barHTML(m.bar, quick);
  return `${m.lead ?? ''}${head}${m.rows}${bar}`;
}

/** Klassen von #me: me, die alten Klassen des Spiels und die Zustände turn, looking und swapping wie heute */
export function meClass(m: MeModel | MeOut): string {
  if (isOut(m)) return ['me', ...(m.cls ?? [])].join(' ');
  return ['me', ...m.cls, ...m.st.filter((s) => s === 'turn' || s === 'looking' || s === 'swapping')].join(' ');
}

/** Name der Gruppe #me für den Vorleser */
export const meLabel = (m: MeModel | MeOut): string => TABLE.me(isOut(m) ? m.out : m.say);
