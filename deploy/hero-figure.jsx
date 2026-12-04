// hero-figure.jsx — animates the hero athlete image (assets/hero-athlete.webp).
// A WebGL pass over the photo adds: breathing, a subtle head tilt that follows
// the cursor, crackling electricity on the glowing veins/edges and around the
// silhouette, a shimmering light beam with drifting dust, a pulsing pink rim
// and a rippling floor reflection. The whole figure also tilts gently in 3D
// toward the cursor. If WebGL is unavailable the plain image is shown.
(function (global) {
  const IMG_SRC = 'assets/hero-athlete.webp';

  const VS = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FS = `
precision highp float;
uniform sampler2D uImg;
uniform vec2 uRes;
uniform float uTime;
uniform float uAspect;   // image width / height
uniform vec2 uLook;      // cursor look (-1..1)
uniform float uMotion;   // 1 normal, lower for reduced motion

vec3 hash3(vec3 p){
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gnoise(vec3 p){
  vec3 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dot(hash3(i), f), dot(hash3(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
                 mix(dot(hash3(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(hash3(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
             mix(mix(dot(hash3(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(hash3(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
                 mix(dot(hash3(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(hash3(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z);
}
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 img(vec2 uv){ return texture2D(uImg, clamp(uv, vec2(0.001), vec2(0.999))).rgb; }

void main(){
  float t = uTime * uMotion;
  // canvas uv, top = 0
  vec2 c = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);
  float ca = uRes.x / uRes.y;
  vec2 uv;
  if (ca > uAspect) { float w = uAspect / ca; uv = vec2((c.x - 0.5) / w + 0.5, c.y); }
  else { float h = ca / uAspect; uv = vec2(c.x, (c.y - 0.5) / h + 0.5); }

  // breathing: chest/torso expands slightly
  vec2 chest = vec2(0.5, 0.36);
  float bw = smoothstep(0.17, 0.27, uv.y) * (1.0 - smoothstep(0.44, 0.54, uv.y)) * (1.0 - smoothstep(0.13, 0.24, abs(uv.x - 0.5)));
  float breath = sin(t * 1.55);
  uv -= (uv - chest) * vec2(0.010, 0.006) * breath * bw;

  // head: gentle tilt + turn toward the cursor (pivot at the neck)
  vec2 neck = vec2(0.5, 0.215);
  float hm = 1.0 - smoothstep(0.055, 0.105, length((uv - vec2(0.5, 0.13)) * vec2(1.0, 0.72)));
  float tilt = (0.028 * sin(t * 0.47) + 0.012 * sin(t * 1.21 + 1.0)) + uLook.x * 0.035;
  vec2 hv = uv - neck; hv = rot(tilt * hm) * hv; uv = neck + hv;
  uv.x -= (uLook.x * 0.006 + 0.003 * sin(t * 0.33)) * hm;
  uv.y -= uLook.y * 0.004 * hm;

  // floor reflection ripple
  float fl = smoothstep(0.915, 0.955, uv.y);
  uv.x += sin(uv.y * 210.0 + t * 2.4) * 0.0016 * fl;

  vec3 col = img(uv);
  float L = lum(col);

  // electricity: bright cyan/white veins and rim shimmer
  float blueish = clamp(col.b - col.r * 0.6, 0.0, 1.0);
  float edge = smoothstep(0.5, 0.88, L) * (0.4 + blueish);
  float n1 = gnoise(vec3(uv * vec2(70.0, 120.0), t * 2.6));
  float n2 = gnoise(vec3(uv * vec2(22.0, 40.0) + vec2(0.0, -t * 0.6), t * 0.8));
  col += col * edge * (n1 * 1.3 + n2 * 0.9) * 0.9;
  col += vec3(0.55, 0.85, 1.0) * edge * pow(max(n1, 0.0), 3.0) * 2.5;

  // crackling bolts just outside the glowing silhouette
  float near = 0.0;
  near += lum(img(uv + vec2(0.012, 0.0))) + lum(img(uv - vec2(0.012, 0.0)));
  near += lum(img(uv + vec2(0.0, 0.01))) + lum(img(uv - vec2(0.0, 0.01)));
  near = smoothstep(0.9, 2.2, near) * (1.0 - smoothstep(0.35, 0.6, L));
  vec3 q = vec3(uv * vec2(34.0, 56.0), t * 3.0);
  q.xy += vec2(gnoise(q * 0.7 + 3.0), gnoise(q * 0.7 + 7.0)) * 0.8;
  float bolt = smoothstep(0.03, 0.0, abs(gnoise(q)));
  float flick = step(0.35, fract(sin(floor(t * 9.0) * 12.9898 + floor(uv.y * 14.0)) * 43758.5453));
  col += vec3(0.6, 0.9, 1.0) * bolt * near * flick * 1.8;

  // pink rim light pulse
  float pink = clamp(col.r - col.g * 0.9, 0.0, 1.0) * smoothstep(0.1, 0.5, col.b);
  col += vec3(1.0, 0.2, 0.62) * pink * 0.35 * (0.5 + 0.5 * sin(t * 1.1));

  // light beam from above: slow-moving rays + drifting dust
  float bx = (uv.x - 0.5) / (uv.y + 0.22);
  float beam = (1.0 - smoothstep(0.12, 0.42, abs(bx))) * (1.0 - smoothstep(0.05, 0.75, uv.y));
  float rays = gnoise(vec3(bx * 18.0, t * 0.25, 0.0)) * 0.5 + 0.5;
  col += vec3(0.35, 0.75, 1.0) * beam * (0.35 + rays * 0.65) * (0.1 + 0.04 * sin(t * 0.7));
  vec2 g = uv * vec2(40.0, 70.0) + vec2(sin(t * 0.2) * 2.0, -t * 1.2);
  vec2 cell = floor(g);
  float hp = hash2(cell);
  if (hp > 0.86) {
    vec2 o = vec2(hash2(cell + 3.1), hash2(cell + 7.7)) - 0.5;
    float dd = length(fract(g) - 0.5 - o * 0.6);
    col += vec3(0.6, 0.85, 1.0) * smoothstep(0.09, 0.0, dd) * (0.5 + 0.5 * sin(t * 2.0 + hp * 50.0)) * beam * 1.6;
  }
  // floor reflection glint
  col += vec3(0.3, 0.7, 1.0) * fl * pow(max(gnoise(vec3(uv.x * 40.0, uv.y * 8.0, t * 0.6)), 0.0), 2.0) * 0.6;

  gl_FragColor = vec4(col, 1.0);
}`;

  function createScene(container, canvas, image, opts) {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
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

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);

    const U = {};
    ['uImg', 'uRes', 'uTime', 'uAspect', 'uLook', 'uMotion'].forEach(n => { U[n] = gl.getUniformLocation(prog, n); });
    gl.uniform1i(U.uImg, 0);
    gl.uniform1f(U.uAspect, (image.naturalWidth || 768) / (image.naturalHeight || 1344));

    const reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    gl.uniform1f(U.uMotion, reduced ? 0.35 : 1);
    const dpr = Math.min(global.devicePixelRatio || 1, 2);

    const resize = () => {
      const w = Math.max(container.clientWidth, 1), h = Math.max(container.clientHeight, 1);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
    };
    resize();
    const ro = global.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(container); else global.addEventListener('resize', resize);

    // cursor → head look + 3D tilt
    const look = { x: 0, y: 0, tx: 0, ty: 0, last: -1e9 };
    const hoverEl = opts.hoverEl || container;
    const onPointer = (e) => {
      const r = container.getBoundingClientRect(), hr = hoverEl.getBoundingClientRect();
      if (e.clientY < hr.top || e.clientY > hr.bottom) return;
      look.tx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 0.9)));
      look.ty = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height * 0.3)) / (r.height * 0.8)));
      look.last = performance.now();
    };
    global.addEventListener('pointermove', onPointer, { passive: true });

    let visible = true, raf = 0;
    const io = global.IntersectionObserver ? new IntersectionObserver(([en]) => { visible = en.isIntersecting; kick(); }) : null;
    if (io) io.observe(container);
    const onVis = () => kick();
    document.addEventListener('visibilitychange', onVis);

    const t0 = performance.now();
    let prev = t0;
    const frame = (now) => {
      raf = 0;
      if (!visible || document.hidden) return;
      const dt = Math.min((now - prev) / 1000, 0.05); prev = now;
      const t = (now - t0) / 1000;
      const idle = now - look.last > 2500;
      // when idle, drift the gaze slowly so he still "looks around"
      const gx = idle ? Math.sin(t * 0.31) * 0.6 : look.tx;
      const gy = idle ? Math.sin(t * 0.23 + 1) * 0.3 : look.ty;
      const k = Math.min(dt * 3, 1);
      look.x += (gx - look.x) * k; look.y += (gy - look.y) * k;
      if (!reduced) canvas.style.transform = `perspective(1400px) rotateY(${(look.x * 5).toFixed(2)}deg) rotateX(${(-look.y * 3).toFixed(2)}deg)`;
      gl.uniform1f(U.uTime, t);
      gl.uniform2f(U.uLook, look.x, look.y);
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
      gl.deleteTexture(tex); gl.deleteProgram(prog); gl.deleteBuffer(buf);
    };
  }

  // <HeroFigure hoverRef={sectionRef} /> — fills its parent box.
  const HeroFigure = ({ className, style, hoverRef }) => {
    const boxRef = React.useRef(null);
    const canvasRef = React.useRef(null);
    const [live, setLive] = React.useState(false);
    React.useEffect(() => {
      let cleanup = null, cancelled = false;
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        if (cancelled || !boxRef.current || !canvasRef.current) return;
        try { cleanup = createScene(boxRef.current, canvasRef.current, image, { hoverEl: hoverRef && hoverRef.current }); setLive(true); }
        catch (err) { console.warn('HeroFigure: showing static image —', err); }
      };
      image.src = IMG_SRC;
      return () => { cancelled = true; if (cleanup) cleanup(); };
    }, []);
    return (
      <div ref={boxRef} className={className} aria-hidden="true" style={{ position: 'relative', width: '100%', height: '100%', ...style }}>
        {/* static image: shown until WebGL is running, and as the fallback */}
        <img src={IMG_SRC} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', opacity: live ? 0 : 1, transition: 'opacity 0.4s' }} />
        <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', opacity: live ? 1 : 0, transition: 'opacity 0.4s', willChange: 'transform' }} />
      </div>
    );
  };

  global.HeroFigure = HeroFigure;
})(window);
