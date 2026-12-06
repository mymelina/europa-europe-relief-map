import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  applyLandMask,
  buildGeology,
  buildOverlay,
  computeStats,
  decodeHeight,
  downsampleHeight,
  loadNightImage,
  rasterCountries,
  sampleBilinear,
  subsampleIds,
  world,
  type Country,
  type Stats,
} from "./data";
import { EXT, MAP_H, MAP_W, K0, SRC_W, SRC_H, haversine, lonLatToUV, lonLatToWorld, uvToLonLat, uvToWorld, worldToUV } from "./geo";
import { PEAKS, RIVERS, SEAS } from "./places";
import { buildHistoryCanvas, getHistLabels, HIST_EPOCHS, histName, histSub, histInfoFor, hitHist, buildHistSelectCanvas, type HistLabel, type HistInfo } from "./history";
import { skirtFrag, skirtVert, terrainFrag, terrainVert } from "./shaders";

export type Tier = 0 | 1 | 2;

export interface CountryInfo {
  id: number;
  a3: string;
  zh: string;
  en: string;
  pop: number;
  capital?: { zh: string; en: string };
  stats: Stats;
  cities: { zh: string; en: string; pop: number }[];
  european: boolean;
}
export interface HoverInfo {
  lon: number;
  lat: number;
  elev: number;
  country?: string;
  countryId: number;
  x: number;
  y: number;
}
export interface MeasureResult {
  a: [number, number];
  b: [number, number];
  dist: number;
  profile: number[];
  dists: number[];
  min: number;
  max: number;
  ascent: number;
  descent: number;
}
export interface Callbacks {
  onProgress: (msg: string, p: number) => void;
  onHover: (h: HoverInfo | null) => void;
  onSelect: (c: CountryInfo | null) => void;
  onHistSelect: (s: HistInfo | null) => void;
  onFps: (fps: number, tris: number) => void;
  onMeasure: (m: MeasureResult | null, pointsPlaced: number) => void;
}
export interface Layers {
  borders: boolean;
  rivers: boolean;
  contours: boolean;
  grid: boolean;
  lblCountries: boolean;
  lblCities: boolean;
  lblNature: boolean;
}

const TIERS = [
  { name: "流畅", f: 4, chunks: 4, seg: 120, overlay: 2048, night: 1024, shSteps: 0, shGrow: 0.3, detail: 0, dpr: 1 },
  { name: "均衡", f: 2, chunks: 6, seg: 200, overlay: 3072, night: 2048, shSteps: 16, shGrow: 0.26, detail: 0.5, dpr: 1.5 },
  { name: "极致", f: 1, chunks: 8, seg: 320, overlay: 4096, night: 4096, shSteps: 30, shGrow: 0.17, detail: 1.0, dpr: 2 },
];
export const TIER_INFO = TIERS.map((t) => ({ name: t.name, tex: Math.round(SRC_W / t.f), mesh: t.chunks * t.seg }));

const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC","Hiragino Sans GB",system-ui,sans-serif';
const EURO_EXTRA = new Set(["TUR", "GEO", "ARM", "AZE", "CYP", "KAZ", "KOS"]);

interface Label {
  kind: "country" | "capital" | "city" | "peak" | "range" | "sea" | "river" | "lake";
  text: string;
  sub?: string;
  x: number;
  z: number;
  hm: number;
  prio: number;
  rank: number;
  cid?: number;
  european?: boolean;
  tw?: number;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const sstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export class Engine {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  private cb: Callbacks;
  private container: HTMLElement;
  private labelCv: HTMLCanvasElement;
  private lctx: CanvasRenderingContext2D;
  private raf = 0;
  private disposed = false;
  private clock = new THREE.Clock();

  // data
  private full!: { W: number; H: number; h: Int16Array; ids: Uint8Array };
  private cpu!: { W: number; H: number; h: Int16Array; ids: Uint8Array };
  private stats: Stats[] = [];
  private halfTable = new Uint16Array(12001);
  private labels: Label[] = [];
  private nightImg!: HTMLImageElement;

  // gpu
  private U: Record<string, { value: any }> = {};
  private group = new THREE.Group();
  private textures: THREE.Texture[] = [];
  private geoms: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private tierIdx: Tier = 1;
  private triCount = 0;

  // state
  private style = 0;
  private dayTarget = 1;
  private exag = 12;
  private sunAz = 315;
  private sunAlt = 32;
  private layers: Layers = { borders: true, rivers: true, contours: false, grid: false, lblCountries: true, lblCities: true, lblNature: true };
  private selected = 0;
  private hover = 0;
  private selMix = 0;
  private rotate = true;
  private fly: null | { t: number; dur: number; t0: THREE.Vector3; t1: THREE.Vector3; r0: number; r1: number; p0: number; p1: number; th: number } = null;
  private tour = false;
  private tourIdx = 0;
  private tourTimer = 0;
  private measureOn = false;
  private measurePts: [number, number][] = [];
  private measureGroup = new THREE.Group();
  private cursor!: THREE.Mesh;
  private pointerClient = { x: 0, y: 0 };
  private pointerInside = false;
  private pickPending = false;
  private downPos = { x: 0, y: 0, t: 0 };
  private fpsFrames = 0;
  private fpsT = 0;
  public lastCamKey = "";

  constructor(container: HTMLElement, labelCv: HTMLCanvasElement, cb: Callbacks) {
    this.container = container;
    this.labelCv = labelCv;
    this.lctx = labelCv.getContext("2d")!;
    this.cb = cb;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.touchAction = "none";
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.4, 3000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    const c = this.controls;
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.minDistance = 5;
    c.maxDistance = 450;
    c.maxPolarAngle = 1.38;
    c.screenSpacePanning = false;
    c.autoRotateSpeed = 1.4;
    c.zoomSpeed = 1.1;
    c.addEventListener("start", () => {
      this.fly = null;
      this.tour = false;
      this.cb.onMeasure(null, -1); // signal manual interaction to UI (tour off)
    });

    for (let i = 0; i <= 12000; i++) this.halfTable[i] = THREE.DataUtils.toHalfFloat(i - 6000);

    this.initUniforms();
    this.scene.add(this.group, this.measureGroup);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 1, 48),
      new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 10;
    ring.visible = false;
    this.cursor = ring;
    this.scene.add(ring);

    const el = this.renderer.domElement;
    el.addEventListener("pointermove", this.onMove);
    el.addEventListener("pointerleave", this.onLeave);
    el.addEventListener("pointerdown", this.onDown);
    el.addEventListener("pointerup", this.onUp);
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(container);
    this.ro = ro;
    this.resize();
    const hv = this.homeView();
    c.target.copy(hv.target);
    this.camera.position.copy(hv.target).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(hv.d, hv.polar, 0)));
    c.update();
  }
  private stylePolar() {
    return [0.42, 0.26, 0.4, 0.34][this.style] ?? 0.42;
  }
  private homeView() {
    const a = this.camera.aspect;
    const d = clamp(285 * Math.pow(Math.max(1, 1.65 / a), 0.8), 270, 430);
    return { target: new THREE.Vector3(a > 1.3 ? -14 : 0, 0, 10), d, polar: this.stylePolar() };
  }
  /** Gentle reframe to the style's signature viewing angle (keeps selection). */
  reframeForStyle() {
    if (this.selected) return;
    const hv = this.homeView();
    this.startFly(hv.target, hv.d, hv.polar, true);
  }
  private initUniforms() {
    const U = this.U;
    const set = (k: string, v: any) => (U[k] = { value: v });
    set("uEdge", new THREE.Vector2(0.001, 0.001));
    set("uVS", K0 * this.exag);
    set("uStyle", this.style);
    set("uDay", this.dayTarget);
    set("uSun", new THREE.Vector3());
    set("uMoon", new THREE.Vector3());
    set("uTime", 0);
    set("uSel", this.selected);
    set("uSelMix", this.selMix);
    set("uHover", 0);
    set("uLayers", new THREE.Vector4(1, 1, 0, 0));
    set("uCamDist", 250);
    set("uStep", 1);
    set("uHMax", 5600 * K0 * this.exag);
    set("uDepth", 3.2);
    set("uShSteps", 0);
    set("uShGrow", 0.2);
    set("uDetail", 0);
    const ph = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    ph.needsUpdate = true;
    set("uHist", ph);
    set("uHistPrev", ph);
    set("uHistBlend", 1);
    set("uHistSel", ph);
    set("uHistSelMix", 0);
    set("uHistHover", ph);
    set("uHistHoverOn", 0);
    this.updateSun();
    this.updateLayers();
  }
  private ro: ResizeObserver;
  private histIdx = 0;
  private histLabels: HistLabel[] = [];
  private histPrevTex: THREE.Texture | null = null;
  private histSel = -1;
  private histSelTarget = 0;
  private histHover = -1;

  // ------------------------------------------------------------------ init
  async init(tier: Tier) {
    const tick = () => new Promise((r) => setTimeout(r, 20));
    this.cb.onProgress(`解码高程数据 (${SRC_W} × ${SRC_H})…`, 0.08);
    await tick();
    const d = await decodeHeight();
    this.cb.onProgress("栅格化国家边界…", 0.38);
    await tick();
    const ids = rasterCountries(d.W, d.H);
    this.cb.onProgress("海陆分离与地形统计…", 0.5);
    await tick();
    applyLandMask(d.h, ids);
    this.full = { W: d.W, H: d.H, h: d.h, ids };
    const cpu = downsampleHeight(d.h, d.W, d.H, 4);
    this.cpu = { ...cpu, ids: subsampleIds(ids, d.W, d.H, 4) };
    this.stats = computeStats(ids, d.h, d.W, d.H);
    this.cb.onProgress("载入 VIIRS 夜光影像…", 0.62);
    await tick();
    this.nightImg = await loadNightImage();
    this.buildLabels();
    await this.buildTier(tier);
    this.cb.onProgress("准备就绪", 1);
    this.loop();
  }

  async setTier(t: Tier) {
    if (t === this.tierIdx && this.group.children.length) return;
    this.cb.onProgress(`切换到「${TIERS[t].name}」档…`, 0.2);
    await new Promise((r) => setTimeout(r, 30));
    await this.buildTier(t);
    this.cb.onProgress("完成", 1);
  }

  private disposeTier() {
    for (const m of [...this.group.children]) this.group.remove(m);
    this.textures.forEach((t) => t.dispose());
    this.geoms.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
    this.textures = [];
    this.geoms = [];
    this.mats = [];
  }

  private async buildTier(tier: Tier) {
    const T = TIERS[tier];
    const tick = () => new Promise((r) => setTimeout(r, 16));
    this.disposeTier();
    this.tierIdx = tier;
    const { W, H, h, ids } = this.full;
    this.cb.onProgress("上传高程纹理到 GPU…", 0.7);
    await tick();
    let hs = { W, H, h };
    let is = ids;
    if (T.f > 1) {
      hs = downsampleHeight(h, W, H, T.f);
      is = subsampleIds(ids, W, H, T.f);
    }
    const half = new Uint16Array(hs.W * hs.H);
    const tab = this.halfTable;
    for (let i = 0; i < half.length; i++) half[i] = tab[hs.h[i] + 6000];
    const hTex = new THREE.DataTexture(half, hs.W, hs.H, THREE.RedFormat, THREE.HalfFloatType);
    hTex.minFilter = hTex.magFilter = THREE.LinearFilter;
    hTex.wrapS = hTex.wrapT = THREE.ClampToEdgeWrapping;
    hTex.generateMipmaps = false;
    hTex.unpackAlignment = 1;
    hTex.needsUpdate = true;
    const idTex = new THREE.DataTexture(is as unknown as Uint8Array<ArrayBuffer>, hs.W, hs.H, THREE.RedFormat, THREE.UnsignedByteType);
    idTex.minFilter = idTex.magFilter = THREE.NearestFilter;
    idTex.generateMipmaps = false;
    idTex.unpackAlignment = 1;
    idTex.needsUpdate = true;

    this.cb.onProgress("绘制河流 · 湖泊 · 国界图层…", 0.8);
    await tick();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const ovTex = new THREE.CanvasTexture(buildOverlay(T.overlay));
    ovTex.flipY = false;
    ovTex.colorSpace = THREE.NoColorSpace;
    ovTex.anisotropy = Math.min(8, maxAniso);
    ovTex.generateMipmaps = true;
    ovTex.minFilter = THREE.LinearMipmapLinearFilter;
    ovTex.needsUpdate = true;
    const geoTex = new THREE.CanvasTexture(buildGeology(3072));
    geoTex.flipY = false;
    geoTex.colorSpace = THREE.NoColorSpace;
    geoTex.anisotropy = Math.min(4, maxAniso);
    geoTex.needsUpdate = true;
    const histCanvas = buildHistoryCanvas(this.histIdx, 2048);
    const mkHist = () => {
      const t = new THREE.CanvasTexture(histCanvas);
      t.flipY = false;
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = Math.min(4, maxAniso);
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.needsUpdate = true;
      return t;
    };
    const histTex = mkHist();
    const histPrevTex = mkHist();
    this.histPrevTex = histPrevTex;
    this.histLabels = getHistLabels(this.histIdx);
    const nc = document.createElement("canvas");
    nc.width = T.night;
    nc.height = Math.round((T.night * hs.H) / hs.W);
    const nctx = nc.getContext("2d")!;
    nctx.imageSmoothingQuality = "high";
    nctx.drawImage(this.nightImg, 0, 0, nc.width, nc.height);
    const nTex = new THREE.CanvasTexture(nc);
    nTex.flipY = false;
    nTex.colorSpace = THREE.NoColorSpace;
    nTex.generateMipmaps = true;
    nTex.minFilter = THREE.LinearMipmapLinearFilter;
    nTex.anisotropy = Math.min(4, maxAniso);
    nTex.needsUpdate = true;
    this.textures.push(hTex, idTex, ovTex, geoTex, nTex, histTex, histPrevTex);

    const U = this.U;
    const set = (k: string, v: any) => {
      if (U[k]) U[k].value = v;
      else U[k] = { value: v };
    };
    set("uHeight", hTex);
    set("uCountry", idTex);
    set("uOverlay", ovTex);
    set("uGeo", geoTex);
    set("uHist", histTex);
    set("uHistPrev", histPrevTex);
    set("uHistBlend", 1);
    const selCv = document.createElement("canvas");
    selCv.width = 64;
    selCv.height = 64;
    const selTex = new THREE.CanvasTexture(selCv);
    selTex.flipY = false;
    selTex.colorSpace = THREE.NoColorSpace;
    selTex.needsUpdate = true;
    set("uHistSel", selTex);
    set("uHistSelMix", 0);
    this.histSel = -1;
    this.histSelTarget = 0;
    this.textures.push(selTex);
    const hovCv = document.createElement("canvas");
    hovCv.width = 64;
    hovCv.height = 64;
    const hovTex = new THREE.CanvasTexture(hovCv);
    hovTex.flipY = false;
    hovTex.colorSpace = THREE.NoColorSpace;
    hovTex.needsUpdate = true;
    set("uHistHover", hovTex);
    set("uHistHoverOn", 0);
    this.histHover = -1;
    this.textures.push(hovTex);
    set("uNight", nTex);
    set("uTexel", new THREE.Vector2(1 / hs.W, 1 / hs.H));
    set("uMap", new THREE.Vector2(MAP_W, MAP_H));
    set("uLatY", new THREE.Vector2(Math.log(Math.tan(Math.PI / 4 + (EXT.n * Math.PI) / 360)), Math.log(Math.tan(Math.PI / 4 + (EXT.s * Math.PI) / 360))));
    set("uShSteps", T.shSteps);
    set("uShGrow", T.shGrow);
    set("uDetail", T.detail);
    this.updateSun();
    this.updateLayers();

    this.cb.onProgress("生成地形网格…", 0.9);
    await tick();
    const N = T.chunks;
    const cw = MAP_W / N,
      ch = MAP_H / N;
    const geom = new THREE.PlaneGeometry(cw, ch, T.seg, T.seg);
    geom.rotateX(-Math.PI / 2);
    const hMaxW = 6000 * K0 * 40;
    geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, hMaxW * 0.3, 0), Math.hypot(cw / 2, ch / 2, hMaxW * 0.4));
    geom.boundingBox = new THREE.Box3(new THREE.Vector3(-cw / 2, 0, -ch / 2), new THREE.Vector3(cw / 2, hMaxW, ch / 2));
    this.geoms.push(geom);
    const mat = new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader: terrainVert,
      fragmentShader: terrainFrag,
    });
    this.mats.push(mat);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const m = new THREE.Mesh(geom, mat);
        m.position.set(-MAP_W / 2 + (i + 0.5) * cw, 0, -MAP_H / 2 + (j + 0.5) * ch);
        m.frustumCulled = true;
        this.group.add(m);
      }
    this.triCount = N * N * T.seg * T.seg * 2;

    // skirt
    const skirtGeo = this.buildSkirt(1200);
    this.geoms.push(skirtGeo);
    const skirtMat = new THREE.ShaderMaterial({
      uniforms: { uHeight: U.uHeight, uMap: U.uMap, uVS: U.uVS, uDepth: U.uDepth, uStyle: U.uStyle, uDay: U.uDay },
      vertexShader: skirtVert,
      fragmentShader: skirtFrag,
      side: THREE.DoubleSide,
    });
    this.mats.push(skirtMat);
    const sk = new THREE.Mesh(skirtGeo, skirtMat);
    sk.frustumCulled = false;
    this.group.add(sk);

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, T.dpr));
    this.resize();
    this.updateLabelHeights();
  }

  private buildSkirt(M: number) {
    const pos: number[] = [];
    const av: number[] = [];
    const idx: number[] = [];
    const hw = MAP_W / 2,
      hh = MAP_H / 2;
    const sides: [number, number, number, number][] = [
      [-hw, -hh, hw, -hh],
      [hw, -hh, hw, hh],
      [hw, hh, -hw, hh],
      [-hw, hh, -hw, -hh],
    ];
    for (const [x0, z0, x1, z1] of sides) {
      const base = pos.length / 3;
      for (let k = 0; k <= M; k++) {
        const t = k / M;
        const x = x0 + (x1 - x0) * t,
          z = z0 + (z1 - z0) * t;
        pos.push(x, 0, z, x, 0, z);
        av.push(0, 1);
        if (k < M) {
          const a = base + k * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aV", new THREE.Float32BufferAttribute(av, 1));
    g.setIndex(idx);
    return g;
  }

  // ---------------------------------------------------------------- labels
  private buildLabels() {
    const L: Label[] = [];
    const capByA3 = new Map<string, string>();
    for (const c of world.cities) if (c.c) capByA3.set(c.a3, c.n);
    for (const c of world.countries) {
      if (!c.lab) continue;
      const [x, z] = lonLatToWorld(c.lab[0], c.lab[1]);
      const euro = c.cont === "Europe" || EURO_EXTRA.has(c.a3);
      if (!euro && c.pop < 4e6) continue;
      L.push({ kind: "country", text: c.zh, sub: c.en.toUpperCase(), x, z, hm: 0, prio: 50 + (euro ? 5 : 0), rank: c.rank, cid: c.id, european: euro });
    }
    for (const c of world.cities) {
      const [x, z] = lonLatToWorld(c.x, c.y);
      if (c.c) L.push({ kind: "capital", text: c.zh, sub: c.n, x, z, hm: 0, prio: 60 + Math.log10(c.p + 1), rank: 0, cid: world.countries.find((k) => k.a3 === c.a3)?.id });
      else L.push({ kind: "city", text: c.zh, sub: c.n, x, z, hm: 0, prio: 30 + Math.log10(c.p + 1), rank: c.p });
    }
    for (const p of PEAKS) {
      const [x, z] = lonLatToWorld(p.lon, p.lat);
      L.push({ kind: p.kind === "range" ? "range" : "peak", text: p.zh, sub: p.elev ? `${p.elev.toLocaleString()} m` : p.en, x, z, hm: p.elev ?? 0, prio: p.kind === "range" ? 40 : 45, rank: 0 });
    }
    for (const s of SEAS) {
      const [x, z] = lonLatToWorld(s.lon, s.lat);
      L.push({ kind: "sea", text: s.zh, sub: s.en, x, z, hm: 0, prio: 35, rank: s.rank });
    }
    for (const r of RIVERS) {
      const [x, z] = lonLatToWorld(r.lon, r.lat);
      L.push({ kind: "river", text: r.zh, sub: r.en, x, z, hm: 0, prio: 25, rank: r.rank });
    }
    for (const l of world.lakeLabels) {
      if (l.a < 0.3) continue;
      const [x, z] = lonLatToWorld(l.x, l.y);
      L.push({ kind: "lake", text: l.zh, sub: l.en, x, z, hm: 0, prio: 20, rank: 0 });
    }
    L.sort((a, b) => b.prio - a.prio);
    this.labels = L;
  }

  private heightAt(u: number, v: number) {
    return sampleBilinear(this.cpu.h, this.cpu.W, this.cpu.H, u, v);
  }
  private updateLabelHeights() {
    for (const l of this.labels) {
      const [u, v] = worldToUV(l.x, l.z);
      l.hm = Math.max(0, this.heightAt(u, v));
    }
    this.lastCamKey = "";
  }

  // ----------------------------------------------------------------- setters
  setStyle(s: number) {
    this.style = s;
    this.U.uStyle.value = s;
    if (s !== 3) {
      this.U.uHistHoverOn.value = 0;
      this.histHover = -1;
    }
    this.lastCamKey = "";
  }
  /** Switch historical epoch with a cross-fade between polity maps. */
  setHistoryEpoch(idx: number) {
    idx = clamp(Math.round(idx), 0, HIST_EPOCHS.length - 1);
    if (idx === this.histIdx) return;
    this.histIdx = idx;
    const U = this.U;
    const oldCur = U.uHist.value as THREE.Texture;
    const oldPrev = this.histPrevTex;
    const tex = new THREE.CanvasTexture(buildHistoryCanvas(idx, 2048));
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
    U.uHistPrev.value = oldCur;
    U.uHist.value = tex;
    U.uHistBlend.value = 0;
    this.histPrevTex = oldCur;
    this.textures.push(tex);
    if (oldPrev && oldPrev !== oldCur) oldPrev.dispose();
    this.histLabels = getHistLabels(idx);
    this.histSel = -1;
    this.histSelTarget = 0;
    U.uHistSelMix.value = 0;
    this.cb.onHistSelect(null);
    this.lastCamKey = "";
  }
  /** Select a historical polity: highlight its WHOLE territory + open dossier. */
  selectHist(fi: number) {
    if (fi === this.histSel) return;
    this.histSel = fi;
    const U = this.U;
    if (fi < 0) {
      this.histSelTarget = 0;
      this.cb.onHistSelect(null);
      this.lastCamKey = "";
      return;
    }
    const tex = new THREE.CanvasTexture(buildHistSelectCanvas(this.histIdx, fi, 2048));
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
    const old = U.uHistSel.value as THREE.Texture;
    U.uHistSel.value = tex;
    this.textures.push(tex);
    if (old && old !== tex) old.dispose();
    this.histSelTarget = 1;
    U.uHistSelMix.value = 0;
    this.cb.onHistSelect(histInfoFor(this.histIdx, fi));
    this.lastCamKey = "";
  }
  get historyEpoch() {
    return this.histIdx;
  }
  setNight(n: boolean) {
    this.dayTarget = n ? 0 : 1;
  }
  setExag(e: number) {
    this.exag = e;
    this.U.uVS.value = K0 * e;
    this.U.uHMax.value = 5600 * K0 * e;
    this.updateLabelHeights();
    this.rebuildMeasure();
  }
  setSun(az: number, alt: number) {
    this.sunAz = az;
    this.sunAlt = alt;
    this.updateSun();
  }
  private updateSun() {
    const r = Math.PI / 180;
    const a = this.sunAz * r,
      e = this.sunAlt * r;
    (this.U.uSun.value as THREE.Vector3).set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
    (this.U.uMoon.value as THREE.Vector3).set(0.5, 0.62, 0.45).normalize();
  }
  setLayers(l: Layers) {
    this.layers = l;
    this.updateLayers();
    this.lastCamKey = "";
  }
  private updateLayers() {
    (this.U.uLayers.value as THREE.Vector4).set(this.layers.borders ? 1 : 0, this.layers.rivers ? 1 : 0, this.layers.contours ? 1 : 0, this.layers.grid ? 1 : 0);
  }
  setRotate(r: boolean) {
    this.rotate = r;
  }
  getTierIndex() {
    return this.tierIdx;
  }

  // --------------------------------------------------------------- selection
  private countryInfo(id: number): CountryInfo {
    const c = world.countries[id - 1];
    const capCity = world.cities.find((x) => x.c && x.a3 === c.a3);
    const cities = world.cities
      .filter((x) => x.a3 === c.a3 && !x.c)
      .slice(0, 4)
      .map((x) => ({ zh: x.zh, en: x.n, pop: x.p }));
    return {
      id,
      a3: c.a3,
      zh: c.zh,
      en: c.en,
      pop: c.pop,
      capital: capCity ? { zh: capCity.zh, en: capCity.n } : undefined,
      stats: this.stats[id],
      cities,
      european: c.cont === "Europe" || EURO_EXTRA.has(c.a3),
    };
  }

  selectCountry(id: number, fly = true) {
    this.selected = id;
    this.U.uSel.value = id;
    if (!id) {
      this.cb.onSelect(null);
      this.lastCamKey = "";
      return;
    }
    this.cb.onSelect(this.countryInfo(id));
    if (fly) this.flyToCountry(world.countries[id - 1]);
    this.lastCamKey = "";
  }
  selectByA3(a3: string) {
    const c = world.countries.find((x) => x.a3 === a3);
    if (c) this.selectCountry(c.id);
  }
  flyToLonLat(lon: number, lat: number, dist = 40) {
    const [x, z] = lonLatToWorld(lon, lat);
    const [u, v] = lonLatToUV(lon, lat);
    const y = Math.max(0, this.heightAt(u, v)) * K0 * this.exag;
    this.startFly(new THREE.Vector3(x, y * 0.6, z), dist, 0.85);
  }
  private flyToCountry(c: Country) {
    const [w, s, e, n] = c.bb;
    const [u0, v0] = lonLatToUV(w, n);
    const [u1, v1] = lonLatToUV(e, s);
    const [x0, z0] = uvToWorld(u0, v0);
    const [x1, z1] = uvToWorld(u1, v1);
    const sx = Math.abs(x1 - x0),
      sz = Math.abs(z1 - z0);
    const cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    const [cu, cv] = worldToUV(cx, cz);
    const ty = Math.max(0, this.heightAt(cu, cv)) * K0 * this.exag * 0.6;
    const asp = this.camera.aspect;
    const polar = 0.95;
    const fit = Math.max(sx / asp, sz * 1.1);
    const dist = clamp((fit * 0.5) / Math.tan((this.camera.fov * Math.PI) / 360) * 1.25, 14, 300);
    this.startFly(new THREE.Vector3(cx, ty, cz), dist, polar);
  }
  flyHome() {
    this.selectCountry(0);
    const hv = this.homeView();
    this.startFly(hv.target, hv.d, hv.polar, true);
  }
  private startFly(target: THREE.Vector3, dist: number, polar: number, reset = false) {
    const off = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    this.fly = {
      t: 0,
      dur: 2.4,
      t0: this.controls.target.clone(),
      t1: target,
      r0: sph.radius,
      r1: dist,
      p0: sph.phi,
      p1: polar,
      th: reset ? 0 : sph.theta,
    };
    (this.fly as any).th0 = sph.theta;
    (this.fly as any).th1 = reset ? 0 : sph.theta;
  }

  setTour(on: boolean) {
    this.tour = on;
    if (on) {
      this.tourTimer = 0;
      this.tourIdx = 0;
      this.nextTour();
    }
  }
  private nextTour() {
    const order = ["FRA", "ESP", "ITA", "GBR", "NOR", "ISL", "DEU", "POL", "UKR", "TUR", "GRC", "SWE", "FIN", "CHE", "ROU", "PRT", "IRL", "AUT", "BGR", "HRV", "RUS"];
    const a3 = order[this.tourIdx % order.length];
    this.tourIdx++;
    this.selectByA3(a3);
    this.tourTimer = 0;
  }

  // ----------------------------------------------------------------- measure
  setMeasure(on: boolean) {
    this.measureOn = on;
    if (!on) {
      this.measurePts = [];
      this.rebuildMeasure();
      this.cb.onMeasure(null, 0);
    }
  }
  private rebuildMeasure() {
    for (const c of [...this.measureGroup.children]) {
      this.measureGroup.remove(c);
      const m = c as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material)?.dispose();
    }
    const pts = this.measurePts;
    const vs = K0 * this.exag;
    const at = (ll: [number, number]) => {
      const [u, v] = lonLatToUV(ll[0], ll[1]);
      const [x, z] = uvToWorld(u, v);
      return new THREE.Vector3(x, Math.max(0, this.heightAt(u, v)) * vs, z);
    };
    pts.forEach((p, i) => {
      const pos = at(p);
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), new THREE.MeshBasicMaterial({ color: i === 0 ? 0x4fe3c1 : 0xff6b8a, depthTest: false }));
      s.position.copy(pos).add(new THREE.Vector3(0, 0.6, 0));
      s.renderOrder = 11;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
      pole.position.copy(pos).add(new THREE.Vector3(0, 2, 0));
      pole.renderOrder = 11;
      this.measureGroup.add(s, pole);
    });
    if (pts.length === 2) {
      const curvePts: THREE.Vector3[] = [];
      for (let i = 0; i <= 160; i++) {
        const t = i / 160;
        const ll: [number, number] = [pts[0][0] + (pts[1][0] - pts[0][0]) * t, pts[0][1] + (pts[1][1] - pts[0][1]) * t];
        const [u, v] = lonLatToUV(ll[0], ll[1]);
        const [x, z] = uvToWorld(u, v);
        curvePts.push(new THREE.Vector3(x, Math.max(0, this.heightAt(u, v)) * vs + 0.35, z));
      }
      const curve = new THREE.CatmullRomCurve3(curvePts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.14, 6, false), new THREE.MeshBasicMaterial({ color: 0xffd36b, depthTest: false }));
      tube.renderOrder = 10;
      this.measureGroup.add(tube);
    }
  }
  private addMeasurePoint(ll: [number, number]) {
    if (this.measurePts.length >= 2) this.measurePts = [];
    this.measurePts.push(ll);
    this.rebuildMeasure();
    if (this.measurePts.length === 2) {
      const [a, b] = this.measurePts;
      const n = 120;
      const prof: number[] = [];
      const dists: number[] = [];
      let acc = 0,
        prev: [number, number] | null = null;
      let up = 0,
        down = 0;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const lon = a[0] + (b[0] - a[0]) * t,
          lat = a[1] + (b[1] - a[1]) * t;
        const [u, v] = lonLatToUV(lon, lat);
        const hh = this.heightAt(u, v);
        if (prev) acc += haversine(prev[0], prev[1], lon, lat);
        if (prof.length) {
          const d = hh - prof[prof.length - 1];
          if (d > 0) up += d;
          else down -= d;
        }
        prev = [lon, lat];
        prof.push(hh);
        dists.push(acc);
      }
      this.cb.onMeasure({ a, b, dist: acc, profile: prof, dists, min: Math.min(...prof), max: Math.max(...prof), ascent: up, descent: down }, 2);
    } else this.cb.onMeasure(null, 1);
  }

  // ------------------------------------------------------------------ picking
  private pickTerrain(ndcX: number, ndcY: number) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const o = ray.ray.origin,
      d = ray.ray.direction;
    if (d.y > -1e-5) return null;
    const vs = K0 * this.exag;
    const yTop = 5600 * vs;
    let t0 = Math.max(0, (yTop - o.y) / d.y);
    const t1 = (0 - o.y) / d.y;
    if (t1 <= t0) return null;
    const steps = 480;
    const dt = (t1 - t0) / steps;
    let prev = t0;
    for (let i = 0; i <= steps; i++) {
      const t = t0 + i * dt;
      const x = o.x + d.x * t,
        y = o.y + d.y * t,
        z = o.z + d.z * t;
      if (Math.abs(x) > MAP_W / 2 || Math.abs(z) > MAP_H / 2) {
        prev = t;
        continue;
      }
      const [u, v] = worldToUV(x, z);
      const hh = Math.max(0, this.heightAt(u, v)) * vs;
      if (y <= hh) {
        let a = prev,
          b = t;
        for (let k = 0; k < 12; k++) {
          const m = (a + b) / 2;
          const mx = o.x + d.x * m,
            my = o.y + d.y * m,
            mz = o.z + d.z * m;
          const [mu, mv] = worldToUV(mx, mz);
          if (my <= Math.max(0, this.heightAt(mu, mv)) * vs) b = m;
          else a = m;
        }
        const px = o.x + d.x * b,
          pz = o.z + d.z * b;
        const [pu, pv] = worldToUV(px, pz);
        if (pu < 0 || pu > 1 || pv < 0 || pv > 1) return null;
        const [lon, lat] = uvToLonLat(pu, pv);
        const h = this.heightAt(pu, pv);
        const ix = Math.min(this.cpu.W - 1, Math.floor(pu * this.cpu.W)),
          iy = Math.min(this.cpu.H - 1, Math.floor(pv * this.cpu.H));
        const cid = this.cpu.ids[iy * this.cpu.W + ix];
        return { lon, lat, h, cid, world: new THREE.Vector3(px, Math.max(0, h) * vs, pz) };
      }
      prev = t;
    }
    return null;
  }

  private ndcFrom(e: { clientX: number; clientY: number }) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1] as const;
  }
  private onMove = (e: PointerEvent) => {
    this.pointerClient = { x: e.clientX, y: e.clientY };
    this.pointerInside = true;
    if (e.buttons) return;
    if (this.pickPending) return;
    this.pickPending = true;
    requestAnimationFrame(() => {
      this.pickPending = false;
      if (!this.pointerInside || this.disposed) return;
      const [nx, ny] = this.ndcFrom({ clientX: this.pointerClient.x, clientY: this.pointerClient.y });
      const p = this.pickTerrain(nx, ny);
      if (!p) {
        this.hover = 0;
        this.U.uHover && (this.U.uHover.value = 0);
        this.cursor.visible = false;
        this.cb.onHover(null);
        return;
      }
      this.cursor.visible = true;
      this.cursor.position.copy(p.world).add(new THREE.Vector3(0, 0.05, 0));
      const c = p.cid ? world.countries[p.cid - 1] : undefined;
      let cname = c?.zh;
      if (this.style === 3) {
        // hover must outline the HISTORICAL polity, not the modern country
        this.hover = 0;
        this.U.uHover.value = 0;
        const hi = hitHist(p.lon, p.lat, this.histIdx);
        cname = hi >= 0 ? histName(HIST_EPOCHS[this.histIdx].f[hi]) : undefined;
        if (hi !== this.histHover) {
          this.histHover = hi;
          const U = this.U;
          if (hi >= 0) {
            const tex = new THREE.CanvasTexture(buildHistSelectCanvas(this.histIdx, hi, 1024));
            tex.flipY = false;
            tex.colorSpace = THREE.NoColorSpace;
            tex.needsUpdate = true;
            const old = U.uHistHover.value as THREE.Texture;
            U.uHistHover.value = tex;
            this.textures.push(tex);
            if (old && old !== tex) old.dispose();
          }
          U.uHistHoverOn.value = hi >= 0 ? 1 : 0;
        }
      } else {
        this.hover = p.cid;
        this.U.uHover.value = p.cid;
      }
      this.cb.onHover({ lon: p.lon, lat: p.lat, elev: p.h, country: cname, countryId: p.cid, x: this.pointerClient.x, y: this.pointerClient.y });
    });
  };
  private onLeave = () => {
    this.pointerInside = false;
    this.hover = 0;
    this.U.uHover && (this.U.uHover.value = 0);
    this.U.uHistHoverOn && (this.U.uHistHoverOn.value = 0);
    this.histHover = -1;
    this.cursor.visible = false;
    this.cb.onHover(null);
  };
  private onDown = (e: PointerEvent) => {
    this.downPos = { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  private onUp = (e: PointerEvent) => {
    const dx = e.clientX - this.downPos.x,
      dy = e.clientY - this.downPos.y;
    if (Math.hypot(dx, dy) > 5 || performance.now() - this.downPos.t > 450 || e.button !== 0) return;
    const [nx, ny] = this.ndcFrom(e);
    const p = this.pickTerrain(nx, ny);
    if (this.measureOn) {
      if (p) this.addMeasurePoint([p.lon, p.lat]);
      return;
    }
    if (this.style === 3) {
      this.selectHist(p ? hitHist(p.lon, p.lat, this.histIdx) : -1);
      return;
    }
    if (!p || !p.cid) {
      if (this.selected) this.selectCountry(0);
      return;
    }
    if (p.cid === this.selected) return;
    this.selectCountry(p.cid);
  };

  // ------------------------------------------------------------------ frame
  private resize() {
    const w = this.container.clientWidth || 1,
      h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.labelCv.width = Math.round(w * dpr);
    this.labelCv.height = Math.round(h * dpr);
    this.labelCv.style.width = w + "px";
    this.labelCv.style.height = h + "px";
    this.lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.lastCamKey = "";
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.1);
    const U = this.U;
    U.uTime.value += dt;

    // day / night blend
    const dv = this.dayTarget - U.uDay.value;
    if (Math.abs(dv) > 0.001) U.uDay.value += dv * Math.min(1, dt * 2.2);
    // selection fade
    const st = this.selected ? 1 : 0;
    this.selMix += (st - this.selMix) * Math.min(1, dt * 4);
    U.uSelMix.value = this.selMix;

    // flight
    if (this.fly) {
      const f = this.fly as any;
      f.t += dt / f.dur;
      const k = ease(Math.min(1, f.t));
      const target = f.t0.clone().lerp(f.t1, k);
      const lr = Math.log(f.r0) + (Math.log(f.r1) - Math.log(f.r0)) * k;
      const lift = 1 + 0.22 * Math.sin(Math.PI * k) * Math.min(1, Math.abs(Math.log(f.r1 / f.r0)) * 1.5);
      const sph = new THREE.Spherical(Math.exp(lr) * lift, f.p0 + (f.p1 - f.p0) * k, f.th0 + (f.th1 - f.th0) * k);
      this.controls.target.copy(target);
      this.camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(sph));
      if (f.t >= 1) this.fly = null;
    }
    if (this.tour) {
      this.tourTimer += dt;
      if (this.tourTimer > 9 && !this.fly) this.nextTour();
    }
    this.controls.autoRotate = this.rotate && this.selected > 0 && !this.fly && !this.measureOn;
    // keep target inside the map
    const tg = this.controls.target;
    tg.x = clamp(tg.x, -MAP_W / 2, MAP_W / 2);
    tg.z = clamp(tg.z, -MAP_H / 2, MAP_H / 2);
    this.controls.update();

    const dist = this.camera.position.distanceTo(tg);
    U.uCamDist.value = dist;
    U.uHistBlend.value = Math.min(1, (U.uHistBlend.value as number) + dt * 1.6);
    U.uHistSelMix.value += (this.histSelTarget - (U.uHistSelMix.value as number)) * Math.min(1, dt * 7);
    const pxH = this.renderer.domElement.height || 1000;
    const pixWorld = (2 * dist * Math.tan((this.camera.fov * Math.PI) / 360)) / pxH;
    const texelW = MAP_W * U.uTexel.value.x;
    U.uStep.value = clamp((pixWorld / texelW) * 0.7, 1, 10);
    const ew = clamp(dist * 0.0032, 0.1, 1.1);
    U.uEdge.value.set(ew / MAP_W, ew / MAP_H);
    this.cursor.scale.setScalar(clamp(dist * 0.012, 0.25, 3));

    this.renderer.render(this.scene, this.camera);
    this.drawLabels(dist);

    this.fpsFrames++;
    this.fpsT += dt;
    if (this.fpsT >= 0.6) {
      this.cb.onFps(this.fpsFrames / this.fpsT, this.triCount);
      this.fpsFrames = 0;
      this.fpsT = 0;
    }
  };

  // ----------------------------------------------------------------- labels
  private drawLabels(distReal: number) {
    const ctx = this.lctx;
    const w = this.container.clientWidth,
      h = this.container.clientHeight;
    ctx.clearRect(0, 0, w, h);
    const day = this.U.uDay.value as number;
    const vs = K0 * this.exag;
    const L = this.layers;
    const night = day < 0.5;
    const style = this.style;
    const txt = night ? "#d8e6ff" : style === 2 ? "#0f2230" : style === 1 ? "#2b2118" : style === 3 ? "#33261a" : "#26261a";
    const halo = night ? "rgba(2,5,14,0.9)" : style === 2 ? "rgba(255,255,255,0.78)" : style === 1 ? "rgba(247,242,228,0.9)" : style === 3 ? "rgba(240,234,218,0.9)" : "rgba(244,246,226,0.82)";
    const seaTxt = night ? "#6f93c9" : style === 2 ? "#e6f4ff" : style === 1 ? "#5a6b78" : style === 3 ? "#4a5a66" : "#2c6571";
    const riverTxt = night ? "#5fb6dc" : style === 2 ? "#d9f1ff" : style === 1 ? "#26358a" : style === 3 ? "#3a4a5a" : "#1e5878";
    const useSerif = (style === 1 || style === 3) && !night;
    const fam = useSerif ? 'Georgia,"Times New Roman","Songti SC",serif' : FONT;
    // Printed-map behaviour: styles 1/3 keep sea/river/polity labels visible at overview.
    const dist = useSerif ? distReal / 4 : distReal;
    const accent = "#ffbe3d";
    const rects: number[][] = [];
    const v = new THREE.Vector3();
    const sel = this.selected;
    const hov = this.hover;
    const hit = (x0: number, y0: number, x1: number, y1: number) => {
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1]) return true;
      }
      return false;
    };
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const hasSpacing = "letterSpacing" in ctx;

    const drawText = (s: string, x: number, y: number, size: number, color: string, weight: string, italic: boolean, alpha: number, spacing = 0, haloW = 3.2, align: CanvasTextAlign = "center") => {
      ctx.font = `${italic ? "italic " : ""}${weight} ${size}px ${fam}`;
      if (hasSpacing) (ctx as any).letterSpacing = spacing + "px";
      ctx.textAlign = align;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = haloW;
      ctx.strokeStyle = halo;
      ctx.strokeText(s, x, y);
      ctx.fillStyle = color;
      ctx.fillText(s, x, y);
    };
    const measure = (s: string, size: number, weight: string, italic: boolean, spacing = 0) => {
      ctx.font = `${italic ? "italic " : ""}${weight} ${size}px ${fam}`;
      if (hasSpacing) (ctx as any).letterSpacing = spacing + "px";
      return ctx.measureText(s).width;
    };

    // selected country first so it always wins collisions
    const order: Label[] = [];
    if (sel) for (const l of this.labels) if (l.kind === "country" && l.cid === sel) order.push(l);
    for (const l of this.labels) if (!(l.kind === "country" && l.cid === sel && sel)) order.push(l);

    let drawn = 0;
    for (const l of order) {
      if (drawn > 260) break;
      if (style === 3 && (l.kind === "country" || l.kind === "capital" || l.kind === "city")) continue;
      let alpha = 1;
      const isSel = l.kind === "country" && l.cid === sel && sel > 0;
      switch (l.kind) {
        case "country":
          if (!L.lblCountries) continue;
          alpha = isSel ? 1 : sstep(22, 55, dist) * (sel ? 0.5 : 1);
          if (!l.european) alpha *= 0.65;
          break;
        case "capital":
          if (!L.lblCities) continue;
          if (dist > 340) continue;
          alpha = 1;
          if (!sel && dist > 200 && l.prio < 61.5) alpha = 0.95;
          break;
        case "city": {
          if (!L.lblCities) continue;
          const p = l.rank;
          const maxD = p > 3e6 ? 330 : p > 1.5e6 ? 210 : p > 8e5 ? 140 : p > 4e5 ? 95 : 65;
          if (dist > maxD) continue;
          alpha = sstep(maxD, maxD * 0.8, dist);
          break;
        }
        case "peak":
          if (!L.lblNature || dist > 120) continue;
          alpha = sstep(120, 90, dist);
          break;
        case "range":
          if (!L.lblNature || dist > 360) continue;
          alpha = sstep(30, 60, dist);
          break;
        case "sea": {
          if (!L.lblNature) continue;
          const maxD = l.rank === 1 ? 400 : l.rank === 2 ? 230 : 140;
          if (dist > maxD) continue;
          alpha = sstep(35, 80, dist) * 0.95;
          break;
        }
        case "river":
          if (!L.lblNature) continue;
          if (dist > (l.rank === 1 ? 260 : l.rank === 2 ? 180 : 110)) continue;
          alpha = sstep(20, 45, dist);
          break;
        case "lake":
          if (!L.lblNature || dist > 130) continue;
          alpha = sstep(15, 40, dist) * sstep(130, 100, dist);
          break;
      }
      if (alpha < 0.03) continue;
      v.set(l.x, l.hm * vs + 0.5, l.z).project(this.camera);
      if (v.z > 1 || v.z < -1) continue;
      const sx = (v.x * 0.5 + 0.5) * w,
        sy = (-v.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || sy < -20 || sy > h + 20) continue;
      const main = useSerif && style !== 3 ? l.sub || l.text : l.text;

      if (l.kind === "country") {
        const base = useSerif ? clamp(14 - l.rank * 0.9, 9, 13) : clamp(19 - l.rank * 1.15, 11, 18);
        const size = isSel ? 30 : base * (l.european ? 1 : 0.85);
        const sp = isSel ? 4 : useSerif ? 3 : 2;
        const wt = useSerif ? "600" : "700";
        const tw = measure(main, size, wt, false, sp);
        const th = size + (!useSerif && l.sub && size > 12 ? 12 : 0);
        const x0 = sx - tw / 2 - 4,
          y0 = sy - size / 2 - 3,
          x1 = sx + tw / 2 + 4,
          y1 = y0 + th + 6;
        if (!isSel && hit(x0, y0, x1, y1)) continue;
        rects.push([x0, y0, x1, y1]);
        const col = isSel ? accent : hov === l.cid ? (useSerif ? "#7a4a12" : "#fff") : txt;
        if (isSel) {
          ctx.shadowColor = "rgba(255,190,61,0.6)";
          ctx.shadowBlur = 14;
        }
        drawText(main, sx, sy, size, col, wt, false, alpha, sp, isSel ? 5 : 3.4);
        ctx.shadowBlur = 0;
        if (!useSerif && l.sub && size > 12) drawText(l.sub, sx, sy + size * 0.78, isSel ? 11 : 8.5, isSel ? accent : txt, "600", false, alpha * 0.75, isSel ? 3 : 1.6, 2.4);
        drawn++;
      } else if (l.kind === "capital" || l.kind === "city") {
        const cap = l.kind === "capital";
        const size = cap ? 12.5 : 11;
        const tw = measure(main, size, cap ? "700" : "500", false, 0);
        const x0 = sx - 5,
          y0 = sy - size / 2 - 2,
          x1 = sx + 9 + tw,
          y1 = sy + size / 2 + 2;
        if (hit(x0, y0, x1, y1)) continue;
        rects.push([x0, y0, x1, y1]);
        const own = cap && l.cid === sel && sel > 0;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(sx, sy, cap ? (useSerif ? 2.6 : 3.6) : 2.3, 0, Math.PI * 2);
        ctx.fillStyle = cap ? (useSerif ? "#8a5a20" : accent) : night ? "#ffd9a0" : "#222";
        ctx.fill();
        if (cap) {
          ctx.beginPath();
          ctx.arc(sx, sy, useSerif ? 4.6 : 6.4, 0, Math.PI * 2);
          ctx.lineWidth = useSerif ? 1.0 : 1.4;
          ctx.strokeStyle = night ? "rgba(255,200,120,0.9)" : "rgba(40,30,20,0.85)";
          ctx.stroke();
        }
        drawText(main, sx + 9, sy, own ? 14 : size, own ? (useSerif ? "#8a5a20" : accent) : txt, cap ? "700" : "500", false, alpha, 0, 3, "left");
        drawn++;
      } else if (l.kind === "peak") {
        const tw = Math.max(measure(main, 11.5, "600", false), measure(l.sub || "", 9, "500", false));
        const x0 = sx - tw / 2 - 2,
          y0 = sy - 9,
          x1 = sx + tw / 2 + 2,
          y1 = sy + 26;
        if (hit(x0, y0, x1, y1)) continue;
        rects.push([x0, y0, x1, y1]);
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 7);
        ctx.lineTo(sx + 5.5, sy + 2);
        ctx.lineTo(sx - 5.5, sy + 2);
        ctx.closePath();
        ctx.fillStyle = night ? "#e8f0ff" : "#7b2a1d";
        ctx.strokeStyle = halo;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fill();
        drawText(main, sx, sy + 11, 11.5, txt, "600", false, alpha, 0, 3);
        if (l.sub) drawText(l.sub, sx, sy + 23, 9, txt, "500", false, alpha * 0.8, 0, 2.5);
        drawn++;
      } else if (l.kind === "range") {
        const size = 12.5;
        const tw = measure(main, size, "600", true, 5);
        const x0 = sx - tw / 2 - 3,
          y0 = sy - 9,
          x1 = sx + tw / 2 + 3,
          y1 = sy + 9;
        if (hit(x0, y0, x1, y1)) continue;
        rects.push([x0, y0, x1, y1]);
        drawText(main, sx, sy, size, night ? "#d8c3a0" : style === 2 ? "#f3ece0" : "#5a3a22", "600", true, alpha * 0.92, 5, 3.4);
        drawn++;
      } else if (l.kind === "sea") {
        const size = l.rank === 1 ? 17 : l.rank === 2 ? 13.5 : 11.5;
        const sp = l.rank === 1 ? 6 : 3;
        const tw = measure(main, size, "500", true, sp);
        const x0 = sx - tw / 2,
          y0 = sy - size / 2 - 2,
          x1 = sx + tw / 2,
          y1 = sy + size / 2 + 14;
        if (hit(x0, y0, x1, y1)) continue;
        rects.push([x0, y0, x1, y1]);
        ctx.shadowColor = "transparent";
        drawText(main, sx, sy, size, seaTxt, "500", true, alpha, sp, 2.2);
        if (!useSerif && l.sub && l.rank <= 2) drawText(l.sub, sx, sy + size * 0.9, 8, seaTxt, "500", true, alpha * 0.7, 2, 1.8);
        drawn++;
      } else {
        const size = l.kind === "lake" ? 11 : 11.5;
        const tw = measure(main, size, "500", true, 1.5);
        const x0 = sx - tw / 2 - 2,
          y0 = sy - size / 2 - 2,
          x1 = sx + tw / 2 + 2,
          y1 = sy + size / 2 + 2;
        if (hit(x0, y0, x1, y1)) continue;
        rects.push([x0, y0, x1, y1]);
        drawText(main, sx, sy, size, riverTxt, "500", true, alpha, 1.5, 3);
        drawn++;
      }
    }
    ctx.globalAlpha = 1;
    // historical polity labels (style 3)
    if (style === 3) {
      const seen = new Set<string>();
      const selName = this.histSel >= 0 ? histName(HIST_EPOCHS[this.histIdx].f[this.histSel]) : "";
      for (const hl of this.histLabels) {
        if (drawn > 240) break;
        if (seen.has(hl.text) || hl.text === selName) continue;
        seen.add(hl.text);
        // keep labels on the map sheet: skip off-window polities, clamp the rest
        if (hl.x1 < EXT.w || hl.x0 > EXT.e || hl.y1 < EXT.s || hl.y0 > EXT.n) continue;
        const ix0 = Math.max(hl.x0, EXT.w), ix1 = Math.min(hl.x1, EXT.e);
        const iy0 = Math.max(hl.y0, EXT.s), iy1 = Math.min(hl.y1, EXT.n);
        if (ix1 - ix0 < 1.2 || iy1 - iy0 < 1.2) continue;
        const mx = Math.min(3.5, (ix1 - ix0) / 2 - 0.2), my = Math.min(2.5, (iy1 - iy0) / 2 - 0.2);
        const clon = clamp(hl.lon, ix0 + mx, ix1 - mx);
        const clat = clamp(hl.lat, iy0 + my, iy1 - my);
        const wp = lonLatToWorld(clon, clat);
        v.set(wp[0], 1.2, wp[1]).project(this.camera);
        if (v.z > 1 || v.z < -1) continue;
        let sx = (v.x * 0.5 + 0.5) * w,
          sy = (-v.y * 0.5 + 0.5) * h;
        if (sx < -60 || sx > w + 60 || sy < -30 || sy > h + 30) continue;
        const size = clamp(9 + hl.span * 0.55, 10, 26) * clamp(230 / dist, 0.72, 1.5);
        const tw = measure(hl.text, size, "600", true, 1.5);
        // clamp the label box inside the projected map sheet (no floating text)
        const eR = lonLatToWorld(EXT.e, clat), eL = lonLatToWorld(EXT.w, clat);
        v.set(eR[0], 1.2, eR[1]).project(this.camera);
        const sxR = (v.x * 0.5 + 0.5) * w;
        v.set(eL[0], 1.2, eL[1]).project(this.camera);
        const sxL = (v.x * 0.5 + 0.5) * w;
        sx = clamp(sx, sxL + tw / 2 + 8, sxR - tw / 2 - 8);
        const eT = lonLatToWorld(clon, EXT.n), eB = lonLatToWorld(clon, EXT.s);
        v.set(eT[0], 1.2, eT[1]).project(this.camera);
        const syT = (-v.y * 0.5 + 0.5) * h;
        v.set(eB[0], 1.2, eB[1]).project(this.camera);
        const syB = (-v.y * 0.5 + 0.5) * h;
        sy = clamp(sy, syT + size, syB - size);
        const x0 = sx - tw / 2 - 3,
          y0 = sy - size / 2 - 2,
          x1 = sx + tw / 2 + 3,
          y1 = y0 + size + (hl.sub ? size * 0.7 : 0) + 4;
        if (hit(x0, y0, x1, y1)) continue;
        rects.push([x0, y0, x1, y1]);
        const alpha = clamp(sstep(6, 26, hl.span) * 0.55 + 0.45, 0.35, 1);
        drawText(hl.text, sx, sy, size, txt, "600", true, alpha, 1.5, 3);
        if (hl.sub && size > 12) drawText(hl.sub, sx, sy + size * 0.72, size * 0.5, txt, "500", true, alpha * 0.65, 1, 2);
        drawn++;
      }
      // selected polity: prominent gold-rimmed name
      if (this.histSel >= 0) {
        const f = HIST_EPOCHS[this.histIdx].f[this.histSel];
        if (f) {
          const wp = lonLatToWorld(f.lx, f.ly);
          v.set(wp[0], 1.4, wp[1]).project(this.camera);
          if (v.z > -1 && v.z < 1) {
            const sx = (v.x * 0.5 + 0.5) * w,
              sy = (-v.y * 0.5 + 0.5) * h;
            const nm = histName(f);
            const size = 18 * clamp(230 / dist, 0.8, 1.5);
            drawText(nm, sx, sy, size, "#8a5a12", "700", true, 1, 2, 4);
            if (histSub(f)) drawText(histSub(f), sx, sy + size * 0.8, size * 0.5, "#6b4a1a", "500", true, 0.9, 1, 2);
          }
        }
      }
    }
    if (style === 1) this.drawVintageFrame(ctx, w, h);
  }

  // ------------------------------------------------- vintage map furniture
  /** Decorative frame, degree ticks, title cartouche and colour table (style 1). */
  private drawVintageFrame(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const ink = "#3a2c1e";
    const paper = "rgba(246,242,231,0.93)";
    const m = clamp(Math.min(w, h) * 0.02, 12, 26);
    ctx.save();
    ctx.lineJoin = "miter";
    // double rule frame
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2;
    ctx.strokeRect(m, m, w - 2 * m, h - 2 * m);
    ctx.lineWidth = 0.8;
    ctx.strokeRect(m + 5, m + 5, w - 2 * m - 10, h - 2 * m - 10);
    // degree ticks along the frame (decorative graticule border)
    ctx.lineWidth = 1;
    ctx.font = `9px Georgia,"Times New Roman",serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const x0 = m + 5, x1 = w - m - 5, y0 = m + 5, y1 = h - m - 5;
    for (let lon = -25; lon <= 50; lon += 5) {
      const t = (lon - EXT.w) / (EXT.e - EXT.w);
      const x = x0 + t * (x1 - x0);
      const major = lon % 10 === 0;
      ctx.beginPath();
      ctx.moveTo(x, y0); ctx.lineTo(x, y0 + (major ? 7 : 4));
      ctx.moveTo(x, y1); ctx.lineTo(x, y1 - (major ? 7 : 4));
      ctx.stroke();
      if (major) {
        ctx.fillStyle = ink;
        ctx.fillText(`${Math.abs(lon)}°`, x, y0 - 8);
        ctx.fillText(`${Math.abs(lon)}°`, x, y1 + 8);
      }
    }
    for (let lat = 30; lat <= 70; lat += 5) {
      const t = (lat - EXT.s) / (EXT.n - EXT.s);
      const y = y1 - t * (y1 - y0);
      const major = lat % 10 === 0;
      ctx.beginPath();
      ctx.moveTo(x0, y); ctx.lineTo(x0 + (major ? 7 : 4), y);
      ctx.moveTo(x1, y); ctx.lineTo(x1 - (major ? 7 : 4), y);
      ctx.stroke();
      if (major) {
        ctx.fillStyle = ink;
        ctx.fillText(`${lat}°`, x0 - 12, y);
        ctx.fillText(`${lat}°`, x1 + 12, y);
      }
    }
    // title cartouche (bottom-right)
    const cw = clamp(w * 0.28, 230, 340), chh = 92;
    const cx = x1 - cw - 14, cy = y1 - chh - 14;
    ctx.globalAlpha = 1;
    ctx.fillStyle = paper;
    ctx.fillRect(cx, cy, cw, chh);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cx, cy, cw, chh);
    ctx.lineWidth = 0.6;
    ctx.strokeRect(cx + 3, cy + 3, cw - 6, chh - 6);
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.font = `600 12.5px Georgia,"Times New Roman",serif`;
    ctx.fillText("GEOLOGICAL MAP of EUROPE,", cx + cw / 2, cy + 20);
    ctx.font = `italic 9px Georgia,"Times New Roman",serif`;
    ctx.fillText("Exhibiting the different systems of Rocks", cx + cw / 2, cy + 38);
    ctx.fillText("according to the most recent researches", cx + cw / 2, cy + 50);
    ctx.font = `8.5px Georgia,"Times New Roman",serif`;
    ctx.fillText("after KEITH JOHNSTON'S PHYSICAL ATLAS", cx + cw / 2, cy + 66);
    ctx.fillText("by Sir R. I. MURCHISON & JAMES NICOL · 1856", cx + cw / 2, cy + 78);
    // table of colours (bottom-left)
    const rows: [string, string][] = [
      ["#f2ecd7", "Tertiary"],
      ["#e6dd84", "Secondary"],
      ["#7cc9c4", "Upper Palaeozoic"],
      ["#b9bfae", "Lower Palaeozoic"],
      ["#d9a0a6", "Crystalline"],
      ["#c22a4a", "Older Igneous"],
      ["#df9a3e", "Newer Igneous"],
    ];
    const lw = 168, lh = rows.length * 15 + 30;
    const lx = x0 + 14, ly = y1 - lh - 14;
    ctx.fillStyle = paper;
    ctx.fillRect(lx, ly, lw, lh);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(lx, ly, lw, lh);
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.font = `600 10px Georgia,"Times New Roman",serif`;
    ctx.fillText("TABLE of COLOURS", lx + lw / 2, ly + 13);
    ctx.textAlign = "left";
    ctx.font = `9px Georgia,"Times New Roman",serif`;
    rows.forEach(([c, n], i) => {
      const yy = ly + 26 + i * 15;
      ctx.fillStyle = c;
      ctx.fillRect(lx + 10, yy - 4, 16, 8);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 0.6;
      ctx.strokeRect(lx + 10, yy - 4, 16, 8);
      ctx.fillStyle = ink;
      ctx.fillText(n, lx + 32, yy);
    });
    ctx.restore();
  }

  // --------------------------------------------------------------- utilities
  snapshot(): string {
    this.renderer.render(this.scene, this.camera);
    const gl = this.renderer.domElement;
    const out = document.createElement("canvas");
    out.width = gl.width;
    out.height = gl.height;
    const c = out.getContext("2d")!;
    const g = c.createLinearGradient(0, 0, 0, out.height);
    const night = this.U.uDay.value < 0.5;
    const dayTop = ["#cfe0e4", "#f2ede0", "#8fc3dc", "#e6dfcc"][this.style] ?? "#dfe9ec";
    const dayBot = ["#a9c3cc", "#ddd3ba", "#5d9cc0", "#c9bfa6"][this.style] ?? "#b9ccd2";
    g.addColorStop(0, night ? "#02040c" : dayTop);
    g.addColorStop(1, night ? "#0a1226" : dayBot);
    c.fillStyle = g;
    c.fillRect(0, 0, out.width, out.height);
    c.drawImage(gl, 0, 0);
    c.drawImage(this.labelCv, 0, 0, out.width, out.height);
    return out.toDataURL("image/png");
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener("pointermove", this.onMove);
    el.removeEventListener("pointerleave", this.onLeave);
    el.removeEventListener("pointerdown", this.onDown);
    el.removeEventListener("pointerup", this.onUp);
    this.controls.dispose();
    this.disposeTier();
    this.renderer.dispose();
    el.remove();
  }
}

export const COUNTRY_LIST = world.countries;
