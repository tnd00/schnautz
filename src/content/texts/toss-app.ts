/*
 * Texte der Würfe, die es nur in der App gibt (AW3 Runde 3). Sie laden mit cosm-pics.ts nach, die Webseite braucht
 * sie erst, wenn jemand aus der App so etwas wirft. Englischer Zwilling: toss-app.en.ts.
 */
import type { TossApp } from '../../game/types';
import type { TossText } from './ui-sheets';

export const TOSS_APP_TEXT: Readonly<Record<TossApp, TossText>> = {
  melone: {
    hit: 'wirft eine Melone auf dich',
    title: 'Melone von',
    ask: 'Melone auf wen?',
    btn: 'Melone werfen',
    on: 'Melone auf',
  },
  sternschnuppe: {
    hit: 'schickt dir eine Sternschnuppe',
    title: 'Sternschnuppe von',
    ask: 'Wer bekommt die Sternschnuppe?',
    btn: 'Sternschnuppe schicken',
    on: 'Sternschnuppe für',
  },
  kuerbis: {
    hit: 'wirft einen Kürbis auf dich',
    title: 'Kürbis von',
    ask: 'Kürbis auf wen?',
    btn: 'Kürbis werfen',
    on: 'Kürbis auf',
  },
  bombe: {
    hit: 'wirft eine Bombe auf dich',
    title: 'Bombe von',
    ask: 'Bombe auf wen?',
    btn: 'Bombe werfen',
    on: 'Bombe auf',
  },
  eselsmuetze: {
    hit: 'setzt dir eine Eselsmütze auf',
    title: 'Eselsmütze von',
    ask: 'Wer bekommt die Eselsmütze?',
    btn: 'Eselsmütze aufsetzen',
    on: 'Eselsmütze für',
  },
  becher: {
    hit: 'wirft einen Würfelbecher auf dich',
    title: 'Würfelbecher von',
    ask: 'Würfelbecher auf wen?',
    btn: 'Würfelbecher werfen',
    on: 'Würfelbecher auf',
  },
  wolle: {
    hit: 'rollt dir ein Wollknäuel hin',
    title: 'Wollknäuel von',
    ask: 'Wollknäuel zu wem?',
    btn: 'Wollknäuel rollen',
    on: 'Wollknäuel zu',
  },
  koffer: {
    hit: 'wirft einen Koffer auf dich',
    title: 'Koffer von',
    ask: 'Koffer auf wen?',
    btn: 'Koffer werfen',
    on: 'Koffer auf',
  },
};
