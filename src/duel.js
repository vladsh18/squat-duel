// Match rules, kept apart from the page so they can be tested.
export const DUEL = Object.freeze({ lengths: [30, 60, 90], defaultLength: 60, suddenSecs: 15, countdownSecs: 3 });

// Called when time runs out. `scored` says whether anyone did a correct squat in
// the round that just ended; without it two resting players would tie forever.
export function verdict(a, b, scored){
  if (a !== b) return { winner: a > b ? 0 : 1 };
  return scored ? { sudden: true } : { draw: true };
}
