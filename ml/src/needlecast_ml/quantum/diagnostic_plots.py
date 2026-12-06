"""Render local diagnostic SVGs using one color scale and consistent row order."""

from collections.abc import Mapping, Sequence
from pathlib import Path

import numpy as np
from numpy.typing import NDArray


def plot_heatmaps(
    path: Path,
    matrices: dict[str, NDArray[np.float64]],
    labels: NDArray[np.uint8],
    limit: float,
) -> None:
    from matplotlib.figure import Figure

    figure = Figure(figsize=(14, 3.35), layout="constrained")
    axes = figure.subplots(1, len(matrices), squeeze=False)[0]
    boundary = int(np.count_nonzero(labels == 0)) - 0.5
    for axis, (name, matrix) in zip(axes, matrices.items(), strict=True):
        image = axis.imshow(matrix, vmin=-limit, vmax=limit, cmap="RdBu_r", interpolation="nearest")
        axis.axvline(boundary, color="0.22", linewidth=0.8)
        axis.axhline(boundary, color="0.22", linewidth=0.8)
        axis.set_title("Angle" if name == "angle" else name.upper(), fontsize=12, loc="left")
        middle = [(boundary - 0.5) / 2, (boundary + len(labels) - 0.5) / 2]
        axis.set_xticks(middle, ["Genuine", "Fraud"])
        axis.set_yticks(middle, ["Genuine", "Fraud"] if axis is axes[0] else ["", ""])
        axis.tick_params(length=0, labelsize=9)
    figure.colorbar(image, ax=list(axes), shrink=0.8, label="Kernel value")
    figure.suptitle(
        "Matched kernels on class-sorted ULB validation rows", fontsize=16, x=0.01, ha="left"
    )
    figure.savefig(path, metadata={"Date": None})


def plot_sweep(
    path: Path,
    series: Mapping[tuple[str, float], Sequence[tuple[int, float, float]]],
) -> None:
    from matplotlib.figure import Figure

    colors = {"angle": "#196685", "zz": "#ab4c15", "iqp": "#7954a1"}
    figure = Figure(figsize=(10, 4.4), layout="constrained")
    variance, alignment = figure.subplots(1, 2)
    for (name, bandwidth), values in series.items():
        widths, variances, alignments = zip(*values, strict=True)
        line = {
            "color": colors[name],
            "linestyle": "-" if bandwidth == 1 else "--",
            "marker": "o",
        }
        variance.plot(widths, variances, label=f"{name.upper()} · {bandwidth:g}", **line)
        alignment.plot(widths, alignments, **line)
    variance.set_ylabel("Off-diagonal variance")
    alignment.set_ylabel("Centered label alignment")
    for axis in (variance, alignment):
        axis.set_xlabel("Qubit width")
        axis.set_xticks(sorted({point[0] for values in series.values() for point in values}))
        axis.grid(axis="y", alpha=0.25)
    variance.legend(title="Map · bandwidth", frameon=False, fontsize=8)
    figure.suptitle("Kernel diagnostics across widths · mean of five folds", fontsize=15)
    figure.savefig(path, metadata={"Date": None})
