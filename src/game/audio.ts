/**
 * Web Audio API procedural Electric Vehicle motorsport sound synthesizer:
 * - Continuous speed-pitched EV inverter/motor whine (dual harmonic oscillators)
 * - Bandpass-filtered tire drift screech
 * - Countdown beeps, ERS whoosh, lap chime & barrier thud
 */
export class EvAudioSynth {
  private ctx: AudioContext | null = null;
  private motorOsc1: OscillatorNode | null = null;
  private motorOsc2: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private muted = false;
  private running = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    if (this.muted && this.motorGain && this.ctx) {
      this.motorGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
    if (this.muted && this.screechGain && this.ctx) {
      this.screechGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  public unlock(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.setupContinuousNodes(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private setupContinuousNodes(ctx: AudioContext): void {
    // EV dual-harmonic motor whine
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const motorFilter = ctx.createBiquadFilter();
    const motorGain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'sine';
    osc1.frequency.value = 90;
    osc2.frequency.value = 270;

    motorFilter.type = 'bandpass';
    motorFilter.frequency.value = 650;
    motorFilter.Q.value = 1.6;
    motorGain.gain.value = 0;

    osc1.connect(motorFilter);
    osc2.connect(motorFilter);
    motorFilter.connect(motorGain);
    motorGain.connect(ctx.destination);
    osc1.start();
    osc2.start();

    this.motorOsc1 = osc1;
    this.motorOsc2 = osc2;
    this.motorGain = motorGain;

    // Continuous looping white noise for tire drift screech
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1550;
    filter.Q.value = 5.5;

    const sGain = ctx.createGain();
    sGain.gain.value = 0;

    noise.connect(filter);
    filter.connect(sGain);
    sGain.connect(ctx.destination);
    noise.start();

    this.screechFilter = filter;
    this.screechGain = sGain;
    this.running = true;
  }

  public updateTelemetry(speedRatio: number, throttle: boolean, drifting: boolean, ers: boolean): void {
    if (!this.running || !this.ctx || !this.motorOsc1 || !this.motorOsc2 || !this.motorGain) return;
    const now = this.ctx.currentTime;
    if (this.muted) {
      this.motorGain.gain.setTargetAtTime(0, now, 0.05);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const clamped = Math.max(0, Math.min(1.35, speedRatio));
    const baseFreq = 78 + clamped * 440 + (ers ? 140 : 0);
    this.motorOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.motorOsc2.frequency.setTargetAtTime(baseFreq * 2.85, now, 0.04);

    const targetVol = 0.015 + clamped * (throttle ? 0.095 : 0.045) + (ers ? 0.04 : 0);
    this.motorGain.gain.setTargetAtTime(targetVol, now, 0.06);

    if (this.screechGain && this.screechFilter) {
      const screechVol = drifting && clamped > 0.18 ? Math.min(0.11, 0.04 + clamped * 0.08) : 0;
      this.screechGain.gain.setTargetAtTime(screechVol, now, 0.05);
      this.screechFilter.frequency.setTargetAtTime(1350 + clamped * 520, now, 0.05);
    }
  }

  public silenceDriving(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.motorGain?.gain.setTargetAtTime(0, now, 0.06);
    this.screechGain?.gain.setTargetAtTime(0, now, 0.06);
  }

  public playCountdownBeep(go = false): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(go ? 988 : 523.25, now);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.42 : 0.16));
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + (go ? 0.44 : 0.18));
  }

  public playLapChime(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [659.25, 880, 1174.66].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.07;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  public playCrash(intensity = 0.7): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    gain.gain.setValueAtTime(Math.min(0.24, 0.18 * intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }
}
