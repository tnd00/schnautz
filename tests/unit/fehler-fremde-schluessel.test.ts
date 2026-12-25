/*
 * Härtungen ohne eigenen Test (ab07f51, c689264): Zeichen, Namen und Wurfdinge kommen auch aus dem Netz. Sie dürfen
 * weder als HTML in die Seite noch eine geerbte Eigenschaft wie `constructor` aus einer Tabelle holen.
 */
import { expect, it } from 'vitest';
import { TOSS_TEXT } from '../../src/content/texts/ui-sheets';
import type { TossItem } from '../../src/game/types';
import { loadPics, pics } from '../../src/ui/pics';
import { loadSignPics, sign } from '../../src/ui/sign';
import { tossText } from '../../src/ui/toss';

const GEERBT = ['constructor', '__proto__', 'toString', 'hasOwnProperty'];

it('Ein Wurfding mit geerbtem Namen bekommt den Text eines Standardwurfs, auch wenn die Texte der App da sind', async () => {
  await loadPics();
  const [ding, text] = Object.entries(pics()!.TOSS_APP_TEXT)[0];
  expect(tossText(ding as TossItem)).toBe(text);
  for (const name of GEERBT) expect(Object.values(TOSS_TEXT), name).toContain(tossText(name as TossItem));
});

it('Zustandszeichen: Zeichen und Name kommen maskiert in die Seite, geerbte Namen haben kein Bild', async () => {
  await loadSignPics();
  const boese = '"><img src=x onerror=alert(1)>';
  for (const html of [sign(boese), sign(boese, boese), sign('👑', boese)]) {
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&quot;&gt;&lt;img src=x');
  }
  for (const name of GEERBT) expect(sign(name)).toBe(name);
});
