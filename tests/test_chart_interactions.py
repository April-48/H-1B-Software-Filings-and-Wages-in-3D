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


def _luminance(rgb):
    linear = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb]
    return sum(c * weight for c, weight in zip(linear, (.2126, .7152, .0722), strict=True))


def test_scatter_contrast_for_labels_and_unselected_markers():
    from h1b_explorer.visualization.comparisons import scatter_figure
    from h1b_explorer.visualization.palette import SERIES, rgb

    catalog = [dict(city_id=i, city_label=i, cases=200, employers=10, median_wage=120000)
               for i in ("one", "two", "three", "four", "five")]
    context, pins = scatter_figure(catalog, ["four", "one", "three", "two"]).data
    assert tuple(pins.text) == tuple("ABCD")
    assert tuple(pins.marker.color) == SERIES
    assert pins.marker.opacity == 1
    for fill, label in zip(pins.marker.color, pins.textfont.color, strict=True):
        bg = _luminance(c / 255 for c in rgb(fill))
        fg = _luminance(c / 255 for c in rgb(label))
        assert (max(fg, bg) + .05) / (min(fg, bg) + .05) >= 4.5

    # The unselected dots are translucent over the white panel.
    alpha = context.marker.opacity
    dot = _luminance(1 - alpha + alpha * c / 255 for c in rgb(context.marker.color))
    assert 1.05 / (dot + .05) >= 3


def test_heatmap_percentage_text_retains_contrast_throughout_the_scale():
    from plotly.colors import sample_colorscale

    from h1b_explorer.visualization.figures import LEVEL_SCALE, cell_text_color

    lightness = []
    for percentage in range(101):
        background = _luminance(sample_colorscale(LEVEL_SCALE, [percentage / 100], colortype="tuple")[0])
        lightness.append(background)
        foreground = 1 if cell_text_color(percentage) == "#ffffff" else 0
        contrast = (max(background, foreground) + .05) / (min(background, foreground) + .05)
        assert contrast >= 4.5
    assert all(after <= before for before, after in zip(lightness, lightness[1:]))


def test_map_charts_and_legends_use_one_palette_with_consistent_city_order(repository):
    from plotly.colors import sample_colorscale

    from h1b_explorer.visualization.map import map_payload
    from h1b_explorer.visualization.palette import (
        CONTEXT,
        FOCUS_PALETTE,
        LEVEL_SCALE,
        SERIES,
        UNKNOWN_SCALE,
        VALUE_SCALE,
        css_variables,
        rgb,
    )

    for cities in (('NY|ALPHA', 'WA|BETA'), ('WA|BETA', 'NY|ALPHA')):
        result = ExplorerService(repository).explore('fy2026-q3', Filters(cities=cities))
        bars, boxes, heat = (builder(result) for builder in (employer_ranking, wage_distribution, wage_levels))
        payload = map_payload(result, cities, 10)
        mapped = {row['city_id']: row for row in payload['cities']}
        assert [mapped[city]['comparison_color'] for city in cities] == [rgb(color) for color in SERIES[:2]]
        assert [trace.marker.color for trace in bars.data] == list(SERIES[:2])
        assert [trace.line.color for trace in boxes.data if trace.type == 'box'] == list(SERIES[:2])
        assert all(trace.meta['base_scale'] == (UNKNOWN_SCALE if trace.meta['level'] == 'N/A' else LEVEL_SCALE) for trace in heat.data)
        assert LEVEL_SCALE != VALUE_SCALE
        assert all(figure.layout.meta['palette'] == FOCUS_PALETTE for figure in (bars, boxes, heat))
        for row in payload['cities']:
            low, high = payload['color_low'], payload['color_high']
            ratio = min(1, max(0, (row['median_wage'] - low) / (high - low))) if high > low else .5
            expected = sample_colorscale(VALUE_SCALE, [ratio], colortype='tuple')[0]
            assert row['color'] == [round(channel * 255) for channel in expected]
        assert payload['context_color'][:3] == rgb(CONTEXT)
    variables = css_variables()
    assert variables['--series-one'] == SERIES[0]
    assert variables['--series-two'] == SERIES[1]
    assert all(color in variables['--quantity-gradient'] for _, color in VALUE_SCALE)
