import pandas as pd
import pytest

from h1b_explorer.domain import Filters
from h1b_explorer.services import ExplorerService
from h1b_explorer.visualization.figures import employer_ranking, wage_levels, wage_sensitivity
from h1b_explorer.visualization.map import map_payload


def test_san_francisco_uses_onshore_display_point_without_changing_records(repository):
    path = repository.snapshot("fy2026-q3").path
    frame = pd.read_parquet(path)
    for city, lat, lon, rows in [
        ("SAN FRANCISCO", 37.727239, -123.032229, [0, 1, 2]),
        ("SOUTH SAN FRANCISCO", 37.655104, -122.376234, [3, 4]),
    ]:
        frame.loc[rows, ["city", "state", "city_id", "city_label", "latitude", "longitude"]] = [
            city, "CA", f"CA|{city}", f"{city.title()}, CA", lat, lon]
    frame.to_parquet(path, index=False)
    for selected in [(), ("CA|SAN FRANCISCO",)]:
        result = ExplorerService(repository).explore("fy2026-q3", Filters(cities=selected))
        sf, south = map_payload(result, selected, 10)["cities"]
        assert (sf["latitude"], sf["longitude"]) == (37.77493, -122.41942)
        assert (sf["cases"], sf["median_wage"]) == (3, 120000)
        assert (south["latitude"], south["longitude"]) == (37.655104, -122.376234)
        assert result["cities"][0]["longitude"] == -123.032229


def test_endpoint_sensitivity_uses_a_matched_subset_and_retains_main_case_totals(repository):
    path = repository.snapshot("fy2026-q3").path
    frame = pd.read_parquet(path)
    frame["wage_upper"] = [160000., None, None, 400000., None, None]
    frame.to_parquet(path, index=False)
    result = ExplorerService(repository).explore("fy2026-q3", Filters(cities=("NY|ALPHA",)))
    assert result["detail_cases"] == 3
    assert result["boxes"][0]["median"] == 120000
    paired = result["sensitivity"][0]
    assert (paired["total"], paired["paired"]) == (3, 1)
    assert (paired["lower_median"], paired["midpoint_median"], paired["upper_median"]) == (100000, 130000, 160000)
    figure = wage_sensitivity(result)
    assert [trace.x[0] for trace in figure.data] == [100000, 130000, 160000]


def test_known_level_shares_exclude_only_unknown_cases_and_never_call_missing_zero(repository):
    result = ExplorerService(repository).explore("fy2026-q3", Filters(cities=("NY|ALPHA", "TX|UNRESOLVED")))
    all_cases = wage_levels(result)
    known = wage_levels(result, known_only=True)
    assert sum(row["cases"] for row in all_cases.layout.meta["records"]) == 4
    records = known.layout.meta["records"]
    assert sum(row["cases"] for row in records) == 2
    assert sum(row["percent"] for row in records if row["scope"] == "Alpha, NY") == pytest.approx(100)
    assert known.layout.meta["denominator"] == "known levels"
    assert any(annotation.text == "No known levels" for annotation in known.layout.annotations)
    assert all("N/A" not in trace.x for trace in known.data)


def test_four_city_comparison_preserves_order_zero_city_and_distinct_series(repository):
    cities = ("WA|BETA", "TX|UNRESOLVED", "NY|ALPHA", "FL|ZERO")
    result = ExplorerService(repository).explore("fy2026-q3", Filters(cities=cities))
    payload = map_payload(result, cities, 10)
    assert [row["city_id"] for row in payload["comparison"]["rows"]] == list(cities)
    assert [row["cases"] for row in payload["comparison"]["rows"]] == [2, 1, 3, 0]
    bars = employer_ranking(result)
    assert len({trace.marker.color for trace in bars.data}) == 4
    assert len({trace.marker.pattern.shape for trace in bars.data}) == 4
    assert result["summary"]["cases"] == 6


def test_incomplete_staging_manifests_are_not_discovered_as_snapshots(repository):
    from h1b_explorer.data.repository import Repository

    staged = repository.settings.data_dir / ".prepare-incomplete"
    staged.mkdir()
    (staged / "manifest.json").write_text("{}")
    restored = Repository(repository.settings)
    assert list(restored.snapshots) == ["fy2026-q3"]


def test_partial_geocoding_keeps_full_city_comparison_and_reports_mapping_coverage(repository):
    path = repository.snapshot("fy2026-q3").path
    frame = pd.read_parquet(path)
    frame.loc[0, ["located", "latitude", "longitude"]] = [False, None, None]
    frame.to_parquet(path, index=False)
    result = ExplorerService(repository).explore("fy2026-q3", Filters(cities=("NY|ALPHA",)))
    payload = map_payload(result, ("NY|ALPHA",), 10)
    comparison = payload["comparison"]["rows"][0]
    assert (comparison["cases"], comparison["mapped_cases"], comparison["unmapped_cases"]) == (3, 2, 1)
    point = next(city for city in payload["cities"] if city["city_id"] == "NY|ALPHA")
    assert (point["cases"], point["comparison_cases"], point["unmapped_cases"]) == (2, 3, 1)
    assert result["detail_cases"] == 3
