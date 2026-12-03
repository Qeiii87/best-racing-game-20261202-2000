// Keyboard + on-screen touch controls. Own code.
export function makeInput() {
  const input = { up: false, down: false, steer: 0, anyKey: null };
  const keys = {};
  const update = () => {
    input.up = !!(keys.ArrowUp || keys.KeyW);
    input.down = !!(keys.ArrowDown || keys.KeyS);
    const left = !!(keys.ArrowLeft || keys.KeyA);
    const right = !!(keys.ArrowRight || keys.KeyD);
    input.steer = (left ? -1 : 0) + (right ? 1 : 0);
  };
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    input.anyKey = e.code;
    update();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; update(); });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; update(); });
  // Touch buttons: elements with data-k="up|down|left|right".
  input.bindTouch = () => {
    const press = (code, on) => {
      if (code === 'up') input.up = on;
      if (code === 'down') input.down = on;
      if (code === 'left' || code === 'right') {
        const l = code === 'left' ? on : input._tl;
        const r = code === 'right' ? on : input._tr;
        input._tl = l; input._tr = r;
        input.steer = (l ? -1 : 0) + (r ? 1 : 0);
      }
      if (on) input.anyKey = 'touch';
    };
    document.querySelectorAll('[data-k]').forEach((el) => {
      const code = el.dataset.k;
      const on = (e) => { e.preventDefault(); press(code, true); };
      const off = (e) => { e.preventDefault(); press(code, false); };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    });
  };
  return input;
}
