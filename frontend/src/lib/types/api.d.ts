// Generated from backend/openapi.json by scripts/export_types.py.
export interface components {
  schemas: {
    "Ablation": { "interval": string; "policy": string; "pr_auc_delta": number; "routed_share": number; };
    "Ablations": { "rows": Array<components["schemas"]["Ablation"]>; };
    "Accepted": { "accepted"?: true; };
    "Account": { "email": string; "id": string; "name": string; "role": "analyst" | "viewer" | null; };
    "Activation": { "action": string; "occurred_at": string; "previous_run_id": string | null; "report_sha256": string; "run_id": string; };
    "Artifact_Ablations_": { "created_at": string; "data": components["schemas"]["Ablations"]; "dataset_id": string; "disclaimer"?: string | null; "generated_by": string; "mode": "stub" | "live"; "run_id": string; "schema_version": "1"; "seed": number; "split_id": string; };
    "Artifact_Circuits_": { "created_at": string; "data": components["schemas"]["Circuits"]; "dataset_id": string; "disclaimer"?: string | null; "generated_by": string; "mode": "stub" | "live"; "run_id": string; "schema_version": "1"; "seed": number; "split_id": string; };
    "Artifact_Comparison_": { "created_at": string; "data": components["schemas"]["Comparison"]; "dataset_id": string; "disclaimer"?: string | null; "generated_by": string; "mode": "stub" | "live"; "run_id": string; "schema_version": "1"; "seed": number; "split_id": string; };
    "Artifact_Datasets_": { "created_at": string; "data": components["schemas"]["Datasets"]; "dataset_id": string; "disclaimer"?: string | null; "generated_by": string; "mode": "stub" | "live"; "run_id": string; "schema_version": "1"; "seed": number; "split_id": string; };
    "Artifact_HQNN_": { "created_at": string; "data": components["schemas"]["HQNN"]; "dataset_id": string; "disclaimer"?: string | null; "generated_by": string; "mode": "stub" | "live"; "run_id": string; "schema_version": "1"; "seed": number; "split_id": string; };
    "Artifact_Kernel_": { "created_at": string; "data": components["schemas"]["Kernel"]; "dataset_id": string; "disclaimer"?: string | null; "generated_by": string; "mode": "stub" | "live"; "run_id": string; "schema_version": "1"; "seed": number; "split_id": string; };
    "Artifact_Noise_": { "created_at": string; "data": components["schemas"]["Noise"]; "dataset_id": string; "disclaimer"?: string | null; "generated_by": string; "mode": "stub" | "live"; "run_id": string; "schema_version": "1"; "seed": number; "split_id": string; };
    "Artifact_Reduction_": { "created_at": string; "data": components["schemas"]["Reduction"]; "dataset_id": string; "disclaimer"?: string | null; "generated_by": string; "mode": "stub" | "live"; "run_id": string; "schema_version": "1"; "seed": number; "split_id": string; };
    "AssistantStatus": { "backup": string | null; "memory": boolean; "model": string | null; };
    "BenchmarkPolicy": { "metrics": components["schemas"]["OperatingMetrics"]; "precision_recall": components["schemas"]["PrecisionRecallCurve"]; "routing_budget": number; "selected": boolean; "test_cost_inr": number; "test_roc_recall_at_fpr_cap": number; "test_routed_share": number; };
    "ChatItem": { "amount"?: number | null; "notes"?: string; "ref": string; "result": components["schemas"]["ScoreResponse"]; "status"?: "open" | "verify" | "confirmed" | "genuine" | null; "transaction"?: Record<string, number> | null; };
    "ChatMessage": { "content": string; "role": "user" | "assistant"; };
    "ChatRequest": { "analyst_id"?: string | null; "focus"?: string | null; "items"?: Array<components["schemas"]["ChatItem"]>; "messages": Array<components["schemas"]["ChatMessage"]>; };
    "ChatResponse": { "model": string; "notes_used": Array<components["schemas"]["Note"]>; "reply": string; "tools_used": Array<string>; "unverified_numbers": Array<string>; };
    "Circuit": { "depth": number; "gates": number; "name": string; "svg_url": string; "transpiled_depth": number; "width": number; };
    "CircuitSummary": { "depth": number; "name": string; "transpiled_depth": number; "two_qubit_gates": number; "width": number; };
    "Circuits": { "circuits": Array<components["schemas"]["Circuit"]>; };
    "Comparison": { "costs": Array<components["schemas"]["Cost"]>; "metrics": Array<components["schemas"]["Metric"]>; "pr_curve": Array<components["schemas"]["CurvePoint"]>; "roc_curve": Array<components["schemas"]["CurvePoint"]>; "routing": Array<components["schemas"]["CurvePoint"]>; };
    "ComplianceStatus": { "accounts_configured": boolean; "activations": Array<components["schemas"]["Activation"]>; "analyst_access_configured": boolean; "audit_tables_ready": boolean; "clerk_configured": boolean; "database_configured": boolean; "live_model": components["schemas"]["LiveModel"] | null; "version": string; "viewer_access_configured": boolean; };
    "Cost": { "expected_cost_inr": number; "policy": string; };
    "Counts": { "fraud": number; "rows": number; "window": string; };
    "CurvePoint": { "high"?: number | null; "low"?: number | null; "x": number; "y": number; };
    "Dataset": { "id": string; "name": string; "source": string; "splits": Array<components["schemas"]["Counts"]>; };
    "Datasets": { "datasets": Array<components["schemas"]["Dataset"]>; };
    "Driver": { "cases": number; "feature": string; };
    "Error": { "code": string; "disclaimer"?: string | null; "message": string; "mode"?: "stub" | "live"; "request_id": string; };
    "Evidence": { "classical"?: Array<string>; "quantum"?: Array<string>; "shap"?: Array<components["schemas"]["FeatureContribution"]>; "support_similarities"?: Array<number>; };
    "Explanation": { "model"?: string | null; "overview": string; "rules_reason"?: "not_configured" | "unavailable" | "rate_limited" | "failed_checks" | null; "source": "ai" | "rules"; };
    "FeatureContribution": { "feature": string; "margin_contribution": number; };
    "HQNN": { "gradient_variance": Array<components["schemas"]["Trend"]>; "loss": Array<components["schemas"]["Trend"]>; };
    "HTTPValidationError": { "detail"?: Array<components["schemas"]["ValidationError"]>; };
    "Health": { "disclaimer"?: string | null; "mode"?: "stub" | "live"; "status"?: "ok"; "version": string; };
    "IdentifyRequest": { "columns": Array<string>; };
    "IdentifyResponse": { "amount_column"?: string | null; "explanation": string; "model"?: string | null; "relation": "card_fraud" | "partly_related" | "unrelated" | "unknown"; "rules_reason"?: "not_configured" | "unavailable" | "rate_limited" | "failed_checks" | null; "source": "ai" | "rules"; };
    "IeeeDriver": { "column": string; "contribution": number; };
    "IeeeExplainRequest": { "filled"?: number; "lines": Array<number>; "result": components["schemas"]["IeeeResponse"]; };
    "IeeeRequest": { "rows": Array<Record<string, string>>; };
    "IeeeResponse": { "column_coverage": number; "genuine_flag_rate"?: number; "missing_columns": Array<string>; "model_id": string; "required_coverage": number; "results": Array<components["schemas"]["IeeeResult"]>; "threshold": number; };
    "IeeeResult": { "blank"?: Array<string>; "coverage": number; "decision"?: "clear" | "review" | null; "drivers"?: Array<components["schemas"]["IeeeDriver"]>; "row": number; "score"?: number | null; "status": "scored" | "not_enough"; };
    "Job": { "disclaimer"?: string | null; "error_code"?: string | null; "id": string; "mode"?: "stub" | "live"; "progress"?: number; "published_run_id"?: string | null; "result_url"?: string | null; "status"?: "queued" | "running" | "succeeded" | "failed"; "status_url": string; };
    "JobRequest": { "dataset_id"?: string; "mode"?: "stub" | "live"; "preset": string; };
    "Kernel": { "alignment": number; "classes": Array<0 | 1>; "concentration": Array<components["schemas"]["Trend"]>; "matrix": Array<Array<number>>; "variance": number; };
    "KernelSummary": { "alignment": number; "classes"?: Array<0 | 1>; "concentration": Array<components["schemas"]["Trend"]>; "matrix": Array<Array<number>>; "name": string; };
    "LiveModel": { "dataset_sha256": string; "feature_map": string; "qsvm_sha256": string; "quantum_routing_enabled": boolean; "qubits": number; "routing_band": Array<number> | null; "run_id": string; "seed": number; "split_manifest_sha256": string; "xgboost_sha256": string; };
    "Metric": { "f1": number; "mcc": number; "model": string; "pr_auc": number; "recall_at_fixed_fpr": number; };
    "Noise": { "ideal_recall": number; "shot_recall": Array<components["schemas"]["Trend"]>; };
    "NoiseSummary": { "ideal_recall": number; "paired_rows": number; "scenarios": Array<components["schemas"]["ShotSummary"]>; "seed": number; };
    "Note": { "created_at"?: string | null; "id": string; "text": string; };
    "NoteDelete": { "analyst_id": string; "id": string; };
    "NoteList": { "notes": Array<components["schemas"]["Note"]>; };
    "NoteRequest": { "analyst_id": string; "text": string; };
    "NoteSearch": { "analyst_id": string; "query"?: string; };
    "OperatingMetrics": { "alerts": number; "average_precision": number; "f1": number; "false_negatives": number; "false_positive_rate": number; "false_positives": number; "mcc": number; "recall": number; "true_negatives": number; "true_positives": number; };
    "PrecisionRecallCurve": { "precision": Array<number>; "recall": Array<number>; };
    "PredictionList": { "items": Array<components["schemas"]["PredictionRecord"]>; "total": number; };
    "PredictionRecord": { "bundle_id": string; "classical_score": number; "decision": "clear" | "review"; "fallback_reason": "quantum_timeout" | "quantum_unavailable" | null; "final_score": number; "mode": "stub" | "live"; "occurred_at": string; "policy_id": string; "quantum_score": number | null; "request_id": string; "route": "classical_only" | "quantum_rescored" | "classical_fallback"; "route_reason": string; "threshold": number | null; };
    "PublishedRun": { "dataset_sha256": string; "feature_names": Array<string>; "feature_schema_id": string; "mode"?: "live"; "policy_id": string; "quantum_routing_enabled": boolean; "run_id": string; "seed": number; "split_manifest_sha256": string; };
    "Reduction": { "explained_variance": Array<number>; "features": Array<string>; "input_dimensions": number; "output_dimensions": number; "reducer": string; "schema_id": string; };
    "Review": { "action": "approve" | "reject" | "escalate"; "ai_decision": "clear" | "review"; "ai_route": "classical_only" | "quantum_rescored" | "classical_fallback"; "ai_score": number; "ai_verified": boolean; "analyst_id": string; "analyst_verified": boolean; "bundle_id": string; "case_ref": string; "comment"?: string; "id": number; "occurred_at": string; "policy_id": string; "request_id": string; };
    "ReviewList": { "items": Array<components["schemas"]["Review"]>; "total": number; };
    "ReviewRequest": { "action": "approve" | "reject" | "escalate"; "ai_decision": "clear" | "review"; "ai_route": "classical_only" | "quantum_rescored" | "classical_fallback"; "ai_score": number; "analyst_id": string; "bundle_id": string; "case_ref": string; "comment"?: string; "policy_id": string; "request_id": string; };
    "RunEvidence": { "benchmark": Array<components["schemas"]["BenchmarkPolicy"]>; "circuits": Array<components["schemas"]["CircuitSummary"]>; "explained_variance": Array<number>; "hqnn_gradients": Array<components["schemas"]["Trend"]>; "kernel": components["schemas"]["KernelSummary"] | null; "mode"?: "live"; "noise"?: components["schemas"]["NoiseSummary"] | null; "qubits": Array<string>; "reducer": string; "run": components["schemas"]["PublishedRun"]; "splits": Array<components["schemas"]["SplitSummary"]>; "test_fraud": number; "test_transactions": number; "validation_fpr_cap": number; };
    "ScoreRequest": { "explain"?: boolean; "feature_schema_id": string; "mode"?: "stub" | "live"; "transaction": Record<string, unknown>; };
    "ScoreResponse": { "bundle_id": string; "classical": components["schemas"]["ScoredModel"]; "classical_decision"?: "clear" | "review" | null; "decision": "clear" | "review"; "disclaimer"?: string | null; "evidence"?: components["schemas"]["Evidence"]; "fallback_reason"?: "quantum_timeout" | "quantum_unavailable" | null; "final_score": number; "mode"?: "stub" | "live"; "policy_id": string; "quantum": components["schemas"]["ScoredModel"] | null; "request_id": string; "route": "classical_only" | "quantum_rescored" | "classical_fallback"; "schema_version"?: "1"; "stages": Array<components["schemas"]["TraceStage"]>; "threshold": number | null; };
    "ScoredItem": { "amount"?: number | null; "notes"?: string; "ref": string; "result": components["schemas"]["ScoreResponse"]; "status"?: "open" | "verify" | "confirmed" | "genuine" | null; };
    "ScoredModel": { "elapsed_ms": number | null; "model_id": string; "score": number; };
    "Session": { "account": components["schemas"]["Account"]; "expires_at": string; "token": string; };
    "ShotSummary": { "depolarization": number; "kernel_rmse": number; "mean_review_flips": number; "recall": number; "shots": number; };
    "SignInRequest": { "email": string; "password": string; "remember"?: boolean; };
    "SignUpRequest": { "email": string; "name": string; "password": string; };
    "SignedOut": { "signed_out"?: true; };
    "SplitSummary": { "end_seconds": number; "fraud_transactions": number; "start_seconds": number; "transactions": number; "window": string; };
    "SummaryRequest": { "items": Array<components["schemas"]["ScoredItem"]>; };
    "SummaryResponse": { "cleared": number; "drivers": Array<components["schemas"]["Driver"]>; "fallbacks": number; "flagged": number; "model"?: string | null; "near_threshold": Array<string>; "near_threshold_total": number; "overview": string; "quantum_changed": number; "quantum_rescored": number; "review_first": Array<string>; "rules_reason"?: "not_configured" | "unavailable" | "rate_limited" | "failed_checks" | null; "scored": number; "source": "ai" | "rules"; };
    "TraceStage": { "invoked": boolean; "latency_ms": number | null; "name": string; "notes": string; "score": number | null; };
    "Trend": { "label": string; "value": number; };
    "ValidationError": { "loc": Array<string | number>; "msg": string; "type": string; };
    "Verdict": { "action": "likely_fraud" | "needs_checks" | "likely_legitimate"; "evidence": Array<string>; "missing": string; "model"?: string | null; "next_step": string; "ref": string; "rules_reason"?: "not_configured" | "unavailable" | "rate_limited" | "failed_checks" | null; "source": "ai" | "rules"; "summary": string; };
    "VerdictRequest": { "items": Array<components["schemas"]["ScoredItem"]>; };
    "VerdictResponse": { "verdicts": Array<components["schemas"]["Verdict"]>; };
  };
}

export interface paths {
  "/api/assistant/chat": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["ChatRequest"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["ChatResponse"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/assistant/explain-ieee": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["IeeeExplainRequest"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["Explanation"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/assistant/identify": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["IdentifyRequest"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["IdentifyResponse"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/assistant/notes": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["NoteRequest"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["Accepted"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/assistant/notes/delete": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["NoteDelete"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["Accepted"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/assistant/notes/search": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["NoteSearch"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["NoteList"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/assistant/status": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["AssistantStatus"] } };
      };
    };
  };
  "/api/assistant/summary": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["SummaryRequest"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["SummaryResponse"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/assistant/verdicts": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["VerdictRequest"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["VerdictResponse"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/audit/predictions": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["PredictionList"] } };
        401: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/audit/reviews": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["ReviewList"] } };
        401: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
    post: {
      requestBody: { content: { "application/json": components["schemas"]["ReviewRequest"] } };
      responses: {
        201: { content: { "application/json": components["schemas"]["Review"] } };
        401: { content: { "application/json": components["schemas"]["Error"] } };
        403: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/auth/login": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["SignInRequest"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["Session"] } };
        401: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        429: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/auth/logout": {
    post: {
      responses: {
        200: { content: { "application/json": components["schemas"]["SignedOut"] } };
        401: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/auth/me": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["Account"] } };
        401: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/auth/signup": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["SignUpRequest"] } };
      responses: {
        201: { content: { "application/json": components["schemas"]["Session"] } };
        409: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        429: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/circuit-assets/{name}": {
    get: {
      responses: {
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
      };
    };
  };
  "/api/compliance/status": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["ComplianceStatus"] } };
      };
    };
  };
  "/api/datasets": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["Artifact_Datasets_"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/diagnostics/circuits": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["Artifact_Circuits_"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/diagnostics/hqnn": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["Artifact_HQNN_"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/diagnostics/kernel": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["Artifact_Kernel_"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/diagnostics/noise": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["Artifact_Noise_"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/ieee/score": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["IeeeRequest"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["IeeeResponse"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/jobs/run": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["JobRequest"] } };
      responses: {
        202: { content: { "application/json": components["schemas"]["Job"] } };
        401: { content: { "application/json": components["schemas"]["Error"] } };
        409: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/jobs/{id}": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["Job"] } };
        401: { content: { "application/json": components["schemas"]["Error"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/models/ablations": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["Artifact_Ablations_"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/models/comparison": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["Artifact_Comparison_"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/pipeline/reduction": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["Artifact_Reduction_"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/runs/{id}": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["PublishedRun"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/runs/{id}/evidence": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["RunEvidence"] } };
        404: { content: { "application/json": components["schemas"]["Error"] } };
        422: { content: { "application/json": components["schemas"]["HTTPValidationError"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/score": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["ScoreRequest"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["ScoreResponse"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/api/ulb/score": {
    post: {
      requestBody: { content: { "application/json": components["schemas"]["IeeeRequest"] } };
      responses: {
        200: { content: { "application/json": components["schemas"]["IeeeResponse"] } };
        422: { content: { "application/json": components["schemas"]["Error"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
  "/health": {
    get: {
      responses: {
        200: { content: { "application/json": components["schemas"]["Health"] } };
        503: { content: { "application/json": components["schemas"]["Error"] } };
      };
    };
  };
}
