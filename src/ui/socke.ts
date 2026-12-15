/*
 * Geschenk (Wunsch des Users 15.12.2026, geheim, ohne Changelog): Wer im Browser am Tisch „Socke“ heißt, trägt den
 * Avatar Thron und hat den Kürbis im Wurfmenü. Nur auf der Webseite, in der App gilt die Ausrüstung aus dem Katalog.
 * Geht über dieselbe Aktion wie die Ausrüstung aus der App (`cosm`), der Gastgeber prüft sie wie dort.
 */
import type { View } from '../game/types';
import { TOSS_ITEMS } from '../game/constants';
import { ownsCosm } from '../game/cosmetics';
import { doAct } from '../net/dispatch';
import { App } from './app';
import { isApp } from './native';

/** Einmal je Tisch, Platz, Gastgeber und Abschnitt, damit eine Ablehnung nicht im Takt der Ansichten wiederkommt */
let tried = '';

export function sockeSync(v: View): void {
  const me = v.players.find((p) => p.id === v.me);
  if (!me || me.bot || me.name.trim().toLowerCase() !== 'socke' || isApp()) return;
  // Gast erst mit Verbindung, sonst käme „keine Verbindung“ als Hinweis
  if (App.role !== 'host' && (App.role !== 'guest' || App.net !== 'online')) return;
  if (me.cosm?.avatar === 'thron' && ownsCosm(me, 'wurf', 'kuerbis')) return;
  const key = `${v.me}|${v.host}|${v.phase === 'lobby' || v.phase === 'over' ? v.phase : 'game'}`;
  if (key === tried) return;
  tried = key;
  // Nicht mitten in applyView: Beim Gastgeber zeichnet doAct sofort neu, danach setzte applyView die alte Ansicht
  setTimeout(() =>
    doAct({
      type: 'cosm',
      c: { avatar: 'avatar.thron', wurf: [...TOSS_ITEMS.map((n) => `wurf.${n}`), 'wurf.kuerbis'] },
      vis: false,
    }),
  );
}
