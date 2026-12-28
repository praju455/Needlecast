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
| `/compliance` | `(app)` | `content/compliance.json`, `GET /api/compliance/status` and the token-protected audit endpoints |

Browser calls use the same-origin Next.js rewrite via `BACKEND_URL` (`/api/*`). SWR handles read caching, deduplication, and loading state. Scoring uses an explicit non-cached `POST` with a typed client (`src/lib/types/api.d.ts`), a 6-second timeout, and safe error messages carrying the server `request_id`.

## Design system and theming

- **Tokens and themes**: `src/app/globals.css` defines CSS custom properties (`--nc-*`) mapped into Tailwind CSS v4 `@theme inline` for both **light** (default, `#ffffff`/`#f7f7f9`/`#1b1c20` with obsidian-cobalt dithered hero/CTA bands and `#1745f0` accent) and **dark** (`#05060a`/`#0b0c0e`/`#6b8eff`) themes. An inline pre-hydration script in `src/app/layout.tsx` sets `data-theme` before first paint to prevent theme flashes.
- **Typography**: Self-hosted **Geist Serif** (`geist/font/serif`) for the landing hero display headline, **Inter** (`@fontsource/inter@5.3.0`) for `13px`–`14px` body copy and buttons, and **Geist Mono** (`geist@1.9.2`) for section/workspace headings, `11px` tracked eyebrows (`0.16em`), SHA-256 hashes, and `tabular-nums` on all numeric metrics and tables.
- **UI primitives (`src/components/ui/` & `src/components/dashboard/`)**: Token-themed `Button`, `Badge`, `ModelBadge` (pairing geometric shapes with color), `Card`, `Tabs`, `Table` / `TableScroll`, `Skeleton`, `Sheet`, `Tooltip`, form controls, plus `KpiStrip`, `PipelineFlow`, `SplitTimeline`, `ConfusionGrid`, and `MeterBar` powering the grouped workspace shell and split scoring workbench.
- **Brand components (`src/components/brand/`)**: Original Needlecast SVG mark (`mark.tsx`), synthetic payment-card trace view (`transaction-card.tsx`), and 3D perspective `CardSwap` hero stack (`card-swap.tsx`) with `Pause/Play`, keyboard promotion, and `prefers-reduced-motion` static stack fallback.
- **Charts**: ECharts renders through a client-only wrapper (`src/components/charts/charts.tsx`) themed dynamically from `src/lib/chart-theme.ts`. Each chart includes an accessible data table and retains the `UnavailableChart` fallback when chart packages are absent.
- **Placeholder data notice**: Sample demo mode displays a persistent **Placeholder data** banner across all dashboard views.

See [the UI design guide](ui/DESIGN.md), [reference analysis](ui/REFERENCE_ANALYSIS.md), [developer guide](21-developer-guide.md), and [placeholder data policy](stub-data-policy.md).

## Analyst desk

These pages show how an analyst would work with the model's review recommendations. They extend the research dashboard and do not make payment decisions.

| Page | What it does |
| --- | --- |
| Live stream | Sends 50 synthetic transactions through the active model one at a time. If the API is offline, it replays scores recorded from the seed-42 hybrid. |
| Case queue | Opens a case for each flagged transaction from the stream, batch, or single scoring form. An analyst records a decision and notes and downloads a PDF report. |
| Review budget | Shows frauds caught, false alerts, and illustrative cost at each review budget using the saved test scores. |
| Monitoring | Summarizes alerts, QSVM use, fallbacks, failures, response times, and data drift for activity in the current browser. |

**What-if** on the Scoring page changes a transaction's inputs and re-scores it. These tests do not open cases or count toward monitoring.

Cases and activity stay in browser storage. Cases keep the amount, scores, and decision evidence and leave out V1 through V28. The browser holds up to 500 cases and 1,000 activity events. A deployment would need server storage, sign-in, and access control before several analysts could share a queue.

### Data drift

Monitoring compares the 29 inputs and the calibrated XGBoost score with the ULB validation window. It uses the population stability index (PSI) on validation deciles, the same method as the [offline robustness test](roadmap/M10-robustness-and-scale.md#ulb-drift-and-outages).

- A warning needs a PSI of at least 0.20. Below about 150 transactions the limit is higher, at 30.7 divided by the number of transactions, because small samples vary by chance. The check starts at 30 different transactions.
- In 400 random samples of 50 ULB test transactions, the plain 0.20 limit warned every time and the adjusted limit warned 1% of the time. The adjusted limit found the V14 shift in every sample.
- Activity stores the decile of each input, not its value. Transactions scored by another XGBoost model are left out.
- The page also shows four saved ULB examples. Recall fell to 58.3% in the last third of the test without a drift warning, so drift checks do not replace checking confirmed fraud outcomes.

The reference file holds only decile edges and counts. Recreate it after changing the model:

```bash
PYTHONPATH=.:ml/src python scripts/export_drift_reference.py datasets/creditcard.csv \
  artifacts/ulb-2013-kaggle-v3-splits.json artifacts/release-candidate-v0.1.0 \
  --output frontend/src/content/drift-reference-ulb.json
```

### Suggested verdicts and chat

Every scored transaction gets a suggested verdict that explains why it was flagged or cleared. A finished batch or stream also gets a summary and a chat about all of its transactions. The models decide first, the assistant explains, and the analyst makes the final decision. See [AI verdicts, chat, and notes](serving-and-deployment.md#ai-verdicts-chat-and-notes) to set it up.

If the API is offline, the recorded stream shows verdicts saved in `stream-verdicts.json`. To replace the rule-based ones with AI verdicts, start the API with a language model and run:

```bash
python scripts/record_demo_verdicts.py frontend/src/content/stream-recording.json \
  --output frontend/src/content/stream-verdicts.json
```

### Refresh the recorded data

Run these from the repository root. The first command needs the ULB CSV and saved bundles. The second needs a running API with an active hybrid bundle and a CSV of synthetic rows.

```bash
PYTHONPATH=.:ml/src python scripts/export_review_curves.py ulb datasets/creditcard.csv \
  artifacts/ulb-2013-kaggle-v3-splits.json artifacts \
  --output frontend/src/content/review-curves-ulb.json
python scripts/record_demo_stream.py synthetic.csv \
  --output frontend/src/content/stream-recording.json
```

### Add IEEE-CIS results

The dataset switch shows IEEE-CIS as **Training pending** until its held-out results are added. Save one CSV per seed, such as `seed-42.csv`, with the test rows in chronological order.

| Column | Value |
| --- | --- |
| `label` | 1 for fraud and 0 for legitimate |
| `amount` | Transaction amount |
| `xgboost` | XGBoost score |
| `hybrid` | Final score after routing and combining, for every test row |
| `xgboost_flag`, `hybrid_flag` | 1 if the threshold frozen on validation sends the row to review, otherwise 0 |

Keep these CSVs out of Git. Convert them to totals with the command below, choosing a maximum budget that suits the dataset, then rebuild the dashboard.

```bash
PYTHONPATH=.:ml/src python scripts/export_review_curves.py scores IEEE-CIS seed-42.csv seed-43.csv \
  --max-budget 6000 --step 25 --output frontend/src/content/review-curves-ieee.json
```

The import adds the benchmark table and simulator. Live IEEE-CIS scoring needs its own API input schema and model bundle.
