/*
 * Pasch am Tisch mit echten Browsern: Becher antippen und wischen, Würfel per Ziehen und per Tipp in die Bank, gleiche
 * Augen und gleiche Flugbahn beim Gast, pashake einmal je Wurf, Bank nach dem dritten Wurf voll und sortiert, Eintragen
 * im Block, fremder Block, Pasch- und Pech-Moment bei allen, Stechen über zwei Runden, eine ganze kurze Partie mit
 * flotter KI bis zum Blatt und Pasch am offenen Tisch.
 *
 * Augen erzwingt der Gastgeber über `force`: Die Spiellogik würfelt mit rnd() aus src/game/cards.ts, das ohne eigenen
 * Zufall je Wert ein crypto.getRandomValues(new Uint32Array(1)) zieht. Lagen baut `setup` direkt im Spielstand.
 * Klänge zählt ein Mitschnitt von AudioBufferSourceNode.start mit der Adresse der Aufnahme (`jingles`).
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { LogEntry, PaField, PaState, State } from '../../src/game/types';
import {
  chooseGame,
  closeAll,
  desktop,
  Errors,
  fitFindings,
  hostTable,
  joinTable,
  mustView,
  phone,
  quickBots,
  sheetFindings,
  START,
  startGame,
  startReady,
  view,
} from './helpers';

test.afterEach(closeAll);

type Roll = Extract<LogEntry, { k: 'paroll' }>;
type Score = Extract<LogEntry, { k: 'pascore' }>;

/** Mitschnitt je Seite: gespielte Aufnahmen und Meldungen am Tisch (auch solche, die gleich wieder verschwinden) */
async function record(ctx: BrowserContext): Promise<void> {
  await ctx.addInitScript(() => {
    const w = window as unknown as { __played: { n: string; at: number }[]; __msgs: { el: Element; at: number }[] };
    w.__played = [];
    w.__msgs = [];
    const tag = new WeakMap<object, string>();
    const ab = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function (this: Response) {
      const b = await ab.call(this);
      tag.set(b, this.url);
      return b;
    };
    const dec = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = function (this: BaseAudioContext, b: ArrayBuffer) {
      const u = tag.get(b);
      return dec.call(this, b).then((x) => {
        if (u) tag.set(x, u);
        return x;
      });
    } as typeof dec;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: number[]) {
      const u = this.buffer ? tag.get(this.buffer) : undefined;
      if (u) w.__played.push({ n: u.split('/').pop()?.split(/[-.]/)[0] ?? '', at: Date.now() });
      return start.apply(this, a as [number?, number?, number?]);
    };
    const SEL = '#announce .ann, #fly .tauntlbl, #fly .fieldlbl, #fly .floatlbl, #fly .nopelbl, #toasts .toast';
    new MutationObserver((ms) => {
      for (const m of ms)
        m.addedNodes.forEach((n) => {
          if (!(n instanceof Element)) return;
          for (const el of [n, ...n.querySelectorAll('*')]) if (el.matches(SEL)) w.__msgs.push({ el, at: Date.now() });
        });
    }).observe(document, { childList: true, subtree: true });
  });
}

const now = (p: Page): Promise<number> => p.evaluate(() => Date.now());

/** Gespielte Jingles seit `since` (Uhr der Seite) */
const jingles = (p: Page, since: number): Promise<string[]> =>
  p.evaluate(
    (t) =>
      (window as unknown as { __played: { n: string; at: number }[] }).__played
        .filter((x) => x.at >= t && x.n.startsWith('j'))
        .map((x) => x.n),
    since,
  );

/** Meldungen seit `since` als „Klasse Text“ (ann, tauntlbl, nopelbl, toast …) */
const msgs = (p: Page, since: number): Promise<string[]> =>
  p.evaluate(
    (t) =>
      (window as unknown as { __msgs: { el: Element; at: number }[] }).__msgs
        .filter((x) => x.at >= t)
        .map((x) => `${x.el.classList[0]} ${(x.el.textContent ?? '').replace(/\s+/g, ' ').trim()}`),
    since,
  );

async function expectMsg(p: Page, since: number, re: RegExp, timeout = 10_000): Promise<void> {
  await expect
    .poll(async () => (await msgs(p, since)).some((m) => re.test(m)), { timeout, message: String(re) })
    .toBe(true);
}

async function expectJingle(p: Page, since: number, name: string): Promise<void> {
  await expect.poll(() => jingles(p, since), { timeout: 10_000, message: `Jingle ${name}` }).toContain(name);
}

/** Klänge laden beim ersten Tipp: ein Loslassen auf der Seite reicht (unlockAudio) */
async function unlock(p: Page): Promise<void> {
  await p.evaluate(() => document.dispatchEvent(new PointerEvent('pointerup')));
}

/** Augen für die nächsten Würfe beim Gastgeber festlegen (je Würfel ein Wert, in der Reihenfolge der Ziehung) */
async function force(host: Page, dice: number[]): Promise<void> {
  await host.evaluate((d) => {
    const w = window as unknown as { __q: number[]; __crv?: Crypto['getRandomValues'] };
    w.__q = d.map((n) => (n - 1) / 6 + 0.05);
    if (w.__crv) return;
    const real = crypto.getRandomValues.bind(crypto);
    w.__crv = real;
    crypto.getRandomValues = (<T extends ArrayBufferView | null>(a: T): T => {
      if (w.__q.length && a instanceof Uint32Array && a.length === 1) {
        a[0] = Math.floor((w.__q.shift() as number) * 4294967296);
        return a;
      }
      return real(a as never) as T;
    }) as Crypto['getRandomValues'];
  }, dice);
}

/** Wie viele erzwungene Werte noch übrig sind */
const forced = (host: Page): Promise<number> =>
  host.evaluate(() => (window as unknown as { __q?: number[] }).__q?.length ?? 0);

/** Lage beim Gastgeber: Zug an `who`, Wurf `roll` mit `dice`, nichts gehalten. `even`: nächste Lognummer gerade. */
async function setTurn(host: Page, who: string, roll: number, dice: number[], even = false, clear: PaField[] = []) {
  await host.evaluate(
    ({ who, roll, dice, even, clear }) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const P = st.pa!;
      st.turn = st.players.findIndex((p) => p.id === who);
      P.roll = roll;
      P.dice = [...dice];
      P.held = [false, false, false, false, false];
      delete P.shk;
      for (const f of clear) delete P.P[who][f];
      st.n++;
      if (even && (st.n + 1) % 2) st.n++;
      s.hostCommit();
    },
    { who, roll, dice, even, clear },
  );
  await expect.poll(async () => (await view(host))?.pa?.roll).toBe(roll);
}

const hostLog = async (host: Page): Promise<LogEntry[]> => (await mustView(host)).log;
const lastRoll = async (p: Page): Promise<Roll | undefined> =>
  (await view(p))?.log.filter((e): e is Roll => e.k === 'paroll').at(-1);

/** Würfel liegen: nichts fliegt, nichts wartet auf die Landung */
async function settled(p: Page): Promise<void> {
  await expect
    .poll(
      () =>
        p.evaluate(
          () =>
            !document.querySelector('#pafly')?.childElementCount &&
            !document.querySelector('#me .pawait, #center .pdie.air'),
        ),
      { message: 'Würfel liegen' },
    )
    .toBe(true);
}

/** Augen, wie die Seite sie zeigt, nach Würfelindex (Wurfzone und Bank) */
const shownDice = (p: Page): Promise<number[]> =>
  p.evaluate(() => {
    const out = [0, 0, 0, 0, 0];
    document
      .querySelectorAll<HTMLElement>('#center .pamid .pdie[data-i]:not(.prest)')
      .forEach((e) => (out[Number(e.dataset.i)] = e.querySelectorAll('i').length));
    return out;
  });

/** Augen in der Bank von links nach rechts und wie viele Würfel noch in der Wurfzone liegen */
const bankOf = (p: Page): Promise<{ bank: number[]; tray: number }> =>
  p.evaluate(() => ({
    bank: [...document.querySelectorAll('#center .pbank .pdie')].map((e) => e.querySelectorAll('i').length),
    tray: document.querySelectorAll('#center .ptray .pdie:not(.prest)').length,
  }));

const desc = (a: number[]): number[] => [...a].sort((x, y) => y - x);

/** Finger per CDP: aufsetzen, optional halten, in Schritten ziehen, loslassen */
async function finger(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  { steps = 10, hold = 0, gap = 16 } = {},
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const pt = (p: { x: number; y: number }) => [{ x: p.x, y: p.y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from) });
  if (hold) await page.waitForTimeout(hold);
  for (let k = 1; k <= steps; k++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: pt({ x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps }),
    });
    await page.waitForTimeout(gap);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

async function mid(page: Page, sel: string): Promise<{ x: number; y: number }> {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error(`${sel} nicht sichtbar`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Becher halten (klappert, pashake) und zur Tischmitte wischen. `dy` positiv wischt nach hinten und wirft nicht. */
async function swipeCup(page: Page, dy = -190, dx = 25): Promise<void> {
  await expect(page.locator('#me .pacup')).toBeVisible();
  const c = await mid(page, '#me .pacup');
  await finger(page, c, { x: c.x + dx, y: c.y + dy }, { steps: 5, hold: 350, gap: 12 });
}

const tapCup = (page: Page): Promise<void> => page.locator('#me [data-act=paroll]').tap();

const blockOpen = (p: Page): Promise<boolean> => p.evaluate(() => !!document.querySelector('.pame.paopen'));

async function openBlock(p: Page): Promise<void> {
  await expect
    .poll(async () => {
      if (!(await blockOpen(p))) await p.locator('#me [data-act=pablock]').tap();
      return blockOpen(p);
    })
    .toBe(true);
}

/** Große Ansagen abwarten, damit nichts über dem nächsten Tipp liegt */
async function quiet(p: Page): Promise<void> {
  await expect
    .poll(() => p.evaluate(() => document.querySelectorAll('#announce .ann').length), { timeout: 15_000 })
    .toBe(0);
}

/** Zwei Handys an einem Pasch-Tisch, `bots` KIs dazu, Partie läuft. Gibt Seiten und Platz-IDs zurück. */
async function table(browser: Browser, errors: Errors, bots = 0, short = false) {
  const hctx = await phone(browser);
  const gctx = await phone(browser);
  for (const c of [hctx, gctx]) await record(c);
  const host = errors.watch(await hctx.newPage(), 'host');
  const guest = errors.watch(await gctx.newPage(), 'gast');
  const code = await hostTable(host, 'Tahna');
  await chooseGame(host, 'pasch');
  await joinTable(guest, code, 'Lena');
  await expect.poll(async () => (await view(host))?.players.length).toBe(2);
  await host.evaluate(
    ({ bots, short }) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const e = s.act(st, s.App.me, { type: 'rules', rules: { seats: 2 + bots } });
      if (e) throw new Error(String(e));
      for (let i = 0; i < bots; i++) {
        const err = s.act(st, s.App.me, { type: 'addbot' });
        if (err) throw new Error(String(err));
      }
      st.rules.pa = { ...st.rules.pa!, short };
      s.hostCommit();
    },
    { bots, short },
  );
  await expect.poll(async () => (await view(host))?.players.length).toBe(2 + bots);
  for (const p of [host, guest]) await unlock(p);
  await startGame(host);
  for (const p of [host, guest]) await expect(p.locator('#table[data-game=pasch] .pamid')).toBeVisible();
  const v = await mustView(host);
  const id = (name: string) => v.players.find((p) => p.name === name)!.id;
  return { host, guest, tahna: id('Tahna'), lena: id('Lena'), bots: v.players.filter((p) => p.bot).map((p) => p.id) };
}

test('Würfeln per Tipp und Wisch, halten per Ziehen und Tipp, Bank, Block, fremder Block, Pasch und Pech bei allen', async ({
  browser,
}) => {
  const errors = new Errors();
  const { host, guest, tahna, lena } = await table(browser, errors);

  // Wurf 1 des Gastes per Becher-Tipp: gleiche Augen und gleiche Flugbahn bei beiden
  await setTurn(host, lena, 0, [0, 0, 0, 0, 0]);
  await force(host, [2, 5, 3, 6, 1]);
  await tapCup(guest);
  await expect.poll(async () => (await lastRoll(host))?.r).toBe(1);
  const r1 = (await lastRoll(host))!;
  expect(r1.p).toBe(lena);
  expect(r1.d).toEqual([2, 5, 3, 6, 1]);
  expect(r1.fl).toEqual({ a: 0, v: 50 });
  await expect.poll(async () => (await lastRoll(guest))?.n).toBe(r1.n);
  expect(await lastRoll(guest)).toEqual(r1);
  for (const p of [host, guest]) await settled(p);
  expect(await shownDice(host)).toEqual(r1.d);
  expect(await shownDice(guest)).toEqual(r1.d);

  // Halten: die 2 per Ziehen in die Bank, die 6 per Tipp. Die Bank sortiert hoch links, auch beim Gastgeber
  await finger(
    guest,
    await mid(guest, '#center [data-drag=tray][data-i="0"]'),
    await mid(guest, '#center [data-drop=hold]'),
    {
      steps: 12,
      hold: 60,
      gap: 20,
    },
  );
  await expect.poll(async () => (await view(host))?.pa?.held[0]).toBe(true);
  // Klicks bis GUARD_MS (400 ms) nach einem Ziehen gehören noch zur Geste (src/ui/table/drag-motor.ts)
  await guest.waitForTimeout(450);
  await guest.locator('#center [data-act=padie][data-i="3"]').tap();
  await expect.poll(async () => (await view(host))?.pa?.held).toEqual([true, false, false, true, false]);
  for (const p of [guest, host]) await expect.poll(async () => (await bankOf(p)).bank).toEqual([6, 2]);

  // Wurf 2 per Wischen. Vorher einmal halten und nach hinten wischen: klappert, wirft nicht. Geschüttelt wird je Wurf
  // nur einmal gemeldet, auch wenn der Becher zweimal klappert.
  await swipeCup(guest, 40, 0);
  await expect
    .poll(async () => (await hostLog(host)).filter((e) => e.k === 'pashake' && (e.n ?? 0) > (r1.n ?? 0)).length)
    .toBe(1);
  expect((await view(host))?.pa?.roll).toBe(1);
  await force(host, [4, 1, 5]);
  await swipeCup(guest);
  await expect.poll(async () => (await lastRoll(host))?.r).toBe(2);
  const r2 = (await lastRoll(host))!;
  expect(r2.d).toEqual([2, 4, 1, 6, 5]);
  expect(r2.h).toEqual([0, 3]);
  expect(r2.fl).toBeDefined();
  expect(r2.fl).not.toEqual({ a: 0, v: 50 });
  const shakes = (await hostLog(host)).filter(
    (e) => e.k === 'pashake' && (e.n ?? 0) > (r1.n ?? 0) && (e.n ?? 0) < (r2.n ?? 0),
  );
  expect(shakes.length).toBe(1);
  await expect.poll(async () => (await lastRoll(guest))?.n).toBe(r2.n);
  expect(await lastRoll(guest)).toEqual(r2);
  for (const p of [host, guest]) await settled(p);
  expect(await shownDice(host)).toEqual(r2.d);

  // Wurf 3 per Tipp: danach wandern alle Würfel in die Bank, sortiert, bei beiden
  await force(host, [3, 6, 4]);
  await tapCup(guest);
  await expect.poll(async () => (await lastRoll(host))?.r).toBe(3);
  const r3 = (await lastRoll(host))!;
  expect(r3.d).toEqual([2, 3, 6, 6, 4]);
  for (const p of [guest, host])
    await expect.poll(() => bankOf(p), { message: 'Bank voll und sortiert' }).toEqual({ bank: desc(r3.d), tray: 0 });
  expect(await shownDice(host)).toEqual(r3.d);

  // Eintragen im offenen Block: Chance per Tipp, der Block klappt zu
  await openBlock(guest);
  await settled(guest);
  await expect(guest.locator('#me .pblock [data-f=chance].can')).toBeVisible();
  await guest.locator('#me .pblock [data-f=chance]').tap();
  await expect
    .poll(async () => (await hostLog(host)).filter((e): e is Score => e.k === 'pascore').at(-1))
    .toMatchObject({ p: lena, f: 'chance', pts: 21 });
  await expect.poll(() => blockOpen(guest)).toBe(false);
  expect((await mustView(host)).players[(await mustView(host)).turn].id).toBe(tahna);

  // Fremder Block: Antippen öffnet ihn an der Stelle des eigenen, ein zweiter Tipp schließt ihn
  await guest.locator(`[data-act=aim][data-pid="${tahna}"]`).first().tap();
  await expect(guest.locator('#papeek')).toBeVisible();
  await expect(guest.locator('#papeek')).toContainText('Tahna');
  expect(await fitFindings(guest, ['#me'])).toEqual([]);
  await guest.locator(`[data-act=aim][data-pid="${tahna}"]`).first().tap();
  await expect(guest.locator('#papeek')).toHaveCount(0);

  // Pasch-Moment: der Gastgeber wirft fünf Sechsen, große Ansage und Jingle bei beiden
  await quiet(host);
  await force(host, [6, 6, 6, 6, 6]);
  let t = { h: await now(host), g: await now(guest) };
  await tapCup(host);
  await expect.poll(async () => (await lastRoll(guest))?.d).toEqual([6, 6, 6, 6, 6]);
  await expectMsg(host, t.h, /^ann .*Pasch/);
  await expectMsg(guest, t.g, /^ann .*Pasch/);
  await expectJingle(host, t.h, 'jpasch');
  await expectJingle(guest, t.g, 'jpasch');
  await settled(guest);
  expect(await shownDice(guest)).toEqual([6, 6, 6, 6, 6]);

  // Pech-Moment: nach dem dritten Wurf streicht der Gastgeber das Feld Pasch. Spott und Pech-Jingle bei beiden (die
  // Lognummer ist gerade, sonst spotten nur die Betroffenen)
  for (const p of [host, guest]) await quiet(p);
  await setTurn(host, tahna, 3, [1, 2, 4, 4, 6], true, ['pasch']);
  await openBlock(host);
  t = { h: await now(host), g: await now(guest) };
  await host.locator('#me .pblock [data-f=pasch]').tap();
  await expect
    .poll(async () => (await hostLog(host)).filter((e): e is Score => e.k === 'pascore').at(-1))
    .toMatchObject({ p: tahna, f: 'pasch', pts: 0 });
  const pech = (await hostLog(host)).filter((e): e is Score => e.k === 'pascore').at(-1)!;
  expect((pech.n ?? 1) % 2).toBe(0);
  await expectMsg(host, t.h, /^tauntlbl /);
  await expectMsg(guest, t.g, /^tauntlbl /);
  await expectJingle(host, t.h, 'jfail_pa');
  await expectJingle(guest, t.g, 'jfail_pa');

  // Geschüttelt wird je Wurf höchstens einmal gemeldet, über die ganze Partie
  const log = await hostLog(host);
  let since = 0;
  for (const e of log) {
    if (e.k === 'paroll' || e.k === 'pascore') since = 0;
    if (e.k === 'pashake') expect(++since).toBe(1);
  }
  expect(errors.list).toEqual([]);
});

test('Gleichstand am Ende: Stechen über zwei Runden, Plätze nach dem Ausscheiden', async ({ browser }) => {
  const errors = new Errors();
  const { host, guest, tahna, lena, bots } = await table(browser, errors, 1);
  await quickBots(host);
  // Alle Blöcke voll und gleich, nur beim Gastgeber fehlt die Chance. Er trägt 20 ein, dann liegen alle drei gleichauf.
  const FULL: Partial<Record<PaField, number>> = {
    n1: 3,
    n2: 6,
    n3: 9,
    n4: 12,
    n5: 15,
    n6: 18,
    k3: 20,
    k4: 0,
    full: 25,
    small: 30,
    large: 40,
    pasch: 0,
    chance: 20,
  };
  await host.evaluate(
    ({ F, tahna }) => {
      const s = window.__schnautz!;
      const st = s.H.st as State;
      const P = st.pa as PaState;
      st.players.forEach((p) => (P.P[p.id] = { ...F }));
      delete P.P[tahna].chance;
      P.x = {};
      P.t = 3 * 13 - 1;
      P.r = 13;
      st.turn = st.players.findIndex((p) => p.id === tahna);
      P.roll = 1;
      P.dice = [6, 6, 4, 2, 2];
      P.held = [false, false, false, false, false];
      st.n++;
      s.hostCommit();
    },
    { F: FULL, tahna },
  );
  await expect.poll(async () => (await view(host))?.pa?.dice).toEqual([6, 6, 4, 2, 2]);
  const ids = (await mustView(host)).players.map((p) => p.id);
  expect(ids).toEqual([tahna, lena, bots[0]]);
  // Runde 1: die ersten beiden werfen je fünf Sechsen (Pasch im Stechen), die KI scheidet aus. Runde 2: Lena gewinnt.
  await force(host, [6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 1, 1, 2, 2, 3, 5, 5, 5, 5, 4, 6, 6, 6, 6, 5]);
  const t = { h: await now(host), g: await now(guest) };
  await openBlock(host);
  await host.locator('#me .pblock [data-f=chance]').tap();
  await expect.poll(async () => (await view(host))?.pa?.s?.ids).toEqual(ids);
  await expectMsg(host, t.h, /^ann .*Stechen/);
  await expectMsg(guest, t.g, /^ann .*Stechen/);

  let k = 0;
  const pasch = { h: 0, g: 0 };
  for (let i = 0; i < 200; i++) {
    const v = await mustView(host);
    if (v.phase !== 'play') break;
    const who = v.players[v.turn]?.id;
    const page = who === tahna ? host : who === lena ? guest : null;
    if (page && (await page.locator('#me [data-act=paroll]:not([aria-disabled])').count())) {
      const n0 = v.n;
      if (!pasch.h) pasch.h = await now(host);
      if (!pasch.g) pasch.g = await now(guest);
      // Abwechselnd antippen und wischen
      if (k++ % 2) await swipeCup(page);
      else await tapCup(page);
      await expect.poll(async () => (await view(host))?.n).not.toBe(n0);
    } else await host.waitForTimeout(250);
  }
  // Pasch im Stechen ist groß, bei beiden
  await expectMsg(host, pasch.h, /^ann .*Pasch/);
  await expectMsg(guest, pasch.g, /^ann .*Pasch/);
  expect(await forced(host)).toBe(0);

  const ve = await mustView(host);
  expect(ve.phase).toBe('over');
  const stich = ve.log.filter((e) => e.k === 'pastich');
  expect(stich.length).toBe(2);
  expect(ve.winner).toBe(lena);
  const place = Object.fromEntries(ve.players.map((p) => [p.id, p.place]));
  expect(place).toEqual({ [lena]: 1, [tahna]: 2, [bots[0]]: 3 });
  await expect.poll(async () => (await view(guest))?.players.find((p) => p.id === lena)?.place).toBe(1);

  // Blatt: wer später ausscheidet, steht weiter vorn
  for (const p of [host, guest]) {
    await expect(p.locator('#overlay .paper.result')).toBeVisible({ timeout: 45_000 });
    await expect
      .poll(() =>
        p.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('#overlay .paper.result .row[data-pid]')].map(
            (r) => r.dataset.pid,
          ),
        ),
      )
      .toEqual([lena, tahna, bots[0]]);
    expect(await sheetFindings(p)).toEqual([]);
  }
  expect(errors.list).toEqual([]);
});

test('kurze Partie mit flotter KI: beide spielen per Becher und Vorschlag bis zum Blatt', async ({ browser }) => {
  const errors = new Errors();
  const { host, guest, tahna, lena } = await table(browser, errors, 1, true);
  await quickBots(host);
  let turns = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 180_000) {
    const v = await mustView(host);
    if (v.phase !== 'play') break;
    const who = v.players[v.turn]?.id;
    const page = who === tahna ? host : who === lena ? guest : null;
    if (!page) {
      await host.waitForTimeout(200);
      continue;
    }
    // Erst auf den Stand warten, den der Gastgeber schon hat, dann liegen die Würfel
    await expect.poll(async () => (await view(page))?.n).toBeGreaterThanOrEqual(v.n);
    await settled(page);
    const P = v.pa!;
    const cup = page.locator('#me [data-act=paroll]:not([aria-disabled])');
    const pick = page.locator('#me .ppicks [data-act=pafield]:not([aria-disabled])').first();
    if (P.roll === 0 || P.s) await cup.tap();
    else if (P.roll < 3 && turns % 3 === 1 && (await cup.count())) await cup.tap();
    else if (await pick.count()) {
      await pick.tap();
      turns++;
    } else {
      await openBlock(page);
      await page.locator('#me .pblock .pf.can').first().tap();
      turns++;
    }
    await expect.poll(async () => (await view(host))?.n, { timeout: 20_000 }).not.toBe(v.n);
  }
  const ve = await mustView(host);
  expect(ve.phase).toBe('over');
  // Kurze Partie: sieben Felder je Platz
  for (const p of ve.players) expect(Object.keys(ve.pa!.P[p.id]).length).toBe(7);
  for (const p of [host, guest]) {
    await expect(p.locator('#overlay .paper.result')).toBeVisible({ timeout: 45_000 });
    await expect(p.locator('#overlay .paper.result .row[data-pid]')).toHaveCount(3);
    expect(await sheetFindings(p)).toEqual([]);
    expect(await fitFindings(p)).toEqual([]);
  }
  expect(errors.list).toEqual([]);
});

/** Verzeichnis in Supabase per Route abfangen, wie in open.spec.ts */
async function stubDir(
  ctx: BrowserContext,
): Promise<{ calls: { name: string; body: Record<string, unknown> }[]; rows: unknown[] }> {
  const s = { calls: [] as { name: string; body: Record<string, unknown> }[], rows: [] as unknown[] };
  const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  await ctx.addInitScript(() => localStorage.setItem('schnautz:dirtest', '"1"'));
  await ctx.route(
    (u) => u.hostname.endsWith('supabase.co'),
    async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const name = req.url().split('/rpc/')[1] ?? req.url();
      let body: Record<string, unknown> = {};
      try {
        body = (req.postDataJSON() as Record<string, unknown>) ?? {};
      } catch {
        // kein JSON
      }
      s.calls.push({ name, body });
      if (name === 'tisch_melden') return route.fulfill({ headers: CORS, json: { gesperrt: [] } });
      if (name === 'offene_tische') return route.fulfill({ headers: CORS, json: s.rows });
      return route.fulfill({ status: 204, headers: CORS });
    },
  );
  return s;
}

test('offener Tisch mit Pasch: Eintrag nennt Pasch, Gast tritt aus der Liste bei und würfelt', async ({ browser }) => {
  const errors = new Errors();
  const hctx = await desktop(browser);
  const hs = await stubDir(hctx);
  const host = errors.watch(await hctx.newPage(), 'host');
  const code = await hostTable(host, 'Tahna');
  await chooseGame(host, 'pasch');
  await host.click('#btn-open');
  await expect.poll(() => host.evaluate(() => window.__schnautz?.App.view?.rules.open)).toBe(true);
  await expect
    .poll(() => hs.calls.filter((c) => c.name === 'tisch_melden').at(-1)?.body.p_spiel, { timeout: 15_000 })
    .toBe('pasch');

  const gctx = await desktop(browser);
  const gs = await stubDir(gctx);
  gs.rows = [{ code, spiel: 'pasch', frei: 1, plaetze: 2, laeuft: false, gastgeber: 'Tahna', kennung: '' }];
  const guest = errors.watch(await gctx.newPage(), 'gast');
  await guest.goto(START);
  await startReady(guest);
  await guest.fill('#name', 'Lena');
  await guest.click('#btn-open-list');
  const row = guest.locator('#modal .otables .orow', { hasText: 'Tahna' });
  await expect(row).toBeVisible();
  await row.locator('[data-o=join]').click();
  await expect.poll(async () => (await view(host))?.players.map((p) => p.name)).toEqual(['Tahna', 'Lena']);
  await expect.poll(async () => (await view(guest))?.game).toBe('pasch');

  await startGame(host);
  for (const p of [host, guest]) await expect(p.locator('#table[data-game=pasch] .pamid')).toBeVisible();
  const lena = (await mustView(host)).players.find((p) => p.name === 'Lena')!.id;
  await setTurn(host, lena, 0, [0, 0, 0, 0, 0]);
  await guest.locator('#me [data-act=paroll]').click();
  await expect.poll(async () => (await lastRoll(host))?.p).toBe(lena);
  await expect.poll(async () => (await lastRoll(guest))?.d).toEqual((await lastRoll(host))!.d);
  await expect
    .poll(() => hs.calls.filter((c) => c.name === 'tisch_melden').at(-1)?.body.p_laeuft, { timeout: 40_000 })
    .toBe(true);
  expect(errors.list).toEqual([]);
});
