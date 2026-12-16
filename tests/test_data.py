from datetime import date
from zipfile import ZipFile

import pandas as pd
import pytest

from h1b_explorer.config import DatasetSpec
from h1b_explorer.data.geography import locate_cases
from h1b_explorer.data.prepare import REQUIRED_COLUMNS, clean_frame, prepare_dataset


@pytest.mark.parametrize("period,end", [("fy2026-q1", date(2025, 12, 31)),
                         ("fy2026-q2", date(2026, 3, 31)),
                         ("fy2026-q3", date(2026, 6, 30)),
                         ("fy2026-q4", date(2026, 9, 30))])
def test_cumulative_fiscal_periods(period, end):
    spec = DatasetSpec.parse(period)
    assert spec.start == date(2025, 10, 1)
    assert spec.end == end


def raw_case(**overrides):
    row = dict(CASE_NUMBER="CASE-1", CASE_STATUS="Certified", DECISION_DATE="2026-02-01",
               VISA_CLASS="H-1B", EMPLOYER_NAME=" Example   INC ", SOC_CODE="15-1252",
               FULL_TIME_POSITION="Y", WORKSITE_CITY="Seattle", WORKSITE_STATE="WA",
               WAGE_RATE_OF_PAY_FROM=150000, WAGE_UNIT_OF_PAY="Year", PW_WAGE_LEVEL="II")
    return row | overrides


def test_cohort_boundary_deduplication_and_unknown_levels():
    raw = pd.DataFrame([
        raw_case(),
        raw_case(CASE_NUMBER="CASE-2", CASE_STATUS="Certified-Withdrawn"),
        raw_case(CASE_NUMBER="CASE-3", WAGE_UNIT_OF_PAY="Hour"),
        raw_case(CASE_NUMBER="CASE-4", WAGE_RATE_OF_PAY_FROM=float("inf")),
        raw_case(CASE_NUMBER="CASE-5", PW_WAGE_LEVEL=None, SOC_CODE="15-1252.00"),
        raw_case(CASE_NUMBER="CASE-6", DECISION_DATE="2026-07-01"),
        raw_case(CASE_NUMBER="CASE-7", VISA_CLASS="E-3 Australian"),
        raw_case(CASE_NUMBER="CASE-8", WAGE_RATE_OF_PAY_FROM=-1),
        raw_case(CASE_NUMBER="CASE-1", CASE_STATUS="Withdrawn", DECISION_DATE="2026-03-01"),
    ])
    clean, quality = clean_frame(raw, DatasetSpec.parse("fy2026-q3"))
    assert list(clean.case_id) == ["CASE-5"]
    assert clean.iloc[0].wage_level == "N/A"
    assert clean.iloc[0].employer == "EXAMPLE INC"
    assert quality["eligible_cases"] == 1
    assert sum(s["removed"] for s in quality["steps"]) == len(raw) - 1


def test_schema_drift_fails_explicitly():
    with pytest.raises(ValueError, match="WAGE_UNIT_OF_PAY"):
        clean_frame(pd.DataFrame(columns=list(set(REQUIRED_COLUMNS) - {"WAGE_UNIT_OF_PAY"})),
                    DatasetSpec.parse("fy2026-q3"))


def test_optional_upper_endpoints_do_not_change_the_cohort_or_fill_missing_ranges():
    frame = pd.DataFrame([raw_case(CASE_NUMBER=f"RANGE-{i}", WAGE_RATE_OF_PAY_TO=upper)
                          for i, upper in enumerate((160000, 0, None, 140000, float("inf"), 150000))])
    cases, quality = clean_frame(frame, DatasetSpec.parse("fy2026-q3"))
    assert len(cases) == 6
    assert cases.wage_upper.dropna().tolist() == [160000, 150000]
    assert (quality["valid_wage_ranges"], quality["unavailable_wage_upper"], quality["invalid_wage_upper"]) == (2, 2, 2)


@pytest.mark.parametrize("separator", ["|", "\t"])
def test_exact_geocoding_preserves_unknown_and_ambiguous_places(tmp_path, separator):
    gazetteer = tmp_path / "places.zip"
    places = pd.DataFrame([
        ["WA", "Seattle city", 47.6, -122.3],
        ["NY", "Springfield town", 40., -72.],
        ["NY", "Springfield village", 41., -73.],
    ], columns=["USPS", "NAME", "INTPTLAT", "INTPTLONG"])
    with ZipFile(gazetteer, "w") as archive:
        archive.writestr("places.txt", places.to_csv(index=False, sep=separator))
    cases = pd.DataFrame({"city": ["SEATTLE", "SPRINGFIELD", "UNKNOWN"], "state": ["WA", "NY", "TX"]})
    result = locate_cases(cases, gazetteer)
    assert len(result) == len(cases)
    assert list(result.located) == [True, False, False]
    assert result.iloc[0].city_id == "WA|SEATTLE"


def test_cumulative_publication_requires_all_quarters(tmp_path):
    source = tmp_path / "q3.csv"
    pd.DataFrame([raw_case(DECISION_DATE="2026-05-01")]).to_csv(source, index=False)
    with pytest.raises(ValueError, match="missing fiscal quarters"):
        prepare_dataset(source, tmp_path / "unused.zip", tmp_path / "output",
                        DatasetSpec.parse("fy2026-q3"))
    assert not (tmp_path / "output").exists()


def test_reviewed_county_resolves_only_the_qualified_census_place(tmp_path):
    gazetteer = tmp_path / "places.zip"
    with ZipFile(gazetteer, "w") as archive:
        archive.writestr("places.txt", "USPS|GEOID|NAME|INTPTLAT|INTPTLONG\n"
                         "CA|0649670|Mountain View city|37.399686|-122.079269\n"
                         "CA|0649651|Mountain View CDP|38.009205|-122.11685\n")
    overrides = tmp_path / "places.csv"
    overrides.write_text("state,city,county,geoid\nCA,MOUNTAIN VIEW,SANTA CLARA,0649670\n")
    cases = pd.DataFrame({"city": ["MOUNTAIN VIEW"] * 4, "state": ["CA"] * 4,
                          "worksite_county": ["Santa Clara County", "Contra Costa County", "Kings County", ""]})
    original = locate_cases(cases, gazetteer)
    assert not original.located.any()
    result = locate_cases(cases, gazetteer, place_overrides_path=overrides)
    assert list(result.located) == [True, False, False, False]
    assert result.iloc[0].latitude == pytest.approx(37.399686)
    assert result.iloc[0].geography_method == "reviewed worksite county"
    assert result.city_id.nunique() == 1
    without_county = locate_cases(cases.drop(columns="worksite_county"), gazetteer, place_overrides_path=overrides)
    assert not without_county.located.any()
    overrides.write_text("state,city,county,geoid\nCA,MOUNTAIN VIEW,SANTA CLARA,0000000\n")
    with pytest.raises(ValueError, match="Census city/state/GEOID"):
        locate_cases(cases, gazetteer, place_overrides_path=overrides)


def test_multifile_publication_deduplicates_and_records_lineage(tmp_path):
    sources = []
    for quarter, date_value in [(1, "2025-10-01"), (2, "2026-01-02"), (3, "2026-06-30")]:
        source = tmp_path / f"LCA_Disclosure_Data_FY2026_Q{quarter}.csv"
        rows = [raw_case(CASE_NUMBER=f"CASE-{quarter}", DECISION_DATE=date_value)]
        if quarter == 3:
            rows.append(raw_case(CASE_NUMBER="CASE-1", DECISION_DATE=date_value,
                                 CASE_STATUS="Withdrawn"))
        pd.DataFrame(rows).to_csv(source, index=False)
        sources.append(source)
    gazetteer = tmp_path / "places.zip"
    with ZipFile(gazetteer, "w") as archive:
        archive.writestr("places.txt", "USPS|NAME|INTPTLAT|INTPTLONG\nWA|Seattle city|47.6|-122.3\n")
    output = tmp_path / "published"
    manifest = prepare_dataset(sources, gazetteer, output, DatasetSpec.parse("fy2026-q3"))
    assert len(manifest["sources"]) == 3
    assert manifest["quality"]["eligible_cases"] == 2
    assert manifest["quality"]["located_cases"] == 2
    assert manifest["quality"]["unlocated_cases"] == 0
    assert set(pd.read_parquet(output / "cases.parquet").case_id) == {"CASE-2", "CASE-3"}
    with pytest.raises(FileExistsError):
        prepare_dataset(sources, gazetteer, output, DatasetSpec.parse("fy2026-q3"))
