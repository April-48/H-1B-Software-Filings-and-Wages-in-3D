from copy import deepcopy

from h1b_explorer.domain import Filters
from h1b_explorer.services import ExplorerService
from h1b_explorer.visualization.city_comparison import city_count_comparison


def test_two_city_counts_share_zero_baseline_and_ignore_geographic_distance(repository):
    selected = ('NY|ALPHA', 'WA|BETA')
    result = ExplorerService(repository).explore('fy2026-q3', Filters(cities=selected))
    comparison = city_count_comparison(result, selected, 10)
    assert [row['cases'] for row in comparison['rows']] == [3, 2]
    assert comparison['axis_max'] == 3
    assert '1 more case' in comparison['summary']
    assert '+50.0%' in comparison['summary']
    assert all(row['small_sample'] for row in comparison['rows'])
    distant = deepcopy(result)
    for index, row in enumerate(distant['cities']):
        row.update(latitude=index * 30, longitude=index * 150 - 150)
    assert city_count_comparison(distant, selected, 10) == comparison


def test_comparison_retains_unlocated_cases_and_selection_order(repository):
    selected = ('TX|UNRESOLVED', 'NY|ALPHA')
    result = ExplorerService(repository).explore('fy2026-q3', Filters(cities=selected))
    comparison = city_count_comparison(result, selected, 10)
    assert [row['city_id'] for row in comparison['rows']] == list(selected)
    assert [row['cases'] for row in comparison['rows']] == [1, 3]
    assert not comparison['rows'][0]['mapped']
    assert sum(row['cases'] for row in comparison['rows']) == result['detail_cases']


def test_comparison_handles_zero_counts_ties_and_clearing(repository):
    selected = ('NY|ALPHA', 'WA|BETA')
    service = ExplorerService(repository)
    zero = city_count_comparison(service.explore('fy2026-q3', Filters(employer='MISSING', cities=selected)), selected, 10)
    assert zero['axis_max'] == 0
    assert [row['cases'] for row in zero['rows']] == [0, 0]
    assert zero['summary'].startswith('No cases')
    one = city_count_comparison(service.explore('fy2026-q3', Filters(employer='EMPLOYER C', cities=selected)), selected, 10)
    assert [row['cases'] for row in one['rows']] == [0, 1]
    assert 'zero' in one['summary']
    tied = city_count_comparison(service.explore('fy2026-q3', Filters(wage_min=120000, cities=selected)), selected, 10)
    assert tied['summary'] == 'Both selected cities have 2 cases.'
    none = city_count_comparison(service.explore('fy2026-q3', Filters()), (), 10)
    assert none['rows'] == []
