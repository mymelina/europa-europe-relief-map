# EUROPA · 欧洲立体地势图

> **Version archive · 版本归档**  
> Source snapshots identified as `v2`–`v6`. Each GitHub release includes its original HTML file, preserved byte-for-byte.

[English](#english) · [简体中文](#简体中文) · [All releases / 全部版本](https://github.com/mymelina/europa-europe-relief-map/releases)

---

## English

This repository archives five differently sized and hashed HTML snapshots whose filenames identify them as versions `v2` through `v6`. Each page's HTML title is **“EUROPA · 欧洲立体地势图”** (EUROPA · Europe 3D Terrain Map). Each release attaches the corresponding original HTML file byte-for-byte. The filenames and distinct SHA-256 digests establish separate source snapshots; no changelog or reliable publication dates were present, so feature-by-feature changes are not inferred.

### Versions

| Version | Release | Original file | Bytes | Source filesystem mtime (UTC) | SHA-256 |
|:--|:--|:--|--:|:--|:--|
| v2 | [Release](https://github.com/mymelina/europa-europe-relief-map/releases/tag/v2) | `EUROPA-欧洲立体地势图_v2.html` | 33,567,743 | 2026-11-29 15:40:22Z | `74708D49EFE621F85B4E4C9126FCCBC26BE91C08AB963BDA288F655F4139830D` |
| v3 | [Release](https://github.com/mymelina/europa-europe-relief-map/releases/tag/v3) | `EUROPA-欧洲立体地势图_v3.html` | 33,568,674 | 2026-11-29 16:01:20Z | `3C0B65FEBB3B5ADD3635F7E8BB396E51FD6A43C69C86AAB16871FAD3ABC6A369` |
| v4 | [Release](https://github.com/mymelina/europa-europe-relief-map/releases/tag/v4) | `EUROPA-欧洲立体地势图_v4.html` | 41,381,621 | 2026-11-29 16:46:17Z | `BBA8A5AC88867B745A4D58EEDEC71C737FD366CAC7895EC7F42B43C47C3FD78F` |
| v5 | [Release](https://github.com/mymelina/europa-europe-relief-map/releases/tag/v5) | `EUROPA-欧洲立体地势图_v5.html` | 45,617,230 | 2026-11-29 18:44:03Z | `0D0CA23CD5658F0E0EF3F958A339DDBFB2BD9155E918832B1A8558FD559EA59F` |
| v6 | [Release](https://github.com/mymelina/europa-europe-relief-map/releases/tag/v6) | `EUROPA-欧洲立体地势图_v6.html` | 84,229,228 | 2026-11-29 19:23:28Z | `17AF55A4AB8B1DA6C79958F46A625855019F1DCCB7FF4F03EDEB5BCAC7CED851` |

The timestamps above are filesystem metadata from the supplied folder, not verified creation or publication dates. GitHub displays the actual publication time for each release; no dates have been backdated or staggered to imply daily maintenance.

GitHub normalizes special and non-alphanumeric characters in uploaded asset filenames. Its API therefore reports the downloadable names as `EUROPA-._vN.html`; each asset's display label and `versions/vN/SOURCE.txt` retain the original filename. The attached file bytes are unchanged, as confirmed by their SHA-256 digests.

### Screenshots

| Night lighting | Day-lit relief |
|:--|:--|
| ![Night map view with VIIRS city lights and rendering controls](assets/screenshots/night-lights.png) | ![Day-lit Europe relief map with geographic labels and overlay settings](assets/screenshots/terrain-day.png) |
| A night-time map appearance with VIIRS lights and display controls. | A day-lit relief view with geographic labels and map controls. |

| Vintage geology | Blue-green relief |
|:--|:--|
| ![Vintage geological map appearance with an atlas frame](assets/screenshots/vintage-geology.png) | ![Blue-green relief map appearance with geographic labels](assets/screenshots/reliefviz-day.png) |
| A geological-map style with a historic atlas-like frame. | A blue-green relief style with geographic labels and display controls. |

To try a version, download its HTML asset from the linked release and open it in a modern browser. The files are large (about 32–80 MiB); loading may take time. Runtime behavior has not been tested.

### Dependencies and safety

Static inspection found no external `src`/`href` references on `script`, `link`, `iframe`, or `img` elements. The bundled source contains a React `19.2.6` version string and React error-document URLs; this is not a complete dependency or license inventory. Inline JavaScript was not executed, and its possible runtime network requests have not been assessed. Treat downloaded HTML as executable content and review it before opening.

### License and attribution

No license, author attribution, or copyright statement could be verified in the supplied files. This repository therefore adds no `LICENSE` file and grants no reuse rights. Public availability is not permission to redistribute, modify, or commercially use the material; confirm rights with the relevant author or rights holder.

## 简体中文

本仓库归档了五份大小及 SHA-256 均不同、文件名标记为 `v2` 至 `v6` 的 HTML 快照；每个 Release 均附带逐字节保留的对应原始 HTML 文件。页面 HTML 标题为 **“EUROPA · 欧洲立体地势图”**。不同文件名和哈希可证明它们是不同的源文件快照；原目录没有更新日志或可靠的发布日期，因此不臆测各版本的具体功能变化。

### 版本与完整性

上表列出原文件名、字节数、SHA-256，以及源目录记录的文件系统修改时间。修改时间只是本地文件元数据，不能证明版本的真实创建或发布时间。每个版本都有独立的 `v2`–`v6` Release；GitHub 页面显示实际发布时间。没有回填日期或错开发布来伪装每日维护。

GitHub 会规范化上传资产文件名中的特殊字符和非字母数字字符，因此 API 中的可下载文件名显示为 `EUROPA-._vN.html`；每个附件的显示标签及 `versions/vN/SOURCE.txt` 保留原始文件名。附件字节未改变，SHA-256 校验一致。

### 界面截图

| 夜间灯光 | 日间地势 |
|:--|:--|
| ![带有 VIIRS 城市灯光和渲染控制项的夜间地图界面](assets/screenshots/night-lights.png) | ![带有地理标注和图层设置的欧洲日间地势图](assets/screenshots/terrain-day.png) |
| 夜间地图外观，显示 VIIRS 灯光与显示控制项。 | 日间地势图外观，显示地理标注与地图控制项。 |

| 复古地质图 | 蓝绿色浮雕 |
|:--|:--|
| ![带有仿古地图边框的地质地图样式](assets/screenshots/vintage-geology.png) | ![带有地理标注的蓝绿色浮雕地图样式](assets/screenshots/reliefviz-day.png) |
| 地质地图样式，采用仿古地图册式边框。 | 蓝绿色地势浮雕样式，显示地理标注与显示控制项。 |

可从对应 Release 下载 HTML 文件，并用现代浏览器打开体验。文件约 32–80 MiB，加载可能需要时间；本次未运行或验证页面行为。

### 依赖与安全

静态检查未发现 `script`、`link`、`iframe` 或 `img` 元素使用外部 `src`/`href` 地址。打包源码中含有 React `19.2.6` 版本字符串及 React 错误文档链接；这不构成完整的依赖或许可证清单。未执行内联 JavaScript，也未评估其运行时是否发起网络请求。下载的 HTML 含可执行内容，打开前请先审查。

### 许可与署名

无法从所提供文件中核实许可证、作者署名或版权声明，因此仓库不添加 `LICENSE` 文件，也不授予任何复用权。仓库公开不代表获得再分发、修改或商业使用许可；请向相关作者或权利人确认授权。
