/*
 * Texte aus Netz, Brücke und Tischkern (src/net, src/native/bridge.ts, src/ui/feedback.ts, clock.ts, ceremony*.ts),
 * damit sie einen englischen Zwilling bekommen (ui-core.en.ts). Reiner Text, nur wo es dabeisteht mit HTML.
 */

/** Verbindung, Beitritt und Aufbau des Tisches (src/net/guest.ts, host.ts, dispatch.ts, directory.ts) */
export const NET_TEXT = {
  noConn: 'Gerade keine Verbindung. Einen Moment…',
  dirMissing: 'Dein Tisch steht gerade nicht in der Liste. Einladen mit dem Code geht weiter.',
  dirGone: 'Dieser Tisch kommt nicht mehr in die Liste. Mach am besten einen neuen auf.',
  /** Ende der Suche auf der Startseite (searchEndText) */
  notFound: (code: string) =>
    `Kein Tisch mit dem Code ${code} gefunden. Prüf den Code oder frag, ob der Tisch noch offen ist.`,
  gone: (code: string) =>
    `Tisch ${code} antwortet nicht mehr. Vielleicht hat der Gastgeber ihn aufgelöst oder einen neuen aufgemacht.`,
  server: 'Keine Verbindung zum Server. Prüf dein Internet und versuch es noch mal.',
  slow: (code: string) =>
    `Die direkte Verbindung zu Tisch ${code} kommt nicht zustande. Ein Wechsel zwischen WLAN und mobilen Daten hilft oft.`,
  connecting: (code: string) => `Verbinde mit Tisch ${code}…`,
  connectingSub: 'Das dauert meist nur ein paar Sekunden.',
  slowTitle: 'Verbindung klappt noch nicht…',
  slowSub:
    'Die direkte Verbindung kommt gerade nicht zustande. Oft hilft ein Wechsel zwischen WLAN und mobilen Daten. Der nächste Versuch läuft schon.',
  sendFail: 'Senden hat nicht geklappt.',
  noAnswer: (code: string) => `Tisch ${code} antwortet gerade nicht…`,
  noAnswerSub: 'Vielleicht lädt der Gastgeber gerade neu. Der nächste Versuch läuft schon.',
  noWebrtc: 'Dein Browser unterstützt keine direkten Verbindungen (WebRTC). Probier Chrome, Firefox oder Safari.',
  /** Leiste oben am Tisch, wenn die Verbindung zum Gastgeber fehlt */
  hostAway: 'Gastgeber gerade nicht erreichbar. Neuer Versuch läuft…',
  connLost: 'Verbindung unterbrochen. Verbinde neu…',
  knocking: 'Du klopfst an…',
  knockingSub: 'Die Partie läuft schon. Der Gastgeber entscheidet gleich, ob du reinkommst.',
  joinFail: 'Beitreten hat nicht geklappt.',
  notNow: 'Das geht gerade nicht.',
  closed: 'Der Gastgeber hat den Tisch aufgelöst.',
  replaced: 'Du sitzt jetzt in einem anderen Tab oder auf einem anderen Gerät am Tisch.',
  /** Gastgeber baut den Tisch auf */
  rebuild: 'Dein Tisch wird wieder aufgebaut…',
  build: 'Tisch wird aufgebaut…',
  noServer: 'Gerade keine Verbindung…',
  noServerSub: 'Wir versuchen es weiter. Sobald das Netz wieder da ist, geht dein Tisch von selbst auf.',
  rebuildSub: 'Der alte Tisch wird gerade freigegeben. Das dauert manchmal ein paar Sekunden.',
  codeBusy: 'Der Tischcode ist gerade belegt. Versuch es in einer Minute noch einmal.',
  tabNew: 'In einem anderen Tab hast du einen neuen Tisch aufgemacht. Dieser hier ist jetzt zu.',
  tabMoved: 'Der Tisch läuft jetzt im anderen Tab.',
  /** Name eines Gastes, der keinen mitschickt */
  guestName: 'Gast',
} as const;

/** Aufmachen, Beitreten und der eigene Tisch in einem anderen Tab (src/ui/events.ts, start.ts) */
export const START_TEXT = {
  name: 'Sag kurz, wie du heißt.',
  code: 'Der Code hat fünf Zeichen.',
  /** `code` leer, wenn der Tisch hier nicht gespeichert ist */
  elsewhere: (code: string) =>
    `Dein Tisch${code && ` ${code}`} läuft in einem anderen Tab. Dort beenden und hier neu aufmachen?`,
  elsewhereOk: 'Neu aufmachen',
  lose: (code: string) => `Dein laufender Tisch ${code} geht dann verloren. Trotzdem neu anfangen?`,
  loseOk: 'Neu anfangen',
  drop: 'Deinen Tisch verwerfen? Fortsetzen geht danach nicht mehr.',
  dropOk: 'Verwerfen',
  fetch: 'Dein Tisch wird in diesen Tab geholt…',
  fetchSub: 'Der andere Tab gibt ihn gerade ab.',
  close: 'Dein Tisch im anderen Tab wird geschlossen…',
  closeSub: 'Gleich geht hier der neue auf.',
  shareTitle: 'Kartentisch',
  share: 'Komm an meinen Kartentisch!',
  devFail: 'Das Dev-Menü ließ sich nicht laden.',
  devOn: 'Dev-Menü freigeschaltet, es steht jetzt im Menü ⋯.',
} as const;

/** Fehlertexte und Rückfragen an die App (src/native/bridge.ts) */
export const BRIDGE_TEXT = {
  again: 'Das hat gerade nicht geklappt. Versuch es gleich nochmal.',
  cancel: 'Abbrechen',
  sheetUnknown: 'Diesen Bogen gibt es nicht.',
  sheetLocked: 'Das Dev-Menü ist nicht freigeschaltet.',
  noGame: 'Für welches Spiel?',
  noTable: 'Das geht nur am Tisch.',
  stakeInvalid: 'Diesen Einsatz gibt es nicht.',
  testNoLive: 'Im Testmodus geht keine Meldung raus.',
  /** Auch im Bogen am Web-Tisch (src/open/report.ts) */
  reportMany: 'Du hast gerade schon viel gemeldet. Versuch es in einer Stunde nochmal.',
  shakeNone: 'Schütteln geht gerade nicht.',
  knockGone: 'Die Anfrage ist schon vorbei.',
  accInvalid: 'Diese Konto-Kennung passt nicht.',
  cosmUnknown: 'Diese Ausrüstung kennt der Tisch nicht.',
  /** W94: Zurück an den Tisch, den es im Speicher nicht mehr gibt */
  resumeGone: 'Der Tisch ist nicht mehr gespeichert.',
  mismatch: 'Dieser Stand passt nicht zur App.',
  updateFail: 'Der neue Stand ließ sich nicht laden.',
  /** W81: Wurf oder Reaktion zu schnell hintereinander (src/ui/burst.ts) */
  tossCool: 'Kurz Luft holen, gleich darfst du wieder werfen.',
  emoteCool: 'Kurz Luft holen, gleich geht die nächste Reaktion.',
} as const;

/** Kleinteile am Tisch (src/ui/feedback.ts, src/ui/clock.ts) */
export const CORE_TEXT = {
  skipMouse: 'Klicken zum Überspringen',
  skipTouch: 'Antippen zum Überspringen',
  clock: 'Restzeit für diesen Zug',
  /** Schließen-Knopf oben im Bogen (src/ui/dialog.ts) */
  close: 'Schließen',
  /** Ein nachgeladenes Spiel kommt noch (src/ui/apply.ts) */
  loading: (game: string) => `${game} wird geladen…`,
  lobby: 'Die Lobby',
  loadFail: 'Das Netz hakt gerade.',
  loadFailSub: 'Ich versuche es weiter, gleich geht es los.',
  /** Knopf im Chat-Fenster, wenn man gefragt ist (src/ui/render/turnnote.ts) */
  turnNote: {
    turn: 'Du bist dran! Zurück zum Tisch',
    quick: 'Schnell, sonst ist es weg!',
    peek: 'Karten ansehen! Zurück zum Tisch',
    swap: 'Tauschrunde läuft! Zurück zum Tisch',
  },
} as const;

/** Zeremonie am Partieende (src/ui/ceremony.ts, ceremony-plan.ts) */
export const ZER_UI = {
  /** Titel der Krönung je Spiel, Shithead und Durak nehmen LOSER_NAME */
  what: { cabo: 'Spicker-König', schnautz: 'Sieger' },
  /** Zählerzeile ab dem zweiten Titel */
  count: (n: number, what: string) => `Zum ${n}. Mal ${what} an diesem Tisch.`,
  betHit: (q: number) => `🔮 Richtig getippt! +${q} ${q === 1 ? 'Punkt' : 'Punkte'}.`,
  betMiss: '🔮 Tipp daneben.',
  /** Anfang des Titels vor dem farbigen Wort, `name` schon maskiert: „Du bist der “, „Lena ist “ */
  lead: (mine: boolean, name: string, crown: boolean) => `${mine ? 'Du bist' : `${name} ist`} ${crown ? '' : 'der '}`,
} as const;
