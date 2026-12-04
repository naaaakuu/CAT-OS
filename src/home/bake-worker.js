/**
 * bake-worker.js: a house body's pixels for its stage and the hour, off the page's thread (scenery.js
 * bakeBody sends the sprite's visible pixels and gets them back). The arithmetic is exactly bakeBody's
 * fallback loop: the stage's colour, lit or dark window glass, and the hour's light multiplied in, with
 * lit glass after dark keeping its own glow. Keep the two in step.
 */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);

self.onmessage = (e) => {
  const { id, buffer, w, h, gr, plain, lit, st, light, mul, wins } = e.data;
  const d = new Uint8ClampedArray(buffer);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      if (!d[i + 3]) continue;
      let r = d[i], gg = d[i + 1], b = d[i + 2];
      if (!plain) {
        const L = 0.299 * r + 0.587 * gg + 0.114 * b, T = gr.warm;
        r = (L + (r - L) * gr.sat) * gr.bri + T * 18; gg = (L + (gg - L) * gr.sat) * gr.bri + T * 6; b = (L + (b - L) * gr.sat) * gr.bri - T * 16;
      }
      let glass = 0;
      for (const q of wins) {
        const e2 = Math.hypot(x - q.x, y - q.y) / q.r;
        if (e2 < 1) { const L = 0.299 * r + 0.587 * gg + 0.114 * b; glass = Math.max(glass, clamp((r - b - 40) / 70, 0, 1) * clamp((L - 110) / 80, 0, 1) * ease(clamp((1 - e2) / 0.35, 0, 1))); }
      }
      if (glass && !lit) { const k = glass * 0.86; r += (64 - r) * k; gg += (62 - gg) * k; b += (80 - b) * k; glass = 0; }
      else if (glass && st >= 6) { const k = glass * 0.28; r += (255 - r) * k; gg += (222 - gg) * k; b += (150 - b) * k; }
      const keep = light ? glass : 0;
      d[i] = r * (mul[0] + (1 - mul[0]) * keep); d[i + 1] = gg * (mul[1] + (1 - mul[1]) * keep); d[i + 2] = b * (mul[2] + (1 - mul[2]) * keep);
    }
  }
  self.postMessage({ id, buffer }, [buffer]);
};
