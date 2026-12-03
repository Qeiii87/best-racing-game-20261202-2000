// Sunset Circuit: a closed-loop track defined by control points, sampled with a
// Catmull-Rom spline. Own code, written for this entry. All world units are pixels.
export const TRACK_HALF = 46;
export const LAP_COUNT = 3;

// Control points, clockwise from the start/finish straight (bottom of the map).
// Spaced so the direction changes gradually: no vertex tighter than a normal
// racing corner (the previous layout folded into a hairpin at the start line
// and cars could not make the turn).
const POINTS = [
  [320, 700], [300, 780], [480, 840], [850, 830], [1150, 780], [1380, 640],
  [1490, 470], [1400, 280], [1150, 200], [850, 180], [640, 240], [500, 380],
  [620, 520], [520, 650], [380, 700],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

// Sample the loop: 24 samples per segment -> smooth centreline.
export const SAMPLES = [];
{
  const n = POINTS.length;
  for (let i = 0; i < n; i++) {
    const p0 = POINTS[(i - 1 + n) % n], p1 = POINTS[i];
    const p2 = POINTS[(i + 1) % n], p3 = POINTS[(i + 2) % n];
    for (let s = 0; s < 24; s++) {
      const t = s / 24;
      SAMPLES.push([catmull(p0[0], p1[0], p2[0], p3[0], t),
                    catmull(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
}
export const TRACK_LEN = SAMPLES.length;

// Cumulative distance along the centreline (for progress + lap math).
export const CUM = [0];
for (let i = 1; i <= TRACK_LEN; i++) {
  const a = SAMPLES[i - 1], b = SAMPLES[i % TRACK_LEN];
  CUM.push(CUM[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
}
export const TRACK_METERS = CUM[TRACK_LEN];

// Heading of the centreline at a sample index.
export function headingAt(i) {
  const a = SAMPLES[(i - 1 + TRACK_LEN) % TRACK_LEN];
  const b = SAMPLES[(i + 1) % TRACK_LEN];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

// Nearest centreline sample to (x, y); returns {i, d} with d the lateral distance.
// The search window stays close to the hint and only moves forward: the track
// folds back on itself (S-curves), so a global nearest search would jump legs
// and corrupt lap/progress bookkeeping. Cars move <1 sample per frame, so a
// window of -8..+16 samples always contains the true nearest point.
export function nearest(x, y, hint) {
  const h = hint ?? 0;
  let best = h, bd = Infinity;
  for (let k = -8; k <= 16; k++) {
    const i = (h + k + TRACK_LEN * 3) % TRACK_LEN;
    const dx = x - SAMPLES[i][0], dy = y - SAMPLES[i][1];
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = i; }
  }
  return { i: best, d: Math.sqrt(bd) };
}

// Curvature ahead of a sample: 0 = straight, 1 = hairpin. Used for AI braking.
export function curvatureAhead(i, ahead) {
  const h0 = headingAt(i), h1 = headingAt((i + ahead) % TRACK_LEN);
  let dh = h1 - h0;
  while (dh > Math.PI) dh -= 2 * Math.PI;
  while (dh < -Math.PI) dh += 2 * Math.PI;
  return Math.abs(dh);
}

const GRASS_A = '#3f7a34', GRASS_B = '#37712e';

// Decorations: deterministic trees and tyre stacks placed off the racing line.
const TREES = [];
{
  let seed = 1234567;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let n = 0; n < 90; n++) {
    const x = 60 + rnd() * 1520, y = 60 + rnd() * 880;
    const near = nearest(x, y, 0);
    if (near.d > TRACK_HALF + 55) TREES.push([x, y, 10 + rnd() * 14]);
  }
}

export function drawTrack(ctx, cam) {
  const { x: cx, y: cy, scale } = cam;
  ctx.save();
  // World -> screen: centre the camera on (cx, cy), matching drawCar's math.
  ctx.translate(ctx.canvas.width / 2, ctx.canvas.height / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  // Grass with a subtle checker mow pattern.
  ctx.fillStyle = GRASS_A;
  ctx.fillRect(-400, -400, 2400, 1700);
  ctx.fillStyle = GRASS_B;
  for (let gx = -400; gx < 2000; gx += 160)
    for (let gy = -400; gy < 1300; gy += 160)
      if (((gx + gy) / 160) % 2 === 0) ctx.fillRect(gx, gy, 160, 160);
  // Asphalt: wide dark stroke along the centreline, then a lighter inner stroke.
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  SAMPLES.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.closePath();
  ctx.strokeStyle = '#2c2c30'; ctx.lineWidth = TRACK_HALF * 2 + 14; ctx.stroke();
  ctx.strokeStyle = '#3a3a40'; ctx.lineWidth = TRACK_HALF * 2; ctx.stroke();
  // Centre dashed line.
  ctx.setLineDash([26, 30]);
  ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = 4; ctx.stroke();
  ctx.setLineDash([]);
  // Red/white curbs on the outside of the two tightest corners (right hairpin,
  // S-curves): sample indices for the 15-point loop (24 samples per segment).
  for (const [ci, len] of [[150, 22], [300, 18]]) {
    for (let k = 0; k < len; k++) {
      const i = (ci + k) % TRACK_LEN;
      const [x, y] = SAMPLES[i];
      const h = headingAt(i);
      const nx = Math.cos(h + Math.PI / 2), ny = Math.sin(h + Math.PI / 2);
      ctx.fillStyle = k % 2 === 0 ? '#d33' : '#fff';
      ctx.fillRect(x + nx * (TRACK_HALF + 2) - 7, y + ny * (TRACK_HALF + 2) - 7, 14, 14);
    }
  }
  // Start/finish line: checkered band across the track at sample 0.
  {
    const [x, y] = SAMPLES[0];
    const h = headingAt(0);
    const nx = Math.cos(h + Math.PI / 2), ny = Math.sin(h + Math.PI / 2);
    for (let r = -3; r < 3; r++) for (let c = 0; c < 4; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      const px = x + nx * (r * 15) + Math.cos(h) * (c * 8 - 12);
      const py = y + ny * (r * 15) + Math.sin(h) * (c * 8 - 12);
      ctx.fillRect(px - 7, py - 7, 15, 8);
    }
  }
  // Corner names.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('HAIRPIN', 1300, 360);
  ctx.fillText('SUNSET STRAIGHT', 620, 150);
  ctx.fillText('S-CURVES', 330, 520);
  // Trees.
  for (const [x, y, r] of TREES) {
    ctx.fillStyle = '#1e5c1e';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2c7a2c';
    ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Minimap: whole track + car dots, drawn in screen space.
export function drawMinimap(ctx, x, y, w, h, cars) {
  const sx = w / 1700, sy = h / 1050, s = Math.min(sx, sy);
  const ox = x + (w - 1700 * s) / 2, oy = y + (h - 1050 * s) / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
  ctx.beginPath();
  SAMPLES.forEach(([px, py], i) => {
    const X = ox + px * s, Y = oy + py * s;
    i === 0 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y);
  });
  ctx.closePath();
  ctx.strokeStyle = '#888'; ctx.lineWidth = 5; ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  for (const car of cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * s, oy + car.y * s, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.restore();
}
