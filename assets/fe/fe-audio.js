/**
 * Fire Emblem GBA Web Audio Engine:
 * - Multi-channel GBA-style BGM Sequencer (Pulse 1 Lead, Pulse 2 Harmony,
 *   Triangle/Saw Bass, Noise Percussion) routed through warm GBA lowpass DAC filter
 * - Auto-switching context tracks: Battle ('Clash of Blades'), Boss ('Sacred Dread'),
 *   Map/Prep ('March of Champions'), and Shop ('Anna's Bazaar')
 * - Rich combat & menu SFX with independent BGM and SFX toggles
 */
(function () {
  const MUTE_KEY = 'ple_fe_muted_v1';
  const BGM_KEY = 'ple_fe_bgm_v1';
  const TRACK_KEY = 'ple_fe_bgm_track_v1';

  let ctx = null;
  let masterComp = null;
  let bgmBus = null;
  let bgmFilter = null;
  let sfxBus = null;

  let muted = false;
  let bgmEnabled = true;
  let trackMode = 'auto'; // 'auto' | 'battle' | 'boss' | 'map' | 'shop'
  let contextName = 'battle';
  let feModeActive = false;

  let schedulerTimer = null;
  let isPlaying = false;
  let activeTrackId = null;
  let stepIndex = 0;
  let nextNoteTime = 0;

  try {
    muted = localStorage.getItem(MUTE_KEY) === '1';
    const storedBgm = localStorage.getItem(BGM_KEY);
    bgmEnabled = storedBgm === null ? true : storedBgm === '1';
    const storedTrack = localStorage.getItem(TRACK_KEY);
    if (['auto', 'battle', 'boss', 'map', 'shop'].includes(storedTrack)) {
      trackMode = storedTrack;
    }
  } catch (_) {}

  const NOTE_FREQ = {};
  (function buildNotes() {
    const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    for (let oct = 1; oct <= 7; oct++) {
      for (let i = 0; i < 12; i++) {
        const midi = (oct + 1) * 12 + i;
        NOTE_FREQ[names[i] + oct] = 440 * Math.pow(2, (midi - 69) / 12);
      }
    }
    NOTE_FREQ['Db2'] = NOTE_FREQ['C#2'];
    NOTE_FREQ['Db3'] = NOTE_FREQ['C#3'];
    NOTE_FREQ['Db4'] = NOTE_FREQ['C#4'];
    NOTE_FREQ['Eb3'] = NOTE_FREQ['D#3'];
    NOTE_FREQ['Eb4'] = NOTE_FREQ['D#4'];
    NOTE_FREQ['Bb2'] = NOTE_FREQ['A#2'];
    NOTE_FREQ['Bb3'] = NOTE_FREQ['A#3'];
    NOTE_FREQ['Bb4'] = NOTE_FREQ['A#4'];
    NOTE_FREQ['Bb5'] = NOTE_FREQ['A#5'];
  })();

  // Track Definitions (16th-note grid per step; 32 or 64 steps per loop)
  const TRACKS = {
    battle: {
      title: 'Clash of Blades',
      bpm: 148,
      // 32 8th-note steps (4 bars of 4/4 -> driving FE7 Attack feel in E minor)
      stepSubdiv: 2, // 2 steps per beat (8th notes)
      lead: [
        'E5', null, 'G5', 'F#5', 'E5', 'B4', 'D5', 'E5',
        'F#5', null, 'G5', 'A5', 'B5', null, 'G5', 'F#5',
        'E5', 'D5', 'C5', 'D5', 'E5', 'G5', 'F#5', 'E5',
        'D5', 'E5', 'F#5', 'D5', 'B4', null, 'D5', 'F#5',
      ],
      harm: [
        'B4', null, 'E5', 'D5', 'B4', 'G4', 'B4', 'B4',
        'D5', null, 'E5', 'F#5', 'G5', null, 'E5', 'D5',
        'C5', 'B4', 'G4', 'B4', 'C5', 'E5', 'D5', 'C5',
        'A4', 'B4', 'D5', 'A4', 'F#4', null, 'B4', 'D5',
      ],
      bass: [
        'E2', 'E3', 'E2', 'E3', 'E2', 'E3', 'E2', 'B2',
        'D2', 'D3', 'D2', 'D3', 'G2', 'G3', 'G2', 'D3',
        'C2', 'C3', 'C2', 'C3', 'A2', 'A3', 'A2', 'E2',
        'B2', 'B3', 'D3', 'B2', 'B2', null, 'B2', 'D3',
      ],
      drums: [
        'K', 'H', 'S', 'H', 'K', 'K', 'S', 'H',
        'K', 'H', 'S', 'H', 'K', 'H', 'S', 'S',
        'K', 'H', 'S', 'H', 'K', 'K', 'S', 'H',
        'K', 'H', 'S', 'H', 'K', 'S', 'S', 'K',
      ],
    },
    boss: {
      title: 'Sacred Dread',
      bpm: 160,
      stepSubdiv: 2,
      lead: [
        'C#5', 'C#5', null, 'D#5', 'E5', null, 'F#5', 'G#5',
        'A5', null, 'G#5', 'F#5', 'G#5', null, 'E5', 'D#5',
        'C#5', 'B4', 'A4', 'B4', 'C#5', 'E5', 'D#5', 'C#5',
        'G#4', 'C#5', 'D#5', 'F#5', 'G#5', null, 'G#4', null,
      ],
      harm: [
        'G#4', 'G#4', null, 'B4', 'C#5', null, 'D#5', 'E5',
        'F#5', null, 'E5', 'D#5', 'E5', null, 'C#5', 'B4',
        'A4', 'G#4', 'F#4', 'G#4', 'A4', 'C#5', 'B4', 'A4',
        'D#4', 'G#4', 'B4', 'D#5', 'D#5', null, 'D#4', null,
      ],
      bass: [
        'C#2', 'C#3', 'C#2', 'C#3', 'C#2', 'C#3', 'C#2', 'G#2',
        'A2', 'A3', 'A2', 'A3', 'G#2', 'G#3', 'E2', 'G#2',
        'F#2', 'F#3', 'F#2', 'F#3', 'A2', 'A3', 'F#2', 'A2',
        'G#2', 'G#3', 'G#2', 'D#3', 'G#2', 'G#2', 'G#2', 'B2',
      ],
      drums: [
        'K', 'S', 'K', 'H', 'K', 'S', 'K', 'S',
        'K', 'H', 'S', 'K', 'K', 'S', 'H', 'S',
        'K', 'H', 'S', 'H', 'K', 'S', 'K', 'H',
        'K', 'K', 'S', 'S', 'K', 'S', 'K', 'S',
      ],
    },
    map: {
      title: "Hero's March",
      bpm: 122,
      stepSubdiv: 2,
      lead: [
        'D5', null, 'A4', 'D5', 'F#5', null, 'E5', 'D5',
        'E5', null, 'F#5', 'G5', 'A5', null, 'F#5', null,
        'G5', null, 'F#5', 'E5', 'D5', 'E5', 'F#5', 'D5',
        'E5', 'D5', 'C#5', 'B4', 'A4', null, 'A4', null,
      ],
      harm: [
        'F#4', null, 'D4', 'F#4', 'A4', null, 'G4', 'F#4',
        'A4', null, 'D5', 'E5', 'F#5', null, 'D5', null,
        'B4', null, 'A4', 'G4', 'F#4', 'G4', 'A4', 'F#4',
        'G4', 'F#4', 'E4', 'G4', 'E4', null, 'C#4', null,
      ],
      bass: [
        'D3', null, 'A2', null, 'D3', null, 'F#2', null,
        'A2', null, 'E3', null, 'D3', null, 'A2', null,
        'G2', null, 'D3', null, 'D3', null, 'B2', null,
        'E2', null, 'A2', null, 'A2', null, 'E2', null,
      ],
      drums: [
        'K', null, 'H', null, 'S', null, 'H', null,
        'K', null, 'H', 'H', 'S', null, 'H', null,
        'K', null, 'H', null, 'S', null, 'H', null,
        'K', 'H', 'S', null, 'K', null, 'S', 'H',
      ],
    },
    shop: {
      title: "Anna's Bazaar",
      bpm: 118,
      stepSubdiv: 2,
      lead: [
        'F5', null, 'C5', 'A4', 'Bb4', 'C5', 'D5', null,
        'C5', 'A4', 'G4', 'A4', 'Bb4', null, 'G4', null,
        'A4', 'Bb4', 'C5', 'F5', 'E5', 'D5', 'C5', 'Bb4',
        'A4', 'G4', 'F4', 'G4', 'F4', null, null, null,
      ],
      harm: [
        'A4', null, 'F4', 'C4', 'D4', 'E4', 'F4', null,
        'E4', 'C4', 'Bb3', 'C4', 'D4', null, 'E4', null,
        'C4', 'D4', 'E4', 'A4', 'G4', 'F4', 'E4', 'D4',
        'C4', 'Bb3', 'A3', 'C4', 'A3', null, null, null,
      ],
      bass: [
        'F2', 'C3', 'F2', 'C3', 'Bb2', 'F3', 'Bb2', 'F3',
        'C3', 'G3', 'C3', 'G3', 'G2', 'D3', 'C3', 'G2',
        'F2', 'C3', 'A2', 'F3', 'Bb2', 'F3', 'C3', 'G3',
        'F2', 'C3', 'C2', 'C3', 'F2', null, null, null,
      ],
      drums: [
        'K', null, 'H', null, 'S', null, 'H', null,
        'K', null, 'H', null, 'S', null, 'H', null,
        'K', null, 'H', null, 'S', null, 'H', null,
        'K', null, 'S', null, 'K', null, null, null,
      ],
    },
  };

  function ensureAudioGraph() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();

      masterComp = ctx.createDynamicsCompressor();
      masterComp.threshold.value = -16;
      masterComp.ratio.value = 4;
      masterComp.connect(ctx.destination);

      bgmFilter = ctx.createBiquadFilter();
      bgmFilter.type = 'lowpass';
      bgmFilter.frequency.value = 2850;
      bgmFilter.Q.value = 0.7;

      bgmBus = ctx.createGain();
      bgmBus.gain.value = 0.19;
      bgmBus.connect(bgmFilter);
      bgmFilter.connect(masterComp);

      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.85;
      sfxBus.connect(masterComp);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function scheduleVoice(freq, startTime, dur, type, vol, bus) {
    if (!ctx || !freq || !bus) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(vol, startTime + 0.012);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * 0.45), startTime + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(g);
    g.connect(bus);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  function scheduleDrum(kind, startTime) {
    if (!ctx || !bgmBus) return;
    if (kind === 'K') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(125, startTime);
      osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.09);
      g.gain.setValueAtTime(0.18, startTime);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.1);
      osc.connect(g);
      g.connect(bgmBus);
      osc.start(startTime);
      osc.stop(startTime + 0.11);
    } else if (kind === 'S' || kind === 'H') {
      const dur = kind === 'S' ? 0.07 : 0.03;
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filt = ctx.createBiquadFilter();
      filt.type = 'highpass';
      filt.frequency.value = kind === 'S' ? 1400 : 4200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(kind === 'S' ? 0.065 : 0.028, startTime);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(bgmBus);
      src.start(startTime);
    }
  }

  function resolveDesiredTrack() {
    if (trackMode !== 'auto' && TRACKS[trackMode]) return trackMode;
    return TRACKS[contextName] ? contextName : 'battle';
  }

  function stepScheduler() {
    if (!isPlaying || !ctx || !bgmEnabled || !feModeActive || document.hidden) return;
    const track = TRACKS[activeTrackId || resolveDesiredTrack()] || TRACKS.battle;
    const stepSec = 60 / track.bpm / track.stepSubdiv;

    while (nextNoteTime < ctx.currentTime + 0.14) {
      const idx = stepIndex % track.lead.length;
      const leadNote = track.lead[idx];
      const harmNote = track.harm[idx];
      const bassNote = track.bass[idx];
      const drumHit = track.drums[idx];

      if (leadNote && NOTE_FREQ[leadNote]) {
        scheduleVoice(NOTE_FREQ[leadNote], nextNoteTime, stepSec * 0.9, 'square', 0.095, bgmBus);
      }
      if (harmNote && NOTE_FREQ[harmNote]) {
        scheduleVoice(NOTE_FREQ[harmNote], nextNoteTime, stepSec * 0.85, 'triangle', 0.08, bgmBus);
      }
      if (bassNote && NOTE_FREQ[bassNote]) {
        scheduleVoice(NOTE_FREQ[bassNote], nextNoteTime, stepSec * 0.82, 'sawtooth', 0.065, bgmBus);
      }
      if (drumHit) {
        scheduleDrum(drumHit, nextNoteTime);
      }

      nextNoteTime += stepSec;
      stepIndex = (stepIndex + 1) % track.lead.length;
    }
  }

  function startBgmIfReady() {
    if (!bgmEnabled || !feModeActive || document.hidden) return;
    const c = ensureAudioGraph();
    if (!c) return;
    const desired = resolveDesiredTrack();
    if (isPlaying && activeTrackId === desired) {
      if (c.state === 'suspended') c.resume().catch(() => {});
      return;
    }
    activeTrackId = desired;
    if (!isPlaying) {
      stepIndex = 0;
      nextNoteTime = c.currentTime + 0.04;
      isPlaying = true;
      clearInterval(schedulerTimer);
      schedulerTimer = setInterval(stepScheduler, 45);
    }
  }

  function stopBgm() {
    isPlaying = false;
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }

  // Unlock AudioContext on first user interaction so BGM starts effortlessly
  function handleUserUnlock() {
    if (feModeActive && bgmEnabled) {
      startBgmIfReady();
    }
  }
  ['pointerdown', 'keydown'].forEach((ev) => {
    document.addEventListener(ev, handleUserUnlock, { passive: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopBgm();
    else if (feModeActive && bgmEnabled) startBgmIfReady();
  });

  function tone(freq, dur, type = 'square', gainVal = 0.09, delay = 0, freqEnd = null) {
    if (muted) return;
    const c = ensureAudioGraph();
    if (!c || !sfxBus) return;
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
    gain.connect(sfxBus);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function noise(dur, gainVal = 0.08, delay = 0) {
    if (muted) return;
    const c = ensureAudioGraph();
    if (!c || !sfxBus) return;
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
    gain.connect(sfxBus);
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
    isBgmEnabled() {
      return bgmEnabled;
    },
    setBgmEnabled(val) {
      bgmEnabled = !!val;
      try {
        localStorage.setItem(BGM_KEY, bgmEnabled ? '1' : '0');
      } catch (_) {}
      if (bgmEnabled && feModeActive) startBgmIfReady();
      else stopBgm();
      return bgmEnabled;
    },
    toggleBgm() {
      return this.setBgmEnabled(!bgmEnabled);
    },
    getBgmMode() {
      return trackMode;
    },
    getCurrentTrackTitle() {
      const id = resolveDesiredTrack();
      return TRACKS[id]?.title || 'Clash of Blades';
    },
    setBgmTrack(mode) {
      trackMode = ['auto', 'battle', 'boss', 'map', 'shop'].includes(mode) ? mode : 'auto';
      try {
        localStorage.setItem(TRACK_KEY, trackMode);
      } catch (_) {}
      if (bgmEnabled && feModeActive) {
        activeTrackId = null;
        stepIndex = 0;
        startBgmIfReady();
      }
      return trackMode;
    },
    cycleBgmMode() {
      const order = ['auto', 'battle', 'boss', 'map', 'shop'];
      const next = order[(order.indexOf(trackMode) + 1) % order.length];
      return this.setBgmTrack(next);
    },
    setActiveMode(on) {
      feModeActive = !!on;
      if (feModeActive && bgmEnabled && ctx) startBgmIfReady();
      else if (!feModeActive) stopBgm();
    },
    setContext(ctxName) {
      contextName = TRACKS[ctxName] ? ctxName : 'battle';
      if (feModeActive && bgmEnabled && ctx) {
        const desired = resolveDesiredTrack();
        if (activeTrackId !== desired) {
          activeTrackId = desired;
          stepIndex = 0;
        }
        startBgmIfReady();
      }
    },
    play(sfx, extra) {
      if (muted) return;
      switch (sfx) {
        case 'cursor':
          tone(780, 0.035, 'square', 0.055, 0, 920);
          break;
        case 'confirm':
          tone(660, 0.045, 'square', 0.06, 0);
          tone(990, 0.07, 'square', 0.065, 0.04);
          break;
        case 'cancel':
          tone(480, 0.05, 'triangle', 0.06, 0, 320);
          break;
        case 'openMenu':
          tone(523, 0.05, 'triangle', 0.06, 0);
          tone(784, 0.07, 'triangle', 0.065, 0.04);
          break;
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
        case 'levelUp': {
          // Authentic GBA FE7/FE8 Level-Up Fanfare (Lead + Harmony + Bass)
          const lead = [
            [587.3, 0.08, 0.00], [659.3, 0.08, 0.08], [740.0, 0.08, 0.16],
            [880.0, 0.12, 0.24], [740.0, 0.08, 0.36], [880.0, 0.11, 0.44],
            [1174.7, 0.42, 0.56],
          ];
          const harm = [
            [392.0, 0.14, 0.00], [440.0, 0.14, 0.16],
            [587.3, 0.18, 0.24], [740.0, 0.42, 0.56],
          ];
          const bass = [
            [146.8, 0.22, 0.00], [196.0, 0.22, 0.24], [293.7, 0.45, 0.56],
          ];
          lead.forEach(([f, d, dl]) => tone(f, d, 'square', 0.08, dl));
          harm.forEach(([f, d, dl]) => tone(f, d, 'triangle', 0.075, dl));
          bass.forEach(([f, d, dl]) => tone(f, d, 'sawtooth', 0.055, dl));
          break;
        }
        case 'statUp': {
          // Crisp GBA Stat-Up Ping ("Ding!")
          const step = Number(extra) || 0;
          const baseF = 987.77 + Math.min(step, 6) * 55;
          tone(baseF, 0.045, 'square', 0.07, 0);
          tone(baseF * 1.334, 0.12, 'triangle', 0.095, 0.035);
          break;
        }
        case 'promoteCharge': {
          // Shimmering GBA Class-Change Light Beam Ascent (~1.2s)
          const arp = [392, 494, 587, 740, 784, 988, 1175, 1318, 1480, 1568, 1760, 1976];
          arp.forEach((f, i) => tone(f, 0.14, 'triangle', 0.065, i * 0.09, f * 1.06));
          noise(1.05, 0.045, 0.05);
          tone(260, 1.05, 'sine', 0.06, 0.05, 1040);
          break;
        }
        case 'promote': {
          // Full Triumphant GBA Promotion Victory Fanfare
          const pLead = [
            [523.3, 0.11, 0.00], [659.3, 0.11, 0.11], [784.0, 0.14, 0.22],
            [1046.5, 0.22, 0.36], [987.8, 0.11, 0.58], [1046.5, 0.12, 0.69],
            [1318.5, 0.52, 0.82],
          ];
          const pHarm = [
            [392.0, 0.20, 0.00], [523.3, 0.20, 0.22],
            [659.3, 0.30, 0.36], [784.0, 0.52, 0.82],
          ];
          const pBass = [
            [130.8, 0.20, 0.00], [196.0, 0.20, 0.22],
            [261.6, 0.32, 0.36], [261.6, 0.55, 0.82],
          ];
          pLead.forEach(([f, d, dl]) => tone(f, d, 'square', 0.09, dl));
          pHarm.forEach(([f, d, dl]) => tone(f, d, 'triangle', 0.085, dl));
          pBass.forEach(([f, d, dl]) => tone(f, d, 'sawtooth', 0.065, dl));
          break;
        }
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
    },
  };

  window.FEAudio = FEAudio;
})();
