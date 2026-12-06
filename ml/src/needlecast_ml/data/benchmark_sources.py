"""Open approved benchmark exports locally without extracting extra files."""

import hashlib
import io
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import TextIO
from zipfile import ZipFile

import numpy as np
from numpy.typing import NDArray


def file_sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def row_hash(rows: NDArray[np.intp]) -> str:
    """Identify ordered source-row positions independently of the machine's endianness."""
    return hashlib.sha256(rows.astype("<i8", copy=False).tobytes()).hexdigest()


@contextmanager
def benchmark_csv(path: Path, member: str) -> Iterator[TextIO]:
    if path.suffix.lower() == ".zip":
        with ZipFile(path) as archive, archive.open(member) as stream:
            with io.TextIOWrapper(stream, encoding="utf-8-sig", newline="") as text:
                yield text
    else:
        with path.open(encoding="utf-8-sig", newline="") as stream:
            yield stream
