// Game sounds, made on the spot: no audio files. Each sound is a list of notes:
// [pitch in Hz, start, length in seconds, loudness, waveform, pitch at the end]
const SCORE = [523, 587, 659, 784, 880];
const SOUNDS = {
  squat: n => { const f = SCORE[(n - 1) % 5]; return [[f, 0, .14, .5, 'triangle'], [f * 1.5, .06, .2, .4, 'triangle']]; },
  nope:  () => [[196, 0, .1, .3, 'square'], [147, .11, .18, .3, 'square']],
  reach: player => [[player ? 1480 : 988, 0, .09, .5, 'triangle']],       // deep enough: each player has a pitch
  tick:  () => [[740, 0, .06, .35, 'sine']],
  start: () => [[523, 0, .1, .4, 'triangle'], [1046, .1, .35, .5, 'triangle']],
  ready: () => [[659, 0, .12, .35, 'sine'], [880, .13, .22, .35, 'sine']],
  heard: () => [[1175, 0, .05, .25, 'sine'], [1568, .05, .08, .25, 'sine']],
  tie:   () => [[440, 0, .16, .4, 'square'], [466, .16, .16, .4, 'square'], [494, .32, .3, .4, 'square', 988]],
  over:  () => [[784, 0, .2, .4, 'triangle'], [659, .2, .2, .4, 'triangle'], [523, .4, .5, .45, 'triangle']],
};

export class Sound {
  constructor(){ this.on = true; this.out = null; }
  // Browsers only allow sound after a click or a key press.
  wake(){
    if (!this.out){
      const audio = new AudioContext(), volume = new GainNode(audio, { gain: 0.24 });
      volume.connect(audio.destination);
      this.audio = audio; this.out = volume;
    }
    return this.audio.resume();
  }
  play(name, arg){
    if (!this.on || this.audio?.state !== 'running') return;
    for (const [pitch, start, length, loud, wave, slideTo] of SOUNDS[name](arg)){
      const at = this.audio.currentTime + start, end = at + length;
      const note = new OscillatorNode(this.audio, { type: wave, frequency: pitch });
      const shape = new GainNode(this.audio, { gain: 0 });
      if (slideTo) note.frequency.linearRampToValueAtTime(slideTo, end);
      shape.gain.setValueAtTime(0, at);
      shape.gain.linearRampToValueAtTime(loud, at + .008);
      shape.gain.setTargetAtTime(0, at + .02, length / 4);
      note.connect(shape).connect(this.out);
      note.start(at); note.stop(end + .1);
    }
  }
}
