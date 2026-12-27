// Every screen of js/ui.js over a painted stand-in for the scene.
// Query: s=title|loading|hud|map|tour|settings|pause|lift|touch|photo|error|toast|fade   at=x,y,z,yaw (visitor)   p=0..1 (loading)   level=<level id>
//        sheet=title,hud,...&frame=390x844   several screens side by side, each in a frame of that size (for one screenshot)
//        s=audio  renders js/audio.js offline and draws level and spectrum of every sound, prints AUDIO lines
//        still=1  no movement (prefers-reduced-motion)   test=1   runs the state checks and prints UI lines
import { STOPS } from '../js/plan.js';
import { makeUI, SETTINGS, TOUR } from '../js/ui.js';
import { makeAudio } from '../js/audio.js';
const q = new URLSearchParams(location.search);
if (q.get('still')) { const real = window.matchMedia.bind(window); window.matchMedia = s => (s.includes('reduced-motion') ? { matches: true } : real(s)); }      // the state after all movement

if (q.get('sheet')) {
  const [w, h] = (q.get('frame') || '390x844').split('x'); document.body.style.cssText = 'display:flex;gap:12px;background:#777;height:auto;overflow:visible';
  for (const s of q.get('sheet').split(',')) { const f = document.createElement('iframe'), [name, extra] = s.split('~'); f.src = `ui.html?s=${name}${extra ? '&' + extra.replaceAll(';', '&') : ''}`; f.style.cssText = `width:${w}px;height:${h}px;border:0;flex:none`; document.body.append(f); }
} else if (q.get('s') === 'audio') audio(); else run();

function run() {
  const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%'; document.body.append(c); paint(c);
  const s = q.get('s') || 'title', ui = makeUI(document.body, { touch: s === 'touch' || q.has('touch') ? true : undefined }), v = (q.get('at') || '4,0,-20,2.6').split(',').map(Number); window.ui = ui;
  for (const e of ['start', 'pause', 'resume', 'travel', 'lift', 'tour', 'setting', 'photo', 'action']) ui.on(e, (...a) => console.log('UI event', e, JSON.stringify(a)));
  ui.setVisitor(...v);
  if (q.get('test')) return test(ui);
  if (s === 'title') ui.show('title'); else if (s === 'loading') { ui.show('loading'); ui.setProgress(+(q.get('p') || 0.62), '浇筑看台，安装座椅'); } else if (s === 'error') ui.showError();
  else { ui.show('hud'); ui.setZone(q.get('zone') || '主环廊'); }
  if (s === 'hud' || s === 'touch') ui.setPrompt({ key: 'E', text: '乘电梯' });
  if (s === 'tour') ui.setTour(+(q.get('i') || 2)); if (['map', 'settings', 'pause', 'photo'].includes(s)) ui.open(s); if (s === 'lift') ui.openLift('concourse');
  if (s === 'map' && q.get('level')) [...document.querySelectorAll('.cr-level')].find(b => b.textContent.startsWith(q.get('level')))?.click();
  if (s === 'toast') ui.toast('照片已下载'); if (s === 'fade') ui.fade(true, { text: '云端观景廊' });
  if (q.get('small')) setTimeout(() => document.querySelector('.cr-zone').classList.remove('is-new'), 50);
}

// A bright stand and a lawn: the hardest ground for light text.
function paint(c) {
  const g = c.getContext('2d'), w = c.width = innerWidth, h = c.height = innerHeight, sky = g.createLinearGradient(0, 0, 0, h * 0.4); sky.addColorStop(0, '#7fb0dc'); sky.addColorStop(1, '#cfe2f0'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) { g.fillStyle = `hsl(${188 + i % 3} ${40 - i * 0.3}% ${22 + (i % 2) * 9}%)`; g.fillRect(0, h * (0.2 + i * 0.009), w, h * 0.009); } g.fillStyle = '#c9c6bd'; for (let i = 0; i < 14; i++) g.fillRect(w * i / 14, h * 0.2, 6, h * 0.36);
  for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#5fa243' : '#6fb551'; g.fillRect(0, h * (0.56 + 0.44 * (i / 9) ** 1.6), w, h); } g.fillStyle = '#f4f6f2'; g.fillRect(0, h * 0.72, w, 5);
}

async function test(ui) {
  const log = [], ok = (name, v) => console.log(`UI ${v ? 'ok  ' : 'FAIL'} ${name}`), key = code => dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })), wait = ms => new Promise(r => setTimeout(r, ms)), $ = s => document.querySelector(s);
  for (const e of ['start', 'pause', 'resume', 'travel', 'lift', 'tour', 'setting', 'photo', 'action']) ui.on(e, (...a) => log.push([e, ...a])); const last = () => JSON.stringify(log.at(-1));
  ui.show('title'); ok('title blocks', ui.blocking && ui.screen === 'title'); key('KeyM'); ok('no plan on the title', ui.screen === 'title'); $('.cr-enter .cr-plain').click(); ok('settings over the title', ui.screen === 'settings'); await wait(300); key('Escape'); ok('back to the title without resume', ui.screen === 'title' && !log.some(l => l[0] === 'resume'));
  $('.cr-start').click(); ok('start carries settings', log.at(-1)[0] === 'start' && log.at(-1)[1].quality === ui.settings.quality); ui.show('loading'); ui.setProgress(0.5, 'x'); ui.show('hud'); ok('walking', !ui.blocking && !log.some(l => l[0] === 'resume'));
  key('KeyM'); ok('M opens the plan', ui.screen === 'map' && last() === '["pause","map"]'); key('KeyM'); ok('M closes it', ui.screen === 'hud' && last() === '["resume"]');
  key('Escape'); ok('Esc pauses', ui.screen === 'pause'); [...document.querySelectorAll('.cr-pause .cr-item')].at(-1).click(); ok('settings on pause', ui.screen === 'settings'); await wait(300); key('Escape'); ok('back to pause', ui.screen === 'pause'); await wait(300); key('Escape'); ok('back to the walk', ui.screen === 'hud' && last() === '["resume"]');
  key('KeyM'); document.querySelectorAll('.cr-stop')[4].click(); ok('travel', last() === '["travel","concourse"]' && !ui.blocking); ui.openLift('players'); document.querySelector('.cr-floors button:not(:disabled)').click(); ok('lift', last() === '["lift","skywalk"]');
  key('KeyT'); ok('tour start', last() === '["tour","start"]'); ui.setTour(0); key('KeyN'); ok('tour next', last() === '["tour","next"]'); key('KeyT'); ok('tour stop', last() === '["tour","stop"]'); ui.setTour(null);
  key('KeyP'); ok('photo', ui.screen === 'photo' && last() === '["photo","enter"]' && !ui.blocking); key('Space'); ok('shoot', last() === '["photo","shoot"]'); key('KeyP'); ok('photo ends', last() === '["photo","exit"]');
  key('KeyH'); ok('HUD hidden', ui.el.classList.contains('no-hud')); key('KeyH'); ui.set('fov', 82); ok('set is silent', ui.settings.fov === 82 && last() === '["photo","exit"]'); ui.set('fov', 400); ok('bad value refused', ui.settings.fov === 82); ok('every stop has a caption', STOPS.every(s => TOUR[s.id])); ok('defaults', Object.keys(SETTINGS).length === 8);
  const t = performance.now(); await ui.travel('测试', async () => {}); ok('travel fades', !document.querySelector('.cr-fade').classList.contains('is-on') && performance.now() - t > 100);
  ui.setTouch(true); const pad = $('.cr-touch'), send = (type, id, x, y) => pad.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })); send('pointerdown', 1, 60, 400); send('pointermove', 1, 60, 200); ok('stick runs', ui.input.y === 1 && ui.input.run); send('pointerdown', 2, innerWidth - 40, 300); send('pointermove', 2, innerWidth - 70, 310); const l = ui.input.look(); ok('drag looks', l.dx === -30 && l.dy === 10 && ui.input.look().dx === 0); send('pointerup', 1, 60, 200); ok('stick rests', ui.input.y === 0 && !ui.input.run);
  console.log('UI done');
}

// Sound cannot be heard in a screenshot, so it is drawn: a scripted minute is rendered offline and shown as level and spectrum.
async function audio() {
  const parts = [
    ['风与人声', 12, (a, t) => { if (t === 0) { a.setZone({ indoor: 0, reverb: 0.3 }); a.setCrowd(0.7); } }], ['进球欢呼', 11, (a, t) => { if (t === 0) a.cheer(1); }],
    ['室内', 6, (a, t) => { if (t === 0) a.setZone({ indoor: 1, reverb: 0.7 }); }], ['空场 室内', 3, (a, t) => { if (t === 0) a.setCrowd(0); }],
    ...['concrete', 'tile', 'carpet', 'grass'].map(f => [f, 4, (a, t) => { if (t === 0 && f === 'grass') a.setZone({ indoor: 0, reverb: 0.3 }); const i = Math.round(t * 10); if (i < 25 ? i % 5 === 0 : (i - 25) % 3 === 0) a.step(f, i < 25 ? 1.5 : 4.5); }]),
    ['门', 2.5, (a, t) => { if (t === 0) { a.setZone({ indoor: 1, reverb: 0.7 }); a.ui('door'); } }], ['电梯', 4.5, (a, t) => { if (t === 0) a.ui('lift'); if (Math.abs(t - 3.3) < 0.05) a.ui('arrive'); }],
    ['踢球 哨声', 4.5, (a, t) => { if (t === 0) { a.setZone({ indoor: 0, reverb: 0.3 }); a.kick(0.9); } if (Math.abs(t - 1) < 0.05) a.kick(0.3); if (Math.abs(t - 2) < 0.05) a.whistle('short'); if (Math.abs(t - 3) < 0.05) a.whistle('long'); }], ['按键 快门', 2, (a, t) => { if (t === 0) a.ui('click'); if (Math.abs(t - 1) < 0.05) a.ui('photo'); }],
  ];
  const sr = 44100, total = parts.reduce((s, p) => s + p[1], 0), ctx = new OfflineAudioContext(2, sr * total, sr), a = makeAudio({ context: ctx }), t0 = performance.now(); new PerformanceObserver(l => { for (const e of l.getEntries()) console.log(`AUDIO main thread blocked ${e.duration.toFixed(0)} ms at ${(e.startTime - t0).toFixed(0)}`); }).observe({ type: 'longtask', buffered: true }); const ready = await a.start(); console.log(`AUDIO ready ${ready} after ${(performance.now() - t0).toFixed(0)} ms`); a.setVolume(0.7);
  let from = 0; for (const [, len, run] of parts) { const f0 = from; for (let i = 0; i < Math.round(len * 10); i++) { const at = f0 + i / 10; ctx.suspend(at).then(() => { run(a, +(i / 10).toFixed(1)); for (let k = 0; k < 6; k++) a.update(1 / 60); ctx.resume(); }); } from += len; }
  const t1 = performance.now(), out = await ctx.startRendering(); console.log(`AUDIO ${total} s rendered in ${(performance.now() - t1).toFixed(0)} ms: ${((performance.now() - t1) / total / 10).toFixed(2)} % of one core`);
  const L = out.getChannelData(0), R = out.getChannelData(1), W = 1360, H = 200, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = Math.ceil(total / 24) * (H + 40); c.style.display = 'block'; document.body.style.cssText = 'height:auto;overflow:auto'; document.body.append(c); g.fillStyle = '#0b1d22'; g.fillRect(0, 0, W, c.height);
  const N = 1024, px = 24 / W, re = new Float32Array(N), im = new Float32Array(N), img = g.createImageData(1, 140), X = t => (t % 24) / px, Y = t => Math.floor(t / 24) * (H + 40);
  for (let i = 0; i < total / px; i++) { const t = i * px, at = Math.floor(t * sr); for (let k = 0; k < N; k++) { re[k] = (L[at + k] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / N)); im[k] = 0; } fft(re, im);
    for (let y = 0; y < 140; y++) { const f = 40 * (16000 / 40) ** (1 - y / 140), b = Math.min(N / 2 - 1, f / sr * N), j = Math.floor(b), m = Math.hypot(re[j], im[j]) * (1 - b + j) + Math.hypot(re[j + 1], im[j + 1]) * (b - j), v = Math.max(0, Math.min(1, (20 * Math.log10(m / N * 4 + 1e-9) + 96) / 66)); img.data.set([255 * Math.min(1, v * 1.7), 220 * v ** 1.3, 60 + 120 * v * (1 - v), 255], y * 4); } g.putImageData(img, Math.round(X(t)), Y(t) + 24);
    let top = 0; for (let k = 0; k < px * sr; k++) top = Math.max(top, Math.abs(L[at + k] || 0), Math.abs(R[at + k] || 0)); g.fillStyle = top > 0.98 ? '#f55' : '#e09f3e'; g.fillRect(X(t), Y(t) + 215 - top * 45, 1, Math.max(1, top * 45)); }
  g.font = '14px sans-serif'; from = 0; const db = v => (20 * Math.log10(v + 1e-9)).toFixed(1); for (const [name, len] of parts) { let sum = 0, top = 0; for (let i = Math.floor(from * sr); i < (from + len) * sr; i++) { sum += L[i] * L[i]; top = Math.max(top, Math.abs(L[i])); } g.fillStyle = '#fff'; g.fillText(name, X(from) + 3, Y(from) + 16); g.fillRect(X(from), Y(from), 1, 220); console.log(`AUDIO ${name}: rms ${db(Math.sqrt(sum / len / sr))} dB, peak ${db(top)} dB`); from += len; }
  if (q.get('dump')) { const d = c.toDataURL('image/jpeg', 0.8); for (let i = 0; i < d.length; i += 6000) console.log('AUDIOIMG ' + d.slice(i, i + 6000)); }      // the virtual clock of shot.sh does not wait for offline sound
  console.log('AUDIO done');
}
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } } for (let l = 2; l <= n; l <<= 1) { const a = -2 * Math.PI / l; for (let i = 0; i < n; i += l) for (let k = 0; k < l / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + l / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } } }
