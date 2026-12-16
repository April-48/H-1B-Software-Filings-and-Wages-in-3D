from h1b_explorer.domain import Filters
from h1b_explorer.services import ExplorerService
from h1b_explorer.visualization.map import map_payload
from h1b_explorer.web.discovery import city_choices, ranked_cities


def test_city_discovery_uses_filtered_cases_including_unlocated_and_zero_selection(repository):
    result = repository.explore("fy2026-q3", Filters(employer="EMPLOYER B"))
    catalog = result["city_catalog"]
    assert {row["city_id"]: row["cases"] for row in catalog} == {"NY|ALPHA": 1, "TX|UNRESOLVED": 1}
    choices = city_choices(catalog, ("WA|BETA",))
    assert {row["value"]: row["label"] for row in choices} == {
        "NY|ALPHA": "Alpha, NY (1)", "TX|UNRESOLVED": "Unresolved, TX (1)", "WA|BETA": "Beta, WA (0)"}
    assert sum(row["cases"] for row in catalog) == result["summary"]["cases"]
    assert next(row for row in catalog if row["city_id"] == "TX|UNRESOLVED")["located_cases"] == 0
    pay_filtered = repository.explore("fy2026-q3", Filters(employer="EMPLOYER B", wage_min=90000))
    assert [row["city_id"] for row in pay_filtered["city_catalog"]] == ["NY|ALPHA"]


def test_city_rankings_distinguish_volume_from_pay_and_respect_sample_threshold(repository):
    catalog = repository.explore("fy2026-q3", Filters())["city_catalog"]
    assert [row["city_id"] for row in ranked_cities(catalog, "cases", 1)] == ["NY|ALPHA", "WA|BETA", "TX|UNRESOLVED"]
    assert [row["city_id"] for row in ranked_cities(catalog, "pay", 1)] == ["WA|BETA", "NY|ALPHA", "TX|UNRESOLVED"]
    assert [row["city_id"] for row in ranked_cities(catalog, "pay", 3)] == ["NY|ALPHA"]
    assert ranked_cities(catalog, "pay", 10) == []


def test_comparison_export_carries_the_selected_snapshot_and_data_filters(repository):
    filters = Filters(employer="EMPLOYER B", wage_min=70000, wage_max=150000,
                      cities=("NY|ALPHA", "TX|UNRESOLVED"))
    payload = map_payload(ExplorerService(repository).explore("fy2026-q3", filters), filters.cities, 10)
    metadata = payload["comparison"]["metadata"]
    assert (metadata["dataset_id"], metadata["period_start"], metadata["period_end"]) == (
        "fy2026-q3", "2025-10-01", "2026-06-30")
    assert (metadata["employer"], metadata["wage_min"], metadata["wage_max"]) == ("EMPLOYER B", 70000, 150000)
    assert [row["cases"] for row in payload["comparison"]["rows"]] == [1, 1]
    assert not payload["comparison"]["rows"][1]["mapped"]
