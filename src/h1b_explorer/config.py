"""Runtime settings; source periods belong to explicit dataset specifications."""

import os
import re
from calendar import monthrange
from dataclasses import dataclass
from datetime import date
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
PACKAGE_ROOT = Path(__file__).resolve().parent


@dataclass(frozen=True)
class DatasetSpec:
    dataset_id: str
    fiscal_year: int
    quarter: int
    start: date
    end: date

    @classmethod
    def parse(cls, dataset_id: str) -> "DatasetSpec":
        match = re.fullmatch(r"fy(20\d{2})-q([1-4])", dataset_id)
        if not match:
            raise ValueError("Dataset IDs must look like fy2026-q3.")
        year, quarter = map(int, match.groups())
        month = ((quarter * 3 + 8) % 12) + 1
        end_year = year - 1 if quarter == 1 else year
        return cls(dataset_id, year, quarter, date(year - 1, 10, 1),
                   date(end_year, month, monthrange(end_year, month)[1]))

    @property
    def label(self) -> str:
        return f"FY{self.fiscal_year} Q{self.quarter}"


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    default_dataset: str = "fy2026-q3"
    small_sample_n: int = 10
    top_employers: int = 10
    outlier_limit: int = 200
    map_style_url: str = "https://tiles.openfreemap.org/styles/positron"

    @classmethod
    def from_env(cls) -> "Settings":
        roots = [PROJECT_ROOT / path for path in ("data/geocoded", "data/enriched", "data/processed")]
        bundled = next((root for root in roots if any(not path.parent.name.startswith(".") for path in root.glob("*/manifest.json"))), roots[-1])
        return cls(Path(os.environ.get("H1B_DATA_DIR", bundled)),
                   os.environ.get("H1B_DATASET", "fy2026-q3"),
                   map_style_url=os.environ.get("H1B_MAP_STYLE_URL", cls.map_style_url))
