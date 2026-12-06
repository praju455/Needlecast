"""Expose fixture generation, ULB preparation, and planned experiment runners."""

import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

import typer

from needlecast_ml.classical.baselines import fit_baselines
from needlecast_ml.config import ARTIFACT_ROOT, Settings
from needlecast_ml.data.loaders import load_ulb
from needlecast_ml.data.manifest import freeze_ulb_splits
from needlecast_ml.evaluation.baseline_report import MatchedBaselineReport
from needlecast_ml.evaluation.sample import make_samples, validate_samples, write_schemas
from needlecast_ml.features.experiment import fit_ulb_transforms
from needlecast_ml.quantum.diagnostics import run_ulb_diagnostics
from needlecast_ml.quantum.experiment import run_ulb_qsvm

app = typer.Typer(no_args_is_help=True)


@app.command()
def make_sample_artifacts(directory: Path | None = None, seed: int | None = None) -> None:
    settings = Settings()
    destination = directory if directory is not None else settings.artifact_dir
    make_samples(destination, seed if seed is not None else settings.seed)
    typer.echo(f"Generated eight seeded placeholder JSON artifacts in {destination}")


@app.command()
def export_schemas(directory: Path = ARTIFACT_ROOT / "schemas") -> None:
    write_schemas(directory)


@app.command()
def validate_artifacts(directory: Path | None = None) -> None:
    validate_samples(
        directory if directory is not None else Settings().artifact_dir, ARTIFACT_ROOT / "schemas"
    )
    typer.echo("Validated eight placeholder artifact schemas")


@app.command()
def prepare_ulb(
    csv_path: Path,
    version: str = typer.Option(..., help="Exact dataset release or local snapshot version."),
    output: Path = typer.Option(..., help="Destination for the frozen split manifest."),
    expected_sha256: str | None = typer.Option(None, help="Optional trusted SHA-256 to verify."),
) -> None:
    """Validate a local ULB CSV and freeze chronological train, validation, and test IDs."""
    try:
        dataset = load_ulb(csv_path, version=version, expected_sha256=expected_sha256)
        report = freeze_ulb_splits(dataset, output)
    except (ValueError, OSError) as error:
        typer.echo(f"ULB preparation failed: {error}", err=True)
        raise typer.Exit(code=1) from error

    typer.echo(f"ULB {dataset.version} · SHA-256 {dataset.sha256}")
    typer.echo(
        f"{'Window':<12} {'From (s)':>10} {'To (s)':>10} {'Rows':>10} {'Fraud':>8} {'Rate':>9}"
    )
    for name, stats in report.items():
        typer.echo(
            f"{name:<12} {stats['start_seconds']:>10g} {stats['end_seconds']:>10g} "
            f"{stats['transactions']:>10,} {stats['fraud_transactions']:>8,} "
            f"{stats['fraud_rate']:>9.3%}"
        )
    typer.echo(f"Frozen split manifest: {output}")


@app.command()
def run_baselines(
    csv_path: Path,
    manifest: Path = typer.Option(..., help="Frozen ULB split manifest from prepare-ulb."),
    output: Path = typer.Option(..., help="New destination for the baseline results JSON."),
    fpr_limit: float = typer.Option(0.001, help="Maximum false-positive rate on validation."),
    matched: bool = typer.Option(False, "--matched", help="Run the seven matched baselines."),
) -> None:
    """Train and evaluate the ULB classical baselines."""
    try:
        if output.exists():
            raise ValueError(f"A report already exists at {output}. Use a new output path.")
        report = fit_baselines(csv_path, manifest, fpr_limit=fpr_limit, matched=matched)
        if matched:
            MatchedBaselineReport.model_validate(report)
        output.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=output.parent) as directory:
            candidate = Path(directory) / "report.json"
            candidate.write_text(json.dumps(report, allow_nan=False) + "\n", encoding="utf-8")
            os.link(candidate, output)
    except (ValueError, OSError) as error:
        typer.echo(f"Baseline run failed: {error}", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(f"Saved ULB baseline metrics and PR curves to {output}")


@app.command()
def run_reduction(
    csv_path: Path,
    manifest: Path = typer.Option(..., help="Frozen ULB split manifest from prepare-ulb."),
    matched_report: Path = typer.Option(..., help="Matched ULB baseline report from M02."),
    output: Path = typer.Option(..., help="New destination for the fitted transforms JSON."),
) -> None:
    """Fit and select train-only feature transforms for the ULB quantum experiments."""
    try:
        if output.exists():
            raise ValueError(f"A report already exists at {output}. Use a new output path.")
        report = fit_ulb_transforms(
            csv_path, manifest, matched_report, qubit_cap=Settings().qubit_cap
        )
        output.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=output.parent) as directory:
            candidate = Path(directory) / "report.json"
            candidate.write_text(report.model_dump_json() + "\n", encoding="utf-8")
            os.link(candidate, output)
    except (ValueError, OSError) as error:
        typer.echo(f"Reducer run failed: {error}", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(f"Selected {report.selected.method} at {report.selected.width} qubits.")
    typer.echo(f"Saved frozen transforms and clipping diagnostics to {output}")


@app.command()
def run_qsvm(
    csv_path: Path,
    manifest: Path = typer.Option(..., help="Frozen ULB split manifest from prepare-ulb."),
    features: Path = typer.Option(..., help="Fitted feature report from M03."),
    output: Path = typer.Option(..., help="New directory for QSVM assets and results."),
    cache_dir: Path | None = typer.Option(None, help="Optional fitted-state cache directory."),
    fpr_limit: float = typer.Option(0.001, help="Maximum false-positive rate on validation."),
) -> None:
    """Evaluate exact-simulation QSVMs and matched classical kernels on ULB."""
    try:
        if output.exists():
            raise ValueError(f"The output directory already exists at {output}. Use a new path.")
        output.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=output.parent) as directory:
            staging = Path(directory) / "qsvm"
            staging.mkdir()
            report = run_ulb_qsvm(
                csv_path, manifest, features, staging, fpr_limit=fpr_limit, cache_dir=cache_dir
            )
            (staging / "report.json").write_text(
                json.dumps(report, allow_nan=False) + "\n", encoding="utf-8"
            )
            staging.rename(output)
    except (ValueError, OSError) as error:
        typer.echo(f"QSVM run failed: {error}", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(f"Saved matched kernel comparison and fitted QSVM assets to {output}")


@app.command()
def run_diagnostics(
    csv_path: Path,
    manifest: Path = typer.Option(..., help="Frozen ULB split manifest from prepare-ulb."),
    features: Path = typer.Option(..., help="Fitted feature report from M03."),
    kernels: Path = typer.Option(..., help="Matched quantum kernel report.json from M04."),
    output: Path = typer.Option(..., help="New directory for diagnostics and SVGs."),
) -> None:
    """Compare ideal kernels and export circuit diagnostics on frozen ULB validation rows."""
    try:
        if output.exists():
            raise ValueError(f"The output directory already exists at {output}. Use a new path.")
        output.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=output.parent) as directory:
            staging = Path(directory) / "diagnostics"
            staging.mkdir()
            report = run_ulb_diagnostics(csv_path, manifest, features, kernels, staging)
            (staging / "report.json").write_text(report.model_dump_json() + "\n", encoding="utf-8")
            staging.rename(output)
    except (ValueError, OSError, KeyError, StopIteration) as error:
        typer.echo(f"Diagnostics run failed: {error}", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(f"Saved offline quantum diagnostics to {output}")


@app.command()
def run_hqnn(
    csv_path: Path,
    manifest: Path = typer.Option(..., help="Frozen ULB split manifest from prepare-ulb."),
    features: Path = typer.Option(..., help="Fitted feature report from M03."),
    output: Path = typer.Option(..., help="New directory for neural weights and results."),
    fpr_limit: float = typer.Option(0.001, help="Maximum false-positive rate on validation."),
) -> None:
    """Compare matched HQNN and MLP models on the frozen ULB data."""
    try:
        from needlecast_ml.quantum.hqnn_experiment import run_ulb_hqnn

        if output.exists():
            raise ValueError(f"The output directory already exists at {output}. Use a new path.")
        output.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=output.parent) as directory:
            staging = Path(directory) / "hqnn"
            staging.mkdir()
            report = run_ulb_hqnn(csv_path, manifest, features, staging, fpr_limit=fpr_limit)
            (staging / "report.json").write_text(report.model_dump_json() + "\n", encoding="utf-8")
            staging.rename(output)
    except ModuleNotFoundError as error:
        typer.echo(
            f"Missing HQNN dependency ({error.name}). Install ml/requirements/hqnn.txt.", err=True
        )
        raise typer.Exit(code=1) from error
    except (ValueError, OSError, StopIteration) as error:
        typer.echo(f"HQNN run failed: {error}", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(f"Saved matched HQNN and MLP results and weights to {output}")


@app.command()
def run_cascade(
    csv_path: Path,
    manifest: Path = typer.Option(..., help="Frozen ULB manifest from M01."),
    features: Path = typer.Option(..., help="Fitted transform report from M03."),
    kernels: Path = typer.Option(
        ..., help="Matched kernel report and adjacent QSVM assets from M04."
    ),
    output: Path = typer.Option(..., help="New directory for frozen policies and the test report."),
) -> None:
    """Compare the full-data classical screen with the frozen XGBoost and QSVM cascade."""
    try:
        from needlecast_ml.cascade.experiment import run_ulb_cascade

        if output.exists():
            raise ValueError(f"The output directory already exists at {output}. Use a new path.")
        output.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=output.parent) as directory:
            staging = Path(directory) / "cascade"
            staging.mkdir()
            report = run_ulb_cascade(csv_path, manifest, features, kernels, staging)
            (staging / "report.json").write_text(
                json.dumps(report, allow_nan=False) + "\n", encoding="utf-8"
            )
            staging.rename(output)
    except ModuleNotFoundError as error:
        typer.echo(
            f"Missing cascade dependency ({error.name}). Install ml/requirements/classical.txt.",
            err=True,
        )
        raise typer.Exit(code=1) from error
    except (ValueError, OSError, KeyError, StopIteration) as error:
        typer.echo(f"Cascade run failed: {error}", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(f"Saved frozen policies and the held-out cascade report to {output}")


def _write_experiment(output: Path, report: dict[str, object]) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as directory:
        candidate = Path(directory) / "report.json"
        candidate.write_text(json.dumps(report, allow_nan=False) + "\n", encoding="utf-8")
        os.link(candidate, output)


@app.command()
def run_robustness(
    csv_path: Path,
    manifest: Path = typer.Option(..., help="Frozen ULB manifest from M01."),
    cascade: Path = typer.Option(..., help="M07 report with adjacent frozen assets."),
    output: Path = typer.Option(..., help="New destination for the robustness JSON."),
) -> None:
    """Stress frozen ULB scoring under drift, outage, depolarization, and finite shots."""
    try:
        from needlecast_ml.robustness.experiment import run_robustness as evaluate

        if output.exists():
            raise ValueError(f"A report already exists at {output}. Use a new output path.")
        _write_experiment(output, evaluate(csv_path, manifest, cascade))
    except ModuleNotFoundError as error:
        typer.echo(
            f"Missing robustness dependency ({error.name}). Install ml/requirements/classical.txt.",
            err=True,
        )
        raise typer.Exit(code=1) from error
    except (ValueError, OSError, StopIteration) as error:
        typer.echo(f"Robustness run failed: {error}", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(f"Saved frozen-policy robustness results to {output}")


@app.command()
def run_paysim(
    dataset: Path,
    output: Path = typer.Option(..., help="New destination for the scale JSON."),
) -> None:
    """Fit a leakage-screened classical model and time distinct PaySim test transactions."""
    try:
        from needlecast_ml.robustness.scale import run_paysim as evaluate

        if output.exists():
            raise ValueError(f"A report already exists at {output}. Use a new output path.")
        _write_experiment(output, evaluate(dataset))
    except ModuleNotFoundError as error:
        typer.echo(
            f"Missing scale dependency ({error.name}). Install ml/requirements/classical.txt.",
            err=True,
        )
        raise typer.Exit(code=1) from error
    except (ValueError, OSError, KeyError, IndexError, StopIteration) as error:
        typer.echo(f"PaySim run failed: {error}", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(f"Saved PaySim scale results to {output}")


@app.command()
def run_ieee_reduction(
    transactions: Path,
    identity: Path,
    output: Path = typer.Option(..., help="New destination for the reduction JSON."),
) -> None:
    """Evaluate chronological feature reduction on approved local IEEE-CIS files."""
    from needlecast_ml.robustness.ieee import run_ieee

    try:
        if output.exists():
            raise ValueError(f"A report already exists at {output}. Use a new output path.")
        _write_experiment(output, run_ieee(transactions, identity))
    except (ValueError, OSError, KeyError, IndexError, StopIteration) as error:
        typer.echo(f"IEEE-CIS reduction run failed: {error}", err=True)
        raise typer.Exit(code=1) from error
    typer.echo(f"Saved IEEE-CIS reduction results to {output}")


if __name__ == "__main__":
    app()
