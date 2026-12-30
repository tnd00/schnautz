import type { Action, GameKind, LogEntry, TossItem, View } from '../game/types';
import type { Timer } from './dom';
import { LS } from './storage';

export type Role = 'host' | 'guest' | null;
export type EmoTab = 'emo' | 'snd' | 'toss';
export type NetState = 'off' | 'connecting' | 'online' | 'reconnecting';

/**
 * Die Swift-Hülle hört hier mit (src/native/bridge.ts), im Browser bleibt es leer. `ask` fragt nativ, wenn sie true
 * gibt, `rej` hört jede am Tisch gezeigte Ablehnung (Code, Typ des Zugs, fertiger Text)
 */
export const watch: {
  fn?: () => void;
  err?: (msg: string, code?: string) => void;
  ask?: (text: string, ok: string, go: () => void) => boolean;
  rej?: (code: string, act: string | null, text: string, args?: Record<string, string | number>) => void;
  /** W100: Jemand hat an diesem Gerät etwas getan (doAct, Countdown), bevor es zum Gastgeber geht */
  act?: (a: Action) => void;
  /** Hat dieses Gerät in der laufenden Partie Coins gesetzt? (`match.own`, src/native/bridge.ts) */
  own?: (v: View) => boolean;
  /** Frage 87: Die Person verlässt selbst eine laufende Partie um Coins, die Ansicht steht noch (leaveTable) */
  left?: (v: View) => void;
  /**
   * Dasselbe beim Gastgeber mit Nachfolger. Ob es Gehen oder Auflösen war, zeigt erst die Übergabe: ohne `end` hat
   * jemand übernommen, sonst steht darin der Abbruch (src/net/handover.ts)
   */
  leaving?: (v: View) => (end?: View) => void;
  /** Letzter Stand, bevor der Tisch hier weg ist. Ein Ablauf kann ihn noch zurückhalten, dann stünde er nie in App.view */
  last?: (v: View) => void;
  /** W91: Dieses Gerät klopft gerade selbst an und wartet auf den Gastgeber (src/net/guest.ts) */
  knocking?: () => void;
  /** W51: Jemand klopft beim Gastgeber an, und die Anfrage endet (src/net/knock.ts) */
  knock?: (k: { id: string; name: string; secs: number }) => void;
  knockEnd?: (id: string, why: 'yes' | 'no' | 'late' | 'gone') => void;
  /** W78: Der Tisch ist gezeichnet (renderTable), nur gesetzt, solange die App Szenen will (src/native/tisch) */
  table?: () => void;
  /** W78: Zeigt die App dieses Spiel gerade als Szene? Dann sieht niemand den Web-Tisch darunter, auch keine Show */
  scene?: (g: GameKind) => boolean;
  /** Q4: Die App zeichnet den Würfel, der bei Pasch vom Tisch fällt (`kann` in `tisch an`) */
  falls?: boolean;
  /** W81, W84: Emote, Wurf oder Klang am Tisch, sobald er ankommt (liveFx), auch während ein Ablauf die Ansicht zurückhält */
  fx?: (v: View, e: Extract<LogEntry, { k: 'emote' | 'toss' | 'sound' }>) => void;
  /** W102: In der App liegt der Stand `build` geladen bereit, `null`: Das Umschalten klappte nicht (src/ui/update.ts) */
  update?: (build: string | null) => void;
} = {};

/** Sieht man hier einen Würfel vom Tisch fallen? Sonst sagt dazu auch niemand etwas, weder Meldung noch KI */
export const seesFall = (): boolean => !watch.scene?.('pasch') || !!watch.falls;

/** Einmalige Animationen für das nächste Rendern. */
export interface AnimFlags {
  deal?: boolean;
  dealHand?: boolean;
  dealMid?: boolean;
  pilePop?: boolean;
}

/** Positionen der Karten, die man gerade selbst ausgespielt hat (für die Flug-Animation). */
export interface PlayRects {
  t: number;
  src: 'hand' | 'up' | 'down';
  rects: DOMRect[];
}

/** Zustand der Oberfläche in diesem Browser. Der Spielzustand selbst steckt in `view`. */
export const App = {
  role: null as Role,
  me: '',
  name: '',
  code: '',
  key: '',
  view: null as View | null,
  net: 'off' as NetState,
  /** Auswahl bei Schnautz: Handkarte und Karte aus der Mitte. */
  sel: { h: null as number | null, m: null as number | null },
  /** Auswahl bei Shithead: Quelle und Indizes der Karten. */
  ss: { src: null as 'hand' | 'up' | null, idx: [] as number[] },
  /** Tauschrunde bei Shithead. */
  sw: { h: null as number | null, u: null as number | null },
  /** Durak: gewählte Handkarten und der Angriff, den der Verteidiger schlagen will. */
  ds: { idx: [] as number[], pair: null as number | null },
  /**
   * Cabo: gewählte eigene Plätze, gewählter fremder Platz (Blindtausch) und ob Schnappen gerade an ist. `opp2` ist der
   * zweite fremde Platz (Zusatzregel „Fremde Karten tauschen“), nie zusammen mit einem eigenen
   */
  cs: { ids: [], opp: null, snap: false } as {
    ids: number[];
    opp: { to: string; id: number } | null;
    opp2?: { to: string; id: number };
    snap: boolean;
  },
  /** Cabo: was ich gerade kurz sehen darf, bis wann, und welche Einblendung (in welcher Partie und Runde) schon dran war */
  cbShow: { rid: 0, g: -1, round: 0, until: 0, items: [] as { owner: string; slot: number; c: string }[] },
  /** Lobby am Handy: welcher Reiter offen ist. */
  ltab: 'table' as 'table' | 'game',
  seenN: 0,
  unread: 0,
  peek: false,
  busy: false,
  throwing: false,
  emoBlock: false,
  muted: LS.get('muted', false),
  /** Offener Reiter im Reaktionsfenster */
  etab: (['emo', 'snd', 'toss'].includes(LS.get('etab', 'emo')) ? LS.get('etab', 'emo') : 'emo') as EmoTab,
  /** Gewählter Gegenstand, das Fenster wartet auf ein Ziel */
  aim: null as TossItem | null,
  tossBlock: false,
  sbBlock: false,
  /** Bis wann die Sperre je Reiter läuft, für den Balken, der leerläuft */
  coolUntil: { emo: 0, snd: 0, toss: 0 } as Record<EmoTab, number>,
  /** Soundboard nur für sich selbst stumm */
  sbOff: LS.get('sbOff', false),
  /** W100: Diese App hat ein Konto (geht mit dem hello), und warum es gerade nicht setzen kann, leer wenn es geht */
  coins: false,
  noStake: '' as '' | 'stake.low' | 'stake.locked' | 'stake.refund',
  /** Wasserstand für Würfe und Klänge: Alles bis hierhin ist schon abgespielt */
  fxN: 0,
  /** Nächste Ansicht nur abgleichen, nichts nachspielen (nach Laden, Neuverbinden, neuem Tisch) */
  fxSync: true,
  /** Nach dem Aufwachen kurz nichts nachspielen */
  fxQuietUntil: 0,
  /** Tipp-Fenster: gewählte Person und in welcher Partie es schon offen war (dann pulsiert der Knopf nicht mehr) */
  betSel: null as string | null,
  betSeen: -1,
  /** Shithead der gerade beendeten Partie: Bis zur Enthüllung zeigen Platz und Zähler ihn noch nicht */
  zerHide: '',
  /** Zähler für E2E-Tests: gezeigte Klänge und gespielte Clips */
  sbSeen: 0,
  sbHeard: 0,
  anim: {} as AnimFlags,
  flying: 0,
  flownN: 0,
  holdUntil: 0,
  holdT: null as Timer | null,
  lastSig: null as string | null,
  playRects: null as PlayRects | null,
};

/**
 * Das Zeichnen einer Ansicht ist gescheitert: melden (die Wache in klemmt.ts hört das Ereignis `error`), und die nächste
 * Ansicht zeichnet auf jeden Fall ganz, auch wenn sie dieser gleicht
 */
export function drawFail(e: unknown): void {
  App.lastSig = null;
  if (typeof reportError === 'function') reportError(e);
  else console.error(e);
}
