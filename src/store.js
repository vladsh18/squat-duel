// Where the game remembers things: this browser. Chrome can be set to refuse that, then
// the game still works but forgets everything when the page closes.
const LOG = 'sd_log';                                      // the last debug log, by far the biggest thing kept

export function openStore(find = () => globalThis.localStorage){
  let real; try { real = find(); real.getItem(LOG); } catch { return inMemory(); }
  return {
    getItem: key => real.getItem(key),
    setItem(key, value){
      try { real.setItem(key, value); }
      catch (full){                                        // players matter more than an old log
        if (key === LOG || real.getItem(LOG) === null) throw full;
        real.removeItem(LOG); real.setItem(key, value);
      }
    },
  };
}
function inMemory(){
  const kept = new Map();
  return { getItem: key => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, String(value)); } };
}
export const store = openStore();
