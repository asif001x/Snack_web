// Synthesized neon arcade sound effects via Web Audio API (no external audio files)

export function createSoundEngine(storage) {
  let audioCtx = null;
  let muted = storage.loadMuted();

  function ensureContext() {
    if (muted) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtx) {
      try {
        audioCtx = new AudioCtx();
      } catch (_) {
        return null;
      }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone({ type = 'sine', startFreq, endFreq, duration, gain = 0.12, delay = 0 }) {
    const ac = ensureContext();
    if (!ac) return;

    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const env = ac.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== undefined && endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(env);
    env.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      storage.saveMuted(muted);
      if (!muted) {
        this.playUiClick();
      }
      return muted;
    },
    unlock() {
      ensureContext();
    },
    playEat() {
      playTone({ type: 'triangle', startFreq: 480, endFreq: 760, duration: 0.095, gain: 0.12 });
      playTone({ type: 'sine', startFreq: 720, endFreq: 1080, duration: 0.11, gain: 0.08, delay: 0.035 });
    },
    playBonusEat() {
      const notes = [659.25, 830.61, 987.77, 1318.51];
      notes.forEach((freq, i) => {
        playTone({
          type: i % 2 === 0 ? 'triangle' : 'sine',
          startFreq: freq,
          endFreq: freq * 1.03,
          duration: 0.18,
          gain: 0.11,
          delay: i * 0.055
        });
      });
    },
    playBonusSpawn() {
      playTone({ type: 'sine', startFreq: 740, endFreq: 1180, duration: 0.14, gain: 0.065 });
      playTone({ type: 'sine', startFreq: 1180, endFreq: 1480, duration: 0.16, gain: 0.05, delay: 0.07 });
    },
    playSpeedUp() {
      playTone({ type: 'triangle', startFreq: 392, endFreq: 587, duration: 0.12, gain: 0.085 });
      playTone({ type: 'triangle', startFreq: 587, endFreq: 880, duration: 0.16, gain: 0.085, delay: 0.08 });
    },
    playTurn() {
      playTone({ type: 'sine', startFreq: 250, endFreq: 310, duration: 0.035, gain: 0.025 });
    },
    playPause() {
      playTone({ type: 'sine', startFreq: 420, endFreq: 310, duration: 0.09, gain: 0.07 });
    },
    playUiClick() {
      playTone({ type: 'sine', startFreq: 540, endFreq: 680, duration: 0.06, gain: 0.065 });
    },
    playGameOver() {
      playTone({ type: 'sawtooth', startFreq: 280, endFreq: 72, duration: 0.36, gain: 0.11 });
      playTone({ type: 'triangle', startFreq: 185, endFreq: 55, duration: 0.42, gain: 0.12, delay: 0.06 });
    }
  };
}
