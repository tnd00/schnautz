/*
 * Nachgeladenes Stück zu ./sign.ts: die generierten Bilder der Zustandszeichen. Es sind die Bilder der Kosmetik
 * (Quellen in src/assets/cosmetics/QUELLEN.md), keine Kopien, dazu Deckelhut, Packesel, Bollen, Hamster, Fußmatte und Sofa (src/assets/symbole/QUELLEN.md).
 */
import crown from '../assets/cosmetics/wurf/crown.webp';
import heap from '../assets/cosmetics/emote/kacke.webp';
import cap from '../assets/cosmetics/emote/clown.webp';
import trophy from '../assets/cosmetics/wurf/pokal.webp';
import shake from '../assets/cosmetics/emote/handschlag.webp';
import lidhat from '../assets/symbole/deckelhut.webp';
import mule from '../assets/symbole/packesel.webp';
import dung from '../assets/symbole/bollen.webp';
import hamster from '../assets/symbole/hamster.webp';
import doormat from '../assets/symbole/fussmatte.webp';
import sofa from '../assets/symbole/sofa.webp';

export const SIGN_PICS: Readonly<Record<string, string>> = {
  crown,
  heap,
  cap,
  trophy,
  shake,
  lidhat,
  mule,
  dung,
  hamster,
  doormat,
  sofa,
};
