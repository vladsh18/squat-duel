// The page's side of brain-worker.js: ask for a job, get a promise.
export class Brain {
  constructor(){
    this.waiting = new Map(); this.next = 0;
    this.worker = new Worker(new URL('./brain-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data: { id, result, problem, ms } }) => {
      this.running = true;
      if (!this.waiting.has(id)) return;
      const { done, fail } = this.waiting.get(id);
      this.waiting.delete(id); this.lastMs = ms;
      problem ? fail(new Error(problem)) : done(result);
    };
    this.worker.onerror = e => {
      const problem = new Error(e.message || 'The background worker did not start');
      for (const { fail } of this.waiting.values()) fail(problem);
      this.waiting.clear();
      if (!this.running) this.broken = problem;             // it never started, so it will never answer
    };
  }
  get busy(){ return this.waiting.size > 0; }
  ask(job, input = {}, transfer = []){
    if (this.broken) return Promise.reject(this.broken);
    return new Promise((done, fail) => {
      const id = this.next++;
      this.waiting.set(id, { done, fail });
      this.worker.postMessage({ id, job, ...input }, transfer);
    });
  }
}
