/* Updates für die Seite unter ⋯. Neueste Version zuerst, Texte für Spielerinnen und Spieler, nicht für Entwickler. */

export interface Release {
  v: string;
  /** ISO-Datum der Veröffentlichung */
  date: string;
  title: string;
  groups: { h: string; items: string[] }[];
}

export const CHANGELOG: readonly Release[] = [
  {
    v: '2.46.0',
    date: '2027-01-02',
    title: 'Mit Ansage',
    groups: [
      {
        h: 'Am Tisch',
        items: [
          'Klingelstreich endet nach 900 Karten und Rausschmiss nach 200 Runden. Das wird jetzt kurz vorher angesagt und im Ergebnis steht, warum Schluss war.',
          'Läuft in Gierschlund bei Feierabend oder Nachschlag deine Zeit ab, trifft es per Zufall jemand anderen und nie mehr dich selbst.',
          'Verbrennst du in Shithead mit einer 10 den Stapel, steht dabei, dass du noch mal dran bist.',
          'Um Coins liegt in Zieh Vier eine gezogene Karte sofort, wenn sie passt. Das wird dir jetzt auch gesagt.',
          'Der Knopf zum Rufen kommt in Zieh Vier und Mau-Mau erst, wenn du auch eine Karte legen kannst.',
          'Würfelt in Pasch jemand anderes, steht darunter jetzt klar, wie weit du selbst beim Bonus bist.',
          'In den Einstellungen von Pasch steht die Zeit pro Wurf jetzt als „etwa 30 s“. In der ersten Runde ist sie kürzer und beim Eintragen länger.',
          'Warst du weg und die KI hat für dich gespielt, erfährst du es, wenn du zurückkommst.',
          'In Zieh Vier könnt ihr euch jetzt erwischen: Wer vor der letzten Karte nicht ruft, zieht nur dann zwei Strafkarten, wenn es jemand merkt und auf „Erwischen!“ tippt. In den Einstellungen lässt es sich ausschalten.',
          '„Wild“ in Zieh Vier geht jetzt auch um Coins.',
          'Bube und Dame tragen auf den Karten jetzt B und D statt J und Q, auch im Verlauf und in den Regeln.',
          'In der Spielshow spielt ihr Rausschmiss jetzt mit zwei Figuren, damit es nicht so lange dauert. Außerhalb der Show bleibt es bei eurer Einstellung.',
          'Spielen in der Spielshow nur noch KIs, steht dort nur noch „Vorspulen“. Die Knopfreihe kann das Spiel nicht mehr aus Versehen abbrechen.',
        ],
      },
    ],
  },
  {
    v: '2.45.0',
    date: '2026-12-31',
    title: 'Die KI springt ein',
    groups: [
      {
        h: 'Zieh Vier',
        items: [
          'Neuer Schalter „Wild“: doppelt so viele Karten und dazu „Alles weg“. Sie nimmt alle deine Karten einer Farbe mit auf die Ablage. Er geht mit Freunden und an offenen Tischen, nur noch nicht um Coins.',
          'Gegen eine +4 hilft jetzt nur noch eine +4. Eine +2 in der gewünschten Farbe reicht nicht mehr.',
        ],
      },
      {
        h: 'Am Tisch',
        items: [
          'Ist jemand offline und die Zugzeit läuft, steht in der App jetzt, dass gleich die KI spielt. Bisher hieß es immer, dass das Spiel wartet. Das stimmt nur ohne Zugzeit.',
          'Will der Gastgeber dann nicht warten, macht die KI genau den Zug, den sie auch nach Ablauf der Zeit machen würde. Bisher war er in manchen Spielen schlechter. Der Knopf heißt jetzt „Nicht warten“.',
          'Warst du länger weg, heißt es nicht mehr, dass die KI nur einmal für dich gespielt hat.',
          'Fordert dich nach deinem Sieg jemand zur Revanche, heißt dein Knopf weiter „Neue Partie“. Hast du ihn schon getippt, bleibst du bereit und die Revanche gilt als angenommen.',
          'Spielt ihr als Spielshow, geht Schocken nur noch über eine Hälfte.',
          'Allein mit der KI an einem offenen Tisch um Coins? Dein Tisch bleibt jetzt offen und andere können sich dazusetzen. Diese Partie läuft ohne Einsatz und zählt für sie nicht, ab der nächsten geht es um Coins.',
          'Tippst du aus Versehen doppelt, ziehst du in Gierschlund trotzdem nur eine Karte.',
          'In Pasch und Schocken wirfst du erst wieder, wenn deine Würfel liegen. Ein zweiter Tipp würfelt den ersten Wurf nicht mehr ungesehen weg.',
          'In Shithead steht beim Ass jetzt genau, was darauf noch geht, statt „Ass oder höher“. Beim Tauschen siehst du, welche Karten an eurem Tisch stark sind.',
          'In der App siehst du in Schocken, was dein Wurf wert ist, solange du noch überlegst. Bekommst du Deckel, steht dabei, für welchen Wurf.',
          'Hast du in Zieh Vier eine schwarze Karte, sagt der Hinweis dir das und rät nicht nur zum Ziehen. Im Ergebnis steht, dass die Punkte noch auf der Hand waren. In Mau-Mau heißen sie dort jetzt Strafpunkte.',
        ],
      },
      {
        h: 'Behoben',
        items: [
          'Einstellungen, die um Coins nicht gehen, lassen sich dort nicht mehr antippen. In Zieh Vier sprangen die Runden still auf eine zurück.',
          'Endet eine Runde in Zieh Vier oder Mau-Mau, weil zu viele Züge gespielt sind, sagt der Tisch das jetzt rechtzeitig an. In der App zählt ein Hinweis bis zum Schluss mit. Im Ergebnis steht der Grund.',
          'Gewinnst du in Shithead, steht im Ergebnis kein Spruch mehr, der so klingt, als liefe die Partie noch.',
          'Gehst du nach dem Ende einer Partie, heißt es nicht mehr, dass die KI für dich weiterspielt. Sitzt außer dir nur die KI am Tisch, gehst du ohne Rückfrage.',
          'In Schnautz verdeckt bei 31 und Feuer kein Hinweis mehr die Karten.',
        ],
      },
    ],
  },
  {
    v: '2.44.0',
    date: '2026-12-30',
    title: 'Bekenne Farbe',
    groups: [
      {
        h: 'Neues Spiel',
        items: [
          'Zieh Vier ist da, mit 108 Karten in vier Farben. Leg eine Karte mit derselben Farbe, derselben Zahl oder demselben Zeichen. Wer zuerst alle los ist, gewinnt.',
          'Jemand legt dir eine Ziehkarte vor die Nase? Leg selbst eine drauf, dann zieht die nächste Person alles zusammen.',
          'Mit der vorletzten Karte musst du rufen. Wer es verschläft, zieht zwei Karten zur Strafe.',
          'Wer am Ende die meisten Punkte auf der Hand hat, ist das Schlusslicht. Unter Freunden gibt es Zusatzregeln, zum Beispiel tauscht ihr bei jeder Sieben die Hände.',
        ],
      },
      {
        h: 'Coins',
        items: [
          'Bricht jemand eine Partie um Coins für alle ab, bekommt jetzt jeder, der noch mitspielt, den vollen Einsatz zurück. Nur wer abbricht, verliert den eigenen. Zu zweit gewinnt wie bisher die andere Person.',
        ],
      },
      {
        h: 'Behoben',
        items: [
          'Gehst du zurück an deinen Tisch, brichst ab und versuchst es gleich noch mal, klappt das jetzt ohne Umweg.',
          'Mit Code oder Einladung kommst du jetzt auch an einen privaten Tisch, den du vorher in der Liste gefunden hattest.',
          'In Klingelstreich bleibt der Tisch ab der zweiten Partie nicht mehr stehen. Auch dreht sich jede Karte wieder erst um, bevor man sie sieht.',
          'In Rausschmiss liegt nach der zweiten Partie nur noch ihr Letzter auf dem Sofa, nicht auch der aus der ersten.',
        ],
      },
    ],
  },
  {
    v: '2.43.0',
    date: '2026-12-29',
    title: 'Erst mal heim',
    groups: [
      {
        h: 'Rausschmiss',
        items: [
          'Für die Plätze zählen jetzt zuerst die Figuren im Ziel und nur bei Gleichstand die gelaufenen Felder. Eine Figur daheim schlägt also zwei kurz davor.',
          'Rausschmiss hat jetzt eigene Klänge und eigene Musik. Beim Rauswurf hörst du den Tritt und beim Heimkommen den Plumps aufs Sofa.',
          'Für den Stubenhocker steht jetzt ein gemaltes Sofa bereit. Am Ende bekommt er sein eigenes kleines Lied, zum Trost oder zum Ärgern.',
        ],
      },
    ],
  },
  {
    v: '2.42.0',
    date: '2026-12-28',
    title: 'Platz da!',
    groups: [
      {
        h: 'Rausschmiss',
        items: [
          'Zu siebt und zu acht sind die Figuren etwas kleiner und liegen nicht mehr aufeinander. So siehst du besser, wen du rauswerfen kannst.',
        ],
      },
      {
        h: 'Ton',
        items: ['Wechselt ihr ganz schnell das Spiel, läuft trotzdem gleich die richtige Musik.'],
      },
    ],
  },
  {
    v: '2.41.0',
    date: '2026-12-28',
    title: 'Rausschmiss',
    groups: [
      {
        h: 'Neues Spiel',
        items: [
          'Rausschmiss ist da, das erste Brettspiel hier. Du würfelst, läufst mit deinen Figuren ums Brett und wirfst raus, wer dir im Weg steht. Wer zuerst alle Figuren im Ziel hat, gewinnt.',
          'Das Brett wächst mit. Von 2 bis 8 Leuten haben alle ihr eigenes Tor und ihr eigenes Ziel. Wer am wenigsten weit kommt, ist der Stubenhocker.',
          'Unter Freunden könnt ihr es euch schwerer machen. Dann überholt im Ziel niemand mehr, Rauswerfen ist Pflicht oder ohne eine Sechs kommt am Anfang keiner los.',
        ],
      },
      {
        h: 'Coins',
        items: [
          'Rausschmiss geht auch um Coins. Dann ist Rauswerfen immer Pflicht, Schonen gilt nicht.',
          'Bei Klingelstreich ist der Einsatz jetzt immer 100 Coins.',
        ],
      },
      {
        h: 'Namen',
        items: [
          'In Namen stehen nur noch Buchstaben, Ziffern, Leerzeichen und Bindestriche. Emojis und andere Zeichen fallen weg.',
        ],
      },
    ],
  },
  {
    v: '2.40.0',
    date: '2026-12-28',
    title: 'Ehre, wem Ehre gebührt',
    groups: [
      {
        h: 'Am Ende der Partie',
        items: [
          'Bei Gierschlund, Klingelstreich, Rommé und Mau-Mau steht jetzt groß da, wer gewonnen hat. Der letzte Platz behält seinen Titel und den Spott, nur kleiner.',
          'Bei Durak und Shithead bleibt der Verlierer die Hauptperson. Hast du gewonnen, steht das jetzt trotzdem da.',
          'Geht ihr bei Schnautz in derselben Runde unter, teilt ihr euch auch im Ergebnis den Platz.',
          'In der App wartet die KI bei Schocken und Gierschlund mit ihrem Spott, bis der Ausgang wirklich zu sehen ist. Das Ergebnis kommt dafür schneller.',
        ],
      },
      {
        h: 'Spielshow',
        items: ['Nimmt der Gastgeber ein Spiel vom Rad, ist deine Stimme dafür wieder frei.'],
      },
      {
        h: 'Ton',
        items: [
          'Bleibt die Musik in der App nach einem Anruf oder dem Stummschalter weg, versucht sie von selbst wieder anzulaufen. Schaltest du den Ton aus und wieder ein, fängt er ganz neu an.',
        ],
      },
      {
        h: 'Aufgeräumt',
        items: ['Die Sätze über deiner Hand sind kürzer, auch zu acht und mit langen Namen.'],
      },
    ],
  },
  {
    v: '2.39.0',
    date: '2026-12-28',
    title: 'Immer mit der Ruhe',
    groups: [
      {
        h: 'Spielshow',
        items: [
          'Nach dem Rad startet nichts von allein. Ihr seht das Spiel, lest die Regeln, stellt sie um und meldet euch bereit. Los geht es erst, wenn der Gastgeber startet.',
          'Abstimmen geht schon vor dem ersten Spiel.',
          'Der Gastgeber kann Spiele vom Rad nehmen, zwei müssen bleiben. Wie viele Spiele die Show hat, lässt sich auch mittendrin noch ändern.',
        ],
      },
      {
        h: 'Gierschlund',
        items: [
          'Bist du dran, ziehst du am Stück, Karte um Karte, bis du satt oder futsch bist. Erst dann kommt die nächste Person.',
          'Lieber reihum, jeder nur eine Karte? Dafür gibt es die Sonderregel „Reihum“.',
        ],
      },
      {
        h: 'Klingelstreich',
        items: [
          'Auf jeden Schlag kommt eine Antwort. Warst du zu langsam, steht da, wer wie viel schneller war. Hast du falsch geklingelt, steht da, was wirklich dalag.',
          'Die KI lässt dir an der Klingel eine faire Chance, auch wenn mehrere davon am Tisch sitzen.',
          'Ist gerade abgeräumt, kostet ein zu später Schlag auf den leeren Tisch keine Karten, auch wenn in dem Moment schon die nächste landet.',
        ],
      },
      {
        h: 'Aufgeräumt',
        items: [
          'Bei Spicker kommt das Ergebnis der Runde in der App erst, wenn du „Kamikaze“ und den Sprung von 100 auf 50 zu Ende lesen konntest.',
        ],
      },
    ],
  },
  {
    v: '2.38.0',
    date: '2026-12-27',
    title: 'Klingelstreich',
    groups: [
      {
        h: 'Neues Spiel',
        items: [
          'Klingelstreich ist da. Reihum dreht ihr Karten mit Pizzen, Paketen, Katzen und Stiefeln um. Liegen genau fünf Gleiche, haut ihr auf die Klingel. Wer am schnellsten ist, räumt alles ab, was offen liegt.',
          'Gemessen wird ab dem Moment, in dem die Karte bei dir zu sehen ist. Eine lahme Leitung kostet dich also nichts.',
          'Falsch geklingelt? Dann bekommen alle anderen eine Karte von dir. Wer am Ende die wenigsten hat, ist der Fußabtreter.',
        ],
      },
      {
        h: 'Coins',
        items: ['Klingelstreich geht auch um Coins, dann mit mindestens 10 Haufen.'],
      },
      {
        h: 'Kosmetik',
        items: [
          'Neu zum Werfen gibt es ein Wollknäuel. Es fliegt nicht, es rollt quer über den Tisch und zieht einen Faden hinter sich her.',
        ],
      },
    ],
  },
  {
    v: '2.37.0',
    date: '2026-12-27',
    title: 'Allein gegen die KI',
    groups: [
      {
        h: 'Spielshow',
        items: [
          'Die Party als Spielshow geht auch, wenn nur du am Tisch sitzt. Dann sammelt die KI Sterne wie ein Mensch, bekommt Bonussterne und schnappt dir im Finale vielleicht den Abend weg.',
          'Setzt sich ein zweiter Mensch dazu, spielt die KI außer Konkurrenz.',
        ],
      },
      {
        h: 'Coins',
        items: [
          'Gierschlund geht auch um Coins. Nur mit 100 Punkten als Ziel bleibt es beim Spaß, das wäre zu schnell vorbei.',
        ],
      },
      {
        h: 'Klänge',
        items: [
          'Gierschlund hat eigene Musik und eigene Klänge. Beim Aufdecken schmatzt es, mit jeder neuen Zahl ein Stück höher. Ab der dritten schlägt eine Trommel mit und bei „Futsch“ gibt es einen Rülpser.',
          'Mau-Mau hat auch eigene Musik und eigene Klänge. Bei der letzten Karte miaut es. Musst du einen ganzen Haufen ziehen, hörst du das auch.',
        ],
      },
    ],
  },
  {
    v: '2.36.0',
    date: '2026-12-27',
    title: 'Mau vergessen?',
    groups: [
      {
        h: 'Zwei neue Spiele',
        items: [
          'Mau-Mau ist da. Bis zu viert spielt ihr mit 32 Karten, ab fünf Leuten mit doppelt so vielen.',
          'Bei der Sieben zieht die nächste Person zwei Karten, außer sie legt selbst eine Sieben. Dann wandert die Strafe weiter und wächst. Die Acht lässt aussetzen, der Bube wünscht sich eine Farbe.',
          'Ruf „Mau“, bevor du nur noch eine Karte hast oder kurz danach. Wer es verpennt, zieht zwei. Wer am Ende die meisten Punkte hat, ist der Hamster.',
          'Dazu sieben Zusatzregeln und Partien über mehrere Runden.',
          'Gierschlund ist da, ein Kartenspiel für alle, die nicht aufhören können. Nimm Karte um Karte, jede neue Zahl bringt Punkte. Kommt eine doppelt, ist die ganze Runde futsch.',
          'Mit sieben verschiedenen Zahlen räumst du ab. Dazwischen stecken Sonderkarten, mit denen du andere nach Hause schickst oder ihnen Nachschlag gibst.',
          'Wer am wenigsten abbekommt, ist der Krümel.',
        ],
      },
      {
        h: 'Am Tisch',
        items: [
          'Die Bestenliste zeigt das Ergebnis einer Partie jetzt erst, wenn es auch am Tisch enthüllt ist.',
          'Habt ihr in der App „Nur ein Spiel“ gewählt, stimmt in der Lobby niemand mehr über das Spiel ab.',
          'Große Meldungen in der App haben mehr eigene Zeichen, zum Beispiel für den ersten Platz und für die Revanche.',
        ],
      },
    ],
  },
  {
    v: '2.35.0',
    date: '2026-12-27',
    title: 'Die große Show',
    groups: [
      {
        h: 'Party',
        items: [
          'Eure Party ist jetzt eine Spielshow mit 3, 5 oder 7 Spielen. Welches Spiel drankommt, entscheidet das Glücksrad. Jede Stimme macht das Feld größer.',
          'Nach jedem Spiel gibt es Sterne für die ersten drei Plätze. Ab zwei Menschen am Tisch geht die KI leer aus. Wer neu dazukommt, fängt bei den wenigsten Sternen am Tisch an.',
          'Im Finale kommen bis zu drei Extrasterne dazu, zum Beispiel für den Liebling des Abends oder den größten Pechvogel. Da ist auch von hinten noch alles drin.',
          'Einmal je Show darf der Gastgeber neu drehen. Spicker und Pasch laufen in der Show kürzer.',
          'Rad und Siegertreppe gibt es in der App. Wer an der Webseite sitzt, spielt mit und sammelt genauso Sterne.',
          'Wer lieber ohne Rad und Finale spielt, nimmt „Freie Wahl“. Dann ist alles wie bisher.',
        ],
      },
      {
        h: 'Neues Spiel',
        items: [
          'Rommé ist da, mit 110 Karten und sechs Jokern. Leg Reihen und Sätze, leg bei den anderen an und klau ihnen die Joker.',
          'Beim ersten Auslegen brauchst du 30 Punkte. Bis du eine Karte ablegst, kannst du alles aus deinem Zug zurücknehmen und umbauen.',
          'Spielt ihr mehrere Runden, bekommt der Verlierer jeder Runde einen Eselsbollen an den Platz. Gut sichtbar für alle.',
          'Wer am Ende die meisten Punkte auf der Hand hat, ist der Packesel. Dazu gibt es Zusatzregeln, bis zu fünf Runden und eine KI, die genauso ungern schleppt wie du.',
        ],
      },
      {
        h: 'Neu zum Werfen und Zeigen',
        items: [
          'Drei neue Wurfdinge, eine Bombe, ein Würfelbecher aus Leder und eine Eselsmütze, die sich gleich auf den Kopf setzt.',
          'Zwei neue Reaktionen mit brennenden Assen und einem Joker, dazu Narr und Närrin als Avatare.',
          'Würfel aus dem Weltall und der Kartenrücken „Spicker“ mit Lupe auf Karopapier.',
          'Aus dem Trommelwirbel ist ein Furzkissen geworden. Und Würfel aus Eis klingen jetzt auch danach.',
        ],
      },
      {
        h: 'Am Tisch',
        items: [
          'Durak hat eine neue Zusatzregel, das Schummeln. Leg etwas Unpassendes und hoff, dass es niemand merkt. Tippt jemand die faule Karte an, bist du ertappt. Um Coins geht das nie.',
          'Startest du mitten in einer Partie neu und fällt danach der Gastgeber aus, bleibt die Bilanz des Abends jetzt trotzdem da.',
          'Hatte jemand bei einer Partie um Coins kein Netz, zählt jetzt, was die anderen gesehen haben. Vorher kam dabei oft nur der Einsatz zurück, obwohl jemand gewonnen hatte.',
          'Löst der Gastgeber mitten in einer Partie um Coins den Tisch auf, verliert er seinen Einsatz und die anderen werden gewertet. Vor dem Geben bekommen alle ihren Einsatz zurück.',
          'Sind bei Durak oder Shithead nur noch KIs übrig, drehen sie sich nicht mehr endlos im Kreis.',
        ],
      },
    ],
  },
  {
    v: '2.34.0',
    date: '2026-12-26',
    title: 'Deckel drauf',
    groups: [
      {
        h: 'Neues Spiel',
        items: [
          'Schocken ist da, das Kölner Würfelspiel mit drei Würfeln, einem Becher und 13 Deckeln, die niemand haben will.',
          'Wer anfängt, gibt vor, wie oft alle werfen dürfen. Der letzte Wurf bleibt unter dem Becher, auch für dich.',
          'Dann gehen alle Becher reihum hoch. Der niedrigste Wurf bekommt so viele Deckel, wie der höchste wert ist. Bei Schock aus gibt es alle auf einmal.',
          'Zwei Hälften, dann das Finale. Zu siebt und zu acht reicht eine Hälfte. Wer am Ende verliert, ist der Deckelkopf.',
          'Dazu sechs Zusatzregeln, von der Jule bis zu den gedrehten Sechsen. Mit eigener Musik, eigenen Klängen und einer KI, die auch mal zu früh stehen lässt.',
        ],
      },
      {
        h: 'Einsatz',
        items: [
          'Um Coins gilt jetzt: erst zahlen, dann geben. Karten und Würfel gibt es, sobald alle Einsätze im Topf sind. Meist dauert das nur ein paar Sekunden.',
          'Ihr seht, wer schon gesetzt hat und auf wen der Tisch noch wartet.',
          'Bricht der Gastgeber ab, bevor etwas gegeben ist, bekommen alle ihren Einsatz zurück.',
        ],
      },
      {
        h: 'Am Tisch',
        items: ['Der Würfelbecher passt jetzt zu deinen Würfeln, bei Pasch und bei Schocken. Das sehen alle am Tisch.'],
      },
    ],
  },
  {
    v: '2.33.0',
    date: '2026-12-27',
    title: 'Eure Hausregeln',
    groups: [
      {
        h: 'Regeln',
        items: [
          '16 neue Hausregeln für alle fünf Spiele. Sie sind zuerst aus, ihr schaltet nur an, worüber ihr euch später streiten wollt.',
          'Bei Schnautz gibt es „Nur einer schwimmt“, „Unter 21 zahlt mit“ und „Ohne Schieben“. Für alle, denen es bisher zu nett zuging.',
          'Bei Shithead dreht eine 9 die Richtung. Und wer sich traut, spielt blind die oberste Karte vom Nachziehstapel.',
          'Durak geht mit 24, 36 oder 52 Karten. Auf Wunsch legen nur die Nachbarn nach und der erste Angriff hat höchstens 5 Karten. Dazu könnt ihr zum Weiterschieben einen Trumpf nur zeigen und den kleinsten Trumpf tauschen.',
          'Bei Spicker sind vier Runden statt Zielpunkten drin. Blind tauschen geht auch zwischen zwei anderen. Wer falsch ruft, startet mit fünf Karten in die nächste Runde.',
          'Bei Pasch könnt ihr übrige Würfe aufsparen. 5 Punkte extra gibt es, wenn Full House, Straße, Viererpasch oder Pasch gleich im ersten Wurf sitzt. Oder ihr dreht alles um, dann gewinnen die wenigsten Punkte.',
        ],
      },
      {
        h: 'Am Tisch',
        items: [
          'An offenen Tischen sitzen jetzt höchstens 6 Leute. Mit Freunden bleibt es bei 8.',
          'Freu dich ruhig mit dem Handy in der Hand: In Pasch wirft Schütteln erst wieder, wenn du nach dem Wurf einen Würfel gehalten oder freigegeben hast. Ein Tipp auf den Becher wirft wie immer. Und liegt ein Pasch, der zählt, bleibt er liegen.',
        ],
      },
    ],
  },
  {
    v: '2.32.0',
    date: '2026-12-25',
    title: 'Gesagt, getan',
    groups: [
      {
        h: 'Regeln',
        items: [
          'An elf Stellen machte das Spiel etwas anderes, als in den Regeln stand. Jetzt halten sich beide dran.',
          'Setzt du dich in Shithead oder Durak auf den Platz einer KI, die schon fertig ist, gibt es dafür keine Krone mehr. Hinsetzen ist keine Leistung.',
          'Habt ihr in Schnautz beim Austeilen zu zweit 31 oder Feuer, zählt es für beide.',
          'Wer in Spicker gerufen hat und geschützt ist, schnappt auch selbst nicht mehr. Fair ist fair.',
          'Mit „Joker-Pflicht“ kannst du in Pasch nur noch ansagen, was du auch eintragen darfst.',
          'Das Revanche-Duell gewinnt in jedem Spiel, wer den besseren Platz holt.',
        ],
      },
      {
        h: 'Am Tisch',
        items: [
          'Neue Einstellung für Shithead und Spicker: 5 Sekunden zum Reinwerfen und zum Schnappen. Gut mit VoiceOver oder wenn ihr noch eine Hand am Snack habt.',
          'Der Knopf „Zur Lobby“ heißt jetzt „Anderes Spiel“. Genau das passiert da nämlich.',
          'Nach einer Runde Spicker steht oben, wer gerufen hat. Plätze gibt es erst, wenn die Partie vorbei ist.',
          'Der Kartenrücken ohne eigenes Design ist heller und hat ein kräftiges Rautenmuster. Er geht auf dem Tisch nicht mehr unter. Gewählte Designs bleiben, wie sie sind.',
          'Mit „Ruhig“ zeigt in Schnautz ein Ring, welche Karte gerade getauscht wurde.',
          'In Legacy kannst du in Spicker jetzt auch lesen, dass jemand daneben lag. Vorher stand es weiß auf fast weiß da.',
          'VoiceOver sagt an, wenn sich in Spicker jemand an deinen Karten vergreift.',
          'Am Ergebnisblatt wirfst du jetzt auch mit Tastatur und VoiceOver. Mit vergrößerter Anzeige passen dort alle Reaktionen ins Bild.',
        ],
      },
      {
        h: 'Tische um Coins',
        items: [
          'Bricht eine Partie Spicker ab, zählen die Punkte der ganzen Partie und nicht nur die Karten der letzten Runde.',
        ],
      },
    ],
  },
  {
    v: '2.31.0',
    date: '2026-12-25',
    title: 'Nachgelesen',
    groups: [
      {
        h: 'Regeln',
        items: [
          'Die Regeln sind Satz für Satz mit dem Spiel verglichen. An ein paar Stellen stand Unsinn, jetzt streitet ihr euch wieder nur untereinander.',
        ],
      },
      {
        h: 'Am Tisch',
        items: [
          'Spicker sagt jetzt dazu, welche Karte jemand anschaut oder tauscht. Merken musst du sie dir trotzdem selbst.',
          'Schnappt dir in Spicker jemand die letzte Karte weg, während du eine von der Ablage hältst, hängt der Tisch nicht mehr. Du legst sie einfach zurück.',
          'Kurz rausgehen und wiederkommen dreht die Uhr nicht mehr zurück. Netter Versuch.',
          'Auf kleinen iPhones und mit vergrößerter Anzeige passt der Tisch jetzt ganz auf den Bildschirm.',
          'Eine neue KI sagt in der Lobby wieder Hallo. Zwei Wochen lang war sie dafür zu fein.',
          'Triffst du bei vollem Tisch jemanden mit einem Wurf, wackelt die Kachel dort, wo sie steht. Vorher hüpfte sie an den Rand.',
          'Mit „Ruhig“ ist es jetzt wirklich ruhig, auch glänzende Kartenrücken halten still.',
          'VoiceOver sagt an, wenn die KI für dich gepasst hat und wenn du plötzlich Gastgeber bist.',
        ],
      },
      {
        h: 'Tische um Coins',
        items: [
          'Beginnt die Partie, während du noch überlegst, ob du gehst, fragen wir noch einmal nach. Dein Einsatz verschwindet nicht mehr ohne Warnung.',
          'Werden bei Durak zwei gleichzeitig fertig, zählt für beide derselbe Platz, auch wenn der Tisch danach abbricht.',
        ],
      },
      {
        h: 'Aufmachen und Beitreten',
        items: [
          'Kein Netz beim Aufmachen? Nach ein paar Sekunden sagt dir die Warteseite, woran es liegt.',
          'Hat der Tisch noch eine ältere Version, sagt dir die App das jetzt, statt aufs Netz zu schimpfen.',
        ],
      },
      {
        h: 'Namen und Daten',
        items: [
          'Der Filter für Schimpfwörter kennt mehr Wörter und mehr Tricks. Dafür dürfen Nazım und ein tschechisches „snažit“ jetzt durch.',
          'Spielt ihr ohne Coins, erfährt am Tisch niemand mehr die Kennung deines Kontos, auch nicht am Ende der Partie.',
        ],
      },
    ],
  },
  {
    v: '2.30.0',
    date: '2026-12-25',
    title: 'Mit offenen Karten',
    groups: [
      {
        h: 'Tische um Coins',
        items: [
          'Der Server prüft jetzt, welches Konto an welchem Platz sitzt. Mit fremden Coins protzen geht nicht mehr.',
          'Kommt ein Einsatz nicht an, übernimmt die KI den Platz und alle anderen spielen in Ruhe weiter.',
          'Hakt es beim Server, wartet der Tisch und sagt euch das. Rausgeworfen wird dafür niemand mehr.',
        ],
      },
      {
        h: 'Am Tisch',
        items: [
          'Aus der Lobby in die Partie sagt euch die App bei Durak und Spicker jetzt auch groß an, wer anfängt und was Trumpf ist.',
          'Bei Shithead liegen 4er und Bombe in der App jetzt in der Mitte und „Ausspielen“ bleibt rechts, auch für nervöse Daumen.',
        ],
      },
      {
        h: 'Speicher',
        items: [
          'Am Tisch räumt jetzt auch die Musik aus der Lobby ihren Platz. Zurück in der Lobby spielt sie weiter, wo sie war.',
        ],
      },
      {
        h: 'Englisch',
        items: ['Wer auf Englisch spielt, liest jetzt auch die Updates und „Melden oder blockieren“ auf Englisch.'],
      },
    ],
  },
  {
    v: '2.29.7',
    date: '2026-12-24',
    title: 'Aufgeräumt',
    groups: [
      {
        h: 'Am Tisch',
        items: [
          'Lange Partien brauchen jetzt deutlich weniger Speicher, vor allem bei Pasch. Die Würfel haben bisher nie hinter sich aufgeräumt.',
        ],
      },
      {
        h: 'Shithead',
        items: [
          'Am Ende der Partie blendet der Haufen am Platz jetzt weich aus. Bisher war er auf einen Schlag weg, so schnell räumt sonst niemand auf.',
        ],
      },
    ],
  },
  {
    v: '2.29.6',
    date: '2026-12-24',
    title: 'Schwarz auf Weiß',
    groups: [
      {
        h: 'Datenschutz',
        items: [
          'Die Datenschutzseite sagt jetzt genauer, was wir zu Partien um Coins speichern und wie lange ein offener Tisch gespeichert bleibt.',
        ],
      },
    ],
  },
  {
    v: '2.29.5',
    date: '2026-12-24',
    title: 'Ohne Kleingedrucktes',
    groups: [
      {
        h: 'Tische um Coins',
        items: [
          'Willst du mitten in der Partie gehen, steht jetzt dabei, was dich das kostet. Danach kann keiner mehr sagen, er hätte es nicht gewusst.',
          'Hast du allein am Tisch dein „Bereit“ zurückgenommen, reicht zum Starten danach wieder ein einziger Tipp.',
        ],
      },
    ],
  },
  {
    v: '2.29.4',
    date: '2026-12-24',
    title: 'Allein unter KIs',
    groups: [
      {
        h: 'Tische um Coins',
        items: [
          'Sitzt du allein mit KIs an einem Tisch um Coins, geht es wieder los. Gesetzt wird erst, wenn noch jemand mitspielt.',
        ],
      },
    ],
  },
  {
    v: '2.29.2',
    date: '2026-12-24',
    title: 'Bitte recht freundlich',
    groups: [
      {
        h: 'Am Tisch',
        items: [
          '„Melden oder blockieren“ steht jetzt an jedem Tisch im Menü, auch in der privaten Runde. Blockiert der Gastgeber in der Lobby jemanden, ist die Person sofort draußen.',
          'Bist du am Zug, verdeckt ein Spruch nie mehr den Stapel. Ist kein Platz, bleibt er weg.',
        ],
      },
    ],
  },
  {
    v: '2.28.1',
    date: '2026-12-23',
    title: 'Erst fertig spielen',
    groups: [
      {
        h: 'Neue Versionen',
        items: [
          'Kommt mitten in der Partie eine neue Version, spielst du als Gast erst zu Ende. Neu geladen wird danach.',
          'Hat der Tisch noch eine ältere Version als du, steht jetzt dabei, wann du wieder hineinkommst.',
        ],
      },
    ],
  },
  {
    v: '2.28.0',
    date: '2026-12-23',
    title: 'Wieder da',
    groups: [
      {
        h: 'Zurück an den Tisch',
        items: [
          'Hat dein Handy die App beendet, führt sie dich zurück an deinen Tisch, als Gastgeber und als Gast. Bist du schnell genug, geht die Partie genau dort weiter.',
          'War der Gastgeber lange weg und jemand hat übernommen, kommt er als Gast auf seinen alten Platz zurück.',
          'Endet eine Partie, während du kurz weg bist, zählt ihr Ergebnis für dich trotzdem, sobald du wieder da bist.',
        ],
      },
      {
        h: 'Kleinigkeiten',
        items: [
          'Gesperrte Wörter kommen auch während der Partie nicht mehr durch den Chat. Ein gesperrter Name bleibt jetzt auch an privaten Tischen draußen.',
          'Ist die Verbindung weg, sagt dir die App, dass dein Tipp nicht ankam.',
          'Ist in der App der Ton aus, läuft deine eigene Musik einfach weiter.',
          'Lange Namen und Texte werden nicht mehr mitten in einem Emoji abgeschnitten.',
        ],
      },
    ],
  },
  {
    v: '2.27.0',
    date: '2026-12-23',
    title: 'Nichts verraten',
    groups: [
      {
        h: 'Partieende',
        items: [
          'Wer bei Durak oder Shithead erst mit dem letzten Zug fertig wird, bekommt Platz und Krone mit der Enthüllung. Vorher stand der Verlierer schon fest, während die letzten Karten noch in Zeitlupe flogen.',
          'Bei Shithead verrät die Kachel des alten Shitheads nicht mehr zu früh, ob der Titel weiterwandert.',
          'Im Design Legacy rahmt das Ergebnisblatt deine eigene Zeile jetzt ganz ein.',
          'Ein Doppeltipp auf „Neue Partie“ oder „Revanche“ zählt nur einmal. Vorher konnte der zweite Tipp „Nicht warten“ oder „Zur Lobby“ treffen.',
        ],
      },
      {
        h: 'Kleinigkeiten',
        items: [
          'Lange Sprechblasen lassen Punkte, Leben und Kartenzahlen frei. Passt eine Blase nicht unter die Kachel, liegt sie darauf und trägt oben den Namen.',
          'Kommt ein roter Hinweis dazu, macht ein Spruch ihm Platz oder wartet kurz, statt halb darunter zu stehen.',
          'Die Bito-Meldung bei Durak zeigt auf kleinen Handys auch mit langen Namen den ganzen Satz.',
          'In der App erscheint kein Hinweis auf eine neue Version mehr, wenn es nichts zu laden gibt.',
          'Wer in der App einen neuen Tisch aufmacht, ändert damit nicht mehr aus Versehen den alten.',
          'Viele englische Texte am Tisch lesen sich flüssiger, einige Regeln sind genauer erklärt.',
        ],
      },
    ],
  },
  {
    v: '2.26.6',
    date: '2026-12-15',
    title: 'Farbe bekennen',
    groups: [
      {
        h: 'Kosmetik',
        items: [
          'Kurzsprüche aus der App zeigen am Tisch die Farbe ihrer Seltenheit, in der Sprechblase und im Verlauf.',
          'Neue Bilder für die Avatare Thron und Royal. Das Feuerwerk hat eine neue Bewegung und einen Klang, der bei jedem Ploppen knallt.',
          'Die Eiswürfel frieren kürzer und dezenter ein. Nur der erste Wurf im Zug zeigt den ganzen Frost, danach glitzert es nur noch kurz.',
          'Vinyl und Vinyl dunkel sind jetzt ein Deck, das sein Papier von selbst dimmt, wenn das Design dunkel ist.',
        ],
      },
      {
        h: 'Kleinigkeiten',
        items: [
          'Reden mehrere gleichzeitig, weicht eine Sprechblase nur noch zur Seite aus oder erscheint kurz danach an ihrem Platz, statt auf die Tischmitte zu rutschen. Blasen bleiben immer auf der Spielfläche.',
          'Im Ergebnisblatt am Handy bleiben lange Namen ganz lesbar, auch wenn Zeichen und Bilanz in derselben Zeile stehen.',
        ],
      },
    ],
  },
  {
    v: '2.26.4',
    date: '2026-12-15',
    title: 'Feinschliff',
    groups: [
      {
        h: 'Kleinigkeiten',
        items: [
          'Am Handy stehen die Reaktionen im Menü mittig, auch wenn es nur wenige sind.',
          'Im Ergebnisblatt am Handy stehen zehn Reaktionen jetzt in zwei Reihen mit größeren Knöpfen statt eng in einer.',
          'Bei Spicker verdecken im Ergebnisblatt die Karten des Rufers seine Punktezeile nicht mehr, sie bricht daneben sauber um.',
          'Auf großen Bildschirmen ist der Verlauf jetzt auch mit der Tastatur erreichbar und lässt sich mit den Pfeiltasten scrollen.',
        ],
      },
    ],
  },
  {
    v: '2.26.3',
    date: '2026-12-15',
    title: 'Wieder bunt',
    groups: [
      {
        h: 'Kosmetik',
        items: [
          'Kronen, Haufen, Narrenkappe, Pokal und Handschlag stehen wieder bunt am Tisch, als Bild statt in Tinte. Alle anderen Zeichen sind wieder die Emojis von vorher.',
          'In der App gibt es neue Wurfdinge (Melone, Sternschnuppe, Kürbis), den Klang Gong und die Reaktion 🫢. Ihre Landungen sieht man auch auf der Webseite. Die Avatare haben frische Farben.',
          'Wer in der App mehr Reaktionen, Würfe oder Klänge ausgerüstet hat, findet jetzt bis zu 12 Reaktionen und je 8 Würfe und Klänge in allen Menüs, ordentlich in zwei Reihen.',
        ],
      },
      {
        h: 'Kleinigkeiten',
        items: [
          'Das Ergebnisblatt passt zu acht auch mit langen Namen am Handy ohne Scrollen. Namen hinter dem Premium-Siegel werden nicht mehr gekürzt und bei Schnautz liegt der Chat-Knopf nicht mehr auf der eigenen Pille.',
          'Im Ergebnisblatt am kleinen Handy passen die sechs Klänge jetzt ganz hinein.',
          'Bei Spicker verdeckt das Schild „offen“ an kleinen Karten nicht mehr den Wert in der Ecke.',
          'Bei Pasch wirft langes Schütteln nur noch einmal und wer kurz nach der Landung wieder schüttelt, würfelt zuverlässig neu. Würfel fallen deutlich seltener vom Tisch.',
        ],
      },
      {
        h: 'App',
        items: [
          'In der App zeigen Leute von der Webseite und KIs am Tisch die Standardkarten statt deiner ausgerüsteten Karten.',
        ],
      },
    ],
  },
  {
    v: '2.26.2',
    date: '2026-12-14',
    title: 'In Tinte',
    groups: [
      {
        h: 'Kosmetik',
        items: [
          'Kronen, Haufen, Mützen und die anderen Zustandszeichen sind jetzt einfarbige Zeichen in Tinte und passen zu jedem Design.',
        ],
      },
      {
        h: 'Kleinigkeiten',
        items: [
          'Bei Pasch stehen die Sprüche der KI im Verlauf gleich in deiner Sprache, auch wenn der Gastgeber eine andere nutzt.',
          'In der Tauschrunde mit Zeitlimit rückt die Uhr auf kleinen Handys nicht mehr an die Kartenzahl der anderen.',
          'Im Legacy-Design ist die kleine Zeile unter den Namen im Ergebnisblatt jetzt gut lesbar.',
        ],
      },
    ],
  },
  {
    v: '2.26.1',
    date: '2026-12-14',
    title: 'Neue Gesichter',
    groups: [
      {
        h: 'Kosmetik',
        items: [
          'Neu bei den Avataren sind der Thron, sechs Figuren und ein legendärer Löwe.',
          'Dazu kommen fünf Reaktionen, nämlich 😱, 👻, 🍿, 😈 und 🐐.',
          'Seltene Reaktionen und Würfel bleiben ruhig, ohne Wackeln und ohne Glanz.',
          'In der Bestenliste stehen Platz-Abzeichen statt Medaillen, die Krone ist in Tinte gezeichnet.',
        ],
      },
      {
        h: 'App',
        items: [
          'In der App sind 15 Teile jetzt gewöhnlich statt frei, zum Werfen liegt anfangs nur die Tomate bereit.',
        ],
      },
    ],
  },
  {
    v: '2.26.0',
    date: '2026-12-14',
    title: 'Jetzt auch auf Englisch',
    groups: [
      {
        h: 'Englisch',
        items: [
          'Der Tisch spricht jetzt auch Englisch, in der App mit englischer Sprache.',
          'Kurzsprüche und Sprüche der KI sieht jeder in seiner eigenen Sprache, auch wenn am Tisch Deutsch und Englisch gemischt sind.',
        ],
      },
      {
        h: 'Kosmetik',
        items: [
          'Neue Avatare aus der App: 20 schlichte Figuren für alle, dazu Emoji-Figuren mit Seltenheit.',
          'Die KI hat jetzt ein eigenes Gesicht, einen kleinen Roboter an ihrem Platz und in der Lobby.',
          'Was du in der App nicht mitnimmst, fehlt auch am Tisch. Ist ein Reiter leer, sagt dir ein kurzer Hinweis, wo du etwas auswählst.',
          'Das Legacy-Design gibt es in der App, sobald du es ausgerüstet hast.',
          'VoiceOver nennt die Premium-Krone neben dem Namen.',
        ],
      },
      {
        h: 'App',
        items: ['In der App steht in der Liste offener Tische die Figur des Gastgebers.'],
      },
      {
        h: 'Klänge',
        items: [
          'Anklopfen und Verbrennen klingen neu.',
          'Die App kann die Musik am Tisch kurz leiser machen oder anhalten, etwa während einer Ansage.',
        ],
      },
      {
        h: 'Kleinigkeiten',
        items: [
          'Im Legacy-Design ist das Schild „offen“ an Spicker-Karten wieder ganz lesbar.',
          'In der Tauschrunde am Handy übernimmt das Karussell, wenn die Kacheln der Gegner zu eng würden.',
        ],
      },
    ],
  },
  {
    v: '2.25.0',
    date: '2026-12-14',
    title: 'Zurück auf privat',
    groups: [
      {
        h: 'Offene Tische',
        items: [
          'Ein offener Tisch wird wieder privat, sobald niemand Fremdes mehr dort sitzt.',
          'Fremd ist nur, wer aus der Liste offener Tische dazukommt. Wer mit Code oder Einladung kommt, gehört zu euch, auch nach einem kurzen Verbindungsabbruch.',
        ],
      },
      {
        h: 'Kosmetik',
        items: ['Wer Premium hat, trägt am Tisch und im Ergebnis eine kleine Krone neben dem Namen.'],
      },
      {
        h: 'App',
        items: ['Beim Beitreten zeigt die App ihren eigenen Wartebildschirm, hell oder dunkel.'],
      },
    ],
  },
  {
    v: '2.24.0',
    date: '2026-12-14',
    title: 'Jedem sein Deck',
    groups: [
      {
        h: 'Kosmetik',
        items: [
          'Alle spielen mit ihrem eigenen Kartendeck. Die Karten eines Gegners zeigen seine Vorderseiten und seine Rückseite, auch im Flug.',
          'Würfe, Reaktionen, Klänge und Avatare sehen alle am Tisch so, wie sie geschickt wurden.',
          'Mit Premium teilt der Gastgeber sein Tischdesign mit allen am Tisch.',
          'Wurfdinge und Reaktionen haben keinen weißen Rand mehr.',
          'In der App läuft auf Wunsch dein Lieblingsstück in jedem Spiel.',
        ],
      },
      {
        h: 'Offene Tische',
        items: [
          'Die Zugzeit gibt es in drei Stufen, Sonderregeln höchstens drei und nur mit Premium.',
          'Sobald jemand Fremdes beigetreten ist, bleibt der Tisch offen. Solange er offen ist, bleibt auch das Spiel.',
          'In der App kommen die Kurzsprüche aus deiner Sammlung.',
        ],
      },
      {
        h: 'Pasch',
        items: ['Für jeden Wurf gibt es 30 Sekunden, in der ersten Runde 20.'],
      },
    ],
  },
  {
    v: '2.23.0',
    date: '2026-12-11',
    title: 'Volltreffer',
    groups: [
      {
        h: 'Werfen',
        items: [
          'Wurfdinge sind jetzt Bilder und landen richtig. Kleckse klatschen platt und zerlaufen, Krone und Pokal setzen sich auf, das Herz zerplatzt, der Hase hüpft weiter, das Gummihuhn prallt ab und Konfetti regnet.',
          'Jedes Wurfding hat seinen eigenen Klang.',
        ],
      },
      {
        h: 'Kosmetik',
        items: [
          'Reaktionen sind Bilder, Explodieren und Einhorn bewegen sich.',
          'Wer aus der App kommt, zeigt seinen Avatar am Tisch und in der Lobby.',
          'Klänge, Meldungen und Menüs zeigen Symbole statt Emojis.',
        ],
      },
      {
        h: 'Am Tisch',
        items: [
          'Bei Durak passen die Schilder über den Gegnern auf kleinen Handys wieder in ihre Kachel.',
          'Nach „Zur Lobby“ kommt kein Spruch und kein Wurf der alten Partie mehr nach.',
        ],
      },
    ],
  },
  {
    v: '2.22.1',
    date: '2026-12-10',
    title: 'Feinschliff',
    groups: [
      {
        h: 'Am Tisch',
        items: [
          'Das Konfetti bei Krönung, Pasch und Durak trägt die Farben deines Designs. Spicker-Krone und Shithead-Haufen bleiben, wie sie sind.',
          'Liegen bei Durak fünf oder sechs Angriffe im Feld, werden die Karten auf kleinen Handys etwas kleiner, damit oben nichts abgeschnitten wird.',
          'VoiceOver liest Würfe auch bei Namen mit Sonderzeichen richtig vor.',
        ],
      },
      {
        h: 'Schneller',
        items: ['Die Seite startet wieder ein Stück schneller, die Sprüche laden erst, wenn Zeit dafür ist.'],
      },
    ],
  },
  {
    v: '2.22.0',
    date: '2026-12-10',
    title: 'Neuer Anstrich',
    groups: [
      {
        h: 'Kosmetik',
        items: [
          'In der App gibt es sieben neue Tischdesigns, von Neon über Kreide und Strand bis Gold, dazu zehn neue Kartenrücken. Sie gelten für deinen eigenen Bildschirm.',
          'VoiceOver sagt jetzt an, wenn jemand eine Kosmetik-Reaktion schickt oder etwas wirft, samt Namen des Emotes.',
        ],
      },
    ],
  },
  {
    v: '2.21.1',
    date: '2026-12-10',
    title: 'Kein Hinschmeißen',
    groups: [
      {
        h: 'Einsatz',
        items: [
          'Bricht der Gastgeber eine Partie mit Einsatz ab, kostet ihn das seinen Einsatz. Er landet ganz hinten, alle anderen werden nach dem Stand der Partie gewertet. Vorher fragt der Tisch noch einmal nach.',
          'Verschwindet der Gastgeber mitten in so einer Partie, gilt das genauso.',
        ],
      },
      {
        h: 'Schneller',
        items: [
          'Die Seite startet etwas schneller, der Spicker-Tisch lädt erst, wenn ihr ihn braucht.',
          'Beim Neuladen mitten in der Partie steht kurz „Dein Tisch wird wieder aufgebaut…“ statt der Startseite.',
        ],
      },
    ],
  },
  {
    v: '2.21.0',
    date: '2026-12-10',
    title: 'Erst anklopfen',
    groups: [
      {
        h: 'Sicherheit',
        items: [
          'Wer mitten in einer laufenden Partie per Code an euren Tisch will, klopft jetzt an. Der Gastgeber lässt ihn rein oder draußen, nach 30 Sekunden ohne Antwort ist die Tür wieder zu.',
          'Doppelgänger mit ähnlich aussehenden Buchstaben bekommen eine Zahl hinter den Namen.',
          'Die Seite lädt nur noch ihre eigenen Skripte. Der Eintrag offener Tische lässt sich nicht mehr fälschen.',
        ],
      },
    ],
  },
  {
    v: '2.20.2',
    date: '2026-12-10',
    title: 'Glitzer am Tisch',
    groups: [
      {
        h: 'Kosmetik',
        items: [
          'Wer in der App Kosmetik mit Premium trägt, zeigt sie jetzt allen am Tisch, auch hier auf der Webseite. Würfel aus Holz, Glas, Marmor oder Eis, Gummihuhn und Torte zum Werfen, ein Feuerwerk und neue Klänge.',
          'Seltene Würfel blitzen nach dem Wurf kurz auf, beim Eis-Würfel friert das ganze Feld ein.',
          'Der Klang Wah wah hat jetzt ein trauriges Gesicht, die Trompete ihre eigene Trompete.',
        ],
      },
    ],
  },
  {
    v: '2.20.0',
    date: '2026-12-10',
    title: 'Sicher am Tisch',
    groups: [
      {
        h: 'Sicherheit',
        items: [
          'Jeder Platz am Tisch prüft jetzt alles, was vom Gastgeber kommt. Ein veränderter Gastgeber kann nichts mehr in deinen Tisch schmuggeln.',
          'Namen mit spitzen Klammern sehen jetzt bei allen gleich aus.',
          'Die Verbindung über unseren Vermittler ist besser gegen Missbrauch geschützt.',
        ],
      },
    ],
  },
  {
    v: '2.19.0',
    date: '2026-12-10',
    title: 'Ruhe an jedem Tisch',
    groups: [
      {
        h: 'Blockieren',
        items: [
          'Wen du blockierst, der bleibt jetzt an jedem Tisch stumm, auch an privaten. Chat, Reaktionen und Würfe dieser Person siehst du nicht mehr.',
          'Deine Blockierliste merkt sich den Namen dazu, damit du später weißt, wer es war.',
        ],
      },
    ],
  },
  {
    v: '2.18.1',
    date: '2026-12-09',
    title: 'Alle bleiben sitzen',
    groups: [
      {
        h: 'Korrekturen',
        items: [
          'Übernimmt jemand den Tisch und startet gleich eine Partie, bleiben alle auf ihren Plätzen. Bisher konnte dabei jemand kurz vom Tisch fliegen.',
          'Kommt der Gastgeber nach einem Absturz nicht zurück, behalten alle, die gerade am Tisch saßen, ihren Platz, bis sie wieder verbunden sind.',
        ],
      },
    ],
  },
  {
    v: '2.18.0',
    date: '2026-12-09',
    title: 'Der Tisch bleibt',
    groups: [
      {
        h: 'Gastgeber wechselt',
        items: [
          'Geht der Gastgeber, übernimmt die Person, die am längsten am Tisch sitzt. Für alle anderen geht es einfach weiter. Das gilt beim Verlassen, beim Auflösen und an offenen Tischen. Aufgelöst wird nur, wenn sonst kein Mensch mehr da ist.',
          'Die Rückfrage beim Verlassen nennt, wer den Tisch übernimmt.',
          'Als Gastgeber kannst du den Tisch auch von Hand weitergeben. Tipp auf einen Menschen am Tisch und wähl „Gastgeber weitergeben“, eine laufende Partie geht ohne Pause weiter.',
          'Ist der Gastgeber plötzlich weg und kommt nicht zurück, übernimmt nach einer Weile der Nächste. Die laufende Partie geht dann zurück in die Lobby, Plätze, Einstellungen und Bilanz bleiben und eine neue Partie ist nur einen Tipp entfernt.',
        ],
      },
      {
        h: 'Lobby zum Mitmachen',
        items: [
          'In der Lobby kannst du schon chatten. An offenen Tischen gehen wie am Tisch nur Kurzsprüche.',
          'Gäste stimmen per Tipp auf eine Spielkarte ab, was als Nächstes gespielt wird. Welches Spiel es wird, entscheidet weiter der Gastgeber.',
          'Reaktionen und Würfe gehen jetzt auch in der Lobby. Tipp auf einen Platz.',
          'Lange Namen stehen in der Lobby ganz da, auch mit acht Plätzen. Chatblasen zeigen, wer gerade redet.',
        ],
      },
      {
        h: 'Spiele',
        items: [
          'Cabo heißt jetzt Spicker und ruft „Spick!“. Regeln, Punkte und deine Bilanz bleiben, wie sie sind.',
          'Schüttelst du bei Pasch dein Handy, wackelt der Becher sichtbar und klappert. Die Frage nach den Bewegungsdaten kommt schon beim ersten Tipp in der Lobby.',
          'In den Regeln springt ein Tipp auf eine Sonderregel direkt zu dem Abschnitt, der sie erklärt.',
          'Wechselt bei Durak der Verteidiger, gleiten die Plätze sauber weiter und keiner springt mehr über seinen Nachbarn.',
        ],
      },
    ],
  },
  {
    v: '2.17.0',
    date: '2026-12-09',
    title: 'Pasch und ein Tisch für alles',
    groups: [
      {
        h: 'Neues Spiel Pasch',
        items: [
          'Pasch ist das erste Würfelspiel, für 2 bis 8 Leute. Fünf Würfel, drei Würfe und 13 Felder im Block, wie beim bekannten Würfelklassiker.',
          'Gewürfelt wird wie am echten Tisch. Halt den Becher und es klappert, wisch zur Mitte oder schüttel dein Handy, dann fliegen die Würfel über den Tisch und bleiben verstreut liegen. Tippen geht auch.',
          'Würfel ziehst du mit dem Finger in die Bank und wieder zurück. Die Bank sortiert sich nach Augen, nach dem dritten Wurf rutscht alles von selbst hinein.',
          'Dein Block zeigt wählbare Felder gefüllt mit den möglichen Punkten, dazu je Feld den Höchstwert. Tippst du auf jemanden am Tisch, liegt sein Block dort, wo sonst deiner liegt.',
          'Zu Beginn wird angewürfelt, die höchste Summe fängt an. Bei Gleichstand am Ende wird gestochen, alle Gleichen würfeln selbst.',
          'Ein Pasch kommt mit Konfetti und eigenem Jingle, wer streicht oder nichts Gescheites würfelt, bekommt Spott. Pasch hat eigene Tischmusik und einen eigenen Sieger-Jingle.',
          'Eingetragen wird in Handschrift und klingt nach Bleistift, eine Null wird durchgestrichen. Der Becher wandert zur nächsten Person und ab und zu fällt ein Würfel vom Tisch.',
          'Mit der Hausregel „Mit Ansage“ sagst du nach dem ersten Wurf über den Knopf „Ansagen“ dein Feld an, alle am Tisch sehen es an deinem Platz. Ein Tipp auf ein Feld trägt wie immer gleich ein.',
          'Die drei Vorschläge nach dem Wurf zeigen zuerst, was am wenigsten verschenkt, nicht einfach die meisten Punkte. Den Bonus oben rechnen sie mit.',
          'Wer bei Pasch später dazukommt, übernimmt einen KI-Platz samt Block.',
          'Ist dein Block auf kleinen Handys offen, warten Hinweise und Sprüche, bis er zu ist.',
          'Ist jemand offline, kann der Gastgeber auch beim Anwürfeln und im Stechen für die Person spielen.',
          'In den Einstellungen gibt es Hausregeln wie Joker-Pflicht, Mit Ansage, Von oben nach unten und Weitere Pasche 100. „Würfel fällt vom Tisch“ lässt sich ausschalten.',
          'Die Uhr läuft pro Wurf, nach dem dritten Wurf gibt es anderthalbmal so viel Zeit zum Eintragen.',
        ],
      },
      {
        h: 'Ein Tisch für alles',
        items: [
          'Die Startseite zeigt oben alle Spiele nach Karten und Würfeln, darunter drei Wege an den Tisch, nämlich offene Tische, mit Freunden per Code und Tisch aufmachen.',
          'Offene Tische siehst du schon auf der Startseite, ein Tipp und du sitzt mit dran.',
          'Code direkt auf der Startseite eintippen, danach fragt der Bogen nur noch deinen Namen.',
          'In der Lobby sortieren die Reiter „Karten“ und „Würfel“ die Spielwahl, der Reiter springt von selbst auf das gewählte Spiel.',
          'Der neue Slogan heißt „Ein Tisch, deine Leute, null Gnade.“',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Die Reaktionen im Ergebnisblatt stehen am Handy wieder mittig, in allen Spielen.',
          'Sprüche brechen nicht mehr mit einem einzelnen Zeichen allein in die zweite Zeile um, in allen Spielen.',
          'Kommt eine große Meldung, macht der Spruch darunter Platz, in allen Spielen.',
          'Lange Namen in der Liste offener Tische stehen wieder in einer Zeile.',
          'Im Regelfenster stehen die Spiele am Handy in zwei Reihen, so passt jeder Name ganz.',
        ],
      },
    ],
  },
  {
    v: '2.16.1',
    date: '2026-12-08',
    title: 'Feinschliff',
    groups: [
      {
        h: 'Besser',
        items: ['Auch ältere Einträge hier unter Updates nutzen jetzt dieselben Begriffe wie das Spiel.'],
      },
    ],
  },
  {
    v: '2.16.0',
    date: '2026-12-08',
    title: 'Offene Tische',
    groups: [
      {
        h: 'Neu',
        items: [
          'Kein Code zur Hand? Auf der Startseite findest du unter „Offene Tische“ Tische mit freien Plätzen. Ein Tipp und du sitzt mit dran.',
          'Als Gastgeber machst du deinen Tisch in der Lobby mit dem Knopf neben „Link kopieren“ offen. Dann steht er in der Liste. Wieder schließen geht, sobald außer dir niemand mehr am Tisch sitzt.',
          'An offenen Tischen gibt es im Chat nur Kurzsprüche. Reaktionen, Würfe und das Soundboard gehen wie immer.',
          'Unter ⋯ kannst du an offenen Tischen jemanden melden oder blockieren. Von Blockierten siehst du keine Sprüche und Reaktionen mehr.',
          'Namen an offenen Tischen gehen durch einen Filter.',
        ],
      },
      {
        h: 'Besser',
        items: ['Die Datenschutzseite erklärt offene Tische und Meldungen.'],
      },
    ],
  },
  {
    v: '2.15.0',
    date: '2026-12-08',
    title: 'Schneller zurück am Tisch',
    groups: [
      {
        h: 'Neu',
        items: ['Ganz unten unter Updates steht jetzt, welche Daten Schnautz speichert und wofür.'],
      },
      {
        h: 'Besser',
        items: [
          'War der Gastgeber kurz weg, etwa in einer anderen App, findet dein Gerät den Tisch danach schneller wieder.',
        ],
      },
    ],
  },
  {
    v: '2.14.0',
    date: '2026-12-03',
    title: 'Jede Aktion klingt',
    groups: [
      {
        h: 'Neu',
        items: [
          'Viele neue Klänge, etwa fürs Mischen zum Start, fürs Ziehen, Aufdecken und Tauschen einer Karte und fürs Anheben mit dem Finger.',
          'Neue Spiele beginnen mit einem kurzen Jingle, gewonnene und verlorene Runden bei Schnautz und Cabo haben eigene.',
          'Durak meldet den Trumpf, das Weiterschieben und den leeren Stapel hörbar, ebenso einen Gleichstand.',
          'Bei Cabo klingen Ansehen, Schnappen, der Blindtausch und der Sturz auf 50 jeweils eigen.',
          'Du hörst jetzt auch Chatnachrichten, wer kommt oder geht und wenn eine KI einen Platz übernimmt.',
          'Bereit melden klingt ebenfalls.',
          'In der Lobby wechseln sich zwei Stücke ab, jedes läuft ein paar Durchgänge lang und blendet weich ins nächste.',
          'Jedes Spiel hat am Tisch seine eigene Musik, gespielt von derselben Funk-Band in der Farbe des Spiels.',
          'Im Bogen Ton haben Lobby-Musik und Tischmusik je einen eigenen Regler neben ihrem Schalter.',
          'Die Musik läuft insgesamt leiser, damit Klänge und Gespräche besser durchkommen.',
          'Krönung, Enthüllung und Platz 1 haben je Spiel einen eigenen Jingle. Er darf ins Ergebnisblatt hinein ausklingen.',
          'Der Cabo-Ruf hat einen eigenen Tusch, wer fertig wird, bekommt einen kleinen Pop, Schalter klicken hörbar.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Fast alle Klänge sind neu aufgenommen, auch Uhr, Zeitlupe, Zeit um und das Soundboard.',
          'Die Revanche-Fanfare ist kürzer und passt zur Ansage.',
          'In den letzten Sekunden deiner Uhr wird die Musik nur leiser, statt ganz zu verstummen. Das Ticken hörst du trotzdem.',
          'Wer den Tisch verlässt, hört die Tischmusik sofort enden. Vorher lief sie in der Lobby manchmal weiter.',
          'Bei Cabo ist die Zeile unter einer angesehenen Karte in der Mitte im dunklen Design wieder lesbar.',
          'Bei Cabo steht „offen“ jetzt oben an der Karte, die Punktzahl unten. Vorher lagen beide übereinander.',
          'Bei Durak bist du oft dran, deshalb klingt dort ein leiser, kurzer Ton statt der Marimba.',
          'Ab vier Gegnern verschwindet die Kachel „Du“ oben, wenn du dran bist und am Ende, wenn gezählt wird.',
        ],
      },
    ],
  },
  {
    v: '2.13.0',
    date: '2026-12-02',
    title: 'Hausregeln aus Cambio',
    groups: [
      {
        h: 'Neu',
        items: [
          'Cabo hat in den Einstellungen vier Hausregeln aus Cambio, jede einzeln schaltbar und erst mal aus.',
          'Roter König −1 lässt den roten König −1 zählen. Wer richtig ruft und unter 0 liegt, behält die Minuspunkte.',
          'Mit dem schwarzen König siehst du eine eigene und eine fremde Karte an und tauschst dann oder behältst.',
          'Mit fremden Karten schnappen darfst du beim Schnappen auch fremde Karten nehmen und gibst dafür eine eigene ab.',
          'Rufer geschützt heißt, nach dem Ruf tauscht und schnappt niemand mehr mit der Person, die gerufen hat.',
          'Kamikaze lässt sich jetzt ausschalten.',
          'Scrollt die Gegnerleiste oben, steht darin auch eine Kachel „Du“. Sie zeigt, wann du dran oder als Nächstes dran bist.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Die Gegnerleiste bleibt nach dem Wischen stehen, wo du sie loslässt. Erst wenn jemand Neues dran ist, fährt sie weiter.',
          'Ein kurzer Hinweis wie „Gut merken“ verdeckt die Rundenanzeige jetzt ganz, statt dass sie an den Seiten hervorschaut.',
          'Gehst du in einen anderen Tab oder raus aus dem Browser, hören Musik und Klänge auf und kommen beim Zurückkommen wieder. Am PC reicht schon ein anderes Fenster davor.',
        ],
      },
    ],
  },
  {
    v: '2.12.3',
    date: '2026-12-02',
    title: 'Punkt im Knopf und zwei Reaktionen',
    groups: [
      {
        h: 'Neu',
        items: ['Zwei neue Reaktionen, 🤝 und 🙏.'],
      },
      {
        h: 'Besser',
        items: [
          'Der Punkt für geänderte Regeln sitzt auf den Spielkarten in der Lobby jetzt im Knopf Regeln, mittig am rechten Rand.',
          'Bei Cabo ist der Stempel „Daneben!“ im dunklen Design wieder gut lesbar.',
        ],
      },
    ],
  },
  {
    v: '2.12.2',
    date: '2026-12-02',
    title: 'Automatisch hell oder dunkel',
    groups: [
      {
        h: 'Neu',
        items: [
          'Im Bogen „Design“ gibt es „Automatisch“: Der Tisch wird hell oder dunkel wie dein Handy, die Karten passen sich mit an. Das ist jetzt der Standard, wer schon selbst gewählt hat, behält seine Wahl.',
        ],
      },
    ],
  },
  {
    v: '2.12.1',
    date: '2026-12-02',
    title: 'Chat, Uhr und Klänge',
    groups: [
      {
        h: 'Besser',
        items: [
          'Am Handy zoomt der Chat beim Antippen nicht mehr heran. Das Tippen hakt nicht mehr.',
          'In den letzten 5 Sekunden deines Zugs tickt die Uhr lauter, die Musik macht dann Pause.',
          'Tomate und Ei klingen wieder wie früher.',
          'Bei Durak kommt zur Enthüllung jetzt auch die Posaune wie bei Shithead.',
        ],
      },
    ],
  },
  {
    v: '2.12.0',
    date: '2026-12-02',
    title: 'Neue Klänge',
    groups: [
      {
        h: 'Neu',
        items: [
          'Karten klingen jetzt nach echtem Papier auf Holz. Ablegen und Aufnehmen sind neu, jede Karte klingt ein bisschen anders.',
          'Neue Klänge für Klopfen, 31, Schwimmen und die Bombe.',
          'Brennt der Stapel, faucht es richtig. Meldungen kommen mit einem leisen Blubb.',
          'Tomate, Ei, Haufen und Emojis klingen neu, im Soundboard auch Trommelwirbel und Grillen.',
          'Sobald du einen Tisch eröffnest oder beitrittst, läuft Musik, am Tisch leise ein ruhigeres Stück. Beide lassen sich im Bogen „Ton“ einzeln abschalten, die Musiklautstärke regelst du dort auch. Der Lautsprecher oben in der Lobby schaltet die Lobby-Musik.',
          'Während Jingles und Zeremonie macht die Musik Pause, danach blendet sie weich wieder ein.',
          'Jeder Tipp auf einen Knopf, Schalter oder eine Karte gibt einen leisen Ton, wenn die Aktion nicht schon selbst klingt.',
          'Krönung, Enthüllung des Durak, „als Erster fertig“ und die Revanche kommen mit eigenen Jingles. Beim Shithead bleibt die Posaune.',
          'Trefferflächen beim Ziehen sind wieder aus, auch wenn du sie früher eingeschaltet hattest.',
          'Bei Shithead lassen mehrere 8er nur die anderen aussetzen, du selbst setzt nie aus. Zu zweit bist du nach jeder Zahl von 8ern wieder dran.',
          'Am Handy steht das KI-Zeichen neben Krone oder Haufen wieder mittig. Die beiden wechseln jetzt ruhiger. Der Punkt am Regeln-Knopf am Tisch ist kleiner und hat einen gleichmäßigen Rand.',
          'Auf den Spielkarten in der Lobby ist Regeln jetzt weiß und trägt den Punkt, wenn etwas vom Standard abweicht. Gäste sehen Einstellungen grau, öffnen können sie es weiter.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Tippt der Gastgeber „Neue Partie“, während jemand kurz offline ist, behält diese Person Platz und Bilanz.',
          'Klänge, die bei schwachem WLAN nicht ankamen, laden beim nächsten Tipp nach.',
          'Geht ein Klopfer, der schon schwimmt, mit „Klopfer zahlt doppelt“ unter, zählt die Bestenliste das nur einmal.',
          'Der Tisch hält mehr aus, wenn ein Gast zu viele Züge auf einmal schickt.',
        ],
      },
    ],
  },
  {
    v: '2.11.1',
    date: '2026-12-02',
    title: 'Feinschliff',
    groups: [
      {
        h: 'Neu',
        items: [
          'Der Gastgeber kann in der Lobby Leute rauswerfen. Nach einer kurzen Rückfrage fliegt die Person raus und kommt an diesen Tisch nicht mehr zurück. Wer offline ist, verschwindet wie bisher ohne Sperre.',
          'Eigene Klänge für Bombe, Klopfen, Bito, 31 und das Blubbern beim Versinken.',
          'Beim Gastgeber geht der Bildschirm nicht mehr aus, solange sein Tisch offen ist. Alle anderen behalten ihn während der Partie an.',
          'Ein ganzer Einladungslink lässt sich ins Codefeld einfügen. Ein zweiter Link im offenen Tab führt an den neuen Tisch.',
          'Bevor du deinen Tisch auf der Startseite verwirfst, kommt eine Rückfrage.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Meldungen überdecken sich nicht mehr. Kleine Hinweise warten auf das Ende einer großen Ansage. Gründe und „Zeit um“ bleiben lesbar stehen.',
          'Toasts sind am Tisch kleiner und stehen oben über der Kopfzeile, nie über den Gegnern oder hinter dem Ergebnisblatt.',
          'Die Krone landet bei der Krönung auf den Karten statt auf Leben oder Punkten.',
          'Verliert jemand zwei Leben, sagt das Schnautz-Banner das jetzt richtig. Es kommt auch beim ersten Rundenende vor der Krone.',
          'Im Schnautz-Ergebnisblatt steht „2 Leben weg“ statt „−2 Leben“. Wer klopft und nichts verliert, zeigt dort seine Leben.',
          'Zweizeilige Titel im Ergebnisblatt stehen mittig, alle Namen haben dieselbe Größe.',
          'Am PC passt der Tisch jetzt genau ins Fenster.',
          'Pille und runde Knöpfe berühren sich nicht mehr, der ⚡-Knopf bei Cabo ist größer und „Vorspulen“ passt auch aufs schmale Handy.',
          'Sprechblasen ragen weniger in die Tischmitte.',
          'Bei Cabo gibt falsches Schnappen auch in der Karenzsekunde eine Strafkarte.',
          'Nach langem Vorspulen sehen Gäste weiter, dass vorgespult wird.',
          'Übernimmt jemand einen Platz, nennt der Verlauf beim Hinsetzen weiter die Person von damals.',
        ],
      },
    ],
  },
  {
    v: '2.11',
    date: '2026-12-01',
    title: 'Aufgedeckt!',
    groups: [
      {
        h: 'Neu bei Schnautz',
        items: [
          'Nach dem Klopfen deckt der Tisch reihum ab dem Klopfer auf, jeder Platz zeigt seinen Wert. Die schwächste Hand bekommt 💔, ihr Leben fliegt weg und ein kurzes Banner sagt, was passiert ist. Antippen überspringt die Show.',
          'Bei 31 und Feuer heben sich die drei Karten in die Mitte, mit Stern oder Flammen.',
          'Wer schwimmt, bekommt 🛟 an die Kachel. Nach der Show steht an jedem Platz der Wert mit seiner Folge, auch nach dem Neuladen.',
          'Ab Runde 2 sagt eine kleine Ansage, wer gibt und wer anfängt.',
          'Am Partieende versinkt, wer zuletzt untergeht, mit Blasen und Blub, dann fällt die Krone auf den Sieger.',
          'Das Ergebnisblatt ist eine Rangliste mit verlorenen Leben, 31 und Feuer je Platz. Dazu gibt es neue Sprüche, etwa wenn mehrere gemeinsam verlieren oder der Klopfer erwischt wird.',
        ],
      },
      {
        h: 'Neu bei Shithead',
        items: [
          'Sind nur noch zwei übrig, heißt es „Finale!“ mit beiden Namen und kurzer Fanfare. Das gilt auch bei Durak.',
          'Verbrennen und Bomben nennen, wie viele Karten weg sind.',
          '„4er reinwerfen“ ist bei neuen Tischen aus und lässt sich in den Einstellungen einschalten.',
          'Nach einem neuen Stapel sagt ein kleiner Hinweis, bis wann du noch 4er reinwerfen kannst, wenn die Regel an ist.',
          'Während ein Zug noch abläuft, zeigen Kacheln und Nachziehstapel den Stand davor, statt vorzugreifen.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Ab 10 Handkarten bei Shithead und 15 bei Durak liegen gleiche Werte als Stapel aufeinander. Ein Tipp wählt die nächste Karte des Stapels.',
          'Neue aufgenommene Klänge fürs Legen und Aufnehmen. Am iPhone kommt der Ton nach einem Tab-Wechsel wieder.',
          'Im ruhigen Modus bleiben alle Meldungen sichtbar und Shithead zeigt jeden Schritt, nur ohne Flüge.',
          'Am PC berühren sich bei Shithead Uhr und Pille nicht mehr.',
          'Wer zum wiederholten Mal Shithead, Durak oder Cabo-König wird, bekommt bei der Enthüllung einen eigenen Spruch.',
        ],
      },
    ],
  },
  {
    v: '2.10',
    date: '2026-12-01',
    title: 'Großes Kino',
    groups: [
      {
        h: 'Neu bei Cabo',
        items: [
          'Am Rundenende deckt der Tisch Platz für Platz auf, die Summen zählen hoch und am Rufer landet „Geschafft!“ oder „Daneben! +10“. Ab fünf Leuten drehen die Karten eines Platzes gleichzeitig. Antippen überspringt die Show.',
          'Cabo rufst du, indem du den Knopf kurz hältst, bis der Ring voll ist. Ein kurzer Tipp fragt erst nach, damit niemand aus Versehen ruft.',
          'Nach dem Ansehen oder Spionieren hast du zwei Sekunden Ruhe zum Merken, bevor die KI weiterzieht. Die spionierte Karte steht dabei groß in der Mitte, nur bei dir.',
          'Nach einem Blindtausch tragen beide Plätze kurz eine Spur 🔀 und die Meldung nennt, welche Plätze getauscht wurden.',
          'In der letzten Runde laufen Kinobalken und alle sehen, wer noch einen Zug hat. Vor dem allerletzten Zug heißt es „Letzte Chance“.',
          'Am Partieende zählen die Punkte in den Pillen hoch, wer über das Ziel geht, bekommt „über 100!“ und dann fällt die Krone.',
        ],
      },
      {
        h: 'Neu bei Durak',
        items: [
          'Ist der Stapel leer, bleibt das Trumpfzeichen an seinem Platz stehen und alle hören einmal „Stapel leer!“. Die letzte Karte fliegt offen zu dem, der sie zieht.',
          'Der Schieben-Knopf zeigt, an wen es geht. Ein Chip unter dem Angriff zeigt, wer gerade wen angreift.',
          'Bito bekommt einen Stempel, großes Aufnehmen fliegt als ein Packen und wer etwas zugeschoben bekommt, sieht groß „Weitergeschoben!“.',
          'Das Partieende läuft in Zeitlupe mit Narrenschellen. Wer mit unbeantworteten Sechsen aufnehmen muss, ist der Durak mit Krawatte oder sogar mit Schulterklappen.',
          'Sind zwei gleichzeitig fertig, gibt es eine Meldung „Unentschieden!“ statt zwei. Wer zum zweiten Mal Durak ist, bekommt im Ergebnisblatt einen eigenen Spruch.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Im Cabo-Ergebnisblatt stehen die Kartenwerte jedes Platzes. Fehlen jemandem nur noch 15 Punkte oder weniger bis zum Ziel, zeigt ein Etikett an der Kachel, wie viele es noch sind.',
          'Bei Durak nennen die Gründe beim Schieben Namen und Kartenzahl. Ist der Tisch voll, holt das Karussell immer den Platz heran, der gerade verteidigt.',
          'Nach einem Tausch bei Cabo gleiten die übrigen Plätze an ihre neue Stelle, statt zu springen.',
        ],
      },
    ],
  },
  {
    v: '2.9.1',
    date: '2026-11-28',
    title: 'Unterm Daumen',
    groups: [
      {
        h: 'Besser',
        items: [
          'Die Restzeit der anderen läuft als eigene Leiste unter ihrem Namen statt klein in der Pille. Alle Kacheln halten dafür den Platz frei, damit nichts springt.',
          'Hat jemand bei Shithead keine Handkarten mehr, bleibt die Pille mit der 0 so kräftig wie sonst.',
          'Bei Durak steht „Passen“ rechts unter dem Daumen und „Nachlegen“ links.',
          'Im Ergebnisblatt stehen die Texte rechts in allen Zeilen bündig, auch in deiner eigenen.',
          'Im hellen Design sind der Revanche-Hinweis, die Namen unter Audio-Reaktionen und die Schilder bei Würfen wieder lesbar.',
        ],
      },
    ],
  },
  {
    v: '2.9',
    date: '2026-11-28',
    title: 'Faire Runde',
    groups: [
      {
        h: 'Neu',
        items: [
          'Läuft deine Uhr dreimal hintereinander ab, spielt die KI für dich weiter, bis du „Ich bin wieder da“ tippst. Am Tisch sehen alle ein 💤 vor deinem Namen. Niemand wartet mehr die volle Zeit auf dich.',
          'Bei Cabo gibt es den Schalter „Offen liegen“. Schaltest du ihn aus, liegen Karten von der Ablage verdeckt vor dir und auch der Blindtausch deckt nichts mehr auf. Strafkarten bleiben offen.',
          'Bei Cabo schnappst du ohne Knopf. Bist du nicht dran, halte deine Karte kurz gedrückt, bis der Ring am Finger voll ist. Ein kurzer Tipp schnappt nie.',
          'Weniger Schwarz am Tisch: Werte, Etiketten und Zahlen sind weiß, Hauptknopf und große Meldungen nachtblau. Der Tisch wirkt leichter, Wichtiges bleibt kräftig.',
          'Im Menü ⋯ gibt es den Bogen „Ton“ mit Ton an und aus, Lautstärke, Ton bei deinem Zug und ob du das Soundboard der anderen hörst. „Bedienung“ hat nur noch die Bedienung.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Wer weg ist, meldet sich am Ende einer Runde oder Partie von selbst bereit. „Nochmal“ wartet nicht auf ihn.',
          'Hat jemand die Karte bei Cabo gerade erst überdeckt, zählt dein Schnapp noch eine Sekunde lang.',
          'Legst du bei Cabo eine Karte mit Fähigkeit ab, bekommst du 10 Sekunden mehr für die Aktion.',
          'Die Cabo-KI schnappt gemächlicher und übersieht auch mal eine Karte.',
          'Kannst du bei Durak nichts mehr nachlegen, erinnert dich der Knopf „Passen“ nach ein paar Sekunden. Das siehst nur du.',
          'Trümpfe in deiner Hand tragen bei Durak einen feinen Streifen am oberen Rand. Über und unter den Karten in der Tischmitte ist gleich viel Luft.',
          'Brichst du eine Partie ab oder geht es zurück in die Lobby, hören Flüge, Meldungen, Sprechblasen, Würfe, Einblendungen und die Zeremonie sofort auf.',
          'Die Restzeit der anderen läuft als feiner Balken in ihrer Pille ab, bei Durak in der Kartenzahl. Kein Etikett verdeckt ihn mehr.',
          'Am Partieende steht 💩 oder 👑 nur noch einmal am Platz, im Etikett. In der Lobby zeigen nur noch Regel-Knopf und Spielkarte einen Punkt für Sonderregeln.',
          'Auf schmalen Handys heißt der Knopf kurz „Alle 3“ und bleibt einzeilig. Oben gibt es keinen zweiten Ton-Knopf mehr.',
          'Krone, 💩 und 🤡 stehen an den Gegnerkacheln wieder vor dem Namen und wechseln sich am Handy mit dem KI-Schild ab.',
          'Im Ergebnisblatt stehst du an deinem Platz in der Reihe, dein Rahmen liegt ganz außen. Beim Ziehen leuchtet die Ablage in der Farbe des Spiels.',
          'Deine Uhr sitzt mittig auf der Kante deines Platzes. In allen vier Spielen liegt der Hauptzug rechts unter dem Daumen, seltene Züge wie Aufnehmen oder Cabo stehen links.',
          'Beim Vorspulen springt Schnautz ohne Ergebnisblatt von Runde zu Runde. Die Karte „Sonderregeln“ erklärt jede Regel in einem kurzen Satz, abgeschaltete heißen „Ohne …“ und nennen, was sonst gilt.',
          'Es steht immer nur eine kleine Meldung da, danach ist kurz Ruhe. Der Grund zu deinem eigenen Tipp, deine eigenen Züge und die Hinweise, was du tun kannst, kommen trotzdem sofort. Alle kleinen Meldungen stehen in jedem Spiel oben an der Tischmitte, bei Durak auf dem Etikett „Trumpf“, auch am eigenen Zug.',
          'Bei Cabo steht ⚡ Schnappen vorn in der Knopfreihe, der Hauptzug bleibt rechts unter dem Daumen.',
          'Kurzhinweise stehen immer oben am Stapel, auch wenn du dran bist oder der Stapel leer ist. Sprechblasen hängen unter der Kartenzahl der Gegner. Die Karten in den Gegnerkacheln haben mehr Luft zum Etikett.',
          'Die Meldung zum Schwimmen zeigt ihren Text wieder. Beim Ansehen des Tisches nach einer Runde verdeckt die Leiste unten nichts mehr.',
        ],
      },
    ],
  },
  {
    v: '2.8',
    date: '2026-11-28',
    title: 'Neuer Tisch',
    groups: [
      {
        h: 'Neu',
        items: [
          'Der Tisch trägt jetzt den Sticker-Look wie Start und Lobby, jedes Spiel in seiner Farbe. Dazu gibt es ein neues Kartendeck mit dicken Zeichen, gut lesbar auch aus der Sofaecke.',
          'Wer den Filztisch vermisst, wählt im Menü ⋯ unter „Design“ Legacy. Das Kartendeck stellst du dort auf einem eigenen Reiter ein, Vinyl, Vinyl dunkel oder Klassisch mit den alten Bildkarten. Dein Deck bleibt, wie du es wählst, auch unter Sticker dunkel. Dein Gerät merkt sich die Wahl.',
          'Unter „Design“ gibt es auch Sticker dunkel, für die Runde nach Mitternacht.',
          'Im Menü ⋯ gibt es „Bedienung“. Dort stellst du Ruhig (weniger Bewegung), die Lautstärke, den Ton bei deinem Zug und am Android-Handy die Vibration ein.',
          '„Trefferflächen anzeigen“ unter „Bedienung“ zeigt dir beim Ziehen gestrichelt, wo Loslassen zählt.',
          'Bei Shithead nimmt eine Karte, die du ziehst, ohne sie zu wählen, alle gleichen mit. Wählst du selbst, zählt nur deine Wahl. Unter „Bedienung“ lässt sich das abschalten.',
          'Am Tisch markiert ein Ziehen oder langes Drücken keinen Text mehr. Ein Doppeltipp zoomt nicht mehr. Zoomen mit zwei Fingern ist aus, unter „Bedienung“ schaltest du es an, wenn du größer lesen willst.',
          'Beim Laden steht ein kleiner Ladebildschirm mit Logo statt einer halb fertigen Seite. Lädst du am Tisch neu, wartest du hinter demselben Bildschirm und landest direkt an deinem Platz.',
          'Gibt es eine neue Version, lädt die Seite von selbst neu, sobald gerade nichts passiert. Danach sitzt du wieder an deinem Platz. So spielen alle am Tisch immer mit derselben Version.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Am Handy stehen Regeln und Bestenliste am Tisch nur noch oben in der Kopfzeile, das Menü ist dadurch kürzer.',
          'Der Ton, wenn du dran bist, kommt nur noch, wenn du gerade woanders hinschaust. In „Bedienung“ kannst du ihn immer oder nie spielen lassen.',
          'Mit der Tastatur wandern die Pfeiltasten durch deine Karten, Escape hebt die Auswahl auf und Umschalt mit Enter spielt aus.',
          'Wer mit Vorleser spielt, hört, wann er dran ist, was ihn betrifft und warum ein Zug gerade nicht geht.',
          'Kleine Schrift am Tisch ist größer, etwa an den Plätzen und am Stapel. Bei Shithead lassen sich die Knöpfe leichter treffen.',
          'Bei Shithead steht die Zahl der Handkarten unten an jedem Platz, Krone und 💩 kleben auf der Ecke. So bleibt mehr Platz für den Namen.',
          'Bei Shithead sagen gesperrte Knöpfe beim Antippen, warum es gerade nicht geht. Ein Tipp kurz nach einem Wechsel der Knöpfe trifft nicht aus Versehen den falschen. Mit der Tastatur erreichst du jede Karte und jeden Knopf.',
          'Am PC zu acht überlappen die Plätze oben nicht mehr, auch nicht auf kleinen Bildschirmen.',
          'Bei Durak sagen gesperrte Knöpfe beim Antippen, warum es gerade nicht geht.',
          'Die Punkteleiste oben ist weg. Punkte und Leben stehen bei Cabo und Schnautz unten an jedem Platz, Krone und Verlierer-Zeichen kleben in allen vier Spielen auf der Ecke. Siege zählt weiter die Bestenliste.',
          'Bei Schnautz steht die Runde in der Tischmitte. Am Rundenende zeigt eine Plakette am Platz, wer ein Leben verliert, wer schwimmt und wer raus ist.',
          'Am Handy liegt das Menü für Reaktionen, Klänge und Würfe genau über deinem Platz. Ein Tipp auf einen Gegner öffnet eine Reihe zum Werfen.',
          'Bei Durak heißt es jetzt „gepasst“, wenn jemand nichts mehr nachlegt. Statt „passen dazu“ steht „Platz für 4 Karten“ am Tisch.',
          'Bei Cabo bricht „Eintauschen“ nicht mehr in zwei Zeilen um.',
          'Am Handy zeigt ein 📴 vor dem Namen, wer offline ist.',
          'Bei Schnautz trägt die beste Hand einer Runde 🏅, die Krone bleibt für Sieger.',
          'Karten lassen sich jetzt ziehen, in allen vier Spielen. Tippen geht weiter, in „Bedienung“ kannst du Ziehen ausschalten.',
          'Bei Cabo ziehst du zum Schnappen auf die Ablage, tauschst mit einer Geste und legst die Ablage direkt auf deine Karte.',
          'Bei Durak ziehst du auf den Tisch zum Angreifen, auf einen Angriff zum Schlagen und aufs Schiebefeld zum Weiterschieben.',
          'Bei Schnautz tauschst du mit einer Geste Hand gegen Mitte. Bei Shithead ziehst du Karten auf den Stapel und in der Tauschrunde auf deine Tischkarten.',
          'Wer bei Cabo zu spät schnappt, verliert nur das Rennen und bekommt keine Strafkarte.',
          'Am kleinen Handy liegen Meldungen nicht mehr auf den Werten unter den Gegnern oder auf deinem Platz.',
          'Lädt Legacy oder Sticker dunkel gerade nicht, bleibt der Tisch beim alten Stand und ein Hinweis sagt es dir.',
          'Die Karten zeigen J, Q, K und A in den Ecken, auch im Verlauf.',
          'Die Statuszeile über deinem Platz ist in allen vier Spielen weg, auch unter Legacy. Wer dran ist, zeigt der Rahmen in der Farbe des Spiels, jetzt auch an deinem Platz. Läuft deine Zeit ab, pulsiert er, mit „Ruhig“ wird er stattdessen kräftiger.',
          'Den frei gewordenen Platz bekommt der Tisch, am Handy sind Stapel und Tischmitte größer.',
          'Vorspulen, Neue Partie, Zur Lobby und „Für … spielen“ stehen jetzt unten bei deinen Knöpfen. Bei Shithead steht „Alle wählen“ in der Mitte.',
          'Bei Shithead zählt im 4er-Fenster ein kleiner Ring oben rechts am Stapel herunter. Kannst du 4er oder eine Bombe reinwerfen, steht „Reinwerfen!“ am Stapel.',
          'Bei Durak steht deine Rolle als Etikett an deinem Platz, etwa „verteidigst“ oder „darfst nachlegen“. „Platz für n Karten“ steht mittig.',
          'Bei Schnautz steht am Klopfer, wie viele Züge bis zum Aufdecken bleiben. Unter der Mitte steht, wie viele schon geschoben haben.',
          'Bei Cabo sagt dir ein kurzer Hinweis, was du mit einer gezogenen Karte, einer Fähigkeit oder nach dem Cabo-Ruf tun kannst. Offen liegende Karten tragen ein kleines „offen“.',
          'Hinweise und Meldungen bleiben über deiner Uhr. An den Gegnern hat die Zahl der Handkarten Luft zu Name und KI-Zeichen, Krone und 💩 bleiben in der eigenen Kachel.',
          'Deine Handkarten haben immer gleich viel Luft zu den Knöpfen, auch ausgegraute.',
          'Tippst du auf einen Gegner, steht das Wurfmenü direkt unter ihm, so tippst du bequem von einem zum nächsten. Bist du raus und schaust noch zu, ist das Emoji-Menü so groß wie sonst.',
          'Das Fenster „Wer wird Shithead?“ hat jetzt denselben Look wie alle anderen Fenster.',
          'Die Bestenliste steht in der Lobby oben in der Leiste. In den Updates springst du mit einem Tipp zu jeder Version.',
          'Der Spielname oben am Tisch hat denselben Abstand zum Rand wie die Knöpfe und keine dunkle Ecke mehr. In Legacy endet das Leuchten am Zug am Handy nicht mehr hart unter der Kopfleiste.',
          'Krone, 💩 und 🤡 kleben an den Gegnerkacheln unten links neben der Pille und decken nichts mehr zu. Deine Leben bei Schnautz sitzen dort wie die Kartenzahl bei Shithead halb auf der Unterkante.',
          'Sind bei Cabo oder Durak mehrere gleichzeitig dran, liegen ihre Rahmen innen und berühren sich nicht. Bei der Enthüllung lässt der Ring Pille, Etikett und Aufkleber frei.',
          'Auf hohen Handys nutzt der Tisch den freien Platz, Stapel und Karten werden etwas größer. Bei Durak stehen viele Angriffe weiter auseinander. Am PC liegt das Schiebefeld wieder neben dem Angriff.',
          'Der 4er-Countdown ist eine weiße Scheibe mit Ring in der Spielfarbe. „Aufnehmen“ bleibt einzeilig und steht bei Shithead jetzt links, Ausspielen rechts.',
          'Sprechblasen bleiben ganz im Bild und decken deine Uhr nicht mehr zu. Der Zeitbalken der Gegner sitzt unten in der Kachel.',
          'Bist du raus und schaust zu, steht der Satz mittig über den Knöpfen. Die Knöpfe stehen dann in einer Reihe.',
          'Im Ergebnisblatt umschließt der Rahmen deine Siegerzeile ganz. Sind Sonderregeln an, zeigt das Regelfenster sie oben als eigene Karte und der Regel-Knopf trägt einen Punkt in der Spielfarbe.',
          'Bei langsamem Netz steht der Ladebildschirm sofort, im dunklen Design blitzt nichts mehr hell auf.',
          'Beim Ziehen leuchtet weiter nur das Ziel, loslassen darfst du aber großzügig daneben. Gibt es nur ein Ziel, zählt die ganze Tischmitte. Bei Durak sitzen die Flächen mittig auf den Karten. Die Farbzeichen im Ziehbild sind keine Vierecke mehr.',
          'In der Lobby steht der Code in einem klaren Rahmen, die Plätze sind ruhige weiße Kacheln ohne doppelte Kante. Als Gastgeber siehst du unter den Spielen nicht mehr, was du selbst umgestellt hast.',
          'Hinter dem grünen Punkt steht kurz, wie viele Plätze noch frei sind. Die Verbindung klappst du bei Bedarf auf.',
          'Am Ende einer Partie steht für alle, die fordern dürfen, was Revanche heißt: ein Duell gegen den Sieger, die nächste Partie entscheidet. Am Handy heißt der andere Knopf jetzt „Nochmal“.',
        ],
      },
    ],
  },
  {
    v: '2.7.1',
    date: '2026-11-27',
    title: 'Wieder verbunden',
    groups: [
      {
        h: 'Besser',
        items: [
          'Wenn zwei Handys nicht direkt zueinander finden, etwa mit iCloud Privat-Relay oder über mobile Daten, läuft die Verbindung jetzt über einen eigenen Umweg. Der alte, kostenlose Umweg war abgeschaltet worden.',
        ],
      },
    ],
  },
  {
    v: '2.7',
    date: '2026-11-26',
    title: 'Klare Worte',
    groups: [
      {
        h: 'Neu',
        items: [
          'Spielen nur noch KIs, spult der Gastgeber die Partie mit „⏩ Vorspulen“ zügig zu Ende. Zeremonie, Tipps und Bestenliste laufen wie immer.',
          'Freie Plätze bleiben in der Lobby frei, bis die Partie startet. Erst dann setzt sich die KI dazu. Der Startknopf sagt, wie viele KIs mitspielen. Wer mag, holt eine KI schon vorher an den Tisch.',
          'Kommst du per Einladungslink an deinen Tisch zurück, landest du mit deinem Namen wieder auf deinem Platz. Einen zweiten Platz „Lena 2“ gibt es nicht mehr.',
          'Nach dem Neuladen geht es am Tisch ohne Tippen zurück an deinen Platz.',
          'Dein Tisch läuft immer nur in einem Tab. Öffnest du ihn ein zweites Mal, fragt die Seite „Hierher holen?“ und der alte Tab gibt ab.',
          'In der Lobby nimmt der Gastgeber auch Leute vom Platz, die gerade offline sind.',
          'Geht ein Zug nicht, wackelt die angetippte Karte und der Grund steht direkt am Tisch statt in einer Meldung am Rand. Ausgegraute Karten lassen sich in allen vier Spielen antippen und sagen, warum sie gerade nicht gehen, bei Schnautz und Cabo auch die Knöpfe. Das gilt auch für Gäste.',
          'Die Statuszeile sieht in allen vier Spielen gleich aus. Sie sagt immer, wer dran ist und was jetzt zu tun ist. Ihre Höhe bleibt gleich, damit Stapel und Karten nicht springen.',
          'Das Ergebnisblatt ist in allen vier Spielen gleich aufgebaut. Oben steht mit Karten, um wen es geht, also der Shithead, der Durak, wer Cabo gerufen hat oder bei Schnautz ein Leben verliert. Darunter folgen deine eigene Zeile und alle anderen. Zu acht passt es am Handy ohne Scrollen und auch lange Namen stehen ganz da.',
          'Kommen, Gehen, Zurückkommen und Übernahmen erscheinen auch am Tisch, etwa „Lena setzt sich an Uschis Platz.“ Läuft bei anderen die Zeit ab, steht kurz „⏰ Zeit um, die KI spielt einmal für Lena.“ da.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Bei Durak legt erst wieder nach, wer gepasst hat, wenn durch Schlagen ein neuer Wert auf den Tisch kommt oder aufgenommen wird. Der Knopf heißt jetzt „Passen“ und abgewehrte Karten gehen auf den Bito-Stapel.',
          'Überall gelten dieselben Wörter. In der Shithead-Tauschrunde meldest du dich „Bereit“, bei Cabo heißen die Fähigkeiten Ansehen, Spionieren und Blindtausch. Fertig ist, wer alle Karten los ist. „Zeit um!“ klingt in jedem Spiel gleich.',
          'Der Verlauf nennt wieder die richtigen Namen. „Jemand hat 31“ und „Du ist gegangen“ sind Geschichte. Übernimmt jemand einen KI-Platz, steht dort nicht mehr „Du (KI)“. In der Lobby ist dabei auch nicht mehr von Karten die Rede.',
          'Eine Bombe im 4er-Fenster heißt nur noch außer der Reihe, wenn wirklich jemand anderes dran war.',
          'Tipp-Sprüche bei Durak sticheln jetzt mit dem Durak statt mit dem Shithead.',
          'Wer in der Shithead-Tauschrunde einen KI-Platz übernimmt, darf selbst tauschen.',
          'Ein falscher Tischcode meldet sich nach wenigen Sekunden statt nach fast einer Minute.',
          '„Neue Partie“ und „Zur Lobby“ fragen mitten in der Partie nach. Im Verlauf steht dann, wer abgebrochen hat.',
          'Die Rückfrage beim Verlassen sagt ehrlich, dass die KI für dich weiterspielt und du später an deinen Platz zurück kannst.',
          'Bei Schnautz zeigt die Pille mit deinem Handwert, was ein Tausch bringt. Am PC rutscht die Reaktionsleiste beim Auswählen nicht mehr aus dem Bild.',
          'Schnautz zu acht passt auch auf sehr kurze Handys. Mit „Bewegung reduzieren“ rückt die Lobby nach dem Drehen wieder richtig zusammen.',
          'Bei Schnautz stehen 💔, 🛟 und 🫧 für ein verlorenes Leben, fürs Schwimmen und fürs Untergehen. Ein danebengegangener Cabo-Ruf zeigt 🙈.',
          'Regeln, Legende und Einstellungen nehmen ihre Zahlen direkt aus dem Spiel und erklären alles gleich.',
          'Am PC heißt es über Meldungen „Klicken zum Überspringen“.',
          'Viele Absagen nennen jetzt den echten Grund statt „Das geht gerade nicht.“, etwa „Erst wird getauscht.“, „Die Partie ist vorbei.“ oder „Nur der Gastgeber kann das.“',
          'Pro Zug gibt es höchstens eine große Meldung. Wird jemand fertig oder holt Platz 1, gehört sie dem Fertig, auch wenn im selben Zug eine Bombe fällt oder der Stapel brennt. Kleine Hinweise kommen ohne eigenen Meldeton, die Klänge der Karten bleiben.',
          'Am eigenen Zug stehen Meldungen als schmales Band über der Statuszeile und verdecken weder Stapel noch deine Karten. Wer dran ist, bleibt immer lesbar. Nach jedem Zug und beim Drehen rücken sie an die richtige Stelle.',
          'Bei Shithead melden sich Verbrennen, Bombe, 4er, Aufnehmen und blind gelegte Karten im normalen Ablauf genauso wie beim Überspringen. Unter zehn verbrannten Karten gibt es einen kurzen Hinweis statt einer großen Ansage. Den Hinweis zum Reinwerfen bekommt nur, wer eine 4 hat.',
          'Bei Durak ist Bito nur nach einem vollen Angriff mit sechs Karten eine große Meldung, sonst ein kurzer Hinweis. Weiterschieben auf dich bleibt groß. Wer sechs Karten oder mehr aufnimmt, bekommt Klang und Spruch.',
          'Bei Schnautz bleiben Tauschen und Klopfen antippbar, auch wenn sie ausgegraut sind. Klopfst du zu früh, klopft es nicht mehr hörbar vor der Absage. Nach dem Klopfen leuchtet die Statuszeile wieder warm.',
          'Bei Schnautz zeigt das Ergebnis an kleinen Tischen wieder alle Hände. Am Ende der Partie steht oben, wer gewonnen hat.',
          'Bei Cabo heißt der Knopf am Handy kurz „Ablegen 🔀“, damit „Eintauschen“ daneben nicht umbricht. Im Ergebnis sind die Punkte kürzer und lange Namen bleiben lesbar.',
          'Wer sich am Ergebnisblatt bereit gemeldet hat, sieht den Wartetext direkt bei den Knöpfen und ein ⏳ bei allen, auf die noch gewartet wird. Der Knopf zählt sauber als „Nächste Runde (9 s)“ herunter. Die Knöpfe heißen überall „Zur Lobby“, „Tisch ansehen“, „Neue Partie“ und „⚔️ Revanche“.',
          'Die Tippzeile im Ergebnis ist kürzer und nennt bei mehreren richtigen Tipps nur die Zahl.',
          'Warten mehr als drei Leute, nennt die Statuszeile zwei Namen und zählt den Rest, etwa „Warte auf Lena, Tom und 5 weitere.“ So bleibt auch das Feld „Bereit!“ in der Shithead-Tauschrunde kurz.',
          'Bei Cabo wackelt beim Spionieren nur die angetippte eigene Karte und am Tisch steht, warum es nicht geht. Im Ergebnis bleibt die Punktzahl auch mit vielen Strafkarten in einer Zeile.',
          'Bei Cabo und Schnautz enden lange Namen in der Punkteleiste oben sauber mit Punkten, ab fünf Leuten blenden sie weich aus, statt mitten im Buchstaben abzubrechen.',
          'Bei Shithead blendet der kleine Hinweis zu einer Bombe oder einem 4er aus, sobald eine große Meldung kommt.',
          'Regeln und Updates laden erst, wenn du sie öffnest. Dadurch startet die Seite schneller.',
        ],
      },
    ],
  },
  {
    v: '2.6',
    date: '2026-11-24',
    title: 'Neuer Look',
    groups: [
      {
        h: 'Neu',
        items: [
          'Alles rund um den Tisch sieht neu aus. Startseite, Einladung, Lobby, Menü und Fenster sind jetzt ein Stickeralbum auf Violett, jedes Spiel hat seine eigene Farbe.',
          '„Gegen die KI spielen“ auf der Startseite öffnet deinen eigenen Tisch, drei KIs sitzen schon da. Spiel und Einstellungen wählst du trotzdem selbst.',
          'Ein Einladungslink begrüßt dich mit „Du bist eingeladen“. Warst du schon an dem Tisch, bekommst du deinen alten Platz angeboten. Klappt der Beitritt nicht, kannst du gleich einen anderen Code eingeben.',
          'Die Spiel-Sticker auf der Startseite sagen, wie das Spiel sonst noch heißt, etwa Schwimmen oder 31. Ein Tipp darauf zeigt die Regeln.',
          'Startet die Partie, zieht sich der Spiel-Sticker ab und gibt den Tisch frei.',
          'Die Lobby sagt kurz Bescheid, wer dazukommt oder wieder geht.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Der Reiter Spiel und Regeln zeigt allen die vier Spiele als große Karten mit Regeln. Der Gastgeber stellt jedes Spiel dort ein, Gäste sehen auf einen Blick, was vom Standard abweicht. Ausreden gibt es hinterher also keine.',
          'Am Handy führt „Weiter zum Spiel“ den Gastgeber vom Reiter Tisch zu Spiel und Regeln, dort steht auch der Startknopf.',
          'Weicht bei einem Spiel etwas vom Standard ab, trägt sein Knopf Einstellungen einen Punkt. Im Fenster setzt ein Knopf neben dem Kreuz alles auf Standard zurück.',
          'Der Punkt oben öffnet jetzt ein Fenster mit Tischcode, Link zum Teilen und Stand der Verbindung. Am PC steht der Code am Tisch gleich daneben.',
          'Regeln, Bestenliste und Updates öffnen als Bogen mit festem Kopf, nur der Inhalt scrollt. Mit Tastatur und Screenreader findest du dich besser zurecht.',
          'Die Regeln zeigen auch am Tisch alle vier Spiele, mit Sprungmarken direkt zum richtigen.',
          'Die Bestenliste zeigt jedes Spiel, das an diesem Tisch gespielt wurde.',
          'Im Menü ⋯ am Tisch gibt es jetzt auch Einladen, Regeln und Bestenliste. Ton und Soundboard sind Schalter, das Menü bleibt beim Umschalten offen.',
          'Der Hinweis auf eine neue Version sitzt unter der Kopfzeile und verdeckt nichts mehr.',
          'Shithead geht jetzt wie die anderen Spiele mit 2 bis 8 Leuten.',
          'Bei Schnautz zählen jetzt Leben statt Bierdeckel. Verlieren tut genauso weh.',
          'Startseite und Lobby passen am Handy ohne Scrollen auf einen Bildschirm.',
          'Die Startseite kommt ohne Knöpfe oben aus. Die Regeln öffnest du über die Spiel-Sticker, Ton und Updates findest du ab der Lobby im Menü ⋯.',
          'Die 31 am Logo gibt es nur noch am Schnautz-Tisch, den Tonknopf oben nur noch am Tisch.',
        ],
      },
    ],
  },
  {
    v: '2.5',
    date: '2026-11-24',
    title: 'Cabo',
    groups: [
      {
        h: 'Neu',
        items: [
          'Neues Spiel: Cabo für 2 bis 8 Leute, ab sieben mit zwei Decks. Wer am Ende die wenigsten Punkte hat, gewinnt.',
          'Vier verdeckte Karten, zu Beginn siehst du dir zwei davon an. Sie blitzen nur kurz auf, danach musst du sie dir merken. Die KIs vergessen auch mal etwas.',
          'Ziehen, tauschen oder ablegen: 7 und 8 zeigen dir eine eigene Karte, mit 9 und 10 spionierst du bei anderen, mit Bube und Dame tauschst du blind. Mehrere gleiche Karten wirfst du auf einmal ab, aber wehe, sie passen nicht.',
          'Ruf Cabo, wenn du glaubst, du hast am wenigsten. Liegst du falsch, gibt es 10 Strafpunkte obendrauf. Dazu Kamikaze und die Rettung von genau 100 auf 50.',
          'In der Lobby stellst du die Zielpunkte ein (100 oder 50) und ob man außer der Reihe schnappen darf.',
          'Wer gewinnt, wird Cabo-König: Krönung mit goldenem Spotlicht, fallender Krone und Fanfare. Die Krone bleibt, bis jemand anderes gewinnt.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Durak: Bei der Zeremonie fällt jetzt wirklich die Narrenkappe auf den Platz.',
          'Ist eine Revanche offen, steht zu Beginn der nächsten Partie auch bei Durak der Hinweis zum Duell.',
        ],
      },
    ],
  },
  {
    v: '2.4',
    date: '2026-11-24',
    title: 'Durak',
    groups: [
      {
        h: 'Neu',
        items: [
          'Neues Spiel: Durak für 2 bis 8 Leute. Bis sechs mit 36 Karten, ab sieben mit dem ganzen Deck.',
          'Alle außer dem Verteidiger dürfen passende Werte nachlegen, höchstens sechs Karten pro Angriff. Wer nicht schlagen kann, nimmt auf und bekommt gern noch etwas obendrauf.',
          'Weiterschieben lässt sich in der Lobby einschalten: Mit dem gleichen Wert gibst du den Angriff an den Nächsten weiter.',
          'Wer zuletzt Karten hat, ist der Durak und bekommt eine Zeremonie mit Spotlicht, Narrenkappe und Konfetti. In der nächsten Partie wird er zuerst angegriffen.',
          'Wer fertig ist, tippt, wer Durak wird. Revanche, Würfe, Soundboard und freche KIs gibt es auch bei Durak.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Ein Gast mit veralteter Seite kann kein Spiel öffnen, das seine Version noch nicht kennt. Dann kommt ein Hinweis zum Neuladen.',
          'Krone und Verlierer-Zeichen gelten jetzt pro Spiel und bleiben, wenn zwischendurch ein anderes Spiel läuft.',
        ],
      },
    ],
  },
  {
    v: '2.3',
    date: '2026-11-24',
    title: 'Partieende mit Pauke',
    groups: [
      {
        h: 'Neu',
        items: [
          'Der Shithead bekommt eine Zeremonie: Die letzte Karte fliegt in Zeitlupe, dann wird der Tisch dunkel, ein brauner Ring zoomt als Spotlicht auf den Platz, ein Kackhaufen plumpst spritzend darauf, die traurige Posaune spielt und braunes Konfetti fällt. Antippen überspringt sie.',
          'Revanche: Wer verloren hat, fordert im Ergebnisfenster den Sieger heraus. Am Ende der nächsten Partie steht fest, wer das Duell gewinnt. Die KIs fordern auch mal selbst.',
          'Wer bei Shithead fertig ist, tippt, wer Shithead wird. Früh tippen bringt mehr Punkte, die Punkte stehen in der Bestenliste.',
          'Trifft dich selbst ein Wurf, klatscht er groß auf deinen Platz, spritzt und färbt kurz den Bildschirmrand.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Shithead: Hat jemand keine Tischkarten mehr, steht an seinen Karten „auf der Hand“. So sehen Handkarten nicht mehr aus wie verdeckte Tischkarten, die man nur einzeln aufdecken darf.',
          'Bis zur Enthüllung verraten Platz und Zähler nicht, wer Shithead geworden ist.',
          'Wer am Gerät weniger Bewegung eingestellt hat, sieht kein Konfetti. Die Zeremonie läuft dann ruhig ohne Zeitlupe.',
          'Am Handy steht im Ergebnisfenster kein kleines Tomatenzeichen mehr über den Punkten.',
          'Unter Updates steht ganz unten die genaue Version.',
        ],
      },
      {
        h: 'Behoben',
        items: [
          'Am iPhone klingen die Töne jetzt auch, wenn der Lautlos-Schalter an ist. Ausschalten geht über den Ton-Knopf im Spiel.',
          'Am Handy passen die Namen der Sounds im Ergebnisfenster ganz hinein.',
        ],
      },
    ],
  },
  {
    v: '2.2',
    date: '2026-11-23',
    title: 'Werfen und Tröten',
    groups: [
      {
        h: 'Neu',
        items: [
          'Das Reaktionsfenster hat drei Reiter: Reaktionen, Sounds und Werfen.',
          'Tomaten, Eier und Kackhaufen lassen sich auf andere am Tisch werfen, dazu Herzen und Hasen für die Netten. Alles landet direkt auf den Karten. Mit der Krone krönst du jemanden für ein paar Sekunden.',
          'Ein Tipp auf eine Gegnerkachel oder eine Zeile im Ergebnisfenster öffnet die Wurfleiste direkt für diese Person.',
          'Soundboard mit Tröte, Trommelwirbel, Uuuh, Applaus, Wah wah und Grillen. Alle am Tisch hören es, auch wer schon fertig oder raus ist.',
          'Würfe und Soundboard klingen nach echten Aufnahmen statt nach Computer.',
          'Im Ergebnisfenster gehen alle Reaktionen, Sounds und Würfe.',
          'Drei Reaktionen, Sounds oder Würfe gehen schnell hintereinander. Wer weiter spammt, wartet immer etwas länger, höchstens fünf Sekunden.',
          'Wer die Sounds nicht hören will, schaltet das Soundboard unter ⋯ ab. Die Symbole fliegen trotzdem.',
          'Die KIs werfen ab und zu zurück, krönen Sieger und tröten selten mit.',
          'Nach einem Wurf schließt sich die Auswahl, auf wen er geht, von selbst.',
          'Am Ende einer Partie führt „Zur Lobby“ zurück, etwa um ein anderes Spiel zu wählen.',
          'Bist du raus und spielen nur noch KIs, kann der Gastgeber gleich zur Lobby oder eine neue Partie starten.',
          'Schnautz: Nach 10 Sekunden startet die nächste Runde von selbst, am Ende der Partie nicht.',
          'Ein Tipp auf „verbunden“ zeigt Details zur Verbindung und wer gerade da ist.',
          'Ein Tipp auf den Raumcode oben öffnet die Einladung mit Code und Link zum Kopieren oder Teilen.',
          'Gibt es eine neue Version, erscheint oben ein Hinweis. Nach dem Neuladen geht es von selbst zurück an den Tisch. Spielt jemand noch mit altem Stand, sagt der Tisch Bescheid.',
        ],
      },
      {
        h: 'Zeitlimit',
        items: [
          'Dein Platz ist immer gelb umrandet. Bist du dran, leuchtet der Rand wie bei den anderen und pulsiert schneller, je knapper die Zeit wird.',
          'In den letzten fünf Sekunden tickt es.',
          'Läuft deine Zeit ab und die KI zieht für dich, siehst und hörst du das.',
        ],
      },
      {
        h: 'Besser',
        items: [
          'Mehr Töne: wenn du dran bist, bei Reaktionen, beim Austeilen und bei Meldungen.',
          'Wer dran ist, wird nur noch am Rand gelb, nicht mehr in der ganzen Fläche.',
          'Schnautz: Die Zahl der Karten im Stapel steht am Stapel und macht die Tischmitte nicht mehr größer.',
          'Schnautz am Handy: Die Leiste oben zeigt alle mit ihren Leben als Zahl und passt immer in eine Zeile.',
          'Am Handy steht „schwimmt“ nur an deinem Platz ausgeschrieben, sonst reicht das Zeichen.',
          'Bei „Tisch ansehen“ nach einer Runde stehen unten Ergebnis und nächste Runde, am Ende der Partie für den Gastgeber auch „Zur Lobby“.',
          'Am PC ist mehr Luft zwischen Gegnern, Tischmitte und deinem Platz.',
          'Der Einladungscode steht überall in klarer Schrift.',
          'Chat, Reaktionen und die laufende Uhr unterbrechen keine Animation und keine Kartenauswahl mehr.',
          'Am Handy geht der Ton zuverlässiger an, ein Tipp auf den Tisch reicht.',
          'Wackelnde Gegner springen im Karussell nicht mehr an den Rand.',
        ],
      },
      {
        h: 'Behoben',
        items: ['Meldungen aus dem Spiel legen sich nicht mehr über Regeln, Bestenliste, Verbindung oder Einladung.'],
      },
    ],
  },
  {
    v: '2.1.1',
    date: '2026-11-23',
    title: 'Luft im Verlauf',
    groups: [
      {
        h: 'Behoben',
        items: [
          'Viele lange Chatnachrichten an einem vollen Tisch konnten alle Gäste aus der Verbindung werfen. Wird es eng, zeigt der Verlauf jetzt einfach weniger alte Einträge.',
        ],
      },
    ],
  },
  {
    v: '2.1',
    date: '2026-11-23',
    title: 'Platz für alle',
    groups: [
      {
        h: 'Neu',
        items: [
          'Mehr Leute am Tisch, Schnautz mit bis zu acht und Shithead mit bis zu zehn.',
          'Shithead spielt ab sechs Leuten mit zwei Decks, auf Wunsch schon ab fünf.',
          'Bei vielen Gegnern stehen drei in der Mitte, die anderen schauen am Rand hervor. Wer dran ist, rückt in die Mitte. Wischen geht jederzeit, beim Loslassen springt es zurück.',
          'Zeitlimit pro Zug, voreingestellt sind 20 Sekunden, in der Tauschrunde doppelt so viel. Läuft die Zeit ab, zieht die KI einmal für dich. Je knapper es wird, desto schneller pulsiert dein Platz.',
          'Der Gastgeber legt in der Lobby fest, wie viele mitspielen. Freie Plätze lassen sich auf Wunsch mit KI füllen.',
          'Wer an den Tisch kommt, übernimmt einen KI-Platz. Das geht auch mitten in der Partie, samt Karten.',
          'Wer mitten in der Partie geht, wird zur KI und spielt unter dem eigenen Namen weiter. Wer zurückkommt, bekommt den Platz wieder.',
          'Bestenliste für jedes Spiel hinter dem Pokal oben, mit Medaillen für die ersten drei.',
          'Regeln direkt oben am Tisch, mit allen Sonderkarten auf einen Blick.',
          'Handkarten haben ein eigenes Zeichen aus drei gefächerten Karten.',
          'Zwei neue Reaktionen, 👏 und 🙈.',
          'Diese Seite mit allen Updates unter ⋯.',
        ],
      },
      {
        h: 'Shithead',
        items: [
          'Bei jedem neuen Stapel dürfen alle ihre 4er reinwerfen, auch wer gerade dran ist. Die Reihenfolge bleibt.',
          'Wer die vierte 4 reinwirft, macht eine Bombe und ist dran.',
          '8 aussetzen ist von Anfang an eingeschaltet.',
          'Vier Gleiche heißen jetzt überall Bombe.',
          'Gegner ohne Tischkarten zeigen ihre Handkarten groß, damit alle sehen, wie knapp es ist.',
          'Deine Tischkarten liegen über der Hand und rücken groß in den Fokus, sobald die Hand leer ist.',
          'In der Tauschrunde stehen die Gegner als große Kacheln oben, deine Karten sitzen unten wie im Spiel. Alle KIs tauschen gleichzeitig.',
        ],
      },
      {
        h: 'Schnautz',
        items: ['Wer die letzte Runde verloren hat, fängt an.'],
      },
      {
        h: 'Besser',
        items: [
          'Am Handy passen Startseite, Tisch und Lobby ohne Scrollen auf einen Bildschirm. Tisch eröffnen und Beitreten liegen hinter dem Knopf Spielen.',
          'Reaktionen und Chat liegen hinter runden Knöpfen am eigenen Platz.',
          'Ist der Chat offen, sagt er Bescheid, sobald du dran bist.',
          'Regeln, Bestenliste und Ergebnis sehen aus wie der Tisch.',
          'Wer dran ist, leuchtet direkt im Feld.',
          'KI-Mitspieler tragen ihr KI-Zeichen auch am Tisch.',
          'Meldungen und kurze Hinweise erscheinen mittig über der Spielfläche und verdecken weder Gegner noch deine Karten.',
        ],
      },
      {
        h: 'Behoben',
        items: [
          'Sprechblasen waren am Handy abgeschnitten oder ganz unsichtbar.',
          'Der Hinweis unter dem Stapel lag über den Karten.',
          'In der Tauschrunde flogen beim Antippen alle Karten noch einmal herein.',
          'Eine ausgewählte Tischkarte wurde auch bei den Gegnern markiert.',
        ],
      },
    ],
  },
  {
    v: '2.0',
    date: '2026-11-23',
    title: 'Neues Fundament',
    groups: [
      {
        h: 'Besser',
        items: [
          'Komplett neu aufgebaut, dadurch schneller und stabiler.',
          'Die Schriften kommen von dieser Seite selbst, nicht mehr von Google.',
          'Jede Änderung wird automatisch getestet, bevor sie online geht.',
        ],
      },
    ],
  },
  {
    v: '1.3',
    date: '2026-11-23',
    title: 'Shithead mit Biss',
    groups: [
      {
        h: 'Neu',
        items: [
          'Wer eine 4 hat, fängt an. Die anderen haben kurz Zeit, ihre 4er hinterherzuwerfen.',
          'Wer die fehlenden Karten zu vier Gleichen hat, darf sie jederzeit als Bombe einwerfen, auch außer der Reihe.',
          'Aufnehmen, Verbrennen und Bomben laufen sichtbar am Tisch ab.',
          'Übersicht der Sonderkarten neben dem Tisch.',
          'Reaktionen per Emoji und freche Sprüche zum Ergebnis.',
        ],
      },
    ],
  },
  {
    v: '1.2',
    date: '2026-11-23',
    title: 'KI am Tisch',
    groups: [
      {
        h: 'Neu',
        items: [
          'KI-Mitspieler für freie Plätze, die selbst spielen und ab und zu im Chat sticheln.',
          'Karten fliegen sichtbar über den Tisch.',
          'Punkteleiste oben mit Leben und Siegen.',
        ],
      },
    ],
  },
  {
    v: '1.1',
    date: '2026-11-23',
    title: 'Shithead',
    groups: [
      {
        h: 'Neu',
        items: [
          'Shithead als zweites Spiel, wählbar in der Lobby.',
          'Tauschrunde vor dem Start, offene und verdeckte Tischkarten, blind spielen am Ende.',
          'Sonderkarten 2, 3, 7, 8 und 10, einzeln an- und abschaltbar.',
        ],
      },
    ],
  },
  {
    v: '1.0',
    date: '2026-11-23',
    title: 'Schnautz online',
    groups: [
      {
        h: 'Neu',
        items: [
          'Schnautz im Browser für zwei bis vier Leute. Tisch eröffnen, Link schicken, losspielen.',
          'Leben zum Verlieren, schwimmen nach dem letzten, Feuer mit drei Assen.',
          'Geber bekommt auf Wunsch ein zweites Blatt, klopfen beendet die Runde.',
          'Chat am Tisch, Töne und Wiedereinstieg nach einem Verbindungsabbruch.',
        ],
      },
    ],
  },
];
