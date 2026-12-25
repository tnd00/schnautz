/*
 * L2 (Fund pruefung, 25.12.2026): Wechselt ein Gast am Web-Tisch von Legacy weg, legt sich der native Tisch über den noch
 * offenen Bogen „Design“. Der sperrte danach jeden Zug (locked in src/native/tisch/index.ts). `tisch an` räumt deshalb auf.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import { viewFor } from '../../src/game/view';
import { command, flush, start } from '../../src/native/tisch/index';
import { App } from '../../src/ui/app';
import { rngF } from './helpers';
import { DOKUMENT } from './tisch-cabo-hilfe';

vi.mock('../../src/ui/render/index', async (orig) => ({ ...(await orig<object>()), render: vi.fn() }));

const modal = { innerHTML: '' };
const menu = { hidden: true };
const posts: unknown[] = [];
const szene = () => JSON.parse(posts.filter((x) => typeof x === 'string').at(-1) as string) as { sperre?: boolean };

beforeEach(() => {
  posts.length = 0;
  Object.assign(modal, { innerHTML: '' });
  menu.hidden = true;
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', {
    ...DOKUMENT,
    hidden: false,
    querySelector: (q: string) => {
      if (q === '#modal') return modal;
      if (q === '#modal > *') return modal.innerHTML ? {} : null;
      if (q === '#modal .devm') return modal.innerHTML.includes('devm') ? {} : null;
      return q === '#menu' ? menu : DOKUMENT.querySelector(q);
    },
  });
  const st = newState('h', 'Mia');
  addPlayer(st, 'a', 'Lena');
  st.game = 'durak';
  expect(act(st, 'h', { type: 'start' }, rngF(3))).toBeNull();
  Object.assign(App, { me: 'a', role: 'guest', busy: false, code: 'TEST', zerHide: '', view: viewFor(st, 'a') });
  start({ post: (m) => void posts.push(m), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
});
afterEach(() => {
  command({ t: 'tisch', an: false });
  App.view = null;
  vi.unstubAllGlobals();
});

it('ein offener Bogen und das Menü gehen zu, der erste Zug ist frei', () => {
  modal.innerHTML = '<div class="modal">Design</div>';
  menu.hidden = false;
  command({ t: 'tisch', an: true, v: 1 });
  flush();
  expect(modal.innerHTML).toBe('');
  expect(menu.hidden).toBe(true);
  expect(szene().sperre).toBeUndefined();
});

it('das Dev-Menü zeigt die App selbst, es bleibt offen', () => {
  modal.innerHTML = '<div class="devm">Dev</div>';
  command({ t: 'tisch', an: true, v: 1 });
  expect(modal.innerHTML).toContain('devm');
});
