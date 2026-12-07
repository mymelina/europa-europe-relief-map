import { describe, expect, it } from "vitest";
import { EXT, MAP_H, MAP_W, SRC_H, SRC_W, haversine, lonLatToUV, lonLatToWorld, uvToLonLat, uvToWorld, worldToUV } from "./geo";
import { applyLandMask, decodePaethZigZag, downsampleHeight, encodePaethZigZag, subsampleIds } from "./demMath";

describe("Europe Mercator projection & geodesic helpers", () => {
  const cities: [string, number, number][] = [
    ["London", -0.1276, 51.5072],
    ["Paris", 2.3522, 48.8566],
    ["Rome", 12.4964, 41.9028],
    ["Berlin", 13.405, 52.52],
    ["Reykjavik", -21.9426, 64.1466],
    ["Athens", 23.7275, 37.9838],
    ["Istanbul", 28.9784, 41.0082],
  ];

  it("roundtrips lonLatToUV <-> uvToLonLat within 1e-6 degrees", () => {
    for (const [, lon, lat] of cities) {
      const [u, v] = lonLatToUV(lon, lat);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      const [lon2, lat2] = uvToLonLat(u, v);
      expect(lon2).toBeCloseTo(lon, 6);
      expect(lat2).toBeCloseTo(lat, 6);
    }
  });

  it("roundtrips uvToWorld <-> worldToUV accurately", () => {
    for (const [, lon, lat] of cities) {
      const [u, v] = lonLatToUV(lon, lat);
      const [x, z] = lonLatToWorld(lon, lat);
      const [x2, z2] = uvToWorld(u, v);
      expect(x).toBeCloseTo(x2, 9);
      expect(z).toBeCloseTo(z2, 9);
      const [u2, v2] = worldToUV(x, z);
      expect(u2).toBeCloseTo(u, 9);
      expect(v2).toBeCloseTo(v, 9);
    }
  });

  it("computes accurate haversine distances", () => {
    expect(haversine(2.3522, 48.8566, 2.3522, 48.8566)).toBe(0);
    const lonPar = haversine(-0.1276, 51.5072, 2.3522, 48.8566);
    expect(lonPar).toBeGreaterThan(335);
    expect(lonPar).toBeLessThan(350);
    // symmetry
    expect(haversine(2.3522, 48.8566, -0.1276, 51.5072)).toBeCloseTo(lonPar, 9);
  });

  it("maintains valid map aspect ratio and extent", () => {
    expect(EXT.e).toBeGreaterThan(EXT.w);
    expect(EXT.n).toBeGreaterThan(EXT.s);
    expect(MAP_H).toBeCloseTo((MAP_W * SRC_H) / SRC_W, 9);
  });
});

describe("16-bit Paeth + ZigZag DEM codec and raster operations", () => {
  it("losslessly roundtrips alpine elevations and ocean trenches", () => {
    const W = 16;
    const H = 12;
    const input = new Int16Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        // Mix deep sea (-4500m), coastal shelves, and Mont Blanc (~4808m)
        const val = Math.round(Math.sin(x * 0.6) * 2800 + Math.cos(y * 0.8) * 2000 - 300);
        input[y * W + x] = val;
      }
    }
    input[0] = -4500;
    input[W * H - 1] = 4808;

    const encoded = encodePaethZigZag(input, W, H);
    expect(encoded.length).toBe(W * H * 2);
    const decoded = decodePaethZigZag(encoded, W, H);
    expect(Array.from(decoded)).toEqual(Array.from(input));
  });

  it("downsamples height grids accurately by 2x box averaging", () => {
    const h = new Int16Array([
      10, 20, 100, 200,
      30, 40, 300, 400,
      -10, -20, 0, 0,
      -30, -40, 0, 4,
    ]);
    const res = downsampleHeight(h, 4, 4, 2);
    expect(res.W).toBe(2);
    expect(res.H).toBe(2);
    expect(Array.from(res.h)).toEqual([25, 250, -25, 1]);
  });

  it("applies clean land/sea elevation mask", () => {
    const h = new Int16Array([500, 0, -5, -15, -1, 0]);
    const ids = new Uint8Array([1, 1, 1, 1, 0, 0]);
    applyLandMask(h, ids);
    expect(Array.from(h)).toEqual([500, 1, 1, -15, -2, -2]);
  });

  it("subsamples region IDs cleanly", () => {
    const ids = new Uint8Array([
      1, 1, 2, 2,
      1, 1, 2, 2,
      3, 3, 4, 4,
      3, 3, 4, 4,
    ]);
    const sub = subsampleIds(ids, 4, 4, 2);
    expect(Array.from(sub)).toEqual([1, 2, 3, 4]);
  });
});
