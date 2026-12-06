/**
 * Fire Emblem GBA Web Audio Synthesizer (Pure Web Audio API, zero audio file bloat).
 */
(function () {
  const MUTE_KEY = 'ple_fe_muted_v1';
  let ctx = null;
  let muted = false;

  try {
    muted = localStorage.getItem(MUTE_KEY) === '1';
  } catch (_) {}

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, dur, type = 'square', gainVal = 0.09, delay = 0, freqEnd = null) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + dur);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function noise(dur, gainVal = 0.08, delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const gain = c.createGain();
    const now = c.currentTime + delay;
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(gain);
    gain.connect(c.destination);
    src.start(now);
  }

  const FEAudio = {
    isMuted() {
      return muted;
    },
    setMuted(val) {
      muted = !!val;
      try {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      } catch (_) {}
      return muted;
    },
    toggleMute() {
      return this.setMuted(!muted);
    },
    play(sfx) {
      if (muted) return;
      switch (sfx) {
        case 'slash':
          noise(0.08, 0.08, 0);
          tone(520, 0.09, 'sawtooth', 0.07, 0.01, 180);
          break;
        case 'magic':
          tone(360, 0.14, 'triangle', 0.08, 0, 740);
          tone(540, 0.16, 'sine', 0.06, 0.07, 980);
          break;
        case 'hit':
          noise(0.09, 0.11, 0);
          tone(140, 0.12, 'square', 0.1, 0, 55);
          break;
        case 'crit':
          tone(880, 0.06, 'square', 0.1, 0);
          tone(1174, 0.08, 'square', 0.1, 0.05);
          noise(0.14, 0.14, 0.08);
          tone(180, 0.18, 'sawtooth', 0.12, 0.08, 45);
          break;
        case 'dodge':
          tone(420, 0.07, 'triangle', 0.07, 0, 660);
          tone(660, 0.06, 'triangle', 0.05, 0.05, 820);
          break;
        case 'skill':
          tone(523, 0.06, 'square', 0.09, 0);
          tone(659, 0.06, 'square', 0.09, 0.05);
          tone(784, 0.06, 'square', 0.09, 0.1);
          tone(1046, 0.14, 'square', 0.1, 0.15);
          break;
        case 'levelUp':
          [523, 587, 659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'square', 0.08, i * 0.08));
          break;
        case 'promote':
          [392, 494, 587, 784, 988, 1175].forEach((f, i) => tone(f, 0.14, 'square', 0.09, i * 0.09));
          break;
        case 'recruit':
          [440, 554, 659, 880].forEach((f, i) => tone(f, 0.13, 'triangle', 0.1, i * 0.08));
          break;
        case 'weaponBreak':
          noise(0.12, 0.1, 0);
          tone(300, 0.12, 'sawtooth', 0.09, 0.02, 90);
          tone(180, 0.14, 'square', 0.08, 0.1, 60);
          break;
        case 'heal':
          tone(587, 0.09, 'sine', 0.08, 0);
          tone(740, 0.09, 'sine', 0.08, 0.07);
          tone(880, 0.15, 'sine', 0.09, 0.14);
          break;
        case 'coin':
          tone(988, 0.06, 'square', 0.07, 0);
          tone(1318, 0.12, 'square', 0.08, 0.06);
          break;
        case 'ko':
          tone(320, 0.16, 'sawtooth', 0.09, 0, 140);
          tone(200, 0.24, 'square', 0.09, 0.14, 70);
          break;
        default:
          tone(660, 0.05, 'square', 0.06, 0);
      }
    }
  };

  window.FEAudio = FEAudio;
})();
