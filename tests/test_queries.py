import pytest

from h1b_explorer.domain import Filters, toggle_city
from h1b_explorer.services import ExplorerService
from h1b_explorer.visualization.figures import employer_ranking, wage_distribution, wage_levels
from h1b_explorer.visualization.map import map_payload


def test_global_totals_and_case_weighted_median(repository):
    result = repository.explore("fy2026-q3", Filters())
    assert result["summary"] == dict(cases=6, median_wage=130000., employers=3, located=5, cities=3)
    assert sum(row["cases"] for row in result["cities"]) == 5
    assert result["detail_cases"] == 6
    assert sum(row["cases"] for row in result["heat"]) == 6
    assert sum(row["percent"] for row in result["heat"]) == pytest.approx(100)


def test_city_selection_only_changes_detail_and_heatmap_denominators(repository):
    filters = Filters(cities=("NY|ALPHA", "WA|BETA"))
    result = repository.explore("fy2026-q3", filters)
    assert result["summary"]["cases"] == 6
    assert result["detail_cases"] == 5
    alpha = [row for row in result["heat"] if row["scope"] == "Alpha, NY"]
    assert sum(row["percent"] for row in alpha) == pytest.approx(100)
    assert next(r for r in alpha if r["wage_level"] == "N/A")["percent"] == pytest.approx(100/3)
    assert result["employer_order"] == ["EMPLOYER A", "EMPLOYER B", "EMPLOYER C"]
    assert {r["scope"]: r["median"] for r in result["boxes"]} == {"Alpha, NY": 120000., "Beta, WA": 220000.}


def test_filters_empty_results_and_parameterization(repository):
    result = repository.explore("fy2026-q3", Filters(employer="EMPLOYER A", wage_min=110000))
    assert result["summary"]["cases"] == 2
    empty = repository.explore("fy2026-q3", Filters(employer="' OR true --"))
    assert empty["summary"]["cases"] == 0
    assert empty["summary"]["median_wage"] is None
    for builder in (employer_ranking, wage_distribution, wage_levels):
        assert builder(empty).layout.annotations


def test_city_comparison_retains_counts_and_a_non_color_series_cue(repository):
    result = ExplorerService(repository).explore("fy2026-q3", Filters(cities=("NY|ALPHA", "WA|BETA")))
    figure = employer_ranking(result)
    assert [trace.name for trace in figure.data] == ["Alpha, NY", "Beta, WA"]
    assert [trace.marker.pattern.shape for trace in figure.data] == ["", "/"]
    assert [sum(trace.x) for trace in figure.data] == [3, 2]


def test_map_scales_stay_fixed_and_only_aggregates_cross_boundary(repository):
    service = ExplorerService(repository)
    full = service.explore("fy2026-q3", Filters())
    filtered = service.explore("fy2026-q3", Filters(employer="EMPLOYER C"))
    assert full["baseline_max_cases"] == filtered["baseline_max_cases"] == 3
    assert full["color_range"] == filtered["color_range"]
    payload = map_payload(filtered, ("WA|BETA",), 10)
    assert len(payload["cities"]) == 1
    assert payload["cities"][0]["selected"]
    assert "case_id" not in payload["cities"][0]
    assert payload["max_cases"] == 3


def test_selection_limits_and_bad_inputs():
    assert toggle_city(["a", "b"], "c")[0] == ["a", "b", "c"]
    assert toggle_city(["a", "b", "c", "d"], "e")[0] == ["a", "b", "c", "d"]
    assert toggle_city(["a", "b"], "a")[0] == ["b"]
    for args in ({"cities": ("a", "b", "c", "d", "e")}, {"wage_min": 10, "wage_max": 1},
                 {"wage_min": float("nan")}, {"wage_max": float("inf")}):
        with pytest.raises(ValueError):
            Filters(**args)
