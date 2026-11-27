"""Explicit downloads only. The web server never downloads sources on startup."""

from pathlib import Path

import requests

from h1b_explorer.config import DatasetSpec

GAZETTEER_URL = "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/2025_Gaz_place_national.zip"


def download_file(url: str, destination: Path) -> Path:
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix(destination.suffix + ".part")
    try:
        with requests.get(url, stream=True, timeout=(15, 180)) as response:
            response.raise_for_status()
            with temporary.open("wb") as output:
                for block in response.iter_content(1024 * 1024):
                    output.write(block)
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)
    return destination


def source_url(spec: DatasetSpec) -> str:
    return f"https://www.dol.gov/media/LCA_Disclosure_Data_FY{spec.fiscal_year}_Q{spec.quarter}.xlsx"
