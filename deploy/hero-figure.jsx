// hero-figure.jsx — animated "electric athlete" for the landing-page hero.
// A smooth, muscular figure rendered with a ray-marched signed-distance body
// (raw WebGL, no libraries): dark body, bright electric rim, crackling
// filaments over and around him, rising energy, neon streaks and a
// reflective floor. He turns, spins and looks around; his head follows the
// visitor's cursor while it moves over the hero.
(function (global) {
  const TAU = Math.PI * 2;

  const VS = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FS = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uYaw;      // whole-body turn
uniform float uTorso;    // upper-body twist
uniform vec2 uHead;      // head yaw, pitch (+ = look down)
uniform float uBreath;
uniform float uSway;
uniform float uFov;      // tan(half vertical fov)

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float sdEll(vec3 p, vec3 r){ float k0 = length(p / r); float k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / k1; }
float sdRC(vec3 p, vec3 a, vec3 b, float r1, float r2){
  vec3 ba = b - a; float l2 = dot(ba, ba); float rr = r1 - r2; float a2 = l2 - rr * rr; float il2 = 1.0 / l2;
  vec3 pa = p - a; float y = dot(pa, ba); float z = y - l2;
  vec3 xv = pa * l2 - ba * y; float x2 = dot(xv, xv);
  float y2 = y * y * l2; float z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

vec3 hash3(vec3 p){
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
float hash1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gnoise(vec3 p){
  vec3 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dot(hash3(i), f), dot(hash3(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
                 mix(dot(hash3(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(hash3(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
             mix(mix(dot(hash3(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(hash3(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
                 mix(dot(hash3(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(hash3(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z);
}
// distance-to-edge of a 3D Voronoi pattern -> polygon "mesh" lines on the body
float vedge(vec3 p){
  vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 r = g + (hash3(i + g) * 0.5 + 0.5) - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return sqrt(d2) - sqrt(d1);
}

// world -> body (root) space
vec3 toRoot(vec3 p){ p.xz = rot(uYaw) * p.xz; return p; }

// The body, in root space. Mirrored parts use |x|.
// Bodybuilder proportions: wide delts + lats, narrow waist/hips, thick limbs.
float body(vec3 p){
  vec3 m = vec3(abs(p.x), p.y, p.z);
  // ── legs: slim at the hip, big sweep lower on the thigh ──
  float d = sdRC(m, vec3(0.082, 0.92, 0.0), vec3(0.104, 0.50, 0.02), 0.084, 0.056);
  d = smin(d, sdEll(m - vec3(0.13, 0.69, 0.025), vec3(0.076, 0.18, 0.086)), 0.025);  // outer quad sweep
  d = smin(d, sdEll(m - vec3(0.098, 0.735, 0.064), vec3(0.064, 0.165, 0.062)), 0.02);   // rectus femoris
  d = smin(d, sdEll(m - vec3(0.07, 0.575, 0.052), vec3(0.056, 0.078, 0.056)), 0.02);    // teardrop
  d = smin(d, sdEll(m - vec3(0.095, 0.71, -0.045), vec3(0.066, 0.17, 0.066)), 0.03);   // hamstrings
  float lo = sdRC(m, vec3(0.104, 0.49, 0.02), vec3(0.112, 0.075, -0.008), 0.05, 0.03);
  lo = smin(lo, sdEll(m - vec3(0.124, 0.37, -0.035), vec3(0.058, 0.095, 0.062)), 0.02); // calf (outer)
  lo = smin(lo, sdEll(m - vec3(0.094, 0.35, -0.03), vec3(0.05, 0.085, 0.058)), 0.02);  // calf (inner)
  lo = smin(lo, sdEll(m - vec3(0.116, 0.034, 0.045), vec3(0.046, 0.034, 0.112)), 0.03); // feet
  d = smin(d, lo, 0.022);

  // ── upper body twists around the waist ──
  vec3 q = p - vec3(0.0, 0.98, 0.0); q.xz = rot(uTorso) * q.xz; q += vec3(0.0, 0.98, 0.0);
  vec3 qm = vec3(abs(q.x), q.y, q.z);
  float t = sdEll(q - vec3(0.0, 1.335, -0.005), vec3(0.19, 0.19, 0.125 + uBreath * 0.004)); // rib cage
  t = smin(t, sdEll(qm - vec3(0.102, 1.378, 0.086), vec3(0.116, 0.082, 0.062 + uBreath * 0.003)), 0.014); // pecs
  t = smin(t, sdRC(qm, vec3(0.205, 1.385, -0.03), vec3(0.105, 1.10, -0.005), 0.08, 0.04), 0.03); // lat wings (V-taper)
  t = smin(t, sdRC(q, vec3(0.0, 0.99, 0.0), vec3(0.0, 1.17, 0.012), 0.112, 0.128), 0.05); // narrow waist
  t = smin(t, sdEll(qm - vec3(0.04, 1.235, 0.104), vec3(0.037, 0.033, 0.032)), 0.008);  // abs (4 rows)
  t = smin(t, sdEll(qm - vec3(0.041, 1.162, 0.11), vec3(0.038, 0.033, 0.032)), 0.008);
  t = smin(t, sdEll(qm - vec3(0.041, 1.09, 0.11), vec3(0.038, 0.033, 0.03)), 0.008);
  t = smin(t, sdEll(qm - vec3(0.036, 1.02, 0.1), vec3(0.034, 0.036, 0.026)), 0.01);
  t = smin(t, sdEll(qm - vec3(0.108, 1.09, 0.035), vec3(0.042, 0.075, 0.062)), 0.02);  // obliques
  t = smin(t, sdEll(qm - vec3(0.128, 1.235, 0.07), vec3(0.03, 0.06, 0.04)), 0.012);    // serratus
  t = smin(t, sdEll(q - vec3(0.0, 0.955, -0.005), vec3(0.122, 0.088, 0.094)), 0.04);   // pelvis (narrow)
  t = smin(t, sdEll(qm - vec3(0.063, 0.925, -0.055), vec3(0.072, 0.082, 0.064)), 0.03); // glutes
  t = smin(t, sdRC(qm, vec3(0.02, 1.59, -0.025), vec3(0.205, 1.465, -0.02), 0.06, 0.052), 0.035); // traps slope
  t = smin(t, sdRC(q, vec3(0.0, 1.46, -0.012), vec3(0.0, 1.625, 0.0), 0.088, 0.07), 0.03); // thick neck
  // ── arms: flared out by the lats ──
  vec3 a = qm - vec3(0.262, 1.425, 0.0); a.xy = rot(-uSway) * a.xy;
  float ar = sdEll(a - vec3(0.0, -0.01, 0.0), vec3(0.112, 0.112, 0.108));               // capped delts
  ar = smin(ar, sdRC(a, vec3(0.01, -0.03, 0.0), vec3(0.068, -0.29, 0.02), 0.07, 0.05), 0.025);
  ar = smin(ar, sdEll(a - vec3(0.042, -0.162, 0.048), vec3(0.074, 0.108, 0.074)), 0.018); // biceps
  ar = smin(ar, sdEll(a - vec3(0.032, -0.15, -0.042), vec3(0.074, 0.13, 0.07)), 0.018);   // triceps
  ar = smin(ar, sdRC(a, vec3(0.068, -0.29, 0.02), vec3(0.112, -0.55, 0.062), 0.054, 0.034), 0.025); // forearm
  ar = smin(ar, sdEll(a - vec3(0.08, -0.365, 0.034), vec3(0.062, 0.09, 0.062)), 0.02);
  ar = smin(ar, sdEll(a - vec3(0.12, -0.612, 0.066), vec3(0.04, 0.062, 0.05)), 0.022);  // fists
  t = smin(t, ar, 0.022);
  d = smin(d, t, 0.035);

  // ── head: square jaw, strong brow ──
  vec3 h = q - vec3(0.0, 1.59, 0.0);
  h.xz = rot(-uHead.x) * h.xz; h.yz = rot(uHead.y) * h.yz;
  vec3 hm = vec3(abs(h.x), h.y, h.z);
  float hd = sdEll(h - vec3(0.0, 0.118, 0.0), vec3(0.09, 0.11, 0.102));               // skull
  hd = smin(hd, sdEll(h - vec3(0.0, 0.045, 0.03), vec3(0.08, 0.058, 0.078)), 0.045);    // square jaw
  hd = smin(hd, sdEll(h - vec3(0.0, 0.142, 0.07), vec3(0.07, 0.022, 0.035)), 0.03);     // brow ridge
  hd = smin(hd, sdEll(h - vec3(0.0, 0.098, 0.092), vec3(0.012, 0.026, 0.016)), 0.025);  // nose (subtle)
  d = smin(d, hd, 0.028);
  return d;
}

vec3 calcNormal(vec3 p){
  const vec2 e = vec2(0.0018, -0.0018);
  return normalize(e.xyy * body(p + e.xyy) + e.yyx * body(p + e.yyx) + e.yxy * body(p + e.yxy) + e.xxx * body(p + e.xxx));
}

// march in root space; returns hit distance (or -1) and the closest approach
vec2 march(vec3 ro, vec3 rd, float tmin, float tmax, out float minD){
  float t = tmin; minD = 10.0;
  for (int i = 0; i < 96; i++) {
    if (t > tmax) break;
    float d = body(ro + rd * t);
    minD = min(minD, d);
    if (d < 0.0012) return vec2(t, 1.0);
    t += max(d * 0.85, 0.004);
  }
  return vec2(t, -1.0);
}

// ray vs vertical cylinder around the figure (rotation-invariant bound)
vec2 cyl(vec3 ro, vec3 rd, float r, float y0, float y1){
  float a = dot(rd.xz, rd.xz), b = dot(ro.xz, rd.xz), c = dot(ro.xz, ro.xz) - r * r;
  float h = b * b - a * c; if (h < 0.0) return vec2(-1.0);
  h = sqrt(h); vec2 t = vec2(-b - h, -b + h) / a;
  float ty0 = (y0 - ro.y) / rd.y, ty1 = (y1 - ro.y) / rd.y;
  float tn = max(t.x, min(ty0, ty1)), tf = min(t.y, max(ty0, ty1));
  if (tf < max(tn, 0.0)) return vec2(-1.0);
  return vec2(max(tn, 0.0), tf);
}

vec3 CYAN = vec3(0.25, 0.75, 1.0);
vec3 BLUE = vec3(0.12, 0.38, 1.0);
vec3 PINK = vec3(1.0, 0.18, 0.62);

vec3 shadeBody(vec3 pw, vec3 rd, vec3 rp, vec3 n){
  float ndv = clamp(dot(n, -rd), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.2);
  vec3 col = vec3(0.01, 0.022, 0.07);
  col += vec3(0.05, 0.13, 0.36) * max(dot(n, normalize(vec3(0.3, 0.9, 0.5))), 0.0) * 0.75;   // soft top light
  col += vec3(0.02, 0.06, 0.2) * max(dot(n, normalize(vec3(-0.6, 0.2, 0.4))), 0.0) * 0.5;
  // polygon mesh
  float net = smoothstep(0.045, 0.0, vedge(rp * 15.0));
  col += CYAN * net * 0.32;
  // electric filaments crawling over the skin
  float v1 = abs(gnoise(rp * 8.0 + vec3(0.0, uTime * 0.35, uTime * 0.1)));
  float v2 = abs(gnoise(rp * 17.0 + vec3(5.0, -uTime * 0.6, 2.0)));
  float flick = 0.6 + 0.4 * sin(uTime * 7.0 + rp.y * 23.0) * sin(uTime * 3.1 + rp.x * 17.0);
  float veins = smoothstep(0.022, 0.0, v1) * 1.1 + smoothstep(0.016, 0.0, v2) * 0.7;
  col += vec3(0.55, 0.88, 1.0) * veins * flick * (0.45 + fres * 1.3);
  // electric rim
  col += mix(CYAN, vec3(0.92, 0.98, 1.0), fres * fres) * fres * 2.8;
  // magenta hot spots at the joints (elbows, knees, shoulders, wrists)
  vec3 m = vec3(abs(rp.x), rp.y, rp.z);
  float hot = 0.0;
  hot += exp(-dot(m - vec3(0.33, 1.135, 0.05), m - vec3(0.33, 1.135, 0.05)) * 1100.0);
  hot += exp(-dot(m - vec3(0.106, 0.50, 0.075), m - vec3(0.106, 0.50, 0.075)) * 2200.0) * 0.8;
  hot += exp(-dot(m - vec3(0.24, 1.40, 0.095), m - vec3(0.24, 1.40, 0.095)) * 1400.0) * 0.8;
  hot += exp(-dot(m - vec3(0.37, 0.875, 0.075), m - vec3(0.37, 0.875, 0.075)) * 1600.0) * 0.7;
  
  col += PINK * hot * (0.9 + 0.3 * sin(uTime * 5.0 + rp.y * 9.0)) * 1.4;
  return col;
}

vec3 background(vec2 sp, float aspect){
  // deep navy with a soft central glow
  float r = length(sp * vec2(0.8, 1.0) - vec2(0.0, 0.05));
  vec3 col = mix(vec3(0.015, 0.04, 0.13), vec3(0.003, 0.006, 0.02), smoothstep(0.0, 1.25, r));
  // vertical neon streaks with bright tips
  float cols = 46.0;
  float x = sp.x / aspect * 0.5 + 0.5;
  float y = sp.y * 0.5 + 0.5;
  for (int k = 0; k < 2; k++) {
    float off = float(k) * 0.5;
    float c = floor(x * cols + off);
    float h = hash1(c + float(k) * 91.0);
    if (h > 0.5) {
      float xc = (c - off + 0.5 + (hash1(c * 3.1 + 7.0) - 0.5) * 0.6) / cols;
      float w = abs(x - xc) * uRes.x;
      float line = smoothstep(1.6, 0.0, w);
      float len = 0.12 + hash1(c * 7.7 + 1.0) * 0.5;
      float y0 = fract(hash1(c * 5.3 + 3.0) - uTime * (0.01 + hash1(c + 9.0) * 0.025)) * 1.4 - 0.25;
      float seg = smoothstep(y0, y0 + len * 0.6, y) * (1.0 - step(y0 + len, y));
      vec3 sc = hash1(c * 11.0 + 2.0) < 0.36 ? PINK : (hash1(c * 13.0) < 0.5 ? CYAN : BLUE);
      float tw = 0.6 + 0.4 * sin(uTime * (1.0 + h * 3.0) + c);
      col += sc * line * seg * 0.75 * tw;
      vec2 tip = vec2((x - xc) * uRes.x, (y - (y0 + len)) * uRes.y);
      col += sc * exp(-dot(tip, tip) * 0.18) * 1.2 * tw;
    }
  }
  // sparkles / bokeh
  vec2 g = sp * 26.0; vec2 cell = floor(g);
  float hp = hash2(cell);
  if (hp > 0.9) {
    vec2 o = vec2(hash2(cell + 3.1), hash2(cell + 7.7)) - 0.5;
    float dd = length(fract(g) - 0.5 - o * 0.6);
    float s = 0.03 + 0.06 * hash2(cell + 1.3);
    vec3 pc = hp > 0.975 ? PINK : (hp > 0.95 ? vec3(0.6, 0.45, 1.0) : CYAN);
    col += pc * smoothstep(s, 0.0, dd) * (0.5 + 0.5 * sin(uTime * 2.0 + hp * 60.0)) * 1.2;
  }
  return col;
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  float aspect = uRes.x / uRes.y;
  vec2 sp = (frag / uRes) * 2.0 - 1.0; sp.x *= aspect;

  // camera
  vec3 ro = vec3(0.0, 1.0, 4.6);
  vec3 ta = vec3(0.0, 0.94, 0.0);
  vec3 fw = normalize(ta - ro), rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0))), up = cross(rt, fw);
  vec3 rd = normalize(fw + (sp.x * rt + sp.y * up) * uFov);

  vec3 col = background(sp, aspect);

  // march the figure (body space)
  vec3 rro = toRoot(ro), rrd = toRoot(rd);
  float minD = 10.0;
  vec2 bnd = cyl(rro, rrd, 0.8, -0.3, 2.35);
  bool hit = false; vec3 pw = vec3(0.0);
  if (bnd.x >= 0.0) {
    float md;
    vec2 res = march(rro, rrd, bnd.x, bnd.y, md);
    minD = md;
    if (res.y > 0.0) {
      hit = true;
      vec3 rp = rro + rrd * res.x;
      vec3 n = calcNormal(rp);
      col = shadeBody(rp, rrd, rp, n);
    }
  }

  // aura + crackling lightning + rising energy around the silhouette
  if (!hit) {
    float fadeOut = 1.0 - smoothstep(0.1, 0.32, minD);           // reaches 0 well inside the bound
    float near = exp(-minD * 30.0), mid = exp(-minD * 11.0) * fadeOut, far = exp(-minD * 5.0) * fadeOut;
    col += CYAN * (near * 0.85 + mid * 0.3) + BLUE * far * 0.14;
    // thin, jagged bolts hugging the body (domain-warped ridged noise)
    vec3 q = vec3(sp * vec2(6.0, 3.2), uTime * 2.2);
    q += vec3(gnoise(q * 1.7 + 4.0), gnoise(q * 1.7 + 9.0), 0.0) * 0.6;
    float l1 = abs(gnoise(q + vec3(0.0, -uTime * 0.9, 0.0)));
    float l2 = abs(gnoise(q * 2.3 + vec3(3.0, -uTime * 1.6, 9.0)));
    float hug = exp(-minD * 16.0) * fadeOut;
    float bolts = smoothstep(0.016, 0.0, l1) * hug * 3.0 + smoothstep(0.013, 0.0, l2) * near * 2.2;
    col += vec3(0.65, 0.92, 1.0) * bolts;
    // energy streaming up off the head and shoulders
    float rise = gnoise(vec3(sp.x * 34.0, sp.y * 2.2 - uTime * 1.4, uTime * 0.3)) * 0.5 + 0.5;
    float upper = smoothstep(0.15, 0.7, sp.y);
    col += vec3(0.5, 0.85, 1.0) * smoothstep(0.66, 0.95, rise) * exp(-minD * 6.0) * fadeOut * upper * 1.8;
  }

  // reflective floor
  if (rd.y < 0.0) {
    float tf = -ro.y / rd.y;
    vec3 fp = ro + rd * tf;
    float fr = length(fp.xz * vec2(1.0, 1.6));
    float pool = exp(-fr * 2.6);
    float fade = exp(-tf * 0.08) * smoothstep(3.5, 0.0, fr);
    col += CYAN * pool * 0.55 + BLUE * exp(-fr * 0.9) * 0.08;
    // blurred reflection of the figure
    vec3 rrd2 = toRoot(reflect(rd, vec3(0.0, 1.0, 0.0)));
    vec3 rro2 = toRoot(fp);
    vec2 b2 = cyl(rro2, rrd2, 0.8, 0.0, 2.35);
    if (b2.x >= 0.0 && fr < 1.4) {
      float md2; vec2 r2 = march(rro2, rrd2, b2.x, b2.y, md2);
      float refl = (r2.y > 0.0 ? 0.32 : exp(-md2 * 22.0) * (1.0 - smoothstep(0.1, 0.32, md2)) * 0.3) * smoothstep(1.4, 0.7, fr);
      col = mix(col, col + CYAN * refl, fade);
    }
  }

  col = 1.0 - exp(-col * 1.15);          // soft tone-map
  col = pow(col, vec3(0.92));
  gl_FragColor = vec4(col, 1.0);
}`;

  // ── Choreography ────────────────────────────────────────────────────────────
  const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(Math.max(t, 0), 1));
  const track = (keys, period) => (time) => {
    const t = ((time % period) + period) % period;
    for (let i = 0; i < keys.length - 1; i++) {
      const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
      if (t >= t0 && t <= t1) return v0 + (v1 - v0) * ease((t - t0) / (t1 - t0 || 1));
    }
    return keys[keys.length - 1][1];
  };
  const PERIOD = 22;
  // Holds a 3/4 pose, turns to the other side, back, then a full slow spin.
  const rootYaw = track([[0, 0.38], [3, 0.38], [5.2, -0.45], [8, -0.45], [10.2, 0.0], [12, 0.0], [14, 0.38], [15, 0.38], [19.5, 0.38 + TAU], [22, 0.38 + TAU]], PERIOD);
  const spinWeight = (time) => { const t = time % PERIOD; return t < 14.6 || t > 20 ? 0 : t < 15.4 ? ease((t - 14.6) / 0.8) : t > 19.2 ? 1 - ease((t - 19.2) / 0.8) : 1; };
  const headYawT = track([[0, 0], [1.4, 0.6], [3.2, 0.6], [4.4, 0], [5.8, -0.65], [7.4, -0.65], [8.6, 0.1], [9.8, 0.1], [11, 0]], 11);
  const headPitchT = track([[0, 0.22], [1.4, 0.12], [3.2, -0.08], [4.4, 0.2], [5.8, 0.1], [7.4, 0.0], [8.6, 0.28], [9.8, 0.28], [11, 0.22]], 11); // + = head bowed
  const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  function createScene(container, opts) {
    const canvas = document.createElement('canvas');
    Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%' });
    container.appendChild(canvas);
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl');

    const compile = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {};
    ['uRes', 'uTime', 'uYaw', 'uTorso', 'uHead', 'uBreath', 'uSway', 'uFov'].forEach(n => { U[n] = gl.getUniformLocation(prog, n); });

    const mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    const reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // render below native resolution and adapt to keep the frame rate smooth
    const fixedScale = global.HERO_FIGURE_SCALE; // optional override (testing / tuning)
    let scale = fixedScale || (mobile ? 0.5 : 0.75);
    const dpr = Math.min(global.devicePixelRatio || 1, 2);

    const resize = () => {
      const w = Math.max(container.clientWidth, 1), h = Math.max(container.clientHeight, 1);
      canvas.width = Math.max(Math.round(w * dpr * scale), 1);
      canvas.height = Math.max(Math.round(h * dpr * scale), 1);
      gl.viewport(0, 0, canvas.width, canvas.height);
      const aspect = w / h;
      const fitH = 1.15; // half-height of the framed area (m) at the figure
      let tanH = fitH / 4.6;
      if (aspect < 0.6) tanH *= 0.6 / aspect; // keep him in frame in tall/narrow boxes
      gl.uniform1f(U.uFov, tanH);
    };
    resize();
    const ro = global.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(container); else global.addEventListener('resize', resize);

    // cursor → head target
    const look = { yaw: 0, pitch: 0, weight: 0, last: -1e9 };
    const hoverEl = opts.hoverEl || container;
    const onPointer = (e) => {
      const r = container.getBoundingClientRect(), hr = hoverEl.getBoundingClientRect();
      if (e.clientY < hr.top || e.clientY > hr.bottom) return;
      look.yaw = clamp((e.clientX - (r.left + r.width / 2)) / Math.max(r.width, 400) * 1.6, -1, 1);
      look.pitch = clamp((e.clientY - (r.top + r.height * 0.2)) / Math.max(r.height, 400) * 0.9, -0.3, 0.4);
      look.last = performance.now();
    };
    global.addEventListener('pointermove', onPointer, { passive: true });

    let visible = true, raf = 0;
    const io = global.IntersectionObserver ? new IntersectionObserver(([en]) => { visible = en.isIntersecting; kick(); }) : null;
    if (io) io.observe(container);
    const onVis = () => kick();
    document.addEventListener('visibilitychange', onVis);

    const t0 = performance.now();
    let prev = t0, headYaw = 0, headPitch = 0.2, torso = 0, ft = 16, frames = 0;
    const frame = (now) => {
      raf = 0;
      if (!visible || document.hidden) return;
      const dt = Math.min((now - prev) / 1000, 0.05);
      ft = ft * 0.92 + (now - prev) * 0.08; prev = now; frames++;
      // adaptive resolution
      if (!fixedScale && frames > 30 && frames % 30 === 0) {
        if (ft > 24 && scale > 0.35) { scale = Math.max(0.35, scale - 0.1); resize(); }
        else if (ft < 14 && scale < (mobile ? 0.6 : 0.9)) { scale = Math.min(mobile ? 0.6 : 0.9, scale + 0.05); resize(); }
      }
      const t = (now - t0) / 1000;
      const yaw = reduced ? 0.38 + Math.sin(t * 0.25) * 0.2 : rootYaw(t);
      const spin = reduced ? 0 : spinWeight(t);
      let hy = headYawT(t) * (1 - 0.75 * spin) * (reduced ? 0.3 : 1);
      let hp = headPitchT(t);
      const active = now - look.last < 2200;
      look.weight += ((active ? 1 : 0) - look.weight) * Math.min(dt * 3, 1);
      if (look.weight > 0.001) {
        const facing = Math.cos(wrap(yaw)) > 0.2 ? 1 : 0;
        const w = look.weight * facing;
        hy = hy * (1 - w) + clamp(wrap(look.yaw - yaw), -0.9, 0.9) * w;
        hp = hp * (1 - w) + look.pitch * w;
      }
      const k = Math.min(dt * 5, 1);
      headYaw += (hy - headYaw) * k; headPitch += (hp - headPitch) * k;
      torso += (headYaw * 0.25 - torso) * k;
      const br = Math.sin(t * 1.7);

      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform1f(U.uTime, t);
      gl.uniform1f(U.uYaw, yaw);
      gl.uniform1f(U.uTorso, torso);
      gl.uniform2f(U.uHead, headYaw * 0.75, headPitch);
      gl.uniform1f(U.uBreath, br);
      gl.uniform1f(U.uSway, 0.025 + br * 0.012);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (!raf && visible && !document.hidden) { prev = performance.now(); raf = requestAnimationFrame(frame); } };
    kick();

    return () => {
      if (raf) cancelAnimationFrame(raf);
      global.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVis);
      if (ro) ro.disconnect(); else global.removeEventListener('resize', resize);
      if (io) io.disconnect();
      gl.deleteProgram(prog); gl.deleteBuffer(buf);
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    };
  }

  // <HeroFigure hoverRef={sectionRef} /> — fills its parent box.
  const HeroFigure = ({ className, style, hoverRef }) => {
    const ref = React.useRef(null);
    const [failed, setFailed] = React.useState(false);
    React.useEffect(() => {
      if (!ref.current) return;
      let cleanup = null;
      try { cleanup = createScene(ref.current, { hoverEl: hoverRef && hoverRef.current }); }
      catch (err) { console.warn('HeroFigure failed:', err); setFailed(true); }
      return () => { if (cleanup) cleanup(); };
    }, []);
    return (
      <div ref={ref} className={className} aria-hidden="true" style={{ position: 'relative', width: '100%', height: '100%', ...style }}>
        {failed && <div style={{ position: 'absolute', inset: '10% 20%', borderRadius: '50%', background: 'radial-gradient(circle, rgba(41,151,255,0.35) 0%, rgba(41,151,255,0.08) 45%, transparent 70%)' }} />}
      </div>
    );
  };

  global.HeroFigure = HeroFigure;
})(window);
