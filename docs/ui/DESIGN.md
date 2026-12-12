# Needlecast UI Design System

This document describes the unified design tokens, theme architecture, typography, components, and visual verification for Needlecast's landing page (`/`) and internal research workspace (`/overview`, `/data`, `/reduction`, `/scoring`, `/comparison`, `/diagnostics`, `/roadmap`).

## 1. Design Language & Theme Choices

Guided by the [reference analysis](REFERENCE_ANALYSIS.md), Needlecast adopts the exact color and typographic profile of `quantum.rodyherrera.com`: **light-default** (`data-theme="light"`) architectural grids (`#ffffff` / `#f7f7f9` / `#f3f3f5`, `1px` `#e8e8ec` / `#dcdce2` dividers, `#1b1c20` ink, `0px` radii) paired with dark obsidian-to-cobalt dithered hero and closing CTA bands (`.nc-dither-band`: `#05060a` rising through `#0d2b9c` / `#2e5ef7` to `#78a3ff`), plus a complete **dark** theme (`data-theme="dark"`: `#05060a` / `#0b0c0e` / `#6b8eff`).

A pre-hydration inline script in `frontend/src/app/layout.tsx` reads `localStorage["needlecast-theme"]` before React mounts, preventing any theme flash on load.

## 2. Design Tokens (`src/app/globals.css`)

All surface, text, border, accent, status, model-family, shadow, radius, and motion tokens are exposed as CSS custom properties (`--nc-*`) mapped into Tailwind CSS v4 `@theme inline`.

| Role | Light Mode (`data-theme="light"`, default) | Dark Mode (`data-theme="dark"`) | Usage |
| --- | --- | --- | --- |
| `--nc-canvas` | `#f3f3f5` | `#05060a` | Root page backdrop |
| `--nc-surface` | `#ffffff` | `#0b0c0e` | Primary grid cells and cards |
| `--nc-elevated` | `#f7f7f9` | `#12141a` | Inset panels, table headers, controls |
| `--nc-terminal` | `#0b0c0e` | `#05060a` | Command snippets and card route strips |
| `--nc-ink` | `#1b1c20` | `#ffffff` | Primary headings and body copy |
| `--nc-muted` | `#5a5b65` | `#a4a7b5` | Secondary descriptions |
| `--nc-subtle` | `#585963` | `#8e91a1` | Monospace metadata & captions (WCAG AA ≥ 4.5:1) |
| `--nc-rule` | `#e8e8ec` | `#1e2029` | Structural `1px` grid borders |
| `--nc-rule-strong` | `#dcdce2` | `#2d303d` | Outer frames and input borders |
| `--nc-accent` | `#1745f0` | `#6b8eff` | Cobalt accent highlights and active links |
| `--nc-stub-bg` / `--nc-stub-ink` | `#fef4db` / `#6b4704` | `#261d09` / `#fcd34d` | Persistent `Placeholder data` notice |
| `--nc-live-bg` / `--nc-live-ink` | `#edf1fe` / `#1034c4` | `rgba(107,142,255,0.14)` / `#9bb4ff` | Published run evidence notice |

### Model Family Markers (Color + Shape)

To ensure model families are never communicated by color alone:

- **Classical**: `●` circle (`--nc-model-classical`: `#1745f0` light / `#6b8eff` dark)
- **Quantum**: `◆` diamond (`--nc-model-quantum`: `#1f7a50` light / `#4cc38a` dark)
- **Hybrid NN**: `▲` triangle (`--nc-model-hqnn`: `#6d28d9` light / `#a78bfa` dark)
- **Cascade**: `■` square (`--nc-model-cascade`: `#8f6106` light / `#eab308` dark)

## 3. Typography

- **Hero Display Serif**: Self-hosted **Geist Serif** (`geist/font/serif`, SIL OFL, loaded locally via `next/font/local`) on the landing hero `h1` (`font-normal`, sentence-case, `1.0` line-height, `-0.025em` tracking) so the hero statement stands cleanly apart from the `Geist Mono` eyebrows and `Inter` UI copy.
- **UI & Body Sans**: Self-hosted **Inter** (`@fontsource/inter@5.3.0`, OFL-1.1, weights `400`, `500`, `600`, `700`), `13px`–`14px` body copy (`1.55`–`1.6` line-height) and `14px` medium-weight buttons (`20px` line-height).
- **Technical Mono**: Self-hosted **Geist Mono** (`geist@1.9.2`, SIL OFL, loaded locally via `next/font/local`). Section/dashboard headings use `Geist Mono` (`500` weight); card titles and `.nc-eyebrow` kickers use `11px` uppercase `Geist Mono` (`400` weight, `0.16em` tracking).
- **Tabular Numerals**: `font-variant-numeric: tabular-nums` is enforced on all metrics, KPIs, tables, and score readouts.

## 4. Core Components & Motion

- **UI Primitives (`src/components/ui/`)**: `Button` / `ButtonLink` (sharp `0px` corners with `4px` corner registration ticks), `Badge`, `ModelBadge` (pairing geometric shapes with color), `Card`, `Tabs`, `Table` / `TableScroll`, `Skeleton`, `Input` / `Select` / `Switch`, `Sheet` / `Tooltip`, and monochrome inline SVG icons.
- **Brand Mark (`src/components/brand/mark.tsx`)**: Original SVG needle-and-reticle motif representing classical screening plus selective uncertainty-band routing.
- **Transaction Card (`src/components/brand/transaction-card.tsx`)**: Synthetic `3.37:2.125` payment card face (`SYNTHETIC CARDHOLDER`, chip SVG, contactless icon, ₹ amount, Needlecast mark, `"Illustrative transaction, not measured"` disclosure) paired with a route strip using `classical_only`, `quantum_rescored`, and `classical_fallback`.
- **Card Swap (`src/components/brand/card-swap.tsx`)**: 3D perspective card stack animating `transform` and `opacity` only, with hover pause, `IntersectionObserver` + `visibilitychange` pausing, visible `Pause` / `Play` control, keyboard card promotion (`Enter`/`Space`), responsive mobile stacking, and a static fanned stack under `prefers-reduced-motion: reduce`.
- **Dashboard Primitives (`src/components/dashboard/primitives.tsx`)**: Swiss-technical `1px` architectural grid components used across all internal routes (`KpiStrip`, interactive `PipelineFlow` blueprint, proportional `SplitTimeline`, `ConfusionGrid` for TN/FP/FN/TP counts, and hairline `MeterBar`s for TreeSHAP drivers and nearest QSVM support similarity), paired with a grouped collapsible sidebar (`Pipeline`, `Evaluation`, `Project`) and a split two-column scoring workbench (`ScoringPage` + `BatchReview`).
- **Charts (`src/lib/chart-theme.ts`, `src/components/charts/charts.tsx`)**: Shared ECharts theme reactive to dark/light mode changes, keeping accessible `<details>` data tables and the `UnavailableChart` fallback when ECharts is absent. Below-the-fold landing charts defer ECharts loading until scrolled into view.

## 5. Visual Verification Screenshots

All routes (`/`, `/overview`, `/data`, `/reduction`, `/scoring`, `/comparison`, `/diagnostics`, `/roadmap`) are verified in headless Chromium at `1440px`, `1024px`, and `390px` in both `light` and `dark` themes (`48` captures total).

| Surface | Light (`1440px`) | Dark (`1440px`) | Mobile (`390px`) |
| --- | --- | --- | --- |
| Landing (`/`) | [landing-light-1440.png](screenshots/landing-light-1440.png) | [landing-dark-1440.png](screenshots/landing-dark-1440.png) | [landing-light-390.png](screenshots/landing-light-390.png) |
| Overview (`/overview`) | [overview-light-1440.png](screenshots/overview-light-1440.png) | [overview-dark-1440.png](screenshots/overview-dark-1440.png) | [overview-light-390.png](screenshots/overview-light-390.png) |
| Scoring (`/scoring`) | [scoring-light-1440.png](screenshots/scoring-light-1440.png) | [scoring-dark-1440.png](screenshots/scoring-dark-1440.png) | [scoring-light-390.png](screenshots/scoring-light-390.png) |
| Comparison (`/comparison`) | [comparison-light-1440.png](screenshots/comparison-light-1440.png) | [comparison-dark-1440.png](screenshots/comparison-dark-1440.png) | [comparison-light-390.png](screenshots/comparison-light-390.png) |
| Datasets (`/data`) | [data-light-1440.png](screenshots/data-light-1440.png) | [data-dark-1440.png](screenshots/data-dark-1440.png) | [data-light-390.png](screenshots/data-light-390.png) |
| Reduction (`/reduction`) | [reduction-light-1440.png](screenshots/reduction-light-1440.png) | [reduction-dark-1440.png](screenshots/reduction-dark-1440.png) | [reduction-light-390.png](screenshots/reduction-light-390.png) |
| Diagnostics (`/diagnostics`) | [diagnostics-light-1440.png](screenshots/diagnostics-light-1440.png) | [diagnostics-dark-1440.png](screenshots/diagnostics-dark-1440.png) | [diagnostics-light-390.png](screenshots/diagnostics-light-390.png) |
| Roadmap (`/roadmap`) | [roadmap-light-1440.png](screenshots/roadmap-light-1440.png) | [roadmap-dark-1440.png](screenshots/roadmap-dark-1440.png) | [roadmap-light-390.png](screenshots/roadmap-light-390.png) |
