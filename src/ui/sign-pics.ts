/*
 * Nachgeladenes Stück zu ./sign.ts: die generierten Bilder der Zustandszeichen. Es sind die Bilder der Kosmetik
 * (Quellen in src/assets/cosmetics/QUELLEN.md), keine Kopien, dazu der Deckelhut (src/assets/symbole/QUELLEN.md).
 */
import crown from '../assets/cosmetics/wurf/crown.webp';
import heap from '../assets/cosmetics/emote/kacke.webp';
import cap from '../assets/cosmetics/emote/clown.webp';
import trophy from '../assets/cosmetics/wurf/pokal.webp';
import shake from '../assets/cosmetics/emote/handschlag.webp';
import lidhat from '../assets/symbole/deckelhut.webp';

export const SIGN_PICS: Readonly<Record<string, string>> = { crown, heap, cap, trophy, shake, lidhat };
