// The players this computer knows: name, face numbers, a small photo and results.
// Kept in this browser only, once someone has finished a game. ✕ in the leaderboard deletes it.
import { store as kept } from './store.js';
const KEY = 'sd_players', KEEP = 8;                       // face samples per player
// In a test with 186 people and small faces, .50 found 98 in 100 known players and mistook about 3 in 100 strangers.
export const SAME = { least: 0.50, lead: 0.06 };

export const likeness = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const closest = (player, face) => Math.max(...player.faces.map(f => likeness(f, face)));

// Faces of people who don't want to be saved: they chose "just play", or were deleted. In memory only, gone with the page.
// Being unsure counts as a no, so this needs far less likeness than recognizing someone.
export class Refusals {
  faces = [];
  add(faces){ this.faces.push(...faces); }
  covers(faces){ return !!faces.length && !!this.faces.length && middle(faces.map(f => closest(this, f))) > 0.25; }
}

export class Roster {
  constructor(store = kept){
    this.store = store;
    try { this.players = JSON.parse(store.getItem(KEY)) ?? []; } catch { this.players = []; }
    if (!Array.isArray(this.players)) this.players = [];
  }
  save(){ try { this.store.setItem(KEY, JSON.stringify(this.players)); return true; } catch { return false; } }

  // faces: several looks at one person. Returns { player, sure } or null for a stranger.
  recognise(faces){
    if (!faces.length || !this.players.length) return null;
    const [first, second] = this.players
      .map(player => ({ player, sure: middle(faces.map(f => closest(player, f))) })).sort((a, b) => b.sure - a.sure);
    return first.sure >= SAME.least && first.sure - (second?.sure ?? -1) >= SAME.lead ? first : null;
  }
  add(name, faces, photo){
    const known = this.players.find(p => p.name === name && middle(faces.map(f => closest(p, f))) > 0.25);
    if (known){                                            // the same person in other light: learn it
      known.faces = [...known.faces, ...faces].slice(-KEEP); known.photo = photo; this.save(); return known;
    }
    const label = this.free(name);
    const player = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: label,
      faces: faces.slice(-KEEP), photo, duels: 0, wins: 0, best: {} };
    this.players.push(player); this.save();
    return player;
  }
  // Someone new, with a name the game made up (made). Not saved: that is for enroll, after their first game.
  fresh(name, faces, photo, color){
    return { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, faces, photo, color, made: true, duels: 0, wins: 0, best: {} };
  }
  has(player){ return this.players.includes(player); }
  enroll(player){
    if (this.has(player)) return true;
    player.name = this.free(player.name); player.faces = player.faces.slice(-KEEP); this.players.push(player); return this.save();
  }
  free(name, except){                                       // "Dana 2" when there already is a Dana
    let label = name;
    for (let n = 2; this.players.some(p => p !== except && p.name === label); n++) label = `${name} ${n}`;
    return label;
  }
  rename(player, name){
    name = name.trim().slice(0, 16);
    if (name && name !== player.name){ player.name = this.free(name, player); delete player.made; this.enroll(player); this.save(); }
    return player.name;
  }
  // Someone said who they are. Their face today helps next time, unless it cannot be them.
  learn(player, faces){
    if (!faces.length || player.faces.length && middle(faces.map(f => closest(player, f))) <= 0.25) return;
    player.faces = [...player.faces, ...faces].slice(-KEEP); this.save();
  }
  // likeliest first, to choose from
  alike(faces){
    const like = new Map(this.players.map(p => [p, faces.length && p.faces.length ? middle(faces.map(f => closest(p, f))) : -1]));
    return [...this.players].sort((a, b) => like.get(b) - like.get(a) || b.duels - a.duels);
  }
  paint(player, color){ player.color = color; this.save(); }
  picture(player, photo){ player.photo = photo; return this.save(); }
  // squats: in the main round, so sudden death does not inflate a personal best
  record(player, { won, secs, squats }){
    player.duels++; if (won) player.wins++;
    const record = squats > (player.best[secs] ?? 0);
    if (record) player.best[secs] = squats;
    this.save();
    return record;
  }
  remove(id){ this.players = this.players.filter(p => p.id !== id); this.save(); }
  board(secs){ return [...this.players].sort((a, b) => b.wins - a.wins || (b.best[secs] ?? 0) - (a.best[secs] ?? 0) || a.duels - b.duels); }
}
