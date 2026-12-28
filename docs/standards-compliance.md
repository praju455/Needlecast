# Standards and compliance alignment

Needlecast is **not certified** against any standard and has not had a formal assessment. This page records how the project lines up with four standards used as references. The checklists are self-assessed, written in our own words, and are not a clause-by-clause or control-by-control review. Last reviewed 2026-12-28.

The same information appears on the dashboard at `/compliance`. Its source is [compliance.json](../frontend/src/content/compliance.json), which lists the evidence files for every control. A frontend test fails if a listed file does not exist. The test cannot show that a file is sufficient evidence.

## Standards considered

| Standard | Why it was chosen |
| --- | --- |
| ISO/IEC 23053:2022, framework for AI systems using machine learning | Describes the pipeline from data to serving in common terms |
| ISO/IEC 23894:2023, guidance on AI risk management | Structures the risk register |
| ISO/IEC 42001:2023, AI management system | Checks human oversight, traceability and accountability |
| ISO/IEC 27001:2022, information security management | Checks access control, data handling, logging and error handling |

Every standard is rated **partially implemented**.

## Implemented

| Control | Evidence | Limitation |
| --- | --- | --- |
| Documented ML pipeline with chronological splits | [Model training](model-training.md) | Research pipeline, not a governed lifecycle |
| Held-out evaluation against XGBoost | [ULB results](ulb-benchmark.md) | One small test window with 75 frauds |
| Model version management | Checksummed bundles, activation and rollback records | Requires a database |
| Classical fallback when QSVM fails | Live scoring service and its tests | QSVM is simulated |
| Input validation | Request schema and live feature checks | Valid but wrong values pass |
| Safe error handling | Error codes and request IDs | |

## Partially implemented

| Control | What is missing |
| --- | --- |
| Risk register | Risk owners, review schedule, recorded acceptance |
| Drift monitoring | Server-side collection, alerts, outcome feedback |
| Analyst review | Verified identity needs Clerk configured. Otherwise it is a browser ID |
| Audit logging | Tamper evidence, retention period, guaranteed delivery |
| Traceability | Training and evaluation dates in model bundles |
| Authentication | Scoring and assistant endpoints are public. Scoring has no rate limit |
| Role-based access | Roles exist only on the audit trail |
| Transaction data handling | Retention policy, application-level encryption, provider review |

## Not implemented

- AI policy, assigned responsibilities, internal audit and management review.
- AI system impact assessment, including unequal error rates.
- Information security management system: scope, statement of applicability, incident response and supplier review.

## The audit trail

When `DATABASE_URL` is set, each scoring request adds a row to `prediction_records` after the response is sent. Rows hold scores, decision, route, routing reason and model IDs. They hold no feature values or amounts. A storage failure is logged and does not affect the score.

Analyst actions are stored in `case_reviews`. Approve records a genuine transaction, Reject records confirmed fraud and Escalate asks for verification. When the request ID matches a logged prediction, the server copies the AI result from its own record. Otherwise the row is marked as reported by the browser. The API has no way to edit or delete either table.

### Set it up

```bash
export PYTHONPATH=.:ml/src
export DATABASE_URL=postgresql+psycopg://user:password@host/database
export AUDIT_ANALYST_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
export AUDIT_VIEWER_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
python -m alembic -c backend/alembic.ini upgrade head
python -m uvicorn backend.app.main:app --no-access-log
```

### Sign in with Clerk

With Clerk, each review records a verified user ID and the shared tokens stop working. Using Clerk does not make Needlecast meet any standard here. Clerk is also an outside provider that receives account details, so include it in any supplier review.

1. Create an application in the Clerk dashboard.
2. Under **Sessions**, customize the session token and add the claim `{"role": "{{user.public_metadata.role}}"}`.
3. For each user, set public metadata to `{"role": "analyst"}` or `{"role": "viewer"}`. Accounts without a role are refused.
4. On the API, set `CLERK_ISSUER` to the Frontend API URL and `CLERK_AUTHORIZED_PARTIES` to the dashboard origin, such as `["http://127.0.0.1:3417"]`.
5. In `frontend/.env.local`, set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, then rebuild the dashboard. No Clerk secret key is needed.

Sign-in protects the audit trail only. Scoring and assistant endpoints stay public.

### Use shared tokens without Clerk

Open `/compliance`, choose **Human oversight** and enter a token. The browser keeps it for that tab only. Serve the dashboard over HTTPS outside a local machine.

| Method and path | Access | Result |
| --- | --- | --- |
| `GET /api/compliance/status` | Public | Which audit features are configured, the live model and activation history |
| `GET /api/audit/predictions` | Viewer or analyst | Recent predictions, filtered by decision or route |
| `GET /api/audit/reviews` | Viewer or analyst | Recent reviews, filtered by action |
| `POST /api/audit/reviews` | Analyst | Adds one review |

Without a database and a token, the audit endpoints return HTTP 503 and the dashboard says the trail is not configured.

## Limitations

- Anyone can call the public scoring endpoint, so anyone can add prediction rows. There is no cleanup or size limit.
- The case queue still lives in the browser. Server reviews are not merged back into it on another device.
- A review that fails to reach the server is not retried. The page says so.
- The compliance page shows the latest 50 predictions and reviews.
- HQNN remains an offline experiment. Nothing here applies to it at scoring time.

## Roadmap

1. Configure Clerk on every deployment and remove the shared-token option.
2. Authentication and rate limits on scoring and assistant endpoints.
3. Retention periods and tamper evidence for the audit tables.
4. Server-side drift and outcome monitoring with alerts.
5. Record training and evaluation dates in each model bundle.
6. Name risk owners, write an AI policy and carry out an impact assessment.
7. Only then, consider a gap analysis by a qualified assessor.

## Related docs

- [Serving and deployment](serving-and-deployment.md)
- [System design](system-design.md)
