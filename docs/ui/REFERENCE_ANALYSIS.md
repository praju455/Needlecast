# Reference Design Analysis: `quantum.rodyherrera.com` and Card Swap

This document records the visual design language extracted from inspecting [quantum.rodyherrera.com](https://quantum.rodyherrera.com/) in headless Chromium at `1440px`, `1024px`, and `390px` viewport widths, along with the behavioral reference for the Card Swap pattern from [Superdesign](https://superdesign.dev/library?selected=card-swap&category=ui-components). It serves strictly as a visual and structural language reference; no text, logos, icons, screenshots, or source code from either site are copied into Needlecast.

## 1. Visual Inspection Summary (`quantum.rodyherrera.com`)

The reference site pairs a **dark atmospheric hero and closing band** with a **high-contrast Swiss-technical architectural grid** for product evidence and feature breakdown.

### Theme, Surfaces, and Depth

| Surface / Role | Observed Value (Hex / CSS) | Visual Effect |
| --- | --- | --- |
| Hero / CTA Backdrop | `#05060a` base rising through `#0022aa`–`#1745f0` cobalt into `#ffffff` horizon | Ordered-dither / stippled gradient creates atmospheric depth and a tactile horizon transition |
| Terminal / Code Strip | `#0b0c0e` (`--terminal`) | Deep matte dark inset block for command snippets and log previews |
| Primary Light Surface | `#ffffff` (`--surface`, `--background`) | Crisp elevated container cells inside the architectural grid |
| Secondary Surface | `#f7f7f9` / `#f3f3f5` (`--canvas`, `--surface-secondary`) | Subtle tonal separation for alternating headers and UI mockup bars |
| Hairline Borders | `#dcdce2` (`--border`), `#e8e8ec` (`--separator`) | `1px` crisp structural grid lines dividing sections and cells |
| Subtle Depth / Highlight | `rgba(255, 255, 255, 0.14)` top edge on dark CTA; `0 0 0 1px #0f0f1e0f, 0 16px 40px #14142d24` on floating overlays | Minimal elevation; relies on border contrast and light/dark band juxtaposition instead of heavy drop shadows |
| Glass / Blur | None on static cards; clean crisp surfaces | Keeps dense technical text sharp without frosted-glass haze |

### Color Palette and Semantic Roles

| Token Role | Reference Hex | Usage in Reference |
| --- | --- | --- |
| Obsidian Dark | `#05060a` | Primary CTA fill, top hero anchor, closing CTA gradient base |
| Terminal Black | `#0b0c0e` | Inline command bar and log stream preview |
| Pure White | `#ffffff` | Card fills, secondary CTA fill, hero headline text |
| Primary Ink | `#1b1c20` | Card titles (`h3`), footer brand, UI mockup row labels |
| Muted Ink | `#5a5b65` | Feature descriptions, nav links on light surfaces |
| Subtle Ink | `#8c8d97` | Timestamps, secondary metadata, muted placeholders |
| Hairline Border | `#dcdce2` / `#e8e8ec` | Section dividers, cell seams, structural frame lines |
| Semantic Status | `#2e9a68` (success), `#c78a10` (warning), `#d64545` (danger) | Status indicators inside product list mockups |

### Typography

- **Display & Technical Mono**: `"Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
  - Hero `h1`: `76px` desktop (`28px` at `390px`), `font-weight: 500`, uppercase, `line-height: 80.56px` (`1.06`), `letter-spacing: 0.76px` (`0.01em`).
  - Card Eyebrows / Section `h3`: `11px`, `font-weight: 400`, uppercase, `line-height: 15.95px` (`1.45`), `letter-spacing: 1.76px` (`0.16em`).
  - Inline code: `12px`, `line-height: 16px`, normal tracking.
- **UI & Body Sans**: `Inter, ui-sans-serif, system-ui, -apple-system, sans-serif`
  - Body & card copy: `13px`, `font-weight: 400`, `line-height: 20.8px` (`1.6`).
  - Buttons: `14px`, `font-weight: 500`, `line-height: 20px`.

### Layout, Grid, and Radii

- **Header**: `60px` tall transparent bar overlaid at the top of the hero canvas, containing the brand mark on the left and 4 horizontal nav links.
- **Hero (`900px` at `1440px`)**: Centered stack inside a framed outer vertical rail (`max-width` ~`1120px` with `1px` side border guides and `+` crosshair registration ticks at corners).
- **Radii**: Predominantly `0px` (sharp architectural corners) on hero buttons, command bar, feature grid cells, and UI frame; subtle `.375rem` variable defined for nested interactive fields.
- **Feature Grids**:
  - 4-column equal strip separated by `1px` vertical borders (`padding: 24px 24px 28px`).
  - 3-column 2-row bento grid (`372px` wide cells on `1440px`) pairing concise 2-line prose with embedded live-feeling mini-widgets (terminal log snippet, bar sparkline with start/end timestamps, bordered address rows).
- **Footer (`65px` tall)**: `1px` top separator `#e8e8ec`, brand + MIT license left, utility links right.

### Components & Motion

- **Signature CTA Buttons**: `40px` tall, `0px` radius, `0 20px` horizontal padding, adorned with `3px × 3px` square corner registration ticks on all four corners.
- **Transitions**: Fast `0.15s cubic-bezier(0.4, 0, 0.2, 1)` hover transitions on buttons and links; `--ease-emphasized: cubic-bezier(0.22, 1, 0.36, 1)` (`0.24s`) for layout/page transitions.
- **Background Motion**: Subtle animated/dithered particle texture in the dark hero/CTA band without distracting from foreground legibility.

### Responsive Behavior (`1440px` / `1024px` / `390px`)

- **`1440px`**: Full 4-column top capability strip, 3-column operational grid, full dashboard showcase frame (`~1120px` container), `76px` display `h1`.
- **`1024px`**: Outer architectural rails tighten to viewport edges with `24px` side padding; hero scales proportionally while preserving two-button row and horizontal nav.
- **`390px`**: Zero horizontal overflow (`scrollWidth === 390`); `h1` scales down to `28px`; top nav links collapse so only brand + compact control remain; multi-column grids collapse cleanly into a single stacked column separated by horizontal hairlines; footer wraps cleanly onto two rows.

## 2. What Makes It Feel Good

1. **Architectural Registration & Precision**: `1px` structural grid seams and tiny `+` / corner square registration ticks give every section the feel of a calibrated scientific instrument rather than generic rounded cards.
2. **Dark-to-Light Contrast Anchor**: Anchoring the top hero and bottom CTA in deep obsidian with an atmospheric dithered horizon creates unmistakable visual gravity, while crisp grid surfaces keep dense technical tables readable.
3. **Mono + Sans Typographic Pairing**: Uppercase tracked monospace eyebrows (`11px`) paired with clean sans body text establish immediate hierarchy without noisy colors or oversized icons.
4. **Embedded Micro-Telemetry**: Placing small, genuine visual artifacts (status rows, sparklines, command strips) directly inside grid cells makes system behavior scannable before opening the full app.
5. **Restrained Accent Discipline**: Neutral surfaces do 95% of the visual work so the atmospheric gradient and semantic status indicators stay crisp and purposeful.

## 3. Translation to Needlecast

| Reference Pattern | Needlecast Translation (Original Implementation) |
| --- | --- |
| Obsidian dark hero (`#05060a`) + cobalt atmospheric dither | Deep obsidian-slate (`#06090c`) backdrop with an original Needlecast **emerald-teal** ordered-dither horizon canvas, honoring Needlecast's existing teal-green identity (`#2dd4bf` dark / `#066c58` light) |
| Centered text-only hero | Split 2-column hero on desktop: left column with Needlecast's mono headline, simulator-first subhead, corner-ticked primary/secondary CTAs, and trust chips; right column with the 3D **CardSwap** stack of illustrative payment cards |
| `Geist Mono` + `Inter` pairing | Self-hosted `Geist` (sans) and `Geist Mono` via the `geist` npm package (`next/font/local` under the hood, zero external font requests), with `tabular-nums` enforced on all metrics and tables |
| `1px` architectural grid + `+` crosshairs | Reusable structural grid frames with `+` corner crosshairs and `3px` corner-ticked signature buttons across the landing page and unified dashboard shell |
| UI showcase frame + 4-col / 3-col bento grid | Live API-backed **Measured Results** summary strip, **4-stage How It Works** architectural strip tied to the card scenarios, **Interactive Live Scorer**, **Quantum Diagnostics Preview**, and **Layered Architecture** diagram |
| Light-only middle / dark hero | Full **dark-first** default theme plus a polished **light** architectural theme, unified across both `(marketing)` and `(app)` route groups via Tailwind v4 `@theme` CSS tokens and a shared ECharts theme |

## 4. Card Swap Behavioral Reference (`superdesign.dev`)

From the Superdesign Library entry (*"Card Swap: an elegant card-swapping animation component with depth perception and perspective. Features automated cycling of cards with a premium floating feel."*):

- **3D Perspective Stack**: `N` cards positioned inside a `perspective` container, where each slot `i` has progressive `x` offset, negative `y` (upward-right fanning), `z` depth translation, and slight skew so rear cards peek cleanly behind the active front card.
- **Automated Cycle**: Every `delay` milliseconds, the front card drops downward and fades away while rear cards advance one slot forward with a subtle stagger, and the dropped card smoothly resets to the back slot.
- **Controls & Accessibility**: Supports `pauseOnHover`, visible **Pause/Play** toggle, click/keyboard (`Enter`/`Space`) promotion of any card to the front, `IntersectionObserver` + document visibility pause, and a static fanned stack when `prefers-reduced-motion: reduce` is active.
