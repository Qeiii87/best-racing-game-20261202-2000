// Velocity GP — Sunset Circuit. Top-down 2D racing game, canvas + WebAudio, offline.
// Own code, written for this entry.
import { TRACK_LEN, LAP_COUNT, drawTrack, drawMinimap } from './track.js';
import { makeCar, gridPlace, stepPlayer, stepAI, separate, updateProgress, drawCar, MAX_SPEED } from './car.js';
import { makeAudio } from './audio.js';
import { makeInput } from './input.js';
import { parseShot, applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280, H = 800;
canvas.width = W; canvas.height = H;

const COLORS = ['#2f7de1', '#e14b4b', '#f2c230', '#37b24d'];
const NAMES = ['YOU', 'MARA', 'JUNO', 'KAI'];

const audio = makeAudio();
const input = makeInput();
const { shot, seed } = parseShot();

const race = {
  seed,
  state: 'title', // title | countdown | race | results
  raceTime: 0,
  countdown: 0,
  countStep: -1,
  cars: COLORS.map((c, i) => makeCar(c, i === 0, [1, 0.97, 0.93, 0.89][i])),
  bestLap: Number(localStorage.getItem('velocitygp-best') || 0) || null,
  results: null,
};
race.cars.forEach((car, i) => { gridPlace(car, i); car.lapStart = 0; });
race.cars[1].aiLat = -14; race.cars[2].aiLat = 12; race.cars[3].aiLat = -6;

const cam = { x: race.cars[0].x, y: race.cars[0].y, scale: 1 };

function startRace() {
  race.cars.forEach((car, i) => { gridPlace(car, i); car.lapStart = 0; });
  race.state = 'countdown';
  race.raceTime = 0;
  race.countdown = 3.2;
  race.countStep = 4;
  race.results = null;
}

function positionOf(car) {
  const ranked = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  return ranked.indexOf(car) + 1;
}

function fmt(t) {
  if (t == null || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function update(dt) {
  if (race.state === 'countdown') {
    race.countdown -= dt;
    const step = Math.ceil(race.countdown);
    if (step !== race.countStep && step > 0) { race.countStep = step; audio.beep(440, 0.12); }
    if (race.countdown <= 0) { race.state = 'race'; audio.beep(880, 0.3); }
    return;
  }
  if (race.state !== 'race') return;
  race.raceTime += dt;
  const player = race.cars[0];
  if (race.autoDrive) stepAI(player, dt, player.totalProgress);
  else stepPlayer(player, input, dt);
  for (let i = 1; i < race.cars.length; i++) stepAI(race.cars[i], dt, player.totalProgress);
  separate(race.cars);
  for (const car of race.cars) {
    updateProgress(car, race.raceTime);
    if (!car.finished && car.lap >= LAP_COUNT) {
      car.finished = true;
      car.finishTime = race.raceTime;
      if (car.isPlayer) audio.fanfare();
    }
  }
  // Best lap tracking (player only).
  if (player.lapTimes.length > 0) {
    const last = player.lapTimes[player.lapTimes.length - 1];
    if (race.bestLap == null || last < race.bestLap) {
      race.bestLap = last;
      localStorage.setItem('velocitygp-best', String(last));
    }
  }
  // Engine + skid audio.
  const skidding = Math.abs(player.steerVis) > 0.7 && Math.abs(player.speed) > 320;
  audio.engineNote(Math.abs(player.speed) / MAX_SPEED, skidding);
  if (race.cars.every((c) => c.finished)) {
    race.state = 'results';
    race.results = [...race.cars]
      .sort((a, b) => a.finishTime - b.finishTime)
      .map((c, i) => ({ name: NAMES[race.cars.indexOf(c)], color: c.color, time: c.finishTime, place: i + 1 }));
  }
}

function updateCamera(dt) {
  const p = race.cars[0];
  const tx = p.x + Math.cos(p.angle) * 60, ty = p.y + Math.sin(p.angle) * 60;
  const k = 1 - Math.pow(0.001, dt);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  const target = 1.05 - Math.min(0.25, Math.abs(p.speed) / MAX_SPEED * 0.25);
  cam.scale += (target - cam.scale) * k;
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (race.state === 'title' && (input.anyKey === 'Enter' || input.anyKey === 'touch')) {
    audio.ensure();
    input.anyKey = null;
    startRace();
  }
  if ((race.state === 'results' || race.state === 'race') && input.anyKey === 'KeyR') {
    input.anyKey = null;
    startRace();
  }
  if (race.state === 'title' && input.anyKey) { audio.ensure(); input.anyKey = null; }
  update(dt);
  if (race.state === 'race' || race.state === 'countdown') updateCamera(dt);
  render();
  requestAnimationFrame(loop);
}

function render() {
  ctx.clearRect(0, 0, W, H);
  drawTrack(ctx, cam);
  // Draw rivals first so the player car sits on top.
  for (const car of race.cars.filter((c) => !c.isPlayer)) drawCar(ctx, car, cam);
  drawCar(ctx, race.cars[0], cam);
  drawHUD();
  if (race.state === 'title') drawTitle();
  if (race.state === 'countdown') drawCountdown();
  if (race.state === 'results') drawResults();
}

function drawHUD() {
  const p = race.cars[0];
  ctx.save();
  // Top bar.
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'left';
  const lapShow = Math.min(p.lap + 1, LAP_COUNT);
  ctx.fillText(`LAP ${lapShow}/${LAP_COUNT}`, 20, 42);
  ctx.fillStyle = p.lap + 1 > LAP_COUNT ? '#ffd43b' : '#fff';
  ctx.fillText(`POS ${positionOf(p)}/4`, 220, 42);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.font = '24px sans-serif';
  ctx.fillText(`TIME ${fmt(race.raceTime)}`, W / 2, 40);
  ctx.textAlign = 'right';
  const kmh = Math.round(Math.abs(p.speed) / MAX_SPEED * 205);
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`${kmh}`, W - 110, 44);
  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#ccc';
  ctx.fillText('km/h', W - 60, 44);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  // Speed bar.
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(W - 260, 54, 240, 6);
  ctx.fillStyle = kmh > 170 ? '#ff6b6b' : '#51cf66';
  ctx.fillRect(W - 260, 54, 240 * (kmh / 205), 6);
  // Lap times (bottom-left).
  ctx.font = '18px sans-serif';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(16, H - 108, 250, 92);
  ctx.fillStyle = '#fff';
  ctx.fillText(`LAST LAP  ${fmt(p.lapTimes[p.lapTimes.length - 1])}`, 28, H - 72);
  ctx.fillText(`BEST LAP  ${fmt(race.bestLap)}`, 28, H - 42);
  if (p.offTrack) {
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('OFF TRACK — SLOW!', 28, H - 130);
  }
  // Minimap (bottom-right).
  drawMinimap(ctx, W - 250, H - 170, 230, 150, race.cars);
  ctx.restore();
}

function drawTitle() {
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,24,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 84px sans-serif';
  ctx.fillText('VELOCITY GP', W / 2, 210);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('SUNSET CIRCUIT  •  3 LAPS  •  4 CARS', W / 2, 260);
  ctx.font = '22px sans-serif';
  ctx.fillStyle = '#d7e3ff';
  ctx.fillText('Out-brake the pack into the Hairpin. Mind the S-curves.', W / 2, 320);
  ctx.fillText('Closest field wins: rivals push when you pull away.', W / 2, 352);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('ARROWS / WASD — drive      R — restart', W / 2, 440);
  ctx.fillText('Touch buttons work on mobile', W / 2, 478);
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 32px sans-serif';
  ctx.fillText('Press ENTER to race', W / 2, 560);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#9fb3d9';
  ctx.fillText('Best lap ' + (race.bestLap ? fmt(race.bestLap) : '—') + '  •  Sound on for engine audio', W / 2, 610);
  ctx.restore();
}

function drawCountdown() {
  const n = Math.ceil(race.countdown);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = n === 0 ? '#51cf66' : '#ffd43b';
  ctx.font = 'bold 120px sans-serif';
  ctx.fillText(n > 0 ? String(n) : 'GO!', W / 2, H / 2 - 40);
  ctx.restore();
}

function drawResults() {
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,24,0.78)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('FINISH', W / 2, 170);
  ctx.font = '26px sans-serif';
  ctx.fillStyle = '#fff';
  let y = 250;
  for (const r of race.results) {
    ctx.fillStyle = r.color;
    ctx.fillText(`P${r.place}   ${r.name}   ${fmt(r.time)}`, W / 2, y);
    y += 46;
  }
  ctx.fillStyle = '#d7e3ff';
  ctx.font = '22px sans-serif';
  ctx.fillText('Best lap ' + fmt(race.bestLap) + '   •   Press R to race again', W / 2, y + 30);
  ctx.restore();
}

// Boot: bind touch controls, apply any screenshot preset, start the loop.
input.bindTouch();
if (shot) {
  const st = applyShot(shot, race);
  if (st === 'race') {
    race.cars.forEach((c) => { c.lapStart = 0; });
    updateCamera(1);
  }
} else {
  // Title camera: whole circuit in view.
  cam.x = 850; cam.y = 480; cam.scale = 0.62;
}
requestAnimationFrame(loop);

