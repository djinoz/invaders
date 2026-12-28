// Arcade sounds synthesised with Web Audio, no samples: the descending four-note march, the
// laser, explosions and the mystery ship's warble. Browsers only allow audio after a key press
// or click, so the context starts on unlock(); without Web Audio (tests, old browsers) every
// call is a no-op.
const MARCH = [98, 87.31, 77.78, 73.42]; // G2 F2 D♯2 D2, the hordes' heartbeat

type AudioCtor = typeof AudioContext;

export class Sound {
  private ac?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private ufoNodes?: { osc: OscillatorNode; lfo: OscillatorNode };
  private muted = false;

  unlock() {
    if (!this.ac) {
      const Ctor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext) as
        | AudioCtor
        | undefined;
      if (!Ctor) return;
      this.ac = new Ctor();
      this.master = this.ac.createGain();
      this.master.gain.value = this.muted ? 0 : 0.3;
      this.master.connect(this.ac.destination);
      const len = Math.floor(this.ac.sampleRate * 1.2);
      this.noise = this.ac.createBuffer(1, len, this.ac.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ac.state === 'suspended') void this.ac.resume();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.master && this.ac) this.master.gain.setTargetAtTime(muted ? 0 : 0.3, this.ac.currentTime, 0.01);
  }

  march(note: number) {
    this.tone('square', MARCH[note % 4]!, MARCH[note % 4]!, 0.09, 0.55, 700);
  }

  shoot() {
    this.tone('square', 1400, 180, 0.16, 0.18);
  }

  kill() {
    this.burst(0.22, 0.5, 2400, 300);
    this.tone('square', 520, 60, 0.18, 0.2);
  }

  die() {
    this.burst(1.1, 0.7, 1800, 60);
  }

  ufoKill() {
    [880, 660, 990, 740, 1100].forEach((f, i) => this.tone('square', f, f, 0.07, 0.18, undefined, i * 0.07));
  }

  extraLife() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone('square', f, f, 0.08, 0.16, undefined, i * 0.08));
  }

  // The mystery ship's siren runs for as long as it is on screen.
  ufo(on: boolean) {
    if (!on) {
      if (this.ufoNodes) {
        this.ufoNodes.osc.stop();
        this.ufoNodes.lfo.stop();
      }
      this.ufoNodes = undefined;
      return;
    }
    const { ac, master } = this;
    if (!ac || !master || this.ufoNodes) return;
    const osc = ac.createOscillator();
    const lfo = ac.createOscillator();
    const depth = ac.createGain();
    const gain = ac.createGain();
    osc.type = 'square';
    osc.frequency.value = 520;
    lfo.type = 'triangle';
    lfo.frequency.value = 9;
    depth.gain.value = 140;
    gain.gain.value = 0.08;
    lfo.connect(depth).connect(osc.frequency);
    osc.connect(gain).connect(master);
    osc.start();
    lfo.start();
    this.ufoNodes = { osc, lfo };
  }

  close() {
    this.ufo(false);
    void this.ac?.close();
    this.ac = undefined;
  }

  private tone(type: OscillatorType, from: number, to: number, dur: number, vol: number, lowpass?: number, delay = 0) {
    const { ac, master } = this;
    if (!ac || !master) return;
    const t = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    let out: AudioNode = osc.connect(gain);
    if (lowpass) {
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      out = out.connect(filter);
    }
    out.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // Filtered white noise whose cut-off falls, for explosions.
  private burst(dur: number, vol: number, from: number, to: number) {
    const { ac, master, noise } = this;
    if (!ac || !master || !noise) return;
    const t = ac.currentTime;
    const src = ac.createBufferSource();
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();
    src.buffer = noise;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
    src.stop(t + dur);
  }
}
