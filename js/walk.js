// The visitor on foot. Pure: no DOM, no three.js. Tiers and ring floors are computed from the plan, the rest comes from Colliders.
import { TIERS, TREAD, LEVELS, FACADE, depthAt, defaultSkip } from './plan.js';
import { tierOpen } from './gangways.js';

export const BODY = { eye: 1.68, height: 1.78, radius: 0.3, step: 0.6, drop: 1.2, slab: 0.5 };
const WALK = 1.5, RUN = 4.5, GRAVITY = 9.81, EPS = 1e-6, OUTSIDE = FACADE.d + 120;

/** Top of tier `ti` at (x, z), or null where that tier is not. */
export function tierAt(ti, x, z, d = depthAt(x, z)) {
  const t = TIERS[ti]; if (d < t.d0 || d >= t.d1) return null;
  const y = t.rows[Math.min(t.rows.length - 1, Math.floor((d - t.d0) / TREAD + EPS))].y;
  return defaultSkip(x, z, ti, y) || tierOpen(ti, x, z) ? null : y;
}
/** Highest ground not above `max`. The earth itself is at 0, inside and outside. */
export function groundAt(x, z, max, colliders) {
  const d = depthAt(x, z); let best = max >= 0 ? 0 : -Infinity;
  for (let i = 0; i < TIERS.length; i++) { const y = tierAt(i, x, z, d); if (y !== null && y <= max && y > best) best = y; }
  for (const k in LEVELS) { const l = LEVELS[k]; if (d >= l.d[0] && d < l.d[1] && l.y <= max && l.y > best) best = l.y; }
  const c = colliders ? colliders.floorAt(x, z, max) : -Infinity;
  return Math.max(best, c);
}
/** Is a body with its feet at y stopped by the concrete of a tier (seen as a slab) or by the end of the grounds? */
export function blockedAt(x, z, y) {
  const d = depthAt(x, z); if (d > OUTSIDE) return true;
  for (let i = 0; i < TIERS.length; i++) { const top = tierAt(i, x, z, d); if (top !== null && top > y + BODY.step + EPS && top - BODY.slab < y + BODY.height) return true; }
  return false;
}
/** What the feet are on, for the sound of steps. */
export function surfaceAt(x, z, y) {
  if (y > 0.05) return 'concrete'; const d = depthAt(x, z); if (d < -1) return 'grass'; return 'concrete';
}

export class Walker {
  constructor(colliders) { this.c = colliders; this.x = this.y = this.z = 0; this.vx = this.vy = this.vz = 0; this.yaw = this.pitch = 0; this.eyeY = BODY.eye; this.stride = 0; this.steps = 0; this.speed = 0; this.grounded = true; }
  place({ x, y, z, yaw = this.yaw }) { this.x = x; this.z = z; this.yaw = yaw; this.pitch = 0; this.vx = this.vy = this.vz = 0; this.y = groundAt(x, z, y + BODY.step, this.c); this.eyeY = this.y + BODY.eye; }
  look(dx, dy) { this.yaw -= dx; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - dy)); }
  /** Direction of view in the plan. yaw 0 looks towards +z. */
  get forward() { return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; }

  #free(x, z) {
    if (blockedAt(x, z, this.y)) return false;
    return !this.grounded || groundAt(x, z, this.y + BODY.step, this.c) >= this.y - BODY.drop;      // never over an edge
  }
  #move(dx, dz) {
    const p = this.c ? this.c.resolve({ x: this.x + dx, z: this.z + dz }, BODY.radius, this.y + BODY.step * 0.5, this.y + BODY.height) : { x: this.x + dx, z: this.z + dz };
    if (this.#free(p.x, p.z)) { this.x = p.x; this.z = p.z; return; }
    // slide: turn the way little by little to both sides, take the first that is free
    for (const a of [0.35, 0.7, 1.05, 1.4]) for (const s of [a, -a]) {
      const c = Math.cos(s), n = Math.sin(s), q = { x: this.x + (dx * c - dz * n) * c, z: this.z + (dx * n + dz * c) * c };
      if (this.c) this.c.resolve(q, BODY.radius, this.y + BODY.step * 0.5, this.y + BODY.height);
      if (this.#free(q.x, q.z)) { this.x = q.x; this.z = q.z; return; }
    }
    this.vx = this.vz = 0;
  }
  /** input: { f: -1..1 forward, s: -1..1 to the right, run: bool } */
  update(dt, input) {
    dt = Math.min(dt, 0.1); const f = this.forward, l = Math.max(1, Math.hypot(input.f, input.s)), v = input.run ? RUN : WALK;
    const wx = (f.x * input.f - f.z * input.s) / l * v, wz = (f.z * input.f + f.x * input.s) / l * v, k = 1 - Math.exp(-dt * 11);
    this.vx += (wx - this.vx) * k; this.vz += (wz - this.vz) * k;
    const x0 = this.x, z0 = this.z, dist = Math.hypot(this.vx, this.vz) * dt, n = Math.max(1, Math.ceil(dist / 0.12));
    if (dist > 1e-5) for (let i = 0; i < n; i++) {
      this.#move(this.vx * dt / n, this.vz * dt / n);
      if (this.grounded) this.y = Math.max(groundAt(this.x, this.z, this.y + BODY.step, this.c), this.y - BODY.drop);   // every step of the stairs counts
    }
    const g = groundAt(this.x, this.z, this.y + BODY.step, this.c);
    if (this.y > g + 0.01) { this.vy -= GRAVITY * dt; this.y = Math.max(g, this.y + this.vy * dt); this.grounded = this.y <= g; } else { this.y = g; this.vy = 0; this.grounded = true; }
    const went = Math.hypot(this.x - x0, this.z - z0); this.speed = went / Math.max(dt, 1e-4); this.stride += went;
    const len = input.run ? 1.25 : 0.72; this.stepped = false; if (this.stride > len) { this.stride %= len; this.steps++; this.stepped = this.grounded; }
    this.eyeY += (this.y + BODY.eye - this.eyeY) * (1 - Math.exp(-dt * 13));                                              // the eye glides over the steps
  }
}
