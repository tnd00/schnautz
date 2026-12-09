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
  | 'crown'
  | 'cup'
  | 'cupslide'
  | 'deal'
  | 'deckempty'
  | 'dice'
  | 'diceplace'
  | 'dieoff'
  | 'done'
  | 'draw'
  | 'egg'
  | 'emote'
  | 'fire'
  | 'flip'
  | 'heart'
  | 'horn'
  | 'jduel'
  | 'jfail_pa'
  | 'jlose_dk'
  | 'jlose_sh'
  | 'jpasch'
  | 'jround_l'
  | 'jround_w'
  | 'jstart'
  | 'jtie'
  | 'jwin_cb'
  | 'jwin_dk'
  | 'jwin_pa'
  | 'jwin_sh'
  | 'jwin_sz'
  | 'knock'
  | 'land'
  | 'leave'
  | 'lift'
  | 'msg'
  | 'nope'
  | 'ooh'
  | 'peek'
  | 'pen'
  | 'pencall'
  | 'poo'
  | 'ready'
  | 'reset'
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
  | 'turnsoft';

/** Klänge, die oft hintereinander kommen, bekommen leicht wechselnde Tonhöhe, damit sie nicht maschinell wirken */
const JITTER: ReadonlySet<SampleName> = new Set(['card', 'deal', 'diceplace', 'land', 'pen', 'take']);

/** Geladene Aufnahmen samt Lautstärke (GAIN kommt mit den Adressen aus samples-urls.ts, das spart Platz im Einstiegsstück) */
const BUF = new Map<SampleName, { b: AudioBuffer; g: number }>();
let started = false;
let total = 0;

/**
 * Lädt die Aufnahmen, sobald es einen Audio-Kontext gibt. Fehler bleiben still, scheitert eine (schwaches WLAN),
 * holt der nächste Tipp die fehlenden nach.
 */
export function loadSamples(ac: AudioContext): void {
  if (started) return;
  started = true;
  import('./samples-urls')
    .then(({ URLS, GAIN }) => {
      const names = Object.keys(URLS) as SampleName[];
      total = names.length;
      names.forEach((k) => {
        if (BUF.has(k)) return;
        fetch(URLS[k])
          .then((r) => r.arrayBuffer())
          .then((b) => ac.decodeAudioData(b))
          .then((b) => BUF.set(k, { b, g: GAIN[k] }))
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

/** Wie playSample, mit Möglichkeit zum Abbrechen (sanft in 40 ms). `loop` wiederholt, bis jemand abbricht (Becher). */
export function startSample(
  ac: AudioContext,
  name: SampleName,
  out: AudioNode,
  vol = 1,
  at = 0,
  loop = false,
): { dur: number; stop: () => void } | null {
  const e = BUF.get(name);
  if (!e) return null;
  const b = e.b;
  const s = ac.createBufferSource();
  const g = ac.createGain();
  s.buffer = b;
  s.loop = loop;
  s.playbackRate.value = JITTER.has(name) ? 0.96 + Math.random() * 0.08 : 1;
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
