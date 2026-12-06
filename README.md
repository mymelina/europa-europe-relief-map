# europa-europe-relief-map · EUROPA 3D Topographic Relief Map

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.170-black?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-22c55e)](https://mymelina.github.io/europa-europe-relief-map/)

[English](#english) · [简体中文](#简体中文)

---

## English

An open-source, interactive **3D topographic relief, geology, and historical borders map of Europe** built with **Three.js**, **custom GLSL shaders**, **React 19**, and **TypeScript**. It decodes a custom Paeth-predicted + ZigZag + `deflate-raw` 16-bit DEM directly in the browser and renders real-time hypsometric relief, **1856-style IGME5000 geological units**, **NASA VIIRS Black Marble night lights**, elevation cross-sections, and a **Historical Evolution (Beta)** timeline spanning 4000 BCE to 2010 CE.

### Live Demo & Resolution Note


https://github.com/user-attachments/assets/016ad887-cb65-420e-86b2-d68794e60ef9



> **[Launch Interactive 3D Map of Europe](https://mymelina.github.io/europa-europe-relief-map/)**  
> *(Requires a modern browser with WebGL2 enabled. Supports automatic **English / 中文** UI switching.)*
>
> **Resolution Disclaimer**: Due to GitHub's 100 MB per-file limit and web loading performance, the live web preview ships with an **8192×7904 (~64.75 Mpx, 33.7 MB)** lossless 16-bit DEM downsampled 2× in elevation space from the master grid. It **does not** reach the full **16384×15808 (259 Mpx / 2.59 亿像素, 106 MB)** local master fidelity.

### Screenshots

![EUROPA 3D Relief Overview](./docs/screenshots/preview-01.jpg)

| | |
| :---: | :---: |
| ![EUROPA View 2](./docs/screenshots/preview-02.jpg) | ![EUROPA View 3](./docs/screenshots/preview-03.jpg) |
| ![EUROPA View 4](./docs/screenshots/preview-04.jpg) | ![EUROPA View 5](./docs/screenshots/preview-05.jpg) |

### Key Features

- **Custom Browser-Side 16-Bit DEM Codec**: Streams and decodes a Paeth-predicted, ZigZag byte-plane `deflate-raw` heightfield (`src/engine/data.ts`) with 3 selectable GPU quality tiers (Smooth / Balanced / Ultra).
- **4 Signature Cartographic Styles**:
  1. **Hypsometric Relief** (`Vision 2027`) — sage-to-ochre alpine relief with soft shadows
  2. **Geological 1856** — vintage parchment styling overlaid with IGME5000 geological units
  3. **Monochrome Relief** (`ReliefViz`) — steel-blue ocean & sculpted dark alpine ridges
  4. **Historical Evolution (Beta)** — interactive civilization & empire border timeline (4000 BCE – 2010 CE)
- **Day / Night VIIRS Lighting**: Real-time sun azimuth/altitude lighting plus NASA VIIRS Black Marble night-lights mode.
- **Interactive Country & Profile Tools**: Click any European country for DEM-computed elevation histograms and highest peak; measure distance & elevation cross-sections between any two points; take PNG snapshots.
- **Bilingual UI (English / 中文)**: Automatically detects browser language with a one-click `EN / 中文` switcher.

### Local Development

```bash
git clone https://github.com/mymelina/europa-europe-relief-map.git
cd europa-europe-relief-map
npm install
npm run dev
```

```bash
npm run typecheck
npm run build
```

### Data Attribution & License

- **DEM**: AWS Terrain Tiles (SRTM / GEBCO)
- **Night Lights**: NASA VIIRS Black Marble
- **Vectors**: Natural Earth
- **Geology**: IGME5000 European Geological Map
- **Historical Borders (Beta)**: `aourednik/historical-basemaps` (GPL-3.0)
- **Code License**: [MIT License](./LICENSE)

---

## 简体中文

基于 **Three.js + 自定义 GLSL Shader + React 19 + TypeScript** 构建的开源**欧洲三维立体地势、古地质图与历史疆域交互地图（EUROPA）**。项目在浏览器端实时解码自定义 Paeth 预测 + ZigZag + `deflate-raw` 16-bit 高程数据，支持 4 种制图风格（地形晕渲、1856 古地质图、灰阶浮雕、**历史演变（测试版）**）、NASA VIIRS 夜间灯光、3 档画质切换、国家海拔分布统计与任意两点高程剖面测量。

### 在线体验与精度声明

- **[点击直接打开在线欧洲 3D 地图（GitHub Pages）](https://mymelina.github.io/europa-europe-relief-map/)**（支持一键切换 **中文 / English** 界面）
- **精度说明**：受限于 GitHub 单文件 100 MB 上限及网页加载速度，**在线预览版采用由原图 2× 高程空间重采样生成的 `8192×7904`（约 6,475 万像素，33.7 MB）高清 DEM**，**无法达到原版 `16384×15808`（2.59 亿像素，106 MB）的本地极致精度**。

### 本地运行

```bash
git clone https://github.com/mymelina/europa-europe-relief-map.git
cd europa-europe-relief-map
npm install
npm run dev
```

### 开源协议

项目源码采用 [MIT License](./LICENSE) 开源；历史疆域数据参考 `aourednik/historical-basemaps`（GPL-3.0）。
