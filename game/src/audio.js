// EMBERWORDS procedural WebAudio forge sound synthesizer (anvil chimes, drops, hiss, fanfare).

export class ForgeAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  /** Lazily initialize WebAudio on first user gesture. */
  ensureContext() {
    if (this.muted) return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
      return this.ctx;
    } catch {
      return null;
    }
  }

  /** Toggle mute on/off and return the new muted state. */
  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  /** Play a short tone envelope helper. */
  playTone(freq, duration, type = 'triangle', peakGain = 0.14, delay = 0, endFreq = null) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Soft metallic clink when a hot tile falls into the tray. */
  playDrop() {
    this.playTone(320, 0.09, 'triangle', 0.08, 0, 190);
    this.playTone(680, 0.06, 'sine', 0.04, 0.01, 520);
  }

  /** Crisp ascending chime when selecting a tile. */
  playSelect(letterIndex = 0) {
    const base = 360 + Math.min(letterIndex, 7) * 55;
    this.playTone(base, 0.08, 'triangle', 0.1, 0, base * 1.06);
  }

  /** Soft downward tap when deselecting a tile. */
  playDeselect() {
    this.playTone(280, 0.07, 'sine', 0.07, 0, 210);
  }

  /** Resonant anvil strike and harmonic chord when forging a valid word. */
  playForge(chain = 1) {
    const lift = Math.pow(1.06, Math.min(chain - 1, 6));
    this.playTone(523.25 * lift, 0.28, 'triangle', 0.16, 0);
    this.playTone(659.25 * lift, 0.30, 'triangle', 0.13, 0.04);
    this.playTone(783.99 * lift, 0.34, 'sine', 0.12, 0.08);
    this.playTone(1046.5 * lift, 0.40, 'sine', 0.08, 0.11);
  }

  /** Dull iron thud when a word is invalid or breaks the ember rule. */
  playInvalid() {
    this.playTone(155, 0.16, 'sawtooth', 0.11, 0, 95);
    this.playTone(115, 0.18, 'triangle', 0.10, 0.06, 82);
  }

  /** Cool-down crackle when a tile loses all heat and crumbles. */
  playCoolOut() {
    this.playTone(240, 0.14, 'sawtooth', 0.05, 0, 110);
  }

  /** Warm four-note fanfare when the 90-second round finishes. */
  playRoundEnd() {
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((freq, idx) => {
      this.playTone(freq, 0.32, 'triangle', 0.12, idx * 0.09);
    });
  }
}
