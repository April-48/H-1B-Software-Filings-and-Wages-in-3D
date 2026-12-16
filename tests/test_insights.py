from h1b_explorer.domain import Filters
from h1b_explorer.services import ExplorerService
from h1b_explorer.visualization.insights import view_insights


def test_geographic_and_employer_shares_use_different_correct_populations(repository):
    result = ExplorerService(repository).explore("fy2026-q3", Filters())
    cards = view_insights(result)
    assert "Alpha, NY" in cards[0]["title"]
    assert "60.0%" in cards[0]["note"]  # 3 / 5 located, not 3 / 6 national
    assert cards[1]["value"] == "100.0%"
    assert "6 of 6" in cards[1]["note"]  # includes the unmatched worksite
    assert "United States" in cards[2]["scope"]


def test_comparison_insights_use_detail_cases_and_report_small_samples(repository):
    result = ExplorerService(repository).explore("fy2026-q3", Filters(cities=("NY|ALPHA", "WA|BETA")))
    cards = view_insights(result)
    assert cards[1]["value"] == "100.0%"
    assert "5 of 5" in cards[1]["note"]
    assert cards[2]["value"] == "$100,000"
    assert "Beta, WA has the higher" in cards[2]["note"]
    assert "Small sample" in cards[2]["note"]
    assert "60.0%" in cards[0]["note"]  # geographic context remains global


def test_empty_and_single_case_findings_do_not_imply_a_distribution(repository):
    service = ExplorerService(repository)
    empty = view_insights(service.explore("fy2026-q3", Filters(employer="MISSING")))
    assert len(empty) == 1
    assert empty[0]["title"] == "No cases in this view"
    one = view_insights(service.explore("fy2026-q3", Filters(employer="EMPLOYER C")))
    assert "Small sample" in one[-1]["note"]


def test_employer_filter_explains_city_coverage_instead_of_repeating_100_percent(repository):
    result = ExplorerService(repository).explore("fy2026-q3", Filters(
        employer="EMPLOYER A", cities=("NY|ALPHA",)))
    card = view_insights(result)[1]
    assert card["title"] == "Selected cities' share of filtered filings"
    assert card["value"] == "66.7%"
    assert "2 of 3" in card["note"]
