/*
 * W81: Eine Meldung am Tisch als Text für die App (v1.md, Abschnitt „Meldung“), aus demselben `emit`, das sie am
 * Web-Tisch zeigt. Haptik und Ton am Rahmen laufen weiter über `cue`.
 */
import { type CueEvent, labelText, type Msg } from '../../ui/feedback';
import type { Level } from '../../ui/levels';
import { own, plain, symOf } from './base';

export interface Meldung {
  e: 'meldung';
  stufe: 'klein' | 'mittel' | 'gross';
  art: string;
  text: string;
  platz?: string;
  titel?: string;
  unter?: string;
  spruch?: string;
  symbol?: string;
  ton?: string;
  dauerMs?: number;
  /** Muss der Vorleser zu Ende sagen, gleich danach kommt schon „Du bist dran“ oder das Ergebnis */
  wichtig?: true;
  /** W112: gilt nur bis zum eigenen Zug, danach zeigt ihn die App nicht mehr */
  nurJetzt?: true;
  /** Bei `timeout` und `away` (das dritte Mal in Folge): Es war meine Uhr. Ohne das Feld die von jemand anderem */
  ich?: true;
  /** W131: Falsch geschnappt, der Platz wackelt wie am Web-Tisch */
  daneben?: true;
}

const WICHTIG: ReadonlySet<string> = new Set(['knock', 'cbcabo', 'result']);

const STUFE: Readonly<Record<Level, Meldung['stufe']>> = { small: 'klein', mid: 'mittel', big: 'gross' };

/** Mehrere Sätze in eigenen Elementen kleben sonst aneinander */
const lines = (h: string): string =>
  plain(h.replace(/<br\b[^>]*>|<\/(?:span|p|div)>(?=<)|(?<=[.!?])(?=<(?:span|p|div)\b)/g, ' '));

export function meldungOf(c: CueEvent, m: Msg): Meldung {
  const gross = c.level === 'big';
  // Der Name steht mit im Satz und bleibt, wie er ist, nur eigene Texte verlieren ihre Zeichen
  const text = labelText(m.pid, own(m.text), m.mine && own(m.mine));
  const symbol = symOf(m.icon);
  return {
    e: 'meldung',
    stufe: STUFE[c.level],
    art: c.kind,
    ...(m.pid ? { platz: m.pid } : {}),
    text,
    ...(gross ? { titel: m.title ? plain(m.title) : text } : {}),
    ...(gross && m.sub && lines(m.sub) ? { unter: lines(m.sub) } : {}),
    ...(m.taunt ? { spruch: m.taunt } : {}),
    ...(gross && symbol ? { symbol } : {}),
    ...(gross && m.tone ? { ton: m.tone } : {}),
    ...(m.ms ? { dauerMs: Math.min(8000, Math.max(500, Math.round(m.ms))) } : {}),
    ...(WICHTIG.has(c.kind) ? { wichtig: true as const } : {}),
    ...(m.now ? { nurJetzt: true as const } : {}),
    ...(m.me ? { ich: true as const } : {}),
    ...(m.miss ? { daneben: true as const } : {}),
  };
}
