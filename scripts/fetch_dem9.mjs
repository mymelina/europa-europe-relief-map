// High-precision DEM upgrade: AWS terrarium z9 (real SRTM/GEBCO) -> meta grid.
// Memory-frugal: tile-row bands (no full mosaic) + streaming deflate encode.
// Output format identical to decodeHeight(): [W LE][H LE][deflate-raw(hiPlane ++ loPlane)]
// Usage: node scripts/fetch_dem9.mjs
import fs from "fs";
import path from "path";
import https from "https";
import zlib from "zlib";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const meta = JSON.parse(fs.readFileSync(path.join(ROOT, "src", "data", "meta.json"), "utf8"));
const W = meta.W, H = meta.H;
const { w: LON0, e: LON1, s: LAT0, n: LAT1 } = meta.ext;

const Z = 9, TS = 256, WORLD = TS * 2 ** Z;
const MARGIN = 0.15;
const lon2px = (lon) => ((lon + 180) / 360) * WORLD;
const lat2py = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * WORLD;
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const yN = mercY(LAT1), yS = mercY(LAT0);

const x0 = Math.floor(lon2px(LON0 - MARGIN) / TS), x1 = Math.floor(lon2px(LON1 + MARGIN) / TS);
const y0 = Math.floor(lat2py(LAT1 + MARGIN) / TS), y1 = Math.floor(lat2py(LAT0 - MARGIN) / TS);
const MW = (x1 - x0 + 1) * TS;
console.log(`tiles z${Z}: x ${x0}..${x1}, y ${y0}..${y1}  (${(x1 - x0 + 1) * (y1 - y0 + 1)} tiles), mosaic ${MW}x${(y1 - y0 + 1) * TS}`);

const tileDir = "D:/mapdem/tiles/" + Z;
fs.mkdirSync(tileDir, { recursive: true });

function fetchTile(x, y) {
  const fp = path.join(tileDir, `${x}_${y}.png`);
  if (fs.existsSync(fp) && fs.statSync(fp).size > 100) return Promise.resolve(fp);
  const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`;
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 30000 }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode} ${url}`)); }
      const chunks = [];
      res.on("data", (d) => chunks.push(d));
      res.on("end", () => { const b = Buffer.concat(chunks); fs.writeFileSync(fp, b); resolve(fp); });
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timeout " + url)));
    req.on("error", reject);
  });
}

async function fetchAll() {
  const jobs = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]);
  let done = 0; const failed = [];
  const CONC = 32;
  let idx = 0;
  async function worker() {
    while (idx < jobs.length) {
      const [x, y] = jobs[idx++];
      let ok = false;
      for (let t = 0; t < 5 && !ok; t++) {
        try { await fetchTile(x, y); ok = true; } catch { await new Promise((r) => setTimeout(r, 800 * (t + 1))); }
      }
      if (!ok) failed.push([x, y]);
      done++;
      if (done % 500 === 0) console.log(`downloaded ${done}/${jobs.length}`);
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  if (failed.length) { console.error("FAILED tiles:", failed.length, failed.slice(0, 10)); process.exit(1); }
  console.log(`all ${jobs.length} tiles cached`);
}

function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not png");
  let off = 8, w = 0, h = 0, depth = 0, ctype = 0, interlace = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; ctype = data[9]; interlace = data[12]; }
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    off += 12 + len;
  }
  if (depth !== 8 || interlace !== 0 || (ctype !== 2 && ctype !== 6)) throw new Error("unsupported png");
  const ch = ctype === 2 ? 3 : 4;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const out = Buffer.alloc(h * stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[p++];
    const row = y * stride, prev = row - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[row + x - ch] : 0;
      const b = y > 0 ? out[prev + x] : 0;
      const c = y > 0 && x >= ch ? out[prev + x - ch] : 0;
      let v = raw[p + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[row + x] = v & 0xff;
    }
    p += stride;
  }
  return { width: w, height: h, channels: ch, data: out };
}

// ---- band cache: only a few tile-rows resident at once ----
const bands = new Map();
function loadBand(ty) {
  if (bands.has(ty)) return bands.get(ty);
  const band = new Int16Array(MW * TS);
  for (let tx = x0; tx <= x1; tx++) {
    const img = decodePng(fs.readFileSync(path.join(tileDir, `${tx}_${ty}.png`)));
    const ch = img.channels;
    for (let r = 0; r < TS; r++) {
      const dst = r * MW + (tx - x0) * TS;
      for (let c = 0; c < TS; c++) {
        const s = (r * TS + c) * ch;
        band[dst + c] = Math.round(img.data[s] * 256 + img.data[s + 1] + img.data[s + 2] / 256 - 32768);
      }
    }
  }
  bands.set(ty, band);
  if (bands.size > 3) bands.delete(bands.keys().next().value);
  return band;
}
function sampleMos(px, py) {
  const gx = px - x0 * TS - 0.5, gy = py - y0 * TS - 0.5;
  const ix = Math.max(0, Math.min(MW - 2, Math.floor(gx)));
  const iy = Math.max(0, Math.min((y1 - y0 + 1) * TS - 2, Math.floor(gy)));
  const fx = Math.max(0, Math.min(1, gx - ix)), fy = Math.max(0, Math.min(1, gy - iy));
  const b0 = loadBand(y0 + Math.floor(iy / TS)), b1 = loadBand(y0 + Math.floor((iy + 1) / TS));
  const r0 = iy % TS, r1 = (iy + 1) % TS;
  const h = (b, r, i) => b[r * MW + i];
  return (h(b0, r0, ix) * (1 - fx) + h(b0, r0, ix + 1) * fx) * (1 - fy) + (h(b1, r1, ix) * (1 - fx) + h(b1, r1, ix + 1) * fx) * fy;
}

await fetchAll();
const hgtCache = "D:/mapdem/hgt_" + W + "x" + H + ".bin";
let hgt;
if (fs.existsSync(hgtCache) && fs.statSync(hgtCache).size === W * H * 2) {
  console.log("loading cached resampled grid");
  hgt = new Int16Array(fs.readFileSync(hgtCache).buffer);
} else {
console.log(`resampling to ${W}x${H} Mercator grid (bands, low memory)`);
hgt = new Int16Array(W * H);
let mn = 1e9, mx = -1e9;
for (let j = 0; j < H; j++) {
  const v = (j + 0.5) / H;
  const y = yN - v * (yN - yS);
  const lat = ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;
  const py = lat2py(lat);
  for (let i = 0; i < W; i++) {
    const lon = LON0 + ((i + 0.5) / W) * (LON1 - LON0);
    const h = sampleMos(lon2px(lon), py);
    if (h < mn) mn = h; if (h > mx) mx = h;
    hgt[j * W + i] = Math.max(-32768, Math.min(32767, Math.round(h)));
  }
  if (j % 1000 === 0) console.log(`row ${j}/${H}`);
}
bands.clear();
fs.writeFileSync(hgtCache, Buffer.from(hgt.buffer));
console.log(`elevation range: ${mn.toFixed(1)} .. ${mx.toFixed(1)} m`);
}

// ---- streaming MED + zigzag encode: hi plane pass then lo plane pass ----
console.log("encoding height.txt (streaming deflate, two plane passes)");
const out = path.join(ROOT, "src", "assets", "height.txt");
const header = Buffer.alloc(8);
header.writeUInt32LE(W, 0); header.writeUInt32LE(H, 4);
const ws = fs.createWriteStream(out);
ws.write(header);
const def = zlib.createDeflateRaw({ level: 9 });
def.pipe(ws);
function medResidual(y, x) {
  const i = y * W + x;
  const L = x ? hgt[i - 1] : y ? hgt[i - W] : 0;
  const U = y ? hgt[i - W] : L;
  const UL = x && y ? hgt[i - W - 1] : U;
  let p;
  const mx2 = L > U ? L : U;
  const mn2 = L > U ? U : L;
  if (UL >= mx2) p = mn2;
  else if (UL <= mn2) p = mx2;
  else p = L + U - UL;
  const r = hgt[i] - p;
  const z = r >= 0 ? 2 * r : -2 * r - 1;
  if (z < 0 || z > 65535) throw new Error(`zigzag overflow at ${x},${y}: r=${r}`);
  return z;
}
const rowBuf = Buffer.alloc(W);
for (let pass = 0; pass < 2; pass++) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const z = medResidual(y, x);
      rowBuf[x] = pass === 0 ? z >> 8 : z & 255;
    }
    def.write(Buffer.from(rowBuf));
    if (y % 4000 === 0) console.log(`encode pass${pass} row ${y}/${H}`);
  }
}
def.end();
await new Promise((res, rej) => { ws.on("finish", res); ws.on("error", rej); def.on("error", rej); });
console.log(`height.txt written: ${(fs.statSync(out).size / 1048576).toFixed(2)} MB`);

// ---- round-trip verification (streaming decode, sampled compare) ----
{
  const buf = fs.readFileSync(out);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const VW = dv.getUint32(0, true), VH = dv.getUint32(4, true);
  const rawBytes = zlib.inflateRawSync(buf.subarray(8));
  const nn = VW * VH;
  let bad = 0;
  const cur = new Int16Array(VW);
  const up = new Int16Array(VW);
  for (let y = 0; y < VH; y++) {
    for (let x = 0; x < VW; x++) {
      const i = y * VW + x;
      const L = x ? cur[x - 1] : y ? up[x] : 0;
      const U = y ? up[x] : L;
      const UL = x && y ? up[x - 1] : U;
      let p;
      const mx2 = L > U ? L : U;
      const mn2 = L > U ? U : L;
      if (UL >= mx2) p = mn2;
      else if (UL <= mn2) p = mx2;
      else p = L + U - UL;
      const z = (rawBytes[i] << 8) | rawBytes[nn + i];
      const r = (z >> 1) ^ -(z & 1);
      const val = ((p + r) << 16) >> 16;
      cur[x] = val;
      if (i % 97 === 0 && val !== hgt[i]) bad++;
    }
    up.set(cur);
    if (y % 4000 === 0) console.log(`verify row ${y}/${VH}`);
  }
  if (VW !== W || VH !== H || bad) throw new Error(`round-trip FAILED (bad samples: ${bad})`);
  console.log("round-trip decode verification: OK");
}

// ---- hypsometric preview ----
{
  const PW = 840, PH = Math.round((PW * H) / W);
  const stride = PW * 3;
  const raw = Buffer.alloc(PH * (stride + 1));
  const ramp = (h) => {
    if (h < 0) { const t = Math.min(1, -h / 4000); return [10 + 20 * (1 - t), 40 + 80 * (1 - t), 90 + 90 * (1 - t)]; }
    const stops = [[0, 43, 102, 80], [300, 84, 140, 84], [900, 158, 170, 97], [1700, 203, 181, 117], [2900, 189, 138, 89], [4100, 148, 102, 80], [5300, 170, 148, 140], [6700, 247, 249, 255]];
    for (let s = 0; s < stops.length - 1; s++) {
      if (h <= stops[s + 1][0]) {
        const t = (h - stops[s][0]) / (stops[s + 1][0] - stops[s][0]);
        return [1, 2, 3].map((c) => Math.round(stops[s][c] + (stops[s + 1][c] - stops[s][c]) * t));
      }
    }
    return [255, 255, 255];
  };
  for (let j = 0; j < PH; j++) {
    raw[j * (stride + 1)] = 0;
    for (let i = 0; i < PW; i++) {
      const sj = Math.floor((j / PH) * H), si = Math.floor((i / PW) * W);
      const c = ramp(hgt[sj * W + si]);
      const d = j * (stride + 1) + 1 + i * 3;
      raw[d] = c[0]; raw[d + 1] = c[1]; raw[d + 2] = c[2];
    }
  }
  const crcT = (() => { const t = new Uint32Array(256); for (let nn = 0; nn < 256; nn++) { let c = nn; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 0; t[nn] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0); b.write(type, 4, "ascii"); data.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(PW, 0); ihdr.writeUInt32BE(PH, 4); ihdr[8] = 8; ihdr[9] = 2;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0)),
  ]);
  fs.writeFileSync(path.join(ROOT, "scripts", "preview9.png"), png);
  console.log("preview9.png written");
}