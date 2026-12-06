# M08 · Serving

**Status** · Complete

## Objective

Serve validated versioned runs.

## Why it matters

A dashboard observation needs a single traceable model bundle and a stable bound on response time.

## Prerequisites and dependencies

[M07](M07-cascade-and-cost.md)

## Detailed task checklist

1. **M** · `backend/app/services/model_bundles.py` · Validate and load checksummed bundles. Activate the bundle in the PostgreSQL catalog with one transaction.
2. **M** · `backend/app/services/live_scoring.py` · Score with a bounded QSVM wait, classical fallback, and score evidence.
3. **M** · `backend/app/services/job_service.py` · Authorize preset jobs and persist idempotency keys outside request training paths.

![Stable HTTP contract with alternate placeholder and artifact-backed services](../diagrams/img/R04-stub-to-real.svg)

Add the live adapter behind the same response contract and switch the active bundle only after validation.

## Deliverables

- Artifact-backed scorer, database migrations and job adapter.
- Versioned OpenAPI and rollback evidence.

## Acceptance criteria

- Invalid candidate bundles leave prior versions active.
- Each request resolves one bundle ID.
- Timeouts return a typed classical fallback with a reason.

## Test plan

Inject missing assets and deadlines, test authorization and idempotency, and run generated-client contract tests.

## Risks and mitigations

A partial release can mix incompatible transforms and models. Validate everything before switching the active bundle.

## Exit checklist

- [x] Verify active and retained run lookups and reject unpublished IDs.
- [x] Rehearse rollback after a rejected bundle with a corrupted asset.
- [x] Measure service deadlines with the real ULB bundle. [Local checks](../serving-and-deployment.md#m08-verification)

## Related docs

- [Design reference](../serving-and-deployment.md)
- [Quality gates](quality-gates.md)
- [Dependency map](dependency-map.md)
