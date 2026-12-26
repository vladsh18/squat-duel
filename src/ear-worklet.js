// Collects microphone samples into equal steps for ears.js.
registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor({ processorOptions: { step } }){ super(); this.step = step; this.part = new Float32Array(step); this.used = 0; }
  process([[samples]]){
    for (const v of samples ?? []){
      this.part[this.used++] = v;
      if (this.used === this.step){ this.port.postMessage(this.part); this.part = new Float32Array(this.step); this.used = 0; }
    }
    return true;
  }
});
