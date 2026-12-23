/*
 * W94 und W97 (2.28): iOS hat die App beendet. Ein frischer Tab im selben Speicher (localStorage bleibt, sessionStorage
 * fehlt) ist die neu geöffnete App: Sie bekommt den gespeicherten Tisch als `saved`, kommt mit `resume` zurück und
 * erfährt das Ergebnis einer verpassten Partie nachträglich, genau einmal.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import type { State } from '../../src/game/types';
import { appPage, msgs, send } from './app-tisch';
import {
  closeAll,
  desktop,
  Errors,
  fillWithBots,
  hostTable,
  joinTable,
  mustView,
  myId,
  START,
  startGame,
  startReady,
  view,
} from './helpers';

test.afterEach(closeAll);

type Saved = { role: 'host' | 'guest'; code: string; game?: string; at: number; running?: boolean };
type M = {
  e: string;
  state?: { saved?: Saved; match?: { table: string; n: number } };
  role?: string;
  n?: number;
  late?: true;
};

const all = async (p: Page): Promise<M[]> =>
  (await msgs(p)).map((x) => x.m).filter((m): m is M => typeof m === 'object');
const of = async (p: Page, e: string): Promise<M[]> => (await all(p)).filter((m) => m.e === e);
const match = async (p: Page) =>
  (await all(p))
    .map((m) => m.state?.match)
    .filter((x) => !!x)
    .at(-1);
const role = (p: Page) => p.evaluate(() => window.__schnautz?.App.role ?? null);
const state = (p: Page): Promise<State> =>
  p.evaluate(() => JSON.parse(JSON.stringify(window.__schnautz!.H.st)) as State);

/** App weg und neu geöffnet, zurück kommt der neue Tab auf der Startseite mit dem, was `ready` über den Tisch sagt */
async function relaunch(p: Page, errors: Errors, query = ''): Promise<{ p: Page; saved: Saved | undefined }> {
  const ctx = p.context();
  await p.close();
  const back = errors.watch(await ctx.newPage(), 'app2');
  await back.goto(START + query);
  await startReady(back);
  await expect.poll(async () => (await of(back, 'ready')).length).toBe(1);
  // Von selbst kehrt ohne den Merker in sessionStorage niemand zurück, das entscheidet die App
  expect(await role(back)).toBeNull();
  return { p: back, saved: (await of(back, 'ready'))[0].state!.saved };
}

async function resume(p: Page, code: string, as: 'host' | 'guest'): Promise<void> {
  await send(p, { t: 'resume', code });
  await expect.poll(async () => (await of(p, 'connected')).map((m) => m.role), { timeout: 60_000 }).toEqual([as]);
  expect(await role(p)).toBe(as);
  expect(await of(p, 'error')).toEqual([]);
}

/** Die laufende Partie beim Gastgeber in einem Zug zu Ende spielen, die KI zieht für alle */
const playOut = (host: Page): Promise<void> =>
  host.evaluate(() => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    for (let i = 0; i < 5000 && st.phase !== 'over'; i++) {
      for (const p of st.players) {
        const a = s.botDecide(s.viewFor(st, p.id), Math.random, 'normal');
        if (a && !s.act(st, p.id, a) && a.type !== 'ready') break;
      }
    }
    if (st.phase !== 'over') throw new Error(`nicht zu Ende: ${st.phase}`);
    s.hostCommit();
  });

/** Nächste Partie, alle bereit */
const again = (host: Page): Promise<void> =>
  host.evaluate(() => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    for (const p of [...st.players]) if (!p.bot) s.act(st, p.id, { type: 'ready' });
    s.act(st, s.App.me, { type: 'force' });
    if (st.phase === 'over') throw new Error('nächste Partie begann nicht');
    s.hostCommit();
  });

/** Spiel-Log und Verzeichnis sperrt die Attrappe selbst (appPage), das ist kein Fehler der Seite */
const real = (errors: Errors): string[] =>
  errors.list.filter((e) => !/^\[app2?\] console: Failed to load resource: net::ERR_FAILED$/.test(e));

async function appHost(browser: Browser, errors: Errors): Promise<{ app: Page; code: string }> {
  const app = await appPage(browser, errors);
  return { app, code: await hostTable(app, 'Tina') };
}

test('W94: Partie gegen die KI geht nach dem Neustart der App genau dort weiter', async ({ browser }) => {
  const errors = new Errors();
  const { app, code } = await appHost(browser, errors);
  await fillWithBots(app, 2);
  await startGame(app);
  const before = await state(app);
  const key = await match(app);
  // Auch nach langer Zeit: Ohne andere Menschen gibt es keinen Nachfolger, also auch keine Frist
  const { p, saved } = await relaunch(app, errors, '&hostlost=1');
  expect(saved).toMatchObject({ role: 'host', code, running: true, game: before.game });
  expect(Math.abs(Date.now() - saved!.at)).toBeLessThan(60_000);
  await resume(p, code, 'host');
  const after = await state(p);
  expect(after.phase).not.toBe('lobby');
  expect(after.evening?.starts).toBe(before.evening?.starts);
  expect(after.players.map((x) => x.id)).toEqual(before.players.map((x) => x.id));
  expect(await match(p)).toEqual(key);
  // Am Tisch steht `saved` nicht mehr im Stand
  expect((await of(p, 'state')).at(-1)!.state!.saved).toBeUndefined();
  expect(real(errors)).toEqual([]);
});

test('W94: Gastgeber kurz weg, der Gast bleibt und die Partie läuft weiter', async ({ browser }) => {
  const errors = new Errors();
  const { app, code } = await appHost(browser, errors);
  const guest = errors.watch(await (await desktop(browser)).newPage(), 'gast');
  await joinTable(guest, code, 'Kalle');
  await startGame(app);
  await expect.poll(async () => (await view(guest))?.phase).not.toBe('lobby');
  const key = await match(app);
  const starts = (await state(app)).evening?.starts;
  const { p } = await relaunch(app, errors);
  await resume(p, code, 'host');
  await expect
    .poll(async () => (await state(p)).players.filter((x) => !x.bot && x.online).length, { timeout: 60_000 })
    .toBe(2);
  expect(await role(guest)).toBe('guest');
  expect((await mustView(guest)).phase).not.toBe('lobby');
  expect(await match(p)).toEqual(key);
  expect((await state(p)).evening?.starts).toBe(starts);
  expect(real(errors)).toEqual([]);
});

test('W94: Hat inzwischen ein Gast übernommen, kommt der alte Gastgeber als Gast auf seinen Platz', async ({
  browser,
}) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const { app, code } = await appHost(browser, errors);
  const guest = errors.watch(await (await desktop(browser)).newPage(), 'gast');
  await joinTable(guest, code, 'Kalle', '&hostlost=3000');
  await startGame(app);
  await expect.poll(async () => (await view(guest))?.phase).not.toBe('lobby');
  const me = await myId(app);
  const { p, saved } = await relaunch(app, errors);
  expect(saved).toMatchObject({ role: 'host', code });
  await expect.poll(() => role(guest), { timeout: 60_000 }).toBe('host');
  await expect.poll(async () => (await view(guest))?.phase, { timeout: 30_000 }).toBe('lobby');
  await resume(p, code, 'guest');
  expect(await myId(p)).toBe(me);
  expect(real(errors)).toEqual([]);
});

test('W94, W97: Gast kommt mitten in die nächste Partie zurück und bekommt das verpasste Ergebnis einmal', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const app = await appPage(browser, errors);
  const code = await hostTable(host, 'Tina');
  await joinTable(app, code, 'Kalle-App');
  await startGame(host);
  await expect.poll(async () => (await match(app))?.n).toBe(1);
  const me = await myId(app);
  const ctx = app.context();
  await app.close();
  await expect
    .poll(async () => (await state(host)).players.find((x) => x.id === me)?.online, { timeout: 30_000 })
    .toBe(false);
  await playOut(host);
  const want = (await state(host)).prev!;
  await again(host);

  const p = errors.watch(await ctx.newPage(), 'app2');
  await p.goto(START);
  await startReady(p);
  await expect.poll(async () => (await of(p, 'ready')).length).toBe(1);
  expect((await of(p, 'ready'))[0].state!.saved).toMatchObject({ role: 'guest', code });
  await resume(p, code, 'guest');
  expect(await myId(p)).toBe(me);
  await expect.poll(async () => (await of(p, 'result')).length).toBe(1);
  expect((await of(p, 'result'))[0]).toMatchObject({
    late: true,
    n: 1,
    of: want.rk.length,
    ranking: want.rk.map(([id, place]) => ({ id, place })),
  });
  // Die laufende Partie endet ganz normal, mit ihrer eigenen Nummer
  expect((await mustView(p)).phase).not.toBe('over');
  await playOut(host);
  await expect.poll(async () => (await of(p, 'result')).length, { timeout: 30_000 }).toBe(2);
  expect((await of(p, 'result'))[1]).toMatchObject({ n: 2 });
  expect((await of(p, 'result'))[1].late).toBeUndefined();
  expect(real(errors)).toEqual([]);
});

test('W94: Ein Tisch, den es nicht mehr gibt, endet mit einem Fehler, Abbrechen führt ohne Rückfrage zurück', async ({
  browser,
}) => {
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const app = await appPage(browser, errors);
  const code = await hostTable(host, 'Tina');
  await joinTable(app, code, 'Kalle-App');
  const { p } = await relaunch(app, errors);
  await send(p, { t: 'resume', code: 'XXXXX' });
  await expect.poll(() => of(p, 'error')).toMatchObject([{ op: 'resume', code: 'resume.gone' }]);
  await host.close();
  await send(p, { t: 'resume', code });
  await expect(p.locator('#scr-wait')).toBeVisible();
  await send(p, { t: 'leave' });
  await expect(p.locator('#scr-start')).toBeVisible();
  expect(await of(p, 'ask')).toEqual([]);
  // Der Tisch bleibt gemerkt, der Gastgeber kann ja wiederkommen
  await expect.poll(async () => (await of(p, 'state')).at(-1)?.state?.saved?.code).toBe(code);
  expect(real(errors)).toEqual([]);
});
