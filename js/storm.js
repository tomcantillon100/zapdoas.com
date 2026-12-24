// storm.js
// The thunderstorm: six giant letters on a wet plain, clouds, rain and lightning.

import * as T from './lib/three.min.js';
import { LETTERS } from './letters.js';

const W = 0.714, GAP = 0.05, DEPTH = 0.4;            // one letter is 1 tall
const FOV = 34;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const rand = (a, b) => a + Math.random() * (b - a);

// Cloudy noise that repeats without a seam, made once and used everywhere.
function noiseTexture(size = 256) {
  const layer = (cells, seed) => {
    const g = new Float32Array(cells * cells); let s = seed;
    for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
    return (x, y) => {
      const fx = x * cells, fy = y * cells, ix = Math.floor(fx), iy = Math.floor(fy); let u = fx - ix, v = fy - iy;
      u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const at = (a, b) => g[((b + cells) % cells) * cells + ((a + cells) % cells)];
      return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v;
    };
  };
  const make = (seed) => [4, 8, 16, 32, 64].map((c, i) => [layer(c, seed + i * 97), 0.5 ** i]);
  const sets = [make(11), make(5021), make(90001)], data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = (y * size + x) * 4;
    sets.forEach((set, k) => { let v = 0; for (const [f, a] of set) v += f(x / size, y / size) * a; data[n + k] = clamp((v / 1.94 - 0.5) * 1.7 + 0.5) * 255; });
    data[n + 3] = 255;
  }
  const t = new T.DataTexture(data, size, size, T.RGBAFormat, T.UnsignedByteType);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// The sky, used for the background and for its reflection in the wet ground.
const SKY = `
  uniform sampler2D noiseT; uniform float time; uniform vec4 flash[3];
  float fb(vec2 p){ return texture2D(noiseT, p).r; }
  float cloud(vec2 uv, float t, out float thick){
    float w = fb(uv*.05+vec2(t,-t*.6)), w2 = fb(uv*.11-w*.5+vec2(-t*.7,t));
    vec2 q = uv*.075+vec2(w,w2)*.42+vec2(-t*1.2,t*.7);
    float n = fb(q)*.56+fb(q*2.7+w2*.4)*.27+texture2D(noiseT,q*6.3-w*.6).g*.17;
    thick = smoothstep(.30,.74,n); return n;
  }
  vec3 sky(vec3 d){
    float h = clamp(d.y, 0., 1.);
    vec3 slit = vec3(1.,.85,.46), low = vec3(.46,.44,.53), high = vec3(.085,.075,.15);
    vec3 col = mix(slit, low, smoothstep(.0,.10,h));
    col = mix(col, high, smoothstep(.06,.42,h));
    vec2 uv = d.xz/(h+.15); float t = time*.007, k, k2;
    float n = cloud(uv, t, k), m = cloud(uv+normalize(uv+.001)*.32, t, k2);
    float relief = clamp((n-m)*9.,-1.,1.);
    vec3 c = mix(vec3(.27,.255,.37), vec3(.022,.018,.055), k);
    c *= 1.+.75*relief;
    c += slit*(.62*max(relief,0.)*(.3+.7*k)+.03)*exp(-h*4.6);
    col = mix(col, c, smoothstep(.012,.15,h)*.97);
    float lit = 0.;
    for(int i=0;i<3;i++){
      float a = max(dot(d, normalize(flash[i].xyz)),0.);
      lit += flash[i].w*(pow(a,26.)*(.55+1.1*(1.-k)+1.3*max(relief,0.))+pow(a,5.)*.22*(.4+max(relief,0.)));
    }
    col += (1.-exp(-lit*.95))*vec3(.70,.69,1.)*.80;
    return col;
  }`;

export class Storm {
  /** levels = how full each letter gets, from 0 to 1, in the order Z A P D O S. */
  constructor(canvas, levels, { calm = false } = {}) {
    this.calm = calm; this.levels = levels;
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = T.NoToneMapping; r.outputColorSpace = T.LinearSRGBColorSpace ?? 'srgb-linear';     // colours here are already screen colours
    this.scene = new T.Scene(); this.camera = new T.PerspectiveCamera(FOV, 1, 0.1, 120);
    this.time = 0; this.flashAt = -9; this.nextGlow = 2.5; this.nextArc = 0; this.done = false;
    this.onStrike = this.onFull = () => {};
    this.shared = { noiseT: { value: noiseTexture() }, time: { value: 0 }, flash: { value: [0, 1, 2].map(() => new T.Vector4(0, 1, -1, 0)) } };
    this.world = new T.Group(); this.scene.add(this.world);          // everything that shows in the puddles
    this.#sky(); this.#letters(); this.#ground(); this.#rain(); this.#sparks();
    this.bolts = [];
    this.az = 0; this.azTo = 0;
  }

  #sky() {
    const m = this.sky = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { ...this.shared, inv: { value: new T.Matrix4() }, eye: { value: new T.Vector3() } },
      vertexShader: 'varying vec3 vD; uniform mat4 inv; uniform vec3 eye; void main(){ vec4 w = inv*vec4(position.xy,1.,1.); vD = w.xyz/w.w-eye; gl_Position = vec4(position.xy,1.,1.); }',
      fragmentShader: `varying vec3 vD; ${SKY} void main(){ gl_FragColor = vec4(sky(normalize(vD)),1.); }`,
    }));
    m.frustumCulled = false; m.renderOrder = -10; this.scene.add(m);
  }

  #letters() {
    this.letters = Object.entries(LETTERS).map(([name, outlines], i) => {
      const size = (c) => { let a = 0, p = null, f = null; for (let k = 0; k < c.length;) { const op = c[k++]; const n = { M: 2, L: 2, Q: 4, C: 6 }[op]; const q = [c[k + n - 2], c[k + n - 1]]; if (p) a += p[0] * q[1] - q[0] * p[1]; else f = q; p = q; k += n; } return Math.abs(a + p[0] * f[1] - f[0] * p[1]); };
      const draw = (P, c) => { for (let k = 0; k < c.length;) { const op = c[k++]; if (op === 'M') P.moveTo(c[k++], c[k++]); else if (op === 'L') P.lineTo(c[k++], c[k++]); else if (op === 'Q') P.quadraticCurveTo(c[k++], c[k++], c[k++], c[k++]); else P.bezierCurveTo(c[k++], c[k++], c[k++], c[k++], c[k++], c[k++]); } return P; };
      const [outer, ...holes] = [...outlines].sort((a, b) => size(b) - size(a));
      const shape = draw(new T.Shape(), outer); shape.holes = holes.map((h) => draw(new T.Path(), h));
      const geo = new T.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.02, bevelOffset: -0.014, bevelSegments: 3, curveSegments: 14 });
      const u = { ...this.shared, level: { value: 0 }, heat: { value: 0 }, seed: { value: i * 3.7 }, base: { value: 0 },
        boltP: { value: new T.Vector4(0, 9, 0, 0) }, eye: { value: this.camera.position }, glow: { value: Array(6).fill(0) }, spots: { value: Array.from({ length: 6 }, () => new T.Vector3()) } };
      const mesh = new T.Mesh(geo, new T.ShaderMaterial({
        uniforms: u, side: T.DoubleSide,
        vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vL;
          void main(){ vL = position; vec4 w = modelMatrix*vec4(position,1.); float s = sign(w.y+.0001); s = mat3(modelMatrix)[1][1] < 0. ? -1. : 1.;
            vP = vec3(w.x,w.y*s,w.z); vN = normal; gl_Position = projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying vec3 vP; varying vec3 vN; varying vec3 vL;
          uniform float level, heat, seed; uniform vec4 boltP; uniform vec3 eye; uniform float glow[6]; uniform vec3 spots[6]; ${SKY}
          void main(){
            vec3 N = normalize(vN), V = normalize(eye-vP);
            float grain = texture2D(noiseT, vL.xy*1.7+vL.z+seed).g, fine = texture2D(noiseT, vL.xy*7.+vL.zy*5.).b;
            // cast iron, wet from the rain
            vec3 iron = vec3(.105,.098,.15)*(.72+.6*grain)*(.9+.2*fine);
            vec3 R = reflect(-V,N); R.y = abs(R.y);
            float rim = pow(1.-max(dot(N,V),0.),3.);
            vec3 col = iron*(.75+.5*N.y) + sky(normalize(R+vec3(0.,.02,0.)))*(.05+.5*rim)*(.55+.45*grain);
            col += vec3(1.,.86,.5)*.10*max(-N.z,0.);
            // light from the bolt
            vec3 L = boltP.xyz-vP; float ld = length(L); L /= ld;
            float dif = max(dot(N,L),0.), spec = pow(max(dot(N,normalize(L+V)),0.),30.);
            col += vec3(.82,.84,1.)*boltP.w*(dif*.9+spec*1.4)/(1.+ld*ld*.7);
            // light from the letters that are already charged
            for(int i=0;i<6;i++){ vec3 G = spots[i]-vP; float gd = length(G); col += vec3(1.,.72,.12)*glow[i]*max(dot(N,G/gd),0.)*.32/(1.+gd*gd*2.4); }
            // the charge, filling up from the bottom
            float wob = (texture2D(noiseT, vec2(vL.x*.7+time*.07, time*.05+seed)).r-.5)*.09;
            float edge = level*1.02-vL.y+wob*step(.001,level);
            float inside = smoothstep(-.004,.004,edge);
            vec2 e = vL.xy*vec2(.9,.7)+vec2(seed,-time*.16)+vL.z;
            float a1 = abs(texture2D(noiseT,e*.9+texture2D(noiseT,e*.6+time*.05).g*.35).r-.5), a2 = abs(texture2D(noiseT,e*1.9-time*.05).b-.5);
            float arc = exp(-a1*46.)+.55*exp(-a2*44.);
            vec3 hot = mix(vec3(.98,.70,.02), vec3(1.,.86,.18), .5+.5*N.y+.4*grain) * (.80+.2*max(N.z,0.));
            hot += vec3(1.,.97,.80)*arc*.85;
            hot += vec3(1.,.96,.76)*exp(-max(edge,0.)*38.)*.9;
            col = mix(col, hot, inside);
            col += vec3(1.,.74,.16)*exp(-max(-edge,0.)*13.)*(1.-inside)*step(.001,level)*.55;
            col += vec3(.95,.95,1.)*heat*(.10+.5*rim)*smoothstep(0.,1.,vL.y);
            gl_FragColor = vec4(col,1.);
          }`,
      }));
      this.world.add(mesh);
      return { name, mesh, u, level: 0, to: 0, vel: 0, heat: 0, x: 0, y: 0, hitAt: 0 };
    });
  }

  #ground() {
    this.mirror = null;
    const m = this.ground = new T.Mesh(new T.PlaneGeometry(160, 160), new T.ShaderMaterial({
      uniforms: { ...this.shared, eye: { value: this.camera.position }, mirror: { value: null }, res: { value: new T.Vector2(1, 1) }, glow: { value: Array(6).fill(0) }, spots: { value: Array.from({ length: 6 }, () => new T.Vector3()) } },
      vertexShader: 'varying vec3 vP; void main(){ vec4 w = modelMatrix*vec4(position,1.); vP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec3 vP; uniform vec3 eye; uniform sampler2D mirror; uniform vec2 res; uniform float glow[6]; uniform vec3 spots[6]; ${SKY}
        vec2 ring(vec2 p, float k){                 // little circles where raindrops land
          vec2 c = floor(p*k), f = fract(p*k)-.5; vec4 n = texture2D(noiseT, (c+.5)/256.*7.3);
          float t = fract(time*.9+n.r*7.), r = length(f-(n.gb-.5)*.5), w = sin((r-t*.42)*46.)*exp(-abs(r-t*.42)*30.)*(1.-t);
          return normalize(f+.0001)*w;
        }
        void main(){
          vec3 V = normalize(vP-eye); float far = length(vP-eye);
          float puddle = smoothstep(.36,.62,texture2D(noiseT, vP.xz*.11+.3).g);
          vec2 rip = (texture2D(noiseT, vP.xz*.55+time*.03).gb-.5)*.10+(texture2D(noiseT, vP.xz*2.6-time*.05).gb-.5)*.09*(1.-puddle);
          if(far<9.) rip += (ring(vP.xz,3.1)+ring(vP.xz+3.7,4.3))*.10*(1.-far/9.);
          vec3 R = reflect(V, normalize(vec3(rip.x*.5,1.,rip.y*.5))); R.y = abs(R.y);
          vec4 m = texture2D(mirror, gl_FragCoord.xy/res+rip*vec2(.10,.26)/(1.+far*.12));
          vec3 s = mix(sky(R), m.rgb, m.a);
          float fres = mix(.30,.92,pow(1.-abs(V.y),3.));
          vec3 col = vec3(.055,.052,.085)*(.6+.8*texture2D(noiseT, vP.xz*1.4).b) + s*fres*mix(.42,.95,puddle);
          for(int i=0;i<6;i++){ vec3 G = spots[i]-vP; col += vec3(1.,.66,.08)*glow[i]*.10/(1.+dot(G,G)*2.2); }
          col = mix(col, sky(normalize(vec3(V.x,.006,V.z)))*.80, smoothstep(10.,60.,far));
          gl_FragColor = vec4(col,1.);
        }`,
    }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = -5; this.scene.add(m);
  }

  #rain() {
    const n = 620, pos = [], a = [];
    for (let i = 0; i < n; i++) { const x = rand(-6, 6), y = rand(0, 7), z = rand(-4, 4.5), s = rand(7, 11); for (const e of [0, 1]) { pos.push(x, y, z); a.push(e, s); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('a', new T.Float32BufferAttribute(a, 2));
    this.rainU = { time: this.shared.time, lit: { value: 0 } };
    const l = this.rain = new T.LineSegments(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.rainU,
      vertexShader: 'attribute vec2 a; uniform float time; varying float v; void main(){ vec3 p = position; float y = mod(p.y-time*a.y,7.); p.y = y+a.x*.34; p.x += (7.-p.y)*.10; v = a.x; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }',
      fragmentShader: 'varying float v; uniform float lit; void main(){ gl_FragColor = vec4(.86,.88,1.,(.10+.34*lit)*(1.-v)); }',
    }));
    l.frustumCulled = false; l.visible = !this.calm; this.scene.add(l);
  }

  #sparks() {
    const n = this.nSpark = 150, g = new T.BufferGeometry();
    this.sp = Array.from({ length: n }, () => ({ p: [0, -9, 0], v: [0, 0, 0], life: 0 })); this.spi = 0;
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('life', new T.BufferAttribute(new Float32Array(n), 1));
    this.spark = new T.Points(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { px: { value: 1 } },
      vertexShader: 'attribute float life; varying float l; uniform float px; void main(){ l = life; vec4 m = modelViewMatrix*vec4(position,1.); gl_PointSize = px*(.012+.03*life)/-m.z; gl_Position = projectionMatrix*m; }',
      fragmentShader: 'varying float l; void main(){ float d = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(mix(vec3(1.,.6,.1),vec3(1.,1.,.9),l)*l*smoothstep(1.,.2,d)*1.6,1.); }',
    }));
    this.spark.frustumCulled = false; this.world.add(this.spark);
  }

  // A jagged line from a to b, with side branches. Returns a list of [from, to, thickness, how far along].
  #path(a, b, jag, depth = 6, branch = 0.55, w = 1, from = 0, to = 1) {
    let pts = [a, b];
    for (let i = 0; i < depth; i++) {
      const next = [pts[0]], off = jag / 1.9 ** i;
      for (let k = 1; k < pts.length; k++) { const p = pts[k - 1], q = pts[k]; next.push([(p[0] + q[0]) / 2 + rand(-off, off), (p[1] + q[1]) / 2 + rand(-off, off) * 0.4, (p[2] + q[2]) / 2 + rand(-off, off) * 0.5], q); }
      pts = next;
    }
    const n = pts.length - 1; let out = [];
    for (let k = 0; k < n; k++) out.push([pts[k], pts[k + 1], w * (1 - 0.35 * k / n), from + (to - from) * k / n]);
    if (branch) for (let k = Math.floor(n * 0.12); k < n * 0.8; k++) if (Math.random() < branch * 6 / n) {
      const p = pts[k], left = Math.random() < 0.5 ? -1 : 1, l = rand(0.35, 1.15), t = from + (to - from) * k / n;
      out = out.concat(this.#path(p, [p[0] + left * l * rand(0.5, 1), p[1] - l, p[2] + rand(-0.4, 0.4)], jag * 0.4, 4, branch > 0.3 ? 0.18 : 0, w * 0.42, t, Math.min(1, t + 0.4)));
    }
    return out;
  }

  #bolt(segs, life, strong, colour) {
    const n = segs.length, A = new Float32Array(n * 12), B = new Float32Array(n * 12), D = new Float32Array(n * 16), ix = [];
    segs.forEach(([p, q, w, t], i) => {
      for (let c = 0; c < 4; c++) { A.set(p, (i * 4 + c) * 3); B.set(q, (i * 4 + c) * 3); D.set([c % 2 ? 1 : -1, c < 2 ? 0 : 1, w, t], (i * 4 + c) * 4); }
      const k = i * 4; ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(A, 3)); g.setAttribute('b', new T.BufferAttribute(B, 3)); g.setAttribute('d', new T.BufferAttribute(D, 4)); g.setIndex(ix);
    const u = { grow: { value: 0 }, power: { value: 1 }, aspect: { value: this.W / this.H }, wide: { value: strong }, tint: { value: new T.Vector3(...colour) } };
    const m = new T.Mesh(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: u,
      vertexShader: `attribute vec3 b; attribute vec4 d; uniform float aspect, wide; varying float s; varying float t;
        void main(){ mat4 M = projectionMatrix*modelViewMatrix; vec4 p = M*vec4(position,1.), q = M*vec4(b,1.); vec2 e = q.xy/q.w-p.xy/p.w; e.x *= aspect; e = normalize(e+1e-5);
          vec4 c = d.y<.5?p:q; vec2 o = vec2(-e.y,e.x)*d.x*wide*d.z; o += e*(d.y*2.-1.)*wide*d.z*.35; o.x /= aspect; c.xy += o; s = d.x; t = d.w; gl_Position = c; }`,
      fragmentShader: `varying float s; varying float t; uniform float grow, power; uniform vec3 tint;
        void main(){ if(t>grow) discard; float c = exp(-s*s*46.), h = exp(-s*s*6.)*(1.-s*s); gl_FragColor = vec4((vec3(1.)*c*1.5+tint*h*.55)*power,1.); }`,
    }));
    m.frustumCulled = false; m.renderOrder = 5; this.world.add(m);
    this.bolts.push({ m, u, t: 0, life }); return m;
  }

  // ---- what the page can ask for ----

  /** Send a bolt of lightning into letter number i. */
  strike(i) {
    const L = this.letters[i]; if (!L) return;
    const front = this.rows === 2 && i > 2;                       // bottom row: come down in front of the top row
    const end = [L.x + W * rand(0.3, 0.7), L.y + (front ? rand(0.72, 0.9) : 1.0), front ? DEPTH + 0.03 : DEPTH * 0.5];
    const start = [end[0] + rand(-1.1, 1.1), this.top, front ? DEPTH + rand(0.5, 1) : rand(-1.6, -0.4)];
    this.#bolt(this.#path(start, end, 0.62), this.calm ? 0.9 : 0.62, 0.062, [0.5, 0.46, 1]);
    L.hitAt = this.time + (this.calm ? 0 : 0.07); L.end = end; this.onStrike(i);
  }

  /** Empty every letter again. */
  reset() { for (const L of this.letters) { L.to = 0; } this.done = false; }

  /** Which letter is at this point on the screen? (x and y from 0 to 1) */
  pick(px, py) {
    let best = 0, near = 1e9;
    this.letters.forEach((L, i) => { const p = new T.Vector3(L.x + W / 2, L.y + 0.5, DEPTH).project(this.camera), dx = (p.x + 1) / 2 - px, dy = (1 - p.y) / 2 - py, d = (dx * this.W / this.H) ** 2 + dy ** 2; if (d < near) { near = d; best = i; } });
    return best;
  }

  resize(w, h, dpr, rect) {
    this.W = w; this.H = h; const r = this.renderer; r.setPixelRatio(dpr); r.setSize(w, h, false);
    this.rows = rect.w > rect.h * 1.25 ? 1 : 2;
    const cols = 6 / this.rows, wide = cols * W + (cols - 1) * GAP, tall = this.rows + (this.rows - 1) * GAP;
    this.letters.forEach((L, i) => { L.x = (i % cols) * (W + GAP) - wide / 2; L.y = this.rows === 2 && i < 3 ? 1 + GAP : 0; L.mesh.position.set(L.x, L.y, 0); L.mesh.updateMatrixWorld(); });
    // Fit the letters into the space the page leaves for them, with sky above and puddle below.
    const tan = Math.tan((FOV * Math.PI) / 360), ppm = Math.min(rect.w / (wide * 1.13 + 0.06), rect.h / (tall + (this.rows === 2 ? 0.72 : 1.25)));
    this.dist = h / (2 * tan * ppm); this.shift = [((rect.x + rect.w / 2) / w) * 2 - 1, 1 - ((rect.y + rect.h / 2) / h) * 2]; this.look = tall * 0.5 + (this.rows === 2 ? 0.06 : 0.12);
    this.top = this.rows === 2 ? 4.6 : 4.2;
    this.camera.aspect = w / h;
    const k = 0.5; this.mirror?.dispose(); this.mirror = new T.WebGLRenderTarget(Math.round(w * dpr * k), Math.round(h * dpr * k), { samples: 0 });
    this.ground.material.uniforms.mirror.value = this.mirror.texture; this.ground.material.uniforms.res.value.set(Math.round(w * dpr), Math.round(h * dpr));
    this.spark.material.uniforms.px.value = h * dpr / tan / 2;
  }

  #flash(dir, power) {
    const f = this.shared.flash.value, slot = f.reduce((b, v, i) => (v.w < f[b].w ? i : b), 0);
    // Never brighten the whole sky more than about twice a second.
    if (this.time - this.flashAt < 0.5) power *= 0.18; else this.flashAt = this.time;
    f[slot].set(...dir, 0); f[slot].goal = power; f[slot].rise = true;
  }

  // ---- every frame ----

  update(dt) {
    this.time += dt; if (!this.calm) this.shared.time.value = this.time;
    const S = this.shared, cam = this.camera;
    this.az += (this.azTo - this.az) * (1 - Math.exp(-dt * 3));
    const sway = this.calm ? 0 : Math.sin(this.time * 0.17) * 0.035, az = this.az + sway, el = 0.035;
    cam.position.set(Math.sin(az) * this.dist, this.look * 0.62 + Math.sin(el) * this.dist * 0.2, DEPTH / 2 + Math.cos(az) * this.dist);
    cam.lookAt(0, this.look, DEPTH / 2); cam.updateProjectionMatrix(); cam.projectionMatrix.elements[8] = -this.shift[0]; cam.projectionMatrix.elements[9] = -this.shift[1]; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld();
    this.sky.material.uniforms.inv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); this.sky.material.uniforms.eye.value.copy(cam.position);

    let all = 0;
    this.letters.forEach((L, i) => {
      if (L.hitAt && this.time >= L.hitAt) {
        L.hitAt = 0; L.to = this.levels[i]; L.heat = this.calm ? 0 : 1; this.#burst(L.end);
        const d = [L.end[0] - cam.position.x, this.top - cam.position.y, -this.dist]; if (!this.calm) this.#flash(d, 1);
        for (const M of this.letters) { M.u.boltP.value.set(L.end[0], L.end[1] + 0.25, L.end[2] + 0.35, this.calm ? 0 : 1.7); }
        if (!this.done && this.letters.every((M) => M.to > 0)) { this.done = true; this.onFull(); }
      }
      // Fill up with a small overshoot, like liquid.
      L.vel += ((L.to - L.level) * 34 - L.vel * 7.4) * dt; L.level = Math.max(0, L.level + L.vel * dt); if (this.calm) L.level = L.to;
      L.heat *= Math.exp(-dt * 5.5); L.u.level.value = L.level; L.u.heat.value = L.heat; L.u.boltP.value.w *= Math.exp(-dt * 6.5);
      const g = L.level * 1.1; for (const M of this.letters) { M.u.glow.value[i] = M === L ? 0 : g; M.u.spots.value[i].set(L.x + W / 2, L.y + L.level * 0.5, DEPTH + 0.15); }
      this.ground.material.uniforms.glow.value[i] = g; this.ground.material.uniforms.spots.value[i].set(L.x + W / 2, L.y + 0.2, DEPTH + 0.3);
      all += L.level;
    });

    for (const f of S.flash.value) { if (f.rise) { f.w += (f.goal * 1.08 - f.w) * (1 - Math.exp(-dt * 34)); if (f.w >= f.goal) f.rise = false; } else f.w *= Math.exp(-dt * 3.6); }
    this.rainU.lit.value = Math.min(1, S.flash.value.reduce((a, f) => a + f.w, 0));

    if (!this.calm && this.time > this.nextGlow) { this.nextGlow = this.time + rand(3.5, 7.5); this.#flash([rand(-0.9, 0.9), rand(0.25, 0.8), -1], rand(0.28, 0.5)); }
    if (!this.calm && this.time > this.nextArc) {                 // charged letters crackle now and then
      this.nextArc = this.time + rand(0.12, 0.5); const ready = this.letters.filter((L) => L.level > 0.4);
      if (ready.length) { const L = ready[Math.floor(Math.random() * ready.length)], y = L.y + rand(0.05, L.level), x = L.x + rand(0.05, W - 0.05); this.#bolt(this.#path([x, y, DEPTH + 0.05], [L.x + rand(0, W), Math.max(0.02, y + rand(-0.5, 0.5)), DEPTH + 0.06], 0.09, 4, 0.1), 0.16, 0.012, [1, 0.8, 0.35]); }
    }

    for (const b of this.bolts) { b.t += dt; b.u.grow.value = this.calm ? 1 : clamp(b.t / 0.06); b.u.power.value = b.t < 0.1 ? 1 : Math.max(0, 1 - (b.t - 0.1) / (b.life - 0.1)) ** 1.6; b.u.aspect.value = this.W / this.H; if (b.t > b.life) { this.world.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); } }
    this.bolts = this.bolts.filter((b) => b.t <= b.life);
    this.#moveSparks(dt);
  }

  #burst(at) {
    for (let k = 0; k < (this.calm ? 0 : 46); k++) { const s = this.sp[this.spi++ % this.nSpark], a = rand(0, 6.28), v = rand(0.6, 3.2); s.p = [...at]; s.v = [Math.cos(a) * v * 0.8, rand(0.4, 3.4), Math.abs(Math.sin(a)) * v * 0.7]; s.life = rand(0.6, 1); }
  }

  #moveSparks(dt) {
    const p = this.spark.geometry.attributes.position, l = this.spark.geometry.attributes.life;
    this.sp.forEach((s, i) => {
      if (s.life > 0) { s.life -= dt * 0.95; s.v[1] -= 7.5 * dt; for (let k = 0; k < 3; k++) s.p[k] += s.v[k] * dt; if (s.p[1] < 0.01 && s.v[1] < 0) { s.p[1] = 0.01; s.v[1] *= -0.42; s.v[0] *= 0.6; s.v[2] *= 0.6; } }
      p.setXYZ(i, ...(s.life > 0 ? s.p : [0, -9, 0])); l.setX(i, Math.max(0, s.life));
    });
    p.needsUpdate = l.needsUpdate = true;
  }

  render() {
    const r = this.renderer, s = this.scene;
    // First the reflection: the same letters upside down, into a small picture.
    this.sky.visible = this.ground.visible = false; const rain = this.rain.visible; this.rain.visible = false;
    this.world.scale.y = -1; this.world.updateMatrixWorld(true);
    r.setRenderTarget(this.mirror); r.setClearColor(0x000000, 0); r.clear(); r.render(s, this.camera);
    this.world.scale.y = 1; this.world.updateMatrixWorld(true);
    // Then the real thing.
    r.setRenderTarget(null); this.sky.visible = this.ground.visible = true; this.rain.visible = rain; r.render(s, this.camera);
  }
}
