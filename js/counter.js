// counter.js
// "Your turn": counts real reps with the phone's own motion sensor.

import { numberCells, ICONS } from './leds.js';
import { RepFinder } from './reps.js';

const $ = (q, el = document) => el.querySelector(q);
const NAMES = { squat: ['squat', 'squats'], lunge: ['lunge', 'lunges'], jack: ['jumping jack', 'jumping jacks'] };
const COUNTDOWN = 5;

// One note per rep. Eight reps make a full scale.
const SCALE = [0, 2, 4, 5, 7, 9, 11];
const note = (n) => 523.25 * 2 ** ((SCALE[(n - 1) % 7] + 12 * Math.floor((n - 1) / 7)) / 12);

export function startCounterPage() {
  const form = $('.setup'), box = $('.counter'), lights = $('.c-lights'), say = $('.c-say'), next = $('.c-next'), hold = $('.c-stop'), problem = $('.problem');
  if (!form) return;
  let goal = 8, move = 'squat', set = 1, done = 0, finder = null, phase = 'off', heard = 0, timers = [], sound = null, awake = null;

  for (const b of form.querySelectorAll('[data-step]')) b.addEventListener('click', () => {
    goal = Math.min(20, Math.max(1, goal + +b.dataset.step)); $('#reps').value = goal;
  });

  function show({ cols, cells }) {
    if (lights.childElementCount !== cells.length) { lights.style.setProperty('--cols', cols); lights.replaceChildren(...cells.map(() => document.createElement('i'))); }
    cells.forEach((on, i) => lights.children[i].classList.toggle('on', !!on));
  }
  const icon = (name) => show({ cols: 5, cells: ICONS[name] });

  function beep(freq, long = 0.16, volume = 0.5) {
    if (!sound) return;
    const t = sound.currentTime, o = sound.createOscillator(), g = sound.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + long);
    o.connect(g).connect(sound.destination); o.start(t); o.stop(t + long + 0.02);
  }

  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const keepAwake = async () => { try { awake = await navigator.wakeLock?.request('screen'); } catch { awake = null; } };

  function trouble(text) { problem.textContent = text; problem.hidden = false; }

  form.addEventListener('submit', async (e) => {
    e.preventDefault(); problem.hidden = true;
    move = new FormData(form).get('move'); set = 1;
    // Sound and motion both have to be switched on by a tap.
    const Audio = window.AudioContext || window.webkitAudioContext;
    try { sound ||= Audio && new Audio(); sound?.resume(); } catch { sound = null; }
    try {
      if (typeof DeviceMotionEvent === 'undefined') throw 'none';
      if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted') throw 'no';
    } catch (why) {
      return trouble(why === 'none' ? 'There is no motion sensor on this device. Open this page on a phone.'
        : 'This page isn\'t allowed to read your phone\'s movement yet. Close the tab, open the page again, press Start counting and choose Allow.');
    }
    heard = 0; addEventListener('devicemotion', onMotion); keepAwake();
    box.showModal ? box.showModal() : box.setAttribute('open', '');
    begin();
  });

  function begin() {
    phase = 'ready'; done = 0; finder = new RepFinder(move); next.hidden = true; hold.hidden = false; $('span', hold).textContent = 'Hold to stop';
    const many = NAMES[move][1];
    $('.c-move').textContent = many[0].toUpperCase() + many.slice(1); $('.c-set').textContent = `Set ${set}`;
    say.textContent = 'Put your phone in your breast pocket.';
    for (let i = 0; i < COUNTDOWN; i++) later(i * 1000, () => { show(numberCells(COUNTDOWN - i)); beep(330, 0.1, 0.3); });
    later(1600, () => { if (!heard) { finish(); trouble('No movement is coming through. This needs a phone with motion access switched on.'); } });
    later(COUNTDOWN * 1000, () => { phase = 'go'; show(numberCells(0)); say.textContent = left(); beep(660, 0.4); });
  }

  const left = () => `${goal - done} left`;

  function onMotion(e) {
    const g = e.accelerationIncludingGravity, a = e.acceleration;
    if (!g || g.x === null) return;
    heard++;
    if (!finder || phase === 'done') return;
    const clean = a && a.x !== null && a.y !== null && a.z !== null ? [a.x, a.y, a.z] : null;
    // Keep listening during the countdown so it already knows which way is up.
    const rep = finder.feed(e.timeStamp / 1000, [g.x, g.y, g.z], clean);
    if (rep && phase === 'go') count();
  }

  function count() {
    done++; show(numberCells(done)); say.textContent = left(); beep(note(done), 0.28); navigator.vibrate?.(60);
    if (done < goal) return;
    phase = 'done'; say.textContent = `${goal} ${NAMES[move][goal === 1 ? 0 : 1]} done.`;
    later(500, () => { beep(note(done), 0.5); beep(note(done) * 1.26, 0.5, 0.3); beep(note(done) * 1.5, 0.7, 0.3); });
    // Same as our micro:bit: full set, then back to 0 and wait.
    later(1500, () => icon('heart'));
    later(3200, () => { show(numberCells(0)); next.hidden = false; $('span', hold).textContent = 'Hold to finish'; });
  }

  next.addEventListener('click', () => { timers.forEach(clearTimeout); timers = []; set++; begin(); });

  function finish() {
    timers.forEach(clearTimeout); timers = []; phase = 'off'; finder = null;
    removeEventListener('devicemotion', onMotion); awake?.release?.(); awake = null;
    box.close ? box.close() : box.removeAttribute('open');
  }

  // Held for a moment, so a pocket can't press it by accident.
  let holding = 0;
  const release = () => { clearTimeout(holding); hold.classList.remove('down'); };
  hold.addEventListener('pointerdown', () => { hold.classList.add('down'); holding = setTimeout(() => { release(); finish(); }, 900); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) hold.addEventListener(ev, release);
  hold.addEventListener('contextmenu', (e) => e.preventDefault());
  hold.addEventListener('click', (e) => { if (e.detail === 0) finish(); });      // keyboard and screen readers
  box.addEventListener('cancel', (e) => { e.preventDefault(); finish(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && phase !== 'off') keepAwake(); });
}
