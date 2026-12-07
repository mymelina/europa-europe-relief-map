# Third-Party Notices & License Separation

## Code License
All original source code in **europa-europe-relief-map** (`src/`, `scripts/`) is released under the [MIT License](./LICENSE).

## Open-Source Dependencies
- **Three.js** — MIT License (https://github.com/mrdoob/three.js)
- **React & React DOM** — MIT License
- **lucide-react** — ISC License
- **Vite & Tailwind CSS** — MIT License

## Third-Party Geospatial & Historical Datasets
The bundled data files remain subject to their upstream open-data licenses:
- **Historical Borders (`src/data/history.json`)**: Derived from [`aourednik/historical-basemaps`](https://github.com/aourednik/historical-basemaps), licensed under **GNU General Public License v3.0 (GPL-3.0)**. Any redistribution or derivative use of `src/data/history.json` must comply with GPL-3.0.
- **Geological Units (`src/data/geology.json`)**: Derived from the **IGME 5000** (1:5,000,000 International Geological Map of Europe and Adjacent Areas, BGR / OneGeology-Europe).
- **Elevation DEM (`src/assets/height.txt`)**: Derived from **AWS Terrain Tiles** (SRTM / GEBCO / Mapzen elevation open data).
- **Night Lights (`src/assets/night.jpg`)**: Derived from **NASA VIIRS Black Marble** imagery.
- **Base Administrative & Physical Vectors (`src/data/europe.json`)**: Derived from **Natural Earth** (public domain).
