// Colliders: standing, ramps, steps, sliding along walls, and nothing found where nothing is.
import { Colliders, rng } from '../js/util.js';
let bad = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) bad++; };
const c = new Colliders(); c.floor([[0, 0], [10, 0], [10, 10], [0, 10]], 0); c.ramp(10, 20, 0, 4, 0, 5, 'x'); c.block(4, 6, 0, 1, 4, 6); c.wall(0, 0, 10, 0, 0, 3);
ok(c.floorAt(2, 2, 1) === 0, 'stands on a floor'); ok(Math.abs(c.floorAt(15, 2, 9) - 2.5) < 1e-9, 'half way up a ramp');
ok(c.floorAt(5, 5, 0.6) === 0 && c.floorAt(5, 5, 2) === 1, 'a block is a floor only from above'); ok(c.floorAt(50, 50, 9) === -Infinity, 'no floor outside');
let p = c.resolve({ x: 3, z: 0.1 }, 0.3, 0.1, 1.7); ok(Math.abs(p.z - 0.3) < 1e-9 && p.x === 3, 'slides along a wall');
p = c.resolve({ x: 3, z: 0.1 }, 0.3, 4, 5.7); ok(p.z === 0.1, 'walks over a wall that ends below'); p = c.resolve({ x: 3.9, z: 5 }, 0.3, 0.1, 1.7); ok(Math.abs(p.x - 3.7) < 1e-9, 'stopped by a block');
const a = rng(7), b = rng(7); ok([1, 2, 3].every(() => a() === b()), 'rng repeats'); process.exit(bad ? 1 : 0);
