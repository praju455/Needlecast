# Needlecast UI Design System

This document describes the unified design tokens, theme architecture, typography, components, and visual verification for Needlecast's landing page (`/`) and internal research workspace (`/overview`, `/data`, `/reduction`, `/scoring`, `/comparison`, `/diagnostics`, `/roadmap`).

## 1. Design Language & Theme Choices

Guided by the [reference analysis](REFERENCE_ANALYSIS.md), Needlecast adopts a **dark-first** architectural UI (`data-theme="dark"` default) paired with a full **light** theme (`data-theme="light"`). A pre-hydration inline script in `frontend/src/app/layout.tsx` reads `localStorage["needlecast-theme"]` before React mounts, preventing any theme flash on load.

### Brand Accent Decision

Needlecast retains its existing **teal-emerald** brand identity rather than adopting the reference site's cobalt blue. Retaining teal-emerald preserves continuity with the existing research workspace and pairs naturally with the deep obsidian hero horizon (`.nc-dither-band`), where an ordered-dither dot field transitions from `#05080b` through `#0b3936` to `#13685d`.

## 2. Design Tokens (`src/app/globals.css`)

All surface, text, border, accent, status, model-family, shadow, radius, and motion tokens are exposed as CSS custom properties (`--nc-*`) mapped into Tailwind CSS v4 `@theme inline`.

| Role | Dark Mode (`data-theme="dark"`) | Light Mode (`data-theme="light"`) | Usage |
| --- | --- | --- | --- |
| `--nc-canvas` | `#06090c` | `#f3f6f7` | Root page backdrop |
| `--nc-surface` | `#0b1116` | `#ffffff` | Primary grid cells and cards |
| `--nc-elevated` | `#111a21` | `#f8fbfb` | Inset panels, table headers, controls |
| `--nc-terminal` | `#040709` | `#091014` | Command snippets and card route strips |
| `--nc-ink` | `#edf4f5` | `#112027` | Primary headings and body copy |
| `--nc-muted` | `#98afb6` | `#465d67` | Secondary descriptions |
| `--nc-subtle` | `#859fa7` | `#4b626b` | Monospace metadata & captions (WCAG AA ≥ 4.5:1) |
| `--nc-rule` | `#1b2830` | `#d5e0e4` | Structural `1px` grid borders |
| `--nc-accent` | `#2dd4bf` | `#066d59` | Primary CTA, active links, highlights |
| `--nc-stub-bg` / `--nc-stub-ink` | `#261d09` / `#fcd34d` | `#fff5d9` / `#6a4405` | Persistent `Placeholder data` notice |
| `--nc-live-bg` / `--nc-live-ink` | `rgba(45,212,191,0.12)` / `#5eead4` | `#e2f4ee` / `#055848` | Published run evidence notice |

### Model Family Markers (Color + Shape)

To ensure model families are never communicated by color alone:

- **Classical**: `●` circle (`--nc-model-classical`: `#38bdf8` dark / `#0369a1` light)
- **Quantum**: `◆` diamond (`--nc-model-quantum`: `#2dd4bf` dark / `#066d59` light)
- **Hybrid NN**: `▲` triangle (`--nc-model-hqnn`: `#a78bfa` dark / `#6d28d9` light)
- **Cascade**: `■` square (`--nc-model-cascade`: `#fbbf24` dark / `#b45309` light)

## 3. Typography

- **Primary Sans (Display, Headings, Body, and Controls)**: `Arial, Helvetica, sans-serif` (zero external font fetches). Display `h1` and section `h2` headings use medium weight (`500`) with tight Neo-Grotesque negative tracking (`-0.055em` to `-0.06em`) and compact line heights (`0.95`–`1.05`); card `h3` headings use bold weight (`700`) with `-0.035em` tracking; the brand wordmark uses `900` weight (`-0.06em` tracking); body copy uses `16px` (`1.5` line-height).
- **Mono (Kickers, IDs, Hashes, and Badges)**: `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` (`12px` with `0.035em` tracking on `.nc-eyebrow` kickers, synthetic PANs, run IDs, bundle IDs, and SHA-256 digests).
- **Tabular Numerals**: `font-variant-numeric: tabular-nums` is enforced on all metrics, KPIs, tables, and score readouts.

## 4. Core Components & Motion

- **UI Primitives (`src/components/ui/`)**: `Button` / `ButtonLink` (including optional `ticks` architectural `4px` corner registration squares), `Badge`, `ModelBadge`, `Card`, `Tabs`, `Table` / `TableScroll`, `Skeleton`, `Input` / `Select` / `Switch`, `Sheet` / `Tooltip`, and monochrome inline SVG icons.
- **Brand Mark (`src/components/brand/mark.tsx`)**: Original SVG needle-and-reticle motif representing classical screening plus selective uncertainty-band routing.
- **Transaction Card (`src/components/brand/transaction-card.tsx`)**: Synthetic `3.37:2.125` payment card face (`SYNTHETIC CARDHOLDER`, chip SVG, contactless icon, ₹ amount, Needlecast mark, `"Illustrative transaction, not measured"` disclosure) paired with a route strip using `classical_only`, `quantum_rescored`, and `classical_fallback`.
- **Card Swap (`src/components/brand/card-swap.tsx`)**: 3D perspective card stack animating `transform` and `opacity` only, with hover pause, `IntersectionObserver` + `visibilitychange` pausing, visible `Pause` / `Play` control, keyboard card promotion (`Enter`/`Space`), responsive mobile stacking, and a static fanned stack under `prefers-reduced-motion: reduce`.
- **Charts (`src/lib/chart-theme.ts`, `src/components/charts/charts.tsx`)**: Shared ECharts theme reactive to dark/light mode changes, keeping accessible `<details>` data tables and the `UnavailableChart` fallback when ECharts is absent. Below-the-fold landing charts defer ECharts loading until scrolled into view, keeping initial `/` JavaScript at `172.5 kB` gzipped (`CLS: 0.011`).

## 5. Visual Verification Screenshots

All routes (`/`, `/overview`, `/data`, `/reduction`, `/scoring`, `/comparison`, `/diagnostics`, `/roadmap`) were verified in headless Chromium at `1440px`, `1024px`, and `390px` in both `dark` and `light` themes (`48` captures total, `0` horizontal overflows, `0` console errors, `30/30` Playwright + WCAG 2.2 AA axe checks passing).

| Surface | Dark (`1440px`) | Light (`1440px`) | Mobile (`390px`) |
| --- | --- | --- | --- |
| Landing (`/`) | [landing-dark-1440.png](screenshots/landing-dark-1440.png) | [landing-light-1440.png](screenshots/landing-light-1440.png) | [landing-dark-390.png](screenshots/landing-dark-390.png) |
| Overview (`/overview`) | [overview-dark-1440.png](screenshots/overview-dark-1440.png) | [overview-light-1440.png](screenshots/overview-light-1440.png) | [overview-dark-390.png](screenshots/overview-dark-390.png) |
| Scoring (`/scoring`) | [scoring-dark-1440.png](screenshots/scoring-dark-1440.png) | [scoring-light-1440.png](screenshots/scoring-light-1440.png) | [scoring-dark-390.png](screenshots/scoring-dark-390.png) |
| Comparison (`/comparison`) | [comparison-dark-1440.png](screenshots/comparison-dark-1440.png) | [comparison-light-1440.png](screenshots/comparison-light-1440.png) | [comparison-dark-390.png](screenshots/comparison-dark-390.png) |
| Datasets (`/data`) | [data-dark-1440.png](screenshots/data-dark-1440.png) | [data-light-1440.png](screenshots/data-light-1440.png) | [data-dark-390.png](screenshots/data-dark-390.png) |
| Reduction (`/reduction`) | [reduction-dark-1440.png](screenshots/reduction-dark-1440.png) | [reduction-light-1440.png](screenshots/reduction-light-1440.png) | [reduction-dark-390.png](screenshots/reduction-dark-390.png) |
| Diagnostics (`/diagnostics`) | [diagnostics-dark-1440.png](screenshots/diagnostics-dark-1440.png) | [diagnostics-light-1440.png](screenshots/diagnostics-light-1440.png) | [diagnostics-dark-390.png](screenshots/diagnostics-dark-390.png) |
| Roadmap (`/roadmap`) | [roadmap-dark-1440.png](screenshots/roadmap-dark-1440.png) | [roadmap-light-1440.png](screenshots/roadmap-light-1440.png) | [roadmap-dark-390.png](screenshots/roadmap-dark-390.png) |
