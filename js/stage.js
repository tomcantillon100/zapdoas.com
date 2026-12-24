// stage.js
// The 3D scene: the athlete, the light-up floor and the camera.

import * as T from './lib/three.min.js';
import { MOVES, BODY, target, blend, solve } from './moves.js';
import { DIGITS, ICONS } from './leds.js';

export const GROUND = '#3f78a8';           // must match --steel in site.css
const WHITE = 0xf6f8fa;

// Floor layout, in metres. The athlete stands at 0,0 behind the lights.
const PITCH = [0.41, 0.44], LAMP = [0.165, 0.178], FIRST_ROW = 0.52;
const SLAB = { x0: -1.13, x1: 1.13, z0: -0.44, z1: FIRST_ROW + PITCH[1] * 4 + 0.54 };

const COPIES = 46;                          // how many past poses can trail behind
const STEP = 0.07;                          // seconds between them
const TRAIL_SPEED = 2.1;                    // how fast they drift back, metres a second

// Camera set-ups. az/el = angle round and up, at = what it looks at,
// box = how much room (metres) must fit inside the empty space the page leaves for it.
// "tall" values are used instead on phones held upright.
export const VIEWS = {
  hero:    { az: -0.55, el: 0.42, at: [0, 0.62, 0.35], box: [3.6, 3.5], trail: 1, tall: { az: 0.46, el: 0.5, at: [0.02, 0.52, 0.72], box: [2.6, 3.0] } },
  side:    { az: 0.5,   el: 0.3,  at: [0, 0.8, 0.4],   box: [2.9, 2.9], trail: 0 },
  axes:    { az: -0.62, el: 0.4,  at: [0, 0.85, 0.35], box: [3.1, 3.0], trail: 0 },
  pattern: { az: -0.86, el: 0.3,  at: [0, 0.9, -0.6],  box: [3.7, 3.0], trail: 1, tall: { az: -0.62, el: 0.36, at: [-0.25, 0.95, -0.5], box: [2.7, 3.0] } },
  pocket:  { az: 0.38,  el: 0.12, at: [0.06, 1.24, 0.1], box: [0.95, 1.1], trail: 0 },
  finale:  { az: 0.16,  el: 0.42, at: [0, 0.6, 0.8],   box: [2.6, 3.1], trail: 0 },
};
const FOV = 26;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// Moves a number towards its goal smoothly, with no overshoot.
class Glide {
  constructor(v, speed = 4.2) { this.v = v; this.to = v; this.vel = 0; this.speed = speed; }
  jump(v) { this.v = this.to = v; this.vel = 0; }
  step(dt) {
    const w = this.speed, x = this.v - this.to, e = Math.exp(-w * dt), k = (this.vel + w * x) * dt;
    this.v = this.to + (x + k) * e; this.vel = (this.vel - w * k) * e;
    return this.v;
  }
}

// A limb: two balls of different size with a smooth skin between them.
// y runs from -n/2 (radius r0) to +n/2 (radius r1).
function limb(n, r0, r1, fine = true) {
  const S = fine ? 8 : 4;
  const tilt = Math.asin((r0 - r1) / n), pts = [];
  for (let i = 0; i <= S; i++) { const a = -Math.PI / 2 + (tilt + Math.PI / 2) * (i / S); pts.push([r0 * Math.cos(a), -n / 2 + r0 * Math.sin(a), a]); }
  for (let i = 0; i <= S; i++) { const a = tilt + (Math.PI / 2 - tilt) * (i / S); pts.push([r1 * Math.cos(a), n / 2 + r1 * Math.sin(a), a]); }
  return spin(pts, fine ? 20 : 10);
}

// Spin a profile of [radius, height, normal angle] round the y axis.
function spin(pts, R) {
  const pos = [], nor = [], idx = [];
  for (const [r, y, a] of pts) for (let k = 0; k <= R; k++) {
    const t = (k / R) * Math.PI * 2, c = Math.cos(t), z = Math.sin(t);
    pos.push(r * c, y, r * z); nor.push(Math.cos(a) * c, Math.sin(a), Math.cos(a) * z);
  }
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < R; k++) { const a = i * (R + 1) + k, b = a + R + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

function torsoGeometry(fine = true) {
  // A rounded block, wide at the shoulders and narrower at the hips.
  const h = BODY.torso, rows = [], R = fine ? 40 : 18, N = fine ? 5 : 2, pow = 2 / 2.5;
  const prof = [[-0.09, 0.118, 0.088], [0.0, 0.158, 0.108], [0.12, 0.158, 0.108], [0.26, 0.178, 0.118], [h - 0.1, 0.214, 0.126], [h - 0.03, 0.2, 0.108], [h + 0.022, 0.13, 0.066]];
  // Smooth curve through the widths above.
  const curve = (i, k, t) => { const g = (n) => prof[Math.max(0, Math.min(prof.length - 1, n))][k]; const [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)]; return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); };
  for (let i = 0; i < prof.length - 1; i++) for (let n = 0; n < N; n++) rows.push([curve(i, 0, n / N), curve(i, 1, n / N), curve(i, 2, n / N)]);
  rows.push(prof[prof.length - 1]);
  const pos = [], idx = [];
  for (const [y, w, d] of rows) for (let k = 0; k < R; k++) {
    const a = (k / R) * Math.PI * 2, c = Math.cos(a), z = Math.sin(a);
    pos.push(Math.sign(c) * Math.abs(c) ** pow * w, y, Math.sign(z) * Math.abs(z) ** pow * d);
  }
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < R; k++) { const a = i * R + k, b = i * R + (k + 1) % R; idx.push(a, a + R, b, b, a + R, b + R); }
  const lo = pos.length / 3; pos.push(0, rows[0][0] - 0.03, 0); pos.push(0, rows[rows.length - 1][0] + 0.02, 0);
  const top = (rows.length - 1) * R;
  for (let k = 0; k < R; k++) idx.push(lo, k, (k + 1) % R, lo + 1, top + (k + 1) % R, top + k);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class Stage {
  constructor(canvas, { still = false } = {}) {
    this.canvas = canvas; this.still = still;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true, stencil: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = T.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(FOV, 1, 0.1, 60);

    this.move = 'rest'; this.phase = 0; this.rep = 0; this.from = null; this.mixT = 1;
    this.count = 0; this.goal = 8; this.mode = 'idle'; this.wait = 0; this.queue = [];
    this.past = []; this.sampleT = 0; this.time = 0;
    this.trace = []; this.last = [];
    this.lit = new Float32Array(25); this.want = new Float32Array(25); this.waves = [];
    this.onCount = this.onMove = this.onDone = this.onFrame = () => {};

    this.#lights(); this.#floor(); this.#athlete(); this.#arrows();
    this.cam = {}; for (const k of ['az', 'el', 'x', 'y', 'z', 'ppm', 'sx', 'sy', 'trail']) this.cam[k] = new Glide(0, 3.4);
    this.drag = new Glide(0, 5); this.bounce = new Glide(0, 9);
    this.view = 'hero'; this.show(DIGITS[0]);
  }

  #lights() {
    const s = this.scene;
    s.add(new T.HemisphereLight(0xffffff, 0x5c93c2, 1.75));
    const key = this.key = new T.DirectionalLight(0xffffff, 1.9);
    key.position.set(2.3, 4.6, 3.1); key.target.position.set(0, 0.7, 0);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -1.8, right: 1.8, top: 1.8, bottom: -1.8, near: 1, far: 11 });
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; key.shadow.radius = 5;
    s.add(key, key.target);
    const rim = new T.DirectionalLight(0xffffff, 1.1); rim.position.set(-3.2, 2.2, -3.4); s.add(rim);
  }

  #floor() {
    const w = SLAB.x1 - SLAB.x0, d = SLAB.z1 - SLAB.z0, cz = (SLAB.z0 + SLAB.z1) / 2;
    const body = new T.Mesh(new T.RoundedBoxGeometry(w, 0.1, d, 3, 0.05), new T.MeshLambertMaterial({ color: 0x050505 }));
    body.position.set(0, -0.051, cz); this.scene.add(body);

    // The floor is polished, so the athlete shows in it faintly. This marks out where:
    // it cuts a window in the board, and the upside-down copy is only drawn inside it.
    const hole = new T.Mesh(new T.PlaneGeometry(w, d), new T.ShaderMaterial({
      uniforms: { size: { value: new T.Vector2(w, d) } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 p; uniform vec2 size;
        void main(){ vec2 d = abs(p)-size*.5+.06; if(length(max(d,0.))+min(max(d.x,d.y),0.) > .045) discard; gl_FragColor = vec4(0.,0.,0.,1.); gl_FragDepth = 1.; }`,
      depthFunc: T.AlwaysDepth, stencilWrite: true, stencilRef: 1, stencilFunc: T.AlwaysStencilFunc, stencilZPass: T.ReplaceStencilOp,
    }));
    hole.rotation.x = -Math.PI / 2; hole.position.set(0, 0.0004, cz); hole.renderOrder = -9; this.scene.add(hole);
    body.renderOrder = -10;

    // The lights are drawn in one go by a small shader.
    this.floorU = { lit: { value: this.lit }, size: { value: new T.Vector2(w, d) }, feet: { value: new T.Vector3(0, 0, 0) } };
    const top = new T.Mesh(new T.PlaneGeometry(w, d), new T.ShaderMaterial({
      uniforms: this.floorU, transparent: true,
      vertexShader: 'varying vec2 p; uniform vec2 size; void main(){ p = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `
        varying vec2 p; uniform vec2 size; uniform float lit[25]; uniform vec3 feet;
        float box(vec2 q, vec2 b, float r){ vec2 d = abs(q)-b+r; return length(max(d,0.))+min(max(d.x,d.y),0.)-r; }
        float on(int c, int r){ if(c<0||c>4||r<0||r>4) return 0.; return lit[r*5+c]; }
        void main(){
          float aa = fwidth(p.x)*1.1+fwidth(p.y)*.5;
          float edge = box(p, size*.5-.012, .045), solid = .8;
          vec2 g = vec2(p.x, -p.y - (${(-cz).toFixed(4)}) - ${FIRST_ROW.toFixed(4)});   // g.y grows towards the viewer
          vec2 pitch = vec2(${PITCH[0]}, ${PITCH[1]});
          vec2 cell = vec2(g.x/pitch.x+2., g.y/pitch.y);
          ivec2 id = ivec2(floor(cell+.5));
          vec3 col = vec3(.012);
          // soft sheen from the studio lights
          col += .05*smoothstep(1.9,.0,length((p-vec2(-.5,.9))*vec2(1.,.75)));
          // light spilling out of nearby lamps
          float spill = 0.;
          for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
            ivec2 n = id+ivec2(i,j); float b = on(n.x,n.y);
            vec2 q = (cell-vec2(n))*pitch;
            float dd = max(box(q, vec2(${LAMP}), .06),0.);
            spill += b*exp(-dd*13.);
          }
          col += vec3(1.,.09,.03)*spill*.34;
          // the lamp in this cell
          if(id.x>=0&&id.x<5&&id.y>=0&&id.y<5){
            float b = on(id.x,id.y);
            vec2 q = (cell-vec2(id))*pitch;
            float d = box(q, vec2(${LAMP}), .06);
            float m = smoothstep(aa,-aa,d);
            vec2 h = q/vec2(${LAMP}); float core = exp(-dot(h,h)*1.5);
            vec3 off = vec3(.085,.022,.02)+vec3(.05,.03,.03)*smoothstep(-.02,.0,d)*step(q.y,-.0);
            vec3 onc = mix(vec3(1.,.1,.045), vec3(1.,.55,.38), core*.95);
            col = mix(col, mix(off, onc, clamp(b,0.,1.)), m); solid = mix(solid, .9+.1*clamp(b,0.,1.), m);
          }
          // gold contact strip along the front edge
          float s = -p.y-size.y*.5+.16;
          vec2 k = vec2(mod(p.x+.08,.16)-.08, s-.055);
          float gm = smoothstep(aa,-aa, box(k, vec2(.052,.075), .014))*step(abs(p.x),1.05);
          col = mix(col, vec3(.86,.62,.2)*(.82+.35*smoothstep(-.1,.1,k.y)), gm);
          gl_FragColor = vec4(col, smoothstep(aa,-aa,edge)*max(solid, gm));
        }`,
    }));
    top.rotation.x = -Math.PI / 2; top.position.set(0, 0.0005, cz); this.scene.add(top);

    // Soft shadow under the floor.
    const pad = 1.1;
    const sh = new T.Mesh(new T.PlaneGeometry(w + pad * 2, d + pad * 2), new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { size: { value: new T.Vector2(w, d) } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 p; uniform vec2 size;
        float box(vec2 q, vec2 b, float r){ vec2 d = abs(q)-b+r; return length(max(d,0.))+min(max(d.x,d.y),0.)-r; }
        void main(){ float d = box(p-vec2(-.05,-.1), size*.5-.1, .2); float a = exp(-max(d,0.)*4.2)*.42*smoothstep(1.05,.4,d); gl_FragColor = vec4(.02,.07,.13,a); }`,
    }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(0, -0.11, cz); sh.renderOrder = -2; this.scene.add(sh);
  }

  #athlete() {
    const shapes = (fine) => {
      const head = new T.SphereGeometry(BODY.headR, fine ? 32 : 14, fine ? 24 : 10); head.scale(0.96, 1.06, 1);
      const foot = new T.RoundedBoxGeometry(0.125, 0.105, 0.29, fine ? 5 : 2, 0.05); foot.translate(0, -0.034, 0.066);
      return [
        [head, 1], [torsoGeometry(fine), 1],
        [limb(BODY.upper, 0.07, 0.056, fine), 2], [limb(BODY.fore, 0.056, 0.053, fine), 2],
        [limb(BODY.thigh, 0.097, 0.077, fine), 2], [limb(BODY.shin, 0.077, 0.061, fine), 2], [foot, 2],
      ];
    };
    const g = new T.Color(GROUND); g.convertLinearToSRGB();
    const ground = `vec3(${g.r.toFixed(4)},${g.g.toFixed(4)},${g.b.toFixed(4)})`;

    // The athlete, lit red from below by the floor.
    this.warm = { value: 0 };
    const mat = new T.MeshStandardMaterial({ color: WHITE, roughness: 0.62, metalness: 0 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.warm = this.warm;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix*vec4(position,1.)).xyz; vWN = mat3(modelMatrix)*normal;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform float warm;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          vec3 toL = vec3(0.,.02,1.15)-vWP; float far = length(toL*vec3(.7,1.,.8));
          float red = warm*clamp(dot(normalize(vWN), normalize(toL))*.75+.32,0.,1.)*exp(-far*1.45)*3.1;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.,.2,.13)*(.55+.6*gl_FragColor.r), clamp(red,0.,.92));`);
    };
    this.live = [];
    for (const [geo, n] of shapes(true)) for (let k = 0; k < n; k++) {
      const m = new T.Mesh(geo, mat); m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
      this.scene.add(m); this.live.push(m);
    }

    // The upside-down copy for the polished floor, getting darker further from it.
    const shine = new T.MeshLambertMaterial({ color: WHITE, stencilWrite: true, stencilRef: 1, stencilFunc: T.EqualStencilFunc });
    shine.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDeep;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeep = -(modelMatrix*vec4(position,1.)).y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDeep;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          gl_FragColor.rgb *= mix(vec3(1.,.32,.24), vec3(.8,.85,.9), clamp(vDeep*1.1,0.,1.)) * exp(-max(vDeep,0.)*1.05);`);
    };
    this.flip = this.live.map((m) => { const c = new T.Mesh(m.geometry, shine); c.matrixAutoUpdate = false; c.frustumCulled = false; c.renderOrder = -8; this.scene.add(c); return c; });
    this.mirror = new T.Matrix4().makeScale(1, -1, 1);

    // Copies of past poses, fading into the background.
    const ghost = new T.MeshLambertMaterial({ color: WHITE });
    ghost.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFade; varying float vFade;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, ${ground}, vFade);`);
    };
    this.parts = shapes(false).map(([geo, n]) => {
      const mesh = new T.InstancedMesh(geo, ghost, n * COPIES), fade = new T.InstancedBufferAttribute(new Float32Array(n * COPIES), 1);
      fade.setUsage(T.DynamicDrawUsage); geo.setAttribute('aFade', fade);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.frustumCulled = false; mesh.visible = false; this.scene.add(mesh);
      return { mesh, fade, n };
    });

    // The device in the breast pocket, and the pocket itself.
    const dev = this.device = new T.Group();
    const board = new T.Mesh(new T.RoundedBoxGeometry(0.098, 0.088, 0.016, 3, 0.007), new T.MeshLambertMaterial({ color: 0x050505 }));
    const c = document.createElement('canvas'); c.width = c.height = 128; this.devCtx = c.getContext('2d');
    this.devTex = new T.CanvasTexture(c); this.devTex.colorSpace = T.SRGBColorSpace; this.devTex.anisotropy = 4;
    const face = new T.Mesh(new T.PlaneGeometry(0.07, 0.07), new T.MeshBasicMaterial({ map: this.devTex })); face.position.z = 0.0085;
    dev.add(board, face); this.scene.add(dev);
    const pk = this.pocket = new T.Mesh(new T.RoundedBoxGeometry(0.128, 0.092, 0.03, 4, 0.014), new T.MeshStandardMaterial({ color: 0xe9eef3, roughness: 0.7 }));
    pk.castShadow = pk.receiveShadow = true; this.scene.add(pk);
  }

  #arrows() {
    const make = (color) => {
      const g = new T.Group(), m = new T.MeshBasicMaterial({ color, transparent: true, opacity: 0 });
      const bar = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 1, 12), m);
      const tip = new T.ConeGeometry(0.075, 0.17, 20);
      const a = new T.Mesh(tip, m), b = new T.Mesh(tip, m); b.rotation.z = Math.PI;
      g.add(bar, a, b); g.userData = { bar, a, b, m, on: new Glide(0, 6) }; this.scene.add(g); return g;
    };
    this.arrows = { x: make(0xe9b949), y: make(0xff4a38), z: make(0xffffff) };
    const set = (g, n, pos, rot) => { const u = g.userData; u.bar.scale.y = n - 0.2; u.a.position.y = n / 2 - 0.085; u.b.position.y = -n / 2 + 0.085; g.position.set(...pos); g.rotation.set(...rot); };
    set(this.arrows.x, 1.9, [0, 0.05, 0.3], [0, 0, Math.PI / 2]);
    set(this.arrows.y, 1.9, [0.62, 0.05, 0.42], [Math.PI / 2, 0, 0]);
    set(this.arrows.z, 1.95, [-0.68, 1.05, 0], [0, 0, 0]);
    this.axis = null;
  }

  // ---- what the page can ask for ----

  /** Light the floor with a 5x5 pattern. */
  show(cells) { for (let i = 0; i < 25; i++) this.want[i] = cells[i]; }

  /** Start doing an exercise. reps = how many before resting (0 = keep going). */
  start(move, reps = 8, countIn = false) {
    this.goal = reps; this.count = 0; this.rep = 0; this.onCount(0);
    if (countIn) { this.mode = 'countin'; this.next = move; this.wait = 0; this.tick = 0; this.#to('rest'); return; }
    this.mode = 'set'; this.show(DIGITS[0]); this.#to(move);
  }

  /** Stop and stand still. The count stays where it is. */
  stop(move = 'rest') { this.mode = 'idle'; this.#to(move); }

  #to(move) {
    if (move === this.move) return;
    this.from = this.pose; this.mixT = 0; this.move = move; this.phase = 0; this.counted = false; this.onMove(move);
  }

  ripple(x, z, power = 1) { this.waves.push({ x, z, t: 0, power }); }

  setAxis(a) { this.axis = a; }

  setView(name, rect, now = false) {
    const { W, H } = this, base = VIEWS[name], v = H > W ? { ...base, ...base.tall } : base;
    this.view = name; this.rect = rect;
    const ppm = Math.min(rect.h / v.box[1], rect.w / v.box[0]);
    const goal = { az: v.az, el: v.el, x: v.at[0], y: v.at[1], z: v.at[2], ppm: Math.log(ppm), trail: v.trail,
      sx: ((rect.x + rect.w / 2) / W) * 2 - 1, sy: 1 - ((rect.y + rect.h / 2) / H) * 2 };
    for (const k in goal) now ? this.cam[k].jump(goal[k]) : (this.cam[k].to = goal[k]);
  }

  resize(w, h, dpr) {
    this.W = w; this.H = h; this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
  }

  /** Where a 3D point lands on the screen, in CSS pixels. */
  project(x, y, z) { const p = new T.Vector3(x, y, z).project(this.camera); return [(p.x + 1) / 2 * this.W, (1 - p.y) / 2 * this.H]; }

  // ---- every frame ----

  update(dt) {
    this.time += dt;
    this.#sets(dt); this.#pose(dt); this.#trail(dt); this.#lamps(dt); this.#camera(dt);
    for (const k in this.arrows) {
      const u = this.arrows[k].userData; u.on.to = this.axis ? (this.axis === k ? 1 : 0.16) : 0; const o = u.on.step(dt);
      u.m.opacity = o; this.arrows[k].visible = o > 0.01; const s = 0.75 + 0.75 * o; u.bar.scale.x = u.bar.scale.z = s; u.a.scale.setScalar(s * 0.9); u.b.scale.setScalar(s * 0.9);
    }
    this.onFrame(this);
  }

  #sets(dt) {
    if (this.mode === 'countin') {
      this.wait -= dt;
      if (this.wait <= 0) {
        const n = 3 - this.tick++;
        if (n > 0) { this.show(DIGITS[n]); this.ripple(0, 1.5, 0.9); this.wait = 0.62; }
        else { this.mode = 'set'; this.show(DIGITS[0]); this.#to(this.next); }
      }
    } else if (this.mode === 'finish') {
      this.wait -= dt;
      if (this.wait <= 0) { this.mode = 'idle'; this.count = 0; this.show(DIGITS[0]); this.ripple(0, 1.5, 1.2); this.onCount(0); this.onDone(); }
    }
  }

  #pose(dt) {
    const m = MOVES[this.move], before = this.phase;
    this.phase += dt / m.time;
    const counts = this.mode === 'set' && m.countAt < 1;
    if (counts && before < m.countAt && this.phase >= m.countAt) {
      this.count++; this.show(DIGITS[Math.min(9, this.count)]); this.ripple(0, 0.1, 1); this.onCount(this.count); this.bounce.vel = 1;
      if (this.goal && this.count >= this.goal) this.ending = true;
    }
    if (this.move === 'jack' && Math.floor(before * 2) < 1 && this.phase >= 0.5) { this.ripple(-0.4, 0, 0.55); this.ripple(0.4, 0, 0.55); }
    if (this.phase >= 1) {
      this.phase %= 1; this.rep++;
      if (this.ending) { this.ending = false; this.mode = 'finish'; this.wait = 1.1; this.#to('rest'); }
    }
    const goal = target(this.move, this.phase, this.rep);
    this.mixT = Math.min(1, this.mixT + dt / 0.42);
    const e = this.mixT * this.mixT * (3 - 2 * this.mixT);
    this.pose = this.from && this.mixT < 1 ? blend(this.from, goal, e) : goal;
    const j = this.joints = solve(this.pose);

    // What the sensor in the pocket would feel: how the movement is changing, on each axis.
    this.last.push({ t: this.time, p: j.chest }); if (this.last.length > 3) this.last.shift();
    if (this.last.length === 3) {
      const [a, b, c] = this.last, h1 = b.t - a.t || 1e-3, h2 = c.t - b.t || 1e-3;
      const acc = [0, 1, 2].map((i) => clamp(2 * ((c.p[i] - b.p[i]) / h2 - (b.p[i] - a.p[i]) / h1) / (h1 + h2), -26, 26));
      const f = 1 - Math.exp(-dt * 22), s = this.sense || (this.sense = [0, 0, 0]);
      for (let i = 0; i < 3; i++) s[i] += (acc[i] - s[i]) * f;
      this.trace.push({ t: this.time, x: s[0], y: s[2], z: s[1] });      // y and z named the way the write-up names them
      while (this.trace.length && this.trace[0].t < this.time - 6) this.trace.shift();
    }
  }

  #place(j, out) {
    const V = this.V || (this.V = { a: new T.Vector3(), b: new T.Vector3(), c: new T.Vector3(), up: new T.Vector3(0, 1, 0), q: new T.Quaternion(), one: new T.Vector3(1, 1, 1), e: new T.Euler(), m: new T.Matrix4() });
    const bone = (m, p, q) => { V.a.set(...p); V.b.set(...q); V.c.subVectors(V.b, V.a).normalize(); V.q.setFromUnitVectors(V.up, V.c); V.a.add(V.b).multiplyScalar(0.5); m.compose(V.a, V.q, V.one); };
    const foot = (m, p, pitch, yaw) => { V.e.set(pitch, yaw, 0, 'YXZ'); V.q.setFromEuler(V.e); m.compose(V.a.set(...p), V.q, V.one); };
    V.e.set(j.nod, j.turn * 0.4, 0, 'YXZ'); V.q.setFromEuler(V.e); out[0].compose(V.a.set(...j.head), V.q, V.one);
    out[1].makeBasis(V.a.set(...j.right), V.b.set(...j.up), V.c.set(...j.fwd)).setPosition(...j.hip);
    bone(out[2], j.shL, j.elL); bone(out[3], j.shR, j.elR); bone(out[4], j.elL, j.wrL); bone(out[5], j.elR, j.wrR);
    bone(out[6], j.hiL, j.knL); bone(out[7], j.hiR, j.knR); bone(out[8], j.knL, j.anL); bone(out[9], j.knR, j.anR);
    foot(out[10], j.anL, j.pitchL, j.toeL); foot(out[11], j.anR, j.pitchR, -j.toeR);
    return out;
  }

  #trail(dt) {
    if (!this.mats) { this.mats = Array.from({ length: 12 }, () => new T.Matrix4()); this.zero = new T.Matrix4().makeScale(0, 0, 0); }
    this.#place(this.joints, this.mats);
    this.sampleT += dt;
    if (this.sampleT >= STEP) {
      this.sampleT %= STEP;
      const s = this.past.length >= COPIES ? this.past.pop() : { m: Array.from({ length: 12 }, () => new T.Matrix4()) };
      for (let i = 0; i < 12; i++) s.m[i].copy(this.mats[i]); s.age = this.sampleT; this.past.unshift(s);
    }
    for (let i = 0; i < 12; i++) { this.live[i].matrix.copy(this.mats[i]); this.live[i].matrixWorldNeedsUpdate = true; this.flip[i].matrix.multiplyMatrices(this.mirror, this.mats[i]); this.flip[i].matrixWorldNeedsUpdate = true; }
    const on = this.cam.trail.v, span = COPIES * STEP, M = this.tmp || (this.tmp = new T.Matrix4());
    let id = 0;
    for (const p of this.parts) {
      p.mesh.visible = on > 0.02;
      if (p.mesh.visible) {
        // Oldest first, so nearer copies are drawn over the ones behind.
        for (let c = 0; c < COPIES; c++) {
          const s = this.past[c], slot = (COPIES - 1 - c) * p.n;
          for (let k = 0; k < p.n; k++) {
            if (!s) { p.mesh.setMatrixAt(slot + k, this.zero); continue; }
            M.copy(s.m[id + k]); M.elements[14] -= 0.16 + s.age * TRAIL_SPEED; p.mesh.setMatrixAt(slot + k, M);
            p.fade.array[slot + k] = clamp(1 - on * 0.62 * (1 - s.age / span) ** 1.15);
          }
        }
        p.mesh.instanceMatrix.needsUpdate = true; p.fade.needsUpdate = true;
      }
      id += p.n;
    }
    for (const s of this.past) s.age += dt;

    // Pocket and device ride on the chest.
    const j = this.joints, m = this.tmp.makeBasis(new T.Vector3(...j.right), new T.Vector3(...j.up), new T.Vector3(...j.fwd)).setPosition(...j.hip);
    const local = (o, x, y, z, tilt) => { o.matrixAutoUpdate = false; o.matrix.copy(m).multiply(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(tilt, 0.16, 0)), new T.Vector3(1, 1, 1))); };
    local(this.device, 0.1, 0.348, 0.121, -0.02); local(this.pocket, 0.1, 0.287, 0.109, -0.02);
  }

  #lamps(dt) {
    for (const w of this.waves) w.t += dt;
    this.waves = this.waves.filter((w) => w.t < 1.3);
    let sum = 0;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      const i = r * 5 + c, x = (c - 2) * PITCH[0], z = FIRST_ROW + r * PITCH[1];
      let b = this.want[i];
      for (const w of this.waves) { const d = Math.hypot(x - w.x, z - w.z), f = (d - 3.4 * w.t) / 0.34; b += 0.5 * w.power * Math.exp(-f * f) * Math.exp(-w.t * 2.2); }
      this.lit[i] += (b - this.lit[i]) * (1 - Math.exp(-dt * (b > this.lit[i] ? 30 : 12)));
      sum += clamp(this.lit[i]) * Math.exp(-r * 0.45);
    }
    this.warm.value = clamp(sum * 0.16, 0, 1);
    const g = this.devCtx;                       // the little screen shows the same number
    g.fillStyle = '#050505'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 25; i++) { const b = clamp(this.lit[i]); g.fillStyle = `rgb(${40 + 215 * b},${12 + 60 * b},${10 + 40 * b})`; g.beginPath(); g.arc(20 + (i % 5) * 22, 20 + Math.floor(i / 5) * 22, 5 + 3 * b, 0, 7); g.fill(); }
    this.devTex.needsUpdate = true;
  }

  #camera(dt) {
    const c = this.cam; for (const k in c) c[k].step(dt); this.drag.step(dt);
    const cam = this.camera, az = c.az.v + this.drag.v, el = c.el.v, tan = Math.tan((FOV * Math.PI) / 360);
    const dist = this.H / (2 * tan * Math.exp(c.ppm.v));
    cam.position.set(c.x.v + dist * Math.sin(az) * Math.cos(el), c.y.v + dist * Math.sin(el), c.z.v + dist * Math.cos(az) * Math.cos(el));
    cam.lookAt(c.x.v, c.y.v, c.z.v); cam.near = Math.max(0.05, dist - 9); cam.far = dist + 14; cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8] = -c.sx.v; cam.projectionMatrix.elements[9] = -c.sy.v;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
