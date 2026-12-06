# Contributing to europa-europe-relief-map

Thank you for your interest in contributing!

## Getting Started

1. Fork the repository and create a feature branch from `main`.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the local dev server:
   ```bash
   npm run dev
   ```
4. Verify TypeScript types and production build before opening a pull request:
   ```bash
   npm run typecheck
   npm run build
   ```

## High-Impact Areas for Contributions

- **GLSL Shaders & Ray-Marched Shadows**: Optimizing terrain shadows, micro-relief, and mobile GPU performance (`src/engine/shaders.ts`, `src/engine/Engine.ts`).
- **Geology & Historical Datasets**: Improving IGME5000 geological legend accuracy or refining historical border timelines (`src/engine/history.ts`).
- **Internationalization**: Expanding multilingual geographic descriptions and country/city metadata.
