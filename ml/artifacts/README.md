# Artifact contracts and fixtures

Run `make schemas` after changing the typed artifact contract. Run `make sample-artifacts` to generate the deterministic fixtures and `make validate-artifacts` to check them.

The JSON in `sample/` is placeholder data. Fields such as scores, times, metrics, and cost figures illustrate payloads. The circuit SVGs are also illustrative. See the [placeholder data policy](../../docs/stub-data-policy.md).

The [matched classical baseline report schema](schemas/matched-baselines.json) describes the offline ULB experiment artifact emitted by `run-baselines --matched`. See the [M02 runner](../../docs/roadmap/M02-classical-baselines.md#matched-classical-comparison).

The [fitted-features schema](schemas/fitted-features.json) describes the serialized reducer states, qubit mapping, and clipping diagnostics emitted by `run-reduction`. See the [M03 runner](../../docs/roadmap/M03-feature-reduction.md#matched-ulb-results).

The [quantum diagnostics schema](schemas/quantum-diagnostics.json) describes the offline kernel sweep, class-sorted heatmaps, and raw and transpiled circuit SVG references emitted by `run-diagnostics`. See the [M05 runner](../../docs/roadmap/M05-quantum-diagnostics.md#ulb-diagnostics-results).
