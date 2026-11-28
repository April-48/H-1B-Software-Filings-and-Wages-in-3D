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
    street_tile_url: str = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    tile_attribution_text: str = "© OpenStreetMap contributors"
    tile_attribution_url: str = "https://www.openstreetmap.org/copyright"

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(Path(os.environ.get("H1B_DATA_DIR", PROJECT_ROOT / "data/processed")),
                   os.environ.get("H1B_DATASET", "fy2026-q3"),
                   street_tile_url=os.environ.get("H1B_TILE_URL", cls.street_tile_url),
                   tile_attribution_text=os.environ.get("H1B_TILE_ATTRIBUTION", cls.tile_attribution_text),
                   tile_attribution_url=os.environ.get("H1B_TILE_ATTRIBUTION_URL", cls.tile_attribution_url))
