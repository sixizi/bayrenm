// Keyboard, mouse and the touch stick, turned into one small state the walker can read. Pointer lock is a wish, not a need:
// where it is refused (sandboxed frames, some browsers) the view is turned by dragging.
const MOVE = { KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyD: [0, 1], ArrowRight: [0, 1], KeyA: [0, -1], ArrowLeft: [0, -1] };

export function makeInput(canvas) {
  const keys = new Set(), handlers = {}, stick = { f: 0, s: 0, run: false }, look = { x: 0, y: 0 };
  let active = false, locked = false, refused = false, drag = null, sensitivity = 1;
  const emit = (name, ...a) => handlers[name]?.(...a), typing = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName || '');
  const turn = (dx, dy, k) => { look.x += dx * k * sensitivity; look.y += dy * k * sensitivity; };

  addEventListener('keydown', e => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (active && (MOVE[e.code] || e.code === 'Space')) e.preventDefault();       // the page must not scroll
    keys.add(e.code); if (!e.repeat) emit('key', e.code, e);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());                                    // no key stays down when the window loses focus

  canvas.addEventListener('pointerdown', e => {
    if (!active || e.pointerType === 'touch') return;
    if (locked) { if (e.button === 0) emit('action'); return; }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }; try { canvas.setPointerCapture(e.pointerId); } catch { /* gone already */ }
    if (!refused) lock();
  });
  canvas.addEventListener('pointermove', e => {
    if (!active || locked || !drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy); turn(dx, dy, 0.0042);
  });
  const release = e => { if (drag && e.pointerId === drag.id) { if (drag.moved < 5 && refused && e.type === 'pointerup') emit('action'); drag = null; } };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
  document.addEventListener('mousemove', e => {
    if (!active || !locked) return;
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;         // some drivers report one wild jump after locking
    turn(e.movementX, e.movementY, 0.0021);
  });
  document.addEventListener('pointerlockchange', () => {
    const was = locked; locked = document.pointerLockElement === canvas; drag = null; if (was && !locked && active) emit('unlocked');
  });
  document.addEventListener('pointerlockerror', () => { refused = true; });
  function lock() {
    if (locked || !canvas.requestPointerLock) { refused ||= !canvas.requestPointerLock; return; }
    try { canvas.requestPointerLock()?.catch?.(err => { if (err?.name !== 'AbortError') refused = err?.name === 'NotSupportedError' || err?.name === 'SecurityError'; }); } catch { refused = true; }
  }

  return {
    on(name, fn) { handlers[name] = fn; },                                          // key(code, event), action(), unlocked()
    setActive(on) { active = on; if (!on) { keys.clear(); stick.f = stick.s = 0; stick.run = false; look.x = look.y = 0; drag = null; if (locked) document.exitPointerLock(); } },
    lock, setSensitivity(v) { sensitivity = v; },
    setStick(f, s, run = false) { stick.f = f; stick.s = s; stick.run = run; }, turnBy(dx, dy) { if (active) turn(dx, dy, 0.0055); },
    get locked() { return locked; }, get dragging() { return refused; },
    /** { f, s, run } for Walker.update */
    move() {
      let f = stick.f, s = stick.s; if (active) for (const c of keys) if (MOVE[c]) { f += MOVE[c][0]; s += MOVE[c][1]; }
      return { f: Math.max(-1, Math.min(1, f)), s: Math.max(-1, Math.min(1, s)), run: stick.run || keys.has('ShiftLeft') || keys.has('ShiftRight') };
    },
    /** Turn since the last call, in radians: [dx, dy] for Walker.look */
    takeLook() { const r = [look.x, look.y]; look.x = look.y = 0; return r; },
  };
}
