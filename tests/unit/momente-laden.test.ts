/* Zählwerk der Momente und KI-Taktung laden nach (src/net/peerlib.ts): Steht PeerJS bereit, sind beide da */
import { expect, it, vi } from 'vitest';
import { countMomente, newMomente } from '../../src/game/lazy-games';
import { addPlayer, newState } from '../../src/game/state';
import { botNet } from '../../src/net/pace';
import { loadPeer, peerLib } from '../../src/net/peerlib';

vi.mock('peerjs', () => ({ Peer: class {} }));

it('ist da, sobald ein Tisch aufgehen kann', async () => {
  const st = newState('a', 'Mia');
  addPlayer(st, 'b', 'Ben');
  st.mo = newMomente(0);
  st.n = 3;
  countMomente(st, 'a');
  expect(st.mo.at).toBe(0);
  expect(peerLib()).toBeNull();
  expect(botNet.on).toBeUndefined();
  await loadPeer();
  expect(peerLib()).not.toBeNull();
  expect(botNet.on).toBeDefined();
  countMomente(st, 'a');
  expect(st.mo.at).toBe(3);
});
