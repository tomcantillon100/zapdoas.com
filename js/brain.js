// brain.js
// A very small AI. It looks at the last 1.2 seconds of movement and guesses the exercise.
//
// The numbers below were learned from 3,200 short clips of this page's own animated athlete,
// at different speeds and with some shake added. It got all 1,200 test clips right, but an
// animation is much tidier than a person, and it has not been tried on real people.

export const NAMES = ['rest', 'squat', 'lunge', 'jack'];
const WINDOW = 1.2;
const MIDDLE = [0.158, 0.323, 0.325, 1.851, 0.478, 0.782, 0.718, 2.273, 1.232, 1.582, 1.465, 3.047];
const SPREAD = [0.081, 0.169, 0.168, 0.644, 0.329, 0.428, 0.41, 0.549, 0.876, 1.015, 0.844, 1.161];
const WEIGHTS = [                       // one row for each exercise, last number is its head start
  [0.2, 0.07, 0.29, 0.07, -1.19, -0.49, -1, -0.04, -1.49, -1.36, -1.81, -0.7, -2.09],
  [0.06, 0.1, 0.01, 0.53, -0.12, -0.12, -0.27, -1.44, 0.31, 0.62, 1.6, -0.71, 3.36],
  [-0.12, -0.12, -0.16, -0.46, 2.1, 1.12, 1.59, 0.38, -0.99, -1.27, -1.1, -1.08, 0.32],
  [-0.14, -0.06, -0.13, -0.15, -0.79, -0.51, -0.31, 1.11, 2.17, 2.01, 1.31, 2.48, -1.59],
];

// Boil the clip down to 12 numbers: for each axis, how much it varies,
// the biggest push each way, and how jumpy it is.
function describe(clip) {
  const out = [], n = clip.length, secs = clip[n - 1].t - clip[0].t || 1;
  for (const axis of ['x', 'y', 'z']) {
    let sum = 0, hi = 0, lo = 0, rough = 0;
    for (let i = 0; i < n; i++) { const v = clip[i][axis]; sum += v; hi = Math.max(hi, v); lo = Math.min(lo, v); if (i) rough += Math.abs(v - clip[i - 1][axis]); }
    let vary = 0; for (const p of clip) vary += (p[axis] - sum / n) ** 2;
    out.push(Math.log1p(Math.sqrt(vary / n)), Math.log1p(hi), Math.log1p(-lo), Math.log1p(rough / secs));
  }
  return out;
}

/** How sure it is of each exercise, from 0 to 1, in the order of NAMES. */
export function guess(trace, now) {
  const clip = trace.filter((p) => p.t > now - WINDOW);
  if (clip.length < 12) return [1, 0, 0, 0];
  const d = describe(clip).map((v, i) => (v - MIDDLE[i]) / SPREAD[i]);
  const score = WEIGHTS.map((w) => w[d.length] + d.reduce((sum, v, i) => sum + v * w[i], 0));
  const top = Math.max(...score), e = score.map((s) => Math.exp(s - top)), all = e.reduce((a, b) => a + b);
  return e.map((v) => v / all);
}
