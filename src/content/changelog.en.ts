/*
 * English twin of changelog.ts, starts with 2.25.0. Older releases are left out here, there was no English app before
 * (a0, 24.12.2026), the German list stays complete. Every new release needs its entry, lang-twins.test.ts checks that.
 */
import type { Release } from './changelog';

export type { Release };

export const CHANGELOG: readonly Release[] = [
  {
    v: '2.46.0',
    date: '2026-12-31',
    title: 'Fair warning',
    groups: [
      {
        h: 'At the table',
        items: [
          'Ding Dong Ditch ends after 900 cards and Ludo after 200 rounds. You now get a warning shortly before, and the results say why it stopped.',
          'If your time runs out on home time or an extra helping in Greedy Guts, somebody else gets it at random and never you.',
          'When you burn the pile with a 10 in Shithead, it now says that you go again.',
          'For coins, a card you draw in Draw Four goes right down if it fits. The table now tells you so.',
          'In Draw Four and Last Card, the button for your call only shows up when you can actually play a card.',
          'While somebody else rolls in Yacht, the line below now makes clear how far you are from your own bonus.',
          'The Yacht settings now give the time per roll as “about 30 s”. It is shorter in the first round and longer when you score.',
          'If the AI played for you while you were away, you now find out when you come back.',
          'In Draw Four you can now catch each other. Forget to call before your last card and you only draw two penalty cards if somebody notices and taps “Catch!”. You can turn it off in the settings.',
          'You can now play “Wild” in Draw Four for coins, too.',
          'If you play in German, jacks and queens now show B and D on the cards. In English they stay J and Q.',
          'In a game show, Ludo is now played with two pieces each so it does not take as long. Outside the show, your own setting stays.',
          'When only AIs are left in a game show, the only button there is “Fast-forward”. That row can no longer end the game by accident.',
        ],
      },
    ],
  },
  {
    v: '2.45.0',
    date: '2026-12-31',
    title: 'The AI steps in',
    groups: [
      {
        h: 'Draw Four',
        items: [
          'A new switch called “Wild”: twice as many cards, plus “Clean sweep”. It takes all your cards of one color to the discard pile. It works with friends and at open tables, just not for coins yet.',
          'Only another +4 now goes on a +4. A +2 in the color that was picked is no longer enough.',
        ],
      },
      {
        h: 'At the table',
        items: [
          'When someone is offline and turns are timed, the app now says that the AI is about to play. It used to say the game is waiting, which was only true without a turn timer.',
          'If the host does not want to wait, the AI now makes exactly the move it would make when time runs out. In some games it used to be a worse one. The button now says “Don’t wait”.',
          'If you were away for a while, it no longer says that the AI played for you just once.',
          'When someone challenges you to a rematch after your win, your button still says “New game”. If you already tapped it, you stay ready and the rematch counts as accepted.',
          'In a game show, Shock now lasts just one half.',
          'Playing alone with the AI at an open table for coins? Your table now stays open and others can join. That game has no stake and does not count for them. The next one is for coins.',
          'If you double-tap by accident in Greedy Guts, you still draw only one card.',
          'In Yacht and Shock you can only roll again once your dice have landed. A second tap no longer throws away a roll you never saw.',
          'On an Ace in Shithead you now see exactly what can still be played, instead of “Ace or higher”. When swapping, you see which cards are strong at your table.',
          'In the app, Shock now shows what your roll is worth while you are still deciding. If you get lids, it says which roll they are for.',
          'If you hold a black card in Draw Four, the hint now tells you so instead of only telling you to draw. The result says that the points were left in hand. In Last Card they are now called penalty points.',
        ],
      },
      {
        h: 'Fixed',
        items: [
          "Settings that don't work with coins at stake can no longer be picked there. In Draw Four, rounds quietly jumped back to one.",
          'When a round of Draw Four or Last Card ends because too many turns have been played, the table now announces it in time. In the app, a hint counts down to the end. The result says why it is over.',
          'If you win in Shithead, the result no longer shows a line that sounds as if the game were still going.',
          'If you leave after a game has ended, it no longer says that the AI keeps playing for you. If only the AI is left at the table, you leave without being asked.',
          'In Schnautz, no hint covers the cards anymore when someone has 31 or three aces.',
        ],
      },
    ],
  },
  {
    v: '2.44.0',
    date: '2026-12-30',
    title: 'Show your colors',
    groups: [
      {
        h: 'New game',
        items: [
          'Draw Four is here, with 108 cards in four colors. Play a card with the same color, the same number or the same symbol. The first to get rid of them all wins.',
          'Someone drops a draw card right in front of you? Put one of your own on top and the next person draws the whole lot.',
          'You have to call out when you play your second-to-last card. Sleep through it and you draw two cards as a penalty.',
          'Whoever holds the most points at the end is the Straggler. Among friends there are extra rules, like swapping hands on every seven.',
        ],
      },
      {
        h: 'Coins',
        items: [
          'If someone ends a game for coins for everyone, everybody still playing now gets their full stake back. Only the person who ended it loses theirs. With just two people the other one still wins.',
        ],
      },
      {
        h: 'Fixed',
        items: [
          'Going back to your table, canceling and trying again right away now works without a detour.',
          'With a code or an invite you can now also join a private table that you once found in the list.',
          'In Ding Dong Ditch, the table no longer freezes from the second game on, and every card flips again before you can see it.',
          'In Ludo, only the last place of the second game ends up on the sofa now, not the one from the first game too.',
        ],
      },
    ],
  },
  {
    v: '2.43.0',
    date: '2026-12-29',
    title: 'Home first',
    groups: [
      {
        h: 'Ludo',
        items: [
          'Places now go by pieces home first, and only a tie comes down to spaces moved. So one piece home beats two that almost made it.',
          'Ludo now has its own sounds and its own music. Get kicked out and you hear the boot, make it home and you flop onto the sofa.',
          'There is now a painted sofa waiting for the Homebody. At the end they get their own little tune, to cheer them up or wind them up.',
        ],
      },
    ],
  },
  {
    v: '2.42.0',
    date: '2026-12-28',
    title: 'Make some room!',
    groups: [
      {
        h: 'Ludo',
        items: [
          'With seven or eight people, the pieces are a bit smaller and no longer sit on top of each other. That makes it easier to see who you can kick out.',
        ],
      },
      {
        h: 'Sound',
        items: ['Even if you switch games really quickly, the right music now plays straight away.'],
      },
    ],
  },
  {
    v: '2.41.0',
    date: '2026-12-28',
    title: 'Ludo',
    groups: [
      {
        h: 'New game',
        items: [
          'Ludo is here, the first board game around. You roll, run your pieces around the board and kick out anyone standing in your way. The first to get every piece home wins.',
          'The board grows with you. From 2 to 8 people, everyone has their own gate and their own home. Whoever gets the least far is the Homebody.',
          'Among friends you can make it harder. Nobody overtakes at home any more, kicking out is a must, or nobody gets going without a six.',
        ],
      },
      {
        h: 'Coins',
        items: [
          'Ludo works for coins too. Then you always have to kick, no going easy on anyone.',
          'The stake in Ding Dong Ditch is now always 100 coins.',
        ],
      },
      {
        h: 'Names',
        items: ['Names now only have letters, digits, spaces and hyphens. Emojis and other symbols drop out.'],
      },
    ],
  },
  {
    v: '2.40.0',
    date: '2026-12-28',
    title: "Credit where it's due",
    groups: [
      {
        h: 'At the end of the game',
        items: [
          'Greedy Guts, Ding Dong Ditch, Rummy and Last Card now put the winner up in big letters. Last place keeps its title and the teasing, just smaller.',
          'In Durak and Shithead the loser is still the star of the show. If you won, it now says so anyway.',
          'If you go under in the same round in Thirty-One, you now share the place in the results too.',
          'In the app, the AI in Shock and Greedy Guts now saves its teasing until the outcome is actually on screen. In return, the result comes up faster.',
        ],
      },
      {
        h: 'Game show',
        items: ['When the host takes a game off the wheel, your vote for it is free again.'],
      },
      {
        h: 'Sound',
        items: [
          'If the music in the app goes missing after a call or the silent switch, it now tries to start again by itself. Turning the sound off and on again gives it a completely fresh start.',
        ],
      },
      {
        h: 'Tidied up',
        items: ['The lines above your hand are shorter, even with eight people and long names.'],
      },
    ],
  },
  {
    v: '2.39.0',
    date: '2026-12-28',
    title: 'No rush',
    groups: [
      {
        h: 'Game show',
        items: [
          'Nothing starts by itself after the wheel. You see the game, read the rules, change what you do not like and get ready. It only begins when the host starts it.',
          'You can vote before the very first game.',
          'The host can take games off the wheel, two have to stay. You can also change how many games the show has while it is running.',
        ],
      },
      {
        h: 'Greedy Guts',
        items: [
          'On your turn you take card after card until you are full or toast. Only then is the next person up.',
          'Prefer one card at a time? Turn on the special rule “One card each”.',
        ],
      },
      {
        h: 'Ding Dong Ditch',
        items: [
          'Every ring gets an answer. Too slow? You see who was faster and by how much. Rang at the wrong time? You see what was really on the table.',
          'The AI gives you a fair chance at the bell, even when several of them are at the table.',
          'When the table has just been cleared, ringing too late costs you no cards, even if the next one lands at that very moment.',
        ],
      },
      {
        h: 'Tidied up',
        items: [
          'In Sneak Peek, the app now waits with the result of the round until you have had time to read “Kamikaze” and the drop from 100 to 50.',
        ],
      },
    ],
  },
  {
    v: '2.38.0',
    date: '2026-12-27',
    title: 'Ding Dong Ditch',
    groups: [
      {
        h: 'New game',
        items: [
          'Ding Dong Ditch is here. You take turns flipping cards with pizzas, parcels, cats and boots. When there are exactly five of a kind, hit the bell. The fastest finger takes everything that is face up.',
          'Your time starts when the card shows up on your own device, so a slow connection costs you nothing.',
          'Rang at the wrong time? Everyone else gets a card from you. Whoever has the fewest at the end is the Doormat.',
        ],
      },
      {
        h: 'Coins',
        items: ['Ding Dong Ditch works for coins too, with at least 10 piles.'],
      },
      {
        h: 'Cosmetics',
        items: [
          'There is a new thing to throw, a ball of yarn. It does not fly, it rolls right across the table and trails a thread behind it.',
        ],
      },
    ],
  },
  {
    v: '2.37.0',
    date: '2026-12-27',
    title: 'Alone against the AI',
    groups: [
      {
        h: 'Game show',
        items: [
          'The party as a game show works even if you are the only person at the table. The AI then collects stars like a person, gets bonus stars and might just snatch the evening from you in the finale.',
          'As soon as a second person sits down, the AI plays just for fun.',
        ],
      },
      {
        h: 'Coins',
        items: [
          'You can play Greedy Guts for coins, too. Only games to 100 points stay just for fun, they would be over too quickly.',
        ],
      },
      {
        h: 'Sounds',
        items: [
          'Greedy Guts has its own music and its own sounds. Every card you flip gets a loud munch, one step higher with each new number. From the third on a drum joins in, and when you are toast, you get a burp.',
          'Last Card has its own music and its own sounds, too. The last card comes with a knock, and if you have to draw a whole pile, you will hear it.',
        ],
      },
    ],
  },
  {
    v: '2.36.0',
    date: '2026-12-27',
    title: 'Forgot something?',
    groups: [
      {
        h: 'Two new games',
        items: [
          'Last Card is here. With up to four people you play with 32 cards, from five on with twice as many.',
          'On a 7, the next person draws two cards, unless they play a 7 themselves. Then the penalty moves on and grows. An 8 makes someone sit out, a Jack calls a suit.',
          'Call “Last card” before you’re down to one card, or right after. Sleep through it and you draw two. Whoever has the most points at the end is the Hamster.',
          'There are seven extra rules and games over several rounds.',
          'Greedy Guts is here, a card game for everyone who can’t stop. Take card after card, every new number scores. If one shows up twice, your whole round is gone.',
          'Seven different numbers clean up. Hidden in between are special cards that send others home or give them an extra helping.',
          'Whoever gets the least is the Crumb.',
        ],
      },
      {
        h: 'At the table',
        items: [
          'The leaderboard now only shows the result of a game once it has been revealed at the table.',
          'If you picked “One game” in the app, nobody votes on the game in the lobby any more.',
          'Big messages in the app have more symbols of their own, for example for first place and for the rematch.',
        ],
      },
    ],
  },
  {
    v: '2.35.0',
    date: '2026-12-27',
    title: 'It’s showtime',
    groups: [
      {
        h: 'Party',
        items: [
          'Your party is now a game show with 3, 5 or 7 games. The wheel decides what comes next, and every vote makes a slice bigger.',
          'After each game the top three places earn stars. With two or more people at the table, the AI gets none. Anyone who joins later starts with the lowest star count at the table.',
          'The finale adds up to three extra stars, for example for the crowd favorite or for the unluckiest person of the night. So even last place still has a shot.',
          'The host can spin again once per show. Sneak Peek and Yacht are shorter in the show.',
          'The wheel and the podium are in the app. If you’re playing on the website, you still join in and earn stars.',
          'If you’d rather play without the wheel and the finale, choose “You pick”. Then everything works as before.',
        ],
      },
      {
        h: 'New game',
        items: [
          'Rummy is here, with 110 cards and six jokers. Build runs and sets, add to everyone else’s and swipe their jokers.',
          'Your first meld needs 30 points. Until you discard, you can take back everything from your turn and rebuild it.',
          'If you play several rounds, whoever loses one gets a donkey dropping at their seat. Right where everyone can see it.',
          'Whoever is left holding the most points is the Pack Mule. There are extra rules, up to five rounds and an AI that hates carrying cards as much as you do.',
        ],
      },
      {
        h: 'New to throw and show',
        items: [
          'Three new things to throw, a bomb, a leather dice cup and a donkey hat that goes straight on the head.',
          'Two new reactions with burning aces and a joker, plus two new jester avatars.',
          'Dice from outer space and the “Sneak Peek” card back, a magnifying glass on graph paper.',
          'The drum roll is now a whoopee cushion. And ice dice finally sound like ice.',
        ],
      },
      {
        h: 'At the table',
        items: [
          'Durak has a new extra rule, cheating. Play what doesn’t fit and hope nobody notices. If someone taps the fishy card, you’re busted. Never when coins are at stake.',
          'If you restart in the middle of a game and the host drops out after that, tonight’s ranking now survives.',
          'If someone loses their connection during a game for coins, what everyone else saw now counts. Before, stakes often just came back even though somebody had won.',
          'If the host closes the table in the middle of a game for coins, their stake is gone and everyone else gets ranked. Before the deal, everyone gets their stake back.',
          'When only AIs are left in Durak or Shithead, they no longer go round in circles forever.',
        ],
      },
    ],
  },
  {
    v: '2.34.0',
    date: '2026-12-26',
    title: 'Put a lid on it',
    groups: [
      {
        h: 'New game',
        items: [
          'Shock is here, a dice game from Cologne with three dice, a cup and 13 lids that nobody wants.',
          'Whoever starts sets how many rolls everyone gets. The last roll stays under the cup, even for you.',
          'Then all the cups go up one by one. The lowest roll takes as many lids as the highest one is worth. Three ones means all of them at once.',
          'Two halves, then the final. With seven or eight people one half is enough. Whoever loses in the end is the Lidhead.',
          'Plus six extra rules, from the 1-2-4 to flipped sixes. With its own music, its own sounds and an AI that sometimes stands too early.',
        ],
      },
      {
        h: 'Stakes',
        items: [
          'Playing for coins now means pay first, then deal. Cards and dice come out as soon as every stake is in the pot. That usually takes just a few seconds.',
          'You can see who has already paid in and who the table is still waiting for.',
          'If the host calls the game off before anything is dealt, everyone gets their stake back.',
        ],
      },
      {
        h: 'At the table',
        items: ['The dice cup now matches your dice, in Yacht and in Shock. Everyone at the table can see it.'],
      },
    ],
  },
  {
    v: '2.33.0',
    date: '2026-12-27',
    title: 'House rules',
    groups: [
      {
        h: 'Rules',
        items: [
          '16 new house rules across all five games. They start switched off, so you only turn on what you want to argue about later.',
          'Thirty-One gets “Only one swims”, “Under 21 pays too” and “No passing”. For everyone who found it too friendly so far.',
          'In Shithead, a 9 reverses the direction. And if you dare, play the top card of the deck blind.',
          'Durak works with 24, 36 or 52 cards. If you like, only neighbors add cards and the first attack is 5 cards at most. You can also just show a trump to transfer and swap the lowest trump.',
          'Sneak Peek can run four rounds instead of target points. Blind swaps also work between two other people. Call wrong and you start the next round with five cards.',
          "In Yacht, you can save the rolls you don't use. You get 5 extra points if a Full House, a straight, Four of a Kind or Yacht lands on the very first roll. Or flip it all, then the fewest points win.",
        ],
      },
      {
        h: 'At the table',
        items: [
          "Open tables now seat 6 at most. With friends it's still 8.",
          'Go ahead and celebrate with your phone in hand: In Yacht, shaking only rolls again once you have held or released a die after the roll. A tap on the cup rolls as always. And a Yacht that counts stays on the table.',
        ],
      },
    ],
  },
  {
    v: '2.32.0',
    date: '2026-12-25',
    title: 'As promised',
    groups: [
      {
        h: 'Rules',
        items: [
          'In eleven spots the game did something other than what the rules said. Now both stick to it.',
          "Take over an AI's seat in Shithead or Durak after it has already finished and you no longer get its crown. Sitting down is not an achievement.",
          'If two of you are dealt 31 or Fire in Thirty-One, it counts for both.',
          "If you've called in Sneak Peek and you're protected, you can't snap any more either. Fair is fair.",
          'With “Forced joker” on, you can only call what you may also score in Yacht.',
          'In every game, the rematch duel goes to whoever finishes higher.',
        ],
      },
      {
        h: 'At the table',
        items: [
          'New setting for Shithead and Sneak Peek: 5 seconds to throw in and to snap. Handy with VoiceOver or with one hand still in the snacks.',
          "The “To lobby” button is now called “Other game”. Because that's what it does.",
          'After a round of Sneak Peek, whoever called is on top. Places come when the game is over.',
          'The card back without a design of its own is brighter, with a bold diamond pattern. It no longer gets lost on the table. Designs you picked stay as they are.',
          'With “Calm” on, a ring in Thirty-One shows which card was just swapped.',
          'In Legacy you can finally read it when someone in Sneak Peek got it wrong. It used to be white on almost white.',
          'VoiceOver tells you when someone in Sneak Peek gets their hands on your cards.',
          'On the result sheet, you can now throw with a keyboard and VoiceOver, too. With a zoomed display, all reactions fit there.',
        ],
      },
      {
        h: 'Coin tables',
        items: [
          'If a game of Sneak Peek is called off, the points of the whole game count, not just the cards of the last round.',
        ],
      },
    ],
  },
  {
    v: '2.31.0',
    date: '2026-12-25',
    title: 'Read the rules',
    groups: [
      {
        h: 'Rules',
        items: [
          'We checked the rules against the game, line by line. A few spots were nonsense, now you only have each other left to argue with.',
        ],
      },
      {
        h: 'At the table',
        items: [
          'Sneak Peek now tells you which card someone looks at or swaps. Remembering it is still your job.',
          "If someone in Sneak Peek snaps your last card while you're holding one from the discard pile, the table no longer gets stuck. You just put it back.",
          'Leaving and coming right back no longer resets your clock. Nice try.',
          'On small iPhones and with a zoomed display, the table now fits the whole screen.',
          'A new AI says hello in the lobby again. For two weeks it thought it was too good for that.',
          'Hit someone with a throw at a full table and their tile shakes where it stands. It used to jump to the edge.',
          "With “Calm” on, it's really calm now, even shiny card backs hold still.",
          'VoiceOver tells you when the AI passed for you and when you suddenly became the host.',
        ],
      },
      {
        h: 'Coin tables',
        items: [
          "If the game starts while you're still deciding whether to leave, we ask again. Your stake no longer vanishes without a warning.",
          'If two people finish Durak at the same time, both get the same place, even if the table breaks up afterwards.',
        ],
      },
      {
        h: 'Opening and joining',
        items: [
          "No network while opening a table? After a few seconds the waiting screen tells you what's wrong.",
          'If a table still runs an older version, the app now says so instead of blaming the network.',
        ],
      },
      {
        h: 'Names and data',
        items: [
          'The swear filter knows more words and more tricks. In return, Nazım and a Czech “snažit” now get through.',
          'If you play without coins, nobody at the table gets your account ID anymore, not even at the end of a game.',
        ],
      },
    ],
  },
  {
    v: '2.30.0',
    date: '2026-12-25',
    title: 'Cards on the table',
    groups: [
      {
        h: 'Coin tables',
        items: [
          "The server now checks which account sits in which seat. No more showing off with someone else's coins.",
          'If a stake does not come through, the AI takes over that seat and everyone else plays on in peace.',
          'If the server has a hiccup, the table waits and tells you so. Nobody gets kicked out over that anymore.',
        ],
      },
      {
        h: 'At the table',
        items: [
          'Going from the lobby into a game of Durak or Sneak Peek, the app now also announces who starts and what is trump.',
          'In Shithead, the buttons for fours and bombs now sit in the middle in the app and “Play” stays on the right, even for nervous thumbs.',
        ],
      },
      {
        h: 'Memory',
        items: [
          'At the table, the lobby music now clears its spot too. Back in the lobby it picks up right where it was.',
        ],
      },
      {
        h: 'English',
        items: ['If you play in English, the updates and “Report or block” are now in English too.'],
      },
    ],
  },
  {
    v: '2.29.7',
    date: '2026-12-24',
    title: 'Tidied up',
    groups: [
      {
        h: 'At the table',
        items: [
          'Long games now need a lot less memory, Pasch most of all. The dice never used to clean up after themselves.',
        ],
      },
      {
        h: 'Shithead',
        items: [
          'At the end of the game, the pile at the seat now fades out softly. It used to vanish all at once, and nobody tidies up that fast.',
        ],
      },
    ],
  },
  {
    v: '2.29.6',
    date: '2026-12-24',
    title: 'In black and white',
    groups: [
      {
        h: 'Privacy',
        items: [
          'The privacy page now says more clearly what we store about coin games and how long an open table stays stored.',
        ],
      },
    ],
  },
  {
    v: '2.29.5',
    date: '2026-12-24',
    title: 'No fine print',
    groups: [
      {
        h: 'Coin tables',
        items: [
          'If you want to leave in the middle of a game, it now says what that will cost you. No more claiming you had no idea.',
          'If you took back your “Ready” while alone at the table, a single tap starts the game again.',
        ],
      },
    ],
  },
  {
    v: '2.29.4',
    date: '2026-12-24',
    title: 'Alone with the AIs',
    groups: [
      {
        h: 'Coin tables',
        items: [
          'If it is just you and the AIs at a coin table, the game starts again. Coins only go in once someone else is playing too.',
        ],
      },
    ],
  },
  {
    v: '2.29.2',
    date: '2026-12-24',
    title: 'Play nice',
    groups: [
      {
        h: 'At the table',
        items: [
          '“Report or block” is now in the menu at every table, private ones included. If the host blocks someone in the lobby, that person is out right away.',
          'When it is your turn, a quip never covers the pile anymore. If there is no room, it stays away.',
        ],
      },
    ],
  },
  {
    v: '2.28.1',
    date: '2026-12-23',
    title: 'Finish the game first',
    groups: [
      {
        h: 'New versions',
        items: [
          'If a new version comes out in the middle of a game, guests get to finish first. The reload comes after that.',
          'If the table is still on an older version than you, it now says when you can get back in.',
        ],
      },
    ],
  },
  {
    v: '2.28.0',
    date: '2026-12-23',
    title: 'Back again',
    groups: [
      {
        h: 'Back to the table',
        items: [
          'If your phone has closed the app, it takes you back to your table, as host and as guest. If you are quick enough, the game goes on right where it was.',
          'If the host was gone for a long time and someone took over, they come back as a guest to their old seat.',
          'If a game ends while you are away for a moment, its result still counts for you as soon as you are back.',
        ],
      },
      {
        h: 'Little things',
        items: [
          'Blocked words no longer get through the chat during a game either. A blocked name now stays out at private tables too.',
          'If the connection is gone, the app tells you that your tap did not go through.',
          'If sound is off in the app, your own music just keeps playing.',
          'Long names and texts are no longer cut off in the middle of an emoji.',
        ],
      },
    ],
  },
  {
    v: '2.27.0',
    date: '2026-12-23',
    title: 'No spoilers',
    groups: [
      {
        h: 'End of the game',
        items: [
          'In Durak and Shithead, whoever finishes with the very last move gets their place and crown with the reveal. Before, the loser was already clear while the last cards were still flying in slow motion.',
          "In Shithead the old Shithead's tile no longer gives away too early whether the title moves on.",
          'In the Legacy design the result sheet now frames your own line all the way around.',
          'A double tap on “New game” or “Rematch” only counts once. Before, the second tap could hit “Don’t wait” or “To lobby”.',
        ],
      },
      {
        h: 'Little things',
        items: [
          'Long speech bubbles leave points, lives and card counts visible. If a bubble does not fit below the tile, it sits on top of it and carries the name.',
          'When a red notice pops up, a taunt makes room for it or waits a moment instead of being half covered.',
          'On small phones the Bito message in Durak shows the whole sentence, even with long names.',
          'The app no longer announces a new version when there is nothing to load.',
          'Opening a new table in the app no longer changes the old one by accident.',
          'Many English texts at the table read more smoothly, and some rules are explained more precisely.',
        ],
      },
    ],
  },
  {
    v: '2.26.6',
    date: '2026-12-15',
    title: 'True colors',
    groups: [
      {
        h: 'Cosmetics',
        items: [
          'Quick phrases from the app show the color of their rarity at the table, in the speech bubble and in the log.',
          'New pictures for the Throne and Royal avatars. The fireworks have a new animation and a sound that bangs with every pop.',
          'The ice dice freeze shorter and more subtly. Only the first roll of a turn shows the full frost, after that it just glitters briefly.',
          'Vinyl and Vinyl dark are now one deck that dims its paper by itself when the design is dark.',
        ],
      },
      {
        h: 'Little things',
        items: [
          'When several people talk at once, a speech bubble only moves aside or appears shortly after at its place, instead of sliding onto the middle of the table. Bubbles always stay on the table.',
          'On the result sheet on phones long names stay fully readable, even when signs and stats share the same line.',
        ],
      },
    ],
  },
  {
    v: '2.26.4',
    date: '2026-12-15',
    title: 'Polish',
    groups: [
      {
        h: 'Little things',
        items: [
          'On phones the reactions in the menu sit centered, even when there are only a few.',
          'On the result sheet on phones ten reactions now sit in two rows with bigger buttons instead of squeezed into one.',
          "In Sneak Peek the caller's cards on the result sheet no longer cover their score line, it wraps neatly beside them.",
          'On large screens the log can now be reached with the keyboard and scrolled with the arrow keys.',
        ],
      },
    ],
  },
  {
    v: '2.26.3',
    date: '2026-12-15',
    title: 'Colorful again',
    groups: [
      {
        h: 'Cosmetics',
        items: [
          "Crowns, heaps, the fool's cap, the trophy and the handshake are colorful at the table again, as pictures instead of ink. All other signs are the emojis from before.",
          'The app has new things to throw (melon, shooting star, pumpkin), the gong sound and the 🫢 reaction. Their landings show on the website too. The avatars have fresh colors.',
          'If you equipped more reactions, throws or sounds in the app, every menu now holds up to 12 reactions and 8 throws and sounds each, neatly in two rows.',
        ],
      },
      {
        h: 'Little things',
        items: [
          'The result sheet fits eight people with long names on a phone without scrolling. Names behind the premium seal are no longer cut off and in Thirty-One the chat button no longer sits on your own pill.',
          'On the result sheet on small phones the six sounds now fit completely.',
          'In Sneak Peek the “open” tag on small cards no longer covers the value in the corner.',
          'In Yacht a long shake rolls only once, and shaking again right after the landing rolls reliably. Dice fall off the table much less often.',
        ],
      },
      {
        h: 'App',
        items: [
          'In the app, people from the website and AIs show the standard cards at the table instead of your equipped cards.',
        ],
      },
    ],
  },
  {
    v: '2.26.2',
    date: '2026-12-14',
    title: 'In ink',
    groups: [
      {
        h: 'Cosmetics',
        items: ['Crowns, heaps, caps and the other status signs are now single-color ink signs and fit every design.'],
      },
      {
        h: 'Little things',
        items: [
          'In Yacht the AI lines in the log show up in your language right away, even if the host uses another one.',
          'In the swap round with a time limit, the clock on small phones no longer crowds the card count of the others.',
          'In the Legacy design the small line under the names on the result sheet is now easy to read.',
        ],
      },
    ],
  },
  {
    v: '2.26.1',
    date: '2026-12-14',
    title: 'New faces',
    groups: [
      {
        h: 'Cosmetics',
        items: [
          'New among the avatars are the throne, six figures and a legendary lion.',
          'Plus five reactions, namely 😱, 👻, 🍿, 😈 and 🐐.',
          'Rare reactions and dice stay calm, no wobble and no shine.',
          'The leaderboard shows place badges instead of medals, and the crown is drawn in ink.',
        ],
      },
      {
        h: 'App',
        items: ['In the app 15 items are now common instead of free, and at first only the tomato is ready to throw.'],
      },
    ],
  },
  {
    v: '2.26.0',
    date: '2026-12-14',
    title: 'Now in English too',
    groups: [
      {
        h: 'English',
        items: [
          'The table now speaks English too, in the app when it is set to English.',
          'Quick phrases and AI lines show up in everyone’s own language, even when German and English are mixed at one table.',
        ],
      },
      {
        h: 'Cosmetics',
        items: [
          'New avatars from the app: 20 simple figures for everyone, plus emoji figures with rarity.',
          'The AI has its own face now, a little robot at its seat and in the lobby.',
          'Whatever you leave behind in the app is missing at the table too. If a tab is empty, a short hint tells you where to pick something.',
          'The Legacy design is available in the app once you have equipped it.',
          'VoiceOver reads out the Premium crown next to the name.',
        ],
      },
      {
        h: 'App',
        items: ['In the app, the list of open tables shows the host’s figure.'],
      },
      {
        h: 'Sounds',
        items: [
          'Knocking and burning sound new.',
          'The app can turn the table music down or pause it, for example during an announcement.',
        ],
      },
      {
        h: 'Little things',
        items: [
          'In the Legacy design the “open” tag on Sneak Peek cards is fully readable again.',
          'In the swap round on phones the carousel takes over when the opponents’ tiles would get too tight.',
        ],
      },
    ],
  },
  {
    v: '2.25.0',
    date: '2026-12-14',
    title: 'Back to private',
    groups: [
      {
        h: 'Open tables',
        items: [
          'An open table goes private again as soon as no strangers are sitting there anymore.',
          'A stranger is only someone who joins from the list of open tables. Whoever comes with a code or invite belongs to your crew, even after a short dropout.',
        ],
      },
      {
        h: 'Cosmetics',
        items: ['With Premium you wear a little crown next to your name at the table and in the results.'],
      },
      {
        h: 'App',
        items: ['When joining, the app shows its own waiting screen, light or dark.'],
      },
    ],
  },
];
