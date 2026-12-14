/* Englischer Zwilling von prefs.ts (Weg A). */

export const PREFS_TEXT = {
  title: 'Controls',
  lead: 'Only applies on this device.',
  calm: 'Calm',
  calmSub: 'Less motion at the table, all text stays',
  calmOpts: [
    ['auto', 'Like device'],
    ['on', 'On'],
    ['off', 'Off'],
  ],
  drag: 'Drag cards',
  dragSub: 'Slide cards onto the pile with your finger, tapping always works',
  zones: 'Show drop zones',
  zonesSub: 'Shows where letting go counts while dragging',
  zoom: 'Pinch to zoom',
  zoomSub: 'Off so nothing slips while playing. Turn it on if you want bigger text',
  dragSame: 'Drag matching cards',
  dragSameSub: 'In Shithead, dragging without a selection brings all matching cards along',
  haptic: 'Vibration',
  hapticSub: 'A short buzz when something happens to you',
  shake: 'Shake to roll',
  shakeSub: 'In Yacht, shake your phone two or three times and the dice fly',
} as const;
