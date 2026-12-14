/* Tian Lab · "The Gate"
   A real-time artwork for the homepage: the lab mark stands as a lacquer monolith and
   light passes through the channel in its stem. Artistic rendering, not experimental data.
   No dependencies. WebGL2 only; every other device keeps the still image underneath. */
(() => {
  'use strict';
  const canvas = document.querySelector('canvas[data-gate]');
  if (!canvas) return;
  const host = canvas.closest('[data-gate-host]') || canvas.parentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const saver = navigator.connection && navigator.connection.saveData;
  if (saver) return;                    // the still image is the intended experience here
  let started = false;
  function start() {
  if (started) return; started = true;
  let calm = false;  // start() is called only when motion is enabled.

  let mark;
  try { mark = JSON.parse(canvas.dataset.mark); } catch (error) { return; }
  const query = new URLSearchParams(location.search);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: query.has('gate-keep') });
  if (!gl) return;

  /* ---------- signed distance field of the mark, built from the official path data ---------- */
  const REGION = 1.6;                    // half-size of the field in world units
  const [VW, VH] = mark.viewBox;
  const UNIT = 2 / VH;                   // the mark is two world units tall
  const wx = x => (x - VW / 2) * UNIT;
  const wy = y => -(y - VH / 2) * UNIT;

  function distance1d(f, n, d, v, z) {
    let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      let s;
      for (;;) {
        const p = v[k];
        s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
        if (s <= z[k] && k > 0) k--; else break;
      }
      k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      const p = v[k];
      d[q] = (q - p) * (q - p) + f[p];
    }
  }
  function distance2d(mask, n, target) {
    const out = new Float64Array(n * n);
    const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < n; y++) f[y] = mask[y * n + x] === target ? 0 : 1e20;
      distance1d(f, n, d, v, z);
      for (let y = 0; y < n; y++) out[y * n + x] = d[y];
    }
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) f[x] = out[y * n + x];
      distance1d(f, n, d, v, z);
      for (let x = 0; x < n; x++) out[y * n + x] = d[x];
    }
    return out;
  }
  function buildField(size, oversample) {
    const n = size * oversample;
    const c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true });
    const scale = (n / (2 * REGION)) * UNIT;
    g.translate(n / 2, n / 2); g.scale(scale, scale); g.translate(-VW / 2, -VH / 2);
    g.fillStyle = '#fff';
    for (const p of mark.paths) { g.save(); g.translate(p.tx, p.ty); g.fill(new Path2D(p.d)); g.restore(); }
    const rgba = g.getImageData(0, 0, n, n).data;
    const mask = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) mask[i] = rgba[i * 4 + 3] > 127 ? 1 : 0;
    const outside = distance2d(mask, n, 1), inside = distance2d(mask, n, 0);
    const texel = (2 * REGION) / n;
    const field = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let j = 0; j < oversample; j++) for (let i = 0; i < oversample; i++) {
        const k = (y * oversample + j) * n + x * oversample + i;
        sum += Math.sqrt(outside[k]) - Math.sqrt(inside[k]);
      }
      field[(size - 1 - y) * size + x] = (sum / (oversample * oversample)) * texel;
    }
    return field;
  }

  /* ---------- the path of the light, in the mark's own coordinates ---------- */
  const P = (x, y, z = 0) => [wx(x), wy(y), z];
  const FLOOR = wy(320);
  const main = [P(-1500, 100), P(40, 100), P(104, 93), P(134, 85.5), P(152, 86), P(160.5, 98), P(161, 124), P(161, 320), [wx(161), FLOOR, 9]];
  const tongue = [P(160, 90), P(165, 70), P(177, 57), P(191, 46.5), P(202.5, 38)];
  const stopped = [
    [[wx(-1500), wy(158), 0.07], [wx(85), wy(158), 0.07]],
    [[wx(-1500), wy(214), -0.09], [wx(85), wy(214), -0.09]],
    [[wx(-1500), wy(272), 0.02], [wx(85), wy(272), 0.02]],
  ];
  const segA = [], segB = [], segInfo = []; // info: start length, kind (0 through, 1 tongue, 2 stopped), seed
  let run = 0;
  const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (let i = 0; i < main.length - 1; i++) { segA.push(...main[i]); segB.push(...main[i + 1]); segInfo.push(run, 0, 0); run += length(main[i], main[i + 1]); }
  run = 0;
  for (let i = 0; i < tongue.length - 1; i++) { segA.push(...tongue[i]); segB.push(...tongue[i + 1]); segInfo.push(run, 1, 0.37); run += length(tongue[i], tongue[i + 1]); }
  stopped.forEach((s, i) => { segA.push(...s[0]); segB.push(...s[1]); segInfo.push(0, 2, 0.21 + i * 0.31); });
  const SEGMENTS = segA.length / 3;

  const vertex = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
  const fragment = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 outColor;
uniform vec2 uRes; uniform float uTime; uniform vec2 uLook; uniform float uDepth; uniform float uPulse;
uniform vec2 uShift; uniform float uFocal; uniform float uFloor; uniform sampler2D uField;
uniform vec3 uA[${SEGMENTS}]; uniform vec3 uB[${SEGMENTS}]; uniform vec3 uI[${SEGMENTS}];
const int N = ${SEGMENTS};
const float REGION = ${REGION.toFixed(3)};
const float HALF = 0.19;
const vec3 HOT = vec3(1.0, 0.27, 0.06);
const vec3 CORE = vec3(1.0, 0.90, 0.74);
const float WALL = -5.0;
const float RING = 2.12;
const int LAST = ${main.length - 2};

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float fade(float hi, float lo, float x){ return 1. - smoothstep(lo, hi, x); }   // 1 below lo, 0 above hi
float field(vec2 p){ vec2 q = clamp(p, -REGION, REGION); return texture(uField, q / (2. * REGION) + .5).r + length(p - q); }
float mark(vec3 p){ vec2 w = vec2(field(p.xy), abs(p.z) - HALF); return min(max(w.x, w.y), 0.) + length(max(w, 0.)); }
vec3 normalAt(vec3 p){ vec2 e = vec2(.005, 0.);
  return normalize(vec3(mark(p + e.xyy) - mark(p - e.xyy), mark(p + e.yxy) - mark(p - e.yxy), mark(p + e.yyx) - mark(p - e.yyx))); }
// the monolith: sphere tracing inside its bounding box only
float hitMark(vec3 ro, vec3 rd, int steps){
  vec3 lo = vec3(-1.01, uFloor - .01, -HALF - .01), hi = vec3(1.01, .98, HALF + .01);
  vec3 inv = 1. / (rd + vec3(1e-6)); vec3 a = (lo - ro) * inv, b = (hi - ro) * inv;
  vec3 near = min(a, b), far = max(a, b);
  float t = max(max(near.x, near.y), max(near.z, 0.)), end = min(min(far.x, far.y), far.z);
  if (t >= end) return -1.;
  for (int i = 0; i < 80; i++){ if (i >= steps) break; float d = mark(ro + rd * t); if (d < .0016) return t; t += d; if (t > end) return -1.; }
  return t;
}
float hitFloor(vec3 ro, vec3 rd){ if (rd.y > -1e-4) return -1.; float t = (uFloor - ro.y) / rd.y; return (ro.z + rd.z * t) > WALL ? t : -1.; }

// brightness of the light at a place along its path: slow comets, never a uniform tube
float comet(float u, float tail){ return exp(-u * tail) + exp(-(1. - u) * 90.); }
float flow(float along, vec3 info){
  float t = uTime;
  float sent = 4.6 + (t - uPulse) * 5.2;                 // where a pulse sent by the visitor is now, along the path
  if (info.y < .5) return .20 + 1.5 * comet(fract(t * .11 - along * .21), 8.) + .7 * comet(fract(t * .07 - along * .13 + .5), 13.) + 2.6 * exp(-(along - sent) * (along - sent) / .05) + .5 * step(along, sent) * exp(-(sent - along) * 1.1);
  if (info.y < 1.5) return .10 + .22 * (.5 + .5 * sin(t * 1.3 - along * 9.)) + .9 * comet(fract(t * .11 - 2.52 * .21 - along * .25), 8.) + 1.8 * exp(-(sent - 9.75 - along) * (sent - 9.75 - along) / .08);
  return 1.0 * comet(fract(t * (.05 + .03 * info.z) - along * .08 + info.z), 15.);
}
// closest approach of a ray to a segment: distance, distance along ray, place on segment
vec3 approach(vec3 ro, vec3 rd, vec3 a, vec3 b){
  vec3 v = b - a, w = ro - a; float B = dot(rd, v), C = dot(v, v), D = dot(rd, w), E = dot(v, w);
  float den = C - B * B; float s = den < 1e-5 ? 0. : clamp((E - B * D) / den, 0., 1.);
  float t = max(B * s - D, 0.); s = clamp((E + B * t) / C, 0., 1.); t = max(B * s - D, 0.);
  return vec3(length(ro + rd * t - a - v * s), t, s);
}
vec3 beams(vec3 ro, vec3 rd, float limit, float bloom, float soft){
  vec3 sum = vec3(0.);
  for (int i = 0; i < N; i++){
    vec3 r = approach(ro, rd, uA[i], uB[i]); float len = length(uB[i] - uA[i]);
    float power = flow(uI[i].x + r.z * len, uI[i]);
    if (uI[i].y > 1.5){ float gap = (1. - r.z) * len; power *= smoothstep(0., .3, gap) * fade(1.05, .4, gap); }   // stopped at the wall
    if (i == 0) power *= fade(10.2, 4.5, (1. - r.z) * len);                  // arrives out of the dark
    if (i == LAST) power *= fade(8.2, 2.5, r.z * len);                       // leaves toward the viewer
    float seen = fade(limit + .015, limit - .015, r.y);
    float d = r.x; float thin = .0042 * (1. + .2 * r.y);
    float core = exp(-d * d / (thin * thin));
    float halo = .00035 / (d * d + .00035) + .0007 / (d * d + .02);
    float glow = i == LAST ? .22 * fade(8.2, 2.5, r.z * len) : power;   // no comet rings around the line that runs at the viewer
    sum += seen * (power * CORE * core * 1.7 + glow * HOT * halo * .5 * soft) + glow * HOT * bloom * .00022 / (d * d + .03);
  }
  return sum;
}
// light arriving at a surface from the path
vec3 lit(vec3 p, vec3 n, vec3 rd, vec3 tint, float gloss, float reach){
  vec3 sum = vec3(0.);
  for (int i = 0; i < N; i++){
    vec3 v = uB[i] - uA[i]; float len2 = dot(v, v); float s = clamp(dot(p - uA[i], v) / len2, 0., 1.);
    float power = flow(uI[i].x + s * sqrt(len2), uI[i]);
    if (uI[i].y > 1.5) power *= .5 * fade(1.05, .4, (1. - s) * sqrt(len2));
    vec3 l = uA[i] + v * s - p; float d2 = dot(l, l); l *= inversesqrt(d2 + 1e-6);
    float fall = 1. / (1. + reach * d2);
    float spec = pow(max(dot(reflect(rd, n), l), 0.), gloss);
    sum += power * fall * (tint * max(dot(n, l), 0.) + vec3(1., .8, .6) * spec * (gloss > 2. ? .5 : 0.));
  }
  return sum * vec3(1., .44, .17);
}
// the room: a far wall carrying one thin ring, and a soft studio panel behind the viewer
vec3 room(vec3 ro, vec3 rd){
  vec3 c = vec3(.0006, .0005, .00045);
  if (rd.z < -.02){
    float t = (WALL - ro.z) / rd.z; vec2 q = (ro + rd * t).xy - vec2(.0, .10); float r = length(q);
    float e = abs(r - RING);
    float line = exp(-e * e / .00005) + .0008 / (e * e + .0008) * .10;
    float turn = atan(q.y, q.x) / 6.2831853 + .5;       // a dial: fine marks every 2 degrees, longer every 10
    float fine = fade(.16, .06, abs(fract(turn * 180.) - .5));
    float tenth = fade(.035, .012, abs(fract(turn * 36.) - .5));
    float rim = r - RING;
    line += fine * smoothstep(.05, .055, rim) * fade(.105, .10, rim) * .5;
    line += tenth * smoothstep(.05, .055, rim) * fade(.185, .18, rim) * .9;
    float side = .10 + .90 * fade(1.4, -2.7, q.x * .9 + q.y * .3);
    c += vec3(1., .80, .52) * line * side;
    c += HOT * .012 * fade(RING, .0, r) * fade(1.2, -2.6, q.x);
    c += vec3(.010, .0035, .001) * exp(-r * r * .12);
  } else {
    vec2 q = rd.xy / max(rd.z, .05) - vec2(-.30, .30);
    c += vec3(.95, .90, .82) * .13 * fade(.85, .0, length(q * vec2(.9, 1.5)));
  }
  return c;
}
vec3 shadeMark(vec3 p, vec3 n, vec3 rd){
  float face = smoothstep(.5, .85, abs(n.z));           // lacquer faces, gilded edges
  float bevel = fade(.020, .009, -field(p.xy));   // a brass line where face meets edge
  vec3 r = reflect(rd, n); float fres = pow(1. - max(dot(-rd, n), 0.), 5.);
  vec3 seen = room(p, r);
  vec3 lacquer = seen * (.05 + .95 * fres) * (.55 + .45 * smoothstep(-1., .9, p.y)) + lit(p, n, rd, vec3(.010), 0., 120.) * .5;
  vec3 gilt = vec3(.80, .56, .26) * (seen * 1.2 + .0015) + lit(p, n, rd, vec3(.80, .50, .20), 22., 170.) * .55;
  vec3 brass = vec3(.86, .64, .34) * (seen * 2.2 + .004) + lit(p, n, rd, vec3(.5, .32, .14), 0., 60.) * .35;
  return mix(gilt, mix(lacquer, brass, bevel), face);
}
void main(){
  vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y - uShift;
  vec3 ta = vec3(.0, -.02 + uDepth * .05, 0.);
  vec3 ro = vec3(uLook.x * 1.15, -.56 + uLook.y * .30, 6.6 - uDepth * 1.6);
  vec3 ww = normalize(ta - ro), uu = normalize(cross(ww, vec3(0., 1., 0.))), vv = cross(uu, ww);
  vec3 rd = normalize(uv.x * uu + uv.y * vv + uFocal * ww);
  float tm = hitMark(ro, rd, 72), tf = hitFloor(ro, rd);
  float t = 1e3; vec3 col;
  if (tm > 0. && (tf < 0. || tm < tf)){ t = tm; vec3 p = ro + rd * t; col = shadeMark(p, normalAt(p), rd); }
  else if (tf > 0.){                                      // the floor: a black mirror
    t = tf; vec3 p = ro + rd * t; vec3 n = vec3(0., 1., 0.);
    vec3 r = reflect(rd, n); vec3 o = p + n * .002;
    float tr = hitMark(o, r, 48);
    vec3 mirror = tr > 0. ? shadeMark(o + r * tr, normalAt(o + r * tr), r) : room(o, r);
    mirror += beams(o, r, tr > 0. ? tr : 1e3, 0., .12);
    float fres = .04 + .96 * pow(1. - max(dot(-rd, n), 0.), 3.);
    vec2 foot = p.xz - uB[LAST - 1].xz;                   // a pool of light where the path meets the floor
    col = mirror * fres * .5 * exp(-.035 * t) + HOT * flow(uI[LAST].x, uI[LAST]) * (.05 * exp(-dot(foot, foot) / .02) + .012 * exp(-dot(foot, foot) / .35));
  } else col = room(ro, rd);
  col += beams(ro, rd, t, 1., 1.);
  col *= 1. + uDepth * .4;
  col = 1. - exp(-col * 1.7);                            // filmic shoulder
  col = pow(col, vec3(.4545));
  vec2 s = gl_FragCoord.xy / uRes;
  col *= mix(.55, 1., fade(1.2, .3, length((s - .5) * vec2(1.2, 1.))));
  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .022;
  outColor = vec4(max(col, 0.), 1.);
}`;

  function compile(type, source) {
    const shader = gl.createShader(type); gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(shader)); return null; }
    return shader;
  }
  const vs = compile(gl.VERTEX_SHADER, vertex), fs = compile(gl.FRAGMENT_SHADER, fragment);
  if (!vs || !fs) return;
  const program = gl.createProgram(); gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(program)); return; }
  gl.useProgram(program);
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const U = name => gl.getUniformLocation(program, name);
  const uRes = U('uRes'), uTime = U('uTime'), uLook = U('uLook'), uDepth = U('uDepth'), uShift = U('uShift'), uFocal = U('uFocal'), uPulse = U('uPulse');

  const texture = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
  const SIZE = 512;
  try {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, SIZE, SIZE, 0, gl.RED, gl.FLOAT, buildField(SIZE, 2));
  } catch (error) { return; }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (gl.getError() !== gl.NO_ERROR) return;
  gl.uniform1i(U('uField'), 0); gl.uniform1f(U('uFloor'), FLOOR);
  gl.uniform3fv(U('uA'), new Float32Array(segA)); gl.uniform3fv(U('uB'), new Float32Array(segB)); gl.uniform3fv(U('uI'), new Float32Array(segInfo));

  /* ---------- framing, input, pacing ---------- */
  let quality = Math.min(window.devicePixelRatio || 1, 1.5), width = 0, height = 0;
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  let depth = 0, visible = true, running = false, last = 0, shown = false, stirred = performance.now(), pulse = -100;
  const samples = [];
  const fixedTime = query.get('gate-time');
  let box = { w: 1, h: 1 }, wide = true;
  function measure() {
    box = { w: canvas.clientWidth || 1, h: canvas.clientHeight || 1 };
    // wide screens: the monolith stands right of the text; narrow screens: it stands above it (set in CSS)
    wide = getComputedStyle(host).getPropertyValue('--gate-layout').trim() !== 'tall';
  }
  function frame() {
    const w = Math.max(1, Math.round(box.w * quality)), h = Math.max(1, Math.round(box.h * quality));
    if (w !== width || h !== height) { width = canvas.width = w; height = canvas.height = h; gl.viewport(0, 0, w, h); }
    const aspect = width / height;
    let focal, shiftX, shiftY;
    if (wide) {
      // The left 56% of the stage belongs to the text. As the stage narrows the monolith shrinks and moves right;
      // the vertical shift keeps the incoming beam at the same height (39.1%), where the page hangs its headline.
      focal = Math.max(1.2, Math.min(1.78, (.44 * aspect - .03) / .3343));
      const ring = .1828 * focal, half = focal / 6.6;
      const centre = Math.min(Math.max(.735 * aspect, .56 * aspect + ring), aspect - .03 - half);
      shiftX = centre - aspect / 2; shiftY = (1.78 - focal) * .0617;
    } else { focal = Math.min(1.9, Math.max(1.0, 2.3 * aspect)); shiftX = 0; shiftY = -.055; }
    gl.uniform2f(uRes, width, height); gl.uniform2f(uShift, shiftX, shiftY); gl.uniform1f(uFocal, focal);
  }
  function draw(now) {
    running = false;
    if (!visible || document.hidden || calm) return;
    // full rate while the visitor moves or scrolls; about 30 frames a second when the scene is only drifting
    const drifting = now - stirred > 1600;
    if (drifting && last && now - last < 30) { schedule(); return; }
    frame();
    look.x += (look.tx - look.x) * (drifting ? .09 : .045); look.y += (look.ty - look.y) * (drifting ? .09 : .045);
    gl.uniform1f(uTime, fixedTime !== null ? Number(fixedTime) : now / 1000);
    gl.uniform2f(uLook, look.x, look.y); gl.uniform1f(uDepth, depth); gl.uniform1f(uPulse, pulse);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!shown) { shown = true; host.classList.add('gate-live'); }
    if (last && !drifting) {                             // step the resolution down on slow devices
      samples.push(now - last);
      if (samples.length === 40) {
        samples.sort((x, y) => x - y);
        if (samples[20] > 34 && samples[20] < 120 && quality > .6) quality = Math.max(.6, quality * .8);
        samples.length = 0;
      }
    }
    last = now; schedule();
  }
  function schedule() { if (!running) { running = true; requestAnimationFrame(draw); } }
  new IntersectionObserver(entries => { visible = entries[0].isIntersecting; last = 0; if (visible) schedule(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => { last = 0; schedule(); });
  window.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    look.tx = (event.clientX / window.innerWidth - .5) * 2; look.ty = (event.clientY / window.innerHeight - .5) * -2; stirred = performance.now();
  }, { passive: true });
  const onScroll = () => { depth = Math.min(1, Math.max(0, window.scrollY / Math.max(1, host.offsetHeight))); stirred = performance.now(); };
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  // a completed click or tap on the artwork (not on a link) sends one pulse of light through the gate
  host.addEventListener('click', event => {
    if (calm || event.target.closest('a, button')) return;
    pulse = performance.now() / 1000; stirred = performance.now();
  });
  // reduced motion switched on while the page is open: hand the stage back to the still image; off again: resume
  reduced.addEventListener('change', event => {
    calm = event.matches;
    if (calm) { shown = false; pulse = -100; host.classList.remove('gate-live'); } else { last = 0; schedule(); }
  });
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); visible = false; host.classList.remove('gate-live'); });
  if ('ResizeObserver' in window) new ResizeObserver(() => { measure(); schedule(); }).observe(canvas);
  else window.addEventListener('resize', measure);
  measure(); schedule();
  }
  // With reduced motion the still image stands in; if the visitor lifts that preference later, the artwork starts then.
  if (reduced.matches) reduced.addEventListener('change', () => { if (!reduced.matches) start(); });
  else start();
})();
