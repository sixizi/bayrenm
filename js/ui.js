// Everything on screen that is not the stadium: title, loading, HUD, plan, tour, lift, settings, pause, photo mode, touch.
//   const ui = makeUI(document.getElementById('ui')); ui.on('start', s => ...); ui.show('title');
//
// Two layers of state: a base ('title' | 'loading' | 'hud' | 'error') set by show(), and panels ('pause' | 'map' | 'settings' |
// 'lift' | 'photo') stacked on it by open() / close(). `ui.blocking` tells whether the visitor may walk.
// All drawings (facade, section, plan) are computed from plan.js, so they stay true when the building changes.
import { PITCH, FRONT, TIERS, TREAD, ROOMS, DUGOUTS, LEVELS, FACADE, ROOF, STOPS, ring, roofHeight, depthAt, aisleT, blockCount } from './plan.js';

export const SETTINGS = {
  quality: { value: 'medium', options: [['low', '流畅'], ['medium', '均衡'], ['high', '精细']] },
  time: { value: 'day', options: [['day', '白昼'], ['dusk', '黄昏'], ['night', '夜场']] },
  fov: { value: 70, min: 50, max: 100, step: 1 },
  crowd: { value: 0.6, min: 0, max: 1, step: 0.05 },
  sensitivity: { value: 1, min: 0.2, max: 3, step: 0.1 },
  bob: { value: true },
  volume: { value: 0.7, min: 0, max: 1, step: 0.05 },
  muted: { value: false },
};
const STORE = 'cloudridge.settings.v1';
const FIT_FOR = { low: '适合手机和较旧的电脑', medium: '适合多数笔记本电脑', high: '适合独立显卡' };
const HEAR = '进入后会播放环境声';

const LEVEL_LIST = Object.entries(LEVELS).map(([id, l]) => ({ id, ...l }));
const top = TIERS[2], mark = y => (Math.abs(y) < 0.005 ? '±0.00' : (y > 0 ? '+' : '−') + Math.abs(y).toFixed(2));
/** The level whose plan shows a floor at height y. Seats belong to the level that serves them. */
export function levelAt(y) { return y < 0.9 ? 'players' : y < LEVELS.concourse.y + 2 ? 'concourse' : y < LEVELS.boxes.y + 2 ? 'boxes' : 'skywalk'; }

const size = b => [b[1] - b[0], Math.round(b[3] - b[2])];
/** Captions of the guided tour, one per stop of the plan. Numbers come from the plan. */
export const TOUR = {
  centre: `草坪长 ${PITCH.length} 米，宽 ${PITCH.width} 米。站在中圈抬头，三层看台从四面围拢，最高一排比草坪高出 ${Math.round(top.y1)} 米。`,
  tunnel: `球员从这里走向草坪。通道宽 ${size(ROOMS.tunnel.box)[0]} 米，长 ${size(ROOMS.tunnel.box)[1]} 米，尽头的亮处就是球场。`,
  home: `主队云脊的更衣室，宽 ${size(ROOMS.home.box)[0]} 米，深 ${size(ROOMS.home.box)[1]} 米。赛前最后的布置在这里完成，出门沿内场走廊就到球员通道。`,
  press: `赛后，教练和球员在这里回答提问。厅内净高 ${ROOMS.press.h} 米，讲台朝向整间座席。`,
  concourse: `主环廊绕球场一整圈，建在下层看台的顶端，标高 ${mark(LEVELS.concourse.y)} 米。观众由此进出看台。`,
  box: `包厢层在主看台一侧，标高 ${mark(LEVELS.boxes.y)} 米。从这里可以俯瞰整片草坪。`,
  top: `上层看台共 ${top.rows.length} 排，这里是第 ${top.rows.findIndex(r => r.y > STOPS.find(s => s.id === 'top').y - 0.01) + 1} 排。整座球场和山脊般起伏的屋檐都在眼前。`,
};

const ICONS = {
  arrow: 'M5 12h14M13 6l6 6-6 6', back: 'M19 12H5M11 6l-6 6 6 6', close: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  menu: 'M4 7h16M4 12h16M4 17h10', map: 'M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14', tour: 'M6 21V4M6 5h11l-2.5 3.5L17 12H6', camera: 'M4 8h4l1.6-2.5h4.8L16 8h4v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4', stop: 'M7 7h10v10H7z', here: 'M12 3l6.5 17L12 16.2 5.5 20z', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
};
const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'cr-icon'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[name]); s.append(p); return s; };
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat().filter(k => k != null && k !== false)); return e;
}
const key = k => h('kbd', { class: 'cr-key' }, k);
const elevation = y => h('span', { class: 'cr-mark' }, h('i', { 'aria-hidden': 'true' }), mark(y));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function makeUI(root, { touch, keys = true } = {}) {
  const still = matchMedia('(prefers-reduced-motion: reduce)'), listeners = {}, off = new AbortController(), { signal } = off;
  const emit = (e, ...a) => { for (const f of listeners[e] || []) f(...a); }, sound = n => emit('sound', n);

  // ---- settings -------------------------------------------------------------------------------------------------------------
  const settings = Object.fromEntries(Object.entries(SETTINGS).map(([k, s]) => [k, s.value]));
  if (matchMedia('(pointer: coarse)').matches) settings.quality = 'low'; if (still.matches) settings.bob = false;
  const valid = (k, v) => { const s = SETTINGS[k]; return s && (s.options ? s.options.some(o => o[0] === v) : typeof v === typeof s.value && (typeof v !== 'number' || (v >= s.min && v <= s.max))); };
  try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(STORE)) || {})) if (valid(k, v)) settings[k] = v; } catch { /* no storage: defaults */ }
  const controls = [];                                                       // functions that show a changed value
  function put(k, v, tell = true) { if (!valid(k, v)) return; settings[k] = v; for (const f of controls) f(k, v); if (tell) { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* not kept */ } emit('setting', k, v); } }

  // ---- controls -------------------------------------------------------------------------------------------------------------
  let ids = 0;
  const press = (fn, name = 'click') => e => { sound(name); fn(e); };
  function choice(k, label) {
    const name = `cr-${k}-${ids++}`, inputs = SETTINGS[k].options.map(([v, text]) => { const i = h('input', { type: 'radio', name, value: v, checked: settings[k] === v, onchange: press(() => put(k, v)) }); return h('label', {}, i, h('span', {}, text)); });
    controls.push((n, v) => { if (n === k) for (const l of inputs) l.firstChild.checked = l.firstChild.value === v; });
    return h('fieldset', { class: 'cr-choice' }, h('legend', {}, label), h('div', {}, inputs));
  }
  function slider(k, label, show) {
    const s = SETTINGS[k], id = `cr-${k}-${ids++}`, out = h('output', { for: id }), i = h('input', { type: 'range', id, min: s.min, max: s.max, step: s.step, oninput: () => put(k, +i.value) });
    const paint = v => { i.value = v; i.style.setProperty('--at', (v - s.min) / (s.max - s.min)); out.textContent = show(v); i.setAttribute('aria-valuetext', show(v)); }; paint(settings[k]); controls.push((n, v) => { if (n === k) paint(v); });
    return h('div', { class: 'cr-slider' }, h('label', { for: id }, label), out, i);
  }
  function toggle(k, label, flip = false) {
    const b = h('button', { type: 'button', class: 'cr-toggle', role: 'switch', onclick: press(() => put(k, !settings[k])) }, h('span', {}, label), h('i', { 'aria-hidden': 'true' })), paint = v => b.setAttribute('aria-checked', String(flip ? !v : v));
    paint(settings[k]); controls.push((n, v) => { if (n === k) paint(v); }); return b;
  }
  const button = (cls, name, text, fn, extra = {}) => h('button', { type: 'button', class: cls, onclick: press(fn), ...extra }, name && icon(name), text && h('span', {}, text));

  // ---- title and loading: one sheet, so that the name does not move ----------------------------------------------------------
  const backdrop = h('canvas', { class: 'cr-backdrop', 'aria-hidden': 'true' });
  const fits = h('p', { class: 'cr-fits' }), paintFits = v => { fits.textContent = `${FIT_FOR[v]}。${HEAR}。`; }; paintFits(settings.quality); controls.push((k, v) => { if (k === 'quality') paintFits(v); });
  const startButton = button('cr-start', 'arrow', '进入球场', () => emit('start', { ...settings }));
  const percent = h('strong', {}, '0'), doing = h('p', { class: 'cr-doing' }, '正在准备'), bar = h('div', { class: 'cr-bar', role: 'progressbar', 'aria-label': '载入进度', 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i'));
  const title = h('section', { class: 'cr-title', 'aria-labelledby': 'cr-name' },
    h('header', {}, h('h1', { id: 'cr-name' }, '云脊竞技场'), h('p', {}, '一座原创的虚拟足球场。建筑、球队与标识均为虚构，与任何真实球场、俱乐部或品牌无关。')),
    h('div', { class: 'cr-enter' }, choice('quality', '画质'), fits, h('div', { class: 'cr-row' }, startButton, button('cr-plain', 'sliders', '设置', () => open('settings')))),
    h('div', { class: 'cr-loading' }, h('p', { class: 'cr-percent' }, percent, '%'), doing, bar));
  const errorText = h('p', {}), error = h('section', { class: 'cr-title cr-error', role: 'alert' }, h('header', {}, h('h1', {}, '无法打开球场'), errorText));

  // ---- HUD ------------------------------------------------------------------------------------------------------------------
  const zoneName = h('strong'), zoneMark = elevation(0), zone = h('div', { class: 'cr-zone' }, zoneName, zoneMark), live = h('div', { class: 'cr-live', 'aria-live': 'polite' });
  const promptKey = key('E'), promptText = h('span'), prompt = h('button', { type: 'button', class: 'cr-prompt', hidden: true, onclick: () => { if (performance.now() - tapped > 700) emit('action', 'use'); },
    onpointerdown: e => { if (quick && e.pointerType === 'touch') { tapped = performance.now(); emit('action', 'use'); } } }, promptKey, promptText); let quick = false, tapped = -1e4;   // right after a swipe the browser swallows the click of a tap
  const hints = h('div', { class: 'cr-hints' }, [[['W', 'A', 'S', 'D'], '移动'], [['鼠标'], '环视'], [['Shift'], '快走'], [['M'], '平面图'], [['T'], '导览'], [['P'], '拍照'], [['H'], '隐藏界面'], [['Esc'], '菜单']].map(([ks, t]) => h('span', {}, ks.map(key), t)));
  const corner = h('nav', { class: 'cr-corner', 'aria-label': '快捷操作' }, button('cr-square', 'map', '', () => open('map'), { 'aria-label': '平面图' }), button('cr-square', 'menu', '', () => open('pause'), { 'aria-label': '菜单' }));
  const tourTicks = h('ol', { class: 'cr-ticks', 'aria-hidden': 'true' }), tourName = h('h2'), tourText = h('p'), step = (action, name, text, k) => h('button', { type: 'button', class: 'cr-step', onclick: press(() => emit('tour', action)) }, icon(name), h('span', {}, text), key(k));
  const tour = h('section', { class: 'cr-tour', hidden: true, 'aria-label': '导览' }, tourTicks, h('div', { class: 'cr-tour-text', 'aria-live': 'polite' }, tourName, tourText), h('div', { class: 'cr-row' }, step('prev', 'back', '上一站', 'B'), step('next', 'arrow', '下一站', 'N'), step('stop', 'stop', '结束导览', 'T')));
  const toastText = h('span'), toastImage = h('img', { alt: '', hidden: true }), toast = h('div', { class: 'cr-toast', role: 'status', hidden: true }, toastImage, toastText);
  const hud = h('div', { class: 'cr-hud' }, h('i', { class: 'cr-dot', 'aria-hidden': 'true' }), zone, hints, h('div', { class: 'cr-low' }, prompt, tour));

  // ---- touch: a stick under the left thumb, looking around with the right ----------------------------------------------------
  const knob = h('i'), stick = h('div', { class: 'cr-stick' }, knob), pad = h('div', { class: 'cr-touch', 'aria-hidden': 'true' }, stick);
  const input = { x: 0, y: 0, run: false, dx: 0, dy: 0, /** Drag since the last call, in CSS pixels. */ look() { const r = { dx: this.dx, dy: this.dy }; this.dx = this.dy = 0; return r; } };
  const fingers = new Map(); let reach = 50;
  const rest = () => { input.x = input.y = 0; input.run = false; stick.classList.remove('is-held', 'is-run'); stick.style.removeProperty('transform'); knob.style.removeProperty('transform'); };
  pad.addEventListener('pointerdown', e => { const b = pad.getBoundingClientRect(), left = e.clientX - b.left < b.width * 0.42 && ![...fingers.values()].some(f => f.left); try { pad.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    fingers.set(e.pointerId, { left, x: e.clientX, y: e.clientY }); if (left) { const s = stick.getBoundingClientRect(); reach = s.width / 2; stick.classList.add('is-held'); stick.style.transform = `translate(${e.clientX - s.left - s.width / 2}px, ${e.clientY - s.top - s.height / 2}px)`; } });
  pad.addEventListener('pointermove', e => { const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y; if (!f.left) { input.dx += dx; input.dy += dy; f.x = e.clientX; f.y = e.clientY; return; }
    const l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / reach), dead = Math.max(0, (k - 0.12) / 0.88); input.x = dx / l * dead; input.y = -dy / l * dead; input.run = l > reach * 1.35; stick.classList.toggle('is-run', input.run); knob.style.transform = `translate(${dx / l * k * reach}px, ${dy / l * k * reach}px)`; });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(t, e => { const f = fingers.get(e.pointerId); fingers.delete(e.pointerId); if (f?.left) rest(); });

  // ---- sheets ---------------------------------------------------------------------------------------------------------------
  const sheet = (name, label, ...kids) => h('section', { class: `cr-sheet cr-${name}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex: '-1' }, h('header', {}, h('h2', {}, label), button('cr-square', 'close', '', () => close(), { 'aria-label': '关闭' })), ...kids);
  const item = (name, text, k, fn, extra) => h('li', {}, h('button', { type: 'button', class: 'cr-item', onclick: press(fn), ...extra }, icon(name), h('span', {}, text), k && key(k)));
  const pause = sheet('pause', '已暂停', h('ul', { class: 'cr-list' },
    item('arrow', '继续游览', 'Esc', () => closeAll(), { 'data-focus': true }), item('map', '平面图', 'M', () => open('map')), item('tour', '跟随导览', 'T', () => { closeAll(); emit('tour', tour.hidden ? 'start' : 'stop'); }), item('camera', '拍照', 'P', () => { closeAll(); open('photo'); }), item('sliders', '设置', '', () => open('settings'))),
    h('p', { class: 'cr-note cr-only-keys' }, 'WASD 移动，鼠标环视，Shift 快走，E 使用电梯和门。'), h('p', { class: 'cr-note cr-only-touch' }, '左侧拇指移动，推到圈外快走；右侧拖动环视。'));
  const pct = v => Math.round(v * 100) + '%';
  const options = sheet('settings', '设置', h('div', { class: 'cr-form' },
    choice('quality', '画质'), choice('time', '时间'), slider('crowd', '观众', v => (v ? pct(v) : '空场')), slider('fov', '视野', v => v + '°'),
    slider('sensitivity', '环视灵敏度', v => v.toFixed(1)), toggle('bob', '行走时画面起伏'), slider('volume', '音量', pct), toggle('muted', '播放声音', true)),
    h('div', { class: 'cr-row' }, button('cr-plain', null, '恢复默认', () => { for (const [k, s] of Object.entries(SETTINGS)) if (settings[k] !== s.value) put(k, s.value); })));
  const floors = h('ul', { class: 'cr-list cr-floors' }), lift = sheet('lift', '电梯', floors);

  // ---- photo mode -----------------------------------------------------------------------------------------------------------
  const shoot = () => { sound('photo'); emit('photo', 'shoot'); flash.classList.remove('is-on'); void flash.offsetWidth; flash.classList.add('is-on'); };
  const flash = h('i', { class: 'cr-flash', 'aria-hidden': 'true' }), photo = h('section', { class: 'cr-photo', 'aria-label': '拍照' }, h('div', { class: 'cr-row' },
    h('button', { type: 'button', class: 'cr-start', onclick: shoot }, icon('camera'), h('span', {}, '拍摄'), key('空格')), h('button', { type: 'button', class: 'cr-plain', onclick: press(() => close()) }, icon('close'), h('span', {}, '退出'), key('P'))));

  // ---- the plan -------------------------------------------------------------------------------------------------------------
  const visitor = { x: 0, y: 0, z: 0, yaw: Math.PI }; let level = 'players', view = null, hot = -1, mapDirty = true;
  const canvas = h('canvas', { 'aria-hidden': 'true' }), frame = h('div', { class: 'cr-plan' }, canvas, h('div', { class: 'cr-zoom' }, button('cr-square', 'plus', '', () => zoom(1.5), { 'aria-label': '放大' }), button('cr-square', 'minus', '', () => zoom(1 / 1.5), { 'aria-label': '缩小' }), button('cr-square', 'fit', '', () => { view = null; draw(); }, { 'aria-label': '还原视图' })));
  const section = drawSection(), tabs = LEVEL_LIST.map(l => h('button', { type: 'button', class: 'cr-level', 'aria-pressed': 'false', onclick: press(() => setLevel(l.id)) }, h('span', {}, l.name), elevation(l.y)));
  const stops = STOPS.map((s, i) => { const b = h('button', { type: 'button', class: 'cr-stop', onclick: press(() => go(i), 'travel'), onpointerenter: () => point(i), onpointerleave: () => point(-1), onfocus: () => point(i), onblur: () => point(-1) }, h('b', {}, String(i + 1)), h('span', {}, s.name), h('small', {}, LEVELS[levelAt(s.y)].name)); return h('li', {}, b); });
  const map = h('section', { class: 'cr-map', role: 'dialog', 'aria-modal': 'true', 'aria-label': '平面图', tabindex: '-1' }, h('header', {}, h('h2', {}, '平面图'), h('p', { class: 'cr-note' }, '选择一处即可前往'), button('cr-square', 'close', '', () => close(), { 'aria-label': '关闭' })),
    h('div', { class: 'cr-levels', role: 'group', 'aria-label': '楼层' }, section.svg, tabs), frame, h('ol', { class: 'cr-stops' }, stops));
  const go = i => { closeAll(); emit('travel', STOPS[i].id); };
  const point = i => { if (hot === i) return; hot = i; draw(); };
  function setLevel(id) { if (level !== id) view = null; level = id; LEVEL_LIST.forEach((l, i) => tabs[i].setAttribute('aria-pressed', String(l.id === id))); section.select(id); draw(); }
  function fit(w, hgt) { const near = level === 'players', x = near ? 62 : FRONT.hx + FACADE.d + 3, z0 = near ? -98 : -FRONT.hz - FACADE.d - 3, z1 = near ? 46 : -z0; return { x: 0, z: (z0 + z1) / 2, s: Math.min(w / (2 * x), hgt / (z1 - z0)) }; }
  function zoom(k, px, pz) { const b = canvas.getBoundingClientRect(), f = fit(b.width, b.height); view ??= f; px ??= b.width / 2; pz ??= b.height / 2; const s = clamp(view.s * k, f.s * 0.8, f.s * 8), wx = view.x + (px - b.width / 2) / view.s, wz = view.z + (pz - b.height / 2) / view.s;
    view = { s, x: clamp(wx - (px - b.width / 2) / s, -125, 125), z: clamp(wz - (pz - b.height / 2) / s, -110, 110) }; draw(); }
  const place = (s, b, v) => [b.width / 2 + (s.x - v.x) * v.s, b.height / 2 + (s.z - v.z) * v.s];
  const hit = e => { const b = canvas.getBoundingClientRect(), v = view || fit(b.width, b.height); let best = -1, d = e.pointerType === 'mouse' ? 18 : 28; STOPS.forEach((s, i) => { if (levelAt(s.y) !== level) return; const [x, y] = place(s, b, v), q = Math.hypot(x - e.clientX + b.left, y - e.clientY + b.top); if (q < d) { d = q; best = i; } }); return best; };
  const held = new Map(); let moved = 0;
  canvas.addEventListener('wheel', e => { e.preventDefault(); const b = canvas.getBoundingClientRect(); zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0022), e.clientX - b.left, e.clientY - b.top); }, { passive: false });
  canvas.addEventListener('pointerdown', e => { if (!held.size) moved = 0; held.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { const p = held.get(e.pointerId); if (!p) { point(hit(e)); canvas.style.cursor = hot < 0 ? 'grab' : 'pointer'; return; }
    const b = canvas.getBoundingClientRect(), other = [...held].find(([id]) => id !== e.pointerId)?.[1], dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved < 6 && !other) return;
    if (other) zoom(Math.hypot(e.clientX - other[0], e.clientY - other[1]) / Math.max(20, Math.hypot(p[0] - other[0], p[1] - other[1])), (e.clientX + other[0]) / 2 - b.left, (e.clientY + other[1]) / 2 - b.top);
    else { view ??= fit(b.width, b.height); view = { s: view.s, x: clamp(view.x - dx / view.s, -125, 125), z: clamp(view.z - dy / view.s, -110, 110) }; draw(); }
    held.set(e.pointerId, [e.clientX, e.clientY]); });
  canvas.addEventListener('pointerup', e => { const alone = held.size === 1; held.delete(e.pointerId); if (alone && moved < 6) { const i = hit(e); if (i >= 0) { sound('travel'); go(i); } } });
  for (const t of ['pointercancel', 'lostpointercapture']) canvas.addEventListener(t, e => held.delete(e.pointerId)); canvas.addEventListener('pointerleave', () => { if (!held.size) point(-1); });
  function draw() { if (mapDirty) return; mapDirty = true; requestAnimationFrame(() => { mapDirty = false; if (map.hidden) return; const b = canvas.getBoundingClientRect(); if (b.width) drawPlan(canvas, b, view || fit(b.width, b.height), level, visitor, hot); section.visitor(visitor); }); }
  mapDirty = false;

  // ---- fade -----------------------------------------------------------------------------------------------------------------
  const going = h('p'), fader = h('div', { class: 'cr-fade', 'aria-hidden': 'true' }, going), wait = ms => new Promise(r => setTimeout(r, ms));
  function fade(on, { text = '', ms = 420 } = {}) { const t = still.matches ? Math.min(ms, 80) : ms; if (text) going.textContent = text; else if (on) going.textContent = ''; fader.style.transitionDuration = t + 'ms'; fader.classList.toggle('is-on', !!on); return wait(t + 30); }

  // ---- state ----------------------------------------------------------------------------------------------------------------
  const ui = h('div', { class: 'cr-ui', lang: 'zh-CN' }, backdrop, pad, hud, corner, h('div', { class: 'cr-scrim' }), title, error, pause, options, lift, map, photo, flash, toast, fader, live), panels = { pause, settings: options, lift, map, photo };
  let base = '', stack = [], byUs = false, openedAt = 0, hudOn = true, touching = false, came = null;
  const walking = () => base === 'hud' && (!stack.length || stack.at(-1) === 'photo');
  function sync(from) {
    const now = stack.at(-1) || base; ui.dataset.screen = now; ui.dataset.base = base; ui.classList.toggle('is-walking', walking()); ui.classList.toggle('no-hud', !hudOn || now === 'photo');
    title.hidden = !(base === 'title' || base === 'loading') || stack.length > 0; error.hidden = base !== 'error'; backdrop.hidden = !['title', 'loading', 'error'].includes(base); hud.hidden = corner.hidden = base !== 'hud'; hud.inert = corner.inert = !walking(); pad.hidden = !touching || !walking(); if (pad.hidden) { fingers.clear(); rest(); }
    for (const [n, e] of Object.entries(panels)) e.hidden = n !== now;
    if (!walking() && document.pointerLockElement) { byUs = true; document.exitPointerLock(); }
    if (now === from) return; const e = panels[now];
    if (now === 'map') { setLevel(levelAt(visitor.y)); draw(); } if (backdrop.hidden) facade.stop(); else facade.start(base);
    if (now === 'photo' || now === 'hud') document.activeElement?.blur?.(); else (e?.querySelector('[data-focus]') || (panels[now] ? e : null))?.focus({ preventScroll: true });
  }
  /** Set the base screen: 'title' | 'loading' | 'hud' | 'error'. Closes every panel. */
  function show(name) { const from = stack.at(-1) || base, before = walking(); base = name; stack = []; if (name === 'hud') { ui.classList.add('is-fresh'); clearTimeout(came); came = setTimeout(() => ui.classList.remove('is-fresh'), 16000); } sync(from); if (!before && walking() && from !== 'loading' && from !== 'title' && from) emit('resume'); }
  function open(name) { if (!panels[name] || stack.at(-1) === name) return; const from = stack.at(-1) || base, before = walking(); stack = stack.filter(n => n !== name); stack.push(name); openedAt = performance.now(); sync(from); if (before && !walking()) emit('pause', name); if (name === 'photo') { emit('photo', 'enter'); wake(); } }
  function close() { if (!stack.length) return; const from = stack.at(-1), before = walking(); stack.pop(); sync(from); if (from === 'photo') emit('photo', 'exit'); if (!before && walking()) emit('resume'); }
  function closeAll() { const from = stack.at(-1), before = walking(); if (!from) return; stack = []; sync(from); if (from === 'photo') emit('photo', 'exit'); if (!before && walking()) emit('resume'); }
  const flip = name => { if (stack.at(-1) === name) close(); else if (base === 'hud') { if (stack.at(-1) === 'photo') close(); open(name); } };
  let sleep; const wake = () => { ui.classList.remove('is-quiet'); clearTimeout(sleep); sleep = setTimeout(() => ui.classList.add('is-quiet'), 3200); };

  document.addEventListener('pointerlockchange', () => { const on = !!document.pointerLockElement; ui.classList.toggle('is-locked', on); if (!on && !byUs && base === 'hud' && !stack.length) open('pause'); byUs = false; }, { signal });
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') setTouch(true); if (stack.at(-1) === 'photo') { wake(); if (document.pointerLockElement) shoot(); } }, { signal, capture: true });
  addEventListener('pointermove', () => { if (stack.at(-1) === 'photo') wake(); }, { signal });
  if (keys) addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; const now = stack.at(-1), typing = e.target?.matches?.('input[type=range], input[type=radio]');
    if (e.code === 'Escape') { if (now) { if (performance.now() - openedAt > 250) close(); } else if (base === 'hud') open('pause'); return; }
    if (e.code === 'Tab' && now && now !== 'photo') { const f = [...panels[now].querySelectorAll('button, input')].filter(x => !x.disabled && x.getClientRects().length && (x.type !== 'radio' || x.checked)), i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f.at(e.shiftKey ? -1 : 0)?.focus(); } return; }
    if (base !== 'hud' || typing) return;
    if (e.code === 'KeyM') flip('map'); else if (e.code === 'KeyP') flip('photo'); else if (now === 'photo' && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); shoot(); }
    else if (!now && e.code === 'KeyH') { hudOn = !hudOn; sync('hud'); } else if (!now && e.code === 'KeyT') emit('tour', tour.hidden ? 'start' : 'stop'); else if (!now && !tour.hidden && e.code === 'KeyN') emit('tour', 'next'); else if (!now && !tour.hidden && e.code === 'KeyB') emit('tour', 'prev');
  }, { signal });
  function setTouch(on) { if (touching === on) return; touching = on; ui.classList.toggle('is-touch', on); sync(stack.at(-1) || base); }

  // ---- drawings that follow the window ---------------------------------------------------------------------------------------
  const facade = makeFacade(backdrop, () => still.matches);
  const watch = new ResizeObserver(() => { if (!backdrop.hidden) facade.paint(); if (!map.hidden) draw(); }); watch.observe(ui); watch.observe(frame);
  root.append(ui); if (touch ?? matchMedia('(pointer: coarse)').matches) setTouch(true);
  let zoneTimer, toastTimer, toastUrl, lastMark = '';

  return {
    el: ui, input, settings,
    get screen() { return stack.at(-1) || base; }, get blocking() { return !walking(); }, get touch() { return touching; },
    /** Listen; returns a function that stops listening. */
    on(e, f) { (listeners[e] ??= new Set()).add(f); return () => listeners[e].delete(f); },
    show, open, close, closeAll, setTouch, fade,
    /** Fade out, do the work, fade in. `name` is where the visitor goes. */
    async travel(name, work) { await fade(true, { text: name }); try { await work?.(); } finally { await wait(still.matches ? 60 : 320); await fade(false, { text: name }); } },
    setProgress(p, text) { const v = clamp(p, 0, 1); percent.textContent = String(Math.round(v * 100)); bar.style.setProperty('--at', v); bar.setAttribute('aria-valuenow', String(Math.round(v * 100))); if (text) doing.textContent = text; facade.progress(v); },
    showError(text) { errorText.textContent = text || '当前浏览器没有可用的三维图形功能（WebGL 2）。请更新浏览器，或在另一台设备上打开。'; show('error'); },
    /** Name of the zone just entered. The big form shrinks to a small label by itself. */
    setZone(name) { if (zoneName.textContent === name) return; zoneName.textContent = name; live.textContent = name; zone.classList.remove('is-new'); void zone.offsetWidth; zone.classList.add('is-new'); clearTimeout(zoneTimer); zoneTimer = setTimeout(() => zone.classList.remove('is-new'), 2600); },
    /** Every frame. y is the floor under the feet. */
    setVisitor(x, y, z, yaw) { const m = mark(y); if (m !== lastMark) { lastMark = m; zoneMark.lastChild.data = m; } if (Math.abs(x - visitor.x) + Math.abs(z - visitor.z) + Math.abs(y - visitor.y) + Math.abs(yaw - visitor.yaw) < 0.01) return; Object.assign(visitor, { x, y, z, yaw }); if (!map.hidden) draw(); },
    /** null, or { key: 'E', text: '乘电梯' }. quick: a finger acts when it comes down, not when it leaves; only for what opens no panel. */
    setPrompt(p) { prompt.hidden = !p; quick = !!p?.quick; if (p) { if (promptText.textContent !== p.text) promptText.textContent = p.text; promptKey.textContent = p.key || 'E'; } },
    setHud(on) { hudOn = !!on; sync(stack.at(-1) || base); },
    /** null ends the captions; otherwise the index of the stop (captions of this file) or { index, name, text }. */
    setTour(t) { tour.hidden = t == null; ui.classList.toggle('is-tour', t != null); if (t == null) return; const o = typeof t === 'number' ? { index: t } : t, s = STOPS[o.index]; tourName.textContent = o.name || s.name; tourText.textContent = o.text || TOUR[s.id]; tourTicks.replaceChildren(...STOPS.map((_, i) => h('li', { class: i < o.index ? 'is-past' : i === o.index ? 'is-now' : '' }))); },
    /** Lift panel. floors: [{ id, name, y }], top floor first; default: the four levels of the plan. */
    openLift(current, list = [...LEVEL_LIST].reverse()) { floors.replaceChildren(...list.map(f => { const here = f.id === current; return h('li', {}, h('button', { type: 'button', class: 'cr-item', disabled: here, 'data-focus': !here, onclick: press(() => { closeAll(); emit('lift', f.id); }, 'lift') }, h('span', {}, f.name, here && h('small', {}, '当前楼层')), elevation(f.y))); })); open('lift'); },
    toast(text, image) { toastText.textContent = text; if (toastUrl) URL.revokeObjectURL(toastUrl); toastUrl = image ? URL.createObjectURL(image) : null; toastImage.hidden = !image; if (image) toastImage.src = toastUrl; toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 3600); },
    /** Hand a finished picture (canvas or Blob) to the browser as a download. */
    async savePhoto(source) { const blob = source instanceof Blob ? source : await new Promise(r => source.toBlob(r, 'image/png')); if (!blob) return void this.toast('这张照片没有保存成功，请再拍一次'); const d = new Date(), two = n => String(n).padStart(2, '0'), a = h('a', { href: URL.createObjectURL(blob), download: `云脊竞技场-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.png` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); this.toast('照片已下载', blob); },
    /** Change a setting from outside; emits nothing. */
    set(k, v) { put(k, v, false); },
    dispose() { off.abort(); watch.disconnect(); facade.stop(); ui.remove(); },
  };
}

// ---- drawings ------------------------------------------------------------------------------------------------------------------
const INK = { deep: '#071316', teal: '#0f4c5c', mist: '#b9cdd0', amber: '#e09f3e', light: '#f6d9a4', paper: '#eef3f1' };
const FONT = '"PingFang SC","HarmonyOS Sans SC","MiSans","Microsoft YaHei UI","Microsoft YaHei","Noto Sans CJK SC","Noto Sans SC",sans-serif';

/** The facade seen from the forecourt, in true perspective: folded fins, ridge roof, the sun behind it. Loading raises the fins. */
function makeFacade(canvas, still) {
  let raised = 0, goal = 1, loading = false, timer = 0;
  const N = FACADE.fins, eye = { x: -150, y: 1.7, z: -FRONT.hz - FACADE.d - 150 }, aim = 0.32;
  const spot = (t, d, y) => { const p = ring(d, t), X = p.x - eye.x, Z = p.z - eye.z; return [X * Math.cos(aim) - Z * Math.sin(aim), y - eye.y, X * Math.sin(aim) + Z * Math.cos(aim)]; };
  const folds = []; for (let i = 0; i < N; i++) { const t = i / N, p = ring(FACADE.d, t); if ((p.x - eye.x) * p.nx + (p.z - eye.z) * p.nz < -2) folds.push(i); }
  folds.sort((a, b) => ((a + N / 2) % N) - ((b + N / 2) % N));                                  // left to right on screen
  function paint() {
    const b = canvas.getBoundingClientRect(); if (!b.width) return; const k = Math.min(devicePixelRatio || 1, 2, 2600 / b.width), W = Math.round(b.width * k), H = Math.round(b.height * k); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const g = canvas.getContext('2d'), tall = H > W, ground = H * (tall ? 0.66 : 0.93), f = tall ? Math.min(H * 0.8, W * 1.7) : Math.max(W * 0.8, H * 1.3), cx = W * (tall ? 0.4 : 0.55), at = p => [cx + p[0] / p[2] * f, ground - (p[1] + eye.y) / p[2] * f];
    const sky = g.createLinearGradient(0, 0, 0, ground); sky.addColorStop(0, '#061114'); sky.addColorStop(0.55, '#0b2a33'); sky.addColorStop(1, '#1b5560'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const peak = folds[Math.floor(folds.length * 0.36)] / N, sun = at(spot(peak, FACADE.d, roofHeight(peak, ROOF.outer) + 3)), R = Math.min(W, H) * (tall ? 0.15 : 0.115);
    const glow = g.createRadialGradient(sun[0], sun[1], R * 0.9, sun[0], sun[1], R * 5); glow.addColorStop(0, 'rgba(230,176,96,.36)'); glow.addColorStop(0.3, 'rgba(224,159,62,.12)'); glow.addColorStop(1, 'rgba(224,159,62,0)'); g.fillStyle = glow; g.fillRect(0, 0, W, ground);
    const disc = g.createLinearGradient(0, sun[1] - R, 0, sun[1] + R * 0.6); disc.addColorStop(0, '#f6ddb0'); disc.addColorStop(1, '#dd9a45'); g.fillStyle = disc; g.beginPath(); g.arc(sun[0], sun[1], R, 0, 7); g.fill();
    const roof = d => folds.map(i => at(spot(i / N, d, roofHeight(i / N, d)))), poly = ps => { g.beginPath(); ps.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); };
    const edge = roof(ROOF.outer), foot = folds.map(i => at(spot(i / N, FACADE.d, 0)));
    g.fillStyle = '#061417'; poly([...edge, ...[...foot].reverse()]); g.fill();                  // the body, before its fins stand
    const lit = raised * (folds.length + 14);
    folds.forEach((i, n) => {
      const up = clamp((lit - n) / 14, 0, 1), rise = 1 - (1 - up) ** 3, t = i / N, y1 = roofHeight(t, ROOF.outer) - ROOF.thickness, a = spot(t, FACADE.d + FACADE.foldDepth, 0), c = spot((i + 0.5) / N, FACADE.d, 0), e = spot((i + 1) / N, FACADE.d + FACADE.foldDepth, 0), near = clamp(230 / a[2], 0.4, 1.2);
      if (up <= 0) { g.strokeStyle = 'rgba(185,205,208,.16)'; g.lineWidth = Math.max(1, W / 1800); g.beginPath(); g.moveTo(...at(a)); g.lineTo(...at([a[0], y1, a[2]])); g.stroke(); return; }
      for (const [p, q, warm] of [[a, c, 1], [c, e, 0.34]]) { const y = y1 * rise, A = at(p), B = at(q), C = at([q[0], y, q[2]]), D = at([p[0], y, p[2]]), s = g.createLinearGradient(0, A[1], 0, D[1]), l = near * warm;
        s.addColorStop(0, shade(255, 196, 112, l)); s.addColorStop(0.22, shade(196, 132, 66, l)); s.addColorStop(0.7, shade(112, 82, 56, l)); s.addColorStop(1, shade(70, 78, 78, l)); g.fillStyle = s; poly([A, B, C, D]); g.fill(); }
    });
    const lower = folds.map(i => at(spot(i / N, ROOF.outer, roofHeight(i / N, ROOF.outer) - ROOF.thickness)));
    g.fillStyle = '#0a2127'; poly([...edge, ...lower.reverse()]); g.fill(); g.strokeStyle = 'rgba(246,217,164,.75)'; g.lineWidth = Math.max(1, W / 1100); g.beginPath(); edge.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke();
    const land = g.createLinearGradient(0, ground, 0, H); land.addColorStop(0, '#0d2429'); land.addColorStop(1, '#050d0f'); g.fillStyle = land; g.fillRect(0, ground, W, H - ground);
    const wet = g.createLinearGradient(0, ground, 0, ground + H * 0.05); wet.addColorStop(0, `rgba(224,159,62,${0.3 * raised})`); wet.addColorStop(1, 'rgba(224,159,62,0)'); g.fillStyle = wet; g.fillRect(0, ground, W, H * 0.05);
    g.fillStyle = grain ??= g.createPattern(makeGrain(), 'repeat'); g.fillRect(0, 0, W, H);
  }
  let grain; const makeGrain = () => { const c = document.createElement('canvas'), n = c.width = c.height = 128, q = c.getContext('2d'), d = q.createImageData(n, n), r = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let seed = 5; for (let i = 0; i < n * n; i++) { d.data.fill(r() < 0.5 ? 0 : 255, i * 4, i * 4 + 3); d.data[i * 4 + 3] = r() * 7; } q.putImageData(d, 0, 0); return c; };
  const shade = (r, g, b, l) => `rgb(${Math.min(255, 8 + r * l * 0.8) | 0},${Math.min(255, 14 + g * l * 0.8) | 0},${Math.min(255, 16 + b * l * 0.8) | 0})`;
  function run() { cancelAnimationFrame(timer); let last = performance.now(); const tick = now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; const d = goal - raised; raised = still() || Math.abs(d) < 0.002 ? goal : raised + Math.sign(d) * Math.min(Math.abs(d), dt * (loading ? 0.25 + Math.abs(d) * 4 : 0.65)); paint(); if (raised !== goal) timer = requestAnimationFrame(tick); }; timer = requestAnimationFrame(tick); }
  return { paint, stop() { cancelAnimationFrame(timer); }, start(base) { const l = base === 'loading'; if (l && !loading) raised = 0; loading = l; goal = l ? goal * (goal < 1) : 1; run(); }, progress(p) { if (!loading) { goal = p; return; } goal = p; run(); } };
}

/** Section through a stand, facade on the left, pitch on the right, with a leader from every label (a column on the left) to its floor.
    Units are metres; the sheet is 21 x 13.6 rem at 6.5 m per rem, as in the style sheet. */
function drawSection() {
  const REM = 6.5, wide = 21 * REM, high = 13.6 * REM, label = 7.4 * REM, row = 3.4 * REM, x0 = wide - 80, ground = high - 12, X = d => x0 + ROOF.outer + 2 - d, Y = y => ground - y, parts = [], levels = {}, leads = {};
  const add = (tag, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); parts.push(e); return e; };
  add('path', { class: 'cr-sec-land', d: `M${x0} ${ground}H${wide}` });
  LEVEL_LIST.forEach((l, i) => { levels[l.id] = add('path', { class: 'cr-sec-level', d: `M${X(l.d[1])} ${Y(l.y)}H${X(l.d[0])}v${-l.h}H${X(l.d[1])}z` }); leads[l.id] = add('path', { class: 'cr-sec-lead', d: `M${label} ${high - i * row - 0.1}L${x0 - 1} ${Y(l.y)}H${X(l.d[1])}` }); });
  for (const t of TIERS) { let d = `M${X(t.d0)} ${Y(t.y0 - 1)}V${Y(t.y0)}`; t.rows.forEach((r, i) => { d += `H${X(r.d + TREAD).toFixed(2)}V${Y(t.rows[i + 1]?.y ?? r.y).toFixed(2)}`; }); add('path', { class: 'cr-sec-tier', d: d + `V${Y(t.y1 - 1.6)}Z` }); }
  let under = '', over = ''; for (let i = 0; i <= 12; i++) { const d = ROOF.inner + (ROOF.outer - ROOF.inner) * i / 12, y = roofHeight(0.25, d); over += `${i ? 'L' : 'M'}${X(d)} ${Y(y)}`; under = `L${X(d)} ${Y(y - ROOF.thickness * (0.35 + 0.65 * i / 12))}` + under; }
  add('path', { class: 'cr-sec-roof', d: over + under + 'Z' }); add('path', { class: 'cr-sec-fin', d: `M${X(FACADE.d)} ${Y(0)}L${X(FACADE.d + FACADE.foldDepth)} ${Y(22)}L${X(FACADE.d)} ${Y(roofHeight(0.25, ROOF.outer) - ROOF.thickness)}` });
  const dot = add('circle', { class: 'cr-sec-you', r: 1.8 }), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', `0 0 ${wide} ${high}`); svg.setAttribute('class', 'cr-section'); svg.setAttribute('aria-hidden', 'true'); svg.append(...parts);
  return { svg, select(id) { for (const k in levels) { levels[k].classList.toggle('is-on', k === id); leads[k].classList.toggle('is-on', k === id); } }, visitor(v) { dot.setAttribute('cx', X(clamp(depthAt(v.x, v.z), -11, ROOF.outer))); dot.setAttribute('cy', Y(v.y + 1.2)); } };
}

/** One level of the plan. b: size in CSS pixels, v: { x, z, s } centre and pixels per metre. */
function drawPlan(canvas, b, v, level, you, hot) {
  const k = Math.min(devicePixelRatio || 1, 3), W = Math.round(b.width * k), H = Math.round(b.height * k); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const g = canvas.getContext('2d'), s = v.s * k, px = 1 / v.s, em = parseFloat(getComputedStyle(document.documentElement).fontSize), rank = LEVEL_LIST.findIndex(l => l.id === level), L = LEVELS[level];
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(s, 0, 0, s, W / 2 - v.x * s, H / 2 - v.z * s); g.lineJoin = 'round';
  const path = d => { const x = FRONT.hx + d, z = FRONT.hz + d, r = FRONT.r + d; g.moveTo(r - x, -z); g.arcTo(x, -z, x, z, r); g.arcTo(x, z, -x, z, r); g.arcTo(-x, z, -x, -z, r); g.arcTo(-x, -z, x, -z, r); g.closePath(); };
  const band = (a, c, fill, line, w = 1) => { g.beginPath(); path(a); path(c); if (fill) { g.fillStyle = fill; g.fill('evenodd'); } if (line) { g.strokeStyle = line; g.lineWidth = w * px; g.stroke(); } };
  const line = (color, w, draw) => { g.strokeStyle = color; g.lineWidth = w * px; g.beginPath(); draw(); g.stroke(); };
  // the outline of the house: fins as short strokes
  line('rgba(154,106,58,.85)', 1, () => { for (let i = 0; i < FACADE.fins; i++) { const p = ring(FACADE.d, i / FACADE.fins); g.moveTo(p.x, p.z); g.lineTo(p.x + p.nx * FACADE.foldDepth, p.z + p.nz * FACADE.foldDepth); } });
  // pitch
  const hx = PITCH.length / 2, hz = PITCH.width / 2; g.fillStyle = '#12382f'; g.beginPath(); path(-1.5); g.fill(); g.fillStyle = '#1d5a43'; g.fillRect(-hx, -hz, 2 * hx, 2 * hz);
  line('rgba(238,243,241,.62)', 1, () => { g.rect(-hx, -hz, 2 * hx, 2 * hz); g.moveTo(0, -hz); g.lineTo(0, hz); g.moveTo(9.15, 0); g.arc(0, 0, 9.15, 0, 7); for (const e of [-1, 1]) { g.rect(e < 0 ? -hx : hx - 16.5, -20.16, 16.5, 40.32); g.rect(e < 0 ? -hx : hx - 5.5, -9.16, 5.5, 18.32); } });
  // stands below or at this level; the top one at this level is solid
  const shown = Math.min(rank, 3); TIERS.forEach((t, i) => { const solid = i < shown, a = i ? Math.max(t.d0, i < shown ? TIERS[i - 1].d1 : 0) : t.d0; if (!solid) return; band(a, t.d1, i === shown - 1 ? 'rgba(21,97,109,.95)' : 'rgba(15,76,92,.6)', 'rgba(185,205,208,.35)');
    line('rgba(7,19,22,.75)', Math.max(1, 1.2 * v.s * 0.55), () => { for (let n = 0; n < blockCount(i); n++) { const p = ring(a, aisleT(i, n, a)), q = ring(t.d1, aisleT(i, n, t.d1)); g.moveTo(p.x, p.z); g.lineTo(q.x, q.z); } }); });
  if (level === 'players') { band(0, TIERS[0].d1, 'rgba(15,76,92,.28)', 'rgba(185,205,208,.22)'); g.setLineDash([3 * px, 3 * px]); band(TIERS[1].d0, TIERS[2].d1, null, 'rgba(185,205,208,.16)'); g.setLineDash([]); }
  // the floor to walk on
  band(L.d[0], L.d[1], level === 'players' ? 'rgba(185,205,208,.07)' : 'rgba(224,159,62,.26)', level === 'players' ? 'rgba(185,205,208,.3)' : 'rgba(224,159,62,.85)');
  g.setTransform(k, 0, 0, k, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; const at = (x, z) => [b.width / 2 + (x - v.x) * v.s, b.height / 2 + (z - v.z) * v.s];
  if (level === 'players') {
    for (const [id, r] of Object.entries(ROOMS)) { const [x, y] = at(r.box[0], r.box[2]), w = (r.box[1] - r.box[0]) * v.s, d = (r.box[3] - r.box[2]) * v.s, path_ = id === 'tunnel' || id === 'corridor'; g.fillStyle = path_ ? 'rgba(224,159,62,.30)' : '#12343c'; g.strokeStyle = 'rgba(224,159,62,.9)'; g.lineWidth = 1; g.fillRect(x, y, w, d); g.strokeRect(x, y, w, d); }
    g.fillStyle = 'rgba(224,159,62,.7)'; for (const d of DUGOUTS) { const [x, y] = at(d.x - d.w / 2, d.z - 1); g.fillRect(x, y, d.w * v.s, 2 * v.s); }
    g.fillStyle = INK.paper; for (const [id, r] of Object.entries(ROOMS)) {
      if (id === 'tunnel' || id === 'corridor') continue; const w = (r.box[1] - r.box[0]) * v.s, stop = STOPS.find(o => o.x > r.box[0] && o.x < r.box[1] && o.z > r.box[2] && o.z < r.box[3] && levelAt(o.y) === level);
      const d = stop ? (stop.z - r.box[2]) * v.s - em * 0.75 : (r.box[3] - r.box[2]) * v.s, whole = w > r.name.length * em * 0.84, f = whole ? em * 0.8 : Math.min(em * 0.8, w / 3.4, d / 2.7); if (f < 7.5 || d < f * 1.3) continue;      // too small to read: zoom in
      const [x, y] = at((r.box[0] + r.box[1]) / 2, r.box[2]), cut = Math.ceil(r.name.length / 2); g.font = `400 ${f}px ${FONT}`; if (whole) g.fillText(r.name, x, y + d / 2); else { g.fillText(r.name.slice(0, cut), x, y + d / 2 - f * 0.62); g.fillText(r.name.slice(cut), x, y + d / 2 + f * 0.62); } }
  }
  STOPS.forEach((o, i) => { if (levelAt(o.y) !== level) return; const [x, y0] = at(o.x, o.z), y = y0, on = i === hot, r = em * (on ? 0.86 : 0.7); g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = on ? INK.light : INK.amber; g.fill(); g.lineWidth = 2; g.strokeStyle = INK.deep; g.stroke(); g.fillStyle = '#1a1206'; g.font = `600 ${em * 0.8}px ${FONT}`; g.fillText(String(i + 1), x, y + 0.5);
    if (on) { g.font = `500 ${em * 0.92}px ${FONT}`; const w = g.measureText(o.name).width + em, bx = clamp(x - w / 2, 4, b.width - w - 4), by = y - r - em * 2.1; g.fillStyle = INK.deep; g.fillRect(bx, by, w, em * 1.7); g.strokeStyle = INK.amber; g.lineWidth = 1; g.strokeRect(bx, by, w, em * 1.7); g.fillStyle = INK.paper; g.fillText(o.name, bx + w / 2, by + em * 0.88); } });
  const [ux, uy] = at(you.x, you.z), here = levelAt(you.y) === level, a = Math.atan2(Math.cos(you.yaw), Math.sin(you.yaw)), r = em * 0.95; g.save(); g.translate(ux, uy); g.rotate(a); g.globalAlpha = here ? 1 : 0.4;
  if (here) { const c = g.createRadialGradient(0, 0, 0, 0, 0, em * 5); c.addColorStop(0, 'rgba(238,243,241,.42)'); c.addColorStop(1, 'rgba(238,243,241,0)'); g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, em * 5, -0.58, 0.58); g.fill(); }
  g.beginPath(); g.moveTo(r, 0); g.lineTo(-r * 0.75, r * 0.68); g.lineTo(-r * 0.35, 0); g.lineTo(-r * 0.75, -r * 0.68); g.closePath(); g.fillStyle = INK.paper; g.strokeStyle = INK.deep; g.lineWidth = 2.5; g.stroke(); g.fill(); g.restore();
}
