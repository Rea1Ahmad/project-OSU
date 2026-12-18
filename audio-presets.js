(function () {
  const presets = {
    pulse: 'Pulse drive',
    chill: 'Soft steps',
    arcade: 'Neon arcade'
  };

  let context;
  let timer;
  let active = false;

  function tone(frequency, at, duration, waveform, volume) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();

    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(frequency, at);
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(volume, at + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(envelope);
    envelope.connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.01);
  }

  function kick(at) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(130, at);
    oscillator.frequency.exponentialRampToValueAtTime(42, at + 0.12);
    envelope.gain.setValueAtTime(0.7, at);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    oscillator.connect(envelope);
    envelope.connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.21);
  }

  function noise(at, duration, volume) {
    const length = Math.ceil(context.sampleRate * duration);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();

    source.buffer = buffer;
    filter.type = 'highpass';
    filter.frequency.value = 3500;
    envelope.gain.setValueAtTime(volume, at);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(context.destination);
    source.start(at);
  }

  function playStep(preset, step, at) {
    const beat = step % 8;

    if (preset === 'pulse') {
      if (beat === 0 || beat === 4) kick(at);
      if (beat === 2 || beat === 6) noise(at, 0.14, 0.2);
      noise(at, 0.035, beat % 2 === 0 ? 0.07 : 0.035);
      return;
    }

    if (preset === 'chill') {
      if (beat === 0 || beat === 4) tone(82, at, 0.24, 'sine', 0.24);
      if (beat === 0 || beat === 2 || beat === 4 || beat === 6) {
        const notes = [261.63, 329.63, 392, 329.63];
        tone(notes[(step / 2) % notes.length], at, 0.32, 'sine', 0.11);
      }
      if (beat % 2 === 1) noise(at, 0.025, 0.018);
      return;
    }

    if (beat === 0 || beat === 3 || beat === 4 || beat === 7) kick(at);
    if (beat === 2 || beat === 6) noise(at, 0.12, 0.16);
    if (beat % 2 === 1) noise(at, 0.03, 0.045);
    if (beat === 1 || beat === 5) {
      const notes = [440, 523.25, 659.25, 523.25];
      tone(notes[(step / 2) % notes.length], at, 0.12, 'square', 0.045);
    }
  }

  async function start(preset, bpm, offsetMs) {
    stop();
    if (!presets[preset]) return;

    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) throw new Error('Web Audio is not supported in this browser.');

    context = context || new AudioContext();
    await context.resume();

    const secondsPerStep = 60 / bpm / 2;
    const positionSeconds = Math.max(0, offsetMs / 1000);
    const songStartAt = context.currentTime + 0.08 - positionSeconds;
    let nextStep = Math.ceil(positionSeconds / secondsPerStep);
    active = true;

    timer = window.setInterval(() => {
      if (!active) return;

      const horizon = context.currentTime + 0.12;
      while (songStartAt + nextStep * secondsPerStep <= horizon) {
        const at = songStartAt + nextStep * secondsPerStep;
        if (at >= context.currentTime) playStep(preset, nextStep, at);
        nextStep++;
      }
    }, 25);
  }

  function stop() {
    active = false;
    if (timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  }

  window.BuiltinAudio = { presets, start, stop };
})();
