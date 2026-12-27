/*
 * Schnautz mit zwei echten Browsern: Lobby, zweiter Tab, Regeln, Chat, Runden über die Oberfläche,
 * Neuladen von Gast und Host, Verlassen und Wiederkommen.
 */
import { expect, test, type Page } from '@playwright/test';
import { handValue } from '../../src/game/schnautz';
import type { Card, View } from '../../src/game/types';
import { axeCheck } from './axe';
import {
  DRAG_TAG,
  dragIdle,
  dragReady,
  dragTable,
  DROP_HOT,
  DROP_NO,
  GHOST,
  GHOST_LABEL,
  grab,
  GUARD_MS,
  setDragPref,
  tap,
  tapAfterDrag,
} from './drag';
import {
  closeAll,
  desktop,
  Errors,
  fillWithBots,
  fitFindings,
  hostTable,
  joinTable,
  menuConfirm,
  mustView,
  myId,
  phone,
  playerCount,
  reasonShown,
  START,
  startGame,
  view,
  waitForChange,
  waitForPhase,
  withSettings,
} from './helpers';

test.afterEach(closeAll);

type Prefer = 'swap' | 'pass' | 'knock';

/** Genau ein Zug über die Oberfläche, ausgeführt von der Person, die dran ist. */
async function step(host: Page, byId: Map<string, Page>, prefer: Prefer): Promise<void> {
  const v = await mustView(host);
  if (v.phase === 'choose') {
    const p = byId.get(v.players[v.dealer].id);
    if (!p) throw new Error('Geber unbekannt');
    await p.click('[data-act=keep]');
  } else if (v.phase === 'play') {
    const p = byId.get(v.players[v.turn].id);
    if (!p) throw new Error('Spieler unbekannt');
    const pv = await mustView(p);
    const active = pv.players.filter((x) => !x.out).length;
    const canKnock = !pv.knocker && pv.turns >= active;
    if (prefer === 'knock' && canKnock) await p.click('[data-act=knock]');
    else if (prefer === 'pass') await p.click('[data-act=pass]');
    else {
      await p.click('#me .hand .card >> nth=0');
      await p.click('#center .middle .card >> nth=1');
      await p.click('[data-act=swap]');
    }
  } else return;
  await waitForChange(host, v.n);
}

/**
 * Beim Behalten des Gebers prüft der Gastgeber die Hände, 31 oder Feuer beendet die Runde dann sofort (checkInstant).
 * Damit die erste Runde für die Schritte bis axe sicher läuft, tauscht das hier so lange Karten mit dem Stapel, bis
 * keine Hand mehr 31 oder mehr hat. Ein späteres Rundenende würde den Verlauf am PC zur scrollbaren Fläche machen.
 */
async function calmDeal(host: Page): Promise<void> {
  await waitForPhase(host, ['choose', 'play']);
  const st = await host.evaluate(() => {
    const t = window.__schnautz?.H.st;
    return t?.phase === 'choose' ? { hands: t.hands, deck: t.deck, rules: t.rules } : null;
  });
  if (!st) return;
  let k = 0;
  for (const hand of Object.values(st.hands))
    for (let i = 0; handValue(hand, st.rules).v >= 31; i++) {
      if (k >= st.deck.length) throw new Error('Stapel zu klein zum Entschärfen');
      [hand[i % 3], st.deck[k]] = [st.deck[k], hand[i % 3]];
      k++;
    }
  if (!k) return;
  await host.evaluate(({ hands, deck }) => {
    const w = window.__schnautz;
    const t = w?.H.st;
    if (!w || !t) return;
    t.hands = hands;
    t.deck = deck;
    t.n++;
    w.hostCommit();
  }, st);
}

const handCard = (p: Page, i: number) => p.locator(`#me [data-act=hand][data-i="${i}"]`);
const midCard = (p: Page, i: number) => p.locator(`#center [data-act=mid][data-i="${i}"]`);

/**
 * Erster Tausch, der die Runde nicht sofort beendet (31 oder Feuer), damit die Partie für die nächsten Schritte
 * weiterläuft. Dazu das Etikett, das der Geist dafür zeigen muss (Wert nach dem Tausch wie die Pille).
 */
function calmSwap(v: View): { h: number; m: number; label: string; give: Card; take: Card } {
  const hand = v.hands[v.me];
  if (!Array.isArray(hand)) throw new Error('keine eigene Hand');
  for (let h = 0; h < 3; h++)
    for (let m = 0; m < 3; m++) {
      const nh = hand.slice();
      nh[h] = v.middle[m];
      const hv = handValue(nh, v.rules);
      if (hv.v < 31)
        return { h, m, label: `Tauschen → ${String(hv.v).replace('.', ',')}`, give: hand[h], take: v.middle[m] };
    }
  throw new Error('jeder Tausch beendet die Runde');
}

/** Hat `me` nach Logeintrag n0 genau diesen Tausch gemacht? */
async function swappedSince(page: Page, me: string, n0: number, s: { give: Card; take: Card }): Promise<boolean> {
  const v = await mustView(page);
  return v.log.some((e) => e.n > n0 && e.k === 'swap' && e.p === me && e.give === s.give && e.take === s.take);
}

/** Regeln, die axe hier auslässt. Leer: Es gilt WCAG 2.2 AA vollständig. */
const AXE_OFF: string[] = [];

/** Vor axe: alle endlichen Animationen durch, Einblenden täuscht sonst schwachen Kontrast vor. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
}

/** Beide bestätigen das Rundenergebnis. */
async function bothReady(host: Page, guest: Page, next = ['choose', 'play', 'over']): Promise<void> {
  await host.click('#overlay [data-act=ready]');
  await guest.click('#overlay [data-act=ready]');
  await waitForPhase(host, next);
}

test('zwei Browser spielen Schnautz', async ({ browser }) => {
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const guestCtx = await phone(browser);
  const guest = errors.watch(await guestCtx.newPage(), 'gast');

  const code = await hostTable(host, 'Tahna');
  await joinTable(guest, code, 'Lena');
  await expect.poll(() => playerCount(host)).toBe(2);

  await test.step('zweiter Tab im selben Browser mit gleichem Namen übernimmt den eigenen Platz', async () => {
    const lena = await myId(guest);
    const tab = errors.watch(await guestCtx.newPage(), 'gast2');
    await joinTable(tab, code, 'Lena');
    expect(await myId(tab)).toBe(lena);
    await expect(guest.locator('#start-err')).toContainText('anderen Tab');
    expect(await playerCount(host)).toBe(2);
    // Ein anderer Name im selben Browser bleibt ein eigener Platz
    const tom = errors.watch(await guestCtx.newPage(), 'gast3');
    await joinTable(tom, code, 'Tom');
    await expect.poll(() => playerCount(host)).toBe(3);
    await menuConfirm(tom, '#menu-leave');
    await expect.poll(() => playerCount(host)).toBe(2);
    await tom.close();
    // Der erste Tab holt sich den Platz mit seinen eigenen IDs zurück
    await tab.close();
    await guest.click('#btn-join');
    await expect(guest.locator('#scr-lobby')).toBeVisible();
    expect(await myId(guest)).toBe(lena);
    expect(await playerCount(host)).toBe(2);
  });

  await test.step('Regeln des Hosts kommen beim Gast an', async () => {
    await withSettings(host, 'schnautz', async (sheet) => {
      await sheet.locator('[data-act=lives][data-d="1"]').click();
      await expect.poll(async () => (await view(guest))?.rules.lives).toBe(4);
      await sheet.locator('[data-act=lives][data-d="-1"]').click();
      await sheet.locator('[data-act=lives][data-d="-1"]').click();
      await expect.poll(async () => (await view(guest))?.rules.lives).toBe(2);
    });
  });

  await startGame(host);
  await expect(guest.locator('#scr-game')).toBeVisible();
  const ids = [await myId(host), await myId(guest)];
  const byId = new Map([
    [ids[0], host],
    [ids[1], guest],
  ]);

  await test.step('zu früh geklopft: Klopfen ist ausgegraut, bleibt antippbar und nennt den Grund am Tisch', async () => {
    await calmDeal(host);
    // Bis zum ersten eigenen Zug dieser Runde, dann klopfen beide zu früh, erst wer dran ist, nach einem Tausch der andere
    for (let i = 0; i < 4 && (await mustView(host)).phase !== 'play'; i++) await step(host, byId, 'swap');
    for (let k = 0; k < 2; k++) {
      const v = await mustView(host);
      if (v.phase !== 'play' || v.knocker || v.turns >= v.players.filter((x) => !x.out).length) break;
      const p = byId.get(v.players[v.turn].id);
      if (!p) throw new Error('Spieler unbekannt');
      if (k === 0) {
        // Wer nicht dran ist und eine Karte antippt, erfährt warum, statt dass nichts passiert
        const other = byId.get(ids.find((id) => id !== v.players[v.turn].id) ?? '');
        if (!other) throw new Error('Spieler unbekannt');
        // Seit 2.8 tragen die Karten dann aria-disabled mit Grund, force wie beim Klopfen unten
        await expect(other.locator('#me [data-act=hand][data-i="0"]')).toHaveAttribute('aria-disabled', 'true');
        // Gründe über reasonShown: Kurz nach dem Zug davor ersetzt dessen Hinweis die Pille sonst nach Millisekunden
        await reasonShown(other, 'Du bist gerade nicht dran.', () =>
          other.click('#me [data-act=hand][data-i="0"]', { force: true }),
        );
        // Tauschen ohne Auswahl ist ausgegraut und nennt beim Tipp den Grund
        const swap = p.locator('#me [data-act=swap]');
        await expect(swap).toHaveAttribute('aria-disabled', 'true');
        await reasonShown(p, 'Wähle zuerst eine Karte.', () => swap.click({ force: true }));
        expect((await mustView(host)).turn).toBe(v.turn);
      }
      const knock = p.locator('#me [data-act=knock]');
      await expect(knock).toHaveAttribute('aria-disabled', 'true');
      // force: Playwright hält aria-disabled für nicht klickbar, ein Mensch kann trotzdem tippen
      await reasonShown(p, 'Klopfen geht erst, wenn jeder einmal dran war.', () => knock.click({ force: true }));
      // Abgelehnt heißt: nichts geändert, dieselbe Person ist noch dran
      expect((await mustView(host)).turn).toBe(v.turn);
      // Ein Tausch, der die Runde nicht per 31 oder Feuer beendet, sonst ist bei axe schon Rundenende
      const s = calmSwap(await mustView(p));
      await p.click(`#me [data-act=hand][data-i="${s.h}"]`);
      await p.click(`#center [data-act=mid][data-i="${s.m}"]`);
      await p.click('[data-act=swap]');
      await waitForChange(host, v.n);
    }
  });

  // Chat vor axe: Beim Gast steht dann die Zahl ungelesener Nachrichten am Knopf #logfab
  await test.step('Chat', async () => {
    await host.fill('#chatin', 'Hallo nach Prag!');
    await host.press('#chatin', 'Enter');
    await expect.poll(async () => (await view(guest))?.log.some((e) => e.k === 'chat')).toBe(true);
  });

  await test.step('axe am Tisch: eigener Zug und Warten, am PC und am Handy', async () => {
    // Zwei Lagen: Wer eben dran war, wartet danach, so sieht axe beide Seiten je einmal dran und einmal wartend
    for (let round = 0; round < 2; round++) {
      const v = await mustView(host);
      expect(v.phase).toBe('play');
      for (const [k, p] of [host, guest].entries()) {
        await expect.poll(async () => (await mustView(p)).turn).toBe(v.turn);
        await settle(p);
        const where = `Schnautz ${v.players[v.turn].id === ids[k] ? 'eigener Zug' : 'Warten'} ${k ? '390x844' : '1280x860'}`;
        await axeCheck(p, { include: '#scr-game', exclude: '#fly', disable: AXE_OFF, where });
      }
      if (round) break;
      // Schieben wechselt den Zug wie ein Tausch, kann die Runde aber nicht per 31 beenden
      await step(host, byId, 'pass');
      await expect.poll(async () => (await mustView(host)).turn).not.toBe(v.turn);
    }
  });

  // Nach axe, sonst wird der Verlauf am PC zur scrollbaren Fläche
  await test.step('Tauschen per Ziehen: Finger am Handy, Maus am PC, Tippen und Enter gehen weiter', async () => {
    await dragReady(host);
    await dragReady(guest);
    for (let k = 0; k < 2; k++) {
      const v = await mustView(host);
      expect(v.phase).toBe('play');
      const id = v.players[v.turn].id;
      const p = byId.get(id);
      if (!p) throw new Error('Spieler unbekannt');
      const pv = await mustView(p);
      // Auf die eigene Seite passt nichts: gestrichelt, Grund im Etikett, Loslassen daneben bricht still ab
      const miss = await grab(p, handCard(p, 0), handCard(p, 1));
      await expect(p.locator(GHOST)).toHaveCount(1);
      await expect(p.locator(DROP_NO)).toHaveCount(1);
      await expect(p.locator(GHOST_LABEL)).toHaveText('Da passt das nicht hin.');
      await miss.move({ x: 8, y: 8 });
      await miss.release();
      await dragIdle(p);
      expect((await mustView(host)).n).toBe(v.n);
      // Tippen direkt nach dem Ziehen wird angenommen, Enter auf einer Karte auch, die Vorschau in der Pille bleibt
      await tapAfterDrag(p, handCard(p, 1));
      await expect(handCard(p, 1)).toHaveClass(/\bsel\b/);
      await midCard(p, 0).focus();
      await p.keyboard.press('Enter');
      await expect(midCard(p, 0)).toHaveClass(/\bsel\b/);
      await expect(p.locator('#me .pill.pre .to')).toBeVisible();
      // Der Tausch in einer Geste: Handkarte auf Mittelkarte am Handy (Finger), umgekehrt am PC (Maus)
      const s = calmSwap(pv);
      const fromHand = p === guest;
      const held = await grab(
        p,
        fromHand ? handCard(p, s.h) : midCard(p, s.m),
        fromHand ? midCard(p, s.m) : handCard(p, s.h),
      );
      await expect(p.locator(DROP_HOT)).toHaveCount(1);
      await expect(p.locator(GHOST_LABEL)).toHaveText(s.label);
      // Mitten im Zug scrollt nichts und nichts ragt aus dem Bild
      expect(await fitFindings(p, ['#me'])).toEqual([]);
      await held.release();
      await expect.poll(() => swappedSince(host, id, v.n, s)).toBe(true);
      await dragIdle(p);
    }
  });

  await test.step('Schalter „Karten ziehen“ aus: kein Geist, Tippen tauscht wie vorher', async () => {
    // Der Klick-Wächter des Motors schluckt Zeiger-Klicks kurz nach dem letzten Ziehen, auch am Menü
    await guest.waitForTimeout(GUARD_MS + 50);
    await guest.click('#btn-menu');
    await guest.click('#menu-prefs');
    const sw = guest.locator('#modal [data-pref=drag]');
    await expect(sw).toBeChecked();
    await sw.uncheck();
    await guest.click('#modal [data-act=closemodal]');
    // Ist der Gast nicht dran, tauscht der Gastgeber einmal mit Tippen
    const v0 = await mustView(host);
    if (v0.players[v0.turn].id !== ids[1]) {
      const s = calmSwap(v0);
      await host.click(`#me [data-act=hand][data-i="${s.h}"]`);
      await host.click(`#center [data-act=mid][data-i="${s.m}"]`);
      await host.click('[data-act=swap]');
      await waitForChange(host, v0.n);
    }
    await expect.poll(async () => (await mustView(guest)).turn).toBe((await mustView(host)).turn);
    // Zweimal tippen zeichnet neu, danach sind Griff-Zeiger und touch-action weg
    await tap(guest, handCard(guest, 0));
    await expect(handCard(guest, 0)).toHaveClass(/\bsel\b/);
    await tap(guest, handCard(guest, 0));
    await expect(handCard(guest, 0)).not.toHaveClass(/\bsel\b/);
    await dragReady(guest, false);
    const v = await mustView(host);
    expect(v.players[v.turn].id).toBe(ids[1]);
    const held = await grab(guest, handCard(guest, 0), midCard(guest, 1));
    await expect(guest.locator(GHOST)).toHaveCount(0);
    await held.release();
    await guest.waitForTimeout(300);
    expect((await mustView(host)).n).toBe(v.n);
    await expect(guest.locator('#me .hand .sel')).toHaveCount(0);
    const s = calmSwap(await mustView(guest));
    await tap(guest, handCard(guest, s.h));
    await tap(guest, midCard(guest, s.m));
    await guest.click('[data-act=swap]');
    await expect.poll(() => swappedSince(host, ids[1], v.n, s)).toBe(true);
    await setDragPref(guest, true);
  });

  await test.step('eine Runde bis zum Ergebnis', async () => {
    for (let i = 0; i < 40; i++) {
      const v = await mustView(host);
      if (v.phase === 'end' || v.phase === 'over') break;
      await step(host, byId, v.turns >= 3 ? 'knock' : i % 3 === 2 ? 'pass' : 'swap');
    }
    await waitForPhase(host, ['end', 'over']);
    for (const [k, p] of [host, guest].entries()) {
      await expect(p.locator('#overlay .paper')).toBeVisible({ timeout: 30_000 });
      await settle(p);
      const where = `Schnautz Ergebnisblatt ${k ? '390x844' : '1280x860'}`;
      await axeCheck(p, { include: '#overlay', disable: AXE_OFF, where });
    }
  });

  await test.step('Gast lädt neu und sitzt ohne Tippen wieder auf seinem Platz', async () => {
    await guest.reload();
    await expect(guest.locator('#scr-game')).toBeVisible();
    expect(await myId(guest)).toBe(ids[1]);
  });

  await test.step('Host lädt neu und ist ohne Tippen wieder am Tisch', async () => {
    await host.reload();
    await expect(host.locator('#scr-game')).toBeVisible();
    await expect.poll(async () => (await view(host))?.players.every((p) => p.online), { timeout: 40_000 }).toBe(true);
  });

  await test.step('bis zum Partieende spielen', async () => {
    for (let i = 0; i < 300; i++) {
      const v = await mustView(host);
      if (v.phase === 'over') break;
      if (v.phase === 'end') await bothReady(host, guest);
      else await step(host, byId, v.turns >= 2 ? 'knock' : 'swap');
    }
    expect((await mustView(host)).phase).toBe('over');
    expect((await mustView(host)).winner).toBeTruthy();
  });

  await test.step('Tisch ansehen, Regeln und Verlauf', async () => {
    await guest.click('[data-act=peek]');
    await guest.click('[data-act=unpeek]');
    await expect(guest.locator('#overlay .paper')).toBeVisible();
    await host.click('[data-act=peek]');
    // Nach der ganzen Partie scrollt der Verlauf am PC, mit Tastatur muss er erreichbar sein (scrollable-region-focusable)
    await expect.poll(() => host.locator('#log').evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
    await settle(host);
    await axeCheck(host, { include: '#side', disable: AXE_OFF, where: 'Schnautz Verlauf scrollt 1280x860' });
    await host.click('#btn-rules');
    await expect(host.locator('#modal .paper')).toBeVisible();
    await host.keyboard.press('Escape');
    // Punkt oben: ein Fenster mit Tischcode, Link und Verbindung
    await host.click('#netchip');
    await expect(host.locator('#modal .netinfo .icodev')).toHaveText(code);
    await host.keyboard.press('Escape');
    await host.click('[data-act=unpeek]');
  });

  await test.step('Gast verlässt die laufende Partie, die KI spielt weiter, dann kommt der Gast zurück', async () => {
    await bothReady(host, guest, ['choose', 'play']);
    const seat = await myId(guest);
    const isBot = async () => (await view(host))?.players.find((p) => p.id === seat)?.bot ?? false;
    await menuConfirm(guest, '#menu-leave');
    await expect.poll(isBot).toBe(true);
    expect((await mustView(host)).phase).not.toBe('over');
    // Am Handy liegen Name und Code im Bogen hinter „Tisch aufmachen“
    if (await guest.locator('.playbtn').isVisible()) await guest.click('.playbtn');
    await guest.fill('#name', 'Lena');
    await guest.fill('#joincode', code);
    await guest.click('#btn-join');
    await expect(guest.locator('#scr-game')).toBeVisible();
    await expect.poll(isBot).toBe(false);
    expect(await myId(guest)).toBe(seat);
  });

  await test.step('zurück in die Lobby, der Host geht und der Gast übernimmt, allein löst er den Tisch auf', async () => {
    if (await host.locator('[data-act=peek]').count()) await host.click('[data-act=peek]');
    await menuConfirm(host, '#menu-lobby');
    await expect(host.locator('#scr-lobby')).toBeVisible();
    await expect(guest.locator('#scr-lobby')).toBeVisible();
    // Seit 2.18 (W27) übernimmt der Mensch, der am längsten da ist, statt dass der Tisch endet
    await menuConfirm(host, '#menu-leave');
    await expect
      .poll(() => guest.evaluate(() => window.__schnautz?.App.role ?? null), { timeout: 30_000 })
      .toBe('host');
    await expect(guest.locator('#scr-lobby')).toBeVisible();
    // Allein am Tisch löst Verlassen ihn auf: keine Einladung mehr offen, Code-Feld und Tisch aufmachen sind wieder da
    await menuConfirm(guest, '#menu-leave');
    await expect(guest.locator('body')).not.toHaveClass(/invited/);
    await expect(guest.locator('#joincode')).toBeVisible();
  });

  expect(errors.list).toEqual([]);
});

test('Schnautz: Tauschen per Ziehen allein mit KI', { tag: DRAG_TAG }, async ({ browser }) => {
  const errors = new Errors();
  // Chromium nimmt hier den Desktop, WebKit das iPhone 13 des Projekts (playwright.config.ts)
  const page = errors.watch(await (await browser.newContext()).newPage(), 'host');
  await dragTable(page, 'schnautz', { bots: 1, quick: true, rules: { dealerChoice: false } });
  await waitForPhase(page, ['play']);
  await dragReady(page);
  const me = await myId(page);
  // Eine Ansicht je Abfrage: Beendet die KI die Runde vorher (31, Feuer), steht turn bei -1 und es geht erst nach dem
  // Countdown (10 s) mit der nächsten Runde weiter
  await expect
    .poll(
      async () => {
        const w = await mustView(page);
        return w.phase === 'play' && w.players[w.turn]?.id === me;
      },
      { timeout: 45_000 },
    )
    .toBe(true);
  const v = await mustView(page);
  const s = calmSwap(v);
  const held = await grab(page, handCard(page, s.h), midCard(page, s.m));
  await expect(page.locator(DROP_HOT)).toHaveCount(1);
  await expect(page.locator(GHOST_LABEL)).toHaveText(s.label);
  expect(await fitFindings(page, ['#me'])).toEqual([]);
  await held.release();
  await expect.poll(() => swappedSince(page, me, v.n, s)).toBe(true);
  await dragIdle(page);
  expect(errors.list).toEqual([]);
});

/** Merkt im Browser, wann jeder Platz seine Wertplakette bekommt und wann das Blatt erscheint (alle 40 ms). */
async function watchShow(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __szw: { t0: number; plq: Record<string, number>; sheet: number } };
    w.__szw = { t0: Date.now(), plq: {}, sheet: 0 };
    const tick = setInterval(() => {
      const t = Date.now() - w.__szw.t0;
      document.querySelectorAll<HTMLElement>('#opps .opp[data-pid]').forEach((o) => {
        if (o.querySelector('.tag.szv') && !(o.dataset.pid! in w.__szw.plq)) w.__szw.plq[o.dataset.pid!] = t;
      });
      if (document.querySelector('#me .pill.szv') && !('me' in w.__szw.plq)) w.__szw.plq.me = t;
      if (document.querySelector('#overlay .paper.result') && !w.__szw.sheet) {
        w.__szw.sheet = t;
        clearInterval(tick);
      }
    }, 40);
  });
}

const showLog = (page: Page) =>
  page.evaluate(() => (window as unknown as { __szw: { plq: Record<string, number>; sheet: number } }).__szw);

test('Schnautz-Rundenende: reihum aufdecken, Countdown erst danach, Host und Gast gleich lang', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const guest = errors.watch(await (await phone(browser)).newPage(), 'gast');
  const code = await hostTable(host, 'Tahna');
  await joinTable(guest, code, 'Lena');
  await fillWithBots(host, 4);
  await startGame(host);
  await waitForPhase(host, ['choose', 'play']);
  await expect(guest.locator('#scr-game')).toBeVisible();
  const me = await myId(host);
  const gid = await myId(guest);
  // Feste Lage: ich klopfe mit 29, der Gast hat die schwächste Hand, der Platz vor mir beendet die Runde mit Schieben
  const ids = await host.evaluate(
    ({ me, gid }) => {
      const s = window.__schnautz!;
      s.BOTS.hold = true;
      const st = s.H.st!;
      const list = st.players.map((p) => p.id);
      const hands = [
        ['HK', 'HD', 'H9'],
        ['SK', 'SD', 'S8'],
      ];
      let k = 0;
      for (const id of list)
        st.hands[id] = id === me ? ['DA', 'DK', 'D8'] : id === gid ? ['C7', 'S8', 'H9'] : hands[k++];
      st.middle = ['S7', 'H8', 'D9'];
      st.phase = 'play';
      st.result = null;
      st.knocker = me;
      st.afterKnock = 1;
      st.passes = 0;
      st.turn = (list.indexOf(me) + list.length - 1) % list.length;
      st.n++;
      s.hostCommit();
      return list;
    },
    { me, gid },
  );
  await expect.poll(async () => (await mustView(guest)).knocker).toBe(me);
  const last = ids[(ids.indexOf(me) + ids.length - 1) % ids.length];
  // Vor dem Rundenende zeigt kein Browser fremde Karten
  expect(Array.isArray((await mustView(guest)).hands[me])).toBe(false);
  await Promise.all([watchShow(host), watchShow(guest)]);
  const e = await host.evaluate((p) => {
    const s = window.__schnautz!;
    const r = s.act(s.H.st!, p, { type: 'pass' });
    if (!r) s.hostCommit();
    return r ? JSON.stringify(r) : null;
  }, last);
  expect(e).toBeNull();
  await waitForPhase(guest, ['end']);
  // Während der Show: fremde Karten noch verdeckt, ✊ am Klopfer, kein Blatt
  await expect(guest.locator('#opps .opp .ocards .card.back').first()).toBeVisible();
  await expect(guest.locator(`#opps .opp[data-pid="${me}"] .tag`)).toContainText('✊');
  await expect(host.locator('#overlay .paper.result')).toBeHidden();
  await expect(host.locator('#overlay .paper.result')).toBeVisible({ timeout: 20_000 });
  await expect(guest.locator('#overlay .paper.result')).toBeVisible({ timeout: 20_000 });
  const [h, g] = [await showLog(host), await showLog(guest)];
  // Reihum ab dem Klopfer in Sitzreihenfolge, je etwa 400 ms auseinander
  const order = [...ids.slice(ids.indexOf(me)), ...ids.slice(0, ids.indexOf(me))];
  for (const [log, self] of [
    [h, me],
    [g, gid],
  ] as const) {
    const at = order.map((id) => log.plq[id === self ? 'me' : id]);
    expect(at.every((t) => typeof t === 'number')).toBe(true);
    for (let i = 1; i < at.length; i++) {
      expect(at[i] - at[i - 1]).toBeGreaterThan(200);
      expect(at[i] - at[i - 1]).toBeLessThan(800);
    }
    // Das Blatt kommt erst nach Blinken, Flug und Banner
    expect(log.sheet - at.at(-1)!).toBeGreaterThan(3500);
  }
  // Host und Gast sehen dieselbe Dauer
  expect(Math.abs(h.sheet - g.sheet)).toBeLessThan(1200);
  // Der Countdown beginnt erst nach der Show: beim Erscheinen des Blatts stehen noch fast die vollen 10 Sekunden
  await expect(guest.locator('#overlay .nextcd')).toHaveText(/^(10|9|8)$/);
  await expect(host.locator('#overlay .nextcd')).toHaveText(/^(10|9|8)$/);
  // Danach Werte mit Folge an den Plätzen, der Klopfer behält ✊
  await guest.click('#overlay [data-act=peek]');
  await expect(guest.locator(`#opps .opp[data-pid="${me}"] .tag.szv`)).toContainText('✊ 29');
  expect(errors.list).toEqual([]);
});

/** Zeitpunkte der Partie-Zeremonie in diesem Browser: Banner, Versinken, Enthüllung, Krone am Sieger */
async function watchCrown(page: Page, win: string): Promise<void> {
  await page.evaluate((win) => {
    type W = { t0: number; hid: number; leak: number; banner: number; sink: number; reveal: number; title: string };
    const w = window as unknown as { __zw: W };
    w.__zw = { t0: Date.now(), hid: 0, leak: 0, banner: 0, sink: 0, reveal: 0, title: '' };
    const sel = `:is(#opps .opp[data-pid="${win}"], #me) .reign`;
    const tick = setInterval(() => {
      const z = w.__zw;
      const t = Date.now() - z.t0;
      const hide = window.__schnautz?.App.zerHide === win;
      if (hide) z.hid++;
      // Bis zur Enthüllung steht nirgends die Krone am Sieger
      if (hide && document.querySelector(sel)) z.leak++;
      const ann = [...document.querySelectorAll<HTMLElement>('#announce .ann')].find((a) => a.offsetParent);
      if (!z.banner && ann?.textContent?.includes('Aufgedeckt')) z.banner = t;
      if (!z.sink && document.querySelector('#fly .zsink')) z.sink = t;
      if (!z.reveal && document.querySelector('#zer.reveal.crown')) {
        z.reveal = t;
        z.title = document.querySelector('#announce .ann.zer .ann-t')?.textContent ?? '';
      }
      if (z.reveal && t > z.reveal + 500) clearInterval(tick);
    }, 30);
  }, win);
}

const crownLog = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          __zw: { hid: number; leak: number; banner: number; sink: number; reveal: number; title: string };
        }
      ).__zw,
  );

test('Schnautz-Partieende: Aufdecken, Versinken, Krone bei Host und Gast, bis zur Enthüllung verborgen', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const guest = errors.watch(await (await phone(browser)).newPage(), 'gast');
  const code = await hostTable(host, 'Tahna');
  await joinTable(guest, code, 'Lena');
  await fillWithBots(host, 4);
  await startGame(host);
  await waitForPhase(host, ['choose', 'play']);
  await expect(guest.locator('#scr-game')).toBeVisible();
  const me = await myId(host);
  const gid = await myId(guest);
  // Letzte Runde: Die KIs sind schon raus, der Gast schwimmt und hat die schwächste Hand, ich klopfe mit 29
  await host.evaluate(
    ({ me, gid }) => {
      const s = window.__schnautz!;
      s.BOTS.hold = true;
      const st = s.H.st!;
      st.round = 5;
      for (const p of st.players) {
        if (p.id !== me && p.id !== gid) Object.assign(p, { out: true, outRound: 3, lives: 0 });
        if (p.id === gid) p.lives = 0;
      }
      st.hands[me] = ['DA', 'DK', 'D8'];
      st.hands[gid] = ['C7', 'S8', 'H9'];
      st.middle = ['S7', 'H8', 'D9'];
      st.phase = 'play';
      st.result = null;
      st.knocker = me;
      st.afterKnock = 1;
      st.passes = 0;
      st.turn = st.players.findIndex((p) => p.id === gid);
      st.n++;
      s.hostCommit();
    },
    { me, gid },
  );
  await expect.poll(async () => (await mustView(guest)).knocker).toBe(me);
  await Promise.all([watchCrown(host, me), watchCrown(guest, me)]);
  const e = await host.evaluate((p) => {
    const s = window.__schnautz!;
    const r = s.act(s.H.st!, p, { type: 'pass' });
    if (!r) s.hostCommit();
    return r ? JSON.stringify(r) : null;
  }, gid);
  expect(e).toBeNull();
  await waitForPhase(guest, ['over']);
  const end = (await mustView(host)).log.find((x) => x.k === 'szend');
  expect(end).toMatchObject({ p: me, down: [gid] });
  // Während der Show: Krone verborgen, kein Blatt
  await expect.poll(() => guest.evaluate(() => window.__schnautz?.App.zerHide ?? '')).toBe(me);
  await expect(guest.locator(`#opps .opp[data-pid="${me}"] .reign`)).toHaveCount(0);
  await expect(host.locator('#overlay .paper.result')).toBeHidden();
  await expect.poll(async () => (await crownLog(host)).reveal, { timeout: 25_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await crownLog(guest)).reveal, { timeout: 25_000 }).toBeGreaterThan(0);
  const [h, g] = [await crownLog(host), await crownLog(guest)];
  for (const z of [h, g]) {
    expect(z.hid).toBeGreaterThan(10);
    expect(z.leak).toBe(0);
    // Erst das Banner der letzten Runde, dann versinkt der Gast, dann fällt die Krone
    expect(z.banner).toBeGreaterThan(0);
    expect(z.sink).toBeGreaterThan(z.banner);
    expect(z.reveal).toBeGreaterThan(z.sink + 1000);
  }
  expect(h.title).toContain('Du gewinnst!');
  expect(g.title).toContain('Tahna gewinnt!');
  expect(Math.abs(h.reveal - g.reveal)).toBeLessThan(1500);
  // Nach der Enthüllung trägt der Sieger die Krone, danach kommt das Blatt
  await expect(guest.locator(`#opps .opp[data-pid="${me}"] .reign .sg`)).toHaveCount(1);
  await expect(guest.locator('#overlay .paper.result')).toBeVisible({ timeout: 15_000 });
  await expect(host.locator('#overlay .paper.result')).toBeVisible({ timeout: 15_000 });
  // Wurfleiste per Tastatur, am Handy (das Blatt hält Tab bei sich) und am PC
  for (const [p, to] of [
    [guest, me],
    [host, gid],
  ] as const) {
    const row = p.locator(`#overlay .row[data-pid="${to}"]`);
    const items = p.locator('#tosspick button');
    await row.focus();
    await p.keyboard.press('Enter');
    await expect(items.first()).toBeFocused();
    await p.keyboard.press('Shift+Tab');
    await expect(items.last()).toBeFocused();
    await p.keyboard.press('Tab');
    await expect(items.first()).toBeFocused();
    await p.keyboard.press('Escape');
    await expect(p.locator('#tosspick')).toHaveCount(0);
    await expect(row).toBeFocused();
    await p.keyboard.press('Space');
    await expect(items.first()).toBeFocused();
    await p.keyboard.press('Enter');
    await expect(p.locator('#tosspick')).toHaveCount(0);
    await expect(row).toBeFocused();
  }
  // Nur unsere beiden: Gewinnt ein Mensch, wirft auch die KI ab und zu eine Krone
  await expect
    .poll(async () => (await mustView(host)).log.filter((x) => x.k === 'toss' && [me, gid].includes(x.p ?? '')).length)
    .toBe(2);
  expect(errors.list).toEqual([]);
});

test('Startseite ohne Namen weist freundlich darauf hin', async ({ page }) => {
  await page.goto(START);
  await page.click('#btn-host');
  await expect(page.locator('.toast').first()).toContainText('heißt');
  await expect(page.locator('#scr-start')).toBeVisible();
});
