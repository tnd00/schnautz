/* Adressen und Lautstärke der Aufnahmen, nachgeladen von loadSamples in samples.ts beim ersten Tipp */
import bito from '../assets/sfx/bito.mp3';
import blub from '../assets/sfx/blub.mp3';
import bomb from '../assets/sfx/bomb.mp3';
import bot from '../assets/sfx/bot.mp3';
import bunny from '../assets/sfx/bunny.mp3';
import burn from '../assets/sfx/burn.mp3';
import card from '../assets/sfx/card.mp3';
import chat from '../assets/sfx/chat.mp3';
import clap from '../assets/sfx/clap.mp3';
import close from '../assets/sfx/close.mp3';
import crick from '../assets/sfx/crick.mp3';
import crown from '../assets/sfx/crown.mp3';
import deal from '../assets/sfx/deal.mp3';
import deckempty from '../assets/sfx/deckempty.mp3';
import draw from '../assets/sfx/draw.mp3';
import egg from '../assets/sfx/egg.mp3';
import emote from '../assets/sfx/emote.mp3';
import fire from '../assets/sfx/fire.mp3';
import flip from '../assets/sfx/flip.mp3';
import heart from '../assets/sfx/heart.mp3';
import horn from '../assets/sfx/horn.mp3';
import jcrown from '../assets/sfx/jcrown.mp3';
import jduel from '../assets/sfx/jduel.mp3';
import jround_l from '../assets/sfx/jround_l.mp3';
import jround_w from '../assets/sfx/jround_w.mp3';
import jstart from '../assets/sfx/jstart.mp3';
import jtie from '../assets/sfx/jtie.mp3';
import jwin from '../assets/sfx/jwin.mp3';
import knock from '../assets/sfx/knock.mp3';
import leave from '../assets/sfx/leave.mp3';
import lift from '../assets/sfx/lift.mp3';
import msg from '../assets/sfx/msg.mp3';
import ooh from '../assets/sfx/ooh.mp3';
import open from '../assets/sfx/open.mp3';
import peek from '../assets/sfx/peek.mp3';
import poo from '../assets/sfx/poo.mp3';
import ready from '../assets/sfx/ready.mp3';
import reset from '../assets/sfx/reset.mp3';
import roll from '../assets/sfx/roll.mp3';
import sad from '../assets/sfx/sad.mp3';
import shuffle from '../assets/sfx/shuffle.mp3';
import sit from '../assets/sfx/sit.mp3';
import slowmo from '../assets/sfx/slowmo.mp3';
import snap from '../assets/sfx/snap.mp3';
import swap from '../assets/sfx/swap.mp3';
import take from '../assets/sfx/take.mp3';
import tap from '../assets/sfx/tap.mp3';
import thirtyone from '../assets/sfx/thirtyone.mp3';
import tick from '../assets/sfx/tick.mp3';
import timeout from '../assets/sfx/timeout.mp3';
import tomato from '../assets/sfx/tomato.mp3';
import transfer from '../assets/sfx/transfer.mp3';
import trump from '../assets/sfx/trump.mp3';
import type { SampleName } from './samples';

export const URLS: Readonly<Record<SampleName, string>> = {
  bito,
  blub,
  bomb,
  bot,
  bunny,
  burn,
  card,
  chat,
  clap,
  close,
  crick,
  crown,
  deal,
  deckempty,
  draw,
  egg,
  emote,
  fire,
  flip,
  heart,
  horn,
  jcrown,
  jduel,
  jround_l,
  jround_w,
  jstart,
  jtie,
  jwin,
  knock,
  leave,
  lift,
  msg,
  ooh,
  open,
  peek,
  poo,
  ready,
  reset,
  roll,
  sad,
  shuffle,
  sit,
  slowmo,
  snap,
  swap,
  take,
  tap,
  thirtyone,
  tick,
  timeout,
  tomato,
  transfer,
  trump,
};

/** Lautstärke je Aufnahme, damit alle ungefähr gleich laut wirken */
export const GAIN: Readonly<Record<SampleName, number>> = {
  bito: 1.1,
  blub: 0.87,
  bomb: 1.1,
  bot: 0.4,
  bunny: 1.1,
  burn: 0.6,
  card: 0.38,
  chat: 0.3,
  clap: 1.1,
  close: 0.22,
  crick: 0.79,
  crown: 0.8,
  deal: 1.1,
  deckempty: 0.5,
  draw: 0.45,
  egg: 0.9,
  emote: 0.73,
  fire: 0.68,
  flip: 0.45,
  heart: 0.6,
  horn: 0.98,
  jcrown: 0.8,
  jduel: 0.91,
  jround_l: 0.7,
  jround_w: 0.7,
  jstart: 0.7,
  jtie: 0.7,
  jwin: 0.8,
  knock: 1.1,
  leave: 0.35,
  lift: 0.25,
  msg: 0.3,
  ooh: 1.1,
  open: 0.25,
  peek: 0.45,
  poo: 1.1,
  ready: 0.4,
  reset: 0.6,
  roll: 1.1,
  sad: 1.1,
  shuffle: 0.6,
  sit: 0.4,
  slowmo: 0.5,
  snap: 0.6,
  swap: 0.5,
  take: 0.93,
  // Tipp-Ton, music.ts spielt ihn mit 0,6: leise, er kommt bei fast jedem Tipp
  tap: 0.3,
  thirtyone: 0.98,
  // Uhr, clock.ts spielt ihn mit 1,6
  tick: 0.16,
  timeout: 0.45,
  tomato: 0.9,
  transfer: 0.6,
  trump: 0.6,
};
