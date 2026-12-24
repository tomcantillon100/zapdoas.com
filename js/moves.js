// moves.js
// Works out where every joint of the athlete is, for each exercise, at any moment.
//
// Directions here:  x = left/right,  y = up/down,  z = forward/backward.
// (The write-up calls up/down "z" and forward/backward "y", the way the
// accelerometer does. stage.js swaps the names when it draws the graph.)

const PI = Math.PI;

// Bone lengths in metres.
export const BODY = {
  thigh: 0.43, shin: 0.43, ankle: 0.085, hipW: 0.1,
  torso: 0.47, shoulderW: 0.2, upper: 0.27, fore: 0.28, headUp: 0.255, headR: 0.142,
};

// One rep of each exercise: how long it takes, and when in the rep it counts.
export const MOVES = {
  rest:  { time: 4.2, countAt: 2 },
  squat: { time: 2.1, countAt: 0.86 },
  lunge: { time: 2.3, countAt: 0.86 },
  jack:  { time: 1.12, countAt: 0.999 },
  side:  { time: 3.2, countAt: 2 },
  walk:  { time: 3.2, countAt: 2 },
  jump:  { time: 1.9, countAt: 2 },
  wave:  { time: 1.5, countAt: 2 },
};

// ---- small maths helpers ----
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const span = (p, a, b) => clamp((p - a) / (b - a));
// Smooth start and smooth stop.
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
// Curve through two points with a chosen speed at each end.
const hermite = (u, y0, v0, y1, v1) => {
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * v0 + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * v1;
};

const STAND = BODY.ankle + (BODY.thigh + BODY.shin) * 0.985;

// The plain standing pose. Every exercise starts from this and changes parts of it.
// Arms:  raise = how far lifted, plane = 0 sideways / 90° forward,
//        bend = elbow, twist = which way the forearm folds.
const base = () => ({
  hip: [0, STAND, 0], lean: 0.03, roll: 0, turn: 0, nod: 0,
  footL: [0.115, BODY.ankle, 0], footR: [-0.115, BODY.ankle, 0],
  pitchL: 0, pitchR: 0, toeL: 0.16, toeR: 0.16,
  kneeL: [0.12, 0, 1], kneeR: [-0.12, 0, 1],
  armL: { raise: 0.17, plane: 0.15, bend: 0.3, twist: PI / 2 },
  armR: { raise: 0.17, plane: 0.15, bend: 0.3, twist: PI / 2 },
});

function rest(p) {
  const o = base();
  const s = Math.sin(p * 2 * PI);
  o.hip[0] = 0.012 * Math.sin(p * 2 * PI + 1);
  o.hip[1] += 0.004 * s;
  o.lean = 0.035 + 0.012 * s;
  o.armL.raise = o.armR.raise = 0.18 + 0.03 * s;
  o.nod = -0.02 * s;
  return o;
}

function squat(p) {
  const o = base();
  const d = p < 0.5 ? ease(span(p, 0.0, 0.44)) : 1 - ease(span(p, 0.5, 0.92));
  o.hip = [0, mix(STAND - 0.005, 0.485, d), mix(0, -0.25, d)];
  o.lean = mix(0.03, 0.72, d);
  o.nod = mix(0, -0.2, d);
  o.footL = [0.2, BODY.ankle, 0]; o.footR = [-0.2, BODY.ankle, 0];
  o.toeL = o.toeR = 0.36;
  o.kneeL = [0.42, 0, 1]; o.kneeR = [-0.42, 0, 1];
  for (const a of [o.armL, o.armR]) {
    a.raise = mix(0.17, 1.62, d); a.plane = mix(0.15, 1.42, clamp(d * 1.6));
    a.bend = mix(0.3, 0.12, d); a.twist = mix(PI / 2, 0, d);
  }
  return o;
}

function lunge(p, rep) {
  const o = base();
  const down = p < 0.5 ? ease(span(p, 0.02, 0.44)) : 1 - ease(span(p, 0.5, 0.9));
  const step = p < 0.5 ? ease(span(p, 0.0, 0.36)) : 1 - ease(span(p, 0.56, 0.92));
  const lift = 0.13 * Math.sin(PI * (p < 0.5 ? span(p, 0, 0.34) : span(p, 0.58, 0.92)));
  const left = rep % 2 === 0;
  o.hip = [0, mix(STAND, 0.555, down), mix(0, 0.4, step * 0.35 + down * 0.65)];
  o.lean = mix(0.03, 0.09, down);
  const front = [0.115, BODY.ankle + lift, 0.8 * step];
  const heel = down * 1.02;                 // back heel lifts, toes stay put
  const back = [0.115, BODY.ankle + Math.sin(heel) * 0.135, (1 - Math.cos(heel)) * 0.15];
  const fPitch = -0.35 * Math.sin(PI * clamp(step)) * (p < 0.5 ? 1 : 0.4);
  const K = [0.05, 0.35, 1], KB = [0.03, -0.75, 1];
  const mixK = (s, k) => [s * mix(0.12, k[0], down), mix(0, k[1], down), 1];
  if (left) {
    o.footL = front; o.footR = [-back[0], back[1], back[2]];
    o.pitchL = fPitch; o.pitchR = heel; o.kneeL = mixK(1, K); o.kneeR = mixK(-1, KB);
  } else {
    o.footR = [-front[0], front[1], front[2]]; o.footL = back;
    o.pitchR = fPitch; o.pitchL = heel; o.kneeR = mixK(-1, K); o.kneeL = mixK(1, KB);
  }
  o.toeL = o.toeR = mix(0.16, 0.03, down);
  o.turn = (left ? -1 : 1) * 0.16 * down;
  const fwd = left ? o.armR : o.armL, bck = left ? o.armL : o.armR;
  fwd.raise = mix(0.17, 0.95, down); fwd.plane = mix(0.15, 1.45, clamp(down * 1.5));
  fwd.bend = mix(0.3, 1.75, down); fwd.twist = mix(PI / 2, 0.12, down);
  bck.raise = mix(0.17, 0.85, down); bck.plane = mix(0.15, -1.2, clamp(down * 1.5));
  bck.bend = mix(0.3, 1.45, down); bck.twist = mix(PI / 2, PI * 0.96, down);
  return o;
}

function jack(p) {
  const o = base();
  const T = MOVES.jack.time, C = 0.42;       // C = share of each hop spent on the ground
  const hop = p < 0.5 ? 0 : 1, u = (p * 2) % 1;
  const tAir = (1 - C) * T / 2, tGround = C * T / 2, v0 = 9.8 * tAir / 2;
  const go = ease(span(u, C * 0.55, 0.97));
  const open = hop ? 1 - go : go;
  const spread = mix(0.085, 0.4, open);
  const legs = (BODY.thigh + BODY.shin) * 0.975;
  const stand = BODY.ankle + Math.sqrt(legs * legs - (spread - BODY.hipW) ** 2);
  let y = 0, air = 0;
  if (u < C) y = -(v0 * tGround / PI) * Math.sin(PI * u / C);
  else { const t = (u - C) / (1 - C); air = 4 * t * (1 - t); y = (9.8 * tAir * tAir / 8) * air; }
  o.hip = [0, stand + y, 0];
  const fy = BODY.ankle + Math.max(0, y) * 0.96 + 0.018 * Math.sin(PI * clamp(air));
  o.footL = [spread, fy, 0]; o.footR = [-spread, fy, 0];
  o.pitchL = o.pitchR = 0.62 * Math.sqrt(air);
  o.toeL = o.toeR = mix(0.12, 0.42, open);
  o.kneeL = [mix(0.15, 0.5, open), 0, 1]; o.kneeR = [-o.kneeL[0], 0, 1];
  o.lean = 0.05 + (u < C ? 0.015 * Math.sin(PI * u / C) : 0);
  const arm = ease(span(u, C * 0.35, 0.93));
  const up = hop ? 1 - arm : arm;
  for (const a of [o.armL, o.armR]) {
    a.raise = mix(0.24, 2.86, up); a.plane = mix(0.2, 0.05, up);
    a.bend = mix(0.3, 0.42, up) + 0.18 * Math.sin(PI * up); a.twist = mix(PI / 2, 0.05, up);
  }
  return o;
}

// Shuffle to one side and back, then the other (x), or forward and back (z).
function shuffle(p, axis) {
  const o = base();
  const far = axis === 0 ? 0.34 : 0.36;
  const q = Math.floor(p * 4) % 4, u = (p * 4) % 1;
  const from = [0, 1, 0, -1][q] * far, to = [1, 0, -1, 0][q] * far;
  const dir = Math.sign(to - from);
  const a = ease(span(u, 0.0, 0.46)), b = ease(span(u, 0.36, 0.84));
  const la = Math.sin(PI * span(u, 0, 0.46)) * 0.075, lb = Math.sin(PI * span(u, 0.36, 0.84)) * 0.075;
  const leadLeft = axis === 0 ? dir > 0 : q % 2 === 0;
  const L = mix(from, to, leadLeft ? a : b), R = mix(from, to, leadLeft ? b : a);
  o.footL[axis] += L; o.footR[axis] += R;
  o.footL[1] += leadLeft ? la : lb; o.footR[1] += leadLeft ? lb : la;
  o.hip[axis] = (L + R) / 2;
  o.hip[1] -= 0.035 + 0.02 * Math.sin(PI * u);
  o.lean = 0.06 + (axis === 2 ? 0.07 * dir * Math.sin(PI * u) : 0);
  o.roll = axis === 0 ? -0.06 * dir * Math.sin(PI * u) : 0;
  o.armL.bend = o.armR.bend = 0.9; o.armL.raise = o.armR.raise = 0.3;
  return o;
}

function jump(p) {
  const o = base();
  const T = MOVES.jump.time, tAir = 0.46, v0 = 9.8 * tAir / 2;
  const t = p * T, t1 = 0.42, t2 = 0.62, t3 = t2 + tAir, t4 = t3 + 0.2, t5 = t4 + 0.36;
  let y = 0;
  if (t < t1) y = hermite(t / t1, 0, 0, -0.22, 0);
  else if (t < t2) y = hermite((t - t1) / (t2 - t1), -0.22, 0, 0, v0 * (t2 - t1));
  else if (t < t3) { const s = t - t2; y = v0 * s - 4.9 * s * s; }
  else if (t < t4) y = hermite((t - t3) / (t4 - t3), 0, -v0 * (t4 - t3), -0.2, 0);
  else if (t < t5) y = hermite((t - t4) / (t5 - t4), -0.2, 0, 0, 0);
  const crouch = clamp(-y / 0.22), air = clamp(y / 0.25);
  o.hip = [0, STAND + y, -0.09 * crouch];
  o.lean = 0.03 + 0.42 * crouch;
  o.nod = -0.12 * crouch;
  const fy = BODY.ankle + Math.max(0, y);
  o.footL[1] = o.footR[1] = fy; o.pitchL = o.pitchR = 0.7 * Math.sqrt(air);
  // Arms swing back while crouching, then up through the jump.
  const back = t < t1 ? ease(t / t1) : t < t2 ? 1 - ease((t - t1) / (t2 - t1)) : 0;
  const high = t < t3 ? ease(clamp((t - t1 - 0.04) / 0.42)) : 1 - ease(clamp((t - t3) / 0.5));
  for (const a of [o.armL, o.armR]) {
    a.raise = 0.17 + 0.55 * back + 2.3 * high;
    a.plane = 0.15 - 1.4 * back + 1.15 * high;
    a.bend = 0.3 + 0.25 * high; a.twist = mix(PI / 2, 0.1, high);
  }
  return o;
}

function wave(p) {
  const o = rest(p);
  const s = Math.sin(p * 2 * PI);
  o.armL = { raise: 2.25, plane: 0.12, bend: 0.75 + 0.42 * s, twist: 0.0 };
  o.roll = -0.03; o.nod = -0.02;
  return o;
}

const FN = { rest, squat, lunge, jack, side: (p) => shuffle(p, 0), walk: (p) => shuffle(p, 2), jump, wave };
export const target = (move, p, rep = 0) => FN[move](p, rep);

// Blend two target poses, used when switching exercise.
export function blend(a, b, t) {
  if (t >= 1) return b;
  const o = {};
  for (const k in b) {
    const x = a[k], y = b[k];
    if (Array.isArray(y)) o[k] = y.map((v, i) => mix(x[i], v, t));
    else if (typeof y === 'object') { o[k] = {}; for (const j in y) o[k][j] = mix(x[j], y[j], t); }
    else o[k] = mix(x, y, t);
  }
  return o;
}

// Two-bone leg: hip and ankle are known, find the knee.
function knee(h, a, pole) {
  const { thigh: l1, shin: l2 } = BODY;
  let d = sub(a, h), n = len(d);
  const max = (l1 + l2) * 0.9995;
  const dir = norm(d);
  if (n > max) { n = max; a = add(h, mul(dir, n)); }
  const along = (l1 * l1 - l2 * l2 + n * n) / (2 * n);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const side = norm(sub(pole, mul(dir, dot(pole, dir))));
  return [add(add(h, mul(dir, along)), mul(side, out)), a];
}

function arm(sh, s, a, turn) {
  const { raise: r, plane: q, bend: b, twist: w } = a;
  const cr = Math.cos(r), sr = Math.sin(r), cq = Math.cos(q), sq = Math.sin(q);
  const d = [s * sr * cq, -cr, sr * sq], e1 = [s * cr * cq, sr, cr * sq], e2 = [-s * sq, 0, cq];
  const cb = Math.cos(b), sb = Math.sin(b), cw = Math.cos(w), sw = Math.sin(w);
  const f = [0, 1, 2].map((i) => d[i] * cb + (e1[i] * cw + e2[i] * sw) * sb);
  const ct = Math.cos(turn), st = Math.sin(turn);
  const rot = (v) => [v[0] * ct + v[2] * st, v[1], -v[0] * st + v[2] * ct];
  const el = add(sh, mul(rot(d), BODY.upper));
  return [el, add(el, mul(rot(f), BODY.fore))];
}

// Turn a target pose into joint positions.
export function solve(o) {
  const cl = Math.cos(o.lean), sl = Math.sin(o.lean), cr = Math.cos(o.roll), sr = Math.sin(o.roll);
  const ct = Math.cos(o.turn), st = Math.sin(o.turn);
  const rot = (v) => {                       // lean, then roll, then turn
    let [x, y, z] = v;
    [y, z] = [y * cl - z * sl, y * sl + z * cl];
    [x, y] = [x * cr - y * sr, x * sr + y * cr];
    return [x * ct + z * st, y, -x * st + z * ct];
  };
  const up = rot([0, 1, 0]), right = rot([1, 0, 0]), fwd = rot([0, 0, 1]);
  const hip = o.hip, neck = add(hip, mul(up, BODY.torso));
  const headDir = norm(add(mul(up, 0.55), [0, 0.45, 0]));
  const head = add(neck, mul(headDir, BODY.headUp));
  const shL = add(neck, add(mul(right, BODY.shoulderW), mul(up, -0.035)));
  const shR = add(neck, add(mul(right, -BODY.shoulderW), mul(up, -0.035)));
  const [elL, wrL] = arm(shL, 1, o.armL, o.turn), [elR, wrR] = arm(shR, -1, o.armR, o.turn);
  const hiL = add(hip, [BODY.hipW, 0, 0]), hiR = add(hip, [-BODY.hipW, 0, 0]);
  const [knL, anL] = knee(hiL, o.footL, o.kneeL), [knR, anR] = knee(hiR, o.footR, o.kneeR);
  const chest = add(hip, rot([0.095, BODY.torso * 0.66, 0.12]));
  return { hip, neck, head, shL, shR, elL, elR, wrL, wrR, hiL, hiR, knL, knR, anL, anR, chest,
    up, right, fwd, nod: o.nod + o.lean * 0.45, turn: o.turn,
    pitchL: o.pitchL, pitchR: o.pitchR, toeL: o.toeL, toeR: o.toeR };
}
