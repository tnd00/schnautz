/*
 * Spiel-Log in Supabase (Projekt „cards“, Tabelle spiellog): Nur der Gastgeber der Live-Seite schreibt, je Tisch eine
 * Zeile beim Öffnen und je Partie eine beim Start und eine beim Ende oder Abbruch. Lesen geht nur im Dashboard, der
 * öffentliche Schlüssel darf nur eintragen (Rechte und Grenzen in der Tabelle). Nachgeladen aus src/net/host.ts, nie
 * statisch importieren, sonst landet es im Einstiegsstück.
 */
import { cut } from '../game/names-filter';
import type { GameKind, LogEntry, State } from '../game/types';
import { APP_VERSION } from '../content/version';

const URL = 'https://qmaepdlgaqsdhfbeowih.supabase.co/rest/v1/spiellog';
/** Öffentlicher Schlüssel (publishable): darf nur in spiellog eintragen, nichts lesen */
const KEY = 'sb_publishable__kQMZsP3jLjn_4B5s5LpGA_kWuMl-q_';

export interface StatRow {
  art: 'tisch' | 'start' | 'ende' | 'abbruch';
  tisch: string;
  partie?: number;
  spiel?: GameKind;
  leute?: string[];
  kis?: number;
  sieger?: string;
  verlierer?: string;
  dauer_s?: number;
  version: string;
}

/** Beginn jeder Partie in diesem Tab, für die Dauer am Ende (nach dem Neuladen fehlt sie, dann rechnet die Ansicht) */
const BEGIN = new Map<string, number>();

const nameOf = (st: State, id: string | null | undefined): string | undefined => {
  const p = id ? st.players.find((x) => x.id === id) : undefined;
  return p ? cut(p.name, 24) : undefined;
};
const people = (st: State): Pick<StatRow, 'leute' | 'kis'> => ({
  leute: st.players
    .filter((p) => !p.bot)
    .map((p) => cut(p.name, 16))
    .slice(0, 8),
  kis: Math.min(8, st.players.filter((p) => p.bot).length),
});

/** Zeilen zu den neuen Einträgen im Verlauf. Rein bis auf die Uhr, `now` kommt von außen. */
export function statRows(st: State, fresh: readonly LogEntry[], code: string, now: number): StatRow[] {
  const base = { tisch: cut(code, 12), version: cut(APP_VERSION, 20) };
  const out: StatRow[] = [];
  for (const e of fresh) {
    switch (e.k) {
      case 'game': {
        const spiel = e.game ?? 'schnautz';
        BEGIN.set(`${code}:${e.g}`, now);
        out.push({ ...base, art: 'start', partie: e.g, spiel, ...people(st) });
        break;
      }
      case 'shend':
      case 'dkend':
      case 'cbend':
      case 'szend':
      case 'paend':
      case 'scend':
      case 'roend':
      case 'mmend':
      case 'giend':
      case 'glend':
      case 'raend':
      case 'buend': {
        const spiel = st.game;
        const r = st.reigns?.[spiel];
        const t = BEGIN.get(`${code}:${st.games}`);
        out.push({
          ...base,
          art: 'ende',
          partie: st.games,
          spiel,
          ...people(st),
          sieger: nameOf(st, r?.win ?? st.winner),
          // Schnautz kennt keinen Verlierer-Titel, dort gilt, wer zuletzt unterging (bei Feuer der Erste davon).
          // Pasch kennt keinen Verlierer, die Spalte bleibt leer
          verlierer: nameOf(st, r?.lose ?? (e.k === 'szend' && Array.isArray(e.down) ? e.down[0] : null)),
          ...(t ? { dauer_s: Math.min(86400, Math.round((now - t) / 1000)) } : {}),
        });
        break;
      }
      case 'abort':
        out.push({ ...base, art: 'abbruch', partie: st.games, spiel: e.game, ...people(st) });
        break;
      default:
        break;
    }
  }
  return out;
}

/** Zeile für einen neu geöffneten Tisch */
export const tischRow = (st: State, code: string): StatRow => ({
  art: 'tisch',
  tisch: cut(code, 12),
  version: cut(APP_VERSION, 20),
  ...people(st),
});

/** Schickt die Zeilen ab. Fehler schlucken: Das Log darf das Spiel nie stören. */
export function sendStats(rows: readonly StatRow[]): void {
  // Einzeln: Mehrere Zeilen auf einmal nimmt PostgREST nur mit den Spalten der ersten an
  for (const row of rows)
    fetch(URL, {
      method: 'POST',
      keepalive: true,
      headers: { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(row),
    }).catch(() => undefined);
}
