/* Probe, nie einchecken: Hängt der Web-Tisch beim App-Gast in Klingelstreich ab der zweiten Partie? (User, 30.12.2026) */
import { expect, test, type Page } from '@playwright/test';
import { appPage, msgs, send } from './app-tisch';
import { chooseGame, closeAll, desktop, Errors, hostTable, joinTable, myId, startGame } from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });
test.setTimeout(150_000);

type M = { e: string; [k: string]: unknown };
const stand = (p: Page) =>
  p.evaluate(() => {
    const v = window.__schnautz!.App.view!;
    const S = v.gl!;
    const dom = Object.fromEntries(
      [...document.querySelectorAll<HTMLElement>('#table .glopen')].map((e) => [
        e.dataset.gl!,
        e.querySelectorAll('.glc').length,
      ]),
    );
    const soll = Object.fromEntries(S.ids.map((id) => [id, Math.min(2, S.P[id].o.length)]));
    return {
      t: S.t,
      ab: S.ab,
      turn: S.turn,
      phase: v.phase,
      games: v.games,
      soll,
      dom,
      gleich: S.ids.every((id) => dom[id] === soll[id]),
      zu: document.querySelectorAll('#table .glopen .zu').length,
      dreh: document.querySelector('#me [data-act=glflip]')?.getAttribute('aria-disabled') ?? 'frei',
    };
  });

for (const nativ of [true, false])
  test(`Gast in der App, ${nativ ? 'mit' : 'ohne'} nativem Tisch, drei Partien am selben Tisch`, async ({
    browser,
  }) => {
    const errors = new Errors();
    const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
    const app = await appPage(browser, errors);
    const log = (s: string): void => console.log(`[${nativ ? 'nativ' : 'web'}] ${s}`);
    const code = await hostTable(host, 'Tina');
    await chooseGame(host, 'glocke');
    await joinTable(app, code, 'Kalle');
    const [hid, aid] = [await myId(host), await myId(app)];
    if (nativ) await send(app, { t: 'tisch', an: true, v: 1, kann: ['vomTisch', 'zeigen', 'knall', 'klingel'] });
    await startGame(host);
    const S = () =>
      host.evaluate(() => ({ t: window.__schnautz!.H.st!.gl!.t, turn: window.__schnautz!.H.st!.gl!.turn }));
    const aus = async (): Promise<M[]> => (await msgs(app)).map((x) => x.m as M).filter((m) => m?.e === 'tisch');
    let befund = 0;
    for (let partie = 1; partie <= 3; partie++) {
      if (partie > 1) {
        await host.evaluate(() => {
          const s = window.__schnautz!;
          const e = s.act(s.H.st!, s.App.me, { type: 'restart' });
          if (e) throw new Error(JSON.stringify(e));
          s.hostCommit();
        });
      }
      await app.waitForTimeout(700);
      for (let zug = 1; zug <= 9; zug++) {
        const vor = await S();
        const webTisch = !nativ || (await aus()).length > 0;
        if (vor.turn === aid && webTisch)
          await app
            .locator('#me [data-act=glflip]')
            .click({ timeout: 4000 })
            .catch((e: Error) => log(`P${partie} Z${zug} Tipp des Gasts geht nicht: ${e.message.split('\n')[0]}`));
        else if (vor.turn === aid) await send(app, { t: 'antippen', id: `deck:${aid}` });
        else await host.locator('#me [data-act=glflip]').click({ timeout: 4000 });
        const kam = await expect
          .poll(async () => (await S()).t, { timeout: 3000 })
          .toBeGreaterThan(vor.t)
          .then(
            () => true,
            () => false,
          );
        // Die App meldet jedes Bild, das sie zeigt
        if (nativ && !(await aus()).length)
          await app.evaluate(() => {
            const bild = window.__schnautz!.App.view!.gl!.t;
            (window as unknown as { schnautzFrame: { send(x: unknown): void } }).schnautzFrame.send({
              t: 'gesehen',
              um: Date.now(),
              bild,
            });
          });
        if (!kam) {
          befund++;
          log(`P${partie} Z${zug} HÄNGT: ${vor.turn === aid ? 'Gast' : 'Gastgeber'} dreht um, nichts passiert`);
        }
        // Jeder dritte Zug wird eine Fünf, der Gast klingelt am eigenen Gerät
        if (zug % 3 === 0) {
          await host.evaluate(
            ([h, g]) => {
              const s = window.__schnautz!;
              const G = s.H.st!.gl!;
              if (!G.P[h].o.length) (G.P[h].o.push('a21'), G.P[h].n--);
              if (!G.P[g].o.length) (G.P[g].o.push('a31'), G.P[g].n--);
              G.P[h].o[G.P[h].o.length - 1] = 'a21';
              G.P[g].o[G.P[g].o.length - 1] = 'a31';
              G.t++;
              G.five ??= G.t;
              delete G.was;
              s.hostCommit();
            },
            [hid, aid] as const,
          );
          await app.waitForTimeout(900);
          const b = (await S()).t;
          const vorBild = await host.evaluate(() => {
            const { t, ab, five, was, bad } = window.__schnautz!.H.st!.gl!;
            return JSON.stringify({ t, ab, five, was, bad });
          });
          if (webTisch)
            await app
              .locator('#glbell')
              .click({ timeout: 4000 })
              .catch((e: Error) => log(`P${partie} Z${zug} Klingel geht nicht: ${e.message.split('\n')[0]}`));
          else {
            await app.evaluate((bild) => {
              const f = (window as unknown as { schnautzFrame: { send(x: unknown): void } }).schnautzFrame;
              const jetzt = Date.now();
              if (window.__schnautz!.App.view!.gl!.t === bild) f.send({ t: 'gesehen', um: jetzt - 600, bild });
              f.send({ t: 'klingeln', um: jetzt });
            }, b);
          }
          const geholt = await expect
            .poll(async () => (await S()).t, { timeout: 4000 })
            .toBeGreaterThan(b)
            .then(
              () => true,
              () => false,
            );
          if (!geholt) {
            const wie = await host.evaluate(() => {
              const { H } = window.__schnautz!;
              const { t, ab, five, was, bad } = H.st!.gl!;
              return JSON.stringify({
                t,
                ab,
                five,
                was,
                bad,
                log: H.st!.log.slice(-5).map((e) => ({ ...e, name: undefined })),
              });
            });
            const grund = await app.evaluate(() =>
              [...document.querySelectorAll('.nopelbl')].map((e) => e.textContent),
            );
            log(`   Stand ${wie} vorher ${vorBild} Grund ${JSON.stringify(grund)}`);
          }
          if (!geholt) {
            befund++;
            log(`P${partie} Z${zug} KLINGEL OHNE WIRKUNG (Bild ${b})`);
          }
          await app.waitForTimeout(60);
          const gleich = await stand(app);
          if (!gleich.gleich) log(`P${partie} Z${zug} kurz nach dem Urteil alt: ${JSON.stringify(gleich)}`);
          await app.waitForTimeout(1100);
        } else await app.waitForTimeout(550);
        const s = await stand(app);
        if (!s.gleich) {
          befund++;
          log(`P${partie} Z${zug} WEB-TISCH FALSCH: ${JSON.stringify(s)}`);
        }
        const a = await aus();
        if (a.length && !(globalThis as { __g?: boolean }).__g) {
          (globalThis as { __g?: boolean }).__g = true;
          log(`P${partie} Z${zug} RÜCKFALL: ${JSON.stringify(a)}`);
        }
      }
      log(`Partie ${partie} durch, Stand ${JSON.stringify(await stand(app))}`);
    }
    log(`Fehler: ${JSON.stringify([...new Set(errors.list)].slice(0, 8))} (${errors.list.length})`);
    log(`Befunde: ${befund}, Rückfälle: ${(await aus()).length}`);
    expect(befund).toBe(0);
    expect(await aus()).toEqual([]);
    expect(errors.list).toEqual([]);
  });
