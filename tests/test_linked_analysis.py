import pandas as pd
import pytest

from h1b_explorer.domain import Filters
from h1b_explorer.services import ExplorerService
from h1b_explorer.visualization.comparisons import (
    comparison_headline,
    concentration_figure,
    scatter_figure,
    sensitivity_headline,
)
from h1b_explorer.visualization.figures import wage_sensitivity
from h1b_explorer.visualization.map import map_payload
from h1b_explorer.web.callbacks import range_table


def test_state_medians_use_mapped_cases_and_fixed_baseline(repository):
    path = repository.snapshot("fy2026-q3").path
    frame = pd.read_parquet(path)
    frame.loc[3:4, "state"] = "NY"
    frame.loc[3:4, "city_id"] = "NY|BETA"
    frame.loc[3:4, "city_label"] = "Beta, NY"
    frame.to_parquet(path, index=False)
    service = ExplorerService(repository)
    national = service.explore("fy2026-q3", Filters())
    assert national["states"] == [dict(state="NY", cases=5, median_wage=140000, cities=2, employers=3)]
    filtered = service.explore("fy2026-q3", Filters(employer="EMPLOYER B"))
    payload = map_payload(filtered, (), 10)
    assert payload["max_state_cases"] == 5
    assert payload["states"][0]["cases"] == 1
    assert payload["states"][0]["median_wage"] == 140000
    assert payload["states"][0]["small_sample"]
    assert filtered["summary"]["cases"] == 2
    assert len(payload["states"][0]["color"]) == 3


def test_concentration_is_ranked_inside_each_city_and_preserves_counts(repository):
    path = repository.snapshot("fy2026-q3").path
    frame = pd.read_parquet(path)
    rows = []
    for city, base in [(0, "A"), (3, "B")]:
        for rank in range(1, 13):
            for n in range(13-rank):
                rows.append({**frame.iloc[city].to_dict(), "employer": f"{base}{rank}",
                             "case_id": f"{base}-{rank}-{n}"})
    pd.DataFrame(rows).to_parquet(path, index=False)
    result = ExplorerService(repository).explore("fy2026-q3", Filters(cities=("WA|BETA", "NY|ALPHA")))
    assert len(result["employer_order"]) == 10
    counts = concentration_figure(result, "count")
    shares = concentration_figure(result)
    assert list(counts.data[0].y) == ["Beta, WA", "Alpha, NY"]
    for i in range(2):
        assert [trace.x[i] for trace in counts.data] == [12, 38, 25, 3]
        assert sum(trace.x[i] for trace in shares.data) == pytest.approx(1)
        assert result["concentration"][i]["employers"] == 12


def test_filtered_employer_does_not_create_spurious_concentration(repository):
    result = ExplorerService(repository).explore("fy2026-q3", Filters(employer="EMPLOYER A"))
    fig = concentration_figure(result)
    assert not fig.data and "Clear the employer filter" in fig.layout.annotations[0].text


def test_scatter_references_exclude_pinned_low_counts_and_keep_city_identity(repository):
    catalog = repository.explore("fy2026-q3", Filters())["city_catalog"]
    fig = scatter_figure(catalog, ["ZZ|ZERO", "TX|UNRESOLVED"], 2)
    assert [r[0] for r in fig.data[0].customdata] == ["NY|ALPHA", "WA|BETA"]
    assert list(fig.data[1].text) == ["B"]
    assert list(fig.data[1].textfont.color) == ["#000000"]
    assert fig.data[1].customdata[0][0] == "TX|UNRESOLVED"
    assert "below minimum" in fig.data[1].customdata[0][-1]
    assert fig.layout.shapes[0].x0 == 2.5
    assert fig.layout.shapes[1].y0 == 170000
    assert scatter_figure(catalog, [], 100).layout.annotations


def test_sensitivity_uses_same_city_order_and_flags_only_paired_reversals(repository):
    result = ExplorerService(repository).explore("fy2026-q3", Filters(cities=("WA|BETA", "NY|ALPHA")))
    assert "switch places" not in sensitivity_headline(result)
    result["sensitivity"] = [
        dict(scope="Alpha, NY", paired=2, total=3, lower_median=90000, midpoint_median=110000,
             upper_median=130000),
        dict(scope="Beta, WA", paired=2, total=2, lower_median=100000, midpoint_median=105000,
             upper_median=110000),
    ]
    fig = wage_sensitivity(result)
    assert "switch places" in sensitivity_headline(result)
    assert list(fig.data[0].x) == [100000, 90000]
    assert len(fig.layout.shapes) == 2
    table = range_table(result)
    assert table.children[1].children[0].children[0].children == "Beta, WA"
    assert "66.7%" in str(table)
    assert "Small sample" in comparison_headline(result)
    result["sensitivity"][0]["paired"] = 0
    assert "switch places" not in sensitivity_headline(result)
