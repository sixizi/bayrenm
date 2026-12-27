# 云脊竞技场 · Cloudridge Arena: design contract

A first-person walk through an **original** European-class football stadium, in the browser. Realistic look: physically
based materials, real proportions, real sight lines. Plain ES modules, vendored three.js r188, no build step.
In-page text: Simplified Chinese. Code comments and this file: English.

## Original by rule
The building, its name, crest, colours, clubs, sponsors and signs are invented here. Never use the name, crest, colours,
facade, signage, adverts, shirts, players, songs or chants of a real club, stadium or brand, nor a look-alike of them.
- Building: folded **bronze fins**, a roof edge like a **mountain ridge**. Seats deep teal with amber accents.
- Home side: 云脊 FC (teal / amber; crest: three ridge lines over a rising disc). Visitors: 海岬联 (ivory / slate).
- Boards and signs: invented words only (云脊, 山风, 晨光能源, 北坡咖啡, 远帆航运).

## Hard constraints
1. Runs under this policy on the target host: `default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'none'`.
   So: no inline script, no import map, no fetch / loaders, no CDN, no eval. Textures come from canvas, sound from WebAudio.
2. Relative URLs only: the site lives in a subfolder. Import three as `../vendor/three/three.module.js` (from `js/`) or `../../vendor/...` (from `js/x/`).
3. Budget at 1280x720 on an Intel UHD laptop GPU, quality "medium": 40+ fps, at most 250 draw calls and 1.5 M triangles in view,
   start-up under 6 s. Merge static geometry by material, instance everything repeated. At most ONE shadow-casting light.
   No more than 8 real lights affect any material; other lamps are emissive surfaces plus baked vertex colour.
4. Deterministic: use `rng(seed)` from `js/util.js`, never `Math.random()`, for anything built.
5. All measures come from `js/plan.js` (tested by `tests/plan-test.mjs`). Do not copy numbers out of it. If the plan is wrong, tell the lead.

## Shared API
`js/util.js` (lead): `rng(seed)`, `canvasTexture(w, h, draw, opts)`, `mergeStatic(list)`, `box(w,h,d,x,y,z)`, `Colliders`.
`js/materials.js` (lead): `makeMaterials(renderer, quality)` -> named shared materials `M.*`; add none privately if one fits.

Every scene part exports one builder:

    export function buildX(ctx) -> { group: THREE.Group, update?(dt, state), zones?: Zone[] }
    ctx = { THREE, plan, M, quality: 'low'|'medium'|'high', colliders, state }
    state = { time: seconds, mode: 'day'|'dusk'|'night', crowd: 0..1, playerPos: Vector3, zone: string }

- `group.name` = module name. Parts never touch the renderer, camera, DOM or each other.
- Zone = `{ id, name, box: [x0,x1,y0,y1,z0,z1], indoor: bool, reverb: 0..1 }`; the integrator hides what a zone cannot see.
- Collision: `colliders.floor(polygonXZ, y)`, `colliders.ramp(x0,x1,z0,z1,y0,y1,axis)`, `colliders.wall(x0,z0,x1,z1,y0,y1)`,
  `colliders.block(x0,x1,y0,y1,z0,z1)`. Tiers and ring floors are analytic in `js/walk.js`; parts add only their own things.
  Every place a visitor can enter must be possible to leave.

## Speed, as measured on an Intel UHD (`tests/e2e.mjs fps`, `profile`)
- Solid things are drawn part by part from near to far (`world.nearFirst`): sorting by material costs 7 of 35 ms in a box.
- Lamps that are off by day are removed, not set to 0. That changes every shader, so `post.compile()` builds them behind a curtain first.
- Tried without gain: less anisotropy, simpler shadow filter, branches in the shader that skip dark lights.

## Files and owners
| Owner | Files |
|---|---|
| lead | `plan.js util.js materials.js main.js world.js walk.js input.js index.html DESIGN.md`, integration, tests of the whole |
| bowl | `js/gangways.js` (pure: `tierOpen(tier, x, z)`, true where a vomitory cuts the tier; read by `walk.js`); `js/bowl.js` tiers, seats (instanced, LOD), aisles, rails, vomitories; `js/crowd.js` spectators |
| shell | `js/shell.js` facade fins, ridge roof with trusses, floodlights, forecourt; `js/sky.js` sky, day / dusk / night |
| pitch | `js/pitch.js` mown grass, markings, goals with nets, flags, dugouts, boards, two video screens |
| inside | `js/inside.js` + `js/inside/*.js` tunnel, corridor, lobby, dressing rooms, press room, mixed zone, concourse, boxes, skywalk |
| feel | `js/audio.js` ambience, steps, crowd; `js/ui.js css/style.css` title, HUD, plan map, tour, settings, touch; `js/post.js` AO, bloom, grading |

Write only your own files. Each part has a page `tests/<part>.html` + `.js` showing it alone, with query parameters for the view
(`?view=name`), used for screenshots. A part is done when its screenshots were looked at, not when the code runs.

Tests and screenshots run on the NVIDIA card: `tests/shot.sh` and `tests/e2e.mjs` start the Windows Chrome, which Windows binds to that card by its
path. Do not add `--disable-gpu` or `--use-angle=swiftshader`, and do not use a Chromium of another path without binding it. Check that
`UNMASKED_RENDERER_WEBGL` names NVIDIA before trusting a frame rate.

## Who closes what
The inner edge of every ring level is one wall with one owner, who builds both the mesh and its colliders:
- Concourse (d = lower.d1), all around: bowl, with walkable portals on aisles. Vomitories of the middle and upper tiers are cut in and end at closed doors.
- Box level (d = middle.d1): the four straights (|x| < 46.5 or |z| < 28) are inside's, glazed boxes facing the pitch, one per seat block (36);
  the four corners are bowl's, a wall with openings on aisles: the way to the middle tier.
- Skywalk (d = upper.d1), all around: bowl, a low wall with openings on aisles, open above.
- Outer edges of all ring levels, the stair core and its bridges: inside.
- The openings are data in `js/gangways.js` (bowl): `portals(level)` -> [{ t, width }] on ring(LEVELS[level].d[0]). Signs and furniture follow it.
- `walk.js` gives floor heights for tiers and ring levels only. It never stops anyone at a ring's edge; it refuses a drop over 1.2 m and concrete of the tiers.
- `state.playerPos` is the EYE. Zones are tested with the eye, too.
- Passage floors and cheeks of the vomitories are bowl's, in `colliders`. Blocks and aisles: `plan.blockCount(tier)`, `plan.aisleT(tier, b, d)`.

## Visitor
Eye 1.68 m, walk 1.5 m/s, run 4.5 m/s, step up 0.6 m, radius 0.3 m. WASD + mouse; if pointer lock is refused, drag to look;
touch: left stick, right drag. E uses lifts and doors, M opens the plan, T starts the guided tour (`plan.STOPS`), H hides the HUD.

## Publishing
Static files only: `index.html css/ js/ vendor/`. Target: host `sg`, own folder `/var/www/cloudridge`, own nginx snippet with the policy above
(`deploy/cloudridge.conf`), served at `/cloudridge/`. `deploy/publish.sh` uploads, checks and swaps; the version before stays as `cloudridge.prev`.
Before publishing: all `tests/*-test.mjs` and `tests/e2e.mjs`; afterwards `SITE=<address> node tests/e2e.mjs flow`.
Nothing is uploaded without the user's explicit word at that time.
