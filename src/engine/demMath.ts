/**
 * Pure 16-bit DEM Paeth + ZigZag byte-plane codec and raster downsampling helpers.
 * Kept free of heavy JSON imports for fast unit testing and potential reuse.
 */

export function encodePaethZigZag(h: Int16Array, W: number, H: number): Uint8Array {
  const n = W * H;
  const out = new Uint8Array(n * 2);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      const L = x ? h[i - 1] : y ? h[i - W] : 0;
      const U = y ? h[i - W] : L;
      const UL = x && y ? h[i - W - 1] : U;
      let p: number;
      const mx = L > U ? L : U;
      const mn = L > U ? U : L;
      if (UL >= mx) p = mn;
      else if (UL <= mn) p = mx;
      else p = L + U - UL;
      const diff = ((h[i] - p) << 16) >> 16;
      const z = ((diff << 1) ^ (diff >> 31)) & 0xffff;
      out[i] = (z >> 8) & 0xff;
      out[n + i] = z & 0xff;
    }
  }
  return out;
}

export function decodePaethZigZag(rawBytes: Uint8Array, W: number, H: number): Int16Array {
  const n = W * H;
  const hi = rawBytes.subarray(0, n);
  const lo = rawBytes.subarray(n, 2 * n);
  const o = new Int16Array(n);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      const L = x ? o[i - 1] : y ? o[i - W] : 0;
      const U = y ? o[i - W] : L;
      const UL = x && y ? o[i - W - 1] : U;
      let p: number;
      const mx = L > U ? L : U;
      const mn = L > U ? U : L;
      if (UL >= mx) p = mn;
      else if (UL <= mn) p = mx;
      else p = L + U - UL;
      const z = (hi[i] << 8) | lo[i];
      const r = (z >> 1) ^ -(z & 1);
      o[i] = ((p + r) << 16) >> 16;
    }
  }
  return o;
}

/** Enforce a clean land/sea split: sea <= -2 m, land >= 1 m */
export function applyLandMask(h: Int16Array, ids: Uint8Array) {
  for (let i = 0; i < h.length; i++) {
    const v = h[i];
    if (v > 0) {
      if (v < 1) h[i] = 1;
    } else if (ids[i] > 0 && v > -8) h[i] = 1;
    else if (v > -2) h[i] = -2;
  }
}

export function downsampleHeight(h: Int16Array, W: number, H: number, f: number) {
  const w2 = Math.floor(W / f),
    h2 = Math.floor(H / f);
  const o = new Int16Array(w2 * h2);
  const inv = 1 / (f * f);
  for (let y = 0; y < h2; y++)
    for (let x = 0; x < w2; x++) {
      let s = 0;
      for (let j = 0; j < f; j++) {
        const row = (y * f + j) * W + x * f;
        for (let i = 0; i < f; i++) s += h[row + i];
      }
      o[y * w2 + x] = Math.round(s * inv);
    }
  return { W: w2, H: h2, h: o };
}

export function subsampleIds(ids: Uint8Array, W: number, H: number, f: number) {
  const w2 = Math.floor(W / f),
    h2 = Math.floor(H / f);
  const o = new Uint8Array(w2 * h2);
  const off = f >> 1;
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) o[y * w2 + x] = ids[(y * f + off) * W + x * f + off];
  return o;
}
