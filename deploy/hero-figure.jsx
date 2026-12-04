// hero-figure.jsx — animated "constellation" athlete for the landing-page hero.
// A muscular figure built from glowing points + links over a dark silhouette,
// standing on a scanner ring. He turns, spins and looks around; his head
// follows the visitor's cursor when it moves over the hero.
// Needs THREE (r149 UMD) on window. Falls back to a soft glow if WebGL is missing.
(function (global) {
  const TAU = Math.PI * 2;

  // ── Anatomy: ellipsoid "muscles" per rigid group ─────────────────────────────
  // c = centre, r = radii (metres-ish, figure ≈ 1.86 tall), rot = euler xyz.
  // m = mirror to the other side. Coordinates are local to the group pivot.
  const GROUPS = {
    root:   { pivot: [0, 0, 0], parent: null },
    torso:  { pivot: [0, 0.98, 0], parent: 'root' },
    head:   { pivot: [0, 1.555, 0.0], parent: 'torso' },
    armL:   { pivot: [0.228, 1.44, 0], parent: 'torso', rot: [0, 0, 0.2] },
    armR:   { pivot: [-0.228, 1.44, 0], parent: 'torso', rot: [0, 0, -0.2] },
    foreL:  { pivot: [0, -0.30, 0], parent: 'armL', rot: [-0.32, 0, -0.06] },
    foreR:  { pivot: [0, -0.30, 0], parent: 'armR', rot: [-0.32, 0, 0.06] },
    legL:   { pivot: [0.095, 0.93, 0], parent: 'root', rot: [0, 0, 0.045] },
    legR:   { pivot: [-0.095, 0.93, 0], parent: 'root', rot: [0, 0, -0.045] },
    shinL:  { pivot: [0, -0.46, 0], parent: 'legL', rot: [0.04, 0, -0.04] },
    shinR:  { pivot: [0, -0.46, 0], parent: 'legR', rot: [0.04, 0, 0.04] },
  };

  const ABS_PIVOT = { root: 1, torso: 1, head: 1, armL: 1, armR: 1, legL: 1, legR: 1 };

  // Torso + head parts are written in world-ish coords and shifted by the pivot.
  const W = (g, c, r, rot, m) => ({ g, c: [c[0] - GROUPS[g].pivot[0], c[1] - GROUPS[g].pivot[1], c[2] - GROUPS[g].pivot[2]], r, rot, m });
  const L = (g, c, r, rot, m) => ({ g, c, r, rot, m });

  const PARTS = [
    // head
    W('head', [0, 1.715, 0.01], [0.092, 0.118, 0.108]),
    W('head', [0, 1.64, 0.035], [0.074, 0.058, 0.078]),
    W('head', [0, 1.698, 0.112], [0.016, 0.03, 0.02]),            // nose — reads head direction
    W('head', [0.085, 1.70, 0.0], [0.016, 0.03, 0.022], null, true), // ears
    // neck + torso
    W('torso', [0, 1.545, -0.005], [0.066, 0.075, 0.062]),
    W('torso', [0.08, 1.49, -0.025], [0.115, 0.058, 0.07], [0, 0, -0.36], true), // traps
    W('torso', [0, 1.31, -0.005], [0.18, 0.2, 0.12]),              // rib cage
    W('torso', [0.092, 1.36, 0.08], [0.108, 0.078, 0.06], [0, 0, 0.16], true),    // pecs
    W('torso', [0.043, 1.225, 0.098], [0.04, 0.04, 0.026], null, true),             // abs
    W('torso', [0.043, 1.138, 0.102], [0.04, 0.04, 0.026], null, true),
    W('torso', [0.04, 1.053, 0.098], [0.037, 0.04, 0.025], null, true),
    W('torso', [0.112, 1.12, 0.032], [0.055, 0.105, 0.076], [0, 0, 0.16], true),  // obliques
    W('torso', [0.162, 1.29, -0.03], [0.082, 0.165, 0.085], [0, 0, -0.24], true), // lats
    W('torso', [0, 1.34, -0.075], [0.175, 0.165, 0.075]),          // upper back
    W('torso', [0, 0.985, 0.0], [0.138, 0.09, 0.098]),             // pelvis
    W('torso', [0.075, 0.935, -0.06], [0.085, 0.092, 0.07], null, true), // glutes
    // arms (local to shoulder)
    L('armL', [-0.008, -0.035, 0], [0.094, 0.1, 0.094]),           // delt
    L('armL', [0, -0.175, 0.032], [0.064, 0.118, 0.068]),          // biceps
    L('armL', [0, -0.17, -0.034], [0.064, 0.145, 0.064]),          // triceps
    L('foreL', [0, -0.11, 0.01], [0.052, 0.135, 0.055]),             // forearm
    L('foreL', [0, -0.275, 0.012], [0.04, 0.062, 0.048]),           // fist
    // legs (local to hip)
    L('legL', [0.008, -0.23, 0.025], [0.09, 0.235, 0.094], [0, 0, 0.05]), // quads
    L('legL', [-0.03, -0.17, 0.0], [0.064, 0.17, 0.074]),          // adductors
    L('legL', [0, -0.25, -0.042], [0.074, 0.21, 0.072]),            // hamstrings
    L('shinL', [0, -0.01, 0.018], [0.058, 0.065, 0.058]),             // knee
    L('shinL', [0.004, -0.14, -0.028], [0.064, 0.13, 0.068]),       // calf
    L('shinL', [0, -0.25, 0.008], [0.045, 0.2, 0.046]),            // shin
    L('shinL', [0, -0.44, 0.05], [0.048, 0.034, 0.112]),          // foot
  ];

  // Expand: arm/leg parts are authored for the left side; mirror to the right.
  const expandParts = () => {
    const out = [];
    const mirrorGroup = { armL: 'armR', foreL: 'foreR', legL: 'legR', shinL: 'shinR' };
    PARTS.forEach(p => {
      const rot = p.rot || [0, 0, 0];
      if (mirrorGroup[p.g]) {
        out.push({ ...p, rot });
        out.push({ g: mirrorGroup[p.g], c: [-p.c[0], p.c[1], p.c[2]], r: p.r, rot: [rot[0], -rot[1], -rot[2]] });
      } else if (p.m) {
        out.push({ ...p, rot });
        out.push({ g: p.g, c: [-p.c[0], p.c[1], p.c[2]], r: p.r, rot: [rot[0], -rot[1], -rot[2]] });
      } else {
        out.push({ ...p, rot });
      }
    });
    return out;
  };

  // Seeded RNG so the figure looks identical on every load.
  const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const ellipsoidArea = (a, b, c) => { const p = 1.6; return 4 * Math.PI * Math.pow((Math.pow(a * b, p) + Math.pow(a * c, p) + Math.pow(b * c, p)) / 3, 1 / p); };

  // ── Shaders ──────────────────────────────────────────────────────────────────
  const POINT_VS = `
    attribute float aSize; attribute float aSeed; attribute vec3 aColor;
    uniform float uTime; uniform float uScanY; uniform float uPR;
    varying vec3 vColor; varying float vAlpha;
    void main(){
      vec4 world = modelMatrix * vec4(position,1.0);
      vec4 mv = viewMatrix * world;
      float scan = exp(-pow((world.y - uScanY) * 11.0, 2.0));
      float tw = 0.55 + 0.45 * sin(uTime * (1.4 + aSeed * 2.2) + aSeed * 40.0);
      vColor = mix(aColor, vec3(0.92, 0.98, 1.0), scan * 0.85);
      vAlpha = tw * 0.85 + scan * 0.9;
      gl_PointSize = aSize * uPR * (1.0 + scan * 1.6) * (8.5 / -mv.z);
      gl_Position = projectionMatrix * mv;
    }`;
  const POINT_FS = `
    varying vec3 vColor; varying float vAlpha;
    void main(){
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.0, d);
      a = a * a;
      gl_FragColor = vec4(vColor * (0.7 + a), a * vAlpha);
    }`;
  const LINE_VS = `
    attribute vec3 aColor; attribute float aSeed;
    uniform float uTime; uniform float uScanY;
    varying vec3 vColor; varying float vAlpha;
    void main(){
      vec4 world = modelMatrix * vec4(position,1.0);
      float scan = exp(-pow((world.y - uScanY) * 9.0, 2.0));
      float pulse = 0.5 + 0.5 * sin(uTime * 1.3 + aSeed * 30.0 + world.y * 6.0);
      vColor = mix(aColor, vec3(0.85, 0.95, 1.0), scan * 0.7);
      vAlpha = 0.28 + pulse * 0.3 + scan * 0.6;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`;
  const LINE_FS = `
    varying vec3 vColor; varying float vAlpha;
    void main(){ gl_FragColor = vec4(vColor, vAlpha); }`;
  // Dark silhouette with a fresnel rim — gives the figure volume and hides back-side points.
  const BODY_VS = `
    uniform float uScanY;
    varying vec3 vN; varying vec3 vV; varying float vScan;
    void main(){
      vec4 world = modelMatrix * vec4(position,1.0);
      vec4 mv = viewMatrix * world;
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      vScan = exp(-pow((world.y - uScanY) * 10.0, 2.0));
      gl_Position = projectionMatrix * mv;
    }`;
  const BODY_FS = `
    uniform vec3 uRim; uniform vec3 uBase;
    varying vec3 vN; varying vec3 vV; varying float vScan;
    void main(){
      float f = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0);
      float rim = pow(f, 3.2);
      vec3 c = uBase + uRim * (rim * 0.6 + vScan * 0.16) + vec3(0.6,0.85,1.0) * rim * vScan * 0.5;
      gl_FragColor = vec4(c, 1.0);
    }`;
  const STREAK_VS = `
    attribute float aEnd; attribute float aSeed; attribute float aLen; attribute float aSpeed; attribute vec3 aColor;
    uniform float uTime;
    varying float vA; varying vec3 vColor;
    void main(){
      vec3 p = position;
      float y = mod(aSeed * 17.0 - uTime * aSpeed, 4.6) - 1.1;
      p.y = y + aEnd * aLen;
      vA = aEnd * smoothstep(-1.1, -0.4, y) * (1.0 - smoothstep(2.6, 3.5, y));
      vColor = aColor;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0);
    }`;
  const STREAK_FS = `
    varying float vA; varying vec3 vColor;
    void main(){ gl_FragColor = vec4(vColor, vA * 0.55); }`;
  const SPARK_VS = `
    attribute float aSeed; attribute float aSpeed;
    uniform float uTime; uniform float uPR;
    varying float vA;
    void main(){
      vec3 p = position;
      float t = mod(aSeed * 9.0 + uTime * aSpeed, 1.0);
      p.y = t * 2.3;
      p.x += sin(uTime * 0.7 + aSeed * 20.0) * 0.05;
      vA = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.7, 1.0, t));
      vec4 mv = modelViewMatrix * vec4(p,1.0);
      gl_PointSize = (2.0 + aSeed * 3.0) * uPR * (8.5 / -mv.z);
      gl_Position = projectionMatrix * mv;
    }`;
  const SPARK_FS = `
    varying float vA;
    void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d);
      gl_FragColor = vec4(vec3(0.55,0.85,1.0) * 1.2, a * a * vA); }`;
  const GLOW_FS = `
    uniform vec3 uColor; uniform float uStrength; varying vec2 vUv;
    void main(){ float d = length(vUv - 0.5) * 2.0; float a = pow(max(1.0 - d, 0.0), 2.2) * uStrength;
      gl_FragColor = vec4(uColor, a); }`;
  const GLOW_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;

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
  const ROOT_PERIOD = 22;
  // Turns to his left, holds, turns right, back to centre, then a full slow spin.
  const rootYaw = track([[0, 0], [2.5, 0], [4.6, 0.62], [7, 0.62], [9.4, -0.55], [11.6, -0.55], [13.6, 0], [15, 0], [19, TAU], [22, TAU]], ROOT_PERIOD);
  const spinWeight = (time) => { const t = time % ROOT_PERIOD; return t < 14.5 || t > 19.6 ? 0 : t < 15.3 ? ease((t - 14.5) / 0.8) : t > 18.8 ? 1 - ease((t - 18.8) / 0.8) : 1; };
  const headYawT = track([[0, 0], [1.4, 0.65], [3.1, 0.65], [4.3, -0.05], [5.6, -0.72], [7.2, -0.72], [8.4, 0.1], [9.6, 0.1], [11, 0]], 11);
  const headPitchT = track([[0, 0], [1.4, 0.06], [3.1, -0.14], [4.3, 0], [5.6, 0.1], [7.2, 0.04], [8.4, -0.2], [9.6, -0.2], [11, 0]], 11);

  const wrapAngle = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  // ── Scene ───────────────────────────────────────────────────────────────────
  function createScene(container, opts) {
    const THREE = global.THREE;
    const small = Math.min(container.clientWidth, container.clientHeight) < 520 || /Mobi|Android/i.test(navigator.userAgent);
    const reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const density = small ? 1800 : 3200;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    const pr = Math.min(global.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pr);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);
    Object.assign(renderer.domElement.style, { display: 'block', width: '100%', height: '100%' });

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    camera.position.set(0, 1.08, 5.3);
    camera.lookAt(0, 0.98, 0);

    const C_BLUE = new THREE.Color('#2997ff'), C_CYAN = new THREE.Color('#6fe3ff'), C_VIOLET = new THREE.Color('#9b7bff'), C_DEEP = new THREE.Color('#1f5dff');
    const uniforms = { uTime: { value: 0 }, uScanY: { value: 1 }, uPR: { value: pr } };
    const disposables = [];
    const track_ = (o) => { disposables.push(o); return o; };

    // Group hierarchy
    const groups = {};
    Object.entries(GROUPS).forEach(([name, def]) => {
      const g = new THREE.Group();
      // torso/head/arms/legs pivots are absolute; forearm/shin pivots are already parent-local
      const absParent = def.parent && ABS_PIVOT[def.parent] && ABS_PIVOT[name] ? GROUPS[def.parent].pivot : [0, 0, 0];
      g.position.set(def.pivot[0] - absParent[0], def.pivot[1] - absParent[1], def.pivot[2] - absParent[2]);
      if (def.rot) g.rotation.set(...def.rot);
      g.userData.baseRot = def.rot ? def.rot.slice() : [0, 0, 0];
      groups[name] = g;
    });
    Object.entries(GROUPS).forEach(([name, def]) => { (def.parent ? groups[def.parent] : scene).add(groups[name]); });
    const figure = groups.root;
    figure.scale.setScalar(1.0);

    // Build per-group ellipsoid lists
    const parts = expandParts();
    const byGroup = {};
    parts.forEach(p => { (byGroup[p.g] = byGroup[p.g] || []).push(p); });

    const bodyMat = track_(new THREE.ShaderMaterial({
      vertexShader: BODY_VS, fragmentShader: BODY_FS,
      uniforms: { uScanY: uniforms.uScanY, uRim: { value: new THREE.Color('#2a8cff') }, uBase: { value: new THREE.Color('#06142c') } },
    }));
    const pointMat = track_(new THREE.ShaderMaterial({ vertexShader: POINT_VS, fragmentShader: POINT_FS, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const lineMat = track_(new THREE.ShaderMaterial({ vertexShader: LINE_VS, fragmentShader: LINE_FS, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const sphereGeo = track_(new THREE.SphereGeometry(1, 28, 20));
    const rand = rng(7);
    const eyes = [];

    Object.entries(byGroup).forEach(([gName, list]) => {
      const group = groups[gName];
      const mats = list.map(p => {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(...p.c), new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rot)), new THREE.Vector3(...p.r));
        return { m, inv: m.clone().invert() };
      });
      // occluder meshes
      list.forEach((p) => {
        const mesh = new THREE.Mesh(sphereGeo, bodyMat);
        mesh.position.set(...p.c); mesh.rotation.set(...p.rot); mesh.scale.set(p.r[0] * 0.965, p.r[1] * 0.965, p.r[2] * 0.965);
        group.add(mesh);
      });
      // surface points, keeping only those outside every other ellipsoid of the group
      const pos = [], col = [], size = [], seed = [];
      const tmp = new THREE.Vector3(), loc = new THREE.Vector3();
      list.forEach((p, i) => {
        const n = Math.max(6, Math.round(ellipsoidArea(...p.r) * density));
        for (let k = 0; k < n; k++) {
          const u = rand() * 2 - 1, th = rand() * TAU, s = Math.sqrt(1 - u * u);
          tmp.set(s * Math.cos(th), u, s * Math.sin(th)).applyMatrix4(mats[i].m);
          let inside = false;
          for (let j = 0; j < mats.length && !inside; j++) {
            if (j === i) continue;
            loc.copy(tmp).applyMatrix4(mats[j].inv);
            if (loc.lengthSq() < 1.0) inside = true;
          }
          if (inside) continue;
          pos.push(tmp.x, tmp.y, tmp.z);
          const r = rand();
          const c = r < 0.04 ? C_VIOLET : r < 0.38 ? C_CYAN : r < 0.5 ? C_DEEP : C_BLUE;
          col.push(c.r, c.g, c.b);
          size.push(1.0 + rand() * 1.8 + (rand() < 0.04 ? 3.5 : 0));
          seed.push(rand());
        }
      });
      const count = pos.length / 3;
      const pg = track_(new THREE.BufferGeometry());
      pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      pg.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
      pg.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
      pg.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
      const pts = new THREE.Points(pg, pointMat); pts.renderOrder = 2; pts.frustumCulled = false;
      group.add(pts);

      // links: each point to its nearest neighbours
      const lpos = [], lcol = [], lseed = [];
      const seen = new Set();
      const maxD2 = 0.075 * 0.075;
      for (let a = 0; a < count; a++) {
        const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
        const best = [];
        for (let b = 0; b < count; b++) {
          if (b === a) continue;
          const dx = pos[b * 3] - ax, dy = pos[b * 3 + 1] - ay, dz = pos[b * 3 + 2] - az;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > maxD2) continue;
          if (best.length < 4) { best.push([d2, b]); best.sort((x, y) => x[0] - y[0]); }
          else if (d2 < best[3][0]) { best[3] = [d2, b]; best.sort((x, y) => x[0] - y[0]); }
        }
        best.forEach(([, b]) => {
          const key = a < b ? a * 100000 + b : b * 100000 + a;
          if (seen.has(key)) return; seen.add(key);
          const s = rand();
          lpos.push(ax, ay, az, pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]);
          lcol.push(col[a * 3], col[a * 3 + 1], col[a * 3 + 2], col[b * 3], col[b * 3 + 1], col[b * 3 + 2]);
          lseed.push(s, s);
        });
      }
      const lg = track_(new THREE.BufferGeometry());
      lg.setAttribute('position', new THREE.Float32BufferAttribute(lpos, 3));
      lg.setAttribute('aColor', new THREE.Float32BufferAttribute(lcol, 3));
      lg.setAttribute('aSeed', new THREE.Float32BufferAttribute(lseed, 1));
      const lines = new THREE.LineSegments(lg, lineMat); lines.renderOrder = 1; lines.frustumCulled = false;
      group.add(lines);
    });

    // Eyes: two bright points so it's obvious where he's looking.
    {
      const eg = track_(new THREE.BufferGeometry());
      const hp = GROUPS.head.pivot;
      eg.setAttribute('position', new THREE.Float32BufferAttribute([0.034, 1.722 - hp[1], 0.1, -0.034, 1.722 - hp[1], 0.1], 3));
      eg.setAttribute('aColor', new THREE.Float32BufferAttribute([0.8, 0.95, 1, 0.8, 0.95, 1], 3));
      eg.setAttribute('aSize', new THREE.Float32BufferAttribute([5, 5], 1));
      eg.setAttribute('aSeed', new THREE.Float32BufferAttribute([0.5, 0.5], 1));
      const ep = new THREE.Points(eg, pointMat); ep.renderOrder = 3; ep.frustumCulled = false;
      groups.head.add(ep); eyes.push(ep);
    }

    // ── Environment (does not rotate with the figure) ──
    const glowGeo = track_(new THREE.PlaneGeometry(1, 1));
    const makeGlow = (color, strength, w, h, x, y, z, rotX) => {
      const m = track_(new THREE.ShaderMaterial({ vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } } }));
      const mesh = new THREE.Mesh(glowGeo, m);
      mesh.scale.set(w, h, 1); mesh.position.set(x, y, z); if (rotX) mesh.rotation.x = rotX;
      scene.add(mesh); return mesh;
    };
    makeGlow('#1f6bff', 0.55, 3.4, 4.2, 0, 1.05, -1.4);      // halo behind
    const floorGlow = makeGlow('#2997ff', 0.9, 2.6, 2.6, 0, 0.002, 0, -Math.PI / 2);

    // Scanner rings + rotating ticks on the floor
    const ringGroup = new THREE.Group(); scene.add(ringGroup);
    const ringMat = track_(new THREE.LineBasicMaterial({ color: 0x2997ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    const ringMat2 = track_(new THREE.LineBasicMaterial({ color: 0x6fe3ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    const circle = (r, segs, mat, dashed) => {
      const p = [];
      for (let i = 0; i < segs; i++) {
        if (dashed && i % 3 === 2) continue;
        const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
        p.push(Math.cos(a0) * r, 0, Math.sin(a0) * r, Math.cos(a1) * r, 0, Math.sin(a1) * r);
      }
      const g = track_(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      const l = new THREE.LineSegments(g, mat); l.position.y = 0.004; return l;
    };
    ringGroup.add(circle(0.52, 96, ringMat));
    const dashRing = circle(0.74, 72, ringMat2, true); ringGroup.add(dashRing);
    ringGroup.add(circle(1.02, 128, ringMat2));
    const ticks = (() => {
      const p = [];
      for (let i = 0; i < 48; i++) { const a = (i / 48) * TAU, r0 = 0.86, r1 = i % 4 === 0 ? 0.95 : 0.9; p.push(Math.cos(a) * r0, 0, Math.sin(a) * r0, Math.cos(a) * r1, 0, Math.sin(a) * r1); }
      const g = track_(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      const l = new THREE.LineSegments(g, ringMat); l.position.y = 0.004; return l;
    })();
    ringGroup.add(ticks);

    // Vertical data streaks in the background
    {
      const n = small ? 34 : 60;
      const p = [], end = [], sd = [], len = [], spd = [], col = [];
      for (let i = 0; i < n; i++) {
        const x = (rand() * 2 - 1) * 2.6, z = -0.6 - rand() * 2.2;
        const s = rand(), L_ = 0.25 + rand() * 1.0, v = 0.25 + rand() * 0.7;
        const c = rand() < 0.15 ? C_VIOLET : rand() < 0.5 ? C_CYAN : C_BLUE;
        for (let e = 0; e < 2; e++) { p.push(x, 0, z); end.push(e); sd.push(s); len.push(L_); spd.push(v); col.push(c.r, c.g, c.b); }
      }
      const g = track_(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('aEnd', new THREE.Float32BufferAttribute(end, 1));
      g.setAttribute('aSeed', new THREE.Float32BufferAttribute(sd, 1));
      g.setAttribute('aLen', new THREE.Float32BufferAttribute(len, 1));
      g.setAttribute('aSpeed', new THREE.Float32BufferAttribute(spd, 1));
      g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
      const m = track_(new THREE.ShaderMaterial({ vertexShader: STREAK_VS, fragmentShader: STREAK_FS, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const l = new THREE.LineSegments(g, m); l.frustumCulled = false; scene.add(l);
    }
    // Rising sparks around the figure
    {
      const n = small ? 90 : 170;
      const p = [], sd = [], spd = [];
      for (let i = 0; i < n; i++) {
        const a = rand() * TAU, r = 0.28 + Math.pow(rand(), 0.7) * 0.75;
        p.push(Math.cos(a) * r, 0, Math.sin(a) * r * 0.7); sd.push(rand()); spd.push(0.05 + rand() * 0.12);
      }
      const g = track_(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('aSeed', new THREE.Float32BufferAttribute(sd, 1));
      g.setAttribute('aSpeed', new THREE.Float32BufferAttribute(spd, 1));
      const m = track_(new THREE.ShaderMaterial({ vertexShader: SPARK_VS, fragmentShader: SPARK_FS, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const s = new THREE.Points(g, m); s.frustumCulled = false; scene.add(s);
    }

    // ── Pointer: head follows the cursor while it moves over the hero ──
    const look = { yaw: 0, pitch: 0, weight: 0, last: -1e9 };
    const hoverEl = opts.hoverEl || container;
    const onPointer = (e) => {
      const r = container.getBoundingClientRect();
      const hr = hoverEl.getBoundingClientRect();
      if (e.clientY < hr.top || e.clientY > hr.bottom) return;
      const cx = r.left + r.width / 2, cy = r.top + r.height * 0.22;
      look.yaw = clamp((e.clientX - cx) / Math.max(r.width, 400) * 1.6, -1.0, 1.0);
      look.pitch = clamp((e.clientY - cy) / Math.max(r.height, 400) * 0.9, -0.3, 0.35);
      look.last = performance.now();
    };
    global.addEventListener('pointermove', onPointer, { passive: true });

    // ── Sizing / visibility ──
    const resize = () => {
      const w = Math.max(container.clientWidth, 1), h = Math.max(container.clientHeight, 1);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // keep the whole figure (≈2.1m incl. ring) in frame for tall/narrow and wide boxes
      const fitH = 2.25, dist = 5.3;
      const vfov = 2 * Math.atan(fitH / 2 / dist) * 180 / Math.PI;
      camera.fov = camera.aspect < 0.62 ? vfov * (0.62 / camera.aspect) : vfov;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = global.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(container); else global.addEventListener('resize', resize);

    let visible = true, raf = 0, running = false;
    const io = global.IntersectionObserver ? new IntersectionObserver(([en]) => { visible = en.isIntersecting; kick(); }, { threshold: 0 }) : null;
    if (io) io.observe(container);
    const onVis = () => kick();
    document.addEventListener('visibilitychange', onVis);

    // ── Animate ──
    const clock = { t0: performance.now(), prev: performance.now() };
    let headYaw = 0, headPitch = 0, torsoYaw = 0;
    const frame = (now) => {
      raf = 0;
      if (!visible || document.hidden) { running = false; return; }
      const dt = Math.min((now - clock.prev) / 1000, 0.05); clock.prev = now;
      const t = (now - clock.t0) / 1000;
      const motion = reduced ? 0.25 : 1;
      uniforms.uTime.value = t;

      // body yaw
      const rYaw = reduced ? Math.sin(t * 0.25) * 0.25 : rootYaw(t);
      figure.rotation.y = rYaw;
      const spin = reduced ? 0 : spinWeight(t);

      // autonomous gaze, damped during the spin
      let hy = headYawT(t * motion) * (1 - 0.75 * spin);
      let hp = headPitchT(t * motion) * (1 - 0.6 * spin);
      // cursor override
      const active = now - look.last < 2200;
      look.weight += ((active ? 1 : 0) - look.weight) * Math.min(dt * 3, 1);
      if (look.weight > 0.001) {
        const want = clamp(wrapAngle(look.yaw - rYaw), -0.95, 0.95);
        const facing = Math.cos(wrapAngle(rYaw)) > 0.2 ? 1 : 0; // only track when facing forward-ish
        const w = look.weight * facing;
        hy = hy * (1 - w) + want * w;
        hp = hp * (1 - w) + look.pitch * w;
      }
      const k = Math.min(dt * 5, 1);
      headYaw += (hy - headYaw) * k; headPitch += (hp - headPitch) * k;
      torsoYaw += (headYaw * 0.28 - torsoYaw) * k;
      groups.torso.rotation.y = torsoYaw;
      groups.head.rotation.set(headPitch, headYaw * 0.72, -headYaw * 0.06);

      // breathing + idle sway
      const br = Math.sin(t * 1.7);
      groups.torso.scale.set(1 + br * 0.008, 1 + br * 0.006, 1 + br * 0.012);
      groups.armL.rotation.z = GROUPS.armL.rot[2] + br * 0.02 + Math.sin(t * 0.6) * 0.015;
      groups.armR.rotation.z = GROUPS.armR.rot[2] - br * 0.02 - Math.sin(t * 0.6 + 1) * 0.015;
      groups.foreL.rotation.x = GROUPS.foreL.rot[0] + Math.sin(t * 0.9) * 0.03;
      groups.foreR.rotation.x = GROUPS.foreR.rot[0] + Math.sin(t * 0.9 + 2) * 0.03;
      figure.position.y = br * 0.003;

      // scan beam sweeps up and down the body
      uniforms.uScanY.value = 0.05 + (0.5 - 0.5 * Math.cos(t * 0.55)) * 1.82;
      ringGroup.rotation.y = t * 0.12; dashRing.rotation.y = -t * 0.35; ticks.rotation.y = t * 0.2;
      floorGlow.material.uniforms.uStrength.value = 0.75 + Math.sin(t * 1.3) * 0.15;
      eyes[0].visible = true;

      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (!raf && visible && !document.hidden) { clock.prev = performance.now(); raf = requestAnimationFrame(frame); running = true; } };
    kick();

    return () => {
      if (raf) cancelAnimationFrame(raf);
      global.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVis);
      if (ro) ro.disconnect(); else global.removeEventListener('resize', resize);
      if (io) io.disconnect();
      disposables.forEach(d => d.dispose && d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    };
  }

  const hasWebGL = () => {
    try { const c = document.createElement('canvas'); return !!(global.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl'))); }
    catch (e) { return false; }
  };

  // <HeroFigure hoverRef={sectionRef} /> — fills its parent box.
  const HeroFigure = ({ className, style, hoverRef }) => {
    const ref = React.useRef(null);
    const [failed, setFailed] = React.useState(false);
    React.useEffect(() => {
      if (!ref.current) return;
      if (!global.THREE || !hasWebGL()) { setFailed(true); return; }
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
