# Quellen der Symbole

Symbole statt Emojis an den Oberflächen (2.24), vom User abgenommen 10.12.2026. Entwürfe, Rohbilder, Prompts (`symbol/spec.json`) und Skripte liegen außerhalb des Repos in ~/Developer/schnautz-kosmetik (`quellen.md`, `stil.md`, `symbol/zuordnung.md`).

Bilder aus ByteDance Seedream 5.5 über ElevenLabs (Creator-Plan), Stil C wie die Kosmetik-Bilder (src/assets/cosmetics/QUELLEN.md), 256 px mit echtem Alpha. Für das Repo per `dwebp` und `cwebp -resize 144 144 -q 82 -alpha_q 90` auf 144 px gebracht (größte Darstellung 44 px Schrift, bei dreifacher Pixeldichte 132 Gerätepixel). Zuordnung Emoji zu Bild in src/ui/symbols-map.ts.

| Datei               | ersetzt | wo                                                            | Quelle                                                                                           |
| ------------------- | ------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| troete.webp         | 📯      | Soundboard Tröte                                              | Seedream 5.5 über ElevenLabs, Generation JdHuthOHOLH9fppvLqAP                                    |
| wirbel.webp         | 🥁      | Soundboard Wirbel                                             | Seedream 5.5 über ElevenLabs, Generation vwSTwbE4Ze3mf990vIfE                                    |
| uuuh.webp           | 😮      | Soundboard Uuuh                                               | Seedream 5.5 über ElevenLabs, Generation NbhfIWmTsGkIKZwmcusd                                    |
| wahwah.webp         | 😢      | Soundboard Wah wah                                            | Seedream 5.5 über ElevenLabs, Generation Uyhc9FdWRFonb0iZEpTz                                    |
| grillen.webp        | 🦗      | Soundboard Grillen                                            | Seedream 5.5 über ElevenLabs, Generation iQp1N6BjCVGEuDuHXIGO                                    |
| knaller.webp        | 🎉      | Soundboard Tusch, Party-Platzhalter in der App                | Seedream 5.5 über ElevenLabs, Generation ABR1o0WZL4m9PNfjjI5Z                                    |
| kuhglocke.webp      | 🐮      | Soundboard Kuhglocke                                          | Seedream 5.5 über ElevenLabs, Generation L8TzPhz97l6XKlxoEFUP                                    |
| furzkissen.webp     | 💨      | Soundboard Furzkissen (Kennung klang.trommelwirbel)           | Seedream 5.5 über ElevenLabs, Generation gWMJ5X38MhSDXMx8ywCf                                    |
| trompete.webp       | 🎺      | Soundboard Trompete                                           | Seedream 5.5 über ElevenLabs, Generation C2hBukGEfiIhp0gExjZI                                    |
| buh.webp            | 👎      | Soundboard Buh                                                | Seedream 5.5 über ElevenLabs, Generation MyqOZGjzqL5uYrASvWow                                    |
| chor.webp           | 😇      | Soundboard Chor                                               | Seedream 5.5 über ElevenLabs, Generation gcVcMmSdfmWhcnWzGEDB                                    |
| gong.webp           | 🔔      | Soundboard Gong                                               | Seedream 5.5 über ElevenLabs, Generation qla4nCNI6YVhytDjTKsS                                    |
| revanche.webp       | ⚔️      | Revanche, Duell                                               | Seedream 5.5 über ElevenLabs, Generation tsZZ8THLLNsSfqpDGpIk                                    |
| schlaf.webp         | 💤      | Abwesend, KI spielt                                           | Seedream 5.5 über ElevenLabs, Generation 6hkmvh8HL54lr0j62EFa                                    |
| klopfen.webp        | ✊      | Geklopft bei Schnautz                                         | Seedream 5.5 über ElevenLabs, Generation p7In0xge5eTssw3QSSN3                                    |
| megafon.webp        | 📣      | Spick rufen, Mit Ansage                                       | Seedream 5.5 über ElevenLabs, Generation tiqcXsBdtqj0QlpZ7o0L                                    |
| knall.webp          | 💥      | Kamikaze bei Spicker                                          | Seedream 5.5 über ElevenLabs, Generation SPAuNonCQIpx00OLnHj8                                    |
| treffer.webp        | 🎯      | Richtig geschnappt                                            | Seedream 5.5 über ElevenLabs, Generation raqXgPAWDfWRdCWl3mXt                                    |
| schild.webp         | 🛡️      | Abwehren bei Durak                                            | Seedream 5.5 über ElevenLabs, Generation gvXJ5r9XEqtMZx3J5b6y                                    |
| gold.webp           | 🥇      | Platz eins in der Bestenliste                                 | Seedream 5.5 über ElevenLabs, Generation 7AMRnfG9uN7XxdvTdMtk                                    |
| fertig.webp         | ✅      | Fertig, raus                                                  | Seedream 5.5 über ElevenLabs, Generation 0FOr3SWyqyvh1XFa0nGa                                    |
| flagge.webp         | 🏁      | Ziel bei Pasch                                                | Seedream 5.5 über ElevenLabs, Generation zMTTeqeqocxm84GMktYn                                    |
| muede.webp          | 😴      | Schnellchat Schneller bitte                                   | Seedream 5.5 über ElevenLabs, Generation Pw942EYP4ewyIJYTJ1tV                                    |
| klatschen.webp      | 👏      | Soundboard Applaus                                            | Seedream 5.5 über ElevenLabs, Generation 31cDMojMugnYUWOo6ffq (Emote „klatschen“)                |
| grinsen.webp        | 😀      | Reiter Reaktionen im Emote-Menü                               | Seedream 5.5 über ElevenLabs, Generation UVSWf3f2yUQX7MrCrvSk                                    |
| laut.webp           | 🔊      | Reiter Klänge im Emote-Menü                                   | Seedream 5.5 über ElevenLabs, Generation 3UeC3YAU8AGWIvPSr8r3                                    |
| stumm.webp          | 🔇      | Reiter Klänge, wenn stumm                                     | Seedream 5.5 über ElevenLabs, Generation sZTE3dMbcAcYSyZYdrv6                                    |
| melden.webp         | 🙋      | Stimmen in der Lobby                                          | Seedream 5.5 über ElevenLabs, Generation qVIWjUYSHzUGlrxpdVIy                                    |
| schocken.webp       | 🥤      | Spielzeichen Schocken, Lederbecher                            | Eigene Zeichnung aus Code (schnautz-kosmetik, spielzeichen/lieferung.py)                         |
| romme.webp          | 🎴      | Spielzeichen Rommé, Joker in der Herz-Reihe                   | Eigene Zeichnung aus Code (schnautz-kosmetik, spielzeichen/lieferung.py)                         |
| maumau.webp         | 🐱      | Spielzeichen Mau-Mau, Katze über der letzten Karte            | Eigene Zeichnung aus Code (schnautz-kosmetik, lieferung/maumau)                                  |
| gier.webp           | 👾      | Spielzeichen Gierschlund, lila Einauge                        | Seedream 5.5 über ElevenLabs, Generation Yx2CTtndeCVk3VsKoh1a                                    |
| klingelstreich.webp | 🏃      | Spielzeichen Klingelstreich, Klingel C mit roter Nase         | Aus der gewählten Klingel zugeschnitten (schnautz-kosmetik, lieferung/klingelzeichen)            |
| deckelhut.webp      | 🎩      | Hut des Deckelkopfs bei Schocken                              | Eigene Zeichnung aus Code (schnautz-kosmetik, spielzeichen/deckelhut.py)                         |
| packesel.webp       | 🫏      | Packesel bei Rommé (src/ui/sign.ts)                           | Seedream 5.5 über ElevenLabs, Generation EbSmfGDVrWYPzLhekRDF                                    |
| bollen.webp         | 🟤      | Eselsbollen bei Rommé (src/ui/sign.ts)                        | Seedream 5.5 über ElevenLabs, Generation idpwdPyltRiASGGGtDjQ                                    |
| hamster.webp        | 🐹      | Hamster bei Mau-Mau (src/ui/sign.ts)                          | Seedream 5.5 über ElevenLabs, Generation 4aFeuB17Nv6ARwS4RuA9, die Karte per Code petrol gefärbt |
| fussmatte.webp      | 🚪      | Fußabtreter bei Klingelstreich (src/ui/sign.ts)               | Seedream 5.5 über ElevenLabs, Generation Ob1ozstMIfifFAmGfjCU                                    |
| raus.webp           | 🥾      | Spielzeichen Rausschmiss, dazu die Meldung zum Rauswurf       | Seedream 5.5 über ElevenLabs, Generation vVNroL272b0B3n69kDOk                                    |
| sofa.webp           | 🛋️      | Stubenhocker bei Rausschmiss (src/ui/sign.ts)                 | Seedream 5.5 über ElevenLabs, Generation 29T9dihSN4lpqtnqdKbb                                    |
| schwein.webp        | keins   | Karte „Schwein gehabt“ bei Gierschlund (src/ui/gier/table.ts) | Seedream 5.5 über ElevenLabs, Generation 3e5wijMOLKZubCSIF8CL                                    |

Offen vor dem Store-Start: Nutzungsbedingungen von ByteDance für Seedream nachsehen (wie bei den Kosmetik-Bildern).
