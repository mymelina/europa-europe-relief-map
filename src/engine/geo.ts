import meta from "../data/meta.json";

export const EXT = meta.ext as { w: number; e: number; s: number; n: number };
export const SRC_W: number = meta.W;
export const SRC_H: number = meta.H;

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const yN = mercY(EXT.n);
const yS = mercY(EXT.s);

/** world size of the map slab */
export const MAP_W = 200;
export const MAP_H = (MAP_W * SRC_H) / SRC_W;
/** world units per metre of elevation, before exaggeration (true scale at ~50N) */
export const K0 = MAP_W / (((EXT.e - EXT.w) * Math.PI) / 180 * 6371000 * Math.cos((50 * Math.PI) / 180));

export function lonLatToUV(lon: number, lat: number): [number, number] {
  return [(lon - EXT.w) / (EXT.e - EXT.w), (yN - mercY(lat)) / (yN - yS)];
}
export function uvToLonLat(u: number, v: number): [number, number] {
  const lon = EXT.w + u * (EXT.e - EXT.w);
  const y = yN - v * (yN - yS);
  const lat = ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;
  return [lon, lat];
}
export function uvToWorld(u: number, v: number): [number, number] {
  return [(u - 0.5) * MAP_W, (v - 0.5) * MAP_H];
}
export function worldToUV(x: number, z: number): [number, number] {
  return [x / MAP_W + 0.5, z / MAP_H + 0.5];
}
export function lonLatToWorld(lon: number, lat: number): [number, number] {
  const [u, v] = lonLatToUV(lon, lat);
  return uvToWorld(u, v);
}
export function haversine(lon1: number, lat1: number, lon2: number, lat2: number) {
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}
