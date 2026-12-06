// Historical-evolution layer: real historical polity boundaries
// (aourednik/historical-basemaps, WGS84, GPL-3.0), full-world high fidelity,
// with Chinese renderings + a curated civilization encyclopedia.
import raw from "../data/history.json";
import meta from "../data/hist_meta.json";
import { SRC_H, SRC_W, lonLatToUV } from "./geo";

export interface HistFeature {
  n: string;
  s: string;
  c: number;
  p: number;
  lx: number;
  ly: number;
  r: number[][][];
}
export interface HistEpoch {
  y: number;
  f: HistFeature[];
}
const DATA = raw as unknown as { palette: string[]; epochs: HistEpoch[] };
export const HIST_PALETTE = DATA.palette;
export const HIST_EPOCHS = DATA.epochs;
export const HIST_YEARS = DATA.epochs.map((e) => e.y);

const META = meta as unknown as {
  zh: Record<string, string>;
  info: Record<string, { k: string; p: string; c: string; d: string }>;
};
export const HIST_ZH = META.zh;
export const HIST_INFO = META.info;

export function histName(f: HistFeature): string {
  return HIST_ZH[f.n] || f.n;
}
export function histSub(f: HistFeature): string {
  return HIST_ZH[f.n] ? f.n : "";
}
export function yearLabel(y: number): string {
  return y < 0 ? `前 ${-y}` : `${y}`;
}

const PREC_ALPHA = [0, 0.55, 0.78, 0.92];

/** Rasterise one epoch's polity outcrops into a transparent canvas. */
export function buildHistoryCanvas(idx: number, w: number): HTMLCanvasElement {
  const h = Math.round((w * SRC_H) / SRC_W);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const ep = HIST_EPOCHS[idx];
  if (!ep) return cv;
  for (const f of ep.f) {
    const col = HIST_PALETTE[f.c] || HIST_PALETTE[0];
    const a = PREC_ALPHA[f.p] ?? 0.8;
    const path = () => {
      ctx.beginPath();
      for (const ring of f.r) {
        for (let i = 0; i < ring.length; i++) {
          const [u, v] = lonLatToUV(ring[i][0], ring[i][1]);
          if (i) ctx.lineTo(u * w, v * h);
          else ctx.moveTo(u * w, v * h);
        }
        ctx.closePath();
      }
    };
    if (f.p === 1) {
      ctx.shadowColor = col;
      ctx.shadowBlur = w / 340;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = a;
    ctx.fillStyle = col;
    path();
    ctx.fill("evenodd");
    ctx.shadowBlur = 0;
    ctx.globalAlpha = Math.min(0.85, a + 0.1);
    ctx.strokeStyle = "rgba(38,28,18,0.6)";
    ctx.lineWidth = Math.max(0.6, w / 3072);
    path();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return cv;
}

/** White mask of a single polity (whole territory) for selection highlight. */
export function buildHistSelectCanvas(idx: number, fi: number, w: number): HTMLCanvasElement {
  const h = Math.round((w * SRC_H) / SRC_W);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);
  const f = HIST_EPOCHS[idx]?.f[fi];
  if (!f) return cv;
  ctx.fillStyle = "#ffffff";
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
  return cv;
}

function ringBBox(ring: number[][]): [number, number, number, number] {
  let x0 = 999, x1 = -999, y0 = 999, y1 = -999;
  for (const [x, y] of ring) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}
function featBBox(f: HistFeature): [number, number, number, number] {
  let x0 = 999, x1 = -999, y0 = 999, y1 = -999;
  for (const ring of f.r) {
    const bb = ringBBox(ring);
    if (bb[0] < x0) x0 = bb[0];
    if (bb[2] > x1) x1 = bb[2];
    if (bb[1] < y0) y0 = bb[1];
    if (bb[3] > y1) y1 = bb[3];
  }
  return [x0, y0, x1, y1];
}
function pointInRing(x: number, y: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Hit-test a lon/lat against the epoch's polities (even-odd, holes respected). */
export function hitHist(lon: number, lat: number, idx: number): number {
  const ep = HIST_EPOCHS[idx];
  if (!ep) return -1;
  for (let fi = 0; fi < ep.f.length; fi++) {
    const f = ep.f[fi];
    let x0 = 999, x1 = -999, y0 = 999, y1 = -999;
    for (const ring of f.r) {
      const bb = ringBBox(ring);
      if (bb[0] < x0) x0 = bb[0];
      if (bb[2] > x1) x1 = bb[2];
      if (bb[1] < y0) y0 = bb[1];
      if (bb[3] > y1) y1 = bb[3];
    }
    if (lon < x0 || lon > x1 || lat < y0 || lat > y1) continue;
    let inside = false;
    for (const ring of f.r) if (pointInRing(lon, lat, ring)) inside = !inside;
    if (inside) return fi;
  }
  return -1;
}

export interface HistLabel {
  text: string;
  sub: string;
  lon: number;
  lat: number;
  span: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export function getHistLabels(idx: number): HistLabel[] {
  const ep = HIST_EPOCHS[idx];
  if (!ep) return [];
  const out: HistLabel[] = [];
  for (const f of ep.f) {
    const ring = f.r[0];
    if (!ring) continue;
    const bb = featBBox(f);
    out.push({ text: histName(f), sub: histSub(f), lon: f.lx, lat: f.ly, span: Math.max(bb[2] - bb[0], bb[3] - bb[1]), x0: bb[0], y0: bb[1], x1: bb[2], y1: bb[3] });
  }
  out.sort((a, b) => b.span - a.span);
  return out;
}

export interface HistInfo {
  zh: string;
  en: string;
  kind: string;
  period: string;
  capital: string;
  desc: string;
  years: [number, number];
  epochs: number;
  span: number;
  precision: number;
  color: string;
}
/** Assemble the civilization / polity dossier for the info panel. */
export function histInfoFor(idx: number, fi: number): HistInfo | null {
  const f = HIST_EPOCHS[idx]?.f[fi];
  if (!f) return null;
  const zh = histName(f);
  const curated = HIST_INFO[f.n];
  let ymin = 9999, ymax = -9999, count = 0;
  for (const e of HIST_EPOCHS) {
    if (e.f.some((k) => histName(k) === zh)) {
      count++;
      if (e.y < ymin) ymin = e.y;
      if (e.y > ymax) ymax = e.y;
    }
  }
  const bb = featBBox(f);
  const span = Math.max(bb[2] - bb[0], bb[3] - bb[1]);
  const period = curated ? curated.p : count ? `${yearLabel(ymin)} — ${yearLabel(ymax)}` : "—";
  const kind = curated ? curated.k : /culture|Hunter|Foragers|Neolithic|Mesolithic|Farmers|Beaker|Ware|Pottery|burials|combware/i.test(f.n) ? "考古文化/族群" : "政体";
  const desc = curated
    ? curated.d
    : `${zh}${HIST_ZH[f.n] ? `（${f.n}）` : ""}是见于本图集历史节点的政治/文化实体，约活跃于 ${yearLabel(ymin)} 至 ${yearLabel(ymax)}，共出现于 ${count} 个时间节点。其疆域依实测历史边界矢量整体绘制；古代边界精度较低，范围仅作学术示意。`;
  return {
    zh,
    en: f.n,
    kind,
    period,
    capital: curated ? curated.c : "—",
    desc,
    years: [ymin, ymax],
    epochs: count,
    span,
    precision: f.p,
    color: HIST_PALETTE[f.c] || HIST_PALETTE[0],
  };
}