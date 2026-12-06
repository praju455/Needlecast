# M06 · Hybrid quantum neural network

**Status** · Complete

## Objective

Run a matched HQNN comparison.

## Why it matters

The optional trainable circuit provides an offline comparison with a classical MLP at the same data budget.

## Prerequisites and dependencies

[M02](M02-classical-baselines.md), [M03](M03-feature-reduction.md)

## Detailed task checklist

1. `ml/src/needlecast_ml/quantum/hqnn.py` implements the two matched architectures and both weighted losses.
2. `ml/src/needlecast_ml/quantum/hqnn_experiment.py` runs the paired ULB folds and logs initialization, stopping rules, runtime, and gradient variance.
3. `ml/artifacts/schemas/hqnn-training.json` describes the offline report with model and split provenance.

## Deliverables

- The run writes `artifacts/m06-ulb-hqnn-v1/report.json` and 20 checked model checkpoints when reproduced locally.
- The training guide records the procedure, aggregate and per-seed results, confusion matrices, and gradient diagnostics. [M06 in the training guide](../model-training.md#m06--compare-the-hqnn-and-classical-neural-network)

## Acceptance criteria

- Models share eligible data and split IDs.
- Gradient variance is present for each trainable layer and seed.
- Results identify simulator and width.

## Test plan

The CPU unit tests verify the matched 57-parameter budget, identical shared initialization within each pair, and finite nonzero gradient norms in both quantum layers under both losses. The ULB CLI checks that every saved checkpoint reproduces its original scores on 32 validation rows.

## Risks and mitigations

Small gradients or simulation cost can make runs inconclusive. Set a width and circuit-depth budget before training.

## Exit checklist

- [x] Verify gradients and seeds.
- [x] Validate matched settings.
- [x] Record all 20 scheduled outcomes in the training guide.

## Related docs

- [Design reference](../data-and-models.md)
- [Quality gates](quality-gates.md)
- [Dependency map](dependency-map.md)
