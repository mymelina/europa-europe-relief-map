import heightUrl from "../assets/height.txt?url";
import nightUrl from "../assets/night.jpg?url";
import raw from "../data/europe.json";
import GEOLOGY from "../data/geology.json";
import { EXT, SRC_H, SRC_W, lonLatToUV, uvToLonLat } from "./geo";
import { GEO_BASE, PEAKS } from "./places";

export interface Country {
  id: number;
  a3: string;
  iso: string;
  en: string;
  zh: string;
  pop: number;
  cont: string;
  sub: string;
  lab: [number, number] | null;
  bb: [number, number, number, number];
  polys: number[][][];
  rank: number;
  uv?: Float32Array[][];
}
export interface City {
  n: string;
  zh: string;
  x: number;
  y: number;
  p: number;
  c: number;
  a3: string;
}
export interface World {
  countries: Country[];
  cities: City[];
  rivers: { r: number; c: number[] }[];
  lakes: number[][][];
  lakeLabels: { zh: string; en: string; x: number; y: number; a: number }[];
}
export const world = raw as unknown as World;
world.countries.forEach((c, i) => (c.id = i + 1));

function projectRing(r: number[]): Float32Array {
  const o = new Float32Array(r.length);
  for (let i = 0; i < r.length; i += 2) {
    const [u, v] = lonLatToUV(r[i], r[i + 1]);
    o[i] = u;
    o[i + 1] = v;
  }
  return o;
}
for (const c of world.countries) c.uv = c.polys.map((poly) => poly.map(projectRing));

// ---------------------------------------------------------------------------
export async function decodeHeight(): Promise<{ W: number; H: number; h: Int16Array }> {
  const buf = await (await fetch(heightUrl)).arrayBuffer();
  const dv = new DataView(buf);
  const W = dv.getUint32(0, true);
  const H = dv.getUint32(4, true);
  const ds = new DecompressionStream("deflate-raw");
  const body = new Blob([buf.slice(8)]).stream().pipeThrough(ds);
  const rawBytes = new Uint8Array(await new Response(body).arrayBuffer());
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
  return { W, H, h: o };
}

export function loadNightImage(): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = nightUrl;
  });
}

// ---------------------------------------------------------------------------
// scanline rasteriser for the country-id map
const rowsBuf: number[][] = [];
function fillPolygon(ids: Uint8Array, W: number, H: number, id: number, rings: Float32Array[]) {
  if (rowsBuf.length < H) for (let i = rowsBuf.length; i < H; i++) rowsBuf.push([]);
  let rmin = H,
    rmax = -1;
  for (const ring of rings) {
    const n = ring.length / 2;
    if (n < 3) continue;
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      let x0 = ring[2 * k] * W,
        y0 = ring[2 * k + 1] * H,
        x1 = ring[2 * k2] * W,
        y1 = ring[2 * k2 + 1] * H;
      if (y0 === y1) continue;
      if (y0 > y1) {
        [x0, x1] = [x1, x0];
        [y0, y1] = [y1, y0];
      }
      const ra = Math.max(0, Math.ceil(y0 - 0.5));
      const rb = Math.min(H - 1, Math.ceil(y1 - 0.5) - 1);
      const dx = (x1 - x0) / (y1 - y0);
      for (let r = ra; r <= rb; r++) rowsBuf[r].push(x0 + (r + 0.5 - y0) * dx);
      if (ra < rmin) rmin = ra;
      if (rb > rmax) rmax = rb;
    }
  }
  for (let r = rmin; r <= rmax; r++) {
    const xs = rowsBuf[r];
    if (xs.length > 1) {
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = Math.max(0, Math.ceil(xs[k] - 0.5));
        const b = Math.min(W - 1, Math.ceil(xs[k + 1] - 0.5) - 1);
        ids.fill(id, r * W + a, r * W + b + 1);
      }
    }
    xs.length = 0;
  }
}

export function rasterCountries(W: number, H: number): Uint8Array {
  const ids = new Uint8Array(W * H);
  for (const c of world.countries) for (const poly of c.uv!) fillPolygon(ids, W, H, c.id, poly);
  return ids;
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

// ---------------------------------------------------------------------------
export interface Stats {
  area: number; // km2
  mean: number;
  max: number;
  maxLL: [number, number];
  maxName?: string;
  hist: number[]; // 20 bins, 250 m
  coast: boolean;
}

export function computeStats(ids: Uint8Array, h: Int16Array, W: number, H: number): Stats[] {
  const n = world.countries.length + 1;
  const area = new Float64Array(n);
  const hsum = new Float64Array(n);
  const hmax = new Float64Array(n).fill(-1e9);
  const hpos = new Int32Array(n);
  const hist = new Float64Array(n * 20);
  const dLon = (EXT.e - EXT.w) / W;
  for (let y = 0; y < H; y++) {
    const [, lat] = uvToLonLat(0, (y + 0.5) / H);
    const cell = dLon * 111.32 * Math.cos((lat * Math.PI) / 180);
    const w = cell * cell;
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const id = ids[row + x];
      if (!id) continue;
      const v = h[row + x];
      area[id] += w;
      hsum[id] += v * w;
      if (v > hmax[id]) {
        hmax[id] = v;
        hpos[id] = row + x;
      }
      const b = v <= 0 ? 0 : Math.min(19, (v / 250) | 0);
      hist[id * 20 + b] += w;
    }
  }
  const out: Stats[] = [];
  for (let id = 0; id < n; id++) {
    if (!id) {
      out.push({ area: 0, mean: 0, max: 0, maxLL: [0, 0], hist: [], coast: false });
      continue;
    }
    const p = hpos[id];
    const [lon, lat] = uvToLonLat(((p % W) + 0.5) / W, (Math.floor(p / W) + 0.5) / H);
    let name: string | undefined;
    let best = 0.8;
    for (const pk of PEAKS) {
      if (pk.kind === "range") continue;
      const d = Math.hypot(pk.lon - lon, pk.lat - lat);
      if (d < best) {
        best = d;
        name = pk.zh;
      }
    }
    out.push({
      area: area[id],
      mean: area[id] ? hsum[id] / area[id] : 0,
      max: hmax[id],
      maxLL: [lon, lat],
      maxName: name,
      hist: Array.from(hist.subarray(id * 20, id * 20 + 20)).map((v) => (area[id] ? v / area[id] : 0)),
      coast: false,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Overlay canvas: R = borders, G = rivers, B = lakes
export function buildOverlay(w: number): HTMLCanvasElement {
  const h = Math.round((w * SRC_H) / SRC_W);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d", { alpha: false })!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "lighter";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const s = w / 4096;
  const path = (flat: number[]) => {
    for (let i = 0; i < flat.length; i += 2) {
      const [u, v] = lonLatToUV(flat[i], flat[i + 1]);
      if (i === 0) ctx.moveTo(u * w, v * h);
      else ctx.lineTo(u * w, v * h);
    }
  };
  // lakes
  ctx.fillStyle = "rgb(0,0,255)";
  for (const lake of world.lakes) {
    ctx.beginPath();
    for (const ring of lake) {
      path(ring);
      ctx.closePath();
    }
    ctx.fill("evenodd");
  }
  // rivers
  const widths = [0, 3.2, 3.0, 2.8, 2.4, 2.0, 1.6, 1.3, 1.1, 1.0];
  const byRank: number[][][] = widths.map(() => []);
  for (const r of world.rivers) byRank[Math.min(9, Math.max(1, r.r))].push(r.c);
  ctx.strokeStyle = "rgb(0,255,0)";
  for (let rk = 9; rk >= 1; rk--) {
    if (!byRank[rk].length) continue;
    ctx.lineWidth = Math.max(0.8, widths[rk] * s * 1.15);
    ctx.beginPath();
    for (const c of byRank[rk]) path(c);
    ctx.stroke();
  }
  // borders
  ctx.strokeStyle = "rgb(255,0,0)";
  ctx.lineWidth = Math.max(1, 1.5 * s);
  for (const c of world.countries) {
    ctx.beginPath();
    for (const poly of c.polys) for (const ring of poly) {
      path(ring);
      ctx.closePath();
    }
    ctx.stroke();
  }
  return cv;
}

// Academic geology canvas: real IGME5000-EU (BGR, 1:5M) outcrop boundaries,
// recoloured into the 1856 Murchison classes. Base cream = Quaternary / cover.
const GEO_COLORS = ["#d9a0a6", "#c22a4a", "#7cc9c4", "#b9bfae", "#e6dd84", "#f2ecd7", "#df9a3e"];
export function buildGeology(w: number): HTMLCanvasElement {
  const h = Math.round((w * SRC_H) / SRC_W);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = GEO_BASE;
  ctx.fillRect(0, 0, w, h);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const feats = GEOLOGY as unknown as { g: number; r: number[][][] }[];
  for (const f of feats) {
    ctx.fillStyle = GEO_COLORS[f.g] || GEO_COLORS[3];
    ctx.beginPath();
    for (const ring of f.r) {
      for (let i = 0; i < ring.length; i++) {
        const [u, v] = lonLatToUV(ring[i][0], ring[i][1]);
        if (i) ctx.lineTo(u * w, v * h);
        else ctx.moveTo(u * w, v * h);
      }
      ctx.closePath();
    }
    ctx.fill("evenodd");
  }
  return cv;
}

export function sampleBilinear(h: Int16Array, W: number, H: number, u: number, v: number): number {
  const x = Math.min(W - 1.001, Math.max(0, u * W - 0.5));
  const y = Math.min(H - 1.001, Math.max(0, v * H - 0.5));
  const x0 = x | 0,
    y0 = y | 0;
  const fx = x - x0,
    fy = y - y0;
  const i = y0 * W + x0;
  return (h[i] * (1 - fx) + h[i + 1] * fx) * (1 - fy) + (h[i + W] * (1 - fx) + h[i + W + 1] * fx) * fy;
}
