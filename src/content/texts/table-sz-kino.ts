/*
 * Texte des Schnautz-Rundenendes (2.11, src/ui/schnautz/kino.ts, lädt nach): Banner, Plaketten und Rundenansage.
 * Namen kommen schon maskiert, „du“ klein, die Oberfläche setzt den Satzanfang groß.
 */

const leben = (n: number): string => (n === 2 ? 'zwei Leben' : 'ein Leben');

/** Folge für eine Gruppe gleicher Folgen. `names` schon verbunden, `many` mehr als eine Person */
type Group = (names: string, many: boolean) => string;

export const SZ_KINO = {
  show: 'Aufdecken …',
  /** Etikett am Klopfer, bis er aufdeckt */
  knocked: '✊ geklopft',
  /** Titel und Zeichen des Banners gehören dem Ereignis */
  title: { knock: 'Aufgedeckt!', schnautz: 'Schnautz!', feuer: 'Feuer!' },
  icon: { knock: '🃏', schnautz: '⭐', feuer: '🔥' },
  /** Stempel beim Heben */
  stamp31: '⭐ 31',
  knockWith: (who: string, mine: boolean, val: string): string => `${who} ${mine ? 'klopfst' : 'klopft'} mit ${val}`,
  has31: (who: string, mine: boolean): string => `${who} ${mine ? 'hast' : 'hat'} 31`,
  hasFire: (who: string, mine: boolean): string => `${who} ${mine ? 'hast' : 'hat'} drei Asse`,
  /** „Kalle hat nur 19 ♣“, `me`: ich bin dabei */
  low: (names: string, many: boolean, me: boolean, val: string): string =>
    `${names} ${many ? (me ? 'habt' : 'haben') : me ? 'hast' : 'hat'} nur ${val}`,
  /** Der Klopfer selbst hat am wenigsten */
  lowSelf: (mine: boolean): string => ` und ${mine ? 'hast' : 'hat'} am wenigsten`,
  same: (names: string, many: boolean, me: boolean): string =>
    `${names} ${many ? (me ? 'habt' : 'haben') : me ? 'hast' : 'hat'} genauso wenig`,
  tie: 'Gleichstand, niemand verliert ein Leben.',
  /** Persönliche Folge als Plakette */
  mine: {
    life: (n: number): string => `💔 ${n === 2 ? 'Zwei Leben' : 'Ein Leben'} weg`,
    swim: '🛟 Du schwimmst jetzt',
    out: '🫧 Du gehst unter',
    /** Untergang zusammen mit anderen, eine Plakette statt zwei */
    outWith: (names: string): string => `🫧 Du und ${names} gehen unter`,
  },
  /** Gleiche Folgen anderer, zusammengefasst. `n` 0: ein oder zwei Leben gemischt */
  others: {
    life:
      (n: number): Group =>
      (names, many) =>
        n ? `💔 ${names} ${many ? 'verlieren je' : 'verliert'} ${leben(n)}` : `💔 ${names} verlieren Leben`,
    swim: ((names, many) => `🛟 ${names} ${many ? 'schwimmen' : 'schwimmt'} jetzt`) as Group,
    out: ((names, many) => `🫧 ${names} ${many ? 'gehen' : 'geht'} unter`) as Group,
  },
  /** Statt vieler Namen in einer Plakette */
  people: (n: number): string => `${n} Leute`,
  /** Statt vieler Namen neben „Du“ */
  othersN: (n: number): string => `${n} andere`,
  /** Rundenansage, klein: „Runde 3 · Elfi gibt, du fängst an“, Runde 1 stattdessen „Runde 1 · “ und das Ziel */
  round: (r: number, dealer: string, dMine: boolean, start: string, sMine: boolean): string =>
    `Runde ${r} · ${dealer} ${dMine ? 'gibst' : 'gibt'}, ${start} ${sMine ? 'fängst' : 'fängt'} an`,
  /** In Runde 1 statt Geber und Anfang: das Ziel, kurz genug für eine kleine Meldung */
  goal: 'Schwächste Hand verliert ein Leben',
  /** Vor dem Ziel in Runde 1 */
  round1: 'Runde 1 · ',
  /** Man selbst in Banner und Rundenansage, klein */
  du: 'du',
} as const;
