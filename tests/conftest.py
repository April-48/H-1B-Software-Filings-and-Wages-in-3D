import json

import pandas as pd
import pytest

from h1b_explorer.config import Settings
from h1b_explorer.data.repository import Repository


@pytest.fixture
def repository(tmp_path):
    """Synthetic records used only in tests, never in the running dashboard."""
    rows = []
    for i, (city, state, employer, wage, level, located) in enumerate([
        ("ALPHA", "NY", "EMPLOYER A", 100000., "I", True),
        ("ALPHA", "NY", "EMPLOYER A", 120000., "II", True),
        ("ALPHA", "NY", "EMPLOYER B", 140000., "N/A", True),
        ("BETA", "WA", "EMPLOYER A", 200000., "III", True),
        ("BETA", "WA", "EMPLOYER C", 240000., "IV", True),
        ("UNRESOLVED", "TX", "EMPLOYER B", 80000., "N/A", False),
    ]):
        rows.append(dict(case_id=f"TEST-{i}", decision_date=pd.Timestamp("2026-01-01"),
                         employer=employer, city=city, state=state, wage=wage,
                         wage_level=level, city_id=f"{state}|{city}",
                         city_label=f"{city.title()}, {state}", located=located,
                         latitude=40. if located else None, longitude=-75. if located else None))
    folder = tmp_path / "fy2026-q3"
    folder.mkdir()
    pd.DataFrame(rows).to_parquet(folder / "cases.parquet", index=False)
    manifest = dict(schema_version=1, dataset_id="fy2026-q3", label="FY2026 Q3",
                    period_start="2025-10-01", period_end="2026-06-30", grain="test case",
                    cohort="test cohort", wage_definition="test wages", source_url="https://www.dol.gov/",
                    geography_url="https://www.census.gov/", created_at="2026-11-27",
                    quality={"steps": [], "decision_min": "2026-01-01", "decision_max": "2026-01-01"})
    (folder / "manifest.json").write_text(json.dumps(manifest))
    return Repository(Settings(tmp_path))
