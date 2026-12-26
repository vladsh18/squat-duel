// The last games on this computer: who played, the score, and each game's debug log.
// A game keeps player ids, not names, so a new name shows everywhere and a deleted player is gone.
// Who played can be corrected later: the win and the best score move along.
import { store as kept } from './store.js';
const KEY = 'sd_games';
export const KEPT = 50;

export class Games {
  constructor(roster, { store = kept, logs = null } = {}){
    Object.assign(this, { roster, store, logs });
    try { this.list = JSON.parse(store.getItem(KEY)) ?? []; } catch { this.list = []; }
    if (!Array.isArray(this.list)) this.list = [];
  }
  save(){ try { this.store.setItem(KEY, JSON.stringify(this.list)); return true; } catch { return false; } }
  player(game, seat){ return this.roster.players.find(p => p.id === game.players[seat]) ?? null; }

  // who: the two saved players, null for someone without a name.
  // squats: the final score. main: without sudden death, which would inflate a personal best.
  add({ secs, squats, main, colors, misses }, who, at = Date.now()){
    const game = { id: `${at.toString(36)}${Math.random().toString(36).slice(2, 6)}`, at, secs, squats, main, colors, misses, players: [null, null], before: [null, null] };
    this.list.unshift(game);
    for (const old of this.list.splice(KEPT)) this.logs?.remove(old.id);
    this.assign(game, who);
    return game;
  }
  // Says who played after all. Returns for each seat whether it was a personal best.
  assign(game, who){
    for (const seat of [0, 1]) this.#take(game, seat);
    const records = who.map((player, seat) => this.#give(game, seat, player));
    this.save();
    return records;
  }
  #give(game, seat, player){
    game.players[seat] = player?.id ?? null; game.before[seat] = null;
    if (!player) return false;
    const old = player.best[game.secs] ?? 0;
    const record = this.roster.record(player, { won: game.squats[seat] > game.squats[1 - seat], secs: game.secs, squats: game.main[seat] });
    if (record) game.before[seat] = old;
    return record;
  }
  #take(game, seat){
    const player = this.player(game, seat), { secs } = game, had = game.before[seat];
    game.players[seat] = null; game.before[seat] = null;
    if (!player) return;
    player.duels = Math.max(0, player.duels - 1);
    if (game.squats[seat] > game.squats[1 - seat]) player.wins = Math.max(0, player.wins - 1);
    if (had !== null){                                     // this game set a best: later ones that beat it now beat the one before
      const later = this.#of(player, secs).find(([g, s]) => g.before[s] === game.main[seat]);
      if (later) later[0].before[later[1]] = had;
      if (player.best[secs] === game.main[seat]){
        const best = Math.max(had, ...this.#of(player, secs).map(([g, s]) => g.main[s]));
        if (best) player.best[secs] = best; else delete player.best[secs];
      }
    }
    this.roster.save();
  }
  #of(player, secs){
    return this.list.filter(g => g.secs === secs).flatMap(g => [0, 1].filter(s => g.players[s] === player.id).map(s => [g, s]));
  }
}

// Debug logs are too big for localStorage, so they go to the browser's database, compressed.
// Joint positions and events only, see debug-log.js. Without the database the game just keeps none.
export class Logs {
  #db(){
    return this.db ??= new Promise((done, fail) => {
      const open = indexedDB.open('squat-duel', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('logs');
      open.onsuccess = () => done(open.result); open.onerror = () => fail(open.error);
    });
  }
  async #run(mode, job){
    const store = (await this.#db()).transaction('logs', mode).objectStore('logs');
    return new Promise((done, fail) => { const r = job(store); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
  }
  async keep(id, text){
    const small = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
    return this.#run('readwrite', s => s.put(small, id));
  }
  async read(id){
    const small = await this.#run('readonly', s => s.get(id));
    return small ? new Response(small.stream().pipeThrough(new DecompressionStream('gzip'))).text() : null;
  }
  remove(id){ return this.#run('readwrite', s => s.delete(id)).catch(() => {}); }
}
