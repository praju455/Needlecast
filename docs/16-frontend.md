# Frontend architecture and design system

The Next.js App Router (`frontend/`) serves both the public landing page and the internal research workspace from one unified token system and component library.

## Route structure

Routes are organized into two Next.js route groups so the landing page and dashboard share root font and theme initialization (`src/app/layout.tsx`) without mixing navigation shells:

| Route | Route Group | API or source |
| --- | --- | --- |
| `/` | `(marketing)` | Static ULB facts, synthetic `CardSwap` scenarios, and live `/api/runs/active` + `/api/runs/active/evidence` when reachable |
| `/overview` | `(app)` | `GET /api/datasets` + `GET /api/models/comparison`, or `GET /api/runs/{id}/evidence` in live mode |
| `/data` | `(app)` | `GET /api/datasets` or published split provenance |
| `/reduction` | `(app)` | `GET /api/pipeline/reduction` or fitted PCA metadata |
| `/scoring` | `(app)` | `POST /api/score` (single transaction & CSV batch review) |
| `/comparison` | `(app)` | `GET /api/models/comparison` and `GET /api/models/ablations`, or published benchmark policies |
| `/diagnostics` | `(app)` | Circuit, kernel, HQNN, and noise diagnostic reads |
| `/roadmap` | `(app)` | Typed roadmap summary matching M00 through M11 |

Browser calls use the same-origin Next.js rewrite via `BACKEND_URL` (`/api/*`). SWR handles read caching, deduplication, and loading state. Scoring uses an explicit non-cached `POST` with a typed client (`src/lib/types/api.d.ts`), a 6-second timeout, and safe error messages carrying the server `request_id`.

## Design system and theming

- **Tokens and themes**: `src/app/globals.css` defines CSS custom properties (`--nc-*`) mapped into Tailwind CSS v4 `@theme inline` for both **light** (default, `#ffffff`/`#f7f7f9`/`#1b1c20` with obsidian-cobalt dithered hero/CTA bands and `#1745f0` accent) and **dark** (`#05060a`/`#0b0c0e`/`#6b8eff`) themes. An inline pre-hydration script in `src/app/layout.tsx` sets `data-theme` before first paint to prevent theme flashes.
- **Typography**: Self-hosted **Geist Serif** (`geist/font/serif`) for the landing hero display headline, **Inter** (`@fontsource/inter@5.3.0`) for `13px`–`14px` body copy and buttons, and **Geist Mono** (`geist@1.9.2`) for section/workspace headings, `11px` tracked eyebrows (`0.16em`), SHA-256 hashes, and `tabular-nums` on all numeric metrics and tables.
- **UI primitives (`src/components/ui/` & `src/components/dashboard/`)**: Token-themed `Button`, `Badge`, `ModelBadge` (pairing geometric shapes with color), `Card`, `Tabs`, `Table` / `TableScroll`, `Skeleton`, `Sheet`, `Tooltip`, form controls, plus `KpiStrip`, `PipelineFlow`, `SplitTimeline`, `ConfusionGrid`, and `MeterBar` powering the grouped workspace shell and split scoring workbench.
- **Brand components (`src/components/brand/`)**: Original Needlecast SVG mark (`mark.tsx`), synthetic payment-card trace view (`transaction-card.tsx`), and 3D perspective `CardSwap` hero stack (`card-swap.tsx`) with `Pause/Play`, keyboard promotion, and `prefers-reduced-motion` static stack fallback.
- **Charts**: ECharts renders through a client-only wrapper (`src/components/charts/charts.tsx`) themed dynamically from `src/lib/chart-theme.ts`. Each chart includes an accessible data table and retains the `UnavailableChart` fallback when chart packages are absent.
- **Placeholder data notice**: Sample demo mode displays a persistent **Placeholder data** banner across all dashboard views.

See [the UI design guide](ui/DESIGN.md), [reference analysis](ui/REFERENCE_ANALYSIS.md), [developer guide](21-developer-guide.md), and [placeholder data policy](stub-data-policy.md).
