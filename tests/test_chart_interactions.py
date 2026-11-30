from h1b_explorer.domain import Filters
from h1b_explorer.services import ExplorerService
from h1b_explorer.visualization.figures import employer_ranking, wage_distribution, wage_levels


def test_chart_details_are_data_backed_and_native_popup_labels_are_disabled(repository):
    result = ExplorerService(repository).explore('fy2026-q3', Filters(cities=('NY|ALPHA', 'WA|BETA')))
    for builder in (employer_ranking, wage_distribution, wage_levels):
        figure = builder(result)
        assert figure.layout.meta['records']
        for trace in figure.data:
            assert trace.hoverinfo == 'none'
            assert trace.hovertemplate is None
    wage = wage_distribution(result)
    assert [trace.name for trace in wage.data if trace.type == 'box'] == ['Alpha, NY', 'Beta, WA']
    row = next(row for row in wage.layout.meta['records'] if row['scope'] == 'Alpha, NY')
    assert row['median'] == 120000
    assert row['n'] == 3


def test_heatmap_cell_focus_retains_the_full_population_and_common_scale(repository):
    result = ExplorerService(repository).explore('fy2026-q3', Filters(cities=('NY|ALPHA', 'WA|BETA')))
    figure = wage_levels(result)
    assert len(figure.data) == 10
    assert sum(value for trace in figure.data for row in trace.customdata for value in row if value is not None) == 5
    assert all(len(trace.x) == 5 and len(trace.y) == 2 for trace in figure.data)
    assert all(sum(value is not None for row in trace.z for value in row) == 1 for trace in figure.data)
    assert all(trace.zmin == 0 and trace.zmax == 100 for trace in figure.data)
