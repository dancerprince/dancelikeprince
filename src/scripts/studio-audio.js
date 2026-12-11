// All sound is synthesized, and the audio graph is created only on user input.
export function studioAudio(button) {
  let enabled = false;
  try { enabled = localStorage.getItem('hang-time-sound') === 'on'; } catch {}
  let context, noise, lastStep = -Infinity;
  const waiting = new Set();
  let pitches = [];
  const stepPitches = [73, 86, 103, 140, 188, 240];
  const refresh = () => {
    button.setAttribute('aria-pressed', String(enabled));
    button.title = enabled ? 'Mute sound effects' : 'Unmute sound effects';
  };
  const unlock = () => {
    if (!enabled) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      context ||= new Audio();
      if (context.state === 'suspended') context.resume().then(() => {
        const effects = [...waiting]; waiting.clear();
        for (const effect of effects) play(effect);
      }).catch(() => waiting.clear());
    } catch { /* Audio is optional. */ }
  };
  const set = (value) => {
    enabled = value;
    try { localStorage.setItem('hang-time-sound', value ? 'on' : 'off'); } catch {}
    refresh(); unlock();
  };
  function tone(type, start, end, duration, gain, offset = 0) {
    const t = context.currentTime + offset;
    const osc = context.createOscillator(), amp = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(start, t);
    osc.frequency.exponentialRampToValueAtTime(end, t + duration);
    amp.gain.setValueAtTime(.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + .002);
    amp.gain.exponentialRampToValueAtTime(.0001, t + duration);
    osc.connect(amp).connect(context.destination);
    osc.start(t); osc.stop(t + duration + .002);
  }
  function hiss(duration, volume, sweep = false) {
    const t = context.currentTime;
    if (!noise) {
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
    }
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), amp = context.createGain();
    source.buffer = noise;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(sweep ? 140 : 1700, t);
    if (sweep) {
      filter.frequency.exponentialRampToValueAtTime(1850, t + duration * .55);
      filter.frequency.exponentialRampToValueAtTime(140, t + duration);
    }
    amp.gain.setValueAtTime(.0001, t);
    amp.gain.exponentialRampToValueAtTime(volume, t + (sweep ? .24 : .002));
    amp.gain.exponentialRampToValueAtTime(.0001, t + duration);
    source.connect(filter).connect(amp).connect(context.destination);
    source.start(t); source.stop(t + duration);
  }
  function play(effect, index = 0) {
    if (!enabled || !context) return;
    if (context.state !== 'running') {
      if (effect === 'curtain' || effect === 'click') waiting.add(effect);
      return;
    }
    if (effect === 'hover') {
      if (!pitches.length) {
        pitches = [330, 660, 825, 1040];
        for (let i = pitches.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pitches[i], pitches[j]] = [pitches[j], pitches[i]];
        }
      }
      const f = pitches.pop();
      tone('sine', f, f, .045, .07); tone('triangle', f * 2, f * 2, .045, .014);
    } else if (effect === 'step') {
      const now = performance.now();
      if (now - lastStep < 45) return;
      lastStep = now;
      const f = stepPitches[((index % 6) + 6) % 6];
      tone('sine', f * 1.55, f, .095, .08); hiss(.014, .038);
    } else if (effect === 'click') {
      tone('sine', 150, 52, .12, .08); hiss(.023, .055);
    } else if (effect === 'curtain') {
      hiss(.75, .26, true);
    } else if (effect === 'scramble') {
      for (let i = 0; i < 8; i++) { const f = 1250 + Math.random() * 1750; tone('square', f, f, .008, .012, i * .052); }
    }
  }
  refresh();
  button.addEventListener('click', () => { set(!enabled); play('click'); });
  document.addEventListener('click', unlock, { capture: true, once: true });
  return { set, play };
}
