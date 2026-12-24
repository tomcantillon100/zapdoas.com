// main.js
// Connects the page to the 3D scene: scrolling, buttons, the title and the graph.

import { DIGITS, ICONS } from './leds.js';
import { startCounterPage } from './counter.js';
import { NAMES, guess } from './brain.js';

const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// What it says when each exercise is spotted. These are lines from the write-up.
const SAY = {
  rest: 'Resting gets detected too, but it doesn\'t count as a rep.',
  squat: 'Squats: the z-axis moves downwards first and then upwards.',
  jack: 'Jumping jacks: the z-axis moves upwards first and then downward.',
  lunge: 'Lunges are the only exercise that moves the y-axis forward.',
};

// ---------------- Things that work without 3D ----------------

// Step numbers drawn as a little 5 by 5 screen.
for (const list of $$('.steps')) {
  let n = +(list.getAttribute('start') || 1);
  for (const li of list.children) {
    const dots = DIGITS[n++].map((on, i) => `<rect x="${7 + (i % 5) * 6.7}" y="${7 + Math.floor(i / 5) * 6.7}" width="5.2" height="5.2" rx="1.2" fill="${on ? '#ff3a26' : '#2b0d0a'}"/>`).join('');
    li.insertAdjacentHTML('afterbegin', `<svg class="chip" viewBox="0 0 46 46" aria-hidden="true"><rect width="46" height="46" rx="5"/>${dots}</svg>`);
  }
}
root.classList.add('lit');

// Show a picture only once its file is really there.
for (const fig of $$('.photo[hidden]')) {
  const test = new Image();
  test.onload = () => { fig.hidden = false; };
  test.src = $('img', fig).src;
}

startCounterPage();

// ---------------- The 3D scene ----------------

const canvas = $('#stage'), title = $('.title'), graph = $('.graph'), say = $('.say');
const [one, two] = $$('.line', title);
const sections = $$('[data-view]').map((el) => ({ el, view: el.dataset.view, win: $('.window', el), rect: null }));
const pads = $$('.deck .pad');
let stage, active = null, shown = false, seen = new Set(), axisTimer = 0;

boot();

async function boot() {
  try {
    const { Stage } = await import('./stage.js');
    stage = new Stage(canvas);
  } catch (err) {
    console.warn('3D is not available here, showing the still picture.', err);
    root.classList.add('flat');
    return;
  }
  stage.onMove = (move) => {
    for (const p of pads) p.setAttribute('aria-pressed', p.dataset.move === move);
  };
  stage.onMove('rest');
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]);
  layout();
  for (let i = 0; i < 200; i++) stage.update(1 / 60);          // so the trail is already there
  look(true);
  addEventListener('resize', () => { layout(); look(true); });
  addEventListener('scroll', () => look(false), { passive: true });
  for (const p of pads) p.addEventListener('click', () => pick(p.dataset.move));
  for (const r of $$('.row')) r.addEventListener('click', () => { clearTimeout(axisTimer); axis(r.dataset.axis); });
  for (const s of sections) if (s.win) spinnable(s.win);
  document.addEventListener('visibilitychange', () => { last = 0; });
  if (calm) settle(); else requestAnimationFrame(frame);
  requestAnimationFrame(() => root.classList.add('live'));
}

function layout() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  stage.resize(w, h, Math.min(devicePixelRatio || 1, quality));
  for (const s of sections) {
    const r = s.win.getBoundingClientRect(), box = s.el.getBoundingClientRect();
    const room = s.el.classList.contains('room');
    s.rect = r.width ? { x: r.left, y: room ? 0 : r.top - box.top, w: r.width, h: room ? innerHeight : r.height } : null;
  }
  const g = graph.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
  graph.width = Math.round(g.width * d); graph.height = Math.round(g.height * d);
}

// Work out which part of the page is on screen, and point the camera for it.
function look(now) {
  let best = null, most = 1;
  for (const s of sections) {
    if (!s.rect) continue;
    const b = s.el.getBoundingClientRect(), seenPx = Math.min(b.bottom, innerHeight) - Math.max(b.top, 0);
    if (seenPx > most) { most = seenPx; best = s; }
  }
  const was = shown; shown = !!best;
  if (!best || (best === active && !now)) return;
  const leaving = active && active !== best; active = best;
  stage.setView(best.view, best.rect, now || !was);
  if (leaving) { clearTimeout(axisTimer); stage.setAxis(null); }
  enter(best.view);
  if (calm) settle();
}

// What the athlete does when each part of the page arrives.
function enter(view) {
  const first = !seen.has(view); seen.add(view);
  if (view === 'hero') { if (first) stage.start('jack', 8, !calm); }
  else if (view === 'axes') { axis('x'); if (!calm) axisTimer = setTimeout(() => { axis('y'); axisTimer = setTimeout(() => axis('z'), 3300); }, 3300); }
  else if (view === 'pattern') stage.start('squat', 8);
  else if (view === 'finale') { stage.stop('wave'); stage.show(ICONS.heart); stage.ripple(0, 1.5, 1.3); }
  else if (!(stage.mode === 'set' || stage.mode === 'finish')) { stage.stop('rest'); stage.show(DIGITS[0]); }
}

function pick(move) {
  if (move === 'rest') stage.stop(); else stage.start(move, 8);
  if (calm) settle();
}

function axis(a) {
  for (const r of $$('.row')) r.setAttribute('aria-pressed', r.dataset.axis === a);
  stage.setAxis(a); stage.start({ x: 'side', y: 'walk', z: 'jump' }[a], 0); stage.show(ICONS[a]); stage.ripple(0, 1.5, 0.9);
  if (calm) settle();
}

// Drag sideways to look around the athlete.
function spinnable(el) {
  let x0 = null;
  el.addEventListener('pointerdown', (e) => { x0 = e.clientX; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => { if (x0 === null) return; stage.drag.v = stage.drag.to = clamp(stage.drag.v - (e.clientX - x0) * 0.008, -2.6, 2.6); stage.drag.vel = 0; x0 = e.clientX; if (calm) settle(0); });
  const end = () => { x0 = null; stage.drag.to = 0; if (calm) settle(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

// ---------------- Every frame ----------------

let last = 0, quality = 2, slow = 0, frames = 0;

function frame(t) {
  requestAnimationFrame(frame);
  if (!shown || document.hidden || document.querySelector('dialog[open]')) { last = 0; return; }
  const dt = last ? Math.min(0.05, (t - last) / 1000) : 1 / 60; last = t;
  stage.update(dt); paint();
  // If the phone is struggling, draw with fewer pixels.
  slow += dt; if (++frames === 50) { if (slow / 50 > 0.026 && quality > 1) { quality = Math.max(1, quality - 0.5); stage.resize(canvas.clientWidth, canvas.clientHeight, Math.min(devicePixelRatio || 1, quality)); } frames = 0; slow = 0; }
}

function paint() {
  stage.render();
  if (active.view === 'hero') squash();
  if (active.view === 'pattern') drawGraph();
  if (active.view === 'axes') placeTags();
  if (active.view === 'hero' || active.view === 'pattern' || active.view === 'finale') lampPads();
}

// For people who ask for less motion: jump to the finished pose and draw it once.
function settle(time = 5.45) {
  for (let i = 0; i < time * 60; i++) stage.update(1 / 60);
  nextLook = 0; stage.render(); if (active?.view === 'pattern') drawGraph(); if (active?.view === 'axes') placeTags(); lampPads();
}

// The title does the reps too: letters get wider as the athlete goes down.
const LINE = { one: [2.939, 0.04837], two: [3.726, 0.07072] };    // width in ems = a + b * (wdth - 50)
let lastSquash = -1;
function squash() {
  const hip = stage.joints.hip, down = clamp((0.93 - hip[1]) / 0.46), up = clamp((hip[1] - 0.94) / 0.12);
  const s = Math.round(down * 60) / 60, lean = Math.round(clamp(hip[2] / 0.42) * 40) / 40;
  const key = s * 1000 + lean * 10 + up; if (key === lastSquash) return; lastSquash = key;
  const size = 1 - 0.4 * s, ems = (100 / 21.6) / size;
  for (const [el, k] of [[one, 'one'], [two, 'two']]) {
    const w = clamp(50 + (ems - LINE[k][0]) / LINE[k][1], 50, 150);
    el.style.fontSize = size + 'em'; el.style.fontVariationSettings = `"wght" 900,"wdth" ${w.toFixed(1)}`;
  }
  title.style.transform = `translateY(${(-up * 0.13).toFixed(3)}em) skewX(${(-lean * 9).toFixed(2)}deg)`;
}

const COLOURS = { x: '#e6b44c', y: '#ff3a26', z: '#ffffff' };
let reach = 6;
function drawGraph() {
  const g = graph.getContext('2d'), d = graph.width / graph.clientWidth, w = graph.clientWidth, h = graph.clientHeight;
  const now = stage.time, secs = 4.4, left = 34, right = w - 2, lane = h / 3, data = stage.trace;
  let peak = 5; for (const p of data) if (p.t > now - secs) peak = Math.max(peak, Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
  reach = calm ? peak : reach + (peak - reach) * 0.08;
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.lineJoin = g.lineCap = 'round';
  ['x', 'y', 'z'].forEach((k, i) => {
    const mid = lane * (i + 0.5);
    g.fillStyle = COLOURS[k]; g.font = '900 24px Anybody, sans-serif'; g.textBaseline = 'middle'; g.fillText(k, 0, mid);
    g.strokeStyle = '#3a3a3a'; g.lineWidth = 1; g.beginPath(); g.moveTo(left, mid); g.lineTo(right, mid); g.stroke();
    const fade = g.createLinearGradient(left, 0, right, 0); fade.addColorStop(0, COLOURS[k] + '00'); fade.addColorStop(0.35, COLOURS[k]);
    g.strokeStyle = fade; g.lineWidth = 3; g.beginPath();
    let open = false;
    for (const p of data) { const x = right - (now - p.t) / secs * (right - left); if (x < left) continue; const y = mid - p[k] / reach * lane * 0.72; open ? g.lineTo(x, y) : g.moveTo(x, y); open = true; }
    g.stroke();
  });
}

const tags = Object.fromEntries($$('.tag').map((t) => [t.dataset.tag, t]));
function placeTags() {
  const at = { x: [1.2, 0.08, 0.3], y: [0.62, 0.05, 1.62], z: [-0.68, 2.24, 0] }, box = tags.x.parentElement.getBoundingClientRect();
  for (const k in tags) { const [x, y] = stage.project(...at[k]); tags[k].style.transform = `translate(${(x - box.left).toFixed(1)}px,${(y - box.top).toFixed(1)}px) translate(-50%,-50%)`; tags[k].classList.toggle('on', stage.axis === k); }
}

// The little lamp on each button shows how sure the small AI in brain.js is.
// It only sees the graph, so it takes a second to notice when the exercise changes.
let spotted = '', nextLook = 0;
function lampPads() {
  if (stage.time < nextLook) return; nextLook = stage.time + 0.08;
  const sure = guess(stage.trace, stage.time);
  for (const p of pads) p.style.setProperty('--on', sure[NAMES.indexOf(p.dataset.move)].toFixed(2));
  const best = NAMES[sure.indexOf(Math.max(...sure))];
  if (best !== spotted && Math.max(...sure) > 0.6) { spotted = best; say.textContent = SAY[best]; }
}
