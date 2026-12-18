# Ambrel Grid

A full-screen, scroll-driven WebGL2 landing page for **Ambrel Grid**, a clean-energy grid platform for real-time storage, routing, and load balancing.

The entire experience renders on a fixed stage (`#0e0904`) where thousands of glowing gold light fibres evolve continuously across 12 scroll-driven story beats—fanning, forming particle walls, splitting into a brush, twisting into a woven hourglass, collapsing into a Catmull-Rom satin tube, and opening into a radial iris from which the interactive product dashboard rises.

<img width="2608" height="1496" alt="Macbook-Air-localhost (4)" src="https://github.com/user-attachments/assets/423b04f0-fa5e-47b7-9b2d-342f33b8c842" />

## Architecture & Key Features

- **WebGL2 Fibre & Bloom Engine** (`src/engine/webglFibreEngine.ts`, `src/engine/shaders.ts`):
  - Instanced 96-segment triangle-strip strands rendered in linear color space with additive blending (`ONE, ONE`) and exponential tone mapping (`1 - exp(-c * 0.95)`).
  - Two-level separable 9-tap Gaussian bloom at `1/4` and `1/8` resolution (`RGBA16F` when `EXT_color_buffer_float` is supported, `RGBA8` fallback), composited as `sharp + blur¼ * 0.26 + blur⅛ * 0.34`.
  - Particle walls (`W1`, `W2`) evaluated by walking strands in the vertex shader, background bokeh discs, depth-of-field width/alpha attenuation, satin tube shading, and a 720-strand radial iris.
- **Scroll Story & Spline Tracks** (`src/engine/tracks.ts`):
  - Exponential scroll smoothing (`150 ms` time constant) mapped piecewise-linearly from `18` story units (`0.22 × vh` per unit) to story time `τ ∈ [3.2, 22.6]`.
  - Fritsch–Carlson monotone cubic Hermite keyframes with flat end tangents for overshoot-free forward and reverse playback.
- **Typography & Choreography** (`src/engine/scramble.ts`, `src/index.css`):
  - Local `Geist` (`400`, `500`, `600`) WOFF2 fonts served from `public/fonts/`.
  - Proportional `--u` layout scaling (`min(100vw/1440, 100vh/900)` on desktop, `100vw/430` on narrow/portrait viewports).
  - Left-to-right glyph scramble reveals and `prefers-reduced-motion` / non-WebGL2 fallbacks.
- **Interactive Dashboard & Modals** (`src/components/DashboardCard.tsx`, `src/components/ActionModal.tsx`):
  - 3D perspective rise (`48° → 0°`) out of the radial iris with switchable views (`Dashboard`, `Generation`, `Storage`, `Transmission`, `Settings`), interactive 5-bar 3D gold output chart, payout request state, and toggleable renewable opportunity tiles.

## Project Structure

```text
├── index.html                        # Entry HTML & local Geist font preloads
├── public/fonts/                     # Local Geist 400/500/600 .woff2 files
├── src/
│   ├── App.tsx                       # Fixed stage, scroll track, rAF loop, text overlays
│   ├── index.css                     # Tailwind CSS, @font-face, --u responsive layout rules
│   ├── components/
│   │   ├── ActionModal.tsx           # Get Started / Request Demo modal form
│   │   ├── DashboardCard.tsx         # Interactive Ambrel Grid product dashboard
│   │   └── Icons.tsx                 # Three-bar gold logo SVG & eyebrow ring icon
│   └── engine/
│       ├── scramble.ts               # Left-to-right glyph scramble controller
│       ├── shaders.ts                # GLSL ES 3.00 vertex & fragment shaders
│       ├── tracks.ts                 # Fritsch–Carlson splines & 12-beat story state
│       └── webglFibreEngine.ts       # WebGL2 buffers, FBOs, bloom & render pipeline
├── .vscode/launch.json               # VS Code debug configurations
├── package.json
└── vite.config.ts
```

## Getting Started

### Prerequisites

- Node.js 20+ (or Bun)

### Installation & Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in a WebGL2-capable browser.

### Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start Vite development server on port `3000` |
| `npm run build` | Build production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`) |

## Debugging in VS Code

Debug configurations are provided in `.vscode/launch.json`:

- **Dev Server + Chrome (localhost:3000)**: Launches `npm run dev` in the VS Code terminal and automatically opens Chrome attached to `http://localhost:3000` once ready.
- **Attach Chrome to localhost:3000** / **Attach Edge to localhost:3000**: Attaches the browser debugger to an already-running dev server on port `3000`.
