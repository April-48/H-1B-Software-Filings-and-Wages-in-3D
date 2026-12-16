"""Reproducible source-to-Parquet pipeline with a filter waterfall and lineage."""

import hashlib
import json
import re
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from h1b_explorer.config import DatasetSpec
from h1b_explorer.data.download import GAZETTEER_URL, source_url
from h1b_explorer.data.geography import locate_cases, normalize_county, normalize_name
from h1b_explorer.domain import WAGE_LEVELS

REQUIRED_COLUMNS = (
    "CASE_NUMBER", "CASE_STATUS", "DECISION_DATE", "VISA_CLASS", "EMPLOYER_NAME",
    "SOC_CODE", "FULL_TIME_POSITION", "WORKSITE_CITY", "WORKSITE_STATE",
    "WAGE_RATE_OF_PAY_FROM", "WAGE_UNIT_OF_PAY", "PW_WAGE_LEVEL",
)
SCHEMA_VERSION = 1
OPTIONAL_COLUMNS = ("WAGE_RATE_OF_PAY_TO", "WORKSITE_COUNTY")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def clean_frame(raw: pd.DataFrame, spec: DatasetSpec) -> tuple[pd.DataFrame, dict]:
    missing = set(REQUIRED_COLUMNS) - set(raw.columns)
    if missing:
        raise ValueError(f"Source schema is missing required columns: {', '.join(sorted(missing))}")
    data = raw.loc[:, [*REQUIRED_COLUMNS, *(name for name in OPTIONAL_COLUMNS if name in raw)]].copy()
    report = {"raw_rows": len(data), "steps": []}

    def keep(mask: pd.Series, name: str) -> None:
        nonlocal data
        before = len(data)
        data = data.loc[mask].copy()
        report["steps"].append({"step": name, "before": before,
                                "removed": before - len(data), "remaining": len(data)})

    data["CASE_NUMBER"] = normalize_name(data["CASE_NUMBER"])
    data["decision_date"] = pd.to_datetime(data["DECISION_DATE"], errors="coerce")
    keep(data["CASE_NUMBER"].ne(""), "Nonempty case ID")
    data = data.sort_values("decision_date", kind="stable", na_position="first")
    keep(~data.duplicated("CASE_NUMBER", keep="last"), "Unique case (latest decision wins)")
    keep(data["decision_date"].between(pd.Timestamp(spec.start), pd.Timestamp(spec.end)),
         "Decision within reporting period")
    keep(normalize_name(data["VISA_CLASS"]).eq("H-1B"), "H-1B only")
    keep(normalize_name(data["CASE_STATUS"]).eq("CERTIFIED"), "Certified only")
    keep(normalize_name(data["FULL_TIME_POSITION"]).eq("Y"), "Full-time only")
    keep(normalize_name(data["SOC_CODE"]).str.fullmatch(r"15-1252(?:\.\d{2})?"),
         "Software developers (SOC 15-1252)")
    keep(normalize_name(data["WAGE_UNIT_OF_PAY"]).eq("YEAR"), "Yearly pay only")
    data["wage"] = pd.to_numeric(data["WAGE_RATE_OF_PAY_FROM"], errors="coerce")
    keep(data["wage"].gt(0) & data["wage"].lt(float("inf")), "Finite positive wage lower bound")
    data["employer"] = normalize_name(data["EMPLOYER_NAME"])
    keep(data["employer"].ne(""), "Nonempty employer")
    upper = pd.to_numeric(data.get("WAGE_RATE_OF_PAY_TO", pd.Series(index=data.index, dtype=float)), errors="coerce")
    valid_upper = upper.ge(data["wage"]) & upper.gt(0) & upper.lt(float("inf"))
    data["wage_upper"] = upper.where(valid_upper)
    report["valid_wage_ranges"] = int(valid_upper.sum())
    report["unavailable_wage_upper"] = int(upper.isna().sum() + upper.eq(0).sum())
    report["invalid_wage_upper"] = int((~valid_upper & upper.notna() & upper.ne(0)).sum())
    data["city"] = normalize_name(data["WORKSITE_CITY"])
    data["state"] = normalize_name(data["WORKSITE_STATE"])
    data["worksite_county"] = normalize_county(data.get("WORKSITE_COUNTY", pd.Series("", index=data.index, dtype="string")))
    data["wage_level"] = normalize_name(data["PW_WAGE_LEVEL"])
    report["unrecognized_wage_levels"] = int((~data["wage_level"].isin((*WAGE_LEVELS, ""))).sum())
    data["wage_level"] = data["wage_level"].where(data["wage_level"].isin(WAGE_LEVELS), "N/A")
    data = data.rename(columns={"CASE_NUMBER": "case_id"})
    report["eligible_cases"] = len(data)
    report["decision_min"] = str(data["decision_date"].min())
    report["decision_max"] = str(data["decision_date"].max())
    return data[["case_id", "decision_date", "employer", "city", "state", "worksite_county", "wage", "wage_upper", "wage_level"]], report


def prepare_dataset(source: Path | list[Path], gazetteer: Path, output: Path, spec: DatasetSpec,
                    aliases_path: Path | None = None, place_overrides_path: Path | None = None) -> dict:
    if (output / "manifest.json").exists():
        raise FileExistsError(f"{output} already exists. Use a new output directory for a new snapshot.")
    sources = [source] if isinstance(source, Path) else source
    frames, source_audit = [], []
    for path in sources:
        print(f"Reading {path.name} (offline ingestion)...", flush=True)
        if path.suffix.lower() == ".xlsx":
            frame = pd.read_excel(path, engine="calamine", usecols=lambda name: name in (*REQUIRED_COLUMNS, *OPTIONAL_COLUMNS))
        elif path.suffix.lower() == ".csv":
            frame = pd.read_csv(path, usecols=lambda name: name in (*REQUIRED_COLUMNS, *OPTIONAL_COLUMNS), low_memory=False)
        else:
            raise ValueError("Source must be an official .xlsx or .csv disclosure file.")
        dates = pd.to_datetime(frame["DECISION_DATE"], errors="coerce")
        match = re.search(r"FY(\d{4})_Q([1-4])", path.name)
        url = source_url(DatasetSpec.parse(f"fy{match[1]}-q{match[2]}")) if match else None
        source_audit.append({"filename": path.name, "url": url, "sha256": sha256(path),
                             "rows": len(frame), "decision_min": str(dates.min()),
                             "decision_max": str(dates.max())})
        frames.append(frame)
    if not frames:
        raise ValueError("At least one source file is required.")
    raw = pd.concat(frames, ignore_index=True)
    dates = pd.to_datetime(raw["DECISION_DATE"], errors="coerce")
    in_period = dates[dates.between(pd.Timestamp(spec.start), pd.Timestamp(spec.end))]
    quarters = set(((in_period.dt.month - 10) % 12 // 3 + 1).dropna().astype(int))
    missing_quarters = set(range(1, spec.quarter + 1)) - quarters
    if missing_quarters:
        raise ValueError(f"Cumulative coverage is missing fiscal quarters {sorted(missing_quarters)}. Supply all source files through Q{spec.quarter}.")
    cases, report = clean_frame(raw, spec)
    if cases.empty:
        raise ValueError("No cases meet the cohort definition; no snapshot was published.")
    cases = locate_cases(cases, gazetteer, aliases_path, place_overrides_path)
    report["located_cases"] = int(cases["located"].sum())
    report["unlocated_cases"] = int((~cases["located"]).sum())
    report["county_resolved_cases"] = int(cases["geography_method"].eq("reviewed worksite county").sum())
    report["cities"] = int(cases["city_id"].nunique())
    report["employers"] = int(cases["employer"].nunique())
    output.parent.mkdir(parents=True, exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix=".prepare-", dir=output.parent))
    try:
        cases = cases.sort_values(["state", "city", "employer", "case_id"])
        cases.to_parquet(stage / "cases.parquet", index=False, compression="zstd")
        (cases.loc[~cases["located"]].groupby(["city", "state"], dropna=False)
         .size().rename("case_count").sort_values(ascending=False)
         .to_csv(stage / "unmatched_cities.csv"))
        manifest = {
            "schema_version": SCHEMA_VERSION, "dataset_id": spec.dataset_id, "label": spec.label + " cumulative",
            "period_start": str(spec.start), "period_end": str(spec.end),
            "created_at": datetime.now(timezone.utc).isoformat(),
            "source_url": source_url(spec), "sources": source_audit,
            "geography_url": GAZETTEER_URL, "geography_sha256": sha256(gazetteer),
            "aliases_sha256": sha256(aliases_path) if aliases_path and aliases_path.exists() else None,
            "place_overrides_sha256": sha256(place_overrides_path) if place_overrides_path and place_overrides_path.exists() else None,
            "place_overrides": pd.read_csv(place_overrides_path, dtype="string").fillna("").to_dict("records") if place_overrides_path and place_overrides_path.exists() else [],
            "parquet_sha256": sha256(stage / "cases.parquet"),
            "grain": "One unique LCA case, attributed to its first worksite",
            "wage_definition": "Reported annual wage lower bound, USD; not total compensation",
            "cohort": "Certified, full-time H-1B, SOC 15-1252, yearly finite positive pay",
            "quality": report,
        }
        (stage / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
        if output.exists():
            if any(output.iterdir()):
                raise FileExistsError(f"Refusing to replace nonempty {output}")
            output.rmdir()
        stage.rename(output)
        return manifest
    finally:
        if stage.exists():
            shutil.rmtree(stage)
