/*
 * Sichtbare Texte nach CLAUDE.md und Glossar (Stufe 2.7 „Klare Worte“).
 * Teil A rendert jede Logart aus mehreren Blickwinkeln und sucht nach kaputten Sätzen.
 * Teil B liest alle sichtbaren Literale aus dem Quelltext (TypeScript-API, Kommentare fallen dabei weg),
 * dazu die Spruchtöpfe, index.html und die Changelog-Einträge ab 2.7. Jede Vorlage aus src/content/texts wird
 * zusätzlich gerendert geprüft, und src/game muss textfrei bleiben (nur Codes, keine Sätze in return-Zeilen).
 * Teil C prüft die Spruchtöpfe selbst (Spielnamen, Platzhalter, Bedingungen, Kronen).
 * Jede Prüfung sammelt alle Funde und vergleicht am Ende mit einer leeren Liste, damit die Ausgabe vollständig ist.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadTaunts } from '../../src/content/taunt-pots';
import botlines from '../../src/content/botlines.json' with { type: 'json' };
import { CHANGELOG } from '../../src/content/changelog';
import tauntsCommon from '../../src/content/taunts/common.json' with { type: 'json' };
import tauntsShithead from '../../src/content/taunts/shithead.json' with { type: 'json' };
import tauntsDurak from '../../src/content/taunts/durak.json' with { type: 'json' };
import tauntsCabo from '../../src/content/taunts/cabo.json' with { type: 'json' };
import tauntsSchnautz from '../../src/content/taunts/schnautz.json' with { type: 'json' };
import tauntsPasch from '../../src/content/taunts/pasch.json' with { type: 'json' };
import tauntsSchocken from '../../src/content/taunts/schocken.json' with { type: 'json' };
import tauntsRomme from '../../src/content/taunts/romme.json' with { type: 'json' };
import tauntsMaumau from '../../src/content/taunts/maumau.json' with { type: 'json' };
import tauntsGier from '../../src/content/taunts/gier.json' with { type: 'json' };
import tauntsGlocke from '../../src/content/taunts/glocke.json' with { type: 'json' };
import tauntsRaus from '../../src/content/taunts/raus.json' with { type: 'json' };
import { TAUNTS as tauntsJson } from '../../src/content/taunts';
import { cmpVersion } from '../../src/content/version';
import { ctxOfState, REJECT_TEXT, rejectText } from '../../src/content/texts';
import { REJECT_CODES, rj } from '../../src/game/reject';
import { newState } from '../../src/game/state';
import type { GameKind, LogEntry, LogKind, View } from '../../src/game/types';
import { App } from '../../src/ui/app';
import { logLine } from '../../src/ui/render/log';
import { burnAnn } from '../../src/ui/shithead/sequence';
import { taunt } from '../../src/ui/taunts';
import { REJECT_SAMPLES } from './helpers';

// Spruchtöpfe wie nach dem Vorladen im Leerlauf (src/ui/lazy.ts)
beforeAll(loadTaunts);

const ROOT = path.resolve(__dirname, '../..');

type Pots = Readonly<Record<string, readonly string[]>>;
/** Spruchtöpfe je Besitzer, src/content/taunts.ts führt sie zusammen */
const TAUNT_FILES: readonly (readonly [string, { screen: Pots; bot: Pots }])[] = [
  ['common', tauntsCommon],
  ['shithead', tauntsShithead],
  ['durak', tauntsDurak],
  ['cabo', tauntsCabo],
  ['schnautz', tauntsSchnautz],
  ['pasch', tauntsPasch],
  ['schocken', tauntsSchocken],
  ['romme', tauntsRomme],
  ['maumau', tauntsMaumau],
  ['gier', tauntsGier],
  ['glocke', tauntsGlocke],
  ['raus', tauntsRaus],
];
/** Töpfe nachgeladener Spiele: nicht in TAUNTS (Einstiegsstück), ihr Stück lädt sie selbst */
const LAZY_POTS = new Set(['pasch', 'schocken', 'romme', 'maumau', 'gier', 'glocke', 'raus', 'bunt']);

/** Regeln aus CLAUDE.md und dem Glossar, sie gelten für jeden sichtbaren Text */
const RULES: readonly (readonly [string, RegExp])[] = [
  ['Gedankenstrich', /[–—]/],
  ['Bindestrich als Gedankenstrich', /[a-zäöüß] - [A-Za-zÄÖÜäöüß]/],
  ['Komma vor „und“', /,\s+und\b/],
  // Höchstens drei Wörter ohne Komma am Satzanfang, dann ein Doppelpunkt
  ['Doppelpunkt-Label', /(?:^|[.!?]\s+)[A-ZÄÖÜ][\wäöüß-]*(?: [\wäöüß-]+){0,2}:\s/],
  ['„Spieler“ statt „Leute“ oder „Person“', /[Ss]pieler/],
  ['„Host“ statt „Gastgeber“', /\bHosts?\b/],
  ['„Deckel“ oder „Bierdeckel“ statt „Leben“', /[Dd]eckel/],
  ['„Raum“ statt „Tisch“', /\bR[aä]ume?s?\b/],
];

/** Fehler, die erst beim Zusammensetzen entstehen (Perspektive, fehlende Felder, Maskierung) */
const RENDER_RULES: readonly (readonly [string, RegExp])[] = [
  ['„Du“ mit Verb der dritten Person', /\bDu (?:ist|hat|war|wird|kann|darf|muss|will)\b|\bDu [a-zäöüß]+(?<![sßzx])t\b/],
  ['„Du“ als Objekt', /\b(?:für|an|mit|von|gegen|bei|auf|zu|über) Du\b/],
  ['„Jemand“ statt Name', /\bJemand\b/],
  ['Platzhalter oder leerer Wert', /\bundefined\b|\bNaN\b|\[object|[{}]/],
  ['null aus dem Code', /\bnull\b/],
  ['doppeltes Leerzeichen', / {2}/],
  ['Leerzeichen vor Satzzeichen', /\s[.,!?]/],
  ['Leerzeichen am Rand', /^\s|\s$/],
  ['doppelter Punkt', /\.\./],
  ['doppelt maskiert', /&(?:amp|lt|gt|quot|#39);/],
];

/** Für Sprüche gelten dieselben Regeln, nur „Jemand“ und „null“ sind dort normale Wörter */
const TAUNT_RULES = RENDER_RULES.filter(([name]) => name !== '„Jemand“ statt Name' && name !== 'null aus dem Code');

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
/** Einmal entschlüsseln, so wie der Browser es beim Anzeigen tut */
const decode = (s: string): string => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, k: string) => ENTITIES[k]);
const plain = (html: string): string => decode(html.replace(/<[^>]*>/g, ''));

/** Bei Schocken sind Deckel die Punkte, dort und in den gemeinsamen Dateien darf das Wort stehen, nie bei Schnautz */
const DECKEL_OK =
  /schocken|^(?:sclift|schalf|scnew|scend) |(?:rules-doc|gamesettings|legend|common|log|seat|changelog)\.ts/;
function check(text: string, rules: readonly (readonly [string, RegExp])[], at: string): string[] {
  return rules
    .filter(([name, re]) => re.test(text) && !(name.startsWith('„Deckel“') && DECKEL_OK.test(at)))
    .map(([name]) => name);
}

// ---------------------------------------------------------------------------------------------------------------
// Teil A: gerenderte Sätze

/** Lena, Tom und Elfi spielen, Mia schaut als vierte Person zu. Ein Name mit & zeigt doppelte Maskierung. */
const PEOPLE = [
  ['a', 'Lena'],
  ['b', 'Tom & Jo'],
  ['c', 'Elfi'],
  ['o', 'Mia'],
] as const;
const GAMES: readonly GameKind[] = ['schnautz', 'shithead', 'durak', 'cabo'];

function view(game: GameKind): View {
  return {
    game,
    phase: 'play',
    games: 1,
    turn: 0,
    dealer: 0,
    log: [],
    players: PEOPLE.map(([id, name]) => ({ id, name })),
  } as unknown as View;
}

/** Beispiele für jede Logart. Kommt eine neue Art dazu, kompiliert der Test erst mit einem Beispiel dafür. */
const SAMPLES: { [K in LogKind]: readonly Omit<Extract<LogEntry, { k: K }>, 'n'>[] } = {
  join: [
    { k: 'join', p: 'a' },
    { k: 'join', p: 'a', bot: true },
  ],
  leave: [{ k: 'leave', p: 'a', name: 'Lena' }],
  kick: [{ k: 'kick', p: 'a', to: 'b', out: 'Kalle' }],
  takeover: [{ k: 'takeover', p: 'a', from: 'Bodo' }],
  tobot: [{ k: 'tobot', p: 'a' }],
  back: [{ k: 'back', p: 'a' }],
  timeout: [{ k: 'timeout', p: 'a' }],
  away: [{ k: 'away', p: 'a' }],
  here: [{ k: 'here', p: 'a' }],
  game: [
    { k: 'game', g: 2, game: 'shithead' },
    { k: 'game', g: 1 },
  ],
  round: [
    { k: 'round', r: 2, p: 'a', start: 'b' },
    { k: 'round', r: 1, p: 'a' },
  ],
  keep: [{ k: 'keep', p: 'a' }],
  take: [{ k: 'take', p: 'a' }],
  swap: [{ k: 'swap', p: 'a', take: 'H7', give: 'SK' }],
  swapAll: [{ k: 'swapAll', p: 'a' }],
  pass: [{ k: 'pass', p: 'a' }],
  renew: [{ k: 'renew' }],
  knock: [{ k: 'knock', p: 'a' }],
  result: [
    {
      k: 'result',
      reason: 'schnautz',
      by: 'a',
      changes: { b: { n: 1, to: 'life' }, c: { n: 1, to: 'swim' } },
      tie: false,
      names: { b: 'Tom & Jo', c: 'Elfi' },
    },
    {
      k: 'result',
      reason: 'feuer',
      by: 'a',
      changes: { b: { n: 1, to: 'out' }, c: { n: 1, to: 'life' } },
      tie: false,
      names: { b: 'Tom & Jo', c: 'Elfi' },
    },
    { k: 'result', reason: 'knock', by: null, changes: { b: { n: 2, to: 'life' } }, tie: false, names: {} },
    { k: 'result', reason: 'knock', by: null, changes: {}, tie: true, names: {} },
  ],
  szend: [
    { k: 'szend', p: 'a', down: ['b'] },
    { k: 'szend', down: [] },
  ],
  lobby: [{ k: 'lobby' }],
  abort: [
    { k: 'abort', p: 'a', game: 'shithead' },
    { k: 'abort', p: 'a', game: 'durak', bets: true },
  ],
  ffwd: [{ k: 'ffwd', p: 'a' }],
  host: [
    { k: 'host', p: 'a', from: 'b', fn: 'Tom & Jo', why: 'hand' },
    { k: 'host', p: 'b', from: 'a', why: 'leave' },
    { k: 'host', p: 'c', from: 'a', fn: 'Lena', why: 'lost' },
  ],
  chat: [{ k: 'chat', p: 'a', text: 'Hallo' }],
  emote: [{ k: 'emote', p: 'a', e: '😀' }],
  toss: [{ k: 'toss', p: 'a', item: 'tomato', to: 'b' }],
  sound: [{ k: 'sound', p: 'a', s: 'tusch' }],
  shdeal: [{ k: 'shdeal' }],
  shstart: [
    { k: 'shstart', p: 'a', card: 'H3' },
    { k: 'shstart', p: 'a', card: null },
  ],
  shplay: [
    { k: 'shplay', p: 'a', cards: ['H7', 'S7'], src: 'hand' },
    { k: 'shplay', p: 'a', cards: ['H7'], src: 'up' },
    { k: 'shplay', p: 'a', cards: ['H7'], src: 'down' },
    { k: 'shplay', p: 'a', cards: ['H7'], src: 'deck' },
  ],
  shthrow: [
    { k: 'shthrow', p: 'a', cards: ['H4'], src: 'hand' },
    { k: 'shthrow', p: 'a', cards: ['H4'], src: 'up' },
  ],
  shbomb: [
    { k: 'shbomb', p: 'a', cards: ['H9', 'S9', 'C9', 'D9'], src: 'hand', out: true },
    { k: 'shbomb', p: 'a', cards: ['H9', 'S9', 'C9', 'D9'], src: 'up', out: false },
  ],
  shburn: [
    { k: 'shburn', p: 'a', four: true, cut: true, cnt: 8 },
    { k: 'shburn', p: 'a', four: true, cut: false, cnt: 4 },
    { k: 'shburn', p: 'a', four: false, cut: false, cnt: 1 },
  ],
  shpickup: [
    { k: 'shpickup', p: 'a', cnt: 1 },
    { k: 'shpickup', p: 'a', cnt: 7 },
  ],
  shblindfail: [
    { k: 'shblindfail', p: 'a', card: 'HK', cnt: 1 },
    { k: 'shblindfail', p: 'a', card: 'HK', cnt: 5 },
    { k: 'shblindfail', p: 'a', card: 'HK', cnt: 5, src: 'deck' },
  ],
  shturn: [{ k: 'shturn', p: 'a' }],
  shdone: [{ k: 'shdone', p: 'a', place: 1 }],
  shend: [{ k: 'shend', p: 'a' }, { k: 'shend' }],
  shbet: [{ k: 'shbet', p: 'a', on: 'b', onName: 'Tom & Jo', q: 2 }],
  rematch: [
    { k: 'rematch', p: 'a', to: 'b', tn: 'Tom & Jo', c: 1 },
    { k: 'rematch', p: 'a', to: 'b', tn: 'Tom & Jo', c: 2 },
    { k: 'rematch', p: 'a', to: null, c: 1 },
  ],
  rematchend: [
    { k: 'rematchend', p: 'a', to: 'b', tn: 'Tom & Jo', res: 'won', c: 1 },
    { k: 'rematchend', p: 'a', to: 'b', tn: 'Tom & Jo', res: 'lost', c: 1 },
    { k: 'rematchend', p: 'a', to: 'b', tn: 'Tom & Jo', res: 'tie', c: 1 },
  ],
  dkdeal: [
    { k: 'dkdeal', trump: 'H6', att: 'a', def: 'b' },
    { k: 'dkdeal', trump: 'H6', att: 'a', def: 'b', prev: true },
    { k: 'dkdeal', trump: 'H6', att: 'a', def: 'b', rnd: true },
  ],
  dkattack: [
    { k: 'dkattack', p: 'a', cards: ['H7'], lead: true },
    { k: 'dkattack', p: 'a', cards: ['S7', 'C7'] },
  ],
  dkdefend: [{ k: 'dkdefend', p: 'a', a: 'H7', d: 'H9' }],
  dktransfer: [{ k: 'dktransfer', p: 'a', cards: ['S7'], to: 'b', tn: 'Tom & Jo' }],
  dktake: [{ k: 'dktake', p: 'a' }],
  dkpass: [{ k: 'dkpass', p: 'a' }],
  dksix: [{ k: 'dksix', p: 'a', give: 'H6', got: 'HK' }],
  dkcatch: [
    { k: 'dkcatch', p: 'a', c: 'H6', to: 'b', tn: 'Tom & Jo', ok: true, back: 'HK' },
    { k: 'dkcatch', p: 'a', c: 'H6', to: 'b', tn: 'Tom & Jo', ok: false },
  ],
  dkbito: [
    { k: 'dkbito', p: 'a', cnt: 1 },
    { k: 'dkbito', p: 'a', cnt: 6 },
  ],
  dkpickup: [
    { k: 'dkpickup', p: 'a', cnt: 3 },
    { k: 'dkpickup', p: 'a', cnt: 9 },
  ],
  dkout: [{ k: 'dkout', p: 'a', place: 2 }],
  dkend: [{ k: 'dkend', p: 'a' }, { k: 'dkend' }],
  cbdeal: [
    { k: 'cbdeal', r: 1, start: 'a' },
    { k: 'cbdeal', r: 2, start: 'b', five: 'a' },
  ],
  cblook: [{ k: 'cblook', p: 'a', ids: [0, 1] }],
  cbdraw: [
    { k: 'cbdraw', p: 'a', from: 'pile', c: 'H5' },
    { k: 'cbdraw', p: 'a', from: 'deck' },
  ],
  cbswap: [
    { k: 'cbswap', p: 'a', out: ['H5'], ok: true, slots: 1 },
    { k: 'cbswap', p: 'a', out: ['H5', 'S5'], ok: true, slots: 2 },
    { k: 'cbswap', p: 'a', out: ['H5', 'S6'], ok: false, slots: 2, pen: true },
    { k: 'cbswap', p: 'a', out: ['H5', 'S6'], ok: false, slots: 2 },
  ],
  cbdiscard: [
    { k: 'cbdiscard', p: 'a', c: 'H7', power: 'peek' },
    { k: 'cbdiscard', p: 'a', c: 'H9', power: 'spy' },
    { k: 'cbdiscard', p: 'a', c: 'HB', power: 'swap' },
    { k: 'cbdiscard', p: 'a', c: 'H3' },
  ],
  cbpeek: [{ k: 'cbpeek', p: 'a', id: 0 }],
  cbspy: [{ k: 'cbspy', p: 'a', to: 'b', tn: 'Tom & Jo', id: 1 }],
  cbblind: [
    { k: 'cbblind', p: 'a', to: 'b', tn: 'Tom & Jo', id: 1, oid: 2 },
    { k: 'cbblind', p: 'a', to: 'b', tn: 'Tom & Jo', id: 1, oid: 2, king: true },
    { k: 'cbblind', p: 'c', from: 'a', fn: 'Mia', to: 'b', tn: 'Tom & Jo', id: 1, oid: 2, at: 1, oat: 4 },
  ],
  cbking: [{ k: 'cbking', p: 'a', to: 'b', tn: 'Tom & Jo', id: 1, oid: 2 }],
  cbskip: [{ k: 'cbskip', p: 'a' }],
  cbcabo: [{ k: 'cbcabo', p: 'a' }],
  cbsnap: [
    { k: 'cbsnap', p: 'a', c: 'H5', ok: true },
    { k: 'cbsnap', p: 'a', c: 'H5', ok: false },
    { k: 'cbsnap', p: 'a', c: 'H5', ok: true, id: 1, to: 'b', tn: 'Tom & Jo', give: 3 },
    { k: 'cbsnap', p: 'a', c: 'H5', ok: false, id: 1, to: 'b', tn: 'Tom & Jo' },
  ],
  cbround: [
    { k: 'cbround', scores: { a: 0, b: 50, c: 50 }, caller: null, ok: null, kami: 'a' },
    { k: 'cbround', scores: { a: 0, b: 12, c: 5 }, caller: 'a', ok: true, kami: null },
    { k: 'cbround', scores: { a: -2, b: 12, c: 5 }, caller: 'a', ok: true, kami: null },
    { k: 'cbround', scores: { a: 22, b: 12, c: 5 }, caller: 'a', ok: false, kami: null },
    { k: 'cbround', scores: { a: 8, b: 12, c: 5 }, caller: null, ok: null, kami: null },
  ],
  cbreset: [{ k: 'cbreset', p: 'a' }],
  cbend: [{ k: 'cbend', p: 'a' }, { k: 'cbend', p: 'a', again: true }, { k: 'cbend' }],
  paroll: [
    { k: 'paroll', p: 'a', d: [3, 3, 5, 6, 1], r: 1 },
    { k: 'paroll', p: 'a', d: [3, 3, 3, 6, 3], r: 2, h: [0, 1, 2] },
  ],
  pascore: [
    { k: 'pascore', p: 'a', f: 'full', pts: 25 },
    { k: 'pascore', p: 'a', f: 'n1', pts: 0 },
    { k: 'pascore', p: 'a', f: 'k4', pts: 20, x: 50 },
  ],
  pashake: [{ k: 'pashake', p: 'a' }],
  pacall: [{ k: 'pacall', p: 'a', f: 'full' }],
  paopen: [
    { k: 'paopen', d: { a: [6, 6, 5, 1, 2], b: [3, 3, 3, 2, 1] }, first: 'a' },
    { k: 'paopen', d: { a: [1, 2, 3, 4, 5], b: [5, 4, 3, 2, 1] } },
  ],
  pastich: [{ k: 'pastich', d: { a: [6, 6, 5, 1, 2], b: [3, 3, 3, 2, 1] } }],
  paend: [{ k: 'paend', p: 'a' }, { k: 'paend', p: 'a', again: true }, { k: 'paend' }],
  scopen: [
    { k: 'scopen', w: { a: [6, 6, 5], b: [3, 2, 1] }, first: 'b' },
    { k: 'scopen', w: { a: [6, 5, 1], b: [6, 5, 1] } },
  ],
  scthrow: [
    { k: 'scthrow', p: 'a', r: 1, c: 3, d: [6, 6, 2] },
    { k: 'scthrow', p: 'a', r: 2, c: 2, d: [1, 5, 2], h: [0] },
    { k: 'scthrow', p: 'a', r: 3, c: 1, u: true, h: [0, 1] },
  ],
  scshake: [{ k: 'scshake', p: 'a' }],
  scturn: [
    { k: 'scturn', p: 'a', c: 1 },
    { k: 'scturn', p: 'a', c: 2 },
  ],
  scstand: [
    { k: 'scstand', p: 'a', r: 1 },
    { k: 'scstand', p: 'a', r: 1, max: true },
    { k: 'scstand', p: 'a', r: 2, max: true },
  ],
  sclift: [
    {
      k: 'sclift',
      half: 1,
      r: 2,
      m: 2,
      w: { a: { d: [4, 1, 1], n: 1 }, b: { d: [6, 5, 2], n: 2 } },
      hi: 'a',
      lo: 'b',
      c: 4,
    },
    {
      k: 'sclift',
      half: 1,
      r: 2,
      m: 2,
      w: { a: { d: [4, 1, 1], n: 1 }, b: { d: [6, 5, 2], n: 2 } },
      hi: 'a',
      lo: 'b',
      c: 4,
      from: 'a',
    },
    {
      k: 'sclift',
      half: 1,
      r: 2,
      m: 2,
      w: { a: { d: [1, 1, 1], n: 1 }, b: { d: [6, 5, 2], n: 2 } },
      hi: 'a',
      lo: 'b',
      c: 13,
      all: true,
    },
  ],
  schalf: [
    { k: 'schalf', p: 'a', half: 1, z: [] },
    { k: 'schalf', p: 'a', half: 2, z: ['b'] },
  ],
  scnew: [
    { k: 'scnew', p: 'a', half: 2, ids: ['a', 'b'] },
    { k: 'scnew', p: 'a', half: 3, ids: ['a', 'b'] },
  ],
  scend: [
    { k: 'scend', p: 'a', w: 'b' },
    { k: 'scend', p: 'a', w: 'b', again: true },
    { k: 'scend', p: 'a' },
  ],
  budeal: [{ k: 'budeal', r: 2, start: 'b', top: 'u17:0' }],
  buplay: [
    { k: 'buplay', p: 'a', c: 'u17:0' },
    { k: 'buplay', p: 'a', c: 'u4p:1', pen: 4 },
    { k: 'buplay', p: 'a', c: 'u2r:0', rev: true },
    { k: 'buplay', p: 'a', c: 'uw4:3', pen: 4, last: true },
    { k: 'buplay', p: 'a', c: 'u3s:0', auto: true },
    { k: 'buplay', p: 'a', c: 'u3a:0', off: 1 },
    { k: 'buplay', p: 'a', c: 'u1a:0', off: 5 },
  ],
  buwish: [
    { k: 'buwish', p: 'a', f: 1 },
    { k: 'buwish', p: 'a', f: 4, auto: true },
  ],
  budraw: [
    { k: 'budraw', p: 'a', cnt: 1 },
    { k: 'budraw', p: 'a', cnt: 6, must: true },
    { k: 'budraw', p: 'a', cnt: 0 },
  ],
  busit: [{ k: 'busit', p: 'a' }],
  bupass: [{ k: 'bupass', p: 'a' }],
  bumix: [{ k: 'bumix', cnt: 20 }],
  buruf: [{ k: 'buruf', p: 'a' }],
  buforgot: [
    { k: 'buforgot', p: 'a', cnt: 2 },
    { k: 'buforgot', p: 'a', cnt: 1 },
    { k: 'buforgot', p: 'a', cnt: 0 },
    { k: 'buforgot', p: 'a', cnt: 2, by: 'b' },
    { k: 'buforgot', p: 'b', cnt: 0, by: 'a' },
  ],
  buswap: [
    { k: 'buswap', p: 'a', to: 'b' },
    { k: 'buswap', p: 'b', to: 'a', auto: true },
  ],
  bugive: [{ k: 'bugive', p: 'a' }],
  buout: [
    { k: 'buout', p: 'a' },
    { k: 'buout', p: 'a', four: true },
  ],
  bustop: [
    { k: 'bustop', how: 'brake' },
    { k: 'bustop', how: 'stuck' },
  ],
  buscore: [
    { k: 'buscore', r: 1, by: 'a', pts: { a: 0, b: 23, c: 61 }, sum: { a: 0, b: 23, c: 61 } },
    { k: 'buscore', r: 1, pts: { a: 5, b: 23, c: 0 }, sum: { a: 5, b: 23, c: 0 } },
  ],
  buend: [
    { k: 'buend', p: 'a', w: 'b' },
    { k: 'buend', p: 'a', w: 'b', again: true },
    { k: 'buend', w: 'b' },
    { k: 'buend', p: 'a' },
    { k: 'buend' },
  ],
  mmdeal: [{ k: 'mmdeal', r: 2, start: 'b', top: 'H9' }],
  mmplay: [
    { k: 'mmplay', p: 'a', c: 'H9' },
    { k: 'mmplay', p: 'a', c: 'S7', pen: 4 },
    { k: 'mmplay', p: 'a', c: 'H9', rev: true },
    { k: 'mmplay', p: 'a', c: 'HB:2', last: true },
  ],
  mmwish: [
    { k: 'mmwish', p: 'a', s: 'H' },
    { k: 'mmwish', p: 'a', s: 'C', auto: true },
  ],
  mmdraw: [
    { k: 'mmdraw', p: 'a', cnt: 1 },
    { k: 'mmdraw', p: 'a', cnt: 4, must: true },
    { k: 'mmdraw', p: 'a', cnt: 0 },
  ],
  mmsit: [{ k: 'mmsit', p: 'a' }],
  mmpass: [{ k: 'mmpass', p: 'a' }],
  mmmix: [{ k: 'mmmix', cnt: 20 }],
  mmmau: [{ k: 'mmmau', p: 'a' }],
  mmforgot: [
    { k: 'mmforgot', p: 'a', cnt: 2 },
    { k: 'mmforgot', p: 'a', cnt: 1 },
    { k: 'mmforgot', p: 'a', cnt: 0 },
  ],
  mmout: [
    { k: 'mmout', p: 'a' },
    { k: 'mmout', p: 'a', jack: true },
  ],
  mmstop: [
    { k: 'mmstop', how: 'brake' },
    { k: 'mmstop', how: 'stuck' },
  ],
  mmscore: [
    { k: 'mmscore', r: 1, by: 'a', pts: { a: 0, b: 23, c: 61 }, sum: { a: 0, b: 23, c: 61 } },
    { k: 'mmscore', r: 1, pts: { a: 5, b: 23, c: 0 }, sum: { a: 5, b: 23, c: 0 } },
  ],
  mmend: [
    { k: 'mmend', p: 'a', w: 'b' },
    { k: 'mmend', p: 'a', w: 'b', again: true },
    { k: 'mmend', w: 'b' },
    { k: 'mmend', p: 'a' },
    { k: 'mmend' },
  ],
  giround: [{ k: 'giround', r: 2, start: 'b' }],
  gicard: [
    ...['z0:1', 'z7:3', 'z12:12', 'p10:1', 'mal2:1', 'heim:1', 'drei:2', 'schwein:3'].map(
      (c) => ({ k: 'gicard', p: 'a', c }) as const,
    ),
    { k: 'gicard', p: 'a', c: 'z7:3', deal: true },
    { k: 'gicard', p: 'a', c: 'z7:3', by: 'b' },
  ],
  gibust: [{ k: 'gibust', p: 'a', c: 'z12:12' }],
  gisave: [{ k: 'gisave', p: 'a', c: 'z7:4', pig: 'schwein:1' }],
  gigive: (['heim:1', 'drei:1', 'schwein:1'] as const).flatMap((c) => [
    { k: 'gigive', p: 'a', c, to: 'b' } as const,
    { k: 'gigive', p: 'b', c, to: 'a' } as const,
    { k: 'gigive', p: 'a', c, to: 'a', only: true } as const,
  ]),
  gilost: [
    { k: 'gilost', p: 'a', c: 'schwein:2' },
    { k: 'gilost', p: 'a', c: 'drei:2' },
  ],
  gistop: [
    { k: 'gistop', p: 'a', pts: 19 },
    { k: 'gistop', p: 'a', pts: 1 },
  ],
  giall: [{ k: 'giall', p: 'a' }],
  gimix: [{ k: 'gimix', cnt: 40 }],
  gidry: [{ k: 'gidry' }],
  giscore: [
    { k: 'giscore', r: 1, all: 'b', pts: { a: 0, b: 63, c: 21 }, sum: { a: 0, b: 63, c: 21 } },
    { k: 'giscore', r: 2, pts: { a: 5, b: 23, c: 0 }, sum: { a: 5, b: 86, c: 21 } },
  ],
  giend: [
    { k: 'giend', p: 'a', w: 'b' },
    { k: 'giend', p: 'a', w: 'b', again: true },
    { k: 'giend', w: 'b' },
    { k: 'giend', p: 'a' },
    { k: 'giend' },
  ],
  glcard: [{ k: 'glcard', p: 'a', c: 'a31', t: 4 }],
  glwin: [
    { k: 'glwin', p: 'a', cnt: 9, ms: 812, lead: 140 },
    { k: 'glwin', p: 'a', cnt: 1, ms: 455, pot: 12, bare: true },
  ],
  gltie: [{ k: 'gltie', ps: ['a', 'b'], cnt: 9, ms: 812 }],
  glfalse: [
    { k: 'glfalse', p: 'a', who: ['b', 'c'] },
    { k: 'glfalse', p: 'a', who: ['b'] },
    { k: 'glfalse', p: 'a', who: [] },
    { k: 'glfalse', p: 'a', who: ['b'], cnt: 14 },
  ],
  glout: [{ k: 'glout', p: 'a' }],
  glre: [{ k: 'glre' }],
  gllast: [{ k: 'gllast' }],
  glstop: [{ k: 'glstop', cnt: 900 }],
  raopen: [
    { k: 'raopen', w: { a: 6, b: 2 }, first: 'a' },
    { k: 'raopen', w: { a: 6, b: 6 } },
  ],
  raroll: [
    { k: 'raroll', p: 'a', x: 6, neu: true },
    { k: 'raroll', p: 'a', x: 3, no: true, left: 2 },
    { k: 'raroll', p: 'a', x: 3, no: true },
    { k: 'raroll', p: 'a', x: 5, o: true },
  ],
  rashake: [{ k: 'rashake', p: 'a' }],
  ramove: [
    { k: 'ramove', p: 'a', i: 0, v: -1, z: 0 },
    { k: 'ramove', p: 'a', i: 0, v: 3, z: 4 },
    { k: 'ramove', p: 'a', i: 0, v: 3, z: 8, auto: true },
    { k: 'ramove', p: 'a', i: 1, v: 30, z: 33, home: 1 },
    { k: 'ramove', p: 'a', i: 1, v: 30, z: 33, home: 2 },
    { k: 'ramove', p: 'a', i: 0, v: 3, z: 8, to: 'b', j: 0, at: 10, rest: 20, cnt: 1 },
    { k: 'ramove', p: 'a', i: 0, v: 3, z: 8, to: 'b', j: 0, at: 28, rest: 4, cnt: 1 },
    { k: 'ramove', p: 'a', i: 0, v: 3, z: 8, to: 'b', j: 0, at: 28, rest: 4, cnt: 2, tor: 20, rache: true },
  ],
  rastop: [{ k: 'rastop', r: 200 }],
  raend: [
    { k: 'raend', p: 'a', last: 'b' },
    { k: 'raend', p: 'a', last: 'b', again: true },
    { k: 'raend', p: 'a' },
    { k: 'raend', last: 'b' },
    { k: 'raend' },
  ],
  glend: [
    { k: 'glend', p: 'a', w: 'b' },
    { k: 'glend', p: 'a', w: 'b', again: true },
    { k: 'glend', w: 'b' },
    { k: 'glend', p: 'a' },
    { k: 'glend' },
  ],
  rodeal: [{ k: 'rodeal', r: 2, start: 'b', top: 'H7' }],
  rodraw: [
    { k: 'rodraw', p: 'a', from: 'deck' },
    { k: 'rodraw', p: 'a', from: 'pile', c: 'X1' },
  ],
  rolay: [{ k: 'rolay', p: 'a', f: 1, c: ['H5', 'H6', 'X1'] }],
  roadd: [{ k: 'roadd', p: 'a', f: 1, c: ['H8'] }],
  roswap: [{ k: 'roswap', p: 'a', f: 1, c: 'H7', j: 'X1' }],
  roback: [{ k: 'roback', p: 'a', c: ['H8'] }],
  rodrop: [
    { k: 'rodrop', p: 'a', c: 'C2' },
    {
      k: 'rodrop',
      p: 'a',
      c: 'C2',
      lay: [
        { k: 'run', c: ['H9', 'H10', 'HB'] },
        { k: 'set', c: ['C4', 'S4', 'X2'] },
      ],
      first: 41,
    },
    { k: 'rodrop', p: 'a', c: 'C2', lay: [{ k: 'run', c: ['H5', 'H6', 'H7'] }] },
    { k: 'rodrop', p: 'a', c: 'C2', lay: [{ k: 'set', c: ['C4', 'S4', 'H4'] }], add: ['H8', 'X1'], o: 1 },
    {
      k: 'rodrop',
      p: 'a',
      c: 'C2',
      lay: [
        { k: 'set', c: ['C4', 'S4', 'H4'] },
        { k: 'set', c: ['C5', 'S5', 'H5'] },
      ],
      add: ['H8'],
      swap: ['H7'],
      o: 1,
    },
    { k: 'rodrop', p: 'a', c: 'C2', swap: ['H7', 'D9'] },
  ],
  roknock: [{ k: 'roknock', p: 'a', c: 'H7' }],
  rotake: [
    { k: 'rotake', p: 'a', c: 'H7', pen: true },
    { k: 'rotake', p: 'a', c: 'H7' },
  ],
  romix: [{ k: 'romix', cnt: 40 }],
  roout: [
    { k: 'roout', p: 'a' },
    { k: 'roout', p: 'a', hand: true },
  ],
  roscore: [
    { k: 'roscore', r: 1, by: 'a', pts: { a: 0, b: 23, c: 61 }, sum: { a: 0, b: 23, c: 61 } },
    { k: 'roscore', r: 1, pts: { a: 5, b: 23, c: 0 }, sum: { a: 5, b: 23, c: 0 } },
  ],
  roend: [
    { k: 'roend', p: 'a', w: 'b' },
    { k: 'roend', p: 'a', w: 'b', again: true },
    { k: 'roend', w: 'b' },
    { k: 'roend', p: 'a' },
    { k: 'roend' },
  ],
  dev: [{ k: 'dev', fx: 'confetti' }],
};

/** Jeder Eintrag aus jeder Sicht: als Handelnde, als Ziel, unbeteiligt und als Zuschauerin, in jedem Spiel */
function rendered(): { where: string; html: string }[] {
  const out: { where: string; html: string }[] = [];
  const me0 = App.me;
  try {
    let n = 1;
    for (const list of Object.values(SAMPLES)) {
      for (const s of list) {
        const e = { ...s, n: n++ } as LogEntry;
        for (const game of GAMES) {
          const v = view(game);
          for (const [me] of PEOPLE) {
            App.me = me;
            const l = logLine(v, e);
            if (l) out.push({ where: `${e.k} ${JSON.stringify(s)} aus Sicht von ${me} (${game})`, html: l[1] });
          }
        }
      }
    }
  } finally {
    App.me = me0;
  }
  return out;
}

describe('Teil A: gerenderte Sätze im Verlauf', () => {
  const lines = rendered();

  it('rendert jede Logart ohne kaputte Sätze', () => {
    const hits: string[] = [];
    for (const { where, html } of lines) {
      const t = plain(html);
      for (const r of check(t, [...RENDER_RULES, ...RULES], where)) hits.push(`${r}: „${t}“ bei ${where}`);
    }
    expect(hits).toEqual([]);
  });

  it('nennt vier Gleiche im Verlauf Bombe', () => {
    const hits = lines
      .filter((l) => /^shbomb|^shburn \{[^}]*"four":true/.test(l.where))
      .filter((l) => !plain(l.html).includes('Bombe'))
      .map((l) => `${plain(l.html)} bei ${l.where}`);
    expect(hits).toEqual([]);
  });

  it('sagt bei der Bombe nur außer der Reihe, wenn sie wirklich außer der Reihe kam', () => {
    const hits: string[] = [];
    const me0 = App.me;
    try {
      for (const e of SAMPLES.shburn) {
        for (const [me] of PEOPLE) {
          App.me = me;
          // Mehrere Lognummern, damit verschiedene Sprüche drankommen
          for (let n = 1; n <= 40; n++) {
            const a = burnAnn(view('shithead'), { ...e, n });
            const t = plain(`${a.title} ${a.sub ?? ''}`);
            const where = `burnAnn ${JSON.stringify(e)} n=${n} aus Sicht von ${me}`;
            for (const r of check(t, [...RENDER_RULES, ...RULES], where)) hits.push(`${r}: „${t}“ bei ${where}`);
            if (e.four && !t.includes('Bombe')) hits.push(`ohne Bombe: „${t}“ bei ${where}`);
            if (!e.cut && /außer der Reihe|nicht dran|dazwischen|drängel/i.test(t))
              hits.push(`außer der Reihe ohne cut: „${t}“ bei ${where}`);
          }
        }
      }
    } finally {
      App.me = me0;
    }
    expect(hits).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Teil B: statischer Scan

interface Unit {
  at: string;
  text: string;
}

/** Aufrufe, deren erstes Argument nie zu sehen ist (Selektoren, Klassen, Attributnamen, Ereignisse) */
const FIRST_ARG_HIDDEN = new Set([
  '$',
  '$opt',
  'querySelector',
  'querySelectorAll',
  'getElementById',
  'createElement',
  'matchMedia',
  'closest',
  'matches',
  'setAttribute',
  'getAttribute',
  'hasAttribute',
  'removeAttribute',
  'toggleAttribute',
  'addEventListener',
  'removeEventListener',
  'setProperty',
  'getPropertyValue',
  'removeProperty',
]);

const CSS_LIKE = /[{};]|px\b|var\(|calc\(|rgba|translate|^[.#[]/;
const looksVisible = (t: string): boolean =>
  /[A-Za-zÄÖÜäöüß]{2}/.test(t) && (/\s/.test(t) || /^[A-ZÄÖÜ]/.test(t)) && !CSS_LIKE.test(t);

/**
 * Text plus Attributwerte, die der Browser zeigt (title, aria-label, placeholder, alt). Steht HTML im Literal,
 * zählt zusätzlich jedes Stück zwischen zwei Tags für sich, damit ein Label direkt nach einem Tag auffällt.
 */
function unitsOf(at: string, raw: string): Unit[] {
  const attrs = [...raw.matchAll(/\b(?:title|aria-label|placeholder|alt|data-tip)="([^"]*)"/g)].map((m) => m[1]);
  const pieces = raw.includes('<') ? raw.split(/<[^>]*>/).map(decode) : [];
  const texts = [plain(raw), ...pieces, ...attrs.map(decode)].map((t) => t.replace(/\s+/g, ' ').trim());
  return [...new Set(texts)].filter(looksVisible).map((text) => ({ at, text }));
}

const isText = (n: ts.Node): boolean =>
  ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n);
const isPlus = (n: ts.Node): n is ts.BinaryExpression =>
  ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken;

/** Steht dieser Text an einer Stelle, die nie jemand sieht? */
function hiddenAt(node: ts.Node, sf: ts.SourceFile): boolean {
  let n = node;
  let p = n.parent;
  while (p && (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isSatisfiesExpression(p))) {
    n = p;
    p = p.parent;
  }
  if (!p) return false;
  if (
    ts.isImportDeclaration(p) ||
    ts.isExportDeclaration(p) ||
    ts.isLiteralTypeNode(p) ||
    ts.isImportTypeNode(p) ||
    ts.isExternalModuleReference(p) ||
    ts.isCaseClause(p)
  )
    return true;
  if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p)) && p.name === n) return true;
  if (ts.isElementAccessExpression(p) && p.argumentExpression === n) return true;
  if (ts.isBinaryExpression(p)) {
    const k = p.operatorToken.kind;
    if (
      k === ts.SyntaxKind.EqualsEqualsEqualsToken ||
      k === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
      k === ts.SyntaxKind.EqualsEqualsToken ||
      k === ts.SyntaxKind.ExclamationEqualsToken ||
      k === ts.SyntaxKind.InKeyword
    )
      return true;
  }
  if ((ts.isCallExpression(p) || ts.isNewExpression(p)) && p.arguments?.some((a) => a === n)) {
    const callee = p.expression;
    const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : '';
    const full = callee.getText(sf);
    if (full.startsWith('console.') || name === 'dlog') return true;
    if (ts.isNewExpression(p) && /Error$/.test(name)) return true;
    if (ts.isPropertyAccessExpression(callee) && /classList$/.test(callee.expression.getText(sf))) return true;
    if (p.arguments[0] === n && FIRST_ARG_HIDDEN.has(name)) return true;
  }
  return false;
}

/** Text eines Literals, Template-Spannen werden zu X */
function literalText(n: ts.Node): string | null {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
  if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s) => 'X' + s.literal.text).join('');
  return null;
}

function flattenPlus(n: ts.Node): ts.Node[] {
  let x = n;
  while (ts.isParenthesizedExpression(x)) x = x.expression;
  return isPlus(x) ? [...flattenPlus(x.left), ...flattenPlus(x.right)] : [x];
}

function tsUnits(file: string): Unit[] {
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
  const rel = path.relative(ROOT, file);
  const out: Unit[] = [];
  const at = (n: ts.Node) => `${rel}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
  const visit = (n: ts.Node): void => {
    // Ketten mit + gelten als ein Satz, damit „…, “ + „und …“ nicht durchrutscht
    if (isPlus(n) && !(n.parent && isPlus(n.parent))) {
      const parts = flattenPlus(n);
      if (parts.some(isText)) {
        if (!hiddenAt(n, sf)) out.push(...unitsOf(at(n), parts.map((x) => literalText(x) ?? 'X').join('')));
        for (const x of parts) {
          if (ts.isTemplateExpression(x)) x.templateSpans.forEach((s) => visit(s.expression));
          else if (!isText(x)) visit(x);
        }
        return;
      }
    }
    const t = literalText(n);
    if (t !== null) {
      if (!hiddenAt(n, sf)) out.push(...unitsOf(at(n), t));
      if (ts.isTemplateExpression(n)) n.templateSpans.forEach((s) => visit(s.expression));
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

function walk(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}

/** Zeile, in der ein JSON-Wert steht */
function jsonLine(file: string, src: string, value: string): string {
  const i = src.indexOf(JSON.stringify(value).slice(1, -1));
  return `${file}:${i < 0 ? 0 : src.slice(0, i).split('\n').length}`;
}

function jsonUnits(): Unit[] {
  const out: Unit[] = [];
  const add = (file: string, pots: Record<string, readonly string[]>) => {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const lines of Object.values(pots))
      for (const s of lines) out.push(...unitsOf(jsonLine(file, src, s), s.replace(/\{\w+\}/g, 'X')));
  };
  for (const [g, pots] of TAUNT_FILES) {
    add(`src/content/taunts/${g}.json`, pots.screen);
    add(`src/content/taunts/${g}.json`, pots.bot);
  }
  add('src/content/botlines.json', botlines.lines);
  return out;
}

function htmlUnits(): Unit[] {
  const file = 'index.html';
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  // Skripte, Stile und Kommentare durch Leerzeichen ersetzen, damit die Zeilennummern stimmen
  const blank = (m: string) => m.replace(/[^\n]/g, ' ');
  const body = src
    .replace(/<script[\s\S]*?<\/script>/gi, blank)
    .replace(/<style[\s\S]*?<\/style>/gi, blank)
    .replace(/<!--[\s\S]*?-->/g, blank);
  const line = (i: number) => `${file}:${body.slice(0, i).split('\n').length}`;
  const out: Unit[] = [];
  for (const m of body.matchAll(/>([^<]+)</g)) out.push(...unitsOf(line(m.index), m[1]));
  for (const m of body.matchAll(/\b(?:aria-label|title|placeholder|alt)="([^"]*)"/g))
    out.push(...unitsOf(line(m.index), m[1]));
  for (const m of body.matchAll(/<meta\b[^>]*\bcontent="([^"]*)"/g)) out.push(...unitsOf(line(m.index), m[1]));
  return out;
}

/** Changelog streng ab 2.7, ältere Einträge bleiben als Geschichte stehen */
function changelogUnits(): Unit[] {
  return CHANGELOG.filter((r) => cmpVersion(r.v, '2.7') >= 0).flatMap((r) =>
    [r.title, ...r.groups.flatMap((g) => [g.h, ...g.items])].flatMap((t) =>
      unitsOf(`src/content/changelog.ts (${r.v})`, t),
    ),
  );
}

function allUnits(): Unit[] {
  const files = ['src/ui', 'src/content', 'src/net']
    .flatMap((d) => walk(path.join(ROOT, d)))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts') && !f.endsWith(path.join('content', 'changelog.ts')));
  return [...files.flatMap(tsUnits), ...jsonUnits(), ...htmlUnits(), ...changelogUnits()];
}

describe('Teil B: sichtbare Texte im Quelltext', () => {
  const units = allUnits();

  it('findet überhaupt Texte (der Filter ist nicht zu streng)', () => {
    const has = (s: string) => units.some((u) => u.text.includes(s));
    expect(has('Hier erscheint, was am Tisch passiert.')).toBe(true);
    expect(has('Danke fürs Aufräumen')).toBe(true);
    expect(units.some((u) => u.at.startsWith('index.html'))).toBe(true);
    expect(units.some((u) => u.at.startsWith('src/net/'))).toBe(true);
  });

  it('hält CLAUDE.md und das Glossar ein', () => {
    const hits: string[] = [];
    for (const u of units) for (const r of check(u.text, RULES, u.at)) hits.push(`${u.at} ${r}: „${u.text}“`);
    expect(hits).toEqual([]);
  });

  it('liest jede Datei des Textkatalogs', () => {
    const dir = path.join(ROOT, 'src/content/texts');
    const missing = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.ts') && f !== 'index.ts')
      .filter((f) => !units.some((u) => u.at.startsWith(`src/content/texts/${f}:`)));
    expect(missing).toEqual([]);
  });

  it('rendert jede Ablehnung aus jedem Blickwinkel nach denselben Regeln', () => {
    const st = newState('a', 'Lena');
    st.players.push({ ...st.players[0], id: 'b', name: 'Tom & Jo' }, { ...st.players[0], id: 'c', name: 'Elfi' });
    // Beispiele zeigen auf echte Plätze, damit Namen und „du“ wirklich eingesetzt werden
    const seat = (k: string, v: string | number) => (k === 'p' || k === 'on' ? 'b' : v);
    const hits: string[] = [];
    const codes = REJECT_CODES;
    for (const e of codes) {
      const a = Object.fromEntries(Object.entries(REJECT_SAMPLES[e] ?? {}).map(([k, v]) => [k, seat(k, v)]));
      const r = rj(e, Object.keys(a).length ? a : undefined);
      for (const me of ['a', 'b', 'o']) {
        const t = rejectText(r, ctxOfState(st, me), '');
        if (!t) hits.push(`${e} aus Sicht von ${me}: leer`);
        for (const rule of check(t, [...RENDER_RULES, ...RULES], e))
          hits.push(`${e} aus Sicht von ${me} ${rule}: „${t}“`);
      }
    }
    expect(Object.keys(REJECT_TEXT).length).toBe(codes.length);
    expect(hits).toEqual([]);
  });

  it('prüft jede feste Vorlage aus src/content/texts, auch in Listen und Gruppen', async () => {
    const dir = path.join(ROOT, 'src/content/texts');
    const hits: string[] = [];
    let seen = 0;
    const visitValue = (where: string, v: unknown, depth: number): void => {
      if (typeof v === 'string') {
        // {p} und Co. sind in festen Vorlagen erlaubt, sie werden erst beim Rendern ersetzt
        const t = v.replace(/\{\w+\}/g, 'Lena');
        if (!looksVisible(t)) return;
        seen++;
        for (const r of check(t, [...TEMPLATE_RULES, ...RULES], where)) hits.push(`${where} ${r}: „${v}“`);
      } else if (v && typeof v === 'object' && depth < 4)
        for (const [k, x] of Object.entries(v)) visitValue(`${where}.${k}`, x, depth + 1);
    };
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.ts') && x !== 'index.ts')) {
      const mod = (await import(path.join(dir, f))) as Record<string, unknown>;
      for (const [name, v] of Object.entries(mod)) visitValue(`${f} ${name}`, v, 0);
    }
    expect(seen).toBeGreaterThan(50);
    expect(hits).toEqual([]);
  });
});

/** Für feste Vorlagen gelten die Regeln fürs Zusammensetzen, nur Platzhalter und „Jemand“ sind dort gewollt */
const TEMPLATE_RULES = RENDER_RULES.filter(
  ([name]) => name !== '„Jemand“ statt Name' && name !== 'Platzhalter oder leerer Wert',
);

/**
 * Sätze in src/game: Die Spiellogik liefert Codes (src/game/reject.ts), Texte baut der Katalog. Gesucht werden
 * Literale mit mindestens zwei Wörtern in return-Zeilen und kurzen Pfeilfunktionen, `throw new Error` ist erlaubt.
 */
function gameSentences(file: string, src: string): Unit[] {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
  const out: Unit[] = [];
  const returned = (n: ts.Node): boolean => {
    for (let p = n.parent; p && !ts.isSourceFile(p) && !ts.isBlock(p); p = p.parent) {
      if (ts.isNewExpression(p) && /Error$/.test(p.expression.getText(sf))) return false;
      if (ts.isReturnStatement(p)) return true;
      if (ts.isArrowFunction(p)) return !ts.isBlock(p.body);
    }
    return false;
  };
  const visit = (n: ts.Node): void => {
    const t = literalText(n);
    const words = t?.match(/[A-Za-zÄÖÜäöüß]{2,}/g)?.length ?? 0;
    if (t !== null && /\s/.test(t) && words >= 2 && returned(n))
      out.push({ at: `${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`, text: t });
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

describe('Teil B: src/game bleibt textfrei', () => {
  it('findet Sätze in return-Zeilen, aber nicht in Fehlern für Entwickler', () => {
    const sample = [
      "function a() { return 'Du bist nicht dran.'; }",
      'const b = (n: number) => `Noch ${n} Karten.`;',
      "function c() { return ok ? null : 'Das geht nicht.'; }",
      "function d() { throw new Error('Kein Zustand da'); }",
      "function e() { return rj('any.notYourTurn', { p: 'h' }); }",
      "function f() { return new Error('Kaputter Zustand hier'); }",
    ].join('\n');
    expect(gameSentences('probe.ts', sample).map((u) => u.at)).toEqual(['probe.ts:1', 'probe.ts:2', 'probe.ts:3']);
  });

  it('hat in src/game keine Sätze in return-Zeilen', () => {
    const hits = walk(path.join(ROOT, 'src/game'))
      .filter((f) => f.endsWith('.ts'))
      .flatMap((f) => gameSentences(path.relative(ROOT, f), fs.readFileSync(f, 'utf8')))
      .map((u) => `${u.at}: „${u.text}“`);
    expect(hits).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Teil C: Spruchtöpfe

/** Zu welchem Spiel ein Topf gehört, abgelesen am Namen. Ohne Spiel im Namen gilt er als gemeinsam. */
const POT_GAME: readonly (readonly [GameKind, RegExp])[] = [
  ['shithead', /^(?:mock)?[Ss]h[A-Z]|[Ss]hithead/],
  ['durak', /^(?:mock)?[Dd]k[A-Z]|[Dd]urak/],
  ['cabo', /^(?:mock)?[Cc]b[A-Z]|[Cc]abo/],
  ['schocken', /^(?:mock)?[Ss]c(?:Aus|Envy|Half|Loser|Win|Lose$)/],
  ['schnautz', /^(?:mock)?[Ss]c[A-Z]|[Ss]chnautz/],
  ['pasch', /^(?:mock)?[Pp]a[A-Z]|[Pp]asch/],
  ['romme', /^(?:mock)?[Rr]o[A-Z]/],
  ['maumau', /^(?:mock)?[Mm]m[A-Z]/],
  ['bunt', /^(?:mock)?[Bb]u[A-Z]/],
  ['gier', /^(?:mock)?[Gg]i[A-Z]/],
  ['glocke', /^(?:mock)?[Gg]l[A-Z]/],
];
const potGame = (key: string): GameKind | null => POT_GAME.find(([, re]) => re.test(key))?.[0] ?? null;

const POTS: readonly { src: string; key: string; lines: readonly string[] }[] = [
  ...Object.entries(tauntsJson.screen).map(([key, lines]) => ({ src: 'taunts screen', key, lines })),
  ...Object.entries(tauntsJson.bot).map(([key, lines]) => ({ src: 'taunts bot', key, lines })),
  ...TAUNT_FILES.filter(([g]) => LAZY_POTS.has(g)).flatMap(([g, pots]) =>
    (['screen', 'bot'] as const).flatMap((sec) =>
      Object.entries(pots[sec]).map(([key, lines]) => ({ src: `${g}.json ${sec}`, key, lines })),
    ),
  ),
  ...Object.entries(botlines.lines).map(([key, lines]) => ({ src: 'botlines.json lines', key, lines })),
];

describe('Teil C: Spruchtöpfe', () => {
  it('führt jeden Topf genau einmal aus den Dateien je Besitzer zusammen', () => {
    const hits: string[] = [];
    for (const sec of ['screen', 'bot'] as const) {
      // Die Sprüche aus botlines.json fahren bei `bot` im selben Stück mit
      const seen = new Map(sec === 'bot' ? Object.keys(botlines.lines).map((k) => [k, 'botlines.json']) : []);
      for (const [g, pots] of TAUNT_FILES)
        for (const key of Object.keys(pots[sec])) {
          if (seen.has(key)) hits.push(`${sec} ${key} in ${seen.get(key)} und ${g}`);
          seen.set(key, g);
        }
      // Nachgeladene Töpfe dürfen nicht ins Einstiegsstück, alle anderen stehen genau einmal in TAUNTS
      const eager = [...seen].filter(([, g]) => !LAZY_POTS.has(g)).map(([key]) => key);
      expect(eager.sort()).toEqual(Object.keys(tauntsJson[sec]).sort());
    }
    expect(hits).toEqual([]);
  });

  it('nennt in gemeinsamen Töpfen kein Spiel und keinen Titel', () => {
    const hits = POTS.filter((p) => !potGame(p.key)).flatMap((p) =>
      p.lines.filter((s) => /Shithead|Durak|Cabo|Spick|Schnautz/.test(s)).map((s) => `${p.src} ${p.key}: „${s}“`),
    );
    expect(hits).toEqual([]);
  });

  it('nutzt nur die Platzhalter {name}, {n} und {what}', () => {
    const hits = POTS.flatMap((p) =>
      p.lines.filter((s) => /[{}]/.test(s.replace(/\{(?:name|n|what)\}/g, ''))).map((s) => `${p.src} ${p.key}: „${s}“`),
    );
    expect(hits).toEqual([]);
  });

  it('sagt „schon wieder“ nur in Töpfen, die genau dafür gedacht sind', () => {
    const hits = POTS.filter((p) => !/Again|Stays|Forgot|Futsch/.test(p.key)).flatMap((p) =>
      p.lines.filter((s) => /schon wieder/i.test(s)).map((s) => `${p.src} ${p.key}: „${s}“`),
    );
    expect(hits).toEqual([]);
  });

  it('krönt niemanden in Sprüchen für Verlierer', () => {
    const loser = /Lose|Loser|Fail|Out|^out$|Shithead|Durak|^mock/;
    const hits = POTS.filter((p) => loser.test(p.key)).flatMap((p) =>
      p.lines.filter((s) => /👑|Krone|krön/i.test(s)).map((s) => `${p.src} ${p.key}: „${s}“`),
    );
    expect(hits).toEqual([]);
  });

  it('zeigt 💩 nur bei Shithead und 🤡 nur bei Durak', () => {
    const hits = POTS.flatMap((p) =>
      p.lines
        .filter(
          (s) =>
            (s.includes('💩') && potGame(p.key) !== 'shithead') || (s.includes('🤡') && potGame(p.key) !== 'durak'),
        )
        .map((s) => `${p.src} ${p.key}: „${s}“`),
    );
    expect(hits).toEqual([]);
  });

  it('hat eigene Sprüche für vier Gleiche im eigenen Zug und keinen Satz gegen erlaubte Bomben', () => {
    expect(tauntsJson.screen.fourSelf?.length).toBeGreaterThan(0);
    expect(tauntsJson.screen.fourOther?.length).toBeGreaterThan(0);
    const hits = POTS.flatMap((p) =>
      p.lines.filter((s) => /als erlaubt/.test(s)).map((s) => `${p.src} ${p.key}: „${s}“`),
    );
    expect(hits).toEqual([]);
  });

  it('rendert jeden Spruch mit allen Platzhaltern sauber, auch ohne {what}', () => {
    const hits: string[] = [];
    const data = [
      { name: 'Lena', n: 7, what: 'Shithead' },
      { name: 'Lena', n: 7, what: 'Durak' },
      { name: 'Lena', n: 7 },
      { name: 'Lena', n: 7, what: '' },
    ];
    for (const key of Object.keys(tauntsJson.screen))
      for (const d of data)
        for (let seed = 0; seed < 60; seed++) {
          const t = taunt(key, d, seed);
          for (const r of check(t, [...TAUNT_RULES, ...RULES], key))
            hits.push(`${key} ${JSON.stringify(d)}: ${r}: „${t}“`);
        }
    expect([...new Set(hits)]).toEqual([]);
  });
});
