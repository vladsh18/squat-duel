// Decides what is worth saying while two players get into place. Tracking flickers, and people
// need a moment to do what they just heard, so most of the time the answer is: nothing.

const STEADY = { ok: 500, cut: 1200, gone: 1200 };   // how long something has to be so before it counts
const ROOM = 5000;                                   // between two instructions
const REMIND = 12000;                                // the same one again, then after twice as long, and so on
const NEEDS = { gone: 'enter', cut: 'stepBack' };

export class Coach {
  constructor(){
    this.players = [0, 1].map(() => ({ is: '', sees: '', since: 0, told: '', toldAt: -Infinity, times: 0, owed: false }));
    this.saidAt = -Infinity; this.still = false; this.low = { at: -Infinity };
  }
  // see: for each player 'ok', 'cut' (only part of the body is in view) or 'gone'. low: who stood bent
  // while being measured, or null. say(key, who) returns whether the line was spoken; if not, it is asked again.
  look(now, see, low, say){
    this.players.forEach((p, i) => {
      if (see[i] !== p.sees) Object.assign(p, { sees: see[i], since: now });
      if (p.sees === p.is || now - p.since < STEADY[p.sees]) return;
      p.is = p.sees; p.times = Math.min(p.times, 1);
      if (p.is !== 'ok') this.still = false;
    });
    if (this.players.every(p => p.is === 'ok')){
      if (!see.every(s => s === 'ok')) return;
      if (low !== null){ if (now - this.low.at > REMIND && say('tall', low)) this.low.at = this.saidAt = now; }
      else if (!this.still && say('still')){ this.still = true; this.saidAt = now; }
      if (this.still) this.players.forEach(p => { p.owed = false; });
      return;
    }
    // from there nobody can see the screen, so whoever steps back hears when it is enough
    const done = this.players.findIndex(p => p.is === 'ok' && p.owed);
    if (done >= 0){ if (say('wait', done)){ this.players[done].owed = false; this.saidAt = now; } return; }
    if (now - this.saidAt < ROOM) return;
    const who = this.players.findIndex(p => NEEDS[p.is] && p.sees === p.is
      && (p.told !== NEEDS[p.is] || now - p.toldAt >= REMIND * 2 ** (p.times - 1)));
    if (who < 0) return;
    const p = this.players[who], key = NEEDS[p.is];
    if (say(key, who)) Object.assign(p, { times: p.told === key ? p.times + 1 : 1, told: key, toldAt: now, owed: key === 'stepBack' }), this.saidAt = now;
  }
}
