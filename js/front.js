// front.js
// Runs the front page: lightning, stats, thunder and the catching game.

const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---------------- The six stats ----------------

const cells = $$('.stats button'), status = $('.status p');
const VALUES = cells.map((b) => +b.dataset.value), ALL = VALUES.reduce((a, b) => a + b), BEST = Math.max(...VALUES);
const charged = new Set();
let storm = null;

function charge(i) {
  if (charged.has(i)) return;
  charged.add(i); cells[i].classList.add('on');
  const out = $('b', cells[i]), goal = VALUES[i], t0 = performance.now();
  if (calm) out.textContent = goal;
  else (function up(t) { const k = clamp((t - t0) / 900, 0, 1); out.textContent = Math.round(goal * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(up); })(t0);
  const sum = [...charged].reduce((a, n) => a + VALUES[n], 0);
  status.textContent = sum < ALL ? `${sum} of ${ALL} points charged. Strike the rest.` : `All ${ALL} points. Articuno and Moltres have exactly the same total.`;
}

function strike(i) {
  if (storm) storm.strike(i); else charge(i);
}

for (const b of cells) b.addEventListener('click', () => strike(+b.dataset.letter));

// ---------------- Thunder, made from noise ----------------

const Thunder = {
  on: false, ctx: null,
  start() {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return false;
    this.ctx ||= new C(); this.ctx.resume();
    if (!this.noise) {
      const rate = this.ctx.sampleRate, n = rate * 4; this.noise = this.ctx.createBuffer(2, n, rate);
      const hiss = this.noise.getChannelData(0), deep = this.noise.getChannelData(1); let b = 0;
      for (let i = 0; i < n; i++) { hiss[i] = Math.random() * 2 - 1; b = (b + 0.02 * hiss[i]) / 1.02; deep[i] = b * 3.5; }
    }
    return true;
  },
  play(size = 1) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + 0.06, split = c.createChannelSplitter(2), src = c.createBufferSource();
    src.buffer = this.noise; src.connect(split);
    const crack = c.createBiquadFilter(); crack.type = 'highpass'; crack.frequency.value = 700; const cg = c.createGain(); cg.gain.setValueAtTime(0, t);
    for (let k = 0, at = t; k < 4; k++) { cg.gain.linearRampToValueAtTime(0.34 * size / (1 + k * 0.7), at + 0.006); cg.gain.exponentialRampToValueAtTime(0.004, at + 0.09 + k * 0.03); at += 0.1 + Math.random() * 0.08; }
    split.connect(crack, 0).connect(cg).connect(c.destination);
    const low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.setValueAtTime(520, t); low.frequency.exponentialRampToValueAtTime(70, t + 3); const lg = c.createGain(); lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(0.95 * size, t + 0.09); for (let k = 1; k < 7; k++) lg.gain.linearRampToValueAtTime(0.95 * size * (1 - k / 7.5) * (0.45 + Math.random() * 0.75), t + k * 0.45); lg.gain.linearRampToValueAtTime(0, t + 3.6);
    split.connect(low, 1).connect(lg).connect(c.destination);
    src.start(t, Math.random() * 0.3); src.stop(t + 3.7);
  },
};

const horn = $('.thunder');
horn.addEventListener('click', () => {
  Thunder.on = !Thunder.on && Thunder.start(); horn.setAttribute('aria-pressed', Thunder.on); horn.textContent = Thunder.on ? 'Thunder on' : 'Thunder off';
  if (Thunder.on) Thunder.play(0.7);
});

// ---------------- The storm itself ----------------

boot();

async function boot() {
  const canvas = $('#sky'), view = $('.view'), box = $('.storm');
  try {
    const { Storm } = await import('./storm.js');
    storm = new Storm(canvas, VALUES.map((v) => v / BEST), { calm });
  } catch (err) {
    console.warn('3D is not available here, showing plain letters.', err);
    document.documentElement.classList.add('flat'); status.textContent = 'Tap a stat to charge it.'; return;
  }
  let quality = 2, seen = true, last = 0, slow = 0, n = 0;
  const layout = () => {
    const w = box.clientWidth, h = box.clientHeight, a = box.getBoundingClientRect(), v = view.getBoundingClientRect();
    storm.resize(w, h, Math.min(devicePixelRatio || 1, quality), { x: v.left - a.left, y: v.top - a.top, w: v.width, h: v.height });
  };
  layout(); storm.update(0.5); storm.render(); document.documentElement.classList.add('live');
  storm.onStrike = (i) => { setTimeout(() => charge(i), calm ? 0 : 70); Thunder.play(0.8 + Math.random() * 0.3); };

  let wide = innerWidth; addEventListener('resize', () => { if (innerWidth === wide && box.clientHeight === storm.H) return; wide = innerWidth; layout(); if (calm) still(); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; last = 0; }).observe(box);

  // Tap to strike, drag sideways to look round the letters.
  let from = null;
  view.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY, false]; });
  view.addEventListener('pointermove', (e) => { if (!from) return; const dx = e.clientX - from[0]; if (Math.abs(dx) > 10) { from[2] = true; storm.azTo = clamp(-dx * 0.0035, -0.7, 0.7); if (calm) still(); } });
  const up = (e) => {
    if (!from) return; const moved = from[2] || Math.abs(e.clientY - from[1]) > 10; from = null; storm.azTo = 0;
    if (!moved && e.type === 'pointerup') { const r = canvas.getBoundingClientRect(); strike(storm.pick((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)); }
    if (calm) still();
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up); view.addEventListener('pointerleave', up);

  // Without motion: draw only when something changes.
  const still = () => { let k = 0; (function go() { storm.update(1 / 30); storm.render(); if (++k < 34) requestAnimationFrame(go); })(); };
  if (calm) { for (const b of cells) b.addEventListener('click', still); return; }

  setTimeout(() => { if (!charged.size && seen) storm.strike(2); }, 1300);      // the first one is free
  requestAnimationFrame(function frame(t) {
    requestAnimationFrame(frame);
    if (!seen || document.hidden) { last = 0; return; }
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 1 / 60; last = t;
    storm.update(dt); storm.render();
    slow += dt; if (++n === 45) { if (slow / 45 > 0.025 && quality > 0.8) { quality = Math.max(0.8, quality - 0.4); layout(); } n = 0; slow = 0; }
  });
}

// ---------------- Catch it: 0.4% a throw ----------------

const CHANCE = 0.004, HALF = Math.ceil(Math.log(0.5) / Math.log(1 - CHANCE));      // half of all people have it after this many
const wall = $('.wall'), result = $('.result');
const game = { throws: 0, caught: 0, left: 0, rows: -1 };

function drawWall() {
  const w = wall.clientWidth, gap = 3, cols = Math.max(12, Math.floor((w + gap) / 19)), cell = (w + gap) / cols - gap, rows = Math.ceil(game.throws / cols), d = Math.min(devicePixelRatio || 1, 2), g = wall.getContext('2d');
  wall.style.height = Math.max(0, rows * (cell + gap)) + 'px';
  if (wall.width !== Math.round(w * d) || rows !== game.rows) { wall.width = Math.round(w * d); wall.height = Math.max(1, Math.round(rows * (cell + gap) * d)); game.rows = rows; game.drawn = 0; }
  g.setTransform(d, 0, 0, d, 0, 0);
  for (let i = game.drawn || 0; i < game.throws; i++) {
    const x = (i % cols) * (cell + gap), y = Math.floor(i / cols) * (cell + gap), hit = game.caught === i + 1;
    g.fillStyle = '#000'; g.fillRect(x, y, cell, cell);
    if (hit) { g.fillStyle = '#fff'; g.fillRect(x + 2.5, y + 2.5, cell - 5, cell - 5); }
  }
  game.drawn = game.throws;
}

function step() {
  const many = game.left > 1 && !calm ? 1 : game.left;
  for (let k = 0; k < many && !game.caught; k++) { game.left--; game.throws++; if (Math.random() < CHANCE) { game.caught = game.throws; game.left = 0; } }
  drawWall();
  const n = game.throws, s = n === 1 ? '' : 's', pct = 100 * (1 - (1 - CHANCE) ** n);
  result.textContent = game.caught
    ? `Caught on throw ${n}! ${n <= HALF ? `Lucky: half of all people need more than ${HALF}.` : `Unlucky: half of all people have it within ${HALF}.`}`
    : `${n} throw${s} and it broke free every time. About ${pct < 10 ? pct.toFixed(1) : Math.round(pct)}% of people would have it by now.`;
  if (game.left > 0) requestAnimationFrame(step);
}

for (const b of $$('[data-throw]')) b.addEventListener('click', () => {
  if (game.caught) Object.assign(game, { throws: 0, caught: 0, rows: -1, drawn: 0 });
  const idle = game.left <= 0; game.left = Math.max(0, game.left) + +b.dataset.throw; if (idle) requestAnimationFrame(step);
});
let wallW = innerWidth; addEventListener('resize', () => { if (innerWidth !== wallW && game.throws) { wallW = innerWidth; game.rows = -1; drawWall(); } });
