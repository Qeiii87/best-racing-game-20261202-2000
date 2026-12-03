// Car physics (arcade top-down) and the AI racing-line driver. Own code.
import { SAMPLES, TRACK_LEN, TRACK_HALF, headingAt, nearest, curvatureAhead, CUM } from './track.js';

export const MAX_SPEED = 560; // px/s ~ 205 km/h on the HUD
const ACCEL = 460, BRAKE = 780, REVERSE_MAX = 170, TURN = 2.9;

export function makeCar(color, isPlayer, skill) {
  return {
    color, isPlayer, skill: skill ?? 1,
    x: 0, y: 0, angle: 0, speed: 0,
    hint: 0, lap: 0, progress: 0, totalProgress: 0,
    finished: false, finishTime: 0, lapStart: 0, lapTimes: [],
    offTrack: false, steerVis: 0,
  };
}

// Place a car on the grid: staggered behind the start line.
export function gridPlace(car, slot) {
  const i = (TRACK_LEN - 14 - slot * 9 + TRACK_LEN) % TRACK_LEN;
  const [x, y] = SAMPLES[i];
  const h = headingAt(i);
  const nx = Math.cos(h + Math.PI / 2), ny = Math.sin(h + Math.PI / 2);
  const lat = (slot % 2 === 0 ? -1 : 1) * 20;
  car.x = x + nx * lat; car.y = y + ny * lat;
  car.angle = h; car.speed = 0; car.hint = i;
  car.lap = 0; car.progress = 0; car.totalProgress = 0;
  car.finished = false; car.finishTime = 0; car.lapTimes = [];
}

function stepPhysics(car, dt, steer, throttle, brake) {
  if (throttle > 0) car.speed += ACCEL * throttle * dt;
  if (brake > 0) car.speed -= BRAKE * brake * dt;
  if (throttle <= 0 && brake <= 0) car.speed -= Math.sign(car.speed) * 120 * dt;
  if (car.speed > MAX_SPEED) car.speed = MAX_SPEED;
  if (car.speed < -REVERSE_MAX) car.speed = -REVERSE_MAX;
  if (Math.abs(car.speed) < 4 && throttle <= 0 && brake <= 0) car.speed = 0;
  // Steering bites harder at speed, but never while (nearly) stopped.
  const grip = Math.min(1, Math.abs(car.speed) / 220);
  car.angle += steer * TURN * grip * dt * (car.speed >= 0 ? 1 : -1);
  car.steerVis = steer;
  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;
  // Off-track drag: grass is slow.
  const near = nearest(car.x, car.y, car.hint);
  car.hint = near.i;
  car.offTrack = near.d > TRACK_HALF + 4;
  if (car.offTrack) car.speed *= Math.max(0, 1 - 1.6 * dt);
}

// Advance lap/progress bookkeeping from the nearest centreline sample.
export function updateProgress(car, raceTime) {
  const prev = car.progress;
  car.progress = car.hint;
  if (prev > TRACK_LEN * 0.75 && car.progress < TRACK_LEN * 0.25) {
    car.lap += 1;
    car.lapTimes.push(raceTime - car.lapStart);
    car.lapStart = raceTime;
  }
  car.totalProgress = car.lap * TRACK_LEN + car.progress;
}

export function stepPlayer(car, input, dt) {
  stepPhysics(car, dt, input.steer, input.up ? 1 : 0, input.down ? 1 : 0);
}

// AI: chase a lookahead point on the racing line, brake for corners, rubber-band.
export function stepAI(car, dt, playerProgress) {
  const look = 10 + Math.floor(Math.abs(car.speed) / 45);
  const ti = (car.hint + look) % TRACK_LEN;
  const [tx, ty] = SAMPLES[ti];
  // Lateral offset per car, so they don't all ride the same line.
  const h = headingAt(ti);
  const nx = Math.cos(h + Math.PI / 2), ny = Math.sin(h + Math.PI / 2);
  const lat = car.aiLat ?? 0;
  const gx = tx + nx * lat, gy = ty + ny * lat;
  const want = Math.atan2(gy - car.y, gx - car.x);
  let dh = want - car.angle;
  while (dh > Math.PI) dh -= 2 * Math.PI;
  while (dh < -Math.PI) dh += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, dh * 2.2));
  // Corner speed: slow down where the road bends ahead.
  const bend = curvatureAhead(car.hint, 26) + curvatureAhead(car.hint, 52) * 0.7;
  let target = MAX_SPEED * car.skill * (bend > 0.9 ? 0.42 : bend > 0.45 ? 0.66 : 0.92);
  // Rubber-band: keep the field close for a whole race.
  const gap = playerProgress - car.totalProgress;
  if (gap > 60) target *= 1.12;       // player ahead: AI pushes
  else if (gap < -60) target *= 0.88; // AI ahead: AI eases off
  const throttle = car.speed < target ? 1 : 0;
  const brake = car.speed > target * 1.06 ? 1 : 0;
  stepPhysics(car, dt, steer, throttle, brake);
}

// Simple circle-vs-circle separation between cars.
export function separate(cars) {
  for (let a = 0; a < cars.length; a++) {
    for (let b = a + 1; b < cars.length; b++) {
      const A = cars[a], B = cars[b];
      const dx = B.x - A.x, dy = B.y - A.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 44) {
        const push = (44 - d) / 2;
        const ux = dx / d, uy = dy / d;
        A.x -= ux * push; A.y -= uy * push;
        B.x += ux * push; B.y += uy * push;
        const avg = (A.speed + B.speed) / 2;
        A.speed = avg * 0.96; B.speed = avg * 0.96;
      }
    }
  }
}

export function drawCar(ctx, car, cam) {
  const { x: cx, y: cy, scale } = cam;
  const sx = (car.x - cx) * scale + ctx.canvas.width / 2;
  const sy = (car.y - cy) * scale + ctx.canvas.height / 2;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(car.angle);
  ctx.scale(scale, scale);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-19, -11 + 3, 40, 24);
  // Body.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.roundRect(-20, -11, 40, 22, 6);
  ctx.fill();
  // Nose + cockpit + stripe.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(10, -11, 10, 22);
  ctx.fillStyle = '#18202c';
  ctx.beginPath();
  ctx.roundRect(-4, -8, 12, 16, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(-20, -2, 40, 4);
  // Wheels.
  ctx.fillStyle = '#111';
  ctx.fillRect(-14, -15, 10, 5); ctx.fillRect(-14, 10, 10, 5);
  ctx.fillRect(8, -15, 10, 5); ctx.fillRect(8, 10, 10, 5);
  // Front wheels turn with steering.
  ctx.save();
  ctx.translate(13, -13); ctx.rotate(car.steerVis * 0.35);
  ctx.fillRect(-5, -2.5, 10, 5);
  ctx.restore();
  ctx.save();
  ctx.translate(13, 13); ctx.rotate(car.steerVis * 0.35);
  ctx.fillRect(-5, -2.5, 10, 5);
  ctx.restore();
  ctx.restore();
  if (car.isPlayer) {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('YOU', sx, sy - 30 * scale);
    ctx.textAlign = 'left';
  }
}
