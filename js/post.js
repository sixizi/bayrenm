// From the rendered scene to the picture: ambient occlusion, bloom, tone mapping, grading, antialiasing.
//   const post = makePost(renderer, scene, camera, 'medium');  post.render(dt);  post.setSize(w, h);
//
// Order: scene -> half-float target with depth -> AO at half size -> bloom -> composite (AO, bloom, vignette, ACES,
// grade) into 8 bits -> antialiasing -> canvas, dithered. The scene's own tone mapping is off inside a render target, so nothing is mapped twice.
//
// Antialiasing is temporal: the camera is shifted by a part of a pixel every frame and the frames are averaged, each pixel following
// its surface by depth. Seats, trusses and rails are thinner than a pixel; only more samples help them. Multisampling costs 15 ms on
// the real stadium with an Intel UHD, SMAA 3.3 ms and leaves the shimmer; this costs about half of SMAA. SMAA remains for GPUs without float targets.
//
// The occlusion is horizon-based with a visibility bitmask: a sample hides only the slice of sky between its front and an
// assumed back THICK metres behind it. A rail or a person in front of a far wall therefore casts no dark halo on that wall.
// Depth is kept as w = 1 / distance, because w is linear on screen for every flat surface: the blur and the upsampling can
// predict what a neighbour on the same plane must have, and take nothing from any other surface.
import * as THREE from '../vendor/three/three.module.js';
import { SMAAPass } from '../vendor/three/addons/postprocessing/SMAAPass.js';
import { SMAAEdgesShader, SMAAWeightsShader, SMAABlendShader } from '../vendor/three/addons/shaders/SMAAShader.js';

const LEVELS = {
  low:    { ao: null, bloom: 0, samples: 0 },
  medium: { ao: { slices: 1, steps: 4, radius: 1.1 }, bloom: 5, samples: 0 },
  high:   { ao: { slices: 2, steps: 5, radius: 1.4 }, bloom: 6, samples: 4 },
};
const THICK = 0.3;                                   // assumed depth of whatever hides the sky, metres
const AO_FADE = [90, 170];                           // metres: too few pixels per metre beyond

/** Colour moods for setLook({ grade }). shadow / light are added to the dark and the bright end, in display units. */
export const GRADES = {
  neutral: { contrast: 0, saturation: 1, shadow: [0, 0, 0], light: [0, 0, 0] },
  day:     { contrast: 0.10, saturation: 1.05, shadow: [-0.010, 0.001, 0.010], light: [0.010, 0.004, -0.008] },
  dusk:    { contrast: 0.12, saturation: 1.07, shadow: [-0.012, 0.000, 0.018], light: [0.020, 0.006, -0.014] },
  night:   { contrast: 0.14, saturation: 1.00, shadow: [-0.010, 0.002, 0.014], light: [0.010, 0.004, -0.008] },
  indoor:  { contrast: 0.06, saturation: 1.01, shadow: [-0.004, 0.001, 0.005], light: [0.008, 0.003, -0.006] },
};

const VERT = `in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const HEAD = `precision highp float; precision highp int; precision highp sampler2D;\n`;

const LINEAR = HEAD + `
uniform sampler2D tDepth; uniform vec2 unproject; layout(location = 0) out vec4 o;
void main() { o = vec4(texelFetch(tDepth, ivec2(gl_FragCoord.xy) * 2, 0).r * unproject.x + unproject.y); }`;

const OCCLUSION = HEAD + `
uniform sampler2D tDepth, tLinear; uniform vec2 unproject; uniform vec4 ray; uniform ivec2 size; uniform float pixels, sky, ao; uniform vec2 spin;
layout(location = 0) out vec4 o;
const float PI = 3.14159265;
float at(ivec2 p) { return texelFetch(tDepth, clamp(p, ivec2(0), textureSize(tDepth, 0) - 1), 0).r * unproject.x + unproject.y; }
vec3 place(ivec2 p, float w) { return vec3((vec2(p) + 0.5) * ray.xy + ray.zw, 1.0) / w; }
float arc(float x) { x = clamp(x, -1.0, 1.0); float a = abs(x), r = (1.5707288 + a * (-0.2121144 + a * (0.0742610 - 0.0187293 * a))) * sqrt(1.0 - a); return x < 0.0 ? PI - r : r; }
uint ones(uint v) { v -= (v >> 1) & 0x55555555u; v = (v & 0x33333333u) + ((v >> 2) & 0x33333333u); return (((v + (v >> 4)) & 0x0F0F0F0Fu) * 0x01010101u) >> 24; }
void main() {
  ivec2 h = ivec2(gl_FragCoord.xy), p = h * 2; float w = texelFetch(tLinear, h, 0).r, reach = RADIUS * pixels * w;
  float fade = smoothstep(1.2, 2.5, reach) * (1.0 - smoothstep(FADE0, FADE1, 1.0 / max(w, 1e-6)));
  if (w < sky || fade <= 0.0) { o = vec4(1.0); return; }
  vec3 P = place(p, w); reach = min(reach, 72.0);
  float l = at(p - ivec2(1, 0)), r = at(p + ivec2(1, 0)), d = at(p - ivec2(0, 1)), u = at(p + ivec2(0, 1));
  vec3 dx = abs(r - w) < abs(w - l) ? place(p + ivec2(1, 0), r) - P : P - place(p - ivec2(1, 0), l);
  vec3 dy = abs(u - w) < abs(w - d) ? place(p + ivec2(0, 1), u) - P : P - place(p - ivec2(0, 1), d);
  vec3 N = normalize(cross(dy, dx)), V = -normalize(P); if (dot(N, V) < 0.0) N = -N;
  float turn = float((((h.x + h.y) & 3) << 2) + (h.x & 3)) / 16.0 + spin.x, shift = fract(float((h.y - h.x) & 3) * 0.25 + 0.125 + spin.y), sum = 0.0, all = 0.0;
  for (int s = 0; s < SLICES; s++) {
    float phi = (float(s) + turn) * PI / float(SLICES); vec2 dir = vec2(cos(phi), sin(phi));
    vec3 D = vec3(dir, 0.0), side = D - dot(D, V) * V, axis = normalize(cross(D, V)), flat_ = N - axis * dot(N, axis);
    float len = max(length(flat_), 1e-4), n = sign(dot(side, flat_)) * arc(dot(flat_, V) / len); uint sky32 = 0u;
    for (int k = -STEPS; k < STEPS; k++) {
      float sgn = k < 0 ? -1.0 : 1.0, t = (float(k < 0 ? -k - 1 : k) + shift) / float(STEPS);
      ivec2 q = h + ivec2(round(dir * sgn * (1.0 + t * t * reach))); if (q == h || any(lessThan(q, ivec2(0))) || any(greaterThanEqual(q, size))) continue;
      float wq = texelFetch(tLinear, q, 0).r; if (wq < sky) continue;
      vec3 e = place(q * 2, wq) - P; float far2 = dot(e, e); if (far2 > RADIUS * RADIUS * 6.0) continue;
      vec3 back = e - V * THICKNESS;
      float a = sgn * arc(dot(e, V) / sqrt(far2)) - n, b = sgn * arc(dot(back, V) / length(back)) - n;
      vec2 c = 0.5 + 0.5 * sin(clamp(vec2(min(a, b), max(a, b)), -PI * 0.5, PI * 0.5));      // sectors of equal cosine weight
      uvec2 i = uvec2(clamp(c * 32.0 + shift, 0.0, 32.0)); uint m = i.y - i.x;               // the shift rounds without bias
      if (m > 0u) sky32 |= (m >= 32u ? 0xFFFFFFFFu : ((1u << m) - 1u)) << i.x;
    }
    sum += len * (1.0 - float(ones(sky32)) / 32.0); all += len;
  }
  o = vec4(pow(mix(1.0, sum / all, fade), ao * 1.7));
}`;

// The noise above repeats every 4 pixels; the weights 1/2 1 1 1 1/2 remove it exactly.
const BLUR = HEAD + `
uniform sampler2D tAO, tLinear; uniform ivec2 step_; uniform ivec2 size; uniform float sky; layout(location = 0) out vec4 o;
void main() {
  ivec2 h = ivec2(gl_FragCoord.xy), top = size - 1; float w = texelFetch(tLinear, h, 0).r, c = texelFetch(tAO, h, 0).r; if (w < sky) { o = vec4(1.0, 0.0, 0.0, 1.0); return; }
  float W[4]; W[0] = texelFetch(tLinear, clamp(h - 2 * step_, ivec2(0), top), 0).r; W[1] = texelFetch(tLinear, clamp(h - step_, ivec2(0), top), 0).r;
  W[2] = texelFetch(tLinear, clamp(h + step_, ivec2(0), top), 0).r; W[3] = texelFetch(tLinear, clamp(h + 2 * step_, ivec2(0), top), 0).r;
  float slope = abs(W[2] - w) < abs(w - W[1]) ? W[2] - w : w - W[1], sum = c, all = 1.0;
  for (int i = 0; i < 4; i++) { int j = i < 2 ? i - 2 : i - 1; float k = max(0.0, 1.0 - abs(W[i] - w - slope * float(j)) / (w * 0.025)) * (abs(j) == 2 ? 0.5 : 1.0);
    if (k > 0.0) { sum += k * texelFetch(tAO, clamp(h + j * step_, ivec2(0), top), 0).r; all += k; } }
  o = vec4(sum / all, w, 0.0, 1.0);
}`;

const BRIGHT = HEAD + `
uniform sampler2D tMap; uniform vec2 texel; uniform float exposure; layout(location = 0) out vec4 o;
vec3 pick(vec2 uv) { vec3 c = min(max(texture(tMap, uv).rgb * exposure, 0.0), 24.0); float l = max(c.r, max(c.g, c.b)), k = max(l - 1.1, 0.0); return c * (k / (k + 0.6)) / (1.0 + l * 0.25); }
void main() { vec2 uv = gl_FragCoord.xy * 2.0 * texel;                                       // lamps and glints only; one hot pixel must not flicker
  o = vec4((pick(uv + texel * vec2(-1, -1)) + pick(uv + texel * vec2(1, -1)) + pick(uv + texel * vec2(-1, 1)) + pick(uv + texel * vec2(1, 1))) * 0.25, 1.0); }`;
const DOWN = HEAD + `
uniform sampler2D tMap; uniform vec2 texel; layout(location = 0) out vec4 o;
void main() { vec2 uv = gl_FragCoord.xy * 2.0 * texel; vec3 c = texture(tMap, uv).rgb * 4.0;
  c += texture(tMap, uv + texel * vec2(-1, -1)).rgb + texture(tMap, uv + texel * vec2(1, -1)).rgb + texture(tMap, uv + texel * vec2(-1, 1)).rgb + texture(tMap, uv + texel).rgb; o = vec4(c / 8.0, 1.0); }`;
const UP = HEAD + `
uniform sampler2D tMap; uniform vec2 texel, scale; layout(location = 0) out vec4 o;
void main() { vec2 uv = gl_FragCoord.xy * scale; vec3 c = vec3(0.0);
  c += (texture(tMap, uv + texel * vec2(-1, 0)).rgb + texture(tMap, uv + texel * vec2(1, 0)).rgb + texture(tMap, uv + texel * vec2(0, -1)).rgb + texture(tMap, uv + texel * vec2(0, 1)).rgb) * 2.0;
  c += texture(tMap, uv + texel * vec2(-1, -1)).rgb + texture(tMap, uv + texel * vec2(1, -1)).rgb + texture(tMap, uv + texel * vec2(-1, 1)).rgb + texture(tMap, uv + texel).rgb;
  o = vec4((c + texture(tMap, uv).rgb * 4.0) / 16.0, 1.0); }`;

const MIXED = `uint mixed(uint v) { v = v * 747796405u + 2891336453u; v = ((v >> ((v >> 28) + 4u)) ^ v) * 277803737u; return (v >> 22) ^ v; }`;
const COMPOSITE = HEAD + `
uniform sampler2D tColor, tDepth, tAO, tBloom; uniform vec2 unproject, texel; uniform ivec2 half_; uniform float sky, exposure, bloom, vignette, contrast, saturation; uniform vec3 shadow, light; uniform uint frame;
layout(location = 0) out vec4 o;
#ifdef AO
float occlusion(ivec2 p) {                                                                   // tAO holds (occlusion, w) of every second pixel
  float w = texelFetch(tDepth, p, 0).r * unproject.x + unproject.y; ivec2 h = p >> 1, odd = p & 1, g = min(h + odd, half_ - 1);
  vec2 a = texelFetch(tAO, h, 0).rg, b = texelFetch(tAO, ivec2(g.x, h.y), 0).rg, c = texelFetch(tAO, ivec2(h.x, g.y), 0).rg, d = texelFetch(tAO, g, 0).rg;
  vec4 k = abs(vec4(a.g, b.g, c.g, d.g) - w) / (w * (0.006 + 0.0003 / w)) + 0.1; k = 1.0 / (k * k * k);      // nearest in depth wins; tolerance grows with distance
  return w < sky ? 1.0 : dot(k, vec4(a.r, b.r, c.r, d.r)) / (k.x + k.y + k.z + k.w);
}
#endif
vec3 aces(vec3 v) {                                                                          // the same fit as three.js uses on screen
  v = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * (v / 0.6);
  v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * v, 0.0, 1.0); }
${MIXED}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); vec2 uv = gl_FragCoord.xy * texel; vec3 c = max(texelFetch(tColor, p, 0).rgb, 0.0) * exposure;
#ifdef AO
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722)), a = occlusion(p);
  c *= mix(a, 1.0, clamp((lum - 0.7) * 0.6, 0.0, 0.85));                                     // direct sun and lamps are not ambient light
#endif
#ifdef BLOOM
  c += texture(tBloom, uv).rgb * bloom;
#endif
  vec2 v = (uv - 0.5) * vec2(1.0, 0.86); c *= 1.0 - vignette * smoothstep(0.22, 0.72, length(v));
  c = aces(c); c = mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += contrast * (c * c * (3.0 - 2.0 * c) - c); float y = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(y), c, saturation);
  c += shadow * (1.0 - y) * (1.0 - y) * smoothstep(0.0, 0.12, y) + light * y * y;
#ifdef DITHER
  uint n = mixed(uint(p.x) + uint(p.y) * 8191u + frame * 6700417u);                               // one step of triangular noise: no bands in the sky
  c += (float(n & 65535u) - float(n >> 16)) / 65535.0 / 255.0;
#endif
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

// One frame more into the average. What the past says is held to the range of the present neighbourhood, so nothing leaves a trail.
const RESOLVE = HEAD + `
uniform sampler2D tNow, tPast, tDepth; uniform mat4 back; uniform vec4 ray; uniform vec2 unproject, texel, jitter; uniform float sky, fresh; layout(location = 0) out vec4 o;
vec3 past(vec2 uv) {                                                                         // Catmull-Rom in five taps: the average stays sharp while turning
  vec2 p = uv / texel, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w = w1 + w2;
  vec2 a = (c - 1.0) * texel, m = (c + w2 / w) * texel, b = (c + 2.0) * texel; vec4 s = vec4(texture(tPast, m).rgb, 1.0) * w.x * w.y;
  s += vec4(texture(tPast, vec2(m.x, a.y)).rgb, 1.0) * w.x * w0.y + vec4(texture(tPast, vec2(a.x, m.y)).rgb, 1.0) * w0.x * w.y + vec4(texture(tPast, vec2(b.x, m.y)).rgb, 1.0) * w3.x * w.y + vec4(texture(tPast, vec2(m.x, b.y)).rgb, 1.0) * w.x * w3.y;
  return s.rgb / s.a; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), q = p; vec4 e = vec4(texelFetchOffset(tDepth, p, 0, ivec2(1, 1)).r, texelFetchOffset(tDepth, p, 0, ivec2(-1, 1)).r, texelFetchOffset(tDepth, p, 0, ivec2(1, -1)).r, texelFetchOffset(tDepth, p, 0, ivec2(-1, -1)).r) * unproject.x + unproject.y;
  float w = texelFetch(tDepth, p, 0).r * unproject.x + unproject.y, m = max(max(e.x, e.y), max(e.z, e.w)) * 0.98;
  if (m > w) { q += m == e.x * 0.98 ? ivec2(1, 1) : m == e.y * 0.98 ? ivec2(-1, 1) : m == e.z * 0.98 ? ivec2(1, -1) : ivec2(-1, -1); w = m / 0.98; }      // an edge moves with what is in front
  vec2 at = (vec2(q) + 0.5) * texel, uv = gl_FragCoord.xy * texel; vec4 was = back * vec4(((vec2(q) + 0.5) * ray.xy + ray.zw) / w, -1.0 / w, 1.0); vec2 move = at + jitter - (was.xy / was.w * 0.5 + 0.5), from = uv - move;
  vec3 c = texelFetch(tNow, p, 0).rgb, l = texelFetchOffset(tNow, p, 0, ivec2(-1, 0)).rgb, r = texelFetchOffset(tNow, p, 0, ivec2(1, 0)).rgb, d = texelFetchOffset(tNow, p, 0, ivec2(0, -1)).rgb, u = texelFetchOffset(tNow, p, 0, ivec2(0, 1)).rgb;
  vec3 mean = (c + l + r + d + u) * 0.2, dev = sqrt(max((c * c + l * l + r * r + d * d + u * u) * 0.2 - mean * mean, 0.0)); float speed = length(move / texel);
  if (fresh > 0.5 || was.w <= 0.0 || from != clamp(from, 0.0, 1.0)) { o = vec4(c, 1.0); return; }
  vec3 old = speed < 0.02 ? texelFetch(tPast, p, 0).rgb : past(from); dev *= mix(2.2, 1.2, min(speed, 1.0)); old = clamp(old, mean - dev, mean + dev);
  o = vec4(mix(old, c, clamp(0.09 + speed * 0.006, 0.09, 0.2)), 1.0);
}`;
const PRESENT = HEAD + `
uniform sampler2D tNow; uniform uint frame; layout(location = 0) out vec4 o;
${MIXED}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), top = textureSize(tNow, 0) - 1; vec3 c = texelFetch(tNow, p, 0).rgb, l = texelFetch(tNow, ivec2(max(p.x - 1, 0), p.y), 0).rgb, r = texelFetch(tNow, ivec2(min(p.x + 1, top.x), p.y), 0).rgb, d = texelFetch(tNow, ivec2(p.x, max(p.y - 1, 0)), 0).rgb, u = texelFetch(tNow, ivec2(p.x, min(p.y + 1, top.y)), 0).rgb;
  c = clamp(c + (c * 4.0 - l - r - d - u) * 0.14, min(c, min(min(l, r), min(d, u))), max(c, max(max(l, r), max(d, u))));      // give back the crispness that averaging takes, without rims
  uint n = mixed(uint(p.x) + uint(p.y) * 8191u + frame * 6700417u); o = vec4(c + (float(n & 65535u) - float(n >> 16)) / 65535.0 / 255.0, 1.0);
}`;
const HALTON = Array.from({ length: 8 }, (_, i) => [2, 3].map(b => { let f = 1, r = 0, k = i + 1; while (k) { f /= b; r += f * (k % b); k = Math.floor(k / b); } return r - 0.5; }));

export function makePost(renderer, scene, camera, quality = 'medium') {
  const gl = renderer.getContext(), floats = !!gl.getExtension('EXT_color_buffer_float');
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  const mesh = new THREE.Mesh(tri), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), clear = new THREE.Color(), one = { value: 0 }; mesh.frustumCulled = false;
  const U = {                                        // shared by all passes; three reads .value at draw time
    tColor: { value: null }, tDepth: { value: null }, tLinear: { value: null }, tAO: { value: null }, tBloom: { value: null }, tMap: { value: null },
    unproject: { value: new THREE.Vector2() }, ray: { value: new THREE.Vector4() }, size: { value: new THREE.Vector2() }, half_: { value: new THREE.Vector2() }, texel: { value: new THREE.Vector2() }, scale: { value: new THREE.Vector2() },
    step_: { value: new THREE.Vector2() }, pixels: { value: 1 }, sky: { value: 0 }, exposure: { value: 1 }, bloom: one, ao: { value: 1 }, vignette: { value: 0.2 }, contrast: { value: 0 }, saturation: { value: 1 },
    tNow: { value: null }, tPast: { value: null }, back: { value: new THREE.Matrix4() }, jitter: { value: new THREE.Vector2() }, spin: { value: new THREE.Vector2() }, fresh: { value: 1 },
    shadow: { value: new THREE.Vector3() }, light: { value: new THREE.Vector3() }, frame: { value: 0 },
  };
  const pass = (name, fragmentShader, defines = {}, more = {}) => new THREE.RawShaderMaterial({ name, glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader, defines, uniforms: U, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...more });
  const target = (o = {}) => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
  const draw = (material, to) => { mesh.material = material; renderer.setRenderTarget(to); renderer.render(mesh, eye); };

  // SMAA: the shaders and tables of three.js with 8-bit targets of our own.
  function makeSMAA() {
    let loaded = 0; const table = (src, filter) => { const t = new THREE.Texture(), img = new Image(); t.minFilter = t.magFilter = filter; t.generateMipmaps = false; t.flipY = false; img.onload = () => { t.image = img; t.needsUpdate = true; loaded++; }; img.src = src; return t; };
    const area = table(SMAAPass.prototype._getAreaTexture(), THREE.LinearFilter), search = table(SMAAPass.prototype._getSearchTexture(), THREE.NearestFilter), edgeRT = target(), weightRT = target(), make = (s, uniforms) => new THREE.ShaderMaterial({ name: s.name, defines: { ...s.defines }, vertexShader: s.vertexShader, fragmentShader: s.fragmentShader, uniforms: { resolution: { value: new THREE.Vector2() }, ...uniforms }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });
    const edges = make(SMAAEdgesShader, { tDiffuse: { value: ldr.texture } }), weights = make(SMAAWeightsShader, { tDiffuse: { value: edgeRT.texture }, tArea: { value: area }, tSearch: { value: search } }), blend = make(SMAABlendShader, { tDiffuse: { value: weightRT.texture }, tColor: { value: ldr.texture } });
    return { get ready() { return loaded === 2; }, size() { edgeRT.setSize(W, H); weightRT.setSize(W, H); for (const m of [edges, weights, blend]) m.uniforms.resolution.value.set(1 / W, 1 / H); },
      draw() { const alpha = renderer.getClearAlpha(); renderer.getClearColor(clear); renderer.setClearColor(0, 0); renderer.setRenderTarget(edgeRT); renderer.clear(true, false, false); draw(edges, edgeRT); draw(weights, weightRT); draw(blend, null); renderer.setClearColor(clear, alpha); },
      dispose() { for (const x of [area, search, edgeRT, weightRT, edges, weights, blend]) x.dispose(); } };
  }
  const ldr = target();

  let conf, hdr, linear, occ = [], mips = [], M = {}, W = 1, H = 1, aa = floats ? 'taa' : 'smaa', smaa = null, past = [], seen = 0, only = null, forced = null; const shot = new THREE.Matrix4(), was = new THREE.Vector3(), here = new THREE.Vector3();
  const look = { exposure: 1, bloom: 1, ao: 1, vignette: 0.22, contrast: 0, saturation: 1, shadow: [0, 0, 0], light: [0, 0, 0] }, goal = structuredClone(look);
  Object.assign(look, structuredClone(GRADES.day)); Object.assign(goal, structuredClone(GRADES.day));

  function drop() { hdr?.depthTexture?.dispose(); hdr?.dispose(); linear?.dispose(); for (const t of [...occ, ...mips, ...past]) t.dispose(); for (const m of Object.values(M)) m.dispose(); smaa?.dispose(); occ = []; mips = []; past = []; M = {}; linear = smaa = null; }
  function build() {
    drop(); const c = LEVELS[quality] || LEVELS.medium; conf = { ...c, ao: floats && only !== 'bloom' ? c.ao : null, bloom: only !== 'ao' ? c.bloom : 0, samples: forced ?? c.samples };
    hdr = target({ type: THREE.HalfFloatType, depthBuffer: true, samples: conf.samples, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    hdr.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    if (conf.ao) {
      linear = target({ type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      occ = [0, 1].map(() => target({ type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
      const f = v => v.toFixed(3); M.linear = pass('linear', LINEAR); M.blur = pass('blur', BLUR);
      M.occlusion = pass('occlusion', OCCLUSION, { SLICES: conf.ao.slices, STEPS: conf.ao.steps, RADIUS: f(conf.ao.radius), THICKNESS: f(THICK), FADE0: f(AO_FADE[0]), FADE1: f(AO_FADE[1]) });
    }
    if (conf.bloom) { mips = Array.from({ length: conf.bloom }, () => target({ type: THREE.HalfFloatType })); M.bright = pass('bright', BRIGHT); M.down = pass('down', DOWN);
      M.up = pass('up', UP, {}, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }); }
    M.composite = pass('composite', COMPOSITE, { ...(conf.ao ? { AO: 1 } : {}), ...(conf.bloom ? { BLOOM: 1 } : {}), ...(aa === 'taa' ? {} : { DITHER: 1 }) });
    if (aa === 'taa') { past = [0, 1].map(() => target({ type: THREE.HalfFloatType })); M.resolve = pass('resolve', RESOLVE); M.present = pass('present', PRESENT); } else if (aa === 'smaa') smaa = makeSMAA();
    size();
  }
  function size() {
    seen = 0; hdr.setSize(W, H); ldr.setSize(W, H); smaa?.size(); for (const t of past) t.setSize(W, H);
    const hw = Math.ceil(W / 2), hh = Math.ceil(H / 2); linear?.setSize(hw, hh); for (const t of occ) t.setSize(hw, hh); U.size.value.set(hw, hh); U.half_.value.set(hw, hh);
    mips.forEach((t, i) => t.setSize(Math.max(1, Math.ceil(W / (2 << i))), Math.max(1, Math.ceil(H / (2 << i)))));
  }
  function ease(dt) {
    const k = 1 - Math.exp(-dt / 0.35);
    for (const n of ['exposure', 'bloom', 'ao', 'vignette', 'contrast', 'saturation']) { look[n] += (goal[n] - look[n]) * k; if (U[n]) U[n].value = look[n]; }
    for (const n of ['shadow', 'light']) { look[n].forEach((v, i) => { look[n][i] = v + (goal[n][i] - v) * k; }); U[n].value.set(...look[n]); }
  }

  const post = {
    /** Draw calls and triangles of the scene itself, without the passes of this file. */
    info: { calls: 0, triangles: 0 },
    render(dt = 0) {
      ease(dt); const auto = renderer.autoClear, P = camera.projectionMatrix.elements, keep = [P[8], P[9]], taa = aa === 'taa', j = HALTON[U.frame.value % 8];
      if (taa) { U.jitter.value.set(j[0] / W, j[1] / H); P[8] += 2 * j[0] / W; P[9] += 2 * j[1] / H; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); U.spin.value.set((U.frame.value * 5 % 8) / 8 / 16 + (U.frame.value % 2) / 2, (U.frame.value * 3 % 4) / 16); }
      renderer.setRenderTarget(hdr); renderer.autoClear = true; renderer.render(scene, camera); post.info.calls = renderer.info.render.calls; post.info.triangles = renderer.info.render.triangles;
      renderer.autoClear = false;
      const rev = renderer.capabilities.reversedDepthBuffer; U.unproject.value.set((rev ? 1 : 2) / P[14], (P[10] - (rev ? 0 : 1)) / P[14]);
      U.ray.value.set(2 / (W * P[0]), 2 / (H * P[5]), (P[8] - 1) / P[0], (P[9] - 1) / P[5]); U.pixels.value = P[5] * H / 4; U.sky.value = 1.02 / camera.far; U.frame.value = (U.frame.value + 1) % 65536;
      if (taa) { P[8] = keep[0]; P[9] = keep[1]; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }
      U.tColor.value = hdr.texture; U.tDepth.value = hdr.depthTexture;
      if (conf.ao) {
        draw(M.linear, linear); U.tLinear.value = linear.texture; draw(M.occlusion, occ[0]);
        U.tAO.value = occ[0].texture; U.step_.value.set(1, 0); draw(M.blur, occ[1]); U.tAO.value = occ[1].texture; U.step_.value.set(0, 1); draw(M.blur, occ[0]); U.tAO.value = occ[0].texture;
      }
      if (conf.bloom) {
        let from = hdr; for (let i = 0; i < mips.length; i++) { U.tMap.value = from.texture; U.texel.value.set(1 / from.width, 1 / from.height); draw(i ? M.down : M.bright, mips[i]); from = mips[i]; }
        for (let i = mips.length - 1; i > 0; i--) { U.tMap.value = mips[i].texture; U.texel.value.set(1 / mips[i].width, 1 / mips[i].height); U.scale.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height); draw(M.up, mips[i - 1]); }
        U.tBloom.value = mips[0].texture; U.bloom.value = look.bloom * 0.32 / mips.length;
      }
      U.texel.value.set(1 / W, 1 / H);
      if (taa) {
        here.setFromMatrixPosition(camera.matrixWorld); U.fresh.value = !seen || here.distanceTo(was) > 2.5 ? 1 : 0; was.copy(here); seen = 1;               // a jump to another place starts anew
        U.back.value.multiplyMatrices(shot, camera.matrixWorld); shot.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        draw(M.composite, ldr); U.tNow.value = ldr.texture; U.tPast.value = past[0].texture; draw(M.resolve, past[1]); past.reverse(); U.tNow.value = past[0].texture; draw(M.present, null);
      } else if (smaa?.ready) { draw(M.composite, ldr); smaa.draw(); } else draw(M.composite, null);
      renderer.autoClear = auto;
    },
    /** Builds the shaders of everything in the scene, also of what is out of sight, off the main thread where the browser can. Call it before the first
     *  frame and after a change of the lights; without it the next frame builds them one by one (5 s on an Intel UHD). Shaders depend on the target. */
    async compile() { const to = renderer.getRenderTarget(); renderer.setRenderTarget(hdr); const done = renderer.compileAsync(scene, camera); renderer.setRenderTarget(to); await Promise.race([done, new Promise(r => setTimeout(r, 12000))]); },
    /** Size in CSS pixels, like renderer.setSize; the renderer's pixel ratio is applied here. */
    setSize(w, h) { const r = renderer.getPixelRatio(); W = Math.max(1, Math.floor(w * r)); H = Math.max(1, Math.floor(h * r)); size(); },
    /** Any of { exposure, bloom, ao, vignette, grade, snap }. grade: a name of GRADES or an object like its entries. Changes glide unless snap. */
    setLook({ grade, snap, ...numbers } = {}) {
      for (const [k, v] of Object.entries(numbers)) if (k in goal && Number.isFinite(v)) goal[k] = v;
      const g = typeof grade === 'string' ? GRADES[grade] : grade; if (g) Object.assign(goal, structuredClone({ ...GRADES.neutral, ...g }));
      if (snap) ease(1e3);
    },
    setQuality(q) { if (q !== quality) { quality = q; build(); } },
    /** For tests: { aa: 'taa' | 'smaa' | 'none', only: 'ao' | 'bloom' | null, samples: 0 | 2 | 4 | null }. */
    debug(o) { if ('only' in o) only = o.only; if ('samples' in o) forced = o.samples; if ('aa' in o) aa = o.aa; build(); },
    dispose() { drop(); ldr.dispose(); tri.dispose(); },
  };
  const s = renderer.getSize(new THREE.Vector2()), r = renderer.getPixelRatio(); W = Math.max(1, Math.floor(s.x * r)); H = Math.max(1, Math.floor(s.y * r));
  build(); ease(1e3); return post;
}
