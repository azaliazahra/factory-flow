/* Factory Flow — tiny WebAudio sound engine (no asset files) */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});
  let context = null;
  let enabled = true;

  function ensureContext() {
    if (!enabled) return null;
    const AudioCtor = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!context) {
      try {
        context = new AudioCtor();
      } catch (error) {
        return null;
      }
    }
    if (context.state === 'suspended') {
      context.resume().catch(function () {});
    }
    return context;
  }

  function tone(freq, duration, options) {
    const ctx = ensureContext();
    if (!ctx) return;
    const opts = options || {};
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + (opts.delay || 0);
    const volume = opts.volume == null ? 0.035 : opts.volume;

    oscillator.type = opts.type || 'sine';
    oscillator.frequency.setValueAtTime(freq, start);
    if (opts.endFreq) {
      oscillator.frequency.exponentialRampToValueAtTime(opts.endFreq, start + duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  function play(name) {
    if (!enabled) return;
    switch (name) {
      case 'rotate':
        tone(510, 0.07, { type: 'triangle', volume: 0.022 });
        break;
      case 'click':
        tone(420, 0.06, { type: 'sine', volume: 0.025 });
        break;
      case 'hint':
        tone(660, 0.1, { type: 'sine', volume: 0.03 });
        tone(880, 0.16, { type: 'sine', volume: 0.024, delay: 0.08 });
        break;
      case 'error':
        tone(180, 0.22, { type: 'sawtooth', volume: 0.028, endFreq: 120 });
        break;
      case 'success':
        [523, 659, 784, 1046].forEach(function (freq, index) {
          tone(freq, 0.24, { type: 'triangle', volume: 0.035, delay: index * 0.1 });
        });
        break;
      case 'star':
        tone(880, 0.14, { type: 'sine', volume: 0.028, delay: 0.1 });
        break;
      default:
        break;
    }
  }

  FF.Audio = {
    unlock: function () { ensureContext(); },
    setEnabled: function (value) {
      enabled = !!value;
      if (enabled) ensureContext();
    },
    isEnabled: function () { return enabled; },
    play
  };
})(typeof window !== 'undefined' ? window : globalThis);
