// Decides what is worth saying while two players get into place. Tracking flickers, and people
// need a moment to do what they just heard, so most of the time the answer is: nothing.

const STEADY = { ok: 500, cut: 1200, gone: 1200 };   // how long something has to be so before it counts
const ROOM = 5000;                                   // between two instructions
const REMIND = 12000;                                // the same one again, then after twice as long, and so on
const MOST = 3;                                      // after that it is only on the screen
const ARRIVED = 5000, FORGOTTEN = 45000;             // in place for this long, and not told for that long: leaving is something new
const NEEDS = { gone: 'enter', cut: 'stepBack' };

export class Coach {
  constructor(){
    this.players = [0, 1].map(() => ({ is: '', sees: '', since: 0, okAt: Infinity, said: {}, owed: false }));
    this.saidAt = this.stillAt = -Infinity; this.still = false; this.low = [0, 1].map(() => ({ at: -Infinity, times: 0 }));
  }
  // Someone wants to start: say once more what is missing, soon.
  ask(){
    this.saidAt = -Infinity;
    for (const p of this.players) for (const s of Object.values(p.said)){ s.at = -Infinity; s.times = Math.min(s.times, MOST - 1); }
  }
  // see: for each player 'ok', 'cut' (only part of the body is in view) or 'gone'. low: for each player '', 'bent' or
  // 'sitting' while being measured. say(key, who, low) returns whether the line was spoken; if not, it is asked again.
  look(now, see, low, say){
    this.players.forEach((p, i) => {
      if (see[i] !== p.sees) Object.assign(p, { sees: see[i], since: now });
      if (p.sees === p.is || now - p.since < STEADY[p.sees]) return;
      if (p.is === 'ok' && now - p.okAt > ARRIVED) for (const [key, s] of Object.entries(p.said)) if (now - s.at > FORGOTTEN) delete p.said[key];
      p.is = p.sees; p.okAt = p.is === 'ok' ? now : Infinity;
      if (p.is !== 'ok') this.still = false;
    });
    const bent = low.findIndex((l, i) => l && this.players[i].is === 'ok' && see[i] === 'ok'), last = this.low[bent];
    if (bent >= 0 && last.times < MOST && now - last.at > REMIND * Math.max(1, last.times) && now - this.saidAt >= 1000 && say('tall', bent, low[bent])){
      last.at = this.saidAt = now; last.times++; return;
    }
    if (this.players.every(p => p.is === 'ok')){
      if (!see.every(s => s === 'ok')) return;
      if (!this.still && !low.some(Boolean) && now - this.stillAt > FORGOTTEN && say('still')){ this.still = true; this.saidAt = this.stillAt = now; }
      if (this.still) this.players.forEach(p => { p.owed = false; });
      return;
    }
    // from there nobody can see the screen, so whoever steps back hears when it is enough
    const done = this.players.findIndex(p => p.is === 'ok' && p.owed);
    if (done >= 0){ if (say('wait', done)){ this.players[done].owed = false; this.saidAt = now; } return; }
    if (now - this.saidAt < ROOM) return;
    const most = this.players.every(p => p.is === 'gone') ? 1 : MOST;             // nobody there: nobody to remind
    const who = this.players.findIndex(p => {
      const last = p.said[NEEDS[p.is]];
      return NEEDS[p.is] && p.sees === p.is && (!last || last.times < most && now - last.at >= REMIND * 2 ** (last.times - 1));
    });
    if (who < 0) return;
    const p = this.players[who], key = NEEDS[p.is];
    if (say(key, who)){ p.said[key] = { at: now, times: (p.said[key]?.times ?? 0) + 1 }; p.owed = key === 'stepBack' && p.said[key].times === 1; this.saidAt = now; }
  }
}
