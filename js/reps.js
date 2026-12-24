// reps.js
// Finds reps in the readings from a phone's motion sensor.
//
// The phone can be any way up in the pocket, so the first job is working out
// which way is up (gravity always pulls down). Then it follows the speed of
// the up and down movement:
//   squat or lunge:  down, then up, then still  = 1 rep
//   jumping jack:    two hops                   = 1 rep

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class RepFinder {
  constructor(move) {
    this.hops = move === 'jack';
    this.t = null; this.smooth = 0; this.speed = 0;
    this.stage = 'still'; this.since = 0; this.best = 0; this.usual = 0; this.lastRep = -9; this.hopCount = 0;
  }

  /**
   * One reading. t is in seconds, raw includes gravity, clean has it removed
   * (some phones can't give that one, so it may be null).
   * Returns true at the moment a rep is finished.
   */
  feed(t, raw, clean) {
    if (this.t === null) { this.t = t; this.age = 0; this.pull = [...raw]; return false; }
    const dt = Math.min(0.1, t - this.t); if (dt <= 0) return false; this.t = t; this.age += dt;

    // Which way is gravity pulling? It's what is left when movement is taken away.
    // Phones without a gyroscope can't take it away, so use a slow average instead.
    if (clean) this.pull = raw.map((v, i) => v - clean[i]);
    else { const k = 1 - Math.exp(-dt / Math.min(1.5, 0.05 + this.age)); this.pull = this.pull.map((v, i) => v + (raw[i] - v) * k); }
    const size = Math.hypot(...this.pull) || 1;
    const push = dot(clean || raw.map((v, i) => v - this.pull[i]), this.pull) / size;

    // Smooth it, then add it up into a speed.
    this.smooth += (push - this.smooth) * (1 - Math.exp(-dt * (this.hops ? 40 : 18)));
    this.speed = (this.speed + this.smooth * dt) * Math.exp(-dt / (this.hops ? 0.3 : clean ? 1.9 : 1.3));
    return this.hops ? this.#hop(t) : this.#dip(t);
  }

  #dip(t) {
    const need = this.usual ? Math.min(0.34, Math.max(0.14, this.usual * 0.4)) : 0.18, v = this.speed;
    if (this.stage === 'still' && v < -need && t - this.lastRep > 0.25) { this.stage = 'down'; this.since = t; }
    else if (this.stage === 'down') {
      if (v > need) { this.stage = 'up'; this.best = v; }
      else if (t - this.since > 6) this.stage = 'still';
    } else if (this.stage === 'up') {
      this.best = Math.max(this.best, v);
      if (v < this.best * 0.35) {
        this.stage = 'still';
        if (t - this.since < 0.55) return false;                  // too quick to be a real squat or lunge
        this.usual = this.usual ? this.usual * 0.7 + this.best * 0.3 : this.best; this.lastRep = t; return true;
      }
    }
    return false;
  }

  #hop(t) {
    const v = this.speed;
    if (this.stage === 'still' && v > 0.36 && t - this.lastRep > 0.22) { this.stage = 'rise'; this.since = t; }
    else if (this.stage === 'rise') {
      if (v < -0.2) {
        this.stage = 'still';
        if (t - this.lastRep > 1.4) this.hopCount = 0;            // a pause starts a fresh jumping jack
        this.lastRep = t;
        if (++this.hopCount % 2 === 0) return true;
      } else if (t - this.since > 0.9) this.stage = 'still';
    }
    return false;
  }
}
