import { useMemo, useState } from "react";
import { Search as SearchIcon, X } from "lucide-react";
import { cn } from "../utils/cn";
import { world } from "../engine/data";
import type { CountryInfo, MeasureResult } from "../engine/Engine";
import type { HistInfo } from "../engine/history";
import { useLang } from "../lib/i18n";

export const STYLES = [
  {
    key: "hyps",
    name: "地形晕渲",
    en: "Vision 2027",
    desc: "粉蓝海面 · 鼠尾草绿→赭红分层设色",
    descEn: "Soft blue sea · sage-to-ochre alpine relief",
    swatch: "linear-gradient(135deg,#a7c4ce 0%,#a6c39e 30%,#d8c795 55%,#c99a63 78%,#9c4530 100%)",
  },
  {
    key: "geo",
    name: "古地质图",
    en: "Geological 1856",
    desc: "羊皮纸底 · 岩系色块 · 浮雕阴影 · 图框图例",
    descEn: "Parchment base · IGME5000 rock units · shaded relief",
    swatch: "linear-gradient(135deg,#f3edd8 0%,#7cc9c4 28%,#e4dc82 52%,#dda0a6 74%,#c8304e 100%)",
  },
  {
    key: "relief",
    name: "灰阶浮雕",
    en: "ReliefViz",
    desc: "钢蓝海面 · 灰绿平原 · 深色岩峰",
    descEn: "Steel-blue sea · sculpted monochrome alpine peaks",
    swatch: "linear-gradient(135deg,#4a9cc4 0%,#90b99b 32%,#b0a68d 56%,#6a6157 78%,#3b3833 100%)",
  },
  {
    key: "hist",
    name: "历史演变（测试版）",
    en: "Historical (Beta)",
    desc: "文明疆域时间轴（测试版）· 前4000 → 2010",
    descEn: "Civilization border timeline (Beta) · 4000 BCE – 2010",
    swatch: "linear-gradient(135deg,#e6dfcc 0%,#c0563b 26%,#d99a3d 48%,#4a7fb5 72%,#6a6ab0 100%)",
  },
];

export const BACKDROP = [
  ["#cfe0e4", "#a9c3cc"],
  ["#f2ede0", "#ddd3ba"],
  ["#8fc3dc", "#5d9cc0"],
  ["#e8e2d2", "#cfc6ae"],
];

const RAMPS: [number, string][][] = [
  [[0, "#a6c39e"], [500, "#b8c499"], [900, "#d8c996"], [1200, "#d8b881"], [1700, "#c28552"], [2300, "#9e5233"], [3100, "#8a3826"], [4500, "#e6dbc7"]],
  [[0, "#f3edd8"], [600, "#e4dc82"], [1400, "#7cc9c4"], [2200, "#dda0a6"], [3200, "#c8304e"], [4200, "#e09a3e"], [5300, "#5e2a14"]],
  [[0, "#90b99b"], [420, "#a3b899"], [950, "#b3a88b"], [1700, "#8f8373"], [2600, "#665e55"], [3600, "#3f3b36"], [4800, "#292826"]],
  [[0, "#d8d2c0"], [900, "#c9c2ae"], [1800, "#b0a68d"], [2800, "#8f8373"], [4000, "#6a6157"], [5300, "#4a443c"]],
];
export function rampCss(style: number, max = 5300) {
  return `linear-gradient(90deg, ${RAMPS[style].map(([h, c]) => `${c} ${(Math.min(h, max) / max) * 100}%`).join(",")})`;
}
function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rampColor(style: number, h: number) {
  const r = RAMPS[style];
  if (h <= r[0][0]) return r[0][1];
  for (let i = 1; i < r.length; i++) {
    if (h <= r[i][0]) {
      const t = (h - r[i - 1][0]) / (r[i][0] - r[i - 1][0]);
      const a = hexToRgb(r[i - 1][1]),
        b = hexToRgb(r[i][1]);
      return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(",")})`;
    }
  }
  return r[r.length - 1][1];
}

export function Glass({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("glass rounded-2xl border border-white/10 bg-[#0b1118]/72 shadow-[0_8px_40px_rgba(0,0,0,0.35)] backdrop-blur-xl", className)}>{children}</div>
  );
}

export function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between">
      <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200/80">{children}</span>
      {hint && <span className="text-[10px] text-white/35">{hint}</span>}
    </div>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, fmt }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <label className="block">
      <div className="mb-1 flex justify-between text-[11px] text-white/60">
        <span>{label}</span>
        <span className="tabular-nums text-white/85">{fmt ? fmt(value) : value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-1 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-amber-300"
      />
    </label>
  );
}

export function Toggle({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button
      onClick={() => onChange(!on)}
      className={cn(
        "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[12px] transition",
        on ? "border-amber-300/60 bg-amber-300/15 text-amber-100" : "border-white/10 bg-white/5 text-white/55 hover:bg-white/10"
      )}
    >
      <span className={cn("h-2 w-2 rounded-full", on ? "bg-amber-300 shadow-[0_0_8px_#fcd34d]" : "bg-white/25")} />
      {children}
    </button>
  );
}

export function IconBtn({ active, title, onClick, children }: { active?: boolean; title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      title={title}
      onClick={onClick}
      className={cn(
        "glass group flex h-10 items-center gap-2 rounded-xl border px-3 text-[12px] backdrop-blur-xl transition",
        active ? "border-amber-300/70 bg-amber-300/20 text-amber-100" : "border-white/10 bg-[#0b1118]/72 text-white/75 hover:border-white/30 hover:text-white"
      )}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- search
export function SearchBox({ onCountry, onCity }: { onCountry: (id: number) => void; onCity: (lon: number, lat: number) => void }) {
  const { lang, t } = useLang();
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const out: { type: "c" | "t"; label: string; sub: string; id?: number; lon?: number; lat?: number }[] = [];
    for (const c of world.countries) if (c.zh.toLowerCase().includes(s) || c.en.toLowerCase().includes(s)) out.push({ type: "c", label: lang === "en" ? c.en : c.zh, sub: lang === "en" ? c.zh : c.en, id: c.id });
    for (const c of world.cities) if (c.zh.toLowerCase().includes(s) || c.n.toLowerCase().includes(s)) out.push({ type: "t", label: lang === "en" ? c.n : c.zh, sub: (lang === "en" ? c.zh : c.n) + (c.c ? t(" · 首都", " · Capital") : ""), lon: c.x, lat: c.y });
    return out.slice(0, 8);
  }, [q, lang]);
  return (
    <div className="relative w-72">
      <div className="glass flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-[#0b1118]/72 px-3 backdrop-blur-xl">
        <SearchIcon size={15} className="text-white/50" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          placeholder={t("搜索国家 / 城市 · Search", "Search countries / cities…")}
          className="w-full bg-transparent text-[13px] text-white placeholder:text-white/35 focus:outline-none"
        />
        {q && (
          <button onClick={() => setQ("")} className="text-white/40 hover:text-white">
            <X size={14} />
          </button>
        )}
      </div>
      {focus && results.length > 0 && (
        <Glass className="absolute left-0 right-0 top-12 z-30 overflow-hidden p-1">
          {results.map((r, i) => (
            <button
              key={i}
              onMouseDown={() => {
                if (r.type === "c") onCountry(r.id!);
                else onCity(r.lon!, r.lat!);
                setQ("");
              }}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-white/10"
            >
              <span className="text-[13px] text-white">{r.label}</span>
              <span className="text-[10px] text-white/40">{r.type === "c" ? t("国家 · ", "Country · ") : t("城市 · ", "City · ")}{r.sub}</span>
            </button>
          ))}
        </Glass>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- info panel
const fmtPop = (n: number) => (n >= 1e8 ? (n / 1e8).toFixed(2) + " 亿" : n >= 1e4 ? (n / 1e4).toFixed(n > 1e6 ? 0 : 1) + " 万" : String(n));
const fmtNum = (n: number) => Math.round(n).toLocaleString("en-US");

export function InfoPanel({ info, style, onClose }: { info: CountryInfo; style: number; onClose: () => void }) {
  const { lang, t } = useLang();
  const s = info.stats;
  const maxBin = Math.max(...s.hist, 1e-6);
  const popText = (n: number) =>
    lang === "en"
      ? n >= 1e9
        ? (n / 1e9).toFixed(2) + "B"
        : n >= 1e6
        ? (n / 1e6).toFixed(1) + "M"
        : n >= 1e3
        ? Math.round(n / 1e3) + "K"
        : String(n)
      : fmtPop(n);
  return (
    <Glass className="pointer-events-auto w-[318px] p-5">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[10px] uppercase tracking-[0.25em] text-amber-200/70">{info.european ? "European Country" : "Neighbouring Region"}</div>
          <h2 className="mt-1 font-serif text-3xl font-bold leading-none text-white">{lang === "en" ? info.en : info.zh}</h2>
          <div className="mt-1 text-[12px] uppercase tracking-[0.2em] text-white/45">{lang === "en" ? info.zh : info.en}</div>
        </div>
        <button onClick={onClose} className="rounded-full border border-white/10 p-1.5 text-white/50 hover:bg-white/10 hover:text-white">
          <X size={14} />
        </button>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Stat label={t("首都", "Capital")} value={info.capital ? (lang === "en" ? info.capital.en : info.capital.zh) : "—"} sub={info.capital ? (lang === "en" ? info.capital.zh : info.capital.en) : undefined} />
        <Stat label={t("人口", "Population")} value={popText(info.pop)} sub="2019 est." />
        <Stat label={t("图内面积", "Area in Map")} value={lang === "en" ? `${fmtNum(s.area)} km²` : `${fmtNum(s.area / 1000)} 千km²`} sub={t("按墨卡托逐像元换算", "Per-pixel Mercator")} />
        <Stat label={t("平均海拔", "Mean Elev.")} value={`${fmtNum(s.mean)} m`} sub={t("面积加权", "Area-weighted")} />
      </div>
      <div className="mt-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.07] p-3">
        <div className="text-[10px] uppercase tracking-widest text-amber-200/70">{t("最高点（由 DEM 直接计算）", "Highest Point (from DEM)")}</div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="font-serif text-2xl font-bold text-amber-100">{fmtNum(s.max)} m</span>
          <span className="text-[12px] text-white/60">{s.maxName ?? `${s.maxLL[1].toFixed(2)}°N ${s.maxLL[0].toFixed(2)}°E`}</span>
        </div>
      </div>
      <div className="mt-4">
        <SectionTitle hint={t("面积占比 / 250 m 分层", "Area share / 250 m bins")}>{t("高程分布", "Elevation Profile")}</SectionTitle>
        <div className="flex h-20 items-end gap-[2px]">
          {s.hist.map((v, i) => (
            <div key={i} className="flex-1 rounded-t-sm" title={`${i * 250}–${(i + 1) * 250} m : ${(v * 100).toFixed(1)}%`} style={{ height: `${Math.max(2, (v / maxBin) * 100)}%`, background: rampColor(style, i * 250 + 125) }} />
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[9px] text-white/35">
          <span>0</span>
          <span>1000</span>
          <span>2000</span>
          <span>3000</span>
          <span>4000</span>
          <span>5000 m</span>
        </div>
      </div>
      {info.cities.length > 0 && (
        <div className="mt-4">
          <SectionTitle>{t("主要城市", "Major Cities")}</SectionTitle>
          <div className="flex flex-wrap gap-1.5">
            {info.cities.map((c) => (
              <span key={c.en} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/80">
                {lang === "en" ? c.en : c.zh} <span className="text-white/35">{popText(c.pop)}</span>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4 text-[10px] leading-relaxed text-white/30">
        {t("相机已环绕该国旋转。拖动画面可手动接管，点击海洋或 ✕ 退出。", "Camera is orbiting this country. Drag to take control, or click the sea / ✕ to exit.")}
      </div>
    </Glass>
  );
}
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.04] p-2.5">
      <div className="text-[10px] uppercase tracking-wider text-white/40">{label}</div>
      <div className="mt-0.5 text-[15px] font-semibold text-white">{value}</div>
      {sub && <div className="truncate text-[10px] text-white/35">{sub}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- profile
export function ProfileChart({ m, onClose }: { m: MeasureResult; onClose: () => void }) {
  const { t } = useLang();
  const W = 560,
    H = 120,
    pad = 6;
  const hmax = Math.max(m.max, 100);
  const hmin = Math.min(m.min, 0);
  const total = m.dists[m.dists.length - 1] || 1;
  const pts = m.profile.map((h, i) => [pad + (m.dists[i] / total) * (W - pad * 2), H - pad - ((Math.max(h, 0) - hmin) / (hmax - hmin)) * (H - pad * 2)]);
  const line = pts.map((p) => p.join(",")).join(" ");
  return (
    <Glass className="pointer-events-auto w-[620px] p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-baseline gap-4">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200/80">{t("剖面测量", "Elevation Profile")}</span>
          <span className="font-serif text-xl font-bold text-white">{fmtNum(m.dist)} km</span>
          <span className="text-[11px] text-white/50">
            {t("最高", "Max")} {fmtNum(m.max)} m · {t("累计爬升", "Gain")} {fmtNum(m.ascent)} m · {t("下降", "Loss")} {fmtNum(m.descent)} m
          </span>
        </div>
        <button onClick={onClose} className="text-white/50 hover:text-white">
          <X size={14} />
        </button>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full">
        <defs>
          <linearGradient id="pf" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#fcd34d" stopOpacity="0.55" />
            <stop offset="1" stopColor="#fcd34d" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <polygon points={`${pad},${H - pad} ${line} ${W - pad},${H - pad}`} fill="url(#pf)" />
        <polyline points={line} fill="none" stroke="#fcd34d" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx={pts[0][0]} cy={pts[0][1]} r="4" fill="#4fe3c1" />
        <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="4" fill="#ff6b8a" />
      </svg>
      <div className="flex justify-between text-[10px] text-white/40">
        <span>A · {m.a[1].toFixed(2)}°N {m.a[0].toFixed(2)}°E</span>
        <span>B · {m.b[1].toFixed(2)}°N {m.b[0].toFixed(2)}°E</span>
      </div>
    </Glass>
  );
}

const PREC_TXT = ["边界示意（极低精度）", "边界约略（低精度）", "边界近似（中精度）", "边界实测（高精度）"];
const PREC_TXT_EN = ["Schematic border (very low)", "Approximate border (low)", "Moderate border accuracy", "Surveyed border (high)"];

/** Civilization / polity dossier shown when a historical territory is clicked. */
export function HistInfoPanel({ info, onClose }: { info: HistInfo; onClose: () => void }) {
  const { lang, t } = useLang();
  return (
    <Glass className="pointer-events-auto w-[330px] p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-block h-3.5 w-3.5 shrink-0 rounded-sm border border-white/30" style={{ background: info.color }} />
            <h3 className="font-serif truncate text-xl font-bold text-[#f3e2b8]">{lang === "en" ? info.en : info.zh}</h3>
          </div>
          <div className="mt-0.5 truncate text-[11px] tracking-[0.12em] text-white/45">{lang === "en" ? info.zh : info.en}</div>
        </div>
        <button onClick={onClose} className="shrink-0 text-white/50 hover:text-white">
          <X size={15} />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
        <span className="rounded-full border border-amber-200/25 bg-amber-200/10 px-2 py-0.5 text-amber-100/90">{info.kind}</span>
        <span className="rounded-full border border-white/12 bg-white/6 px-2 py-0.5 text-white/70">{info.period}</span>
        {info.capital !== "—" && <span className="rounded-full border border-white/12 bg-white/6 px-2 py-0.5 text-white/70">{t("都", "Cap.")} {info.capital}</span>}
      </div>
      <p className="mt-2.5 text-[12px] leading-[1.75] text-white/78">{info.desc}</p>
      <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-lg bg-white/5 py-1.5">
          <div className="text-[13px] font-semibold text-amber-100/90">{info.epochs}</div>
          <div className="text-[9px] text-white/45">{t("出现节点", "Epochs")}</div>
        </div>
        <div className="rounded-lg bg-white/5 py-1.5">
          <div className="text-[13px] font-semibold text-amber-100/90">{Math.round(info.span)}°</div>
          <div className="text-[9px] text-white/45">{t("疆域跨度", "Span")}</div>
        </div>
        <div className="rounded-lg bg-white/5 py-1.5">
          <div className="text-[13px] font-semibold text-amber-100/90">{info.precision}</div>
          <div className="text-[9px] text-white/45">{t("边界精度", "Precision")}</div>
        </div>
      </div>
      <div className="mt-2 text-[10px] leading-relaxed text-white/40">
        {lang === "en" ? PREC_TXT_EN[info.precision] ?? "" : PREC_TXT[info.precision] ?? ""} · {t("历史演变（测试版）· 数据 aourednik/historical-basemaps (GPL-3.0)", "Historical (Beta) · Data: aourednik/historical-basemaps (GPL-3.0)")}
      </div>
    </Glass>
  );
}
