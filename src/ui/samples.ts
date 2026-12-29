/*
 * Aufgenommene Klänge (CC0 oder mit ElevenLabs erzeugt, Quellen in src/assets/sfx/QUELLEN.md). Sie werden beim ersten Tipp geladen.
 * Bis dahin oder wenn das Laden scheitert, springen die erzeugten Klänge aus sound.ts ein. Die Adressen stehen in
 * samples-urls.ts und kommen erst mit dem ersten Tipp per import(), denn kleine Aufnahmen bettet Vite als Daten ein.
 */
export type SampleName =
  | 'bito'
  | 'blub'
  | 'bomb'
  | 'bot'
  | 'bunny'
  | 'burn'
  | 'cabo'
  | 'card'
  | 'chat'
  | 'clap'
  | 'crick'
  | 'cup'
  | 'cuplift'
  | 'cupslam'
  | 'cupslide'
  | 'deal'
  | 'deckempty'
  | 'dice'
  | 'dicecup'
  | 'diceplace'
  | 'dieoff'
  | 'done'
  | 'draw'
  | 'egg'
  | 'emote'
  | 'fire'
  | 'flip'
  | 'gi_bonus'
  | 'gi_drei'
  | 'gi_heim'
  | 'gi_karte'
  | 'gi_satt'
  | 'gi_schwein'
  | 'gl_falsch'
  | 'gl_karte'
  | 'gl_klingel'
  | 'gl_richtig'
  | 'heart'
  | 'horn'
  | 'jduel'
  | 'jfail_gi'
  | 'jfail_mm'
  | 'jfail_pa'
  | 'jfail_ra'
  | 'jfail_rm'
  | 'jfail_sc'
  | 'jlose_dk'
  | 'jlose_sh'
  | 'jout_gi'
  | 'jout_rm'
  | 'jpasch'
  | 'jround_l'
  | 'jround_w'
  | 'jschock'
  | 'jstart'
  | 'jtie'
  | 'jwin_cb'
  | 'jwin_dk'
  | 'jwin_gi'
  | 'jwin_mm'
  | 'jwin_pa'
  | 'jwin_ra'
  | 'jwin_rm'
  | 'jwin_sc'
  | 'jwin_sh'
  | 'jwin_sz'
  | 'knock'
  | 'land'
  | 'layoff'
  | 'leave'
  | 'lidslide'
  | 'lidstack'
  | 'lift'
  | 'meld'
  | 'mm_aussetzen'
  | 'mm_letzte'
  | 'mm_mau'
  | 'mm_maumau'
  | 'mm_richtung'
  | 'mm_sieben'
  | 'mm_vergessen'
  | 'mm_wunsch'
  | 'msg'
  | 'nope'
  | 'ooh'
  | 'peek'
  | 'pen'
  | 'pencall'
  | 'poo'
  | 'ra_heim'
  | 'ra_raus'
  | 'ra_schritt'
  | 'ra_tuer'
  | 'ready'
  | 'reset'
  | 'rojoker'
  | 'roll'
  | 'sad'
  | 'shuffle'
  | 'sit'
  | 'slowmo'
  | 'snap'
  | 'strike'
  | 'swap'
  | 'take'
  | 'tap'
  | 'thirtyone'
  | 'tick'
  | 'timeout'
  | 'toggle'
  | 'tomato'
  | 'transfer'
  | 'trump'
  | 'turn'
  | 'turnsoft'
  // Kosmetik (W38): Klänge fürs Soundboard, Dateien klang-*.mp3
  | 'tusch'
  | 'kuhglocke'
  | 'trommelwirbel'
  | 'trompete'
  | 'buh'
  | 'chor'
  | 'gong'
  | 'wuerfel_eis'
  | 'emote_feuerwerk'
  | 'wurf_gummihuhn'
  | 'wurf_konfetti'
  | 'wurf_wasserbombe'
  | 'wurf_torte'
  | 'wurf_schneeball'
  | 'wurf_kackhaufen'
  | 'wurf_pokal'
  | 'wurf_krone'
  | 'wurf_melone'
  | 'wurf_sternschnuppe'
  | 'wurf_kuerbis'
  | 'wurf_bombe'
  | 'wurf_eselsmuetze'
  | 'wurf_becher'
  | 'wurf_wolle'
  | 'wurf_koffer';

/**
 * Kosmetik (W38): Diese Aufnahmen laden nicht beim ersten Tipp, sondern erst, wenn jemand am Tisch sie besitzt
 * (cosmSamples in src/ui/soundboard.ts) oder sie zum ersten Mal kommen (wantSample, die Wurfklänge beim Abwurf).
 */
const LAZY: ReadonlySet<SampleName> = new Set([
  'tusch',
  'kuhglocke',
  'trommelwirbel',
  'trompete',
  'buh',
  'chor',
  'gong',
  'wuerfel_eis',
  'emote_feuerwerk',
  'wurf_gummihuhn',
  'wurf_konfetti',
  'wurf_wasserbombe',
  'wurf_torte',
  'wurf_schneeball',
  'wurf_kackhaufen',
  'wurf_pokal',
  'wurf_krone',
  'wurf_melone',
  'wurf_sternschnuppe',
  'wurf_kuerbis',
  'wurf_bombe',
  'wurf_eselsmuetze',
  'wurf_becher',
  'wurf_wolle',
  'wurf_koffer',
]);

/** Klänge, die oft hintereinander kommen, bekommen leicht wechselnde Tonhöhe, damit sie nicht maschinell wirken */
const JITTER: ReadonlySet<SampleName> = new Set([
  'card',
  'deal',
  'diceplace',
  'gl_karte',
  'land',
  'pen',
  'ra_schritt',
  'take',
]);

/** Geladene Aufnahmen samt Lautstärke (GAIN kommt mit den Adressen aus samples-urls.ts, das spart Platz im Einstiegsstück) */
const BUF = new Map<SampleName, { b: AudioBuffer; g: number }>();
let started = false;
let total = 0;
/** Kontext vom ersten Tipp, bis dahin warten gewünschte Aufnahmen der Kosmetik */
let CTX: AudioContext | null = null;
/** Aufnahmen der Kosmetik, die schon jemand braucht, samt laufendem Laden */
const WANT = new Map<SampleName, Promise<boolean> | null>();

/** Eine Aufnahme holen und dekodieren. Scheitert sie, bleibt sie still und der nächste Wunsch versucht es neu */
function fetchOne(ac: AudioContext, k: SampleName): Promise<boolean> {
  return import('./samples-urls')
    .then(({ URLS, GAIN }) =>
      fetch(URLS[k])
        .then((r) => r.arrayBuffer())
        .then((b) => ac.decodeAudioData(b))
        .then((b) => {
          BUF.set(k, { b, g: GAIN[k] });
          return true;
        }),
    )
    .catch(() => false);
}

/**
 * Kosmetik: Aufnahme laden, sobald es einen Audio-Kontext gibt. Das Versprechen sagt, ob sie jetzt bereitsteht (vor
 * dem ersten Tipp gleich nein, geladen wird dann mit loadSamples).
 */
/** Liegt die Aufnahme schon bereit? Sonst spielt der Aufrufer seinen erzeugten Ersatz */
export const hasSample = (k: SampleName): boolean => BUF.has(k);

export function wantSample(k: SampleName): Promise<boolean> {
  if (BUF.has(k)) return Promise.resolve(true);
  const run = WANT.get(k);
  if (run) return run;
  if (!CTX) {
    WANT.set(k, null);
    return Promise.resolve(false);
  }
  const p = fetchOne(CTX, k).then((ok) => {
    if (!ok) WANT.set(k, null);
    return ok;
  });
  WANT.set(k, p);
  return p;
}

/**
 * Lädt die Aufnahmen, sobald es einen Audio-Kontext gibt. Fehler bleiben still, scheitert eine (schwaches WLAN),
 * holt der nächste Tipp die fehlenden nach. Die der Kosmetik nur, wenn sie schon jemand braucht.
 */
export function loadSamples(ac: AudioContext): void {
  CTX = ac;
  for (const [k, run] of WANT) if (!run) void wantSample(k);
  if (started) return;
  started = true;
  import('./samples-urls')
    .then(({ URLS }) => {
      const names = (Object.keys(URLS) as SampleName[]).filter((k) => !LAZY.has(k));
      total = names.length;
      names.forEach((k) => {
        if (BUF.has(k)) return;
        fetchOne(ac, k)
          .then((ok) => {
            if (!ok) started = false;
          })
          .catch(() => (started = false));
      });
    })
    .catch(() => (started = false));
}

/** Dev-Menü: Wie viele Aufnahmen sind geladen? */
export const sampleStatus = (): { started: boolean; loaded: number; total: number } => ({
  started,
  loaded: BUF.size,
  total,
});

/** Spielt eine Aufnahme. Gibt ihre Länge in Sekunden zurück oder null, wenn sie noch nicht geladen ist. */
export function playSample(ac: AudioContext, name: SampleName, out: AudioNode, vol = 1, at = 0): number | null {
  return startSample(ac, name, out, vol, at)?.dur ?? null;
}

/**
 * Wie playSample, mit Möglichkeit zum Abbrechen (sanft in 40 ms). `loop` wiederholt, bis jemand abbricht (Becher). `rate`
 * legt Tempo und Tonhöhe fest, dann ohne die zufällige Streuung.
 */
export function startSample(
  ac: AudioContext,
  name: SampleName,
  out: AudioNode,
  vol = 1,
  at = 0,
  loop = false,
  rate?: number,
): { dur: number; stop: () => void } | null {
  const e = BUF.get(name);
  if (!e) return null;
  const b = e.b;
  const s = ac.createBufferSource();
  const g = ac.createGain();
  s.buffer = b;
  s.loop = loop;
  s.playbackRate.value = rate ?? (JITTER.has(name) ? 0.96 + Math.random() * 0.08 : 1);
  g.gain.value = vol * e.g;
  s.connect(g);
  g.connect(out);
  s.start(at || ac.currentTime);
  return {
    dur: b.duration / s.playbackRate.value,
    stop: () => {
      try {
        g.gain.setTargetAtTime(0, ac.currentTime, 0.015);
        s.stop(ac.currentTime + 0.1);
      } catch {
        /* schon vorbei */
      }
    },
  };
}
