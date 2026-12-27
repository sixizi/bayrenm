// The interior: players' level, stair core, concourse, boxes, skywalk. One group per zone; see DESIGN.md.
//
//   const inside = buildInside(ctx);  scene.add(inside.group);  each frame: inside.update(dt, state)
//
// Light is baked (js/inside/kit.js), so no real lamp is added to the scene. update() slides the doors, follows the time of
// day at the openings, and shows only what can be seen from where the visitor stands; set `inside.autoCull = false` to
// switch the groups from outside (each zone carries its `group` and the ids it `sees`).
import * as THREE from '../vendor/three/three.module.js';
import { makeKit, bake, flat, toMeshes, placeSolids, Pen } from './inside/kit.js';
import { Signs } from './inside/signs.js';
import { buildHome, buildAway } from './inside/dressing.js';
import { buildTunnel, buildCorridor, buildLobby } from './inside/players.js';
import { buildPress, buildMixed } from './inside/media.js';
import { buildCore } from './inside/core.js';
import { buildLevels } from './inside/levels.js';

const EYE = 1.68, ROOMS = new Set(['home', 'away', 'press', 'mixed']);
const SEES = {                                               // which zones can come into view from a zone
  tunnel: ['corridor', 'lobby', 'core'], corridor: ['tunnel', 'lobby', 'home', 'away', 'press', 'mixed', 'core'], lobby: ['corridor', 'tunnel', 'core'], home: ['corridor'], away: ['corridor'], press: ['corridor'], mixed: ['corridor'],
  core: ['lobby', 'corridor', 'concourse', 'boxes'], concourse: ['core', 'boxes', 'skywalk'], boxes: ['core', 'concourse', 'skywalk'], skywalk: ['concourse', 'boxes'],
};
const SKY = { day: [1.05, 1.12, 1.22], dusk: [0.78, 0.52, 0.42], night: [0.36, 0.43, 0.55] };   // daylight, afterglow, floodlights
const REVERB = { tunnel: 0.7, corridor: 0.55, lobby: 0.65, home: 0.3, away: 0.4, press: 0.15, mixed: 0.4, core: 0.8, concourse: 0.6, boxes: 0.2, skywalk: 0.15 };

/** Way along ring(d) of the point of it that is nearest to (x, z), in metres from the middle of the main stand. */
function arcAt(plan, d, x, z) {
  const { hx, hz, r } = plan.FRONT, sx = hx - r, sz = hz - r, R = r + d, q = Math.PI * R / 2;
  if (x > sx) return z < -sz ? sx + (Math.atan2(z + sz, x - sx) + Math.PI / 2) * R : z <= sz ? sx + q + z + sz : sx + q + 2 * sz + Math.atan2(z - sz, x - sx) * R;
  if (x < -sx) { const a = Math.atan2(z > 0 ? z - sz : z + sz, x + sx); return z > sz ? 3 * sx + 2 * q + 2 * sz + (a - Math.PI / 2) * R : z >= -sz ? 3 * sx + 3 * q + 3 * sz - z : 3 * sx + 3 * q + 4 * sz + (a + Math.PI) * R; }
  return z > 0 ? 2 * sx + 2 * q + 2 * sz - x : x < 0 ? plan.ringLength(d) + x : x;
}

/** The leaves of all sliding doors: one instanced mesh per kind and material. */
function buildDoors(kit, doors, own) {
  const group = new THREE.Group(), kinds = new Map(); group.name = 'inside:doors'; for (const d of doors) { if (!kinds.has(d.kind)) kinds.set(d.kind, []); kinds.get(d.kind).push(d); }
  const sets = [...kinds].map(([kind, list]) => { const { w, h } = list[0], l = w / 2, p = new Pen(kit), t = 0.045;
    if (kind === 'glass') { p.use('steelDark'); for (const s of [-1, 1]) p.box(0.05, h, t, s * (l / 2 - 0.025), 0, 0, { skip: '' }); p.box(l, 0.1, t, 0, 0, 0, { skip: '' }).box(l, 0.07, t, 0, h - 0.07, 0, { skip: '' }); p.use('glass').grid([-l / 2, 0.1, 0], [l, 0, 0], [0, h - 0.17, 0]); p.use('steelDark').cbox(0.03, 0.9, 0.09, -l / 2 + 0.09, 0.7, 0, 0.01); }
    else if (kind === 'lift') { p.use('steel').box(l - 0.004, h, 0.03, 0, 0, 0, { skip: '', seg: 0.5 }); p.use('steelDark').box(0.012, h, 0.034, -l / 2 + 0.006, 0, 0, { skip: '' }); }
    else if (kind === 'steel') { p.use('paint', 0x2a6f80, 0.45).box(l - 0.004, h, t, 0, 0, 0, { skip: '', seg: 0.6 }); p.use('steelDark').box(0.03, 0.8, t + 0.05, -l / 2 + 0.1, 0.75, 0, { skip: '' }).box(0.26, 0.9, t + 0.008, 0.02, 1.2, 0, { skip: '' }); p.use('paint', 0x9fc0c4, 0.12).box(0.2, 0.84, t + 0.012, 0.02, 1.23, 0, { skip: '' }); }
    else { p.use('wood', 0xffeeda).box(l - 0.004, h, t, 0, 0, 0, { skip: '', seg: 0.6 }); p.use('steelDark').box(0.03, 0.8, t + 0.05, -l / 2 + 0.09, 0.75, 0, { skip: '' }); }
    flat(p, 0.62); const n = list.length * 2, meshes = toMeshes(kit, [{ pen: p }], own).map(m => { const i = new THREE.InstancedMesh(m.geometry, m.material, n); i.frustumCulled = false; i.renderOrder = m.renderOrder; i.name = 'door:' + kind; group.add(i); return i; }); return { list, meshes, l }; });
  const M = new THREE.Matrix4(), place = (set, i) => { const d = set.list[i], o = set.l / 2 + d.open * (set.l - 0.05), base = d.axis === 'x' ? 0 : Math.PI / 2; for (const s of [0, 1]) { const q = s ? 1 : -1; M.makeRotationY(base + (s ? 0 : Math.PI)); M.setPosition(d.x + (d.axis === 'x' ? q * o : 0), d.y, d.z + (d.axis === 'x' ? 0 : -q * o)); for (const m of set.meshes) { m.setMatrixAt(i * 2 + s, M); m.instanceMatrix.needsUpdate = true; } } };
  for (const s of sets) s.list.forEach((_, i) => place(s, i));
  return { group, update(dt, x, y, z) { for (const s of sets) s.list.forEach((d, i) => { const near = Math.abs(y - d.y) < 1.5 && Math.hypot(x - d.x, z - d.z) < d.w / 2 + 1.9, t = near ? 1 : 0; if (d.open === t) return; const step = dt * 1.9; d.open = t > d.open ? Math.min(1, d.open + step) : Math.max(0, d.open - step * 0.7); place(s, i); }); } };
}

export function buildInside(ctx) {
  const { plan, colliders } = ctx, t0 = performance.now(), kit = makeKit(ctx), group = new THREE.Group(), zones = [], doors = [], lifts = [], stats = []; group.name = 'inside';
  const atlasA = kit.atlas(2048, 4096), atlasB = kit.atlas(2048, 2048), A = new Signs(atlasA), B = new Signs(atlasB), R = plan.ROOMS, zc = (R.corridor.box[2] + R.home.box[3]) / 2, mid = k => (R[k].box[0] + R[k].box[1]) / 2;
  const roomDoors = [{ id: 'home', w: 1.6, h: 2.3, sign: '主队更衣室', sub: '云脊 FC', icon: 'home', kind: 'wood' }, { id: 'away', w: 1.6, h: 2.3, sign: '客队更衣室', sub: '海岬联', icon: 'away', kind: 'wood' }, { id: 'press', w: 2, h: 2.4, sign: '新闻发布厅', sub: '持证媒体', kind: 'steel' }, { id: 'mixed', w: 2, h: 2.4, sign: '混合采访区', sub: '球员 · 媒体', kind: 'steel' }, { id: 'lobby', w: 4.4, h: 2.7, kind: 'open' }].map(d => ({ ...d, x: mid(d.id) }));
  const zone = (id, name, box, g, extra = {}) => { const z = { id, name, box, indoor: id !== 'skywalk', reverb: REVERB[id], group: g, sees: SEES[id], ...extra }; zones.push(z); return z; };
  const room = (id, part, name, box) => { const g = new THREE.Group(), own = { ...atlasA.materials }; g.name = 'inside:' + id; bake(part.pen, part.bake); if (part.floor) own.floor = kit.floorMaterial(part.floor.src, part.floor.box, part.pen.shine, part.floor);
    const ms = toMeshes(kit, [{ pen: part.pen }], own); g.add(...ms); placeSolids(part.pen.solids, colliders); group.add(g); stats.push({ zone: id, calls: ms.length, triangles: ms.reduce((n, m) => n + m.geometry.index.count / 3, 0) }); zone(id, name, box, g); };
  const box = (k, dz = 0, h) => { const b = R[k].box; return [b[0], b[1], -0.2, h || R[k].h, b[2] - dz, b[3] + dz]; };
  room('tunnel', buildTunnel(kit, A, plan), R.tunnel.name, box('tunnel')); room('corridor', buildCorridor(kit, A, plan, roomDoors), R.corridor.name, box('corridor', 0.3, R.corridor.h + 0.5)); room('lobby', buildLobby(kit, A, plan), R.lobby.name, box('lobby', 0, R.lobby.h * 2));
  room('home', buildHome(kit, A, plan), R.home.name, box('home')); room('away', buildAway(kit, A, plan), R.away.name, box('away')); room('press', buildPress(kit, A, plan), R.press.name, box('press')); room('mixed', buildMixed(kit, A, plan), R.mixed.name, box('mixed'));
  const core = buildCore(kit, A, plan); room('core', core, '楼梯与电梯', [-10, 10, -0.2, plan.LEVELS.boxes.y + 3.7, -94.4, -79.4]);
  // the tower, and the two bridges that lead from it to the ring levels; beside them are the boxes and the concourse
  { const L = plan.LEVELS, z0 = R.lobby.box[2], on = (l, y) => y > l.y - 0.3 && y < l.y + 3.4; zones.at(-1).contains = (x, y, z) => z >= -94.4 && z <= z0 && Math.abs(x) <= 10 && y > -0.3 && y < L.boxes.y + 3.7 || z > z0 && (Math.abs(x) <= 5 && z < -plan.FRONT.hz - L.concourse.d[1] && on(L.concourse, y) || Math.abs(x) <= 4 && z < -plan.FRONT.hz - L.boxes.d[1] && on(L.boxes, y)); }
  const lv = buildLevels(kit, B, plan, atlasB, colliders), { hx, hz } = plan.FRONT; for (const [id, l] of Object.entries(lv.levels)) { const P = plan.LEVELS[id]; group.add(l.group); zone(id, P.name, [-hx - P.d[1], hx + P.d[1], P.y - 0.2, P.y + P.h + 0.4, -hz - P.d[1], hz + P.d[1]], l.group, { ring: P.d, contains: (x, y, z) => { const d = plan.depthAt(x, z); return y > P.y - 0.3 && y < P.y + P.h + 0.4 && d > P.d[0] - 0.1 && d < P.d[1] + (z > 0 && Math.abs(x) < 3 ? 2.2 : 0.1); } });   // with the two lift cars of the north side
    stats.push({ zone: id, ...l.stats }); }
  // doors: { x, y, z, w, axis, open } - open runs from 0 to 1
  for (const d of roomDoors) if (d.kind !== 'open') doors.push({ room: d.id, x: d.x, y: 0, z: zc, w: d.w, h: d.h, axis: 'x', kind: d.kind, open: 0 }); doors.push({ x: 0, y: 0, z: R.lobby.box[2], w: 3.2, h: 2.72, axis: 'x', kind: 'glass', open: 0 }); for (const d of [...core.liftDoors, ...lv.doors]) doors.push({ ...d, open: 0 }); const leaves = buildDoors(kit, doors, atlasA.materials); group.add(leaves.group);
  const all = [...core.lifts, ...lv.lifts]; for (const l of all) { const car = l.id.split('-')[0]; lifts.push({ id: l.id, name: l.name, x: l.x, y: l.y, z: l.z, yaw: l.yaw, to: all.filter(o => o !== l && o.id.split('-')[0] === car).map(o => o.id) }); }

  const inBox = (z, x, y, w) => z.contains ? z.contains(x, y, w) : x >= z.box[0] && x <= z.box[1] && y >= z.box[2] && y <= z.box[3] && w >= z.box[4] && w <= z.box[5], byId = Object.fromEntries(zones.map(z => [z.id, z])), rooms = zones.filter(z => !z.ring).map(z => z.id), gate = Object.fromEntries(doors.filter(d => d.room).map(d => [d.room, d]));
  const jobs = Object.values(lv.levels).flatMap(l => l.jobs); let wait = 1.5;
  const api = { group, zones, doors, lifts, autoCull: true, stats: { zones: stats, ms: 0 },
    /** Id of the interior zone at a point (y between floor and ceiling), or null. */
    zoneAt: (x, y, z) => (zones.find(q => inBox(q, x, y, z)) || { id: null }).id,
    /** Does one piece of the work left over from the build (detail of the ring levels, 5 to 50 ms) and tells how many are left. A loader may
     *  call this until it returns 0; otherwise update() does it bit by bit, and at once for the part the visitor walks into. */
    prepare() { while (jobs.length && !jobs.shift()()); return jobs.length; },
    update(dt, state) {
      if (jobs.length && (wait -= dt) < 0) { wait = 0.12; api.prepare(); }
      const p = state.playerPos, x = p.x, z = p.z, y = p.y - EYE, sky = SKY[state.mode] || SKY.day, k = Math.min(1, dt * 2 + (api.started ? 0 : 1)); api.started = true; kit.uSky.value.r += (sky[0] - kit.uSky.value.r) * k; kit.uSky.value.g += (sky[1] - kit.uSky.value.g) * k; kit.uSky.value.b += (sky[2] - kit.uSky.value.b) * k;
      leaves.update(dt, x, y, z); const d = plan.depthAt(x, z); let any = false;
      const here = api.zoneAt(x, p.y, z), deep = ROOMS.has(here) || here === 'corridor' || here === 'lobby' || (here === 'tunnel' && z < -52);
      if (api.autoCull) { const see = new Set(here ? [here, ...SEES[here]] : []); if (!here || byId[here].ring) { if (z > -46 && y < 30 && d < 24) { see.add('tunnel'); if (y < 5 && Math.abs(x) < 3.5 + Math.max(0, z + 42) * 0.3) { see.add('corridor'); see.add('lobby'); } } if (d > 36 && z < -50) see.add('core'); }
        for (const id in gate) if (gate[id].open < 0.01) { if (here === id) see.delete('corridor'); else see.delete(id); }                          // rooms behind closed doors
        if (here === 'corridor' && Math.abs(x) > 9) { see.delete('core'); if (Math.abs(x) > 14) { see.delete('lobby'); see.delete('tunnel'); } } if ((here === 'concourse' || here === 'boxes') && (Math.abs(x) > 30 || z > 0)) see.delete('core'); if (here === 'core') { if (y > 7) see.delete('corridor'); if (y > 9.5) see.delete('lobby'); }
        for (const id of rooms) byId[id].group.visible = see.has(id); any = here !== null; }
      for (const [id, l] of Object.entries(lv.levels)) { const P = plan.LEVELS[id], close = !deep && Math.abs(y - P.y) < 4.2 && d > P.d[0] - 14 && d < P.d[1] + (z < -60 && Math.abs(x) < 12 ? 16 : 5); if (api.autoCull) l.group.visible = close || !(deep || here === 'core'); if (l.group.visible) l.pick(close ? 78 : 0, close ? arcAt(plan, P.d[0], x, z) / plan.ringLength(P.d[0]) : 0); any ||= close; }
      leaves.group.visible = any || !api.autoCull;
    } };
  api.stats.ms = performance.now() - t0; return api;
}
