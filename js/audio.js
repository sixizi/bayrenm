// All sound of the stadium, made on the spot with WebAudio: wind, crowd, ventilation, steps, reverb, doors, lift, ball, whistle.
//   const audio = makeAudio();  button.onclick = () => audio.start();  every frame: audio.update(dt);
//
// Nothing is a recording and nothing is a tune. The crowd is a few dozen invented voices that speak random syllables: no words,
// no chants. Every call is safe before start() and where audio does not exist: it then does nothing.
import { rng } from './util.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;

// ---- raw material: buffers -----------------------------------------------------------------------------------------------------
/** Noise that loops without a seam: the tail is faded into the head. tilt 0 = white, 1 = pink. */
function noise(ctx, seconds, tilt, seed) {
  const sr = ctx.sampleRate, n = Math.floor(seconds * sr), x = Math.floor(0.25 * sr), out = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const r = rng(seed + c), d = out.getChannelData(c), all = new Float32Array(n + x); let a = 0, b = 0, e = 0;
    for (let i = 0; i < n + x; i++) { const w = r() * 2 - 1; if (tilt) { a = 0.99765 * a + w * 0.0990460; b = 0.963 * b + w * 0.2965164; e = 0.57 * e + w * 1.0526913; all[i] = (a + b + e + w * 0.1848) * 0.16; } else all[i] = w * 0.5; }
    for (let i = 0; i < n; i++) d[i] = i < x ? all[i] * Math.sqrt(i / x) + all[n + i] * Math.sqrt(1 - i / x) : all[i];
  }
  return out;
}
/** Impulse response: a few early reflections, then noise that dies away and grows dull, as air and concrete make it. */
function impulse(ctx, { seconds, rt60, start, bright, early }, seed) {
  const sr = ctx.sampleRate, n = Math.floor(seconds * sr), out = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const r = rng(seed + c), d = out.getChannelData(c), s0 = Math.floor(start * sr); let y = 0;
    for (let i = s0; i < n; i++) { const t = (i - s0) / sr, k = bright * Math.exp(-t * 2.2 / rt60) + 0.03; y += k * ((r() * 2 - 1) - y); d[i] = y / Math.sqrt(k) * Math.exp(-6.91 * t / rt60) * Math.min(1, t / 0.02) * Math.min(1, (n - i) / (0.05 * sr)); }
    for (const [t, g] of early) { const at = Math.floor((t + (r() - 0.5) * 0.004) * sr), w = Math.floor((0.002 + t * 0.03) * sr); let z = 0; for (let i = 0; i < w && at + i < n; i++) { z += 0.4 * ((r() * 2 - 1) - z); d[at + i] += z * g * (1 - i / w); } }
  }
  return out;
}
/** Hands of a scattered applause. Each clap is a short, slightly pitched burst. */
function claps(ctx, seconds, perSecond, seed) {
  const sr = ctx.sampleRate, n = Math.floor(seconds * sr), out = ctx.createBuffer(2, n, sr), r = rng(seed), people = Array.from({ length: Math.round(perSecond / 3.6) }, () => ({ next: r() * 0.6, gap: 0.2 + r() * 0.13, f: 800 + r() * 1500, g: 0.12 + r() ** 3, pan: r() }));
  for (const p of people) for (let t = p.next; t < seconds; t += p.gap * (0.88 + r() * 0.24)) {
    const at = Math.floor(t * sr), w = Math.floor((0.007 + r() * 0.012) * sr), k = 2 * Math.PI * p.f * (0.93 + r() * 0.14) / sr, q = Math.exp(-1 / (0.0022 * sr)), l = p.g * Math.sqrt(1 - p.pan), m = p.g * Math.sqrt(p.pan), L = out.getChannelData(0), R = out.getChannelData(1); let y1 = 0, y2 = 0;
    for (let i = 0; i < w; i++) { const y = (r() * 2 - 1) * Math.exp(-i / (w * 0.22)) + 2 * q * Math.cos(k) * y1 - q * q * y2; y2 = y1; y1 = y; const j = (at + i) % n; L[j] += y * l * 0.06; R[j] += y * m * 0.06; }
  }
  return out;
}
/** Many people talking at once. Each voice is a buzz through moving formants, in phrases with pauses; rendered off the main thread. */
async function babble(rate, seconds, voices, seed) {
  const Off = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext, x = 0.6, sr = Math.min(rate, 24000), o = new Off(2, Math.ceil((seconds + x) * sr), sr), r = rng(seed), bus = o.createGain(), hiss = o.createBufferSource(); bus.connect(o.destination);
  hiss.buffer = noise(o, 3, 0, seed + 77); hiss.loop = true; hiss.start();
  const vowels = [[730, 1090], [570, 840], [440, 1020], [300, 870], [530, 1840], [390, 1990], [270, 2290], [490, 1350], [660, 1720]];
  for (let v = 0; v < voices; v++) {
    const high = r() < 0.45, f0 = high ? 175 + r() * 70 : 92 + r() * 48, size = high ? 1.14 : 1, buzz = o.createOscillator(), env = o.createGain(), pan = o.createStereoPanner(), far = o.createBiquadFilter(), level = 0.05 + 0.16 * r() ** 2.5, F = [0, 1, 2].map(() => { const f = o.createBiquadFilter(); f.type = 'bandpass'; f.frequency.automationRate = 'k-rate'; f.Q.value = 6; return f; }), breath = o.createGain(), airy = o.createBiquadFilter();
    buzz.type = 'sawtooth'; env.gain.value = 0; breath.gain.value = 0; airy.type = 'bandpass'; airy.frequency.value = 3200 + r() * 2200; airy.Q.value = 1.2; far.type = 'lowpass'; far.frequency.value = 1400 + r() * 3600; pan.pan.value = r() * 1.8 - 0.9; F[2].frequency.value = 2650 * size;
    [1, 0.55, 0.22].forEach((g, i) => { const k = o.createGain(); k.gain.value = g; buzz.connect(F[i]).connect(k).connect(env); }); hiss.connect(airy).connect(breath).connect(far); env.connect(far).connect(pan).connect(bus);
    let t = r() * 2.5; while (t < seconds + x) {
      const phrase = 3 + Math.floor(r() * 11), lift = 0.9 + r() * 0.3, loud = level * (0.6 + r() * 0.8);
      for (let s = 0; s < phrase && t < seconds + x; s++) {
        const len = 0.09 + r() * 0.17, [a, b] = vowels[Math.floor(r() * vowels.length)], stress = 0.55 + r() * 0.6;
        buzz.frequency.setTargetAtTime(f0 * lift * (1.08 - 0.2 * s / phrase) * (0.94 + r() * 0.14), t, 0.035); F[0].frequency.setTargetAtTime(a * size, t, 0.025); F[1].frequency.setTargetAtTime(b * size, t, 0.03);
        env.gain.setTargetAtTime(loud * stress, t, 0.016); env.gain.setTargetAtTime(loud * stress * 0.12, t + len * 0.72, 0.022); if (r() < 0.4) { breath.gain.setTargetAtTime(loud * 0.25, t + len * 0.8, 0.008); breath.gain.setTargetAtTime(0, t + len * 0.8 + 0.04, 0.012); } t += len;
      }
      env.gain.setTargetAtTime(0, t, 0.04); t += 0.35 + r() ** 2 * 3.2;
    }
    buzz.start(); }
  const long = await new Promise((ok, no) => { o.oncomplete = e => ok(e.renderedBuffer); o.startRendering()?.catch?.(no); }), n = Math.floor(seconds * sr), w = Math.floor(x * sr), out = o.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) { const a = long.getChannelData(c), d = out.getChannelData(c); let sum = 0; for (let i = 0; i < n; i++) { d[i] = i < w ? a[i] * Math.sqrt(i / w) + a[n + i] * Math.sqrt(1 - i / w) : a[i]; sum += d[i] * d[i]; } const k = 0.12 / Math.sqrt(sum / n || 1); for (let i = 0; i < n; i++) d[i] *= k; }
  return out;
}

// What a foot does to the floor: [filter, Hz, Q, attack s, decay s, gain, delay as a share of the roll from heel to toe]
const FLOORS = {
  concrete: { reverb: 0.5, thud: [105, 0.05, 0.30], parts: [['bandpass', 1500, 0.8, 0.001, 0.034, 0.55, 0], ['highpass', 4200, 0.5, 0.004, 0.05, 0.05, 0.3], ['bandpass', 2300, 0.8, 0.002, 0.042, 0.24, 1]] },
  tile:     { reverb: 0.9, thud: [140, 0.03, 0.18], parts: [['bandpass', 2500, 1.8, 0.0006, 0.024, 0.75, 0], ['bandpass', 5200, 1.2, 0.0006, 0.012, 0.16, 0], ['bandpass', 3300, 1.6, 0.001, 0.028, 0.32, 1]] },
  carpet:   { reverb: 0.2, thud: [78, 0.07, 0.34], parts: [['lowpass', 380, 0.7, 0.004, 0.06, 0.62, 0], ['bandpass', 1700, 0.6, 0.012, 0.07, 0.05, 0.5], ['lowpass', 520, 0.7, 0.005, 0.05, 0.26, 1]] },
  grass:    { reverb: 0.1, thud: [70, 0.06, 0.30], parts: [['bandpass', 3400, 0.5, 0.016, 0.075, 0.17, 0], ['lowpass', 260, 0.7, 0.004, 0.06, 0.5, 0.05], ['bandpass', 2100, 0.6, 0.02, 0.09, 0.13, 1]] },
};

export function makeAudio({ context } = {}) {
  const r = rng(20261), state = { indoor: 0, reverb: 0.2, crowd: 0.6, volume: 0.7, muted: false };
  let ctx = null, N = null, ready = false, foot = 1, clock = 0, tick = 0, gust = 0.4, gustTo = 0.4, mood = 0.5, moodTo = 0.5, swell = 0, swellTo = 0, swellFor = 0, wait = 14, hear = null;
  const quiet = fn => (...a) => { if (!ctx || ctx.state === 'closed') return; try { return fn(...a); } catch { /* silence is no error */ } };
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filter = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.frequency.automationRate = 'k-rate'; if (to) b.connect(to); return b; };       // k-rate: a gliding filter must not be computed anew for every sample
  const loop = (buffer, to, rate = 1, offset = 0) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, offset % buffer.duration); return s; };
  const glide = (param, v, seconds) => param.setTargetAtTime(v, ctx.currentTime, Math.max(0.005, seconds / 3));

  function wire() {
    N = {}; N.limit = ctx.createDynamicsCompressor(); Object.assign(N.limit.threshold, { value: -13 }); N.limit.ratio.value = 5; N.limit.attack.value = 0.004; N.limit.release.value = 0.22; N.limit.connect(ctx.destination);
    N.master = gain(0, N.limit); N.near = gain(1, N.master);                                       // steps, doors, ball
    N.small = ctx.createConvolver(); N.hall = ctx.createConvolver(); N.bowl = ctx.createConvolver(); N.smallOut = gain(0, N.master); N.hallOut = gain(0, N.master); N.bowlOut = gain(0, N.master); N.small.connect(N.smallOut); N.hall.connect(N.hallOut); N.bowl.connect(N.bowlOut);
    N.send = gain(1); N.send.connect(N.small); N.send.connect(N.hall); N.send.connect(N.bowl);
    N.pink = noise(ctx, 9, 1, 11); N.white = noise(ctx, 2, 0, 31);
    // wind: a low body and a moving breath
    N.wind = gain(0, N.master); N.windLow = filter('lowpass', 190, 0.5, gain(1.5, N.wind)); N.windAir = filter('bandpass', 520, 0.9, N.windAirGain = gain(0.3, N.wind)); loop(N.pink, N.windLow, 0.8); loop(N.pink, N.windAir, 1, 4);
    // ventilation: air through ducts and a motor far away
    N.vent = gain(0, N.master); loop(N.pink, filter('lowpass', 300, 0.6, gain(0.9, N.vent)), 0.7, 2); loop(N.pink, filter('bandpass', 1300, 0.5, gain(0.12, N.vent)), 1, 6);
    for (const [f, g] of [[98.4, 0.05], [147.3, 0.022], [196.9, 0.012]]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(gain(g, N.vent)); o.start(); }
    // crowd: everything goes through one wall of concrete when the visitor is inside
    N.wall = filter('lowpass', 9000, 0.4, N.crowd = gain(0, N.master)); N.talk = gain(0, N.wall); N.roar = gain(0, N.wall); N.hands = gain(0, N.wall);
    N.roarF = [[430, 0.8, 1], [840, 1.1, 0.8], [1250, 1.3, 0.42], [2600, 1.2, 0.12]].map(([f, q, g]) => { const b = filter('bandpass', f, q, gain(g, N.roar)); loop(N.pink, b, 1.1, f / 300); return b; });
  }
  const breath = () => new Promise(ok => setTimeout(ok, 0));                                        // let a frame pass between two pieces of work
  async function fill() {
    N.small.buffer = impulse(ctx, { seconds: 0.55, rt60: 0.42, start: 0.004, bright: 0.45, early: [[0.007, 0.8], [0.013, 0.6], [0.021, 0.5]] }, 41); await breath();
    N.hall.buffer = impulse(ctx, { seconds: 1.9, rt60: 1.6, start: 0.012, bright: 0.5, early: [[0.018, 0.9], [0.031, 0.7], [0.047, 0.6], [0.071, 0.4]] }, 51); await breath();
    N.bowl.buffer = impulse(ctx, { seconds: 3.4, rt60: 3.1, start: 0.09, bright: 0.32, early: [[0.17, 0.7], [0.29, 0.5], [0.44, 0.35], [0.61, 0.2]] }, 61); await breath();
    N.clap = claps(ctx, 7, 190, 71); await breath(); loop(N.clap, N.hands); loop(N.clap, N.hands, 0.91, 3);
    const talk = await babble(ctx.sampleRate, 11, 34, 81); if (ctx.state === 'closed') return; for (const [rate, at, g] of [[1, 0, 1], [0.89, 5, 0.85], [1.13, 9, 0.6]]) loop(talk, gain(g, N.talk), rate, at);
    N.shout = gain(0, N.wall); loop(talk, filter('highpass', 500, 0.5, N.shout), 1.42, 2); ready = true;
  }

  /** One short event of filtered noise. */
  function burst(to, [type, f, q, attack, decay, g], at, bend = 1) {
    const s = ctx.createBufferSource(), e = ctx.createGain(), b = filter(type, f, q, e); s.buffer = N.white; e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(g, at + attack); e.gain.setTargetAtTime(0, at + attack, decay / 2.3); if (bend !== 1) b.frequency.exponentialRampToValueAtTime(f * bend, at + attack + decay);
    s.connect(b); e.connect(to); s.start(at, r() * 1.4, attack + decay * 3.2); s.onended = () => e.disconnect();
  }
  /** One short event of a sliding tone. */
  function tone(to, f0, f1, attack, decay, g, at, type = 'sine') {
    const o = ctx.createOscillator(), e = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + attack + decay); e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(g, at + attack); e.gain.setTargetAtTime(0, at + attack, decay / 2.3);
    o.connect(e).connect(to); o.start(at); o.stop(at + attack + decay * 3.2); o.onended = () => e.disconnect();
  }
  /** A place in front of the listener, with its share of reverb. It removes itself after `life` seconds. */
  function spot(level, pan, wet, life = 2) { const p = ctx.createStereoPanner(), g = gain(level, p); p.pan.value = pan; p.connect(N.near); const w = gain(wet, N.send); p.connect(w); setTimeout(() => { p.disconnect(); w.disconnect(); }, life * 1000 + 500); return g; }

  function level() { if (!ctx) return; glide(N.master.gain, state.muted ? 0 : state.volume ** 1.6 * 1.5, 0.15); }
  function place(seconds = 0.9) {
    const i = state.indoor, v = clamp(state.reverb, 0, 1), open = 1 - i;
    glide(N.wind.gain, 0.13 * open * (0.4 + gust), seconds); glide(N.vent.gain, 0.10 * i, seconds * 1.4);
    glide(N.wall.frequency, 300 * (9000 / 300) ** open, seconds); glide(N.crowd.gain, mix(0.42, 1, open), seconds);   // outside again: the sound opens up
    glide(N.smallOut.gain, i * (1 - v) * 0.9, seconds); glide(N.hallOut.gain, i * v * 1.1, seconds); glide(N.bowlOut.gain, open * 0.4 * (0.4 + v), seconds);
  }
  function crowdNow(seconds = 0.35) {
    const c = state.crowd, full = c <= 0.001 ? 0 : 0.25 + 0.75 * c ** 0.7, s = Math.min(1, swell);
    glide(N.talk.gain, full * (0.24 + 0.22 * mood + 0.30 * s), seconds); glide(N.roar.gain, full * (0.05 + 0.13 * mood * c + 0.55 * s * c), seconds);
    N.roarF.forEach((f, i) => glide(f.frequency, [430, 840, 1250, 2600][i] * (1 + 0.22 * s + 0.05 * (mood - 0.5)), seconds));
  }
  function rise(to, seconds) { swellTo = to; swellFor = seconds; }

  async function start() {
    if (ctx) { try { if (ctx.resume && !context) await ctx.resume(); } catch { /* stays silent */ } return ready; }
    try {
      const A = globalThis.AudioContext || globalThis.webkitAudioContext; if (!context && !A) return false;
      ctx = context || new A({ latencyHint: 'interactive' }); if (!context) ctx.resume?.()?.catch?.(() => {});
      wire(); level(); place(0.05); await fill(); crowdNow(2.5); level(); return true;
    } catch { try { if (!context) ctx?.close?.(); } catch { /* nothing to close */ } ctx = null; return false; }
  }
  if (!context && globalThis.document) document.addEventListener('visibilitychange', hear = () => { if (!ctx) return; try { (document.hidden ? ctx.suspend() : ctx.resume())?.catch?.(() => {}); } catch { /* keep going */ } });

  const sounds = {
    click(t) { const s = spot(0.5, 0, 0, 0.3); burst(s, ['bandpass', 2100, 1.4, 0.001, 0.018, 0.22], t); tone(s, 820, 620, 0.002, 0.03, 0.05, t); },
    travel(t) { const s = spot(0.5, 0, 0.3, 1.5); burst(s, ['bandpass', 260, 0.8, 0.28, 0.5, 0.5], t, 2.6); },
    door(t) { const s = spot(0.8, 0.1, 0.7, 2.2); burst(s, ['bandpass', 1900, 2, 0.001, 0.02, 0.5], t); tone(s, 310, 240, 0.001, 0.04, 0.12, t + 0.03); burst(s, ['bandpass', 420, 0.7, 0.18, 0.35, 0.12], t + 0.08, 0.7); burst(s, ['lowpass', 240, 0.8, 0.003, 0.10, 0.9], t + 0.72); tone(s, 96, 58, 0.002, 0.13, 0.4, t + 0.72); burst(s, ['bandpass', 1500, 2, 0.001, 0.02, 0.3], t + 0.75); },
    lift(t) { const s = spot(0.2, 0, 0.25, 4.5), e = gain(0, s), o = ctx.createOscillator(), o2 = ctx.createOscillator(), low = filter('lowpass', 260, 0.7, e); o.type = o2.type = 'triangle'; for (const [x, k] of [[o, 1], [o2, 1.503]]) { x.frequency.setValueAtTime(48 * k, t); x.frequency.linearRampToValueAtTime(74 * k, t + 0.9); x.frequency.setValueAtTime(74 * k, t + 2.1); x.frequency.linearRampToValueAtTime(44 * k, t + 3); x.connect(low); x.start(t); x.stop(t + 3.3); }
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.5, t + 0.7); e.gain.setValueAtTime(0.5, t + 2.2); e.gain.linearRampToValueAtTime(0, t + 3.1); burst(s, ['lowpass', 700, 0.5, 0.7, 1.6, 0.16], t + 0.1); burst(s, ['lowpass', 200, 0.7, 0.003, 0.09, 0.7], t + 3.05); },
    arrive(t) { const s = spot(0.4, 0, 0.5, 2.6); for (const [k, g, d] of [[1, 0.16, 0.9], [2.76, 0.05, 0.35], [5.4, 0.018, 0.14]]) tone(s, 587 * k, 586 * k, 0.003, d, g * 0.7, t); burst(s, ['bandpass', 700, 0.6, 0.25, 0.4, 0.14], t + 0.3, 1.5); },
    photo(t) { const s = spot(0.7, 0, 0.1, 0.5); burst(s, ['bandpass', 3100, 1.2, 0.0006, 0.014, 0.5], t); burst(s, ['bandpass', 1500, 1, 0.001, 0.03, 0.4], t + 0.065); },
  };

  return {
    /** Call it inside a click. Resolves to true when everything sounds; false where there is no audio. */
    start,
    /** indoor: true / false or 0..1 (a gate is half open); reverb: 0 dry room .. 1 long hall. */
    setZone(z = {}) { state.indoor = clamp(+(z.indoor ?? state.indoor) || 0, 0, 1); state.reverb = clamp(z.reverb ?? state.reverb, 0, 1); quiet(place)(); },
    setCrowd(v) { state.crowd = clamp(+v || 0, 0, 1); quiet(crowdNow)(1.5); },
    /** One footfall. surface: concrete | grass | carpet | tile; speed in m/s. */
    step: quiet((surface, speed = 1.5) => {
      const f = FLOORS[surface] || FLOORS.concrete, v = clamp((speed - 1) / 3.5, 0, 1), t = ctx.currentTime + 0.004, roll = mix(0.10, 0.045, v) * (0.9 + r() * 0.2), vary = 0.9 + r() * 0.2; foot = -foot;
      const s = spot(mix(0.38, 0.66, v) * (0.82 + r() * 0.3), foot * 0.14, f.reverb, 1); tone(s, f.thud[0] * vary * 1.5, f.thud[0] * vary * 0.75, 0.002, f.thud[1], f.thud[2] * mix(1, 1.5, v), t);
      for (const [type, hz, q, a, d, g, late] of f.parts) burst(s, [type, hz * vary * (0.94 + r() * 0.12) * mix(1, 1.18, v), q, a, d, g * (0.8 + r() * 0.4)], t + late * roll);
    }),
    /** name: click | travel | door | lift | arrive | photo. Unknown names are ignored. */
    ui: quiet(name => sounds[name]?.(ctx.currentTime + 0.004)),
    /** power 0..1 */
    kick: quiet((power = 0.5) => { const p = clamp(power, 0, 1), t = ctx.currentTime + 0.003, s = spot(mix(0.35, 1.05, p), 0, 0.5, 2); tone(s, mix(130, 185, p), 48, 0.0015, 0.10, 0.75, t); burst(s, ['bandpass', mix(420, 620, p), 2.2, 0.001, 0.04, 0.8], t); burst(s, ['bandpass', mix(1200, 2400, p), 0.9, 0.0006, 0.018, mix(0.15, 0.55, p)], t); }),
    /** A goal: the stands jump up. strength 0..1 */
    cheer: quiet((strength = 1) => {
      const s = clamp(strength, 0, 1) * (state.crowd <= 0.001 ? 0 : 0.35 + 0.65 * state.crowd), t = ctx.currentTime; if (!s) return; swell = Math.max(swell, 0.25); rise(1.0 * s, 4.2); wait = 22;
      if (N.shout) { const g = N.shout.gain; g.cancelScheduledValues(t); g.setTargetAtTime(0.75 * s, t + 0.08, 0.16); g.setTargetAtTime(0.35 * s, t + 1.6, 0.8); g.setTargetAtTime(0, t + 4, 1.6); }
      const h = N.hands.gain; h.cancelScheduledValues(t); h.setTargetAtTime(0.5 * s, t + 1.4, 0.9); h.setTargetAtTime(0, t + 7, 2.2);
    }),
    /** The referee. kind: short | long | end */
    whistle: quiet((kind = 'short') => {
      let t = ctx.currentTime + 0.01; const s = spot(0.32, 0.2, 0.8, 5);
      for (const len of { short: [0.3], long: [0.9], end: [0.4, 0.4, 1.3] }[kind] || [0.3]) {
        const e = gain(0, s), trill = ctx.createOscillator(), deep = gain(130), beat = gain(0.3), am = gain(0.7, e); trill.frequency.setValueAtTime(30, t); trill.frequency.linearRampToValueAtTime(41, t + 0.12); trill.connect(deep); trill.connect(beat); beat.connect(am.gain);
        for (const [f, g] of [[2710, 0.34], [3065, 0.22], [5420, 0.05]]) { const o = ctx.createOscillator(); o.frequency.setValueAtTime(f * 0.94, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.03); deep.connect(o.frequency); o.connect(gain(g, am)); o.start(t); o.stop(t + len + 0.1); }
        e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 0.018); e.gain.setValueAtTime(1, t + len - 0.05); e.gain.linearRampToValueAtTime(0, t + len + 0.03); burst(e, ['bandpass', 3000, 1.2, 0.02, len, 0.16], t); trill.start(t); trill.stop(t + len + 0.1); t += len + 0.22;
      }
    }),
    setVolume(v) { state.volume = clamp(+v || 0, 0, 1); quiet(level)(); },
    setMuted(b) { state.muted = !!b; quiet(level)(); },
    /** Every frame: gusts, mood of the crowd, swells. Costs nothing before start(). */
    update: quiet(dt => {
      clock += dt; tick += dt; if (tick < 0.12) return; const d = Math.min(tick, 0.5); tick = 0;
      if (r() < d / 3.5) gustTo = r() ** 1.6; gust += (gustTo - gust) * (1 - Math.exp(-d / 1.6)); if (r() < d / 6) moodTo = 0.15 + r() * 0.85; mood += (moodTo - mood) * (1 - Math.exp(-d / 3.5));
      glide(N.windAir.frequency, 330 + 620 * gust, 1.2); glide(N.windAirGain.gain, 0.10 + 0.5 * gust * gust, 1); glide(N.wind.gain, 0.13 * (1 - state.indoor) * (0.4 + gust), 0.9);
      if (!ready) return; swellFor -= d; swell += ((swellFor > 0 ? swellTo : 0) - swell) * (1 - Math.exp(-d / (swellFor > 0 ? 0.35 : 2.6)));   // up fast, down slowly
      if ((wait -= d) < 0) { wait = 16 + r() * 34; const kind = r(), c = state.crowd; if (c > 0.05) { if (kind < 0.5) rise(0.22 + r() * 0.2, 1.6 + r() * 2.2); else if (kind < 0.8) rise(0.45 + r() * 0.25, 0.7 + r() * 0.5); else { const h = N.hands.gain, t = ctx.currentTime, g = 0.10 + 0.14 * r(); h.setTargetAtTime(g * c, t, 0.7); h.setTargetAtTime(0, t + 2.5 + r() * 3, 1.3); } } }
      crowdNow();
    }),
    get running() { return !!ctx && ctx.state === 'running' && ready; },
    dispose() { if (hear) document.removeEventListener('visibilitychange', hear); try { if (!context) ctx?.close?.(); } catch { /* closed already */ } ctx = null; },
  };
}
