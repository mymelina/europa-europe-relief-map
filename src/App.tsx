import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Compass, Crosshair, Eye, EyeOff, Home, Maximize, Moon, PanelLeftClose, PanelLeftOpen, Play, Pause, RotateCw, Ruler, Sun, Gauge } from "lucide-react";
import { Engine, TIER_INFO, type CountryInfo, type HoverInfo, type Layers, type MeasureResult, type Tier } from "./engine/Engine";
import { cn } from "./utils/cn";
import { BACKDROP, Glass, HistInfoPanel, IconBtn, InfoPanel, ProfileChart, SearchBox, SectionTitle, Slider, STYLES, Toggle, rampCss } from "./components/parts";
import { HIST_YEARS, yearLabel, type HistInfo } from "./engine/history";
import { useLang } from "./lib/i18n";

const TIER_DESC = ["低功耗设备 · 无光线追踪阴影", "推荐 · 软阴影 + 地形细节", "最精细 · 微地形 + 长距阴影（帧率较低）"];
const TIER_DESC_EN = ["Low-power · no ray-marched shadows", "Recommended · soft shadows + micro relief", "Ultra · full micro-relief + long shadows"];
const TIER_NAME_EN = ["Smooth", "Balanced", "Ultra"];

// Per-style signature presets tuned to the three reference maps.
const PRESETS: { layers: Layers; sunAz: number; sunAlt: number; exag: number }[] = [
  { layers: { borders: false, rivers: true, contours: false, grid: false, lblCountries: false, lblCities: false, lblNature: false }, sunAz: 300, sunAlt: 34, exag: 15 },
  { layers: { borders: true, rivers: true, contours: false, grid: true, lblCountries: true, lblCities: true, lblNature: true }, sunAz: 315, sunAlt: 38, exag: 16 },
  { layers: { borders: false, rivers: false, contours: false, grid: false, lblCountries: false, lblCities: false, lblNature: false }, sunAz: 315, sunAlt: 30, exag: 14 },
  { layers: { borders: false, rivers: true, contours: false, grid: true, lblCountries: false, lblCities: false, lblNature: true }, sunAz: 315, sunAlt: 36, exag: 12 },
];

const ERAS: { label: string; en: string; y: number }[] = [
  { label: "苏美尔", en: "Sumer", y: -4000 },
  { label: "波斯", en: "Persia", y: -500 },
  { label: "亚历山大", en: "Alexander", y: -323 },
  { label: "罗马", en: "Rome", y: -1 },
  { label: "拜占庭", en: "Byzantium", y: 500 },
  { label: "阿拉伯", en: "Caliphate", y: 700 },
  { label: "蒙古", en: "Mongol", y: 1300 },
  { label: "奥斯曼", en: "Ottoman", y: 1600 },
  { label: "殖民", en: "Colonial", y: 1880 },
  { label: "一战", en: "WWI", y: 1914 },
  { label: "二战", en: "WWII", y: 1938 },
  { label: "冷战", en: "Cold War", y: 1960 },
  { label: "当代", en: "Modern", y: 2010 },
];

export default function App() {
  const { lang, toggleLang, t } = useLang();
  const mountRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLCanvasElement>(null);
  const starsRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);

  const [loading, setLoading] = useState({ msg: "初始化…", p: 0, show: true });
  const [style, setStyle] = useState(0);
  const [tier, setTier] = useState<Tier>(1);
  const [night, setNight] = useState(false);
  const [exag, setExag] = useState(PRESETS[0].exag);
  const [sunAz, setSunAz] = useState(PRESETS[0].sunAz);
  const [sunAlt, setSunAlt] = useState(PRESETS[0].sunAlt);
  const [layers, setLayers] = useState<Layers>(PRESETS[0].layers);
  const [rotate, setRotate] = useState(true);
  const [tour, setTour] = useState(false);
  const [measure, setMeasure] = useState(false);
  const [mres, setMres] = useState<MeasureResult | null>(null);
  const [mPts, setMPts] = useState(0);
  const [info, setInfo] = useState<CountryInfo | null>(null);
  const [histInfo, setHistInfo] = useState<HistInfo | null>(null);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [fps, setFps] = useState({ fps: 0, tris: 0 });
  const [panel, setPanel] = useState(true);
  const [flash, setFlash] = useState(0);
  const [histIdx, setHistIdx] = useState(0);
  const [histPlay, setHistPlay] = useState(false);
  const [histSpeed, setHistSpeed] = useState(1400);

  // --------------------------------------------------------------- engine
  useEffect(() => {
    if (!mountRef.current || !labelRef.current) return;
    let cancelled = false;
    const eng = new Engine(mountRef.current, labelRef.current, {
      onProgress: (msg, p) => setLoading({ msg, p, show: p < 1 }),
      onHover: setHover,
      onSelect: setInfo,
      onHistSelect: setHistInfo,
      onFps: (f, t) => setFps({ fps: f, tris: t }),
      onMeasure: (m, n) => {
        if (n === -1) {
          setTour(false);
          return;
        }
        setMres(m);
        setMPts(n);
      },
    });
    engineRef.current = eng;
    const qt = parseInt(new URLSearchParams(location.search).get("tier") ?? "1");
    const t0 = (qt === 0 || qt === 2 ? qt : 1) as Tier;
    setTier(t0);
    eng.init(t0).catch((e) => {
      console.error(e);
      if (!cancelled) setLoading({ msg: "加载失败：" + (e?.message || e), p: 0, show: true });
    });
    return () => {
      cancelled = true;
      eng.dispose();
      engineRef.current = null;
    };
  }, []);

  const E = () => engineRef.current;
  useEffect(() => {
    E()?.setStyle(style);
    E()?.reframeForStyle();
  }, [style]);
  useEffect(() => void E()?.setNight(night), [night]);
  useEffect(() => void E()?.setExag(exag), [exag]);
  useEffect(() => void E()?.setSun(sunAz, sunAlt), [sunAz, sunAlt]);
  useEffect(() => void E()?.setLayers(layers), [layers]);
  useEffect(() => {
    if (style === 3) E()?.setHistoryEpoch(histIdx);
  }, [histIdx, style]);
  useEffect(() => {
    if (!histPlay || style !== 3) return;
    const t = setInterval(() => {
      setHistIdx((i) => {
        if (i >= HIST_YEARS.length - 1) {
          setHistPlay(false);
          return i;
        }
        return i + 1;
      });
    }, histSpeed);
    return () => clearInterval(t);
  }, [histPlay, histSpeed, style]);
  useEffect(() => void E()?.setRotate(rotate), [rotate]);
  useEffect(() => void E()?.setTour(tour), [tour]);
  useEffect(() => void E()?.setMeasure(measure), [measure]);

  const changeTier = async (t: Tier) => {
    setTier(t);
    await E()?.setTier(t);
    E()?.setStyle(style);
  };
  const changeStyle = (i: number) => {
    if (i === style) return;
    setFlash((f) => f + 1);
    const p = PRESETS[i];
    setLayers(p.layers);
    setSunAz(p.sunAz);
    setSunAlt(p.sunAlt);
    setExag(p.exag);
    setPanel(i !== 1 && i !== 3);
    if (i !== 3) setHistPlay(false);
    setStyle(i);
  };

  // stars canvas
  useEffect(() => {
    const cv = starsRef.current;
    if (!cv) return;
    const draw = () => {
      cv.width = window.innerWidth;
      cv.height = window.innerHeight;
      const c = cv.getContext("2d")!;
      c.clearRect(0, 0, cv.width, cv.height);
      for (let i = 0; i < 420; i++) {
        const x = Math.random() * cv.width,
          y = Math.random() * cv.height,
          r = Math.random() * 1.2 + 0.2;
        c.fillStyle = `rgba(${200 + Math.random() * 55},${210 + Math.random() * 45},255,${0.25 + Math.random() * 0.6})`;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
    };
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, []);

  // keyboard
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "n" || e.key === "N") setNight((v) => !v);
      if (e.key === "1") changeStyle(0);
      if (e.key === "2") changeStyle(1);
      if (e.key === "3") changeStyle(2);
      if (e.key === "4") changeStyle(3);
      if (e.key === "Escape") {
        E()?.selectCountry(0);
        setMeasure(false);
      }
      if (e.key === "h" || e.key === "H") E()?.flyHome();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const setLayer = useCallback((k: keyof Layers, v: boolean) => setLayers((l) => ({ ...l, [k]: v })), []);

  const snapshot = () => {
    const url = E()?.snapshot();
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `europa-${STYLES[style].key}${night ? "-night" : ""}.png`;
    a.click();
  };

  const bg = useMemo(() => `radial-gradient(ellipse at 50% 38%, ${BACKDROP[style][0]} 0%, ${BACKDROP[style][1]} 100%)`, [style]);
  const paper = style === 1;
  const fpsColor = fps.fps > 45 ? "text-emerald-300" : fps.fps > 25 ? "text-amber-300" : "text-rose-300";

  return (
    <div className={cn("fixed inset-0 select-none overflow-hidden bg-black text-white", paper && "paper")}>
      {/* backdrop */}
      <div className="absolute inset-0 transition-[background] duration-700" style={{ background: bg }} />
      <div className={cn("absolute inset-0 transition-opacity duration-[1400ms]", night ? "opacity-100" : "opacity-0")} style={{ background: "radial-gradient(ellipse at 50% 40%, #0b1330 0%, #03050e 70%, #010208 100%)" }} />
      <canvas ref={starsRef} className={cn("absolute inset-0 transition-opacity duration-[1400ms]", night ? "opacity-90" : "opacity-0")} />
      <div className="absolute inset-0 opacity-[0.07] mix-blend-multiply" style={{ backgroundImage: "radial-gradient(#000 0.6px, transparent 0.6px)", backgroundSize: "3px 3px" }} />

      {/* 3D mount */}
      <div ref={mountRef} className="absolute inset-0" />
      <canvas ref={labelRef} className="pointer-events-none absolute inset-0" />
      {flash > 0 && <div key={flash} className="pointer-events-none absolute inset-0 animate-[fadeout_0.7s_ease-out_forwards] bg-white/40" />}
      <style>{`@keyframes fadeout{from{opacity:.55}to{opacity:0}} input[type=range]::-webkit-slider-thumb{appearance:none;width:12px;height:12px;border-radius:99px;background:#fcd34d;box-shadow:0 0 10px #fcd34d99} .noscroll::-webkit-scrollbar{display:none}
.paper .glass{background:rgba(246,242,231,0.92)!important;border-color:rgba(70,52,32,0.28)!important;box-shadow:0 8px 30px rgba(90,70,40,0.16)!important;}
.paper .glass [class*="text-white"]{color:#3a2c1e!important;}
.paper .glass [class*="text-amber"]{color:#8a5a20!important;}
.paper .glass [class*="border-white"]{border-color:rgba(70,52,32,0.25)!important;}
.paper .glass [class*="bg-white"]{background:rgba(70,52,32,0.06)!important;}
.paper .glass [class*="bg-amber"]{background:rgba(138,90,32,0.14)!important;}
.paper .glass [class*="bg-[#0b1118]"]{background:rgba(246,242,231,0.92)!important;}
.paper input[type=range]::-webkit-slider-thumb{background:#8a5a20;box-shadow:0 0 8px #8a5a2066;}
.paper input[type=range]{background:rgba(70,52,32,0.18)!important;}`}</style>

      {/* hover tooltip */}
      {hover && !measure && (
        <div className="pointer-events-none fixed z-20 rounded-lg border border-white/15 bg-black/65 px-2.5 py-1 text-[12px] backdrop-blur-md" style={{ left: hover.x + 16, top: hover.y + 14 }}>
          {hover.country ?? (hover.elev < 0 ? t("海域", "Ocean / Sea") : "—")}
          <span className="ml-2 text-white/50">{hover.elev < 0 ? `${t("水深", "Depth")} ${Math.round(-hover.elev)} m` : `${Math.round(hover.elev)} m`}</span>
        </div>
      )}

      {/* left column */}
      <div className="pointer-events-none absolute left-4 top-4 flex max-h-[calc(100vh-7.5rem)] w-[304px] flex-col gap-3">
        <div className="pointer-events-auto flex items-center justify-between">
          <div>
            <div className={cn("font-serif text-[28px] font-bold leading-none tracking-[0.14em]", paper ? "text-[#2b2118] drop-shadow-[0_1px_0_rgba(255,255,255,0.6)]" : "text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)]")}>EUROPA</div>
            <div className={cn("mt-1 text-[11px] tracking-[0.18em]", paper ? "text-[#5a4a32]" : "text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.7)]")}>
              {paper
                ? t("欧罗巴 · 古地质图 1856", "Europe · Geological 1856")
                : style === 2
                ? t("欧罗巴 · 灰阶浮雕", "Europe · Monochrome Relief")
                : style === 3
                ? t("欧罗巴 · 历史演变（测试版）", "Europe · Historical (Beta)")
                : t("欧罗巴 · 立体地势图", "Europe · 3D Relief Map")}
            </div>
          </div>
          <button onClick={() => setPanel((p) => !p)} className="glass rounded-xl border border-white/15 bg-black/40 p-2 text-white/70 backdrop-blur-md hover:text-white">
            {panel ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          </button>
        </div>

        {panel && (
          <div className="noscroll pointer-events-auto flex flex-col gap-3 overflow-y-auto pb-2">
            <Glass className="p-3.5">
              <SectionTitle hint={t("快捷键 1 / 2 / 3 / 4", "Keys 1 / 2 / 3 / 4")}>{t("地图风格", "Map Style")}</SectionTitle>
              <div className="flex flex-col gap-2">
                {STYLES.map((s, i) => (
                  <button
                    key={s.key}
                    onClick={() => changeStyle(i)}
                    className={cn("group relative flex items-center gap-3 overflow-hidden rounded-xl border p-2 text-left transition", style === i ? "border-amber-300/70 bg-amber-300/10" : "border-white/10 bg-white/[0.04] hover:bg-white/10")}
                  >
                    <span className="h-11 w-14 shrink-0 rounded-lg ring-1 ring-white/20" style={{ background: s.swatch }} />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-white">
                        {lang === "en" ? s.en : s.name} <span className="ml-1 text-[10px] font-normal uppercase tracking-wider text-white/40">{lang === "en" ? s.name : s.en}</span>
                      </span>
                      <span className="block truncate text-[10.5px] text-white/50">{lang === "en" ? s.descEn : s.desc}</span>
                    </span>
                  </button>
                ))}
              </div>
            </Glass>

            <Glass className="p-3.5">
              <SectionTitle hint={t("模型精度 / 帧率", "Quality / FPS")}>{t("画质档位", "Quality Tier")}</SectionTitle>
              <div className="grid grid-cols-3 gap-1.5">
                {TIER_INFO.map((ti, i) => (
                  <button key={i} onClick={() => changeTier(i as Tier)} className={cn("rounded-lg border px-2 py-2 text-center transition", tier === i ? "border-amber-300/70 bg-amber-300/15 text-amber-100" : "border-white/10 bg-white/5 text-white/60 hover:bg-white/10")}>
                    <div className="text-[13px] font-semibold">{lang === "en" ? TIER_NAME_EN[i] : ti.name}</div>
                    <div className="text-[9px] text-white/40">
                      {ti.tex}² · {ti.mesh}²
                    </div>
                  </button>
                ))}
              </div>
              <div className="mt-2 text-[10.5px] text-white/45">{lang === "en" ? TIER_DESC_EN[tier] : TIER_DESC[tier]}</div>
            </Glass>

            <Glass className="p-3.5">
              <SectionTitle hint={t("快捷键 N", "Key N")}>{t("光影 · 昼夜", "Lighting · Day/Night")}</SectionTitle>
              <button
                onClick={() => setNight((n) => !n)}
                className={cn("relative mb-3 flex h-12 w-full items-center overflow-hidden rounded-xl border transition", night ? "border-indigo-300/40 bg-gradient-to-r from-[#0a1230] to-[#1a2250]" : "border-amber-200/40 bg-gradient-to-r from-[#f5d68a] to-[#f09a52]")}
              >
                <span className={cn("absolute top-1 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-lg transition-all duration-500", night ? "left-[calc(100%-2.75rem)]" : "left-1")}>
                  {night ? <Moon size={18} /> : <Sun size={18} />}
                </span>
                <span className={cn("w-full text-[13px] font-semibold tracking-widest", night ? "pl-4 text-indigo-100" : "pl-14 text-amber-950")}>{night ? t("夜景 · VIIRS 灯光", "Night · VIIRS Lights") : t("白昼", "Daylight")}</span>
              </button>
              <div className="space-y-2.5">
                <Slider label={t("垂直夸张", "Exaggeration")} value={exag} min={2} max={40} onChange={setExag} fmt={(v) => `${v}×`} />
                <Slider label={t("光照方位", "Sun Azimuth")} value={sunAz} min={0} max={360} onChange={setSunAz} fmt={(v) => `${v}°`} />
                <Slider label={t("太阳高度", "Sun Altitude")} value={sunAlt} min={8} max={70} onChange={setSunAlt} fmt={(v) => `${v}°`} />
              </div>
            </Glass>

            <Glass className="p-3.5">
              <SectionTitle>{t("图层 · 标注", "Layers · Labels")}</SectionTitle>
              <div className="grid grid-cols-2 gap-1.5">
                <Toggle on={layers.borders} onChange={(v) => setLayer("borders", v)}>{t("国界", "Borders")}</Toggle>
                <Toggle on={layers.rivers} onChange={(v) => setLayer("rivers", v)}>{t("河流 · 湖泊", "Rivers & Lakes")}</Toggle>
                <Toggle on={layers.contours} onChange={(v) => setLayer("contours", v)}>{t("等高线", "Contours")}</Toggle>
                <Toggle on={layers.grid} onChange={(v) => setLayer("grid", v)}>{t("经纬网", "Graticule")}</Toggle>
                <Toggle on={layers.lblCountries} onChange={(v) => setLayer("lblCountries", v)}>{t("国名", "Countries")}</Toggle>
                <Toggle on={layers.lblCities} onChange={(v) => setLayer("lblCities", v)}>{t("首都 · 名城", "Cities")}</Toggle>
                <Toggle on={layers.lblNature} onChange={(v) => setLayer("lblNature", v)}>{t("山脉江海", "Nature")}</Toggle>
              </div>
            </Glass>
          </div>
        )}
      </div>

      {/* top bar */}
      <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2">
        <div className="pointer-events-auto">
          <SearchBox
            onCountry={(id) => E()?.selectCountry(id)}
            onCity={(lon, lat) => {
              E()?.selectCountry(0);
              E()?.flyToLonLat(lon, lat, 32);
            }}
          />
        </div>
      </div>
      <div className="pointer-events-none absolute right-4 top-4 flex gap-2">
        <div className="pointer-events-auto flex gap-2">
          <IconBtn title={t("回到全景 (H)", "Reset View (H)")} onClick={() => E()?.flyHome()}><Home size={15} />{t("全景", "Home")}</IconBtn>
          <IconBtn title={t("选中国家后自动环绕旋转", "Auto-orbit selected country")} active={rotate} onClick={() => setRotate((r) => !r)}><RotateCw size={15} />{t("环绕", "Orbit")}</IconBtn>
          <IconBtn title={t("自动巡游欧洲各国", "Auto-tour European countries")} active={tour} onClick={() => setTour((tr) => !tr)}>{tour ? <Pause size={15} /> : <Play size={15} />}{t("巡游", "Tour")}</IconBtn>
          <IconBtn title={t("点两点测量距离并生成高程剖面", "Measure distance & elevation profile")} active={measure} onClick={() => setMeasure((m) => !m)}><Ruler size={15} />{t("剖面", "Profile")}</IconBtn>
          <IconBtn title={t("保存当前画面", "Save PNG snapshot")} onClick={snapshot}><Camera size={15} /></IconBtn>
          <IconBtn title={t("全屏", "Fullscreen")} onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}><Maximize size={15} /></IconBtn>
          <IconBtn title={t("Switch UI language to English", "切换界面语言为简体中文")} onClick={toggleLang}>
            <span className="font-semibold text-amber-200">{lang === "zh" ? "EN" : "中文"}</span>
          </IconBtn>
        </div>
      </div>

      {/* info panel */}
      {info && style !== 3 && (
        <div className="pointer-events-none absolute right-4 top-20 max-h-[calc(100vh-19rem)] overflow-y-auto">
          <InfoPanel info={info} style={style} onClose={() => E()?.selectCountry(0)} />
        </div>
      )}
      {style === 3 && histInfo && (
        <div className="pointer-events-none absolute right-4 top-20 max-h-[calc(100vh-19rem)] overflow-y-auto">
          <HistInfoPanel info={histInfo} onClose={() => E()?.selectHist(-1)} />
        </div>
      )}

      {/* measure hint */}
      {measure && (
        <div className="pointer-events-none absolute left-1/2 top-20 -translate-x-1/2">
          <Glass className="flex items-center gap-2 px-4 py-2 text-[12px] text-amber-100">
            <Crosshair size={14} /> {mPts === 0 ? t("点击地形设置起点 A", "Click terrain to set Point A") : mPts === 1 ? t("点击地形设置终点 B", "Click terrain to set Point B") : t("再次点击可重新测量", "Click again to measure a new line")}
          </Glass>
        </div>
      )}
      {mres && measure && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2">
          <ProfileChart m={mres} onClose={() => setMeasure(false)} />
        </div>
      )}

      {/* bottom-left readout */}
      {style !== 1 && (
      <div className="pointer-events-none absolute bottom-4 left-4 flex flex-col gap-2">
        <Glass className="pointer-events-auto flex items-center gap-4 px-3.5 py-2 text-[11.5px] tabular-nums">
          <span className="flex items-center gap-1.5 text-white/70">
            <Compass size={13} className="text-amber-200" />
            {hover ? `${hover.lat.toFixed(2)}°N  ${hover.lon.toFixed(2)}°E` : "—"}
          </span>
          <span className="text-white/70">{hover ? (hover.elev < 0 ? `${t("水深", "Depth")} ${Math.round(-hover.elev)} m` : `${t("海拔", "Elev.")} ${Math.round(hover.elev)} m`) : ""}</span>
          <span className="text-white/90">{hover?.country ?? ""}</span>
        </Glass>
        <div className="pointer-events-none flex items-center gap-3 text-[11px] text-white/60 drop-shadow-[0_1px_4px_rgba(0,0,0,0.6)]">
          <span className={cn("flex items-center gap-1 rounded-md border border-white/10 bg-black/40 px-2 py-0.5 tabular-nums backdrop-blur", fpsColor)}>
            <Gauge size={12} /> {fps.fps.toFixed(0)} FPS
          </span>
          <span className="rounded-md border border-white/10 bg-black/40 px-2 py-0.5 backdrop-blur">{(fps.tris / 1e6).toFixed(1)} M {t("三角面", "Tris")}</span>
          <span className="hidden items-center gap-1 md:flex">{layers.lblNature ? <Eye size={12} /> : <EyeOff size={12} />} {t("左键点击国家 · 拖拽旋转 · 滚轮缩放 · 右键平移", "Click country · Drag rotate · Scroll zoom · Right-drag pan")}</span>
        </div>
      </div>
      )}

      {/* legend */}
      {style !== 1 && style !== 3 && (
      <div className="pointer-events-none absolute bottom-4 right-4">
        <Glass className="pointer-events-auto w-[250px] p-3">
          <div className="mb-1.5 flex justify-between text-[10px] uppercase tracking-widest text-white/45">
            <span>海拔 Elevation</span>
            <span>{STYLES[style].en}</span>
          </div>
          {style === 1 ? (
            <div className="grid grid-cols-3 gap-x-2 gap-y-1 text-[10px] text-white/70">
              {[["#f3edd8", "第三纪"], ["#e8e25c", "中生代"], ["#6fd1cf", "晚古生代"], ["#e6a2a6", "结晶岩"], ["#d12c52", "古火成岩"], ["#ec9d33", "火山岩"]].map(([c, n]) => (
                <span key={n} className="flex items-center gap-1">
                  <i className="h-2.5 w-2.5 rounded-sm ring-1 ring-black/30" style={{ background: c }} />
                  {n}
                </span>
              ))}
            </div>
          ) : (
            <>
              <div className="h-2.5 rounded-full ring-1 ring-white/20" style={{ background: rampCss(style) }} />
              <div className="mt-1 flex justify-between text-[9px] text-white/40">
                <span>0</span>
                <span>1000</span>
                <span>2000</span>
                <span>3000</span>
                <span>4000</span>
                <span>5300 m</span>
              </div>
            </>
          )}
          <div className="mt-2 text-[9px] leading-snug text-white/30">
            {t("在线 DEM 8192×7904（原版 2.59 亿像素需本地构建）· AWS Terrain · NASA VIIRS · Natural Earth", "Web DEM 8192×7904 (Full 259 Mpx local) · AWS Terrain · NASA VIIRS · Natural Earth")}
          </div>
        </Glass>
      </div>
      )}

      {/* historical timeline */}
      {style === 3 && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 w-[min(880px,calc(100vw-2rem))] -translate-x-1/2">
          <Glass className="pointer-events-auto px-4 py-3">
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setHistPlay((p) => !p)}
                title={histPlay ? "暂停" : "播放演变"}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-300/60 bg-amber-300/15 text-amber-100 hover:bg-amber-300/25"
              >
                {histPlay ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button onClick={() => { setHistPlay(false); setHistIdx((i) => Math.max(0, i - 1)); }} className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[13px] text-white/70 hover:bg-white/10">◀</button>
              <div className="w-[92px] shrink-0 text-center font-serif text-[24px] font-bold leading-none tracking-wide text-amber-100 tabular-nums">
                {yearLabel(HIST_YEARS[histIdx])}
              </div>
              <button onClick={() => { setHistPlay(false); setHistIdx((i) => Math.min(HIST_YEARS.length - 1, i + 1)); }} className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[13px] text-white/70 hover:bg-white/10">▶</button>
              <input
                type="range"
                min={0}
                max={HIST_YEARS.length - 1}
                step={1}
                value={histIdx}
                onChange={(e) => { setHistPlay(false); setHistIdx(parseInt(e.target.value)); }}
                className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/15"
              />
              <select
                value={histSpeed}
                onChange={(e) => setHistSpeed(parseInt(e.target.value))}
                className="rounded-md border border-white/10 bg-[#0b1118] px-1.5 py-1 text-[11px] text-white/70"
              >
                <option value={600}>{t("快", "Fast")}</option>
                <option value={1400}>{t("中", "Med")}</option>
                <option value={2600}>{t("慢", "Slow")}</option>
              </select>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {ERAS.map((e) => {
                const idx = HIST_YEARS.indexOf(e.y);
                const on = idx === histIdx;
                return (
                  <button
                    key={e.label}
                    onClick={() => { setHistPlay(false); if (idx >= 0) setHistIdx(idx); }}
                    className={cn("rounded-md border px-2 py-0.5 text-[10.5px] transition", on ? "border-amber-300/70 bg-amber-300/20 text-amber-100" : "border-white/10 bg-white/5 text-white/55 hover:bg-white/10")}
                  >
                    {lang === "en" ? e.en : e.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 text-[9px] leading-snug text-white/30">
              {t(
                "历史演变（测试版）· 数据: aourednik/historical-basemaps (GPL-3.0) · 古代边界为示意精度",
                "Historical Evolution (Beta) · Data: aourednik/historical-basemaps (GPL-3.0) · Ancient borders are schematic"
              )}
            </div>
          </Glass>
        </div>
      )}

      {/* loading */}
      <div className={cn("absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#05080e] transition-opacity duration-700", loading.show ? "opacity-100" : "pointer-events-none opacity-0")}>
        <div className="font-serif text-4xl font-bold tracking-[0.2em] text-white">europa-europe-relief-map</div>
        <div className="mt-2 text-xs tracking-[0.25em] text-amber-200/80">{t("EUROPA · 欧洲三维立体地势图", "EUROPA · 3D Topographic Relief Map of Europe")}</div>
        <div className="mt-10 h-[3px] w-72 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-amber-200 to-amber-500 transition-all duration-500" style={{ width: `${Math.max(4, loading.p * 100)}%` }} />
        </div>
        <div className="mt-4 text-xs text-white/55">{loading.msg}</div>
        <div className="mt-2 text-[10.5px] text-white/35">
          {t("在线预览使用 8192×7904 高清 DEM（原版 2.59 亿像素 16384×15808 需本地构建）", "Web preview uses 8192×7904 DEM (full 259 Mpx / 16384×15808 requires local build)")}
        </div>
      </div>
    </div>
  );
}
