"""Shared helpers for file validators. Validators never interpret genotypes; they only decide whether a file is well-formed,
what QC it shows, and whether it is even eligible for later interpretation."""
from __future__ import annotations

import gzip
import zlib
from dataclasses import dataclass, field
from typing import Iterator

# Operational safety limits (not scientific cut-offs).
MAX_DECOMPRESSED_BYTES = 2 * 1024**3
MAX_LINE_BYTES = 10 * 1024 * 1024
MAX_ISSUE_EXAMPLES = 20


class FileProblem(Exception):
    """A file-level failure that stops validation (corrupt gzip, decompression bomb, ...)."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message


@dataclass
class Outcome:
    fmt: str
    errors: list[dict] = field(default_factory=list)
    warnings: list[dict] = field(default_factory=list)
    metrics: dict = field(default_factory=dict)
    limitations: list[str] = field(default_factory=list)
    interpretable: bool = False
    inferred_build: str | None = None
    _counts: dict = field(default_factory=dict)

    def _add(self, bucket: str, items: list, code: str, message: str, line: int | None):
        self._counts[(bucket, code)] = self._counts.get((bucket, code), 0) + 1
        if sum(1 for i in items if i["code"] == code) < MAX_ISSUE_EXAMPLES:
            item = {"code": code, "message": message}
            if line is not None:
                item["line"] = line
            items.append(item)

    def error(self, code: str, message: str, line: int | None = None):
        self._add("error", self.errors, code, message, line)

    def warn(self, code: str, message: str, line: int | None = None):
        self._add("warning", self.warnings, code, message, line)

    def count(self, bucket: str, code: str) -> int:
        return self._counts.get((bucket, code), 0)

    @property
    def qc_status(self) -> str:
        return "REJECTED" if self.errors else "LIMITED" if self.warnings else "PASSED"


def is_gzip(path: str) -> bool:
    with open(path, "rb") as f:
        return f.read(2) == b"\x1f\x8b"


def iter_lines(path: str, max_bytes: int = MAX_DECOMPRESSED_BYTES) -> Iterator[str]:
    """Streams text lines from a plain or gzip file, enforcing a decompressed-size cap (zip-bomb guard)."""
    f = gzip.open(path, "rb") if is_gzip(path) else open(path, "rb")
    total, buf = 0, b""
    try:
        with f:
            while True:
                chunk = f.read(1 << 20)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    raise FileProblem("DECOMPRESSION_LIMIT", f"File expands beyond the {max_bytes} byte safety limit")
                buf += chunk
                *lines, buf = buf.split(b"\n")
                if len(buf) > MAX_LINE_BYTES:
                    raise FileProblem("LINE_TOO_LONG", "A single line exceeds the safety limit; not a text sequence file")
                for ln in lines:
                    yield ln.rstrip(b"\r").decode("utf-8", "replace")
            if buf:
                yield buf.rstrip(b"\r").decode("utf-8", "replace")
    except (EOFError, gzip.BadGzipFile, zlib.error) as e:
        raise FileProblem("CORRUPT_OR_TRUNCATED_GZIP", "The gzip stream is corrupt or truncated") from e
