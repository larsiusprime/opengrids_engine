"""Reading the tables users bring: CSV, Parquet (GeoParquet too) and Excel.

A CSV is read as its file is written, never as the computer's default (AGENTS.md, "Windows"): UTF-8 (with or without
a byte-order mark), UTF-16 (with one), or Windows' cp1252, which is what Excel writes. Keys are read as text, so
leading zeros survive. Geometry is never read: OAK Shield uses latitude and longitude.
"""

from __future__ import annotations

import codecs
from collections.abc import Sequence
from pathlib import Path

import pandas as pd

SUFFIXES = (".csv", ".txt", ".parquet", ".geoparquet", ".pq", ".xlsx")
GEOMETRY = ("geometry", "geom", "shape", "wkb_geometry")


def kind(path: Path) -> str | None:
    """'csv', 'parquet' or 'excel'; None for anything else."""
    suffix = path.suffix.lower()
    if suffix in (".csv", ".txt"):
        return "csv"
    if suffix in (".parquet", ".geoparquet", ".pq"):
        return "parquet"
    if suffix == ".xlsx":
        return "excel"
    return None


def csv_encoding(path: Path) -> str:
    """How a CSV's text is written: 'utf-8-sig' (UTF-8, a byte-order mark or not), 'utf-16' or 'cp1252'."""
    with path.open("rb") as fh:
        head = fh.read(1 << 20)
    if head.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return "utf-16"
    try:
        # A multi-byte character can be cut at the end of the sample: only a fault before it counts.
        head.decode("utf-8")
    except UnicodeDecodeError as e:
        if e.start < len(head) - 4:
            return "cp1252"
    return "utf-8-sig"


def columns(path: Path) -> list[str]:
    """The table's column names, reading as little as it can. Geometry is left out."""
    k = kind(path)
    if k == "parquet":
        import pyarrow.parquet as pq

        names = pq.read_schema(path).names
    elif k == "csv":
        names = list(pd.read_csv(path, nrows=0, encoding=csv_encoding(path)).columns)
    elif k == "excel":
        names = list(pd.read_excel(path, nrows=0).columns)
    else:
        raise ValueError(f"{path.name} isn't a table OAK Shield can read (CSV, Parquet or Excel).")
    return [str(n) for n in names if str(n).lower() not in GEOMETRY]


def read(path: Path, columns: Sequence[str] | None = None, text: Sequence[str] = ()) -> pd.DataFrame:
    """The table, or the columns named. `text` columns are read as text (keys keep their leading zeros)."""
    k = kind(path)
    wanted = list(columns) if columns is not None else None
    if k == "parquet":
        if wanted is None:
            import pyarrow.parquet as pq

            wanted = [n for n in pq.read_schema(path).names if n.lower() not in GEOMETRY]
        frame = pd.read_parquet(path, columns=wanted)
    elif k == "csv":
        frame = pd.read_csv(
            path, usecols=wanted, dtype={c: str for c in text}, encoding=csv_encoding(path), low_memory=False
        )
    elif k == "excel":
        frame = pd.read_excel(path, usecols=wanted, dtype={c: str for c in text})
    else:
        raise ValueError(f"{path.name} isn't a table OAK Shield can read (CSV, Parquet or Excel).")
    for c in text:
        if c in frame.columns:
            frame[c] = frame[c].map(_text, na_action="ignore")
    return frame


def _text(value: object) -> str:
    """A key as text: a whole number read as a float (1605.0) loses its '.0'."""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()
