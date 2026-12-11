// Visual cycle timing stays unchanged; only the short tick's pitch is transposed.
const AUDIO_FREQUENCY_SCALE = 48000;
const TICK_BASE_HZ = 100;
const TICK_DURATION = 0.025;

class FlashAudio {
  constructor() {
    this.enabled = false;
    this.context = null;
    this.voices = new Set();
  }

  async toggle() {
    if (this.enabled) {
      this.enabled = false;
      for (const voice of this.voices) voice.stop();
      return;
    }
    if (!this.context) this.initialize();
    await this.context.resume();
    this.enabled = true;
  }

  initialize() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const context = new AudioContext();
    this.compressor = context.createDynamicsCompressor();
    this.compressor.threshold.value = -18;
    this.compressor.ratio.value = 12;
    this.compressor.attack.value = 0.002;
    this.compressor.release.value = 0.08;

    // Bound the summed signal when many cells flash simultaneously.
    const limiter = context.createWaveShaper();
    limiter.curve = Float32Array.from({ length: 2048 }, (_, i) => Math.tanh(2 * (2 * i / 2047 - 1)));
    const volume = context.createGain();
    volume.gain.value = 0.2;
    this.compressor.connect(limiter);
    limiter.connect(volume);
    volume.connect(context.destination);

    this.buffer = context.createBuffer(1, Math.ceil(context.sampleRate * TICK_DURATION), context.sampleRate);
    const samples = this.buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const t = i / context.sampleRate;
      const envelope = (1 - Math.exp(-6000 * t)) * Math.exp(-300 * t);
      samples[i] = 0.5 * envelope * Math.sin(2 * Math.PI * TICK_BASE_HZ * t);
    }
    this.context = context;
  }

  // map audio signal with omega and phase for each oscillator
  tick(omega, when = this.context?.currentTime) {
    if (!this.enabled || this.context.state !== 'running' || document.hidden) return;
    const pitch = Math.max(200, Math.min(8000, omega / (2 * Math.PI) * AUDIO_FREQUENCY_SCALE));
    const voice = this.context.createBufferSource();
    voice.buffer = this.buffer;
    voice.playbackRate.value = pitch / TICK_BASE_HZ;
    voice.connect(this.compressor);
    voice.onended = () => {
      this.voices.delete(voice);
      voice.disconnect();
    };
    this.voices.add(voice);
    voice.start(when);
  }
}
