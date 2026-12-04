const SOUND_FILES = {
  move: 'assets/audio/move.wav',
  rotate: 'assets/audio/rotate.wav',
  drop: 'assets/audio/drop.wav',
  line_clear: 'assets/audio/line_clear.wav',
  tetris: 'assets/audio/tetris.wav',
  gameover: 'assets/audio/gameover.wav',
  bgm: 'assets/audio/bgm.wav'
};

export class SoundManager {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();
    this.bgmSource = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.muted = false;
    this.bgmPlaying = false;
    this.loaded = false;
  }

  async init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.7;
      this.sfxGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.35;
      this.bgmGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    if (!this.loaded) {
      this.loaded = true;
      await Promise.all(
        Object.entries(SOUND_FILES).map(async ([key, url]) => {
          try {
            const res = await fetch(url);
            const arr = await res.arrayBuffer();
            const decoded = await this.ctx.decodeAudioData(arr);
            this.buffers.set(key, decoded);
          } catch (err) {
            console.warn(`Failed to load audio ${key}:`, err);
          }
        })
      );
    }
  }

  playSfx(name) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const buffer = this.buffers.get(name);
    if (!buffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.sfxGain);
    src.start(0);
  }

  startBgm() {
    if (this.bgmPlaying || !this.ctx) return;
    const buffer = this.buffers.get('bgm');
    if (!buffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(this.bgmGain);
    src.start(0);
    this.bgmSource = src;
    this.bgmPlaying = true;
    this.applyMute();
  }

  stopBgm() {
    if (this.bgmSource) {
      try {
        this.bgmSource.stop();
      } catch (_) {}
      this.bgmSource.disconnect();
      this.bgmSource = null;
    }
    this.bgmPlaying = false;
  }

  setBgmRate(rate) {
    if (!this.bgmSource || !this.ctx) return;
    this.bgmSource.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.15);
  }

  toggleMute() {
    this.muted = !this.muted;
    this.applyMute();
    return this.muted;
  }

  applyMute() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.sfxGain) this.sfxGain.gain.setValueAtTime(this.muted ? 0 : 0.7, now);
    if (this.bgmGain) this.bgmGain.gain.setValueAtTime(this.muted ? 0 : 0.35, now);
  }
}
