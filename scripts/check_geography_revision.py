"""Audit a geography-only rebuild against the preserved enriched snapshot."""
import argparse
import json
from pathlib import Path

import duckdb

from h1b_explorer.data.prepare import sha256


def check(original: Path, revised: Path) -> dict:
    before = json.loads((original / "manifest.json").read_text())
    after = json.loads((revised / "manifest.json").read_text())
    assert before["sources"] == after["sources"]
    assert before["geography_sha256"] == after["geography_sha256"]
    assert before["aliases_sha256"] == after["aliases_sha256"]
    for folder, manifest in ((original, before), (revised, after)):
        assert sha256(folder / "cases.parquet") == manifest["parquet_sha256"]
    with duckdb.connect() as con:
        con.from_parquet(str(original / "cases.parquet")).create_view("old")
        con.from_parquet(str(revised / "cases.parquet")).create_view("new")
        columns = [row[0] for row in con.execute("DESCRIBE old").fetchall()]
        measures = [name for name in columns if name not in {"latitude", "longitude", "located"}]
        different = " OR ".join(f'old."{name}" IS DISTINCT FROM new."{name}"' for name in measures)
        changed_values = con.execute(f"SELECT count(*) FROM old FULL JOIN new USING(case_id) WHERE old.case_id IS NULL OR new.case_id IS NULL OR {different}").fetchone()[0]
        assert changed_values == 0, "Original cases or non-geographic values changed"
        moved = "old.latitude IS DISTINCT FROM new.latitude OR old.longitude IS DISTINCT FROM new.longitude OR old.located IS DISTINCT FROM new.located"
        changed_points = con.execute(f"SELECT count(*) FROM old JOIN new USING(case_id) WHERE {moved}").fetchone()[0]
        assert con.execute(f"SELECT count(*) FROM old JOIN new USING(case_id) WHERE old.located AND ({moved})").fetchone()[0] == 0
        assert con.execute(f"SELECT count(*) FROM old JOIN new USING(case_id) WHERE ({moved}) AND (new.city_id <> 'CA|MOUNTAIN VIEW' OR new.worksite_county <> 'SANTA CLARA' OR new.geography_method <> 'reviewed worksite county')").fetchone()[0] == 0
        total, distinct = con.execute("SELECT count(*),count(DISTINCT case_id) FROM new").fetchone()
        assert total == distinct == after["quality"]["eligible_cases"]
        counties = dict(con.execute("SELECT worksite_county,count(*) FROM new WHERE city_id='CA|MOUNTAIN VIEW' GROUP BY worksite_county ORDER BY count(*) DESC").fetchall())
        mapped = con.execute("SELECT count(*) FILTER (WHERE located) FROM new WHERE city_id='CA|MOUNTAIN VIEW'").fetchone()[0]
        assert changed_points == mapped == counties["SANTA CLARA"]
    return {"dataset": after["dataset_id"], "original_snapshot": str(original),
            "revised_snapshot": str(revised), "original_sha256": before["parquet_sha256"],
            "revised_sha256": after["parquet_sha256"], "source_receipts_unchanged": True,
            "cases": total, "unique_case_ids": distinct, "changed_non_geographic_records": changed_values,
            "changed_geographic_records": changed_points, "previously_located_points_moved": 0,
            "mountain_view_source_counties": counties, "mountain_view_total": sum(counties.values()),
            "mountain_view_mapped": mapped, "mountain_view_unmapped": sum(counties.values()) - mapped,
            "census_place_geoid": "0649670", "resolution_rule": "city/state plus reviewed worksite county; other counties remain unresolved"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--original", type=Path, default=Path("data/enriched/fy2026-q3"))
    parser.add_argument("--revised", type=Path, default=Path("data/geocoded/fy2026-q3"))
    parser.add_argument("--output", type=Path, default=Path("data/geography-audits/fy2026-q3.json"))
    args = parser.parse_args()
    result = check(args.original, args.revised)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))
