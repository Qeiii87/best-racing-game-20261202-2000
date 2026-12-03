// Deterministic screenshot states: ?shot=start|play|chase|end&seed=N.
// The game reads these at boot so screenshots are real renders of the game's code.
export function parseShot() {
  const q = new URLSearchParams(location.search);
  return { shot: q.get('shot') || null, seed: Number(q.get('seed') || 1) };
}

// Seeded RNG (mulberry32) so AI offsets are reproducible per shot.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Apply a shot preset to a fresh race. Returns the state the loop should start in.
export function applyShot(shot, race) {
  const rnd = mulberry32(race.seed);
  if (shot === 'play' || shot === 'chase') {
    // Mid-race, lap 2, cars bunched through the S-curves / straight.
    // The player auto-drives during shots (no human input in a screenshot run).
    race.autoDrive = true;
    const base = shot === 'play' ? 300 : 60;
    race.cars.forEach((car, i) => {
      const slot = shot === 'play' ? [0, 1, 2, 3][i] : [1, 0, 2, 3][i];
      car.aiLat = (rnd() - 0.5) * 44;
      placeAtProgress(car, base + slot * 4, rnd);
      car.lap = 1; car.lapStart = 0;
      car.lapTimes = [52.4 + rnd() * 3];
    });
    race.state = 'race';
    race.raceTime = 58.3;
    race.countdown = 0;
    return 'race';
  }
  if (shot === 'end') {
    // Player first across the line (highest progress), matching the P1 result.
    race.cars.forEach((car, i) => {
      const slot = [3, 0, 1, 2][i];
      placeAtProgress(car, 8 + slot * 5, rnd);
      car.lap = 3; car.finished = true;
      car.finishTime = 148.2 + i * 4.7;
      car.lapTimes = [49.1 + rnd() * 2, 48.6 + rnd() * 2, 50.3 + rnd() * 2];
    });
    race.results = [...race.cars]
      .sort((a, b) => a.finishTime - b.finishTime)
      .map((c, i) => ({ name: ['YOU', 'MARA', 'JUNO', 'KAI'][race.cars.indexOf(c)], color: c.color, time: c.finishTime, place: i + 1 }));
    race.state = 'results';
    race.raceTime = 164.4;
    return 'results';
  }
  return 'title';
}

import { SAMPLES, TRACK_LEN, headingAt } from './track.js';

function placeAtProgress(car, idx, rnd) {
  const i = ((Math.floor(idx) % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
  const [x, y] = SAMPLES[i];
  const h = headingAt(i);
  const nx = Math.cos(h + Math.PI / 2), ny = Math.sin(h + Math.PI / 2);
  const lat = (rnd() - 0.5) * 30;
  car.x = x + nx * lat; car.y = y + ny * lat;
  car.angle = h; car.speed = 300 + rnd() * 120; car.hint = i;
  car.progress = i; car.totalProgress = TRACK_LEN + i;
}
