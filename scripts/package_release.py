"""Stage and verify a private Needlecast bundle with release provenance."""

import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from needlecast_ml.cascade.report import CascadeBundle, CascadeReport

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = "release-manifest.json"
CASCADE = "m07-ulb-cascade-v1/report.json"
SPLIT = "ulb-2013-kaggle-v3-splits.json"
EVIDENCE = (
    ("m05-ulb-diagnostics-v1/report.json", "m05-ulb-diagnostics-v1/heatmap-matrices.npz"),
    ("m06-ulb-hqnn-v1/report.json",),
    ("m10-ulb-robustness-v1.json",),
    ("m10-paysim-scale-v1.json",),
)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _read(root: Path, relative: str) -> bytes:
    path = Path(relative)
    if path.is_absolute() or ".." in path.parts:
        raise ValueError("Release paths must be relative and contained.")
    asset = (root / path).resolve()
    if not asset.is_relative_to(root) or not asset.is_file():
        raise ValueError(f"Release asset is missing or escapes the root: {relative}")
    return asset.read_bytes()


def _verified(root: Path, relative: str, expected: str) -> bytes:
    data = _read(root, relative)
    if sha256(data) != expected:
        raise ValueError(f"Release checksum mismatch: {relative}")
    return data


def _bundle_inventory(root: Path) -> dict[str, bytes]:
    report_bytes = _read(root, CASCADE)
    report = CascadeReport.model_validate_json(report_bytes)
    result = {CASCADE: report_bytes, SPLIT: _verified(root, SPLIT, report.split_manifest_sha256)}
    parent = Path(CASCADE).parent
    for run in report.runs:
        folder = parent / f"seed-{run.seed}"
        policy_path = (folder / "policy.json").as_posix()
        policy_bytes = _verified(root, policy_path, run.bundle_sha256)
        policy = CascadeBundle.model_validate_json(policy_bytes)
        if (
            policy.seed != run.seed
            or policy.dataset_sha256 != report.dataset_sha256
            or policy.split_manifest_sha256 != report.split_manifest_sha256
            or policy.features_sha256 != report.features_sha256
        ):
            raise ValueError(f"Release policy provenance mismatch: {policy_path}")
        result[policy_path] = policy_bytes
        for filename, expected in (
            ("xgboost.json", policy.xgboost_sha256),
            ("qsvm.npz", policy.qsvm_sha256),
        ):
            key = (folder / filename).as_posix()
            result[key] = _verified(root, key, expected)
    return result


def _image(name: str, revision: str) -> dict[str, object]:
    raw = subprocess.check_output(["docker", "image", "inspect", name], text=True)
    obj = json.loads(raw)[0]
    identity = obj["Id"]
    if re.fullmatch(r"sha256:[0-9a-f]{64}", identity) is None:
        raise ValueError("Docker did not report an immutable image ID.")
    if (obj["Config"].get("Labels") or {}).get("org.opencontainers.image.revision") != revision:
        raise ValueError(f"Image revision does not match the source revision: {name}")
    return {
        "reference": name,
        "image_id": identity,
        "source_revision": revision,
        "registry_digests": obj.get("RepoDigests") or [],
        "platform": f"{obj['Os']}/{obj['Architecture']}",
    }


def package(source: Path, destination: Path, image_names: dict[str, str]) -> Path:
    if destination.exists():
        raise ValueError("The release directory already exists. Choose a new destination.")
    source = source.resolve()
    contents = _bundle_inventory(source)
    optional = []
    for group in EVIDENCE:
        if all((source / key).exists() for key in group):
            contents.update({key: _read(source, key) for key in group})
            optional.extend(group)
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    dirty = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT))
    if dirty and image_names:
        raise ValueError("Record image identities against a clean source revision.")
    manifest = {
        "schema_version": 1,
        "version": (ROOT / "VERSION").read_text().strip(),
        "base_revision": revision,
        "worktree_dirty": dirty,
        "default_policy": "classical",
        "images": {role: _image(name, revision) for role, name in image_names.items()},
        "bundle_report": CASCADE,
        "optional_evidence": optional,
        "files": {key: sha256(value) for key, value in sorted(contents.items())},
    }
    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination.parent) as temp:
        staging = Path(temp) / "release"
        staging.mkdir()
        for relative, data in contents.items():
            path = staging / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        (staging / MANIFEST).write_text(
            json.dumps(manifest, sort_keys=True, indent=2) + "\n", encoding="utf-8"
        )
        verify(staging)
        # Create a new destination with a check that also handles concurrent staging.
        if destination.exists():
            raise ValueError("The release directory already exists. Choose a new destination.")
        staging.rename(destination)
    return destination / MANIFEST


def verify(directory: Path) -> None:
    root = directory.resolve()
    manifest = json.loads(_read(root, MANIFEST))
    if manifest["schema_version"] != 1 or manifest["bundle_report"] != CASCADE:
        raise ValueError("Unsupported release manifest.")
    inventory = manifest["files"]
    allowed = set(_bundle_inventory(root))
    optional = set(manifest["optional_evidence"])
    expected_optional = {key for group in EVIDENCE if set(group) <= optional for key in group}
    if optional != expected_optional or set(inventory) != allowed | optional:
        raise ValueError("The release inventory differs from the approved file layout.")
    actual = {
        p.relative_to(root).as_posix() for p in root.rglob("*") if not p.is_dir() or p.is_symlink()
    }
    if actual != set(inventory) | {MANIFEST}:
        raise ValueError("Release directory has missing or unexpected files.")
    for path, expected in inventory.items():
        if (root / path).is_symlink():
            raise ValueError(f"Release assets must be regular files: {path}")
        _verified(root, path, expected)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    stage = commands.add_parser("package")
    stage.add_argument("--artifacts", type=Path, default=ROOT / "artifacts")
    stage.add_argument("--output", type=Path, required=True)
    stage.add_argument("--backend-image")
    stage.add_argument("--frontend-image")
    confirm = commands.add_parser("verify")
    confirm.add_argument("directory", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "verify":
            verify(args.directory)
            print(f"Verified the release manifest at {args.directory / MANIFEST}")
            return
        names = {
            role: name
            for role, name in {
                "backend": args.backend_image,
                "frontend": args.frontend_image,
            }.items()
            if name
        }
        if names and len(names) != 2:
            raise ValueError("Supply both image references together.")
        print(package(args.artifacts, args.output, names))
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Release check failed: {error}\n")


if __name__ == "__main__":
    main()
