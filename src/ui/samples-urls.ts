/* Adressen und Lautstärke der Aufnahmen, nachgeladen von loadSamples in samples.ts beim ersten Tipp */
import bito from '../assets/sfx/bito.mp3';
import blub from '../assets/sfx/blub.mp3';
import bomb from '../assets/sfx/bomb.mp3';
import bunny from '../assets/sfx/bunny.mp3';
import burn from '../assets/sfx/burn.mp3';
import card from '../assets/sfx/card.mp3';
import clap from '../assets/sfx/clap.mp3';
import crick from '../assets/sfx/crick.mp3';
import crown from '../assets/sfx/crown.mp3';
import deal from '../assets/sfx/deal.mp3';
import egg from '../assets/sfx/egg.mp3';
import emote from '../assets/sfx/emote.mp3';
import heart from '../assets/sfx/heart.mp3';
import horn from '../assets/sfx/horn.mp3';
import jcrown from '../assets/sfx/jcrown.mp3';
import jduel from '../assets/sfx/jduel.mp3';
import jshame from '../assets/sfx/jshame.mp3';
import jwin from '../assets/sfx/jwin.mp3';
import knock from '../assets/sfx/knock.mp3';
import msg from '../assets/sfx/msg.mp3';
import ooh from '../assets/sfx/ooh.mp3';
import poo from '../assets/sfx/poo.mp3';
import roll from '../assets/sfx/roll.mp3';
import sad from '../assets/sfx/sad.mp3';
import take from '../assets/sfx/take.mp3';
import tap from '../assets/sfx/tap.mp3';
import thirtyone from '../assets/sfx/thirtyone.mp3';
import tomato from '../assets/sfx/tomato.mp3';
import type { SampleName } from './samples';

export const URLS: Readonly<Record<SampleName, string>> = {
  bito,
  blub,
  bomb,
  bunny,
  burn,
  card,
  clap,
  crick,
  crown,
  deal,
  egg,
  emote,
  heart,
  horn,
  jcrown,
  jduel,
  jshame,
  jwin,
  knock,
  msg,
  ooh,
  poo,
  roll,
  sad,
  take,
  tap,
  thirtyone,
  tomato,
};

/** Lautstärke je Aufnahme, damit alle ungefähr gleich laut wirken */
export const GAIN: Readonly<Record<SampleName, number>> = {
  bito: 0.5,
  blub: 0.87,
  bomb: 1.1,
  bunny: 1.1,
  burn: 0.6,
  card: 0.38,
  clap: 0.9,
  crick: 0.99,
  crown: 0.8,
  deal: 0.7,
  egg: 0.99,
  emote: 0.72,
  heart: 0.6,
  horn: 1,
  jcrown: 0.8,
  jduel: 0.8,
  jshame: 0.8,
  jwin: 0.8,
  knock: 1.1,
  msg: 0.3,
  ooh: 0.9,
  poo: 1.1,
  roll: 1.1,
  sad: 0.95,
  take: 0.77,
  // Tipp-Ton, music.ts spielt ihn mit 0,6: leise, er kommt bei fast jedem Tipp
  tap: 0.3,
  thirtyone: 0.97,
  tomato: 1.1,
};
